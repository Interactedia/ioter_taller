#!/usr/bin/env node
/**
 * QA funcional M03 — gestion independiente de sesiones y permisos MCP.
 * Cliente MCP REAL por stdio contra backend QA real (sin mocks).
 * Requiere: backend QA levantado y aislamiento verificado (qa/isolation-check.mjs).
 *
 * Uso: node qa/m03.mjs
 * Variables (env o .env): IOTER_QA_BASE_URL, IOTER_QA_IDENTITY,
 * IOTER_QA_ROLE_{ADMIN,FINANCE,SUPERVISOR,VIEWER}_{EMAIL,PASSWORD}.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { config as dotenvConfig } from 'dotenv';
dotenvConfig();

const BASE = process.env.IOTER_QA_BASE_URL;
const IDENTITY = process.env.IOTER_QA_IDENTITY;
const ADMIN_EMAIL = process.env.IOTER_QA_ROLE_ADMIN_EMAIL ?? process.env.IOTER_QA_WRITE_EMAIL;
const ADMIN_PASSWORD = process.env.IOTER_QA_ROLE_ADMIN_PASSWORD ?? process.env.IOTER_QA_WRITE_PASSWORD;
const FINANCE_EMAIL = process.env.IOTER_QA_ROLE_FINANCE_EMAIL;
const FINANCE_PASSWORD = process.env.IOTER_QA_ROLE_FINANCE_PASSWORD;
const SUPERVISOR_EMAIL = process.env.IOTER_QA_ROLE_SUPERVISOR_EMAIL;
const SUPERVISOR_PASSWORD = process.env.IOTER_QA_ROLE_SUPERVISOR_PASSWORD;
const VIEWER_EMAIL = process.env.IOTER_QA_ROLE_VIEWER_EMAIL ?? process.env.IOTER_QA_USER_EMAIL;
const VIEWER_PASSWORD = process.env.IOTER_QA_ROLE_VIEWER_PASSWORD ?? process.env.IOTER_QA_USER_PASSWORD;
for (const [k, v] of Object.entries({
  IOTER_QA_BASE_URL: BASE, IOTER_QA_IDENTITY: IDENTITY,
  ADMIN_EMAIL, ADMIN_PASSWORD, FINANCE_EMAIL, FINANCE_PASSWORD,
  SUPERVISOR_EMAIL, SUPERVISOR_PASSWORD, VIEWER_EMAIL, VIEWER_PASSWORD,
})) {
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
    console.log(`PASS ${name} (${Date.now() - started}ms)`);
  } catch (error) {
    results.push({ name, pass: false, error: String(error?.message ?? error) });
    console.log(`FAIL ${name}: ${error?.message ?? error}`);
  }
}

const QA_DB = {
  IOTER_QA_DB_HOST: process.env.IOTER_QA_DB_HOST ?? '127.0.0.1',
  IOTER_QA_DB_PORT: process.env.IOTER_QA_DB_PORT ?? '5434',
  IOTER_QA_DB_NAME: process.env.IOTER_QA_DB_NAME ?? 'ioter_taller_qa',
  IOTER_QA_DB_RUN_USER: process.env.IOTER_QA_DB_RUN_USER,
  IOTER_QA_DB_RUN_PASSWORD: process.env.IOTER_QA_DB_RUN_PASSWORD,
  IOTER_QA_DB_PROD_NAMES: process.env.IOTER_QA_DB_PROD_NAMES ?? 'ioter_taller,ioter_crm',
  IOTER_QA_MC_ALIAS: process.env.IOTER_QA_MC_ALIAS,
  IOTER_QA_MINIO_BUCKET: process.env.IOTER_QA_MINIO_BUCKET ?? 'ioter-taller-qa',
  PATH: process.env.PATH,
};

function definedEnv(env) {
  // spawn exige valores string: descartar entradas undefined.
  return Object.fromEntries(Object.entries(env).filter(([, v]) => typeof v === 'string'));
}

function roleEnv(extra = {}) {
  return definedEnv({
    IOTER_QA_BASE_URL: BASE,
    IOTER_QA_IDENTITY: IDENTITY,
    IOTER_QA_WRITE_ENABLED: 'true',
    IOTER_QA_ROLE_ADMIN_EMAIL: ADMIN_EMAIL,
    IOTER_QA_ROLE_ADMIN_PASSWORD: ADMIN_PASSWORD,
    IOTER_QA_ROLE_FINANCE_EMAIL: FINANCE_EMAIL,
    IOTER_QA_ROLE_FINANCE_PASSWORD: FINANCE_PASSWORD,
    IOTER_QA_ROLE_SUPERVISOR_EMAIL: SUPERVISOR_EMAIL,
    IOTER_QA_ROLE_SUPERVISOR_PASSWORD: SUPERVISOR_PASSWORD,
    IOTER_QA_ROLE_VIEWER_EMAIL: VIEWER_EMAIL,
    IOTER_QA_ROLE_VIEWER_PASSWORD: VIEWER_PASSWORD,
    ...QA_DB,
    ...extra,
  });
}

function readOnlyEnv(extra = {}) {
  return roleEnv({ IOTER_QA_WRITE_ENABLED: 'false', ...extra });
}

function startClient(env) {
  const transport = new StdioClientTransport({ command: 'node', args: [new URL('../dist/server.js', import.meta.url).pathname], env, stderr: 'pipe' });
  const client = new Client({ name: 'm03-qa-client', version: '0.1.0' });
  return { client, transport };
}

function parseText(result) {
  assert.ok(Array.isArray(result.content) && result.content.length > 0, 'respuesta sin contenido');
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

async function restMe(token) {
  return restGet('/auth/me', token);
}

/** Revoca en el backend QA las sesiones del usuario indicado (revocacion real). */
function revokeSessions(email) {
  const psql = process.env.IOTER_QA_PSQL ?? 'psql';
  const sql = (statement) => execFileSync(psql, [
    '-h', process.env.IOTER_QA_DB_HOST ?? '127.0.0.1',
    '-p', process.env.IOTER_QA_DB_PORT ?? '5434',
    '-U', process.env.IOTER_QA_DB_RUN_USER,
    '-d', process.env.IOTER_QA_DB_NAME ?? 'ioter_taller_qa',
    '-t', '-A', '-c', statement,
  ], {
    env: { ...process.env, PGPASSWORD: process.env.IOTER_QA_DB_RUN_PASSWORD },
    encoding: 'utf8',
  }).trim();
  sql(`update sessions set revoked_at=now() where revoked_at is null and user_id=(select id from users where email='${email}')`);
  const activas = sql(`select count(*) from sessions where revoked_at is null and user_id=(select id from users where email='${email}')`);
  assert.equal(activas, '0', 'quedan sesiones activas de ' + email);
}

const RUN_ID = `m03-${Date.now()}-${process.pid}`;
let customerId = null;
let projectId = null;

// ---------- Escenario primario ----------
await scenario('P1: crear cliente (ADMIN)', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const customer = parseText(await client.callTool({
    name: 'create_customer',
    arguments: { name: `Constructora QA ${RUN_ID}`, notes: `fixture ${RUN_ID}` },
  }));
  assert.match(customer.id, /^[0-9a-f-]{36}$/i);
  customerId = customer.id;
  await client.close();
});

await scenario('P2: crear proyecto QA con importes del escenario (ADMIN)', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const project = parseText(await client.callTool({
    name: 'create_project',
    arguments: {
      customerId, name: `Fabricacion QA ${RUN_ID}`,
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

await scenario('P3: consultar proyecto con los cuatro roles (MCP real)', async () => {
  for (const [role, email, password] of [
    ['ADMIN', ADMIN_EMAIL, ADMIN_PASSWORD],
    ['FINANCE', FINANCE_EMAIL, FINANCE_PASSWORD],
    ['SUPERVISOR', SUPERVISOR_EMAIL, SUPERVISOR_PASSWORD],
    ['VIEWER', VIEWER_EMAIL, VIEWER_PASSWORD],
  ]) {
    const { client, transport } = startClient(roleEnv());
    await client.connect(transport);
    const project = parseText(await client.callTool({ name: 'get_project', arguments: { projectId, role } }));
    assert.equal(project.id, projectId, `id distinto bajo ${role}`);
    assert.equal(project.status, 'DRAFT', `estado inesperado bajo ${role}`);
    await client.close();
  }
});

await scenario('P4: resumen financiero por rol (solo ADMIN y FINANCE autorizados)', async () => {
  for (const [role, expected, email, password] of [
    ['ADMIN', 200, ADMIN_EMAIL, ADMIN_PASSWORD],
    ['FINANCE', 200, FINANCE_EMAIL, FINANCE_PASSWORD],
    ['SUPERVISOR', 403, SUPERVISOR_EMAIL, SUPERVISOR_PASSWORD],
    ['VIEWER', 403, VIEWER_EMAIL, VIEWER_PASSWORD],
  ]) {
    const { client, transport } = startClient(roleEnv());
    await client.connect(transport);
    const result = await client.callTool({ name: 'get_financial_summary', arguments: { projectId, role } });
    if (expected === 200) {
      assert.notEqual(result.isError, true, `${role} debio autorizar resumen`);
      const summary = parseText(result);
      assert.equal(summary.saleAmount, '100000.00');
      assert.equal(summary.saleTax, '16000.00');
      assert.equal(summary.saleTotal, '116000.00');
    } else {
      assert.equal(result.isError, true, `${role} debio ser denegado`);
      const data = parseText(result);
      assert.equal(data.kind, 'forbidden', `${role}: ${JSON.stringify(data)}`);
    }
    await client.close();
  }
});

await scenario('P5: comparacion MCP vs REST directo con la misma identidad (por rol)', async () => {
  for (const [role, email, password] of [
    ['ADMIN', ADMIN_EMAIL, ADMIN_PASSWORD],
    ['FINANCE', FINANCE_EMAIL, FINANCE_PASSWORD],
    ['SUPERVISOR', SUPERVISOR_EMAIL, SUPERVISOR_PASSWORD],
    ['VIEWER', VIEWER_EMAIL, VIEWER_PASSWORD],
  ]) {
    const { client, transport } = startClient(roleEnv());
    await client.connect(transport);
    const project = parseText(await client.callTool({ name: 'get_project', arguments: { projectId, role } }));
    await client.close();
    const token = await restLogin(email, password);
    const me = await restMe(token);
    assert.equal(me.body.role, role, `rol efectivo REST de ${email} no es ${role}`);
    const rest = await restGet(`/projects/${projectId}`, token);
    assert.equal(rest.status, 200);
    assert.deepEqual(project, rest.body, `respuesta MCP != REST bajo ${role}`);
  }
});

await scenario('P6: filtracion financiera: VIEWER y SUPERVISOR sin importes (MCP)', async () => {
  for (const [role, email, password] of [
    ['VIEWER', VIEWER_EMAIL, VIEWER_PASSWORD],
    ['SUPERVISOR', SUPERVISOR_EMAIL, SUPERVISOR_PASSWORD],
  ]) {
    const { client, transport } = startClient(roleEnv());
    await client.connect(transport);
    const project = parseText(await client.callTool({ name: 'get_project', arguments: { projectId, role } }));
    const serialized = JSON.stringify(project);
    assert.ok(!serialized.includes('saleAmount'), `${role} ve saleAmount`);
    assert.ok(!serialized.includes('budgetAmount'), `${role} ve budgetAmount`);
    assert.equal(project.saleAmount, undefined);
    assert.equal(project.budgetAmount, undefined);
    await client.close();
  }
});

// ---------- Negativos ----------
await scenario('A: VIEWER intenta crear proyecto => denegado, sin mutacion', async () => {
  const { client, transport } = startClient(readOnlyEnv());
  await client.connect(transport);
  const names = (await client.listTools()).tools.map((t) => t.name);
  assert.ok(!names.includes('create_project'), 'mutacion visible con escritura off');
  await client.close();
  const rw = startClient(roleEnv());
  await rw.client.connect(rw.transport);
  const result = await rw.client.callTool({
    name: 'create_project',
    arguments: { customerId, name: 'no debe existir', saleAmount: '1.00', saleTax: '0.00', role: 'VIEWER' },
  });
  assert.equal(result.isError, true);
  const data = parseText(result);
  assert.equal(data.kind, 'forbidden', JSON.stringify(data));
  const token = await restLogin(VIEWER_EMAIL, VIEWER_PASSWORD);
  const rest = await restGet(`/projects?q=no debe existir`, token);
  assert.equal(rest.body.total ?? rest.body.items?.length ?? 0, 0, 'proyecto creado bajo VIEWER');
  await rw.client.close();
});

await scenario('B: SUPERVISOR solicita resumen financiero => denegado, sin campos financieros', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const result = await client.callTool({ name: 'get_financial_summary', arguments: { projectId, role: 'SUPERVISOR' } });
  assert.equal(result.isError, true);
  const data = parseText(result);
  assert.equal(data.kind, 'forbidden');
  assert.ok(!JSON.stringify(result).includes('saleAmount'), 'respuesta con campos financieros');
  await client.close();
});

await scenario('C: VIEWER solicita resumen financiero => denegado, sin fallback ADMIN', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const result = await client.callTool({ name: 'get_financial_summary', arguments: { projectId, role: 'VIEWER' } });
  assert.equal(result.isError, true);
  const data = parseText(result);
  assert.equal(data.kind, 'forbidden', JSON.stringify(data));
  await client.close();
});

await scenario('D: credenciales de FINANCE incorrectas => auth_failed; otras sesiones independientes', async () => {
  const bad = startClient(roleEnv({ IOTER_QA_ROLE_FINANCE_PASSWORD: 'definitivamente-incorrecta' }));
  await bad.client.connect(bad.transport);
  const r1 = await bad.client.callTool({ name: 'get_project', arguments: { projectId, role: 'FINANCE' } });
  assert.equal(r1.isError, true);
  assert.equal(parseText(r1).kind, 'auth_failed');
  // La sesion ADMIN del mismo proceso sigue operativa.
  const ok = await bad.client.callTool({ name: 'get_project', arguments: { projectId, role: 'ADMIN' } });
  assert.notEqual(ok.isError, true);
  // Y un proceso nuevo con credenciales correctas de FINANCE tambien.
  const good = startClient(roleEnv());
  await good.client.connect(good.transport);
  const r2 = await good.client.callTool({ name: 'get_project', arguments: { projectId, role: 'FINANCE' } });
  assert.notEqual(r2.isError, true);
  await bad.client.close();
  await good.client.close();
});

await scenario('E: cuenta configurada como FINANCE pero /auth/me devuelve otro rol => identity_mismatch', async () => {
  // Se configura la cuenta ADMIN (rol efectivo ADMIN) como identidad FINANCE.
  const { client, transport } = startClient(roleEnv({
    IOTER_QA_ROLE_FINANCE_EMAIL: ADMIN_EMAIL,
    IOTER_QA_ROLE_FINANCE_PASSWORD: ADMIN_PASSWORD,
  }));
  await client.connect(transport);
  const result = await client.callTool({ name: 'get_project', arguments: { projectId, role: 'FINANCE' } });
  assert.equal(result.isError, true);
  const data = parseText(result);
  assert.equal(data.kind, 'identity_mismatch', JSON.stringify(data));
  await client.close();
});

await scenario('F: rol inexistente => rechazo de schema MCP, sin solicitud REST', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const result = await client.callTool({ name: 'get_project', arguments: { projectId, role: 'OWNER' } });
  assert.equal(result.isError, true, 'rol inexistente aceptado');
  await client.close();
});

await scenario('G: sesion revocada => reautenticacion de esa sesion; sin reutilizar token', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  // Sesion SUPERVISOR establecida por el cliente MCP.
  const p1 = await client.callTool({ name: 'get_project', arguments: { projectId, role: 'SUPERVISOR' } });
  assert.notEqual(p1.isError, true, JSON.stringify(p1));
  // Revocar en el backend QA todas las sesiones del usuario SUPERVISOR
  // (mismo efecto que logout/change-password del backend: session revocada).
  revokeSessions(SUPERVISOR_EMAIL);
  // La sesion MCP revocada debe reautenticarse (no reutilizar el token revocado).
  const p2 = await client.callTool({ name: 'get_project', arguments: { projectId, role: 'SUPERVISOR' } });
  assert.notEqual(p2.isError, true, 'sesion no se reautentico tras revocacion: ' + JSON.stringify(p2));
  // Sin elevacion: el rol efectivo sigue siendo SUPERVISOR (sin importes).
  assert.equal(p2.content[0].text.includes('saleAmount'), false);
  // Sesion ADMIN del mismo proceso, independiente, permanece operativa.
  const p3 = await client.callTool({ name: 'get_project', arguments: { projectId, role: 'ADMIN' } });
  assert.notEqual(p3.isError, true);
  await client.close();
});

await scenario('H: escritura deshabilitada => ningun rol ejecuta mutaciones', async () => {
  const { client, transport } = startClient(readOnlyEnv());
  await client.connect(transport);
  const names = (await client.listTools()).tools.map((t) => t.name);
  for (const tool of ['create_customer', 'create_project']) {
    assert.ok(!names.includes(tool), `mutacion ${tool} visible con escritura off`);
  }
  await client.close();
});

await scenario('I: Write Guard fallido (DB runtime incorrecta) => escritura bloqueada', async () => {
  const { client, transport } = startClient(roleEnv({
    IOTER_QA_DB_RUN_USER: 'ioter_qa_runtime',
    IOTER_QA_DB_RUN_PASSWORD: 'contrasena-runtime-incorrecta',
  }));
  await client.connect(transport);
  const names = (await client.listTools()).tools.map((t) => t.name);
  assert.ok(!names.includes('create_project'), 'mutacion visible con Write Guard fallido');
  await client.close();
});

await scenario('J: solicitudes simultaneas con roles distintos => cada una conserva su identidad', async () => {
  const roles = [
    ['ADMIN', ADMIN_EMAIL, ADMIN_PASSWORD],
    ['FINANCE', FINANCE_EMAIL, FINANCE_PASSWORD],
    ['SUPERVISOR', SUPERVISOR_EMAIL, SUPERVISOR_PASSWORD],
    ['VIEWER', VIEWER_EMAIL, VIEWER_PASSWORD],
  ];
  const clients = [];
  try {
    for (const [role] of roles) {
      const c = startClient(roleEnv());
      await c.client.connect(c.transport);
      clients.push({ role, ...c });
    }
    // 8 llamadas intercaladas (2 rondas x 4 roles) en paralelo.
    for (let round = 0; round < 2; round++) {
      const settled = await Promise.allSettled(
        clients.map(async ({ role, client }) => {
          const project = parseText(await client.callTool({ name: 'get_project', arguments: { projectId, role } }));
          assert.equal(project.id, projectId, `id distinto bajo ${role}`);
          return { role, project };
        }),
      );
      for (const s of settled) {
        assert.equal(s.status, 'fulfilled', String(s.reason));
      }
      // Cada respuesta MCP debe ser identica a la de REST con la misma identidad.
      for (const { role, project } of settled.map((s) => s.value)) {
        const credentials = roles.find(([r]) => r === role);
        const token = await restLogin(credentials[1], credentials[2]);
        const rest = await restGet(`/projects/${projectId}`, token);
        assert.equal(rest.status, 200);
        assert.deepEqual(project, rest.body, `respuesta MCP != REST bajo ${role}`);
      }
      // Sin importes para SUPERVISOR ni VIEWER, en cada ronda.
      for (const { role, project } of settled.map((s) => s.value)) {
        if (role === 'SUPERVISOR' || role === 'VIEWER') {
          assert.equal(project.saleAmount, undefined, `${role} recibio saleAmount`);
          assert.equal(project.budgetAmount, undefined, `${role} recibio budgetAmount`);
        }
      }
    }
  } finally {
    for (const c of clients) await c.client.close();
  }
});

const failed = results.filter((r) => !r.pass);
console.log(`\n== RESUMEN M03: ${results.length - failed.length}/${results.length} escenarios PASS ==`);
if (failed.length > 0) {
  for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
  process.exit(1);
}
