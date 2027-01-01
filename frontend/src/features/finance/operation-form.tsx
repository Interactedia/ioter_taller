"use client";
import {useExpenseEntry} from "./expense-entry";
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { request, ApiError } from "@/lib/api/browser";
import { Options } from "./account-select";
import { Panel } from "@/components/ui/ds";
import { DateInput } from "@/components/ui/date-input";
export const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Merida" }).format(new Date());
type Field = [string, string, string?, string?];
const amount: Field = ["amount", "Importe", "money"],
  reason: Field = ["reason", "Motivo"],
  account: Field = ["accountId", "Cuenta", "accounts"],
  due: Field = ["dueDate", "Vencimiento", "date"],
  when: Field = ["occurredOn", "Fecha", "date"],
  reference: Field = ["reference", "Referencia"],
  start: Field = ["startsOn", "Inicio", "date"];
const pay = [account, amount, when, reason],
  sums: Field[] = [
    ["netAmount", "Neto", "money"],
    ["taxAmount", "IVA", "money", "0"],
    ["nonRecoverableTax", "IVA no recuperable", "money", "0"],
  ];
const cost: Field[] = [
  ["description", "Concepto"],
  ["categoryId", "Categoría", "categories"],
];
const loanTypes = "CARD:Tarjeta|CREDIT_LINE:Línea de crédito";
const vat: Field[] = [
  ["vatAmount", "IVA total del comprobante", "money"],
  ["nonRecoverableVat", "IVA no recuperable", "money", "0"],
  ["validated", "Validación", "true:Validado|false:Pendiente"],
  reason,
  reference,
];
const rule: Field[] = [
  ["kind", "Clasificación", "FIXED:Fijo|VARIABLE:Variable"],
  ["revision", "Revisión vigente", "number", "0"],
  reason,
  ["evidence", "Evidencia"],
];
const forms: Record<string, Field[]> = {
  partners: [["name", "Socio"], ["percentage", "Participación (%)", "money"], reason],
  participation: [["percentage", "Participación (%)", "money"], reason],
  capital: [
    [
      "kind",
      "Concepto",
      "CONTRIBUTION:Aportación|WITHDRAWAL:Retiro|BORROW_FROM_PARTNER:Préstamo recibido del socio|REPAY_PARTNER:Pago de capital al socio|LEND_TO_PARTNER:Préstamo otorgado al socio|COLLECT_PRINCIPAL:Cobro de capital al socio|INTEREST_PAID:Interés pagado|INTEREST_RECEIVED:Interés recibido",
    ],
    ...pay,
  ],
  undoPartner: [when, reason],
  adjust: [
    ["kind", "Concepto", "IVA_WITHHELD:IVA retenido|PRIOR_BALANCE:Saldo anterior|OTHER:Otro"],
    ["amount", "Ajuste con signo", "signed"],
    reference,
    reason,
  ],
  undoVat: [when, reason],
  accounts: [
    ["code", "Código"],
    ["name", "Nombre"],
    ["type", "Tipo", "BANK:Banco|CASH:Caja|" + loanTypes],
    ["creditLimit", "Límite de crédito (solo crédito)", "money?"],
  ],
  opening: [["amount", "Saldo inicial (deuda negativa)", "signed"], when, reason],
  movements: [["amount", "Ajuste con signo (+ entrada, − salida)", "signed"], when, reason],
  transfer: [
    ["sourceId", "Origen", "accounts"],
    ["destinationId", "Destino", "accounts"],
    amount,
    when,
    reason,
  ],
  reverse: [when, reason],
  terms: [due, reason],
  installments: [["months", "Meses", "number", "3"], due],
  pay,
  unpay: [when, reason],
  general: [
    ...cost,
    ["supplierId", "Proveedor opcional", "suppliers?"],
    ...sums,
    ["incurredOn", "Fecha del gasto", "date"],
    due,
    ["treasuryAccountId", "Cuenta si se paga ahora", "accounts?"],
    ["paidOn", "Fecha de pago si ya se pagó", "date?"],
  ],
  cancelSalary: [reason],
  reverseSalary: [when, reason],
  cancelExpense: [reason],
  recurring: [
    ...cost,
    start,
    ["intervalMonths", "Frecuencia", "1:Mensual|2:Bimestral|3:Trimestral|12:Anual"],
    ["dueDays", "Días hasta vencer", "number", "0"],
    ["mode", "Importe", "fixed:Fijo|variable:Confirmar cada periodo"],
    ...sums,
  ],
  confirm: sums,
  stop: [reason],
  payroll: [["workerId", "Trabajador", "workers"], start, ["endsOn", "Fin", "date"], due, amount, reason],
  salary: pay,
  loans: [
    account,
    ["kind", "Financiamiento", loanTypes + "|BANK_LOAN:Préstamo bancario|PERSONAL_LOAN:Préstamo personal"],
  ],
  principal: [amount, due],
  statements: [
    ["cutoff", "Fecha de corte", "date"],
    due,
    ["minimum", "Pago mínimo", "money"],
    ["noInterestPayment", "Pago para no generar intereses", "money"],
  ],
  charges: [
    ["payableId", "Obligación por intereses o comisión", "payables"],
    ["kind", "Cargo", "INTEREST:Interés|FEE:Comisión"],
  ],
  settle: [...pay, reference],
  PROJECT: vat,
  GENERAL: vat,
  categoryRule: [["id", "Categoría", "categories"], ...rule],
  workerRule: [["id", "Trabajador", "workers"], ...rule],
  rules: rule,
};
export type Action = {
  op: string;
  title: string;
  target?: string;
  sub?: string;
  fixed?: Record<string, string | number>;
  context?: string;
};
export const button =
  "rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-slate-100 disabled:opacity-50";
export function OperationForm({ action: a, close }: { action: Action; close: (saved: boolean) => void }) {
  const qc = useQueryClient(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [mode, setMode] = useState("fixed");
  const [dates, setDates] = useState<Record<string, string>>({});
  const lock = useRef(false),
    retry = useRef({ payload: "", key: "" });
  const entry=useExpenseEntry();
  const retryFiles=entry.recovery(()=>close(true));
  if(retryFiles)return retryFiles;
  const fields = forms[a.op].filter((f) => a.op !== "recurring" || mode === "fixed" || !sums.includes(f));
  return (
    <Panel title={a.title} description={a.context}>
      <form
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (lock.current) return;
          const form = new FormData(e.currentTarget);
          const input: Record<string, unknown> = { ...a.fixed };
          for (const [key, label, type = "text"] of fields) {
            if(a.op==="general" && sums.some(f=>f[0]===key))continue;
            const val = (
              type.startsWith("date")
                ? (dates[key] ?? (type === "date" ? today() : ""))
                : String(form.get(key) ?? "")
            ).trim();
            if (!val) {
              if (type.endsWith("?")) continue;
              setError("Falta " + label);
              return;
            }
            if (key !== "mode")
              input[key] =
                type === "number" || key === "intervalMonths"
                  ? Number(val)
                  : key === "validated"
                    ? val === "true"
                    : val;
          }
          if(a.op==="general"){if(!entry.input){setError(entry.error);return} Object.assign(input,entry.input)}
          if (a.op === "general" && Boolean(input.paidOn) !== Boolean(input.treasuryAccountId)) {
            setError("Indica cuenta y fecha de pago juntas o deja ambas vacías.");
            return;
          }
          if (a.op === "recurring" && mode === "fixed") {
            input.fixed = Object.fromEntries(sums.map(([k]) => [k, input[k]]));
            for (const [k] of sums) delete input[k];
          }
          if (a.op === "transfer" && input.sourceId === input.destinationId) {
            setError("Selecciona cuentas distintas.");
            return;
          }
          if (
            a.op === "accounts" &&
            ["CARD", "CREDIT_LINE"].includes(String(input.type)) !== !!input.creditLimit
          ) {
            setError("El límite es obligatorio únicamente para tarjetas y líneas de crédito.");
            return;
          }
          const op = a.op.endsWith("Rule") ? "rules" : a.op;
          const payload = JSON.stringify(input);
          if (
            [
              "reverseSalary",
              "capital",
              "undoPartner",
              "adjust",
              "undoVat",
              "opening",
              "movements",
              "transfer",
              "reverse",
              "pay",
              "unpay",
              "general",
              "recurring",
              "payroll",
              "salary",
              "principal",
              "installments",
              "statements",
              "charges",
              "settle",
            ].includes(op)
          ) {
            if (retry.current.payload !== payload) retry.current = { payload, key: crypto.randomUUID() };
            input.clientRequestId = retry.current.key;
          }
          lock.current = true;
          setBusy(true);
          setError("");
          try {
            const saved=await request<{id:string}>(
              "/api/finance/" + op + (a.target ? "?id=" + a.target + (a.sub ? "&op=" + a.sub : "") : ""),
              { method: "POST", body: JSON.stringify(input) },
            );
            await qc.invalidateQueries({
              predicate: (q) =>
                [
                  "operations",
                  "financial-options",
                  "dashboard",
                  "expenses",
                  "payments",
                  "financial-summary",
                  "projects",
                ].includes(String(q.queryKey[0])),
            });
            if(op==="general" && !await entry.attach(saved.id))return;
            close(true);
          } catch (err) {
            setError(
              err instanceof ApiError
                ? err.message
                : "No se confirmó el registro. Reintenta sin cambiar los datos.",
            );
          } finally {
            lock.current = false;
            setBusy(false);
          }
        }}
      >
        {fields.map(([key, label, type = "text", initial]) => {
          if(a.op==="general" && sums.some(f=>f[0]===key))return key==="netAmount"?<div key={key} className="col-span-full">{entry.fields}</div>:null;
          const kind = type.replace("?", ""),
            required = !type.endsWith("?");
          const cls = "mt-1 block min-h-11 w-full rounded-md border border-border bg-white px-2 text-sm";
          return (
            <div key={key} className="min-w-0 text-sm">
              <label htmlFor={"op-" + key}>{label}</label>
              {kind === "date" ? (
                <DateInput
                  id={"op-" + key}
                  value={dates[key] ?? (required ? today() : "")}
                  onChange={(v) => setDates((s) => ({ ...s, [key]: v }))}
                />
              ) : kind.includes("|") ||
                ["accounts", "categories", "suppliers", "workers", "payables"].includes(kind) ? (
                <select
                  className={cls}
                  id={"op-" + key}
                  name={key}
                  required={required}
                  onChange={(e) => {
                    if (key === "mode") setMode(e.target.value);
                  }}
                >
                  {kind.includes("|") ? (
                    kind.split("|").map((pair) => {
                      const [k, v] = pair.split(":");
                      return (
                        <option value={k} key={k}>
                          {v}
                        </option>
                      );
                    })
                  ) : (
                    <Options resource={kind} />
                  )}
                </select>
              ) : (
                <input
                  id={"op-" + key}
                  className={cls}
                  name={key}
                  required={required}
                  defaultValue={initial}
                  type={kind === "number" ? "number" : "text"}
                  min={0}
                  inputMode={kind === "money" ? "decimal" : undefined}
                  pattern={
                    kind === "money"
                      ? "[0-9]+([.][0-9]{1,2})?"
                      : kind === "signed"
                        ? "-?[0-9]+([.][0-9]{1,2})?"
                        : undefined
                  }
                />
              )}
            </div>
          );
        })}
        {error && (
          <p role="alert" className="col-span-full text-red-700">
            {error}
          </p>
        )}
        <div className="col-span-full flex gap-3">
          <button disabled={busy} className="rounded-md bg-primary px-4 py-2 text-sm text-white">
            {busy ? "Guardando…" : "Confirmar registro"}
          </button>
          <button disabled={busy} type="button" className={button} onClick={() => close(false)}>
            Cancelar
          </button>
        </div>
      </form>
    </Panel>
  );
}
