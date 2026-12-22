import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";
import { ProjectsView } from "@/features/projects/projects-view";
import { roleHasPermission } from "@/lib/auth/navigation";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!roleHasPermission(user.role, "projects:read")) redirect("/");

  return (
    <AppShell user={user}>
      <ProjectsView user={user} />
    </AppShell>
  );
}
