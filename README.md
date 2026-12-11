# three-way-match

Order, delivery note and invoice, reconciled before you pay.

**Live demo:** https://hive-systems-labs.github.io/three-way-match/

![three-way-match screenshot](docs/screenshot.png)

A supplier invoice should be paid for what was ordered, at the agreed price, and only for what actually arrived. Checking that by hand means opening three documents per invoice, so in practice it is done for the big ones and skipped for the rest. three-way-match does it for every order and tells accounts payable three things: what can be approved, what to dispute, and what has arrived but has not been invoiced yet.

## What it finds

| Finding | Meaning | Effect |
|---|---|---|
| Invoice received twice | The same invoice number from the same supplier a second time | Hold; the second copy is disputed |
| Over-invoiced | More units invoiced than delivered | Hold; the difference is disputed |
| Price above order | Unit price above the order, beyond the tolerance | Hold while the difference is disputed; a note once a credit note has cleared it |
| Not ordered | An invoice line that is not on the order | Hold; the whole line is disputed |
| No order found | An invoice or delivery note that matches no order | Listed separately for manual review |
| Delivered, not ordered | A delivery note line that is not on the order | Check before paying |
| Extra charge | An amount added to an order line with no quantity | Hold; the amount is disputed |
| Price credit | A credit for an amount on an order line | Note; it reduces what is disputed |
| Over-delivered | More units delivered than ordered | Check before paying |
| Partial delivery | Fewer units delivered than ordered so far | Note; the order stays open |
| Not invoiced yet | Delivered but not invoiced | Note, with the amount to accrue |

For each order on hold it drafts a plain-text note to the supplier with the differences and the amounts, ready to copy.

## How documents are matched

1. A delivery note or invoice is linked to its order by the order number it quotes, ignoring case, spaces and punctuation. If the document names a different supplier than the order, it is not linked.
2. If it quotes none, it is linked to the order with the same supplier tax ID that matches most of the document's lines, provided at least half match and no other order fits equally well. The result says so. A document that quotes an order number we do not have is never guessed: it is listed for manual review.
3. Lines are matched by SKU. When either line has no SKU, they are matched by description, if the shared words are more than half of all distinct words in the two descriptions. Two different SKUs never match.
4. An abbreviated description also matches when every word of the shorter one is in the longer one, it has at least two words and only one order line fits ("Palet europeo" for "Palet europeo reutilizado 1200x800"). Two order lines that fit equally well are not guessed.
5. Several delivery notes and several invoices for one order are added up. When the same SKU is on an order more than once, a delivery or invoice line is spread over those lines, filling each up to what it still has open.

## Credit notes

- A return is a line with negative quantity at the invoiced price: it cancels units, first those that were never accepted for payment.
- A price correction is a line with an `amount` and no quantity (`{ "sku": "A", "amount": -20 }`), or negative units at a price no larger than the overcharge. It cancels what was disputed first, and any rest lowers what is paid. The invoiced units do not change.
- An amount added to an order line with no quantity was not agreed, so it is disputed.

The rule for money is deliberately simple: we pay what was delivered, at no more than the agreed price. A price below the order is accepted and noted. Units delivered beyond the order are flagged for checking but count as delivered.

## Try it

Open the live demo, or clone the repository and open `index.html`. There is nothing to install and no build step. The sample has six orders: one that matches, one invoiced for 60 boxes that have not arrived, one with a price increase, one delivered in two parts and invoiced without an order number, one with an extra charge and more units delivered than ordered, and one waiting for its invoice. There is also an invoice that matches no order.

Change the price tolerance to see which price differences are no longer flagged. "Load your own data (JSON)" reads a file with the same shape as `sample-data.js` (`purchaseOrders`, `deliveryNotes`, `invoices`). The file is read in the browser and is not uploaded.

## Use the engine in your own pipeline

`match.js` has no dependencies and works in a browser or in Node:

```js
const { reconcile, disputeNote } = require('./match.js');

const result = reconcile({ purchaseOrders, deliveryNotes, invoices }, { priceTolerancePct: 1 });
for (const order of result.orders) {
  if (order.status === 'hold') console.log(disputeNote(order));
}
console.log(result.totals); // { invoiced, payable (approved), disputed, accrual, unlinkedInvoices }
```

## Tests

Open `test.html` in a browser: 56 checks on the engine and the sample data, ending with `0 failed of 56`. When opened from disk, `index.html#smoke` runs a scripted session and writes the result to the page title.

## Limits

- Amounts exclude VAT, which is not checked here; see [review-desk](https://github.com/hive-systems-labs/review-desk) for checks on a single invoice.
- It does not read PDFs or scans; it starts from line items already extracted.
- Description matching is strict on purpose, because sizes differ by one word. SKUs are the reliable key.
- Units of measure are not converted: 1 box and 200 pieces are different quantities.
- The sample data is invented: suppliers, tax IDs, products and prices.

Works in current Chrome, Edge, Firefox and Safari.

## Need this on your own documents?

This repository is a demo with synthetic data. Hive Systems Labs builds the production version: connected to your ERP, with your rules and your review steps. [Get in touch](https://hivesystemslabs.com/#contacto) or write to hello@hivesystemslabs.com.

## License

MIT. Built at [Hive Systems Labs](https://github.com/hive-systems-labs).
