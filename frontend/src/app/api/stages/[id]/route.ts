import { NextRequest, NextResponse } from "next/server";
import {
  requireAuthedBackend,
  requireMutationGuards,
  relayUpstream,
  relayUpstreamError,
  assertUuid,
  readValidatedBody,
} from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse, makeUpstreamError } from "@/lib/api/backend";
import {
  updateStageSchema,
  setStageProgressSchema,
  setStageStatusSchema,
  reopenStageSchema,
} from "@/lib/api/contracts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Lista de etapas ya la cubre /api/items/[id]/stages; aquí solo mutaciones de etapa. */

/** Edición de campos operativos de la etapa. */
export async function PATCH(request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id } = await ctx.params;
    assertUuid(id);
    const guards = await requireMutationGuards(request.headers.get("origin"), request.headers.get("x-ioter-csrf"));
    if (!guards.ok) return guards.response;
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const dto = await readValidatedBody(request, updateStageSchema);
    const response = await backendFetch(`/api/v1/stages/${id}`, {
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

/** Acciones de avance: progress, status (bloquear/omitir/completar) y reopen.
 *  La acción llega en el query (?action=); la matriz de transición la aplica el backend. */
export async function POST(request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id } = await ctx.params;
    assertUuid(id);
    const guards = await requireMutationGuards(request.headers.get("origin"), request.headers.get("x-ioter-csrf"));
    if (!guards.ok) return guards.response;
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const action = request.nextUrl.searchParams.get("action");
    if (action === "progress") {
      const dto = await readValidatedBody(request, setStageProgressSchema);
      return await relayUpstream(await forwardStage(auth.token, "/progress", dto, id));
    }
    if (action === "status") {
      const dto = await readValidatedBody(request, setStageStatusSchema);
      return await relayUpstream(await forwardStage(auth.token, "/status", dto, id));
    }
    if (action === "reopen") {
      const dto = await readValidatedBody(request, reopenStageSchema);
      return await relayUpstream(await forwardStage(auth.token, "/reopen", dto, id));
    }
    throw makeUpstreamError(400, "INVALID_ACTION", "Acción de etapa inválida");
  } catch (error) {
    return relayUpstreamError(error);
  }
}

async function forwardStage(token: string, suffix: string, dto: unknown, id: string): Promise<Response> {
  const response = await backendFetch(`/api/v1/stages/${id}${suffix}`, {
    method: "POST",
    body: JSON.stringify(dto),
    headers: { authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw await upstreamErrorFromResponse(response);
  return response;
}

export const runtime = "nodejs";
