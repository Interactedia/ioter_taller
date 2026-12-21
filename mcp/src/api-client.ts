/**
 * Cliente REST autenticado contra el backend QA (M01-M03).
 * M03: Role Session Manager — una sesion independiente por rol QA
 * (ADMIN, FINANCE, SUPERVISOR, VIEWER), cada una con su cuenta QA real.
 * - Token por rol unicamente en memoria del proceso; nunca compartido entre roles.
 * - Identidad verificada con GET /auth/me: si el rol efectivo no coincide con
 *   el solicitado, la sesion se rechaza y no se ejecuta ninguna operacion.
 * - Reautenticacion automatica al expirar (401), solo para la sesion afectada.
 * - Nunca imprime ni devuelve tokens.
 * - Timeout finito y bloqueo de redirecciones (Environment Guard).
 * - Sin fallback ADMIN: un 403 se devuelve tal cual; nunca se repite la
 *   operacion con una identidad de mayores privilegios.
 */
import type { McpConfig, QaRole } from './config.js';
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
    | 'identity_mismatch'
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

interface MeResponse {
  id: string;
  email: string;
  role: string;
}

const API_PREFIX = '/api/v1';

/** Sesion independiente por rol: token y estado de login aislados. */
interface RoleSession {
  token: string | null;
  loginPromise: Promise<void> | null;
}

export class ApiClient {
  private readonly sessions = new Map<QaRole, RoleSession>();

  constructor(private readonly config: McpConfig) {}

  private sessionFor(role: QaRole): RoleSession {
    let session = this.sessions.get(role);
    if (!session) {
      session = { token: null, loginPromise: null };
      this.sessions.set(role, session);
    }
    return session;
  }

  private credentialsFor(role: QaRole): { email: string; password: string } {
    const credentials = this.config.roleCredentials[role];
    if (!credentials) {
      throw new ApiCallError({
        kind: 'forbidden',
        message: `Identidad QA no configurada para el rol ${role} en este proceso.`,
      });
    }
    return credentials;
  }

  /** Login REST; el token vive solo en memoria de este proceso. */
  private async rawLogin(credentials: { email: string; password: string }): Promise<string> {
    const url = new URL(`${API_PREFIX}/auth/login`, this.config.baseUrl);
    assertAllowedUrl(url, this.config);
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: credentials.email, password: credentials.password }),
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
    return body.token;
  }

  /**
   * Verifica identidad con GET /auth/me usando el token nuevo.
   * Si el rol efectivo devuelto por el backend no coincide con el solicitado,
   * se rechaza la sesion (identity_mismatch) y el token se descarta.
   */
  private async verifyIdentity(token: string, role: QaRole): Promise<void> {
    const url = new URL(`${API_PREFIX}/auth/me`, this.config.baseUrl);
    assertAllowedUrl(url, this.config);
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: 'error',
      signal: AbortSignal.timeout(this.config.timeoutMs),
    });
    if (!response.ok) {
      throw new ApiCallError({
        kind: 'auth_failed',
        message: `Verificacion de identidad fallo con HTTP ${response.status}.`,
        httpStatus: response.status,
      });
    }
    const me = (await response.json()) as MeResponse;
    if (me.role !== role) {
      throw new ApiCallError({
        kind: 'identity_mismatch',
        message: `Identidad rechazada: la cuenta configurada para ${role} reporta rol efectivo ${me.role} en GET /auth/me.`,
        httpStatus: response.status,
      });
    }
  }

  private async loginRole(role: QaRole): Promise<void> {
    const session = this.sessionFor(role);
    const token = await this.rawLogin(this.credentialsFor(role));
    await this.verifyIdentity(token, role);
    session.token = token;
  }

  /** Sesion independiente por rol; login y reauth afectan solo a esa sesion. */
  private async ensureSession(role: QaRole): Promise<string> {
    const session = this.sessionFor(role);
    if (session.token === null) {
      session.loginPromise ??= this.loginRole(role).finally(() => {
        session.loginPromise = null;
      });
      await session.loginPromise;
    }
    return session.token as string;
  }

  /**
   * Solicitud autenticada como el rol indicado, con relogin automatico ante 401
   * (expiracion o revocacion) limitado a esa sesion.
   */
  private async authenticatedRequest(
    role: QaRole,
    path: string,
    init: { method: string; body?: string; headers?: Record<string, string> },
  ): Promise<Response> {
    const attempt = async (): Promise<Response> => {
      const token = await this.ensureSession(role);
      const url = new URL(`${API_PREFIX}${path}`, this.config.baseUrl);
      assertAllowedUrl(url, this.config);
      return fetch(url, {
        method: init.method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init.body !== undefined && !init.headers?.['Content-Type'] ? { 'Content-Type': 'application/json' } : {}),
          ...init.headers,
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
        // Sesion expirada o revocada: reautenticar una sola vez, solo esta sesion.
        this.sessionFor(role).token = null;
        response = await attempt();
      }
    } catch (error) {
      throw this.wrapNetworkError(error);
    }
    return response;
  }

  async getJson(role: QaRole, path: string, searchParams?: Record<string, string>): Promise<unknown> {
    const response = await this.authenticatedRequest(role, this.pathWithQuery(path, searchParams), {
      method: 'GET',
    });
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
   * POST autenticado como el rol indicado.
   * Sin reintentos automaticos: ante timeout u otro error de red ambiguo se
   * reporta resultado indeterminado y no se repite la operacion (MCP-SEC).
   */
  async postJson(role: QaRole, path: string, body: unknown): Promise<unknown> {
    let response: Response;
    try {
      response = await this.authenticatedRequest(role, path, {
        method: 'POST',
        body: JSON.stringify(body),
      });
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

  /**
   * POST que además expone el código HTTP final (200 vs 201). Los contratos de
   * cobros y gastos (U04/U05) señalan replay solo por status: 200 = movimiento
   * existente devuelto por idempotencia, 201 = creado. Sin reintentos.
   */
  async postJsonWithStatus(
    role: QaRole,
    path: string,
    body: unknown,
  ): Promise<{ data: unknown; httpStatus: number }> {
    let response: Response;
    try {
      response = await this.authenticatedRequest(role, path, {
        method: 'POST',
        body: JSON.stringify(body),
      });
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
    return { data: await this.parseResponse(response), httpStatus: response.status };
  }

  /**
   * PATCH autenticado como el rol indicado. Misma disciplina que postJson:
   * sin reintentos ante resultado ambiguo.
   */
  async patchJson(role: QaRole, path: string, body: unknown): Promise<unknown> {
    let response: Response;
    try {
      response = await this.authenticatedRequest(role, path, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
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

  /**
   * POST multipart/form-data autenticado (U08: upload de documentos).
   * El MCP nunca recibe rutas de archivos: el contenido binario llega en
   * memoria (Buffer) desde la propia herramienta. Sin reintentos ante
   * resultado ambiguo, misma disciplina que postJson.
   */
  async postMultipart(
    role: QaRole,
    path: string,
    file: { filename: string; contentType: string; buffer: Buffer },
    fields: Record<string, string>,
  ): Promise<unknown> {
    const boundary = `mcpqa${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
    const parts: Buffer[] = [];
    for (const [name, value] of Object.entries(fields)) {
      parts.push(
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
          'utf8',
        ),
      );
    }
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.filename.replace(/"/g, '')}"\r\nContent-Type: ${file.contentType}\r\n\r\n`,
        'utf8',
      ),
      file.buffer,
      Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'),
    );
    let response: Response;
    try {
      response = await this.authenticatedRequest(role, path, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
        body: Buffer.concat(parts) as unknown as string,
      });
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

  /**
   * GET que devuelve bytes crudos (U08: download de documentos). Valida HTTP
   * OK y devuelve el cuerpo tal cual, sin decodificar como JSON.
   */
  async getBinary(role: QaRole, path: string): Promise<{ buffer: Buffer; contentType: string }> {
    const response = await this.authenticatedRequest(role, path, { method: 'GET' });
    if (!response.ok) {
      let body: BackendErrorBody = {};
      try {
        body = (await response.json()) as BackendErrorBody;
      } catch {
        // cuerpo sin JSON: conservar codigo HTTP.
      }
      const message = Array.isArray(body.message) ? body.message.join('; ') : body.message;
      throw this.apiErrorForStatus(response.status, body, message);
    }
    return {
      buffer: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get('content-type') ?? 'application/octet-stream',
    };
  }

  /**
   * DELETE con cuerpo JSON (U08: baja trazable de documentos exige reason).
   * Sin reintentos ante resultado ambiguo.
   */
  async deleteJson(role: QaRole, path: string, body: unknown): Promise<unknown> {
    let response: Response;
    try {
      response = await this.authenticatedRequest(role, path, {
        method: 'DELETE',
        body: JSON.stringify(body),
      });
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
      case 502:
      case 503:
      case 504:
        return new ApiCallError({ ...base, kind: 'backend_unreachable' });
      default:
        return new ApiCallError({ ...base, kind: 'unexpected' });
    }
  }
}
