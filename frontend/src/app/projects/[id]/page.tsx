import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";
import { ProjectDetailView } from "@/features/projects/project-detail-view";
import { roleHasPermission } from "@/lib/auth/navigation";

export const dynamic = "force-dynamic";

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!roleHasPermission(user.role, "projects:read")) redirect("/");

  const { id } = await params;
  return (
    <AppShell user={user}>
      <ProjectDetailView user={user} id={id} />
    </AppShell>
  );
}
