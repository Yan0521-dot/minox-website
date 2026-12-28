/* ==========================================================================
   PDF downloads: order invoice, sales report, collaborator statement.
   Uses jsPDF + AutoTable (js/vendor). Built in the browser; nothing is uploaded.
   ========================================================================== */
window.MINOX = window.MINOX || {};

MINOX.pdf = (function () {
  const cfg = MINOX.config;
  const co = cfg.company || {};
  const BRAND = co.legalName || cfg.brand.name;

  // The built-in PDF fonts only know Latin-1: swap fancy punctuation.
  const t = (v) => String(v ?? '')
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/\u2192/g, '->')
    .replace(/[^\x00-\xFF]/g, '');
  const rm = (sen) => 'RM ' + ((sen || 0) / 100).toFixed(2);
  const day = (iso) => new Date(iso).toLocaleDateString('en-MY', { day: '2-digit', month: 'short', year: 'numeric' });
  const stamp = () => new Date().toLocaleString('en-MY', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  function doc() {
    if (!window.jspdf || !window.jspdf.jsPDF) throw new Error('The PDF tool did not load. Refresh the page and try again.');
    const d = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
    if (typeof d.autoTable !== 'function') throw new Error('The PDF table tool did not load. Refresh the page and try again.');
    return d;
  }

  // Black header band with the business details; returns the y to continue from.
  function header(d, title, sub) {
    const W = d.internal.pageSize.getWidth();
    d.setFillColor(10, 10, 10); d.rect(0, 0, W, 30, 'F');
    d.setTextColor(255); d.setFont('helvetica', 'bold'); d.setFontSize(20); d.text('MINOX', 14, 15);
    d.setFont('helvetica', 'normal'); d.setFontSize(8.5);
    const right = [BRAND, co.regNo ? 'SSM ' + co.regNo : '', co.address, cfg.contactEmail].filter(Boolean).map(t);
    right.forEach((line, i) => d.text(line, W - 14, 9 + i * 4.2, { align: 'right' }));
    d.setTextColor(10); d.setFont('helvetica', 'bold'); d.setFontSize(17); d.text(t(title), 14, 44);
    d.setFont('helvetica', 'normal'); d.setFontSize(9.5); d.setTextColor(90);
    let y = 50;
    (Array.isArray(sub) ? sub : [sub]).filter(Boolean).forEach((s) => { d.text(t(s), 14, y); y += 5; });
    d.setTextColor(10);
    return y + 3;
  }

  function footer(d) {
    const n = d.internal.getNumberOfPages();
    const W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight();
    for (let i = 1; i <= n; i++) {
      d.setPage(i); d.setFontSize(8); d.setTextColor(130);
      d.text(t(`${BRAND} · generated ${stamp()}`), 14, H - 8);
      d.text(`Page ${i} of ${n}`, W - 14, H - 8, { align: 'right' });
    }
    d.setTextColor(10);
  }

  const tableStyle = {
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 8.8, cellPadding: 2, lineColor: [225, 223, 216], lineWidth: 0.2, textColor: [20, 20, 20] },
    headStyles: { fillColor: [10, 10, 10], textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: [242, 241, 237], textColor: 10, fontStyle: 'bold' },
    margin: { left: 14, right: 14 },
  };
  function table(d, y, head, body, opts = {}) {
    const cols = opts.columns || {};
    d.autoTable({
      ...tableStyle, startY: y, head: [head.map(t)], body: body.map((r) => r.map(t)), foot: opts.foot ? [opts.foot.map(t)] : undefined, columnStyles: cols, showFoot: 'lastPage',
      // Line up headings and totals with right-aligned number columns.
      didParseCell: (h) => { if (h.section !== 'body' && cols[h.column.index] && cols[h.column.index].halign) h.cell.styles.halign = cols[h.column.index].halign; },
    });
    return d.lastAutoTable.finalY + 8;
  }
  function section(d, y, title) {
    if (y > d.internal.pageSize.getHeight() - 40) { d.addPage(); y = 18; }
    d.setFont('helvetica', 'bold'); d.setFontSize(11.5); d.text(t(title), 14, y); d.setFont('helvetica', 'normal');
    return y + 4;
  }
  // Two-column key/value block.
  function kv(d, y, pairs) {
    d.setFontSize(9.5);
    pairs.forEach(([k, v]) => { d.setTextColor(110); d.text(t(k), 14, y); d.setTextColor(10); d.text(t(v), 70, y); y += 5.4; });
    return y + 3;
  }
  const save = (d, name) => d.save(name.replace(/[^\w.-]+/g, '-'));
  const R = (n) => ({ halign: 'right' });
  const right = (...idx) => Object.fromEntries(idx.map((i) => [i, R()]));

  /* ---- Invoice for one order --------------------------------------------- */
  function invoice(o) {
    const d = doc();
    const no = 'MX-' + o.order_no;
    const paid = o.payment_status === 'paid';
    let y = header(d, paid ? 'Invoice / Receipt' : 'Invoice', [`Invoice INV-${no} · Order ${no} · ${day(o.created_at)}`, paid ? 'Status: PAID' : `Status: ${String(o.payment_status || 'unpaid').toUpperCase()} - please pay to the details we emailed you.`]);
    const W = d.internal.pageSize.getWidth();
    d.setFontSize(9); d.setTextColor(110); d.text('BILL / SHIP TO', 14, y); d.text('PAYMENT', W / 2 + 4, y); d.setTextColor(10); y += 5;
    const ship = [o.ship_name, o.ship_phone, o.email, o.ship_line1, o.ship_line2, `${o.ship_postcode || ''} ${o.ship_city || ''}`.trim(), [o.ship_state, o.ship_country || 'Malaysia'].filter(Boolean).join(', ')].filter(Boolean);
    const payLabel = (MINOX.ui && MINOX.ui.payLabel) ? MINOX.ui.payLabel(o.payment_method) : o.payment_method;
    const pay = [`Method: ${payLabel}`, `Payment: ${o.payment_status || 'unpaid'}`, o.payment_ref ? `Reference: ${o.payment_ref}` : '', o.coupon_code ? `Coupon: ${o.coupon_code}` : ''].filter(Boolean);
    ship.forEach((s, i) => d.text(t(s), 14, y + i * 4.6));
    pay.forEach((s, i) => d.text(t(s), W / 2 + 4, y + i * 4.6));
    y += Math.max(ship.length, pay.length) * 4.6 + 6;
    const items = (o.items || []).map((i) => [`${i.product_name}${i.colour ? ' - ' + i.colour : ''}`, i.size, String(i.qty), rm(i.unit_price_sen), rm(i.unit_price_sen * i.qty)]);
    y = table(d, y, ['Item', 'Size', 'Qty', 'Unit price', 'Amount'], items, { columns: right(2, 3, 4) });
    const rows = [['Subtotal', rm(o.subtotal_sen)]];
    if (o.discount_sen) rows.push([`Coupon ${o.coupon_code || ''}`, '- ' + rm(o.discount_sen)]);
    rows.push(['Delivery', rm(o.shipping_sen)]);
    d.autoTable({ ...tableStyle, theme: 'plain', startY: y - 4, body: rows.map((r) => r.map(t)), foot: [['Total', rm(o.total_sen)]], margin: { left: W - 14 - 80, right: 14 }, columnStyles: { 1: { halign: 'right' } }, footStyles: { ...tableStyle.footStyles, fontSize: 10.5 } });
    y = d.lastAutoTable.finalY + 10;
    d.setFontSize(8.5); d.setTextColor(110);
    d.text(t('Prices in Malaysian Ringgit. Thank you for supporting MINOX.'), 14, y);
    d.text(t(`Questions: ${cfg.contactEmail}`), 14, y + 4.5);
    footer(d);
    save(d, `MINOX-invoice-${no}.pdf`);
  }

  /* ---- Sales report -------------------------------------------------------- */
  function salesReport(r, period) {
    const d = doc();
    const T = r.totals;
    let y = header(d, 'Sales report', [`Period: ${period.label}`, 'A sale is an order marked paid and not cancelled. Coupon discounts are spread over each order\'s items by price.']);
    y = section(d, y, 'Summary');
    y = table(d, y + 2, ['Item', 'Amount'], [
      ['Orders (paid)', String(T.orders)], ['Shirts sold', String(T.units)],
      ['Item sales before discounts', rm(T.gross)], ['Coupon discounts', '- ' + rm(T.discount)],
      ['Delivery charged', rm(T.shipping)], ['Total paid by customers', rm(T.revenue)],
      ['Net item sales (after discounts, before delivery)', rm(T.net)],
      ['Cost of shirts sold', rm(T.cost) + (T.costMissing ? ` (${T.costMissing} without a cost price)` : '')],
      ['Collaborator shares', '- ' + rm(T.share)], ['Gross profit (net sales - cost - shares)', rm(T.profit)],
      ['Average order', rm(T.avg)], ['Unpaid / cancelled orders in period', `${T.unpaid} / ${T.cancelled}`],
    ], { columns: right(1) });

    y = section(d, y, 'By collection');
    y = table(d, y + 2, ['Collection', 'Units', 'Net sales', 'Cost', 'Collaborator', 'Their share', 'MINOX profit'],
      r.byCollection.map((g) => [g.name, String(g.units), rm(g.net), rm(g.cost) + (g.costMissing ? '*' : ''), g.collab ? `${g.collab} (${g.pct}% of ${g.basis})` : '-', rm(g.share), rm(g.profit)]),
      { columns: right(1, 2, 3, 5, 6), foot: ['Total', String(T.units), rm(T.net), rm(T.cost), '', rm(T.share), rm(T.profit)] });
    if (T.costMissing) { d.setFontSize(8); d.setTextColor(110); d.text('* Some shirts have no cost price yet; add it in Admin > Shirts.', 14, y - 5); d.setTextColor(10); y += 2; }

    y = section(d, y, 'Best-selling shirts');
    y = table(d, y + 2, ['Shirt', 'Units', 'Sizes', 'Net sales'],
      r.byShirt.slice(0, 25).map((s) => [`${s.name}${s.colour ? ' - ' + s.colour : ''}`, String(s.units), Object.entries(s.sizes).map(([k, v]) => `${k} x${v}`).join(', '), rm(s.net)]),
      { columns: right(1, 3) });

    y = section(d, y, 'Coupons used');
    y = r.coupons.length
      ? table(d, y + 2, ['Code', 'Times used', 'Discount given', 'Orders total'], r.coupons.map((c) => [c.code, String(c.uses), rm(c.discount), rm(c.sales)]), { columns: right(1, 2, 3) })
      : (d.setFontSize(9), d.text('No coupons used in this period.', 14, y + 4), y + 12);

    y = section(d, y, 'Sign-ups');
    y = table(d, y + 2, ['Sign-ups', 'Count'], [['Accounts in total', String(r.signups.total)], ['New accounts in this period', String(r.signups.new)], ['Subscribed to announcements', String(r.signups.optIn)]], { columns: right(1) });

    y = section(d, y, 'Orders in this period');
    table(d, y + 2, ['Order', 'Date', 'Customer', 'Items', 'Coupon', 'Total'],
      r.sales.map((o) => ['MX-' + o.order_no, day(o.created_at), o.email, (o.items || []).map((i) => `${i.qty}x ${i.product_name} (${i.size})`).join(', '), o.coupon_code || '-', rm(o.total_sen)]),
      { columns: { 5: { halign: 'right' }, 3: { cellWidth: 62 } } });
    footer(d);
    save(d, `MINOX-sales-report-${period.label}.pdf`);
  }

  /* ---- Collaborator statement --------------------------------------------- */
  function collabStatement(s, st, period) {
    const d = doc();
    const c = s.collaborator || {};
    const T = st.totals;
    const onProfit = st.basis !== 'sales';
    const name = (x) => `${x.product}${x.colour ? ' - ' + x.colour : ''}`;
    let y = header(d, 'Collaborator statement', [`${c.name} · ${period.label}`, `Collections: ${(s.collections || []).map((x) => x.name).join(', ') || '-'}`,
      `Agreed split of ${onProfit ? 'profit' : 'sales'}: ${st.pct}% to ${c.name}, ${st.minoxPct}% to MINOX`]);
    y = section(d, y, 'Summary');
    const rows = [
      ['Orders / pieces sold', `${T.orders} / ${T.units}`],
      ['Sales before coupons', rm(T.gross)], ['Coupon discounts', '- ' + rm(T.discount)], ['Sales after coupons', rm(T.net)],
    ];
    if (onProfit) rows.push(['Production cost', '- ' + rm(T.cost)], ['Profit to split', rm(T.profit)]);
    rows.push([`MINOX keeps (${st.minoxPct}%)`, rm(T.minox)], [`Amount due to ${c.name} (${st.pct}%)`, rm(T.share)]);
    d.autoTable({ ...tableStyle, startY: y + 2, head: [['Item', 'Amount'].map(t)], body: rows.map((r) => r.map(t)), columnStyles: { 1: { halign: 'right' } },
      didParseCell: (h) => { if (h.section === 'head' && h.column.index === 1) h.cell.styles.halign = 'right'; if (h.section === 'body' && h.row.index === rows.length - 1) { h.cell.styles.fontStyle = 'bold'; h.cell.styles.fontSize = 10.5; h.cell.styles.fillColor = [242, 241, 237]; } } });
    y = d.lastAutoTable.finalY + 4;
    d.setFontSize(8); d.setTextColor(110);
    const notes = [onProfit ? 'Profit = sale price after coupons - production cost. Delivery charges are not included.' : 'Split on the sale price after coupons. Delivery charges are not included.',
      'Only paid orders that are not cancelled are counted. If a sale makes a loss, nothing is due to the collaborator for it.'];
    if (onProfit && st.costMissing) notes.push(`${st.costMissing} piece(s) had no production cost entered, so their full sale price is counted as profit.`);
    notes.forEach((n, i) => d.text(t(n), 14, y + i * 4));
    d.setTextColor(10);
    y += notes.length * 4 + 6;
    y = section(d, y, 'By product and size');
    y = table(d, y + 2, ['Product', 'Size', 'Qty', 'Sales', 'Cost', 'Profit', 'To you', 'MINOX'],
      st.byProduct.map((p) => [name(p), p.size, String(p.qty), rm(p.net), rm(p.cost), rm(p.profit), rm(p.share), rm(p.minox)]),
      { columns: right(2, 3, 4, 5, 6, 7), foot: ['Total', '', String(T.units), rm(T.net), rm(T.cost), rm(T.profit), rm(T.share), rm(T.minox)] });
    y = section(d, y, 'Every sale');
    table(d, y + 2, ['Order', 'Date', 'Product', 'Size', 'Qty', 'Sales', 'Cost', 'Profit', 'To you'],
      st.lines.map((l) => ['MX-' + l.order_no, day(l.date), name(l), l.size, String(l.qty), rm(l.net_sen), l.cost_known ? rm(l.cost_sen) : 'not set', rm(l.profit_sen), rm(l.share_sen)]),
      { columns: right(4, 5, 6, 7, 8) });
    footer(d);
    save(d, `MINOX-statement-${c.name}-${period.label}.pdf`);
  }

  return { invoice, salesReport, collabStatement, available: () => !!(window.jspdf && window.jspdf.jsPDF) };
})();
