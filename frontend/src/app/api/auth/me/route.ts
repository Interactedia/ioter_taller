import { NextResponse } from "next/server";
import { getSessionStatus } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const status = await getSessionStatus();
  const response =
    status.state === "authenticated"
      ? NextResponse.json({ authenticated: true, user: status.user }, { status: 200 })
      : status.state === "anonymous"
        ? NextResponse.json({ authenticated: false }, { status: 200 })
        : NextResponse.json(
            { code: "BACKEND_UNAVAILABLE", message: "El backend no está disponible" },
            { status: 503 },
          );
  response.headers.set("cache-control", "no-store");
  return response;
}
