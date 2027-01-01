"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { invalidateDashboard } from "@/features/dashboard/hooks";
import { browserApi } from "@/lib/api/browser";
import type { components } from "@/types/api-generated";

export type Payment = components["schemas"]["PaymentDto"];
export type CreatePaymentInput = components["schemas"]["CreatePaymentDto"] & {treasuryAccountId?:string};
export type Expense = Omit<components["schemas"]["ExpenseDto"],"paymentStatus"> & {receiptType?:"INVOICE"|"TICKET"|"NONE"|null;paymentStatus:"PENDING"|"PARTIAL"|"PAID";payableId:string|null;outstanding:string};
export type ExpenseList = Omit<components["schemas"]["ExpenseListResponseDto"],"items"> & {items:Expense[]};
export type CreateExpenseInput = components["schemas"]["CreateExpenseDto"] & {treasuryAccountId?:string;dueDate?:string};
export type Supplier = components["schemas"]["SupplierDto"];
export type ExpenseCategory = components["schemas"]["ExpenseCategoryDto"];
export type ProjectFinancialSummary = components["schemas"]["ProjectFinancialSummaryDto"];

/** Claves aisladas por proyecto; tras cada mutación se refrescan listas y resumen
 *  financiero, que lo calcula siempre el backend (ADR-04/07: sin cálculos duplicados). */
function invalidateFinance(queryClient: ReturnType<typeof useQueryClient>, projectId: string): void {
  void queryClient.invalidateQueries({ queryKey: ["payments", projectId] });
  void queryClient.invalidateQueries({ queryKey: ["expenses", projectId] });
  void queryClient.invalidateQueries({ queryKey: ["financial-summary", projectId] });
  void queryClient.invalidateQueries({ queryKey: ["projects"] });
  invalidateDashboard(queryClient);
}

export function usePayments(projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["payments", projectId] as const,
    queryFn: () => browserApi.finance.listPayments(projectId) as Promise<{ items: Payment[]; total: number }>,
    enabled,
    retry: false,
  });
}

export function useCreatePayment(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreatePaymentInput) => browserApi.finance.createPayment(projectId, input),
    onSuccess: () => invalidateFinance(queryClient, projectId),
  });
}

export function useVoidPayment(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => browserApi.finance.voidPayment(id, { reason }),
    onSuccess: () => invalidateFinance(queryClient, projectId),
  });
}

export function useExpenses(projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["expenses", projectId] as const,
    queryFn: () => browserApi.finance.listExpenses(projectId) as Promise<ExpenseList>,
    enabled,
    retry: false,
  });
}

export function useCreateExpense(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateExpenseInput) => browserApi.finance.createExpense(projectId, input),
    onSuccess: () => invalidateFinance(queryClient, projectId),
  });
}

export function useMarkExpensePaid(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, paidOn, clientRequestId, treasuryAccountId }: { id: string; paidOn: string; clientRequestId?:string; treasuryAccountId?: string }) => browserApi.finance.markExpensePaid(id, { paidOn, clientRequestId, treasuryAccountId }),
    onSuccess: () => invalidateFinance(queryClient, projectId),
  });
}

export function useVoidExpense(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => browserApi.finance.voidExpense(id, { reason }),
    onSuccess: () => invalidateFinance(queryClient, projectId),
  });
}

export function useSuppliers(enabled: boolean) {
  return useQuery({
    queryKey: ["expense-catalogs", "suppliers"] as const,
    queryFn: () => browserApi.expenseCatalogs.list("suppliers") as Promise<{ items: Supplier[] }>,
    enabled,
    retry: false,
  });
}

export function useExpenseCategories(enabled: boolean) {
  return useQuery({
    queryKey: ["expense-catalogs", "categories"] as const,
    queryFn: () => browserApi.expenseCatalogs.list("categories") as Promise<{ items: ExpenseCategory[] }>,
    enabled,
    retry: false,
  });
}
