/* ==========================================================================
   Demo backend — same functions as Supabase, saved in this browser only.
   Used for trying the shop, accounts and admin page before the database is
   set up (config.backend.MODE = 'demo', or add ?demo to the address).
   It follows the same rules as supabase/schema.sql: prices and stock are
   checked when the order is placed, only admins can change products, etc.
   ========================================================================== */
window.MINOX = window.MINOX || {};

MINOX.demoBackend = function ({ local, sortProducts }) {
  const cfg = MINOX.config;
  const KEY = 'demo.db';
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));
  const now = () => new Date().toISOString();
  const later = (v) => new Promise((r) => setTimeout(() => r(structuredClone(v)), 120));
  const no = (m) => { throw new Error(m); };
  // Not real security — this is a demo saved in one browser.
  const scramble = (s) => [...s].reduce((h, c) => ((h << 5) - h + c.charCodeAt(0)) | 0, 7).toString(36);

  function seed() {
    const drop = { id: uid(), name: 'Drop 001 — The Doodle', slug: 'drop-001', description: 'Minimal tees, loud margins.', sort: 0, created_at: now() };
    const ess = { id: uid(), name: 'Essentials', slug: 'essentials', description: 'Everyday basics.', sort: 1, created_at: now() };
    const prices = { 'Doodle Tee': 6900, 'Essential Oversized Tee': 5900, 'Essential Long-sleeve': 7900 };
    const products = [], variants = [];
    (MINOX.products || []).forEach((p, i) => {
      const id = uid();
      products.push({
        id, name: p.name, slug: p.id, colour: p.colour, description: 'Heavyweight cotton, relaxed fit. Printed in Malaysia.',
        collection_id: p.line === 'Essentials' ? ess.id : drop.id, price_sen: prices[p.name] || 6900, compare_at_sen: null,
        image_urls: [], status: 'live', sort: i, created_at: now(), updated_at: now(),
      });
      p.sizes.forEach((s, j) => variants.push({ id: uid(), product_id: id, size: s, stock: s === 'XS' ? 0 : 3 + j * 2, sku: null, sort: j }));
    });
    return {
      users: [], profiles: [], adminEmails: [{ email: cfg.adminEmail.toLowerCase(), added_at: now() }],
      settings: { id: true, shop_open: true, shipping_west_sen: 800, shipping_east_sen: 1500, free_shipping_over_sen: null, updated_at: now() },
      collections: [drop, ess], products, variants, orders: [], items: [], events: [], nextOrderNo: 1001,
      coupons: [welcomeCoupon()], redemptions: [],
    };
  }
  function welcomeCoupon() {
    return {
      id: uid(), code: 'WELCOME20', description: 'Welcome to MINOX — 20% off your first order', percent_off: 20,
      max_discount_sen: null, min_subtotal_sen: null, audience: 'new_signup', applies_to_all: true, uses_per_user: 1,
      max_uses_total: null, starts_at: null, ends_at: null, active: true, created_at: now(), product_ids: [], user_ids: [],
    };
  }
  const db = () => {
    let d = local.get(KEY, null);
    if (!d) { local.set(KEY, seed()); d = local.get(KEY); }
    if (!d.coupons) { // demo data saved before coupons existed
      const w = welcomeCoupon();
      w.user_ids = d.profiles.map((p) => p.id);
      d.coupons = [w]; d.redemptions = [];
      local.set(KEY, d);
    }
    return d;
  };
  const write = (fn) => { const d = db(); const r = fn(d); local.set(KEY, d); return r; };

  const session = () => local.get('demo.session', null);
  const me = () => { const s = session(); return s ? db().profiles.find((p) => p.id === s) || null : null; };
  const isAdmin = () => (me() || {}).role === 'admin';
  const needAdmin = () => { if (!isAdmin()) no('You don’t have permission to do that.'); };
  const listeners = new Set();
  const changed = (event) => listeners.forEach((fn) => setTimeout(() => fn(event)));

  const withProduct = (d, p) => ({
    ...p,
    collection: d.collections.find((c) => c.id === p.collection_id) || null,
    variants: d.variants.filter((v) => v.product_id === p.id),
  });
  const withOrder = (d, o) => ({
    ...o,
    items: d.items.filter((i) => i.order_id === o.id),
    events: d.events.filter((e) => e.order_id === o.id),
  });
  const addEvent = (d, orderId, status, note) => d.events.push({ id: d.events.length + 1, order_id: orderId, status, note: note || null, created_at: now() });

  const auth = {
    user: async () => later(me()),
    onChange(fn) { listeners.add(fn); },
    async signUp({ name, email, password, news }) {
      email = String(email).trim().toLowerCase();
      if (password.length < 8) no('Password needs at least 8 characters.');
      write((d) => {
        if (d.users.some((u) => u.email === email)) no('There is already an account with this email. Try logging in.');
        const id = uid();
        d.users.push({ id, email, pw: scramble(password) });
        d.profiles.push({ id, email, full_name: name || null, phone: null, role: d.adminEmails.some((a) => a.email === email) ? 'admin' : 'customer', created_at: now(), news_opt_in: !!news, news_opt_in_at: news ? now() : null, unsub_token: uid() });
        d.coupons.filter((c) => c.audience === 'new_signup' && c.active && (!c.ends_at || new Date(c.ends_at) > new Date())).forEach((c) => c.user_ids.push(id));
        local.set('demo.session', id);
      });
      changed('SIGNED_IN');
      return later({ needsConfirm: false });
    },
    async signIn(email, password) {
      email = String(email).trim().toLowerCase();
      const u = db().users.find((x) => x.email === email && x.pw === scramble(password));
      if (!u) no('Email or password is not right.');
      local.set('demo.session', u.id);
      changed('SIGNED_IN');
      return later(me());
    },
    async signOut() { local.set('demo.session', null); changed('SIGNED_OUT'); },
    async resetPassword() { return later(null); },
    async updatePassword(password) {
      if (password.length < 8) no('Password needs at least 8 characters.');
      write((d) => { d.users.find((u) => u.id === session()).pw = scramble(password); });
    },
    async updateProfile(fields) {
      return later(write((d) => {
        const p = d.profiles.find((x) => x.id === session());
        if (fields.home_postcode && !/^[0-9]{5}$/.test(fields.home_postcode)) no('Postcode must be 5 digits.');
        ['full_name', 'phone', ...['home_line1', 'home_line2', 'home_city', 'home_postcode', 'home_state']].forEach((k) => { if (fields[k] !== undefined) p[k] = fields[k]; });
        if (fields.news_opt_in !== undefined) {
          if (fields.news_opt_in && !p.news_opt_in) p.news_opt_in_at = now();
          p.news_opt_in = !!fields.news_opt_in;
        }
        return p;
      }));
    },
    async unsubscribe(token) {
      write((d) => {
        const p = d.profiles.find((x) => x.unsub_token && x.unsub_token === token);
        if (!p) no('This unsubscribe link is not valid any more.');
        p.news_opt_in = false;
      });
    },
  };

  const shop = {
    settings: async () => later(db().settings),
    collections: async () => later([...db().collections].sort((a, c) => a.sort - c.sort || a.name.localeCompare(c.name))),
    async products({ all = false } = {}) {
      const d = db();
      return later(sortProducts(d.products.filter((p) => p.status === 'live' || (all && isAdmin())).map((p) => withProduct(d, p))));
    },
  };

  // lines: [{ product_id, amount_sen }] — same rules as coupon_discount() in supabase/coupons.sql.
  function discountFor(d, c, userId, lines) {
    const t = new Date();
    if (!c.active || (c.starts_at && new Date(c.starts_at) > t)) no('This coupon is not active');
    if (c.ends_at && new Date(c.ends_at) <= t) no('This coupon has expired');
    if (c.audience !== 'everyone' && !c.user_ids.includes(userId)) no('This coupon is not available on your account');
    const used = d.redemptions.filter((r) => r.coupon_id === c.id);
    if (used.filter((r) => r.user_id === userId).length >= c.uses_per_user) no('You have already used this coupon');
    if (c.max_uses_total && used.length >= c.max_uses_total) no('This coupon has been fully used');
    const eligible = lines.filter((l) => c.applies_to_all || c.product_ids.includes(l.product_id)).reduce((n, l) => n + l.amount_sen, 0);
    if (!eligible) no('This coupon doesn’t apply to the shirts in your bag');
    if (c.min_subtotal_sen && eligible < c.min_subtotal_sen) no(`Spend at least RM ${(c.min_subtotal_sen / 100).toFixed(2)} on eligible shirts to use this coupon`);
    let disc = Math.floor((eligible * c.percent_off) / 100);
    if (c.max_discount_sen) disc = Math.min(disc, c.max_discount_sen);
    return disc;
  }
  const findCoupon = (d, code) => {
    const c = d.coupons.find((x) => x.code === String(code || '').trim().toUpperCase());
    if (!c) no('That coupon code doesn’t exist');
    return c;
  };
  const linesOf = (d, items) => items.map((it) => {
    const v = d.variants.find((x) => x.id === it.variantId);
    const p = v && d.products.find((x) => x.id === v.product_id && x.status === 'live');
    return p ? { product_id: p.id, amount_sen: p.price_sen * Math.max(0, Math.min(20, it.qty)) } : null;
  }).filter(Boolean);

  const coupons = {
    async mine() {
      const u = me();
      if (!u) return [];
      const d = db();
      const t = new Date();
      return later(d.coupons
        .filter((c) => c.user_ids.includes(u.id) && c.active && (!c.ends_at || new Date(c.ends_at) > t))
        .map((c) => ({ ...c, uses_left: c.uses_per_user - d.redemptions.filter((r) => r.coupon_id === c.id && r.user_id === u.id).length }))
        .filter((c) => c.uses_left > 0)
        .sort((a, c) => c.percent_off - a.percent_off));
    },
    async preview(code, items) {
      const u = me();
      if (!u) no('Please log in to use a coupon');
      const d = db();
      const c = findCoupon(d, code);
      return later({ coupon_code: c.code, description: c.description, percent_off: c.percent_off, discount_sen: discountFor(d, c, u.id, linesOf(d, items)) });
    },
  };

  // Same as order_home_address() in supabase/addresses.sql.
  const homeAddress = (p) => (p && (p.home_line1 || '').trim()
    ? [p.home_line1, (p.home_line2 || '').trim(), [p.home_postcode, p.home_city].filter(Boolean).join(' '), p.home_state].filter(Boolean).join('\n')
    : null);

  const orders = {
    async place({ items, shipping, payment_method, coupon_code }) {
      const u = me();
      if (!u) no('Please log in to place an order');
      const s = shipping || {};
      const r = write((d) => {
        if (!d.settings.shop_open) no('The shop is not open yet');
        if (!items.length) no('Your bag is empty');
        if (!cfg.paymentMethods.some((m) => m.id === payment_method)) no('Choose a payment method');
        if (!['name', 'phone', 'line1', 'city', 'state'].every((k) => String(s[k] || '').trim()) || !/^[0-9]{5}$/.test(String(s.postcode || '').trim())) no('Please fill in the full delivery address');
        const lines = items.map((it) => {
          const v = d.variants.find((x) => x.id === it.variantId);
          const p = v && d.products.find((x) => x.id === v.product_id);
          if (!v || !p || p.status !== 'live') no('An item in your bag is no longer available');
          if (!(it.qty >= 1 && it.qty <= 20)) no('Quantity must be between 1 and 20');
          return { v, p, qty: it.qty };
        });
        // Same variant twice in one order counts together.
        const need = {};
        lines.forEach((l) => (need[l.v.id] = (need[l.v.id] || 0) + l.qty));
        lines.forEach((l) => { if (l.v.stock < need[l.v.id]) no(`${l.p.name} (${l.v.size}) has only ${l.v.stock} left`); });
        const sub = lines.reduce((n, l) => n + l.p.price_sen * l.qty, 0);
        const coupon = coupon_code ? findCoupon(d, coupon_code) : null;
        const disc = coupon ? discountFor(d, coupon, u.id, lines.map((l) => ({ product_id: l.p.id, amount_sen: l.p.price_sen * l.qty }))) : 0;
        const east = ['Sabah', 'Sarawak', 'Labuan'].includes(s.state);
        const st = d.settings;
        const ship = st.free_shipping_over_sen != null && sub - disc >= st.free_shipping_over_sen ? 0 : east ? st.shipping_east_sen : st.shipping_west_sen;
        const o = {
          id: uid(), order_no: d.nextOrderNo++, user_id: u.id, email: u.email, status: 'pending_payment', payment_method,
          payment_status: 'unpaid', payment_ref: null, subtotal_sen: sub, discount_sen: disc, coupon_code: coupon ? coupon.code : null, shipping_sen: ship, total_sen: sub - disc + ship,
          ship_name: s.name.trim(), ship_phone: s.phone.trim(), ship_line1: s.line1.trim(), ship_line2: (s.line2 || '').trim() || null,
          ship_city: s.city.trim(), ship_postcode: s.postcode.trim(), ship_state: s.state, ship_country: 'Malaysia',
          customer_note: (s.note || '').trim() || null, courier: null, tracking_no: null, admin_note: null, stock_restored: false,
          home_address: homeAddress(d.profiles.find((x) => x.id === u.id)),
          created_at: now(), updated_at: now(),
        };
        d.orders.push(o);
        if (coupon) d.redemptions.push({ id: d.redemptions.length + 1, coupon_id: coupon.id, user_id: u.id, order_id: o.id, discount_sen: disc, created_at: now() });
        lines.forEach((l) => {
          l.v.stock -= l.qty;
          const itemId = uid();
          if (d.costs && d.costs[l.p.id] != null) { d.itemCosts = d.itemCosts || {}; d.itemCosts[itemId] = d.costs[l.p.id]; }
          d.items.push({ id: itemId, order_id: o.id, product_id: l.p.id, variant_id: l.v.id, collection_id: l.p.collection_id || null, product_name: l.p.name, colour: l.p.colour, size: l.v.size, unit_price_sen: l.p.price_sen, qty: l.qty });
        });
        addEvent(d, o.id, 'pending_payment', 'Order placed');
        return { id: o.id, order_no: o.order_no, total_sen: o.total_sen };
      });
      return later(r);
    },
    async mine() {
      const u = me();
      if (!u) return [];
      const d = db();
      return later(d.orders.filter((o) => o.user_id === u.id).reverse().map((o) => withOrder(d, o)));
    },
    async cancel(id) {
      const u = me();
      write((d) => {
        const o = d.orders.find((x) => x.id === id && u && x.user_id === u.id && x.status === 'pending_payment');
        if (!o) no('This order can no longer be cancelled');
        setStatus(d, o, 'cancelled');
      });
    },
  };

  function setStatus(d, o, status) {
    if (o.status === status) return;
    if (o.status === 'cancelled') no('A cancelled order cannot be reopened. Ask the customer to order again.');
    o.status = status;
    o.updated_at = now();
    addEvent(d, o.id, status, status === 'shipped' && o.tracking_no ? [o.courier, o.tracking_no].filter(Boolean).join(' ') : null);
    if (status === 'cancelled' && !o.stock_restored) {
      d.items.filter((i) => i.order_id === o.id).forEach((i) => { const v = d.variants.find((x) => x.id === i.variant_id); if (v) v.stock += i.qty; });
      o.stock_restored = true;
    }
    if (status === 'cancelled') d.redemptions = d.redemptions.filter((r) => r.order_id !== o.id);
  }

  const admin = {
    async saveCollection(c) {
      needAdmin();
      return later(write((d) => {
        if (d.collections.some((x) => x.slug === c.slug && x.id !== c.id)) no('Another item already uses that link name. Change the name slightly.');
        const row = { name: c.name, slug: c.slug, description: c.description || null, sort: c.sort || 0 };
        if (c.id) return Object.assign(d.collections.find((x) => x.id === c.id), row);
        const n = { id: uid(), created_at: now(), ...row };
        d.collections.push(n);
        return n;
      }));
    },
    async deleteCollection(id) {
      needAdmin();
      write((d) => {
        d.collections = d.collections.filter((c) => c.id !== id);
        d.products.forEach((p) => { if (p.collection_id === id) p.collection_id = null; });
      });
    },
    async saveProduct(p, variants) {
      needAdmin();
      return later(write((d) => {
        if (d.products.some((x) => x.slug === p.slug && x.id !== p.id)) no('Another item already uses that link name. Change the name slightly.');
        const sizes = variants.map((v) => v.size);
        if (new Set(sizes).size !== sizes.length) no('Each size can only be listed once.');
        if (!(p.price_sen >= 0)) no('Enter a price.');
        const row = {
          name: p.name, slug: p.slug, colour: p.colour || null, description: p.description || null, collection_id: p.collection_id || null,
          price_sen: p.price_sen, compare_at_sen: p.compare_at_sen ?? null, image_urls: p.image_urls || [], status: p.status, sort: p.sort || 0, updated_at: now(),
        };
        let saved;
        if (p.id) saved = Object.assign(d.products.find((x) => x.id === p.id), row);
        else { saved = { id: uid(), created_at: now(), ...row }; d.products.push(saved); }
        const keep = variants.filter((v) => v.id).map((v) => v.id);
        d.variants = d.variants.filter((v) => v.product_id !== saved.id || keep.includes(v.id));
        variants.forEach((v, i) => {
          const vr = { product_id: saved.id, size: v.size, stock: Math.max(0, v.stock | 0), sku: v.sku || null, sort: i };
          if (v.id) Object.assign(d.variants.find((x) => x.id === v.id), vr);
          else d.variants.push({ id: uid(), ...vr });
        });
        return saved;
      }));
    },
    async deleteProduct(id) {
      needAdmin();
      write((d) => {
        d.products = d.products.filter((p) => p.id !== id);
        d.variants = d.variants.filter((v) => v.product_id !== id);
      });
    },
    async uploadImage(file) {
      needAdmin();
      // Shrinks the photo so it fits in browser storage.
      const url = URL.createObjectURL(file);
      try {
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That file is not an image.')); i.src = url; });
        const scale = Math.min(1, 900 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', 0.82);
      } finally { URL.revokeObjectURL(url); }
    },
    async orders({ status } = {}) {
      needAdmin();
      const d = db();
      return later(d.orders.filter((o) => !status || o.status === status).reverse().map((o) => withOrder(d, o)));
    },
    async updateOrder(id, patch) {
      needAdmin();
      return later(write((d) => {
        const o = d.orders.find((x) => x.id === id);
        const { status, ...rest } = patch;
        Object.assign(o, rest, { updated_at: now() });
        if (status) setStatus(d, o, status);
        return withOrder(d, o);
      }));
    },
    async saveSettings(patch) {
      needAdmin();
      return later(write((d) => Object.assign(d.settings, patch, { updated_at: now() })));
    },
    async adminEmails() { needAdmin(); return later(db().adminEmails); },
    async addAdminEmail(email) {
      needAdmin();
      email = email.trim().toLowerCase();
      write((d) => {
        if (d.adminEmails.some((a) => a.email === email)) no('That email is already an admin.');
        d.adminEmails.push({ email, added_at: now() });
        d.profiles.forEach((p) => { if (p.email === email) p.role = 'admin'; });
      });
    },
    async coupons() {
      needAdmin();
      const d = db();
      return later([...d.coupons].reverse().map((c) => ({
        ...c,
        emails: c.audience === 'assigned' ? c.user_ids.map((id) => (d.profiles.find((p) => p.id === id) || {}).email).filter(Boolean) : [],
        holders: c.user_ids.length,
        uses: d.redemptions.filter((r) => r.coupon_id === c.id).length,
      })));
    },
    async saveCoupon(c, { productIds = [], emails = [] } = {}) {
      needAdmin();
      if (!/^[A-Z0-9_-]{3,30}$/.test(c.code || '')) no('Codes use 3–30 letters, numbers, - or _ (no spaces).');
      if (!(c.percent_off >= 1 && c.percent_off <= 100)) no('Discount must be between 1% and 100%.');
      return later(write((d) => {
        if (d.coupons.some((x) => x.code === c.code && x.id !== c.id)) no('Another coupon already uses that code.');
        const row = {
          code: c.code, description: c.description || null, percent_off: c.percent_off, max_discount_sen: c.max_discount_sen ?? null,
          min_subtotal_sen: c.min_subtotal_sen ?? null, audience: c.audience, applies_to_all: c.applies_to_all, uses_per_user: c.uses_per_user,
          max_uses_total: c.max_uses_total ?? null, starts_at: c.starts_at || null, ends_at: c.ends_at || null, active: c.active,
        };
        let saved = c.id && d.coupons.find((x) => x.id === c.id);
        if (saved) Object.assign(saved, row);
        else { saved = { id: uid(), created_at: now(), user_ids: [], ...row }; d.coupons.push(saved); }
        saved.product_ids = saved.applies_to_all ? [] : [...productIds];
        let unknown = [];
        if (saved.audience === 'assigned') {
          const wanted = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
          const found = d.profiles.filter((p) => wanted.includes(p.email));
          unknown = wanted.filter((e) => !found.some((p) => p.email === e));
          saved.user_ids = found.map((p) => p.id);
        }
        return { coupon: saved, unknown };
      }));
    },
    async deleteCoupon(id) {
      needAdmin();
      write((d) => { d.coupons = d.coupons.filter((c) => c.id !== id); d.redemptions = d.redemptions.filter((r) => r.coupon_id !== id); });
    },
    async setProductCoupons(productId, couponIds) {
      needAdmin();
      write((d) => d.coupons.forEach((c) => {
        const has = c.product_ids.includes(productId);
        if (couponIds.includes(c.id) && !has) c.product_ids.push(productId);
        if (!couponIds.includes(c.id) && has) c.product_ids = c.product_ids.filter((x) => x !== productId);
      }));
    },
    async subscribers() {
      needAdmin();
      return later(db().profiles.filter((p) => p.news_opt_in).map((p) => ({ email: p.email, full_name: p.full_name, news_opt_in_at: p.news_opt_in_at })));
    },
    async announcements() {
      needAdmin();
      return later([...(db().announcements || [])].reverse());
    },
    // Demo: nothing is emailed; the announcement is recorded as if it was sent.
    async sendBlast({ subject, body, link_url, link_label, email = true, inApp = true }) {
      needAdmin();
      if (!String(subject || '').trim() || !String(body || '').trim()) no('Add a subject and a message.');
      if (link_url && !/^https?:\/\//.test(link_url)) no('The button link must start with https://');
      return later(write((d) => {
        const n = email ? d.profiles.filter((p) => p.news_opt_in).length : 0;
        if (email && !n) no('Nobody has signed up for announcements yet.');
        d.announcements = d.announcements || [];
        d.announcements.push({ id: uid(), subject, body, link_url: link_url || null, link_label: link_label || null, status: 'sent', recipients: n, sent: n, error: null, created_at: now(), sent_at: now(), in_app_from: inApp ? now() : null });
        return { sent: n, failed: 0, recipients: n, status: 'sent', popupOnly: !email };
      }));
    },
    async setPopup(id, on) {
      needAdmin();
      write((d) => { const a = (d.announcements || []).find((x) => x.id === id); if (a) a.in_app_from = on ? now() : null; });
    },
    async deleteAnnouncement(id) {
      needAdmin();
      write((d) => { d.announcements = (d.announcements || []).filter((a) => a.id !== id); });
    },
    async removeAdminEmail(email) {
      needAdmin();
      write((d) => {
        d.adminEmails = d.adminEmails.filter((a) => a.email !== email);
        d.profiles.forEach((p) => { if (p.email === email) p.role = 'customer'; });
      });
    },
    // Demo only: start again from the sample data.
    /* Finance */
    async allOrders() { needAdmin(); const d = db(); return later([...d.orders].sort((a, c) => new Date(c.created_at) - new Date(a.created_at)).map((o) => ({ ...o, items: d.items.filter((i) => i.order_id === o.id) }))); },
    async people() { needAdmin(); return later(db().profiles.map(({ id, email, full_name, created_at, news_opt_in, role }) => ({ id, email, full_name, created_at, news_opt_in, role }))); },
    async costs() { needAdmin(); return later({ ...(db().costs || {}) }); },
    async itemCosts() { needAdmin(); return later({ ...(db().itemCosts || {}) }); },
    async saveCost(productId, sen) {
      needAdmin();
      write((d) => { d.costs = d.costs || {}; if (sen == null) delete d.costs[productId]; else d.costs[productId] = sen; });
    },
    async collaborators() { needAdmin(); return later((db().collaborators || []).map((c) => ({ ...c, collection_ids: [...(c.collection_ids || [])] }))); },
    async saveCollaborator(c, collectionIds) {
      needAdmin();
      const email = String(c.email || '').trim().toLowerCase();
      if (!String(c.name || '').trim()) no('Add a name.');
      if (!/^[^@\s]+@[^@\s]+$/.test(email)) no('Check the email address.');
      const pct = Number(c.share_percent) || 0;
      if (pct < 0 || pct > 100) no('Share must be between 0 and 100%.');
      return later(write((d) => {
        d.collaborators = d.collaborators || [];
        if (d.collaborators.some((x) => x.email === email && x.id !== c.id)) no('That email is already a collaborator.');
        let row = d.collaborators.find((x) => x.id === c.id);
        if (!row) { row = { id: uid(), created_at: now() }; d.collaborators.push(row); }
        Object.assign(row, { name: c.name.trim(), email, share_percent: pct, share_basis: c.share_basis === 'sales' ? 'sales' : 'profit', note: c.note || null, active: c.active !== false, collection_ids: [...collectionIds] });
        return { ...row };
      }));
    },
    async deleteCollaborator(id) { needAdmin(); write((d) => { d.collaborators = (d.collaborators || []).filter((c) => c.id !== id); }); },
    async collabStatement(id, from, to) { needAdmin(); return later(statementFor(db(), id, from, to)); },
    async resetDemo() { local.set(KEY, seed()); local.set('demo.session', null); changed('SIGNED_OUT'); },
  };

  // Same rules as collab_statement_for() in finance.sql.
  function statementFor(d, id, from, to) {
    const c = (d.collaborators || []).find((x) => x.id === id);
    if (!c) return { collaborator: null, collections: [], lines: [] };
    const cols = d.collections.filter((x) => (c.collection_ids || []).includes(x.id));
    const lines = [];
    d.orders.filter((o) => o.payment_status === 'paid' && o.status !== 'cancelled' && new Date(o.created_at) >= from && new Date(o.created_at) < to)
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
      .forEach((o) => d.items.filter((i) => i.order_id === o.id && (c.collection_ids || []).includes(i.collection_id)).forEach((i) => {
        const gross = i.unit_price_sen * i.qty;
        const unit = d.itemCosts && d.itemCosts[i.id] != null ? d.itemCosts[i.id] : d.costs && d.costs[i.product_id] != null ? d.costs[i.product_id] : null;
        lines.push({ order_no: o.order_no, date: o.created_at, collection_id: i.collection_id, product: i.product_name, colour: i.colour, size: i.size, qty: i.qty, gross_sen: gross, discount_sen: o.subtotal_sen > 0 ? Math.round((o.discount_sen || 0) * gross / o.subtotal_sen) : 0, cost_sen: unit == null ? null : unit * i.qty });
      }));
    return { collaborator: { id: c.id, name: c.name, share_percent: c.share_percent, share_basis: c.share_basis || 'profit' }, collections: cols.map((x) => ({ id: x.id, name: x.name })), lines };
  }
  const collab = {
    async me() {
      const u = me();
      if (!u) return null;
      const c = (db().collaborators || []).find((x) => x.email === u.email && x.active !== false);
      return later(c ? { id: c.id, name: c.name, email: c.email, share_percent: c.share_percent, share_basis: c.share_basis || 'profit' } : null);
    },
    async statement(from, to) {
      const c = await collab.me();
      if (!c) no('This account is not a MINOX collaborator');
      return later(statementFor(db(), c.id, from, to));
    },
  };

  const news = {
    async latest() {
      if (!me()) return null;
      const month = Date.now() - 30 * 864e5;
      const list = (db().announcements || []).filter((a) => a.in_app_from && a.status !== 'draft' && new Date(a.in_app_from).getTime() > month);
      list.sort((a, c) => new Date(c.in_app_from) - new Date(a.in_app_from));
      const a = list[0];
      return later(a ? { id: a.id, subject: a.subject, body: a.body, link_url: a.link_url, link_label: a.link_label, published_at: a.in_app_from } : null);
    },
  };

  return { auth, shop, orders, coupons, news, collab, admin };
};
