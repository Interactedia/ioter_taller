"use client";
import {receipts} from "./expense-entry";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { request } from "@/lib/api/browser";
import type { MeUser } from "@/lib/auth/navigation";
import { Panel, PageHeader } from "@/components/ui/ds";
import { ApiErrorNotice } from "@/components/ui/error-notice";
import { OperationForm, button, today, type Action } from "./operation-form";
const tabs: Record<string, string> = {
  accounts: "Tesorería",
  receivables: "Cuentas por cobrar",
  payables: "Cuentas por pagar",
  general: "Gastos generales",
  recurring: "Recurrentes",
  occurrences: "Calendario",
  payroll: "Nómina",
  productivity: "Costo laboral",
  loans: "Financiamiento",
  partners: "Socios",
  forecast: "Flujo de caja",
  results: "Resultados",
  equilibrium: "Equilibrio",
  rules: "Clasificaciones",
  vat: "IVA",
};
const adminOnly = ["partners", "payroll", "productivity", "forecast", "results", "equilibrium", "rules"];
const labels: Record<string, string> = {
  CONTRIBUTION: "Aportación",
  WITHDRAWAL: "Retiro",
  BORROW_FROM_PARTNER: "Préstamo recibido",
  REPAY_PARTNER: "Pago al socio",
  LEND_TO_PARTNER: "Préstamo otorgado",
  COLLECT_PRINCIPAL: "Cobro al socio",
  INTEREST_PAID: "Interés pagado",
  INTEREST_RECEIVED: "Interés cobrado",
  BANK: "Banco",
  CASH: "Caja",
  CARD: "Tarjeta",
  CREDIT_LINE: "Línea de crédito",
  PERSONAL_LOAN: "Préstamo personal",
  BANK_LOAN: "Préstamo bancario",
  PENDING: "Pendiente",
  PARTIAL: "Parcial",
  PAID: "Pagado",
  WAITING: "Por confirmar",
  GENERATED: "Generado",
  VOID: "Anulado",
  GENERAL: "General",
  PROJECT: "Proyecto",
  SALE: "Venta",
  PAYROLL: "Nómina",
  MATERIAL: "Materiales",
  HOURS: "Horas",
  RELEASED: "Costo reconocido",
  FIXED: "Fijo",
  VARIABLE: "Variable",
  INTEREST: "Interés",
  FEE: "Comisión",
  PRINCIPAL: "Capital",
  STATEMENT: "Corte",
  CANCELLED: "Cancelación",
  FINANCE: "Financiero",
  MSI: "Meses sin intereses",
  ADDED: "Costo en proceso",
  POST_DELIVERY: "Costo posterior a entrega",
  RESTORED: "Restituido",
  EXCEPTIONAL: "Excepcional",
  MIXED: "Mixto",
};
type Row = {
  receipts?: {id:string; originalName:string;paymentApplicationId:string|null}[];
  id: string;
  name?: string;
  description?: string;
  accountId?: string;
  account?: { name: string };
  amount?: string;
  kind?: string;
  type?: string;
  status?: string;
  sourceId?: string;
  projectId?: string;
  revision?: number;
  opening?: boolean;
  reversalOfId?: string;
  stoppedAt?: string;
  overdue?: boolean;
  outstanding?: string;
  schedule?: { dueDate: string; amount: string }[];
  applications?: { id: string; accountId: string; amount: string; reversalId: string | null }[];
  [key: string]: unknown;
};
type Report = {
  operations?: Row[];
  settlements?: (Row & { reference: string })[];
  items?: Row[];
  total?: number;
  limit?: number;
  balance?: string | null;
  openingDate?: string | null;
  projection?: {
    weekly: {
      from: string;
      to: string;
      incoming: string;
      outgoing: string;
      cash: { final: string };
      available: { final: string };
    }[];
  };
  issues?: { code: string }[];
  pending?: string[];
  [key: string]: unknown;
};
const mx = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
function money(v: unknown) {
  return v == null ? "—" : mx.format(Number(v));
}
const columns: Record<string, Record<string, string>> = {
  salaryDetail: { occurredOn: "Fecha", reason: "Motivo", amount: "Movimiento" },
  partners: { name: "Socio", percentage: "Participación" },
  capital: { occurredOn: "Fecha", kind: "Concepto", amount: "Importe", reason: "Motivo" },
  accounts: { code: "Código", name: "Nombre", type: "Cuenta", creditLimit: "Límite" },
  movements: { occurredOn: "Fecha", reason: "Motivo", amount: "Movimiento" },
  receivables: {
    folio: "Folio",
    customer: "Cliente",
    project: "Proyecto",
    sale: "Venta",
    collected: "Cobrado",
    balance: "Saldo",
    dueDate: "Vence",
    daysOverdue: "Días vencidos",
  },
  payables: {
    description: "Concepto",
    dueDate: "Vence",
    total: "Total",
    paid: "Pagado",
    outstanding: "Saldo",
    status: "Estado",
  },
  general: {
    incurredOn: "Fecha",
    description: "Concepto",
    netAmount: "Neto",
    taxAmount: "IVA",
    receiptType:"Comprobante",
    operatingCost: "Costo",
  },
  recurring: {
    description: "Concepto",
    startsOn: "Inicio",
    intervalMonths: "Cada (meses)",
    stoppedAt: "Detenido",
  },
  occurrences: { description: "Concepto", scheduledOn: "Fecha", dueDate: "Vence", status: "Estado" },
  payroll: {
    name: "Trabajador",
    startsOn: "Desde",
    endsOn: "Hasta",
    dueDate: "Vence",
    amount: "Devengado",
    paid: "Pagado",
    outstanding: "Saldo",
    status: "Estado",
  },
  productivity: {
    name: "Trabajador",
    minutes: "Minutos",
    uncoveredMinutes: "Sin cobertura",
    accrued: "Nómina",
    allocated: "Asignado",
    difference: "Diferencia",
  },
  loans: { account: "Cuenta", kind: "Tipo", debt: "Deuda", creditBalance: "A favor" },
  entries: { kind: "Tipo", dueDate: "Vence", amount: "Importe", minimum: "Mínimo" },
  results: { date: "Fecha", folio: "Proyecto", kind: "Origen", amount: "Importe" },
  equilibrium: { folio: "Proyecto", kind: "Origen", amount: "Importe", fixed: "Fijo", variable: "Variable" },
  rules: { period: "Periodo", kind: "Tipo", revision: "Revisión", reason: "Motivo", evidence: "Evidencia" },
  vat: {
    occurredOn: "Fecha",
    kind: "Origen",
    gross: "Importe",
    vat: "IVA",
    unclassifiedTax: "Por clasificar",
    validated: "Validado",
  },
  forecast: {
    from: "Desde",
    to: "Hasta",
    incoming: "Entradas",
    outgoing: "Salidas",
    closing: "Cierre",
    available: "Disponible",
  },
};
const totals: Record<string, Record<string, string>> = {
  salaryDetail: {
    amount: "Devengado",
    paid: "Pagado",
    outstanding: "Pendiente",
    allocated: "Asignado a proyectos",
    difference: "Diferencia",
  },
  capital: {
    companyOwes: "Deuda con el socio",
    partnerOwes: "Por cobrar al socio",
    contributions: "Aportaciones",
    withdrawals: "Retiros",
    interestPaid: "Interés pagado",
    interestReceived: "Interés recibido",
  },
  receivables: { outstanding: "Por cobrar", overdue: "Vencido", undated: "Sin fecha" },
  movements: { balance: "Saldo actual" },
  results: {
    sales: "Ventas netas",
    directCost: "Costo directo",
    gross: "Utilidad bruta",
    laborVariance: "Variación laboral",
    operating: "Resultado operativo",
    knownBeforeTax: "Antes de ISR estimado",
    finalBeforeTax: "Antes de ISR definitivo",
    closingWip: "En proceso",
  },
  equilibrium: {
    contribution: "Contribución",
    fixed: "Costos fijos",
    variable: "Costos variables",
    breakEven: "Equilibrio estimado",
    finalBreakEven: "Equilibrio definitivo",
    shortfall: "Faltante",
    surplus: "Excedente",
    residual: "Diferencia de conciliación",
  },
  vat: {
    adjustmentTotal: "Ajustes",
    vatCollected: "IVA cobrado",
    validatedRecoverable: "Acreditable validado",
    reserve: "Reserva",
    satPaid: "Pagado al SAT",
    administrativePending: "Pendiente",
    estimatedUnclassifiedTax: "IVA sin clasificar",
  },
};
function cell(row: Row, k: string) {
  const v = row[k];
  if (v == null) return "—";
  if(k==="receiptType")return receipts[v as keyof typeof receipts]??"—";
  if (k === "percentage") return String(v) + " %";
  if (k === "account") return row.account?.name ?? "—";
  if (typeof v === "boolean") return v ? "Sí" : "No";
  if (["kind", "type", "status"].includes(k)) return labels[String(v)] ?? String(v);
  if (
    [
      "project",
      "customer",
      "daysOverdue",
      "period",
      "name",
      "code",
      "description",
      "folio",
      "reason",
      "evidence",
      "minutes",
      "uncoveredMinutes",
      "intervalMonths",
      "revision",
    ].includes(k)
  )
    return String(v);
  if (
    [
      "date",
      "from",
      "to",
      "occurredOn",
      "incurredOn",
      "dueDate",
      "scheduledOn",
      "startsOn",
      "endsOn",
      "stoppedAt",
    ].includes(k)
  )
    return String(v).slice(0, 10).split("-").reverse().join("/");
  return money(v);
}
export function OperationsView({ user }: { user: MeUser }) {
  const admin = user.role === "ADMIN";
  const [tab, setTab] = useState("accounts");
  const [detail, setDetail] = useState<Row>();
  const [action, setAction] = useState<Action>();
  const [note, setNote] = useState("");
  const [page, setPage] = useState(1);
  const [period, setPeriod] = useState(() => today().slice(0, 7));
  const monthly = ["results", "equilibrium", "vat", "productivity"].includes(tab);
  const view = detail
    ? tab === "accounts"
      ? "movements"
      : tab === "partners"
        ? "capital"
        : tab === "payroll"
          ? "salaryDetail"
          : "entries"
    : tab;
  const title = detail ? (detail.name ?? detail.account?.name) : tabs[tab];
  const args = new URLSearchParams({ page: String(page) });
  if (detail) args.set("id", detail.id);
  if (monthly && tab !== "productivity") args.set("period", period);
  if (tab === "productivity") {
    args.set("from", period + "-01");
    const end = new Date(period + "-01T00:00:00Z");
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
    args.set("to", end.toISOString().slice(0, 10));
  }
  const cards = useQuery({
    queryKey: ["operations", user.id, "registered-cards"],
    queryFn: async () => {
      const result: Row[] = [];
      for (let n = 1; ; n++) {
        const batch = await request<Report>("/api/finance/loans?page=" + n);
        if (!batch.items?.length) break;
        result.push(...batch.items);
        if (result.length >= Number(batch.total)) break;
      }
      return result.filter((c) => c.kind === "CARD");
    },
    enabled: view === "payables",
    gcTime: 0,
  });
  const q = useQuery({
    queryKey: ["operations", user.id, view, args.toString()],
    queryFn: () => request<Report>("/api/finance/" + view + "?" + args),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  const d = q.isError ? undefined : q.data;
  const rows: Row[] =
    view === "forecast"
      ? (d?.projection?.weekly.map((w) => ({
          ...w,
          id: w.from,
          closing: w.cash.final,
          available: w.available.final,
        })) ?? [])
      : (d?.operations ?? d?.items ?? []);
  function open(t: string, r?: Row) {
    setTab(t);
    setDetail(r);
    setAction(undefined);
    setNote("");
    setPage(1);
  }
  function act(op: string, label: string, row?: Row, fixed?: Action["fixed"], sub?: string) {
    return (
      <button
        className={button}
        type="button"
        onClick={() => {
          setNote("");
          setAction({
            op,
            title: label,
            target: row?.id,
            fixed,
            sub,
            context: [
              row?.description ?? row?.name ?? row?.account?.name ?? row?.reason,
              row?.outstanding ? "Pendiente " + money(row.outstanding) : "",
              row?.amount ? money(row.amount) : "",
              monthly ? period : "",
            ]
              .filter(Boolean)
              .join(" · "),
          });
          window.scrollTo(0, 0);
        }}
      >
        {label}
      </button>
    );
  }
  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="Operación financiera"
        description="Movimientos en MXN · Fechas de Mérida"
        actions={
          <div className="flex flex-wrap gap-3 text-sm underline">
            <Link href="/projects">Cobros y gastos por proyecto</Link>
            {admin && <Link href="/finance">Dashboard ejecutivo</Link>}
          </div>
        }
      />
      {action ? (
        <OperationForm
          action={action}
          close={(ok) => {
            setAction(undefined);
            setNote(ok ? "Registro confirmado." : "");
          }}
        />
      ) : (
        <>
          <nav aria-label="Operación financiera" className="flex flex-wrap gap-2">
            {Object.entries(tabs)
              .filter(([k]) => admin || !adminOnly.includes(k))
              .map(([k, v]) => (
                <button
                  key={k}
                  className={tab === k ? "rounded-md bg-primary px-3 py-2 text-sm text-white" : button}
                  aria-pressed={tab === k}
                  onClick={() => open(k)}
                >
                  {v}
                </button>
              ))}
          </nav>
          {note && (
            <p role="status" className="rounded-md bg-emerald-50 p-3 text-emerald-900">
              {note}
            </p>
          )}
          <Panel
            title={title}
            description={
              view === "movements"
                ? "Para revertir cobros, pagos, nómina o IVA utiliza su sección de origen."
                : view === "accounts"
                  ? "Abre una cuenta para consultar saldo e historial. La primera apertura fija la fecha de corte."
                  : view === "forecast"
                    ? "Proyección de 13 semanas con flujos conocidos."
                    : undefined
            }
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {detail && (
                  <button className={button} onClick={() => open(tab)}>
                    Volver
                  </button>
                )}
                {monthly && (
                  <label>
                    Mes{" "}
                    <input
                      aria-label="Mes"
                      type="month"
                      value={period}
                      max={today().slice(0, 7)}
                      onChange={(e) => {
                        if (e.target.value && e.target.validity.valid) {
                          setPeriod(e.target.value);
                          setPage(1);
                          setNote("");
                        }
                      }}
                    />
                  </label>
                )}
                {view === "partners" && act("partners", "Nuevo socio")}
                {view === "capital" && act("capital", "Movimiento de socio", detail)}
                {view === "vat" && admin && act("adjust", "Ajustar IVA", undefined, { period })}
                {view === "accounts" && (
                  <>
                    {admin && act("accounts", "Nueva cuenta")}
                    {act("transfer", "Transferir")}
                  </>
                )}
                {view === "movements" &&
                  d &&
                  (d.openingDate
                    ? act("movements", "Ajuste manual", detail)
                    : admin && act("opening", "Registrar apertura", detail))}
                {view === "general" && act("general", "Nuevo gasto")}
                {view === "recurring" && act("recurring", "Nueva recurrencia")}
                {view === "payroll" && act("payroll", "Registrar nómina")}
                {view === "loans" && admin && act("loans", "Vincular financiamiento")}
                {view === "entries" && (
                  <>
                    {detail?.kind === "CARD"
                      ? act("statements", "Registrar corte", detail)
                      : act("principal", "Programar capital", detail)}
                    {act("charges", "Vincular cargo", detail)}
                  </>
                )}
                {view === "vat" && act("settle", "Pagar IVA", undefined, { period })}
                {view === "equilibrium" && (
                  <>
                    {act("categoryRule", "Clasificar categoría", undefined, { scope: "categoryId", period })}
                    {act("workerRule", "Clasificar trabajador", undefined, { scope: "workerId", period })}
                  </>
                )}
                <button className={button} onClick={() => q.refetch()}>
                  Actualizar
                </button>
              </div>
            }
          >
            {q.isError ? (
              <ApiErrorNotice error={q.error} />
            ) : !d ? (
              <p role="status">Consultando…</p>
            ) : (
              <>
                {(d.partial || d.complete === false || d.status === "PARTIAL") && (
                  <p className="mb-3 text-sm text-amber-800">
                    Cifras provisionales · Revisa el periodo y las clasificaciones pendientes.
                  </p>
                )}
                {totals[view] && (
                  <dl className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {Object.entries(totals[view]).map(([k, label]) => (
                      <div key={k} className="rounded-lg bg-slate-50 p-3">
                        <dt className="text-sm text-slate-600">{label}</dt>
                        <dd className="break-words text-lg font-semibold tabular-nums">{money(d[k])}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {view === "vat" &&
                  d.settlements?.map((s) => (
                    <div className="flex flex-wrap items-center gap-2 py-2 text-sm" key={s.id}>
                      Pago al SAT · {s.reference} · {money(s.amount)}{" "}
                      {s.reversalId ? "Revertido" : act("undoVat", "Revertir pago", s)}
                    </div>
                  ))}
                {rows.length === 0 ? (
                  <p className="py-5 text-sm text-muted-foreground">
                    {view === "forecast"
                      ? "Falta configurar la apertura de tesorería."
                      : "Sin registros en esta consulta."}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr>
                          {Object.values(columns[view]).map((k) => (
                            <th key={k} className="whitespace-nowrap p-2">
                              {k}
                            </th>
                          ))}
                          <th aria-label="Acciones" />
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r, i) => (
                          <tr key={i} className="border-t border-border">
                            {Object.keys(columns[view]).map((k) => (
                              <td key={k} className="whitespace-nowrap p-2 tabular-nums">
                                {cell(r, k)}
                                {k === "receiptType" && r.receipts?.filter(f=>!f.paymentApplicationId).map(f=>(
                                  <a key={f.id} className="block underline" download={f.originalName}
                                    href={`/api/general-expenses/${r.id}/receipts/${f.id}`}>{f.originalName}</a>
                                ))}
                                {k === "status" && r.overdue && (
                                  <span className="text-red-700"> · Vencido</span>
                                )}
                              </td>
                            ))}
                            <td className="p-2">
                              <div className="flex flex-wrap gap-1 whitespace-nowrap">
                                {view === "payroll" && (
                                  <button className={button} onClick={() => open(tab, r)}>
                                    Detalle de nómina
                                  </button>
                                )}
                                {view === "payroll" &&
                                  r.status === "PENDING" &&
                                  act("cancelSalary", "Anular nómina", r)}
                                {view === "salaryDetail" &&
                                  !r.reversalOfId &&
                                  !d.operations?.some((o) => o.reversalOfId === r.id) &&
                                  act("reverseSalary", "Revertir pago", detail, undefined, r.id)}
                                {view === "entries" && !!r.schedule?.length && (
                                  <details>
                                    <summary className="cursor-pointer">Calendario</summary>
                                    {r.schedule.map((s) => (
                                      <p key={s.dueDate}>
                                        {s.dueDate.split("-").reverse().join("/")} · {money(s.amount)}
                                      </p>
                                    ))}
                                  </details>
                                )}
                                {view === "entries" && r.inactive === true && <span>Origen anulado</span>}
                                {view === "partners" && act("participation", "Editar porcentaje", r)}
                                {view === "capital" &&
                                  !r.reversedBy &&
                                  !r.reversalOfId &&
                                  act("undoPartner", "Revertir movimiento", detail, undefined, r.id)}
                                {(view === "partners" || view === "accounts" || view === "loans") && (
                                  <button className={button} onClick={() => open(tab, r)}>
                                    {view === "accounts" ? "Saldo e historial" : "Ver detalle"}
                                  </button>
                                )}
                                {view === "movements" &&
                                  !r.opening &&
                                  !r.reversalOfId &&
                                  act("reverse", "Revertir", r)}
                                {view === "general" && act("cancelExpense", "Anular", r)}
                                {view === "recurring" && !r.stoppedAt && act("stop", "Detener", r)}
                                {view === "occurrences" &&
                                  r.status === "WAITING" &&
                                  act("confirm", "Confirmar importe", r)}
                                {view === "receivables" && r.projectId && (
                                  <>
                                    <Link
                                      className="underline"
                                      href={"/projects/" + r.projectId + "?tab=cobros"}
                                    >
                                      Registrar cobro
                                    </Link>
                                    {act(
                                      "terms",
                                      "Fijar vencimiento",
                                      { ...r, id: r.projectId, name: String(r.project) },
                                      { revision: r.revision ?? 0 },
                                    )}
                                  </>
                                )}
                                {view === "payables" && r.projectId && (
                                  <Link className="underline" href={"/projects/" + r.projectId}>
                                    Proyecto
                                  </Link>
                                )}
                                {view === "payables" &&
                                  r.applications
                                    ?.filter((p) => !p.reversalId)
                                    .map((p) => {
                                      const card = cards.data?.find((c) => c.accountId === p.accountId);
                                      return card ? (
                                        <span key={p.id}>
                                          {act("installments", "MSI " + money(p.amount), card, {
                                            applicationId: p.id,
                                          })}
                                        </span>
                                      ) : null;
                                    })}
                                {view === "payables" &&
                                  r.applications
                                    ?.filter((p) => !p.reversalId)
                                    .map((p) => (
                                      <span key={p.id}>
                                        {act(
                                          "unpay",
                                          "Revertir " + money(p.amount),
                                          { ...r, amount: p.amount },
                                          undefined,
                                          p.id,
                                        )}
                                      </span>
                                    ))}
                                {(view === "payables" || view === "payroll") &&
                                  ["PENDING", "PARTIAL"].includes(r.status ?? "") &&
                                  act(view === "payroll" ? "salary" : "pay", "Abonar", r)}
                                {view === "vat" &&
                                  r.sourceId &&
                                  (r.kind === "PROJECT" || r.kind === "GENERAL") &&
                                  act(
                                    r.kind,
                                    "Clasificar IVA",
                                    { ...r, id: r.sourceId },
                                    { revision: r.revision ?? 0 },
                                  )}
                                {view === "equilibrium" &&
                                  r.kind === "GENERAL" &&
                                  act("rules", "Clasificar gasto", r, {
                                    scope: "generalId",
                                    id: r.id,
                                    period,
                                  })}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {d.limit && Number(d.total) > d.limit && (
                  <div className="mt-4 flex items-center gap-3">
                    <button className={button} disabled={page === 1} onClick={() => setPage(page - 1)}>
                      Anterior
                    </button>
                    Página {page}
                    <button
                      className={button}
                      disabled={page * d.limit >= Number(d.total)}
                      onClick={() => setPage(page + 1)}
                    >
                      Siguiente
                    </button>
                  </div>
                )}
              </>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
