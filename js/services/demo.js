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
    };
  }
  const db = () => local.get(KEY, null) || (local.set(KEY, seed()), local.get(KEY));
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
    async signUp({ name, email, password }) {
      email = String(email).trim().toLowerCase();
      if (password.length < 8) no('Password needs at least 8 characters.');
      write((d) => {
        if (d.users.some((u) => u.email === email)) no('There is already an account with this email. Try logging in.');
        const id = uid();
        d.users.push({ id, email, pw: scramble(password) });
        d.profiles.push({ id, email, full_name: name || null, phone: null, role: d.adminEmails.some((a) => a.email === email) ? 'admin' : 'customer', created_at: now() });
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
    async updateProfile({ full_name, phone }) {
      return later(write((d) => Object.assign(d.profiles.find((p) => p.id === session()), { full_name, phone })));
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

  const orders = {
    async place({ items, shipping, payment_method }) {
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
        const east = ['Sabah', 'Sarawak', 'Labuan'].includes(s.state);
        const st = d.settings;
        const ship = st.free_shipping_over_sen != null && sub >= st.free_shipping_over_sen ? 0 : east ? st.shipping_east_sen : st.shipping_west_sen;
        const o = {
          id: uid(), order_no: d.nextOrderNo++, user_id: u.id, email: u.email, status: 'pending_payment', payment_method,
          payment_status: 'unpaid', payment_ref: null, subtotal_sen: sub, shipping_sen: ship, total_sen: sub + ship,
          ship_name: s.name.trim(), ship_phone: s.phone.trim(), ship_line1: s.line1.trim(), ship_line2: (s.line2 || '').trim() || null,
          ship_city: s.city.trim(), ship_postcode: s.postcode.trim(), ship_state: s.state, ship_country: 'Malaysia',
          customer_note: (s.note || '').trim() || null, courier: null, tracking_no: null, admin_note: null, stock_restored: false,
          created_at: now(), updated_at: now(),
        };
        d.orders.push(o);
        lines.forEach((l) => {
          l.v.stock -= l.qty;
          d.items.push({ id: uid(), order_id: o.id, product_id: l.p.id, variant_id: l.v.id, product_name: l.p.name, colour: l.p.colour, size: l.v.size, unit_price_sen: l.p.price_sen, qty: l.qty });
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
    async removeAdminEmail(email) {
      needAdmin();
      write((d) => {
        d.adminEmails = d.adminEmails.filter((a) => a.email !== email);
        d.profiles.forEach((p) => { if (p.email === email) p.role = 'customer'; });
      });
    },
    // Demo only: start again from the sample data.
    async resetDemo() { local.set(KEY, seed()); local.set('demo.session', null); changed('SIGNED_OUT'); },
  };

  return { auth, shop, orders, admin };
};
