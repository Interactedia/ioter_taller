import { NextRequest, NextResponse } from "next/server";
import { backendLogout } from "@/lib/auth/session";
import {
  buildExpiredCsrfCookie,
  buildExpiredSessionCookie,
  readCsrfCookieToken,
  readSessionToken,
  CSRF_HEADER,
} from "@/lib/auth/cookies";
import { originIsAllowed } from "@/lib/auth/origin";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<Response> {
  if (!originIsAllowed(request.headers.get("origin"))) {
    return NextResponse.json(
      { code: "ORIGIN_NOT_ALLOWED", message: "Origen no autorizado" },
      { status: 403 },
    );
  }
  // CSRF double-submit: header debe coincidir con la cookie.
  const headerToken = request.headers.get(CSRF_HEADER);
  const cookieToken = await readCsrfCookieToken();
  if (!headerToken || !cookieToken || headerToken !== cookieToken) {
    return NextResponse.json(
      { code: "CSRF_INVALID", message: "Token CSRF inválido" },
      { status: 403 },
    );
  }

  const token = await readSessionToken();
  let logoutConfirmed = false;
  if (token) {
    try {
      await backendLogout(token);
      logoutConfirmed = true;
    } catch {
      // Red/timeout: se limpia estado local y se comunica que la revocación
      // remota no pudo confirmarse (ADR-13 §4).
      logoutConfirmed = false;
    }
  }

  const next = NextResponse.json({ ok: true, logoutConfirmed }, { status: 200 });
  next.headers.append("set-cookie", buildExpiredSessionCookie());
  next.headers.append("set-cookie", buildExpiredCsrfCookie());
  next.headers.set("cache-control", "no-store");
  return next;
}
