// Run with the local U09 QA fixtures, Swagger enabled, and QA_<ROLE>_PASSWORD variables.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const url = new URL(process.env.DATABASE_URL);
assert.equal(url.pathname, '/ioter_taller_qa');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
const db = new PrismaClient();
const base = 'http://127.0.0.1:' + Number(process.env.PORT ?? 3311);
const path = '/api/v1/treasury/accounts';
const tokens = {};
const prefix = randomUUID().slice(0, 8).toUpperCase();
const data = (type, suffix, creditLimit) => ({
  type,
  code: prefix + suffix,
  name: 'QA ' + type,
  creditLimit,
});

async function request(role, method, suffix, body, expected) {
  const headers = { 'Content-Type': 'application/json' };
  if (role) headers.Authorization = 'Bearer ' + tokens[role];
  const res = await fetch(base + (suffix.startsWith('/api/') ? suffix : path + suffix), {
    method,
    headers,
    body: JSON.stringify(body),
  });
  if (expected !== undefined && res.status !== expected) console.error((await res.clone().json()).code);
  if (expected !== undefined)
    assert.equal(res.status, expected, role + ' ' + method + ' ' + suffix + ': ' + res.status);
  return { status: res.status, value: await res.json() };
}

try {
  const [target] = await db.$queryRaw`SELECT current_database() AS name`;
  assert.equal(target.name, 'ioter_taller_qa');
  const spec = await (await fetch(base + '/api/docs-json')).json();
  for (const [route, verbs] of [
    ['', ['get', 'post']],
    ['/{id}', ['get', 'patch']],
    ['/{id}/archive', ['post']],
  ]) {
    for (const verb of verbs) assert.ok(spec.paths[path + route]?.[verb]);
  }
  for (const role of ['ADMIN', 'FINANCE', 'SUPERVISOR', 'VIEWER']) {
    const password = process.env['QA_' + role + '_PASSWORD'];
    assert.ok(password);
    const res = await fetch(base + '/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: role.toLowerCase() + '@ioter.mx', password }),
    });
    assert.equal(res.status, 201);
    tokens[role] = (await res.json()).token;
    const tokenHash = createHash('sha256').update(tokens[role]).digest('hex');
    assert.ok(
      await db.session.findUnique({ where: { tokenHash } }),
      'API session must exist in the QA database',
    );
  }
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
  const cut = (await db.treasuryCutover.findUniqueOrThrow({ where: { id: 1 } })).startsOn;
  const call = async (url, body, status = 201, role = 'FINANCE') =>
    (await request(role, body ? 'POST' : 'GET', '/api/v1/' + url, body, status)).value;
  const template = await call(
    'templates',
    { name: prefix, stages: [{ name: 'QA', weight: 1, position: 1 }] },
    201,
    'ADMIN',
  );
  const account = async (type, limit) => {
    const { value } = await request('ADMIN', 'POST', '', data(type, type, limit), 201);
    await request(
      'ADMIN',
      'POST',
      '/' + value.id + '/opening',
      {
        clientRequestId: randomUUID(),
        reason: 'QA',
        amount: '0',
        occurredOn: cut.toISOString().slice(0, 10),
      },
      201,
    );
    return value.id;
  };
  const cash = await account('CASH');
  const balance = async (id) =>
    (await call('treasury/accounts/' + id + '/movements', undefined, 200)).balance;
  const bank = await account('BANK'),
    card = await account('CARD', '30000');
  const line = await account('CREDIT_LINE', '30000');
  const category = await call('expense-categories', { name: prefix }, 201, 'ADMIN');
  const customers = [],
    roots = [];
  for (let i = 0; i < 8; i++) customers.push(await call('customers', { name: prefix + i }, 201, 'ADMIN'));
  for (let i = 0; i < 6; i++) await call('workers', { name: prefix + i }, 201, 'ADMIN');
  for (let i = 0; i < 10; i++) {
    const project = await call(
      'projects',
      { customerId: customers[i % 8].id, name: prefix + i, saleAmount: '80000', saleTax: '0' },
      201,
      'ADMIN',
    );
    const root = 'projects/' + project.id;
    roots.push(root);
    await call(root + '/items', { name: prefix, templateId: template.id }, 201, 'ADMIN');
    await call(root + '/transition', { status: 'ACTIVE' }, 200, 'ADMIN');
    for (let j = 0; j < (i < 5 ? 2 : 1); j++)
      await call(root + '/payments', {
        clientRequestId: randomUUID(),
        amount: '20000',
        paidOn: day,
        method: 'TRANSFER',
        treasuryAccountId: bank,
      });
    for (const treasuryAccountId of [card, bank, bank])
      await call(root + '/expenses', {
        categoryId: category.id,
        clientRequestId: randomUUID(),
        description: 'Material',
        netAmount: '1000',
        taxAmount: '0',
        incurredOn: day,
        paidOn: day,
        treasuryAccountId,
      });
  }
  const operation = () => ({ clientRequestId: randomUUID(), reason: 'SIM-IOTER-01', occurredOn: day });
  for (let i = 0; i < 3; i++)
    await call('treasury/transfers', { ...operation(), sourceId: line, destinationId: bank, amount: '1000' });
  await call('treasury/transfers', { ...operation(), sourceId: bank, destinationId: cash, amount: '15000' });
  const pathGeneral = 'general-expenses';
  const rent = {
    categoryId: category.id,
    clientRequestId: randomUUID(),
    description: 'Renta ' + prefix,
    netAmount: '25000',
    taxAmount: '0',
    incurredOn: day,
    dueDate: day,
    initialPayment: '10000',
    paidOn: day,
    treasuryAccountId: bank,
  };
  for (const role of [null, 'SUPERVISOR', 'VIEWER']) {
    await call(pathGeneral, rent, role ? 403 : 401, role);
    await call(pathGeneral, undefined, role ? 403 : 401, role);
  }
  await call(pathGeneral, { ...rent, itemId: randomUUID() }, 400);
  await call(pathGeneral, { ...rent, initialPayment: '26000' }, 400);
  await call(pathGeneral, { ...rent, initialPayment: '20000', treasuryAccountId: cash }, 409);
  assert.equal(await db.generalExpense.count({ where: { clientRequestId: rent.clientRequestId } }), 0);
  const [a, b] = await Promise.all([call(pathGeneral, rent), call(pathGeneral, rent)]);
  assert.equal(a.id, b.id);
  assert.equal(a.payable.outstanding, '15000.00');
  assert.equal(a.payable.projectId, null);
  assert.equal(a.payable.generalExpenseId, a.id);
  await call(pathGeneral, { ...rent, description: 'Otro' }, 409);
  const url = pathGeneral + '/' + a.id;
  await call(url + '/void', { reason: 'Prueba' }, 409);
  const pay = 'payables/' + a.payable.id + '/payments';
  await call(pay, { ...operation(), accountId: bank, amount: '15001' }, 409);
  for (let i = 0; i < 9; i++) {
    const result = await call(pay, { ...operation(), accountId: cash, amount: '15000' });
    assert.equal(result.status, 'PAID');
    assert.equal(await balance(cash), '0.00');
    if (i === 8) break;
    const app = result.applications.find((x) => x.accountId === cash && !x.reversalId);
    const reversed = await call(pay + '/' + app.id + '/reverse', operation());
    assert.equal(reversed.outstanding, '15000.00');
    assert.equal(await balance(cash), '15000.00');
  }
  const light = {
    categoryId: category.id,
    clientRequestId: randomUUID(),
    description: 'Luz ' + prefix,
    netAmount: '5000',
    taxAmount: '800',
    incurredOn: day,
    dueDate: day,
  };
  const electricity = await call(pathGeneral, light, 201, 'ADMIN');
  assert.equal(electricity.operatingCost, '5000.00');
  assert.equal(electricity.payable.outstanding, '5800.00');
  const test = await call(pathGeneral, { ...light, clientRequestId: randomUUID() });
  const cancel = pathGeneral + '/' + test.id + '/void';
  await call(cancel, { reason: '   ' }, 400);
  assert.ok((await call(cancel, { reason: 'Duplicado' })).voidedBy);
  await call('payables/' + test.payable.id, undefined, 404);
  const list = await call(pathGeneral + '?from=' + day + '&to=' + day, undefined, 200);
  assert.ok(list.items.some((x) => x.id === a.id && x.payable.status === 'PAID'));
  assert.deepEqual(await Promise.all([bank, cash, card, line].map(balance)), [
    '258000.00',
    '0.00',
    '-10000.00',
    '-3000.00',
  ]);
  for (const [i, root] of roots.entries()) {
    const summary = await call(root + '/financial-summary', undefined, 200);
    assert.equal(summary.directCost, '3000.00');
    assert.equal(summary.receivable, i < 5 ? '40000.00' : '60000.00');
  }
  console.log(
    'SIM-IOTER-01 PASS financial flows, bank 258000, cash 0, card -10000, line -3000, payable 5800',
  );
  const form = new FormData();
  const pdf = '%PDF-1.4\n%%EOF';
  form.append('file', new Blob([pdf], { type: 'application/pdf' }), 'qa.pdf');
  const send = (role) =>
    fetch(base + '/api/v1/' + url + '/receipts', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + tokens[role] },
      body: form,
    });
  assert.equal((await send('VIEWER')).status, 403);
  const upload = await send('FINANCE');
  if (process.env.QA_STORAGE_OFFLINE === '1') {
    assert.equal(upload.status, 409);
    assert.equal((await upload.json()).code, 'STORAGE_UNAVAILABLE');
    assert.equal(await db.generalReceipt.count({ where: { generalExpenseId: a.id } }), 0);
    console.log('Offline rejection PASS. Real upload and download pending.');
  } else {
    assert.equal(upload.status, 201);
    const link = base + '/api/v1/' + url + '/receipts/' + (await upload.json()).id + '/download';
    const download = (role) => fetch(link, { headers: { Authorization: 'Bearer ' + tokens[role] } });
    assert.equal((await download('SUPERVISOR')).status, 403);
    assert.equal(await (await download('ADMIN')).text(), pdf);
    console.log('Receipt round trip PASS');
  }
} finally {
  await db.$disconnect();
}
