// Run with the local U09 QA fixtures, Swagger enabled, and QA_<ROLE>_PASSWORD variables.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const url = new URL(process.env.DATABASE_URL);
assert.equal(url.pathname, '/ioter_taller_qa');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
const db = new PrismaClient();
const base = 'http://127.0.0.1:' + Number(process.env.PORT ?? 3311);
const path = '/api/v1/recurring-expenses';
const tokens = {};
const prefix = randomUUID().slice(0, 8).toUpperCase();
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
    ['/occurrences', ['get']],
    ['/occurrences/{id}/confirm', ['post']],
    ['/{id}/stop', ['post']],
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
  const category = await call('expense-categories', { name: prefix }, 201, 'ADMIN');
  const root = 'recurring-expenses';
  const before = await db.treasuryOperation.count();
  const rent = {
    clientRequestId: randomUUID(),
    categoryId: category.id,
    description: 'Renta ' + prefix,
    intervalMonths: 1,
    startsOn: day,
    dueDays: 5,
    fixed: { netAmount: '25000', taxAmount: '0' },
  };
  for (const role of [null, 'SUPERVISOR', 'VIEWER']) {
    const status = role ? 403 : 401;
    await call(root, rent, status, role);
    await call(root, undefined, status, role);
    await call(root + '/occurrences', undefined, status, role);
    await call(root + '/' + randomUUID() + '/stop', { reason: 'No' }, status, role);
    await call(root + '/occurrences/' + randomUUID() + '/confirm', rent.fixed, status, role);
  }
  for (const changes of [
    { startsOn: '2000-01-01' },
    { intervalMonths: 4 },
    { fixed: {} },
    { fixed: { ...rent.fixed, nonRecoverableTax: '1' } },
    { paidOn: day },
  ]) {
    await call(root, { ...rent, ...changes }, 400);
  }
  const [a, b] = await Promise.all([call(root, rent), call(root, rent)]);
  assert.equal(a.id, b.id);
  await call(root, { ...rent, dueDays: 3 }, 409);
  const periods = async (id) => call(root + '/occurrences?recurringExpenseId=' + id, undefined, 200);
  const fixed = await periods(a.id);
  assert.equal(fixed.total, 1);
  const receipt = await call('general-expenses/' + fixed.items[0].generalExpenseId, undefined, 200);
  assert.equal(receipt.payable.outstanding, '25000.00');
  assert.equal(receipt.payable.status, 'PENDING');
  assert.equal(receipt.payable.dueDate, new Date(Date.parse(day) + 5 * 86400000).toISOString().slice(0, 10));
  const count = await db.payable.count();
  const light = await call(root, {
    ...rent,
    clientRequestId: randomUUID(),
    fixed: undefined,
    description: 'Luz',
    intervalMonths: 2,
  });
  const pending = (await periods(light.id)).items[0];
  assert.equal(pending.status, 'WAITING');
  assert.equal(pending.generalExpenseId, null);
  assert.equal(await db.payable.count(), count);
  const confirm = root + '/occurrences/' + pending.id + '/confirm';
  const bill = { netAmount: '5000', taxAmount: '800' };
  await call(confirm, { ...bill, netAmount: '0' }, 400);
  const results = await Promise.all(
    ['ADMIN', 'FINANCE'].map((role) => request(role, 'POST', '/api/v1/' + confirm, bill)),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const winner = results.findIndex((r) => r.status === 201);
  const expense = results[winner].value.generalExpenseId;
  assert.equal((await call(confirm, bill, 201, ['ADMIN', 'FINANCE'][winner])).generalExpenseId, expense);
  assert.equal((await call('general-expenses/' + expense, undefined, 200)).payable.outstanding, '5800.00');
  assert.equal(await db.payable.count(), count + 1);
  await call('general-expenses/' + expense + '/void', { reason: 'QA' });
  assert.equal((await periods(light.id)).items[0].status, 'VOID');
  await call(confirm, { ...bill, taxAmount: '0' }, 409);
  for (const intervalMonths of [3, 12]) {
    const r = await call(root, {
      ...rent,
      clientRequestId: randomUUID(),
      intervalMonths,
      startsOn: '2099-01-31',
    });
    assert.equal((await periods(r.id)).total, 0);
    const stop = root + '/' + r.id + '/stop';
    await call(stop, { reason: ' ' }, 400);
    assert.equal((await call(stop, { reason: 'QA' })).nextOn, null);
    await call(stop, { reason: 'QA' }, 409);
  }
  assert.equal(await db.treasuryOperation.count(), before);
  console.log('FIN09 PASS fixed, variable, permissions, concurrent confirmation, void, stop, no money moved');
} finally {
  await db.$disconnect();
}
