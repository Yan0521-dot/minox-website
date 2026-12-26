/* ==========================================================================
   Service layer — the ONLY place the UI asks for data.
   Today every call is answered locally (mock). When the backend exists,
   replace the mock branch of each function with the fetch() shown beside it;
   the UI code does not need to change.
   ========================================================================== */
window.MINOX = window.MINOX || {};

(function () {
  const cfg = MINOX.config;
  const wait = (v) => new Promise((r) => setTimeout(() => r(v), 120));

  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem('minox.' + key); return v ? JSON.parse(v) : fallback; }
      catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem('minox.' + key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ }
    },
  };

  async function http(path, options = {}) {
    const res = await fetch(cfg.api.BASE_URL + path, {
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      ...options,
    });
    if (!res.ok) throw new Error((await res.text()) || res.statusText);
    return res.json();
  }

  const shopClosed = { ok: false, reason: 'coming_soon' };

  /* --- Products --------------------------------------------------------- */
  const products = {
    list() {
      if (cfg.api.USE_MOCK) return wait(MINOX.products);
      return http('/products');                          // GET /api/products
    },
    get(id) {
      if (cfg.api.USE_MOCK) return wait(MINOX.products.find((p) => p.id === id) || null);
      return http('/products/' + encodeURIComponent(id)); // GET /api/products/:id
    },
  };

  /* --- Auth ------------------------------------------------------------- */
  const auth = {
    current() { return store.get('user', null); },
    async login(email, password) {
      if (!cfg.features.SHOP_OPEN) return shopClosed;
      if (cfg.api.USE_MOCK) { const user = { email }; store.set('user', user); return { ok: true, user }; }
      const user = await http('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      store.set('user', user); return { ok: true, user };
    },
    async signup(name, email, password) {
      if (!cfg.features.SHOP_OPEN) return shopClosed;
      if (cfg.api.USE_MOCK) { const user = { name, email }; store.set('user', user); return { ok: true, user }; }
      const user = await http('/auth/signup', { method: 'POST', body: JSON.stringify({ name, email, password }) });
      store.set('user', user); return { ok: true, user };
    },
    async logout() {
      if (!cfg.api.USE_MOCK) await http('/auth/logout', { method: 'POST' });
      store.set('user', null); return { ok: true };
    },
  };

  /* --- Cart (kept in the browser until checkout) ------------------------ */
  const cart = {
    items() { return store.get('cart', []); },
    count() { return cart.items().reduce((n, i) => n + i.qty, 0); },
    add(productId, size, qty = 1) {
      if (!cfg.features.SHOP_OPEN) return shopClosed;
      const items = cart.items();
      const hit = items.find((i) => i.productId === productId && i.size === size);
      hit ? (hit.qty += qty) : items.push({ productId, size, qty });
      store.set('cart', items); return { ok: true, items };
    },
    remove(productId, size) {
      store.set('cart', cart.items().filter((i) => !(i.productId === productId && i.size === size)));
    },
    clear() { store.set('cart', []); },
  };

  /* --- Orders & payment ------------------------------------------------- */
  // Payment is created on the server (never in the browser). The server talks to
  // a Malaysian gateway (e.g. Billplz, ToyyibPay, iPay88, Razer, Stripe FPX)
  // and returns a redirect URL for FPX / Touch 'n Go / DuitNow.
  const orders = {
    async checkout(shippingDetails, paymentMethod) {
      if (!cfg.features.SHOP_OPEN) return shopClosed;
      return http('/orders', {                             // POST /api/orders
        method: 'POST',
        body: JSON.stringify({ items: cart.items(), shipping: shippingDetails, paymentMethod }),
      }); // -> { orderId, paymentUrl }  then: location.href = paymentUrl
    },
  };

  MINOX.api = { products, auth, cart, orders, store };
})();
