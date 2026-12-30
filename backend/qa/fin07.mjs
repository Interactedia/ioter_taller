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
  const customer = await call('customers',{name:'FIN07 ' + prefix},201,'ADMIN');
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
  const pathExpenses = root+'/expenses';
  const expense = () => ({categoryId:category.id,supplierId:supplier.id,clientRequestId:randomUUID(),
    description:'FIN07 '+prefix,netAmount:'5000',taxAmount:'800',incurredOn:day});
  const balance = async id => (await call('treasury/accounts/'+id+'/movements',undefined,200)).balance;
  async function check(count,paid,pending,cost) {
    const result = await call(pathExpenses,undefined,200);
    const financial = await call(root+'/financial-summary',undefined,200);
    assert.equal(result.total,count);
    assert.equal(result.totals.totalPaid,paid);
    assert.equal(result.totals.totalPending,pending);
    assert.equal(result.totals.directCost,cost);
    assert.equal(financial.directCost,cost);
  }
  const partial = {...expense(),dueDate:day,paidOn:day,treasuryAccountId:bank,initialPayment:'2000'};
  await call(pathExpenses,partial,403,'SUPERVISOR');
  await call(pathExpenses,partial,403,'VIEWER');
  await call(pathExpenses,{...expense(),paidOn:day},400);
  await call(pathExpenses,{...partial,initialPayment:'5801'},400);
  await call(pathExpenses,{...partial,dueDate:undefined},400);
  await call(pathExpenses,{...expense(),netAmount:'30000',paidOn:day,treasuryAccountId:bank},409);
  await check(0,'0.00','0.00','0.00');
  const pair = await Promise.all([1,2].map(()=>request('FINANCE','POST','/api/v1/'+pathExpenses,partial)));
  assert.deepEqual(pair.map(r=>r.status).sort(),[200,201]);
  const row = pair[0].value;
  assert.equal(row.paymentStatus,'PARTIAL');
  assert.equal(row.outstanding,'3800.00');
  assert.equal((await call('payables/'+row.payableId,undefined,200)).outstanding,'3800.00');
  await check(1,'2000.00','3800.00','5000.00');
  assert.equal(await balance(bank),'18000.00');
  await call(pathExpenses,{...partial,initialPayment:'3000'},409);
  const settle = {paidOn:day,treasuryAccountId:cash,clientRequestId:randomUUID()};
  const settleUrl = 'expenses/'+row.id+'/mark-paid';
  for (let i=0;i<2;i++) assert.equal((await call(settleUrl,settle,200)).paymentStatus,'PAID');
  assert.equal(await balance(cash),'16200.00');
  await check(1,'5800.00','0.00','5000.00');
  const payable = await call('payables/'+row.payableId,undefined,200);
  const app = payable.applications.find(a=>a.accountId===cash);
  await call('payables/'+row.payableId+'/payments/'+app.id+'/reverse',
    {reason:'Corrección',occurredOn:day,clientRequestId:randomUUID()});
  await check(1,'2000.00','3800.00','5000.00');
  assert.equal(await balance(cash),'20000.00');
  const full = await call(pathExpenses,{...expense(),paidOn:day,treasuryAccountId:card});
  assert.equal(full.paymentStatus,'PAID');
  assert.equal(await balance(card),'-5800.00');
  const credit = await call(pathExpenses,{...expense(),dueDate:day});
  assert.equal(credit.paymentStatus,'PENDING');
  assert.ok(credit.payableId);
  await check(3,'7800.00','9600.00','15000.00');
  const own = await call(pathExpenses,expense(),201,'SUPERVISOR');
  assert.equal(own.paymentStatus,'PENDING');
  await call('expenses/'+own.id+'/mark-paid',settle,403,'SUPERVISOR');
  console.log('FIN07 PASS: project, liabilities, account balances, replay, rollback, permissions and reversal');
} finally {
  await db.$disconnect();
}
