import { Prisma } from '@prisma/client';
import { vatEvents } from '../vat/vat.service';
import { following, due } from '../payables/recurrences.service';
import { schedule } from '../treasury-accounts/financing.service';

type Tx = Prisma.TransactionClient;
const D = Prisma.Decimal;
export const day = (date: Date) => date.toISOString().slice(0, 10);
export const addDays = (date: string, n: number) => day(new Date(Date.parse(date) + n * 86400000));

export async function treasury(tx: Tx) {
  const accounts = await tx.treasuryAccount.findMany({
    select: { id: true, type: true, creditLimit: true, archivedAt: true, opening: { select: { id: true } } },
  });
  const sums = await tx.treasuryMovement.groupBy({ by: ['accountId'], _sum: { amount: true } });
  const balances = new Map(sums.map((s) => [s.accountId, s._sum.amount]));
  const missing = accounts.filter((a) => !a.opening && !a.archivedAt).map((a) => a.id);
  const assets = accounts.filter((a) => a.opening && (a.type === 'CASH' || a.type === 'BANK'));
  const cash = assets.reduce((total, a) => total.plus(balances.get(a.id) ?? 0), new D(0));
  const balanceOf=(type:string)=>assets.filter(a=>a.type===type).reduce((v,a)=>v.plus(balances.get(a.id)??0),new D(0)).toFixed(2);
  const debts = accounts
    .filter((a) => a.opening && ['CARD', 'CREDIT_LINE'].includes(a.type))
    .map((a) => {
      const position = balances.get(a.id) ?? new D(0),
        used = D.max(0, position.negated());
      return {
        accountId: a.id,
        type: a.type,
        used: used.toFixed(2),
        inCredit: D.max(0, position).toFixed(2),
        limit: a.creditLimit?.toFixed(2) ?? null,
        available: a.creditLimit ? D.max(0, a.creditLimit.minus(used)).toFixed(2) : null,
      };
    });
  const entries = await tx.financingEntry.findMany({
    where: {
      OR: [
        { kind: { in: ['STATEMENT', 'PRINCIPAL'] } },
        { kind: 'MSI', application: { operation: { reversal: null } } },
      ],
    },
    include: { financing: { select: { accountId: true } } },
    orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
  });
  const candidates = entries.map((e) => ({
    accountId: e.financing.accountId,
    entryId: e.id,
    kind: e.kind,
    minimum: e.minimum?.toFixed(2) ?? null,
    installments: schedule(e),
  }));
  return { bank:balanceOf('BANK'),cashOnHand:balanceOf('CASH'), missing, opening: assets.length ? cash.toFixed(2) : null, debts, candidates };
}

type Row = { kind: string; id: string; date: string | null; amount: Prisma.Decimal | null };
export async function pending(tx: Tx, end: string) {
  const rows = await tx.$queryRaw<Row[]>`
    WITH collected AS (
      SELECT project_id,sum(amount) amount FROM payments WHERE voided_at IS NULL GROUP BY project_id
    ), terms AS (
      SELECT DISTINCT ON (project_id) project_id,due_date FROM collection_terms ORDER BY project_id,revision DESC
    ), paid AS (
      SELECT a.payable_id,sum(a.amount) amount FROM payment_applications a
      WHERE NOT EXISTS (SELECT 1 FROM treasury_operations r WHERE r.reversal_of_id=a.operation_id)
      GROUP BY a.payable_id
    ), wages AS (
      SELECT o.payroll_id,sum(m.amount) delta FROM treasury_operations o
      JOIN treasury_movements m ON m.operation_id=o.id WHERE o.payroll_id IS NOT NULL GROUP BY o.payroll_id
    ), flows AS (
      SELECT 'RECEIVABLE' kind,p.id,t.due_date AS date,p.sale_amount+p.sale_tax-coalesce(c.amount,0) amount
      FROM projects p LEFT JOIN terms t ON t.project_id=p.id LEFT JOIN collected c ON c.project_id=p.id
      WHERE p.status IN ('ACTIVE','ON_HOLD','DELIVERED')
      UNION ALL
      SELECT 'PAYABLE',p.id,p.due_date,coalesce(e.net_amount+e.tax_amount,g.net_amount+g.tax_amount)-coalesce(a.amount,0)
      FROM payables p LEFT JOIN expenses e ON e.id=p.expense_id LEFT JOIN general_expenses g ON g.id=p.general_expense_id
      LEFT JOIN paid a ON a.payable_id=p.id WHERE e.voided_at IS NULL AND g.voided_at IS NULL
      UNION ALL
      SELECT 'UNSCHEDULED_EXPENSE',e.id,NULL,e.net_amount+e.tax_amount FROM expenses e
      WHERE e.voided_at IS NULL AND e.paid_on IS NULL AND NOT EXISTS (SELECT 1 FROM payables p WHERE p.expense_id=e.id)
      UNION ALL
      SELECT 'PAYROLL',p.id,p.due_date,p.amount+coalesce(w.delta,0)
      FROM payroll p LEFT JOIN wages w ON w.payroll_id=p.id WHERE p.voided_at IS NULL
    ) SELECT kind,id,date::text,amount FROM flows WHERE amount>0 ORDER BY kind,id`;
  const recurring = await tx.recurringExpense.findMany({
    where: { OR: [{ stoppedAt: null }, { occurrences: { some: { generalExpenseId: null } } }] },
    include: { occurrences: { where: { generalExpenseId: null }, select: { scheduledOn: true } } },
    orderBy: { id: 'asc' },
  });
  for (const r of recurring) {
    const dates = new Set(r.occurrences.map((o) => day(o.scheduledOn)));
    if (!r.stoppedAt) {
      for (let next = r.nextOn; day(next) <= end; next = following({ ...r, nextOn: next }))
        dates.add(day(next));
    }
    for (const scheduled of dates)
      rows.push({
        kind: 'RECURRENCE',
        id: r.id + '/' + scheduled,
        date: due(new Date(scheduled), r.dueDays),
        amount: r.netAmount?.plus(r.taxAmount ?? 0) ?? null,
      });
  }
  return rows;
}

// Aggregate the same signed events as FIN17 once across all months.
export async function vatPeriods(tx: Tx, cut: Date, today: string) {
  const start = new Date(day(cut).slice(0, 7) + '-01'),
    end = new Date(addDays(today, 1));
  return tx.$queryRaw<{ period: string; pending: string; needsReview: boolean }[]>`
    ${vatEvents(start, end)}, monthly AS (
      SELECT date_trunc('month',occurred_on)::date period,
        sum(CASE WHEN kind='SALE' THEN sign*vat WHEN validated THEN -sign*(vat-nonrecoverable) ELSE 0 END) estimate,
        bool_or(vat IS NULL OR NOT validated OR
          (posted_at AT TIME ZONE 'America/Merida')::date >= date_trunc('month',occurred_on)+interval '1 month' OR
          (reviewed_at AT TIME ZONE 'America/Merida')::date >= date_trunc('month',occurred_on)+interval '1 month') review
      FROM selected GROUP BY 1
    ), adjustments AS (
      SELECT period,sum(amount) amount FROM vat_adjustments GROUP BY period
    ), settled AS (
      SELECT s.period,sum(-m.amount) amount FROM vat_settlements s JOIN treasury_movements m ON m.operation_id=s.operation_id
      WHERE NOT EXISTS (SELECT 1 FROM treasury_operations r WHERE r.reversal_of_id=s.operation_id) GROUP BY s.period
    )
    SELECT to_char(d.period,'YYYY-MM') period,
      round(greatest(0,coalesce(v.estimate,0)+coalesce(a.amount,0)-coalesce(s.amount,0)),2)::text pending,
      coalesce(v.review,false) AS "needsReview"
    FROM generate_series(${day(start)}::date,${today}::date,interval '1 month') d(period)
    LEFT JOIN monthly v USING(period) LEFT JOIN adjustments a USING(period) LEFT JOIN settled s USING(period)
    ORDER BY d.period`;
}
