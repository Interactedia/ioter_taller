"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { invalidateDashboard } from "@/features/dashboard/hooks";
import { browserApi } from "@/lib/api/browser";
import type { components } from "@/types/api-generated";

export type Worker = components["schemas"]["WorkerDto"];
export type CreateWorkerInput = components["schemas"]["CreateWorkerDto"];
export type UpdateWorkerInput = components["schemas"]["UpdateWorkerDto"];
export type WorkerRate = components["schemas"]["WorkerRateDto"];
export type CreateWorkerRateInput = components["schemas"]["CreateWorkerRateDto"];
export type TimeEntry = components["schemas"]["TimeEntryFinancialDto"];
export type CreateTimeEntryInput = components["schemas"]["CreateTimeEntryDto"];

export type WorkerListParams = { page?: number; limit?: number; q?: string; active?: boolean };
export type TimeEntryListParams = {
  page?: number;
  limit?: number;
  workerId?: string;
  itemId?: string;
  stageId?: string;
  voided?: "true" | "false";
};

const qs = (params: Record<string, string | number | boolean | undefined>): string => {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === "") continue;
    parts.push(`${k}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join("&")}` : "";
};

export const workerKeys = {
  scope: ["workers"] as const,
  list: (userId: string, params: WorkerListParams) => ["workers", userId, "list", params] as const,
  detail: (userId: string, id: string) => ["workers", userId, "detail", id] as const,
  rates: (userId: string, id: string) => ["workers", userId, "rates", id] as const,
};

export const timeEntryKeys = {
  scope: ["time-entries"] as const,
  byProject: (projectId: string, params: TimeEntryListParams) =>
    ["time-entries", projectId, params] as const,
};

function invalidateWorkers(queryClient: ReturnType<typeof useQueryClient>): void {
  void queryClient.invalidateQueries({ queryKey: workerKeys.scope });
}

function invalidateTimeEntries(
  queryClient: ReturnType<typeof useQueryClient>,
  projectId: string,
): void {
  void queryClient.invalidateQueries({ queryKey: timeEntryKeys.scope });
  void queryClient.invalidateQueries({ queryKey: ["financial-summary", projectId] });
  void queryClient.invalidateQueries({ queryKey: ["projects"] });
  invalidateDashboard(queryClient);
}

export function useWorkerList(userId: string, params: WorkerListParams) {
  return useQuery({
    queryKey: workerKeys.list(userId, params),
    queryFn: () => browserApi.workers.list(qs(params)),
  });
}

export function useWorkerDetail(userId: string, id: string) {
  return useQuery({
    queryKey: workerKeys.detail(userId, id),
    queryFn: () => browserApi.workers.get(id),
  });
}

export function useCreateWorker() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateWorkerInput) => browserApi.workers.create(input),
    onSuccess: () => invalidateWorkers(queryClient),
  });
}

export function useUpdateWorker() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateWorkerInput }) =>
      browserApi.workers.update(id, input),
    onSuccess: () => invalidateWorkers(queryClient),
  });
}

export function useDeactivateWorker() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => browserApi.workers.deactivate(id),
    onSuccess: () => invalidateWorkers(queryClient),
  });
}

export function useWorkerRates(userId: string, workerId: string, enabled: boolean) {
  return useQuery({
    queryKey: workerKeys.rates(userId, workerId),
    queryFn: () => browserApi.workers.listRates(workerId) as Promise<WorkerRate[]>,
    enabled,
    retry: false,
  });
}

export function useCreateWorkerRate(workerId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateWorkerRateInput) => browserApi.workers.createRate(workerId, input),
    onSuccess: () => invalidateWorkers(queryClient),
  });
}

export function useProjectTimeEntries(projectId: string, params: TimeEntryListParams, enabled: boolean) {
  return useQuery({
    queryKey: timeEntryKeys.byProject(projectId, params),
    queryFn: () =>
      browserApi.timeEntries.listByProject(projectId, qs(params)) as Promise<{
        items: TimeEntry[];
        total: number;
      }>,
    enabled,
    retry: false,
  });
}

export function useCreateTimeEntry(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTimeEntryInput) => browserApi.timeEntries.create(projectId, input),
    onSuccess: () => invalidateTimeEntries(queryClient, projectId),
  });
}

export function useVoidTimeEntry(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => browserApi.timeEntries.void(id, { reason }),
    onSuccess: () => invalidateTimeEntries(queryClient, projectId),
  });
}
