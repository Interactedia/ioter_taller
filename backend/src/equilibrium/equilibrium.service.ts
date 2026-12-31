import { Injectable } from '@nestjs/common';
import { Prisma, CostRule } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AppException as Err } from '../common/errors';
import { ledger, summarize, move } from '../results/results.service';
import type { Report, Plan, Rule } from './equilibrium.module';

const D = Prisma.Decimal.clone({ precision: 40 }),
  zero = new D(0);
const money = (x: Prisma.Decimal) => x.toFixed(2);
const civil = (d: Date) => d.toISOString().slice(0, 7);
const invalid = () => Err.badRequest('INVALID_COST_RULE', 'Origen, periodo o desglose incompatible.');
function indicators(s: Prisma.Decimal, c: Prisma.Decimal, f: Prisma.Decimal, target: string) {
  if (s.lte(0) || c.lte(0))
    return {
      reason: s.lte(0) ? 'NO_SALES' : 'NONPOSITIVE_CONTRIBUTION',
      breakEven: null,
      targetSales: null,
      ratePercent: s.gt(0) ? c.mul(100).div(s).toFixed(4) : null,
    };
  const required = (amount: Prisma.Decimal) => amount.mul(s).div(c).toDecimalPlaces(2, D.ROUND_CEIL);
  const threshold = required(f);
  return {
    reason: null,
    breakEven: money(threshold),
    targetSales: money(required(f.plus(target))),
    ratePercent: c.mul(100).div(s).toFixed(4),
  };
}
type Split = {
  fixed: Prisma.Decimal;
  variable: Prisma.Decimal;
  exceptional: Prisma.Decimal;
  rule: string | null;
  unknown: boolean;
};
const empty: Split = { fixed: zero, variable: zero, exceptional: zero, rule: null, unknown: false };
type Data = Awaited<ReturnType<typeof ledger>>;
export async function classify(tx: Prisma.TransactionClient, data: Data, end: Date) {
  const rules = await tx.costRule.findMany({ orderBy: [{ period: 'desc' }, { revision: 'desc' }] });
  const categories = new Map(
    [
      ...(await tx.expense.findMany({
        where: { incurredOn: { lt: end } },
        select: { id: true, categoryId: true },
      })),
      ...(await tx.generalExpense.findMany({
        where: { incurredOn: { lt: end } },
        select: { id: true, categoryId: true },
      })),
    ].map((e) => [e.id, e.categoryId]),
  );
  const payroll = await tx.payroll.findMany({ where: { voidedAt: null, startsOn: { lt: end } } });
  const hours = await tx.timeEntry.findMany({
    where: { voidedAt: null, workedOn: { lt: end } },
    select: { id: true, workerId: true, workedOn: true, laborCost: true },
  });
  const coverage = new Map<string, string>(),
    covered = new Map<string, Prisma.Decimal>();
  for (const h of hours) {
    const p = payroll.find(
      (p) => p.workerId === h.workerId && h.workedOn >= p.startsOn && h.workedOn <= p.endsOn,
    );
    if (p) {
      const key = p.id + civil(h.workedOn);
      coverage.set(h.id, key);
      covered.set(key, (covered.get(key) ?? zero).plus(h.laborCost));
    }
  }
  const paySplit = new Map<string, Split>();
  function split(rule: CostRule | undefined, total: Prisma.Decimal): Split {
    if (!rule || rule.fixed?.gt(total)) return { ...empty, unknown: true };
    const fixed = rule.kind === 'FIXED' ? total : new D(rule.fixed ?? 0);
    const exceptional = rule.kind === 'EXCEPTIONAL' ? total : zero;
    return {
      fixed,
      exceptional,
      variable: total.minus(fixed).minus(exceptional),
      rule: rule.id,
      unknown: false,
    };
  }
  const parts = new Map<string, Split>();
  for (const l of data.lines) {
    const m = l.date.slice(0, 7),
      amount = new D(l.amount);
    if (l.kind === 'PAYROLL') {
      const worker = payroll.find((p) => p.id === l.id)!.workerId;
      const r =
        rules.find((r) => r.payrollId === l.id && r.period === m) ??
        rules.find((r) => r.workerId === worker && r.period <= m);
      const part = split(r, amount),
        key = l.id + m;
      // Variable pay is attributable only when documented hours reconcile exactly.
      if (part.variable.gt(0) && !part.variable.eq(covered.get(key) ?? 0)) part.unknown = true;
      paySplit.set(key, part);
    } else if (l.kind === 'GENERAL' || l.kind === 'MATERIAL') {
      const r =
        rules.find((r) => (r.expenseId === l.id || r.generalId === l.id) && r.period === m) ??
        rules.find((r) => r.categoryId === categories.get(l.id) && r.period <= m);
      parts.set(l.id, split(r, amount));
    } else if (l.kind === 'HOURS') {
      const p = paySplit.get(coverage.get(l.id) ?? '');
      parts.set(l.id, {
        ...empty,
        rule: p?.rule ?? null,
        unknown: !p || p.unknown,
        ...(p?.variable.gt(0) ? { variable: amount } : { fixed: amount }),
      });
    }
  }
  return { parts, paySplit };
}
export function calculate(
  data: Data,
  classes: Awaited<ReturnType<typeof classify>>,
  period: string,
  today: string,
  target: string,
  result = summarize(data,period,today).summary,
) {
  let fixed = zero,
    variable = zero,
    exceptional = zero,
    bridge = zero;
  const pending = new Set<string>(),
    details: {
      id: string;
      kind: string;
      amount: string;
      rule: string | null;
      folio: string | null;
      fixed: string;
      variable: string;
    }[] = [];
  const active = new Map<string, string[]>(),
    released = new Map<string, string[]>();
  const use = (id: string, kind: string, folio: string | null, part: Split, amount: string) => {
    if (part.unknown) pending.add(id);
    details.push({
      id,
      kind,
      folio,
      amount,
      rule: part.rule,
      fixed: money(part.fixed),
      variable: money(part.variable),
    });
  };
  // FIN19 emits ordered project events. Keep origin identities through releases and corrections.
  for (const l of data.lines) {
    const m = l.date.slice(0, 7);
    if (m > period) continue;
    const current = m === period,
      key = l.folio ?? '',
      id = l.id;
    if (l.kind === 'ADDED') {
      const ids = active.get(key) ?? [];
      ids.push(id);
      active.set(key, ids);
    }
    if (['RELEASED', 'RESTORED', 'CANCELLED', 'POST_DELIVERY'].includes(l.kind)) {
      const restore = l.kind === 'RESTORED',
        post = l.kind === 'POST_DELIVERY',
        cancel = l.kind === 'CANCELLED';
      const ids = post ? [id] : ((restore ? released : active).get(key) ?? []);
      if (restore) active.set(key, ids);
      else if (!post) {
        if (!cancel) released.set(key, ids);
        active.set(key, []);
      }
      if (current)
        for (const origin of ids) {
          const part = classes.parts.get(origin)!;
          const sign = restore ? -1 : 1;
          use(
            origin,
            l.kind,
            key,
            part,
            money(part.fixed.plus(part.variable).plus(part.exceptional).mul(sign)),
          );
          if (!cancel) variable = variable.plus(part.variable.mul(sign));
          if (!cancel) bridge = bridge.minus(part.fixed.mul(sign));
          if (cancel) exceptional = exceptional.plus(part.variable).plus(part.fixed);
        }
    }
    if (!current) continue;
    const part = l.kind === 'PAYROLL' ? classes.paySplit.get(id + m) : classes.parts.get(id);
    if (!part || !['PAYROLL', 'MATERIAL', 'GENERAL', 'HOURS'].includes(l.kind)) continue;
    use(id, l.kind, l.folio, part, l.amount);
    if (l.kind !== 'HOURS') fixed = fixed.plus(part.fixed);
    if (l.kind === 'GENERAL') variable = variable.plus(part.variable);
    if (l.kind === 'MATERIAL' || l.kind === 'HOURS') bridge = bridge.plus(part.fixed);
    if (l.kind === 'GENERAL') exceptional = exceptional.plus(part.exceptional);
  }
  const sales = new D(result.sales),
    contribution = sales.minus(variable),
    ordinary = contribution.minus(fixed);
  const difference = new D(result.operating).minus(ordinary.plus(bridge).minus(exceptional));
  const blockers = result.issues.filter((i) => i.blocking);
  const complete = !result.partial && !pending.size && !blockers.length && difference.isZero();
  const k = indicators(sales, contribution, fixed, target);
  const safety = k.breakEven === null ? null : sales.minus(k.breakEven);
  return {
    period,
    sales: money(sales),
    fixed: money(fixed),
    variable: money(variable),
    contribution: money(contribution),
    ordinary: money(ordinary),
    fixedTiming: money(bridge),
    excluded: money(exceptional),
    operatingFIN19: result.operating,
    residual: money(difference),
    complete,
    partial: result.partial,
    blockers,
    pending: [...pending],
    details,
    ...k,
    finalBreakEven: complete ? k.breakEven : null,
    safety: safety?.toFixed(2) ?? null,
    safetyPercent: safety ? safety.mul(100).div(sales).toFixed(2) : null,
    shortfall: safety ? money(D.max(0, safety.negated())) : null,
    surplus: safety ? money(D.max(0, safety)) : null,
  };
}
@Injectable()
export class EquilibriumService {
  constructor(private db: PrismaService) {}
  history(page = 1, limit = 25) {
    return this.db.$transaction(
      async (tx) => ({
        page,
        limit,
        total: await tx.costRule.count(),
        items: await tx.costRule.findMany({
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
      }),
      { isolationLevel: 'RepeatableRead' },
    );
  }
  async rule(q: Rule, actorId: string) {
    const { scope, id, period, kind, reason, evidence } = q;
    if (
      (kind === 'MIXED') !== (q.fixed !== undefined) ||
      (kind === 'MIXED' && ['categoryId', 'workerId'].includes(scope)) ||
      (kind === 'EXCEPTIONAL' && scope !== 'generalId')
    )
      throw invalid();
    const where = { [scope]: id, period };
    try {
      return await this.db.$transaction(async (tx) => {
        const old = await tx.costRule.findFirst({ where, orderBy: { revision: 'desc' } });
        if ((old?.revision ?? 0) !== q.revision) throw Err.conflict('RULE_STALE', 'Revisión desactualizada.');
        if (scope === 'expenseId' || scope === 'generalId') {
          const e =
            scope === 'expenseId'
              ? await tx.expense.findUnique({ where: { id } })
              : await tx.generalExpense.findUnique({ where: { id } });
          if (
            !e ||
            e.voidedAt ||
            civil(e.incurredOn) !== period ||
            e.netAmount.plus(e.nonRecoverableTax).lt(q.fixed ?? 0)
          )
            throw invalid();
        }
        if (scope === 'payrollId') {
          const p = await tx.payroll.findUnique({ where: { id } });
          if (!p || p.voidedAt || period < civil(p.startsOn) || period > civil(p.endsOn)) throw invalid();
          const amount = (await ledger(tx, new Date(move(period, 1) + '-01'))).lines.find(
            (l) => l.kind === 'PAYROLL' && l.id === id && l.date.startsWith(period),
          )?.amount;
          if (!amount || new D(amount).lt(q.fixed ?? 0)) throw invalid();
        }
        return tx.costRule.create({
          data: { ...where, actorId, kind, reason, evidence, fixed: q.fixed, revision: q.revision + 1 },
        });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        if (e.code === 'P2002') throw Err.conflict('RULE_STALE', 'Revisión desactualizada.');
        if (e.code === 'P2003') throw invalid();
      }
      throw e;
    }
  }
  report(q: Report, plan?: Plan) {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
    if (
      q.period > today.slice(0, 7) ||
      (plan && plan.manualPercent !== undefined && new D(plan.manualPercent).lte(0))
    )
      throw invalid();
    return this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const end = new Date(move(q.period, 1) + '-01'),
          data = await ledger(tx, end),
          classes = await classify(tx, data, end);
        const { details, ...report } = calculate(data, classes, q.period, today, q.target ?? '0');
        const page = q.page ?? 1,
          limit = q.limit ?? 25;
        const last = report.partial ? move(q.period, -1) : q.period;
        const months = [-2, -1, 0].map((i) => calculate(data, classes, move(last, i), today, '0'));
        const sum = (field: 'sales' | 'contribution' | 'fixed') =>
          months.reduce((a, m) => a.plus(m[field]), zero);
        const manual = plan?.manualPercent !== undefined;
        const ready = months.every((m) => m.complete);
        const reference =
          ready || manual
            ? indicators(
                manual ? new D(100) : sum('sales'),
                manual ? new D(plan!.manualPercent!) : sum('contribution'),
                new D(plan?.fixed ?? 0),
                q.target ?? '0',
              )
            : null;
        return {
          ...report,
          page,
          limit,
          total: details.length,
          items: details.slice((page - 1) * limit, page * limit),
          planning: {
            period: move(q.period, 1),
            months: months.map((m) => ({
              period: m.period,
              complete: m.complete,
              sales: m.sales,
              contribution: m.contribution,
            })),
            manual,
            averageFixed: ready ? money(sum('fixed').div(3)) : null,
            confirmedFixed: plan?.fixed ?? null,
            ratePercent: reference?.ratePercent ?? null,
            breakEven: plan ? (reference?.breakEven ?? null) : null,
            targetSales: plan ? (reference?.targetSales ?? null) : null,
            reason:
              reference?.reason ??
              (!manual && !ready ? 'INCOMPLETE_HISTORY' : !plan ? 'FIXED_REQUIRED' : null),
            warning: 'REVIEW_MIX_PRICES_CAPACITY',
          },
        };
      },
      { isolationLevel: 'RepeatableRead', timeout: 30000 },
    );
  }
}
