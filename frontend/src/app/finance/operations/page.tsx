import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";
import { OperationsView } from "@/features/finance/operations-view";
import { roleHasPermission } from "@/lib/auth/navigation";

export const dynamic = "force-dynamic";

export default async function FinancialOperationsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!roleHasPermission(user.role, "treasury:accounts:read")) redirect("/");
  return (
    <AppShell user={user}>
      <OperationsView user={user} />
    </AppShell>
  );
}
