"use client";
import {AccountSelect} from "./account-select";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Ban, Plus } from "lucide-react";
import { Button, Field, Input, Select, Alert, SuccessNote } from "@/components/ui/primitives";
import { Badge, EmptyState, Spinner, Table } from "@/components/ui/table";
import { Stat, Panel } from "@/components/ui/ds";
import { FormDrawer } from "@/components/ui/form-drawer";
import { DateInput } from "@/components/ui/date-input";
import { formatDate, meridaToday } from "@/lib/dates";
import { useCreatePayment, usePayments, useVoidPayment, type Payment } from "./hooks";
import { ApiErrorNotice } from "@/components/ui/error-notice";
import { fieldError } from "@/lib/api/errors";

const PAYMENT_METHODS: Record<Payment["method"], string> = {
  TRANSFER: "Transferencia",
  CASH: "Efectivo",
  CARD: "Tarjeta",
  OTHER: "Otro",
};


function moneyText(v: string): string {
  return `$${v}`;
}

function dateText(d: string): string {
  return formatDate(d);
}

function newClientRequestId(): string {
  return crypto.randomUUID();
}

/** Pestaña Cobros del expediente (FE05). Totales y saldo los calcula el backend;
 *  la UI solo los muestra. Idempotencia por clientRequestId conservada ante reintentos. */
export function PaymentsTab({ projectId, canWrite, canVoid, financialSummary }: {
  projectId: string;
  canWrite: boolean;
  canVoid: boolean;
  financialSummary: { collected: string; receivable: string } | null;
}) {
  const payments = usePayments(projectId, true);
  const voidPayment = useVoidPayment(projectId);
  const [voidTarget, setVoidTarget] = useState<Payment | null>(null);
  const [reason, setReason] = useState("");
  const [actionError, setActionError] = useState<unknown>(null);
  const [voided, setVoided] = useState<string | null>(null);

  if (payments.isPending) return <Spinner label="Cargando cobros…" />;
  if (payments.isError) return <ApiErrorNotice error={payments.error} />;

  const list = payments.data?.items ?? [];
  const live = list.filter((p) => !p.voidedAt);
  const totalCollected = financialSummary?.collected ?? null;
  const receivable = financialSummary?.receivable ?? null;

  async function doVoid() {
    if (!voidTarget || !reason.trim()) return;
    setActionError(null);
    try {
      await voidPayment.mutateAsync({ id: voidTarget.id, reason: reason.trim() });
      setVoided(`Cobro anulado. El saldo se recalculó en el backend.`);
      setVoidTarget(null);
      setReason("");
    } catch (e) {
      setActionError(e);
    }
  }

  return (
    <div className="space-y-4">
      {financialSummary && (
        <div className="grid gap-3 sm:grid-cols-2" data-testid="payments-summary">
          <Stat label="Total cobrado" value={moneyText(totalCollected ?? "0.00")} emphasis testId="payments-collected" />
          <Stat label="Saldo pendiente" value={moneyText(receivable ?? "0.00")} testId="payments-receivable" />
        </div>
      )}
      {canWrite && <CreatePaymentForm projectId={projectId} />}
      {voided && <SuccessNote data-testid="payment-voided-note">{voided}</SuccessNote>}
      {list.length === 0 ? (
        <EmptyState message="Sin cobros registrados." testId="payments-empty" />
      ) : (
        <>
        <Table head={["Fecha", "Importe", "Método", "Referencia", "Estado", ""]}>
            {list.map((p) => (
              <tr key={p.id} className="border-border border-t">
                <td className="tnum px-3 py-2 text-sm">{dateText(p.paidOn)}</td>
                <td className="tnum px-3 py-2 text-sm font-semibold">{moneyText(p.amount)}</td>
                <td className="px-3 py-2 text-sm">{PAYMENT_METHODS[p.method]}</td>
                <td className="px-3 py-2 text-sm">{p.reference ?? "—"}</td>
                <td className="px-3 py-2">
                  {p.voidedAt ? (
                    <Badge tone="danger">Anulado</Badge>
                  ) : (
                    <Badge tone="success">Vigente</Badge>
                  )}
                </td>
                <td className="px-3 py-2 text-right">
                  {canVoid && !p.voidedAt && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setVoidTarget(p);
                        setReason("");
                        setActionError(null);
                      }}
                      data-testid={`payment-void-${p.id}`}
                    >
                      <Ban size={14} aria-hidden />
                      Anular
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
          <p className="text-muted-foreground px-3 pb-3 pt-1 text-xs">
            {live.length} cobro(s) vigente(s) de {list.length} registrado(s).
          </p>
        </>
      )}
      {voidTarget && (
        <Panel className="max-w-xl" title="Anular cobro" description="Motivo obligatorio; el movimiento se conserva (no se elimina)." bodyClassName="space-y-3">
          {actionError ? <ApiErrorNotice error={actionError} /> : null}
          <Field label="Motivo de anulación (obligatorio)">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} data-testid="payment-void-reason" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" busy={voidPayment.isPending} disabled={!reason.trim()} onClick={() => void doVoid()} data-testid="payment-void-submit">
              Anular cobro
            </Button>
            <Button variant="ghost" onClick={() => setVoidTarget(null)}>
              Volver
            </Button>
          </div>
        </Panel>
      )}
    </div>
  );
}

const createPaymentSchema = z.object({
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido (decimal no negativo)"),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
  method: z.enum(["TRANSFER", "CASH", "CARD", "OTHER"]),
  reference: z.string().max(200).optional(),
});
type CreatePaymentForm = z.infer<typeof createPaymentSchema>;

function CreatePaymentForm({ projectId }: { projectId: string }) {
  const create = useCreatePayment(projectId);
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
  } = useForm<CreatePaymentForm>({
    resolver: zodResolver(createPaymentSchema),
    defaultValues: { amount: "", paidOn: today, method: "TRANSFER", reference: "" },
  });
  const paidOn = watch("paidOn");
  const [requestId,setRequestId]=useState("");
  const [account,setAccount]=useState("");

  async function onSubmit(values: CreatePaymentForm) {
    setError(null);
    try {
      await create.mutateAsync({
        clientRequestId: requestId,
        amount: values.amount,
        treasuryAccountId:account||undefined,
        paidOn: values.paidOn,
        method: values.method,
        reference: values.reference || undefined,
      });
      reset();
      setOpen(false);
      setAccount("");
      setCreated("Cobro registrado. El resumen financiero se actualizó.");
    } catch (e) {
      setError(e);
    }
  }

  if (!open) {
    return (
      <div className="space-y-2">
        {error ? <ApiErrorNotice error={error} /> : null}
        {created && <SuccessNote data-testid="payment-created-note">{created}</SuccessNote>}
        <Button variant="outline" onClick={() => { setRequestId(newClientRequestId()); setCreated(null); setOpen(true); }} data-testid="payments-new">
          <Plus size={16} aria-hidden />
          Registrar cobro
        </Button>
      </div>
    );
  }

  return (
    <FormDrawer
      open={open}
      title="Registrar cobro"
      description="Anticipo, abono o liquidación."
      onClose={() => setOpen(false)}
      onSubmit={handleSubmit(onSubmit)}
      busy={create.isPending || isSubmitting}
      submitLabel="Registrar cobro"
      error={error ? <ApiErrorNotice error={error} /> : null}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Importe" error={fieldError(create.error, "amount") ?? errors.amount?.message}>
          <Input data-testid="payment-amount" inputMode="decimal" {...register("amount")} />
        </Field>
        <Field label="Fecha" error={fieldError(create.error, "paidOn") ?? errors.paidOn?.message}>
          <DateInput
            data-testid="payment-paidon"
            value={paidOn || ""}
            max={today}
            invalid={Boolean(errors.paidOn) || fieldError(create.error, "paidOn") != null}
            onChange={(iso) => setValue("paidOn", iso, { shouldValidate: true })}
          />
        </Field>
        <AccountSelect value={account} onChange={setAccount} receiving/>
        <Field label="Método">
          <Select data-testid="payment-method" {...register("method")}>
            {Object.entries(PAYMENT_METHODS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Referencia" error={fieldError(create.error, "reference") ?? errors.reference?.message} hint="Opcional">
          <Input data-testid="payment-reference" {...register("reference")} />
        </Field>
      </div>
    </FormDrawer>
  );
}
