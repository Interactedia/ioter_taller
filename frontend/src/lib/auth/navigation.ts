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

// Espejo de backend/src/common/roles.ts (ADR-03). Solo se listan módulos con UI real;
// los futuros (Proyectos, Clientes, etc.) se activarán con sus unidades FE02+.
export const NAV_ITEMS: NavItem[] = [];

export function roleHasPermission(role: Role, permission: string): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export const ROLE_PERMISSIONS: Record<Role, readonly string[]> = {
  ADMIN: [],
  SUPERVISOR: [],
  FINANCE: [],
  VIEWER: [],
};
