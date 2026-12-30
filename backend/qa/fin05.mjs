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
  const customer = await call('customers',{name:'FIN05 ' + prefix},201,'ADMIN');
  const template = await call('templates',{name:prefix,stages:[{name:'QA',weight:1,position:1}]},201,'ADMIN');
  const project = await call('projects',{customerId:customer.id,name:prefix,saleAmount:'100000',saleTax:'16000'},201,'ADMIN');
  const root = 'projects/' + project.id;
  await call(root+'/items',{name:prefix,templateId:template.id},201,'ADMIN');
  await call(root+'/transition',{status:'ACTIVE'},200,'ADMIN');
  const account = async (type,limit) => {
    const {value} = await request('ADMIN','POST','',data(type,type,limit),201);
    await request('ADMIN','POST','/'+value.id+'/opening',{
      clientRequestId:randomUUID(),reason:'QA',amount:'0',occurredOn:cut.toISOString().slice(0,10),
    },201);
    return value.id;
  };
  const bank = await account('BANK');
  const card = await account('CARD','10000');
  const cash = await account('CASH');
  const payments = root+'/payments';
  const movements = 'treasury/accounts/'+bank+'/movements';
  const payload = {clientRequestId:randomUUID(),amount:'58000',paidOn:day,method:'TRANSFER',treasuryAccountId:bank};
  const check = async (collected, receivable, balance) => {
    const summary = await call(root+'/financial-summary',undefined,200);
    assert.equal(summary.collected,collected);
    assert.equal(summary.receivable,receivable);
    assert.equal((await call(movements,undefined,200)).balance,balance);
  };
  for (const role of ['SUPERVISOR','VIEWER']) await call(payments,payload,403,role);
  await call(payments,{...payload,treasuryAccountId:undefined},400);
  await call(payments,{...payload,treasuryAccountId:card},409);
  await call(payments,{...payload,paidOn:'2000-01-01'},409);
  await check('0.00','116000.00','0.00');
  const portfolio='receivables?customerId='+customer.id;
  const report=async(extra='')=>call(portfolio+extra,undefined,200);
  const term='receivables/'+project.id+'/terms';
  const terms=(revision,dueDate)=>({revision,dueDate,reason:'QA FIN15'});
  for(const role of [null,'VIEWER','SUPERVISOR']){
    await call(portfolio,undefined,role?403:401,role);
    await call(term,terms(0,day),role?403:401,role);
  }
  assert.equal((await report()).undated,'116000.00');
  await call(term,terms(0,day),201,'ADMIN');
  assert.equal((await report()).overdue,'0.00');
  await call(term,terms(0,null),409);
  const ago=n=>new Date(Date.parse(day)-86400000*n).toISOString().slice(0,10);
  let revision=1;
  for(const [n,bucket] of [[1,'D1_30'],[30,'D1_30'],[31,'D31_60'],[60,'D31_60'],[61,'D61_90'],[90,'D61_90'],[91,'D91_PLUS']]){
    await call(term,terms(revision++,ago(n)));
    const row=await report('&bucket='+bucket);
    assert.equal(row.items[0].daysOverdue,n);
    assert.equal(row.overdue,'116000.00');
  }
  const pair = await Promise.all([1,2].map(() => request('FINANCE','POST','/api/v1/'+payments,payload)));
  assert.deepEqual(pair.map(p=>p.status).sort(),[200,201]);
  const payment = pair[0].value;
  assert.equal(payment.id,pair[1].value.id);
  assert.ok(payment.treasuryOperationId);
  await call(payments,{...payload,treasuryAccountId:cash},409);
  await call(payments,{...payload,amount:'58000.01',clientRequestId:randomUUID()},409);
  await check('58000.00','58000.00','58000.00');
  const reverse = 'treasury/operations/'+payment.treasuryOperationId+'/reverse';
  await call(reverse,{clientRequestId:randomUUID(),reason:'QA',occurredOn:day},409);
  assert.equal((await report()).outstanding,'58000.00');
  const cancel = 'payments/'+payment.id+'/void';
  const adjust = amount => call(movements,{amount,clientRequestId:randomUUID(),reason:'QA',occurredOn:day});
  await adjust('-1');
  await call(cancel,{reason:'Sin fondos'},409);
  await check('58000.00','58000.00','57999.00');
  await adjust('1');
  const race = await Promise.all([1,2].map(()=>request('FINANCE','POST','/api/v1/'+cancel,{reason:'Corrección QA'})));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  await call(payments,payload,200);
  await check('0.00','116000.00','0.00');
  assert.equal(await db.treasuryOperation.count({where:{reversalOfId:payment.treasuryOperationId}}),1);
  assert.equal((await report()).overdue,'116000.00');
  await call(term,terms(revision++,null));
  assert.equal((await report()).undated,'116000.00');
  await call(payments,{...payload,clientRequestId:randomUUID(),amount:'116000'});
  assert.equal((await report()).total,0);
  await call(term,terms(revision,day),409);
  console.log('FIN15 PASS aging, permissions, stale revision, partial payment, void and settlement');
  console.log('FIN05 PASS: account, project summary, atomic rollback, idempotency and void race');
} finally {
  await db.$disconnect();
}

