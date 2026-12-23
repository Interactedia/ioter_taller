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
  ],
  SUPERVISOR: [
    "customers:read",
    "projects:read",
    "projects:write-operational",
    "projects:transition",
    "production:read",
    "production:write",
    "templates:read",
  ],
  FINANCE: ["customers:read", "customers:write", "projects:read", "projects:create", "projects:financial", "production:read", "templates:read"],
  VIEWER: ["customers:read", "projects:read", "production:read", "templates:read"],
};

// FE02: módulos con UI real. Sin enlaces falsos (ADR-13 §6).
export const NAV_ITEMS: NavItem[] = [
  { href: "/customers", label: "Clientes", permission: "customers:read" },
  { href: "/projects", label: "Proyectos", permission: "projects:read" },
];

export function roleHasPermission(role: Role, permission: string): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
