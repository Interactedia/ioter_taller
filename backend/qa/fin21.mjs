import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.pathname, '/ioter_taller_qa');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
const db = new PrismaClient();
const base = 'http://127.0.0.1:' + Number(process.env.PORT ?? 3311);
const tokens = {},
  prefix = 'F21-' + randomUUID().slice(0, 8);
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
const period = day.slice(0, 7),
  previous = new Date(period + '-01T00:00:00Z');
previous.setUTCMonth(previous.getUTCMonth() - 1);
const prev = previous.toISOString().slice(0, 10);
const root = 'break-even';
async function call(
  route,
  body,
  expected = body ? 201 : 200,
  role = 'ADMIN',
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
  assert.ok(spec.paths['/api/v1/break-even'].get);
  const date = (d) => new Date('2024-' + d);
  const actorId = (await db.user.findFirstOrThrow({ where: { role: 'ADMIN' } })).id;
  const createdBy = actorId,
    key = () => ({ clientRequestId: randomUUID(), requestHash: 'a'.repeat(64) });
  const customerId = (await db.customer.create({ data: { name: prefix } })).id;
  const categoryId = (await db.expenseCategory.create({ data: { name: prefix } })).id;
  const project = async (status, saleAmount) =>
    db.project.create({
      data: { customerId, status, saleAmount, saleTax: 16000, name: prefix, createdAt: date('01-01') },
    });
  const event = (projectId, fromStatus, toStatus, d) =>
    db.projectStatusEvent.create({
      data: {
        projectId,
        actorId,
        fromStatus,
        toStatus,
        createdAt: date(d.includes('T') ? d : d + 'T12:00Z'),
      },
    });
  const expense = (projectId, netAmount, d) =>
    db.expense.create({
      data: {
        ...key(),
        createdBy,
        categoryId,
        projectId,
        description: prefix,
        netAmount,
        taxAmount: 0,
        incurredOn: date(d),
      },
    });
  const general = (netAmount, d, taxAmount = 0, nonRecoverableTax = 0) =>
    db.generalExpense.create({
      data: {
        ...key(),
        createdBy,
        categoryId,
        description: prefix,
        netAmount,
        taxAmount,
        nonRecoverableTax,
        incurredOn: date(d),
      },
    });
  const workerId = (await db.worker.create({ data: { name: prefix } })).id;
  const rateId = (
    await db.workerRate.create({ data: { workerId, effectiveFrom: date('01-01'), hourlyRate: 500 } })
  ).id;
  const hours = (projectId, d, minutes = 480) =>
    db.timeEntry.create({
      data: {
        ...key(),
        createdBy,
        projectId,
        workerId,
        rateId,
        workedOn: date(d),
        minutes,
        hourlyRateSnapshot: 500,
        laborCost: (minutes * 500) / 60,
      },
    });
  const payroll = (workerId, a, b, amount) =>
    db.payroll.create({
      data: {
        ...key(),
        createdBy,
        workerId,
        startsOn: date(a),
        endsOn: date(b),
        dueDate: date(b),
        amount,
        reason: prefix,
      },
    });
  const rule = (scope, id, kind, m = '01', fixed, revision = 0) => ({
    scope,
    id,
    period: '2024-' + m,
    kind,
    revision,
    fixed,
    reason: prefix,
    evidence: prefix,
  });
  const save = (body, status = 201) => call(root + '/rules', body, status);
  const sale = async (m, s, v) => {
    const p = await project('DELIVERED', s);
    await expense(p.id, v, m + '-01');
    await event(p.id, 'ACTIVE', 'DELIVERED', m + '-15');
    return p;
  };
  const path = 'dashboard/executive';
  assert.ok(spec.paths['/api/v1/' + path].get);
  const get = (m = period) => call(path + '?period=' + m);
  assert.equal(await db.treasuryCutover.count(), 0);
  const empty = await call(path);
  assert.equal(empty.liquidity.opening, null);
  assert.equal(empty.results.period, period);
  assert.ok(empty.alerts.some((a) => a.code === 'NO_CASH_OPENING'));
  const offset = (n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
  const open = async (type, amount, creditLimit) => {
    const account = await call('treasury/accounts', {
      type,
      code: prefix + '-' + type,
      name: prefix,
      creditLimit,
    });
    await call('treasury/accounts/' + account.id + '/opening', {
      amount,
      occurredOn: prev,
      reason: prefix,
      clientRequestId: randomUUID(),
    });
    return account.id;
  };
  const bank = await open('BANK', '100000');
  await open('CASH', '20000');
  await open('CARD', '0', '50000');
  const evidence = { period, reason: prefix, reference: prefix, clientRequestId: randomUUID() };
  await call('administrative-vat/adjustments', { ...evidence, kind: 'OTHER', amount: '16000' });
  const first = await get();
  assert.deepEqual(
    [first.liquidity.opening, first.liquidity.credit, first.liquidity.reserve, first.liquidity.available],
    ['120000.00', '50000.00', '16000.00', '104000.00'],
  );
  await call('administrative-vat/settlements', {
    ...evidence,
    clientRequestId: randomUUID(),
    accountId: bank,
    amount: '4000',
    occurredOn: day,
  });
  const second = await get();
  assert.deepEqual(
    [second.liquidity.opening, second.liquidity.reserve, second.liquidity.available],
    ['116000.00', '12000.00', '104000.00'],
  );
  assert.equal(second.vat.pending, (await call('administrative-vat?period=' + period)).administrativePending);
  console.log('FIN21 1-3 PASS');
  const late = await project('ACTIVE', 10000);
  await project('ACTIVE', 20000);
  await call('receivables/' + late.id + '/terms', { revision: 0, dueDate: offset(-2), reason: prefix });
  const g = await call('general-expenses', {
    categoryId,
    description: prefix,
    netAmount: '130000',
    taxAmount: '0',
    incurredOn: offset(-1),
    dueDate: offset(-1),
    clientRequestId: randomUUID(),
  });
  const bill = g.payable.id;
  await call('payables/' + bill + '/payments', {
    amount: '10000',
    accountId: bank,
    occurredOn: day,
    reason: prefix,
    clientRequestId: randomUUID(),
  });
  const due = await get(),
    ar = await call('receivables');
  assert.equal(due.receivables.overdue, ar.overdue);
  assert.equal(due.receivables.undated, ar.undated);
  assert.equal(due.obligations.suppliers.overdue, '120000.00');
  assert.equal(due.projection.days7.outgoing, '120000.00');
  assert.ok(due.alerts.some((a) => a.code === 'PAYABLE_OVERDUE'));
  for (const n of [6, 7, 90]) {
    await db.payable.update({ where: { id: bill }, data: { dueDate: new Date(offset(n)) } });
    const report = await get(),
      forecast = await call('cash-forecast');
    assert.deepEqual(report.projection.available, forecast.projection.available);
    const alerts = report.alerts.filter((a) => a.code === 'FORECAST_DEFICIT');
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].date, offset(n));
    assert.equal(alerts[0].priority, n === 6 ? 'IMMEDIATE' : 'ATTENTION');
    assert.equal(report.projection.days7.outgoing, n === 6 ? '120000.00' : '0.00');
  }
  console.log('FIN21 4-5 PASS');
  await save(rule('workerId', workerId, 'FIXED'));
  await save(rule('categoryId', categoryId, 'VARIABLE'));
  await payroll(workerId, '01-01', '01-31', 300000);
  const sold = await sale('01', 1000000, 600000);
  for (const [paidOn, amount] of [
    ['2023-12-25', 100000],
    ['2024-02-02', 916000],
  ])
    await db.payment.create({
      data: { ...key(), createdBy, projectId: sold.id, paidOn: new Date(paidOn), amount, method: 'TRANSFER' },
    });
  const jan = await get('2024-01'),
    feb = await get('2024-02'),
    dec = await get('2023-12');
  assert.deepEqual([dec.results.sales, jan.results.sales, feb.results.sales], ['0.00', '1000000.00', '0.00']);
  assert.deepEqual(jan.liquidity, feb.liquidity);
  assert.equal(jan.results.operating, (await call('management-results?period=2024-01')).operating);
  assert.equal(jan.equilibrium.finalBreakEven, (await call('break-even?period=2024-01')).finalBreakEven);
  assert.deepEqual(
    [jan.equilibrium.finalBreakEven, jan.equilibrium.surplus, jan.equilibrium.safetyPercent],
    ['750000.00', '250000.00', '25.00'],
  );
  assert.equal(feb.equilibrium.reason, 'NO_SALES');
  await sale('03', 100, 200);
  assert.equal((await get('2024-03')).equilibrium.reason, 'NONPOSITIVE_CONTRIBUTION');
  const extra = await general(100, '01-15');
  const unknown = await db.expenseCategory.create({ data: { name: prefix + 'X' } });
  await db.generalExpense.update({ where: { id: extra.id }, data: { categoryId: unknown.id } });
  const blocked = await get('2024-01');
  assert.equal(blocked.equilibrium.finalBreakEven, null);
  assert.ok(blocked.alerts.some((a) => a.code === 'UNCLASSIFIED_COSTS'));
  console.log('FIN21 6-8 PASS');
  await hours(late.id, '04-01');
  await db.payment.create({
    data: { ...key(), createdBy, projectId: late.id, paidOn: new Date(day), amount: 50, method: 'TRANSFER' },
  });
  const review = await get();
  for (const code of ['UNCOVERED_HOURS', 'VAT_REVIEW', 'FORECAST_DEFICIT'])
    assert.ok(
      review.alerts.some((a) => a.code === code),
      code,
    );
  for (const secret of [workerId, actorId, prefix, late.id])
    assert.ok(!JSON.stringify(review).includes(secret));
  for (const role of [null, 'FINANCE', 'VIEWER', 'SUPERVISOR'])
    await call(path, undefined, role ? 403 : 401, role);
  await call('dashboard/finance', undefined, 200, 'FINANCE');
  await call(path + '?period=9999-01', undefined, 400);
  const counts = () =>
    Promise.all(
      [db.treasuryOperation, db.payment, db.payable, db.costRule, db.deliveryReview].map((m) => m.count()),
    );
  const before = await counts();
  await get();
  await get();
  assert.deepEqual(await counts(), before);
  console.log('FIN21 9-10 PASS');
} finally {
  await db.$disconnect();
}
