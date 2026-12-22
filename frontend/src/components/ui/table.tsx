"use client";
import type { ReactNode } from "react";

export function Badge({ children, tone = "neutral", testId }: { children: ReactNode; tone?: "neutral" | "info" | "success" | "warning" | "danger" | "muted"; testId?: string }) {
  const tones = {
    neutral: "bg-muted text-muted-foreground border-border",
    info: "bg-blue-50 text-blue-700 border-blue-200",
    success: "bg-green-50 text-success border-green-200",
    warning: "bg-amber-50 text-warning border-amber-200",
    danger: "bg-red-50 text-destructive border-red-200",
    muted: "bg-muted text-muted-foreground border-border",
  } as const;
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`} data-testid={testId ?? "status-badge"}>
      {children}
    </span>
  );
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="bg-muted text-left">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2.5 font-medium whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">{children}</tbody>
      </table>
    </div>
  );
}

export function EmptyState({ message, testId }: { message: string; testId?: string }) {
  return (
    <div className="rounded-lg border border-dashed p-8 text-center" data-testid={testId ?? "empty-state"}>
      <p className="text-muted-foreground text-sm">{message}</p>
    </div>
  );
}

export function Spinner({ label = "Cargando…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center p-8" role="status" aria-live="polite" data-testid="loading-state">
      <span className="text-muted-foreground text-sm">{label}</span>
    </div>
  );
}
