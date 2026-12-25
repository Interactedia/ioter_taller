"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { invalidateDashboard } from "@/features/dashboard/hooks";
import { browserApi, ApiError } from "@/lib/api/browser";
import type { components } from "@/types/api-generated";

export type ProductionItem = components["schemas"]["ItemDto"];
export type ProductionStage = components["schemas"]["StageDto"];
export type ProductionTask = components["schemas"]["TaskDto"];
export type ProductionTemplate = components["schemas"]["TemplateDto"];
export type CreateItemInput = components["schemas"]["CreateItemDto"];
export type UpdateItemInput = components["schemas"]["UpdateItemDto"];
export type CreateStageInput = components["schemas"]["CreateStageDto"];
export type CreateTaskInput = components["schemas"]["CreateTaskDto"];

/** Claves de caché aisladas por identidad y proyecto (ADR-13 §4/§5). */
function invalidateProduction(queryClient: ReturnType<typeof useQueryClient>, projectId: string): void {
  void queryClient.invalidateQueries({ queryKey: ["production", projectId] });
  // El avance del proyecto vive en el detalle; se refresca tras cada mutación.
  void queryClient.invalidateQueries({ queryKey: ["projects"] });
  invalidateDashboard(queryClient);
}

export function useProductionItems(projectId: string, enabled = true) {
  return useQuery({
    queryKey: ["production", projectId, "items"] as const,
    queryFn: () => browserApi.production.listItems(projectId) as Promise<ProductionItem[]>,
    enabled,
  });
}

export function useTemplates(enabled = true) {
  return useQuery({
    queryKey: ["templates", "active"] as const,
    queryFn: () => browserApi.templates.list() as Promise<ProductionTemplate[]>,
    enabled,
    retry: false,
  });
}

export function useCreateItem(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateItemInput) => browserApi.production.createItem(projectId, input),
    onSuccess: () => invalidateProduction(queryClient, projectId),
  });
}

export function useUpdateItem(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateItemInput }) =>
      browserApi.production.updateItem(id, input),
    onSuccess: () => invalidateProduction(queryClient, projectId),
  });
}

export function useCancelItem(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      browserApi.production.cancelItem(id, { reason }),
    onSuccess: () => invalidateProduction(queryClient, projectId),
  });
}

export function useStages(itemId: string, projectId: string, enabled = true) {
  return useQuery({
    queryKey: ["production", projectId, "item", itemId, "stages"] as const,
    queryFn: () => browserApi.production.listStages(itemId) as Promise<ProductionStage[]>,
    enabled,
  });
}

export function useCreateStage(projectId: string, itemId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateStageInput) => browserApi.production.createStage(itemId, input),
    onSuccess: () => invalidateProduction(queryClient, projectId),
  });
}

export function useStageAction(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      stageId,
      action,
      input,
    }: {
      stageId: string;
      action: "progress" | "status" | "reopen" | "update";
      input: Record<string, unknown>;
    }) => {
      if (action === "progress") return browserApi.production.setStageProgress(stageId, input as { progress: number });
      if (action === "status") return browserApi.production.setStageStatus(stageId, input as { status: string; reason?: string });
      if (action === "reopen") return browserApi.production.reopenStage(stageId, input as { reason: string });
      return browserApi.production.updateStage(stageId, input);
    },
    onSuccess: () => invalidateProduction(queryClient, projectId),
  });
}

export function useTasks(stageId: string, projectId: string, enabled = true) {
  return useQuery({
    queryKey: ["production", projectId, "stage", stageId, "tasks"] as const,
    queryFn: () => browserApi.production.listTasks(stageId) as Promise<ProductionTask[]>,
    enabled,
  });
}

export function useCreateTask(projectId: string, stageId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTaskInput) => browserApi.production.createTask(stageId, input),
    onSuccess: () => invalidateProduction(queryClient, projectId),
  });
}

export function useTaskAction(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      taskId,
      action,
      input,
    }: {
      taskId: string;
      action: "status" | "update";
      input: Record<string, unknown>;
    }) => {
      if (action === "status") return browserApi.production.setTaskStatus(taskId, input as { status: string });
      return browserApi.production.updateTask(taskId, input);
    },
    onSuccess: () => invalidateProduction(queryClient, projectId),
  });
}

export { ApiError };
