/* ==========================================================================
   MINOX — page rendering and interactions.
   Content comes from js/data/*, data access goes through MINOX.api.
   ========================================================================== */
(function () {
  const { config: cfg, api, doodles } = MINOX;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const icons = {
    tiktok: '<svg viewBox="0 0 24 24" class="fill"><path d="M16.6 3c.3 2.5 1.8 4.1 4.3 4.3v3.1c-1.5.1-2.9-.4-4.2-1.2v5.9c0 4.1-3.6 6.9-7.4 5.9-4.7-1.3-5.4-7.9-1-10 1.1-.5 2.2-.6 3.5-.4v3.2c-.4-.1-.8-.2-1.2-.1-1.9.2-2.9 2.3-1.7 3.9 1.2 1.5 4 .9 4.1-1.6V3z"/></svg>',
    instagram: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r=".6" class="dot"/></svg>',
  };

  /* --- Doodle background + tees ---------------------------------------- */
  const root = document.documentElement.style;
  root.setProperty('--doodle-light', doodles.toUrl(doodles.pattern('#ffffff')));
  root.setProperty('--doodle-dark', doodles.toUrl(doodles.pattern('#000000', 520, 5, 13)));
  $('#heroTee').innerHTML = doodles.tee('white');
  $('#peekBlur').innerHTML = doodles.tee('white');
  $('#peekClear').innerHTML = doodles.tee('white');

  $('#ticker').innerHTML = Array(2).fill(
    ['Drop 001 — the doodle', 'Minimal', 'Original', 'Quality', 'Accessible', 'Purpose', 'Made in Malaysia', 'Coming soon']
      .map((t) => `<span>${t}</span><svg viewBox="0 0 60 60"><path d="${doodles.paths[0]}"/></svg>`).join('')
  ).join('');

  /* --- Socials & email --------------------------------------------------- */
  const socialBtns = `
    <a class="social" href="${cfg.socials.tiktok}" target="_blank" rel="noopener">${icons.tiktok}<span>TikTok<small>@${cfg.brand.handle}</small></span></a>
    <a class="social" href="${cfg.socials.instagram}" target="_blank" rel="noopener">${icons.instagram}<span>Instagram<small>@${cfg.brand.handle}</small></span></a>`;
  $('#shopSocials').innerHTML = socialBtns;
  $('#footSocials').innerHTML = socialBtns;

  const mail = $('#mailLink');
  mail.href = 'mailto:' + cfg.contactEmail;
  mail.textContent = cfg.contactEmail;
  $$('.emailText').forEach((el) => (el.textContent = cfg.contactEmail));
  $('#payList').textContent = cfg.paymentMethods.join(', ');
  $('#year').textContent = new Date().getFullYear();

  /* --- About ------------------------------------------------------------- */
  $('#mission').innerHTML = MINOX.mission.map((m) => `<li><b>${esc(m.title)}</b><span>${esc(m.text)}</span></li>`).join('');
  $('#philo').innerHTML = MINOX.philosophy.map((p) => `<li><span class="letter">${esc(p.letter)}</span><div><b>${esc(p.word)}</b><span>${esc(p.text)}</span></div></li>`).join('');

  /* --- Shop -------------------------------------------------------------- */
  const money = (sen) => (sen == null ? 'Price TBA' : `${cfg.currency.symbol} ${(sen / 100).toFixed(2)}`);
  api.products.list().then((items) => {
    $('#products').innerHTML = items.map((p, i) => `
      <article class="product">
        <div class="product-img ${p.colour === 'Black' ? 'is-black' : ''}">
          ${doodles.tee(p.colour === 'Black' ? 'black' : 'white')}
          <span class="soon">Coming soon</span>
        </div>
        <div class="product-info">
          <p class="small muted">${esc(p.line)} · ${esc(p.colour)}</p>
          <h3>${esc(p.name)}</h3>
          <p class="small">${money(p.price)} · ${p.sizes.map(esc).join(' ')}</p>
        </div>
        <button class="btn btn-dark btn-small add" data-id="${esc(p.id)}" ${cfg.features.SHOP_OPEN ? '' : 'disabled'}>
          ${cfg.features.SHOP_OPEN ? 'Add to cart' : 'Available soon'}
        </button>
      </article>`).join('');
  });

  /* --- Team -------------------------------------------------------------- */
  const initials = (n) => n.split(' ').filter((w) => /^[A-Z]/.test(w) && !/^(A\/L|A\/P|Bin|Binti)$/i.test(w)).slice(0, 2).map((w) => w[0]).join('');
  $('#teamGrid').innerHTML =
    MINOX.team.map((m) => `
      <article class="member">
        <div class="photo">
          ${m.photo
            ? `<img src="${esc(m.photo)}" alt="Portrait of ${esc(m.name)}" loading="lazy">`
            : `<div class="ph"><span>${esc(initials(m.name))}</span><small>Photo coming soon</small></div>`}
        </div>
        <p class="role">${esc(m.role)}</p>
        <h3>${esc(m.name)}</h3>
        <p class="bio">${esc(m.bio)}</p>
      </article>`).join('') +
    MINOX.openRoles.map((r) => `
      <article class="member open">
        <div class="photo"><div class="ph"><span>+</span><small>This could be you</small></div></div>
        <p class="role">Now recruiting</p>
        <h3>${esc(r.role)}</h3>
        <p class="bio">${esc(r.blurb)}</p>
        <a class="btn btn-small" href="mailto:${cfg.contactEmail}?subject=${encodeURIComponent('Joining MINOX: ' + r.role)}">Email us to apply</a>
      </article>`).join('');

  /* --- News -------------------------------------------------------------- */
  $('#journey').innerHTML = MINOX.journey.map((j) => `<li><b>${esc(j.when)}</b><span>${esc(j.what)}</span></li>`).join('');
  $('#roadmap').innerHTML = MINOX.roadmap.map((r, i) => `
    <div class="phase">
      <div class="bar"><span style="width:${(i + 1) * 33.33}%"></span></div>
      <p class="kicker">${esc(r.phase)}</p>
      <h4>${esc(r.title)}</h4>
      <ul>${r.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
    </div>`).join('');
  $('#channels').innerHTML = MINOX.channels.map((c, i) => `
    <li class="${i === 0 ? 'now' : ''}"><span class="step">${esc(c.step)}${i === 0 ? ' · launching first' : ''}</span><b>${esc(c.title)}</b><span>${esc(c.text)}</span></li>`).join('');

  /* --- Collab ------------------------------------------------------------ */
  $('#ngos').innerHTML = MINOX.collaborators.map((n) => `
    <article class="ngo">
      <span class="status ${esc(n.status)}">${esc(MINOX.statusLabels[n.status] || n.status)}</span>
      <h4>${esc(n.name)}</h4>
      <p class="small muted">${esc(n.focus)}</p>
      <p class="small">${esc(n.why)}</p>
    </article>`).join('');
  $('#areas').innerHTML = MINOX.impactAreas.map((a, i) => `
    <div class="area"><svg viewBox="0 0 60 60"><path d="${doodles.paths[[12, 0, 7, 8][i]]}"/></svg><b>${esc(a.title)}</b><span>${esc(a.text)}</span></div>`).join('');

  /* --- Small helpers ----------------------------------------------------- */
  const toast = (msg) => {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3200);
  };
  async function copy(text, done) {
    try { await navigator.clipboard.writeText(text); done('Copied to clipboard.'); }
    catch (e) { done('Copy didn’t work here — select the text and copy it manually.'); }
  }

  $('#copyEmail').addEventListener('click', () => copy(cfg.contactEmail, (m) => ($('#copyMsg').textContent = m)));

  /* --- Collab form → email draft (no backend needed) ------------------- */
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

  /* --- Sneak-peek lens --------------------------------------------------- */
  const lens = $('#peek-lens');
  const moveLens = (x, y) => {
    const r = lens.getBoundingClientRect();
    lens.style.setProperty('--x', ((x - r.left) / r.width) * 100 + '%');
    lens.style.setProperty('--y', ((y - r.top) / r.height) * 100 + '%');
    lens.classList.add('active');
  };
  lens.addEventListener('pointermove', (e) => moveLens(e.clientX, e.clientY));
  lens.addEventListener('pointerleave', () => lens.classList.remove('active'));
  lens.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
    if (!step) return;
    e.preventDefault();
    const cx = parseFloat(lens.style.getPropertyValue('--x')) || 50, cy = parseFloat(lens.style.getPropertyValue('--y')) || 45;
    lens.style.setProperty('--x', Math.min(100, Math.max(0, cx + step[0])) + '%');
    lens.style.setProperty('--y', Math.min(100, Math.max(0, cy + step[1])) + '%');
    lens.classList.add('active');
  });

  /* --- Mobile menu ------------------------------------------------------- */
  const menuBtn = $('#menuBtn'), links = $('#links');
  menuBtn.addEventListener('click', () => {
    const open = links.classList.toggle('open');
    menuBtn.setAttribute('aria-expanded', open);
  });
  links.addEventListener('click', (e) => { if (e.target.closest('a')) { links.classList.remove('open'); menuBtn.setAttribute('aria-expanded', false); } });

  // Highlight the section in view.
  const navLinks = $$('#links a');
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) navLinks.forEach((a) => a.classList.toggle('here', a.getAttribute('href') === '#' + en.target.id));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  $$('main section[id]').forEach((s) => spy.observe(s));

  /* --- Dialogs ----------------------------------------------------------- */
  const openDlg = (d) => (d.showModal ? d.showModal() : d.setAttribute('open', ''));
  $$('dialog').forEach((d) => {
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
  });

  // Account
  const accDlg = $('#accountDlg');
  function renderAccount() {
    const user = api.auth.current();
    $('#signedIn').hidden = !user;
    $$('[data-pane], .tabs', accDlg).forEach((el) => el.toggleAttribute('hidden', !!user));
    if (user) $('#userEmail').textContent = user.email;
    else showTab($('.tab.on', accDlg).dataset.tab);
  }
  function showTab(name) {
    $$('.tab', accDlg).forEach((t) => { const on = t.dataset.tab === name; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
    $$('[data-pane]', accDlg).forEach((p) => (p.hidden = p.dataset.pane !== name));
    $('#accMsg').textContent = cfg.features.SHOP_OPEN ? '' : 'Accounts open together with the shop. Follow @minox.label for the launch date.';
  }
  $$('.tab', accDlg).forEach((t) => t.addEventListener('click', () => showTab(t.dataset.tab)));
  $('#accountBtn').addEventListener('click', () => { renderAccount(); openDlg(accDlg); });

  const authResult = (res) => {
    if (res.ok) { toast('Welcome to MINOX.'); renderAccount(); }
    else $('#accMsg').textContent = res.reason === 'coming_soon'
      ? 'Not open yet — accounts launch with the shop. Follow @minox.label to hear first.'
      : 'Something went wrong. Please try again.';
  };
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    authResult(await api.auth.login(f.get('email'), f.get('password')));
  });
  $('#signupForm').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    authResult(await api.auth.signup(f.get('name'), f.get('email'), f.get('password')));
  });
  $('#logoutBtn').addEventListener('click', async () => { await api.auth.logout(); toast('Logged out.'); renderAccount(); });

  // Cart
  const cartDlg = $('#cartDlg');
  function renderCart() {
    const items = api.cart.items();
    $('#cartCount').textContent = api.cart.count();
    $('#cartCount').hidden = api.cart.count() === 0;
    if (!items.length) {
      $('#cartBody').innerHTML = `
        <div class="empty">
          <svg viewBox="0 0 60 60"><path d="${doodles.paths[1]}"/></svg>
          <p><b>${cfg.features.SHOP_OPEN ? 'Your cart is empty.' : 'The shop opens soon.'}</b></p>
          <p class="small muted">${cfg.features.SHOP_OPEN ? 'Find something you like in the shop.' : 'Drop 001 is on its way. Follow us so you don’t miss it.'}</p>
          <div class="social-row">${socialBtns}</div>
        </div>`;
      return;
    }
    $('#cartBody').innerHTML = items.map((i) => {
      const p = MINOX.products.find((x) => x.id === i.productId) || { name: i.productId };
      return `<div class="line"><b>${esc(p.name)}</b><span class="small">Size ${esc(i.size)} · Qty ${i.qty}</span>
        <button class="link" data-remove="${esc(i.productId)}" data-size="${esc(i.size)}">Remove</button></div>`;
    }).join('') + `<button class="btn btn-dark" id="checkoutBtn">Checkout</button>`;
  }
  $('#cartBtn').addEventListener('click', () => { renderCart(); openDlg(cartDlg); });
  $('#cartBody').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-remove]');
    if (rm) { api.cart.remove(rm.dataset.remove, rm.dataset.size); renderCart(); }
  });
  $('#products').addEventListener('click', (e) => {
    const b = e.target.closest('.add');
    if (!b) return;
    const p = MINOX.products.find((x) => x.id === b.dataset.id);
    const res = api.cart.add(p.id, p.sizes[Math.floor(p.sizes.length / 2)]);
    if (res.ok) { renderCart(); toast(p.name + ' added to cart.'); }
  });
  renderCart();
})();
