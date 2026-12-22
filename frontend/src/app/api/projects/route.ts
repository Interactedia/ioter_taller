import { NextRequest, NextResponse } from "next/server";
import {
  requireAuthedBackend,
  requireMutationGuards,
  relayUpstream,
  relayUpstreamError,
  buildSearchQuery,
  readValidatedBody,
} from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";
import { createProjectSchema, PROJECT_QUERY_KEYS } from "@/lib/api/contracts";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<Response> {
  try {
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const query = buildSearchQuery(request.nextUrl.searchParams, PROJECT_QUERY_KEYS);
    const response = await backendFetch(`/api/v1/projects${query}`, {
      headers: { authorization: `Bearer ${auth.token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const guards = await requireMutationGuards(request.headers.get("origin"), request.headers.get("x-ioter-csrf"));
    if (!guards.ok) return guards.response;
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const dto = await readValidatedBody(request, createProjectSchema);
    const response = await backendFetch("/api/v1/projects", {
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
