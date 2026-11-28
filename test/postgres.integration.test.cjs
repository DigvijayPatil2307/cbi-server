const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');
const { todayAtStore } = require('../dist/common/business-date');
const { startTestApi, isolatedUrl, permitted } = require('./isolated-api.cjs');

test('PostgreSQL workflow reconciles purchases, stock, invoices, drafts, installments, expenses and reports', {
  skip: !(isolatedUrl && permitted) && 'Set the isolated PostgreSQL URL and allow test writes.',
}, async () => {
  const app = await startTestApi();
  let cookie;
  try {
    const base = await app.getUrl() + '/api/v1/';
    const send = (path, body, method) => fetch(base + path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const result = async (path, body, method, status = body === undefined || method ? 200 : 201) => {
      const response = await send(path, body, method);
      const json = await response.json();
      assert.equal(response.status, status, path + ' returned ' + JSON.stringify(json));
      return json.data;
    };

    const credentials = { email: 'cbi-test@example.test', password: 'test-only-database-password' };
    const login = await send('auth/login', credentials);
    assert.equal(login.status, 200, 'Use an isolated, migrated branch seeded by this suite.');
    cookie = login.headers.get('set-cookie').split(';')[0];
    const profile = await result('profile', { displayName: 'Test store admin', phone: '0012345' }, 'PATCH');
    assert.equal(profile.email, credentials.email);
    assert.equal((await result('profile')).phone, '0012345');

    const prefix = randomUUID().slice(0, 8);
    const today = todayAtStore();
    const before = await result('dashboard');
    const beforeReport = await result('reports/profit');
    const supplier = await result('suppliers', { name: 'Supplier ' + prefix, phone: '0012345' });
    const product = await result('products', { name: 'Product ' + prefix, brand: 'Test', unit: 'Bags' });
    assert.ok((await result('products?search=' + prefix.toUpperCase())).some((row) => row.id === product.id));
    assert.ok((await result('suppliers?search=' + prefix.toUpperCase())).some((row) => row.id === supplier.id));
    await result('inventory/' + product.id + '/threshold', { minimumStock: '2' }, 'PATCH');

    const existingDraft = await result('drafts/purchase');
    const saved = await result('drafts/purchase', { revision: existingDraft?.revision ?? 0, data: { requestId: randomUUID(), supplierId: '', date: today, transport: '0', hamali: '0', lines: [] } }, 'PUT');
    await result('auth/logout', {}, 'POST');
    assert.equal((await send('drafts/purchase')).status, 401);
    const newLogin = await send('auth/login', credentials);
    cookie = newLogin.headers.get('set-cookie').split(';')[0];
    assert.equal((await result('drafts/purchase')).revision, saved.revision);
    assert.equal((await result('drafts/purchase')).data.requestId, saved.data.requestId);

    const inbound = {
      requestId: randomUUID(), date: today, supplierId: supplier.id, transport: '0.01', hamali: '0',
      lines: [
        { productId: product.id, quantity: '1', enteredRate: '110', offerPercent: '0', gstPercent: 5 },
        { productId: product.id, quantity: '2', enteredRate: '100', offerPercent: '0', gstPercent: 18 },
      ],
    };
    const invalidInbound = { ...inbound, requestId: randomUUID(),
      lines: [inbound.lines[0], { ...inbound.lines[1], productId: 2147483647 }] };
    assert.equal((await send('purchases', invalidInbound)).status, 400);
    assert.equal((await result('inventory')).find((row) => row.id === product.id).available, '0');
    const inboundSaved = await result('purchases', inbound);
    assert.equal(inboundSaved.lines.length, 2);
    assert.equal((await result('purchases', inbound)).id, inboundSaved.id);
    assert.ok((await result('purchases')).some((entry) => entry.id === inboundSaved.id));
    const balance = async () => (await result('inventory')).find((row) => row.id === product.id);
    assert.equal((await balance()).available, '3');
    assert.equal((await balance()).referenceRate, '100');
    assert.equal((await balance()).gstPercent, '18');

    const { quote } = await result('invoices/quote/' + product.id);
    const billing = {
      requestId: randomUUID(), customerName: 'Customer ' + prefix, customerPhone: '09876543210',
      customerAddress: 'Site ' + prefix, includesTax: false, initialPayment: '100', mode: 'Cash',
      lines: [{ productId: product.id, quantity: '2', saleRate: '125', quote }],
    };
    const invoice = await result('invoices', billing);
    assert.equal((await result('invoices', billing)).id, invoice.id);
    assert.equal(invoice.total, '250');
    assert.equal(invoice.due, '150');
    assert.equal(invoice.status, 'PARTIAL');
    assert.equal((await balance()).available, '1');
    assert.equal((await balance()).lowStock, true);

    assert.equal((await result('invoices?search=' + prefix)).invoices[0].id, invoice.id);
    assert.equal((await result('invoices?address=site%20' + prefix + '&name=unmatched')).invoices.length, 0);
    const payment = { requestId: randomUUID(), invoiceId: invoice.id, amount: '149.99', mode: 'UPI / GPay', note: '' };
    const receipt = await result('payments', payment);
    assert.equal((await result('payments', payment)).id, receipt.id);
    assert.equal((await send('payments', { ...payment, requestId: randomUUID(), amount: '0.02' })).status, 400);
    const lastPayment = () => send('payments', { ...payment, requestId: randomUUID(), amount: '0.01' });
    const settlementStatuses = (await Promise.all([lastPayment(), lastPayment()])).map((response) => response.status);
    assert.deepEqual(settlementStatuses.sort(), [201, 400]);
    assert.equal((await result('invoices/' + invoice.id)).status, 'PAID');
    assert.equal((await result('payments')).filter((row) => row.invoiceId === invoice.id).length, 3);
    assert.equal((await balance()).available, '1');

    const pdf = await send('invoices/' + invoice.id + '/pdf');
    assert.equal(pdf.status, 200);
    assert.match(pdf.headers.get('content-disposition'), /attachment/);
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');

    const expense = { requestId: randomUUID(), date: today, category: 'CUSTOM', customCategory: 'Test ' + prefix,
      description: 'Test voucher', amount: '15' };
    assert.equal((await send('expenses', { ...expense, customCategory: ' ' })).status, 400);
    assert.equal((await send('expenses', { ...expense, date: '2099-01-01' })).status, 400);
    const voucher = await result('expenses', expense);
    assert.equal((await result('expenses', expense)).id, voucher.id);
    assert.ok((await result('expenses')).expenses.some((row) => row.id === voucher.id));
    const report = await result('reports/profit');
    assert.equal(Number(report.days[today].net) - Number(beforeReport.days[today]?.net ?? 0), 35);
    assert.equal(Number(report.months[today.slice(0, 7)].net) - Number(beforeReport.months[today.slice(0, 7)]?.net ?? 0), 35);
    assert.equal(Number(report.gross.net) - Number(beforeReport.gross.net), 50);
    const overview = await result('dashboard');
    assert.equal(Number(overview.due) - Number(before.due), 0);
    assert.equal(Number(overview.collected) - Number(before.collected), 250);
    assert.equal(Number(overview.expenses) - Number(before.expenses), 15);

    const previous = new Date(today + 'T00:00:00Z');
    previous.setUTCDate(previous.getUTCDate() - 1);
    const previousDay = previous.toISOString().slice(0, 10);
    await result('expenses', { ...expense, requestId: randomUUID(), date: previousDay, amount: '2' });
    const updatedReport = await result('reports/profit');
    assert.equal(Number(updatedReport.days[previousDay].net) - Number(report.days[previousDay]?.net ?? 0), -2);

    const competing = () => send('invoices', { ...billing, requestId: randomUUID(), initialPayment: '0',
      lines: [{ ...billing.lines[0], quantity: '1' }] });
    const statuses = (await Promise.all([competing(), competing()])).map((response) => response.status);
    assert.deepEqual(statuses.sort(), [201, 400]);
    assert.equal((await balance()).available, '0');
    assert.equal((await result('inventory/movements')).filter((row) => row.productId === product.id).length, 4);
  } finally { await app.close(); }
});
