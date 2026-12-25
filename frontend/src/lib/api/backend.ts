import "server-only";

const BASE = process.env.BACKEND_API_URL ?? "http://127.0.0.1:3311";
const TIMEOUT_MS = 8000;

export interface UpstreamError extends Error {
  status: number;
  code?: string;
  message: string;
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

export function makeUpstreamError(status: number, code: string, message: string): UpstreamError {
  const error = new Error(message) as UpstreamError;
  error.status = status;
  error.code = code;
  return error;
}

/** Preserva el código HTTP y el cuerpo de error del backend, sanitizado. */
export async function upstreamErrorFromResponse(response: Response): Promise<UpstreamError> {
  let code = "UPSTREAM_ERROR";
  let message = "Error del backend";
  try {
    const body = (await response.json()) as { code?: string; message?: string };
    if (body.code) code = body.code;
    if (body.message) message = body.message;
  } catch {
    // cuerpo no JSON: mantener genérico
  }
  return makeUpstreamError(response.status, code, message);
}
