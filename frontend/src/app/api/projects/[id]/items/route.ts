import { NextRequest, NextResponse } from "next/server";
import {
  requireAuthedBackend,
  requireMutationGuards,
  relayUpstream,
  relayUpstreamError,
  assertUuid,
  readValidatedBody,
} from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";
import { createItemSchema, updateItemSchema, cancelItemSchema } from "@/lib/api/contracts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Partidas del proyecto: lectura para ProductionRead, escritura la decide el backend. */
export async function GET(_request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id } = await ctx.params;
    assertUuid(id);
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const response = await backendFetch(`/api/v1/projects/${id}/items`, {
      headers: { authorization: `Bearer ${auth.token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id } = await ctx.params;
    assertUuid(id);
    const guards = await requireMutationGuards(request.headers.get("origin"), request.headers.get("x-ioter-csrf"));
    if (!guards.ok) return guards.response;
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const dto = await readValidatedBody(request, createItemSchema);
    const response = await backendFetch(`/api/v1/projects/${id}/items`, {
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
