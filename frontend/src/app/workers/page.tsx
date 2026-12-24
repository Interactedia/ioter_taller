import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";
import { WorkersView } from "@/features/workers/workers-view";
import { roleHasPermission } from "@/lib/auth/navigation";

export const dynamic = "force-dynamic";

export default async function WorkersPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!roleHasPermission(user.role, "workers:read")) redirect("/");

  return (
    <AppShell user={user}>
      <WorkersView user={user} />
    </AppShell>
  );
}
