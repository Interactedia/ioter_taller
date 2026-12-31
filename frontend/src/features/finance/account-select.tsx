"use client";
import { useQuery } from "@tanstack/react-query";
import { request } from "@/lib/api/browser";
import { ApiErrorNotice } from "@/components/ui/error-notice";
export type Option = {
  id: string;
  name: string;
  description?: string;
  type?: string;
  code?: string;
  archivedAt?: string | null;
};
export function useOptions(resource: string) {
  return useQuery({
    queryKey: ["financial-options", resource],
    gcTime: 0,
    staleTime: 0,
    queryFn: async () => {
      const rows: Option[] = [];
      for (let page = 1; ; page++) {
        const batch = await request<{ items: Option[]; total: number }>(
          "/api/finance/" + resource + "?limit=50&page=" + page,
        );
        rows.push(...batch.items);
        if (!batch.items.length || rows.length >= batch.total || !batch.total) break;
      }
      return rows.filter((r) => !r.archivedAt);
    },
  });
}
export function Options({ resource, receiving = false }: { resource: string; receiving?: boolean }) {
  const q = useOptions(resource);
  return (
    <>
      <option value="">{q.isError ? "Error al cargar" : q.isLoading ? "Cargando…" : "Seleccionar"}</option>
      {q.data
        ?.filter((r) => !receiving || r.type === "CASH" || r.type === "BANK")
        .map((r) => (
          <option value={r.id} key={r.id}>
            {r.name ?? r.description} {r.code}
          </option>
        ))}
    </>
  );
}
export function AccountSelect({
  value,
  onChange,
  receiving = false,
}: {
  value: string;
  onChange: (v: string) => void;
  receiving?: boolean;
}) {
  const q = useOptions("accounts");
  return (
    <label className="block text-sm">
      Cuenta de tesorería
      <select
        className="mt-1 block w-full rounded-md border border-border p-2"
        data-testid="treasury-account"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Selecciona cuenta (obligatoria desde el corte)</option>
        {q.data
          ?.filter((r) => !receiving || ["BANK", "CASH"].includes(r.type ?? ""))
          .map((r) => (
            <option value={r.id} key={r.id}>
              {r.name} · {r.code}
            </option>
          ))}
      </select>
      {q.isError && <ApiErrorNotice error={q.error} />}
    </label>
  );
}
