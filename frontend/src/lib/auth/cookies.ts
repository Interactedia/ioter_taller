import "server-only";
import { cookies } from "next/headers";

/** En producción (HTTPS) se usa prefijo __Host- (ADR-13 §4). En QA local HTTP sobre
 *  loopback la excepción explícita del ADR aplica y el prefijo no es posible sin TLS. */
export const SESSION_COOKIE = cookieNames().session;
export const CSRF_COOKIE = cookieNames().csrf;

function cookieNames(): { session: string; csrf: string } {
  const secure = process.env.NODE_ENV === "production" || process.env.FRONTEND_SECURE_COOKIES === "true";
  return secure
    ? { session: "__Host-ioter_session", csrf: "__Host-ioter_csrf" }
    : { session: "ioter_session", csrf: "ioter_csrf" };
}
export const CSRF_HEADER = "x-ioter-csrf";
export const CSRF_MAX_AGE = 12 * 3600;

/** QA local HTTP sobre loopback: excepción explícita (ADR-13 §4); Secure siempre en producción. */
const secureAttr = () => (process.env.NODE_ENV === "production" || process.env.FRONTEND_SECURE_COOKIES === "true" ? "Secure" : "");

/** Cookie de sesión opaca del backend (ADR-13 §4):
 *  __Host- (sin Domain, Path=/), HttpOnly (nunca accesible por JS), SameSite=Lax.
 *  Expiración = expiración absoluta del backend; no se extiende. */
export function buildSessionCookie(token: string, expiresAt: string): string {
  return [
    `${SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    secureAttr(),
    "SameSite=Lax",
    `Expires=${new Date(expiresAt).toUTCString()}`,
    `Max-Age=${Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000))}`,
  ]
    .filter(Boolean)
    .join("; ");
}

export function buildExpiredSessionCookie(): string {
  return [
    `${SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    secureAttr(),
    "SameSite=Lax",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    "Max-Age=0",
  ]
    .filter(Boolean)
    .join("; ");
}

/** CSRF double-submit servidor-autoritativo (mecanismo aprobado en ADR-13 §4):
 *  cookie HttpOnly + token entregado al UI por /api/auth/csrf; en cada mutación el
 *  servidor compara header y cookie además de validar Origin exacto. */
export function buildCsrfCookie(token: string): string {
  return [
    `${CSRF_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    secureAttr(),
    "SameSite=Lax",
    `Max-Age=${CSRF_MAX_AGE}`,
  ]
    .filter(Boolean)
    .join("; ");
}

export function buildExpiredCsrfCookie(): string {
  return [
    `${CSRF_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    secureAttr(),
    "SameSite=Lax",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    "Max-Age=0",
  ]
    .filter(Boolean)
    .join("; ");
}

export async function readSessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

export async function readCsrfCookieToken(): Promise<string | undefined> {
  return (await cookies()).get(CSRF_COOKIE)?.value;
}
