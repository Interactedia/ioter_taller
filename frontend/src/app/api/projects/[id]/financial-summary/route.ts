import { NextRequest, NextResponse } from "next/server";
import { requireAuthedBackend, relayUpstream, relayUpstreamError, assertUuid } from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Resumen financiero consolidado; el backend aplica ProjectsFinancial (solo ADMIN/FINANCE). */
export async function GET(_request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id } = await ctx.params;
    assertUuid(id);
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const response = await backendFetch(`/api/v1/projects/${id}/financial-summary`, {
      headers: { authorization: `Bearer ${auth.token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}

export const runtime = "nodejs";
