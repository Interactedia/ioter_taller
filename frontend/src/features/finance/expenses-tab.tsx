"use client";
import {AccountSelect} from "./account-select";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Ban, CircleCheck, Plus } from "lucide-react";
import { Button, Field, Input, Select, SuccessNote } from "@/components/ui/primitives";
import { DateInput } from "@/components/ui/date-input";
import { Badge, EmptyState, Spinner, Table } from "@/components/ui/table";
import { Stat, Panel } from "@/components/ui/ds";
import { FormDrawer } from "@/components/ui/form-drawer";
import { formatDate, meridaToday } from "@/lib/dates";
import {
  useCreateExpense,
  useExpenses,
  useExpenseCategories,
  useMarkExpensePaid,
  useSuppliers,
  useVoidExpense,
  type Expense,
} from "./hooks";
import { ApiErrorNotice } from "@/components/ui/error-notice";
import { fieldError } from "@/lib/api/errors";


const moneyText = (v: string) => `$${v}`;
const dateText = (d: string) => formatDate(d);
const newClientRequestId = () => crypto.randomUUID();

/** Pestaña Gastos del expediente (FE05). Totales y estados de pago los deriva el
 *  backend; registrar gasto escribe solo el costo incurrido aunque esté impagado. */
export function ExpensesTab({ projectId, canWrite, canPay, canVoid, items, financialSummary, hideList = false }: {
  projectId: string;
  canWrite: boolean;
  canPay: boolean;
  canVoid: boolean;
  items: { id: string; name: string }[];
  financialSummary: { expenseCost: string } | null;
  /** SUPERVISOR: solo su formulario de registro; sin listado ni importes ajenos. */
  hideList?: boolean;
}) {
  const expenses = useExpenses(projectId, !hideList);
  const suppliers = useSuppliers(canWrite);
  const categories = useExpenseCategories(canWrite);
  const voidExpense = useVoidExpense(projectId);
  const markPaid = useMarkExpensePaid(projectId);
  const [dialog, setDialog] = useState<{ expense: Expense; kind: "void" | "paid" } | null>(null);
  const [reason, setReason] = useState("");
  const [paidOn, setPaidOn] = useState(meridaToday());
  const [paymentKey,setPaymentKey]=useState("");
  const [payAccount,setPayAccount]=useState("");
  const [actionError, setActionError] = useState<unknown>(null);
  const [note, setNote] = useState<string | null>(null);
  const today = meridaToday();

  if (!hideList && expenses.isPending) return <Spinner label="Cargando gastos…" />;
  if (expenses.isError) return <ApiErrorNotice error={expenses.error} />;

  const list = expenses.data?.items ?? [];
  const totals = hideList ? null : expenses.data?.totals;

  async function runDialog() {
    if (!dialog) return;
    setActionError(null);
    try {
      if (dialog.kind === "void") {
        if (!reason.trim()) return;
        await voidExpense.mutateAsync({ id: dialog.expense.id, reason: reason.trim() });
        setNote("Gasto anulado. El costo directo se recalculó en el backend.");
      } else {
        await markPaid.mutateAsync({ id: dialog.expense.id, paidOn,clientRequestId:payAccount?paymentKey:undefined,treasuryAccountId:payAccount||undefined });
        setNote("Gasto marcado como pagado.");
      }
      setDialog(null);
      setReason("");
    } catch (e) {
      setActionError(e);
    }
  }

  return (
    <div className="space-y-4">
      {totals && (
        <div className="grid gap-3 sm:grid-cols-3" data-testid="expenses-summary">
          <Stat label="Costo directo (gastos)" value={moneyText(financialSummary?.expenseCost ?? totals.directCost)} emphasis testId="expenses-direct-cost" />
          <Stat label="Pagado" value={moneyText(totals.totalPaid)} testId="expenses-total-paid" />
          <Stat label="Pendiente de pago" value={moneyText(totals.totalPending)} testId="expenses-total-pending" />
        </div>
      )}
      {canWrite && (
        <CreateExpenseForm
          canPay={canPay}
          projectId={projectId}
          items={items}
          suppliers={suppliers.data?.items ?? []}
          categories={categories.data?.items ?? []}
        />
      )}
      {note && <SuccessNote data-testid="expense-action-note">{note}</SuccessNote>}
      {hideList ? null : list.length === 0 ? (
        <EmptyState message="Sin gastos registrados." testId="expenses-empty" />
      ) : (
        <Table head={["Fecha", "Descripción", "Neto", "Impuesto", "Estado", ""]}>
          {list.map((x) => (
            <tr key={x.id}>
              <td className="tnum px-3 py-2 text-sm">{dateText(x.incurredOn)}</td>
              <td className="max-w-[240px] truncate px-3 py-2 text-sm" title={x.description}>{x.description}</td>
              <td className="tnum px-3 py-2 text-sm">{moneyText(x.netAmount)}</td>
              <td className="tnum px-3 py-2 text-sm">{moneyText(x.taxAmount)}</td>
              <td className="px-3 py-2">
                {x.voidedAt ? (
                  <Badge tone="danger">Anulado</Badge>
                ) : x.paymentStatus === "PAID" ? (
                  <Badge tone="success">Pagado</Badge>
                ) : (
                  <Badge tone="warning">{x.paymentStatus==="PARTIAL"?"Parcial · saldo "+moneyText(x.outstanding):"Pendiente"}</Badge>
                )}
              </td>
              <td className="px-3 py-2 text-right">
                {x.voidedAt ? null : (
                  <span className="flex flex-wrap justify-end gap-1">
                    {canPay && x.paymentStatus !== "PAID" && (
                      <Button
                        variant="outline"
                        onClick={() => { setPayAccount("");setPaymentKey(newClientRequestId());setDialog({ expense: x, kind: "paid" }); setPaidOn(today); setActionError(null); }}
                        data-testid={`expense-pay-${x.id}`}
                      >
                        <CircleCheck size={14} aria-hidden />
                        Marcar pagado
                      </Button>
                    )}
                    {canVoid && (
                      <Button
                        variant="outline"
                        onClick={() => { setDialog({ expense: x, kind: "void" }); setReason(""); setActionError(null); }}
                        data-testid={`expense-void-${x.id}`}
                      >
                        <Ban size={14} aria-hidden />
                        Anular
                      </Button>
                    )}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      {dialog && (
        <Panel
          className="max-w-xl"
          title={dialog.kind === "void" ? "Anular gasto" : "Marcar gasto como pagado"}
          description={dialog.kind === "void" ? "Motivo obligatorio; el registro se conserva (no se elimina)." : "Liquida el saldo pendiente de este gasto."}
          bodyClassName="space-y-3"
        >
          {actionError ? <ApiErrorNotice error={actionError} /> : null}
          {dialog.kind === "void" ? (
            <Field label="Motivo de anulación (obligatorio)">
              <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} data-testid="expense-void-reason" />
            </Field>
          ) : (
            <><AccountSelect value={payAccount} onChange={setPayAccount}/>
            <Field label="Fecha de pago" hint="No futura ni anterior al gasto">
              <DateInput
                data-testid="expense-paidon-input"
                value={paidOn}
                max={today}
                onChange={(iso) => setPaidOn(iso)}
              />
            </Field></>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant={dialog.kind === "void" ? "danger" : "primary"}
              busy={voidExpense.isPending || markPaid.isPending}
              disabled={dialog.kind === "void" && !reason.trim()}
              onClick={() => void runDialog()}
              data-testid="expense-dialog-submit"
            >
              {dialog.kind === "void" ? "Anular gasto" : "Registrar pago"}
            </Button>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Volver
            </Button>
          </div>
        </Panel>
      )}
    </div>
  );
}

const createExpenseSchema = z
  .object({
    categoryId: z.string().uuid("Seleccione categoría"),
    description: z.string().min(1, "La descripción es requerida").max(500),
    netAmount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido"),
    taxAmount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido"),
    nonRecoverableTax: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido").or(z.literal("")).optional(),
    incurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
    paid: z.boolean(),
    // "" = sin fecha de pago (campo no pagado); el regex valida solo cuando hay valor.
    paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida").or(z.literal("")).optional(),
    supplierId: z.string().optional(),
    itemId: z.string().optional(),
    reference: z.string().max(200).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.paid && !v.paidOn) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["paidOn"], message: "Indique la fecha de pago" });
    }
    if (v.paidOn && v.paidOn < v.incurredOn) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["paidOn"], message: "La fecha de pago no puede ser anterior a la fecha del gasto" });
    }
  });
type CreateExpenseForm = z.infer<typeof createExpenseSchema>;

function CreateExpenseForm({ projectId, items, suppliers, categories,canPay }: {canPay:boolean;
  projectId: string;
  items: { id: string; name: string }[];
  suppliers: { id: string; name: string }[];
  categories: { id: string; name: string }[];
}) {
  const create = useCreateExpense(projectId);
  const [requestId,setRequestId]=useState("");
  const [account,setAccount]=useState(""); const [due,setDue]=useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [created, setCreated] = useState<string | null>(null);
  const today = meridaToday();
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CreateExpenseForm>({
    resolver: zodResolver(createExpenseSchema),
    defaultValues: { categoryId: "", description: "", netAmount: "", taxAmount: "0.00", incurredOn: today, paid: false, paidOn: "", supplierId: "", itemId: "", reference: "" },
  });
  const paid = watch("paid");
  const incurredOn = watch("incurredOn");
  const paidOn = watch("paidOn");

  async function onSubmit(values: CreateExpenseForm) {
    setError(null);
    try {
      await create.mutateAsync({
        clientRequestId: requestId,
        categoryId: values.categoryId,
        treasuryAccountId: values.paid ? account||undefined:undefined,dueDate:!values.paid?due||undefined:undefined,
        description: values.description,
        netAmount: values.netAmount,
        taxAmount: values.taxAmount,
        incurredOn: values.incurredOn,
        ...(values.nonRecoverableTax ? { nonRecoverableTax: values.nonRecoverableTax } : {}),
        // Gasto no pagado: se omite paidOn según contrato (vacío = pendiente de pago).
        ...(values.paid && values.paidOn ? { paidOn: values.paidOn } : {}),
        ...(values.supplierId ? { supplierId: values.supplierId } : {}),
        ...(values.itemId ? { itemId: values.itemId } : {}),
        ...(values.reference ? { reference: values.reference } : {}),
      });
      reset();
      setAccount("");setDue("");
      setOpen(false);
      setCreated("Gasto registrado. El resumen financiero se actualizó.");
    } catch (e) {
      setError(e);
    }
  }

  if (!open) {
    return (
      <div className="space-y-2">
        {error ? <ApiErrorNotice error={error} /> : null}
        {created && <SuccessNote data-testid="expense-created-note">{created}</SuccessNote>}
        <Button variant="outline" onClick={() => { setRequestId(newClientRequestId()); setCreated(null); setOpen(true); }} data-testid="expenses-new">
          <Plus size={16} aria-hidden />
          Registrar gasto
        </Button>
      </div>
    );
  }

  return (
    <FormDrawer
      open={open}
      title="Registrar gasto"
      description="Costo incurrido aunque esté impagado."
      onClose={() => setOpen(false)}
      onSubmit={handleSubmit(onSubmit)}
      busy={create.isPending || isSubmitting}
      submitLabel="Registrar gasto"
      error={error ? <ApiErrorNotice error={error} /> : null}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Categoría" error={fieldError(create.error, "categoryId") ?? errors.categoryId?.message}>
          <Select data-testid="expense-category" {...register("categoryId")}>
            <option value="">Seleccione…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Proveedor" hint="Opcional">
          <Select data-testid="expense-supplier" {...register("supplierId")}>
            <option value="">Sin proveedor</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Descripción" error={fieldError(create.error, "description") ?? errors.description?.message}>
          <Input data-testid="expense-description" {...register("description")} />
        </Field>
        <Field label="Partida" hint="Opcional: asigna el gasto a una partida" error={fieldError(create.error, "itemId") ?? errors.itemId?.message}>
          <Select data-testid="expense-item" {...register("itemId")}>
            <option value="">Sin partida</option>
            {items.map((i) => (
              <option key={i.id} value={i.id}>{i.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Importe neto" error={fieldError(create.error, "netAmount") ?? errors.netAmount?.message}>
          <Input data-testid="expense-net" inputMode="decimal" {...register("netAmount")} />
        </Field>
        <Field label="Impuesto registrado" error={fieldError(create.error, "taxAmount") ?? errors.taxAmount?.message}>
          <Input data-testid="expense-tax" inputMode="decimal" {...register("taxAmount")} />
        </Field>
        <Field label="Impuesto no recuperable" error={fieldError(create.error, "nonRecoverableTax") ?? errors.nonRecoverableTax?.message} hint="Opcional; solo esta parte entra al costo directo">
          <Input data-testid="expense-nonrecoverable" inputMode="decimal" {...register("nonRecoverableTax")} />
        </Field>
        <Field label="Fecha del gasto" error={fieldError(create.error, "incurredOn") ?? errors.incurredOn?.message}>
          <DateInput
            data-testid="expense-incurredon"
            value={incurredOn || ""}
            max={today}
            invalid={Boolean(errors.incurredOn) || fieldError(create.error, "incurredOn") != null}
            onChange={(iso) => setValue("incurredOn", iso, { shouldValidate: true })}
          />
        </Field>
        {canPay && (paid?<AccountSelect value={account} onChange={setAccount}/>:<Field label="Vencimiento para cuentas por pagar"><DateInput value={due} onChange={setDue}/></Field>)}
        <Field label="¿El gasto ya fue pagado?" htmlFor="expense-paid-toggle">
          <Select
            disabled={!canPay} id="expense-paid-toggle"
            data-testid="expense-paid-toggle"
            value={paid ? "yes" : "no"}
            onChange={(e) => {
              const yes = e.target.value === "yes";
              setValue("paid", yes, { shouldValidate: true });
              // Al marcar pagado, se sugiere hoy; si es anterior al gasto, usa la fecha del gasto.
              if (yes && !paidOn) setValue("paidOn", incurredOn && incurredOn > today ? incurredOn : today, { shouldValidate: true });
            }}
          >
            <option value="no">No</option>
            <option value="yes">Sí</option>
          </Select>
        </Field>
        {paid && (
          <Field label="Fecha de pago" error={fieldError(create.error, "paidOn") ?? errors.paidOn?.message} hint="No anterior al gasto ni futura">
            <DateInput
              data-testid="expense-paidon"
              value={paidOn || ""}
              min={incurredOn || undefined}
              max={today}
              invalid={Boolean(errors.paidOn) || fieldError(create.error, "paidOn") != null}
              onChange={(iso) => setValue("paidOn", iso, { shouldValidate: true })}
            />
          </Field>
        )}
        <Field label="Referencia" error={fieldError(create.error, "reference") ?? errors.reference?.message} hint="Opcional">
          <Input data-testid="expense-reference" {...register("reference")} />
        </Field>
      </div>
    </FormDrawer>
  );
}
