import "server-only";

/** Orígenes exactos autorizados para mutaciones del navegador (ADR-13 §4).
 *  FRONTEND_ALLOWED_ORIGINS: lista separada por comas, p. ej. http://localhost:3200,https://qa.ioter.local */
export function allowedOrigins(): string[] {
  const raw = process.env.FRONTEND_ALLOWED_ORIGINS ?? "";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function originIsAllowed(origin: string | null): boolean {
  if (!origin) return false;
  const list = allowedOrigins();
  return list.includes(origin);
}
