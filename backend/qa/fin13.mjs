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
  const call = async (url, body, status = 201, role = 'ADMIN') =>
    (await request(role, body ? 'POST' : 'GET', '/api/v1/' + url, body, status)).value;
  const cut = (await db.treasuryCutover.findFirst())?.startsOn.toISOString().slice(0, 10) ?? '2025-01-01';
  const operation = () => ({ clientRequestId: randomUUID(), reason: 'QA', occurredOn: day });
  assert.ok(spec.paths['/api/v1/payroll/{id}/payments'].post);
  const { id: accountId } = await call('treasury/accounts', data('BANK', 'QA'));
  const bank = 'treasury/accounts/' + accountId;
  await call(bank + '/opening', { ...operation(), amount: '10000', occurredOn: cut });
  const { id: workerId } = await call('workers', { name: prefix });
  await call('workers/' + workerId + '/rates', { effectiveFrom: day, hourlyRate: '100.0000' });
  const customer = await call('customers', { name: prefix });
  const template = await call('templates', {
    name: prefix,
    stages: [{ name: 'QA', weight: 1, position: 1 }],
  });
  const project = await call('projects', {
    customerId: customer.id,
    name: prefix,
    saleAmount: '100000',
    saleTax: '16000',
  });
  const projectRoot = 'projects/' + project.id;
  await call(projectRoot + '/items', { name: prefix, templateId: template.id });
  await call(projectRoot + '/transition', { status: 'ACTIVE' }, 200);
  await call(
    projectRoot + '/time-entries',
    { clientRequestId: randomUUID(), workerId, workedOn: day, minutes: 480 },
    201,
    'SUPERVISOR',
  );
  const basePay = {
    workerId,
    startsOn: day,
    endsOn: day,
    dueDate: day,
    amount: '1000',
    clientRequestId: randomUUID(),
    reason: prefix,
  };
  const count = await db.treasuryMovement.count();
  const root = 'payroll';
  const [a, b] = await Promise.all([call(root, basePay), call(root, basePay)]);
  assert.equal(a.id, b.id);
  await call(root, { ...basePay, amount: '500' }, 409);
  await call(root, { ...basePay, clientRequestId: randomUUID() }, 409);
  assert.equal(count, await db.treasuryMovement.count());
  const p = root + '/' + a.id,
    detail = () => call(p, undefined, 200),
    pay = p + '/payments';
  const first = await detail();
  assert.equal(first.difference, '200.00');
  assert.equal(first.allocated, '800.00');
  const payment = (amount) => ({ ...operation(), amount, accountId, reason: prefix });
  const partial = payment('400');
  const op = await call(pay, partial);
  assert.equal((await call(pay, partial)).id, op.id);
  const reverse = pay + '/' + op.id + '/reverse';
  for (const role of [null, 'FINANCE', 'SUPERVISOR', 'VIEWER']) {
    for (const [url, body] of [
      [root],
      [root, basePay],
      [p],
      [pay, partial],
      [reverse, operation()],
      [p + '/void', { reason: 'QA' }],
    ])
      await call(url, body, role ? 403 : 401, role);
  }
  const state = await detail();
  assert.equal(state.outstanding, '600.00');
  assert.equal(state.status, 'PARTIAL');
  await call('treasury/operations/' + op.id + '/reverse', operation(), 404, 'FINANCE');
  await call(p + '/void', { reason: 'QA' }, 409);
  const concurrent = await Promise.all(
    [1, 2].map(() => request('ADMIN', 'POST', '/api/v1/' + pay, payment('600'))),
  );
  assert.deepEqual(concurrent.map((x) => x.status).sort(), [201, 409]);
  assert.equal((await detail()).status, 'PAID');
  const publicHistory = async (expected) => {
    const h = await call(bank + '/movements', undefined, 200, 'FINANCE');
    assert.equal(h.balance, expected);
    assert.equal(h.total, 1);
    assert.ok(!JSON.stringify(h).includes(prefix));
  };
  await publicHistory('9000.00');
  const undo = operation();
  assert.equal((await call(reverse, undo)).id, (await call(reverse, undo)).id);
  await call(reverse, operation(), 409);
  await call(pay + '/' + concurrent.find((x) => x.status === 201).value.id + '/reverse', operation());
  await publicHistory('10000.00');
  await call(p + '/void', { reason: 'QA' });
  assert.equal((await detail()).status, 'VOID');
  await call(pay, payment('1'), 409);
  const other = await call(root, { ...basePay, clientRequestId: randomUUID(), amount: '700' });
  const negative = await call(root + '/' + other.id, undefined, 200);
  assert.equal(negative.difference, '-100.00');
  assert.equal(negative.needsReview, true);
  const report = 'payroll/productivity?from=' + day + '&to=' + day;
  const rowFor = async (id) => (await call(report + '&workerId=' + id, undefined, 200)).items[0];
  assert.ok(spec.paths['/api/v1/payroll/productivity'].get);
  for (const role of [null, 'FINANCE', 'SUPERVISOR', 'VIEWER'])
    await call(report, undefined, role ? 403 : 401, role);
  await call('payroll/productivity?from=' + day + '&to=2000-01-01', undefined, 400);
  const row = await rowFor(workerId);
  assert.deepEqual(
    [row.accrued, row.allocated, row.difference, row.minutes, row.allocationPercent, row.needsReview],
    ['700.00', '800.00', '-100.00', 480, '114.29', true],
  );
  assert.equal(row.projects[0].projectId, project.id);
  const next = await call('workers', { name: prefix + 'B' });
  await call('workers/' + next.id + '/rates', { effectiveFrom: day, hourlyRate: '100.0000' });
  await call(
    projectRoot + '/time-entries',
    { clientRequestId: randomUUID(), workerId: next.id, workedOn: day, minutes: 60 },
    201,
    'SUPERVISOR',
  );
  const missing = await rowFor(next.id);
  assert.deepEqual(
    [missing.uncoveredMinutes, missing.allocationPercent, missing.difference],
    [60, null, null],
  );
  const yesterday = new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);
  await call(root, { ...basePay, workerId: next.id, startsOn: yesterday, clientRequestId: randomUUID() });
  const partialRow = await rowFor(next.id);
  assert.deepEqual(
    [partialRow.partialPeriod, partialRow.accrued, partialRow.allocationPercent],
    [true, null, null],
  );
  const complete = await call(
    'payroll/productivity?from=' + yesterday + '&to=' + day + '&workerId=' + next.id,
    undefined,
    200,
  );
  assert.equal(complete.items[0].allocationPercent, '10.00');
  assert.equal((await call(report + '&limit=1', undefined, 200)).items.length, 1);
  console.log(
    'FIN14 PASS payroll allocation, private report, missing and partial periods, project and pagination',
  );
  assert.equal((await call(root + '?workerId=' + workerId, undefined, 200)).total, 2);
  console.log(
    'FIN13 PASS accrual, hourly allocation, signed difference, concurrent settlement, privacy, reversals and void',
  );
} finally {
  await db.$disconnect();
}
