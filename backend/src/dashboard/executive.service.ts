import { Injectable } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ValidateIf, Matches } from 'class-validator';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AppException } from '../common/errors';
import { addDays, day, pending, treasury, vatPeriods } from '../forecast/sources';
import { baseEvents, project } from '../forecast/forecast.service';
import { vatReport } from '../vat/vat.service';
import { ledger, move, summarize } from '../results/results.service';
import { classify, calculate } from '../equilibrium/equilibrium.service';

export class ExecutiveQuery {
  @ApiPropertyOptional({
    example: '2026-12',
    description: 'Mes de resultados, equilibrio e IVA. Tesorería siempre actual.',
  })
  @ValidateIf((_, v) => v !== undefined)
  @Matches(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/)
  period?: string;
}
const D = Prisma.Decimal;
type Alert = {
  priority: 'IMMEDIATE' | 'ATTENTION' | 'REVIEW';
  code: string;
  report: string;
  date: string;
  amount: string | null;
  count: number;
};
const rank = { IMMEDIATE: 0, ATTENTION: 1, REVIEW: 2 };
type Rows = Awaited<ReturnType<typeof pending>>;
const sum = (values: string[]) => values.reduce((s, v) => s.plus(v), new D(0)).toFixed(2);
function bucket(rows: Rows, kind: string, today: string) {
  const list = rows.filter((r) => r.kind === kind);
  const total = (filter: (date: string | null) => boolean) =>
    sum(list.filter((r) => filter(r.date)).map((r) => r.amount!.toFixed(2)));
  const overdue = list.filter((r) => r.date && r.date < today);
  return {
    outstanding: total(() => true),
    overdue: total((d) => !!d && d < today),
    undated: total((d) => !d),
    due7: total((d) => !!d && d >= today && d <= addDays(today, 6)),
    due30: total((d) => !!d && d >= today && d <= addDays(today, 29)),
    overdueCount: overdue.length,
    oldest: overdue.map((r) => r.date!).sort()[0] ?? null,
  };
}
function monthly(s: ReturnType<typeof summarize>['summary']) {
  const {
    period,
    partial,
    sales,
    directCost,
    gross,
    grossMargin,
    operating,
    operatingMargin,
    knownBeforeTax,
    finalBeforeTax,
    closingWip,
    laborVariance,
    totals,
  } = s;
  return {
    period,
    partial,
    sales,
    directCost,
    gross,
    grossMargin,
    operating,
    operatingMargin,
    knownBeforeTax,
    finalBeforeTax,
    closingWip,
    laborVariance,
    general: totals.GENERAL ?? '0.00',
    cancellations: totals.CANCELLED ?? '0.00',
    status: partial ? 'PARTIAL' : finalBeforeTax === null ? 'REVIEW' : 'COMPLETE',
  };
}
@Injectable()
export class ExecutiveService {
  constructor(private db: PrismaService) {}
  read(selected?: string) {
    const asOf = new Date(),
      today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(asOf),
      current = today.slice(0, 7),
      period = selected ?? current;
    if (period > current) throw AppException.badRequest('FUTURE_PERIOD', 'Periodo futuro.');
    return this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const alerts: Alert[] = [];
        function alert(
          priority: Alert['priority'],
          code: string,
          report: string,
          date = today,
          amount: string | null = null,
          count = 1,
        ) {
          alerts.push({ priority, code, report, date, amount, count });
        }
        const projectionEnd = addDays(today, 90),
          rows = await pending(tx, projectionEnd);
        const receivables = bucket(rows, 'RECEIVABLE', today),
          suppliers = bucket(rows, 'PAYABLE', today),
          payroll = bucket(rows, 'PAYROLL', today);
        for (const [kind, b, report] of [
          ['RECEIVABLE', receivables, 'receivables'],
          ['PAYABLE', suppliers, 'payables'],
          ['PAYROLL', payroll, 'payroll'],
        ] as const) {
          if (b.oldest)
            alert(
              kind === 'RECEIVABLE' ? 'ATTENTION' : 'IMMEDIATE',
              kind + '_OVERDUE',
              report,
              b.oldest,
              b.overdue,
              b.overdueCount,
            );
          if (new D(b.undated).gt(0)) alert('REVIEW', kind + '_UNDATED', report, today, b.undated);
        }
        const unclassified = rows.filter((r) => r.kind === 'UNSCHEDULED_EXPENSE'),
          variables = rows.filter((r) => r.amount === null);
        const unscheduled = sum(unclassified.map((r) => r.amount!.toFixed(2)));
        if (unclassified.length)
          alert('REVIEW', 'UNSCHEDULED_EXPENSE', 'payables', today, unscheduled, unclassified.length);
        if (variables.length)
          alert('REVIEW', 'VARIABLE_AMOUNT', 'recurring-expenses', today, null, variables.length);
        const accounts = await treasury(tx),
          cut = await tx.treasuryCutover.findFirst();
        const opening = cut && day(cut.startsOn) <= today ? accounts.opening : null;
        const vat = cut && opening !== null ? await vatPeriods(tx, cut.startsOn, today) : [];
        const forecast = opening === null ? null : project(opening, today, 91, baseEvents(rows, today), vat);
        const available = forecast ? new D(opening!).minus(forecast.initialReserve).toFixed(2) : null;
        const debt = sum(accounts.debts.map((a) => a.used)),
          credit = sum(accounts.debts.map((a) => a.available ?? '0'));
        if (!forecast) alert('REVIEW', 'NO_CASH_OPENING', 'treasury/accounts');
        if (accounts.missing.length)
          alert('REVIEW', 'UNOPENED_ACCOUNTS', 'treasury/accounts', today, null, accounts.missing.length);
        if (new D(debt).gt(0)) alert('REVIEW', 'DEBT_CONFIRMATION', 'financings', today, debt);
        if (cut && day(cut.startsOn).slice(-2) !== '01')
          alert('REVIEW', 'CUTOVER_MONTH', 'administrative-vat');
        if (available && new D(available).lt(0))
          alert('IMMEDIATE', 'NEGATIVE_AVAILABLE', 'treasury/accounts', today, available);
        const deficit = forecast?.available.firstDeficit;
        if (deficit && forecast) {
          const first = forecast.daily.find((d) => d.date === deficit)!;
          alert(
            deficit <= addDays(today, 6) ? 'IMMEDIATE' : 'ATTENTION',
            'FORECAST_DEFICIT',
            'cash-forecast',
            deficit,
            new D(first.available).negated().toFixed(2),
          );
        }
        function window(days: number) {
          if (!forecast) return null;
          const list = forecast.daily.slice(0, days);
          return {
            through: list.at(-1)!.date,
            incoming: sum(list.map((r) => r.incoming)),
            outgoing: sum(list.map((r) => r.outgoing)),
            closing: list.at(-1)!.closing,
          };
        }
        const v = await vatReport(tx, { period, limit: 1 });
        const reviews = vat.filter((r) => r.needsReview).length;
        const uncertain = reviews > 0 || alerts.some((a) => a.priority === 'REVIEW');
        if (v.needsReview || reviews)
          alert(
            'REVIEW',
            'VAT_REVIEW',
            'administrative-vat',
            v.needsReview ? period : today,
            null,
            Math.max(reviews, 1),
          );
        const end = new Date(move(period, 1) + '-01'),
          data = await ledger(tx, end);
        const s = summarize(data, period, today).summary,
          previous = monthly(summarize(data, move(period, -1), today).summary);
        const {
          details,
          pending: missing,
          blockers,
          ...eq
        } = calculate(data, await classify(tx, data, end), period, today, '0', s);
        const issues = new Map<string, number>();
        for (const i of s.issues) issues.set(i.code, (issues.get(i.code) ?? 0) + 1);
        for (const [code, count] of issues) alert('REVIEW', code, 'management-results', period, null, count);
        if (missing.length) alert('REVIEW', 'UNCLASSIFIED_COSTS', 'break-even', period, null, missing.length);
        if (!new D(eq.residual).isZero()) alert('REVIEW', 'UNRECONCILED', 'break-even', period, eq.residual);
        if (eq.reason) alert('REVIEW', eq.reason, 'break-even', period);
        if (s.finalBeforeTax !== null && new D(s.finalBeforeTax).lt(0))
          alert('ATTENTION', 'LOSS', 'management-results', period, s.finalBeforeTax);
        if (eq.finalBreakEven && eq.shortfall && new D(eq.shortfall).gt(0))
          alert('ATTENTION', 'BELOW_BREAK_EVEN', 'break-even', period, eq.shortfall);
        alerts.sort(
          (a, b) =>
            rank[a.priority] - rank[b.priority] ||
            a.date.localeCompare(b.date) ||
            a.code.localeCompare(b.code),
        );
        return {
          asOf,
          today,
          period,
          projectionEnd,
          currency: 'MXN',
          liquidity: {
            status: !forecast ? 'INCOMPLETE' : uncertain ? 'REVIEW' : 'AVAILABLE',
            bank: forecast ? accounts.bank : null,
            cash: forecast ? accounts.cashOnHand : null,
            opening,
            reserve: forecast?.initialReserve ?? null,
            available,
            debt,
            credit,
          },
          projection: {
            status: !forecast ? 'INCOMPLETE' : uncertain ? 'PARTIAL' : 'KNOWN_FLOWS',
            cash: forecast?.cash ?? null,
            available: forecast?.available ?? null,
            todayClosing: forecast?.daily[0].closing ?? null,
            days7: window(7),
            days30: window(30),
            days91: window(91),
          },
          receivables: {
            ...receivables,
            status: receivables.oldest || new D(receivables.undated).gt(0) ? 'REVIEW' : 'CURRENT',
          },
          obligations: {
            status:
              suppliers.oldest ||
              payroll.oldest ||
              variables.length ||
              unclassified.length ||
              new D(debt).gt(0)
                ? 'REVIEW'
                : 'CURRENT',
            suppliers,
            payroll,
            unscheduled,
            variableCount: variables.length,
          },
          results: { ...monthly(s), previous },
          equilibrium: {
            ...eq,
            status: eq.complete && !eq.reason ? 'COMPLETE' : eq.partial ? 'PARTIAL' : 'REVIEW',
            pendingCount: missing.length,
          },
          vat: {
            period,
            collected: v.vatCollected,
            recoverable: v.validatedRecoverable,
            reserve: v.reserve,
            paid: v.satPaid,
            pending: v.administrativePending,
            needsReview: v.needsReview,
            reviewCount: v.reviewCount,
            lateCount: v.lateCount,
          },
          alerts,
        };
      },
      { isolationLevel: 'RepeatableRead', timeout: 30000 },
    );
  }
}
