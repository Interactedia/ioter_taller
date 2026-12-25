"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Shield, UserPlus } from "lucide-react";
import { Button, Field, Input, PasswordInput, Select, Alert } from "@/components/ui/primitives";
import { Badge, EmptyState, Spinner, Table } from "@/components/ui/table";
import { PageHeader, Panel, Toolbar } from "@/components/ui/ds";
import { ROLE_LABELS, roleHasPermission, type MeUser, type Role } from "@/lib/auth/navigation";
import {
  useCreateUser,
  useDeactivateUser,
  useResetPassword,
  useUpdateUser,
  useUserDetail,
  useUserList,
  type AdminUser,
} from "./hooks";

const ROLES: Role[] = ["ADMIN", "SUPERVISOR", "FINANCE", "VIEWER"];

const ERROR_MESSAGES: Record<string, string> = {
  NOT_AUTHENTICATED: "Su sesión expiró. Vuelva a iniciar sesión.",
  CSRF_INVALID: "Token inválido. Recargue la página e inténtelo de nuevo.",
  FORBIDDEN: "No tiene permiso para esta operación.",
  LAST_ACTIVE_ADMIN: "No se puede desactivar o degradar al último administrador activo.",
  EMAIL_TAKEN: "Ese correo ya está registrado.",
  INVALID_PAYLOAD: "Datos inválidos. Revise el formulario.",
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

const createSchema = z.object({
  email: z.string().email("Correo inválido").max(320),
  name: z.string().min(1, "El nombre es requerido").max(200),
  password: z.string().min(8, "Mínimo 8 caracteres").max(128),
  role: z.enum(["ADMIN", "SUPERVISOR", "FINANCE", "VIEWER"]),
});
type CreateForm = z.infer<typeof createSchema>;

export function AdminView({ user }: { user: MeUser }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const canWrite = roleHasPermission(user.role, "users:write");
  const { data, isPending, isError, error } = useUserList({ limit: 100 });
  const users = data?.items ?? [];

  const visible = query
    ? users.filter(
        (u) =>
          u.name.toLowerCase().includes(query.toLowerCase()) ||
          u.email.toLowerCase().includes(query.toLowerCase()),
      )
    : users;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Administración"
        description="Usuarios del sistema con su rol y estado. Solo ADMIN."
        actions={canWrite ? <NewUserButton /> : undefined}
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
            placeholder="Buscar por nombre o correo"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Buscar usuarios"
            data-testid="admin-search"
            className="flex-1"
          />
          <Button type="submit" variant="outline" data-testid="admin-search-submit">
            Buscar
          </Button>
        </form>
      </Toolbar>

      {isPending && <Spinner />}
      {isError && (
        <Alert severity="error" data-testid="admin-error">
          {errorText(error)}
        </Alert>
      )}
      {!isPending && !isError && visible.length === 0 && (
        <EmptyState message="Sin usuarios que coincidan." testId="admin-empty" />
      )}
      {!isPending && !isError && visible.length > 0 && (
        <UserTable users={visible} user={user} />
      )}
    </div>
  );
}

/** Listado completo: el catálogo es pequeño; filtrado local sin paginación visible. */

function UserTable({ users, user }: { users: AdminUser[]; user: MeUser }) {
  const canWrite = roleHasPermission(user.role, "users:write");
  const canDeactivate = roleHasPermission(user.role, "users:deactivate");
  const canReset = roleHasPermission(user.role, "users:reset-password");
  const [editing, setEditing] = useState<string | null>(null);
  const [resetting, setResetting] = useState<AdminUser | null>(null);

  return (
    <Table head={["Usuario", "Rol", "Estado", "Acciones"]}>
      {users.map((u) => (
        <tr key={u.id} className="hover:bg-muted/60 transition-colors duration-150">
          <td className="px-3 py-3">
            <div className="font-semibold">{u.name}</div>
            <div className="text-muted-foreground text-xs">{u.email}</div>
          </td>
          <td className="px-3 py-3">{ROLE_LABELS[u.role]}</td>
          <td className="px-3 py-3">
            {u.active ? <Badge tone="success">Activo</Badge> : <Badge tone="muted">Inactivo</Badge>}
          </td>
          <td className="px-3 py-3">
            <div className="flex flex-wrap gap-2">
              {canWrite && editing !== u.id && (
                <Button size="sm" variant="outline" onClick={() => setEditing(u.id)} data-testid={`user-edit-${u.email}`}>
                  Editar
                </Button>
              )}
              {canDeactivate && u.active && u.id !== user.id && (
                <DeactivateButton id={u.id} email={u.email} />
              )}
              {canReset && (
                <Button size="sm" variant="ghost" onClick={() => setResetting(u)} data-testid={`user-reset-${u.email}`}>
                  Restablecer contraseña
                </Button>
              )}
            </div>
          </td>
        </tr>
      ))}
      {editing && (
        <tr>
          <td colSpan={4} className="p-0">
            <EditUserPanel id={editing} onDone={() => setEditing(null)} />
          </td>
        </tr>
      )}
      {resetting && <ResetPasswordPanel target={resetting} onDone={() => setResetting(null)} />}
    </Table>
  );
}

function NewUserButton() {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button onClick={() => setOpen(true)} data-testid="users-new-button">
        <UserPlus size={16} aria-hidden />
        Nuevo usuario
      </Button>
    );
  }
  return <NewUserForm onDone={() => setOpen(false)} />;
}

function NewUserForm({ onDone }: { onDone: () => void }) {
  const create = useCreateUser();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { email: "", name: "", password: "", role: "SUPERVISOR" },
  });

  return (
    <Panel
      className="max-w-2xl"
      title="Nuevo usuario"
      description="Crea el acceso y asigna un rol. La contraseña se guarda como hash Argon2id."
      bodyClassName="space-y-4"
    >
      <form
        onSubmit={handleSubmit(async (values) => {
          await create.mutateAsync(values);
          onDone();
        })}
        data-testid="user-create-form"
        noValidate
      >
        {create.isError && <Alert severity="error">{errorText(create.error)}</Alert>}
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombre *" error={errors.name?.message}>
              <Input data-testid="user-name-input" aria-invalid={errors.name ? true : undefined} {...register("name")} />
            </Field>
            <Field label="Correo *" error={errors.email?.message}>
              <Input type="email" data-testid="user-email-input" aria-invalid={errors.email ? true : undefined} {...register("email")} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Contraseña *" error={errors.password?.message} hint="Mínimo 8 caracteres, máximo 128.">
              <PasswordInput data-testid="user-password-input" aria-invalid={errors.password ? true : undefined} {...register("password")} />
            </Field>
            <Field label="Rol *" error={errors.role?.message}>
              <Select data-testid="user-role-select" {...register("role")}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" busy={isSubmitting || create.isPending} data-testid="user-create-submit">
              Crear usuario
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

const editSchema = z.object({
  name: z.string().min(1).max(200),
  email: z.string().email().max(320),
  role: z.enum(["ADMIN", "SUPERVISOR", "FINANCE", "VIEWER"]),
  active: z.boolean(),
});
type EditForm = z.infer<typeof editSchema>;

function EditUserPanel({ id, onDone }: { id: string; onDone: () => void }) {
  const update = useUpdateUser();
  const { data } = useUserDetail(id);
  const target = data as AdminUser | undefined;
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<EditForm>({
    resolver: zodResolver(editSchema),
    values: target
      ? { name: target.name, email: target.email, role: target.role, active: target.active }
      : undefined,
  });

  if (!target) return <Panel className="max-w-2xl"><Spinner /></Panel>;

  return (
    <Panel className="max-w-2xl" title={`Editar: ${target.name}`} bodyClassName="space-y-4">
      <form
        onSubmit={handleSubmit(async (values) => {
          await update.mutateAsync({
            id,
            input: {
              name: values.name,
              email: values.email,
              role: values.role,
              active: values.active,
            },
          });
          onDone();
        })}
        noValidate
      >
        {update.isError && <Alert severity="error">{errorText(update.error)}</Alert>}
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombre" error={errors.name?.message}>
              <Input {...register("name")} />
            </Field>
            <Field label="Correo" error={errors.email?.message}>
              <Input type="email" {...register("email")} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Rol" error={errors.role?.message}>
              <Select {...register("role")}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Estado" hint="Desactivar revoca las sesiones del usuario.">
              <label className="flex h-10 items-center gap-2 text-sm">
                <input type="checkbox" {...register("active")} className="h-4 w-4" />
                Activo
              </label>
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" busy={isSubmitting || update.isPending}>
              Guardar cambios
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

function DeactivateButton({ id, email }: { id: string; email: string }) {
  const deactivate = useDeactivateUser();
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <Button size="sm" variant="danger" onClick={() => setConfirming(true)} data-testid={`user-deactivate-${email}`}>
        Desactivar
      </Button>
    );
  }
  return (
    <span className="flex items-center gap-2">
      <Button
        size="sm"
        variant="danger"
        busy={deactivate.isPending}
        onClick={async () => {
          await deactivate.mutateAsync(id);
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

const resetSchema = z.object({
  newPassword: z.string().min(8, "Mínimo 8 caracteres").max(128),
});
type ResetForm = z.infer<typeof resetSchema>;

function ResetPasswordPanel({ target, onDone }: { target: AdminUser; onDone: () => void }) {
  const reset = useResetPassword();
  const [result, setResult] = useState<number | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetForm>({ resolver: zodResolver(resetSchema), defaultValues: { newPassword: "" } });

  return (
    <tr>
      <td colSpan={4} className="p-0">
        <Panel
          className="max-w-xl"
          title={
            <span className="flex items-center gap-2">
              <Shield size={15} aria-hidden /> Restablecer contraseña de {target.name}
            </span>
          }
          description="Todas las sesiones activas del usuario se revocarán."
          bodyClassName="space-y-4"
        >
          {result !== null ? (
            <div className="space-y-3">
              <Alert severity="info">Contraseña restablecida. Sesiones revocadas: {result}.</Alert>
              <Button variant="outline" onClick={onDone}>
                Cerrar
              </Button>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit(async (values) => {
                const res = await reset.mutateAsync({ id: target.id, newPassword: values.newPassword });
                setResult(res.revokedSessions);
              })}
              noValidate
            >
              {reset.isError && <Alert severity="error">{errorText(reset.error)}</Alert>}
              <Field label="Nueva contraseña *" error={errors.newPassword?.message} hint="Nunca se muestra ni se guarda en claro.">
                <PasswordInput data-testid="user-reset-password-input" aria-invalid={errors.newPassword ? true : undefined} {...register("newPassword")} />
              </Field>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button type="submit" busy={isSubmitting || reset.isPending}>
                  Restablecer
                </Button>
                <Button type="button" variant="ghost" onClick={onDone}>
                  Cancelar
                </Button>
              </div>
            </form>
          )}
        </Panel>
      </td>
    </tr>
  );
}
