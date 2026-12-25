"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { browserApi } from "@/lib/api/browser";
import type { components } from "@/types/api-generated";

export type DashboardOperations = components["schemas"]["DashboardOperationsDto"];
export type DashboardFinance = components["schemas"]["DashboardFinanceDto"];
export type DashboardWorkforce = components["schemas"]["DashboardWorkforceDto"];
export type DashboardProjectSeries = components["schemas"]["DashboardProjectSeriesDto"];
export type DashboardProjectSeriesItem = components["schemas"]["DashboardProjectSeriesItemDto"];

/** El dashboard depende de proyectos, cobros, gastos y horas: cualquier mutación
 *  de esos recursos invalida sus indicadores (sin recalcular en cliente, ADR-04). */
export function invalidateDashboard(queryClient: ReturnType<typeof useQueryClient>): void {
  void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
}

export function useDashboardOperations(userId: string) {
  return useQuery({
    queryKey: ["dashboard", userId, "operations"] as const,
    queryFn: () => browserApi.dashboard.operations() as Promise<DashboardOperations>,
  });
}

/** Solo ADMIN/FINANCE: el backend decide; SUPERVISOR/VIEWER no debe invocarlo. */
export function useDashboardFinance(userId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["dashboard", userId, "finance"] as const,
    queryFn: () => browserApi.dashboard.finance() as Promise<DashboardFinance>,
    enabled,
    retry: false,
  });
}

export function useDashboardWorkforce(userId: string) {
  return useQuery({
    queryKey: ["dashboard", userId, "workforce"] as const,
    queryFn: () => browserApi.dashboard.workforce() as Promise<DashboardWorkforce>,
  });
}

export function useDashboardProjectSeries(userId: string) {
  return useQuery({
    queryKey: ["dashboard", userId, "project-series"] as const,
    queryFn: () => browserApi.dashboard.projectSeries() as Promise<DashboardProjectSeries>,
  });
}
