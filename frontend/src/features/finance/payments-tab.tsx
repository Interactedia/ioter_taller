"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Ban, CircleCheck, Plus } from "lucide-react";
import { Button, Field, Input, Select, Alert, SuccessNote } from "@/components/ui/primitives";
import { Badge, EmptyState, Spinner, Table } from "@/components/ui/table";
import { Stat, Panel } from "@/components/ui/ds";
import { useCreatePayment, usePayments, useVoidPayment, type Payment } from "./hooks";

const PAYMENT_METHODS: Record<Payment["method"], string> = {
  TRANSFER: "Transferencia",
  CASH: "Efectivo",
  CARD: "Tarjeta",
  OTHER: "Otro",
};

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "NOT_AUTHENTICATED") return "Su sesión expiró. Vuelva a iniciar sesión.";
    if (code === "CSRF_INVALID") return "Token inválido. Recargue la página.";
    if (code === "ORIGIN_NOT_ALLOWED") return "Origen no autorizado.";
    if (code === "INVALID_PAYLOAD") return "Datos inválidos. Revise el formulario.";
    if (code === "UPSTREAM_UNAVAILABLE") return "El backend no está disponible.";
    if (code === "UPSTREAM_TIMEOUT") return "El backend no respondió a tiempo.";
    if ((error as { status?: number }).status === 403) return "Su rol no permite esta operación financiera.";
    const message = (error as { message?: string }).message;
    if (message) return message;
  }
  return "Error inesperado. Inténtelo de nuevo.";
}

function moneyText(v: string): string {
  return `$${v}`;
}

function dateText(d: string): string {
  return d.slice(0, 10);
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
  const [actionError, setActionError] = useState<string | null>(null);
  const [voided, setVoided] = useState<string | null>(null);

  if (payments.isPending) return <Spinner label="Cargando cobros…" />;
  if (payments.isError) return <Alert severity="error">{errorText(payments.error)}</Alert>;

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
      setActionError(errorText(e));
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
          {actionError && <Alert severity="error">{actionError}</Alert>}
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
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreatePaymentForm>({
    resolver: zodResolver(createPaymentSchema),
    defaultValues: { amount: "", paidOn: today, method: "TRANSFER", reference: "" },
  });

  async function onSubmit(values: CreatePaymentForm) {
    setError(null);
    try {
      await create.mutateAsync({
        clientRequestId: newClientRequestId(),
        amount: values.amount,
        paidOn: values.paidOn,
        method: values.method,
        reference: values.reference || undefined,
      });
      reset();
      setOpen(false);
      setCreated("Cobro registrado. El resumen financiero se actualizó.");
    } catch (e) {
      setError(errorText(e));
    }
  }

  if (!open) {
    return (
      <div className="space-y-2">
        {error && <Alert severity="error">{error}</Alert>}
        {created && <SuccessNote data-testid="payment-created-note">{created}</SuccessNote>}
        <Button variant="outline" onClick={() => { setCreated(null); setOpen(true); }} data-testid="payments-new">
          <Plus size={16} aria-hidden />
          Registrar cobro
        </Button>
      </div>
    );
  }

  return (
    <Panel className="max-w-2xl" title="Registrar cobro" description="Anticipo, abono o liquidación; idempotente." bodyClassName="space-y-4">
      <form onSubmit={handleSubmit(onSubmit)} data-testid="payment-form" noValidate>
        {error && <Alert severity="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Importe" error={errors.amount?.message}>
            <Input data-testid="payment-amount" inputMode="decimal" {...register("amount")} />
          </Field>
          <Field label="Fecha" error={errors.paidOn?.message}>
            <Input data-testid="payment-paidon" type="date" max={today} {...register("paidOn")} />
          </Field>
          <Field label="Método">
            <Select data-testid="payment-method" {...register("method")}>
              {Object.entries(PAYMENT_METHODS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Referencia" error={errors.reference?.message} hint="Opcional">
            <Input data-testid="payment-reference" {...register("reference")} />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="submit" busy={create.isPending || isSubmitting} data-testid="payment-submit">
            <CircleCheck size={16} aria-hidden />
            Registrar cobro
          </Button>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
        </div>
      </form>
    </Panel>
  );
}
