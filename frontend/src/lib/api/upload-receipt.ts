import { NextRequest, NextResponse } from "next/server";
import {
  requireAuthedBackend,
  requireMutationGuards,
  relayUpstream,
  relayUpstreamError,
  assertUuid,
} from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";



type Ctx = { params: Promise<{ id: string }> };

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ALLOWED_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

/** Subida multipart real al backend (que valida tipo/tamaño y guarda en MinIO). */
export async function uploadReceipt(request: NextRequest, ctx: Ctx, general:boolean): Promise<Response> {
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
    if (!ALLOWED_MIME.has(file.type) && !((general || form.has("expenseId")) && /\.xml$/i.test(file.name) && ["application/xml","text/xml",""].includes(file.type))) {
      return NextResponse.json({ code: "DOCUMENT_TYPE_NOT_ALLOWED", message: "Formato no admitido (PDF, XML de factura, JPEG, PNG, WebP)" }, { status: 400 });
    }

    const upstream = new FormData();
    upstream.append("file", file, file.name);
    if (!general) for (const key of ["classification", "itemId", "stageId", "paymentId", "expenseId"]) {
      const value = form.get(key);
      if (typeof value === "string" && value !== "") upstream.append(key, value);
    }
    if (!general && !upstream.get("classification")) {
      return NextResponse.json({ code: "INVALID_PAYLOAD", message: "classification es requerido" }, { status: 400 });
    }

    const response = await backendFetch(general ? `/api/v1/general-expenses/${projectId}/receipts` : `/api/v1/projects/${projectId}/documents`, {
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
