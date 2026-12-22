import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";
import { ROLE_LABELS } from "@/lib/auth/navigation";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <header>
          <h1 className="text-2xl font-semibold">Inicio</h1>
          <p className="text-muted-foreground mt-1">Contexto de IOTER Taller</p>
        </header>
        <section className="bg-surface rounded-lg border p-6">
          <dl className="grid gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground text-sm">Usuario</dt>
              <dd className="mt-1 font-medium" data-testid="home-user-name">{user.name}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-sm">Correo</dt>
              <dd className="mt-1 font-medium" data-testid="home-user-email">{user.email}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-sm">Rol</dt>
              <dd className="mt-1 font-medium" data-testid="home-user-role">{ROLE_LABELS[user.role]}</dd>
            </div>
          </dl>
        </section>
        <section>
          <h2 className="font-medium">Módulos disponibles</h2>
          <p className="text-muted-foreground mt-2 text-sm">
            Los módulos (Proyectos, Clientes, Producción, Finanzas, Trabajadores, Catálogos,
            Administración) se activarán conforme se implementen sus unidades FE02+.
          </p>
        </section>
      </div>
    </AppShell>
  );
}
