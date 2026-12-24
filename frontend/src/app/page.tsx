import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Factory, Users } from "lucide-react";
import { getSessionUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";
import { NAV_ITEMS, ROLE_LABELS, roleHasPermission } from "@/lib/auth/navigation";
import { PageHeader, Panel } from "@/components/ui/ds";

export const dynamic = "force-dynamic";

const MODULE_ICONS: Record<string, typeof Users> = {
  "/customers": Users,
  "/projects": Factory,
};

export default async function HomePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const modules = NAV_ITEMS.filter((item) => roleHasPermission(user.role, item.permission));

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <PageHeader
          title="Inicio"
          description="Resumen de su sesión y de los módulos disponibles en el taller."
        />

        <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
          <Panel title="Su sesión">
            <dl className="space-y-3">
              <div>
                <dt className="text-muted-foreground text-[12px] font-semibold">Usuario</dt>
                <dd className="mt-0.5 font-semibold" data-testid="home-user-name">
                  {user.name}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[12px] font-semibold">Correo</dt>
                <dd className="mt-0.5 text-sm" data-testid="home-user-email">
                  {user.email}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[12px] font-semibold">Rol</dt>
                <dd className="mt-0.5" data-testid="home-user-role">
                  <span className="bg-muted text-muted-foreground inline-flex rounded-[4px] border border-border px-2 py-0.5 text-[11.5px] font-semibold">
                    {ROLE_LABELS[user.role]}
                  </span>
                </dd>
              </div>
            </dl>
          </Panel>

          <Panel
            title="Módulos"
            description="Cada módulo abre el expediente correspondiente del taller."
          >
            {modules.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Su rol todavía no tiene módulos habilitados.
              </p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {modules.map((item) => {
                  const Icon = MODULE_ICONS[item.href] ?? Users;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="group border-border hover:border-line-strong hover:bg-muted/60 flex items-center gap-3 rounded-lg border p-3 transition-colors duration-150"
                      >
                        <span className="bg-muted text-muted-foreground group-hover:text-accent flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition-colors duration-150">
                          <Icon size={17} aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold">{item.label}</span>
                          <span className="text-muted-foreground block truncate text-xs">
                            {item.href === "/customers"
                              ? "Datos, contactos y archivo"
                              : "Folio, avance, entrega y producción"}
                          </span>
                        </span>
                        <ArrowRight
                          size={16}
                          aria-hidden
                          className="text-muted-foreground group-hover:text-foreground shrink-0 transition-colors duration-150"
                        />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}
