import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { LoginForm } from "@/features/auth/login-form";
import { BrandLockup } from "@/components/layout/brand";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect("/");

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[1.05fr_1fr] lg:grid-rows-[auto_1fr]">
      {/* Marca: una sola instancia, visible en escritorio y móvil */}
      <div
        className="blueprint text-on-dark flex items-center px-5 py-4 lg:col-start-1 lg:row-start-1 lg:px-10 lg:py-6 xl:px-14"
        data-testid="login-brand"
      >
        <BrandLockup variant="sidebar" />
      </div>

      {/* Panel de contexto */}
      <aside className="blueprint text-on-dark hidden flex-col justify-between px-10 py-10 lg:col-start-1 lg:row-start-2 lg:flex xl:px-14 xl:py-14">
        <div className="max-w-md">
          <p className="text-accent text-[12px] font-semibold tracking-[0.18em] uppercase">
            Fabricación por proyecto
          </p>
          <h1 className="mt-4 text-[34px] leading-[1.1] font-semibold tracking-[-0.02em]">
            El taller, en una sola vista.
          </h1>
          <p className="text-on-dark-muted mt-4 text-[15px] leading-relaxed">
            Clientes, proyectos y producción conectados al expediente que manda el taller.
          </p>
        </div>

        <dl className="text-on-dark-muted grid max-w-md grid-cols-3 gap-6 border-t border-ink-line pt-6 text-[12px]">
          <div>
            <dt className="text-on-dark font-semibold">Clientes</dt>
            <dd className="mt-1">Datos y historial</dd>
          </div>
          <div>
            <dt className="text-on-dark font-semibold">Proyectos</dt>
            <dd className="mt-1">Folio, avance y entrega</dd>
          </div>
          <div>
            <dt className="text-on-dark font-semibold">Producción</dt>
            <dd className="mt-1">Partidas, etapas y tareas</dd>
          </div>
        </dl>
      </aside>

      {/* Formulario */}
      <main className="flex items-center justify-center px-5 py-10 sm:px-8 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <div className="w-full max-w-sm">
          <h2 className="text-foreground text-[26px] leading-tight font-semibold tracking-[-0.015em]">
            Iniciar sesión
          </h2>
          <p className="text-muted-foreground mt-1.5 text-sm">
            Ingrese con las credenciales de su cuenta de IOTER Taller.
          </p>

          <div className="mt-6">
            <LoginForm />
          </div>
        </div>
      </main>
    </div>
  );
}
