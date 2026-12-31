import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.pathname, '/ioter_taller_qa');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
const db = new PrismaClient();
const base = 'http://127.0.0.1:' + Number(process.env.PORT ?? 3311);
const tokens = {},
  prefix = 'F22-' + randomUUID().slice(0, 8);
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
const period = day.slice(0, 7),
  previous = new Date(period + '-01T00:00:00Z');
previous.setUTCMonth(previous.getUTCMonth() - 1);
const prev = previous.toISOString().slice(0, 10);
const root = 'administrative-vat';
async function call(
  route,
  body,
  expected = body ? 201 : 200,
  role = 'FINANCE',
  method = body ? 'POST' : 'GET',
) {
  const headers = { 'Content-Type': 'application/json' };
  if (role) headers.Authorization = 'Bearer ' + tokens[role];
  const res = await fetch(base + '/api/v1/' + route, { method, headers, body: JSON.stringify(body) });
  const value = await res.json();
  assert.equal(res.status, expected, role + ' ' + method + ' ' + route + ' ' + JSON.stringify(value));
  return value;
}
try {
  const [target] =
    await db.$queryRaw`SELECT current_database() AS name,current_setting('server_version_num') AS version`;
  assert.equal(target.name, 'ioter_taller_qa');
  assert.equal(target.version.slice(0, 2), '16');
  const spec = await (await fetch(base + '/api/docs-json')).json();
  for (const [p, v] of [
    ['', 'get'],
    ['/sales/{id}/reconcile', 'post'],
    ['/purchases/{kind}/{id}/classifications', 'post'],
    ['/adjustments', 'post'],
    ['/settlements', 'post'],
    ['/settlements/{id}/reverse', 'post'],
    ['/settlements/{id}/link', 'post'],
  ])
    assert.ok(spec.paths['/api/v1/' + root + p]?.[v]);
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
    assert.ok(
      await db.session.findUnique({
        where: { tokenHash: createHash('sha256').update(tokens[role]).digest('hex') },
      }),
    );
  }
  const cut =
    (await db.treasuryCutover.findUnique({ where: { id: 1 } }))?.startsOn.toISOString().slice(0, 10) ?? prev;
  assert.ok(cut <= prev);
  const account = async (type, creditLimit) => {
    const a = await call(
      'treasury/accounts',
      { type, code: prefix + '-' + type, name: prefix, creditLimit },
      201,
      'ADMIN',
    );
    await call(
      'treasury/accounts/' + a.id + '/opening',
      {
        clientRequestId: randomUUID(),
        amount: type === 'CARD' ? '0' : '100000',
        occurredOn: cut,
        reason: 'QA',
      },
      201,
      'ADMIN',
    );
    return a.id;
  };
  assert.equal(await db.treasuryCutover.count(), 0);
  const bank = await account('BANK');
  const c = await call('customers', { name: prefix }, 201, 'ADMIN');
  const t = await call(
    'templates',
    { name: prefix, stages: [{ name: 'QA', weight: 1, position: 1 }] },
    201,
    'ADMIN',
  );
  const p = await call(
    'projects',
    { customerId: c.id, name: prefix, saleAmount: '100000', saleTax: '16000', remainingCostEstimate: '0.00' },
    201,
    'ADMIN',
  );
  const project = 'projects/' + p.id;
  const item = await call(project + '/items', { name: prefix, templateId: t.id }, 201, 'ADMIN');
  await call(project + '/transition', { status: 'ACTIVE' }, 200, 'ADMIN');
  const paid = (amount, paidOn) => ({
    clientRequestId: randomUUID(),
    amount,
    paidOn,
    method: 'TRANSFER',
    treasuryAccountId: bank,
  });
  const first = paid('58000', day);
  const a = await call(project + '/payments', first);
  assert.equal((await call(project + '/payments', first, 200)).id, a.id);
  const category = await call('expense-categories', { name: prefix }, 201, 'ADMIN');
  const supplier = await call('suppliers', { name: prefix });
  const read = (route) => call(route, undefined, 200, 'ADMIN');
  const dash = () => read('dashboard/executive');
  const initial = await dash();
  assert.equal(initial.liquidity.opening, '158000.00');
  assert.equal(initial.results.sales, '0.00');
  const operation = (amount) => ({
    amount,
    accountId: bank,
    occurredOn: day,
    clientRequestId: randomUUID(),
    reason: prefix,
  });
  const expense = await call(project + '/expenses', {
    categoryId: category.id,
    supplierId: supplier.id,
    clientRequestId: randomUUID(),
    description: prefix,
    netAmount: '20000',
    taxAmount: '3200',
    incurredOn: day,
    dueDate: day,
  });
  await call('payables/' + expense.payableId + '/payments', operation('23200'));
  await call(root + '/purchases/PROJECT/' + expense.id + '/classifications', {
    revision: 0,
    vatAmount: '3200',
    nonRecoverableVat: '0',
    validated: true,
    reason: prefix,
    reference: prefix,
  });
  const gen = await call('general-expenses', {
    categoryId: category.id,
    supplierId: supplier.id,
    clientRequestId: randomUUID(),
    description: prefix,
    netAmount: '6000',
    taxAmount: '0',
    incurredOn: day,
    paidOn: day,
    treasuryAccountId: bank,
  });
  const admin = (route, body) => call(route, body, 201, 'ADMIN');
  const { id: workerId } = await admin('workers', { name: prefix });
  await admin('workers/' + workerId + '/rates', { effectiveFrom: day, hourlyRate: '100.0000' });
  await admin(project + '/time-entries', {
    clientRequestId: randomUUID(),
    workerId,
    workedOn: day,
    minutes: 480,
  });
  const payroll = await admin('payroll', {
    workerId,
    startsOn: day,
    endsOn: day,
    dueDate: day,
    amount: '1000',
    clientRequestId: randomUUID(),
    reason: prefix,
  });
  await admin('payroll/' + payroll.id + '/payments', operation('1000'));
  for (const [scope, id, kind] of [
    ['categoryId', category.id, 'VARIABLE'],
    ['generalId', gen.id, 'FIXED'],
    ['workerId', workerId, 'FIXED'],
  ])
    await admin('break-even/rules', {
      scope,
      id,
      period,
      kind,
      revision: 0,
      reason: prefix,
      evidence: prefix,
    });
  assert.equal((await dash()).results.closingWip, '20800.00');
  const [stage] = await read('items/' + item.id + '/stages');
  await call('stages/' + stage.id + '/progress', { progress: 100 }, 200, 'ADMIN');
  const transition = (status) => call(project + '/transition', { status }, 200, 'ADMIN');
  await transition('DELIVERED');
  assert.equal((await read(project + '/financial-summary')).receivable, '58000.00');
  await call(project + '/transition', { status: 'CLOSED' }, 409, 'ADMIN');
  await call(project + '/payments', paid('58000', day));
  await transition('CLOSED');
  const summary = await read(project + '/financial-summary');
  assert.deepEqual(
    [summary.collected, summary.receivable, summary.directCost, summary.finalMarginAmount],
    ['116000.00', '0.00', '20800.00', '79200.00'],
  );
  const d = await dash();
  assert.ok(d.alerts.some((a) => a.code === 'VAT_REVIEW'));
  await call(root + '/purchases/GENERAL/' + gen.id + '/classifications', {
    revision: 0,
    vatAmount: '0',
    nonRecoverableVat: '0',
    validated: true,
    reason: prefix,
    reference: prefix,
  });
  const clean = await dash();
  assert.equal(clean.vat.needsReview, false);
  assert.deepEqual(
    [
      clean.receivables.outstanding,
      clean.obligations.suppliers.outstanding,
      clean.obligations.payroll.outstanding,
    ],
    Array(3).fill('0.00'),
  );
  assert.deepEqual(
    [
      clean.results.sales,
      clean.results.directCost,
      clean.results.gross,
      clean.results.general,
      clean.results.laborVariance,
      clean.results.operating,
      clean.results.closingWip,
    ],
    ['100000.00', '20800.00', '79200.00', '6000.00', '200.00', '73000.00', '0.00'],
  );
  assert.deepEqual(
    [
      clean.equilibrium.fixed,
      clean.equilibrium.variable,
      clean.equilibrium.breakEven,
      clean.equilibrium.finalBreakEven,
      clean.equilibrium.residual,
      clean.equilibrium.pendingCount,
    ],
    ['7000.00', '20000.00', '8750.00', null, '0.00', 0],
  );
  assert.equal((await read('management-results?period=' + period)).operating, '73000.00');
  assert.equal((await read('break-even?period=' + period)).ordinary, '73000.00');
  assert.deepEqual(
    [
      clean.vat.collected,
      clean.vat.recoverable,
      clean.liquidity.reserve,
      clean.liquidity.opening,
      clean.liquidity.available,
      clean.projection.days91.closing,
    ],
    ['16000.00', '3200.00', '12800.00', '185800.00', '173000.00', '185800.00'],
  );
  await admin(root + '/settlements', { ...operation('12800'), period, reference: prefix });
  const settled = await dash();
  assert.deepEqual(
    [
      settled.liquidity.opening,
      settled.liquidity.reserve,
      settled.liquidity.available,
      settled.results.operating,
      settled.projection.days91.closing,
    ],
    ['173000.00', '0.00', '173000.00', '73000.00', '173000.00'],
  );
  console.log(
    'FIN22 PASS project, collection, costs, payroll, delivery, closure, VAT settlement, forecast, results, break-even and dashboard',
  );
} finally {
  await db.$disconnect();
}
