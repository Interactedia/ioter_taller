"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { browserApi } from "@/lib/api/browser";
import type { components } from "@/types/api-generated";

export type AdminUser = components["schemas"]["UserDto"];
export type CreateUserInput = components["schemas"]["CreateUserDto"];
export type UpdateUserInput = components["schemas"]["UpdateUserDto"];
export type UserList = { items: AdminUser[]; page: number; limit: number; total: number };

const qs = (params: Record<string, string | number | boolean | undefined>): string => {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === "") continue;
    parts.push(`${k}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join("&")}` : "";
};

export const userKeys = {
  scope: ["users-admin"] as const,
  list: (params: UserListParams) => ["users-admin", "list", params] as const,
};

export type UserListParams = { q?: string; role?: string; active?: boolean; page?: number; limit?: number };

export function useUserList(params: UserListParams) {
  return useQuery({
    queryKey: userKeys.list(params),
    queryFn: () => browserApi.users.list(qs(params)) as Promise<UserList>,
  });
}

export function useUserDetail(id: string, enabled = true) {
  return useQuery({
    queryKey: ["users-admin", "detail", id] as const,
    queryFn: () => browserApi.users.get(id) as Promise<AdminUser>,
    enabled,
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateUserInput) => browserApi.users.create(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: userKeys.scope });
    },
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateUserInput }) => browserApi.users.update(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: userKeys.scope });
    },
  });
}

export function useDeactivateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => browserApi.users.deactivate(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: userKeys.scope });
    },
  });
}

export function useResetPassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, newPassword }: { id: string; newPassword: string }) =>
      browserApi.users.resetPassword(id, newPassword),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: userKeys.scope });
    },
  });
}
