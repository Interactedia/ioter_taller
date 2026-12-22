import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";
import { CustomerDetailView } from "@/features/customers/customer-detail-view";
import { roleHasPermission } from "@/lib/auth/navigation";

export const dynamic = "force-dynamic";

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!roleHasPermission(user.role, "customers:read")) redirect("/");

  const { id } = await params;
  return (
    <AppShell user={user}>
      <CustomerDetailView user={user} id={id} />
    </AppShell>
  );
}
