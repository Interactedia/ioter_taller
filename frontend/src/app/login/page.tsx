import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { LoginForm } from "@/features/auth/login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect("/");

  return (
    <div className="bg-background flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center justify-center gap-3" data-testid="login-brand">
          <div className="bg-primary flex h-10 w-10 items-center justify-center rounded-lg font-bold text-white" aria-hidden>
            IT
          </div>
          <div>
            <h1 className="text-xl font-semibold">IOTER Taller</h1>
            <p className="text-muted-foreground text-sm">Fabricación por proyecto</p>
          </div>
        </div>
        <div className="bg-surface rounded-lg border p-6 shadow-sm">
          <h2 className="mb-4 text-lg font-medium">Iniciar sesión</h2>
          <LoginForm />
        </div>
      </div>
    </div>
  );
}
