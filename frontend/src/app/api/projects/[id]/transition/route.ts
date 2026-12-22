import { NextRequest, NextResponse } from "next/server";
import { requireAuthedBackend, requireMutationGuards, relayUpstream, relayUpstreamError, assertUuid } from "@/lib/api/bff";
import { backendMutation } from "@/lib/api/bff";
import { readValidatedBody } from "@/lib/api/bff";
import { transitionProjectSchema } from "@/lib/api/contracts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Transición de estado; la matriz ADR-07, motivo y permisos los decide el backend. */
export async function POST(request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id } = await ctx.params;
    assertUuid(id);
    const guards = await requireMutationGuards(request.headers.get("origin"), request.headers.get("x-ioter-csrf"));
    if (!guards.ok) return guards.response;
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const dto = await readValidatedBody(request, transitionProjectSchema);
    const response = await backendMutation(
      auth.token,
      `/api/v1/projects/${id}/transition`,
      "POST",
      JSON.stringify(dto),
    );
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}

export const runtime = "nodejs";
