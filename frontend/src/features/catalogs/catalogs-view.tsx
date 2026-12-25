"use client";
import { useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Archive, Pencil, Plus, X } from "lucide-react";
import { Button, Field, Input, Alert } from "@/components/ui/primitives";
import { Badge, EmptyState, Spinner, Table } from "@/components/ui/table";
import { PageHeader, Panel } from "@/components/ui/ds";
import { roleHasPermission, type MeUser } from "@/lib/auth/navigation";
import type { Template } from "./hooks";
import {
  useArchiveExpenseCategory,
  useArchiveSupplier,
  useArchiveTemplate,
  useCreateExpenseCategory,
  useCreateSupplier,
  useCreateTemplate,
  useExpenseCategoryList,
  useReplaceTemplateStages,
  useSupplierList,
  useTemplateListAdmin,
  useUpdateExpenseCategory,
  useUpdateSupplier,
  useUpdateTemplate,
  type ExpenseCategory,
  type Supplier,
} from "./hooks";

const ERROR_MESSAGES: Record<string, string> = {
  NOT_AUTHENTICATED: "Su sesión expiró. Vuelva a iniciar sesión.",
  CSRF_INVALID: "Token inválido. Recargue la página e inténtelo de nuevo.",
  FORBIDDEN: "No tiene permiso para esta operación.",
  INVALID_PAYLOAD: "Datos inválidos. Revise el formulario.",
  TEMPLATE_ALREADY_ARCHIVED: "La plantilla ya está archivada.",
  UPSTREAM_UNAVAILABLE: "El backend no está disponible.",
  UPSTREAM_TIMEOUT: "El backend no respondió a tiempo.",
};

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: string }).code ?? "";
    return ERROR_MESSAGES[code] ?? "Error inesperado. Inténtelo de nuevo.";
  }
  return "Error inesperado. Inténtelo de nuevo.";
}

type Tab = "suppliers" | "categories" | "templates";

const TABS: { key: Tab; label: string }[] = [
  { key: "suppliers", label: "Proveedores" },
  { key: "categories", label: "Categorías de gastos" },
  { key: "templates", label: "Plantillas de producción" },
];

export function CatalogsView({ user }: { user: MeUser }) {
  const [tab, setTab] = useState<Tab>("suppliers");
  const current = TABS.find((t) => t.key === tab)!;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catálogos"
        description="Proveedores, categorías de gastos y plantillas de producción. Sin eliminación física: archivar preserva el histórico."
      />
      <div role="tablist" aria-label="Catálogos" className="flex flex-wrap gap-1 border-b border-border">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`-mb-px rounded-t-md border border-b-0 px-4 py-2 text-sm font-semibold transition-colors duration-150 ${
              tab === t.key
                ? "border-border bg-surface text-foreground"
                : "text-muted-foreground border-transparent hover:text-foreground"
            }`}
            data-testid={`catalogs-tab-${t.key}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "suppliers" && <SuppliersTab user={user} title={current.label} />}
      {tab === "categories" && <CategoriesTab user={user} />}
      {tab === "templates" && <TemplatesTab user={user} />}
    </div>
  );
}

function StatusCell({ archivedAt, active }: { archivedAt?: unknown; active?: boolean }) {
  const inactive = archivedAt != null ? true : active === false;
  return inactive ? <Badge tone="muted">Archivado</Badge> : <Badge tone="success">Activo</Badge>;
}

// ---------- Proveedores ----------

const supplierSchema = z.object({
  name: z.string().min(1, "El nombre es requerido").max(200),
  contactName: z.string().max(200),
  email: z.string().email("Correo inválido").or(z.literal("")),
  phone: z.string().max(50),
});
type SupplierForm = z.infer<typeof supplierSchema>;

function SuppliersTab({ user, title }: { user: MeUser; title: string }) {
  const canWrite = roleHasPermission(user.role, "suppliers:write");
  const canArchive = roleHasPermission(user.role, "suppliers:archive");
  const [editing, setEditing] = useState<Supplier | null>(null);
  const { data, isPending, isError, error } = useSupplierList({ limit: 100 });
  const suppliers = data?.items ?? [];

  return (
    <div className="space-y-4">
      {canWrite && !editing && <SupplierFormPanel />}
      {editing && (
        <SupplierFormPanel
          editing={editing}
          onDone={() => setEditing(null)}
        />
      )}
      {isPending && <Spinner />}
      {isError && <Alert severity="error">{errorText(error)}</Alert>}
      {!isPending && !isError && suppliers.length === 0 && (
        <EmptyState message="Sin proveedores todavía. Cree el primero." testId="suppliers-empty" />
      )}
      {!isPending && !isError && suppliers.length > 0 && (
        <Table head={["Proveedor", "Contacto", "Estado", ...(canWrite || canArchive ? ["Acciones"] : [])]}>
          {suppliers.map((s) => (
            <tr key={s.id} className="hover:bg-muted/60 transition-colors duration-150">
              <td className="px-3 py-3 font-semibold">{s.name}</td>
              <td className="text-muted-foreground px-3 py-3">
                {[s.contactName, s.email, s.phone].filter(Boolean).join(" · ") || "—"}
              </td>
              <td className="px-3 py-3">
                <StatusCell archivedAt={s.archivedAt} />
              </td>
              {(canWrite || canArchive) && (
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-2">
                    {canWrite && s.archivedAt == null && (
                      <Button size="sm" variant="outline" onClick={() => setEditing(s)} data-testid={`supplier-edit-${s.name}`}>
                        <Pencil size={14} aria-hidden /> Editar
                      </Button>
                    )}
                    {canArchive && s.archivedAt == null && (
                      <ArchiveButton id={s.id} name={s.name} mutationKind="supplier" />
                    )}
                  </div>
                </td>
              )}
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function SupplierFormPanel({ editing, onDone }: { editing?: Supplier; onDone?: () => void }) {
  const create = useCreateSupplier();
  const update = useUpdateSupplier();
  const isEdit = Boolean(editing);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SupplierForm>({
    resolver: zodResolver(supplierSchema),
    defaultValues: {
      name: editing?.name ?? "",
      contactName: editing?.contactName ?? "",
      email: editing?.email ?? "",
      phone: editing?.phone ?? "",
    },
  });

  const mutation = isEdit ? update : create;

  return (
    <Panel
      className="max-w-2xl"
      title={isEdit ? `Editar proveedor: ${editing!.name}` : "Nuevo proveedor"}
      bodyClassName="space-y-4"
    >
      <form
        onSubmit={handleSubmit(async (values) => {
          const input = {
            name: values.name,
            contactName: values.contactName || undefined,
            email: values.email || undefined,
            phone: values.phone || undefined,
          };
          if (isEdit) await update.mutateAsync({ id: editing!.id, input });
          else await create.mutateAsync(input);
          onDone?.();
        })}
        data-testid="supplier-form"
        noValidate
      >
        {mutation.isError && <Alert severity="error">{errorText(mutation.error)}</Alert>}
        <div className="space-y-4">
          <Field label="Nombre *" error={errors.name?.message}>
            <Input data-testid="supplier-name-input" aria-invalid={errors.name ? true : undefined} {...register("name")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Contacto" error={errors.contactName?.message}>
              <Input {...register("contactName")} />
            </Field>
            <Field label="Correo" error={errors.email?.message}>
              <Input type="email" {...register("email")} />
            </Field>
            <Field label="Teléfono" error={errors.phone?.message}>
              <Input {...register("phone")} />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" busy={isSubmitting || mutation.isPending} data-testid="supplier-submit">
              {isEdit ? "Guardar cambios" : "Crear proveedor"}
            </Button>
            {onDone && (
              <Button type="button" variant="ghost" onClick={onDone}>
                Cancelar
              </Button>
            )}
          </div>
        </div>
      </form>
    </Panel>
  );
}

// ---------- Categorías ----------

const categorySchema = z.object({
  name: z.string().min(1, "El nombre es requerido").max(200),
});
type CategoryForm = z.infer<typeof categorySchema>;

function CategoriesTab({ user }: { user: MeUser }) {
  const canWrite = roleHasPermission(user.role, "expense-categories:write");
  const canArchive = roleHasPermission(user.role, "expense-categories:archive");
  const [editing, setEditing] = useState<ExpenseCategory | null>(null);
  const { data, isPending, isError, error } = useExpenseCategoryList({ limit: 100 });
  const categories = data?.items ?? [];

  return (
    <div className="space-y-4">
      {canWrite && (
        <CategoryFormPanel
          editing={editing}
          onDone={() => setEditing(null)}
        />
      )}
      {isPending && <Spinner />}
      {isError && <Alert severity="error">{errorText(error)}</Alert>}
      {!isPending && !isError && categories.length === 0 && (
        <EmptyState message="Sin categorías todavía. Cree la primera." testId="categories-empty" />
      )}
      {!isPending && !isError && categories.length > 0 && (
        <Table head={["Categoría", "Estado", ...(canWrite || canArchive ? ["Acciones"] : [])]}>
          {categories.map((c) => (
            <tr key={c.id} className="hover:bg-muted/60 transition-colors duration-150">
              <td className="px-3 py-3 font-semibold">{c.name}</td>
              <td className="px-3 py-3">
                <StatusCell active={c.active} />
              </td>
              {(canWrite || canArchive) && (
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-2">
                    {canWrite && c.active && (
                      <Button size="sm" variant="outline" onClick={() => setEditing(c)} data-testid={`category-edit-${c.name}`}>
                        <Pencil size={14} aria-hidden /> Editar
                      </Button>
                    )}
                    {canArchive && c.active && (
                      <ArchiveButton id={c.id} name={c.name} mutationKind="category" />
                    )}
                  </div>
                </td>
              )}
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function CategoryFormPanel({ editing, onDone }: { editing: ExpenseCategory | null; onDone?: () => void }) {
  const create = useCreateExpenseCategory();
  const update = useUpdateExpenseCategory();
  const isEdit = Boolean(editing);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CategoryForm>({
    resolver: zodResolver(categorySchema),
    defaultValues: { name: editing?.name ?? "" },
  });
  const mutation = isEdit ? update : create;

  return (
    <Panel className="max-w-xl" title={isEdit ? `Editar categoría: ${editing!.name}` : "Nueva categoría"} bodyClassName="space-y-4">
      <form
        onSubmit={handleSubmit(async (values) => {
          if (isEdit) await update.mutateAsync({ id: editing!.id, input: values });
          else await create.mutateAsync(values);
          onDone?.();
        })}
        noValidate
      >
        {mutation.isError && <Alert severity="error">{errorText(mutation.error)}</Alert>}
        <Field label="Nombre *" error={errors.name?.message}>
          <Input data-testid="category-name-input" aria-invalid={errors.name ? true : undefined} {...register("name")} />
        </Field>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="submit" busy={isSubmitting || mutation.isPending} data-testid="category-submit">
            {isEdit ? "Guardar cambios" : "Crear categoría"}
          </Button>
          {onDone && (
            <Button type="button" variant="ghost" onClick={onDone}>
              Cancelar
            </Button>
          )}
        </div>
      </form>
    </Panel>
  );
}

// ---------- Plantillas ----------

const stageRowSchema = z.object({
  name: z.string().min(1, "Nombre requerido").max(200),
  weight: z.coerce.number().int("Entero positivo").min(1, "Peso mínimo 1"),
});
type StageRow = z.infer<typeof stageRowSchema>;

const templateSchema = z.object({
  name: z.string().min(1, "El nombre es requerido").max(200),
  description: z.string().max(500),
  stages: z.array(stageRowSchema).min(1, "Se requiere al menos una etapa"),
});
type TemplateForm = z.infer<typeof templateSchema>;

function TemplatesTab({ user }: { user: MeUser }) {
  const canWrite = roleHasPermission(user.role, "templates:write");
  const canArchive = roleHasPermission(user.role, "templates:archive");
  const [editing, setEditing] = useState<Template | null>(null);
  const [creating, setCreating] = useState(false);
  const { data, isPending, isError, error } = useTemplateListAdmin({});
  const templates = data ?? [];

  return (
    <div className="space-y-4">
      {canWrite && !creating && !editing && (
        <div>
          <Button onClick={() => setCreating(true)} data-testid="templates-new-button">
            <Plus size={16} aria-hidden /> Nueva plantilla
          </Button>
        </div>
      )}
      {creating && <TemplateFormPanel onDone={() => setCreating(false)} />}
      {editing && <TemplateFormPanel editing={editing} onDone={() => setEditing(null)} />}
      {isPending && <Spinner />}
      {isError && <Alert severity="error">{errorText(error)}</Alert>}
      {!isPending && !isError && templates.length === 0 && (
        <EmptyState message="Sin plantillas todavía. Cree la primera." testId="templates-empty" />
      )}
      {!isPending && !isError && templates.length > 0 && (
        <Table head={["Plantilla", "Etapas", "Estado", ...(canWrite || canArchive ? ["Acciones"] : [])]}>
          {templates.map((t) => (
            <tr key={t.id} className="hover:bg-muted/60 transition-colors duration-150">
              <td className="px-3 py-3">
                <div className="font-semibold">{t.name}</div>
                {t.description && <div className="text-muted-foreground text-xs">{t.description}</div>}
              </td>
              <td className="text-muted-foreground px-3 py-3">
                {(t.stages ?? [])
                  .slice()
                  .sort((a, b) => a.position - b.position)
                  .map((s) => `${s.name} (×${s.weight})`)
                  .join(" → ") || "—"}
              </td>
              <td className="px-3 py-3">
                <StatusCell active={t.active} />
              </td>
              {(canWrite || canArchive) && (
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-2">
                    {canWrite && t.active && (
                      <Button size="sm" variant="outline" onClick={() => setEditing(t)} data-testid={`template-edit-${t.name}`}>
                        <Pencil size={14} aria-hidden /> Editar
                      </Button>
                    )}
                    {canArchive && t.active && (
                      <ArchiveButton id={t.id} name={t.name} mutationKind="template" />
                    )}
                  </div>
                </td>
              )}
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}


function TemplateFormPanel({ editing, onDone }: { editing?: Template; onDone: () => void }) {
  const create = useCreateTemplate();
  const update = useUpdateTemplate();
  const replaceStages = useReplaceTemplateStages();
  const isEdit = Boolean(editing);

  const sorted = (editing?.stages ?? []).slice().sort((a, b) => a.position - b.position);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<TemplateForm>({
    resolver: zodResolver(templateSchema),
    defaultValues: {
      name: editing?.name ?? "",
      description: editing?.description ?? "",
      stages: sorted.length ? sorted.map((s) => ({ name: s.name, weight: s.weight })) : [{ name: "", weight: 1 }],
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "stages" });

  async function onSubmit(values: TemplateForm) {
    const stages = values.stages.map((s, i) => ({ ...s, position: i + 1 }));
    if (isEdit) {
      await update.mutateAsync({
        id: editing!.id,
        input: { name: values.name, description: values.description || undefined },
      });
      await replaceStages.mutateAsync({ id: editing!.id, input: { stages } });
    } else {
      await create.mutateAsync({
        name: values.name,
        description: values.description || undefined,
        stages,
      });
    }
    onDone();
  }

  const failing = update.isError ? update.error : replaceStages.isError ? replaceStages.error : create.isError ? create.error : null;

  return (
    <Panel
      className="max-w-3xl"
      title={isEdit ? `Editar plantilla: ${editing!.name}` : "Nueva plantilla"}
      description="Las etapas se copian a las partidas al asignar la plantilla. Editar la plantilla no altera proyectos existentes."
      bodyClassName="space-y-4"
    >
      <form onSubmit={handleSubmit(onSubmit)} data-testid="template-form" noValidate>
        {failing && <Alert severity="error">{errorText(failing)}</Alert>}
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombre *" error={errors.name?.message}>
              <Input data-testid="template-name-input" aria-invalid={errors.name ? true : undefined} {...register("name")} />
            </Field>
            <Field label="Descripción" error={errors.description?.message}>
              <Input {...register("description")} />
            </Field>
          </div>
          <div className="space-y-3">
            <p className="label">Etapas, en orden de ejecución. El peso pondera el avance.</p>
            {fields.map((field, i) => (
              <div key={field.id} className="grid items-start gap-3 sm:grid-cols-[1fr_7rem_2.5rem]" data-testid="template-stage-row">
                <Field label={i === 0 ? `Etapa ${i + 1} *` : ""} error={errors.stages?.[i]?.name?.message}>
                  <Input aria-label={`Etapa ${i + 1}: nombre`} {...register(`stages.${i}.name`)} />
                </Field>
                <Field label={i === 0 ? "Peso *" : ""} error={errors.stages?.[i]?.weight?.message}>
                  <Input type="number" min={1} aria-label={`Etapa ${i + 1}: peso`} {...register(`stages.${i}.weight`)} />
                </Field>
                {fields.length > 1 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="mt-1"
                    aria-label={`Quitar etapa ${i + 1}`}
                    onClick={() => remove(i)}
                  >
                    <X size={14} aria-hidden />
                  </Button>
                )}
              </div>
            ))}
            {errors.stages && typeof errors.stages.message === "string" && (
              <Alert severity="error">{errors.stages.message}</Alert>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => append({ name: "", weight: 1 })}
              data-testid="template-stage-add"
            >
              <Plus size={14} aria-hidden /> Agregar etapa
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" busy={isSubmitting || create.isPending || update.isPending || replaceStages.isPending} data-testid="template-submit">
              {isEdit ? "Guardar plantilla" : "Crear plantilla"}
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

function ArchiveButton({ id, name, mutationKind }: { id: string; name: string; mutationKind: "supplier" | "category" | "template" }) {
  const supplier = useArchiveSupplier();
  const category = useArchiveExpenseCategory();
  const template = useArchiveTemplate();
  const mutation = mutationKind === "supplier" ? supplier : mutationKind === "category" ? category : template;
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setConfirming(true)} data-testid={`archive-${mutationKind}-${name}`}>
        <Archive size={14} aria-hidden /> Archivar
      </Button>
    );
  }
  return (
    <span className="flex items-center gap-2">
      <Button
        size="sm"
        variant="danger"
        busy={mutation.isPending}
        onClick={async () => {
          await mutation.mutateAsync(id);
          setConfirming(false);
        }}
      >
        Confirmar
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
        Cancelar
      </Button>
    </span>
  );
}
