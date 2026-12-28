/* Collaborator page: sales of the collaborator's own collections only.
   The database returns order numbers, dates and items — never customer details. */
(function () {
  const { config: cfg, api, ui } = MINOX;
  const { $, $$, esc, money, date, toast } = ui;
  const REP = MINOX.report;
  ui.doodleBg();
  ui.demoBanner();

  let period = REP.range('month');
  let raw = null;
  let st = null;

  const stop = (html) => { $('#loading').hidden = true; $('#stop').hidden = false; $('#stop').innerHTML = `<div class="panel narrow" style="margin:0">${html}</div>`; };

  async function load() {
    $('#pStats').innerHTML = '<p class="small muted">Loading…</p>';
    try { raw = await api.collab.statement(period.from, period.to); }
    catch (e) { toast(e.message); return; }
    st = REP.statement(raw);
    render();
  }

  function render() {
    const T = st.totals;
    const cols = (raw.collections || []).map((c) => c.name);
    $('#pName').textContent = raw.collaborator ? raw.collaborator.name : 'Your sales';
    const onProfit = st.basis !== 'sales';
    $('#pLead').innerHTML = cols.length ? `Sales of <b>${cols.map(esc).join(', ')}</b>.` : 'No collection is linked to your account yet. Ask MINOX to link it.';
    $('#pSplit').innerHTML = `<b>Agreed split of ${onProfit ? 'profit' : 'sales'}:</b> <span><b>${st.pct}%</b> to you · <b>${st.minoxPct}%</b> to MINOX</span>
      <span class="small muted">${onProfit ? 'Profit = sale price after coupons − production cost.' : 'Split on the sale price after coupons.'}</span>`;
    $('#periodTitle').textContent = period.label;
    $('#pStats').innerHTML = [
      [T.units, `Pieces sold · ${T.orders} order(s)`], [money(T.net), 'Sales (after coupons)'],
      onProfit ? [money(T.cost), 'Production cost'] : null, onProfit ? [money(T.profit), 'Profit'] : null,
      [money(T.share), `You receive (${st.pct}%)`], [money(T.minox), `MINOX keeps (${st.minoxPct}%)`],
    ].filter(Boolean).map(([b, s], i, all) => `<div class="stat${i === all.length - 2 ? ' stat-hi' : ''}"><b>${esc(String(b))}</b><span>${esc(s)}</span></div>`).join('');
    $('#pCostNote').hidden = !(onProfit && st.costMissing);
    $('#pCostNote').textContent = `${st.costMissing} piece(s) don’t have a production cost entered yet, so their profit is shown as the full sale price. MINOX will update this.`;
    const name = (x) => `${esc(x.product)}${x.colour ? ' — ' + esc(x.colour) : ''}`;
    $('#prodRows').innerHTML = st.byProduct.length ? st.byProduct.map((p) => `<tr><td>${name(p)}</td><td>${esc(p.size)}</td><td class="num">${p.qty}</td><td class="num">${money(p.net)}</td><td class="num">${money(p.cost)}</td><td class="num">${money(p.profit)}</td><td class="num"><b>${money(p.share)}</b></td><td class="num">${money(p.minox)}</td></tr>`).join('')
      : '<tr><td colspan="8" class="empty-note">No sales in this period yet.</td></tr>';
    $('#prodFoot').innerHTML = st.byProduct.length ? `<tr><td>Total</td><td></td><td class="num">${T.units}</td><td class="num">${money(T.net)}</td><td class="num">${money(T.cost)}</td><td class="num">${money(T.profit)}</td><td class="num">${money(T.share)}</td><td class="num">${money(T.minox)}</td></tr>` : '';
    $('#lineRows').innerHTML = st.lines.length ? [...st.lines].reverse().map((l) => `<tr><td>MX-${esc(l.order_no)}</td><td>${date(l.date)}</td><td>${name(l)}</td><td>${esc(l.size)}</td><td class="num">${l.qty}</td><td class="num">${money(l.net_sen)}</td><td class="num">${l.cost_known ? money(l.cost_sen) : '<span class="muted">not set</span>'}</td><td class="num">${money(l.profit_sen)}</td><td class="num"><b>${money(l.share_sen)}</b></td></tr>`).join('')
      : '<tr><td colspan="9" class="empty-note">No sales in this period yet.</td></tr>';
  }

  $$('#periodChips [data-period]').forEach((b) => b.addEventListener('click', () => {
    $$('#periodChips [data-period]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    const custom = b.dataset.period === 'custom';
    $('#periodCustom').hidden = !custom;
    if (custom) {
      if (!$('#periodFrom').value) { const d = new Date(); $('#periodTo').value = d.toISOString().slice(0, 10); d.setDate(1); $('#periodFrom').value = d.toISOString().slice(0, 10); }
      period = REP.range('custom', $('#periodFrom').value, $('#periodTo').value);
    } else period = REP.range(b.dataset.period);
    load();
  }));
  ['#periodFrom', '#periodTo'].forEach((s) => $(s).addEventListener('change', () => {
    if (!$('#periodFrom').value || !$('#periodTo').value) return;
    if ($('#periodFrom').value > $('#periodTo').value) return toast('“From” must be before “To”.');
    period = REP.range('custom', $('#periodFrom').value, $('#periodTo').value);
    load();
  }));
  $('#statementPdf').addEventListener('click', () => {
    if (!raw) return;
    try { MINOX.pdf.collabStatement(raw, st, period); } catch (e) { toast(e.message); }
  });

  async function start() {
    if (api.mode === 'offline') return stop('<h2>Not open yet.</h2><p class="small">Collaborator sales open together with the shop.</p>');
    let me = null;
    try { me = await api.auth.user(); } catch (e) { return stop(`<p class="banner err">${esc(e.message)}</p>`); }
    if (!me) return stop('<h2>Collaborator sales</h2><p class="small">Log in with the email MINOX linked to your collaboration.</p><p class="mt"><a class="btn btn-dark" href="account.html?next=partner.html">Log in</a></p>');
    const c = await api.collab.me();
    if (!c) return stop(`<h2>This page is for MINOX collaborators.</h2><p class="small">You’re logged in as ${esc(me.email)}, which isn’t linked to a collaboration. If you think it should be, email <a href="mailto:${esc(cfg.contactEmail)}" style="text-decoration:underline">${esc(cfg.contactEmail)}</a>.</p><p class="mt"><a class="btn btn-dark" href="account.html">Back to my account</a></p>`);
    $('#loading').hidden = true;
    $('#partnerApp').hidden = false;
    await load();
  }
  api.auth.onChange((event) => { if (event === 'SIGNED_OUT') location.href = 'account.html'; });
  start();
})();
