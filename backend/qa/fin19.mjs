import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.pathname, '/ioter_taller_qa');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
const db = new PrismaClient();
const base = 'http://127.0.0.1:' + Number(process.env.PORT ?? 3311);
const tokens = {},
  prefix = 'F19-' + randomUUID().slice(0, 8);
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
const period = day.slice(0, 7),
  previous = new Date(period + '-01T00:00:00Z');
previous.setUTCMonth(previous.getUTCMonth() - 1);
const prev = previous.toISOString().slice(0, 10);
const root = 'management-results';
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
  assert.ok(spec.paths['/api/v1/management-results'].get);
  const read = (m) => call(root + '?period=2024-' + m);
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
  const p = await project('DELIVERED', 100000);
  await event(p.id, 'ACTIVE', 'DELIVERED', '02-12');
  await event(p.id, 'DELIVERED', 'CLOSED', '03-10');
  await event(p.id, 'CLOSED', 'DELIVERED', '03-15');
  for (const d of ['01-05', '03-01'])
    await db.payment.create({
      data: { ...key(), createdBy, projectId: p.id, amount: 58000, paidOn: date(d), method: 'TRANSFER' },
    });
  await expense(p.id, 26000, '01-02');
  await hours(p.id, '01-03');
  await payroll(workerId, '01-01', '01-31', 5000);
  await general(6000, '01-15');
  await general(8000, '02-15');
  const charge = await general(2000, '02-15');
  const payable = async (g) =>
    db.payable.create({ data: { createdBy, generalExpenseId: g.id, dueDate: g.incurredOn } });
  const account = await db.treasuryAccount.create({
    data: { type: 'CARD', code: prefix.toUpperCase(), name: prefix, creditLimit: 100000 },
  });
  const f = await db.financing.create({ data: { actorId, accountId: account.id, kind: 'CARD' } });
  await db.financingEntry.create({
    data: {
      ...key(),
      actorId,
      financingId: f.id,
      kind: 'INTEREST',
      payableId: (await payable(charge)).id,
      amount: 2000,
      dueDate: charge.incurredOn,
    },
  });
  const a = await read('01'),
    b = await read('02'),
    c = await read('03');
  assert.deepEqual(
    [a.sales, a.closingWip, a.laborVariance, a.knownBeforeTax, a.operatingMargin],
    ['0.00', '30000.00', '1000.00', '-7000.00', null],
  );
  assert.deepEqual(
    [b.sales, b.directCost, b.gross, b.operating, b.knownBeforeTax, b.closingWip],
    ['100000.00', '30000.00', '70000.00', '62000.00', '60000.00', '0.00'],
  );
  assert.equal(b.openingWip, a.closingWip);
  assert.equal(c.knownBeforeTax, '0.00');
  assert.equal(c.previous.knownBeforeTax, b.knownBeforeTax);
  assert.equal(
    [a, b, c].reduce((n, r) => n + Number(r.knownBeforeTax), 0),
    53000,
  );
  console.log('FIN19 1-3 PASS');
  const cancelled = await project('CANCELLED', 0);
  await expense(cancelled.id, 12000, '04-01');
  await event(cancelled.id, 'ACTIVE', 'CANCELLED', '04-15');
  const april = await read('04');
  assert.equal(april.knownBeforeTax, '-12000.00');
  assert.equal(april.closingWip, '0.00');
  const re = await project('DELIVERED', 105000);
  await event(re.id, 'ACTIVE', 'DELIVERED', '05-02');
  const reopen = await event(re.id, 'DELIVERED', 'ACTIVE', '06-01');
  await db.projectFinancialChange.create({
    data: {
      projectId: re.id,
      actorId,
      beforeJson: { saleAmount: '100000.00' },
      afterJson: { saleAmount: '105000.00' },
      changedAt: date('06-05'),
    },
  });
  await expense(re.id, 2000, '06-07');
  await event(re.id, 'ACTIVE', 'DELIVERED', '06-10');
  assert.equal((await read('05')).sales, '100000.00');
  assert.ok((await read('06')).issues.some((i) => i.code === 'REOPENING'));
  const review = root + '/reopenings/' + reopen.id + '/review',
    body = { decision: 'REWORK', reason: prefix, reference: prefix };
  for (const role of [null, 'VIEWER', 'SUPERVISOR', 'FINANCE']) {
    await call(root + '?period=2024-01', undefined, role ? 403 : 401, role);
    await call(review, body, role ? 403 : 401, role);
  }
  await call(review, body);
  await call(review, body);
  await call(review, { ...body, decision: 'INVALIDATE' }, 409);
  assert.equal((await read('06')).knownBeforeTax, '3000.00');
  const w = (await db.worker.create({ data: { name: prefix + 'B' } })).id;
  await payroll(w, '01-22', '02-21', 3100);
  assert.equal((await read('01')).totals.PAYROLL, '6000.00');
  assert.equal((await read('02')).totals.PAYROLL, '2100.00');
  console.log('FIN19 4-6 PASS');
  const g = await general(5000, '07-05', 800, 200),
    bill = await payable(g);
  for (const amount of [2000, 3800]) {
    const op = await db.treasuryOperation.create({
      data: {
        ...key(),
        occurredOn: g.incurredOn,
        reason: prefix,
        actorId,
        movements: { create: { accountId: account.id, amount: -amount } },
      },
    });
    await db.paymentApplication.create({ data: { payableId: bill.id, operationId: op.id, amount } });
  }
  assert.equal((await read('07')).knownBeforeTax, '-5200.00');
  const missing = await project('DELIVERED', 1000);
  await hours(missing.id, '08-01', 60);
  const aug = await read('08');
  assert.equal(aug.finalBeforeTax, null);
  for (const code of ['MISSING_DELIVERY', 'UNCOVERED_HOURS'])
    assert.ok(aug.issues.some((i) => i.code === code));
  assert.equal((await call(root + '?period=' + period)).partial, true);
  const edge = await project('DELIVERED', 700);
  await event(edge.id, 'ACTIVE', 'DELIVERED', '02-01T05:59:59Z');
  const before = await db.treasuryOperation.count();
  assert.equal((await read('01')).sales, '700.00');
  assert.equal((await read('02')).sales, '100000.00');
  assert.equal((await call(root + '?period=2024-01&limit=1')).items.length, 1);
  assert.equal(await db.treasuryOperation.count(), before);
  assert.equal(a.byProject[0].closingWip, '30000.00');
  assert.equal(b.byProject[0].openingWip, '30000.00');
  assert.equal(a.finalBeforeTax, '-7000.00');
  const invalid = await project('ACTIVE', 4000);
  await expense(invalid.id, 1300, '09-01');
  await event(invalid.id, 'ACTIVE', 'DELIVERED', '09-10');
  const again = await event(invalid.id, 'DELIVERED', 'ACTIVE', '10-01');
  await call(root + '/reopenings/' + again.id + '/review', { ...body, decision: 'INVALIDATE' });
  const corrected = await call(root + '?period=' + period);
  assert.equal(corrected.totals.RESTORED, '1300.00');
  assert.equal(corrected.byProject.find((x) => x.folio === String(invalid.folio)).sales, '-4000.00');
  console.log('FIN19 7-9 PASS and invalidation');
} finally {
  await db.$disconnect();
}
