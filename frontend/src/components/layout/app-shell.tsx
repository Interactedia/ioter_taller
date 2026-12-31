"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftRight, Wallet, Factory, LayoutDashboard, Menu, Users, HardHat, Boxes, ShieldCheck, X } from "lucide-react";
import type { MeUser } from "@/lib/api/browser";
import { ROLE_LABELS, roleHasPermission } from "@/lib/auth/navigation";
import { LogoutButton } from "@/features/auth/logout-button";
import { BrandLockup } from "@/components/layout/brand";

const SECTIONS = [
  { href: "/", label: "Inicio", icon: LayoutDashboard, permission: null },
  { href: "/customers", label: "Clientes", icon: Users, permission: "customers:read" },
  { href: "/projects", label: "Proyectos", icon: Factory, permission: "projects:read" },
  { href: "/workers", label: "Trabajadores", icon: HardHat, permission: "workers:read" },
  { href: "/catalogs", label: "Catálogos", icon: Boxes, permission: "suppliers:read" },
  { href: "/finance", label: "Finanzas", icon: Wallet, permission: "dashboard:executive:read" },
  { href: "/finance/operations", label: "Movimientos", icon: ArrowLeftRight, permission: "treasury:accounts:read" },
  { href: "/admin", label: "Administración", icon: ShieldCheck, permission: "users:read" },
] as const;

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function sectionLabel(pathname: string) {
  if (pathname === "/finance/operations") return "Operación financiera";
  if (pathname === "/finance") return "Finanzas";
  if (pathname.startsWith("/admin")) return "Administración";
  if (pathname.startsWith("/catalogs")) return "Catálogos";
  if (pathname.startsWith("/account")) return "Mi cuenta";
  if (pathname.startsWith("/customers/")) return "Cliente";
  if (pathname.startsWith("/customers")) return "Clientes";
  if (pathname.startsWith("/projects/")) return "Expediente de proyecto";
  if (pathname.startsWith("/projects")) return "Proyectos";
  if (pathname.startsWith("/workers/")) return "Trabajador";
  if (pathname.startsWith("/workers")) return "Trabajadores";
  return "Inicio";
}

export function AppShell({ user, children }: { user: MeUser; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  const sections = SECTIONS.filter(
    (s) => s.permission === null || roleHasPermission(user.role, s.permission),
  );

  const isActive = (href: string) =>
    href === "/" || href === "/finance" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  const navList = (testId: string) => (
    <nav className="flex flex-col gap-0.5" aria-label="Navegación principal" data-testid={testId}>
      {sections.map((section) => {
        const Icon = section.icon;
        const active = isActive(section.href);
        return (
          <Link
            key={section.href}
            href={section.href}
            onClick={() => setOpen(false)}
            aria-current={active ? "page" : undefined}
            className={`group relative flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors duration-150 ${
              active
                ? "bg-ink-soft text-on-dark"
                : "text-on-dark-muted hover:bg-ink-soft/60 hover:text-on-dark"
            }`}
          >
            <span
              aria-hidden
              className={`absolute top-1/2 -left-3 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-accent transition-opacity duration-150 ${
                active ? "opacity-100" : "opacity-0"
              }`}
            />
            <Icon size={17} className={active ? "text-accent" : ""} aria-hidden />
            {section.label}
          </Link>
        );
      })}
    </nav>
  );

  const identity = (
    <div className="space-y-3 border-t border-ink-line pt-4">
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="bg-ink-soft text-on-dark flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[13px] font-semibold"
        >
          {initials(user.name)}
        </span>
        <div className="min-w-0">
          <Link href="/account" className="text-on-dark hover:text-accent block truncate text-sm font-semibold" title="Mi cuenta">
            {user.name}
          </Link>
          <p className="text-on-dark-muted truncate text-xs">{ROLE_LABELS[user.role]}</p>
        </div>
      </div>
      <LogoutButton variant="onDark" />
    </div>
  );

  return (
    <div className="min-h-dvh">
      {/* Barra lateral de escritorio */}
      <aside className="bg-ink text-on-dark fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-ink-line lg:flex">
        <div className="border-ink-line border-b px-5 py-5" data-testid="brand-sidebar">
          <BrandLockup variant="sidebar" />
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{navList("sidebar-nav")}</div>
        <div className="px-5 pb-5">{identity}</div>
      </aside>

      {/* Encabezado móvil */}
      <header className="bg-ink text-on-dark sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-ink-line px-3 lg:hidden">
        <button
          className="text-on-dark-muted hover:bg-ink-soft hover:text-on-dark -ml-1 flex h-11 w-11 items-center justify-center rounded-md transition-colors duration-150"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? "Cerrar navegación" : "Abrir navegación"}
          aria-expanded={open}
          data-testid="mobile-menu-button"
        >
          {open ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
        </button>
        <div data-testid="brand">
          <BrandLockup variant="sidebar" size="sm" />
        </div>
        <span
          aria-hidden
          className="bg-ink-soft text-on-dark flex h-9 w-9 items-center justify-center rounded-md text-[13px] font-semibold"
        >
          {initials(user.name)}
        </span>
      </header>

      {/* Cajón móvil */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            className="absolute inset-0 bg-ink/55"
            onClick={() => setOpen(false)}
            aria-label="Cerrar navegación"
            tabIndex={-1}
          />
          <div className="bg-ink text-on-dark absolute inset-y-0 left-0 flex w-[min(20rem,85vw)] flex-col border-r border-ink-line">
            <div className="border-ink-line flex items-center justify-between border-b px-5 py-4">
              <BrandLockup variant="sidebar" size="sm" />
              <button
                className="text-on-dark-muted hover:bg-ink-soft hover:text-on-dark flex h-11 w-11 items-center justify-center rounded-md"
                onClick={() => setOpen(false)}
                aria-label="Cerrar navegación"
              >
                <X size={18} aria-hidden />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">{navList("sidebar-nav-mobile")}</div>
            <div className="px-5 pb-5">{identity}</div>
          </div>
        </div>
      )}

      <div className="lg:pl-64">
        <main className="mx-auto w-full max-w-[1360px] px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:py-8 lg:pb-10">
          <div className="text-muted-foreground mb-4 hidden text-[12px] font-semibold tracking-[0.08em] uppercase lg:block">
            {sectionLabel(pathname)}
          </div>
          {children}
        </main>
      </div>

      {/* Barra inferior móvil: destinos frecuentes al alcance del pulgar */}
      <nav
        aria-label="Navegación rápida"
        className="bg-ink text-on-dark fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-ink-line lg:hidden"
      >
        {sections.map((section) => {
          const Icon = section.icon;
          const active = isActive(section.href);
          return (
            <Link
              key={section.href}
              href={section.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors duration-150 ${
                active ? "text-accent" : "text-on-dark-muted"
              }`}
            >
              <Icon size={19} aria-hidden />
              {section.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
