// Real HTTP and PostgreSQL; run in isolated QA with Swagger and four QA role passwords.
// The two additional API instances exercise concurrent startup catch-up on fixture dates.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { PrismaClient } from '@prisma/client';

const url = new URL(process.env.DATABASE_URL);
assert.equal(url.pathname, '/ioter_taller_qa');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
const db = new PrismaClient();
const port = Number(process.env.PORT ?? 3311);
const root = 'maintenance-contracts';
const tokens = {};
const children = [];
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
const prefix = 'FIN16 ' + randomUUID().slice(0, 8);
const getDate = d => d.toISOString().slice(0, 10);

async function request(route, body, expected = body ? 201 : 200, role = 'FINANCE', targetPort = port) {
  const headers = { 'Content-Type': 'application/json' };
  if (role) headers.Authorization = 'Bearer ' + tokens[role];
  const res = await fetch('http://127.0.0.1:' + targetPort + '/api/v1/' + route, {
    method: body ? 'POST' : 'GET', headers, body: JSON.stringify(body),
  });
  const value = await res.json();
  assert.equal(res.status, expected, role + ' ' + route + ': ' + JSON.stringify(value));
  return value;
}
async function ready(p) {
  for (let n = 0; n < 100; n++) {
    const res = await fetch('http://127.0.0.1:' + p + '/api/v1/health/ready').catch(() => null);
    if (res?.ok) return;
    await delay(200);
  }
  throw Error('QA API did not start on port ' + p);
}
function start(p) {
  children.push(spawn(process.execPath, ['dist/main.js'], {
    env: { ...process.env, PORT: String(p) }, stdio: ['ignore', 'ignore', 'inherit'],
  }));
}

try {
  const [target] = await db.$queryRaw`SELECT current_database() AS name, current_setting('server_version_num') AS version`;
  assert.equal(target.name, 'ioter_taller_qa');
  assert.equal(target.version.slice(0, 2), '16');
  const spec = await (await fetch('http://127.0.0.1:' + port + '/api/docs-json')).json();
  for (const [route, verbs] of [['', ['get','post']], ['/{id}/periods', ['get']], ['/{id}/stop', ['post']]])
    for (const verb of verbs) assert.ok(spec.paths['/api/v1/' + root + route]?.[verb]);

  for (const role of ['ADMIN','FINANCE','SUPERVISOR','VIEWER']) {
    const password = process.env['QA_' + role + '_PASSWORD'];
    assert.ok(password);
    const res = await fetch('http://127.0.0.1:' + port + '/api/v1/auth/login', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({email:role.toLowerCase()+'@ioter.mx',password}),
    });
    assert.equal(res.status,201);
    tokens[role] = (await res.json()).token;
    assert.ok(await db.session.findUnique({where:{tokenHash:createHash('sha256').update(tokens[role]).digest('hex')}}));
  }

  const customer = await request('customers', { name: prefix }, 201, 'ADMIN');
  const input = { name: prefix, description: 'Revision preventiva',
    customerId: customer.id, clientRequestId: randomUUID(), startsOn: day,
    intervalMonths: 1, saleAmount: '5000', saleTax: '800' };
  const moneyBefore = await db.treasuryOperation.count();
  const paymentBefore = await db.payment.count();
  const contractsBefore = await db.maintenanceContract.count();
  for (const role of [null,'SUPERVISOR','VIEWER']) {
    const status = role ? 403 : 401;
    await request(root, input, status, role);
    await request(root, undefined, status, role);
    await request(root+'/'+randomUUID()+'/periods', undefined, status, role);
    await request(root+'/'+randomUUID()+'/stop', {reason:'QA'}, status, role);
  }
  for (const changes of [{name:' '}, {startsOn:'2000-01-01'}, {startsOn:'2099-02-30'},
    {intervalMonths:4}, {saleAmount:'-1'}, {saleAmount:'999999999999.99',saleTax:'1'},
    {saleTax:800}, {status:'ACTIVE'}]) {
    await request(root, {...input,...changes}, 400);
  }
  assert.equal(await db.maintenanceContract.count(), contractsBefore);

  const [a,b] = await Promise.all([request(root,input),request(root,input)]);
  assert.equal(a.id,b.id);
  assert.equal(a.saleAmount,'5000.00');
  assert.equal((await request(root,{...input,saleAmount:'5000.00'})).id,a.id);
  await request(root,{...input,saleTax:'801'},409);
  await request(root,input,409,'ADMIN');
  const periods = id => request(root+'/'+id+'/periods?limit=100');
  const first = await periods(a.id);
  assert.equal(first.total,1);
  const pid = first.items[0].projectId;
  const project = await request('projects/'+pid);
  assert.equal(project.status,'DRAFT');
  assert.equal(project.saleTotal,'5800.00');
  assert.equal(project.collected,'0.00');
  assert.equal(project.folio,first.items[0].folio);
  const event = await db.projectStatusEvent.findFirstOrThrow({where:{projectId:pid}});
  assert.equal(event.toStatus,'DRAFT');
  assert.equal(event.actorId,a.createdBy);
  for (const role of ['SUPERVISOR','VIEWER']) {
    const operational = await request('projects/'+pid,undefined,200,role);
    assert.ok(!('saleAmount' in operational));
  }
  assert.equal((await request('receivables?customerId='+customer.id)).outstanding,'0.00');
  assert.equal((await request('dashboard/finance?customerId='+customer.id)).projectCount,0);

  // Prepare only our own future contract fixture for restart catch-up; no clock mocks.
  const future = '2099-01-31';
  const make = (extra={}) => request(root,{...input,clientRequestId:randomUUID(),startsOn:future,...extra});
  const calendar = await make();
  const stopped = await make({name: prefix+' detenido',intervalMonths:3});
  const archivedCustomer = await request('customers',{name:prefix+' archivado'},201,'ADMIN');
  const blocked = await make({customerId:archivedCustomer.id});
  await request('customers/'+archivedCustomer.id+'/archive',{},200,'ADMIN');
  await request(root,{...input,clientRequestId:randomUUID(),customerId:archivedCustomer.id},409);
  await request(root+'/'+stopped.id+'/stop',{reason:' '},400);
  assert.equal((await request(root+'/'+stopped.id+'/stop',{reason:'Fin de contrato'},201,'ADMIN')).nextOn,null);
  await request(root+'/'+stopped.id+'/stop',{reason:'QA'},409);
  assert.equal((await periods(calendar.id)).total,0);
  assert.equal((await periods(stopped.id)).total,0);
  const past = new Date(String(Number(day.slice(0,4))-1)+'-01-31');
  for (const id of [calendar.id, stopped.id, blocked.id])
    await db.maintenanceContract.update({where:{id},data:{startsOn:past,nextOn:past}});

  // Both NestJS processes use the same real database, with separate scanners.
  start(port+1); start(port+2);
  await Promise.all([ready(port+1),ready(port+2)]);
  for (let n=0;n<100;n++){
    const row=await db.maintenanceContract.findUniqueOrThrow({where:{id:calendar.id}});
    if (getDate(row.nextOn)>day) break;
    await delay(200);
  }
  const row=await db.maintenanceContract.findUniqueOrThrow({where:{id:calendar.id}});
  assert.ok(getDate(row.nextOn)>day, 'calendar should catch up to the next future date');
  const generated=(await periods(calendar.id)).items.reverse();
  assert.ok(generated.length>=3);
  const year=past.getUTCFullYear();
  const expected=[];
  for(let month=0;;month++){
    const last=new Date(Date.UTC(year,month+1,0)).getUTCDate();
    const scheduled=getDate(new Date(Date.UTC(year,month,Math.min(31,last))));
    if(scheduled>day) break;
    expected.push(scheduled);
  }
  assert.deepEqual(generated.map(x=>x.scheduledOn),expected);
  assert.equal(new Set(generated.map(x=>x.projectId)).size,expected.length);
  assert.equal(new Set(generated.map(x=>x.folio)).size,expected.length);
  assert.ok(generated.every(x=>x.status==='DRAFT'));
  assert.equal((await periods(stopped.id)).total,0);
  assert.equal((await periods(blocked.id)).total,0);
  assert.equal(getDate((await db.maintenanceContract.findUniqueOrThrow({where:{id:blocked.id}})).nextOn),getDate(past));

  assert.equal(await db.treasuryOperation.count(),moneyBefore);
  assert.equal(await db.payment.count(),paymentBefore);
  assert.equal((await request('receivables?customerId='+customer.id)).outstanding,'0.00');
  assert.equal((await request('dashboard/finance?customerId='+customer.id)).projectCount,0);
  // Normal project activation, pricing and cancellation remain under existing rules.
  const template=await request('templates',{name:prefix,stages:[{name:'Revision',weight:1,position:1}]},201,'ADMIN');
  await request('projects/'+pid+'/transition',{status:'ACTIVE'},409,'ADMIN');
  await request('projects/'+pid+'/items',{name:'Servicio',templateId:template.id},201,'ADMIN');
  await request('projects/'+pid+'/transition',{status:'ACTIVE'},200,'ADMIN');
  assert.equal((await request('receivables?customerId='+customer.id)).outstanding,'5800.00');
  await request('projects/'+pid+'/transition',{status:'CANCELLED',reason:'QA'},200,'ADMIN');
  assert.equal((await periods(a.id)).items[0].status,'CANCELLED');
  assert.equal((await request('receivables?customerId='+customer.id)).outstanding,'0.00');
  await request(root+'/'+calendar.id+'/stop',{reason:'QA'});
  await request(root+'/'+a.id+'/stop',{reason:'QA'});
  await request(root+'/'+blocked.id+'/stop',{reason:'QA'});
  console.log('FIN16 PASS permissions, idempotency, DRAFT, audit, concurrent restart catch-up, month-end, stop, archived customer, portfolio, activation/cancellation; periods generated: '+generated.length);
} finally {
  for (const child of children) child.kill('SIGTERM');
  await db.$disconnect();
}
