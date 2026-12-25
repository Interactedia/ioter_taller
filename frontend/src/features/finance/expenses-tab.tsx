"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Ban, CircleCheck, Plus } from "lucide-react";
import { Button, Field, Input, Select, Alert, SuccessNote } from "@/components/ui/primitives";
import { Badge, EmptyState, Spinner, Table } from "@/components/ui/table";
import { Stat, Panel } from "@/components/ui/ds";
import { FormDrawer } from "@/components/ui/form-drawer";
import { formatDate } from "@/lib/dates";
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
  const [paidOn, setPaidOn] = useState(new Date().toISOString().slice(0, 10));
  const [actionError, setActionError] = useState<unknown>(null);
  const [note, setNote] = useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  if (expenses.isPending) return <Spinner label="Cargando gastos…" />;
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
        await markPaid.mutateAsync({ id: dialog.expense.id, paidOn });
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
                  <Badge tone="warning">Pendiente</Badge>
                )}
              </td>
              <td className="px-3 py-2 text-right">
                {x.voidedAt ? null : (
                  <span className="flex flex-wrap justify-end gap-1">
                    {canPay && x.paymentStatus === "PENDING" && (
                      <Button
                        variant="outline"
                        onClick={() => { setDialog({ expense: x, kind: "paid" }); setPaidOn(today); setActionError(null); }}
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
          description={dialog.kind === "void" ? "Motivo obligatorio; el registro se conserva (no se elimina)." : "Registra el pago total; no modifica importes."}
          bodyClassName="space-y-3"
        >
          {actionError ? <ApiErrorNotice error={actionError} /> : null}
          {dialog.kind === "void" ? (
            <Field label="Motivo de anulación (obligatorio)">
              <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} data-testid="expense-void-reason" />
            </Field>
          ) : (
            <Field label="Fecha de pago" hint="No futura ni anterior al gasto">
              <Input type="date" max={today} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} data-testid="expense-paidon-input" />
            </Field>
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

const createExpenseSchema = z.object({
  categoryId: z.string().uuid("Seleccione categoría"),
  description: z.string().min(1, "La descripción es requerida").max(500),
  netAmount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido"),
  taxAmount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido"),
  nonRecoverableTax: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido").optional(),
  incurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida").optional(),
  supplierId: z.string().optional(),
  itemId: z.string().optional(),
  reference: z.string().max(200).optional(),
});
type CreateExpenseForm = z.infer<typeof createExpenseSchema>;

function CreateExpenseForm({ projectId, items, suppliers, categories }: {
  projectId: string;
  items: { id: string; name: string }[];
  suppliers: { id: string; name: string }[];
  categories: { id: string; name: string }[];
}) {
  const create = useCreateExpense(projectId);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [created, setCreated] = useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateExpenseForm>({
    resolver: zodResolver(createExpenseSchema),
    defaultValues: { categoryId: "", description: "", netAmount: "", taxAmount: "0.00", incurredOn: today, supplierId: "", itemId: "", reference: "" },
  });

  async function onSubmit(values: CreateExpenseForm) {
    setError(null);
    try {
      await create.mutateAsync({
        clientRequestId: newClientRequestId(),
        categoryId: values.categoryId,
        description: values.description,
        netAmount: values.netAmount,
        taxAmount: values.taxAmount,
        incurredOn: values.incurredOn,
        ...(values.nonRecoverableTax ? { nonRecoverableTax: values.nonRecoverableTax } : {}),
        ...(values.paidOn ? { paidOn: values.paidOn } : {}),
        ...(values.supplierId ? { supplierId: values.supplierId } : {}),
        ...(values.itemId ? { itemId: values.itemId } : {}),
        ...(values.reference ? { reference: values.reference } : {}),
      });
      reset();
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
        <Button variant="outline" onClick={() => { setCreated(null); setOpen(true); }} data-testid="expenses-new">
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
      description="Costo incurrido aunque esté impagado; idempotente."
      onClose={() => setOpen(false)}
      onSubmit={handleSubmit(onSubmit)}
      busy={create.isPending || isSubmitting}
      submitLabel="Registrar gasto"
      error={error ? <ApiErrorNotice error={error} /> : null}
    >
      {error ? <ApiErrorNotice error={error} /> : null}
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
        <Field label="Fecha incurrido" error={fieldError(create.error, "incurredOn") ?? errors.incurredOn?.message}>
          <Input data-testid="expense-incurredon" type="date" max={today} {...register("incurredOn")} />
        </Field>
        <Field label="Pagado el" error={fieldError(create.error, "paidOn") ?? errors.paidOn?.message} hint="Opcional; vacío = pendiente de pago">
          <Input data-testid="expense-paidon" type="date" min={undefined} {...register("paidOn")} />
        </Field>
        <Field label="Referencia" error={fieldError(create.error, "reference") ?? errors.reference?.message} hint="Opcional">
          <Input data-testid="expense-reference" {...register("reference")} />
        </Field>
      </div>
    </FormDrawer>
  );
}
