/* ==========================================================================
   Sales report maths, shared by the admin page and the PDFs.
   A sale = an order with payment "paid" that is not cancelled.
   A coupon discount is spread over the items of its order by price
   (the same rule the database uses for collaborator statements).
   ========================================================================== */
window.MINOX = window.MINOX || {};

MINOX.report = (function () {
  const isSale = (o) => o.payment_status === 'paid' && o.status !== 'cancelled';

  // Local-time date ranges. Returns { from, to, label } with `to` exclusive.
  function range(kind, fromStr, toStr) {
    const now = new Date();
    const d = (y, m, day) => new Date(y, m, day);
    const y = now.getFullYear(), m = now.getMonth();
    const fmt = (x) => x.toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' });
    let from, to, label;
    if (kind === 'month') { from = d(y, m, 1); to = d(y, m + 1, 1); label = from.toLocaleDateString('en-MY', { month: 'long', year: 'numeric' }); }
    else if (kind === 'last') { from = d(y, m - 1, 1); to = d(y, m, 1); label = from.toLocaleDateString('en-MY', { month: 'long', year: 'numeric' }); }
    else if (kind === 'year') { from = d(y, 0, 1); to = d(y + 1, 0, 1); label = 'Year ' + y; }
    else if (kind === 'custom' && fromStr && toStr) {
      from = new Date(fromStr + 'T00:00:00'); to = new Date(toStr + 'T00:00:00'); to.setDate(to.getDate() + 1);
      label = `${fmt(from)} – ${fmt(new Date(to.getTime() - 1))}`;
    } else { from = d(2020, 0, 1); to = d(y + 1, 0, 1); label = 'All time'; kind = 'all'; }
    return { kind, from, to, label };
  }

  // Item lines of the sales, each with its share of the order discount.
  function lines(orders, products) {
    const byId = Object.fromEntries((products || []).map((p) => [p.id, p]));
    const out = [];
    orders.filter(isSale).forEach((o) => {
      (o.items || []).forEach((i) => {
        const gross = i.unit_price_sen * i.qty;
        const disc = o.subtotal_sen > 0 ? Math.round((o.discount_sen || 0) * gross / o.subtotal_sen) : 0;
        const p = byId[i.product_id];
        out.push({
          order: o, item: i, gross, discount: disc, net: gross - disc,
          collection_id: i.collection_id || (p && p.collection_id) || null,
          product_id: i.product_id,
        });
      });
    });
    return out;
  }

  // Everything the Reports page and the PDF show.
  // costs: { productId: cost_sen }. collaborators: [{ id, name, share_percent, collection_ids }].
  // itemCosts: { order_item_id: unit cost when sold }. Falls back to today's cost price.
  function build({ orders, products, collections, costs, itemCosts, collaborators, profiles, from, to }) {
    const inRange = (iso) => { const t = new Date(iso); return t >= from && t < to; };
    const periodOrders = orders.filter((o) => inRange(o.created_at));
    const sales = periodOrders.filter(isSale);
    const L = lines(periodOrders, products);
    const sum = (arr, f) => arr.reduce((n, x) => n + (f(x) || 0), 0);

    // Collaborator share per collection (first active collaborator linked to it).
    const collabOf = {};
    (collaborators || []).filter((c) => c.active !== false).forEach((c) => (c.collection_ids || []).forEach((id) => { if (!collabOf[id]) collabOf[id] = c; }));

    const unit = (l) => (itemCosts && itemCosts[l.item.id] != null ? itemCosts[l.item.id] : costs && costs[l.product_id] != null ? costs[l.product_id] : null);
    const costOf = (l) => (unit(l) == null ? null : unit(l) * l.item.qty);

    // By collection
    const colName = Object.fromEntries((collections || []).map((c) => [c.id, c.name]));
    const groups = {};
    L.forEach((l) => {
      const k = l.collection_id || 'none';
      const g = (groups[k] = groups[k] || { id: k, name: k === 'none' ? 'No collection' : colName[k] || 'Deleted collection', units: 0, gross: 0, discount: 0, net: 0, cost: 0, costMissing: 0, collab: null, share: 0 });
      g.units += l.item.qty; g.gross += l.gross; g.discount += l.discount; g.net += l.net;
      const c = costOf(l);
      if (c == null) g.costMissing += l.item.qty; else g.cost += c;
      const who = collabOf[k];
      if (who) g.share += splitOf((who.share_basis || 'profit') === 'sales' ? l.net : l.net - (c || 0), Number(who.share_percent || 0));
    });
    Object.values(groups).forEach((g) => {
      const c = collabOf[g.id];
      if (c) {
        g.collab = c.name; g.pct = Number(c.share_percent || 0); g.basis = c.share_basis || 'profit';
      }
      g.profit = g.net - g.cost - g.share;
    });
    const byCollection = Object.values(groups).sort((a, b) => b.net - a.net);

    // By shirt
    const shirts = {};
    L.forEach((l) => {
      const k = `${l.item.product_name}|${l.item.colour || ''}`;
      const s = (shirts[k] = shirts[k] || { name: l.item.product_name, colour: l.item.colour, units: 0, net: 0, sizes: {} });
      s.units += l.item.qty; s.net += l.net; s.sizes[l.item.size] = (s.sizes[l.item.size] || 0) + l.item.qty;
    });
    const byShirt = Object.values(shirts).sort((a, b) => b.units - a.units);

    // Coupons
    const cp = {};
    sales.filter((o) => o.coupon_code).forEach((o) => {
      const c = (cp[o.coupon_code] = cp[o.coupon_code] || { code: o.coupon_code, uses: 0, discount: 0, sales: 0, orders: [] });
      c.uses++; c.discount += o.discount_sen || 0; c.sales += o.total_sen; c.orders.push(o);
    });
    const coupons = Object.values(cp).sort((a, b) => b.uses - a.uses);

    // Sign-ups
    const people = profiles || [];
    const newPeople = people.filter((p) => inRange(p.created_at));

    const totals = {
      orders: sales.length,
      units: sum(L, (l) => l.item.qty),
      gross: sum(sales, (o) => o.subtotal_sen),
      discount: sum(sales, (o) => o.discount_sen),
      shipping: sum(sales, (o) => o.shipping_sen),
      revenue: sum(sales, (o) => o.total_sen), // what customers paid
      net: sum(L, (l) => l.net), // item sales after discounts, before shipping
      cost: sum(byCollection, (g) => g.cost),
      costMissing: sum(byCollection, (g) => g.costMissing),
      share: sum(byCollection, (g) => g.share),
      unpaid: periodOrders.filter((o) => o.status === 'pending_payment').length,
      cancelled: periodOrders.filter((o) => o.status === 'cancelled').length,
    };
    totals.profit = totals.net - totals.cost - totals.share;
    totals.avg = totals.orders ? Math.round(totals.revenue / totals.orders) : 0;

    return {
      totals, byCollection, byShirt, coupons, sales,
      signups: { total: people.length, new: newPeople.length, optIn: people.filter((p) => p.news_opt_in).length, list: newPeople.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)) },
    };
  }

  // The collaborator's part of an amount; nothing is owed on a loss.
  const splitOf = (amount, pct) => Math.max(0, Math.round(amount * pct / 100));

  // Collaborator statement maths (lines come from the database).
  // basis 'profit': (net sales - production cost) is split; 'sales': net sales is split.
  function statement(s) {
    const c = s.collaborator || {};
    const pct = Number(c.share_percent || 0);
    const basis = c.share_basis || 'profit';
    const L = (s.lines || []).map((l) => {
      const net = l.gross_sen - l.discount_sen;
      const costKnown = l.cost_sen != null;
      const cost = costKnown ? l.cost_sen : 0;
      const profit = net - cost;
      const base = basis === 'sales' ? net : profit;
      const share = splitOf(base, pct);
      return { ...l, net_sen: net, cost_sen: cost, cost_known: costKnown, profit_sen: profit, base_sen: base, share_sen: share, minox_sen: base - share };
    });
    const prods = {};
    L.forEach((l) => {
      const k = `${l.product}|${l.colour || ''}|${l.size}`;
      const p = (prods[k] = prods[k] || { product: l.product, colour: l.colour, size: l.size, qty: 0, gross: 0, discount: 0, net: 0, cost: 0, profit: 0, share: 0, minox: 0 });
      p.qty += l.qty; p.gross += l.gross_sen; p.discount += l.discount_sen; p.net += l.net_sen; p.cost += l.cost_sen; p.profit += l.profit_sen; p.share += l.share_sen; p.minox += l.minox_sen;
    });
    const sum = (f) => L.reduce((n, l) => n + f(l), 0);
    return {
      pct, basis, minoxPct: Math.round((100 - pct) * 100) / 100, lines: L,
      costMissing: L.filter((l) => !l.cost_known).reduce((n, l) => n + l.qty, 0),
      byProduct: Object.values(prods).sort((a, b) => b.qty - a.qty),
      totals: {
        units: sum((l) => l.qty), orders: new Set(L.map((l) => l.order_no)).size, gross: sum((l) => l.gross_sen), discount: sum((l) => l.discount_sen),
        net: sum((l) => l.net_sen), cost: sum((l) => l.cost_sen), profit: sum((l) => l.profit_sen), base: sum((l) => l.base_sen), share: sum((l) => l.share_sen), minox: sum((l) => l.minox_sen),
      },
    };
  }

  return { isSale, range, lines, build, statement, splitOf };
})();
