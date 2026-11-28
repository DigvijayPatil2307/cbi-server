const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');
const { todayAtStore } = require('../dist/common/business-date');
const { readInput } = require('../dist/common/business-input');
const { amount, splitCharge } = require('../dist/common/business-money');
const { pricePurchase, purchaseInput, purchaseTotal } = require('../dist/modules/purchases/purchase-pricing');
const { priceSale, saleInput, salesQuote } = require('../dist/modules/sales/sale-pricing');
const { invoiceBalance } = require('../dist/modules/payments/invoice-balance');
const { inventoryRows } = require('../dist/modules/inventory/stock-queries');
const { profitSummary } = require('../dist/modules/reports/profit-summary');
const { customerInvoice } = require('../dist/modules/sales/invoice-read');
const { invoicePdf } = require('../dist/modules/sales/invoice-pdf');
const { isContactPhone, isOptionalGstin } = require('../dist/common/contact-validation');
const { searchText } = require('../dist/common/search-input');

const date = new Date('2026-11-28T00:00:00Z');
const secret = 'test-sale-secret';
const inputLine = { productId: 1, quantity: '1', enteredRate: '100', offerPercent: '0', gstPercent: 18 };

test('contact fields validate phone formatting and optional GSTIN shape', () => {
  for (const valid of ['0012345', '+91 98230-11223', '(020) 25551234']) assert.ok(isContactPhone(valid));
  for (const invalid of ['123456', '1234567890123456', '98AB112233', '91+9823011223', '(020 25551234', '1234567-']) {
    assert.equal(isContactPhone(invalid), false);
  }
  assert.ok(isOptionalGstin(''));
  assert.ok(isOptionalGstin('27AABCD1234E1Z5'));
  for (const invalid of ['AB12', '00AABCD1234E1Z5', '27AABCD1234E0Z5', '27AABCD1234E1Y5']) {
    assert.equal(isOptionalGstin(invalid), false);
  }
});

test('catalog search trims input and treats wildcard characters as literal text', () => {
  assert.equal(searchText('  Cement  '), 'Cement');
  assert.equal(searchText(undefined), '');
  assert.equal(searchText('A_B%'), 'A\\_B\\%');
  assert.throws(() => searchText(['one', 'two']));
  assert.throws(() => searchText('x'.repeat(161)));
});

function purchase(overrides = {}) {
  return readInput(purchaseInput, { requestId: randomUUID(), supplierId: 1, date: '2020-02-29',
    transport: '0', hamali: '0', lines: [inputLine], ...overrides });
}

function sale(overrides = {}) {
  const quote = salesQuote(secret, { id: 1, referenceRate: amount(100), gstPercent: amount(18) });
  return readInput(saleInput, { requestId: randomUUID(), customerName: ' Sample ', customerPhone: '0012345',
    customerAddress: 'Example Lane', includesTax: true, mode: 'Cash', initialPayment: '100',
    lines: [{ productId: 1, quantity: '2', saleRate: '125', quote }], ...overrides });
}

test('business date uses Kolkata midnight and rejects invalid or future purchase dates', () => {
  assert.equal(todayAtStore(new Date('2026-11-27T18:29:59Z')), '2026-11-27');
  assert.equal(todayAtStore(new Date('2026-11-27T18:30:00Z')), '2026-11-28');
  assert.equal(todayAtStore(new Date('2026-12-31T18:30:00Z')), '2027-01-01');
  assert.throws(() => purchase({ date: '2026-02-29' }));
  assert.throws(() => purchase({ date: '2099-01-01' }));
});

test('purchase prices preserve repeated product entries, offers, fractional units and each GST rate', () => {
  const rows = pricePurchase(purchase({ transport: '.01', lines: [
    { ...inputLine, quantity: '2.5', offerPercent: '10' },
    { ...inputLine, gstPercent: 5 },
    { ...inputLine, productId: 2, gstPercent: 0 },
  ] }));
  assert.deepEqual(rows.map((row) => row.gst.toFixed(2)), ['40.50', '5.00', '0.00']);
  assert.deepEqual(rows.map((row) => row.transport.toFixed(2)), ['0.01', '0.00', '0.00']);
  assert.equal(purchaseTotal(rows).toFixed(2), '470.51');
  assert.equal(pricePurchase(purchase({ lines: [{ ...inputLine, enteredRate: '0' }] }))[0].base.toString(), '0');
  for (const bad of [{ enteredRate: '' }, { enteredRate: '-1' }, { quantity: '0' },
    { quantity: '.0000001' }, { offerPercent: '101' }, { gstPercent: 7 }]) {
    assert.throws(() => purchase({ lines: [{ ...inputLine, ...bad }] }));
  }
});

test('landed charge allocation reconciles exact paise for tied, zero and unequal bases', () => {
  const shares = (charge, weights) => splitCharge(amount(charge), weights.map(amount)).map((v) => v.toFixed(2));
  assert.deepEqual(shares('.01', [1, 1, 1]), ['0.01', '0.00', '0.00']);
  assert.deepEqual(shares('.02', [0, 0, 0]), ['0.01', '0.01', '0.00']);
  assert.deepEqual(shares('10', [90, 0, 10]), ['9.00', '0.00', '1.00']);
  assert.deepEqual(shares('0', [90, 0, 10]), ['0.00', '0.00', '0.00']);
});

test('billing validates payment and price, uses line quotes and recalculates split GST', () => {
  const tax = priceSale(sale(), secret);
  assert.equal(tax.totals.total.toFixed(2), '295.00');
  assert.equal(tax.totals.cgst.toFixed(2), '22.50');
  assert.equal(tax.totals.sgst.toFixed(2), '22.50');
  assert.equal(priceSale(sale({ includesTax: false }), secret).totals.total.toFixed(2), '250.00');
  assert.equal(priceSale(sale({ initialPayment: '295' }), secret).totals.total.toFixed(2), '295.00');
  assert.equal(priceSale(sale({ initialPayment: '0' }), secret).totals.total.toFixed(2), '295.00');
  assert.equal(sale().customerPhone, '0012345');
  assert.throws(() => priceSale(sale({ initialPayment: '295.01' }), secret));
  assert.throws(() => sale({ initialPayment: '-.01' }));
  assert.throws(() => sale({ customerName: '  ' }));
  assert.throws(() => sale({ customerPhone: 'not-a-phone' }));
  assert.throws(() => sale({ customerAddress: 'Line one\u0000Line two' }));
  const quote = salesQuote(secret, { id: 1, referenceRate: amount(100), gstPercent: amount(18) });
  assert.throws(() => sale({ lines: [{ productId: 1, quantity: '1', saleRate: '0', quote }] }));
  assert.throws(() => priceSale(sale({ lines: [{ productId: 2, quantity: '1', saleRate: '125', quote }] }), secret));
});

test('inventory combines IN and OUT with an inclusive threshold and disabled zero threshold', async () => {
  const result = await inventoryRows({
    product: { findMany: async () => [
      { id: 1, minimumStock: amount('1.25') }, { id: 2, minimumStock: amount(0) },
      { id: 3, minimumStock: amount(1) },
    ] },
    stockMovement: { groupBy: async () => [
      { productId: 1, direction: 'IN', _sum: { quantity: amount('1.75') } },
      { productId: 1, direction: 'OUT', _sum: { quantity: amount('.50') } },
    ] },
  });
  assert.deepEqual(result.map((row) => [row.available.toString(), row.lowStock]), [['1.25', true], ['0', false], ['0', true]]);
});

test('receivables reconcile unpaid, partial and paid states through the final paise', () => {
  const invoice = (payments) => invoiceBalance({ total: amount(250), payments: payments.map((value) => ({ amount: amount(value) })) });
  assert.equal(invoice([]).status, 'UNPAID');
  assert.equal(invoice([100, '149.99']).status, 'PARTIAL');
  assert.equal(invoice([100, '149.99']).due.toFixed(2), '0.01');
  assert.equal(invoice([100, '149.99', '.01']).status, 'PAID');
});

test('daily, monthly and bill-level profit agree without counting tax or cash receipts', () => {
  const untaxed = priceSale(sale({ includesTax: false }), secret);
  const lines = untaxed.lines.map((line) => ({ ...line, id: 1, productName: 'Sample', unit: 'Bags' }));
  const expenseOnly = new Date('2026-12-01T00:00:00Z');
  const report = profitSummary([{ id: 1, date, customerName: 'Sample', taxable: untaxed.totals.taxable, lines }],
    [{ date, amount: amount(15) }, { date: expenseOnly, amount: amount(5) }]);
  assert.equal(report.bills[0].margin.toFixed(2), '50.00');
  assert.equal(report.gross.net.toFixed(2), '50.00');
  assert.equal(report.days['2026-11-28'].net.toFixed(2), '35.00');
  assert.equal(report.months['2026-11'].net.toFixed(2), '35.00');
  assert.equal(report.days['2026-12-01'].net.toFixed(2), '-5.00');
});

test('customer invoice excludes reference cost and produces a valid PDF stream', async () => {
  const invoice = customerInvoice({
    id: 120, date, customerName: 'Sample', customerPhone: '0012345', customerAddress: 'Example',
    includesTax: false, requestId: randomUUID(), taxable: amount(250), cgst: amount(0), sgst: amount(0), total: amount(250),
    lines: [{ id: 1, referenceRate: amount(100), saleRate: amount(125), productName: 'Sample',
      brand: 'Brand', unit: 'Bags', quantity: amount(2), total: amount(250) }],
    payments: [{ amount: amount(100) }],
  });
  assert.equal(invoice.code, 'INV-2026-00120');
  assert.equal('referenceRate' in invoice.lines[0], false);
  assert.equal(invoice.due.toFixed(2), '150.00');
  const chunks = [];
  for await (const chunk of invoicePdf(invoice)) chunks.push(chunk);
  assert.equal(Buffer.concat(chunks).subarray(0, 5).toString(), '%PDF-');
});
