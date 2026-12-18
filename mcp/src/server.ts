/**
 * Servidor MCP de QA para IOTER Taller (M01).
 * Transporte stdio: stdout reservado al protocolo MCP; logs a stderr.
 * Antes de conectar, el Environment Guard verifica el destino QA autorizado.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { loadConfig } from './config.js';
import { verifyEnvironment } from './environment-guard.js';
import { ApiClient } from './api-client.js';
import { registerTools } from './tools/index.js';
import { loadWriteGuardEnv, verifyWriteIsolation } from './write-guard.js';

function log(message: string): void {
  process.stderr.write(`[ioter-qa-mcp] ${message}\n`);
}

async function main(): Promise<void> {
  const config = loadConfig();
  log(`Configuracion cargada; backend autorizado: ${config.baseUrl}`);

  const guard = await verifyEnvironment(config);
  if (!guard.ok) {
    log(`Entorno no autorizado o inaccesible; herramientas deshabilitadas: ${guard.detail}`);
    process.exitCode = 1;
    return;
  }
  log(`Aislamiento QA verificado: ${JSON.stringify(guard.checks)}`);

  const server = new McpServer(
    { name: 'ioter-qa-mcp', version: config.mcpVersion },
    { capabilities: { tools: {} } },
  );
  const api = new ApiClient(config);
  // Write Guard (M02-R02): IOTER_QA_WRITE_ENABLED=true NO es suficiente. La
  // escritura exige verificacion real de aislamiento de dependencias contra
  // el entorno efectivo del proceso (instancia PostgreSQL QA independiente y
  // MinIO restringido). Si falla, las herramientas de mutacion no se
  // registran y se informa el error explicito.
  let writeEnabled = config.writeEnabled;
  if (writeEnabled) {
    const guardEnv = loadWriteGuardEnv();
    if (guardEnv === null) {
      log('Escritura bloqueada: faltan IOTER_QA_DB_RUN_USER/IOTER_QA_DB_RUN_PASSWORD para verificar el aislamiento.');
      writeEnabled = false;
    } else {
      const guard = verifyWriteIsolation(guardEnv);
      if (!guard.ok) {
        log(`Escritura bloqueada: ${guard.detail}`);
        writeEnabled = false;
      } else {
        log('Aislamiento de escritura verificado: instancia PostgreSQL QA independiente y MinIO restringido.');
      }
    }
  }
  // Con escritura deshabilitada (por defecto o por guard fallido) las
  // herramientas de mutacion y de datos financieros no se registran ni se
  // anuncian al cliente (SEC-04).
  registerTools(server, api, config, { writeEnabled });

  await server.connect(new StdioServerTransport());
  log('Servidor MCP conectado por stdio.');
}

main().catch((error) => {
  log(`Fallo al iniciar: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
