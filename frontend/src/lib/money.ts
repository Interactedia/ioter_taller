/**
 * Aritmética decimal exacta para presentación de importes (MXN, 2 decimales).
 * Solo operaciones de presentación sobre strings ya calculados por el backend
 * (ADR-05: las reglas financieras viven en el backend; aquí no se duplican).
 * Un operando desconocido devuelve null: nunca se convierte en cero.
 */

type Cents = bigint;

const SCALE = 100n;

/** "1234.5" | "1234.50" -> centavos exactos; desconocido/invalido -> null. */
export function toCents(v: string | null | undefined): Cents | null {
  if (v == null || v === "" || v === "—") return null;
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(v.trim());
  if (!m) return null;
  const int = BigInt(m[1]) * SCALE;
  const frac = m[2] ? BigInt(m[2].padEnd(2, "0")) : 0n;
  return int + frac;
}

/** Centavos -> string "1234.50"; null -> "" (desconocido). */
export function fromCents(c: Cents | null): string {
  if (c === null) return "";
  const neg = c < 0n;
  const a = neg ? -c : c;
  const s = `${a / SCALE}.${(a % SCALE).toString().padStart(2, "0")}`;
  return neg ? `-${s}` : s;
}

export function add(a: string, b: string): string | null {
  const x = toCents(a);
  const y = toCents(b);
  if (x === null || y === null) return null;
  return fromCents(x + y);
}

export function sub(a: string, b: string): string | null {
  const x = toCents(a);
  const y = toCents(b);
  if (x === null || y === null) return null;
  return fromCents(x - y);
}

/** Porcentaje de a sobre b, redondeado a 2 decimales (half-up). b=0 o desconocido -> null. */
export function pctOf(a: string, b: string): string | null {
  const x = toCents(a);
  const y = toCents(b);
  if (x === null || y === null || y === 0n) return null;
  const num = x * 10000n;
  const half = y / 2n;
  const q = (num + (num >= 0n ? half : -half)) / y; // half-up
  return fromCents(q);
}

/** IVA del 16% como asistencia de captura; redondeado a 2 decimales. */
export function vat16(a: string): string | null {
  const x = toCents(a);
  if (x === null) return null;
  const v = (x * 16n + 50n) / 100n; // half-up
  return fromCents(v);
}

export function moneyText(v: string | null | undefined): string {
  if (v == null || v === "" || v === "—") return "Desconocido";
  return `$${v}`;
}
