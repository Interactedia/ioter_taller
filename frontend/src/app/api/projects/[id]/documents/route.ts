import { NextRequest, NextResponse } from "next/server";
import {
  requireAuthedBackend,
  requireMutationGuards,
  relayUpstream,
  relayUpstreamError,
  assertUuid,
} from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ALLOWED_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

/** Documentos del proyecto: listado filtrado por rol en el backend (ADR-06). */
export async function GET(request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id: projectId } = await ctx.params;
    assertUuid(projectId);
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const query = request.nextUrl.searchParams.toString();
    const response = await backendFetch(
      `/api/v1/projects/${projectId}/documents${query ? `?${query}` : ""}`,
      { headers: { authorization: `Bearer ${auth.token}` } },
    );
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}

/** Subida multipart real al backend (que valida tipo/tamaño y guarda en MinIO). */
export async function POST(request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id: projectId } = await ctx.params;
    assertUuid(projectId);
    const guards = await requireMutationGuards(request.headers.get("origin"), request.headers.get("x-ioter-csrf"));
    if (!guards.ok) return guards.response;
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ code: "DOCUMENT_FILE_REQUIRED", message: "Se requiere un archivo" }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ code: "DOCUMENT_TOO_LARGE", message: "El archivo supera 25 MiB" }, { status: 400 });
    }
    if (!ALLOWED_MIME.has(file.type)) {
      return NextResponse.json({ code: "DOCUMENT_TYPE_NOT_ALLOWED", message: "Formato no admitido (PDF, JPEG, PNG, WebP)" }, { status: 400 });
    }

    const upstream = new FormData();
    upstream.append("file", file, file.name);
    for (const key of ["classification", "itemId", "stageId", "paymentId", "expenseId"]) {
      const value = form.get(key);
      if (typeof value === "string" && value !== "") upstream.append(key, value);
    }
    if (!upstream.get("classification")) {
      return NextResponse.json({ code: "INVALID_PAYLOAD", message: "classification es requerido" }, { status: 400 });
    }

    const response = await backendFetch(`/api/v1/projects/${projectId}/documents`, {
      method: "POST",
      body: upstream,
      headers: { authorization: `Bearer ${auth.token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return await relayUpstream(response);
  } catch (error) {
    return relayUpstreamError(error);
  }
}
