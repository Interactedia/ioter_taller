import "server-only";
import { cookies } from "next/headers";
import { backendFetch, upstreamErrorFromResponse } from "@/lib/api/backend";
import { SESSION_COOKIE } from "@/lib/auth/cookies";
import type { MeUser } from "@/lib/auth/navigation";

export type SessionStatus =
  | { state: "authenticated"; user: MeUser }
  | { state: "anonymous" }
  | { state: "unavailable" };

/** Valida la sesión REAL contra el backend mediante /auth/me.
 *  La cookie sola no acredita sesión (ADR-13 §4). */
export async function getSessionUser(): Promise<MeUser | null> {
  const result = await getSessionStatus();
  return result.state === "authenticated" ? result.user : null;
}

export async function getSessionStatus(): Promise<SessionStatus> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return { state: "anonymous" };

  try {
    const response = await backendFetch("/api/v1/auth/me", {
      headers: { authorization: `Bearer ${token}` },
    });
    if (response.status === 401) return { state: "anonymous" };
    if (!response.ok) return { state: "unavailable" };
    const user = (await response.json()) as MeUser;
    if (!user.active) return { state: "anonymous" };
    return { state: "authenticated", user };
  } catch {
    // Fallo temporal del backend ≠ sesión válida.
    return { state: "unavailable" };
  }
}

export async function backendLogout(token: string): Promise<void> {
  const response = await backendFetch("/api/v1/auth/logout", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
  });
  if (!response.ok && response.status !== 401) {
    throw await upstreamErrorFromResponse(response);
  }
}
