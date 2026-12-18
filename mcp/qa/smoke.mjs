#!/usr/bin/env node
/**
 * QA funcional M01 — escenarios A-H con cliente MCP REAL por stdio (SDK oficial).
 * No llama funciones internas del servidor; usa Client + StdioClientTransport.
 * Ejecutar con el backend QA ya levantado (README).
 * Uso: node qa/smoke.mjs
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { config as dotenvConfig } from 'dotenv';

const results = [];
async function scenario(name, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ name, pass: true, ms: Date.now() - started });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, pass: false, ms: Date.now() - started, error: String(error?.message ?? error) });
    console.log(`FAIL ${name}: ${error?.message ?? error}`);
  }
}

// Cargar .env del proyecto MCP (credenciales QA) sin imprimirlas.
try {
  dotenvConfig({ path: new URL('../.env', import.meta.url) });
} catch { /* .env opcional: puede venir todo por entorno */ }

const required = ['IOTER_QA_BASE_URL', 'IOTER_QA_IDENTITY', 'IOTER_QA_USER_EMAIL', 'IOTER_QA_USER_PASSWORD'];
for (const name of required) {
  if (!process.env[name]) {
    console.error(`Falta variable de entorno requerida: ${name}`);
    process.exit(1);
  }
}
const BASE = process.env.IOTER_QA_BASE_URL;

function startServer(extraEnv = {}) {
  const transport = new StdioClientTransport({
    command: 'node',
    args: [new URL('../dist/server.js', import.meta.url).pathname],
    env: {
      ...Object.fromEntries(
        required.map((k) => [k, process.env[k]]),
      ),
      IOTER_QA_TIMEOUT_MS: process.env.IOTER_QA_TIMEOUT_MS ?? '10000',
      IOTER_QA_ENV_NAME: process.env.IOTER_QA_ENV_NAME ?? 'ioter-qa',
      ...extraEnv,
    },
    stderr: 'pipe',
  });
  const client = new Client({ name: 'm01-smoke-client', version: '0.1.0' });
  return { client, transport };
}

/** Ejecuta el servidor como proceso directo y captura exit code, stdout y stderr. */
function runServerProcess(env) {
  return new Promise((resolve) => {
    const args = [new URL('../dist/server.js', import.meta.url).pathname];
    const child = spawn('node', args, {
      env: { ...env, PATH: process.env.PATH },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const stdout = [];
    const stderr = [];
    child.stdout.on('data', (c) => stdout.push(String(c)));
    child.stderr.on('data', (c) => stderr.push(String(c)));
    child.on('close', (code) =>
      resolve({ code, stdout: stdout.join(''), stderr: stderr.join('') }),
    );
    // Red de seguridad: si el servidor no se cierra solo, matarlo y reportar.
    setTimeout(() => {
      if (child.exitCode === null) {
        child.kill('SIGKILL');
        resolve({ code: -1, stdout: stdout.join(''), stderr: stderr.join('') + '\n[TIMEOUT proceso servidor]' });
      }
    }, 20000);
  });
}

async function callTool(client, name, args = {}) {
  return client.callTool({ name, arguments: args });
}

function parseText(result) {
  const block = result.content?.find((c) => c.type === 'text');
  return JSON.parse(block.text);
}

// ---- REST directo para comparacion (mismas credenciales QA). ----
let restToken = null;
async function restLogin() {
  if (restToken) return restToken;
  const response = await fetch(`${BASE}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: process.env.IOTER_QA_USER_EMAIL, password: process.env.IOTER_QA_USER_PASSWORD }),
  });
  assert.equal(response.ok, true, `login REST fallo: ${response.status}`);
  const body = await response.json();
  restToken = body.token;
  return restToken;
}
async function restGet(path) {
  const token = await restLogin();
  const response = await fetch(`${BASE}/api/v1${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return { status: response.status, body: await response.json() };
}

async function main() {
  // --- ESCENARIO A: initialize + tools/list ---
  let session = startServer();
  await scenario('A: initialize + tools/list', async () => {
    await session.client.connect(session.transport);
    const tools = await session.client.listTools();
    const names = tools.tools.map((t) => t.name).sort();
    // M02: se anuncian tambien las herramientas de lectura de clientes y, si
    // IOTER_QA_WRITE_ENABLED=true, las de escritura; las de mutacion NUNCA
    // aparecen con escritura deshabilitada (SEC-04).
    const mutationTools = names.filter((n) =>
      ['create_customer', 'create_project', 'get_financial_summary'].includes(n),
    );
    assert.deepEqual(mutationTools, [], 'herramientas de mutacion visibles sin escritura habilitada');
    for (const n of ['get_backend_health', 'get_environment', 'get_project', 'list_projects', 'list_customers', 'get_customer']) {
      assert.ok(names.includes(n), `falta herramienta de lectura: ${n}`);
    }
  });

  // --- ESCENARIO B: get_backend_health real ---
  await scenario('B: get_backend_health', async () => {
    const result = await callTool(session.client, 'get_backend_health');
    assert.equal(result.isError, undefined);
    const data = parseText(result);
    assert.equal(data.healthy, true);
    assert.equal(data.checks.length, 2);
    for (const check of data.checks) {
      assert.equal(check.ok, true);
      assert.equal(typeof check.durationMs, 'number');
    }
  });

  // --- ESCENARIO C: list_projects comparado con REST directo ---
  let firstProjectId = null;
  await scenario('C: list_projects vs REST directo', async () => {
    const result = await callTool(session.client, 'list_projects', { page: 1, limit: 5 });
    assert.equal(result.isError, undefined);
    const data = parseText(result);
    assert.ok(Array.isArray(data.items) && data.items.length > 0, 'sin proyectos en QA');
    const rest = await restGet('/projects?page=1&limit=5');
    assert.equal(rest.status, 200);
    assert.equal(data.total, rest.body.total);
    assert.deepEqual(data.items, rest.body.items.map((p) => ({
      id: p.id, folio: p.folio, name: p.name, status: p.status,
    })));
    firstProjectId = data.items[0].id;
    // Sin campos financieros restringidos.
    const serialized = JSON.stringify(data);
    assert.doesNotMatch(serialized, /saleAmount|saleTax|balance|margin/);
  });

  // --- ESCENARIO D: get_project identico a REST ---
  await scenario('D: get_project vs REST directo', async () => {
    const result = await callTool(session.client, 'get_project', { projectId: firstProjectId });
    assert.equal(result.isError, undefined);
    const data = parseText(result);
    const rest = await restGet(`/projects/${firstProjectId}`);
    assert.equal(rest.status, 200);
    assert.deepEqual(data, rest.body);
  });

  // --- ESCENARIO E: UUID inexistente => error explicito ---
  await scenario('E: UUID inexistente => error explicito', async () => {
    // UUID bien formado pero inexistente en la base QA.
    const missingId = '11111111-1111-4111-8111-111111111111';
    let thrown = null;
    let result = null;
    try {
      result = await callTool(session.client, 'get_project', { projectId: missingId });
    } catch (error) {
      thrown = error;
    }
    if (thrown) {
      // El cliente MCP puede traducir el error como excepcion: aceptarla solo si
      // es explicita y no contiene datos de proyecto inventados.
      const message = String(thrown.message ?? thrown);
      assert.ok(!/folio|"name"|status/i.test(message), 'excepcion con datos inventados');
    } else {
      assert.equal(result.isError, true, 'respuesta de exito con UUID inexistente');
      const data = parseText(result);
      assert.equal(data.error, true);
      assert.equal(data.kind, 'not_found');
      assert.equal(data.httpStatus, 404);
    }
    // Verificacion complementaria por REST directo: el backend responde 404.
    const rest = await restGet(`/projects/${missingId}`);
    assert.equal(rest.status, 404);
  });

  // --- ESCENARIO H (parte 1): logs y protocolo sin secretos ---
  await scenario('H: sin tokens/secretos en respuestas ni logs', async () => {
    const stderrBuf = [];
    session.transport.stderr?.on?.('data', (chunk) => stderrBuf.push(String(chunk)));
    const allStderr = () => stderrBuf.join('');
    const token = await restLogin();
    await callTool(session.client, 'list_projects', { limit: 1 });
    await new Promise((r) => setTimeout(r, 300));
    const stderr = allStderr();
    assert.ok(!stderr.includes(token), 'token en stderr');
    assert.ok(!stderr.includes(process.env.IOTER_QA_USER_PASSWORD), 'password en stderr');
    const listResult = parseText(await callTool(session.client, 'list_projects', { limit: 1 }));
    assert.ok(!JSON.stringify(listResult).includes(token), 'token en resultado');
    assert.ok(!JSON.stringify(listResult).includes(process.env.IOTER_QA_USER_PASSWORD), 'password en resultado');
  });

  await session.client.close();

  // --- ESCENARIO F: destino no autorizado => servidor rechaza iniciar (sin solicitudes a prod) ---
  await scenario('F: destino no autorizado rechazado', async () => {
    // Backend en puerto distinto sin identidad QA: el guard debe fallar y el
    // servidor debe cerrarse sin habilitar herramientas (exit code != 0).
    const { code, stderr, stdout } = await runServerProcess({
      IOTER_QA_BASE_URL: 'http://127.0.0.1:3312',
      IOTER_QA_IDENTITY: 'ioter_taller_qa',
      IOTER_QA_USER_EMAIL: process.env.IOTER_QA_USER_EMAIL,
      IOTER_QA_USER_PASSWORD: process.env.IOTER_QA_USER_PASSWORD,
    });
    assert.notEqual(code, 0, 'el servidor inicio con destino no verificado');
    assert.ok(stderr.includes('deshabilitadas'), `stderr no reporta rechazo: ${stderr.slice(0, 200)}`);
    assert.ok(stdout.length === 0, 'stdout contaminado: ' + stdout.slice(0, 100));
  });

  // --- ESCENARIO F2: identidad QA incorrecta => rechazo ---
  await scenario('F2: identidad QA incorrecta rechazada', async () => {
    // El backend corre con QA_ENV=ioter_taller_qa; exigir otra identidad debe rechazar.
    const { code, stderr } = await runServerProcess({
      IOTER_QA_BASE_URL: BASE,
      IOTER_QA_IDENTITY: 'ioter_taller_produccion_simulada',
      IOTER_QA_USER_EMAIL: process.env.IOTER_QA_USER_EMAIL,
      IOTER_QA_USER_PASSWORD: process.env.IOTER_QA_USER_PASSWORD,
    });
    assert.notEqual(code, 0, 'el servidor inicio con identidad incorrecta');
    assert.ok(
      stderr.includes('identityMatch') && stderr.includes('false'),
      `stderr no reporta fallo de identidad: ${stderr.slice(0, 200)}`,
    );
  });

  // --- ESCENARIO G: backend inaccesible => error explicito y timeout acotado ---
  await scenario('G: backend inaccesible => error explicito', async () => {
    const started = Date.now();
    const { code, stderr } = await runServerProcess({
      IOTER_QA_BASE_URL: 'http://127.0.0.1:3999',
      IOTER_QA_IDENTITY: 'ioter_taller_qa',
      IOTER_QA_USER_EMAIL: process.env.IOTER_QA_USER_EMAIL,
      IOTER_QA_USER_PASSWORD: process.env.IOTER_QA_USER_PASSWORD,
      IOTER_QA_TIMEOUT_MS: '3000',
    });
    const elapsed = Date.now() - started;
    assert.notEqual(code, 0, 'el servidor inicio con backend caido');
    assert.ok(elapsed < 15000, `tardo demasiado en rechazar: ${elapsed}ms`);
    assert.ok(stderr.includes('inaccesible'), `stderr sin error explicito: ${stderr.slice(0, 200)}`);
  });

  // --- ESCENARIO B2: auth invalida => error explicito (credenciales malas) ---
  await scenario('B2: credenciales invalidas rechazadas', async () => {
    const transport = new StdioClientTransport({
      command: 'node',
      args: [new URL('../dist/server.js', import.meta.url).pathname],
      env: {
        IOTER_QA_BASE_URL: BASE,
        IOTER_QA_IDENTITY: process.env.IOTER_QA_IDENTITY,
        IOTER_QA_USER_EMAIL: process.env.IOTER_QA_USER_EMAIL,
        IOTER_QA_USER_PASSWORD: 'password-incorrecta-definitivamente',
      },
      stderr: 'pipe',
    });
    const client = new Client({ name: 'm01-b2-client', version: '0.1.0' });
    await client.connect(transport);
    const tools = await client.listTools();
    // Guard pasa (health es publico), pero las tools deben fallar con auth_failed al ejecutarse.
    assert.ok(tools.tools.length > 0);
    const result = await callTool(client, 'list_projects', { limit: 1 });
    assert.equal(result.isError, true);
    const data = parseText(result);
    assert.equal(data.kind, 'auth_failed');
    await client.close();
  });

  const failed = results.filter((r) => !r.pass);
  console.log(`\n== RESUMEN: ${results.length - failed.length}/${results.length} escenarios PASS ==`);
  if (failed.length > 0) {
    for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('Fallo fatal del smoke QA:', error);
  process.exit(1);
});
