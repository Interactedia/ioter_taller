import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AppException as Err } from '../common/errors';
const D = Prisma.Decimal,
  zero = new D(0);
const local = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' });
const iso = (d: Date) => d.toISOString().slice(0, 10);
const month = (date: string) => date.slice(0, 7);
export const move = (m: string, n: number) => {
  const d = new Date(m + '-01');
  d.setUTCMonth(d.getUTCMonth() + n);
  return month(iso(d));
};
type Line = { date: string; kind: string; id: string; folio: string | null; amount: string };
type Issue = { code: string; id: string; from: string; blocking: boolean };
type Tx = Prisma.TransactionClient;
const charge = { payable: { select: { charge: { select: { id: true, createdAt: true } } } } };
export async function ledger(tx: Tx, end: Date) {
  const lines: Line[] = [],
    issues: Issue[] = [];
  function add(date: string, kind: string, id: string, value: Prisma.Decimal, folio: string | null = null) {
    lines.push({ date, kind, id, folio, amount: value.toFixed(2) });
  }
  function warn(code: string, id: string, date: string, blocking = true) {
    issues.push({ code, id, from: month(date), blocking });
  }
  function audit(row: { id: string; createdAt: Date; voidedAt: Date | null }, date: string) {
    if (month(local.format(row.createdAt)) > month(date)) warn('LATE_ENTRY', row.id, date, false);
    if (row.voidedAt) warn('VOIDED_SOURCE', row.id, date, false);
    return !row.voidedAt;
  }
  const payroll = await tx.payroll.findMany({ where: { startsOn: { lt: end } } });
  const workers = new Map<string, typeof payroll>();
  const allocated = new Map<string, Prisma.Decimal>();
  for (const p of payroll) {
    if (!audit(p, iso(p.startsOn))) continue;
    const list = workers.get(p.workerId) ?? [];
    list.push(p);
    workers.set(p.workerId, list);
    const days = (+p.endsOn - +p.startsOn) / 86400000 + 1;
    let remaining = p.amount;
    for (let start = p.startsOn; start <= p.endsOn && start < end; ) {
      const next = new Date(move(month(iso(start)), 1) + '-01');
      const amount =
        next > p.endsOn
          ? remaining
          : D.min(
              remaining,
              p.amount
                .times((+next - +start) / 86400000)
                .div(days)
                .toDecimalPlaces(2),
            );
      add(iso(start), 'PAYROLL', p.id, amount);
      remaining = remaining.minus(amount);
      start = next;
    }
  }
  const general = await tx.generalExpense.findMany({ where: { incurredOn: { lt: end } }, include: charge });
  for (const g of general) {
    const date = iso(g.incurredOn);
    if (!audit(g, date)) continue;
    const fee = g.payable?.charge;
    if (fee && month(local.format(fee.createdAt)) > month(date))
      warn('LATE_CLASSIFICATION', fee.id, date, false);
    add(date, fee ? 'FINANCE' : 'GENERAL', g.id, g.netAmount.plus(g.nonRecoverableTax));
  }
  const projects = await tx.project.findMany({
    include: {
      statusEvents: { orderBy: { createdAt: 'asc' }, include: { review: true } },
      financialChanges: { orderBy: { changedAt: 'asc' } },
      expenses: { where: { incurredOn: { lt: end } }, include: charge },
      timeEntries: { where: { workedOn: { lt: end } } },
    },
  });
  for (const p of projects) {
    const folio = String(p.folio);
    let wip = zero,
      released = zero,
      sale: Prisma.Decimal | null = null;
    const actions: { date: string; time: number; run: () => void }[] = [];
    function cost(date: string, id: string, value: Prisma.Decimal, kind: string) {
      actions.push({
        date,
        time: 0,
        run: () => {
          add(date, kind, id, value, folio);
          if (sale === null) {
            wip = wip.plus(value);
            add(date, 'ADDED', id, value, folio);
          } else add(date, 'POST_DELIVERY', id, value, folio);
        },
      });
    }
    for (const e of p.expenses) {
      const date = iso(e.incurredOn);
      if (!audit(e, date)) continue;
      const value = e.netAmount.plus(e.nonRecoverableTax),
        fee = e.payable?.charge;
      if (fee) {
        add(date, 'FINANCE', e.id, value, folio);
        if (month(local.format(fee.createdAt)) > month(date))
          warn('LATE_CLASSIFICATION', fee.id, date, false);
      } else cost(date, e.id, value, 'MATERIAL');
    }
    for (const h of p.timeEntries) {
      const date = iso(h.workedOn);
      if (!audit(h, date)) continue;
      cost(date, h.id, h.laborCost, 'HOURS');
      const pay = workers.get(h.workerId)?.find((a) => a.startsOn <= h.workedOn && a.endsOn >= h.workedOn);
      if (!pay) {
        warn('UNCOVERED_HOURS', h.id, date);
        continue;
      }
      add(date, 'COVERED', h.id, h.laborCost, folio);
      const key = pay.id + month(date);
      allocated.set(key, (allocated.get(key) ?? zero).plus(h.laborCost));
    }
    const history = p.statusEvents;
    if (
      ['DELIVERED', 'CLOSED'].includes(p.status) &&
      !history.some((e) => e.fromStatus === 'ACTIVE' && e.toStatus === 'DELIVERED')
    )
      warn('MISSING_DELIVERY', p.id, local.format(p.createdAt));
    for (const e of history) {
      const date = local.format(e.createdAt);
      if (e.fromStatus === 'ACTIVE' && e.toStatus === 'DELIVERED') {
        actions.push({
          date,
          time: +e.createdAt,
          run: () => {
            const later = p.financialChanges.find(
              (c) => c.changedAt > e.createdAt && Object.hasOwn(c.beforeJson as object, 'saleAmount'),
            );
            const raw = later
              ? (later.beforeJson as Record<string, unknown>).saleAmount
              : p.saleAmount.toFixed(2);
            if (typeof raw !== 'string' || !/^\d+(\.\d{1,2})?$/.test(raw)) {
              warn('UNKNOWN_PRICE', e.id, date);
              return;
            }
            const price = new D(raw);
            add(date, 'SALE', e.id, price.minus(sale ?? zero), folio);
            if (sale === null) {
              add(date, 'RELEASED', e.id, wip, folio);
              released = wip;
              wip = zero;
            }
            sale = price;
          },
        });
      }
      if (e.fromStatus === 'DELIVERED' && e.toStatus === 'ACTIVE') {
        const r = e.review;
        if (!r) {
          warn('REOPENING', e.id, date);
          continue;
        }
        const correction = local.format(r.createdAt);
        actions.push({
          date: correction,
          time: +r.createdAt,
          run: () => {
            add(correction, r.decision, e.id, zero, folio);
            if (r.decision !== 'INVALIDATE') return;
            if (sale === null) {
              warn('MISSING_DELIVERY', e.id, date);
              return;
            }
            add(correction, 'SALE', e.id, sale.negated(), folio);
            add(correction, 'RESTORED', e.id, released, folio);
            wip = wip.plus(released);
            released = zero;
            sale = null;
          },
        });
      }
      if (e.toStatus === 'CANCELLED')
        actions.push({
          date,
          time: +e.createdAt,
          run: () => {
            if (sale !== null) warn('CANCELLED_AFTER_SALE', e.id, date);
            add(date, 'CANCELLED', e.id, wip, folio);
            wip = zero;
          },
        });
    }
    actions.sort((a, b) => a.date.localeCompare(b.date) || a.time - b.time).forEach((a) => a.run());
  }
  for (const l of lines)
    if (l.kind === 'PAYROLL' && allocated.get(l.id + month(l.date))?.gt(l.amount))
      warn('OVERALLOCATED', l.id, l.date);
  const interest = await tx.shareholderEntry.findMany({
    where: { kind: { in: ['INTEREST_RECEIVED', 'INTEREST_PAID'] } },
    include: { operation: { include: { movements: true, reversal: true } } },
  });
  const charges = new Set(lines.filter((l) => l.kind === 'FINANCE').map((l) => l.date + l.amount));
  for (const i of interest) {
    const o = i.operation,
      date = iso(o.occurredOn),
      amount = o.movements[0].amount.abs();
    const kind = i.kind === 'INTEREST_PAID' ? 'FINANCE' : 'EARNED';
    if (kind === 'FINANCE' && charges.has(date + amount.toFixed(2)) && !o.reversal)
      warn('CHECK_DUPLICATE', o.id, date);
    add(date, kind, o.id, amount);
    if (o.reversal) add(iso(o.reversal.occurredOn), kind, o.reversal.id, amount.negated());
  }
  return { lines, issues };
}

export function summarize(data: Awaited<ReturnType<typeof ledger>>, period: string, today: string) {
  const totals = new Map<string, Prisma.Decimal>();
  let opening = zero;
  const sign: Record<string, number> = { ADDED: 1, RESTORED: 1, RELEASED: -1, CANCELLED: -1 };
  const projects = new Map<
    string,
    {
      opening: Prisma.Decimal;
      closing: Prisma.Decimal;
      sales: Prisma.Decimal;
      direct: Prisma.Decimal;
      loss: Prisma.Decimal;
      finance: Prisma.Decimal;
    }
  >();
  const items = data.lines
    .filter((l) => {
      const m = month(l.date);
      if (l.folio && m <= period && l.date <= today) {
        const row = projects.get(l.folio) ?? {
          opening: zero,
          closing: zero,
          sales: zero,
          direct: zero,
          loss: zero,
          finance: zero,
        };
        const delta = new D(l.amount).times(sign[l.kind] ?? 0);
        row.closing = row.closing.plus(delta);
        if (m < period) row.opening = row.opening.plus(delta);
        else {
          if (l.kind === 'SALE') row.sales = row.sales.plus(l.amount);
          if (['POST_DELIVERY', 'RELEASED'].includes(l.kind)) row.direct = row.direct.plus(l.amount);
          if (l.kind === 'RESTORED') row.direct = row.direct.minus(l.amount);
          if (l.kind === 'CANCELLED') row.loss = row.loss.plus(l.amount);
          if (l.kind === 'FINANCE') row.finance = row.finance.plus(l.amount);
        }
        projects.set(l.folio, row);
      }
      if (m < period && sign[l.kind]) opening = opening.plus(new D(l.amount).times(sign[l.kind]));
      if (m !== period || l.date > today) return false;
      totals.set(l.kind, (totals.get(l.kind) ?? zero).plus(l.amount));
      return true;
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id) || a.kind.localeCompare(b.kind));
  const get = (k: string) => totals.get(k) ?? zero;
  const sales = get('SALE'),
    direct = get('RELEASED').minus(get('RESTORED')).plus(get('POST_DELIVERY'));
  const gross = sales.minus(direct),
    variance = get('PAYROLL').minus(get('COVERED'));
  const operating = gross.minus(get('GENERAL')).minus(variance).minus(get('CANCELLED'));
  const result = operating.plus(get('EARNED')).minus(get('FINANCE'));
  const closing = opening
    .plus(get('ADDED'))
    .plus(get('RESTORED'))
    .minus(get('RELEASED'))
    .minus(get('CANCELLED'));
  const margin = (v: Prisma.Decimal) => (sales.gt(0) ? v.times(100).div(sales).toFixed(2) : null);
  const issues = data.issues.filter((i) => i.from <= period);
  const partial = period === month(today);
  if (!totals.has('PAYROLL')) issues.push({ code: 'NO_PAYROLL', id: period, from: period, blocking: true });
  const known = result.toFixed(2);
  const byProject = [...projects]
    .filter(([, v]) => Object.values(v).some((n) => !n.isZero()))
    .map(([folio, v]) => ({
      folio,
      openingWip: v.opening.toFixed(2),
      closingWip: v.closing.toFixed(2),
      sales: v.sales.toFixed(2),
      directCost: v.direct.toFixed(2),
      cancellationLoss: v.loss.toFixed(2),
      finance: v.finance.toFixed(2),
    }));
  return {
    items,
    summary: {
      period,
      partial,
      issues,
      byProject,
      openingWip: opening.toFixed(2),
      closingWip: closing.toFixed(2),
      sales: sales.toFixed(2),
      directCost: direct.toFixed(2),
      gross: gross.toFixed(2),
      grossMargin: margin(gross),
      laborVariance: variance.toFixed(2),
      operating: operating.toFixed(2),
      operatingMargin: margin(operating),
      knownBeforeTax: known,
      finalBeforeTax: partial || issues.some((i) => i.blocking) ? null : known,
      totals: Object.fromEntries([...totals].map(([k, v]) => [k, v.toFixed(2)])),
    },
  };
}

@Injectable()
export class ResultsService {
  constructor(private db: PrismaService) {}
  report(period: string, page = 1, limit = 25) {
    const asOf = new Date(),
      today = local.format(asOf);
    if (period > month(today)) throw Err.badRequest('FUTURE_PERIOD', 'Periodo futuro.');
    return this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const data = await ledger(tx, new Date(move(period, 1) + '-01'));
        const { items, summary } = summarize(data, period, today);
        return {
          asOf,
          currency: 'MXN',
          ...summary,
          previous: summarize(data, move(period, -1), today).summary,
          page,
          limit,
          total: items.length,
          items: items.slice((page - 1) * limit, page * limit),
        };
      },
      { isolationLevel: 'RepeatableRead', timeout: 20000 },
    );
  }
  review(eventId: string, input: { decision: string; reason: string; reference: string }, actorId: string) {
    return this.db.$transaction(async (tx) => {
      const event = await tx.projectStatusEvent.findUnique({ where: { id: eventId } });
      if (!event) throw Err.notFound();
      await tx.$queryRaw`SELECT id FROM projects WHERE id=${event.projectId}::uuid FOR UPDATE`;
      const old = await tx.deliveryReview.findUnique({ where: { eventId } });
      if (
        old &&
        old.actorId === actorId &&
        old.decision === input.decision &&
        old.reason === input.reason &&
        old.reference === input.reference
      )
        return old;
      if (
        old ||
        event.fromStatus !== 'DELIVERED' ||
        event.toStatus !== 'ACTIVE' ||
        (input.decision === 'INVALIDATE' &&
          (await tx.projectStatusEvent.count({
            where: {
              projectId: event.projectId,
              createdAt: { gt: event.createdAt },
              toStatus: { in: ['DELIVERED', 'CANCELLED'] },
            },
          })))
      )
        throw Err.conflict(
          'REVIEW_CONFLICT',
          'Reapertura ya resuelta o con entrega o cancelación posterior.',
        );
      return tx.deliveryReview.create({ data: { eventId, actorId, ...input } });
    });
  }
}
