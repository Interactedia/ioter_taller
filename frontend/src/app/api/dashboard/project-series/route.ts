import { NextRequest, NextResponse } from "next/server";
import { requireAuthedBackend, relayUpstream, relayUpstreamError, buildSearchQuery } from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";

export const dynamic = "force-dynamic";

const SERIES_QUERY_KEYS = ["customerId", "status"] as const;

/** Serie por proyecto para gráficas (UX03); el backend filtra campos monetarios por rol. */
export async function GET(request: NextRequest): Promise<Response> {
  try {
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const query = buildSearchQuery(request.nextUrl.searchParams, SERIES_QUERY_KEYS);
    const response = await backendFetch(`/api/v1/dashboard/project-series${query}`, {
      headers: { authorization: `Bearer ${auth.token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}

export const runtime = "nodejs";
