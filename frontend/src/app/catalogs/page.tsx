import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";
import { CatalogsView } from "@/features/catalogs/catalogs-view";
import { roleHasPermission } from "@/lib/auth/navigation";

export const dynamic = "force-dynamic";

export default async function CatalogsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!roleHasPermission(user.role, "suppliers:read")) redirect("/");
  return (
    <AppShell user={user}>
      <CatalogsView user={user} />
    </AppShell>
  );
}
