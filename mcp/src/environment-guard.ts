/**
 * Environment Guard (MCP-10, MCP-09, ADR-12 9.1).
 * El MCP solo opera contra el backend QA autorizado y verifica su identidad
 * mediante un mecanismo comprobable: la respuesta de health del backend debe
 * reportar la base de datos de destino y el servidor debe validarla contra la
 * identidad QA declarada en la configuracion del proceso.
 *
 * No basta NODE_ENV, un nombre de base en texto o un puerto: la verificacion
 * exige coincidencia entre lo que el backend responde y la identidad QA
 * autorizada, mas bloqueo de redirecciones en cada solicitud.
 */
import type { McpConfig } from './config.js';

export interface GuardResult {
  ok: boolean;
  checks: Record<string, boolean>;
  detail?: string;
}

interface ReadyResponse {
  status?: string;
  database?: string;
  qaEnv?: string;
}

/**
 * Identidad QA autorizada declarada por configuracion del proceso.
 * IOTER_QA_IDENTITY debe coincidir con lo que el backend QA reporta en /health/ready.
 */
function requiredIdentity(): string {
  const identity = process.env['IOTER_QA_IDENTITY'];
  if (!identity || identity.length === 0) {
    throw new Error('Variable de entorno requerida ausente: IOTER_QA_IDENTITY');
  }
  return identity;
}

export function assertAllowedUrl(url: URL, config: McpConfig): void {
  if (url.origin !== config.baseUrl || url.protocol !== config.baseUrlProto) {
    throw new Error(`Destino no autorizado: ${url.host}`);
  }
  if (url.hostname !== config.allowedHost || url.port !== config.allowedPort) {
    throw new Error(`Host/puerto no autorizado: ${url.host}`);
  }
}

/** Verifica identidad del entorno QA consultando /health/ready real del backend. */
export async function verifyEnvironment(config: McpConfig): Promise<GuardResult> {
  const checks: Record<string, boolean> = {};
  try {
    const url = new URL('/api/v1/health/ready', config.baseUrl);
    assertAllowedUrl(url, config);
    checks.urlAllowed = true;

    const response = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    checks.httpOk = response.ok;
    if (!response.ok) {
      return { ok: false, checks, detail: `health/ready respondio HTTP ${response.status}` };
    }

    const body = (await response.json()) as ReadyResponse;
    checks.readyStatus = body.status === 'ready';
    checks.databaseUp = body.database === 'up';
    checks.identityMatch = typeof body.qaEnv === 'string' && body.qaEnv === requiredIdentity();

    const ok = Object.values(checks).every(Boolean);
    return {
      ok,
      checks,
      detail: ok ? undefined : `Verificacion fallida: ${JSON.stringify(checks)}`,
    };
  } catch (error) {
    return {
      ok: false,
      checks,
      detail: `Backend QA inaccesible o no autorizado: ${errorMessage(error)}`,
    };
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return 'timeout de solicitud';
    }
    return error.message;
  }
  return String(error);
}
