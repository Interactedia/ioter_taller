import { NextRequest, NextResponse } from "next/server";
import { requireAuthedBackend, requireMutationGuards, relayUpstream, relayUpstreamError, assertUuid, readValidatedBody } from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

const deleteSchema = z.strictObject({ reason: z.string().min(1).max(500) });

/** Baja trazable del documento; motivo obligatorio (ADR-06). */
export async function DELETE(request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id } = await ctx.params;
    assertUuid(id);
    const guards = await requireMutationGuards(request.headers.get("origin"), request.headers.get("x-ioter-csrf"));
    if (!guards.ok) return guards.response;
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const dto = await readValidatedBody(request, deleteSchema);
    const response = await backendFetch(`/api/v1/documents/${id}`, {
      method: "DELETE",
      body: JSON.stringify(dto),
      headers: { authorization: `Bearer ${auth.token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}
