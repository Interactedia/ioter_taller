/**
 * Cliente REST autenticado contra el backend QA (MCP-06, MCP-08).
 * - Login una sola vez; token unicamente en memoria del proceso.
 * - Reautentica automaticamente al expirar la sesion (401).
 * - Nunca imprime ni devuelve el token.
 * - Timeout finito y bloqueo de redirecciones (Environment Guard).
 */
import type { McpConfig } from './config.js';
import { assertAllowedUrl, errorMessage } from './environment-guard.js';

export interface ApiError {
  kind:
    | 'invalid_params'
    | 'auth_failed'
    | 'forbidden'
    | 'not_found'
    | 'conflict'
    | 'timeout'
    | 'backend_unreachable'
    | 'environment_unauthorized'
    | 'unexpected';
  message: string;
  httpStatus?: number;
  backendCode?: string;
}

export class ApiCallError extends Error implements ApiError {
  readonly kind: ApiError['kind'];
  readonly httpStatus?: number;
  readonly backendCode?: string;

  constructor(init: ApiError) {
    super(init.message);
    this.name = 'ApiCallError';
    this.kind = init.kind;
    this.httpStatus = init.httpStatus;
    this.backendCode = init.backendCode;
  }
}

interface BackendErrorBody {
  statusCode?: number;
  code?: string;
  message?: string | string[];
}

interface SessionResponse {
  token: string;
  expiresAt: string;
}

const API_PREFIX = '/api/v1';

export class ApiClient {
  private token: string | null = null;
  private loginPromise: Promise<void> | null = null;

  constructor(private readonly config: McpConfig) {}

  /** Login REST; el token vive solo en memoria de este proceso. */
  private async login(): Promise<void> {
    const url = new URL(`${API_PREFIX}/auth/login`, this.config.baseUrl);
    assertAllowedUrl(url, this.config);
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: this.config.loginEmail, password: this.config.loginPassword }),
      redirect: 'error',
      signal: AbortSignal.timeout(this.config.timeoutMs),
    });
    if (response.status === 401 || response.status === 429) {
      throw new ApiCallError({
        kind: 'auth_failed',
        message: 'Autenticacion rechazada por el backend QA (credenciales o limite de intentos).',
        httpStatus: response.status,
      });
    }
    if (!response.ok) {
      throw new ApiCallError({
        kind: 'backend_unreachable',
        message: `Login fallo con HTTP ${response.status}`,
        httpStatus: response.status,
      });
    }
    const body = (await response.json()) as SessionResponse;
    if (typeof body.token !== 'string' || body.token.length === 0) {
      throw new ApiCallError({ kind: 'unexpected', message: 'Respuesta de login invalida.' });
    }
    this.token = body.token;
  }

  private async ensureSession(): Promise<string> {
    if (this.token === null) {
      this.loginPromise ??= this.login().finally(() => {
        this.loginPromise = null;
      });
      await this.loginPromise;
    }
    return this.token as string;
  }

  /** Solicitud GET autenticada con relogin automatico ante 401. */
  async getJson(path: string, searchParams?: Record<string, string>): Promise<unknown> {
    const attempt = async (): Promise<Response> => {
      const token = await this.ensureSession();
      const url = new URL(`${API_PREFIX}${path}`, this.config.baseUrl);
      assertAllowedUrl(url, this.config);
      if (searchParams) {
        for (const [key, value] of Object.entries(searchParams)) {
          url.searchParams.set(key, value);
        }
      }
      return fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        redirect: 'error',
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    };

    let response: Response;
    try {
      response = await attempt();
      if (response.status === 401) {
        // Sesion expirada o revocada: reautenticar una sola vez.
        this.token = null;
        response = await attempt();
      }
    } catch (error) {
      throw this.wrapNetworkError(error);
    }

    return this.parseResponse(response);
  }

  private wrapNetworkError(error: unknown): ApiCallError {
    if (error instanceof ApiCallError) {
      return error;
    }
    const message = errorMessage(error);
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      return new ApiCallError({ kind: 'timeout', message });
    }
    return new ApiCallError({ kind: 'backend_unreachable', message });
  }

  private async parseResponse(response: Response): Promise<unknown> {
    if (response.ok) {
      return (await response.json()) as unknown;
    }
    let body: BackendErrorBody = {};
    try {
      body = (await response.json()) as BackendErrorBody;
    } catch {
      // cuerpo sin JSON: conservar codigo HTTP.
    }
    const message = Array.isArray(body.message) ? body.message.join('; ') : body.message;
    throw this.apiErrorForStatus(response.status, body, message);
  }

  private apiErrorForStatus(
    status: number,
    body: BackendErrorBody,
    message?: string,
  ): ApiCallError {
    const base = { httpStatus: status, backendCode: body.code, message: message ?? `HTTP ${status}` };
    switch (status) {
      case 400:
      case 422:
        return new ApiCallError({ ...base, kind: 'invalid_params' });
      case 401:
        return new ApiCallError({ ...base, kind: 'auth_failed' });
      case 403:
        return new ApiCallError({ ...base, kind: 'forbidden' });
      case 404:
        return new ApiCallError({ ...base, kind: 'not_found' });
      case 409:
        return new ApiCallError({ ...base, kind: 'conflict' });
      case 429:
        return new ApiCallError({ ...base, kind: 'auth_failed' });
      default:
        return new ApiCallError({ ...base, kind: 'backend_unreachable' });
    }
  }
}
