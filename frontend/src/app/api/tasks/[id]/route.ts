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
import { createTaskSchema, updateTaskSchema, setTaskStatusSchema } from "@/lib/api/contracts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const { id } = await ctx.params;
    assertUuid(id);
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const response = await backendFetch(`/api/v1/stages/${id}/tasks`, {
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
    const { id } = await ctx.params;
    assertUuid(id);
    const guards = await requireMutationGuards(request.headers.get("origin"), request.headers.get("x-ioter-csrf"));
    if (!guards.ok) return guards.response;
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const dto = await readValidatedBody(request, createTaskSchema);
    const response = await backendFetch(`/api/v1/stages/${id}/tasks`, {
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

type TaskCtx = { params: Promise<{ id: string }> };

/** Marca de estado de tarea (DONE fija completed_at); edición de campos por PATCH. */
export async function PATCH(request: NextRequest, ctx: Ctx): Promise<Response> {
  return handleTaskMutation(request, ctx as TaskCtx, "PATCH");
}

export async function PUT(request: NextRequest, ctx: Ctx): Promise<Response> {
  return handleTaskMutation(request, ctx as TaskCtx, "PUT");
}

async function handleTaskMutation(request: NextRequest, ctx: TaskCtx, method: "PATCH" | "PUT"): Promise<Response> {
  try {
    const { id } = await ctx.params;
    assertUuid(id);
    const guards = await requireMutationGuards(request.headers.get("origin"), request.headers.get("x-ioter-csrf"));
    if (!guards.ok) return guards.response;
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    if (method === "PUT") {
      const dto = await readValidatedBody(request, setTaskStatusSchema);
      const response = await backendFetch(`/api/v1/tasks/${id}/status`, {
        method: "POST",
        body: JSON.stringify(dto),
        headers: { authorization: `Bearer ${auth.token}` },
      });
      if (!response.ok) throw await upstreamErrorFromResponse(response);
      return await relayUpstream(response);
    }
    const dto = await readValidatedBody(request, updateTaskSchema);
    const response = await backendFetch(`/api/v1/tasks/${id}`, {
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

void makeUpstreamError;

export const runtime = "nodejs";
