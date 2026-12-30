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
  const bank = data('BANK', '-01');
  const accounts = [];
  for (const body of [bank, data('CASH','-02'), data('CARD','-03','5000'), data('CREDIT_LINE','-04','10000.25'), data('BANK','-05')]) {
    const { value } = await request('ADMIN', 'POST', '', body, 201);
    assert.equal(value.currency, 'MXN');
    assert.ok(!('balance' in value));
    accounts.push(value);
  }
  const card = accounts[2];
  assert.equal(card.creditLimit, '5000.00');
  const id = '/' + card.id;
  const update = { name: 'QA actualizada', creditLimit: '7000.50' };
  const reason = { reason: 'Fin de prueba' };
  for (const role of [null, 'VIEWER', 'SUPERVISOR', 'FINANCE']) {
    const denied = role ? 403 : 401;
    for (const route of ['', id]) await request(role,'GET',route,undefined,role === 'FINANCE' ? 200 : denied);
    await request(role,'POST','',data('BANK','-DENIED'),denied);
    await request(role,'PATCH',id,update,denied);
    await request(role,'POST',id + '/archive',reason,denied);
  }
  const list = (await request('ADMIN','GET','?limit=2&page=1&archived=false',undefined,200)).value;
  assert.equal(list.items.length, 2);
  assert.ok(list.total >= 5);
  await request('ADMIN','GET','?archived=bad',undefined,400);
  await request('ADMIN','GET','/' + randomUUID(),undefined,404);
  await request('ADMIN','POST','',{ ...bank, code: ' ' + bank.code.toLowerCase() + ' ' },409);
  for (const body of [data('CARD','-X'), data('CASH','-X','1'), data('OTHER','-X'),
    ...['0','-1','1.001',null,100].map(v => data('CARD','-X',v))]) {
    await request('ADMIN','POST','',body,400);
  }
  for (const body of [{}, { name:'  ' }, { creditLimit:null }, { type:'BANK' }, { currency:'USD' }, { code:'NEW' }, { balance:'1' }]) {
    await request('ADMIN','PATCH',id,body,400);
  }
  await request('ADMIN','PATCH','/' + accounts[0].id,{ creditLimit:'1' },400);
  await request('ADMIN','POST',id + '/archive',{ reason:' ' },400);
  assert.equal((await request('ADMIN','PATCH',id,update,200)).value.creditLimit, update.creditLimit);
  await request('ADMIN','POST',id + '/archive',reason,200);
  assert.ok((await request('ADMIN','GET',id,undefined,200)).value.archivedAt);
  await request('ADMIN','PATCH',id,update,409);
  await request('ADMIN','POST',id + '/archive',reason,409);
  await request('ADMIN','POST','',data('CARD','-03','5000'),409);
  const archived = (await request('FINANCE','GET','?archived=true&limit=100',undefined,200)).value;
  assert.ok(archived.items.every(item => item.archivedAt !== null));
  if (archived.total <= 100) assert.ok(archived.items.some(item => item.id === card.id));
  const events = await db.treasuryAccountEvent.findMany({ where:{ accountId:card.id }, include:{ actor:{ select:{role:true} } }, orderBy:{createdAt:'asc'} });
  assert.deepEqual(events.map(e => e.action), ['CREATE','UPDATE','ARCHIVE']);
  assert.ok(events.every(e => e.actor.role === 'ADMIN'));
  assert.equal(events[1].beforeJson.creditLimit, '5000.00');
  assert.equal(events[1].afterJson.creditLimit, update.creditLimit);
  assert.equal(events[2].reason, reason.reason);
  assert.equal(await db.treasuryAccount.count({where:{code:{startsWith:prefix}}}), 5);
  const race = await Promise.all([1,2].map(() => request('ADMIN','POST','',data('BANK','-RACE'))));
  assert.deepEqual(race.map(r => r.status).sort(), [201,409]);
  console.log('FIN02 PASS: Swagger, roles, catalog, validation, audit and concurrent duplicate');
} finally {
  await db.$disconnect();
}
