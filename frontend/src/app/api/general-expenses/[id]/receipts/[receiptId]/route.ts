import { NextRequest, NextResponse } from "next/server";
import { requireAuthedBackend, relayUpstreamError, assertUuid } from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string; receiptId:string }> };

export async function GET(_request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id, receiptId } = await ctx.params;
    assertUuid(id);
    assertUuid(receiptId);
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const response = await backendFetch(`/api/v1/general-expenses/${id}/receipts/${receiptId}/download`, {
      headers: { authorization: `Bearer ${auth.token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);

    const contentType = response.headers.get("content-type") ?? "application/octet-stream";
    const headers = new Headers({
      "content-type": contentType,
      "content-disposition": `attachment`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    });
    if (response.headers.get("content-length")) {
      headers.set("content-length", response.headers.get("content-length")!);
    }
    return new NextResponse(response.body, { status: 200, headers });
  } catch (error) {
    return relayUpstreamError(error);
  }
}
