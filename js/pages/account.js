/* Account page: log in / sign up / reset password, order tracking, profile. */
(function () {
  const { config: cfg, api, ui } = MINOX;
  const { $, $$, esc, money, date, toast, status, steps, payLabel, orderNo, trackUrl } = ui;
  ui.doodleBg();
  ui.demoBanner();

  const params = new URLSearchParams(location.search);
  let notify = params.get('notify') === '1';
  const notice = (html, err) => { const n = $('#noticeBanner'); n.hidden = false; n.classList.toggle('err', !!err); n.innerHTML = html; };
  const next = params.get('next');
  // Only allow going on to one of our own pages after logging in.
  const safeNext = next && /^[a-z]+\.html(#[a-z]+)?$/.test(next) ? next : null;
  const show = (id) => ['authView', 'resetView', 'meView'].forEach((v) => ($('#' + v).hidden = v !== id));
  const setMsg = (el, text, err) => { el.textContent = text || ''; el.classList.toggle('err', !!err); };
  const busy = (form, on) => $$('button', form).forEach((b) => (b.disabled = on));

  $('#helpMail').href = 'mailto:' + cfg.contactEmail;
  $('#helpMail').textContent = cfg.contactEmail;

  /* --- Signed out ----------------------------------------------------------- */
  function tab(name) {
    $$('#authPanel .tab').forEach((t) => { const on = t.dataset.tab === name; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
    $('#authPanel .tabs').hidden = name === 'forgot';
    $$('#authPanel [data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== name));
    setMsg($('#authMsg'), '');
  }
  $$('#authPanel [data-tab]').forEach((t) => t.addEventListener('click', () => tab(t.dataset.tab)));
  $$('#authPanel [data-tab-go]').forEach((t) => t.addEventListener('click', () => tab(t.dataset.tabGo)));

  async function submit(form, fn) {
    busy(form, true);
    setMsg($('#authMsg'), 'One moment…');
    try { await fn(new FormData(form)); }
    catch (e) { setMsg($('#authMsg'), e.message, true); }
    finally { busy(form, false); }
  }
  $('#loginForm').addEventListener('submit', (e) => {
    e.preventDefault();
    submit(e.target, async (f) => { await api.auth.signIn(f.get('email'), f.get('password')); afterLogin(); });
  });
  $('#signupForm').addEventListener('submit', (e) => {
    e.preventDefault();
    submit(e.target, async (f) => {
      const r = await api.auth.signUp({ name: f.get('name').trim(), email: f.get('email').trim(), password: f.get('password'), news: f.get('news') === 'on' });
      if (r.needsConfirm) {
        tab('login');
        setMsg($('#authMsg'), 'Check your inbox: we sent a confirmation link to ' + f.get('email') + '. Not there? Look in your Spam or Promotions folder (and mark it “Not spam”). Open the link, then log in here.');
      } else afterLogin(true);
    });
  });
  $('#forgotForm').addEventListener('submit', (e) => {
    e.preventDefault();
    submit(e.target, async (f) => {
      await api.auth.resetPassword(f.get('email').trim());
      setMsg($('#authMsg'), 'If there is an account for that email, a reset link is on its way.');
    });
  });
  function afterLogin(isNew) {
    if (safeNext) { location.href = safeNext; return; }
    toast(isNew ? 'Welcome to MINOX.' : 'Welcome back.');
    render();
  }

  /* --- New password (from the email link) ------------------------------------ */
  $('#resetForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    busy(e.target, true);
    try {
      await api.auth.updatePassword(f.get('password'));
      history.replaceState(null, '', 'account.html');
      toast('Password saved.');
      render();
    } catch (err) { setMsg($('#resetMsg'), err.message, true); }
    finally { busy(e.target, false); }
  });

  /* --- Signed in ------------------------------------------------------------- */
  function mtab(name) {
    $$('[data-mtab]').forEach((t) => { const on = t.dataset.mtab === name; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
    $$('[data-mpane]').forEach((p) => (p.hidden = p.dataset.mpane !== name));
  }
  $$('[data-mtab]').forEach((t) => t.addEventListener('click', () => mtab(t.dataset.mtab)));

  function orderHtml(o, openIt) {
    const cancelled = o.status === 'cancelled';
    const at = steps.indexOf(o.status);
    const url = trackUrl(o.courier, o.tracking_no);
    return `
    <details class="order" ${openIt ? 'open' : ''}>
      <summary>
        <div><h3>${orderNo(o)}</h3><p class="small muted">${date(o.created_at)} · ${o.items.reduce((n, i) => n + i.qty, 0)} item(s)</p></div>
        <span class="badge s-${esc(o.status)}">${esc(status[o.status] || o.status)}</span>
        <b>${money(o.total_sen)}</b>
      </summary>
      <div class="order-body">
        ${cancelled ? '<p class="small"><b>This order was cancelled.</b></p>' : `
        <ol class="track" aria-label="Order progress">
          ${steps.map((s, i) => `<li class="${i <= at ? 'done' : ''} ${i === at ? 'now' : ''}" ${i === at ? 'aria-current="step"' : ''}>${esc(status[s])}</li>`).join('')}
        </ol>`}
        ${o.status === 'pending_payment' ? `<div class="banner soft"><b>Payment: ${esc(payLabel(o.payment_method))}</b><span class="small">${esc(cfg.paymentNote)}</span></div>` : ''}
        ${o.tracking_no ? `<div class="banner"><b>On its way${o.courier ? ' with ' + esc(o.courier) : ''}</b><span>Tracking number: <b>${esc(o.tracking_no)}</b>${url ? ` · <a href="${esc(url)}" target="_blank" rel="noopener" style="text-decoration:underline">Track parcel →</a>` : ''}</span></div>` : ''}
        <div class="split2">
          <div>
            <p class="tiny muted">Items</p>
            <div class="items mt" style="margin-top:8px">
              ${o.items.map((i) => `<div class="item"><span>${i.qty} × ${esc(i.product_name)}${i.colour ? ' — ' + esc(i.colour) : ''} <span class="muted">(${esc(i.size)})</span></span><span>${money(i.unit_price_sen * i.qty)}</span></div>`).join('')}
            </div>
            <div class="totals mt">
              <div><span>Subtotal</span><span>${money(o.subtotal_sen)}</span></div>
              ${o.discount_sen ? `<div class="discount"><span>Coupon ${esc(o.coupon_code || '')}</span><span>− ${money(o.discount_sen)}</span></div>` : ''}
              <div><span>Delivery</span><span>${o.shipping_sen ? money(o.shipping_sen) : 'Free'}</span></div>
              <div class="grand"><span>Total</span><span>${money(o.total_sen)}</span></div>
            </div>
          </div>
          <div>
            <p class="tiny muted">Delivering to</p>
            <p class="small" style="margin-top:8px">${esc(o.ship_name)} · ${esc(o.ship_phone)}<br>${esc(o.ship_line1)}${o.ship_line2 ? '<br>' + esc(o.ship_line2) : ''}<br>${esc(o.ship_postcode)} ${esc(o.ship_city)}, ${esc(o.ship_state)}</p>
            <p class="tiny muted mt">History</p>
            <ul class="timeline" style="margin-top:8px">
              ${o.events.map((e) => `<li><time>${date(e.created_at, true)}</time><span>${esc(status[e.status] || e.status)}${e.note && e.note !== 'Order placed' ? ' — ' + esc(e.note) : ''}</span></li>`).join('')}
            </ul>
          </div>
        </div>
        <div class="row">
          ${o.status !== 'cancelled' ? `<button class="btn btn-sm" type="button" data-invoice="${esc(o.id)}">${o.payment_status === 'paid' ? 'Download receipt (PDF)' : 'Download invoice (PDF)'}</button>` : ''}
          ${o.status === 'pending_payment' ? `<button class="btn btn-sm btn-danger" data-cancel="${esc(o.id)}">Cancel this order</button>` : ''}
        </div>
      </div>
    </details>`;
  }

  let myOrders = [];
  async function renderOrders(openNo) {
    const list = $('#orderList');
    try {
      const orders = (myOrders = await api.orders.mine());
      list.innerHTML = orders.length
        ? orders.map((o, i) => orderHtml(o, openNo ? String(o.order_no) === openNo : i === 0)).join('')
        : `<div class="panel empty-note"><p><b>No orders yet.</b></p><p class="small mt" style="margin-top:6px">When you buy something it shows up here, with tracking.</p><p class="mt"><a class="btn btn-dark" href="index.html#shop">Go to the shop</a></p></div>`;
    } catch (e) { list.innerHTML = `<div class="banner err">${esc(e.message)}</div>`; }
  }
  $('#orderList').addEventListener('click', async (e) => {
    const inv = e.target.closest('[data-invoice]');
    if (inv) {
      const o = myOrders.find((x) => x.id === inv.dataset.invoice);
      try { if (o) MINOX.pdf.invoice(o); } catch (err) { toast(err.message); }
      return;
    }
    const b = e.target.closest('[data-cancel]');
    if (!b || !confirm('Cancel this order? The items go back into stock.')) return;
    b.disabled = true;
    try { await api.orders.cancel(b.dataset.cancel); toast('Order cancelled.'); renderOrders(); }
    catch (err) { toast(err.message); b.disabled = false; }
  });

  $('#profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    busy(e.target, true);
    try {
      const home = {};
      ['home_line1', 'home_line2', 'home_city', 'home_postcode', 'home_state'].forEach((k) => (home[k] = (f.get(k) || '').trim() || null));
      if (home.home_postcode && !/^[0-9]{5}$/.test(home.home_postcode)) throw new Error('Postcode must be 5 digits.');
      if (Object.values(home).some(Boolean) && !(home.home_line1 && home.home_postcode && home.home_city && home.home_state)) {
        throw new Error('Please fill in address, postcode, city and state — or leave the home address empty.');
      }
      const p = await api.auth.updateProfile({ full_name: f.get('full_name').trim() || null, phone: f.get('phone').trim() || null, news_opt_in: f.get('news') === 'on', ...home });
      setMsg($('#profileMsg'), 'Saved.');
      $('#meHello').textContent = 'Hi, ' + ((p.full_name || '').split(' ')[0] || 'there') + '.';
    } catch (err) { setMsg($('#profileMsg'), err.message, true); }
    finally { busy(e.target, false); }
  });
  $('#passwordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    busy(e.target, true);
    try { await api.auth.updatePassword(new FormData(e.target).get('password')); setMsg($('#passwordMsg'), 'Password changed.'); e.target.reset(); }
    catch (err) { setMsg($('#passwordMsg'), err.message, true); }
    finally { busy(e.target, false); }
  });
  $('#logoutBtn').addEventListener('click', async () => { await api.auth.signOut(); toast('Logged out.'); render(); });

  /* --- Which view ----------------------------------------------------------- */
  async function render() {
    let me = null;
    try { me = await api.auth.user(); } catch (e) { console.error(e); }
    $('#loading').hidden = true;
    if (me && params.get('reset')) { show('resetView'); return; }
    if (!me) {
      show('authView');
      if (api.mode === 'offline') { $('#offlineNote').hidden = false; $('#authPanel').hidden = true; $('#authLead').hidden = true; }
      if (safeNext === 'checkout.html') $('#authLead').textContent = 'Log in or create an account to check out. It takes a minute.';
      if (params.get('tab') === 'signup') {
        tab('signup');
        const pct = (cfg.signupOffer || {}).percent;
        if (pct && api.mode !== 'offline') $('#authLead').textContent = `Create your free account — your ${pct}% welcome coupon is added automatically.`;
      }
      // From a "Notify me" button: they asked to hear from us, so tick the box for them.
      if (notify && api.mode !== 'offline') {
        tab('signup');
        $('#signupForm').news.checked = true;
        $('#authLead').innerHTML = 'Sign up and <b>we’ll notify you when we have a big announcement</b> — collaborations, new drops and more.'
          + ((cfg.signupOffer || {}).percent ? ` You also get ${cfg.signupOffer.percent}% off your first order.` : '');
      }
      if (api.mode === 'demo') setMsg($('#authMsg'), `Demo: sign up with ${cfg.adminEmail} to try the admin page, or any other email to shop as a customer.`);
      return;
    }
    show('meView');
    $('#meEmail').textContent = me.email;
    $('#meHello').textContent = 'Hi, ' + ((me.full_name || '').split(' ')[0] || 'there') + '.';
    $('#adminBtn').hidden = $('#adminLink').hidden = me.role !== 'admin';
    if (api.collab) api.collab.me().then((c) => { $('#partnerBtn').hidden = !c; }).catch(() => {});
    const f = $('#profileForm');
    f.full_name.value = me.full_name || '';
    f.phone.value = me.phone || '';
    f.news.checked = !!me.news_opt_in;
    if (f.home_state.options.length < 2) f.home_state.insertAdjacentHTML('beforeend', cfg.states.map((s) => `<option>${esc(s)}</option>`).join(''));
    ['home_line1', 'home_line2', 'home_city', 'home_postcode', 'home_state'].forEach((k) => (f[k].value = me[k] || ''));
    // Logged in and pressed "Notify me": turn announcements on.
    if (notify) {
      notify = false;
      history.replaceState(null, '', location.pathname + location.hash);
      if (!me.news_opt_in) {
        try { await api.auth.updateProfile({ news_opt_in: true }); f.news.checked = true; } catch (e) { console.error(e); }
      }
      notice('<b>You’re on the list.</b><span class="small">We’ll email you when we have a big announcement — collaborations, new drops and more. You can turn this off in My details.</span>');
    }
    const placed = params.get('placed');
    if (placed) {
      $('#placedBanner').hidden = false;
      $('#placedBanner').innerHTML = `<b>Thank you! Order MX-${esc(placed)} is placed.</b><span class="small">${esc(cfg.paymentNote)} You can follow it below.</span>`;
    }
    if (location.hash === '#details') mtab('details');
    renderOrders(placed);
    renderCoupons();
  }

  async function renderCoupons() {
    try {
      const list = await api.coupons.mine();
      $('#couponSec').hidden = !list.length;
      $('#couponList').innerHTML = list.map((c) => `
        <div class="ticket">
          <b class="pct">${c.percent_off}% off</b>
          <span class="small">${esc(c.description || '')}</span>
          <code>${esc(c.code)}</code>
          <small>${[c.uses_left > 1 ? c.uses_left + ' uses left' : 'One-time use', c.min_subtotal_sen ? 'min. spend ' + money(c.min_subtotal_sen) : '', c.max_discount_sen ? 'up to ' + money(c.max_discount_sen) + ' off' : '', c.applies_to_all ? '' : 'selected shirts', c.ends_at ? 'until ' + date(c.ends_at) : ''].filter(Boolean).join(' · ')}</small>
        </div>`).join('');
    } catch (e) { $('#couponSec').hidden = true; }
  }
  api.auth.onChange((event) => { if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') render(); });

  // One-click unsubscribe from the link at the bottom of an announcement email.
  (async () => {
    const token = params.get('unsubscribe');
    if (token) {
      history.replaceState(null, '', location.pathname);
      try {
        await api.auth.unsubscribe(token);
        notice('<b>You’re unsubscribed.</b><span class="small">You won’t get MINOX announcements any more. Changed your mind? Turn them back on in My details.</span>');
      } catch (e) { notice(`<b>Couldn’t unsubscribe.</b><span class="small">${esc(e.message)} Email ${esc(cfg.contactEmail)} and we’ll remove you.</span>`, true); }
    }
    render();
  })();
})();
