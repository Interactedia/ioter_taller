import { NextRequest, NextResponse } from "next/server";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";
import { buildCsrfCookie, buildSessionCookie } from "@/lib/auth/cookies";
import { originIsAllowed } from "@/lib/auth/origin";
import { randomBytes } from "node:crypto";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<Response> {
  // CSRF: Origin exacto autorizado (incluye login, ADR-13 §4).
  if (!originIsAllowed(request.headers.get("origin"))) {
    return NextResponse.json(
      { code: "ORIGIN_NOT_ALLOWED", message: "Origen no autorizado" },
      { status: 403 },
    );
  }

  let body: { email?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { code: "INVALID_PAYLOAD", message: "Solicitud inválida" },
      { status: 400 },
    );
  }
  if (typeof body.email !== "string" || typeof body.password !== "string") {
    return NextResponse.json(
      { code: "INVALID_PAYLOAD", message: "Correo y contraseña requeridos" },
      { status: 400 },
    );
  }

  let response: Response;
  try {
    response = await backendFetch("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: body.email, password: body.password }),
    });
  } catch (error) {
    return errorResponse(error);
  }

  if (!response.ok) {
    const error = await upstreamErrorFromResponse(response);
    const body: { code?: string; message: string; details?: unknown } = {
      code: error.code,
      message: error.message,
    };
    if (error.details !== undefined) body.details = error.details;
    return NextResponse.json(body, { status: error.status });
  }

  const session = (await response.json()) as { token: string; expiresAt: string };

  // Token opaco SOLO en cookie HttpOnly; nunca en el cuerpo de la respuesta.
  const csrfToken = randomBytes(32).toString("base64url");
  const next = NextResponse.json({ ok: true }, { status: 200 });
  next.headers.append("set-cookie", buildSessionCookie(session.token, session.expiresAt));
  next.headers.append(
    "set-cookie",
    buildCsrfCookie(csrfToken),
  );
  next.headers.set("cache-control", "no-store");
  return next;
}

function errorResponse(error: unknown): Response {
  const status = (error as { status?: number }).status ?? 502;
  const code = (error as { code?: string }).code ?? "UPSTREAM_ERROR";
  const message = (error as { message?: string }).message ?? "Error del backend";
  return NextResponse.json({ code, message }, { status });
}

export const runtime = "nodejs";
