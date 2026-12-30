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
  const call = async (url, body, status = 201, role = 'FINANCE') =>
    (await request(role, body ? 'POST' : 'GET', '/api/v1/' + url, body, status)).value;
  const customer = await call('customers', { name: prefix }, 201, 'ADMIN');
  const project = await call(
    'projects',
    { name: prefix, customerId: customer.id, saleAmount: '100', saleTax: '0' },
    201,
    'ADMIN',
  );
  const category = await call('expense-categories', { name: prefix }, 201, 'ADMIN');
  const cut = (await db.treasuryCutover.findFirst())?.startsOn.toISOString().slice(0,10) ?? '2025-01-01';
  const operation = () => ({ clientRequestId: randomUUID(), reason: 'QA', occurredOn: day });
  const create = () =>
    call('general-expenses', {
      categoryId: category.id,
      description: prefix,
      clientRequestId: randomUUID(),
      incurredOn: day,
      dueDate: day,
      netAmount: '1000',
      taxAmount: '160',
    });
  const root = 'financings';
  assert.ok(spec.paths['/api/v1/financings/{id}/charges'].post);
  const key = () => ({ clientRequestId: randomUUID() });
  const open = async (type, suffix, amount = '0') => {
    const a = await call(
      'treasury/accounts',
      data(type, suffix, type === 'BANK' ? undefined : '50000'),
      201,
      'ADMIN',
    );
    await call('treasury/accounts/' + a.id + '/opening', { ...operation(), occurredOn: cut, amount }, 201, 'ADMIN');
    return a.id;
  };
  const bank = await open('BANK', 'B', '5000');
  await call(root, { accountId: bank, kind: 'CARD' }, 400, 'ADMIN');
  for (const role of ['SUPERVISOR', 'VIEWER']) await call(root, undefined, 403, role);
  const accounts = {},
    ids = {};
  for (const kind of ['CARD', 'BANK_LOAN', 'PERSONAL_LOAN', 'CREDIT_LINE']) {
    const accountId = (accounts[kind] = await open(
      kind === 'CARD' ? 'CARD' : 'CREDIT_LINE',
      String(Object.keys(ids).length),
    ));
    await call(root, { kind, accountId }, 403);
    ids[kind] = (await call(root, { kind, accountId }, 201, 'ADMIN')).id;
  }
  const card = root + '/' + ids.CARD,
    loan = root + '/' + ids.BANK_LOAN;
  const debt = async (id) =>
    (await call(root + '?limit=100', undefined, 200)).items.find((x) => x.id === id).debt;
  const entries = async (route) => (await call(route + '/entries', undefined, 200)).items;
  const transfer = (sourceId, destinationId, amount) =>
    call('treasury/transfers', { ...operation(), sourceId, destinationId, amount });
  await transfer(accounts.BANK_LOAN, bank, '2000');
  await call(loan + '/principal', { ...key(), dueDate: day, amount: '2000' });
  assert.equal(await debt(ids.BANK_LOAN), '2000.00');
  await transfer(bank, accounts.BANK_LOAN, '500');
  assert.equal(await debt(ids.BANK_LOAN), '1500.00');
  await transfer(bank, accounts.BANK_LOAN, '1500');
  assert.equal(await debt(ids.BANK_LOAN), '0.00');
  const year = Number(day.slice(0, 4)) + 1;
  const feb = new Date(Date.UTC(year, 2, 0)).toISOString().slice(0, 10);
  const statement = {
    ...key(),
    cutoff: day,
    dueDate: year + '-01-31',
    minimum: '100',
    noInterestPayment: '500',
  };
  await call(card + '/statements', { ...statement, minimum: '501' }, 400);
  const pair = await Promise.all([1, 2].map(() => call(card + '/statements', statement)));
  assert.equal(pair[0].id, pair[1].id);
  await call(card + '/statements', { ...statement, minimum: '101' }, 409);
  await call(card + '/statements', { ...statement, ...key() }, 409);
  const purchase = await create(),
    payments = 'payables/' + purchase.payable.id + '/payments';
  const app = (await call(payments, { ...operation(), accountId: accounts.CARD, amount: '1000' }))
    .applications[0].id;
  const plan = { ...key(), applicationId: app, dueDate: year + '-01-31', months: 3 };
  await call(loan + '/installments', plan, 400);
  await call(card + '/installments', plan);
  await call(card + '/installments', { ...plan, ...key() }, 409);
  const msi = async () => (await entries(card)).find((x) => x.kind === 'MSI');
  assert.deepEqual(
    (await msi()).schedule.map((x) => [x.dueDate, x.amount]),
    [
      [year + '-01-31', '333.34'],
      [feb, '333.33'],
      [year + '-03-31', '333.33'],
    ],
  );
  assert.equal(await debt(ids.CARD), '1000.00');
  await call(payments + '/' + app + '/reverse', operation());
  assert.equal((await msi()).inactive, true);
  assert.equal(await debt(ids.CARD), '0.00');
  const general = await create();
  const supplier = await call('suppliers', { name: prefix });
  const template = await call(
    'templates',
    { name: prefix, stages: [{ name: 'QA', weight: 1, position: 1 }] },
    201,
    'ADMIN',
  );
  await call('projects/' + project.id + '/items', { name: prefix, templateId: template.id }, 201, 'ADMIN');
  await call('projects/' + project.id + '/transition', { status: 'ACTIVE' }, 200, 'ADMIN');
  const expense = await call('projects/' + project.id + '/expenses', {
    ...key(),
    supplierId: supplier.id,
    categoryId: category.id,
    description: prefix,
    netAmount: '300',
    taxAmount: '0',
    incurredOn: day,
    dueDate: day,
  });
  const count = await db.treasuryMovement.count();
  for (const [kind, payableId] of [
    ['INTEREST', expense.payableId],
    ['FEE', general.payable.id],
  ]) {
    await call(loan + '/charges', { ...key(), kind, payableId });
    await call(card + '/charges', { ...key(), kind, payableId }, 409);
  }
  const rows = await entries(loan);
  assert.equal(rows.find((x) => x.projectId === project.id).amount, '300.00');
  assert.equal(rows.find((x) => x.generalExpenseId === general.id).amount, '1160.00');
  assert.equal(await db.treasuryMovement.count(), count);
  await call('general-expenses/' + general.id + '/void', { reason: 'QA' });
  assert.ok((await entries(loan)).find((x) => x.kind === 'FEE').inactive);
  console.log(
    'FIN11 PASS loans, line, card, repayments, statements, concurrent replay, MSI, reversal, manual charges, void',
  );
} finally {
  await db.$disconnect();
}
