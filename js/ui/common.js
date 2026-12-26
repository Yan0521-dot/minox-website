/* ==========================================================================
   Shared UI helpers for every page (home, account, checkout, admin).
   ========================================================================== */
window.MINOX = window.MINOX || {};

MINOX.ui = (function () {
  const cfg = MINOX.config;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (sen) => (sen == null ? 'Price TBA' : `${cfg.currency.symbol} ${(sen / 100).toFixed(2)}`);
  const date = (iso, withTime) => new Date(iso).toLocaleString('en-MY', withTime
    ? { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
  const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

  function toast(m) {
    let t = $('#toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.append(t); }
    t.textContent = m; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3600);
  }

  const status = {
    pending_payment: 'Waiting for payment',
    paid: 'Paid',
    packing: 'Packing',
    shipped: 'Shipped',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
  };
  const steps = ['pending_payment', 'paid', 'packing', 'shipped', 'delivered'];
  const payLabel = (id) => (cfg.paymentMethods.find((m) => m.id === id) || { label: id }).label;
  const orderNo = (o) => 'MX-' + o.order_no;

  // Tracking links for common Malaysian couriers (opens the courier's own tracking page).
  function trackUrl(courier, no) {
    const c = String(courier || '').toLowerCase();
    const n = encodeURIComponent(no || '');
    if (!no) return null;
    if (c.includes('j&t') || c.includes('jnt')) return 'https://www.jtexpress.my/tracking/' + n;
    if (c.includes('pos')) return 'https://tracking.pos.com.my/tracking/' + n;
    if (c.includes('ninja')) return 'https://www.ninjavan.co/en-my/tracking?id=' + n;
    if (c.includes('dhl')) return 'https://www.dhl.com/my-en/home/tracking.html?tracking-id=' + n;
    if (c.includes('city')) return 'https://www.citylinkexpress.com/tracking-result/?track0=' + n;
    if (c.includes('gdex')) return 'https://gdexpress.com/tracking/?consignmentno=' + n;
    return 'https://www.tracking.my/track/' + n;
  }

  // Product picture: first photo if there is one, otherwise the doodle tee.
  const toneOf = (c) => (/black/i.test(c || '') ? 'black' : /stone|grey|gray|beige|sand/i.test(c || '') ? 'stone' : 'white');
  function pic(p, cls = '') {
    const src = (p.image_urls || [])[0];
    return src
      ? `<img class="${cls}" src="${esc(src)}" alt="${esc(p.name)}${p.colour ? ' in ' + esc(p.colour) : ''}" loading="lazy">`
      : `<div class="${cls} tee-art">${MINOX.doodles ? MINOX.doodles.tee(toneOf(p.colour)) : ''}</div>`;
  }
  const stockOf = (p) => (p.variants || []).reduce((n, v) => n + v.stock, 0);

  // The sample line-up (js/data/content.js) shown as "coming soon" until real products are live.
  const samples = () => (MINOX.products || []).map((p, i) => ({
    id: p.id, name: p.name, slug: p.id, colour: p.colour, description: '', collection_id: null,
    collection: { name: p.line }, price_sen: p.price, compare_at_sen: null, image_urls: [], status: 'live', sort: i,
    variants: p.sizes.map((s, j) => ({ id: p.id + ':' + s, size: s, stock: 0, sort: j })), sample: true,
  }));

  // Faint doodle background for the account / checkout / admin pages.
  function doodleBg() {
    const d = MINOX.doodles;
    if (d) document.documentElement.style.setProperty('--doodle-dark', d.toUrl(d.pattern('#000000', 520, 5, 13)));
  }

  // Small banner while running in demo mode.
  function demoBanner() {
    if (MINOX.api.mode !== 'demo' || $('.demo-flag')) return;
    const d = document.createElement('div');
    d.className = 'demo-flag';
    d.innerHTML = 'Demo mode — accounts and orders are saved in this browser only.';
    document.body.prepend(d);
  }

  return { $, $$, esc, money, date, slugify, toast, status, steps, payLabel, orderNo, trackUrl, pic, toneOf, stockOf, samples, demoBanner, doodleBg };
})();
