import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {PrismaClient} from '@prisma/client';
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.pathname,'/ioter_taller_qa');assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
const db=new PrismaClient();
const base='http://127.0.0.1:'+Number(process.env.PORT??3311);
const tokens={},prefix='F17-'+randomUUID().slice(0,8);
const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Merida'}).format(new Date());
const period=day.slice(0,7), previous=new Date(period+'-01T00:00:00Z');previous.setUTCMonth(previous.getUTCMonth()-1);
const prev=previous.toISOString().slice(0,10),priorPeriod=prev.slice(0,7);
const root='administrative-vat';
async function call(route,body,expected=body?201:200,role='FINANCE',method=body?'POST':'GET'){
 const headers={'Content-Type':'application/json'};if(role)headers.Authorization='Bearer '+tokens[role];
 const res=await fetch(base+'/api/v1/'+route,{method,headers,body:JSON.stringify(body)});
 const value=await res.json();assert.equal(res.status,expected,role+' '+method+' '+route+' '+JSON.stringify(value));return value;
}
try{
 const [target]=await db.$queryRaw`SELECT current_database() AS name,current_setting('server_version_num') AS version`;
 assert.equal(target.name,'ioter_taller_qa');assert.equal(target.version.slice(0,2),'16');
 const spec=await(await fetch(base+'/api/docs-json')).json();
 for(const [p,v]of [['','get'],['/sales/{id}/reconcile','post'],['/purchases/{kind}/{id}/classifications','post'],['/adjustments','post'],['/settlements','post'],['/settlements/{id}/reverse','post'],['/settlements/{id}/link','post']])
  assert.ok(spec.paths['/api/v1/'+root+p]?.[v]);
 for(const role of ['ADMIN','FINANCE','SUPERVISOR','VIEWER']){
  const password=process.env['QA_'+role+'_PASSWORD'];assert.ok(password);
  const res=await fetch(base+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:role.toLowerCase()+'@ioter.mx',password})});
  assert.equal(res.status,201);tokens[role]=(await res.json()).token;
  assert.ok(await db.session.findUnique({where:{tokenHash:createHash('sha256').update(tokens[role]).digest('hex')}}));
 }
 const report=(p=period,filter='')=>call(root+'?period='+p+filter,undefined,200);
 const cut=(await db.treasuryCutover.findUnique({where:{id:1}}))?.startsOn.toISOString().slice(0,10)??prev;
 assert.ok(cut<=prev);
 const account=async(type,creditLimit)=>{
  const a=await call('treasury/accounts',{type,code:prefix+'-'+type,name:prefix,creditLimit},201,'ADMIN');
  await call('treasury/accounts/'+a.id+'/opening',{clientRequestId:randomUUID(),amount:type==='CARD'?'0':'100000',occurredOn:cut,reason:'QA'},201,'ADMIN');return a.id;
 };
 const bank=await account('BANK'),card=await account('CARD','100000');
 const c=await call('customers',{name:prefix},201,'ADMIN');
 const t=await call('templates',{name:prefix,stages:[{name:'QA',weight:1,position:1}]},201,'ADMIN');
 const p=await call('projects',{customerId:c.id,name:prefix,saleAmount:'100000',saleTax:'16000'},201,'ADMIN');
 const project='projects/'+p.id,filter='&projectId='+p.id;
 await call(project+'/items',{name:prefix,templateId:t.id},201,'ADMIN');
 await call(project+'/transition',{status:'ACTIVE'},200,'ADMIN');
 const paid=(amount,paidOn)=>({clientRequestId:randomUUID(),amount,paidOn,method:'TRANSFER',treasuryAccountId:bank});
 const before=await report();
 const first=paid('58000',prev);
 const a=await call(project+'/payments',first);
 await call(project+'/payments',first,200);
 assert.equal((await report(priorPeriod,filter)).vatCollected,'8000.00');
 assert.equal((await db.vatSaleAllocation.findUniqueOrThrow({where:{paymentId:a.id}})).vatAmount.toFixed(2),'8000.00');
 await call(project+'/financial',{saleTax:'7999'},409,'ADMIN','PATCH');
 await call(project+'/financial',{saleAmount:'110000',saleTax:'16000'},200,'ADMIN','PATCH');
 assert.equal((await report(priorPeriod,filter)).vatCollected,'8000.00');
 const b=await call(project+'/payments',paid('68000',day));
 assert.equal((await report(period,filter)).vatCollected,'8000.00');
 await call('payments/'+a.id+'/void',{reason:'QA correction'},200);
 assert.equal((await report(period,filter)).vatCollected,'0.00');
 assert.equal((await report(priorPeriod,filter)).vatCollected,'8000.00');
 // Fixture-only: a legacy payment without allocation, not a production backfill.
 await db.vatSaleAllocation.delete({where:{paymentId:b.id}});
 assert.equal((await report(period,filter)).unallocatedReceipts,'68000.00');
 await call(project+'/payments',paid('1',day),409);
 const historical={vatAmount:'8000',reason:'Revisión histórica QA',reference:'QA-HISTORY'};
 await call(root+'/sales/'+b.id+'/reconcile',historical,403,'FINANCE');
 await call(root+'/sales/'+b.id+'/reconcile',historical,201,'ADMIN');
 assert.equal((await report(period,filter)).unallocatedReceipts,'0.00');
 const category=await call('expense-categories',{name:prefix},201,'ADMIN');
 const supplier=await call('suppliers',{name:prefix});
 const expense=await call(project+'/expenses',{categoryId:category.id,supplierId:supplier.id,clientRequestId:randomUUID(),
  description:prefix,netAmount:'20000',taxAmount:'3200',incurredOn:prev,dueDate:day});
 const pay='payables/'+expense.payableId+'/payments';
 const payment=(amount,accountId=bank,occurredOn=day)=>({clientRequestId:randomUUID(),accountId,amount,occurredOn,reason:'QA'});
 const e=await call(pay,payment('11600',bank,prev));
 assert.equal((await report(priorPeriod,filter)).unclassifiedPurchases,'11600.00');
 const classify=root+'/purchases/PROJECT/'+expense.id+'/classifications';
 const input={revision:0,vatAmount:'3200',nonRecoverableVat:'0',validated:false,reason:'IVA clasificado',reference:'QA'};
 await call(classify,input);
 assert.equal((await report(priorPeriod,filter)).potentialRecoverable,'1600.00');
 assert.equal((await report(priorPeriod,filter)).validatedRecoverable,'0.00');
 await call(classify,{...input,revision:1,validated:true});
 await call(classify,input,409);
 assert.equal((await report(priorPeriod,filter)).validatedRecoverable,'1600.00');
 const second=payment('11600',card);
 const [x,y]=await Promise.all([call(pay,second),call(pay,second)]);assert.equal(x.outstanding,y.outstanding);
 assert.equal((await report(period,filter)).validatedRecoverable,'1600.00');
 const cardApp=x.applications.find(a=>a.accountId===card);
 await call('treasury/transfers',{clientRequestId:randomUUID(),sourceId:bank,destinationId:card,amount:'11600',occurredOn:day,reason:'QA card'});
 assert.equal((await report(period,filter)).validatedRecoverable,'1600.00');
 await call(pay+'/'+cardApp.id+'/reverse',{clientRequestId:randomUUID(),reason:'QA reverse',occurredOn:day});
 assert.equal((await report(period,filter)).validatedRecoverable,'0.00');
 // Cross-month reversal matches the original allocated cents.
 const oldApp=e.applications[0];
 await call(pay+'/'+oldApp.id+'/reverse',{clientRequestId:randomUUID(),reason:'QA reverse previous',occurredOn:day});
 assert.equal((await report(period,filter)).validatedRecoverable,'-1600.00');
 assert.equal((await report(priorPeriod,filter)).validatedRecoverable,'1600.00');
 const gen=await call('general-expenses',{categoryId:category.id,supplierId:supplier.id,clientRequestId:randomUUID(),
  description:prefix,netAmount:'5000',taxAmount:'800',nonRecoverableTax:'200',incurredOn:day,paidOn:day,treasuryAccountId:bank});
 await call(root+'/purchases/GENERAL/'+gen.id+'/classifications',{revision:0,vatAmount:'800',nonRecoverableVat:'200',validated:true,reason:'QA',reference:'QA-G'});
 const gr=await report(period,'&supplierId='+supplier.id);
 assert.equal(gr.nonRecoverableVat,'200.00');assert.equal(gr.validatedRecoverable,'-1000.00');
 assert.equal((await call('general-expenses/'+gen.id,undefined,200)).operatingCost,'5200.00');
 const adjustment={clientRequestId:randomUUID(),period,kind:'IVA_WITHHELD',amount:'-100',reason:'QA manual',reference:prefix};
 const settlement={clientRequestId:randomUUID(),accountId:bank,amount:'1000',occurredOn:day,period,reference:prefix,reason:'QA IVA pago'};
 for(const role of [null,'VIEWER','SUPERVISOR']){
  const status=role?403:401;
  await call(root+'?period='+period,undefined,status,role);
  await call(classify,input,status,role);
  await call(root+'/adjustments',adjustment,status,role);
  await call(root+'/settlements',settlement,status,role);
 }
 await call(root+'/adjustments',adjustment,403,'FINANCE');
 const adjusted=await call(root+'/adjustments',adjustment,201,'ADMIN');
 assert.equal((await call(root+'/adjustments',adjustment,201,'ADMIN')).id,adjusted.id);
 const movementBefore=await db.treasuryOperation.count();
 const settled=await call(root+'/settlements',settlement);
 assert.equal((await call(root+'/settlements',settlement)).id,settled.id);
 assert.equal(await db.treasuryOperation.count(),movementBefore+1);
 assert.equal((await report()).satPaid, (Number(before.satPaid)+1000).toFixed(2));
 await call('treasury/operations/'+settled.id+'/reverse',{clientRequestId:randomUUID(),occurredOn:day,reason:'QA'},409);
 await call(root+'/settlements/'+settled.id+'/reverse',{clientRequestId:randomUUID(),occurredOn:day,reason:'QA'});
 assert.equal((await report()).satPaid,before.satPaid);
 const manual=await call('treasury/accounts/'+bank+'/movements',{clientRequestId:randomUUID(),occurredOn:day,amount:'-25',reason:'IVA histórico'});
 const count=await db.treasuryOperation.count();
 const link={period,reference:prefix+'-linked',reason:'QA'};
 const linked=await Promise.all([call(root+'/settlements/'+manual.id+'/link',link,201,'ADMIN'),call(root+'/settlements/'+manual.id+'/link',link,201,'ADMIN')]);assert.equal(linked[0].id,linked[1].id);
 assert.equal(await db.treasuryOperation.count(),count);
 assert.equal((await report()).satPaid,(Number(before.satPaid)+25).toFixed(2));
 // Exact cents on final settlement after multiple small components.
 const tiny=await call('projects',{customerId:c.id,name:prefix+' cents',saleAmount:'0.07',saleTax:'0.03'},201,'ADMIN');
 const tinyRoot='projects/'+tiny.id;
 await call(tinyRoot+'/items',{name:'QA cents',templateId:t.id},201,'ADMIN');
 await call(tinyRoot+'/transition',{status:'ACTIVE'},200,'ADMIN');
 for(const amount of ['0.01','0.01','0.01','0.07'])await call(tinyRoot+'/payments',paid(amount,day));
 const tinySales=await report(period,'&projectId='+tiny.id);
 assert.equal(tinySales.vatCollected,'0.03');assert.equal(tinySales.collectedBase,'0.07');
 const tinyCost=await call(tinyRoot+'/expenses',{categoryId:category.id,clientRequestId:randomUUID(),description:'Cents',netAmount:'0.07',taxAmount:'0.03',nonRecoverableTax:'0.01',incurredOn:day,dueDate:day});
 await call(root+'/purchases/PROJECT/'+tinyCost.id+'/classifications',{revision:0,vatAmount:'0.03',nonRecoverableVat:'0.01',validated:true,reason:'QA',reference:'QA cents'});
 for(const amount of ['0.01','0.01','0.01','0.07'])await call('payables/'+tinyCost.payableId+'/payments',payment(amount));
 const tinyFinal=await report(period,'&projectId='+tiny.id);
 assert.equal(tinyFinal.vatPaid,'0.03');assert.equal(tinyFinal.nonRecoverableVat,'0.01');assert.equal(tinyFinal.validatedRecoverable,'0.02');assert.equal(tinyFinal.reserve,'0.01');
 console.log('FIN17 PASS sale snapshots, prior-month reversal, history, price guard, classification revisions, partials and cards, expense cost, permissions, adjustments, settlements and linking');
}finally{await db.$disconnect()}
