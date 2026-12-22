"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { browserApi, ApiError } from "@/lib/api/browser";
import type { components } from "@/types/api-generated";

export type ProjectOperational = components["schemas"]["ProjectOperationalDto"];
export type ProjectFinancial = components["schemas"]["ProjectFinancialDto"];
export type Project = ProjectOperational | ProjectFinancial;
export type CreateProjectInput = components["schemas"]["CreateProjectDto"];
export type UpdateProjectOperationalInput = components["schemas"]["UpdateProjectOperationalDto"];
export type UpdateProjectFinancialInput = components["schemas"]["UpdateProjectFinancialDto"];
export type ProjectFinancialSummary = components["schemas"]["ProjectFinancialSummaryDto"];
export type StatusEvent = components["schemas"]["StatusEventDto"];
export type TransitionProjectInput = components["schemas"]["TransitionProjectDto"];
export type ProjectStatus = NonNullable<TransitionProjectInput["status"]>;

const isFinancial = (p: Project): p is ProjectFinancial => "saleAmount" in p;

export const isProjectFinancial = isFinancial;

/** Los valores financieros tienen su propia clave de caché para que nunca
 *  entren al caché de las consultas operativas (ADR-05: aislamiento por rol). */
function invalidateProjectData(queryClient: ReturnType<typeof useQueryClient>, id: string): void {
  void queryClient.invalidateQueries({ queryKey: ["projects"] });
  void queryClient.invalidateQueries({ queryKey: ["financial-summary", id] });
}

export type ProjectListParams = { page?: number; limit?: number; q?: string; customerId?: string; status?: string };

export function useProjectList(userId: string, params: ProjectListParams) {
  const search: string[] = [];
  if (params.page) search.push(`page=${params.page}`);
  if (params.limit) search.push(`limit=${params.limit}`);
  if (params.q) search.push(`q=${encodeURIComponent(params.q)}`);
  if (params.customerId) search.push(`customerId=${encodeURIComponent(params.customerId)}`);
  if (params.status) search.push(`status=${encodeURIComponent(params.status)}`);
  const query = search.length ? `?${search.join("&")}` : "";
  return useQuery({
    queryKey: ["projects", userId, "list", params] as const,
    queryFn: () => browserApi.projects.list(query),
  });
}

export function useProjectDetail(userId: string, id: string, enabled = true) {
  return useQuery({
    queryKey: ["projects", userId, "detail", id] as const,
    queryFn: () => browserApi.projects.get(id),
    enabled,
  });
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateProjectInput) => browserApi.projects.create(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useUpdateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateProjectOperationalInput }) =>
      browserApi.projects.update(id, input),
    onSuccess: (_data, { id }) => invalidateProjectData(queryClient, id),
  });
}

export function useUpdateProjectFinancial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateProjectFinancialInput }) =>
      browserApi.projects.updateFinancial(id, input),
    onSuccess: (_data, { id }) => invalidateProjectData(queryClient, id),
  });
}

/** Resumen financiero consolidado; solo ADMIN/FINANCE (el backend decide). */
export function useProjectFinancialSummary(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ["financial-summary", id] as const,
    queryFn: () => browserApi.projects.financialSummary(id) as Promise<ProjectFinancialSummary>,
    enabled,
    retry: false,
  });
}

export function useTransitionProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: TransitionProjectInput }) =>
      browserApi.projects.transition(id, input),
    onSuccess: (_data, { id }) => invalidateProjectData(queryClient, id),
  });
}

export function useProjectStatusEvents(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ["status-events", id] as const,
    queryFn: () => browserApi.projects.statusEvents(id) as Promise<StatusEvent[]>,
    enabled,
    retry: false,
  });
}
