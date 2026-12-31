import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.pathname, '/ioter_taller_qa');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
const db = new PrismaClient();
const base = 'http://127.0.0.1:' + Number(process.env.PORT ?? 3311);
const tokens = {},
  prefix = 'F20-' + randomUUID().slice(0, 8);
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
  assert.equal(
    await db.project.count(),
    0,
    'FIN20 requires an isolated QA database. Run FIN19 and FIN20 on separate fresh databases.',
  );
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
  const read = (m) => call(root + '?period=2024-' + m + '&target=150000');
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
  for (const role of [null, 'VIEWER', 'SUPERVISOR', 'FINANCE']) {
    for (const [route, input] of [
      [root + '?period=2024-01'],
      [root + '/rules'],
      [root + '/rules', rule('workerId', workerId, 'FIXED')],
      [root + '/simulate', { period: '2024-01', fixed: '1' }],
    ])
      await call(route, input, role ? 403 : 401, role);
  }
  await save(rule('workerId', workerId, 'FIXED'));
  await save(rule('categoryId', categoryId, 'VARIABLE'));
  for (let i = 1; i <= 11; i++) {
    const d = String(i).padStart(2, '0') + '-01';
    await payroll(workerId, d, d, i === 1 ? 300000 : 5000);
  }
  await sale('01', 1000000, 600000);
  const a = await read('01');
  assert.deepEqual(
    [a.finalBreakEven, a.safety, a.ordinary, a.targetSales],
    ['750000.00', '250000.00', '100000.00', '1125000.00'],
  );
  const light = await general(10000, '02-01');
  await save(rule('generalId', light.id, 'MIXED', '02', '10000.01'), 400);
  await save(rule('generalId', light.id, 'MIXED', '02', '3000'));
  const b = await read('02');
  assert.deepEqual([b.fixed, b.variable], ['8000.00', '7000.00']);
  console.log('FIN20 1-3 PASS');
  const p = await project('DELIVERED', 100000);
  await hours(p.id, '03-01');
  await event(p.id, 'ACTIVE', 'DELIVERED', '04-02');
  await db.payment.create({
    data: { ...key(), createdBy, projectId: p.id, amount: 58000, paidOn: date('03-01'), method: 'TRANSFER' },
  });
  const c = await read('03'),
    d = await read('04');
  assert.deepEqual(
    [c.fixedTiming, d.fixedTiming, c.residual, d.residual, d.variable],
    ['4000.00', '-4000.00', '0.00', '0.00', '0.00'],
  );
  assert.deepEqual([c.reason, c.fixed, c.breakEven], ['NO_SALES', '5000.00', null]);
  await sale('05', 10000, 11000);
  const e = await read('05');
  assert.equal(e.reason, 'NONPOSITIVE_CONTRIBUTION');
  assert.equal(e.breakEven, null);
  console.log('FIN20 4-6 PASS');
  await sale('06', 100000, 50000);
  await sale('07', 300000, 210000);
  const before = await db.treasuryOperation.count();
  const plan = await call(root + '/simulate', { period: '2024-08', fixed: '35000' }, 200);
  assert.deepEqual([plan.planning.ratePercent, plan.planning.breakEven], ['35.0000', '100000.00']);
  assert.equal(await db.treasuryOperation.count(), before);
  const cancelled = await project('CANCELLED', 0);
  await expense(cancelled.id, 12000, '09-01');
  await event(cancelled.id, 'ACTIVE', 'CANCELLED', '09-10');
  const i = await read('09');
  assert.deepEqual([i.excluded, i.residual, i.variable], ['12000.00', '0.00', '0.00']);
  const other = await db.expenseCategory.create({ data: { name: prefix + 'B' } });
  const g = await general(800, '10-01');
  await db.generalExpense.update({ where: { id: g.id }, data: { categoryId: other.id } });
  await sale('10', 20000, 10000);
  const incomplete = await read('10');
  assert.ok(incomplete.pending.includes(g.id));
  assert.equal(incomplete.finalBreakEven, null);
  await save(rule('categoryId', other.id, 'FIXED', '10'));
  await save(rule('categoryId', other.id, 'VARIABLE', '10', undefined, 1));
  await save(rule('categoryId', other.id, 'FIXED', '10'), 409);
  assert.equal((await call(root + '/rules')).items.filter((r) => r.categoryId === other.id).length, 2);
  assert.equal((await read('10')).variable, '10800.00');
  assert.equal((await read('12')).complete, false);
  assert.equal(
    (await call(root + '/simulate', { period: '2024-12', manualPercent: '30', fixed: '100' }, 200)).planning
      .breakEven,
    '333.34',
  );
  const redo = await sale('11', 100000, 30000);
  const reopen = await event(redo.id, 'DELIVERED', 'ACTIVE', '11-16');
  await expense(redo.id, 2000, '11-17');
  await event(redo.id, 'ACTIVE', 'DELIVERED', '11-19');
  assert.equal((await read('11')).finalBreakEven, null);
  await call('management-results/reopenings/' + reopen.id + '/review', {
    decision: 'REWORK',
    reason: prefix,
    reference: prefix,
  });
  const revised = await read('11');
  assert.deepEqual(
    [revised.sales, revised.variable, revised.residual, revised.complete],
    ['100000.00', '32000.00', '0.00', true],
  );
  const correction = await event(redo.id, 'DELIVERED', 'ACTIVE', '11-20');
  await call('management-results/reopenings/' + correction.id + '/review', {
    decision: 'INVALIDATE',
    reason: prefix,
    reference: prefix,
  });
  const reversed = await call(root + '?period=' + period);
  assert.deepEqual(
    [reversed.sales, reversed.variable, reversed.residual],
    ['-100000.00', '-30000.00', '0.00'],
  );
  console.log('FIN20 7-10 PASS including rework and invalidation');
} finally {
  await db.$disconnect();
}
