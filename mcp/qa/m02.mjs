#!/usr/bin/env node
/**
 * QA funcional M02 — escenario principal y negativos con cliente MCP REAL por stdio.
 * Requiere backend QA levantado y aislamiento verificado (qa/isolation-check.mjs).
 *
 * Uso: node qa/m02.mjs
 * Variables (env o .env): IOTER_QA_BASE_URL, IOTER_QA_IDENTITY,
 * IOTER_QA_USER_EMAIL/PASSWORD (VIEWER), IOTER_QA_WRITE_EMAIL/PASSWORD (ADMIN/FINANCE QA).
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import assert from 'node:assert/strict';
import { config as dotenvConfig } from 'dotenv';

dotenvConfig();

const BASE = process.env.IOTER_QA_BASE_URL;
const IDENTITY = process.env.IOTER_QA_IDENTITY;
const VIEWER_EMAIL = process.env.IOTER_QA_USER_EMAIL;
const VIEWER_PASSWORD = process.env.IOTER_QA_USER_PASSWORD;
const WRITE_EMAIL = process.env.IOTER_QA_WRITE_EMAIL;
const WRITE_PASSWORD = process.env.IOTER_QA_WRITE_PASSWORD;

for (const [k, v] of Object.entries({ IOTER_QA_BASE_URL: BASE, IOTER_QA_IDENTITY: IDENTITY, IOTER_QA_USER_EMAIL: VIEWER_EMAIL, IOTER_QA_USER_PASSWORD: VIEWER_PASSWORD, IOTER_QA_WRITE_EMAIL: WRITE_EMAIL, IOTER_QA_WRITE_PASSWORD: WRITE_PASSWORD })) {
  if (!v) {
    console.error(`Falta variable requerida: ${k}`);
    process.exit(1);
  }
}

const results = [];
async function scenario(name, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ name, pass: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, pass: false, error: String(error?.message ?? error) });
    console.log(`FAIL ${name}: ${error?.message ?? error}`);
  }
}

function serverEnv(extra = {}) {
  return {
    IOTER_QA_BASE_URL: BASE,
    IOTER_QA_IDENTITY: IDENTITY,
    IOTER_QA_USER_EMAIL: VIEWER_EMAIL,
    IOTER_QA_USER_PASSWORD: VIEWER_PASSWORD,
    IOTER_QA_WRITE_EMAIL: WRITE_EMAIL,
    IOTER_QA_WRITE_PASSWORD: WRITE_PASSWORD,
    IOTER_QA_WRITE_ENABLED: 'true',
    // Write Guard (M02-R02): verificacion de aislamiento vinculada al entorno
    IOTER_QA_DB_HOST: process.env.IOTER_QA_DB_HOST ?? '127.0.0.1',
    IOTER_QA_DB_PORT: process.env.IOTER_QA_DB_PORT ?? '5434',
    IOTER_QA_DB_NAME: process.env.IOTER_QA_DB_NAME ?? 'ioter_taller_qa',
    IOTER_QA_DB_RUN_USER: process.env.IOTER_QA_DB_RUN_USER,
    IOTER_QA_DB_RUN_PASSWORD: process.env.IOTER_QA_DB_RUN_PASSWORD,
    IOTER_QA_DB_PROD_NAMES: process.env.IOTER_QA_DB_PROD_NAMES ?? 'ioter_taller,ioter_crm',
    IOTER_QA_MC_ALIAS: process.env.IOTER_QA_MC_ALIAS,
    IOTER_QA_MINIO_BUCKET: process.env.IOTER_QA_MINIO_BUCKET ?? 'ioter-taller-qa',
    PATH: process.env.PATH,
    ...extra,
  };
}

function readOnlyEnv() {
  return serverEnv({ IOTER_QA_WRITE_ENABLED: 'false' });
}

function startClient(env) {
  const transport = new StdioClientTransport({ command: 'node', args: [new URL('../dist/server.js', import.meta.url).pathname], env, stderr: 'pipe' });
  const client = new Client({ name: 'm02-qa-client', version: '0.1.0' });
  return { client, transport };
}

function parseText(result) {
  assert.ok(Array.isArray(result.content) && result.content.length > 0, 'respuesta sin contenido');
  assert.notEqual(result.isError, true, 'respuesta con isError: ' + JSON.stringify(result.content));
  return JSON.parse(result.content[0].text);
}

async function restLogin(email, password) {
  const r = await fetch(new URL('/api/v1/auth/login', BASE), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.ok([200, 201].includes(r.status), 'login REST fallo: HTTP ' + r.status);
  return (await r.json()).token;
}

async function restGet(path, token) {
  const r = await fetch(new URL('/api/v1' + path, BASE), { headers: { Authorization: 'Bearer ' + token } });
  return { status: r.status, body: await r.json() };
}

const RUN_ID = `m02r01-${Date.now()}-${process.pid}`;
let customerId = null;
let projectId = null;

await scenario('A: escritura deshabilitada => sin herramientas de mutacion', async () => {
  const { client, transport } = startClient(readOnlyEnv());
  await client.connect(transport);
  const names = (await client.listTools()).tools.map((t) => t.name);
  const mutation = ['create_customer', 'create_project', 'get_financial_summary'].filter((n) => names.includes(n));
  assert.deepEqual(mutation, [], 'mutaciones visibles con escritura off: ' + mutation.join(','));
  const r = await client.callTool({ name: 'get_environment' });
  assert.notEqual(r.isError, true);
  await client.close();
});

await scenario('B: crear cliente mediante tools/call', async () => {
  const { client, transport } = startClient(serverEnv());
  await client.connect(transport);
  const customer = parseText(await client.callTool({
    name: 'create_customer',
    arguments: { name: `Constructora QA ${RUN_ID}`, notes: `fixture ${RUN_ID}` },
  }));
  assert.match(customer.id, /^[0-9a-f-]{36}$/i);
  customerId = customer.id;
  await client.close();
});

await scenario('C: consultar cliente creado (sesion VIEWER)', async () => {
  const { client, transport } = startClient(readOnlyEnv());
  await client.connect(transport);
  const customer = parseText(await client.callTool({ name: 'get_customer', arguments: { customerId } }));
  assert.equal(customer.id, customerId);
  await client.close();
});

await scenario('D: crear proyecto con importes del escenario', async () => {
  const { client, transport } = startClient(serverEnv());
  await client.connect(transport);
  const project = parseText(await client.callTool({
    name: 'create_project',
    arguments: {
      customerId, name: `Fabricacion de cocina QA ${RUN_ID}`,
      saleAmount: '100000.00', saleTax: '16000.00',
      budgetAmount: '60000.00', remainingCostEstimate: '60000.00',
      description: `fixture ${RUN_ID}`,
    },
  }));
  assert.match(project.id, /^[0-9a-f-]{36}$/i);
  assert.ok(project.folio, 'folio ausente');
  assert.equal(project.status, 'DRAFT');
  projectId = project.id;
  await client.close();
});

await scenario('E: resumen financiero y comparacion REST directo', async () => {
  const { client, transport } = startClient(serverEnv());
  await client.connect(transport);
  const summary = parseText(await client.callTool({ name: 'get_financial_summary', arguments: { projectId } }));
  assert.equal(summary.saleAmount, '100000.00');
  assert.equal(summary.saleTax, '16000.00');
  assert.equal(summary.saleTotal, '116000.00');
  assert.equal(summary.budgetAmount, '60000.00');
  assert.equal(summary.directCost, '0.00');
  assert.equal(summary.projectedCost, '60000.00');
  assert.equal(summary.projectedMarginAmount, '40000.00');
  assert.equal(summary.projectedMarginPct, '40.00');
  // Comparacion REST directo con la misma identidad autorizada
  const token = await restLogin(WRITE_EMAIL, WRITE_PASSWORD);
  const rest = await restGet(`/projects/${projectId}/financial-summary`, token);
  assert.equal(rest.status, 200);
  assert.deepEqual(summary, rest.body);
  await client.close();
});

await scenario('F: VIEWER 403 en creacion y resumen financiero (REST real)', async () => {
  const token = await restLogin(VIEWER_EMAIL, VIEWER_PASSWORD);
  const r1 = await fetch(new URL('/api/v1/customers', BASE), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ name: 'X' }),
  });
  assert.equal(r1.status, 403, 'POST customers VIEWER');
  const r2 = await restGet(`/projects/${projectId}/financial-summary`, token);
  assert.equal(r2.status, 403, 'financial-summary VIEWER');
});

await scenario('G: customerId inexistente => not_found, sin creacion', async () => {
  const { client, transport } = startClient(serverEnv());
  await client.connect(transport);
  const result = await client.callTool({
    name: 'create_project',
    arguments: { customerId: '00000000-0000-4000-8000-000000000001', name: 'no debe existir', saleAmount: '1.00', saleTax: '0.16' },
  });
  const data = JSON.parse(result.content[0].text);
  assert.equal(result.isError, true);
  assert.equal(data.kind, 'not_found');
  await client.close();
});

await scenario('H: datos invalidos rechazados por schema MCP', async () => {
  const { client, transport } = startClient(serverEnv());
  await client.connect(transport);
  const r = await client.callTool({
    name: 'create_project',
    arguments: { customerId, name: 'x', saleAmount: '-5', saleTax: '0' },
  });
  assert.equal(r.isError, true, 'importe negativo aceptado');
  await client.close();
});

await scenario('I: credenciales de escritura invalidas => auth_failed', async () => {
  const { client, transport } = startClient(serverEnv({ IOTER_QA_WRITE_PASSWORD: 'incorrecta' }));
  await client.connect(transport);
  const result = await client.callTool({ name: 'create_customer', arguments: { name: 'no debe crearse' } });
  const data = JSON.parse(result.content[0].text);
  assert.equal(result.isError, true);
  assert.equal(data.kind, 'auth_failed');
  await client.close();
});

await scenario('J: persistencia tras reinicio MCP (ids, folio, estado; importes por summary)', async () => {
  // Lectura VIEWER: sin importes por diseno (ADR-03)
  const ro = startClient(readOnlyEnv());
  await ro.client.connect(ro.transport);
  const customer = parseText(await ro.client.callTool({ name: 'get_customer', arguments: { customerId } }));
  assert.equal(customer.id, customerId);
  const project = parseText(await ro.client.callTool({ name: 'get_project', arguments: { projectId } }));
  assert.equal(project.id, projectId);
  assert.equal(project.status, 'DRAFT');
  assert.equal(project.saleAmount, undefined, 'VIEWER no debe ver importes');
  await ro.client.close();
  // Importes persistidos, verificados con identidad privilegiada en proceso nuevo
  const rw = startClient(serverEnv());
  await rw.client.connect(rw.transport);
  const summary = parseText(await rw.client.callTool({ name: 'get_financial_summary', arguments: { projectId } }));
  assert.equal(summary.saleAmount, '100000.00');
  assert.equal(summary.saleTax, '16000.00');
  assert.equal(summary.saleTotal, '116000.00');
  await rw.client.close();
});

const failed = results.filter((r) => !r.pass);
console.log(`\n== RESUMEN: ${results.length - failed.length}/${results.length} escenarios PASS ==`);
if (failed.length > 0) {
  for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
  process.exit(1);
}
