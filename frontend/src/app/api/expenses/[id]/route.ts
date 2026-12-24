import { NextRequest, NextResponse } from "next/server";
import {
  requireAuthedBackend,
  requireMutationGuards,
  relayUpstream,
  relayUpstreamError,
  assertUuid,
} from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";
import { markExpensePaidSchema, voidExpenseSchema } from "@/lib/api/contracts";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
export async function POST(request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id } = await ctx.params;
    assertUuid(id);
    const guards = await requireMutationGuards(request.headers.get("origin"), request.headers.get("x-ioter-csrf"));
    if (!guards.ok) return guards.response;
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const body: unknown = await request.json().catch(() => undefined);
    const keys = body && typeof body === "object" ? Object.keys(body as Record<string, unknown>) : [];
    const isVoid = keys.includes("reason");
    // Rutas separadas: /mark-paid espera {paidOn}, /void espera {reason}; nunca se enruta por ambigüedad.
    const isMark = keys.includes("paidOn");
    if (isVoid === isMark) {
      return NextResponse.json({ code: "INVALID_PAYLOAD", message: "Solicitud inválida" }, { status: 400 });
    }
    // El stream ya se consumió: validar sobre el cuerpo leído, no releerlo.
    const schema = isVoid ? voidExpenseSchema : markExpensePaidSchema;
    const parsed = schema.safeParse(body);
    if (!parsed.success || parsed.data === undefined) {
      return NextResponse.json({ code: "INVALID_PAYLOAD", message: "Solicitud inválida" }, { status: 400 });
    }
    const dto = parsed.data;
    const response = await backendFetch(isVoid ? `/api/v1/expenses/${id}/void` : `/api/v1/expenses/${id}/mark-paid`, {
      method: "POST",
      body: JSON.stringify(dto),
      headers: { authorization: `Bearer ${auth.token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}
export const runtime = "nodejs";
