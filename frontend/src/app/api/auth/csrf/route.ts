import { NextResponse, NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { CSRF_HEADER, buildCsrfCookie, readCsrfCookieToken } from "@/lib/auth/cookies";
import { originIsAllowed } from "@/lib/auth/origin";

export const dynamic = "force-dynamic";

/** Entrega el token CSRF al UI para que lo envíe en el header de cada mutación.
 *  El token vive en cookie HttpOnly; el navegador no lo puede leer de la cookie,
 *  por eso este endpoint lo devuelve una vez por sesión. */
export async function GET(request: NextRequest): Promise<Response> {
  if (!originIsAllowed(request.headers.get("origin")) && request.headers.get("origin") !== null) {
    return NextResponse.json(
      { code: "ORIGIN_NOT_ALLOWED", message: "Origen no autorizado" },
      { status: 403 },
    );
  }

  const existing = await readCsrfCookieToken();
  const token = existing ?? randomBytes(32).toString("base64url");
  const response = NextResponse.json({ token });
  if (!existing) {
    response.headers.append("set-cookie", buildCsrfCookie(token));
  }
  response.headers.set("cache-control", "no-store");
  return response;
}
