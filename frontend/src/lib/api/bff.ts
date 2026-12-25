import "server-only";
import { backendFetch, makeUpstreamError, upstreamErrorFromResponse, type UpstreamError } from "@/lib/api/backend";import { readSessionToken } from "@/lib/auth/cookies";
import { originIsAllowed } from "@/lib/auth/origin";
import { CSRF_HEADER, readCsrfCookieToken } from "@/lib/auth/cookies";
import { NextResponse } from "next/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Solo caracteres seguros para búsqueda; sin operadores de query ni control. */
const QUERY_VALUE_RE = /^[^&#%;$]+$/;
const MAX_QUERY_LENGTH = 320;

function jsonError(error: UpstreamError): NextResponse {
  const body: { code?: string; message: string; details?: unknown } = {
    code: error.code,
    message: error.message,
  };
  if (error.details !== undefined) body.details = error.details;
  return NextResponse.json(body, { status: error.status });
}

/** Verifica sesión real contra el backend (la cookie sola no acredita sesión). */
export async function requireAuthedBackend(): Promise<
  { ok: true; token: string } | { ok: false; response: NextResponse }
> {
  const token = await readSessionToken();
  if (!token) {
    return { ok: false, response: jsonError(makeUpstreamError(401, "NOT_AUTHENTICATED", "Sesión requerida")) };
  }
  const me = await backendFetch("/api/v1/auth/me", { headers: { authorization: `Bearer ${token}` } });
  if (me.status === 401) {
    return { ok: false, response: jsonError(makeUpstreamError(401, "NOT_AUTHENTICATED", "Sesión requerida")) };
  }
  if (!me.ok) {
    return { ok: false, response: jsonError(await upstreamErrorFromResponse(me)) };
  }
  return { ok: true, token };
}

/** CSRF double-submit + Origin exacto en cada mutación del BFF (ADR-13 §4). */
export async function requireMutationGuards(origin: string | null, csrfHeader: string | null): Promise<
  { ok: true } | { ok: false; response: NextResponse }
> {
  if (!originIsAllowed(origin)) {
    return {
      ok: false,
      response: jsonError(makeUpstreamError(403, "ORIGIN_NOT_ALLOWED", "Origen no autorizado")),
    };
  }
  const cookieToken = await readCsrfCookieToken();
  if (!cookieToken || !csrfHeader || cookieToken !== csrfHeader) {
    return {
      ok: false,
      response: jsonError(makeUpstreamError(403, "CSRF_INVALID", "Token CSRF inválido")),
    };
  }
  return { ok: true };
}

/** Envía la mutación al backend con Bearer; preserva código HTTP y error sanitizado. */
export async function backendMutation(
  token: string,
  path: string,
  method: "POST" | "PATCH",
  body: string,
): Promise<Response> {
  try {
    const response = await backendFetch(path, {
      method,
      body,
      headers: { authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return response;
  } catch (error) {
    const err = error as UpstreamError;
    if (!err.status) throw error;
    throw err;
  }
}

/** Reenvía la respuesta del backend al navegador con códigos y errores preservados. */
export async function relayUpstream(response: Response): Promise<NextResponse> {
  const payload = (await response.json()) as unknown;
  const next = NextResponse.json(payload, { status: response.status });
  next.headers.set("cache-control", "no-store");
  return next;
}

export function relayUpstreamError(error: unknown): NextResponse {
  const err = error as UpstreamError;
  const status = typeof err?.status === "number" ? err.status : 502;
  const code = err?.code ?? "UPSTREAM_ERROR";
  const message = err?.message ?? "Error del backend";
  const body: { code: string; message: string; details?: unknown } = { code, message };
  if (err?.details !== undefined) body.details = err.details;
  return NextResponse.json(body, { status });
}

/** Valida y compone el query string de búsqueda (ADR-13 §BFF: sin proxy abierto). */
export function buildSearchQuery(searchParams: URLSearchParams, allowed: readonly string[]): string {
  const parts: string[] = [];
  for (const key of allowed) {
    const raw = searchParams.get(key);
    if (raw === null || raw === "") continue;
    if (raw.length > MAX_QUERY_LENGTH || !QUERY_VALUE_RE.test(raw)) {
      throw makeUpstreamError(400, "INVALID_QUERY", `Parámetro de búsqueda inválido: ${key}`);
    }
    parts.push(`${key}=${encodeURIComponent(raw)}`);
  }
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}

export function assertUuid(value: string): string {
  if (!UUID_RE.test(value)) {
    throw makeUpstreamError(400, "INVALID_ID", "Identificador inválido");
  }
  return value;
}

/** Valida el cuerpo JSON de una mutación contra un esquema zod; rechaza desconocidas. */
export async function readValidatedBody<T>(
  request: Request,
  schema: {
    safeParse: (v: unknown) => {
      success: boolean;
      data?: T;
      error?: { issues?: { path?: (string | number)[]; message?: string }[] };
    };
  },
): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw makeUpstreamError(400, "INVALID_PAYLOAD", "Solicitud inválida");
  }
  const result = schema.safeParse(body);
  if (!result.success || result.data === undefined) {
    // Detalle por campo para que el frontend lo muestre junto al campo.
    const details: Record<string, string> = {};
    for (const issue of result.error?.issues ?? []) {
      const key = (issue.path ?? []).join(".");
      if (key && !details[key] && issue.message) details[key] = issue.message;
    }
    throw makeUpstreamError(400, "INVALID_PAYLOAD", "Solicitud inválida", details);
  }
  return result.data;
}

/** Marca activa por sesión y usuario; aísla caché de TanStack Query por identidad. */
export function userCacheScope(userId: string): readonly unknown[] {
  return ["users", userId] as const;
}

export { CSRF_HEADER };
