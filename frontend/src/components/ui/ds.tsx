"use client";
import type { ReactNode } from "react";

/**
 * Patrones compartidos del sistema visual "Signal & Steel".
 * Referencia: design-system/ioter-taller/MASTER.md
 */
/** Encabezado de página: contexto arriba, acción a la derecha. */
export function PageHeader({
  eyebrow,
  title,
  titleTestId,
  description,
  actions,
}: {
  eyebrow?: ReactNode;
  title: string;
  titleTestId?: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-border pb-4">
      <div className="min-w-0">
        {eyebrow && <div className="text-muted-foreground mb-1 text-[12px] font-semibold">{eyebrow}</div>}
        <h1
          className="text-foreground text-[26px] leading-tight font-semibold tracking-[-0.015em]"
          data-testid={titleTestId}
        >
          {title}
        </h1>
        {description && <p className="text-muted-foreground mt-1.5 text-sm">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Panel: superficie clara con filete, encabezado opcional y acciones. */
export function Panel({
  title,
  description,
  actions,
  children,
  className = "",
  bodyClassName = "",
  "data-testid": testId,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  "data-testid"?: string;
}) {
  return (
    <section className={`panel ${className}`} data-testid={testId}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] leading-6 font-semibold">{title}</h2>}
            {description && <p className="text-muted-foreground mt-0.5 text-xs">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={`px-4 py-4 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

/** Barra de herramientas: filtros y acciones en una sola línea. */
export function Toolbar({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`flex flex-wrap items-end gap-2 ${className}`}>{children}</div>;
}

/** Medidor de avance: riel fino, relleno de señal, valor tabular. */
export function Meter({ value, label, className = "" }: { value: number; label?: ReactNode; className?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div
        className="bg-border/70 h-1.5 min-w-16 flex-1 overflow-hidden rounded-full"
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={typeof label === "string" ? label : "Avance"}
      >
        <div className="bg-accent h-full rounded-full transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
      {label !== undefined && <span className="tnum text-muted-foreground w-12 shrink-0 text-right text-xs">{label}</span>}
    </div>
  );
}

/** Dato puntual: rótulo arriba, valor con jerarquía, nota debajo. */
export function Stat({
  label,
  value,
  hint,
  emphasis = false,
  testId,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  emphasis?: boolean;
  testId?: string;
}) {
  return (
    <div>
      <dt className="text-muted-foreground text-[12px] font-semibold">{label}</dt>
      <dd
        className={`tnum mt-1 font-semibold ${emphasis ? "text-accent-strong text-[19px]" : "text-foreground text-[17px]"}`}
        data-testid={testId}
      >
        {value}
      </dd>
      {hint && <p className="text-muted-foreground mt-0.5 text-xs">{hint}</p>}
    </div>
  );
}
