"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { meridaToday } from "@/lib/dates";
import { Input } from "./primitives";

/**
 * DateInput — captura de fecha con formato visible fijo DD/MM/AAAA,
 * independiente del locale del navegador (BUG-FECHA-01).
 *
 * - Valor interno ISO crudo `YYYY-MM-DD` (vacío = "").
 * - Captura manual con máscara DD/MM/AAAA.
 * - Calendario emergente en español, zona America/Merida.
 * - Preserva `min` / `max` (ISO) en el calendario y en la validación.
 */

const TZ = "America/Merida";
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["L", "M", "X", "J", "V", "S", "D"]; // semana inicia lunes

function isoToDisplay(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function displayToIso(text: string): string | null {
  const m = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const [, d, mo, y] = m;
  const dt = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  if (dt.getUTCMonth() !== Number(mo) - 1 || dt.getUTCDate() !== Number(d)) return null;
  return `${y}-${mo}-${d}`;
}

function isoParts(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Máscara de dígitos → DD/MM/AAAA mientras se escribe. */
function mask(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, 8);
  const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean);
  return parts.join("/");
}

export function DateInput({
  value,
  onChange,
  min,
  max,
  invalid,
  className = "",
  ...rest
}: {
  value: string;
  onChange: (iso: string) => void;
  /** Límite inferior ISO YYYY-MM-DD (inclusive). */
  min?: string;
  /** Límite superior ISO YYYY-MM-DD (inclusive). */
  max?: string;
  invalid?: boolean;
  className?: string;
  /** data-testid opcional para pruebas; deriva -calendar y -popover. */
  "data-testid"?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "min" | "max" | "type" | "data-testid">) {
  const today = meridaToday();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string>(value ? isoToDisplay(value) : "");
  const [view, setView] = useState(() => isoParts(value || today));
  const rootRef = useRef<HTMLDivElement>(null);
  const inputId = useId();

  useEffect(() => {
    setDraft(value ? isoToDisplay(value) : "");
  }, [value]);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  /** Mientras se escribe solo actualiza la máscara visible; el valor interno se propaga en blur. */
  function commit(text: string) {
    setDraft(text);
  }

  function onBlur() {
    if (draft === "") {
      if (value) onChange("");
      return;
    }
    const iso = displayToIso(draft);
    if (!iso) {
      setDraft(value ? isoToDisplay(value) : ""); // revierte texto inválido
      return;
    }
    // Propaga la fecha válida tecleada; los límites min/max los aplica el
    // calendario (días deshabilitados) y la validación del formulario con
    // mensaje junto al campo — nunca un clamp silencioso.
    setDraft(isoToDisplay(iso));
    if (iso !== value) onChange(iso);
  }

  function pick(iso: string) {
    onChange(iso);
    setDraft(isoToDisplay(iso));
    setOpen(false);
  }

  function openCalendar() {
    const base = isoParts(value || today);
    setView(base);
    setOpen((v) => !v);
  }

  // Cuadrícula del mes visible (semana inicia lunes).
  const grid = (() => {
    const first = new Date(Date.UTC(view.y, view.m - 1, 1));
    const startDow = (first.getUTCDay() + 6) % 7; // lunes = 0
    const daysInMonth = new Date(Date.UTC(view.y, view.m, 0)).getUTCDate();
    const cells: (string | null)[] = Array(startDow).fill(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(`${view.y}-${String(view.m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    }
    return cells;
  })();

  const inRange = (iso: string) => (!min || cmp(iso, min) >= 0) && (!max || cmp(iso, max) <= 0);
  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(view.y, view.m - 1 + delta, 1));
    setView({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: 1 });
  };

  const testId = rest["data-testid"] ?? "date";

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <div className="relative">
        <Input
          id={inputId}
          inputMode="numeric"
          placeholder="DD/MM/AAAA"
          value={draft}
          onChange={(e) => commit(mask(e.target.value))}
          onBlur={onBlur}
          aria-invalid={invalid || undefined}
          className="pr-11"
          {...rest}
        />
        <button
          type="button"
          onClick={openCalendar}
          aria-label="Abrir calendario"
          aria-expanded={open}
          data-testid={`${testId}-calendar`}
          className="text-muted-foreground absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-md transition-colors duration-150 hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus"
        >
          <CalendarDays size={17} aria-hidden />
        </button>
      </div>
      {open && (
        <div
          className="bg-surface border-border absolute z-40 mt-1 w-64 rounded-md border p-2 shadow-lg"
          data-testid={`${testId}-popover`}
        >
          <div className="mb-1 flex items-center justify-between">
            <button type="button" onClick={() => shiftMonth(-1)} aria-label="Mes anterior" className="text-muted-foreground hover:text-foreground rounded p-1">
              <ChevronLeft size={15} aria-hidden />
            </button>
            <span className="text-sm font-semibold capitalize">{MESES[view.m - 1]} {view.y}</span>
            <button type="button" onClick={() => shiftMonth(1)} aria-label="Mes siguiente" className="text-muted-foreground hover:text-foreground rounded p-1">
              <ChevronRight size={15} aria-hidden />
            </button>
          </div>
          <div className="text-muted-foreground grid grid-cols-7 text-center text-[11px]">
            {DIAS.map((d) => <span key={d}>{d}</span>)}
          </div>
          <div className="grid grid-cols-7 text-center text-[13px]">
            {grid.map((iso, i) =>
              iso === null ? (
                <span key={`e${i}`} />
              ) : (
                <button
                  key={iso}
                  type="button"
                  disabled={!inRange(iso)}
                  onClick={() => pick(iso)}
                  className={[
                    "mx-auto flex h-7 w-7 items-center justify-center rounded-full",
                    iso === value ? "bg-primary text-primary-foreground font-semibold" : "hover:bg-muted",
                    iso === today && iso !== value ? "border border-accent" : "",
                    inRange(iso) ? "" : "opacity-30",
                  ].join(" ")}
                >
                  {isoParts(iso).d}
                </button>
              ),
            )}
          </div>
          <div className="border-border mt-1 flex justify-end border-t pt-1">
            <button
              type="button"
              onClick={() => inRange(today) && pick(today)}
              disabled={!inRange(today)}
              className="text-accent rounded px-2 py-1 text-xs font-semibold hover:underline disabled:opacity-30"
            >
              Hoy
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
