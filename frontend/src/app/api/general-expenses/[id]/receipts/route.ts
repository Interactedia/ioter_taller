import { uploadReceipt } from "@/lib/api/upload-receipt";
import { NextRequest } from "next/server";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

export function POST(request: NextRequest, ctx: Ctx) {
  return uploadReceipt(request, ctx, true);
}
