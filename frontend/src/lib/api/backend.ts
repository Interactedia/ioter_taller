import "server-only";

const BASE = process.env.BACKEND_API_URL ?? "http://127.0.0.1:3311";
const TIMEOUT_MS = 8000;

export interface UpstreamError extends Error {
  status: number;
  code?: string;
  message: string;
  /** Detalles seguros del backend (validación por campo). Nunca trazas ni SQL. */
  details?: unknown;
}

/**
 * Conserva solo detalles inocuos del backend: arreglo de textos o mapa de
 * valores primitivos. Cualquier otra forma se descarta (ADR-13 §5).
 */
export function sanitizeDetails(details: unknown): unknown | undefined {
  if (Array.isArray(details)) {
    const items = details
      .filter((d): d is string => typeof d === "string")
      .slice(0, 20)
      .map((d) => d.slice(0, 200));
    return items.length > 0 ? items : undefined;
  }
  if (details && typeof details === "object") {
    const out: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(details as Record<string, unknown>)) {
      if (Object.keys(out).length >= 20) break;
      if (typeof value === "string") out[key] = value.slice(0, 200);
      else if (typeof value === "number" || typeof value === "boolean") out[key] = value;
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }
  return undefined;
}

/** Cliente REST de servidor hacia NestJS QA. Sin reintento automático de mutaciones. */
export async function backendFetch(
  path: string,
  init: RequestInit & { body?: string | FormData } = {},
): Promise<Response> {
  const url = `${BASE}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      // No cachear respuestas autenticadas; el BFF actúa por petición.
      cache: "no-store",
      headers: init.body instanceof FormData
        ? (init.headers ?? {}) // FormData fija su propio boundary
        : { "content-type": "application/json", ...(init.headers ?? {}) },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw makeUpstreamError(504, "UPSTREAM_TIMEOUT", "El backend no respondió a tiempo");
    }
    throw makeUpstreamError(502, "UPSTREAM_UNAVAILABLE", "El backend no está disponible");
  } finally {
    clearTimeout(timer);
  }
}

export function makeUpstreamError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): UpstreamError {
  const error = new Error(message) as UpstreamError;
  error.status = status;
  error.code = code;
  const safe = sanitizeDetails(details);
  if (safe !== undefined) error.details = safe;
  return error;
}

/** Preserva el código HTTP y el cuerpo de error del backend, sanitizado. */
export async function upstreamErrorFromResponse(response: Response): Promise<UpstreamError> {
  let code = "UPSTREAM_ERROR";
  let message = "Error del backend";
  let details: unknown;
  try {
    const body = (await response.json()) as { code?: string; message?: string; details?: unknown };
    if (body.code) code = body.code;
    if (body.message) message = body.message;
    details = body.details;
  } catch {
    // cuerpo no JSON: mantener genérico
  }
  return makeUpstreamError(response.status, code, message, details);
}
