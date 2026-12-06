// three-way-match: reconcile purchase orders, delivery notes and supplier invoices.
// Pure functions, no dependencies. Amounts are net (before VAT).
(function (root) {
  'use strict';
  const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const key = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const tokens = (s) => new Set(String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter((t) => t.length > 1));

  // Share of words two descriptions have in common (Jaccard index, 0 to 1).
  function similarity(a, b) {
    const A = tokens(a), B = tokens(b);
    if (!A.size || !B.size) return 0;
    let common = 0;
    A.forEach((t) => { if (B.has(t)) common++; });
    return common / (A.size + B.size - common);
  }

  // Find the order line a document line refers to: by SKU first, then by description.
  function findLine(orderLines, line, minSimilarity = 0.5) {
    if (line.sku) {
      const k = key(line.sku), i = orderLines.findIndex((l) => l.sku && key(l.sku) === k);
      if (i >= 0) return { index: i, by: 'sku' };
    }
    let best = -1, score = 0;
    orderLines.forEach((l, i) => { const s = similarity(l.description, line.description); if (s > score) { score = s; best = i; } });
    return score >= minSimilarity ? { index: best, by: 'description', score } : null;
  }

  // Find the order a delivery note or invoice belongs to: by reference, else same supplier and most lines in common.
  function linkToOrder(doc, orders) {
    if (doc.poNumber) {
      const k = key(doc.poNumber), po = orders.find((p) => key(p.number) === k);
      if (po) return { po, by: 'reference' };
    }
    let best = null, bestN = 0;
    orders.filter((p) => doc.supplierTaxId && key(p.supplierTaxId) === key(doc.supplierTaxId)).forEach((p) => {
      const n = (doc.lines || []).filter((l) => findLine(p.lines, l)).length;
      if (n > bestN) { bestN = n; best = p; }
    });
    return best && bestN * 2 >= (doc.lines || []).length ? { po: best, by: 'lines' } : null;
  }

  function reconcile(data, opts = {}) {
    const priceTol = (opts.priceTolerancePct ?? 1) / 100, qtyTol = opts.qtyTolerance ?? 0;
    const orders = data.purchaseOrders || [];
    const results = orders.map((po) => ({
      po, deliveries: [], invoices: [], findings: [], status: 'open',
      lines: po.lines.map((l) => ({ ...l, delivered: 0, invoiced: 0, invoicedAmount: 0, charges: [], findings: [] })),
      invoicedTotal: 0, payable: 0, disputed: 0, accrual: 0
    }));
    const byNumber = new Map(results.map((r) => [r.po.number, r]));
    const unlinked = [];

    for (const [kind, docs] of [['delivery', data.deliveryNotes || []], ['invoice', data.invoices || []]]) {
      for (const doc of docs) {
        const link = linkToOrder(doc, orders);
        if (!link) { unlinked.push({ kind, doc, amount: round2((doc.lines || []).reduce((a, l) => a + l.qty * (l.unitPrice || 0), 0)) }); continue; }
        const r = byNumber.get(link.po.number);
        (kind === 'delivery' ? r.deliveries : r.invoices).push({ doc, linkedBy: link.by });
        if (link.by === 'lines') r.findings.push({ code: 'LINKED_BY_LINES', level: 'info', message: (kind === 'delivery' ? 'Delivery note ' : 'Invoice ') + doc.number + ' quotes no order number: linked by supplier and matching lines' });
        for (const line of doc.lines || []) {
          const m = findLine(r.po.lines, line), qty = Number(line.qty);
          if (!m) {
            if (kind === 'invoice') {
              const amount = round2(qty * line.unitPrice);
              r.invoicedTotal = round2(r.invoicedTotal + amount); r.disputed = round2(r.disputed + amount);
              r.findings.push({ code: 'NOT_ORDERED', level: 'error', amount, message: 'Invoice ' + doc.number + ' bills "' + line.description + '" (' + amount.toFixed(2) + '), which is not on the order' });
            } else r.findings.push({ code: 'DELIVERED_NOT_ORDERED', level: 'warn', message: 'Delivery note ' + doc.number + ' includes "' + line.description + '" x ' + qty + ', which is not on the order' });
            continue;
          }
          const L = r.lines[m.index];
          if (kind === 'delivery') L.delivered = round2(L.delivered + qty);
          else {
            L.invoiced = round2(L.invoiced + qty);
            L.invoicedAmount = round2(L.invoicedAmount + qty * line.unitPrice);
            L.charges.push({ invoice: doc.number, qty, unitPrice: Number(line.unitPrice) });
          }
        }
      }
    }

    for (const r of results) {
      for (const L of r.lines) {
        const add = (code, level, message, amount) => L.findings.push({ code, level, message, amount });
        if (L.delivered > L.qty + qtyTol) add('OVER_DELIVERED', 'warn', 'Delivered ' + L.delivered + ', ordered ' + L.qty);
        const overQty = L.invoiced > L.delivered + qtyTol;
        if (overQty) add('OVER_INVOICED', 'error', 'Invoiced ' + L.invoiced + ' but only ' + L.delivered + ' delivered');
        let overPrice = false;
        for (const c of L.charges) {
          const diff = c.unitPrice - L.unitPrice;
          if (diff > L.unitPrice * priceTol + 1e-9) {
            overPrice = true;
            add('PRICE_OVER', 'error', 'Invoice ' + c.invoice + ' charges ' + c.unitPrice.toFixed(2) + ' per unit, the order says ' + Number(L.unitPrice).toFixed(2) + ' (+' + (diff / L.unitPrice * 100).toFixed(1) + '%)');
          } else if (-diff > L.unitPrice * priceTol + 1e-9) add('PRICE_UNDER', 'info', 'Invoice ' + c.invoice + ' charges ' + c.unitPrice.toFixed(2) + ' per unit, below the ordered ' + Number(L.unitPrice).toFixed(2));
        }
        // We pay what was delivered, at no more than the agreed price.
        const agreed = round2(Math.min(L.invoiced, L.delivered) * L.unitPrice);
        L.payable = overQty || overPrice ? Math.min(L.invoicedAmount, agreed) : L.invoicedAmount;
        L.disputed = round2(L.invoicedAmount - L.payable);
        const f = L.findings.find((x) => x.level === 'error'); if (f) f.amount = L.disputed;
        if (L.delivered < L.qty && (r.deliveries.length || r.invoices.length)) add('PARTIAL', 'info', L.delivered + ' of ' + L.qty + ' delivered so far');
        L.accrual = L.delivered > L.invoiced ? round2((L.delivered - L.invoiced) * L.unitPrice) : 0;
        if (L.accrual) add('NOT_INVOICED_YET', 'info', (round2(L.delivered - L.invoiced)) + ' delivered but not invoiced yet (' + L.accrual.toFixed(2) + ' to accrue)');
        r.invoicedTotal = round2(r.invoicedTotal + L.invoicedAmount);
        r.payable = round2(r.payable + L.payable);
        r.disputed = round2(r.disputed + L.disputed);
        r.accrual = round2(r.accrual + L.accrual);
      }
      const all = r.findings.concat(...r.lines.map((l) => l.findings));
      const complete = r.lines.every((l) => l.delivered >= l.qty && l.invoiced >= l.delivered);
      r.status = all.some((f) => f.level === 'error') ? 'hold' : all.some((f) => f.level === 'warn') ? 'check'
        : !r.invoices.length ? (r.deliveries.length ? 'awaiting-invoice' : 'open') : complete ? 'pay' : 'pay-open';
    }
    const sum = (f) => round2(results.reduce((a, r) => a + r[f], 0));
    return {
      orders: results, unlinked,
      totals: { invoiced: round2(sum('invoicedTotal') + unlinked.filter((u) => u.kind === 'invoice').reduce((a, u) => a + u.amount, 0)), payable: sum('payable'), disputed: sum('disputed'), accrual: sum('accrual'),
        unlinkedInvoices: round2(unlinked.filter((u) => u.kind === 'invoice').reduce((a, u) => a + u.amount, 0)) }
    };
  }

  // Plain-text note to the supplier listing what is disputed on one order.
  function disputeNote(r) {
    const lines = [];
    r.findings.filter((f) => f.level === 'error').forEach((f) => lines.push('- ' + f.message + '.'));
    r.lines.forEach((l) => l.findings.filter((f) => f.level === 'error').forEach((f) => lines.push('- ' + (l.sku ? l.sku + ' ' : '') + l.description + ': ' + f.message + '.')));
    if (!lines.length) return '';
    return ['Subject: Order ' + r.po.number + ' - invoice ' + r.invoices.map((i) => i.doc.number).join(', ') + ' on hold', '', 'Hello,', '',
      'We have checked your invoice against our order ' + r.po.number + ' and the delivery notes we signed. We found the following differences:', '', ...lines, '',
      'Amount invoiced: ' + r.invoicedTotal.toFixed(2) + ' EUR. Amount we can approve: ' + r.payable.toFixed(2) + ' EUR. Difference: ' + r.disputed.toFixed(2) + ' EUR (net, before VAT).', '',
      'Please send a corrected invoice or a credit note for the difference, or tell us if we have missed a delivery.', '', 'Thank you.'].join('\n');
  }

  const api = { reconcile, disputeNote, similarity, findLine, linkToOrder, round2 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ThreeWayMatch = api;
})(typeof window !== 'undefined' ? window : globalThis);
