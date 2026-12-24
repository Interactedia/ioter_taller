import { NextRequest } from "next/server";
import {
  requireAuthedBackend,
  requireMutationGuards,
  relayUpstream,
  relayUpstreamError,
  assertUuid,
  buildSearchQuery,
  readValidatedBody,
} from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";
import { createTimeEntrySchema, TIME_ENTRY_QUERY_KEYS } from "@/lib/api/contracts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id: projectId } = await ctx.params;
    assertUuid(projectId);
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const query = buildSearchQuery(request.nextUrl.searchParams, TIME_ENTRY_QUERY_KEYS);
    const response = await backendFetch(`/api/v1/projects/${projectId}/time-entries${query}`, {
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
    const { id: projectId } = await ctx.params;
    assertUuid(projectId);
    const guards = await requireMutationGuards(request.headers.get("origin"), request.headers.get("x-ioter-csrf"));
    if (!guards.ok) return guards.response;
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const dto = await readValidatedBody(request, createTimeEntrySchema);
    const response = await backendFetch(`/api/v1/projects/${projectId}/time-entries`, {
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
