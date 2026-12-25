"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { browserApi } from "@/lib/api/browser";
import type { components } from "@/types/api-generated";

export type Supplier = components["schemas"]["SupplierDto"];
export type ExpenseCategory = components["schemas"]["ExpenseCategoryDto"];
export type Template = components["schemas"]["TemplateDto"];

const qs = (params: Record<string, string | number | boolean | undefined>): string => {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === "") continue;
    parts.push(`${k}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join("&")}` : "";
};

// Los catálogos alimentan también los formularios de gastos (expense-catalogs), invalidamos ambos.
const CATALOG_SCOPES = [
  ["suppliers-admin"],
  ["expense-categories-admin"],
  ["templates-admin"],
  ["expense-catalogs"],
  ["templates"],
] as const;

function invalidateCatalogs(queryClient: ReturnType<typeof useQueryClient>) {
  for (const scope of CATALOG_SCOPES) void queryClient.invalidateQueries({ queryKey: scope });
}

type ListParams = { q?: string; active?: boolean; page?: number; limit?: number };

type NamedList<T> = { items: T[]; page: number; limit: number; total: number };

// ---------- Proveedores ----------
export function useSupplierList(params: ListParams) {
  return useQuery({
    queryKey: ["suppliers-admin", "list", params] as const,
    queryFn: () => browserApi.suppliers.list(qs(params)) as Promise<NamedList<Supplier>>,
  });
}
export function useCreateSupplier() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: components["schemas"]["CreateSupplierDto"]) => browserApi.suppliers.create(input),
    onSuccess: () => invalidateCatalogs(queryClient),
  });
}
export function useUpdateSupplier() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: components["schemas"]["UpdateSupplierDto"] }) =>
      browserApi.suppliers.update(id, input),
    onSuccess: () => invalidateCatalogs(queryClient),
  });
}
export function useArchiveSupplier() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => browserApi.suppliers.archive(id),
    onSuccess: () => invalidateCatalogs(queryClient),
  });
}

// ---------- Categorías de gastos ----------
export function useExpenseCategoryList(params: ListParams) {
  return useQuery({
    queryKey: ["expense-categories-admin", "list", params] as const,
    queryFn: () => browserApi.expenseCategories.list(qs(params)) as Promise<NamedList<ExpenseCategory>>,
  });
}
export function useCreateExpenseCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: components["schemas"]["CreateExpenseCategoryDto"]) => browserApi.expenseCategories.create(input),
    onSuccess: () => invalidateCatalogs(queryClient),
  });
}
export function useUpdateExpenseCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: components["schemas"]["UpdateExpenseCategoryDto"] }) =>
      browserApi.expenseCategories.update(id, input),
    onSuccess: () => invalidateCatalogs(queryClient),
  });
}
export function useArchiveExpenseCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => browserApi.expenseCategories.archive(id),
    onSuccess: () => invalidateCatalogs(queryClient),
  });
}

// ---------- Plantillas ----------
export function useTemplateListAdmin(params: ListParams) {
  return useQuery({
    queryKey: ["templates-admin", "list", params] as const,
    queryFn: () => browserApi.templates.listAll() as Promise<Template[]>,
  });
}
export function useCreateTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: components["schemas"]["CreateTemplateDto"]) => browserApi.templates.create(input),
    onSuccess: () => invalidateCatalogs(queryClient),
  });
}
export function useUpdateTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: components["schemas"]["UpdateTemplateDto"] }) =>
      browserApi.templates.update(id, input),
    onSuccess: () => invalidateCatalogs(queryClient),
  });
}
export function useReplaceTemplateStages() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: components["schemas"]["ReplaceTemplateStagesDto"] }) =>
      browserApi.templates.replaceStages(id, input),
    onSuccess: () => invalidateCatalogs(queryClient),
  });
}
export function useArchiveTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => browserApi.templates.archive(id),
    onSuccess: () => invalidateCatalogs(queryClient),
  });
}
