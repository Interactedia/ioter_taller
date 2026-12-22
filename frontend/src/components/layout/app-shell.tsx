"use client";

import { useState } from "react";
import { Menu, X } from "lucide-react";
import type { MeUser } from "@/lib/api/browser";
import { ROLE_LABELS, NAV_ITEMS, roleHasPermission } from "@/lib/auth/navigation";
import { LogoutButton } from "@/features/auth/logout-button";

export function AppShell({ user, children }: { user: MeUser; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  const identity = (
    <div className="space-y-3 border-t pt-4">
      <div>
        <p className="text-sm font-medium">{user.name}</p>
        <p className="text-muted-foreground text-xs">{user.email}</p>
        <p className="text-muted-foreground mt-0.5 text-xs">Rol: {ROLE_LABELS[user.role]}</p>
      </div>
      <LogoutButton />
    </div>
  );

  const brand = (
    <div className="flex items-center gap-2" data-testid="brand-sidebar">
      <div className="bg-primary flex h-8 w-8 items-center justify-center rounded-md font-bold text-white" aria-hidden>
        IT
      </div>
      <span className="font-semibold">IOTER Taller</span>
    </div>
  );

  return (
    <div className="min-h-dvh">
      {/* Header */}
      <header className="bg-surface flex h-14 items-center justify-between border-b px-4">
        <div className="flex items-center gap-3">
          <button
            className="rounded-md p-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-focus md:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? "Cerrar navegación" : "Abrir navegación"}
            aria-expanded={open}
            data-testid="mobile-menu-button"
          >
            {open ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
          </button>
          <div className="hidden md:block">
            <p className="text-sm font-medium">Inicio</p>
          </div>
          <span className="font-semibold md:hidden" data-testid="brand">IOTER Taller</span>
        </div>
        <div className="text-right">
          <p className="text-sm font-medium">{user.name}</p>
          <p className="text-muted-foreground text-xs">{ROLE_LABELS[user.role]}</p>
        </div>
      </header>

      <div className="flex">
        {/* Sidebar desktop */}
        <aside className="bg-surface hidden w-64 shrink-0 border-r md:block">
          <div className="flex h-full flex-col gap-6 p-4">
            {brand}
            <nav aria-label="Navegación principal" data-testid="sidebar-nav">
              <SidebarNav role={user.role} />
            </nav>
            <div className="mt-auto">{identity}</div>
          </div>
        </aside>

        {/* Drawer móvil */}
        {open && (
          <div className="fixed inset-0 z-40 md:hidden">
            <div className="bg-foreground/40 absolute inset-0" onClick={() => setOpen(false)} aria-hidden />
            <aside className="bg-surface absolute inset-y-0 left-0 w-72 border-r p-4">
              <div className="flex h-full flex-col gap-6">
                {brand}
                <nav aria-label="Navegación principal" data-testid="sidebar-nav-mobile">
                  <SidebarNav role={user.role} />
                </nav>
                <div className="mt-auto">{identity}</div>
              </div>
            </aside>
          </div>
        )}

        <main className="min-w-0 flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
function SidebarNav({ role }: { role: string }) {
  // Solo módulos disponibles y autorizados por rol (ADR-13 §6).
  const items = NAV_ITEMS.filter((item) => roleHasPermission(role as MeUser["role"], item.permission));
  if (items.length === 0) {
    return (
      <ul className="space-y-1 text-sm">
        <li className="text-muted-foreground px-2 py-1">Sin módulos disponibles todavía.</li>
      </ul>
    );
  }
  return (
    <ul className="space-y-1 text-sm">
      {items.map((item) => (
        <li key={item.href}>
          <a
            href={item.href}
            className="block rounded-md px-2 py-1.5 hover:bg-muted focus-visible:outline-2 focus-visible:outline-focus"
          >
            {item.label}
          </a>
        </li>
      ))}
    </ul>
  );
}
