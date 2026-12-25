import { NextRequest, NextResponse } from "next/server";
import { requireAuthedBackend, relayUpstream, relayUpstreamError } from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";

export const dynamic = "force-dynamic";

/** Conteos de proyectos por cliente (UX03): total histórico, activos y entregados/cerrados. */
export async function GET(_request: NextRequest): Promise<Response> {
  try {
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const response = await backendFetch("/api/v1/customers/project-counts", {
      headers: { authorization: `Bearer ${auth.token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}

export const runtime = "nodejs";
