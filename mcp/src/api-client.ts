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
  private writeToken: string | null = null;
  private writeLoginPromise: Promise<void> | null = null;

  constructor(private readonly config: McpConfig) {}

  /** Login REST; el token vive solo en memoria de este proceso. */
  private async login(identity?: { email: string; password: string }): Promise<void> {
    const email = identity?.email ?? this.config.loginEmail;
    const password = identity?.password ?? this.config.loginPassword;
    const url = new URL(`${API_PREFIX}/auth/login`, this.config.baseUrl);
    assertAllowedUrl(url, this.config);
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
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

  private async loginWrite(): Promise<void> {
    if (!this.config.writeEnabled || !this.config.writeEmail || !this.config.writePassword) {
      throw new ApiCallError({
        kind: 'forbidden',
        message: 'Escritura deshabilitada: no hay identidad de escritura configurada en el proceso.',
      });
    }
    await this.login({ email: this.config.writeEmail, password: this.config.writePassword });
    this.writeToken = this.token;
  }

  private async ensureWriteSession(): Promise<string> {
    if (this.writeToken === null) {
      this.writeLoginPromise ??= this.loginWrite().finally(() => {
        this.writeLoginPromise = null;
      });
      await this.writeLoginPromise;
    }
    return this.writeToken as string;
  }

  /** Sesion de lectura (VIEWER), separada de la de escritura. */
  private async ensureSession(): Promise<string> {
    if (this.token === null) {
      this.loginPromise ??= this.login().finally(() => {
        this.loginPromise = null;
      });
      await this.loginPromise;
    }
    return this.token as string;
  }

  /**
   * Solicitud GET autenticada con relogin automatico ante 401.
   * writeIdentity=true usa la sesion de escritura (ADMIN/FINANCE QA dedicada).
   */
  private async authenticatedRequest(
    path: string,
    init: { method: string; body?: string },
    opts?: { writeIdentity?: boolean },
  ): Promise<Response> {
    const attempt = async (): Promise<Response> => {
      const token = opts?.writeIdentity ? await this.ensureWriteSession() : await this.ensureSession();
      const url = new URL(`${API_PREFIX}${path}`, this.config.baseUrl);
      assertAllowedUrl(url, this.config);
      return fetch(url, {
        method: init.method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: init.body,
        redirect: 'error',
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    };

    let response: Response;
    try {
      response = await attempt();
      if (response.status === 401) {
        // Sesion expirada o revocada: reautenticar una sola vez.
        if (opts?.writeIdentity) {
          this.writeToken = null;
        } else {
          this.token = null;
        }
        response = await attempt();
      }
    } catch (error) {
      throw this.wrapNetworkError(error);
    }
    return response;
  }

  async getJson(path: string, searchParams?: Record<string, string>): Promise<unknown> {
    const response = await this.authenticatedRequest(this.pathWithQuery(path, searchParams), {
      method: 'GET',
    });
    return this.parseResponse(response);
  }

  /** GET con la identidad de escritura (para endpoints que exigen permisos financieros). */
  async getJsonPrivileged(path: string): Promise<unknown> {
    const response = await this.authenticatedRequest(path, { method: 'GET' }, { writeIdentity: true });
    return this.parseResponse(response);
  }

  private pathWithQuery(path: string, searchParams?: Record<string, string>): string {
    if (!searchParams) {
      return path;
    }
    const url = new URL(`${API_PREFIX}${path}`, this.config.baseUrl);
    for (const [key, value] of Object.entries(searchParams)) {
      url.searchParams.set(key, value);
    }
    // Devuelve solo la ruta relativa + query; API_PREFIX se antepone en authenticatedRequest.
    return path + url.search;
  }

  /**
   * POST autenticado con la identidad de escritura.
   * Sin reintentos automaticos: ante timeout u otro error de red ambiguo se
   * reporta resultado indeterminado y no se repite la operacion (MCP-SEC).
   */
  async postJson(path: string, body: unknown): Promise<unknown> {
    let response: Response;
    try {
      response = await this.authenticatedRequest(path, {
        method: 'POST',
        body: JSON.stringify(body),
      }, { writeIdentity: true });
    } catch (error) {
      if (error instanceof ApiCallError && (error.kind === 'timeout' || error.kind === 'backend_unreachable')) {
        throw new ApiCallError({
          kind: error.kind,
          message:
            'Resultado indeterminado: la solicitud no obtuvo confirmacion del backend. ' +
            'No se reintenta automaticamente; verifique mediante lectura si la operacion se completo antes de repetirla.',
          httpStatus: error.httpStatus,
        });
      }
      throw error;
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
