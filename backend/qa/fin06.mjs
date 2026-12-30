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
  const res = await fetch(base + (suffix.startsWith('/api/') ? suffix : path + suffix), { method, headers, body: JSON.stringify(body) });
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
  const day = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Merida'}).format(new Date());
  const cut = (await db.treasuryCutover.findUniqueOrThrow({where:{id:1}})).startsOn;
  const call = async (url, body, status = 201, role = 'FINANCE') =>
    (await request(role,body ? 'POST':'GET','/api/v1/' + url,body,status)).value;
  const customer = await call('customers',{name:'FIN06 ' + prefix},201,'ADMIN');
  const template = await call('templates',{name:prefix,stages:[{name:'QA',weight:1,position:1}]},201,'ADMIN');
  const project = await call('projects',{customerId:customer.id,name:prefix,saleAmount:'100000',saleTax:'16000'},201,'ADMIN');
  const root = 'projects/' + project.id;
  await call(root+'/items',{name:prefix,templateId:template.id},201,'ADMIN');
  await call(root+'/transition',{status:'ACTIVE'},200,'ADMIN');
  const account = async (type,limit) => {
    const {value} = await request('ADMIN','POST','',data(type,type,limit),201);
    await request('ADMIN','POST','/'+value.id+'/opening',{
      clientRequestId:randomUUID(),reason:'QA',amount:type==='CARD'?'0':'20000',occurredOn:cut.toISOString().slice(0,10),
    },201);
    return value.id;
  };
  const bank = await account('BANK');
  const card = await account('CARD','30000');
  const cash = await account('CASH');
  const category = await call('expense-categories',{name:prefix},201,'ADMIN');
  const supplier = await call('suppliers',{name:prefix});
  const date = cut.toISOString().slice(0,10);
  const expense = await call(root+'/expenses',{categoryId:category.id,supplierId:supplier.id,
    clientRequestId:randomUUID(),description:'QA FIN06',netAmount:'45000',taxAmount:'5000',incurredOn:date});
  const body = {expenseId:expense.id,dueDate:date};
  const obligation = await call('payables',body);
  assert.equal(obligation.status,'PENDING');
  assert.equal(obligation.overdue,date < day);
  await call('payables',body,409);
  const pathId = 'payables/'+obligation.id;
  const payments = pathId+'/payments';
  const entry = (accountId,amount) => ({clientRequestId:randomUUID(),accountId,amount,occurredOn:day,reason:'Pago QA'});
  const first = entry(bank,'15000');
  for (const role of ['SUPERVISOR','VIEWER',null]) {
    const denied = role ? 403 : 401;
    await call('payables',undefined,denied,role);
    await call(pathId,undefined,denied,role);
    await call('payables',body,denied,role);
    await call(payments,first,denied,role);
  }
  const get = () => call(pathId,undefined,200);
  const balance = async id => (await call('treasury/accounts/'+id+'/movements',undefined,200)).balance;
  const source = () => db.expense.findUniqueOrThrow({where:{id:expense.id}});
  await call(payments,entry(bank,'20001'),409);
  assert.equal((await get()).paid,'0.00');
  await call(payments,first);
  const partial = await call(payments,first);
  assert.equal(partial.outstanding,'35000.00');
  assert.equal(partial.status,'PARTIAL');
  assert.equal(partial.applications.length,1);
  assert.equal(await balance(bank),'5000.00');
  await call(payments,{...first,amount:'1'},409);
  await call('expenses/'+expense.id+'/mark-paid',{paidOn:day},409);
  await call('expenses/'+expense.id+'/void',{reason:'QA'},409);
  await call(payments,entry(cash,'10000'));
  assert.equal((await source()).paidOn,null);
  await call(payments,entry(card,'25000.01'),409);
  const race = await Promise.all([1,2].map(()=>request('FINANCE','POST','/api/v1/'+payments,entry(card,'25000'))));
  assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
  const paid = await get();
  assert.equal(paid.status,'PAID');
  assert.equal(paid.overdue,false);
  assert.equal(paid.outstanding,'0.00');
  assert.equal((await source()).paidOn.toISOString().slice(0,10),day);
  assert.equal(await balance(card),'-25000.00');
  assert.equal(await balance(cash),'10000.00');
  const app = paid.applications.find(a=>a.accountId===card);
  const undo = payments+'/'+app.id+'/reverse';
  const reason = {clientRequestId:randomUUID(),reason:'Corrección QA',occurredOn:day};
  await call('treasury/operations/'+app.operationId+'/reverse',reason,409);
  await call(undo,{...reason,reason:' '},400);
  for (const role of ['SUPERVISOR','VIEWER',null]) await call(undo,reason,role?403:401,role);
  const result = await call(undo,reason);
  await call(undo,reason);
  await call(undo,{...reason,clientRequestId:randomUUID()},409);
  assert.equal(result.outstanding,'25000.00');
  assert.equal(result.status,'PARTIAL');
  assert.equal(await balance(card),'0.00');
  assert.equal((await source()).paidOn,null);
  assert.equal((await call(root+'/financial-summary',undefined,200)).directCost,'45000.00');
  assert.ok((await call('payables',undefined,200)).total>=1);
  console.log('FIN06 PASS: roles, aging, mixed payments, rollback, race, settlement, reversal and cost');
} finally {
  await db.$disconnect();
}
