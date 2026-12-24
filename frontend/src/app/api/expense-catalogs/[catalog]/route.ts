import { NextRequest, NextResponse } from "next/server";
import { requireAuthedBackend, relayUpstream, relayUpstreamError } from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";
export const dynamic = "force-dynamic";
/** Catálogos de solo lectura para la pestaña Gastos: proveedores y categorías. */
const CATALOGS: Record<string, string> = {
  suppliers: "/api/v1/suppliers",
  categories: "/api/v1/expense-categories",
};
export async function GET(_request: NextRequest, ctx: { params: Promise<{ catalog: string }> }): Promise<Response> {
  try {
    const { catalog } = await ctx.params;
    const path = CATALOGS[catalog];
    if (!path) return NextResponse.json({ code: "NOT_FOUND", message: "Catálogo desconocido" }, { status: 404 });
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const response = await backendFetch(`${path}?active=true&limit=100`, {
      headers: { authorization: `Bearer ${auth.token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}
export const runtime = "nodejs";
