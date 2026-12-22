import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";
import { CustomersView } from "@/features/customers/customers-view";
import { roleHasPermission } from "@/lib/auth/navigation";

export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!roleHasPermission(user.role, "customers:read")) redirect("/");

  return (
    <AppShell user={user}>
      <CustomersView user={user} />
    </AppShell>
  );
}
