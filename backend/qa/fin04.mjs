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
  const res = await fetch(base + (suffix.startsWith('#') ? '/api/v1/treasury/' + suffix.slice(1) : path + suffix), { method, headers, body: JSON.stringify(body) });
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
  const input = (amount, n = 0) => ({ amount, reason:'QA FIN04', clientRequestId:randomUUID(), occurredOn:offset(n) });
  const post = (id, body, status, action = 'movements', role = 'ADMIN') =>
    request(role,'POST',id + '/' + action,body,status);
  const history = async id => (await request('FINANCE','GET',id + '/movements?limit=1',undefined,200)).value;
  const line = await create('CREDIT_LINE','1000');
  const opening = await post(bank,input('1000'),201,'opening');
  for (const id of [cash, card, line]) await post(id,input('0'),201,'opening');
  const move = (a,b,amount) => ({...input(amount), sourceId:a.slice(1), destinationId:b.slice(1)});
  const send = (body,status,role='FINANCE') => request(role,'POST','#transfers',body,status);
  const undo = (id,status,role='ADMIN',body=input(undefined)) =>
    request(role,'POST','#operations/' + id + '/reverse',body,status);
  const balances = async expected => assert.deepEqual(
    await Promise.all([bank,cash,card,line].map(async id => (await history(id)).balance)), expected);
  const payload = move(bank,cash,'200');
  for (const role of ['SUPERVISOR','VIEWER',null]) {
    await send(payload,role ? 403 : 401,role);
    await undo(opening.value.id,role ? 403 : 401,role);
  }
  await undo(opening.value.id,409);
  await send(move(bank,bank,'5'),400);
  await send(move(bank,cash,'-1'),400);
  const tx = (await send(payload,201)).value;
  assert.equal(tx.lines.length,2);
  assert.deepEqual((await send(payload,201)).value,tx);
  await send({...payload,amount:'2'},409);
  await balances(['800.00','200.00','0.00','0.00']);
  await send(move(bank,line,'10'),409);
  await balances(['800.00','200.00','0.00','0.00']);
  await send(move(line,bank,'300'),201);
  await send(move(bank,line,'100'),201);
  await send(move(bank,card,'50'),201);
  await balances(['950.00','200.00','50.00','-200.00']);
  await undo(tx.id,400,'FINANCE',{...input(undefined),reason:' '});
  const reversal = input(undefined);
  const reversed = (await undo(tx.id,201,'FINANCE',reversal)).value;
  assert.equal(reversed.reversalOfId,tx.id);
  assert.equal(reversed.reason,reversal.reason);
  assert.deepEqual((await undo(tx.id,201,'FINANCE',reversal)).value,reversed);
  await undo(tx.id,409);
  await undo(reversed.id,409);
  await balances(['1150.00','0.00','50.00','-200.00']);
  const manual = (await post(card,input('-20'),201)).value;
  const race = await Promise.all([1,2].map(() => undo(manual.id)));
  assert.deepEqual(race.map(r => r.status).sort(),[201,409]);
  await balances(['1150.00','0.00','50.00','-200.00']);
  console.log('FIN04 PASS: permissions, transfers, atomic rejection, card credit, reversals and race');
} finally {
  await db.$disconnect();
}
