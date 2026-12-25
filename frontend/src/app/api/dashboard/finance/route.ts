import { NextRequest } from "next/server";
import { requireAuthedBackend, relayUpstream, relayUpstreamError, buildSearchQuery } from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";
import { DASHBOARD_FINANCE_QUERY_KEYS } from "@/lib/api/contracts";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<Response> {
  try {
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const query = buildSearchQuery(request.nextUrl.searchParams, DASHBOARD_FINANCE_QUERY_KEYS);
    const response = await backendFetch(`/api/v1/dashboard/finance${query}`, {
      headers: { authorization: `Bearer ${auth.token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}

export const runtime = "nodejs";
