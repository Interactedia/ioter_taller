import { NextRequest, NextResponse } from "next/server";
import { requireAuthedBackend, relayUpstreamError, assertUuid } from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

const DISPOSITION_RE = /^attachment; filename="(.+)"$/;

/** Proxy binario de descarga autenticada (ADR-05/08): el navegador nunca ve MinIO
 *  ni el token; el backend valida permisos por rol. Se entrega inline para poder
 *  previsualizar imágenes y PDF en la misma URL autenticada. */
export async function GET(_request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id } = await ctx.params;
    assertUuid(id);
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const response = await backendFetch(`/api/v1/documents/${id}/download`, {
      headers: { authorization: `Bearer ${auth.token}` },
    });
    if (!response.ok) throw await upstreamErrorFromResponse(response);

    const contentType = response.headers.get("content-type") ?? "application/octet-stream";
    const originalName = DISPOSITION_RE.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "documento";
    const filename = originalName.replace(/"/g, "");
    const headers = new Headers({
      "content-type": contentType,
      "content-disposition": `${contentType.includes("xml") ? "attachment" : "inline"}; filename="${filename}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    });
    if (response.headers.get("content-length")) {
      headers.set("content-length", response.headers.get("content-length")!);
    }
    return new NextResponse(response.body, { status: 200, headers });
  } catch (error) {
    return relayUpstreamError(error);
  }
}
