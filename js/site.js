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

  const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3200); };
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
  const toneOf = (c) => (c === 'Black' ? 'black' : c === 'Stone' ? 'stone' : 'white');
  const money = (sen) => (sen == null ? 'Price TBA' : `${cfg.currency.symbol} ${(sen / 100).toFixed(2)}`);
  api.products.list().then((items) => {
    $('#grid').innerHTML = items.map((p) => `
      <article class="card">
        <div class="card-img">${doodles.tee(toneOf(p.colour))}</div>
        <div class="card-meta">
          <div>
            <p class="up">${esc(p.name)} — ${esc(p.colour)}</p>
            <p class="up muted">${cfg.features.SHOP_OPEN ? money(p.price) : 'Coming soon'} · ${p.sizes.map(esc).join(' ')}</p>
          </div>
          <button class="plus add" data-id="${esc(p.id)}" aria-label="${cfg.features.SHOP_OPEN ? 'Add' : 'Notify me about'} ${esc(p.name)}">+</button>
        </div>
      </article>`).join('');
  });

  const socialBtns = `
    <a class="social" href="${cfg.socials.tiktok}" target="_blank" rel="noopener">${icons.tiktok}<span>TikTok<small>@${cfg.brand.handle}</small></span></a>
    <a class="social" href="${cfg.socials.instagram}" target="_blank" rel="noopener">${icons.instagram}<span>Instagram<small>@${cfg.brand.handle}</small></span></a>`;
  $('#shopSocials').innerHTML = socialBtns;
  $('#payList').textContent = cfg.paymentMethods.join(', ');

  /* --- News --------------------------------------------------------------- */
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

  const accDlg = $('#accountDlg');
  function showTab(name) {
    $$('.tab', accDlg).forEach((t) => { const on = t.dataset.tab === name; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
    $$('[data-pane]', accDlg).forEach((p) => (p.hidden = p.dataset.pane !== name));
    $('#accMsg').textContent = cfg.features.SHOP_OPEN ? '' : 'Accounts open together with the shop. Follow @minox.label for the launch date.';
  }
  function renderAccount() {
    const user = api.auth.current();
    $('#signedIn').hidden = !user;
    $('.tabs', accDlg).hidden = !!user;
    if (user) { $$('[data-pane]', accDlg).forEach((p) => (p.hidden = true)); $('#userEmail').textContent = user.email; }
    else showTab($('.tab.on', accDlg).dataset.tab);
  }
  $$('.tab', accDlg).forEach((t) => t.addEventListener('click', () => showTab(t.dataset.tab)));
  $('#accountBtn').addEventListener('click', () => { renderAccount(); openDlg(accDlg); });
  const authResult = (res) => {
    if (res.ok) { toast('Welcome to MINOX.'); renderAccount(); }
    else $('#accMsg').textContent = res.reason === 'coming_soon'
      ? 'Not open yet — accounts launch with the shop. Follow @minox.label to hear first.'
      : 'Something went wrong. Please try again.';
  };
  $('#loginForm').addEventListener('submit', async (e) => { e.preventDefault(); const f = new FormData(e.target); authResult(await api.auth.login(f.get('email'), f.get('password'))); });
  $('#signupForm').addEventListener('submit', async (e) => { e.preventDefault(); const f = new FormData(e.target); authResult(await api.auth.signup(f.get('name'), f.get('email'), f.get('password'))); });
  $('#logoutBtn').addEventListener('click', async () => { await api.auth.logout(); toast('Logged out.'); renderAccount(); });

  const cartDlg = $('#cartDlg');
  function renderCart() {
    const items = api.cart.items(), n = api.cart.count();
    $('#cartCount').textContent = n;
    if (!items.length) {
      $('#cartBody').innerHTML = `
        <div class="empty">
          <svg viewBox="0 0 60 60"><path d="${doodles.paths[1]}"/></svg>
          <p><b>${cfg.features.SHOP_OPEN ? 'Your bag is empty.' : 'The shop opens soon.'}</b></p>
          <p class="small muted">${cfg.features.SHOP_OPEN ? 'Find something you like in the shop.' : 'Drop 001 is on its way. Follow us so you don’t miss it.'}</p>
          <div class="social-row">${socialBtns}</div>
        </div>`;
      return;
    }
    $('#cartBody').innerHTML = items.map((i) => {
      const p = MINOX.products.find((x) => x.id === i.productId) || { name: i.productId };
      return `<div class="line"><b>${esc(p.name)}</b><span class="small">Size ${esc(i.size)} · Qty ${i.qty}</span>
        <button class="link" data-remove="${esc(i.productId)}" data-size="${esc(i.size)}">Remove</button></div>`;
    }).join('') + `<button class="pill pill-dark" id="checkoutBtn">Checkout</button>`;
  }
  $('#cartBtn').addEventListener('click', () => { renderCart(); openDlg(cartDlg); });
  $('#cartBody').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-remove]');
    if (rm) { api.cart.remove(rm.dataset.remove, rm.dataset.size); renderCart(); }
  });
  $('#grid').addEventListener('click', (e) => {
    const b = e.target.closest('.add');
    if (!b) return;
    const p = MINOX.products.find((x) => x.id === b.dataset.id);
    const res = api.cart.add(p.id, p.sizes[Math.floor(p.sizes.length / 2)]);
    if (res.ok) { renderCart(); toast(p.name + ' added to your bag.'); }
    else toast('The shop opens soon — follow @minox.label to hear first.');
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-soon]')) { e.preventDefault(); toast('Available once the store opens.'); }
  });
  renderCart();
})();
