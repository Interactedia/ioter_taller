"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { browserApi } from "@/lib/api/browser";
import type { components } from "@/types/api-generated";

export type DocumentItem = components["schemas"]["DocumentDto"];
export type DocumentList = components["schemas"]["DocumentListResponseDto"];

export function useProjectDocuments(projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["documents", projectId] as const,
    queryFn: () => browserApi.documents.list(projectId) as Promise<DocumentList>,
    enabled,
    retry: false,
  });
}

function invalidateDocuments(queryClient: ReturnType<typeof useQueryClient>, projectId: string): void {
  void queryClient.invalidateQueries({ queryKey: ["documents", projectId] });
}

export function useUploadDocument(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (form: FormData) => browserApi.documents.upload(projectId, form),
    onSuccess: () => invalidateDocuments(queryClient, projectId),
  });
}

export function useDeleteDocument(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => browserApi.documents.delete(id, reason),
    onSuccess: () => invalidateDocuments(queryClient, projectId),
  });
}

/** Descarga autenticada vía BFF con verificación de integridad opcional. */
export async function downloadDocument(id: string, expectedSha256?: string): Promise<Blob> {
  const response = await fetch(`/api/documents/${id}/download`, { credentials: "same-origin" });
  if (!response.ok) {
    let code = "DOWNLOAD_FAILED";
    let message = "No se pudo descargar el documento";
    try {
      const body = (await response.json()) as { code?: string; message?: string };
      if (body.code) code = body.code;
      if (body.message) message = body.message;
    } catch {
      /* binario u otro formato */
    }
    throw new Error(`${code}: ${message}`);
  }
  const blob = await response.blob();
  if (expectedSha256) {
    const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    if (hex !== expectedSha256) throw new Error("INTEGRITY_FAILED: el archivo descargado no coincide");
  }
  return blob;
}
