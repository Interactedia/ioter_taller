import { readFileSync } from 'node:fs';

/**
 * Configuracion fija del proceso IOTER QA MCP (M01).
 * La URL destino es configuracion del proceso, nunca argumento controlado por la IA.
 * Ningun valor aqui se expone por herramientas MCP.
 */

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
  loginEmail: string;
  loginPassword: string;
  writeEmail?: string;
  writePassword?: string;
  writeEnabled: boolean;
  timeoutMs: number;
  environmentName: string;
  mcpVersion: string;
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
  let writeEmail: string | undefined;
  let writePassword: string | undefined;
  if (writeEnabled) {
    writeEmail = requireEnv('IOTER_QA_WRITE_EMAIL');
    writePassword = requireEnv('IOTER_QA_WRITE_PASSWORD');
  }

  return {
    baseUrl: baseUrl.origin,
    baseUrlProto: baseUrl.protocol,
    allowedHost: baseUrl.hostname,
    allowedPort: baseUrl.port || (baseUrl.protocol === 'https:' ? '443' : '80'),
    loginEmail: requireEnv('IOTER_QA_USER_EMAIL'),
    loginPassword: requireEnv('IOTER_QA_USER_PASSWORD'),
    writeEmail,
    writePassword,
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
