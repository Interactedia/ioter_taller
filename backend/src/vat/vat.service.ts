import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { AppException } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';
import { checkPosition } from '../treasury-accounts/movements.service';
import { ReverseInput } from '../treasury-accounts/operations.dto';
import { portion, purchaseClassification, saleComponents } from './allocation';
import { AdjustmentInput, ClassifyPurchase, LinkSettlement, SaleHistory, SettlementInput, VatQuery } from './vat.dto';

type Tx = Prisma.TransactionClient;
const D = (v:string|number|Prisma.Decimal) => new Prisma.Decimal(v);
const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Merida'}).format(new Date());
const day = (d:Date) => d.toISOString().slice(0,10);
const hash = (v:unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const money = (d:Prisma.Decimal|null|undefined) => (d??D(0)).toFixed(2);
function periodDate(period:string) {
  if (period>today().slice(0,7)) throw AppException.badRequest('VAT_FUTURE_PERIOD','Periodo futuro.');
  return new Date(period+'-01T00:00:00Z');
}
const conflict = () => AppException.conflict('IDEMPOTENCY_KEY_CONFLICT','Solicitud diferente.');
const sourceWhere=(kind:string,id:string)=>kind==='PROJECT'?{expenseId:id}:{generalExpenseId:id};

@Injectable()
export class VatService {
  constructor(private readonly db:PrismaService){}

  async reconcile(id:string, input:SaleHistory, actorId:string){
    return this.db.$transaction(async tx=>{
      const p=await tx.payment.findUnique({where:{id},select:{projectId:true}});
      if(!p) throw AppException.notFound();
      await tx.$queryRaw`SELECT id FROM projects WHERE id=${p.projectId}::uuid FOR UPDATE`;
      const payment=await tx.payment.findUniqueOrThrow({where:{id},include:{vatAllocation:true,project:true}});
      const vatAmount=D(input.vatAmount);
      const reason=input.reason+' | '+input.reference;
      if(reason.length>500) throw AppException.badRequest('VAT_EVIDENCE_LENGTH','Motivo y referencia combinados exceden 500 caracteres.');
      if(payment.vatAllocation){
        const a=payment.vatAllocation;
        if(a.vatAmount.eq(vatAmount)&&a.actorId===actorId&&a.reason===reason) return {paymentId:id,vatAmount:money(vatAmount)};
        throw AppException.conflict('VAT_ALREADY_ASSIGNED','El cobro ya tiene asignación.');
      }
      if(vatAmount.gt(payment.amount)) throw AppException.badRequest('VAT_AMOUNT_INVALID','IVA mayor al cobro.');
      if(!payment.voidedAt){
        const a=await saleComponents(tx,p.projectId);
        if (a.vat.plus(vatAmount).gt(payment.project.saleTax)||a.net.plus(payment.amount.minus(vatAmount)).gt(payment.project.saleAmount))
          throw AppException.conflict('VAT_COMPONENT_INVALID','La evidencia no coincide con los componentes contratados.');
      }
      await tx.vatSaleAllocation.create({data:{paymentId:id,vatAmount,actorId,reason}});
      return {paymentId:id,vatAmount:money(vatAmount)};
    });
  }

  async classify(kind:string,id:string,input:ClassifyPurchase,actorId:string){
    return this.db.$transaction(async tx=>{
      if(kind==='PROJECT'){
        const expense=await tx.expense.findUnique({where:{id},select:{projectId:true}});
        if(!expense) throw AppException.notFound();
        await tx.$queryRaw`SELECT id FROM projects WHERE id=${expense.projectId}::uuid FOR UPDATE`;
      }else await tx.$queryRaw`SELECT id FROM general_expenses WHERE id=${id}::uuid FOR UPDATE`;
      const source=kind==='PROJECT'?await tx.expense.findUnique({where:{id}}):await tx.generalExpense.findUnique({where:{id}});
      if(!source)throw AppException.notFound();
      const where=sourceWhere(kind,id);
      const prior=await purchaseClassification(tx,where);
      const vatAmount=D(input.vatAmount),nonRecoverableVat=D(input.nonRecoverableVat);
      if((prior?.revision??0)!==input.revision) throw AppException.conflict('VAT_REVISION_CHANGED','Actualiza la clasificación.');
      if(vatAmount.gt(source.taxAmount)||nonRecoverableVat.gt(vatAmount)||nonRecoverableVat.gt(source.nonRecoverableTax)||
        vatAmount.minus(nonRecoverableVat).gt(source.taxAmount.minus(source.nonRecoverableTax)))
        throw AppException.badRequest('VAT_CLASSIFICATION_INVALID','Los componentes exceden los impuestos del gasto.');
      const c=await tx.vatPurchaseClassification.create({data:{...where,revision:input.revision+1,vatAmount,nonRecoverableVat,
        validated:input.validated,reason:input.reason,reference:input.reference,actorId}});
      // Rebuild only the new revision, retaining prior revisions and allocations.
      const payable=await tx.payable.findFirst({where,include:{applications:{include:{operation:{include:{reversal:true}}}}}});
      if(payable){
        const events=payable.applications.flatMap(a=>[
          {a,reverse:false,created:a.operation.createdAt},
          ...(a.operation.reversal?[{a,reverse:true,created:a.operation.reversal.createdAt}]:[]),
        ]).sort((a,b)=>a.created.getTime()-b.created.getTime()||Number(a.reverse)-Number(b.reverse)||a.a.id.localeCompare(b.a.id));
        let gross=source.netAmount.plus(source.taxAmount),vat=vatAmount,non=nonRecoverableVat;
        const assigned=new Map<string,{vatAmount:Prisma.Decimal,nonRecoverableVat:Prisma.Decimal}>();
        for(const event of events){
          const {a,reverse}=event;
          if(reverse){
            const alloc=assigned.get(a.id);
            if(!alloc) throw AppException.conflict('VAT_HISTORY_ORDER','Revisa la secuencia histórica del abono.');
            gross=gross.plus(a.amount);vat=vat.plus(alloc.vatAmount);non=non.plus(alloc.nonRecoverableVat);
          }else{
            const v=portion(a.amount,gross,vat),n=portion(v,vat,non);
            gross=gross.minus(a.amount);vat=vat.minus(v);non=non.minus(n);
            assigned.set(a.id,{vatAmount:v,nonRecoverableVat:n});
          }
        }
        if(assigned.size)await tx.vatPurchaseAllocation.createMany({data:[...assigned].map(([applicationId,a])=>({classificationId:c.id,applicationId,...a}))});
      }
      return {id:c.id,revision:c.revision,vatAmount:money(c.vatAmount),nonRecoverableVat:money(c.nonRecoverableVat),validated:c.validated};
    });
  }
  async classifications(kind:string,id:string){
    return {items: (await this.db.vatPurchaseClassification.findMany({where:sourceWhere(kind,id),orderBy:{revision:'desc'}})).map(c=>({
      id:c.id,revision:c.revision,vatAmount:money(c.vatAmount),nonRecoverableVat:money(c.nonRecoverableVat),validated:c.validated,
      reason:c.reason,reference:c.reference,actorId:c.actorId,createdAt:c.createdAt}))};
  }

  async adjust(input:AdjustmentInput,actorId:string){
    const period=periodDate(input.period),amount=D(input.amount);
    if(amount.isZero())throw AppException.badRequest('VAT_ADJUSTMENT_ZERO','Importe distinto de cero.');
    const requestHash=hash([actorId,input.period,input.kind,money(amount),input.reason,input.reference]);
    const replay=async()=>{const a=await this.db.vatAdjustment.findUnique({where:{clientRequestId:input.clientRequestId}});
      if(a&&a.requestHash!==requestHash)throw conflict();return a;};
    let a=await replay();
    if(!a)try{a=await this.db.vatAdjustment.create({data:{period,amount,actorId,clientRequestId:input.clientRequestId,
      requestHash,kind:input.kind,reason:input.reason,reference:input.reference}});}
    catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002')a=await replay();else throw e;}
    return {id:a!.id,amount:money(a!.amount)};
  }

  async settle(input:SettlementInput|ReverseInput,actorId:string,reverseId?:string){
    const s=reverseId?undefined:input as SettlementInput;
    const occurredOn=new Date(input.occurredOn);
    if(input.occurredOn>today()||s&&(!D(s.amount).gt(0)||s.period>input.occurredOn.slice(0,7)))throw AppException.badRequest('VAT_SETTLEMENT_INVALID','Importe o fecha inválidos.');
    const requestHash='v1:'+hash(['VAT',actorId,reverseId,s?.period,s?.accountId,s?money(D(s.amount)):null,s?.reference,input.occurredOn,input.reason]);
    const replay=async(tx:Tx)=>{const row=await tx.treasuryOperation.findUnique({where:{clientRequestId:input.clientRequestId}});
      if(row&&row.requestHash!==requestHash)throw conflict();return row?{id:row.id}:null;};
    try{return await this.db.$transaction(async tx=>{
      const prior=await replay(tx);if(prior)return prior;
      const original=reverseId?await tx.vatSettlement.findUnique({where:{operationId:reverseId},include:{operation:{include:{movements:true,reversal:true}}}}):null;
      if(reverseId&&!original)throw AppException.notFound();
      if(original&&(original.operation.reversal||occurredOn<original.operation.occurredOn))throw AppException.conflict('VAT_REVERSAL_INVALID','Pago no reversible.');
      const accountId=original?original.operation.movements[0].accountId:s!.accountId;
      await tx.$queryRaw`SELECT id FROM treasury_accounts WHERE id=${accountId}::uuid FOR UPDATE`;
      const again=await replay(tx);if(again)return again;
      if(reverseId&&await tx.treasuryOperation.findUnique({where:{reversalOfId:reverseId}}))throw AppException.conflict('VAT_REVERSAL_INVALID','Pago ya revertido.');
      const account=await tx.treasuryAccount.findUnique({where:{id:accountId},include:{opening:true}});
      if(!account||!['BANK','CASH'].includes(account.type)||account.archivedAt||!account.opening||occurredOn<account.opening.occurredOn)
        throw AppException.conflict('VAT_ACCOUNT_INVALID','Usa banco o caja con apertura vigente.');
      const delta=original?original.operation.movements[0].amount.negated():D(s!.amount).negated();
      await checkPosition(tx,account,input.occurredOn,delta);
      const op=await tx.treasuryOperation.create({data:{clientRequestId:input.clientRequestId,requestHash,actorId,reason:input.reason,
        occurredOn,reversalOfId:reverseId,movements:{create:{accountId,amount:delta}},
        vatSettlement:s?{create:{period:periodDate(s.period),reference:s.reference}}:undefined}});
      return {id:op.id};
    });}catch(e){
      if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002'){const prior=await replay(this.db);if(prior)return prior;throw AppException.conflict('VAT_SETTLEMENT_CONFLICT','Pago o reversión duplicados.');}
      throw e;
    }
  }

  async linkSettlement(id:string,input:LinkSettlement,actorId:string){
    return this.db.$transaction(async tx=>{
      const op=await tx.treasuryOperation.findUnique({where:{id},include:{movements:{include:{account:true}},
        application:true,payment:true,shareholderEntry:true,vatSettlement:true,reversal:true}});
      if(!op)throw AppException.notFound();
      if(op.vatSettlement){
        const existing=op.vatSettlement;
        if(day(existing.period).slice(0,7)===input.period&&existing.reference===input.reference&&existing.linkedBy===actorId&&existing.linkReason===input.reason)
          return {id};
        throw AppException.conflict('VAT_ALREADY_LINKED','Operación ya vinculada.');
      }
      if(op.openingAccountId||op.reversalOfId||op.reversal||op.payrollId||op.application||op.payment||op.shareholderEntry||
        op.movements.length!==1||!op.movements[0].amount.lt(0)||!['BANK','CASH'].includes(op.movements[0].account.type)||
        input.period>day(op.occurredOn).slice(0,7))throw AppException.conflict('VAT_LINK_INVALID','No es un pago manual elegible.');
      await tx.$queryRaw`SELECT id FROM treasury_accounts WHERE id=${op.movements[0].accountId}::uuid FOR UPDATE`;
      if(await tx.treasuryOperation.findUnique({where:{reversalOfId:id}}))throw AppException.conflict('VAT_LINK_INVALID','Operación revertida.');
      const linked=await tx.vatSettlement.findUnique({where:{operationId:id}});
      if(linked){
        if(day(linked.period).slice(0,7)===input.period&&linked.reference===input.reference&&linked.linkedBy===actorId&&linked.linkReason===input.reason)return {id};
        throw AppException.conflict('VAT_ALREADY_LINKED','Operación ya vinculada.');
      }
      if(await tx.vatSettlement.findUnique({where:{period_reference:{period:periodDate(input.period),reference:input.reference}}}))
        throw AppException.conflict('VAT_SETTLEMENT_CONFLICT','Referencia ya utilizada.');
      await tx.vatSettlement.create({data:{operationId:id,period:periodDate(input.period),reference:input.reference,linkedBy:actorId,linkReason:input.reason}});
      return {id};
    }).catch(e=>{
      if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002')
        throw AppException.conflict('VAT_SETTLEMENT_CONFLICT','Referencia ya utilizada.');
      throw e;
    });
  }

  async report(query:VatQuery){
    return this.db.$transaction(tx=>vatReport(tx,query),{isolationLevel:'RepeatableRead'});
  }
}

export async function vatReport(tx:Tx,query:VatQuery){
    const start=periodDate(query.period),end=new Date(start);end.setUTCMonth(end.getUTCMonth()+1);
    const page=query.page??1,limit=query.limit??25;
    const filtered=Boolean(query.projectId||query.supplierId);
    const cte=vatEvents(start,end,query);
    type Totals={collected:Prisma.Decimal,base:Prisma.Decimal,paid:Prisma.Decimal,nonrecoverable:Prisma.Decimal,potential:Prisma.Decimal,
      validated:Prisma.Decimal,unknownSales:Prisma.Decimal,unknownPurchases:Prisma.Decimal,unknownTax:Prisma.Decimal,reviewCount:number,lateCount:number,total:number};

      const [t]=await tx.$queryRaw<Totals[]>`${cte} SELECT
        COALESCE(sum(sign*vat) FILTER(WHERE kind='SALE'),0) AS collected,
        COALESCE(sum(sign*(gross-vat)) FILTER(WHERE kind='SALE'),0) AS base,
        COALESCE(sum(sign*vat) FILTER(WHERE kind<>'SALE'),0) AS paid,
        COALESCE(sum(sign*nonrecoverable) FILTER(WHERE kind<>'SALE'),0) AS nonrecoverable,
        COALESCE(sum(sign*(vat-nonrecoverable)) FILTER(WHERE kind<>'SALE'),0) AS potential,
        COALESCE(sum(sign*(vat-nonrecoverable)) FILTER(WHERE kind<>'SALE' AND validated),0) AS validated,
        COALESCE(sum(sign*gross) FILTER(WHERE kind='SALE' AND vat IS NULL),0) AS "unknownSales",
        COALESCE(sum(sign*gross) FILTER(WHERE kind<>'SALE' AND vat IS NULL),0) AS "unknownPurchases",
        COALESCE(sum(sign*unclassified_tax) FILTER(WHERE kind<>'SALE'),0) AS "unknownTax",
        count(*) FILTER(WHERE vat IS NULL OR NOT validated)::int AS "reviewCount",
        count(*) FILTER(WHERE (posted_at AT TIME ZONE 'America/Merida')::date>=${day(end)}::date OR
          (reviewed_at AT TIME ZONE 'America/Merida')::date>=${day(end)}::date)::int AS "lateCount",
        count(*)::int AS total FROM selected`;
      const items=await tx.$queryRaw`${cte} SELECT kind,source_id AS "sourceId",project_id AS "projectId",supplier_id AS "supplierId",
        event_id AS "eventId",occurred_on::text AS "occurredOn",posted_at AS "postedAt",reviewed_at AS "reviewedAt",reviewed_by AS "reviewedBy",review_reason AS "reviewReason",review_reference AS "reviewReference",sign,
        (sign*gross)::numeric(24,2)::text gross,(sign*vat)::numeric(24,2)::text vat,
        (sign*nonrecoverable)::numeric(24,2)::text AS "nonRecoverableVat",validated,revision,
        (sign*unclassified_tax)::numeric(24,2)::text AS "unclassifiedTax"
        FROM selected ORDER BY occurred_on,event_id,sign LIMIT ${limit} OFFSET ${(page-1)*limit}`;
      const adjustmentRows=filtered?[]:await tx.vatAdjustment.findMany({where:{period:start},orderBy:{createdAt:'asc'}});
      const adjustment=adjustmentRows.reduce((sum,a)=>sum.plus(a.amount),D(0));
      const settlements=filtered?[]:await tx.vatSettlement.findMany({where:{period:start},include:{operation:{include:{movements:true,reversal:true}}}});
      const settled=settlements.reduce((sum,s)=>sum.plus(s.operation.reversal?0:s.operation.movements[0].amount.negated()),D(0));
      const estimate=t.collected.minus(t.validated).plus(adjustment);
      const reserve=Prisma.Decimal.max(0,estimate);
      const [portfolio]=await tx.$queryRaw<{contracted:Prisma.Decimal,pending:Prisma.Decimal,unknown:number}[]>`
        WITH active AS (
          SELECT p.id,p.sale_tax,COALESCE(sum(a.vat_amount),0) AS collected,
            count(pay.id) FILTER(WHERE a.payment_id IS NULL) AS unknown
          FROM projects p LEFT JOIN payments pay ON pay.project_id=p.id AND pay.voided_at IS NULL
          LEFT JOIN vat_sale_allocations a ON a.payment_id=pay.id
          WHERE p.status IN ('ACTIVE','ON_HOLD','DELIVERED') ${query.projectId?Prisma.sql`AND p.id=${query.projectId}::uuid`:Prisma.empty}
          GROUP BY p.id,p.sale_tax
        ) SELECT COALESCE(sum(sale_tax),0) contracted,COALESCE(sum(sale_tax-collected),0) pending,
          count(*) FILTER(WHERE unknown>0)::int unknown FROM active`;
      return {period:query.period,asOf:new Date(),page,limit,total:t.total,items,filtered,
        vatCollected:money(t.collected),collectedBase:money(t.base),vatPaid:money(t.paid),nonRecoverableVat:money(t.nonrecoverable),
        potentialRecoverable:money(t.potential),validatedRecoverable:money(t.validated),unallocatedReceipts:money(t.unknownSales),
        unclassifiedPurchases:money(t.unknownPurchases),estimatedUnclassifiedTax:money(t.unknownTax),reviewCount:t.reviewCount,lateCount:t.lateCount,
        currentContractedVat:query.supplierId?null:money(portfolio.contracted),
        currentPendingVat:query.supplierId||portfolio.unknown?null:money(portfolio.pending),
        currentPortfolioUnallocatedProjects:query.supplierId?null:portfolio.unknown,
        adjustments:adjustmentRows.map(a=>({id:a.id,kind:a.kind,amount:money(a.amount),reason:a.reason,reference:a.reference,actorId:a.actorId,createdAt:a.createdAt})),
        adjustmentTotal:money(adjustment),estimate:money(estimate),reserve:money(reserve),estimatedExcess:money(Prisma.Decimal.max(0,estimate.negated())),
        satPaid:money(settled),administrativePending:filtered?null:money(Prisma.Decimal.max(0,reserve.minus(settled))),
        settlements:settlements.map(s=>({id:s.operationId,reference:s.reference,amount:money(s.operation.movements[0].amount.negated()),occurredOn:day(s.operation.occurredOn),
          actorId:s.operation.actorId,reason:s.operation.reason,reversalId:s.operation.reversal?.id??null,reversedOn:s.operation.reversal?day(s.operation.reversal.occurredOn):null,
          linkedBy:s.linkedBy,linkReason:s.linkReason,linkedAt:s.linkedAt})),needsReview:t.reviewCount>0||t.lateCount>0||portfolio.unknown>0};
}

export function vatEvents(start:Date,end:Date,query:Pick<VatQuery,'projectId'|'supplierId'>={}){
    // One event per original/reversal; purchase classification is the latest audited revision.
    // Purchase and sale sources are deliberately disjoint from treasury-only movements.
    return Prisma.sql`
    WITH sources AS (
      SELECT 'PROJECT'::text AS kind,e.id,e.project_id,e.supplier_id,e.net_amount,e.tax_amount,e.paid_on,e.voided_at,coalesce(e.paid_recorded_at,e.created_at) AS created_at,
        p.id AS payable_id FROM expenses e LEFT JOIN payables p ON p.expense_id=e.id
      UNION ALL
      SELECT 'GENERAL',e.id,NULL::uuid,e.supplier_id,e.net_amount,e.tax_amount,NULL::date,e.voided_at,e.created_at,
        p.id FROM general_expenses e LEFT JOIN payables p ON p.general_expense_id=e.id
    ), classified AS (
      SELECT s.*, c.id AS classification_id,c.vat_amount,c.non_recoverable_vat,c.validated,c.revision,c.created_at AS classified_at,c.actor_id AS classified_by,c.reason AS class_reason,c.reference AS class_reference
      FROM sources s LEFT JOIN LATERAL (
        SELECT * FROM vat_purchase_classifications
        WHERE expense_id=s.id AND s.kind='PROJECT' OR general_expense_id=s.id AND s.kind='GENERAL'
        ORDER BY revision DESC LIMIT 1
      ) c ON true
    ), sales AS (
      SELECT 'SALE'::text AS kind,p.id AS source_id,p.project_id,NULL::uuid AS supplier_id,p.id AS event_id,
        p.paid_on AS occurred_on,p.created_at AS posted_at,a.created_at AS reviewed_at,1 AS sign,p.amount AS gross,
        a.vat_amount AS vat,0::numeric AS nonrecoverable,TRUE AS validated,NULL::int AS revision,0::numeric AS unclassified_tax,a.actor_id AS reviewed_by,a.reason AS review_reason,NULL::text AS review_reference
      FROM payments p LEFT JOIN vat_sale_allocations a ON a.payment_id=p.id
      UNION ALL
      SELECT 'SALE',p.id,p.project_id,NULL::uuid,COALESCE(r.id,p.id),
        COALESCE(r.occurred_on,(p.voided_at AT TIME ZONE 'America/Merida')::date),COALESCE(r.created_at,p.voided_at),a.created_at,
        -1,p.amount,a.vat_amount,0::numeric,TRUE,NULL::int,0::numeric,a.actor_id,a.reason,NULL::text
      FROM payments p LEFT JOIN vat_sale_allocations a ON a.payment_id=p.id
      LEFT JOIN treasury_operations r ON r.reversal_of_id=p.treasury_operation_id WHERE p.voided_at IS NOT NULL
    ), purchase_base AS (
      SELECT c.kind,c.id AS source_id,c.project_id,c.supplier_id,a.id AS event_id,o.occurred_on,o.created_at AS posted_at,
        c.classified_at AS reviewed_at,1 AS sign,a.amount AS gross,v.vat_amount AS vat,v.non_recoverable_vat AS nonrecoverable,
        coalesce(c.validated,false) AS validated,c.revision,
        CASE WHEN c.classification_id IS NULL THEN round(a.amount*c.tax_amount/(c.net_amount+c.tax_amount),2) ELSE 0 END AS unclassified_tax,c.classified_by,c.class_reason,c.class_reference
      FROM classified c JOIN payment_applications a ON a.payable_id=c.payable_id
      JOIN treasury_operations o ON o.id=a.operation_id
      LEFT JOIN vat_purchase_allocations v ON v.classification_id=c.classification_id AND v.application_id=a.id
      UNION ALL
      SELECT c.kind,c.id,c.project_id,c.supplier_id,r.id,r.occurred_on,r.created_at,c.classified_at,-1,a.amount,
        v.vat_amount,v.non_recoverable_vat,coalesce(c.validated,false),c.revision,
        CASE WHEN c.classification_id IS NULL THEN round(a.amount*c.tax_amount/(c.net_amount+c.tax_amount),2) ELSE 0 END,c.classified_by,c.class_reason,c.class_reference
      FROM classified c JOIN payment_applications a ON a.payable_id=c.payable_id
      JOIN treasury_operations r ON r.reversal_of_id=a.operation_id
      LEFT JOIN vat_purchase_allocations v ON v.classification_id=c.classification_id AND v.application_id=a.id
      UNION ALL
      SELECT 'LEGACY_PROJECT',c.id,c.project_id,c.supplier_id,c.id,c.paid_on,c.created_at,c.classified_at,1,
        c.net_amount+c.tax_amount,c.vat_amount,c.non_recoverable_vat,coalesce(c.validated,false),c.revision,
        CASE WHEN c.classification_id IS NULL THEN c.tax_amount ELSE 0 END,c.classified_by,c.class_reason,c.class_reference
      FROM classified c WHERE c.payable_id IS NULL AND c.paid_on IS NOT NULL
      UNION ALL
      SELECT 'LEGACY_PROJECT',c.id,c.project_id,c.supplier_id,c.id,(c.voided_at AT TIME ZONE 'America/Merida')::date,c.voided_at,
        c.classified_at,-1,c.net_amount+c.tax_amount,c.vat_amount,c.non_recoverable_vat,coalesce(c.validated,false),c.revision,
        CASE WHEN c.classification_id IS NULL THEN c.tax_amount ELSE 0 END,c.classified_by,c.class_reason,c.class_reference
      FROM classified c WHERE c.payable_id IS NULL AND c.paid_on IS NOT NULL AND c.voided_at IS NOT NULL
    ), events AS (
      SELECT * FROM sales UNION ALL SELECT * FROM purchase_base
    ), selected AS (
      SELECT * FROM events WHERE occurred_on>=${day(start)}::date AND occurred_on<${day(end)}::date
      ${query.projectId?Prisma.sql`AND project_id=${query.projectId}::uuid`:Prisma.empty}
      ${query.supplierId?Prisma.sql`AND supplier_id=${query.supplierId}::uuid`:Prisma.empty}
    )`;
}
