import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.pathname, '/ioter_taller_qa');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
const db = new PrismaClient();
const base = 'http://127.0.0.1:' + Number(process.env.PORT ?? 3311);
const tokens = {},
  prefix = 'F18-' + randomUUID().slice(0, 8);
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
const period = day.slice(0, 7),
  previous = new Date(period + '-01T00:00:00Z');
previous.setUTCMonth(previous.getUTCMonth() - 1);
const prev = previous.toISOString().slice(0, 10);
const root = 'cash-forecast';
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
  assert.ok(spec.paths['/api/v1/cash-forecast'].get && spec.paths['/api/v1/cash-forecast/simulate'].post);
  const get = (suffix = '', status = 200) => call(root + suffix, undefined, status, 'ADMIN');
  const sim = (items, status = 200) => call(root + '/simulate', { items }, status, 'ADMIN');
  const offset = (n) => new Date(Date.parse(day) + 86400000 * n).toISOString().slice(0, 10);
  const date = offset(1);
  const loss = { kind: 'NEW_EXPENSE', amount: '200000', date };
  for (const role of [null, 'SUPERVISOR', 'VIEWER', 'FINANCE']) {
    await call(root, undefined, role ? 403 : 401, role);
    await call(root + '/simulate', { items: [loss] }, role ? 403 : 401, role);
  }
  await get('?days=31', 400);
  assert.equal(await db.treasuryCutover.count(), 0, 'Use fresh isolated QA before FIN03');
  assert.equal((await get()).projection, null);
  const cut = prev;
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
  const bank = await account('BANK'),
    card = await account('CARD', '100000');
  const c = await call('customers', { name: prefix }, 201, 'ADMIN');
  const t = await call(
    'templates',
    { name: prefix, stages: [{ name: 'QA', weight: 1, position: 1 }] },
    201,
    'ADMIN',
  );
  const p = await call(
    'projects',
    { customerId: c.id, name: prefix, saleAmount: '100000', saleTax: '16000' },
    201,
    'ADMIN',
  );
  const project = 'projects/' + p.id;
  await call(project + '/items', { name: prefix, templateId: t.id }, 201, 'ADMIN');
  await call(project + '/transition', { status: 'ACTIVE' }, 200, 'ADMIN');
  const paid = (amount, paidOn) => ({
    clientRequestId: randomUUID(),
    amount,
    paidOn,
    method: 'TRANSFER',
    treasuryAccountId: bank,
  });
  const terms = (revision, dueDate) =>
    call('receivables/' + p.id + '/terms', { revision, dueDate, reason: prefix }, 201, 'ADMIN');
  const receipt = await call(project + '/payments', paid('58000', day));
  assert.equal((await get()).unscheduled[0].amount, '58000.00');
  await terms(0, offset(-1));
  const category = await call('expense-categories', { name: prefix }, 201, 'ADMIN');
  const expense = await call(project + '/expenses', {
    categoryId: category.id,
    clientRequestId: randomUUID(),
    description: prefix,
    netAmount: '20000',
    taxAmount: '3200',
    incurredOn: prev,
    dueDate: offset(-1),
  });
  const worker = await call('workers', { name: prefix }, 201, 'ADMIN');
  await call(
    'payroll',
    {
      workerId: worker.id,
      startsOn: day,
      endsOn: day,
      dueDate: day,
      amount: '50000',
      clientRequestId: randomUUID(),
      reason: prefix,
    },
    201,
    'ADMIN',
  );
  await call(
    'administrative-vat/adjustments',
    {
      clientRequestId: randomUUID(),
      period,
      kind: 'OTHER',
      amount: '1600',
      reason: prefix,
      reference: prefix,
    },
    201,
    'ADMIN',
  );
  const baseline = await get();
  assert.equal(baseline.opening, '158000.00');
  assert.equal(baseline.projection.weekly.length, 13);
  assert.equal(baseline.projection.daily[0].outgoing, '73200.00');
  assert.equal(baseline.projection.cash.final, '84800.00');
  assert.equal(baseline.projection.initialReserve, '9600.00');
  assert.deepEqual(
    baseline.vat.map((v) => v.period),
    [prev.slice(0, 7), period],
  );
  assert.equal(
    baseline.vat.at(-1).pending,
    (await call('administrative-vat?period=' + period)).administrativePending,
  );
  assert.equal(baseline.unscheduled[0].originalDate, offset(-1));
  const counts = () =>
    Promise.all(
      [db.treasuryMovement, db.payment, db.payable, db.payroll, db.vatSettlement, db.expenseOccurrence].map(
        (m) => m.count(),
      ),
    );
  const before = await counts();
  const vat = { kind: 'VAT', source: period, amount: '4000', date };
  const change = { kind: 'RESCHEDULE', source: baseline.unscheduled[0].key, amount: '58000', date };
  const scenario = await sim([vat, change]);
  assert.equal(scenario.projection.cash.final, '138800.00');
  assert.equal(scenario.projection.daily[1].reserved, '5600.00');
  assert.equal(scenario.projection.available.final, '133200.00');
  assert.equal((await sim([loss])).projection.cash.firstDeficit, date);
  assert.equal((await sim([loss])).projection.cash.maxShortfall, '115200.00');
  assert.equal((await sim([{ ...change, amount: '1' }])).unscheduled[0].amount, '57999.00');
  for (const invalid of [
    [change, change],
    [{ ...change, amount: '58000.01' }],
    [{ ...loss, date: offset(91) }],
    [{ ...loss, amount: '0' }],
    [{ ...vat, amount: '9600.01' }],
    [{ ...loss, date: '2026-02-30' }],
    [{ ...loss, extra: 1 }],
    [{ ...loss, kind: 'FAKE' }],
  ])
    await sim(invalid, 400);
  assert.deepEqual(await counts(), before);
  assert.deepEqual((await get()).projection, baseline.projection);
  await terms(1, offset(45));
  assert.equal((await get('?days=30')).outside[0].amount, '58000.00');
  assert.equal((await get('?days=60')).projection.cash.final, '142800.00');
  const pay = 'payables/' + expense.payableId + '/payments';
  const result = await call(pay, {
    accountId: card,
    amount: '23200',
    occurredOn: day,
    reason: prefix,
    clientRequestId: randomUUID(),
  });
  const financing = await call('financings', { accountId: card, kind: 'CARD' }, 201, 'ADMIN');
  const fin = 'financings/' + financing.id;
  await call(fin + '/installments', {
    applicationId: result.applications[0].id,
    months: 3,
    dueDate: date,
    clientRequestId: randomUUID(),
  });
  await call(fin + '/statements', {
    cutoff: day,
    dueDate: offset(10),
    minimum: '100',
    noInterestPayment: '10000',
    clientRequestId: randomUUID(),
  });
  const credit = await get();
  assert.equal(credit.candidates.length, 2);
  assert.equal(credit.debts[0].used, '23200.00');
  assert.equal(credit.projection.cash.final, '166000.00');
  const debt = { kind: 'DEBT', source: card, amount: '12000', date };
  await sim([debt, { ...debt, date: offset(2) }], 400);
  assert.equal((await sim([debt])).projection.cash.final, '154000.00');
  await call(pay + '/' + result.applications[0].id + '/reverse', {
    clientRequestId: randomUUID(),
    reason: prefix,
    occurredOn: day,
  });
  assert.equal((await get()).candidates.length, 1);
  assert.equal((await get()).projection.cash.final, '142800.00');
  await call('payments/' + receipt.id + '/void', { reason: prefix }, 200);
  assert.equal((await get()).projection.cash.final, '142800.00');
  const recurring = {
    categoryId: category.id,
    description: prefix,
    startsOn: day,
    dueDays: 0,
    intervalMonths: 1,
  };
  await call('recurring-expenses', {
    ...recurring,
    clientRequestId: randomUUID(),
    fixed: { netAmount: '2000', taxAmount: '0' },
  });
  await call('recurring-expenses', { ...recurring, clientRequestId: randomUUID() });
  const recurringView = await get();
  assert.equal(recurringView.events.filter((e) => e.date === day && e.amount === '2000.00').length, 1);
  assert.ok(recurringView.events.some((e) => e.kind === 'RECURRENCE' && e.date > day));
  const variable = recurringView.unscheduled.find((e) => e.kind === 'RECURRENCE');
  assert.equal(variable.amount, null);
  const manual = await sim([{ ...change, source: variable.key, amount: '123.45' }]);
  assert.ok(manual.events.some((e) => e.key === variable.key && e.amount === '123.45'));
  assert.equal(baseline.projection.totalsByKind.PAYROLL, '50000.00');
  const owner = await call('shareholders', { name: prefix, percentage: '10', reason: prefix }, 201, 'ADMIN');
  const partner = await call(
    'shareholders/' + owner.id + '/movements',
    {
      kind: 'BORROW_FROM_PARTNER',
      accountId: bank,
      clientRequestId: randomUUID(),
      occurredOn: day,
      amount: '1000',
      reason: prefix,
    },
    201,
    'ADMIN',
  );
  const actual = await get();
  assert.equal(actual.opening, '101000.00');
  assert.equal(
    actual.events.some((e) => e.key.includes(partner.id)),
    false,
  );
  const hypothetical = await sim([
    { kind: 'PARTNER_IN', amount: '900', date },
    { kind: 'PARTNER_OUT', amount: '100', date },
    { kind: 'FUTURE_PAYROLL', amount: '800', date },
  ]);
  assert.equal(hypothetical.projection.cash.final, actual.projection.cash.final);
  assert.equal(hypothetical.projection.totalsByKind.FUTURE_PAYROLL, '800.00');
  const lastDay = new Date(Date.parse(period + '-01') - 86400000).toISOString().slice(0, 10);
  await call(project + '/payments', paid('580', lastDay));
  const prior = await call('administrative-vat?period=' + lastDay.slice(0, 7));
  assert.equal(prior.vatCollected, '80.00');
  assert.equal((await get()).vat[0].pending, prior.administrativePending);
  assert.equal((await call('administrative-vat?period=' + period)).vatCollected, '0.00');
  console.log(
    'FIN18 PASS: ADMIN, cutover, 13 weeks, aging, partial rescheduling, deficits, VAT, payroll, card/MSI, reversals, recurring, no writes',
  );
} finally {
  await db.$disconnect();
}
