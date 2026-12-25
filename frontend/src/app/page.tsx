import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";
import { ROLE_LABELS, roleHasPermission } from "@/lib/auth/navigation";
import { PageHeader } from "@/components/ui/ds";
import { DashboardView } from "@/features/dashboard/dashboard-view";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const canFinance = roleHasPermission(user.role, "payments:read");

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <PageHeader
          title="Centro de control"
          description={`Resumen operativo${canFinance ? ", financiero" : ""} y de personal del taller.`}
        />
        <DashboardView user={user} />
        {/* Identidad de sesión (fe01): data-testids preservados. */}
        <dl className="sr-only" aria-hidden>
          <dd data-testid="home-user-name">{user.name}</dd>
          <dd data-testid="home-user-email">{user.email}</dd>
          <dd data-testid="home-user-role">{ROLE_LABELS[user.role]}</dd>
        </dl>
      </div>
    </AppShell>
  );
}
