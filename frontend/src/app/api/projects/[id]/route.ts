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
import { updateProjectFinancialSchema } from "@/lib/api/contracts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET y PATCH del proyecto: el backend decide la proyección por rol (ADR-03/05).
 *  PATCH solo admite campos operativos; los financieros van por /financial. */
export async function GET(_request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id } = await ctx.params;
    assertUuid(id);
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const response = await backendFetch(`/api/v1/projects/${id}`, {
      headers: { authorization: `Bearer ${auth.token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id } = await ctx.params;
    assertUuid(id);
    const guards = await requireMutationGuards(request.headers.get("origin"), request.headers.get("x-ioter-csrf"));
    if (!guards.ok) return guards.response;
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const body: unknown = await request.json().catch(() => undefined);
    const hasFinancial = ["saleAmount", "saleTax", "budgetAmount", "remainingCostEstimate"].some(
      (k) => typeof body === "object" && body !== null && k in (body as Record<string, unknown>),
    );
    const response = await backendFetch(hasFinancial ? `/api/v1/projects/${id}/financial` : `/api/v1/projects/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
      headers: { authorization: `Bearer ${auth.token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}

/** PATCH dedicado a campos financieros (solo ADMIN/FINANCE: lo decide el backend). */
export async function PUT(_request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id } = await ctx.params;
    assertUuid(id);
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    // Reenvía al backend; el endpoint /financial aplica ProjectsFinancial.
    const dto = await readValidatedBody(_request, updateProjectFinancialSchema);
    const response = await backendFetch(`/api/v1/projects/${id}/financial`, {
      method: "PATCH",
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
