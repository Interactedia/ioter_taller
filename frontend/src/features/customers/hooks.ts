"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { browserApi, ApiError } from "@/lib/api/browser";
import type { components } from "@/types/api-generated";

export type Customer = components["schemas"]["CustomerDto"];
export type CustomerProjectCounts = components["schemas"]["CustomerProjectCountsDto"];
export type CreateCustomerInput = components["schemas"]["CreateCustomerDto"];
export type UpdateCustomerInput = components["schemas"]["UpdateCustomerDto"];
export type CustomerList = components["schemas"]["ListResponseDto"] & { items?: Customer[] };

export type CustomerListParams = { page?: number; limit?: number; q?: string; active?: boolean };

const qs = (params: Record<string, string | number | boolean | undefined>): string => {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === "" ) continue;
    parts.push(`${k}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join("&")}` : "";
};

export const customerKeys = {
  scope: ["customers"] as const,
  list: (userId: string, params: CustomerListParams) => ["customers", userId, "list", params] as const,
  detail: (userId: string, id: string) => ["customers", userId, "detail", id] as const,
};

export function useCustomerList(userId: string, params: CustomerListParams) {
  return useQuery({
    queryKey: customerKeys.list(userId, params),
    queryFn: () => browserApi.customers.list(qs(params)),
  });
}

export function useCustomerProjectCounts(userId: string) {
  return useQuery({
    queryKey: ["customers", userId, "project-counts"] as const,
    queryFn: () => browserApi.customers.projectCounts() as Promise<CustomerProjectCounts[]>,
  });
}

export function useCustomerDetail(userId: string, id: string, enabled = true) {
  return useQuery({
    queryKey: customerKeys.detail(userId, id),
    queryFn: () => browserApi.customers.get(id),
    enabled,
  });
}

export function useCreateCustomer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCustomerInput) => browserApi.customers.create(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: customerKeys.scope });
    },
  });
}

export function useUpdateCustomer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateCustomerInput }) => browserApi.customers.update(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: customerKeys.scope });
    },
  });
}
