"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { PageHeader, Panel } from "@/components/ui/ds";
import { ApiErrorNotice } from "@/components/ui/error-notice";
import { browserApi } from "@/lib/api/browser";
import type { MeUser } from "@/lib/auth/navigation";

type Value = string | null;
type Bucket = { outstanding: string; overdue: string; undated: string; due7: string; due30: string };
type Flow = { incoming: string; outgoing: string; closing: string } | null;
type Balance = { minimum: string; minimumDate: string; firstDeficit: Value; maxShortfall: string } | null;
type Month = {
  sales: string;
  directCost: string;
  gross: string;
  grossMargin: Value;
  operating: string;
  operatingMargin: Value;
  general: string;
  laborVariance: string;
  cancellations: string;
  closingWip: string;
  knownBeforeTax: string;
  finalBeforeTax: Value;
  status: string;
  period: string;
};
type Report = {
  today: string;
  period: string;
  projectionEnd: string;
  liquidity: {
    opening: Value;
    bank: Value;
    cash: Value;
    available: Value;
    debt: Value;
    credit: Value;
    reserve: Value;
    status: string;
  };
  projection: {
    cash: Balance;
    available: Balance;
    days7: Flow;
    days30: Flow;
    days91: Flow;
    todayClosing: Value;
    status: string;
  };
  receivables: Bucket;
  obligations: { suppliers: Bucket; payroll: Bucket; unscheduled: string; variableCount: number };
  results: Month & { previous: Month };
  equilibrium: {
    status: string;
    fixed: string;
    variable: string;
    contribution: string;
    ratePercent: Value;
    breakEven: Value;
    finalBreakEven: Value;
    shortfall: Value;
    surplus: Value;
    safetyPercent: Value;
    pendingCount: number;
    residual: string;
  };
  vat: {
    collected: string;
    recoverable: string;
    pending: string;
    paid: string;
    reviewCount: number;
    lateCount: number;
  };
  alerts: {
    priority: "IMMEDIATE" | "ATTENTION" | "REVIEW";
    date: string;
    code: string;
    amount: Value;
    count: number;
  }[];
};
const labels: Record<string, string> = {
  RECEIVABLE_OVERDUE: "Cobranza vencida",
  PAYABLE_OVERDUE: "Proveedores vencidos",
  PAYROLL_OVERDUE: "Nómina vencida",
  RECEIVABLE_UNDATED: "Cobros sin fecha",
  PAYABLE_UNDATED: "Pagos sin fecha",
  PAYROLL_UNDATED: "Nómina sin fecha",
  UNSCHEDULED_EXPENSE: "Gastos sin programar",
  VARIABLE_AMOUNT: "Recurrencias sin importe",
  NO_CASH_OPENING: "Falta apertura de efectivo",
  UNOPENED_ACCOUNTS: "Cuentas sin apertura",
  DEBT_CONFIRMATION: "Confirmar pagos de deuda",
  CUTOVER_MONTH: "Revisar mes de corte",
  NEGATIVE_AVAILABLE: "Disponible negativo",
  FORECAST_DEFICIT: "Déficit proyectado",
  VAT_REVIEW: "Revisar IVA",
  UNCLASSIFIED_COSTS: "Costos sin clasificar",
  UNRECONCILED: "Diferencia de conciliación",
  NO_SALES: "Sin ventas reconocidas",
  NONPOSITIVE_CONTRIBUTION: "Contribución no positiva",
  LOSS: "Pérdida mensual",
  BELOW_BREAK_EVEN: "Ventas por debajo del equilibrio",
  NO_PAYROLL: "Falta nómina",
  LATE_ENTRY: "Registro tardío",
  VOIDED_SOURCE: "Movimiento anulado",
  LATE_CLASSIFICATION: "Clasificación tardía",
  UNCOVERED_HOURS: "Horas sin cobertura",
  MISSING_DELIVERY: "Falta historial de entrega",
  UNKNOWN_PRICE: "Precio por confirmar",
  REOPENING: "Proyecto reabierto",
  CANCELLED_AFTER_SALE: "Cancelación tras venta",
  OVERALLOCATED: "Asignación excesiva",
  CHECK_DUPLICATE: "Revisar posible duplicado",
  PARTIAL: "Provisional",
  REVIEW: "En revisión",
  COMPLETE: "Completo",
  KNOWN_FLOWS: "Flujos conocidos",
  INCOMPLETE: "Faltan datos",
  AVAILABLE: "Con apertura",
};
const mx = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const money = (n?: Value) => (n == null ? "—" : mx.format(Number(n)));
const date = (s: string) => s.split("-").reverse().join("/");
const pct = (n: Value) => (n == null ? "—" : n + " %");
function Rows({ items }: { items: [string, string][] }) {
  return (
    <dl className="divide-y divide-border text-sm">
      {items.map(([k, v]) => (
        <div key={k} className="flex flex-wrap justify-between gap-2 py-2">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
function Columns({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="py-2 pl-4 first:pl-0 first:text-left text-muted-foreground">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, ...cells]) => (
            <tr key={name} className="border-t border-border">
              <th scope="row" className="py-2 text-left font-normal">
                {name}
              </th>
              {cells.map((c, i) => (
                <td key={i} className="pl-4">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function ExecutiveView({ user }: { user: MeUser }) {
  const [month, setMonth] = useState("");
  const q = useQuery({
    queryKey: ["dashboard", user.id, "executive", month],
    queryFn: async () => (await browserApi.dashboard.executive(month)) as Report,
    retry: false,
    gcTime: 0,
  });
  return (
    <div className="space-y-5">
      <PageHeader
        title="Dashboard ejecutivo"
        description="Importes en MXN · Las cifras sin datos se muestran con un guion."
        actions={
          <button
            type="button"
            disabled={q.isFetching}
            onClick={() => q.refetch()}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm"
          >
            <RefreshCw size={15} />
            {q.isFetching ? "Actualizando…" : "Actualizar"}
          </button>
        }
      />
      {q.isError ? (
        <>
          <ApiErrorNotice error={q.error} />
          <button className="underline" onClick={() => setMonth("")}>
            Volver al mes actual
          </button>
        </>
      ) : q.data ? (
        <Overview d={q.data} select={setMonth} />
      ) : (
        <p role="status">Consultando finanzas…</p>
      )}
    </div>
  );
}
function Overview({ d, select }: { d: Report; select: (m: string) => void }) {
  const { liquidity: l, projection: p, obligations: o, results: r, equilibrium: e, vat: v } = d;
  const periods = [r, r.previous];
  const metric = (label: string, key: Exclude<keyof Month, "status" | "period">, percent = false) => [
    label,
    ...periods.map((m) => (percent ? pct(m[key]) : money(m[key]))),
  ];
  const bucket = (name: string, b: Bucket) => [
    name,
    ...[b.outstanding, b.overdue, b.due7, b.due30, b.undated].map(money),
  ];
  const flow = (name: string, f: Flow) => [name, money(f?.incoming), money(f?.outgoing), money(f?.closing)];
  return (
    <>
      <section className="rounded-xl bg-primary p-5 text-primary-foreground">
        <p className="text-sm">
          Disponible tras reserva de IVA · {date(d.today)} · {labels[l.status]}
        </p>
        <p className="my-3 text-3xl font-semibold tabular-nums">{money(l.available)}</p>
        <div className="grid grid-cols-2 gap-4 border-t border-white/20 pt-4 sm:grid-cols-3 xl:grid-cols-6">
          {[
            ["Banco", l.bank],
            ["Caja", l.cash],
            ["Efectivo total", l.opening],
            ["Reserva de IVA", l.reserve],
            ["Deuda", l.debt],
            ["Crédito disponible", l.credit],
          ].map(([k, n]) => (
            <div key={k} className="break-words">
              <p className="text-xs text-white/75">{k}</p>
              <p className="mt-1 font-medium tabular-nums">{money(n)}</p>
            </div>
          ))}
        </div>
      </section>
      {d.alerts.length > 0 && (
        <Panel title={"Alertas (" + d.alerts.length + ")"}>
          <ul className="divide-y divide-border">
            {d.alerts.map((a, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <strong
                  className={
                    a.priority === "IMMEDIATE"
                      ? "text-red-700"
                      : a.priority === "ATTENTION"
                        ? "text-amber-800"
                        : "text-slate-600"
                  }
                >
                  {{ IMMEDIATE: "Inmediata", ATTENTION: "Atención", REVIEW: "Revisión" }[a.priority]}
                </strong>
                {labels[a.code] ?? a.code}
                {a.count > 1 ? " × " + a.count : ""}
                <span className="text-muted-foreground">{date(a.date)}</span>
                <span className="ml-auto tabular-nums">{a.amount !== null && money(a.amount)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          className="min-w-0"
          title="Flujo a 13 semanas"
          description={labels[p.status] + " · Hasta el " + date(d.projectionEnd)}
        >
          <Columns
            head={["Desde hoy", "Entradas", "Salidas", "Saldo final"]}
            rows={[flow("7 días", p.days7), flow("30 días", p.days30), flow("91 días", p.days91)]}
          />
          <Rows items={[["Cierre previsto hoy", money(p.todayClosing)]]} />
          {(
            [
              ["Efectivo", p.cash],
              ["Tras reserva", p.available],
            ] as const
          ).map(
            ([name, b]) =>
              b && (
                <div key={name} className="mt-3 text-sm">
                  <strong>{name}</strong> · Mínimo {money(b.minimum)} el {date(b.minimumDate)}
                  <p>
                    {b.firstDeficit
                      ? "Primer déficit el " +
                        date(b.firstDeficit) +
                        " · Faltante máximo " +
                        money(b.maxShortfall)
                      : "Sin déficit en los flujos conocidos"}
                  </p>
                </div>
              ),
          )}
        </Panel>
        <Panel
          className="min-w-0"
          title="Cartera y compromisos"
          description="Vencidos incluidos en el saldo. Los plazos se superponen."
        >
          <Columns
            head={["Concepto", "Saldo", "Vencido", "7 días", "30 días", "Sin fecha"]}
            rows={[
              bucket("Cobros", d.receivables),
              bucket("Proveedores", o.suppliers),
              bucket("Nómina", o.payroll),
            ]}
          />
          <Rows
            items={[
              ["Gastos sin programar", money(o.unscheduled)],
              ["Recurrencias sin importe", String(o.variableCount)],
            ]}
          />
        </Panel>
      </div>
      <PageHeader
        title="Análisis mensual"
        description="El mes solo cambia resultados, equilibrio e IVA mensual."
        actions={
          <label className="text-sm">
            Mes{" "}
            <input
              type="month"
              className="rounded-lg border border-border p-2"
              max={d.today.slice(0, 7)}
              value={d.period}
              onChange={(event) => {
                const m = event.target.value;
                if (event.target.validity.valid) select(m === d.today.slice(0, 7) ? "" : m);
              }}
            />
          </label>
        }
      />
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          className="min-w-0"
          title="Estado de resultados"
          description={labels[r.status] + " · Mes anterior " + labels[r.previous.status].toLowerCase()}
        >
          <Columns
            head={["Concepto", ...periods.map((m) => date(m.period))]}
            rows={[
              metric("Ventas netas", "sales"),
              metric("Costo directo", "directCost"),
              metric("Utilidad bruta", "gross"),
              metric("Margen bruto", "grossMargin", true),
              metric("Gastos generales", "general"),
              metric("Variación laboral", "laborVariance"),
              metric("Cancelaciones", "cancellations"),
              metric("Resultado operativo", "operating"),
              metric("Margen operativo", "operatingMargin", true),
              metric("Antes de ISR estimado", "knownBeforeTax"),
              metric("Antes de ISR definitivo", "finalBeforeTax"),
              metric("Trabajo en proceso", "closingWip"),
            ]}
          />
        </Panel>
        <div className="space-y-4">
          <Panel title="Punto de equilibrio" description={labels[e.status]}>
            <Rows
              items={[
                [
                  e.finalBreakEven === null ? "Umbral estimado" : "Umbral definitivo",
                  money(e.finalBreakEven ?? e.breakEven),
                ],
                ["Contribución", money(e.contribution) + " · " + pct(e.ratePercent)],
                ["Costos variables", money(e.variable)],
                ["Costos fijos", money(e.fixed)],
                ["Faltante / excedente", money(e.shortfall) + " / " + money(e.surplus)],
                ["Margen de seguridad", pct(e.safetyPercent)],
                ["Sin clasificar", String(e.pendingCount)],
                ["Diferencia de conciliación", money(e.residual)],
              ]}
            />
          </Panel>
          <Panel
            title="IVA administrativo"
            description={"En revisión " + v.reviewCount + " · Registros tardíos " + v.lateCount}
          >
            <Rows
              items={[
                ["Cobrado", money(v.collected)],
                ["Acreditable validado", money(v.recoverable)],
                ["Pagado", money(v.paid)],
                ["Pendiente del mes", money(v.pending)],
              ]}
            />
          </Panel>
        </div>
      </div>
    </>
  );
}
