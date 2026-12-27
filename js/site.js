/* ==========================================================================
   MINOX — page rendering and interactions.
   Content comes from js/data/*, data access goes through MINOX.api.
   ========================================================================== */
(function () {
  const { config: cfg, api, doodles } = MINOX;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const star = `<svg viewBox="0 0 60 60"><path d="${doodles.paths[0]}"/></svg>`;
  const icons = {
    tiktok: '<svg viewBox="0 0 24 24" class="fill"><path d="M16.6 3c.3 2.5 1.8 4.1 4.3 4.3v3.1c-1.5.1-2.9-.4-4.2-1.2v5.9c0 4.1-3.6 6.9-7.4 5.9-4.7-1.3-5.4-7.9-1-10 1.1-.5 2.2-.6 3.5-.4v3.2c-.4-.1-.8-.2-1.2-.1-1.9.2-2.9 2.3-1.7 3.9 1.2 1.5 4 .9 4.1-1.6V3z"/></svg>',
    instagram: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r=".6" class="dot"/></svg>',
  };

  const { toast, money, pic, stockOf } = MINOX.ui;
  MINOX.ui.demoBanner();
  async function copy(text, done) {
    try { await navigator.clipboard.writeText(text); done('Copied to clipboard.'); }
    catch (e) { done('Copy didn’t work here — the address is ' + cfg.contactEmail); }
  }

  /* --- Doodles, tickers, tees ------------------------------------------ */
  const rs = document.documentElement.style;
  rs.setProperty('--doodle-light', doodles.toUrl(doodles.pattern('#ffffff')));
  rs.setProperty('--doodle-dark', doodles.toUrl(doodles.pattern('#000000', 520, 5, 13)));

  const msgs = ['Drop 001 — the doodle — coming soon', 'Follow @minox.label for launch day', 'Made in Malaysia', 'Impact collections give back'];
  $('#barTicker').innerHTML = Array(3).fill(msgs.map((m) => `<span>${m}</span>${star}`).join('')).join('');
  $('#marquee').innerHTML = Array(3).fill(['Minimal', 'Original', 'Quality', 'Accessible', 'Purpose'].map((m) => `<span>${m}</span>${star}`).join('')).join('');
  $('#heroArt').innerHTML = ['stone', 'white', 'black'].map((t) => `<div class="tee t-${t}">${doodles.tee(t)}</div>`).join('');
  $('#peekBlur').innerHTML = doodles.tee('white');
  $('#peekClear').innerHTML = doodles.tee('white');

  /* --- Spotlight carousel ---------------------------------------------- */
  const tones = [
    { tone: 'white', name: 'White / Black ink' },
    { tone: 'black', name: 'Black / White ink' },
    { tone: 'stone', name: 'Stone / Black ink' },
  ];
  const track = $('#spotTrack');
  track.innerHTML = tones.map((t) => `<div class="slide">${doodles.tee(t.tone)}</div>`).join('');
  let idx = 0;
  const go = (i) => { idx = (i + tones.length) % tones.length; track.scrollTo({ left: track.children[idx].offsetLeft - track.offsetLeft, behavior: 'smooth' }); };
  $('#prev').addEventListener('click', () => go(idx - 1));
  $('#next').addEventListener('click', () => go(idx + 1));
  track.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') go(idx - 1); if (e.key === 'ArrowRight') go(idx + 1); });
  const seen = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { idx = [...track.children].indexOf(e.target); $('#toneName').textContent = tones[idx].name; }
  }), { root: track, threshold: 0.6 });
  [...track.children].forEach((c) => seen.observe(c));

  /* --- About -------------------------------------------------------------- */
  $('#mission').innerHTML = MINOX.mission.map((m) => `<li><b>${esc(m.title)}</b><span>${esc(m.text)}</span></li>`).join('');
  $('#philo').innerHTML = MINOX.philosophy.map((p) => `<li><span class="letter">${esc(p.letter)}</span><div><b>${esc(p.word)}</b><span>${esc(p.text)}</span></div></li>`).join('');

  /* --- Sneak-peek lens ---------------------------------------------------- */
  const lens = $('#peekLens');
  lens.addEventListener('pointermove', (e) => {
    const r = lens.getBoundingClientRect();
    lens.style.setProperty('--x', ((e.clientX - r.left) / r.width) * 100 + '%');
    lens.style.setProperty('--y', ((e.clientY - r.top) / r.height) * 100 + '%');
    lens.classList.add('active');
  });
  lens.addEventListener('pointerleave', () => lens.classList.remove('active'));
  lens.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
    if (!step) return;
    e.preventDefault();
    const cx = parseFloat(lens.style.getPropertyValue('--x')) || 50, cy = parseFloat(lens.style.getPropertyValue('--y')) || 42;
    lens.style.setProperty('--x', Math.min(100, Math.max(0, cx + step[0])) + '%');
    lens.style.setProperty('--y', Math.min(100, Math.max(0, cy + step[1])) + '%');
    lens.classList.add('active');
  });

  /* --- Shop --------------------------------------------------------------- */
  // Products come from the database (admin page). Until something is live, the
  // sample line-up from js/data/content.js shows as "coming soon".
  let products = [];
  let shopOpen = false;
  const buyable = (p) => shopOpen && !p.sample;
  const priceHtml = (p) => (p.compare_at_sen ? `<s>${money(p.compare_at_sen)}</s> ` : '') + money(p.price_sen);

  function renderGrid() {
    $('#grid').innerHTML = products.map((p) => {
      const sold = buyable(p) && stockOf(p) === 0;
      return `
      <article class="card">
        <button class="card-img" data-open="${esc(p.id)}" aria-label="View ${esc(p.name)}">${pic(p)}${sold ? '<span class="tag">Sold out</span>' : ''}</button>
        <div class="card-meta">
          <div>
            <p class="up">${esc(p.name)}${p.colour ? ' — ' + esc(p.colour) : ''}</p>
            <p class="up muted">${buyable(p) ? priceHtml(p) : 'Coming soon'} · ${p.variants.map((v) => esc(v.size)).join(' ')}</p>
          </div>
          <button class="plus" data-open="${esc(p.id)}" aria-label="${buyable(p) ? 'Choose a size for' : 'More about'} ${esc(p.name)}">+</button>
        </div>
      </article>`;
    }).join('');
  }

  async function loadShop() {
    try {
      const [settings, live] = await Promise.all([api.shop.settings(), api.shop.products()]);
      shopOpen = !!settings.shop_open;
      products = live.length ? live : MINOX.ui.samples();
    } catch (e) {
      console.error(e);
      products = MINOX.ui.samples();
    }
    if (shopOpen && products.some((p) => !p.sample)) {
      $('#shopTitle').textContent = 'Shop the drop.';
      $('#shopNote').textContent = 'Pick your size and check out in a minute. We deliver across Malaysia, and you can track every order from your account.';
      $('#payLead').textContent = 'Pay with';
    }
    renderGrid();
    renderCart();
  }

  // Product window: photo, details and size picker.
  const pdDlg = $('#productDlg');
  function openProduct(id) {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    const can = buyable(p);
    $('#pdBody').innerHTML = `
      <div class="pd-img">${pic(p)}</div>
      <div class="pd-info">
        <p class="tiny muted">${esc((p.collection && p.collection.name) || 'MINOX')}</p>
        <h3 id="pdName">${esc(p.name)}</h3>
        ${p.colour ? `<p class="small">Colour: <b>${esc(p.colour)}</b></p>` : ''}
        <p class="pd-price">${can ? priceHtml(p) : 'Coming soon'}</p>
        ${p.description ? `<p class="small pd-desc">${esc(p.description)}</p>` : ''}
        ${can ? `
          <p class="tiny">Size</p>
          <div class="sizes" role="radiogroup" aria-label="Size">
            ${p.variants.map((v) => `<button type="button" class="size" role="radio" aria-checked="false" data-variant="${esc(v.id)}" ${v.stock > 0 ? '' : 'disabled'}>${esc(v.size)}</button>`).join('')}
          </div>
          <p class="small muted" id="pdStock" role="status">${stockOf(p) ? 'Choose your size.' : 'Sold out for now — follow us for a restock.'}</p>
          <button class="pill pill-dark" id="pdAdd" type="button" disabled>Add to bag</button>`
        : `<p class="small muted">Launching soon. Follow us to hear the moment it drops.</p><div class="social-row">${socialBtns}</div>`}
      </div>`;
    pdDlg.dataset.product = p.id;
    openDlg(pdDlg);
  }
  document.addEventListener('click', (e) => {
    const o = e.target.closest('[data-open]');
    if (o) openProduct(o.dataset.open);
  });
  $('#pdBody').addEventListener('click', (e) => {
    const p = products.find((x) => x.id === pdDlg.dataset.product);
    const size = e.target.closest('.size');
    if (size) {
      $$('.size', pdDlg).forEach((b) => b.setAttribute('aria-checked', b === size));
      const v = p.variants.find((x) => x.id === size.dataset.variant);
      $('#pdStock').textContent = v.stock <= 3 ? `Only ${v.stock} left in ${v.size}.` : `${v.size} is in stock.`;
      $('#pdAdd').disabled = false;
      $('#pdAdd').dataset.variant = v.id;
      return;
    }
    if (e.target.id === 'pdAdd') {
      const v = p.variants.find((x) => x.id === e.target.dataset.variant);
      const inBag = (api.cart.items().find((i) => i.variantId === v.id) || { qty: 0 }).qty;
      if (inBag >= v.stock) { $('#pdStock').textContent = `You already have all ${v.stock} in your bag.`; return; }
      api.cart.add(p.id, v.id, 1);
      pdDlg.close();
      toast(`${p.name} (${v.size}) added to your bag.`);
      renderCart();
      openDlg(cartDlg);
    }
  });

  const socialBtns = `
    <a class="social" href="${cfg.socials.tiktok}" target="_blank" rel="noopener">${icons.tiktok}<span>TikTok<small>@${cfg.brand.handle}</small></span></a>
    <a class="social" href="${cfg.socials.instagram}" target="_blank" rel="noopener">${icons.instagram}<span>Instagram<small>@${cfg.brand.handle}</small></span></a>`;
  $('#shopSocials').innerHTML = socialBtns;
  $('#payList').textContent = cfg.paymentMethods.map((m) => m.label).join(', ');

  /* --- News --------------------------------------------------------------- */
  const now = MINOX.journey[MINOX.journey.length - 1];
  $('#newsNow').textContent = now.what;
  $('#journey').innerHTML = MINOX.journey.map((j) => `<li><span class="up">${esc(j.when)}</span><p>${esc(j.what)}</p></li>`).join('');
  $('#roadmap').innerHTML = MINOX.roadmap.map((r, i) => `
    <div class="phase">
      <div class="track"><span style="width:${((i + 1) / MINOX.roadmap.length) * 100}%"></span></div>
      <p class="tiny muted">${esc(r.phase)}</p>
      <h4>${esc(r.title)}</h4>
      <ul>${r.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
    </div>`).join('');
  $('#channels').innerHTML = MINOX.channels.map((c, i) => `
    <li class="${i === 0 ? 'now' : ''}"><span class="tiny">${esc(c.step)}${i === 0 ? ' · launching first' : ''}</span><b>${esc(c.title)}</b><span>${esc(c.text)}</span></li>`).join('');

  /* --- Team --------------------------------------------------------------- */
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  $('#teamNote').textContent = `A team of ${words[MINOX.team.length] || MINOX.team.length}, each leading a part of the brand — from design and marketing to finance, sales, supply chain and day-to-day operations.`;
  const initials = (n) => n.split(' ').filter((w) => /^[A-Z]/.test(w) && !/^(A\/L|A\/P|Bin|Binti)$/i.test(w)).slice(0, 2).map((w) => w[0]).join('');
  $('#teamGrid').innerHTML =
    MINOX.team.map((m) => `
      <article class="member">
        <div class="ph">${m.photo
          ? `<img src="${esc(m.photo)}" alt="Portrait of ${esc(m.name)}" loading="lazy">`
          : `<span>${esc(initials(m.name))}</span><small>Photo coming soon</small>`}</div>
        <p class="up muted">${esc(m.role)}</p>
        <h3>${esc(m.name)}</h3>
        <p class="bio">${esc(m.bio)}</p>
      </article>`).join('') +
    MINOX.openRoles.map((r) => `
      <article class="member open">
        <div class="ph"><span>+</span><small>This could be you</small></div>
        <p class="up muted">Now recruiting</p>
        <h3>${esc(r.role)}</h3>
        <p class="bio">${esc(r.blurb)}</p>
      </article>`).join('');

  /* --- Collab (hidden until features.SHOW_COLLABORATORS is true) --------- */
  if (cfg.features.SHOW_COLLABORATORS) $$('[data-collab]').forEach((el) => (el.hidden = false));
  $('#ngoList').innerHTML = MINOX.collaborators.map((n) => `
    <li>
      <div><b>${esc(n.name)}</b><span class="small muted-l">${esc(n.focus)} — ${esc(n.why)}</span></div>
      <span class="status ${esc(n.status)}">${esc(MINOX.statusLabels[n.status] || n.status)}</span>
    </li>`).join('');
  $('#areas').innerHTML = MINOX.impactAreas.map((a, i) => `
    <div class="area"><svg viewBox="0 0 60 60"><path d="${doodles.paths[[12, 0, 7, 8][i % 4]]}"/></svg><b>${esc(a.title)}</b><span>${esc(a.text)}</span></div>`).join('');

  const mail = $('#mailLink');
  mail.href = 'mailto:' + cfg.contactEmail;
  mail.textContent = cfg.contactEmail;
  $$('.emailText').forEach((el) => (el.textContent = cfg.contactEmail));
  $('#copyEmail').addEventListener('click', () => copy(cfg.contactEmail, (m) => ($('#copyMsg').textContent = m)));

  $('#collabForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const name = f.get('name').trim(), msg = f.get('message').trim();
    if (!name || !msg) { toast('Please add your name and a message.'); return; }
    const subject = `${f.get('type')} — ${f.get('org') || name}`;
    const body = `Hi MINOX team,\n\n${msg}\n\n${name}${f.get('org') ? '\n' + f.get('org') : ''}`;
    const href = `mailto:${cfg.contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    $('#draftText').textContent = `To: ${cfg.contactEmail}\nSubject: ${subject}\n\n${body}`;
    $('#draftOpen').href = href;
    $('#draft').hidden = false;
    location.href = href;
  });
  $('#draftCopy').addEventListener('click', () => copy($('#draftText').textContent, toast));

  /* --- Footer ------------------------------------------------------------- */
  $('#mail').value = cfg.contactEmail;
  $('#fTiktok').href = cfg.socials.tiktok;
  $('#fInsta').href = cfg.socials.instagram;
  $('#year').textContent = new Date().getFullYear();
  $('#signup').addEventListener('submit', (e) => { e.preventDefault(); copy(cfg.contactEmail, (m) => ($('#copyNote').textContent = m)); });

  /* --- Nav ---------------------------------------------------------------- */
  const nav = $('#nav');
  const solid = () => nav.classList.toggle('solid', scrollY > 60);
  addEventListener('scroll', solid, { passive: true }); solid();
  const links = $('#navLinks'), burger = $('#burger');
  burger.addEventListener('click', () => { const o = links.classList.toggle('open'); burger.setAttribute('aria-expanded', o); nav.classList.toggle('menu', o); });
  links.addEventListener('click', (e) => { if (e.target.closest('a')) { links.classList.remove('open'); nav.classList.remove('menu'); burger.setAttribute('aria-expanded', false); } });
  const navA = $$('a', links);
  const spy = new IntersectionObserver((es) => es.forEach((en) => {
    if (en.isIntersecting) navA.forEach((a) => a.classList.toggle('here', a.getAttribute('href') === '#' + en.target.id));
  }), { rootMargin: '-45% 0px -50% 0px' });
  $$('main section[id]').forEach((s) => spy.observe(s));

  /* --- Dialogs ------------------------------------------------------------ */
  const openDlg = (d) => (d.showModal ? d.showModal() : d.setAttribute('open', ''));
  $$('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); }));

  // Team panel: every element with data-team opens it.
  const teamDlg = $('#teamDlg');
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-team]')) return;
    e.preventDefault();
    links.classList.remove('open'); nav.classList.remove('menu'); burger.setAttribute('aria-expanded', false);
    openDlg(teamDlg);
    $('.sheet-body', teamDlg).scrollTop = 0;
  });
  if (location.hash === '#team') openDlg(teamDlg);

  // Collabs teaser: "Something big is coming". Hidden once the real collab section is switched on.
  const soonDlg = $('#soonDlg');
  if (cfg.features.SHOW_COLLABORATORS) $$('[data-collab-soon]').forEach((el) => (el.hidden = true));
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-soon]')) return;
    e.preventDefault();
    links.classList.remove('open'); nav.classList.remove('menu'); burger.setAttribute('aria-expanded', false);
    openDlg(soonDlg);
  });
  if (location.hash === '#collabs' && !cfg.features.SHOW_COLLABORATORS) openDlg(soonDlg);

  // News panel: journey, five-year vision, roadmap. Every element with data-news opens it.
  const newsDlg = $('#newsDlg');
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-news]')) return;
    e.preventDefault();
    links.classList.remove('open'); nav.classList.remove('menu'); burger.setAttribute('aria-expanded', false);
    openDlg(newsDlg);
    $('.sheet-body', newsDlg).scrollTop = 0;
  });
  if (location.hash === '#news') openDlg(newsDlg);

  /* --- Bag ------------------------------------------------------------------ */
  const cartDlg = $('#cartDlg');
  function renderCart() {
    $('#cartCount').textContent = api.cart.count();
    const lines = api.cart.detail(products.filter((p) => !p.sample));
    if (!lines.length || !shopOpen) {
      $('#cartBody').innerHTML = `
        <div class="empty">
          <svg viewBox="0 0 60 60"><path d="${doodles.paths[1]}"/></svg>
          <p><b>${shopOpen ? 'Your bag is empty.' : 'The shop opens soon.'}</b></p>
          <p class="small muted">${shopOpen ? 'Find something you like in the shop.' : 'Drop 001 is on its way. Follow us so you don’t miss it.'}</p>
          ${shopOpen ? '<a class="pill pill-dark" href="#shop" data-close>Go to the shop</a>' : `<div class="social-row">${socialBtns}</div>`}
        </div>`;
      return;
    }
    const sub = lines.filter((l) => l.ok).reduce((t, l) => t + l.product.price_sen * l.qty, 0);
    $('#cartBody').innerHTML = lines.map((l) => (l.ok ? `
      <div class="bag-line">
        <div class="bag-pic">${pic(l.product)}</div>
        <div>
          <b>${esc(l.product.name)}</b>
          <p class="small muted">${esc(l.product.colour || '')}${l.product.colour ? ' · ' : ''}Size ${esc(l.variant.size)}</p>
          <div class="qty">
            <button type="button" data-qty="${esc(l.variantId)}" data-d="-1" aria-label="One less" ${l.qty <= 1 ? 'disabled' : ''}>−</button>
            <span>${l.qty}</span>
            <button type="button" data-qty="${esc(l.variantId)}" data-d="1" aria-label="One more" ${l.qty >= l.variant.stock ? 'disabled' : ''}>+</button>
          </div>
          ${l.qty > l.variant.stock ? `<p class="small warn">Only ${l.variant.stock} left — lower the quantity.</p>` : ''}
        </div>
        <div class="bag-end"><b>${money(l.product.price_sen * l.qty)}</b><button class="link" data-remove="${esc(l.variantId)}">Remove</button></div>
      </div>` : `
      <div class="bag-line gone"><div></div><div><b>No longer available</b><p class="small muted">This item was taken out of the shop.</p></div>
        <div class="bag-end"><button class="link" data-remove="${esc(l.variantId)}">Remove</button></div></div>`)).join('') + `
      <div class="bag-total"><span>Subtotal</span><b>${money(sub)}</b></div>
      <p class="small muted">Delivery is worked out at checkout.</p>
      <a class="pill pill-dark" href="checkout.html">Checkout</a>`;
  }
  $('#cartBtn').addEventListener('click', () => { renderCart(); openDlg(cartDlg); });
  $('#cartBody').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-remove]');
    if (rm) { api.cart.remove(rm.dataset.remove); renderCart(); }
    const q = e.target.closest('[data-qty]');
    if (q) {
      const item = api.cart.items().find((i) => i.variantId === q.dataset.qty);
      if (item) { api.cart.setQty(item.variantId, item.qty + Number(q.dataset.d)); renderCart(); }
    }
  });
  api.cart.onChange(() => renderCart());

  // The account icon gets a dot when signed in.
  api.auth.user().then((u) => {
    if (u) { $('#accountBtn').classList.add('signed'); $('#accountBtn').setAttribute('aria-label', 'My account'); announcement(u); }
    else signupOffer();
  }).catch(() => {});

  /* --- Announcement pop-up (logged-in customers) -----------------------------
     Shows the newest announcement posted in Admin → Blast, once per account on
     this device. Visitors who aren't logged in get the sign-up offer instead. */
  async function announcement(u) {
    const box = $('#ann');
    if (!box || !api.news) return;
    let a = null;
    try { a = await api.news.latest(); } catch (e) { return; }
    const KEY = 'ann.seen.' + u.id;
    if (!a || api.local.get(KEY, '') === a.id) return;
    $('#annTitle').textContent = a.subject;
    $('#annWhen').textContent = 'Announcement · ' + MINOX.ui.date(a.published_at);
    $('#annBody').innerHTML = esc(a.body).split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
    const go = $('#annGo');
    if (a.link_url) { go.hidden = false; go.href = a.link_url; go.textContent = a.link_label || 'Take a look'; }
    const hide = () => { box.classList.remove('in'); setTimeout(() => (box.hidden = true), 350); api.local.set(KEY, a.id); };
    $$('[data-ann-close]', box).forEach((b) => b.addEventListener('click', hide));
    go.addEventListener('click', () => api.local.set(KEY, a.id));
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
    const show = () => {
      if ($('dialog[open]')) return setTimeout(show, 2500);
      box.hidden = false;
      requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('in')));
    };
    setTimeout(show, 1800);
  }

  /* --- Sign-up offer pop-up --------------------------------------------------
     Only for visitors who are not logged in, and only where sign-up works
     (not in "offline" mode). "Maybe later" or × hides it for a few minutes,
     then it comes back, even without reloading the page. */
  function signupOffer() {
    const o = cfg.signupOffer || {};
    const box = $('#offer');
    const KEY = 'minox.offer.closed';
    if (!o.SHOW || !box || api.mode === 'offline') return;
    const snooze = (o.snoozeMinutes ?? 3) * 6e4;
    $('#offerPct').textContent = $('#offerPct2').textContent = o.percent ?? 20;
    let timer = null;
    const later = (ms) => { clearTimeout(timer); timer = setTimeout(show, ms); };
    // Don't pop up over an open panel (team, news, bag…), or while the visitor snoozed it.
    function show() {
      const left = snooze - (Date.now() - (Number(api.local.get(KEY, 0)) || 0));
      if (left > 0) return later(left + 500);
      if ($('dialog[open]')) return later(2500);
      api.auth.user().then((u) => {
        if (u) return; // logged in (maybe in another tab): never show
        box.hidden = false;
        requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('in')));
      }).catch(() => {});
    }
    function hide() {
      box.classList.remove('in');
      setTimeout(() => (box.hidden = true), 350);
      api.local.set(KEY, Date.now());
      later(snooze + 500);
    }
    $$('[data-offer-close]', box).forEach((b) => b.addEventListener('click', hide));
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
    later((o.delaySeconds ?? 4) * 1000);
  }


  loadShop();
})();
