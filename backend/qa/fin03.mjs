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
const data = (type, suffix, creditLimit) => ({ type, code: prefix + suffix, name: 'QA ' + type, creditLimit });

async function request(role, method, suffix, body, expected) {
  const headers = { 'Content-Type': 'application/json' };
  if (role) headers.Authorization = 'Bearer ' + tokens[role];
  const res = await fetch(base + path + suffix, { method, headers, body: JSON.stringify(body) });
  if (expected !== undefined && res.status !== expected) console.error((await res.clone().json()).code);
  if (expected !== undefined) assert.equal(res.status, expected, role + ' ' + method + ' ' + suffix + ': ' + res.status);
  return { status: res.status, value: await res.json() };
}

try {
  const [target] = await db.$queryRaw`SELECT current_database() AS name`;
  assert.equal(target.name, 'ioter_taller_qa');
  const spec = await (await fetch(base + '/api/docs-json')).json();
  for (const [route, verbs] of [['', ['get','post']], ['/{id}', ['get','patch']], ['/{id}/archive', ['post']]]) {
    for (const verb of verbs) assert.ok(spec.paths[path + route]?.[verb]);
  }
  for (const role of ['ADMIN', 'FINANCE', 'SUPERVISOR', 'VIEWER']) {
    const password = process.env['QA_' + role + '_PASSWORD'];
    assert.ok(password);
    const res = await fetch(base + '/api/v1/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: role.toLowerCase() + '@ioter.mx', password }),
    });
    assert.equal(res.status, 201);
    tokens[role] = (await res.json()).token;
    const tokenHash = createHash('sha256').update(tokens[role]).digest('hex');
    assert.ok(await db.session.findUnique({ where: { tokenHash } }), 'API session must exist in the QA database');
  }
  const create = async (type, limit) =>
    '/' + (await request('ADMIN','POST','',data(type, '-' + type, limit),201)).value.id;
  const bank = await create('BANK');
  const card = await create('CARD','1000');
  const cash = await create('CASH');
  const cut = (await db.treasuryCutover.findFirst())?.startsOn.toISOString().slice(0,10) ?? '2025-01-01';
  const offset = n => new Date(Date.parse(cut) + n * 86400000).toISOString().slice(0,10);
  const input = (amount, n = 0) => ({ amount, reason:'QA FIN03', clientRequestId:randomUUID(), occurredOn:offset(n) });
  const post = (id, body, status, action = 'movements', role = 'ADMIN') =>
    request(role,'POST',id + '/' + action,body,status);
  const history = async id => (await request('FINANCE','GET',id + '/movements?limit=1',undefined,200)).value;
  assert.equal((await history(bank)).balance, null);
  for (const role of [null,'VIEWER','SUPERVISOR','FINANCE']) {
    await post(bank,input('100'),role ? 403 : 401,'opening',role);
    if (role === 'FINANCE') continue;
    await post(bank,input('1'),role ? 403 : 401,'movements',role);
    await request(role,'GET',bank + '/movements',undefined,role ? 403 : 401);
  }
  await post(bank,input('10'),409);
  await post(bank,input('-1'),409,'opening');
  const opening = input('100');
  const opened = await post(bank,opening,201,'opening');
  assert.deepEqual((await post(bank,opening,201,'opening')).value, opened.value);
  await post(bank,input('5'),409,'opening');
  await post(cash,input('0',1),409,'opening');
  await post(cash,input('0'),201,'opening');
  assert.equal((await history(cash)).balance,'0.00');
  assert.equal(await db.treasuryMovement.count({where:{accountId:cash.slice(1)}}),0);
  await post(cash,input('-0.01'),409);
  await post(bank,input('1',-1),409);
  await post(bank,input('0'),400);
  await post(bank,{...input('1'),reason:'  '},400);
  await post(bank,{...input('1'),occurredOn:'2999-01-01'},400);
  const debit = input('-80',2);
  const same = await Promise.all([1,2].map(() => post(bank,debit,201,'movements','FINANCE')));
  assert.equal(same[0].value.id,same[1].value.id);
  await post(bank,{...debit,amount:'-20'},409,'movements','FINANCE');
  await post(bank,input('100',3),201);
  await post(bank,input('-21',1),409);
  const race = await Promise.all([1,2].map(() => post(bank,input('-70',4))));
  assert.deepEqual(race.map(r => r.status).sort(),[201,409]);
  const result = await history(bank);
  assert.equal(result.balance,'50.00');
  assert.equal(result.total,4);
  assert.equal(result.items.length,1);
  await request('ADMIN','POST',bank + '/archive',{reason:'QA'},409);
  await post(card,input('-900'),201,'opening');
  await post(card,input('-100.01'),409);
  await request('ADMIN','PATCH',card,{creditLimit:'899'},409);
  await post(card,input('400'),201);
  assert.equal((await history(card)).balance,'-500.00');
  await post(card,input('750'),201);
  assert.equal((await history(card)).balance,'250.00');
  await post(card,input('-1250.01'),409);
  await post(card,input('-1250'),201);
  const line = await create('CREDIT_LINE','1000');
  await post(line,input('0'),201,'opening');
  await post(line,input('0.01'),409);
  console.log('FIN03 PASS: roles, cutover, zero, idempotency, backdating, race, credit, history');
} finally {
  await db.$disconnect();
}
