// three-way-match: reconcile purchase orders, delivery notes and supplier invoices.
// Pure functions, no dependencies. Amounts exclude VAT.
(function (root) {
  'use strict';
  const round2 = (n) => { n = Number(n); return Math.sign(n) * Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100; };
  const q6 = (n) => Math.round(Number(n) * 1e6) / 1e6; // quantities keep more decimals than money
  // Unit prices are printed with 2 to 4 decimals, so 0.0035 does not become 0.00.
  const up = (n) => { const s = String(+Number(n).toFixed(4)), d = (s.split('.')[1] || '').length; return d < 2 ? Number(n).toFixed(2) : s; };
  const key = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  // Words of a description, without accents. Single characters count only when they are digits (sizes).
  const tokens = (s) => new Set(String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter((t) => t.length > 1 || /\d/.test(t)));

  // Share of words two descriptions have in common (Jaccard index, 0 to 1).
  function similarity(a, b) {
    const A = tokens(a), B = tokens(b);
    if (!A.size || !B.size) return 0;
    let common = 0;
    A.forEach((t) => { if (B.has(t)) common++; });
    return common / (A.size + B.size - common);
  }

  // Find the order line a document line refers to: by SKU first, then by description.
  // When the same SKU is on the order twice, prefer the line with the same price, then one with open quantity.
  function findLine(orderLines, line, minSimilarity = 0.5, openQty) {
    if (!line) return null;
    if (line.sku) {
      const k = key(line.sku);
      let hits = orderLines.map((l, i) => i).filter((i) => orderLines[i].sku && key(orderLines[i].sku) === k);
      if (hits.length) {
        if (hits.length > 1 && line.unitPrice != null) {
          const same = hits.filter((i) => Number(orderLines[i].unitPrice) === Number(line.unitPrice));
          if (same.length) hits = same;
        }
        const candidates = hits; // every order line this document line may be spread over
        if (hits.length > 1 && openQty) {
          const open = hits.filter((i) => openQty(orderLines[i]) > 0);
          if (open.length) hits = open;
        }
        return { index: hits[0], by: 'sku', candidates };
      }
    }
    let best = -1, score = 0, tied = false;
    orderLines.forEach((l, i) => {
      if (line.sku && l.sku) return; // both have a SKU and they differ: not the same product
      const s = similarity(l.description, line.description);
      if (s > score) { score = s; best = i; tied = false; } else if (s === score && s > 0) tied = true;
    });
    // Two order lines that fit equally well are not guessed.
    if (score > minSimilarity) return tied ? null : { index: best, by: 'description', score };
    // Abbreviated descriptions: every word of the shorter one is in the longer one ("Palet europeo" for
    // "Palet europeo reutilizado 1200x800"). Accepted only with two words or more and when one order line fits.
    const A = tokens(line.description), fits = [];
    orderLines.forEach((l, i) => {
      if (line.sku && l.sku) return;
      const B = tokens(l.description), small = A.size <= B.size ? A : B, big = small === A ? B : A;
      if (small.size >= 2 && [...small].every((t) => big.has(t))) fits.push(i);
    });
    return fits.length === 1 ? { index: fits[0], by: 'description', score: similarity(orderLines[fits[0]].description, line.description) } : null;
  }

  // Amount of a document line: quantity times price, or the stated amount when the line has no quantity.
  const amountOnly = (l) => !(Number(l.qty) || 0) && Number.isFinite(Number(l.amount)) && Number(l.amount) !== 0 && l.amount !== null && l.amount !== '';
  const lineAmount = (l) => amountOnly(l) ? Number(l.amount) : (Number(l.qty) || 0) * (Number(l.unitPrice) || 0);
  const docAmount = (doc) => round2((doc.lines || []).filter(Boolean).reduce((a, l) => a + lineAmount(l), 0));

  // Find the order a delivery note or invoice belongs to: by reference, else same supplier and most lines in common.
  function linkToOrder(doc, orders) {
    if (doc.poNumber != null && String(doc.poNumber).trim() !== '') {
      const k = key(doc.poNumber), po = orders.find((p) => key(p.number) === k);
      // An order number we do not know is never guessed, and an order of another supplier is not accepted.
      const same = po && (!doc.supplierTaxId || !po.supplierTaxId || key(po.supplierTaxId) === key(doc.supplierTaxId));
      return same ? { po, by: 'reference' } : null;
    }
    let best = null, bestN = 0, tie = false;
    orders.filter((p) => doc.supplierTaxId && key(p.supplierTaxId) === key(doc.supplierTaxId)).forEach((p) => {
      const n = (doc.lines || []).filter((l) => findLine(p.lines || [], l)).length;
      if (n > bestN) { bestN = n; best = p; tie = false; } else if (n === bestN && n > 0) tie = true;
    });
    // Two orders that fit equally well are not guessed either.
    return best && !tie && bestN * 2 >= (doc.lines || []).length ? { po: best, by: 'lines' } : null;
  }

  function reconcile(data, opts = {}) {
    data = data || {};
    const priceTol = Math.max(0, Number(opts.priceTolerancePct ?? 1) || 0) / 100, qtyTol = Math.max(0, Number(opts.qtyTolerance ?? 0) || 0);
    const orders = data.purchaseOrders || [];
    const results = orders.map((po) => ({
      po, deliveries: [], invoices: [], findings: [], status: 'open',
      lines: (po.lines || []).map((l) => ({ ...l, qty: Number(l.qty) || 0, unitPrice: Number(l.unitPrice) || 0, delivered: 0, invoiced: 0, invoicedAmount: 0, charges: [], findings: [] })),
      invoicedTotal: 0, payable: 0, disputed: 0, accrual: 0
    }));
    const byOrder = new Map(results.map((r) => [r.po, r]));
    const unlinked = [], seenInvoices = new Set();

    for (const [kind, docs] of [['delivery', data.deliveryNotes || []], ['invoice', data.invoices || []]]) {
      for (const doc of docs) {
        const link = linkToOrder(doc, orders);
        if (!link) { unlinked.push({ kind, doc, amount: docAmount(doc) }); continue; }
        const r = byOrder.get(link.po);
        (kind === 'delivery' ? r.deliveries : r.invoices).push({ doc, linkedBy: link.by });
        if (kind === 'invoice') {
          // The same invoice number from the same supplier twice: the second copy is not paid.
          const id = key(doc.supplierTaxId || link.po.supplierTaxId) + '|' + key(doc.number);
          if (seenInvoices.has(id)) {
            const amount = docAmount(doc);
            r.invoicedTotal = round2(r.invoicedTotal + amount); r.disputed = round2(r.disputed + amount);
            r.findings.push({ code: 'DUPLICATE_INVOICE', level: 'error', amount, message: 'Invoice ' + doc.number + ' was received twice (' + amount.toFixed(2) + ' in the second copy)' });
            continue;
          }
          seenInvoices.add(id);
        }
        if (link.by === 'lines') r.findings.push({ code: 'LINKED_BY_LINES', level: 'info', message: (kind === 'delivery' ? 'Delivery note ' : 'Invoice ') + doc.number + ' quotes no order number: linked by supplier and matching lines' });
        for (const line of (doc.lines || []).filter(Boolean)) {
          const qty = Number(line.qty) || 0, price = Number(line.unitPrice) || 0;
          const m = findLine(r.lines, line, 0.5, (l) => l.qty - (kind === 'delivery' ? l.delivered : l.invoiced));
          if (!m) {
            const what = '"' + (line.description || line.sku || 'unnamed line') + '"';
            if (kind === 'invoice') {
              const amount = round2(lineAmount(line));
              r.invoicedTotal = round2(r.invoicedTotal + amount); r.disputed = round2(r.disputed + amount);
              r.findings.push({ code: 'NOT_ORDERED', level: amount > 0 ? 'error' : 'info', amount, message: 'Invoice ' + doc.number + ' bills ' + what + ' (' + amount.toFixed(2) + '), which is not on the order' });
            } else r.findings.push({ code: 'DELIVERED_NOT_ORDERED', level: 'warn', message: 'Delivery note ' + doc.number + ' includes ' + what + ' x ' + qty + ', which is not on the order' });
            continue;
          }
          const put = (L, q) => {
            if (kind === 'delivery') L.delivered = q6(L.delivered + q);
            else {
              L.invoiced = q6(L.invoiced + q);
              L.invoicedAmount = round2(L.invoicedAmount + q * price);
              L.charges.push({ invoice: doc.number, qty: q, unitPrice: price });
            }
          };
          if (kind === 'invoice' && amountOnly(line)) {
            // A credit or charge for an amount, with no quantity: it changes the money on the line, not the units.
            const L = r.lines[m.index], amount = round2(Number(line.amount));
            L.invoicedAmount = round2(L.invoicedAmount + amount);
            L.charges.push({ invoice: doc.number, qty: 0, unitPrice: 0, amountOnly: true, amount });
            continue;
          }
          const cands = m.candidates && m.candidates.length > 1 && qty > 0 ? m.candidates : null;
          if (!cands) { put(r.lines[m.index], qty); continue; }
          // The same SKU is on the order more than once: fill each line up to what it still has open,
          // and leave any excess on the last one.
          let rest = qty;
          cands.forEach((idx, j) => {
            const L = r.lines[idx], open = Math.max(0, L.qty - (kind === 'delivery' ? L.delivered : L.invoiced));
            const take = j === cands.length - 1 ? rest : Math.min(rest, open);
            if (take > 0) { put(L, take); rest = q6(rest - take); }
          });
        }
      }
    }

    for (const r of results) {
      for (const L of r.lines) {
        const add = (code, level, message, amount) => L.findings.push({ code, level, message, amount });
        if (L.delivered > L.qty + qtyTol) add('OVER_DELIVERED', 'warn', 'Delivered ' + L.delivered + ', ordered ' + L.qty);

        // We pay what was delivered, at no more than the agreed price. Each invoice line is taken in turn:
        // it uses up delivered quantity that earlier invoices have not used, and a credit note gives it back.
        const isOver = (c) => c.unitPrice - L.unitPrice > L.unitPrice * priceTol + 1e-9;
        // A credit note first cancels quantity that was invoiced but never accepted for payment.
        // A credit with negative units at a price no larger than the overcharge is a price correction,
        // not a return: it is read as an amount and the invoiced units stay as they were.
        const maxOver = Math.max(0, ...L.charges.filter((c) => !c.amountOnly && c.qty > 0).map((c) => c.unitPrice - L.unitPrice));
        for (const c of L.charges) {
          if (!c.amountOnly && c.qty < 0 && maxOver > 0 && c.unitPrice <= maxOver + 1e-9 && c.unitPrice < L.unitPrice) {
            c.amountOnly = true; c.amount = round2(c.qty * c.unitPrice); L.invoiced = q6(L.invoiced - c.qty);
          }
        }
        const adjust = round2(L.charges.filter((c) => c.amountOnly).reduce((a, c) => a + c.amount, 0));
        let room = L.delivered > 0 ? L.delivered + qtyTol : 0, pay = 0, unpaid = 0;
        for (const c of L.charges) {
          if (c.amountOnly) continue;
          let q;
          if (c.qty < 0) { const back = Math.min(-c.qty, unpaid); unpaid -= back; q = c.qty + back; }
          else { q = Math.min(c.qty, Math.max(room, 0)); unpaid += c.qty - q; }
          room -= q;
          pay += round2(q * (isOver(c) ? L.unitPrice : c.unitPrice));
        }
        // Amounts without quantity: a credit first cancels what was disputed, and any rest lowers what we pay.
        // A charge without quantity was not agreed, so it is disputed.
        const rawDisputed = round2(L.invoicedAmount - adjust - pay);
        L.disputed = adjust < 0 ? Math.max(0, round2(rawDisputed + adjust)) : round2(rawDisputed + adjust);
        L.payable = round2(L.invoicedAmount - L.disputed);

        const first = L.findings.length;
        if (L.invoiced > L.delivered + qtyTol) add('OVER_INVOICED', 'error', 'Invoiced ' + L.invoiced + ' but only ' + L.delivered + ' delivered');
        for (const c of L.charges) {
          if (c.amountOnly) {
            if (c.amount < 0) add('PRICE_CREDIT', 'info', 'Invoice ' + c.invoice + ' credits ' + (-c.amount).toFixed(2) + ' on this line');
            else add('EXTRA_CHARGE', 'error', 'Invoice ' + c.invoice + ' adds ' + c.amount.toFixed(2) + ' to this line with no quantity');
            continue;
          }
          const diff = c.unitPrice - L.unitPrice;
          const pct = L.unitPrice > 0 ? ' (+' + (diff / L.unitPrice * 100).toFixed(1) + '%)' : '';
          // A price above the order is a difference only while money is still disputed (not after a credit note).
          if (isOver(c)) add('PRICE_OVER', L.disputed > 0 ? 'error' : 'info', 'Invoice ' + c.invoice + ' charges ' + up(c.unitPrice) + ' per unit, the order says ' + up(L.unitPrice) + pct);
          else if (-diff > L.unitPrice * priceTol + 1e-9) add('PRICE_UNDER', 'info', 'Invoice ' + c.invoice + ' charges ' + up(c.unitPrice) + ' per unit, below the ordered ' + up(L.unitPrice));
        }
        // The disputed amount of a line is shown once, on its first difference.
        const f = L.findings.slice(first).find((x) => x.level === 'error'); if (f && L.disputed > 0) f.amount = L.disputed;
        if (L.delivered < L.qty && (r.deliveries.length || r.invoices.length)) add('PARTIAL', 'info', L.delivered + ' of ' + L.qty + ' delivered so far');
        L.accrual = L.delivered > L.invoiced ? round2((L.delivered - L.invoiced) * L.unitPrice) : 0;
        if (L.accrual) add('NOT_INVOICED_YET', 'info', q6(L.delivered - L.invoiced) + ' delivered but not invoiced yet (' + L.accrual.toFixed(2) + ' to accrue)');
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
    const unlinkedInvoices = round2(unlinked.filter((u) => u.kind === 'invoice').reduce((a, u) => a + u.amount, 0));
    return {
      orders: results, unlinked,
      totals: { invoiced: round2(sum('invoicedTotal') + unlinkedInvoices), payable: sum('payable'), disputed: sum('disputed'), accrual: sum('accrual'), unlinkedInvoices }
    };
  }

  // Plain-text note to the supplier listing what is disputed on one order.
  function disputeNote(r) {
    const lines = [];
    r.findings.filter((f) => f.level === 'error').forEach((f) => lines.push('- ' + f.message + '.'));
    r.lines.forEach((l) => l.findings.filter((f) => f.level === 'error').forEach((f) => lines.push('- ' + (l.sku ? l.sku + ' ' : '') + (l.description || '') + ': ' + f.message + '.')));
    if (!lines.length) return '';
    return ['Subject: Order ' + r.po.number + ' - invoice ' + r.invoices.map((i) => i.doc.number).join(', ') + ' on hold', '', 'Hello,', '',
      'We have checked your invoice against our order ' + r.po.number + ' and the delivery notes we signed. We found the following differences:', '', ...lines, '',
      'Amount invoiced: ' + r.invoicedTotal.toFixed(2) + ' EUR. Amount we can approve: ' + r.payable.toFixed(2) + ' EUR. Difference: ' + r.disputed.toFixed(2) + ' EUR (excluding VAT).', '',
      'Please send a corrected invoice or a credit note for the difference, or tell us if we have missed a delivery.', '', 'Thank you.'].join('\n');
  }

  const api = { reconcile, disputeNote, similarity, findLine, linkToOrder, round2 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ThreeWayMatch = api;
})(typeof window !== 'undefined' ? window : globalThis);
