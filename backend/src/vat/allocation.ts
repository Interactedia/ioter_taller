import { Prisma } from '@prisma/client';
import { AppException } from '../common/errors';

type Tx = Prisma.TransactionClient;
const zero = () => new Prisma.Decimal(0);

// Allocate against remaining components, taking the exact residual on settlement.
export function portion(amount: Prisma.Decimal, gross: Prisma.Decimal, component: Prisma.Decimal) {
  if (gross.lt(amount) || amount.lt(0) || component.lt(0) || component.gt(gross))
    throw AppException.conflict('VAT_COMPONENT_INVALID', 'Revisa los componentes del saldo antes de registrar.');
  if (amount.eq(gross)) return component;
  return Prisma.Decimal.min(component, amount, Prisma.Decimal.max(
    amount.minus(gross.minus(component)), amount.mul(component).div(gross).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
  ));
}

export async function saleComponents(tx: Tx, projectId: string) {
  const payments = await tx.payment.findMany({ where: { projectId, voidedAt: null },
    select: { amount: true, vatAllocation: { select: { vatAmount: true } } } });
  let gross = zero(), vat = zero(), unknown = zero();
  for (const p of payments) {
    gross = gross.plus(p.amount);
    if (p.vatAllocation) vat = vat.plus(p.vatAllocation.vatAmount);
    else unknown = unknown.plus(p.amount);
  }
  return { gross, vat, net: gross.minus(vat).minus(unknown), unknown };
}

export async function newSaleVat(tx: Tx, projectId: string, amount: Prisma.Decimal, sale: Prisma.Decimal, tax: Prisma.Decimal) {
  const p = await saleComponents(tx, projectId);
  if (!p.unknown.isZero()) throw AppException.conflict('VAT_HISTORY_UNALLOCATED', 'Concilia los cobros previos sin IVA asignado.');
  return portion(amount, sale.plus(tax).minus(p.gross), tax.minus(p.vat));
}

export async function purchaseClassification(tx: Tx, source: { expenseId?: string | null; generalExpenseId?: string | null }) {
  return tx.vatPurchaseClassification.findFirst({ where: source.expenseId
    ? { expenseId: source.expenseId } : { generalExpenseId: source.generalExpenseId! }, orderBy: { revision: 'desc' } });
}

// Called under the same project/general-source lock as payment application.
export async function allocateNewPurchase(tx: Tx, payableId: string, applicationId: string) {
  const payable = await tx.payable.findUniqueOrThrow({ where: { id: payableId }, include: {
    expense: true, generalExpense: true, applications: { include: { operation: { include: { reversal: true } } } },
  } });
  const c = await purchaseClassification(tx, payable);
  if (!c) return;
  const source = payable.expense ?? payable.generalExpense!;
  const current = payable.applications.find(a => a.id === applicationId)!;
  const prior = payable.applications.filter(a => a.id !== applicationId && !a.operation.reversal);
  const allocations = await tx.vatPurchaseAllocation.findMany({ where: { classificationId: c.id, applicationId: { in: prior.map(a=>a.id) } } });
  if (allocations.length !== prior.length) throw AppException.conflict('VAT_ALLOCATION_MISSING', 'Revisa clasificación de IVA.');
  let remainingGross = source.netAmount.plus(source.taxAmount).minus(prior.reduce((s,a)=>s.plus(a.amount),zero()));
  let remainingVat = c.vatAmount.minus(allocations.reduce((s,a)=>s.plus(a.vatAmount),zero()));
  let remainingNon = c.nonRecoverableVat.minus(allocations.reduce((s,a)=>s.plus(a.nonRecoverableVat),zero()));
  const vatAmount = portion(current.amount, remainingGross, remainingVat);
  const nonRecoverableVat = portion(vatAmount, remainingVat, remainingNon);
  await tx.vatPurchaseAllocation.create({ data: { classificationId:c.id, applicationId, vatAmount, nonRecoverableVat } });
}
