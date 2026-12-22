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

const isFinancial = (p: Project): p is ProjectFinancial => "saleAmount" in p;

export const isProjectFinancial = isFinancial;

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
    mutationFn: ({ id, input, financial }: { id: string; input: UpdateProjectOperationalInput | UpdateProjectFinancialInput; financial?: boolean }) =>
      browserApi.projects.update(id, input, financial),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}
