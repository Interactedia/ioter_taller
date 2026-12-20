import { readFileSync } from 'node:fs';

/**
 * Configuracion fija del proceso IOTER QA MCP (M01-M03).
 * La URL destino es configuracion del proceso, nunca argumento controlado por la IA.
 * Ningun valor aqui se expone por herramientas MCP.
 * M03: cuatro identidades QA reales (ADMIN, FINANCE, SUPERVISOR, VIEWER);
 * las credenciales llegan por configuracion externa y los tokens viven solo en memoria.
 */

export const QA_ROLES = ['ADMIN', 'FINANCE', 'SUPERVISOR', 'VIEWER'] as const;
export type QaRole = (typeof QA_ROLES)[number];

export interface RoleCredentials {
  email: string;
  password: string;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.length === 0) {
    throw new Error(`Variable de entorno requerida ausente: ${name}`);
  }
  return value;
}

export interface McpConfig {
  baseUrl: string;
  baseUrlProto: string;
  allowedHost: string;
  allowedPort: string;
  /** Identidad de lectura predeterminada (VIEWER). */
  viewerCredentials: RoleCredentials;
  /** Identidades por rol; cada rol exige su propia cuenta QA real. */
  roleCredentials: Partial<Record<QaRole, RoleCredentials>>;
  writeEnabled: boolean;
  timeoutMs: number;
  environmentName: string;
  mcpVersion: string;
}

function roleCredentialsFor(role: QaRole, writeEnabled: boolean): RoleCredentials {
  const envEmail = process.env[`IOTER_QA_ROLE_${role}_EMAIL`];
  const envPassword = process.env[`IOTER_QA_ROLE_${role}_PASSWORD`];
  if (envEmail && envPassword) {
    return { email: envEmail, password: envPassword };
  }
  // Compatibilidad M01/M02: VIEWER = IOTER_QA_USER_*; ADMIN = identidad de escritura.
  if (role === 'VIEWER') {
    return { email: requireEnv('IOTER_QA_USER_EMAIL'), password: requireEnv('IOTER_QA_USER_PASSWORD') };
  }
  if (role === 'ADMIN' && writeEnabled) {
    return { email: requireEnv('IOTER_QA_WRITE_EMAIL'), password: requireEnv('IOTER_QA_WRITE_PASSWORD') };
  }
  throw new Error(`Identidad QA ausente para el rol ${role}: defina IOTER_QA_ROLE_${role}_EMAIL y IOTER_QA_ROLE_${role}_PASSWORD.`);
}

export function loadConfig(): McpConfig {
  const rawBaseUrl = requireEnv('IOTER_QA_BASE_URL');
  const baseUrl = new URL(rawBaseUrl);

  // El host y puerto autorizados se fijan por configuracion del proceso, no por la IA.
  if (baseUrl.protocol !== 'http:' && baseUrl.protocol !== 'https:') {
    throw new Error(`IOTER_QA_BASE_URL con protocolo no permitido: ${baseUrl.protocol}`);
  }

  const timeoutRaw = process.env['IOTER_QA_TIMEOUT_MS'] ?? '10000';
  const timeoutMs = Number(timeoutRaw);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000) {
    throw new Error(`IOTER_QA_TIMEOUT_MS invalido: ${timeoutRaw}`);
  }

  // Escritura deshabilitada por defecto; habilitacion solo por configuracion del proceso (SEC-04).
  // El cliente MCP nunca puede modificar esta configuracion.
  const writeEnabled = (process.env['IOTER_QA_WRITE_ENABLED'] ?? 'false') === 'true';

  const roleCredentials: Partial<Record<QaRole, RoleCredentials>> = {};
  for (const role of QA_ROLES) {
    try {
      roleCredentials[role] = roleCredentialsFor(role, writeEnabled);
    } catch {
      // Un rol sin identidad configurada queda simplemente no disponible;
      // las herramientas lo reportan con error explicito si se solicita.
    }
  }

  return {
    baseUrl: baseUrl.origin,
    baseUrlProto: baseUrl.protocol,
    allowedHost: baseUrl.hostname,
    allowedPort: baseUrl.port || (baseUrl.protocol === 'https:' ? '443' : '80'),
    viewerCredentials: roleCredentials['VIEWER'] as RoleCredentials,
    roleCredentials,
    writeEnabled,
    timeoutMs,
    environmentName: process.env['IOTER_QA_ENV_NAME'] ?? 'ioter-qa',
    mcpVersion: readMcpVersion(),
  };
}

function readMcpVersion(): string {
  try {
    const pkg = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { version?: string };
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}
