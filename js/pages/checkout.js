/* Checkout: delivery address, payment method, order summary, place order. */
(function () {
  const { config: cfg, api, ui } = MINOX;
  const { $, $$, esc, money, pic } = ui;
  ui.doodleBg();
  ui.demoBanner();

  const form = $('#checkoutForm');
  let settings = {};
  let lines = [];
  let applied = null; // { coupon_code, discount_sen, percent_off, description }

  const stop = (html) => { $('#loading').hidden = true; $('#stop').hidden = false; $('#stop').innerHTML = `<div class="panel narrow" style="margin:0">${html}</div>`; };

  // Delivery price follows the same rule as place_order() in the database.
  const east = (state) => ['Sabah', 'Sarawak', 'Labuan'].includes(state);
  function shipping(sub, state) {
    if (settings.free_shipping_over_sen != null && sub >= settings.free_shipping_over_sen) return 0;
    if (!state) return null;
    return east(state) ? settings.shipping_east_sen : settings.shipping_west_sen;
  }

  function renderSummary() {
    const ok = lines.filter((l) => l.ok);
    const sub = ok.reduce((t, l) => t + l.product.price_sen * l.qty, 0);
    const disc = applied ? applied.discount_sen : 0;
    const ship = shipping(sub - disc, form.state.value);
    $('#sumLines').innerHTML = lines.map((l) => (l.ok ? `
      <div class="sum-line">
        <div class="bag-pic">${pic(l.product)}</div>
        <div><b>${esc(l.product.name)}</b><p class="small muted">${esc(l.product.colour || '')}${l.product.colour ? ' · ' : ''}${esc(l.variant.size)} · Qty ${l.qty}</p>
          ${l.qty > l.variant.stock ? `<p class="small warn">Only ${l.variant.stock} left. Change it in your bag.</p>` : ''}</div>
        <b>${money(l.product.price_sen * l.qty)}</b>
      </div>` : `<div class="sum-line"><div></div><p class="small warn">An item is no longer available and will be removed.</p><span></span></div>`)).join('');
    $('#sumSub').textContent = money(sub);
    $('#sumShip').textContent = ship == null ? 'Choose your state' : ship === 0 ? 'Free' : money(ship);
    $('#sumDiscRow').hidden = !applied;
    if (applied) {
      $('#sumDiscLabel').textContent = `Coupon ${applied.coupon_code} (${applied.percent_off}%)`;
      $('#sumDisc').textContent = '− ' + money(disc);
    }
    $('#sumTotal').textContent = money(sub - disc + (ship || 0));
    const tooMany = ok.some((l) => l.qty > l.variant.stock);
    $('#placeBtn').disabled = !ok.length || tooMany;
  }

  async function start() {
    let me;
    try {
      me = await api.auth.user();
      [settings] = await Promise.all([api.shop.settings()]);
    } catch (e) { return stop(`<p class="banner err">${esc(e.message)}</p>`); }

    if (!settings.shop_open || api.mode === 'offline') {
      return stop('<h2>The shop opens soon.</h2><p class="small">Follow @minox.label on TikTok and Instagram to hear first.</p><p class="mt"><a class="btn btn-dark" href="index.html">Back to MINOX</a></p>');
    }
    if (!me) {
      return stop('<h2>Log in to check out</h2><p class="small">You need an account so you can track your order. It takes a minute.</p><p class="mt row"><a class="btn btn-dark" href="account.html?next=checkout.html">Log in or sign up</a><a class="btn" href="index.html#shop">Back to shop</a></p>');
    }
    const products = await api.shop.products();
    lines = api.cart.detail(products);
    // Quietly drop items that are no longer for sale.
    lines.filter((l) => !l.ok).forEach((l) => api.cart.remove(l.variantId));
    if (!lines.some((l) => l.ok)) {
      return stop('<h2>Your bag is empty.</h2><p class="mt"><a class="btn btn-dark" href="index.html#shop">Go to the shop</a></p>');
    }

    $('#stateSel').insertAdjacentHTML('beforeend', cfg.states.map((s) => `<option>${esc(s)}</option>`).join(''));
    $('#payOpts').innerHTML = cfg.paymentMethods.map((m, i) => `
      <label class="pay-opt"><input type="radio" name="payment" value="${esc(m.id)}" ${i === 0 ? 'checked' : ''}> ${esc(m.label)}</label>`).join('');
    $('#payNote').textContent = cfg.paymentNote;

    // Fill in what we know: the home address in My details first,
    // otherwise the last address used on this device.
    const saved = api.local.get('address', {});
    const home = me.home_line1 ? { line1: me.home_line1, line2: me.home_line2, postcode: me.home_postcode, city: me.home_city, state: me.home_state } : saved;
    form.name.value = saved.name || me.full_name || '';
    form.phone.value = me.phone || saved.phone || '';
    ['line1', 'line2', 'postcode', 'city', 'state'].forEach((k) => { if (home[k]) form[k].value = home[k]; });
    if (me.home_line1) $('#homeNote').hidden = false;

    $('#loading').hidden = true;
    form.hidden = false;
    renderSummary();
    renderMyCoupons();
  }

  form.state.addEventListener('change', renderSummary);

  /* --- Coupons --------------------------------------------------------------- */
  const bagItems = () => api.cart.items().map((i) => ({ variantId: i.variantId, qty: i.qty }));
  async function renderMyCoupons() {
    try {
      const mine = await api.coupons.mine();
      $('#myCoupons').innerHTML = mine.length
        ? '<p class="tiny muted">Your coupons</p>' + mine.map((c) => `<button type="button" class="coupon-chip" data-code="${esc(c.code)}"><b>${esc(c.code)}</b> · ${c.percent_off}% off${c.uses_left > 1 ? ` · ${c.uses_left} uses left` : ''}</button>`).join('')
        : '';
      // Use the best coupon straight away.
      if (mine.length && !applied) applyCoupon(mine[0].code, true);
    } catch (e) { /* coupons are optional */ }
  }
  async function applyCoupon(code, quiet) {
    code = String(code || '').trim().toUpperCase();
    const msg = $('#couponMsg');
    msg.classList.remove('err');
    if (!code) { applied = null; renderSummary(); msg.textContent = ''; return; }
    $('#applyCoupon').disabled = true;
    try {
      applied = await api.coupons.preview(code, bagItems());
      $('#couponInput').value = applied.coupon_code;
      msg.textContent = `${applied.coupon_code} applied — you save ${money(applied.discount_sen)}.`;
      $('#applyCoupon').textContent = 'Remove';
      $('#applyCoupon').dataset.remove = '1';
    } catch (e) {
      applied = null;
      if (!quiet) { msg.textContent = e.message; msg.classList.add('err'); }
    } finally { $('#applyCoupon').disabled = false; }
    $$('.coupon-chip').forEach((b) => b.setAttribute('aria-pressed', !!applied && b.dataset.code === applied.coupon_code));
    renderSummary();
  }
  $('#applyCoupon').addEventListener('click', () => {
    if ($('#applyCoupon').dataset.remove) {
      delete $('#applyCoupon').dataset.remove;
      $('#applyCoupon').textContent = 'Apply';
      $('#couponInput').value = '';
      applyCoupon('');
      $$('.coupon-chip').forEach((b) => b.setAttribute('aria-pressed', 'false'));
      return;
    }
    applyCoupon($('#couponInput').value);
  });
  $('#couponInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(e.target.value); } });
  $('#couponInput').addEventListener('input', () => { if ($('#applyCoupon').dataset.remove) { delete $('#applyCoupon').dataset.remove; $('#applyCoupon').textContent = 'Apply'; applied = null; renderSummary(); } });
  $('#myCoupons').addEventListener('click', (e) => { const b = e.target.closest('[data-code]'); if (b) applyCoupon(b.dataset.code); });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#placeMsg');
    msg.classList.remove('err');
    if (!form.checkValidity()) {
      const bad = form.querySelector(':invalid');
      msg.textContent = bad.name === 'postcode' ? 'Postcode should be 5 digits.' : 'Please fill in: ' + bad.closest('label').firstChild.textContent.trim().toLowerCase() + '.';
      msg.classList.add('err');
      bad.focus();
      return;
    }
    const f = new FormData(form);
    const shippingInfo = Object.fromEntries(['name', 'phone', 'line1', 'line2', 'city', 'postcode', 'state', 'note'].map((k) => [k, String(f.get(k) || '').trim()]));
    $('#placeBtn').disabled = true;
    msg.textContent = 'Placing your order…';
    try {
      const items = api.cart.items().map((i) => ({ variantId: i.variantId, qty: i.qty }));
      const order = await api.orders.place({ items, shipping: shippingInfo, payment_method: f.get('payment'), coupon_code: applied ? applied.coupon_code : null });
      const { note, ...address } = shippingInfo;
      api.local.set('address', address);
      api.cart.clear();
      location.href = 'account.html?placed=' + encodeURIComponent(order.order_no) + '#orders';
    } catch (err) {
      msg.textContent = err.message;
      msg.classList.add('err');
      $('#placeBtn').disabled = false;
      // Stock may have changed; refresh the summary.
      try { lines = api.cart.detail(await api.shop.products()); renderSummary(); } catch (x) { /* keep the message */ }
    }
  });

  start();
})();
