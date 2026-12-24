"use client";
import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { UserPlus } from "lucide-react";
import { Button, Field, Input, Alert } from "@/components/ui/primitives";
import { Badge, EmptyState, Spinner, Table } from "@/components/ui/table";
import { PageHeader, Panel, Toolbar } from "@/components/ui/ds";
import type { MeUser } from "@/lib/auth/navigation";
import { roleHasPermission } from "@/lib/auth/navigation";
import { useCreateWorker, useWorkerList, type Worker } from "./hooks";

const createSchema = z.object({
  name: z.string().min(1, "El nombre es requerido").max(200, "Máximo 200 caracteres"),
  specialty: z.string().max(200, "Máximo 200 caracteres"),
});

type CreateForm = z.infer<typeof createSchema>;

const ERROR_MESSAGES: Record<string, string> = {
  NOT_AUTHENTICATED: "Su sesión expiró. Vuelva a iniciar sesión.",
  CSRF_INVALID: "Token inválido. Recargue la página e inténtelo de nuevo.",
  ORIGIN_NOT_ALLOWED: "Origen no autorizado.",
  INVALID_PAYLOAD: "Datos inválidos. Revise el formulario.",
  UPSTREAM_UNAVAILABLE: "El backend no está disponible.",
  UPSTREAM_TIMEOUT: "El backend no respondió a tiempo.",
};

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: string }).code ?? "";
    const message = (error as { message?: string }).message;
    if (message && !ERROR_MESSAGES[code]) return message;
    return ERROR_MESSAGES[code] ?? "Error inesperado. Inténtelo de nuevo.";
  }
  return "Error inesperado. Inténtelo de nuevo.";
}

export function WorkersView({ user }: { user: MeUser }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const canWrite = roleHasPermission(user.role, "workers:write");
  const { data, isPending, isError, error } = useWorkerList(user.id, { q: query || undefined, limit: 100 });

  const workers = (data as { items?: Worker[] } | undefined)?.items ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trabajadores"
        description="Catálogo de trabajadores del taller. Las tarifas se gestionan en su ficha."
        actions={canWrite ? <NewWorkerButton /> : undefined}
      />

      <Toolbar>
        <form
          className="flex w-full max-w-xl gap-2"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(search.trim());
          }}
        >
          <Input
            type="search"
            placeholder="Buscar por nombre o especialidad"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Buscar trabajadores"
            data-testid="workers-search"
            className="flex-1"
          />
          <Button type="submit" variant="outline" data-testid="workers-search-submit">
            Buscar
          </Button>
        </form>
      </Toolbar>

      {isPending && <Spinner />}
      {isError && (
        <Alert severity="error" data-testid="workers-error">
          {errorText(error)}
        </Alert>
      )}
      {!isPending && !isError && workers.length === 0 && (
        <EmptyState message="Sin trabajadores todavía. Cree el primero para comenzar." testId="workers-empty" />
      )}
      {!isPending && !isError && workers.length > 0 && (
        <Table head={["Nombre", "Especialidad", "Estado"]}>
          {workers.map((w) => (
            <tr key={w.id} className="hover:bg-muted/60 transition-colors duration-150">
              <td className="px-3 py-3">
                <Link
                  href={`/workers/${w.id}`}
                  className="font-semibold underline decoration-border underline-offset-4 transition-colors duration-150 hover:decoration-accent"
                  data-testid="worker-name-link"
                >
                  {w.name}
                </Link>
              </td>
              <td className="text-muted-foreground px-3 py-3">{w.specialty ?? "—"}</td>
              <td className="px-3 py-3">
                {w.active ? <Badge tone="success">Activo</Badge> : <Badge tone="muted">Inactivo</Badge>}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function NewWorkerButton() {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button onClick={() => setOpen(true)} data-testid="workers-new-button">
        <UserPlus size={16} aria-hidden />
        Nuevo trabajador
      </Button>
    );
  }
  return <NewWorkerForm onDone={() => setOpen(false)} />;
}

function NewWorkerForm({ onDone }: { onDone: () => void }) {
  const create = useCreateWorker();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { name: "", specialty: "" },
  });

  async function onSubmit(values: CreateForm) {
    setError(null);
    try {
      await create.mutateAsync({
        name: values.name,
        specialty: values.specialty || undefined,
      });
      onDone();
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <Panel
      className="max-w-xl"
      title="Nuevo trabajador"
      description="Nombre y especialidad; la tarifa se registra después."
      bodyClassName="space-y-4"
    >
      <form onSubmit={handleSubmit(onSubmit)} data-testid="worker-create-form" noValidate>
        {error && <Alert severity="error">{error}</Alert>}
        <div className="space-y-4">
          <Field label="Nombre *" error={errors.name?.message}>
            <Input
              data-testid="worker-name-input"
              aria-invalid={errors.name ? true : undefined}
              {...register("name")}
            />
          </Field>
          <Field label="Especialidad" error={errors.specialty?.message} hint="Opcional">
            <Input data-testid="worker-specialty-input" {...register("specialty")} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" busy={isSubmitting || create.isPending} data-testid="worker-create-submit">
              Crear trabajador
            </Button>
            <Button type="button" variant="ghost" onClick={onDone}>
              Cancelar
            </Button>
          </div>
        </div>
      </form>
    </Panel>
  );
}
