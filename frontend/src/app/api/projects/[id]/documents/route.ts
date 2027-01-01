import { uploadReceipt } from "@/lib/api/upload-receipt";
import { NextRequest } from "next/server";
import {
  requireAuthedBackend,

  relayUpstream,
  relayUpstreamError,
  assertUuid,
} from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

/** Documentos del proyecto: listado filtrado por rol en el backend (ADR-06). */
export async function GET(request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id: projectId } = await ctx.params;
    assertUuid(projectId);
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const query = request.nextUrl.searchParams.toString();
    const response = await backendFetch(
      `/api/v1/projects/${projectId}/documents${query ? `?${query}` : ""}`,
      { headers: { authorization: `Bearer ${auth.token}` } },
    );
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}

export function POST(request: NextRequest, ctx: Ctx) {
  return uploadReceipt(request, ctx, false);
}
