"use client";

import { useState, forwardRef, type InputHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";

type ButtonVariant = "primary" | "outline" | "ghost" | "danger";

const buttonStyles: Record<ButtonVariant, string> = {
  primary: "bg-primary text-primary-foreground hover:bg-blue-700 disabled:opacity-50",
  outline: "border bg-surface text-foreground hover:bg-muted disabled:opacity-50",
  ghost: "text-foreground hover:bg-muted disabled:opacity-50",
  danger: "bg-destructive text-white hover:bg-red-700 disabled:opacity-50",
};

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; busy?: boolean }
>(function Button({ className = "", variant = "primary", busy, children, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 ${buttonStyles[variant]} ${className}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {children}
    </button>
  );
});

export function Field({
  label,
  error,
  children,
  hint,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium">{label}</label>
      {children}
      {hint && !error && <p className="text-muted-foreground text-xs">{hint}</p>}
      {error && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className = "", ...rest }, ref) {
    return (
      <input
        ref={ref}
        className={`bg-surface h-11 w-full rounded-md border px-3 text-sm focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-1 aria-[invalid=true]:border-destructive ${className}`}
        {...rest}
      />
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
        className="text-muted-foreground absolute inset-y-0 right-0 flex w-11 items-center justify-center hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus"
      >
        {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
      </button>
    </div>
  );
}

export function Alert({ severity, children, "data-testid": testId }: { severity: "error" | "warning" | "info"; children: ReactNode; "data-testid"?: string }) {
  const styles = {
    error: "border-destructive/40 bg-red-50 text-destructive",
    warning: "border-warning/40 bg-amber-50 text-warning",
    info: "border-border bg-muted text-muted-foreground",
  } as const;
  return (
    <div role={severity === "error" ? "alert" : "status"} data-testid={testId} className={`rounded-md border px-4 py-3 text-sm ${styles[severity]}`}>
      {children}
    </div>
  );
}
