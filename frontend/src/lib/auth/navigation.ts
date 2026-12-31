import type { components } from "@/types/api-generated";

export type Role = components["schemas"]["MeDto"]["role"];
export type MeUser = components["schemas"]["MeDto"];

export interface NavItem {
  href: string;
  label: string;
  permission: string;
}

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Administrador",
  SUPERVISOR: "Supervisor",
  FINANCE: "Finanzas",
  VIEWER: "Consulta",
};

// Espejo de backend/src/common/roles.ts (ADR-03). Denegación por defecto;
// se agregan permisos conforme se activan unidades FE02+.
export const ROLE_PERMISSIONS: Record<Role, readonly string[]> = {
  ADMIN: [
    "users:read",
    "users:write",
    "users:deactivate",
    "users:reset-password",
    "customers:read",
    "customers:write",
    "customers:archive",
    "projects:read",
    "projects:create",
    "projects:write-operational",
    "projects:financial",
    "projects:transition",
    "production:read",
    "production:write",
    "templates:read",
    "templates:write",
    "templates:archive",
    "suppliers:read",
    "suppliers:write",
    "suppliers:archive",
    "expense-categories:read",
    "expense-categories:write",
    "expense-categories:archive",
    "dashboard:finance",
    "dashboard:executive:read",
    "treasury:accounts:read",
    "payments:read",
    "payments:write",
    "payments:void",
    "expenses:read",
    "expenses:write",
    "expenses:pay",
    "expenses:void",
    "workers:read",
    "workers:write",
    "workers:deactivate",
    "worker-rates:read",
    "worker-rates:write",
    "time-entries:read",
    "time-entries:write",
    "time-entries:void",
  ],
  SUPERVISOR: [
    "customers:read",
    "projects:read",
    "projects:write-operational",
    "projects:transition",
    "production:read",
    "production:write",
    "templates:read",
    "templates:write",
    "suppliers:read",
    "expense-categories:read",
    "expenses:write",
    "workers:read",
    "workers:write",
    "time-entries:read",
    "time-entries:write",
  ],
  FINANCE: ["treasury:accounts:read", "customers:read", "customers:write", "projects:read", "projects:create", "projects:financial", "production:read", "templates:read", "suppliers:read", "suppliers:write", "expense-categories:read", "dashboard:finance", "payments:read", "payments:write", "payments:void", "expenses:read", "expenses:write", "expenses:pay", "expenses:void", "workers:read", "worker-rates:read", "time-entries:read"],
  VIEWER: ["customers:read", "projects:read", "production:read", "templates:read", "workers:read", "time-entries:read"],
};

// FE02: módulos con UI real. Sin enlaces falsos (ADR-13 §6).
export const NAV_ITEMS: NavItem[] = [
  { href: "/customers", label: "Clientes", permission: "customers:read" },
  { href: "/projects", label: "Proyectos", permission: "projects:read" },
  { href: "/workers", label: "Trabajadores", permission: "workers:read" },
  { href: "/catalogs", label: "Catálogos", permission: "suppliers:read" },
  { href: "/finance", label: "Finanzas", permission: "dashboard:executive:read" },
  { href: "/finance/operations", label: "Movimientos", permission: "treasury:accounts:read" },
  { href: "/admin", label: "Administración", permission: "users:read" },
];

export function roleHasPermission(role: Role, permission: string): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
