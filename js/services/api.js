/* ==========================================================================
   Service layer — the ONLY place pages ask for data.

   Three modes, same functions:
     supabase  real database, accounts and photo storage (config.backend keys set)
     demo      everything works but is saved in this browser only (js/services/demo.js)
     offline   no backend yet: shop and accounts say "coming soon"

   Every function returns a Promise. Errors are thrown as Error objects whose
   message can be shown to the visitor.
   ========================================================================== */
window.MINOX = window.MINOX || {};

(function () {
  const cfg = MINOX.config;
  const b = cfg.backend;
  const hasKeys = !!(b.SUPABASE_URL && b.SUPABASE_ANON_KEY);

  // ?demo in the address turns on demo mode for this tab (only while Supabase is not set up).
  if (!hasKeys && /[?&]demo\b/.test(location.search)) { try { sessionStorage.setItem('minox.demo', '1'); } catch (e) { /* ignore */ } }
  const demoAsked = (() => { try { return sessionStorage.getItem('minox.demo') === '1'; } catch (e) { return false; } })();

  const mode = b.MODE === 'demo' || (!hasKeys && demoAsked) ? 'demo' : hasKeys ? 'supabase' : 'offline';

  /* --- Small browser store (bag, demo data) ------------------------------- */
  const local = {
    get(key, fallback) {
      try { const v = localStorage.getItem('minox.' + key); return v ? JSON.parse(v) : fallback; }
      catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem('minox.' + key, JSON.stringify(value)); }
      catch (e) { throw new Error('This browser is out of storage space.'); }
    },
  };

  /* --- Bag (kept in the browser until checkout) --------------------------- */
  // Lines are { variantId, productId, qty }. Prices are never stored here:
  // the database works out the price when the order is placed.
  const listeners = new Set();
  const cart = {
    items() { return local.get('cart', []); },
    count() { return cart.items().reduce((n, i) => n + i.qty, 0); },
    save(items) { local.set('cart', items); listeners.forEach((fn) => fn(items)); },
    add(productId, variantId, qty = 1) {
      const items = cart.items();
      const hit = items.find((i) => i.variantId === variantId);
      hit ? (hit.qty = Math.min(20, hit.qty + qty)) : items.push({ productId, variantId, qty });
      cart.save(items);
    },
    setQty(variantId, qty) {
      cart.save(cart.items().map((i) => (i.variantId === variantId ? { ...i, qty: Math.max(1, Math.min(20, qty)) } : i)));
    },
    remove(variantId) { cart.save(cart.items().filter((i) => i.variantId !== variantId)); },
    clear() { cart.save([]); },
    onChange(fn) { listeners.add(fn); },
    // Joins the bag with current products: price, stock, missing items.
    detail(products) {
      return cart.items().map((i) => {
        const p = products.find((x) => x.id === i.productId);
        const v = p && p.variants.find((x) => x.id === i.variantId);
        return { ...i, product: p || null, variant: v || null, ok: !!(p && v && p.status === 'live') };
      });
    },
  };
  window.addEventListener('storage', (e) => { if (e.key === 'minox.cart') listeners.forEach((fn) => fn(cart.items())); });

  /* --- Shared helpers ------------------------------------------------------ */
  const sortProducts = (list) => list
    .map((p) => ({ ...p, variants: [...(p.variants || [])].sort((a, c) => a.sort - c.sort) }))
    .sort((a, c) => a.sort - c.sort || String(c.created_at).localeCompare(String(a.created_at)));

  const friendly = (err) => {
    const m = (err && (err.message || err.error_description || err.msg)) || String(err);
    if (/Invalid login credentials/i.test(m)) return 'Email or password is not right.';
    if (/Email not confirmed/i.test(m)) return 'Please confirm your email first — check your inbox for the link.';
    if (/already registered|already been registered/i.test(m)) return 'There is already an account with this email. Try logging in.';
    if (/Password should be/i.test(m)) return 'Password needs at least 8 characters.';
    if (/rate limit/i.test(m)) return 'Too many tries. Please wait a minute and try again.';
    if (/row-level security|permission denied/i.test(m)) return 'You don’t have permission to do that.';
    if (/duplicate key.*slug/i.test(m)) return 'Another item already uses that link name. Change the name slightly.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Can’t reach the server. Check your connection and try again.';
    return m;
  };
  const fail = (err) => { throw new Error(friendly(err)); };

  /* ========================================================================
     Offline: nothing is connected yet
     ======================================================================== */
  function offlineBackend() {
    const soon = () => Promise.reject(new Error('Accounts open together with the shop. Follow @' + cfg.brand.handle + ' for the launch date.'));
    return {
      auth: { user: async () => null, onChange() {}, signUp: soon, signIn: soon, signOut: async () => {}, resetPassword: soon, updateProfile: soon, updatePassword: soon, unsubscribe: soon },
      shop: {
        settings: async () => ({ shop_open: false, shipping_west_sen: 800, shipping_east_sen: 1500, free_shipping_over_sen: null }),
        collections: async () => [],
        products: async () => [],
      },
      orders: { place: soon, mine: async () => [], cancel: soon },
      coupons: { mine: async () => [], preview: soon },
      news: { latest: async () => null },
      collab: { me: async () => null, statement: soon },
      admin: null,
    };
  }

  /* ========================================================================
     Supabase
     ======================================================================== */
  function supabaseBackend() {
    if (!window.supabase || !window.supabase.createClient) throw new Error('js/vendor/supabase.js did not load');
    const sb = window.supabase.createClient(b.SUPABASE_URL, b.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    const PRODUCT_SELECT = '*, collection:collections(id, name, slug), variants:product_variants(*)';
    const ORDER_SELECT = '*, items:order_items(*), events:order_events(*)';
    const sortOrder = (o) => ({ ...o, events: [...(o.events || [])].sort((a, c) => a.id - c.id) });
    const pageUrl = (page) => new URL(page, location.href).href.split('#')[0].split('?')[0];

    let cached; // profile of the signed-in user (undefined = not loaded yet)
    async function user() {
      if (cached !== undefined) return cached;
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return (cached = null);
      const { data, error } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
      if (error) fail(error);
      return (cached = data || { id: session.user.id, email: session.user.email, role: 'customer' });
    }
    sb.auth.onAuthStateChange((event) => { if (event !== 'TOKEN_REFRESHED') cached = undefined; });

    const auth = {
      user,
      // fn(event) — event is 'SIGNED_IN', 'SIGNED_OUT', 'USER_UPDATED', …
      onChange(fn) { sb.auth.onAuthStateChange((event) => { if (event !== 'TOKEN_REFRESHED' && event !== 'INITIAL_SESSION') setTimeout(() => fn(event)); }); },
      async signUp({ name, email, password, news }) {
        const { data, error } = await sb.auth.signUp({
          email, password,
          options: { data: { full_name: name, news_opt_in: !!news }, emailRedirectTo: pageUrl('account.html') },
        });
        if (error) fail(error);
        // Supabase returns a user with no identities when the email is already taken.
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) fail('already registered');
        cached = undefined;
        return { needsConfirm: !data.session };
      },
      async signIn(email, password) {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) fail(error);
        cached = undefined;
        return user();
      },
      async signOut() { await sb.auth.signOut(); cached = null; },
      async resetPassword(email) {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: pageUrl('account.html') + '?reset=1' });
        if (error) fail(error);
      },
      async updatePassword(password) {
        const { error } = await sb.auth.updateUser({ password });
        if (error) fail(error);
      },
      // Pass only the fields to change, e.g. { news_opt_in: true }.
      async updateProfile(fields) {
        const me = await user();
        const row = {};
        ['full_name', 'phone', 'news_opt_in', ...['home_line1', 'home_line2', 'home_city', 'home_postcode', 'home_state']].forEach((k) => { if (fields[k] !== undefined) row[k] = fields[k]; });
        let { data, error } = await sb.from('profiles').update(row).eq('id', me.id).select().single();
        // Before supabase/announcements.sql is run there is no news_opt_in column: save the rest.
        if (error && /news_opt_in/.test(error.message) && 'news_opt_in' in row) {
          delete row.news_opt_in;
          if (!Object.keys(row).length) return cached;
          ({ data, error } = await sb.from('profiles').update(row).eq('id', me.id).select().single());
        }
        if (error && /home_/.test(error.message)) fail('Your home address can’t be saved yet. Please try again later.');
        if (error && /profiles_home_postcode_check/.test(error.message)) fail('Postcode must be 5 digits.');
        if (error) fail(error);
        return (cached = data);
      },
      // From the link in an announcement email; works without logging in.
      async unsubscribe(token) {
        const { data, error } = await sb.rpc('unsubscribe', { token });
        if (error) fail(error);
        if (!data) fail('This unsubscribe link is not valid any more.');
        cached = undefined;
      },
    };

    const shop = {
      async settings() {
        const { data, error } = await sb.from('store_settings').select('*').maybeSingle();
        if (error) fail(error);
        return data || { shop_open: false };
      },
      async collections() {
        const { data, error } = await sb.from('collections').select('*').order('sort').order('name');
        if (error) fail(error);
        return data;
      },
      async products({ all = false } = {}) {
        let q = sb.from('products').select(PRODUCT_SELECT);
        if (!all) q = q.eq('status', 'live');
        const { data, error } = await q;
        if (error) fail(error);
        return sortProducts(data);
      },
    };

    const orders = {
      async place({ items, shipping, payment_method, coupon_code }) {
        const { data, error } = await sb.rpc('place_order', {
          items: items.map((i) => ({ variant_id: i.variantId, qty: i.qty })), shipping, payment_method,
          // Only sent when used, so checkout keeps working before supabase/coupons.sql is run.
          ...(coupon_code ? { coupon_code } : {}),
        });
        if (error) fail(error);
        return Array.isArray(data) ? data[0] : data;
      },
      async mine() {
        const me = await user();
        if (!me) return [];
        const { data, error } = await sb.from('orders').select(ORDER_SELECT).eq('user_id', me.id).order('created_at', { ascending: false });
        if (error) fail(error);
        return data.map(sortOrder);
      },
      async cancel(id) {
        const { error } = await sb.rpc('cancel_order', { order_id: id });
        if (error) fail(error);
      },
    };

    // Coupons on the customer's account, and checking a code against the bag.
    const coupons = {
      async mine() {
        if (!(await user())) return [];
        const { data, error } = await sb.rpc('my_coupons');
        if (error) fail(error);
        return data;
      },
      async preview(code, items) {
        const { data, error } = await sb.rpc('preview_coupon', { code, items: items.map((i) => ({ variant_id: i.variantId, qty: i.qty })) });
        if (error) fail(error);
        return Array.isArray(data) ? data[0] : data;
      },
    };

    const admin = {
      async saveCollection(c) {
        const row = { name: c.name, slug: c.slug, description: c.description || null, sort: c.sort || 0 };
        const q = c.id ? sb.from('collections').update(row).eq('id', c.id) : sb.from('collections').insert(row);
        const { data, error } = await q.select().single();
        if (error) fail(error);
        return data;
      },
      async deleteCollection(id) {
        const { error } = await sb.from('collections').delete().eq('id', id);
        if (error) fail(error);
      },
      async saveProduct(p, variants) {
        const row = {
          name: p.name, slug: p.slug, colour: p.colour || null, description: p.description || null,
          collection_id: p.collection_id || null, price_sen: p.price_sen, compare_at_sen: p.compare_at_sen ?? null,
          image_urls: p.image_urls || [], status: p.status, sort: p.sort || 0,
        };
        const q = p.id ? sb.from('products').update(row).eq('id', p.id) : sb.from('products').insert(row);
        const { data: saved, error } = await q.select().single();
        if (error) fail(error);

        const { data: existing, error: e1 } = await sb.from('product_variants').select('id').eq('product_id', saved.id);
        if (e1) fail(e1);
        const keep = variants.filter((v) => v.id).map((v) => v.id);
        const gone = existing.filter((v) => !keep.includes(v.id)).map((v) => v.id);
        if (gone.length) { const { error: e2 } = await sb.from('product_variants').delete().in('id', gone); if (e2) fail(e2); }
        for (const [i, v] of variants.entries()) {
          const vr = { product_id: saved.id, size: v.size, stock: v.stock, sku: v.sku || null, sort: i };
          const { error: e3 } = v.id
            ? await sb.from('product_variants').update(vr).eq('id', v.id)
            : await sb.from('product_variants').insert(vr);
          if (e3) fail(/duplicate key/.test(e3.message) ? 'Each size can only be listed once.' : e3);
        }
        return saved;
      },
      async deleteProduct(id) {
        const { error } = await sb.from('products').delete().eq('id', id);
        if (error) fail(error);
      },
      async uploadImage(file) {
        const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        const path = `products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error } = await sb.storage.from('product-images').upload(path, file, { cacheControl: '31536000', upsert: false, contentType: file.type });
        if (error) fail(error);
        return sb.storage.from('product-images').getPublicUrl(path).data.publicUrl;
      },
      async orders({ status } = {}) {
        let q = sb.from('orders').select(ORDER_SELECT).order('created_at', { ascending: false }).limit(500);
        if (status) q = q.eq('status', status);
        const { data, error } = await q;
        if (error) fail(error);
        return data.map(sortOrder);
      },
      async updateOrder(id, patch) {
        const { data, error } = await sb.from('orders').update(patch).eq('id', id).select(ORDER_SELECT).single();
        if (error) fail(error);
        return sortOrder(data);
      },
      async saveSettings(patch) {
        const { data, error } = await sb.from('store_settings').update(patch).eq('id', true).select().single();
        if (error) fail(error);
        return data;
      },
      async adminEmails() {
        const { data, error } = await sb.from('admin_emails').select('*').order('added_at');
        if (error) fail(error);
        return data;
      },
      async addAdminEmail(email) {
        const { error } = await sb.from('admin_emails').insert({ email: email.trim().toLowerCase() });
        if (error) fail(/duplicate/.test(error.message) ? 'That email is already an admin.' : error);
      },
      async coupons() {
        const { data, error } = await sb.from('coupons')
          .select('*, products:coupon_products(product_id), assigned:coupon_assignments(user_id), used:coupon_redemptions(id)')
          .order('created_at', { ascending: false });
        if (error) fail(error);
        // Emails of customers picked for "assigned" coupons.
        const ids = [...new Set(data.filter((c) => c.audience === 'assigned').flatMap((c) => c.assigned.map((a) => a.user_id)))];
        let emails = {};
        if (ids.length) {
          const { data: ps, error: e2 } = await sb.from('profiles').select('id, email').in('id', ids);
          if (e2) fail(e2);
          emails = Object.fromEntries(ps.map((p) => [p.id, p.email]));
        }
        return data.map((c) => ({
          ...c,
          product_ids: c.products.map((x) => x.product_id),
          emails: c.audience === 'assigned' ? c.assigned.map((a) => emails[a.user_id]).filter(Boolean) : [],
          holders: c.assigned.length,
          uses: c.used.length,
        }));
      },
      // productIds: shirts it applies to (when not all). emails: customers (when audience is 'assigned').
      // Returns { coupon, unknown: [emails with no account yet] }.
      async saveCoupon(c, { productIds = [], emails = [] } = {}) {
        const row = {
          code: c.code, description: c.description || null, percent_off: c.percent_off,
          max_discount_sen: c.max_discount_sen ?? null, min_subtotal_sen: c.min_subtotal_sen ?? null,
          audience: c.audience, applies_to_all: c.applies_to_all, uses_per_user: c.uses_per_user,
          max_uses_total: c.max_uses_total ?? null, starts_at: c.starts_at || null, ends_at: c.ends_at || null, active: c.active,
        };
        const q = c.id ? sb.from('coupons').update(row).eq('id', c.id) : sb.from('coupons').insert(row);
        const { data: saved, error } = await q.select().single();
        if (error) fail(/duplicate key/.test(error.message) ? 'Another coupon already uses that code.' : /coupons_code_check/.test(error.message) ? 'Codes use 3–30 letters, numbers, - or _ (no spaces).' : error);

        const { error: e1 } = await sb.from('coupon_products').delete().eq('coupon_id', saved.id);
        if (e1) fail(e1);
        if (!saved.applies_to_all && productIds.length) {
          const { error: e2 } = await sb.from('coupon_products').insert(productIds.map((product_id) => ({ coupon_id: saved.id, product_id })));
          if (e2) fail(e2);
        }

        let unknown = [];
        if (saved.audience === 'assigned') {
          const wanted = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
          let found = [];
          if (wanted.length) {
            const { data: ps, error: e3 } = await sb.from('profiles').select('id, email').in('email', wanted);
            if (e3) fail(e3);
            found = ps;
          }
          unknown = wanted.filter((e) => !found.some((p) => p.email === e));
          const keep = found.map((p) => p.id);
          let del = sb.from('coupon_assignments').delete().eq('coupon_id', saved.id);
          if (keep.length) del = del.not('user_id', 'in', `(${keep.join(',')})`);
          const { error: e4 } = await del;
          if (e4) fail(e4);
          if (keep.length) {
            const { error: e5 } = await sb.from('coupon_assignments').upsert(keep.map((user_id) => ({ coupon_id: saved.id, user_id })), { onConflict: 'coupon_id,user_id', ignoreDuplicates: true });
            if (e5) fail(e5);
          }
        }
        return { coupon: saved, unknown };
      },
      async deleteCoupon(id) {
        const { error } = await sb.from('coupons').delete().eq('id', id);
        if (error) fail(error);
      },
      // From the shirt editor: which "selected shirts" coupons include this shirt.
      async setProductCoupons(productId, couponIds) {
        let del = sb.from('coupon_products').delete().eq('product_id', productId);
        if (couponIds.length) del = del.not('coupon_id', 'in', `(${couponIds.join(',')})`);
        const { error } = await del;
        if (error) fail(error);
        if (couponIds.length) {
          const { error: e2 } = await sb.from('coupon_products').upsert(couponIds.map((coupon_id) => ({ coupon_id, product_id: productId })), { onConflict: 'coupon_id,product_id', ignoreDuplicates: true });
          if (e2) fail(e2);
        }
      },
      /* Announcements ("blasts") to customers who opted in. */
      async subscribers() {
        const { data, error } = await sb.from('profiles').select('email, full_name, news_opt_in_at').eq('news_opt_in', true).order('news_opt_in_at', { ascending: false });
        if (error) fail(error);
        return data;
      },
      async announcements() {
        const { data, error } = await sb.from('announcements').select('*').order('created_at', { ascending: false }).limit(50);
        if (error) fail(error);
        return data;
      },
      // email: send to subscribers. inApp: also show as a pop-up to logged-in customers.
      async sendBlast({ subject, body, link_url, link_label, email = true, inApp = true }) {
        const base = { subject, body, link_url: link_url || null, link_label: link_label || null, in_app_from: inApp ? new Date().toISOString() : null };
        if (!email) {
          // Pop-up only: nothing to email.
          const { error } = await sb.from('announcements').insert({ ...base, status: 'sent', sent_at: new Date().toISOString() });
          if (error) fail(error);
          return { sent: 0, failed: 0, recipients: 0, status: 'sent', popupOnly: true };
        }
        const { data: a, error } = await sb.from('announcements').insert(base).select().single();
        if (error) fail(error);
        const { data, error: e2 } = await sb.functions.invoke(b.BLAST_FUNCTION || 'send-blast', { body: { announcement_id: a.id } });
        if (e2) {
          let msg = '';
          try { msg = (await e2.context.json()).error; } catch (x) { /* not JSON */ }
          if (!msg && /Failed to send|not found|404|FunctionsFetchError|FunctionsRelayError/i.test(e2.name + ' ' + e2.message)) {
            msg = `The email function “${b.BLAST_FUNCTION || 'send-blast'}” wasn’t found in Supabase (see README → Announcements). Your announcement was saved as a draft.`;
          }
          await sb.from('announcements').update({ status: 'failed', error: msg || e2.message }).eq('id', a.id).eq('status', 'draft');
          fail(msg || e2.message);
        }
        return data; // { sent, failed, recipients, status }
      },
      async setPopup(id, on) {
        const { error } = await sb.from('announcements').update({ in_app_from: on ? new Date().toISOString() : null }).eq('id', id);
        if (error) fail(error);
      },
      async deleteAnnouncement(id) {
        const { error } = await sb.from('announcements').delete().eq('id', id);
        if (error) fail(error);
      },
      async removeAdminEmail(email) {
        const { error } = await sb.from('admin_emails').delete().eq('email', email);
        if (error) fail(error);
      },

      /* Finance: every order (for reports), people, cost prices, collaborators. */
      async allOrders() {
        const all = [];
        for (let from = 0; ; from += 1000) {
          const { data, error } = await sb.from('orders').select('*, items:order_items(*)').order('created_at', { ascending: false }).range(from, from + 999);
          if (error) fail(error);
          all.push(...data);
          if (data.length < 1000) return all;
        }
      },
      async people() {
        const all = [];
        for (let from = 0; ; from += 1000) {
          const { data, error } = await sb.from('profiles').select('id, email, full_name, created_at, news_opt_in, role').order('created_at', { ascending: false }).range(from, from + 999);
          if (error) fail(error);
          all.push(...data);
          if (data.length < 1000) return all;
        }
      },
      async costs() {
        const { data, error } = await sb.from('product_costs').select('product_id, cost_sen');
        if (error) fail(/product_costs/.test(error.message) ? 'Run supabase/finance.sql in Supabase first (see README → Reports).' : error);
        return Object.fromEntries(data.map((r) => [r.product_id, r.cost_sen]));
      },
      // Production cost of each sold line, saved when it sold: { order_item_id: unit_cost_sen }.
      async itemCosts() {
        const out = {};
        for (let from = 0; ; from += 1000) {
          const { data, error } = await sb.from('order_item_costs').select('order_item_id, unit_cost_sen').range(from, from + 999);
          if (error) fail(/order_item_costs/.test(error.message) ? 'Run the latest supabase/finance.sql in Supabase (see README → Reports).' : error);
          data.forEach((r) => (out[r.order_item_id] = r.unit_cost_sen));
          if (data.length < 1000) return out;
        }
      },
      async saveCost(productId, sen) {
        const q = sen == null
          ? sb.from('product_costs').delete().eq('product_id', productId)
          : sb.from('product_costs').upsert({ product_id: productId, cost_sen: sen, updated_at: new Date().toISOString() });
        const { error } = await q;
        if (error) fail(/product_costs/.test(error.message) ? 'Shirt saved, but the cost price needs supabase/finance.sql to be run first.' : error);
      },
      async collaborators() {
        const { data, error } = await sb.from('collaborators').select('*, links:collaborator_collections(collection_id)').order('created_at');
        if (error) fail(/collaborator/.test(error.message) ? 'Run supabase/finance.sql in Supabase first (see README → Reports).' : error);
        return data.map(({ links, ...c }) => ({ ...c, collection_ids: (links || []).map((l) => l.collection_id) }));
      },
      async saveCollaborator(c, collectionIds) {
        const row = { name: c.name.trim(), email: c.email.trim().toLowerCase(), share_percent: Number(c.share_percent) || 0, share_basis: c.share_basis === 'sales' ? 'sales' : 'profit', note: c.note || null, active: c.active !== false };
        const q = c.id ? sb.from('collaborators').update(row).eq('id', c.id) : sb.from('collaborators').insert(row);
        const { data, error } = await q.select().single();
        if (error) fail(/duplicate/.test(error.message) ? 'That email is already a collaborator.' : /share_basis/.test(error.message) ? 'Run the latest supabase/finance.sql in Supabase first (it adds the profit split).' : /email_check|check constraint/.test(error.message) ? 'Check the email address.' : error);
        const { error: e1 } = await sb.from('collaborator_collections').delete().eq('collaborator_id', data.id);
        if (e1) fail(e1);
        if (collectionIds.length) {
          const { error: e2 } = await sb.from('collaborator_collections').insert(collectionIds.map((id) => ({ collaborator_id: data.id, collection_id: id })));
          if (e2) fail(e2);
        }
        return data;
      },
      async deleteCollaborator(id) {
        const { error } = await sb.from('collaborators').delete().eq('id', id);
        if (error) fail(error);
      },
      async collabStatement(id, from, to) {
        const { data, error } = await sb.rpc('collab_statement', { cid: id, date_from: from.toISOString(), date_to: to.toISOString() });
        if (error) fail(error);
        return data;
      },
    };

    // The newest announcement pop-up for logged-in customers (or null).
    const news = {
      async latest() {
        if (!(await user())) return null;
        const { data, error } = await sb.rpc('latest_announcement');
        if (error) return null; // before announcements.sql is updated: no pop-up
        return (Array.isArray(data) ? data[0] : data) || null;
      },
    };

    // Collaborator accounts: their own collections' sales only.
    const collab = {
      async me() {
        const u = await user();
        if (!u) return null;
        const { data, error } = await sb.from('collaborators').select('*').eq('email', u.email.toLowerCase()).maybeSingle();
        if (error || !data) return null; // not a collaborator (or finance.sql not run yet)
        const { data: ok } = await sb.rpc('is_collaborator');
        return ok ? data : null;
      },
      async statement(from, to) {
        const { data, error } = await sb.rpc('my_collab_statement', { date_from: from.toISOString(), date_to: to.toISOString() });
        if (error) fail(error);
        return data;
      },
    };

    return { auth, shop, orders, coupons, news, collab, admin, client: sb };
  }

  let impl;
  try {
    impl = mode === 'supabase' ? supabaseBackend() : mode === 'demo' ? MINOX.demoBackend({ local, sortProducts, friendly }) : offlineBackend();
  } catch (e) {
    console.error('Backend failed to start, falling back to offline mode:', e);
    impl = offlineBackend();
  }

  MINOX.api = { mode, cart, local, friendly, ...impl };
})();
