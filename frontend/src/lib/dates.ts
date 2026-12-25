/**
 * Presentación de fechas para la UI. Formatos DD/MM/AAAA y DD/MM/AAAA HH:mm
 * en zona America/Merida.
 *
 * Regla clave: formatear SIEMPRE la parte textual del valor ISO (o componentes
 * extraídos con Intl en zona fija), nunca convertir a Date local del navegador
 * — eso desplazaría la fecha un día en clientes fuera de Merida.
 * El backend conserva su formato ISO original; estas funciones solo presentan.
 */

const TZ = "America/Merida";

/** Fecha de negocio de hoy en America/Merida como YYYY-MM-DD. Nunca usar toISOString() (día UTC). */
export function meridaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

const fmtDate = new Intl.DateTimeFormat("es-MX", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const fmtDateTime = new Intl.DateTimeFormat("es-MX", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** DD/MM/AAAA a partir de un ISO ("2026-03-05", "2026-03-05T14:30:00Z", Date). */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  if (typeof value === "string") {
    // Fechas de solo calendario (YYYY-MM-DD): formatear la parte textual, sin UTC shift.
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [y, m, d] = value.split("-");
      return `${d}/${m}/${y}`;
    }
    // Fechas de calendario serializadas como medianoche UTC (YYYY-MM-DDT00:00:00…Z,
    // convención del backend para campos `date`): usar la parte textual.
    // Convertirlas a Date desplazaría un día en zonas UTC-6 (Merida).
    if (/^\d{4}-\d{2}-\d{2}T00:00:00(\.\d+)?Z$/.test(value)) {
      const [y, m, d] = value.slice(0, 10).split("-");
      return `${d}/${m}/${y}`;
    }
  }
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return fmtDate.format(date).replace(/(\d+)\/(\d+)\/(\d+)/, (_, d, m, y) => `${d}/${m}/${y}`);
}

/** DD/MM/AAAA HH:mm a partir de un ISO con hora (timestamps). */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return formatDate(value);
  }
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  const parts = fmtDateTime.formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}`;
}
