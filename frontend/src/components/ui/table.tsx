"use client";
import type { ReactNode } from "react";
import { Inbox } from "lucide-react";

const badgeTones = {
  neutral: "bg-muted text-muted-foreground border-border",
  muted: "bg-muted text-muted-foreground border-border",
  info: "bg-[#eef2ff] text-info border-[#dbe3fd]",
  success: "bg-[#e9f6ee] text-success border-[#cfe9d9]",
  warning: "bg-[#fdf3e3] text-warning border-[#f2e2c4]",
  danger: "bg-[#fdeceb] text-destructive border-[#f6d5d2]",
} as const;

export type BadgeTone = keyof typeof badgeTones;

export function Badge({
  children,
  tone = "neutral",
  testId,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  testId?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 text-[11.5px] font-semibold leading-4 ${badgeTones[tone]}`}
      data-testid={testId ?? "status-badge"}
    >
      {children}
    </span>
  );
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="panel overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="bg-muted/70 text-left">
          <tr>
            {head.map((h) => (
              <th
                key={h}
                scope="col"
                className="text-muted-foreground border-b border-border px-3 py-2 text-[12px] font-semibold whitespace-nowrap"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </div>
  );
}

export function EmptyState({ message, testId }: { message: string; testId?: string }) {
  return (
    <div
      className="panel flex flex-col items-center gap-2 px-6 py-12 text-center"
      data-testid={testId ?? "empty-state"}
    >
      <Inbox size={22} className="text-muted-foreground/70" aria-hidden />
      <p className="text-muted-foreground max-w-sm text-sm">{message}</p>
    </div>
  );
}

export function Spinner({ label = "Cargando…" }: { label?: string }) {
  return (
    <div
      className="flex items-center gap-2.5 p-8 text-muted-foreground"
      role="status"
      aria-live="polite"
      data-testid="loading-state"
    >
      <span className="border-muted-foreground/30 border-t-muted-foreground h-3.5 w-3.5 animate-spin rounded-full border-2" aria-hidden />
      <span className="text-sm">{label}</span>
    </div>
  );
}
