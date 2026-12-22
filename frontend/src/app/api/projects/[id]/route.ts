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
import { updateProjectFinancialSchema, updateProjectOperationalSchema } from "@/lib/api/contracts";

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
    // FE03: rutas separadas y validación estricta. Los campos financieros solo
    // aceptan el endpoint /financial; no se enrutan por inspección de claves
    // ni se aceptan cuerpos mixtos que puedan perder información.
    const body: unknown = await request.json().catch(() => undefined);
    const financialKeys = ["saleAmount", "saleTax", "budgetAmount", "remainingCostEstimate"];
    const generalKeys = ["name", "description", "startDate", "dueDate", "responsibleUserId"];
    const hasFinancial = typeof body === "object" && body !== null && financialKeys.some((k) => k in (body as Record<string, unknown>));
    const hasGeneral = typeof body === "object" && body !== null && generalKeys.some((k) => k in (body as Record<string, unknown>));
    if (hasFinancial && hasGeneral) {
      throw makeUpstreamError(400, "MIXED_UPDATE", "No mezcle campos generales y financieros en una sola solicitud");
    }
    // Validar sobre el cuerpo ya leído (el stream solo se puede consumir una vez).
    const schema = hasFinancial ? updateProjectFinancialSchema : updateProjectOperationalSchema;
    const parsed = schema.safeParse(body);
    if (!parsed.success || parsed.data === undefined) {
      throw makeUpstreamError(400, "INVALID_PAYLOAD", "Solicitud inválida");
    }
    const dto = parsed.data;
    const response = await backendFetch(hasFinancial ? `/api/v1/projects/${id}/financial` : `/api/v1/projects/${id}`, {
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

/** PATCH dedicado a campos financieros (solo ADMIN/FINANCE: lo decide el backend). */
export async function PUT(_request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id } = await ctx.params;
    assertUuid(id);
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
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
