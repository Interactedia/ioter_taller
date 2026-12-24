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
import { createExpenseSchema } from "@/lib/api/contracts";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
/** Gastos del proyecto: listado con totales y registro; permisos decide el backend (ADR-03/07). */
export async function GET(_request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id: projectId } = await ctx.params;
    assertUuid(projectId);
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const response = await backendFetch(`/api/v1/projects/${projectId}/expenses`, {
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
    const dto = await readValidatedBody(request, createExpenseSchema);
    const response = await backendFetch(`/api/v1/projects/${projectId}/expenses`, {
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
