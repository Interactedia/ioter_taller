import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";
import { ExecutiveView } from "@/features/dashboard/executive-view";
import { roleHasPermission } from "@/lib/auth/navigation";

export const dynamic = "force-dynamic";

export default async function FinancePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!roleHasPermission(user.role, "dashboard:executive:read")) redirect("/");
  return (
    <AppShell user={user}>
      <Link className="inline-block mb-4 underline" href="/finance/operations">
        Movimientos y reportes →
      </Link>
      <ExecutiveView user={user} />
    </AppShell>
  );
}
