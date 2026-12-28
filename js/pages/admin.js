/* Admin page: shirts (products, sizes, stock, photos), collections, orders, settings.
   Every change is also checked by the database rules (only admins may write). */
(function () {
  const { config: cfg, api, ui } = MINOX;
  const { $, $$, esc, money, date, slugify, toast, status, steps, payLabel, orderNo, trackUrl, pic, stockOf } = ui;
  ui.doodleBg();
  ui.demoBanner();

  const A = api.admin;
  let me = null;
  let products = [];
  let collections = [];
  let orders = [];
  let coupons = [];
  let settings = {};
  let costs = {};
  const VIEWS = ['overview', 'products', 'collections', 'coupons', 'blast', 'orders', 'reports', 'collabs', 'settings'];
  let orderFilter = 'todo';
  let productFilter = '';

  const rm = (sen) => (sen == null ? '' : (sen / 100).toFixed(2));
  const toSen = (v) => (v === '' || v == null ? null : Math.round(parseFloat(v) * 100));
  const stop = (html) => { $('#loading').hidden = true; $('#stop').hidden = false; $('#stop').innerHTML = `<div class="panel narrow" style="margin:0">${html}</div>`; };
  const openDlg = (d) => d.showModal();
  $$('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); }));
  const setMsg = (el, text, err) => { el.textContent = text || ''; el.classList.toggle('err', !!err); };

  /* --- Navigation ----------------------------------------------------------- */
  function view(name) {
    $$('.side [data-view]').forEach((b) => b.setAttribute('aria-current', b.dataset.view === name));
    $$('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== name));
    $$('dialog[open]').forEach((d) => d.close());
    history.replaceState(null, '', '#' + name);
    if (name === 'orders') loadOrders();
    if (name === 'blast') loadBlast();
    if (name === 'reports') loadReports();
    if (name === 'collabs') loadCollabs();
    window.scrollTo(0, 0);
  }
  $$('.side [data-view]').forEach((b) => b.addEventListener('click', () => view(b.dataset.view)));
  document.addEventListener('click', (e) => { const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); view(g.dataset.go); } });

  /* --- Loading -------------------------------------------------------------- */
  async function loadCatalog() {
    [products, collections, settings] = await Promise.all([api.shop.products({ all: true }), api.shop.collections(), api.shop.settings()]);
    renderProducts();
    renderCollections();
    renderSettings();
    await loadCoupons();
    try { costs = await A.costs(); } catch (e) { costs = {}; }
  }
  async function loadCoupons() {
    try { coupons = await A.coupons(); }
    catch (e) { coupons = []; toast(e.message); }
    renderCoupons();
  }
  async function loadOrders() {
    try { orders = await A.orders(); }
    catch (e) { toast(e.message); return; }
    renderOrders();
    renderOverview();
  }

  /* --- Overview -------------------------------------------------------------- */
  function renderOverview() {
    const n = (s) => orders.filter((o) => o.status === s).length;
    const revenue = orders.filter((o) => o.payment_status === 'paid' && o.status !== 'cancelled').reduce((t, o) => t + o.total_sen, 0);
    const live = products.filter((p) => p.status === 'live');
    $('#hello').textContent = `Signed in as ${me.email}.`;
    $('#shopState').innerHTML = settings.shop_open
      ? `<b>The shop is open.</b><span class="small">${live.length} live shirt(s). <a href="#" data-go="settings" style="text-decoration:underline">Change in Settings</a></span>`
      : `<b>The shop is closed — visitors see “Coming soon”.</b><span class="small">Add your shirts, set them to Live, then open the shop in <a href="#" data-go="settings" style="text-decoration:underline">Settings</a>.</span>`;
    $('#stats').innerHTML = [
      [n('pending_payment'), 'Waiting for payment'],
      [n('paid') + n('packing'), 'To pack and send'],
      [n('shipped'), 'On the way'],
      [money(revenue), 'Paid sales'],
    ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
    const todo = orders.filter((o) => ['pending_payment', 'paid', 'packing'].includes(o.status));
    $('#todo').innerHTML = todo.length
      ? `<div class="items">${todo.slice(0, 8).map((o) => `<div class="item"><a href="#" data-order="${esc(o.id)}" style="text-decoration:underline">${orderNo(o)}</a><span class="badge s-${o.status}">${status[o.status]}</span></div>`).join('')}</div>`
      : '<p class="small muted">Nothing waiting. 🎉</p>';
    const low = [];
    live.forEach((p) => p.variants.forEach((v) => { if (v.stock <= 3) low.push({ p, v }); }));
    $('#lowStock').innerHTML = low.length
      ? `<div class="items">${low.slice(0, 12).map(({ p, v }) => `<div class="item"><a href="#" data-product="${esc(p.id)}" style="text-decoration:underline">${esc(p.name)}${p.colour ? ' — ' + esc(p.colour) : ''} (${esc(v.size)})</a><b>${v.stock === 0 ? 'Sold out' : v.stock + ' left'}</b></div>`).join('')}</div>`
      : '<p class="small muted">All live sizes have more than 3 in stock.</p>';
    const waiting = n('pending_payment') + n('paid') + n('packing');
    $('#ordersCount').hidden = !waiting;
    $('#ordersCount').textContent = waiting;
  }

  /* --- Shirts ----------------------------------------------------------------- */
  function renderProducts() {
    const list = products.filter((p) => !productFilter || p.status === productFilter);
    $('#productRows').innerHTML = list.length ? list.map((p) => `
      <tr class="click" data-product="${esc(p.id)}">
        <td><div class="thumb">${pic(p)}</div></td>
        <td><b>${esc(p.name)}</b>${p.colour ? `<br><span class="small muted">${esc(p.colour)}</span>` : ''}</td>
        <td>${esc((p.collection && p.collection.name) || '—')}</td>
        <td>${money(p.price_sen)}${p.compare_at_sen ? `<br><s class="small muted">${money(p.compare_at_sen)}</s>` : ''}</td>
        <td>${stockOf(p)}<br><span class="small muted">${p.variants.map((v) => `${esc(v.size)}:${v.stock}`).join(' ')}</span></td>
        <td><span class="badge s-${p.status}">${esc(p.status)}</span></td>
      </tr>`).join('') : `<tr><td colspan="6" class="empty-note">No shirts here yet. Click “+ Add a shirt”.</td></tr>`;
  }
  $$('#productFilter .chip').forEach((c) => c.addEventListener('click', () => {
    productFilter = c.dataset.f;
    $$('#productFilter .chip').forEach((x) => x.setAttribute('aria-pressed', x === c));
    renderProducts();
  }));

  // Editor
  const pDlg = $('#productDlg');
  const pForm = $('#productForm');
  let editing = null; // { id?, image_urls: [], variants: [] }

  function renderPhotos() {
    $('#pPhotos').innerHTML = editing.image_urls.map((u, i) => `
      <div class="photo ${i === 0 ? 'main' : ''}">
        <div class="thumb"><img src="${esc(u)}" alt=""></div>
        <div class="row">${i ? `<button type="button" data-main="${i}">Make main</button>` : '<span class="small">Main</span>'}<button type="button" data-unphoto="${i}">Remove</button></div>
      </div>`).join('') + `<label class="drop" for="pFile">+ Add photos<br><span class="hint">or drop here</span></label>`;
  }
  function renderSizes() {
    $('#pSizes').innerHTML = editing.variants.length ? editing.variants.map((v, i) => `
      <div class="size-row">
        <input aria-label="Size" value="${esc(v.size)}" data-vsize="${i}" maxlength="12" required>
        <input aria-label="Stock for ${esc(v.size)}" type="number" min="0" step="1" value="${v.stock}" data-vstock="${i}" required>
        <input class="sku" aria-label="SKU (optional)" placeholder="SKU (optional)" value="${esc(v.sku || '')}" data-vsku="${i}" maxlength="40">
        <button class="btn btn-sm" type="button" data-unsize="${i}" aria-label="Remove size ${esc(v.size)}">Remove</button>
      </div>`).join('') : '<p class="small muted">No sizes yet — add some below.</p>';
    const have = editing.variants.map((v) => v.size.toUpperCase());
    $('#pQuickSizes').innerHTML = cfg.sizes.filter((s) => !have.includes(s)).map((s) => `<button class="btn btn-sm" type="button" data-addsize="${s}">+ ${s}</button>`).join('')
      + '<button class="btn btn-sm" type="button" data-addsize="">+ Other size</button>';
  }

  function openProduct(p) {
    editing = p
      ? { id: p.id, slug: p.slug, image_urls: [...(p.image_urls || [])], variants: p.variants.map((v) => ({ ...v })) }
      : { image_urls: [], variants: cfg.sizes.filter((s) => s !== 'XS').map((s) => ({ size: s, stock: 0 })) };
    pForm.reset();
    $('#pTitle').textContent = p ? 'Edit shirt' : 'Add a shirt';
    $('#pCollection').innerHTML = '<option value="">No collection</option>' + collections.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
    if (p) {
      pForm.name.value = p.name; pForm.colour.value = p.colour || ''; pForm.price.value = rm(p.price_sen);
      pForm.compare.value = rm(p.compare_at_sen); pForm.collection_id.value = p.collection_id || '';
      pForm.cost.value = rm(costs[p.id]);
      pForm.description.value = p.description || ''; pForm.status.value = p.status; pForm.sort.value = p.sort || 0;
    }
    $('#pDelete').hidden = !p;
    setMsg($('#pMsg'), '');
    renderPhotos();
    renderSizes();
    renderProductCoupons(p);
    openDlg(pDlg);
  }
  $('#newProduct').addEventListener('click', () => openProduct(null));
  document.addEventListener('click', (e) => {
    const r = e.target.closest('[data-product]');
    if (!r) return;
    e.preventDefault();
    const p = products.find((x) => x.id === r.dataset.product);
    if (p) openProduct(p);
  });

  // Keep typed size/stock values in `editing` before re-rendering the list.
  function syncSizes() {
    $$('[data-vsize]', pDlg).forEach((el) => (editing.variants[el.dataset.vsize].size = el.value.trim()));
    $$('[data-vstock]', pDlg).forEach((el) => (editing.variants[el.dataset.vstock].stock = Math.max(0, parseInt(el.value, 10) || 0)));
    $$('[data-vsku]', pDlg).forEach((el) => (editing.variants[el.dataset.vsku].sku = el.value.trim()));
  }
  pDlg.addEventListener('click', (e) => {
    const t = e.target;
    if (t.dataset.main) { const [u] = editing.image_urls.splice(+t.dataset.main, 1); editing.image_urls.unshift(u); renderPhotos(); }
    if (t.dataset.unphoto) { editing.image_urls.splice(+t.dataset.unphoto, 1); renderPhotos(); }
    if (t.dataset.unsize) { syncSizes(); editing.variants.splice(+t.dataset.unsize, 1); renderSizes(); }
    if (t.dataset.addsize !== undefined) {
      syncSizes();
      const size = t.dataset.addsize || (prompt('Size name (for example 3XL or Free size):') || '').trim();
      if (size) { editing.variants.push({ size, stock: 0 }); renderSizes(); }
    }
  });

  async function addFiles(files) {
    const imgs = [...files].filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) return;
    for (const f of imgs) {
      if (f.size > 8 * 1024 * 1024) { toast(f.name + ' is bigger than 8 MB. Please use a smaller photo.'); continue; }
      setMsg($('#pMsg'), `Uploading ${f.name}…`);
      try { editing.image_urls.push(await A.uploadImage(f)); renderPhotos(); }
      catch (err) { setMsg($('#pMsg'), err.message, true); return; }
    }
    setMsg($('#pMsg'), 'Photos added. Remember to save.');
  }
  $('#pFile').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  pDlg.addEventListener('dragover', (e) => { if (e.target.closest('.photos')) e.preventDefault(); });
  pDlg.addEventListener('drop', (e) => { if (e.target.closest('.photos')) { e.preventDefault(); addFiles(e.dataTransfer.files); } });

  pForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    syncSizes();
    const f = pForm;
    const sizes = editing.variants.map((v) => v.size.toUpperCase());
    if (editing.variants.some((v) => !v.size)) return setMsg($('#pMsg'), 'Every size needs a name.', true);
    if (new Set(sizes).size !== sizes.length) return setMsg($('#pMsg'), 'Each size can only be listed once.', true);
    if (f.status.value === 'live' && !editing.variants.length) return setMsg($('#pMsg'), 'Add at least one size before making it live.', true);
    const price = toSen(f.price.value);
    if (price == null || price < 0) return setMsg($('#pMsg'), 'Enter a price.', true);
    if (f.cost.value !== '' && !(toSen(f.cost.value) >= 0)) return setMsg($('#pMsg'), 'Cost price can’t be negative.', true);
    const name = f.name.value.trim();
    const colour = f.colour.value.trim();
    const row = {
      id: editing.id, name, colour,
      slug: editing.slug || slugify(name + (colour ? '-' + colour : '')) || 'shirt-' + Date.now().toString(36),
      price_sen: price, compare_at_sen: toSen(f.compare.value), collection_id: f.collection_id.value || null,
      description: f.description.value.trim(), image_urls: editing.image_urls, status: f.status.value, sort: parseInt(f.sort.value, 10) || 0,
    };
    $('#pSave').disabled = true;
    setMsg($('#pMsg'), 'Saving…');
    try {
      let saved;
      try { saved = await A.saveProduct(row, editing.variants); }
      catch (err) {
        // Same name and colour as another shirt: make the link name unique and try once more.
        if (editing.id || !/link name/.test(err.message)) throw err;
        saved = await A.saveProduct({ ...row, slug: row.slug + '-' + Date.now().toString(36).slice(-4) }, editing.variants);
      }
      const picked = $$('[data-pcoupon]', pDlg).filter((el) => el.checked).map((el) => el.dataset.pcoupon);
      await A.setProductCoupons(saved.id, picked);
      const cost = toSen(f.cost.value);
      if (cost !== (costs[saved.id] ?? null)) await A.saveCost(saved.id, cost);
      pDlg.close();
      toast(`${saved.name} saved${saved.status === 'live' ? ' — it is live in the shop' : ''}.`);
      await loadCatalog();
      renderOverview();
    } catch (err) { setMsg($('#pMsg'), err.message, true); }
    finally { $('#pSave').disabled = false; }
  });

  $('#pDelete').addEventListener('click', async () => {
    if (!confirm('Delete this shirt for good? Past orders keep their details.\n\nTip: choose “Archived” instead to just hide it.')) return;
    try { await A.deleteProduct(editing.id); pDlg.close(); toast('Shirt deleted.'); await loadCatalog(); renderOverview(); }
    catch (err) { setMsg($('#pMsg'), err.message, true); }
  });

  function renderProductCoupons(p) {
    const box = $('#pCoupons');
    if (!coupons.length) { box.innerHTML = '<p class="small muted">No coupons yet. Add them in <a href="#" data-go="coupons" style="text-decoration:underline">Coupons</a>.</p>'; return; }
    box.innerHTML = coupons.map((c) => c.applies_to_all
      ? `<label class="check" title="This coupon works on every shirt. Change it in Coupons."><input type="checkbox" checked disabled><span><b>${esc(c.code)}</b> · ${c.percent_off}% · all shirts${c.active ? '' : ' (off)'}</span></label>`
      : `<label class="check"><input type="checkbox" data-pcoupon="${esc(c.id)}" ${p && c.product_ids.includes(p.id) ? 'checked' : ''}><span><b>${esc(c.code)}</b> · ${c.percent_off}%${c.active ? '' : ' (off)'}</span></label>`).join('');
  }

  /* --- Coupons ------------------------------------------------------------------ */
  const kDlg = $('#couponDlg');
  const kForm = $('#couponForm');
  let editingK = null;
  const WHO = { new_signup: 'New sign-ups', assigned: 'Picked customers', everyone: 'Anyone with code' };
  const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-CA') : ''); // yyyy-mm-dd in local time
  function couponState(c) {
    const t = new Date();
    if (!c.active) return ['Off', 'cancelled'];
    if (c.ends_at && new Date(c.ends_at) <= t) return ['Ended', 'cancelled'];
    if (c.starts_at && new Date(c.starts_at) > t) return ['Starts ' + date(c.starts_at), 'pending_payment'];
    if (c.max_uses_total && c.uses >= c.max_uses_total) return ['Used up', 'cancelled'];
    return ['Active', 'delivered'];
  }
  function renderCoupons() {
    $('#couponRows').innerHTML = coupons.length ? coupons.map((c) => {
      const [label, cls] = couponState(c);
      const extra = [c.max_discount_sen ? 'max ' + money(c.max_discount_sen) : '', c.min_subtotal_sen ? 'min. spend ' + money(c.min_subtotal_sen) : ''].filter(Boolean).join(' · ');
      return `<tr data-coupon="${esc(c.id)}">
        <td><b><a href="#" style="text-decoration:underline">${esc(c.code)}</a></b>${c.description ? `<br><span class="small muted">${esc(c.description)}</span>` : ''}</td>
        <td><b>${c.percent_off}%</b>${extra ? `<br><span class="small muted">${extra}</span>` : ''}</td>
        <td>${WHO[c.audience]}${c.audience === 'assigned' ? `<br><span class="small muted">${c.holders} customer(s)</span>` : ''}</td>
        <td>${c.applies_to_all ? 'All' : c.product_ids.length + ' shirt(s)'}</td>
        <td>${c.uses}${c.max_uses_total ? ' / ' + c.max_uses_total : ''}<br><span class="small muted">${c.uses_per_user === 1 ? 'one-time' : c.uses_per_user + '× each'}</span></td>
        <td><span class="badge s-${cls}">${esc(label)}</span>${c.ends_at ? `<br><span class="small muted">until ${date(c.ends_at)}</span>` : ''}</td>
      </tr>`;
    }).join('') : '<tr><td colspan="6" class="empty-note">No coupons yet.</td></tr>';
  }
  function syncCouponForm() {
    $('#kEmailsWrap').hidden = kForm.audience.value !== 'assigned';
    $('#kProducts').hidden = kForm.applies.value !== 'some';
  }
  function openCoupon(c) {
    editingK = c;
    kForm.reset();
    $('#kTitle').textContent = c ? 'Edit coupon' : 'Add a coupon';
    const chosen = c ? c.product_ids : [];
    $('#kProducts').innerHTML = products.length
      ? products.map((p) => `<label class="check"><input type="checkbox" data-kproduct="${esc(p.id)}" ${chosen.includes(p.id) ? 'checked' : ''}><span>${esc(p.name)}${p.colour ? ' — ' + esc(p.colour) : ''}${p.status === 'live' ? '' : ` <span class="muted">(${esc(p.status)})</span>`}</span></label>`).join('')
      : '<p class="small muted">No shirts yet.</p>';
    if (c) {
      const f = kForm;
      f.code.value = c.code; f.percent_off.value = c.percent_off; f.active.checked = c.active; f.description.value = c.description || '';
      f.audience.value = c.audience; f.applies.value = c.applies_to_all ? 'all' : 'some';
      f.emails.value = (c.emails || []).join('\n');
      f.uses_per_user.value = c.uses_per_user; f.max_uses_total.value = c.max_uses_total || '';
      f.max_discount.value = rm(c.max_discount_sen); f.min_subtotal.value = rm(c.min_subtotal_sen);
      f.starts_at.value = day(c.starts_at);
      // ends_at is stored as the moment after the last day; show the last day.
      f.ends_at.value = c.ends_at ? day(new Date(new Date(c.ends_at).getTime() - 1)) : '';
    }
    $('#kDelete').hidden = !c;
    setMsg($('#kMsg'), '');
    syncCouponForm();
    openDlg(kDlg);
  }
  kForm.addEventListener('change', syncCouponForm);
  $('#newCoupon').addEventListener('click', () => openCoupon(null));
  $('#couponRows').addEventListener('click', (e) => {
    const r = e.target.closest('[data-coupon]');
    if (!r) return;
    e.preventDefault();
    openCoupon(coupons.find((c) => c.id === r.dataset.coupon));
  });
  kForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = kForm;
    const code = f.code.value.trim().toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return setMsg($('#kMsg'), 'Codes use 3–30 letters, numbers, - or _ (no spaces).', true);
    const pct = parseInt(f.percent_off.value, 10);
    if (!(pct >= 1 && pct <= 100)) return setMsg($('#kMsg'), 'Discount must be between 1% and 100%.', true);
    const some = f.applies.value === 'some';
    const productIds = $$('[data-kproduct]', kDlg).filter((el) => el.checked).map((el) => el.dataset.kproduct);
    if (some && !productIds.length) return setMsg($('#kMsg'), 'Tick at least one shirt, or choose “All shirts”.', true);
    const emails = f.emails.value.split(/[\s,;]+/).filter(Boolean);
    if (f.audience.value === 'assigned' && !emails.length) return setMsg($('#kMsg'), 'Add at least one customer email.', true);
    const starts = f.starts_at.value ? new Date(f.starts_at.value + 'T00:00:00') : null;
    const ends = f.ends_at.value ? new Date(f.ends_at.value + 'T00:00:00') : null;
    if (ends) ends.setDate(ends.getDate() + 1); // valid through the whole last day
    if (starts && ends && ends <= starts) return setMsg($('#kMsg'), 'The end date must be after the start date.', true);
    const row = {
      id: editingK && editingK.id, code, percent_off: pct, active: f.active.checked, description: f.description.value.trim(),
      audience: f.audience.value, applies_to_all: !some, uses_per_user: Math.max(1, parseInt(f.uses_per_user.value, 10) || 1),
      max_uses_total: parseInt(f.max_uses_total.value, 10) || null, max_discount_sen: toSen(f.max_discount.value), min_subtotal_sen: toSen(f.min_subtotal.value),
      starts_at: starts ? starts.toISOString() : null, ends_at: ends ? ends.toISOString() : null,
    };
    $('#kSave').disabled = true;
    setMsg($('#kMsg'), 'Saving…');
    try {
      const { coupon, unknown } = await A.saveCoupon(row, { productIds, emails });
      await loadCoupons();
      if (unknown.length) {
        editingK = coupons.find((c) => c.id === coupon.id);
        setMsg($('#kMsg'), `Saved. No account yet for: ${unknown.join(', ')}. Ask them to sign up first, then save again.`, true);
      } else {
        kDlg.close();
        toast(`${coupon.code} saved.`);
      }
    } catch (err) { setMsg($('#kMsg'), err.message, true); }
    finally { $('#kSave').disabled = false; }
  });
  $('#kDelete').addEventListener('click', async () => {
    if (!confirm(`Delete ${editingK.code}? Customers who have it lose it. Past orders keep their discount.\n\nTip: untick “Active” instead to just pause it.`)) return;
    try { await A.deleteCoupon(editingK.id); kDlg.close(); toast('Coupon deleted.'); await loadCoupons(); }
    catch (err) { setMsg($('#kMsg'), err.message, true); }
  });

  /* --- Blast: announcements to subscribers ------------------------------------ */
  const bForm = $('#blastForm');
  let subs = [];
  async function loadBlast() {
    try {
      const [s, h] = await Promise.all([A.subscribers(), A.announcements()]);
      subs = s;
      blastList = h;
      renderBlast(h);
    } catch (e) { setMsg($('#blastMsg'), e.message, true); }
  }
  function renderBlast(history) {
    $('#subCount').textContent = `${subs.length} subscriber${subs.length === 1 ? '' : 's'}`;
    $('#subNote').textContent = subs.length
      ? 'Customers who ticked “Email me announcements” (at sign-up, with Notify me, or in My details).'
      : 'Nobody yet. Customers join by ticking “Email me announcements” at sign-up, by pressing Notify me, or in My details.';
    $('#subList').innerHTML = subs.slice(0, 200).map((p) => `<div class="item"><span>${esc(p.email)}</span><span class="small muted">${p.news_opt_in_at ? date(p.news_opt_in_at) : ''}</span></div>`).join('');
    $('#copySubs').hidden = !subs.length;
    $('#emailCount').textContent = subs.length;
    if (!subs.length) bForm.email.checked = false;
    bForm.email.disabled = !subs.length;
    syncSend();
    $('#blastHistory').innerHTML = history.length ? `<div class="items">${history.map((a) => `
      <div class="item blast-row">
        <span><b>${esc(a.subject)}</b><br><span class="small muted">${date(a.sent_at || a.created_at, true)}${a.error ? ' · ' + esc(a.error) : ''}</span></span>
        <span class="blast-tags">
          <span class="badge s-${a.status === 'sent' ? 'delivered' : a.status === 'failed' ? 'cancelled' : 'pending_payment'}">${a.status === 'sent' ? (a.recipients ? `Emailed ${a.sent}` : 'No email') : a.status === 'sending' ? `Sending ${a.sent}/${a.recipients}` : a.status === 'failed' ? 'Email not sent' : 'Draft'}</span>
          ${popupLive(a) ? `<span class="badge s-shipped">Pop-up on</span><button class="link small" type="button" data-popoff="${esc(a.id)}">Turn off</button>` : ''}
        </span>
      </div>`).join('')}</div>` : '<p class="small muted">No announcements sent yet.</p>';
  }
  // The pop-up shows the newest live one for 30 days; older ones are replaced by it.
  let blastList = [];
  function popupLive(a) {
    if (!a.in_app_from || a.status === 'draft' || Date.now() - new Date(a.in_app_from) > 30 * 864e5) return false;
    const newest = blastList.filter((x) => x.in_app_from && x.status !== 'draft').sort((x, y) => new Date(y.in_app_from) - new Date(x.in_app_from))[0];
    return newest && newest.id === a.id;
  }
  function syncSend() {
    const e = bForm.email.checked, p = bForm.in_app.checked;
    $('#blastSend').textContent = e && p ? `Email ${subs.length} + pop-up` : e ? `Email ${subs.length}` : p ? 'Post pop-up' : 'Send blast';
  }
  bForm.addEventListener('change', syncSend);
  $('#blastHistory').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-popoff]');
    if (!b) return;
    try { await A.setPopup(b.dataset.popoff, false); toast('Pop-up turned off.'); loadBlast(); } catch (err) { toast(err.message); }
  });
  function blastValues() {
    const f = bForm;
    return { subject: f.subject.value.trim(), body: f.body.value.trim(), link_label: f.link_label.value.trim(), link_url: f.link_url.value.trim(), email: f.email.checked, inApp: f.in_app.checked };
  }
  function previewHtml(a) {
    const paras = esc(a.body || 'Your message…').split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
    return `<div class="mp-head">MINOX</div><div class="mp-body"><h3>${esc(a.subject || 'Subject')}</h3>${paras}${a.link_url ? `<a class="mp-btn" href="${esc(a.link_url)}" target="_blank" rel="noopener">${esc(a.link_label || 'Take a look')}</a>` : ''}</div>
      <div class="mp-foot">You're getting this because you asked MINOX to email you announcements.<br><u>Unsubscribe</u> · minox.label · Privacy</div>`;
  }
  $('#blastPreviewBtn').addEventListener('click', () => { $('#bpBody').innerHTML = previewHtml(blastValues()); openDlg($('#blastPreview')); });
  $('#copySubs').addEventListener('click', async () => {
    const list = subs.map((p) => p.email).join(', ');
    try { await navigator.clipboard.writeText(list); toast(`${subs.length} email(s) copied. Paste them into Bcc, never To or Cc.`); }
    catch (e) { prompt('Copy these emails (paste into Bcc):', list); }
  });
  bForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const a = blastValues();
    if (!a.subject || !a.body) return setMsg($('#blastMsg'), 'Add a subject and a message.', true);
    if (a.link_url && !/^https?:\/\//.test(a.link_url)) return setMsg($('#blastMsg'), 'The button link must start with https://', true);
    if (!a.email && !a.inApp) return setMsg($('#blastMsg'), 'Tick email, pop-up, or both.', true);
    if (a.email && !subs.length) return setMsg($('#blastMsg'), 'Nobody has signed up for announcement emails yet. Untick email to post only the pop-up.', true);
    const what = [a.email ? `email it to ${subs.length} subscriber(s)` : '', a.inApp ? 'show it as a pop-up to logged-in customers' : ''].filter(Boolean).join(' and ');
    if (!confirm(`“${a.subject}”\n\nThis will ${what}. Go ahead?\n\nTip: press Preview first.`)) return;
    $('#blastSend').disabled = true;
    setMsg($('#blastMsg'), a.email ? `Sending to ${subs.length}… keep this page open.` : 'Posting…');
    try {
      const r = await A.sendBlast(a);
      const parts = [r.popupOnly ? '' : `Emailed ${r.sent} of ${r.recipients}.`, a.inApp ? 'The pop-up is live for logged-in customers.' : ''];
      setMsg($('#blastMsg'), `${parts.filter(Boolean).join(' ')}${r.failed ? ` ${r.failed} email(s) could not be sent — see Sent for details.` : ''}${api.mode === 'demo' && !r.popupOnly ? ' (Demo: no real emails were sent.)' : ''}`, !!r.failed);
      if (!r.failed) bForm.reset();
      toast('Blast sent.');
    } catch (err) { setMsg($('#blastMsg'), err.message, true); }
    finally { $('#blastSend').disabled = false; loadBlast(); }
  });

  /* --- Collections ------------------------------------------------------------- */
  const cDlg = $('#collectionDlg');
  const cForm = $('#collectionForm');
  let editingC = null;
  function renderCollections() {
    $('#collectionRows').innerHTML = collections.length ? collections.map((c) => `
      <tr>
        <td><b>${esc(c.name)}</b>${c.description ? `<br><span class="small muted">${esc(c.description)}</span>` : ''}</td>
        <td>${products.filter((p) => p.collection_id === c.id).length}</td>
        <td>${c.sort}</td>
        <td><div class="row" style="justify-content:flex-end"><button class="btn btn-sm" data-cedit="${esc(c.id)}">Edit</button><button class="btn btn-sm btn-danger" data-cdel="${esc(c.id)}">Delete</button></div></td>
      </tr>`).join('') : '<tr><td colspan="4" class="empty-note">No collections yet.</td></tr>';
  }
  function openCollection(c) {
    editingC = c;
    cForm.reset();
    $('#cTitle').textContent = c ? 'Edit collection' : 'Add a collection';
    if (c) { cForm.name.value = c.name; cForm.description.value = c.description || ''; cForm.sort.value = c.sort || 0; }
    setMsg($('#cMsg'), '');
    openDlg(cDlg);
  }
  $('#newCollection').addEventListener('click', () => openCollection(null));
  $('#collectionRows').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-cedit]');
    if (ed) openCollection(collections.find((c) => c.id === ed.dataset.cedit));
    const del = e.target.closest('[data-cdel]');
    if (del && confirm('Delete this collection? Its shirts stay, just without a collection.')) {
      try { await A.deleteCollection(del.dataset.cdel); toast('Collection deleted.'); await loadCatalog(); }
      catch (err) { toast(err.message); }
    }
  });
  cForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = cForm.name.value.trim();
    try {
      await A.saveCollection({ id: editingC && editingC.id, name, slug: (editingC && editingC.slug) || slugify(name), description: cForm.description.value.trim(), sort: parseInt(cForm.sort.value, 10) || 0 });
      cDlg.close();
      toast('Collection saved.');
      await loadCatalog();
    } catch (err) { setMsg($('#cMsg'), err.message, true); }
  });

  /* --- Orders -------------------------------------------------------------------- */
  const filters = [
    ['todo', 'To do', (o) => ['pending_payment', 'paid', 'packing'].includes(o.status)],
    ['all', 'All', () => true],
    ...Object.keys(status).map((s) => [s, status[s], (o) => o.status === s]),
  ];
  function renderOrders() {
    $('#orderFilter').innerHTML = filters.map(([k, label, fn]) => `<button class="chip" data-of="${k}" aria-pressed="${k === orderFilter}">${esc(label)} (${orders.filter(fn).length})</button>`).join('');
    const fn = filters.find((f) => f[0] === orderFilter)[2];
    const list = orders.filter(fn);
    $('#orderRows').innerHTML = list.length ? list.map((o) => `
      <tr class="click" data-order="${esc(o.id)}">
        <td><b>${orderNo(o)}</b></td>
        <td>${date(o.created_at, true)}</td>
        <td>${esc(o.ship_name)}<br><span class="small muted">${esc(o.email)}</span></td>
        <td>${o.items.reduce((n, i) => n + i.qty, 0)}</td>
        <td>${money(o.total_sen)}</td>
        <td><span class="badge ${o.payment_status === 'paid' ? 's-paid' : o.payment_status === 'unpaid' ? 's-pending_payment' : 's-cancelled'}">${esc(o.payment_status)}</span><br><span class="small muted">${esc(payLabel(o.payment_method))}</span></td>
        <td><span class="badge s-${o.status}">${esc(status[o.status])}</span></td>
      </tr>`).join('') : '<tr><td colspan="7" class="empty-note">No orders here.</td></tr>';
  }
  $('#orderFilter').addEventListener('click', (e) => { const c = e.target.closest('[data-of]'); if (c) { orderFilter = c.dataset.of; renderOrders(); } });
  $('#refreshOrders').addEventListener('click', loadOrders);

  const oDlg = $('#orderDlg');
  function openOrder(o) {
    const address = `${o.ship_name}\n${o.ship_phone}\n${o.ship_line1}${o.ship_line2 ? '\n' + o.ship_line2 : ''}\n${o.ship_postcode} ${o.ship_city}\n${o.ship_state}, ${o.ship_country}`;
    const locked = o.status === 'cancelled';
    const url = trackUrl(o.courier, o.tracking_no);
    $('#oTitle').textContent = `${orderNo(o)} · ${status[o.status]}`;
    $('#oBody').innerHTML = `
      <div class="split2">
        <div>
          <p class="tiny muted">Items</p>
          <div class="items" style="margin-top:8px">${o.items.map((i) => `<div class="item"><span>${i.qty} × ${esc(i.product_name)}${i.colour ? ' — ' + esc(i.colour) : ''} <b>(${esc(i.size)})</b></span><span>${money(i.unit_price_sen * i.qty)}</span></div>`).join('')}</div>
          <div class="totals mt">
            <div><span>Subtotal</span><span>${money(o.subtotal_sen)}</span></div>
            ${o.discount_sen ? `<div class="discount"><span>Coupon ${esc(o.coupon_code || '')}</span><span>− ${money(o.discount_sen)}</span></div>` : ''}
            <div><span>Delivery</span><span>${money(o.shipping_sen)}</span></div>
            <div class="grand"><span>Total</span><span>${money(o.total_sen)}</span></div>
          </div>
          <dl class="kv mt">
            <dt>Placed</dt><dd>${date(o.created_at, true)}</dd>
            <dt>Customer</dt><dd><a href="mailto:${esc(o.email)}?subject=${encodeURIComponent('Your MINOX order ' + orderNo(o))}" style="text-decoration:underline">${esc(o.email)}</a></dd>
            <dt>Pays with</dt><dd>${esc(payLabel(o.payment_method))}</dd>
            ${o.customer_note ? `<dt>Their note</dt><dd>${esc(o.customer_note)}</dd>` : ''}
          </dl>
          <button class="btn btn-sm mt" type="button" id="oInvoice">Download invoice (PDF)</button>
        </div>
        <div>
          <div class="spread"><p class="tiny muted">Ship to</p><button class="btn btn-sm" type="button" id="copyAddr">Copy address</button></div>
          <p class="small copyable" style="margin-top:8px">${esc(address)}</p>
          <p class="tiny muted mt">Home address <span class="hint" style="text-transform:none;letter-spacing:0">from My details, when ordered</span></p>
          <p class="small copyable" style="margin-top:8px">${o.home_address ? esc(o.home_address) : '<span class="muted">Not given</span>'}</p>
          <p class="tiny muted mt">History</p>
          <ul class="timeline" style="margin-top:8px">${o.events.map((e) => `<li><time>${date(e.created_at, true)}</time><span>${esc(status[e.status] || e.status)}${e.note && e.note !== 'Order placed' ? ' — ' + esc(e.note) : ''}</span></li>`).join('')}</ul>
        </div>
      </div>
      <form class="form panel mt" id="orderForm" style="background:#fafaf8">
        <h2 style="margin:0">Update</h2>
        ${locked ? '<p class="small">This order is cancelled and its stock went back on the shelf. It can’t be reopened.</p>' : ''}
        <div class="row2">
          <label>Status<select name="status" ${locked ? 'disabled' : ''}>${Object.keys(status).map((s) => `<option value="${s}" ${s === o.status ? 'selected' : ''}>${status[s]}</option>`).join('')}</select></label>
          <label>Payment<select name="payment_status">${['unpaid', 'paid', 'refunded', 'failed'].map((s) => `<option ${s === o.payment_status ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
        </div>
        <div class="row3">
          <label>Courier<input name="courier" list="couriers" value="${esc(o.courier || '')}" placeholder="J&T Express"></label>
          <label>Tracking number<input name="tracking_no" value="${esc(o.tracking_no || '')}"></label>
          <label>Payment reference <span class="hint">Optional</span><input name="payment_ref" value="${esc(o.payment_ref || '')}"></label>
        </div>
        <datalist id="couriers"><option>J&T Express</option><option>Pos Laju</option><option>Ninja Van</option><option>DHL eCommerce</option><option>City-Link Express</option><option>GDEX</option><option>Shopee Express</option></datalist>
        ${url ? `<p class="small"><a href="${esc(url)}" target="_blank" rel="noopener" style="text-decoration:underline">Check tracking on the courier’s site ↗</a></p>` : ''}
        <label>Private note <span class="hint">Only admins see this</span><textarea name="admin_note" rows="2">${esc(o.admin_note || '')}</textarea></label>
        <div class="row">
          <button class="btn btn-dark" type="submit">Save changes</button>
          ${!locked && o.status === 'pending_payment' ? '<button class="btn" type="button" data-quick="paid">Mark as paid</button>' : ''}
          ${!locked && ['paid', 'packing'].includes(o.status) ? '<button class="btn" type="button" data-quick="shipped">Mark as shipped</button>' : ''}
          ${!locked && o.status === 'shipped' ? '<button class="btn" type="button" data-quick="delivered">Mark as delivered</button>' : ''}
        </div>
        <p class="msg" id="oMsg" role="status"></p>
      </form>`;
    $('#oInvoice').addEventListener('click', () => pdfSafe(() => MINOX.pdf.invoice(o)));
    $('#copyAddr').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(address); toast('Address copied.'); } catch (e) { toast('Copy didn’t work — select the address and copy it.'); }
    });
    const form = $('#orderForm');
    const save = async (patch) => {
      if (patch.status === 'cancelled' && o.status !== 'cancelled' && !confirm('Cancel this order? Its items go back into stock, and it can’t be reopened.')) return;
      if (patch.status === 'shipped' && !patch.tracking_no && !confirm('No tracking number yet. Mark as shipped anyway?')) return;
      $$('button', form).forEach((b) => (b.disabled = true));
      try {
        const updated = await A.updateOrder(o.id, patch);
        orders = orders.map((x) => (x.id === o.id ? updated : x));
        renderOrders(); renderOverview();
        toast(`${orderNo(o)} updated.`);
        openOrder(updated);
      } catch (err) { setMsg($('#oMsg'), err.message, true); $$('button', form).forEach((b) => (b.disabled = false)); }
    };
    const fields = () => {
      const f = new FormData(form);
      const patch = {
        payment_status: f.get('payment_status'), courier: f.get('courier').trim() || null,
        tracking_no: f.get('tracking_no').trim() || null, payment_ref: f.get('payment_ref').trim() || null, admin_note: f.get('admin_note').trim() || null,
      };
      if (!locked) patch.status = f.get('status');
      return patch;
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); save(fields()); });
    form.addEventListener('click', (e) => {
      const q = e.target.closest('[data-quick]');
      if (!q) return;
      const patch = { ...fields(), status: q.dataset.quick };
      if (q.dataset.quick === 'paid') patch.payment_status = 'paid';
      save(patch);
    });
    if (!oDlg.open) openDlg(oDlg);
  }
  document.addEventListener('click', (e) => {
    const r = e.target.closest('[data-order]');
    if (!r) return;
    e.preventDefault();
    const o = orders.find((x) => x.id === r.dataset.order);
    if (o) openOrder(o);
  });

  /* --- Settings ------------------------------------------------------------------- */
  const sForm = $('#settingsForm');
  function renderSettings() {
    sForm.shop_open.checked = !!settings.shop_open;
    sForm.shipping_west.value = rm(settings.shipping_west_sen);
    sForm.shipping_east.value = rm(settings.shipping_east_sen);
    sForm.free_over.value = rm(settings.free_shipping_over_sen);
  }
  sForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const open = sForm.shop_open.checked;
    if (open && !settings.shop_open && !products.some((p) => p.status === 'live')) {
      if (!confirm('No shirts are Live yet, so the shop would be empty. Open it anyway?')) return;
    }
    try {
      settings = await A.saveSettings({
        shop_open: open, shipping_west_sen: toSen(sForm.shipping_west.value) || 0,
        shipping_east_sen: toSen(sForm.shipping_east.value) || 0, free_shipping_over_sen: toSen(sForm.free_over.value),
      });
      setMsg($('#settingsMsg'), open ? 'Saved. The shop is open.' : 'Saved. The shop shows “Coming soon”.');
      renderOverview();
    } catch (err) { setMsg($('#settingsMsg'), err.message, true); }
  });

  async function renderAdmins() {
    try {
      const list = await A.adminEmails();
      $('#adminRows').innerHTML = list.map((a) => `<tr><td>${esc(a.email)}${a.email === me.email ? ' <span class="small muted">(you)</span>' : ''}</td>
        <td style="text-align:right">${a.email === me.email ? '' : `<button class="btn btn-sm btn-danger" data-unadmin="${esc(a.email)}">Remove</button>`}</td></tr>`).join('');
    } catch (err) { $('#adminRows').innerHTML = `<tr><td>${esc(err.message)}</td></tr>`; }
  }
  $('#adminRows').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-unadmin]');
    if (!b || !confirm(`Remove admin access for ${b.dataset.unadmin}?`)) return;
    try { await A.removeAdminEmail(b.dataset.unadmin); toast('Admin removed.'); renderAdmins(); } catch (err) { toast(err.message); }
  });
  $('#addAdminForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await A.addAdminEmail(e.target.email.value); e.target.reset(); toast('Admin added.'); renderAdmins(); } catch (err) { toast(err.message); }
  });
  if (A && A.resetDemo) {
    $('#demoPanel').hidden = false;
    $('#resetDemo').addEventListener('click', async () => {
      if (!confirm('Delete all demo accounts, orders and shirts in this browser?')) return;
      await A.resetDemo();
      location.href = 'account.html';
    });
  }

  /* --- Reports ---------------------------------------------------------------------
     Totals, profit per collection, coupons, sign-ups and invoices for a period. */
  const REP = MINOX.report;
  let period = REP.range('month');
  let rep = null; // last built report
  let repData = null; // { orders, people, costs, collaborators, missing }
  const pdfSafe = (fn) => { try { fn(); } catch (e) { toast(e.message); } };

  async function loadFinance() {
    const missing = [];
    const soft = (p, fallback) => p.catch((e) => { missing.push(e.message); return fallback; });
    const [all, people, cst, ic, cols] = await Promise.all([A.allOrders(), A.people(), soft(A.costs(), {}), soft(A.itemCosts(), {}), soft(A.collaborators(), [])]);
    costs = cst;
    repData = { orders: all, people, costs: cst, itemCosts: ic, collaborators: cols, missing: [...new Set(missing)] };
    return repData;
  }
  async function loadReports() {
    $('#reportStats').innerHTML = '<p class="small muted">Loading…</p>';
    try { await loadFinance(); } catch (e) { toast(e.message); return; }
    renderReports();
  }
  function renderReports() {
    if (!repData) return;
    rep = REP.build({ orders: repData.orders, products, collections, costs: repData.costs, itemCosts: repData.itemCosts, collaborators: repData.collaborators, profiles: repData.people, from: period.from, to: period.to });
    const T = rep.totals;
    $('#reportNote').hidden = !repData.missing.length;
    $('#reportNote').textContent = repData.missing[0] || '';
    $('#periodTitle').textContent = period.label;
    $('#reportStats').innerHTML = [
      [money(T.revenue), 'Total paid by customers'],
      [T.orders, `Paid orders · ${T.units} shirt(s)`],
      [money(T.profit), T.costMissing ? 'Profit (some cost prices missing)' : 'Profit after cost & shares'],
      [money(T.discount), 'Coupon discounts given'],
      [money(T.net), 'Net shirt sales'],
      [money(T.cost), 'Cost of shirts sold'],
      [money(T.share), 'Collaborator shares'],
      [rep.signups.new, `New sign-ups · ${rep.signups.total} in total`],
    ].map(([b, s]) => `<div class="stat"><b>${esc(String(b))}</b><span>${esc(s)}</span></div>`).join('');

    $('#colRows').innerHTML = rep.byCollection.length ? rep.byCollection.map((g) => `<tr>
        <td><b>${esc(g.name)}</b></td><td class="num">${g.units}</td><td class="num">${money(g.net)}</td>
        <td class="num">${money(g.cost)}${g.costMissing ? ' <span class="warn-dot" title="Some shirts have no cost price">*</span>' : ''}</td>
        <td>${g.collab ? `${esc(g.collab)}<br><span class="small muted">${g.pct}% of ${g.basis}</span>` : '<span class="muted">—</span>'}</td><td class="num">${g.share ? money(g.share) : '—'}</td>
        <td class="num"><b>${money(g.profit)}</b></td></tr>`).join('')
      : '<tr><td colspan="7" class="empty-note">No paid orders in this period.</td></tr>';
    $('#colFoot').innerHTML = rep.byCollection.length ? `<tr><td>Total</td><td class="num">${T.units}</td><td class="num">${money(T.net)}</td><td class="num">${money(T.cost)}</td><td></td><td class="num">${money(T.share)}</td><td class="num">${money(T.profit)}</td></tr>` : '';
    $('#costHint').hidden = !T.costMissing;
    $('#costHint').textContent = `* ${T.costMissing} shirt(s) sold have no cost price, so profit looks higher than it is. Add cost prices in Shirts → edit.`;

    $('#couponUseRows').innerHTML = rep.coupons.length ? rep.coupons.map((c) => `<tr><td><button class="link" type="button" data-cwho="${esc(c.code)}"><b>${esc(c.code)}</b></button></td><td class="num">${c.uses}</td><td class="num">${money(c.discount)}</td><td class="num">${money(c.sales)}</td></tr>`).join('')
      : '<tr><td colspan="4" class="empty-note">No coupons used in this period.</td></tr>';
    $('#couponWho').innerHTML = '';

    $('#shirtRows').innerHTML = rep.byShirt.length ? rep.byShirt.slice(0, 10).map((s) => `<tr><td>${esc(s.name)}${s.colour ? ' — ' + esc(s.colour) : ''}</td><td class="num">${s.units}</td><td class="small">${Object.entries(s.sizes).map(([k, v]) => `${esc(k)}×${v}`).join(' ')}</td></tr>`).join('')
      : '<tr><td colspan="3" class="empty-note">Nothing sold yet.</td></tr>';

    const S = rep.signups;
    $('#peopleSummary').innerHTML = `<b>${S.new}</b> new in ${esc(period.label)} · <b>${S.total}</b> accounts in total · <b>${S.optIn}</b> get announcements`;
    $('#peopleRows').innerHTML = S.list.length ? S.list.slice(0, 200).map((p) => `<tr><td>${esc(p.full_name || '—')}${p.role === 'admin' ? ' <span class="badge">admin</span>' : ''}</td><td>${esc(p.email)}</td><td>${date(p.created_at)}</td><td>${p.news_opt_in ? 'Yes' : '<span class="muted">No</span>'}</td></tr>`).join('')
      : '<tr><td colspan="4" class="empty-note">Nobody signed up in this period.</td></tr>';
    $('#copyPeople').hidden = !S.list.length;

    $('#saleRows').innerHTML = rep.sales.length ? rep.sales.map((o) => `<tr>
        <td><a href="#" data-order="${esc(o.id)}" style="text-decoration:underline">${esc(orderNo(o))}</a></td><td>${date(o.created_at)}</td><td>${esc(o.email)}</td>
        <td>${o.coupon_code ? esc(o.coupon_code) : '<span class="muted">—</span>'}</td><td class="num">${money(o.total_sen)}</td>
        <td><button class="btn btn-sm" type="button" data-invoice="${esc(o.id)}">Invoice PDF</button></td></tr>`).join('')
      : '<tr><td colspan="6" class="empty-note">No paid orders in this period.</td></tr>';
  }
  $$('#periodChips [data-period]').forEach((b) => b.addEventListener('click', () => {
    $$('#periodChips [data-period]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    const custom = b.dataset.period === 'custom';
    $('#periodCustom').hidden = !custom;
    if (custom) {
      if (!$('#periodFrom').value) { const d = new Date(); $('#periodTo').value = d.toISOString().slice(0, 10); d.setDate(1); $('#periodFrom').value = d.toISOString().slice(0, 10); }
      period = REP.range('custom', $('#periodFrom').value, $('#periodTo').value);
    } else period = REP.range(b.dataset.period);
    renderReports();
    renderCollabs();
  }));
  ['#periodFrom', '#periodTo'].forEach((s) => $(s).addEventListener('change', () => {
    if (!$('#periodFrom').value || !$('#periodTo').value) return;
    if ($('#periodFrom').value > $('#periodTo').value) return toast('“From” must be before “To”.');
    period = REP.range('custom', $('#periodFrom').value, $('#periodTo').value);
    renderReports();
  }));
  $('#reportPdf').addEventListener('click', () => { if (rep) pdfSafe(() => MINOX.pdf.salesReport(rep, period)); });
  $('#copyPeople').addEventListener('click', async () => {
    const list = rep ? rep.signups.list.map((p) => p.email).join(', ') : '';
    try { await navigator.clipboard.writeText(list); toast(`${rep.signups.list.length} email(s) copied.`); } catch (e) { toast('Copy didn’t work on this browser.'); }
  });
  $('#couponUseRows').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cwho]');
    if (!b || !rep) return;
    const c = rep.coupons.find((x) => x.code === b.dataset.cwho);
    $('#couponWho').innerHTML = `<p class="tiny muted mt">Who used ${esc(c.code)}</p><ul class="who-list">${c.orders.map((o) => `<li><a href="#" data-order="${esc(o.id)}" style="text-decoration:underline">${esc(orderNo(o))}</a> · ${esc(o.email)} · ${date(o.created_at)} · −${money(o.discount_sen)}</li>`).join('')}</ul>`;
  });
  // Open an order or its invoice from anywhere in Reports.
  $('[data-pane="reports"]').addEventListener('click', (e) => {
    const inv = e.target.closest('[data-invoice]');
    const od = e.target.closest('[data-order]');
    const find = (id) => (repData && repData.orders.find((o) => o.id === id)) || orders.find((o) => o.id === id);
    if (inv) { const o = find(inv.dataset.invoice); if (o) pdfSafe(() => MINOX.pdf.invoice(o)); }
    else if (od) { e.preventDefault(); const o = orders.find((x) => x.id === od.dataset.order); if (o) openOrder(o); else toast('Open Orders to see this one.'); }
  });

  /* --- Collaborators ---------------------------------------------------------------- */
  let collabs = [];
  let editingL = null;
  const lDlg = $('#collabDlg');
  const lForm = $('#collabForm');
  async function loadCollabs() {
    $('#collabRows').innerHTML = '<tr><td colspan="6" class="empty-note">Loading…</td></tr>';
    try {
      await loadFinance();
      collabs = await A.collaborators();
      $('#collabNote').hidden = true;
    } catch (e) {
      collabs = [];
      $('#collabNote').hidden = false; $('#collabNote').textContent = e.message;
    }
    renderCollabs();
  }
  function renderCollabs() {
    if (!$('#collabRows')) return;
    const name = (id) => (collections.find((c) => c.id === id) || {}).name || 'Deleted collection';
    const month = REP.range('month');
    // This month's numbers, with the same maths as Reports.
    const monthRep = repData ? REP.build({ orders: repData.orders, products, collections, costs: repData.costs, itemCosts: repData.itemCosts, collaborators: collabs, profiles: [], from: month.from, to: month.to }) : null;
    const mine = (c) => (monthRep ? monthRep.byCollection.filter((g) => (c.collection_ids || []).includes(g.id)) : []);
    const sold = (c) => mine(c).reduce((n, g) => n + g.units, 0);
    const owed = (c) => mine(c).filter((g) => g.collab === c.name).reduce((n, g) => n + g.share, 0);
    $('#collabRows').innerHTML = collabs.length ? collabs.map((c) => `<tr>
        <td><b><a href="#" data-editcollab="${esc(c.id)}" style="text-decoration:underline">${esc(c.name)}</a></b><br><span class="small muted">${esc(c.email)}</span>${c.active === false ? ' <span class="badge s-cancelled">Off</span>' : ''}</td>
        <td>${(c.collection_ids || []).map((id) => esc(name(id))).join(', ') || '<span class="muted">None yet</span>'}</td>
        <td><b>${Number(c.share_percent)}%</b> them · ${Math.round((100 - Number(c.share_percent)) * 100) / 100}% MINOX<br><span class="small muted">of ${c.share_basis === 'sales' ? 'sales' : 'profit'}</span></td>
        <td class="num">${sold(c)}</td><td class="num">${money(owed(c))}</td>
        <td><button class="btn btn-sm" type="button" data-statement="${esc(c.id)}">Statement PDF</button></td></tr>`).join('')
      : `<tr><td colspan="6" class="empty-note">No collaborators yet.</td></tr>`;
  }
  function openCollab(c) {
    editingL = c;
    lForm.reset();
    $('#lTitle').textContent = c ? 'Edit collaborator' : 'Add a collaborator';
    const chosen = c ? c.collection_ids || [] : [];
    $('#lCollections').innerHTML = collections.length
      ? collections.map((k) => `<label class="check"><input type="checkbox" data-lcol="${esc(k.id)}" ${chosen.includes(k.id) ? 'checked' : ''}><span>${esc(k.name)}</span></label>`).join('')
      : '<p class="small muted">No collections yet — add one in Collections first.</p>';
    if (c) { lForm.name.value = c.name; lForm.email.value = c.email; lForm.share_percent.value = Number(c.share_percent); lForm.share_basis.value = c.share_basis || 'profit'; lForm.note.value = c.note || ''; lForm.active.checked = c.active !== false; }
    syncSplit('share_percent');
    $('#lDelete').hidden = !c;
    setMsg($('#lMsg'), '');
    openDlg(lDlg);
  }
  $('#newCollab').addEventListener('click', () => openCollab(null));
  // The two percentages always add up to 100.
  const round2 = (n) => Math.round(n * 100) / 100;
  function syncSplit(from) {
    const f = lForm;
    const v = Math.min(100, Math.max(0, parseFloat(f[from].value) || 0));
    if (from === 'share_percent') f.minox_percent.value = round2(100 - v); else f.share_percent.value = round2(100 - v);
    const pct = parseFloat(f.share_percent.value) || 0;
    const who = f.name.value.trim() || 'The collaborator';
    const eg = f.share_basis.value === 'sales'
      ? { line: 'Example: a shirt sells for RM150.00', base: 15000 }
      : { line: 'Example: a shirt sells for RM150.00 and costs RM120.00 to make, so the profit is RM30.00', base: 3000 };
    const them = REP.splitOf(eg.base, pct);
    $('#lExample').innerHTML = `${esc(eg.line)} → <b>${esc(who)} gets ${money(them)}</b>, MINOX keeps <b>${money(eg.base - them)}</b>.`;
  }
  ['share_percent', 'minox_percent'].forEach((n) => lForm[n].addEventListener('input', () => syncSplit(n)));
  ['share_basis', 'name'].forEach((n) => lForm[n].addEventListener('input', () => syncSplit('share_percent')));
  $('#collabRows').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-editcollab]');
    const st = e.target.closest('[data-statement]');
    if (ed) { e.preventDefault(); openCollab(collabs.find((c) => c.id === ed.dataset.editcollab)); }
    if (st) {
      st.disabled = true;
      try {
        const s = await A.collabStatement(st.dataset.statement, period.from, period.to);
        MINOX.pdf.collabStatement(s, REP.statement(s), period);
      } catch (err) { toast(err.message); }
      finally { st.disabled = false; }
    }
  });
  lForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = lForm;
    const pct = parseFloat(f.share_percent.value || '0');
    if (!(pct >= 0 && pct <= 100)) return setMsg($('#lMsg'), 'Share must be between 0 and 100%.', true);
    const picked = $$('[data-lcol]', lDlg).filter((x) => x.checked).map((x) => x.dataset.lcol);
    $('#lSave').disabled = true;
    try {
      await A.saveCollaborator({ id: editingL && editingL.id, name: f.name.value, email: f.email.value, share_percent: pct, share_basis: f.share_basis.value, note: f.note.value.trim(), active: f.active.checked }, picked);
      lDlg.close();
      toast(`${f.name.value.trim()} saved. Tell them to sign up with ${f.email.value.trim().toLowerCase()} and open Account.`);
      await loadCollabs();
    } catch (err) { setMsg($('#lMsg'), err.message, true); }
    finally { $('#lSave').disabled = false; }
  });
  $('#lDelete').addEventListener('click', async () => {
    if (!editingL || !confirm(`Remove ${editingL.name}? They will no longer see any sales. Their MINOX account stays.`)) return;
    try { await A.deleteCollaborator(editingL.id); lDlg.close(); toast('Collaborator removed.'); await loadCollabs(); }
    catch (err) { setMsg($('#lMsg'), err.message, true); }
  });

  /* --- Start ------------------------------------------------------------------------ */
  async function start() {
    if (api.mode === 'offline') {
      return stop(`<h2>The database isn’t connected yet.</h2>
        <p class="small">Follow the steps in README.md → “Database” to connect Supabase. Then sign up with ${esc(cfg.adminEmail)} and come back here.</p>
        <p class="small mt">Want to try the admin page first? <a href="admin.html?demo" style="text-decoration:underline">Open it in demo mode</a> (saved in this browser only).</p>`);
    }
    try { me = await api.auth.user(); } catch (e) { return stop(`<p class="banner err">${esc(e.message)}</p>`); }
    if (!me) return stop('<h2>Admin</h2><p class="small">Log in with the MINOX admin account to continue.</p><p class="mt"><a class="btn btn-dark" href="account.html?next=admin.html">Log in</a></p>');
    if (me.role !== 'admin') return stop('<h2>This page is for the MINOX team.</h2><p class="small">You are logged in as ' + esc(me.email) + ', which is not an admin account.</p><p class="mt"><a class="btn btn-dark" href="index.html">Back to MINOX</a></p>');
    try { await Promise.all([loadCatalog(), loadOrders()]); }
    catch (e) { return stop(`<p class="banner err">${esc(e.message)}</p>`); }
    renderAdmins();
    $('#loading').hidden = true;
    $('#adminApp').hidden = false;
    const start = location.hash.slice(1);
    view(VIEWS.includes(start) ? start : 'overview');
  }
  window.addEventListener('hashchange', () => {
    const v = location.hash.slice(1);
    if (!$('#adminApp').hidden && VIEWS.includes(v)) view(v);
  });
  api.auth.onChange((event) => { if (event === 'SIGNED_OUT') location.href = 'account.html'; });
  start();
})();
