import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';
import { ScenarioItem } from './forecast.dto';
import { addDays, day, pending, treasury, vatPeriods } from './sources';

const D = Prisma.Decimal;
const invalid = () =>
  AppException.badRequest('FORECAST_INVALID', 'Fecha, importe u origen de simulación inválido o duplicado.');
type Event = {
  key: string;
  kind: string;
  originalDate: string | null;
  date: string | null;
  amount: string | null;
  direction: 'IN' | 'OUT';
  simulated: boolean;
};
type Accounts = Awaited<ReturnType<typeof treasury>>;
type Vat = Awaited<ReturnType<typeof vatPeriods>>;

function simulate(
  events: Event[],
  items: ScenarioItem[],
  accounts: Accounts,
  vat: Vat,
  today: string,
  end: string,
) {
  const used = new Set<string>();
  const debt = new Map(accounts.debts.map((a) => [a.accountId, new D(a.used)]));
  const taxes = new Map(vat.map((v) => [v.period, new D(v.pending)]));
  const origins = new Map(events.map((e) => [e.key, e]));
  for (const [i, item] of items.entries()) {
    const { kind, source, date } = item,
      amount = new D(item.amount);
    if (date < today || date > end || !amount.gt(0)) throw invalid();
    if (kind === 'RESCHEDULE') {
      const event = source && origins.get(source);
      if (!event || used.has(event.key)) throw invalid();
      used.add(event.key);
      if (event.amount !== null) {
        const rest = new D(event.amount).minus(amount);
        if (rest.lt(0)) throw invalid();
        if (rest.gt(0)) events.push({ ...event, key: event.key + '/remaining', amount: rest.toFixed(2) });
      }
      Object.assign(event, { simulated: true, date, amount: amount.toFixed(2) });
      continue;
    }
    const key = kind + '/' + (source ?? i) + '/' + date;
    if (kind === 'DEBT' || kind === 'VAT') {
      const limits = kind === 'DEBT' ? debt : taxes;
      if (!source || used.has(key) || !limits.has(source)) throw invalid();
      const remaining = limits.get(source)!.minus(amount);
      if (remaining.lt(0)) throw invalid();
      limits.set(source, remaining);
      used.add(key);
    } else if (source !== undefined) throw invalid();
    events.push({
      key,
      kind,
      originalDate: null,
      date,
      amount: amount.toFixed(2),
      simulated: true,
      direction: kind === 'PARTNER_IN' ? 'IN' : 'OUT',
    });
  }
}

export function project(opening: string, today: string, days: number, events: Event[], vat: Vat) {
  let cash = new D(opening),
    reserve = vat.reduce((sum, v) => sum.plus(v.pending), new D(0));
  const initialReserve = reserve.toFixed(2);
  const byKind = new Map<string, Prisma.Decimal>();
  const byDate = new Map<string, Event[]>();
  for (const event of events) {
    if (!event.date || event.amount === null) continue;
    byKind.set(event.kind, (byKind.get(event.kind) ?? new D(0)).plus(event.amount));
    if (!byDate.has(event.date)) byDate.set(event.date, []);
    byDate.get(event.date)!.push(event);
  }
  const daily = Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i),
      start = cash;
    let incoming = new D(0),
      outgoing = new D(0);
    for (const event of byDate.get(date) ?? []) {
      if (event.direction === 'IN') incoming = incoming.plus(event.amount!);
      else outgoing = outgoing.plus(event.amount!);
      if (event.kind === 'VAT') reserve = reserve.minus(event.amount!);
    }
    cash = start.plus(incoming).minus(outgoing);
    return {
      date,
      opening: start.toFixed(2),
      incoming: incoming.toFixed(2),
      outgoing: outgoing.toFixed(2),
      closing: cash.toFixed(2),
      reserved: reserve.toFixed(2),
      available: cash.minus(reserve).toFixed(2),
    };
  });
  function metrics(rows: typeof daily, field: 'closing' | 'available') {
    const min = rows.reduce((a, b) => (new D(a[field]).lte(b[field]) ? a : b));
    return {
      minimum: min[field],
      minimumDate: min.date,
      firstDeficit: rows.find((r) => new D(r[field]).lt(0))?.date ?? null,
      maxShortfall: D.max(0, new D(min[field]).negated()).toFixed(2),
      final: rows.at(-1)![field],
    };
  }
  const weekly = Array.from({ length: Math.ceil(days / 7) }, (_, i) => {
    const rows = daily.slice(i * 7, i * 7 + 7);
    return {
      from: rows[0].date,
      to: rows.at(-1)!.date,
      opening: rows[0].opening,
      incoming: rows.reduce((s, r) => s.plus(r.incoming), new D(0)).toFixed(2),
      outgoing: rows.reduce((s, r) => s.plus(r.outgoing), new D(0)).toFixed(2),
      cash: metrics(rows, 'closing'),
      available: metrics(rows, 'available'),
    };
  });
  return {
    initialReserve,
    totalsByKind: Object.fromEntries([...byKind].map(([kind, total]) => [kind, total.toFixed(2)])),
    cash: metrics(daily, 'closing'),
    available: metrics(daily, 'available'),
    daily,
    weekly,
  };
}

@Injectable()
export class ForecastService {
  constructor(private readonly db: PrismaService) {}
  read(days = 91, items: ScenarioItem[] = []) {
    return this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const asOf = new Date(),
          today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(asOf);
        const end = addDays(today, days - 1);
        const cut = await tx.treasuryCutover.findUnique({ where: { id: 1 } });
        const accounts = await treasury(tx);
        const context = {
          asOf,
          today,
          end,
          days,
          simulated: items.length > 0,
          currency: 'MXN',
          cutover: cut ? day(cut.startsOn) : null,
        };
        if (!cut || day(cut.startsOn) > today || accounts.opening === null) {
          return {
            ...context,
            status: 'INCOMPLETE',
            opening: null,
            projection: null,
            warnings: ['NO_CASH_OPENING'],
          };
        }
        const vat = await vatPeriods(tx, cut.startsOn, today);
        const rows = await pending(tx, end);
        const events = baseEvents(rows, today);
        simulate(events, items, accounts, vat, today, end);
        const unscheduled = events.filter((e) => !e.date || e.amount === null);
        const outside = events.filter((e) => e.date && e.date > end && e.amount !== null);
        const scheduled = events
          .filter((e) => e.date && e.date <= end && e.amount !== null)
          .sort((a, b) => a.date!.localeCompare(b.date!) || a.key.localeCompare(b.key));
        const warnings: string[] = [];
        if (accounts.missing.length) warnings.push('UNOPENED_ACCOUNTS');
        if (vat.some((v) => v.needsReview)) warnings.push('VAT_REVIEW');
        if (unscheduled.length) warnings.push('UNSCHEDULED_ITEMS');
        if (accounts.debts.some((a) => new D(a.used).gt(0))) warnings.push('DEBT_REQUIRES_CONFIRMATION');
        if (day(cut.startsOn).slice(8) !== '01') warnings.push('REVIEW_CUTOVER_MONTH');
        return {
          ...context,
          ...accounts,
          vat,
          events: scheduled,
          unscheduled,
          outside,
          warnings,
          assumptions: ['FUTURE_PAYROLL_MANUAL', 'PARTNER_FLOWS_MANUAL', 'DEBT_AND_SAT_DATES_MANUAL'],
          status: warnings.length ? 'PARTIAL' : 'KNOWN_FLOWS',
          projection: project(accounts.opening, today, days, scheduled, vat),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 15000 },
    );
  }
}

export function baseEvents(rows: Awaited<ReturnType<typeof pending>>, today: string): Event[] {
  return rows.map((r) => {
    const income = r.kind === 'RECEIVABLE';
    const date = r.date && r.date < today ? (income ? null : today) : r.date;
    return {
      key: r.kind + '/' + r.id,
      kind: r.kind,
      originalDate: r.date,
      date,
      amount: r.amount?.toFixed(2) ?? null,
      direction: income ? 'IN' : 'OUT',
      simulated: false,
    };
  });
}
