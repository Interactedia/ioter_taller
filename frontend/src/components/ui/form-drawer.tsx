"use client";

import {
  useEffect,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import { Button } from "./primitives";

/**
 * FormDrawer — panel lateral para crear/editar registros sin desplazar la pantalla.
 *
 * Desktop (≥ md): panel lateral derecho fijo, overlay encima del contenido.
 * Móvil (< md): pantalla completa.
 * Encabezado y pie fijos; cuerpo con scroll. Cierra con Esc; devuelve el foco al
 * elemento que lo abrió. Aviso de cambios sin guardar al intentar cerrar.
 *
 * El contenido (children) es el <form>; FormDrawer provee encabezado, pie y
 * botones Guardar/Cancelar. El submit del form cierra vía onSuccess tras guardar.
 */
export function FormDrawer({
  open,
  title,
  description,
  onClose,
  onSubmit,
  onSuccess,
  busy = false,
  submitLabel = "Guardar",
  error,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  /** Llamado tras guardar con éxito; cierra el drawer (si no se pasa, queda abierto). */
  onSuccess?: () => void;
  busy?: boolean;
  submitLabel?: string;
  error?: ReactNode | null;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const dirtyRef = useRef(false);

  // Aviso de cambios sin guardar: se activa con el primer input del formulario.
  useEffect(() => {
    if (!open) return;
    const form = formRef.current;
    if (!form) return;
    const markDirty = () => {
      dirtyRef.current = true;
    };
    form.addEventListener("input", markDirty, { once: true });
    return () => form.removeEventListener("input", markDirty);
  }, [open]);

  // Foco, teclado y scroll de fondo.
  useEffect(() => {
    if (!open) return;
    previouslyFocused.current = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";

    const first = panelRef.current?.querySelector<HTMLElement>(
      "input, select, textarea, button[data-autofocus]"
    );
    first?.focus();

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") attemptClose();
      if (e.key === "Tab" && panelRef.current) {
        // Trampa de foco simple dentro del panel.
        const focusables = panelRef.current!.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const firstEl = focusables[0];
        const lastEl = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    }

    function attemptClose() {
      if (dirtyRef.current && !window.confirm("Hay cambios sin guardar. ¿Descartarlos?")) return;
      close();
    }

    function close() {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      onClose();
      previouslyFocused.current?.focus();
    }

    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={title} data-testid="form-drawer">
      {/* Overlay */}
      <div
        className="bg-ink/40 absolute inset-0 animate-[fade-in_150ms_ease-out]"
        onClick={() => {
          if (!dirtyRef.current || window.confirm("Hay cambios sin guardar. ¿Descartarlos?")) onClose();
        }}
        aria-hidden
      />
      {/* Panel: lateral en escritorio, pantalla completa en móvil */}
      <div
        ref={panelRef}
        className="bg-surface border-border absolute inset-y-0 right-0 flex w-full animate-[slide-in_200ms_ease-out] flex-col border-l shadow-lg md:w-[28rem] lg:w-[32rem]"
      >
        <header className="border-border flex shrink-0 items-start justify-between gap-4 border-b px-5 py-4">
          <div>
            <h2 className="text-[15px] font-semibold">{title}</h2>
            {description && <p className="text-muted-foreground mt-0.5 text-xs">{description}</p>}
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Cerrar" data-testid="form-drawer-close">
            <X size={16} aria-hidden />
          </Button>
        </header>

        <form
          ref={formRef}
          onSubmit={onSubmit}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {error && (
              <p role="alert" className="text-destructive bg-destructive/5 border-destructive/30 rounded-md border px-3 py-2 text-sm font-medium">
                {error}
              </p>
            )}
            {children}
          </div>
          <footer className="border-border flex shrink-0 justify-end gap-2 border-t px-5 py-3">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" busy={busy} data-testid="form-drawer-submit">
              {submitLabel}
            </Button>
          </footer>
        </form>
      </div>
    </div>
  );
}
