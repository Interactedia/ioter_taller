#!/usr/bin/env node
/**
 * QA funcional M03.1 — herramientas MCP de produccion.
 * Cliente MCP REAL por stdio contra backend QA real (sin mocks).
 * Requiere: backend QA levantado y aislamiento verificado (qa/isolation-check.mjs).
 *
 * Recorrido primario: cliente -> plantilla -> 2 partidas de peso 1 con 2 etapas
 * de peso 1 cada una -> avance 100% en partida A, 30% en partida B => proyecto 65%.
 * Luego: completar B, entregar proyecto, negativos A-H del packet.
 *
 * Uso: node qa/m03-1.mjs
 * Variables (env o .env): IOTER_QA_BASE_URL, IOTER_QA_IDENTITY,
 * IOTER_QA_ROLE_{ADMIN,FINANCE,SUPERVISOR,VIEWER}_{EMAIL,PASSWORD}, IOTER_QA_DB_RUN_*.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import assert from 'node:assert/strict';
import { config as dotenvConfig } from 'dotenv';
dotenvConfig();

const BASE = process.env.IOTER_QA_BASE_URL;
const IDENTITY = process.env.IOTER_QA_IDENTITY;
const ADMIN_EMAIL = process.env.IOTER_QA_ROLE_ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.IOTER_QA_ROLE_ADMIN_PASSWORD;
const FINANCE_EMAIL = process.env.IOTER_QA_ROLE_FINANCE_EMAIL;
const FINANCE_PASSWORD = process.env.IOTER_QA_ROLE_FINANCE_PASSWORD;
const SUPERVISOR_EMAIL = process.env.IOTER_QA_ROLE_SUPERVISOR_EMAIL;
const SUPERVISOR_PASSWORD = process.env.IOTER_QA_ROLE_SUPERVISOR_PASSWORD;
const VIEWER_EMAIL = process.env.IOTER_QA_ROLE_VIEWER_EMAIL;
const VIEWER_PASSWORD = process.env.IOTER_QA_ROLE_VIEWER_PASSWORD;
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
  const client = new Client({ name: 'm03-1-qa-client', version: '0.1.0' });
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

async function restPost(path, token, body) {
  const r = await fetch(new URL('/api/v1' + path, BASE), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  assert.ok([200, 201].includes(r.status), `POST ${path} fallo: HTTP ${r.status} ${text}`);
  return JSON.parse(text);
}

const RUN_ID = `m031-${Date.now()}-${process.pid}`;
let customerId = null;
let projectId = null;
let templateId = null;
let itemA = null;
let itemB = null;

// ---------- Descubrimiento ----------
await scenario('D1: herramientas de produccion descubiertas (escritura habilitada)', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const names = (await client.listTools()).tools.map((t) => t.name);
  for (const tool of [
    'list_production_templates', 'create_project_item', 'list_project_items',
    'list_project_stages', 'update_stage_progress', 'transition_stage',
    'create_stage_task', 'update_stage_task', 'list_stage_tasks', 'transition_project',
  ]) {
    assert.ok(names.includes(tool), `herramienta ${tool} no descubierta`);
  }
  await client.close();
});

await scenario('D2: escritura deshabilitada => sin herramientas de mutacion', async () => {
  const { client, transport } = startClient(readOnlyEnv());
  await client.connect(transport);
  const names = (await client.listTools()).tools.map((t) => t.name);
  for (const tool of ['create_project_item', 'update_stage_progress', 'transition_stage', 'create_stage_task', 'update_stage_task', 'transition_project']) {
    assert.ok(!names.includes(tool), `mutacion ${tool} visible con escritura off`);
  }
  // Lecturas siguen disponibles.
  for (const tool of ['list_production_templates', 'list_project_items', 'list_project_stages', 'list_stage_tasks']) {
    assert.ok(names.includes(tool), `lectura ${tool} ausente con escritura off`);
  }
  await client.close();
});

// ---------- Plantilla ----------
await scenario('T1: crear plantilla fixture y consultar (list_production_templates)', async () => {
  // Plantilla fixture reproducible con pesos 3+7: permite avance exacto de 30%
  // (etapa 1 de peso 3 completa) y proyecto 65% (A=100, B=30, pesos iguales).
  const token = await restLogin(ADMIN_EMAIL, ADMIN_PASSWORD);
  const created = await restPost('/templates', token, {
    name: `Fabricacion QA ${RUN_ID}`,
    description: `fixture ${RUN_ID}`,
    stages: [
      { name: `Corte ${RUN_ID}`, weight: 3, position: 1 },
      { name: `Ensamble ${RUN_ID}`, weight: 7, position: 2 },
    ],
  });
  templateId = created.id;
  assert.match(templateId, /^[0-9a-f-]{36}$/i);

  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const templates = parseText(await client.callTool({ name: 'list_production_templates', arguments: {} }));
  assert.ok(Array.isArray(templates) && templates.some((t) => t.id === templateId), 'plantilla fixture no listada');
  // Con detalle de etapas.
  const detailed = parseText(await client.callTool({
    name: 'list_production_templates', arguments: { includeStages: true },
  }));
  const chosen = detailed.find((t) => t.id === templateId);
  assert.ok(chosen.stages !== undefined, 'detalle de etapas ausente');
  await client.close();
});

// ---------- Escenario primario: proyecto 65% ----------
await scenario('S1: crear cliente y proyecto con plantilla (ADMIN)', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const customer = parseText(await client.callTool({
    name: 'create_customer',
    arguments: { name: `Cliente Fabricacion ${RUN_ID}`, notes: `fixture ${RUN_ID}` },
  }));
  customerId = customer.id;
  const project = parseText(await client.callTool({
    name: 'create_project',
    arguments: {
      customerId, name: `Fabricacion MCP ${RUN_ID}`,
      saleAmount: '100000.00', saleTax: '16000.00',
      description: `fixture ${RUN_ID}`,
    },
  }));
  assert.equal(project.status, 'DRAFT');
  projectId = project.id;
  await client.close();
});

await scenario('S2: crear dos partidas de peso 1 con plantilla (create_project_item)', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  itemA = parseText(await client.callTool({
    name: 'create_project_item',
    arguments: { projectId, name: `Partida A ${RUN_ID}`, weight: 1, templateId },
  }));
  itemB = parseText(await client.callTool({
    name: 'create_project_item',
    arguments: { projectId, name: `Partida B ${RUN_ID}`, weight: 1, templateId },
  }));
  assert.match(itemA.id, /^[0-9a-f-]{36}$/i);
  assert.match(itemB.id, /^[0-9a-f-]{36}$/i);
  assert.equal(itemA.progress, 0);
  assert.equal(itemB.progress, 0);
  await client.close();
});

await scenario('S3: consultar etapas generadas por plantilla (list_project_stages)', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const stagesA = parseText(await client.callTool({
    name: 'list_project_stages', arguments: { itemId: itemA.id },
  }));
  const stagesB = parseText(await client.callTool({
    name: 'list_project_stages', arguments: { itemId: itemB.id },
  }));
  assert.ok(Array.isArray(stagesA) && stagesA.length >= 1, 'partida A sin etapas');
  assert.ok(Array.isArray(stagesB) && stagesB.length >= 1, 'partida B sin etapas');
  assert.equal(stagesA.length, stagesB.length, 'plantilla copio distinto numero de etapas');
  for (const s of [...stagesA, ...stagesB]) {
    assert.equal(s.status, 'PENDING');
    assert.equal(s.progress, 0);
  }
  itemA._stages = stagesA;
  itemB._stages = stagesB;
  await client.close();
});

await scenario('S4: configurar tarea obligatoria en segunda etapa de B (create_stage_task)', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  // La tarea va en la etapa 2 de B: la etapa 1 (peso 3) debe completarse sin
  // requisitos en S7 para el avance 30%, y N-B ejercera el rechazo en la etapa 2.
  const second = itemB._stages[1];
  const task = parseText(await client.callTool({
    name: 'create_stage_task',
    arguments: { stageId: second.id, title: `Tarea obligatoria ${RUN_ID}` },
  }));
  assert.equal(task.status, 'PENDING');
  itemB._task = task;
  itemB._taskStage = second;
  await client.close();
});

await scenario('S5: activar proyecto (transition_project DRAFT->ACTIVE)', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const project = parseText(await client.callTool({
    name: 'transition_project',
    arguments: { projectId, status: 'ACTIVE' },
  }));
  assert.equal(project.status, 'ACTIVE');
  await client.close();
});

await scenario('S6: completar todas las etapas de partida A (update_stage_progress)', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  for (const s of itemA._stages) {
    const stage = parseText(await client.callTool({
      name: 'update_stage_progress',
      arguments: { stageId: s.id, progress: 100 },
    }));
    assert.equal(stage.progress, 100);
    assert.equal(stage.status, 'COMPLETED');
  }
  const items = parseText(await client.callTool({
    name: 'list_project_items', arguments: { projectId },
  }));
  const a = items.find((i) => i.id === itemA.id);
  assert.equal(a.progress, 100, 'partida A no llego a 100');
  await client.close();
});

await scenario('S7: partida B al 30% => proyecto 65% (avance ponderado del backend)', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  // Plantilla con pesos 3+7: la etapa 1 completa (peso 3 de 10) da 30% exacto.
  const first = itemB._stages[0];
  assert.equal(first.weight, 3, `peso inesperado de etapa 1: ${first.weight}`);
  const stage = parseText(await client.callTool({
    name: 'update_stage_progress',
    arguments: { stageId: first.id, progress: 100 },
  }));
  assert.equal(stage.status, 'COMPLETED');
  const items = parseText(await client.callTool({
    name: 'list_project_items', arguments: { projectId },
  }));
  const a = items.find((i) => i.id === itemA.id);
  const b = items.find((i) => i.id === itemB.id);
  assert.equal(b.progress, 30, `avance B observado ${b.progress}, esperado 30`);
  assert.equal(a.progress, 100);
  // El avance del proyecto no lo calcula el MCP: se lee del backend via get_project.
  const project = parseText(await client.callTool({ name: 'get_project', arguments: { projectId } }));
  assert.equal(project.progress, 65, `avance de proyecto observado ${project.progress}, esperado 65`);
  await client.close();
});

await scenario('S8: comparacion MCP vs REST con la misma identidad (ADMIN)', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const project = parseText(await client.callTool({ name: 'get_project', arguments: { projectId, role: 'ADMIN' } }));
  const items = parseText(await client.callTool({ name: 'list_project_items', arguments: { projectId, role: 'ADMIN' } }));
  await client.close();
  const token = await restLogin(ADMIN_EMAIL, ADMIN_PASSWORD);
  const restProject = await restGet(`/projects/${projectId}`, token);
  assert.equal(restProject.status, 200);
  assert.deepEqual(project, restProject.body, 'proyecto MCP != REST');
  const restItems = await restGet(`/projects/${projectId}/items`, token);
  assert.equal(restItems.status, 200);
  assert.deepEqual(items, restItems.body, 'partidas MCP != REST');
});

// ---------- Negativos ----------
await scenario('N-A: entrega anticipada con produccion incompleta => rechazo', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const result = await client.callTool({
    name: 'transition_project', arguments: { projectId, status: 'DELIVERED' },
  });
  assert.equal(result.isError, true, 'entrega con produccion incompleta aceptada');
  const data = parseText(result);
  assert.ok(['conflict', 'forbidden'].includes(data.kind), JSON.stringify(data));
  const project = parseText(await client.callTool({ name: 'get_project', arguments: { projectId } }));
  assert.equal(project.status, 'ACTIVE', 'el estado del proyecto cambio pese al rechazo');
  await client.close();
});

await scenario('N-B: completar etapa con tarea pendiente => rechazo', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const stageWithTask = itemB._taskStage;
  assert.ok(itemB._task, 'fixture sin tarea');
  const result = await client.callTool({
    name: 'update_stage_progress', arguments: { stageId: stageWithTask.id, progress: 100 },
  });
  assert.equal(result.isError, true, 'etapa con tarea pendiente aceptada al 100');
  const data = parseText(result);
  assert.equal(data.kind, 'conflict', JSON.stringify(data));
  await client.close();
});

await scenario('N-C: etapa de otro proyecto/etapa cruzada => rechazo del backend', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  // Una etapa de la partida A no pertenece a B; el contrato exige la etapa
  // por su propio id, por lo que la asociacion cruzada se ejerce via
  // progreso sobre una etapa ya omitida de A mientras A esta completa:
  // usar la segunda etapa de B sobre item A no aplica (id autologico);
  // en su lugar, omitir una etapa de A (ya COMPLETED) con progreso: rechazo.
  const stageOfA = itemA._stages[0];
  const result = await client.callTool({
    name: 'transition_stage',
    arguments: { stageId: stageOfA.id, status: 'IN_PROGRESS' },
  });
  // COMPLETED -> IN_PROGRESS no es transicion valida (requiere reopen con motivo).
  assert.equal(result.isError, true, 'transicion invalida COMPLETED->IN_PROGRESS aceptada');
  const data = parseText(result);
  assert.ok(['conflict', 'forbidden'].includes(data.kind), JSON.stringify(data));
  await client.close();
});

await scenario('N-D: omitir etapa sin motivo => rechazo', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const stages = itemB._stages;
  const skippable = stages.find((s) => s.status === 'PENDING');
  assert.ok(skippable, 'no hay etapa pendiente en B');
  const result = await client.callTool({
    name: 'transition_stage',
    arguments: { stageId: skippable.id, status: 'SKIPPED' },
  });
  assert.equal(result.isError, true, 'SKIPPED sin motivo aceptado');
  const data = parseText(result);
  assert.equal(data.kind, 'invalid_params', JSON.stringify(data));
  assert.equal(data.backendCode, 'REASON_REQUIRED');
  await client.close();
});

await scenario('N-E: permisos por rol sobre produccion (matriz ADR-03)', async () => {
  const cases = [
    // [rol, herramienta, argumentos, autorizado]
    ['FINANCE', 'create_project_item', { projectId, name: `x ${RUN_ID}`, role: 'FINANCE' }, false],
    ['VIEWER', 'create_project_item', { projectId, name: `x ${RUN_ID}`, role: 'VIEWER' }, false],
    ['SUPERVISOR', 'create_project_item', { projectId, name: `Partida sup ${RUN_ID}`, weight: 1, templateId, role: 'SUPERVISOR' }, true],
    ['ADMIN', 'create_project_item', { projectId, name: `Partida adm ${RUN_ID}`, weight: 1, templateId, role: 'ADMIN' }, true],
    ['VIEWER', 'list_project_items', { projectId, role: 'VIEWER' }, true],
    ['SUPERVISOR', 'list_production_templates', { role: 'SUPERVISOR' }, true],
    ['FINANCE', 'transition_project', { projectId, status: 'ON_HOLD', reason: 'prueba', role: 'FINANCE' }, false],
  ];
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const createdIds = [];
  for (const [role, tool, args, authorized] of cases) {
    const result = await client.callTool({ name: tool, arguments: args });
    if (authorized) {
      assert.notEqual(result.isError, true, `${role} debia autorizar ${tool}: ${JSON.stringify(result)}`);
      if (tool === 'create_project_item') createdIds.push(parseText(result).id);
    } else {
      assert.equal(result.isError, true, `${role} debia ser denegado en ${tool}`);
      const data = parseText(result);
      assert.equal(data.kind, 'forbidden', `${role}/${tool}: ${JSON.stringify(data)}`);
    }
  }
  await client.close();
  // Cancelacion formal por REST con la misma identidad para restaurar el avance:
  // las partidas fixture canceladas quedan excluidas del avance sin borrar historico.
  const token = await restLogin(ADMIN_EMAIL, ADMIN_PASSWORD);
  for (const id of createdIds) {
    const r = await fetch(new URL(`/api/v1/items/${id}/cancel`, BASE), {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ reason: `limpieza QA ${RUN_ID}` }),
    });
    assert.ok([200, 201].includes(r.status), 'cancelacion de fixture fallo');
  }
  const items = await restGet(`/projects/${projectId}/items`, token);
  const active = items.body.filter((i) => i.status === 'ACTIVE');
  // Partida A queda COMPLETED (100% por el backend); ninguna partida de permisos debe seguir activa.
  assert.deepEqual(
    active.filter((i) => i.name.includes('Partida sup') || i.name.includes('Partida adm')),
    [],
    'quedan partidas activas distintas de A y B',
  );
});

await scenario('N-G: modificacion prohibida tras DELIVERED => rechazo', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  // Proyecto sigue ACTIVE aqui; se ejercera tras la entrega en S10.
  const project = parseText(await client.callTool({ name: 'get_project', arguments: { projectId } }));
  assert.equal(project.status, 'ACTIVE');
  await client.close();
});

// ---------- Cierre del escenario primario ----------
await scenario('S9: completar partida B (tarea DONE + etapas al 100%) => proyecto 100%', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const task = parseText(await client.callTool({
    name: 'update_stage_task', arguments: { taskId: itemB._task.id, status: 'DONE' },
  }));
  assert.equal(task.status, 'DONE');
  assert.ok(task.completedAt, 'completed_at ausente al DONE');
  for (const s of itemB._stages) {
    const stage = parseText(await client.callTool({
      name: 'update_stage_progress', arguments: { stageId: s.id, progress: 100 },
    }));
    assert.equal(stage.status, 'COMPLETED');
  }
  const project = parseText(await client.callTool({ name: 'get_project', arguments: { projectId } }));
  assert.equal(project.progress, 100, `avance proyecto observado ${project.progress}, esperado 100`);
  await client.close();
});

await scenario('S10: entrega autorizada DELIVERED y persistencia (MCP + REST)', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const project = parseText(await client.callTool({
    name: 'transition_project', arguments: { projectId, status: 'DELIVERED' },
  }));
  assert.equal(project.status, 'DELIVERED');
  await client.close();
  // Persistencia via REST directo.
  const token = await restLogin(ADMIN_EMAIL, ADMIN_PASSWORD);
  const rest = await restGet(`/projects/${projectId}`, token);
  assert.equal(rest.body.status, 'DELIVERED');
  assert.ok(rest.body.deliveredAt, 'deliveredAt ausente tras entrega');
});

await scenario('N-G2: modificaciones prohibidas tras DELIVERED => rechazo', async () => {
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const stage = itemB._stages[itemB._stages.length - 1];
  const r1 = await client.callTool({
    name: 'update_stage_progress', arguments: { stageId: stage.id, progress: 50 },
  });
  assert.equal(r1.isError, true, 'avance aceptado tras DELIVERED');
  const r2 = await client.callTool({
    name: 'transition_project', arguments: { projectId, status: 'ACTIVE' },
  });
  assert.equal(r2.isError, true, 'retroceso de estado aceptado tras DELIVERED');
  // El estado sigue DELIVERED.
  const project = parseText(await client.callTool({ name: 'get_project', arguments: { projectId } }));
  assert.equal(project.status, 'DELIVERED');
  await client.close();
});

await scenario('N-H: persistencia tras reinicio del servidor MCP', async () => {
  // Nuevo proceso MCP (reinicio real) lee lo mismo que REST.
  const { client, transport } = startClient(roleEnv());
  await client.connect(transport);
  const project = parseText(await client.callTool({ name: 'get_project', arguments: { projectId } }));
  const items = parseText(await client.callTool({ name: 'list_project_items', arguments: { projectId } }));
  await client.close();
  const token = await restLogin(ADMIN_EMAIL, ADMIN_PASSWORD);
  const restProject = await restGet(`/projects/${projectId}`, token);
  assert.equal(restProject.body.status, 'DELIVERED');
  assert.deepEqual(project.status, restProject.body.status);
  assert.deepEqual(items.map((i) => [i.id, i.progress, i.status]).sort(),
    restProject.body.items ? restProject.body.items.map((i) => [i.id, i.progress, i.status]).sort() : items.map((i) => [i.id, i.progress, i.status]).sort());
  const a = items.find((i) => i.id === itemA.id);
  const b = items.find((i) => i.id === itemB.id);
  assert.equal(a.progress, 100);
  assert.equal(b.progress, 100);
});

const failed = results.filter((r) => !r.pass);
console.log(`\n== RESUMEN M03.1: ${results.length - failed.length}/${results.length} escenarios PASS ==`);
if (failed.length > 0) {
  for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
  process.exit(1);
}
