"use client";

import {
  useState,
  forwardRef,
  type InputHTMLAttributes,
  type ButtonHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { AlertTriangle, CheckCircle2, Eye, EyeOff, Info, Loader2, XCircle } from "lucide-react";

type ButtonVariant = "primary" | "outline" | "ghost" | "danger" | "quiet" | "onDark";
type ButtonSize = "sm" | "md";

const buttonStyles: Record<ButtonVariant, string> = {
  primary: "bg-primary text-primary-foreground hover:bg-ink-soft border border-primary",
  outline: "bg-surface text-foreground border border-border hover:bg-muted hover:border-line-strong",
  quiet: "bg-muted text-foreground border border-transparent hover:bg-border/60",
  ghost: "bg-transparent text-muted-foreground border border-transparent hover:bg-muted hover:text-foreground",
  danger: "bg-destructive text-white border border-destructive hover:bg-destructive/90",
  onDark: "bg-ink-soft text-on-dark border border-ink-line hover:bg-ink-line",
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-[13px] gap-1.5",
  md: "h-11 px-4 text-sm gap-2 md:h-10",
};

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; busy?: boolean }
>(function Button({ className = "", variant = "primary", size = "md", busy, children, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      className={`inline-flex shrink-0 items-center justify-center rounded-md font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-45 ${buttonStyles[variant]} ${buttonSizes[size]} ${className}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy && <Loader2 size={15} className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

export function Field({
  label,
  error,
  children,
  hint,
  htmlFor,
}: {
  label: string;
  error?: string;
  children: ReactNode;
  hint?: string;
  htmlFor?: string;
}) {
  return (
    <div className="space-y-1.5">
      <label className="label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-muted-foreground text-xs">{hint}</p>}
      {error && (
        <p role="alert" className="text-destructive text-xs font-medium">
          {error}
        </p>
      )}
    </div>
  );
}

const controlClass =
  "bg-surface text-foreground h-11 md:h-10 w-full rounded-md border border-border px-3 text-sm transition-colors duration-150 placeholder:text-muted-foreground/70 hover:border-line-strong focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-1 aria-[invalid=true]:border-destructive";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className = "", ...rest }, ref) {
    return <input ref={ref} className={`${controlClass} ${className}`} {...rest} />;
  },
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className = "", children, ...rest }, ref) {
    return (
      <select ref={ref} className={`${controlClass} appearance-none pr-9 ${className}`} {...rest}>
        {children}
      </select>
    );
  },
);

export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} className="pr-11" />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
        aria-pressed={visible}
        className="text-muted-foreground absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-md transition-colors duration-150 hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus"
      >
        {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
      </button>
    </div>
  );
}

const alertIcons = {
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
} as const;

const alertAccent = {
  error: "text-destructive",
  warning: "text-warning",
  info: "text-info",
} as const;

export function Alert({
  severity,
  children,
  "data-testid": testId,
}: {
  severity: "error" | "warning" | "info";
  children: ReactNode;
  "data-testid"?: string;
}) {
  const Icon = alertIcons[severity];
  return (
    <div
      role={severity === "error" ? "alert" : "status"}
      data-testid={testId}
      className="panel flex items-start gap-2.5 p-3 text-sm"
    >
      <Icon size={17} className={`mt-px shrink-0 ${alertAccent[severity]}`} aria-hidden />
      <div className="text-foreground">{children}</div>
    </div>
  );
}

export function SuccessNote({ children, "data-testid": testId }: { children: ReactNode; "data-testid"?: string }) {
  return (
    <div role="status" data-testid={testId} className="panel flex items-start gap-2.5 p-3 text-sm">
      <CheckCircle2 size={17} className="text-success mt-px shrink-0" aria-hidden />
      <div className="text-foreground">{children}</div>
    </div>
  );
}
