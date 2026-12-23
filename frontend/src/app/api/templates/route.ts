import { NextRequest, NextResponse } from "next/server";
import { requireAuthedBackend, relayUpstream, relayUpstreamError, buildSearchQuery } from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";
import { TEMPLATE_QUERY_KEYS } from "@/lib/api/contracts";

export const dynamic = "force-dynamic";

/** Listado de plantillas activas para copiar etapas a nuevas partidas. */
export async function GET(request: NextRequest): Promise<Response> {
  try {
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const query = buildSearchQuery(request.nextUrl.searchParams, TEMPLATE_QUERY_KEYS);
    const response = await backendFetch(`/api/v1/templates${query}`, {
      headers: { authorization: `Bearer ${auth.token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}

export const runtime = "nodejs";
