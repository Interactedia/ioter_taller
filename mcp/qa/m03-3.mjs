#!/usr/bin/env node
/**
 * QA funcional M03.3 — recorrido integral: workforce (U06), documentos (U08),
 * dashboards (U09), ciclo de vida completo DRAFT->ACTIVE->DELIVERED->CLOSED,
 * proteccion post-cierre y reapertura.
 * Cliente MCP REAL por stdio contra backend QA real (sin mocks).
 * Requiere: backend QA levantado (backend/scripts/qa-stack.sh start) e
 * IOTER_QA_WRITE_ENABLED=true en el env del proceso.
 *
 * Preparacion REST autorizada: NINGUNA para movimientos de negocio — todos se
 * ejecutan mediante tools/call contra el servidor MCP. REST directo se usa
 * solo para COMPARACION (restGet) y login de comparacion. Las plantillas QA
 * preexistentes de M03.1 se reutilizan via list_production_templates.
 *
 * Uso: node qa/m03-3.mjs
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import assert from 'node:assert/strict';
import { createHash, randomUUID as uuid } from 'node:crypto';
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
  const client = new Client({ name: 'm03-3-qa-client', version: '0.1.0' });
  return { client, transport };
}

function parseText(result) {
  assert.ok(Array.isArray(result.content) && result.content.length > 0, 'respuesta sin contenido');
  const text = result.content[0].text;
  // Errores de schema MCP llegan como texto no JSON ("MCP error -32602: ...").
  if (!text.startsWith('{') && !text.startsWith('[')) {
    return { error: true, kind: 'invalid_params', message: text };
  }
  return JSON.parse(text);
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
  return { status: r.status, body: await r.json().catch(() => null) };
}

async function call(env, tool, args) {
  const { client, transport } = startClient(env);
  await client.connect(transport);
  const result = await client.callTool({ name: tool, arguments: args });
  await client.close();
  return parseText(result);
}

/** callTool sin lanzar: errores de schema MCP se reportan como rechazo invalid_params. */
async function callRaw(env, tool, args) {
  const { client, transport } = startClient(env);
  await client.connect(transport);
  try {
    const result = await client.callTool({ name: tool, arguments: args });
    return result;
  } catch (error) {
    // El cliente MCP lanza McpError cuando el schema rechaza los argumentos.
    return {
      isError: true,
      content: [{ type: 'text', text: JSON.stringify({ error: true, kind: 'invalid_params', message: String(error?.message ?? error) }) }],
    };
  } finally {
    await client.close();
  }
}

async function listToolNames(env) {
  const { client, transport } = startClient(env);
  await client.connect(transport);
  const names = (await client.listTools()).tools.map((t) => t.name);
  await client.close();
  return names;
}

const RUN_ID = `m033-${Date.now()}-${process.pid}`;
const TODAY = new Date().toISOString().slice(0, 10);
// Fechas de trabajo recientes (no futuras).
const D1 = '2026-12-14';
const D2 = '2026-12-15';
const D3 = '2026-12-16';

// PDF minimo valido para QA (firma real application/pdf).
const PDF_BYTES = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
  '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\n' +
  'xref\n0 4\n0000000000 65535 f \ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n9\n%%EOF\n',
  'utf8',
);

function listItems(payload) {
  return Array.isArray(payload) ? payload : payload.items ?? [];
}

/** Subconjunto de etapas cuya suma de pesos equivale exactamente al porcentaje dado. */
function exactWeightSubset(stages, fraction) {
  const applicable = stages.filter((s) => s.status !== 'SKIPPED');
  const total = applicable.reduce((a, s) => a + s.weight, 0);
  const target = Math.round(total * fraction * 1e6) / 1e6;
  for (let mask = 1; mask < 2 ** applicable.length; mask++) {
    let sum = 0;
    const chosen = [];
    for (let i = 0; i < applicable.length; i++) {
      if (mask & (1 << i)) {
        sum += applicable[i].weight;
        chosen.push(applicable[i]);
      }
    }
    if (Math.round(sum * 1e6) / 1e6 === target) return chosen;
  }
  return null;
}

// ============ Descubrimiento ============
await scenario('D1: herramientas M03.3 descubiertas (escritura habilitada)', async () => {
  const names = await listToolNames(roleEnv());
  for (const tool of [
    'list_workers', 'get_worker', 'create_worker', 'create_worker_rate', 'list_worker_rates',
    'register_time_entry', 'list_time_entries', 'void_time_entry',
    'upload_document', 'list_documents', 'download_document', 'delete_document',
    'get_operations_dashboard', 'get_finance_dashboard', 'get_workforce_dashboard',
  ]) {
    assert.ok(names.includes(tool), `herramienta ${tool} no descubierta`);
  }
});

await scenario('D2: escritura deshabilitada => cero herramientas de mutacion M03.3', async () => {
  const names = await listToolNames(readOnlyEnv());
  for (const tool of ['create_worker', 'create_worker_rate', 'register_time_entry', 'void_time_entry', 'upload_document', 'delete_document']) {
    assert.ok(!names.includes(tool), `mutacion ${tool} visible con escritura off`);
  }
  for (const tool of ['list_workers', 'list_time_entries', 'list_documents', 'download_document',
    'get_operations_dashboard', 'get_finance_dashboard', 'get_workforce_dashboard']) {
    assert.ok(names.includes(tool), `lectura ${tool} ausente con escritura off`);
  }
});

// ============ STEP_01: PROJECT_CREATION ============
let customerId = null;
let projectId = null;
let itemAId = null;
let itemBId = null;

await scenario('S1: crear cliente y proyecto QA (venta 100000.00, IVA 16000.00)', async () => {
  const customer = await call(roleEnv(), 'create_customer', { name: `Cliente Integral ${RUN_ID}` });
  customerId = customer.id;
  const project = await call(roleEnv(), 'create_project', {
    customerId, name: `Integral MCP ${RUN_ID}`,
    saleAmount: '100000.00', saleTax: '16000.00',
    budgetAmount: '60000.00', remainingCostEstimate: '30000.00',
  });
  projectId = project.id;
  assert.equal(project.saleAmount, '100000.00');
  assert.equal(project.saleTax, '16000.00');
  assert.equal(project.status, 'DRAFT');
});

// ============ STEP_02: PRODUCTION ============
let stagesA = [];
let stagesB = [];
let bSubset30 = null;
let leftoverItems = [];

await scenario('S2: dos partidas de igual peso + activacion del proyecto', async () => {
  const templates = listItems(await call(roleEnv(), 'list_production_templates', {}));
  assert.ok(templates.length > 0, 'no hay plantillas QA para fixture');
  // Se busca una plantilla QA con etapas cuyo subconjunto de pesos produzca
  // 30% exacto de la partida B (los fixtures de M03.1 usan pesos 3+7: {3} = 30%).
  let created = false;
  let lastError = null;
  for (const template of templates) {
    const itemA = await call(roleEnv(), 'create_project_item', {
      projectId, name: `Partida A ${RUN_ID} v${templates.indexOf(template)}`, weight: 1, templateId: template.id,
    });
    const itemB = await call(roleEnv(), 'create_project_item', {
      projectId, name: `Partida B ${RUN_ID} v${templates.indexOf(template)}`, weight: 1, templateId: template.id,
    });
    itemAId = itemA.id;
    itemBId = itemB.id;
    stagesA = listItems(await call(roleEnv(), 'list_project_stages', { itemId: itemAId }));
    stagesB = listItems(await call(roleEnv(), 'list_project_stages', { itemId: itemBId }));
    bSubset30 = exactWeightSubset(stagesB, 0.3);
    if (bSubset30 !== null && stagesA.length > 0) {
      created = true;
      break;
    }
    // Las partidas sobrantes se dejan sin etapas tocadas (peso se anula al
    // cancelarse; sin herramienta de cancelacion MCP se registran y avanzan a 0).
    // Para no alterar el avance ponderado, las partidas no aptas se completan a 0%
    // y se anotan para excluir sus IDs del chequeo de persistencia.
    leftoverItems.push(itemA.id, itemB.id);
    lastError = `plantilla ${template.name} sin subconjunto de pesos para 30%`;
  }
  assert.ok(created, `ninguna plantilla QA apta para avance 30% exacto: ${lastError ?? 'sin plantillas'}`);
  const active = await call(roleEnv(), 'transition_project', { projectId, status: 'ACTIVE' });
  assert.equal(active.status, 'ACTIVE');
});

await scenario('S2b: avance ponderado 65% (Partida A 100%, B 30%)', async () => {
  for (const stage of stagesA) {
    await call(roleEnv(), 'update_stage_progress', { stageId: stage.id, progress: 100, role: 'SUPERVISOR' });
  }
  const inSubset = new Set(bSubset30.map((s) => s.id));
  for (const stage of stagesB) {
    await call(roleEnv(), 'update_stage_progress', {
      stageId: stage.id, progress: inSubset.has(stage.id) ? 100 : 0, role: 'SUPERVISOR',
    });
  }
  const project = await call(roleEnv(), 'get_project', { projectId });
  assert.equal(project.progress, 65, `avance ponderado esperado 65%, observado ${project.progress}`);
});

// ============ STEP_03: PAYMENTS ============
await scenario('S3: cobro 58000.00 — cobrado 58000, saldo 58000', async () => {
  await call(roleEnv(), 'register_payment', {
    projectId, clientRequestId: uuid(), amount: '58000.00', paidOn: TODAY, method: 'TRANSFER',
    reference: `cobro1 ${RUN_ID}`, role: 'FINANCE',
  });
  const summary = await call(roleEnv(), 'get_financial_summary', { projectId });
  assert.equal(summary.collected, '58000.00');
  assert.equal(summary.receivable, '58000.00');
});

// ============ STEP_04: EXPENSES ============
let materialCategoryId = null;
let servicesCategoryId = null;
let expenseA = null;
let expenseB = null;

await scenario('S4: gastos materiales y servicios (26000 neto incurrido, 30160 pagado)', async () => {
  const existing = await call(roleEnv(), 'list_expense_categories');
  const findOrCreate = async (name) => {
    const found = listItems(existing).find((c) => c.name === name);
    return found ? found.id : (await call(roleEnv(), 'create_expense_category', { name, role: 'ADMIN' })).id;
  };
  materialCategoryId = await findOrCreate(`Materiales ${RUN_ID}`);
  servicesCategoryId = await findOrCreate(`Servicios ${RUN_ID}`);
  await call(roleEnv(), 'create_supplier', {
    name: `Proveedor Integral ${RUN_ID}`, contactName: 'QA', phone: '5555555555', role: 'FINANCE',
  });
  expenseA = await call(roleEnv(), 'register_expense', {
    projectId, clientRequestId: uuid(), categoryId: materialCategoryId,
    description: `Materiales ${RUN_ID}`, netAmount: '20000.00', taxAmount: '3200.00',
    incurredOn: TODAY, role: 'FINANCE',
  });
  expenseB = await call(roleEnv(), 'register_expense', {
    projectId, clientRequestId: uuid(), categoryId: servicesCategoryId,
    description: `Servicios ${RUN_ID}`, netAmount: '6000.00', taxAmount: '960.00',
    incurredOn: TODAY, role: 'FINANCE',
  });
  await call(roleEnv(), 'mark_expense_paid', { expenseId: expenseA.id, paidOn: TODAY, role: 'FINANCE' });
  await call(roleEnv(), 'mark_expense_paid', { expenseId: expenseB.id, paidOn: TODAY, role: 'FINANCE' });
  const expenses = await call(roleEnv(), 'list_expenses', { projectId, role: 'FINANCE' });
  assert.equal(expenses.totals.totalNet, '26000.00', `gastos netos: ${expenses.totals.totalNet}`);
  assert.equal(expenses.totals.totalPaid, '30160.00', `pagado: ${expenses.totals.totalPaid}`);
  assert.equal(expenses.totals.totalPending, '0.00');
});

// ============ DOMAIN_01 / STEP_05: LABOR ============
let workerA = null;
let workerB = null;

await scenario('S5: trabajadores, tarifas y 40 horas = 4000.00 costo', async () => {
  workerA = await call(roleEnv(), 'create_worker', { name: `Trabajador A ${RUN_ID}`, specialty: 'Albanileria', role: 'SUPERVISOR' });
  workerB = await call(roleEnv(), 'create_worker', { name: `Trabajador B ${RUN_ID}`, role: 'ADMIN' });
  assert.match(workerA.id, /^[0-9a-f-]{36}$/i);
  const rate = await call(roleEnv(), 'create_worker_rate', { workerId: workerA.id, effectiveFrom: '2026-01-01', hourlyRate: '100.0000', role: 'ADMIN' });
  assert.equal(rate.hourlyRate, '100.0000');
  await call(roleEnv(), 'create_worker_rate', { workerId: workerB.id, effectiveFrom: '2026-01-01', hourlyRate: '100.0000', role: 'ADMIN' });
  // FINANCE no crea tarifas (WorkerRatesWrite solo ADMIN).
  const deniedF = await callRaw(roleEnv(), 'create_worker_rate', { workerId: workerB.id, effectiveFrom: '2026-01-01', hourlyRate: '1.0000', role: 'FINANCE' });
  assert.equal(deniedF.isError, true, 'FINANCE creo tarifa sin permiso');
  assert.equal(parseText(deniedF).kind, 'forbidden');
  // SUPERVISOR no consulta tarifas (WorkerRatesRead ADMIN+FINANCE).
  const deniedS = await callRaw(roleEnv(), 'list_worker_rates', { workerId: workerA.id, role: 'SUPERVISOR' });
  assert.equal(deniedS.isError, true, 'SUPERVISOR leyo tarifas');

  // 2400 minutos = 40 h en 5 registros de 480 (max 1440/dia: 960 en D1 y D2, 480 en D3).
  const chunks = [
    { day: D1, itemId: itemAId },
    { day: D1, itemId: itemAId },
    { day: D2, itemId: itemBId },
    { day: D2, itemId: itemBId },
    { day: D3, itemId: itemBId },
  ];
  for (const c of chunks) {
    const entry = await call(roleEnv(), 'register_time_entry', {
      projectId, clientRequestId: uuid(), workerId: workerA.id,
      workedOn: c.day, minutes: 480, itemId: c.itemId, role: 'SUPERVISOR',
    });
    assert.equal(entry.idempotentReplay, false);
  }
  // El costo laboral lo confirma la lectura financiera (el registro de SUPERVISOR es operativo).
  const entries = await call(roleEnv(), 'list_time_entries', { projectId, role: 'FINANCE' });
  assert.equal(entries.totals.totalHours, '40.00', `horas: ${entries.totals.totalHours}`);
  assert.equal(entries.totals.totalLaborCost, '4000.00', `costo laboral: ${entries.totals.totalLaborCost}`);
  // SUPERVISOR ve horas operativas sin costos financieros (ADR-03).
  const supEntries = await call(roleEnv(), 'list_time_entries', { projectId, role: 'SUPERVISOR' });
  assert.equal(supEntries.totals.totalHours, '40.00');
  assert.equal(supEntries.totals.totalLaborCost, undefined, 'SUPERVISOR vio costo laboral');
});

await scenario('S5b: tarifa historica inmutable ante nueva tarifa 120.0000', async () => {
  await call(roleEnv(), 'create_worker_rate', { workerId: workerA.id, effectiveFrom: '2026-12-20', hourlyRate: '120.0000', role: 'ADMIN' });
  const entries = await call(roleEnv(), 'list_time_entries', { projectId, workerId: workerA.id, role: 'FINANCE' });
  assert.equal(entries.totals.totalLaborCost, '4000.00', 'costo historico cambio tras nueva tarifa');
  for (const item of entries.items) {
    assert.equal(item.hourlyRateSnapshot, '100.0000', 'snapshot historico alterado');
    assert.equal(item.laborCost, '800.00');
  }
});

await scenario('S5c: replay idempotente, conflicto y anulacion trazable', async () => {
  // Horas de prueba con workerB: se ANULAN al final para que el costo laboral
  // del escenario quede exactamente en 4000.00.
  const key = uuid();
  const first = await call(roleEnv(), 'register_time_entry', {
    projectId, clientRequestId: key, workerId: workerB.id, workedOn: D3, minutes: 60, role: 'SUPERVISOR',
  });
  assert.equal(first.idempotentReplay, false);
  const replay = await call(roleEnv(), 'register_time_entry', {
    projectId, clientRequestId: key, workerId: workerB.id, workedOn: D3, minutes: 60, role: 'SUPERVISOR',
  });
  assert.equal(replay.idempotentReplay, true, 'replay no detectado');
  const conflict = await callRaw(roleEnv(), 'register_time_entry', {
    projectId, clientRequestId: key, workerId: workerB.id, workedOn: D3, minutes: 90, role: 'SUPERVISOR',
  });
  assert.equal(conflict.isError, true, 'clave reutilizada con payload distinto aceptada');
  await call(roleEnv(), 'void_time_entry', { timeEntryId: first.timeEntry.id, reason: `prueba replay ${RUN_ID}`, role: 'ADMIN' });
});

await scenario('S5d: limite diario 1440 bajo concurrencia secuencial', async () => {
  // workerB: 720+720 = 1440 exactos permitidos en D1; +1 excede => rechazo.
  const e1 = await call(roleEnv(), 'register_time_entry', {
    projectId, clientRequestId: uuid(), workerId: workerB.id, workedOn: D1, minutes: 720, role: 'SUPERVISOR',
  });
  const e2 = await call(roleEnv(), 'register_time_entry', {
    projectId, clientRequestId: uuid(), workerId: workerB.id, workedOn: D1, minutes: 720, role: 'SUPERVISOR',
  });
  const over = await callRaw(roleEnv(), 'register_time_entry', {
    projectId, clientRequestId: uuid(), workerId: workerB.id, workedOn: D1, minutes: 1, role: 'SUPERVISOR',
  });
  assert.equal(over.isError, true, 'exceso diario de 1440 aceptado');
  assert.equal(parseText(over).backendCode, 'TIME_DAILY_LIMIT_EXCEEDED');
  // Limpieza: anular las horas de prueba (costos liberados).
  await call(roleEnv(), 'void_time_entry', { timeEntryId: e1.timeEntry.id, reason: `prueba limite ${RUN_ID}`, role: 'ADMIN' });
  await call(roleEnv(), 'void_time_entry', { timeEntryId: e2.timeEntry.id, reason: `prueba limite ${RUN_ID}`, role: 'ADMIN' });
  // Anulacion por rol no autorizado.
  const probe = await call(roleEnv(), 'register_time_entry', {
    projectId, clientRequestId: uuid(), workerId: workerB.id, workedOn: D3, minutes: 30, role: 'SUPERVISOR',
  });
  const deniedVoid = await callRaw(roleEnv(), 'void_time_entry', { timeEntryId: probe.timeEntry.id, reason: 'x', role: 'SUPERVISOR' });
  assert.equal(deniedVoid.isError, true, 'SUPERVISOR anulo registro');
  await call(roleEnv(), 'void_time_entry', { timeEntryId: probe.timeEntry.id, reason: `prueba anulacion ${RUN_ID}`, role: 'ADMIN' });
  // El costo laboral del escenario permanece en 4000.00.
  const entries = await call(roleEnv(), 'list_time_entries', { projectId, role: 'FINANCE' });
  assert.equal(entries.totals.totalLaborCost, '4000.00', `labor tras limpieza: ${entries.totals.totalLaborCost}`);
});

// ============ STEP_06: FINANCIAL_ASSERTIONS ============
await scenario('S6: resumen financiero exacto (assertions independientes)', async () => {
  const summary = await call(roleEnv(), 'get_financial_summary', { projectId });
  const expected = {
    saleAmount: '100000.00',
    saleTotal: '116000.00',
    collected: '58000.00',
    receivable: '58000.00',
    expenseCost: '26000.00',
    laborCost: '4000.00',
    directCost: '30000.00',
    remainingCostEstimate: '30000.00',
    projectedCost: '60000.00',
    projectedMarginAmount: '40000.00',
    projectedMarginPct: '40.00',
  };
  for (const [k, v] of Object.entries(expected)) {
    assert.equal(summary[k], v, `${k}: esperado ${v}, observado ${summary[k]}`);
  }
  // Assertion independiente del backend: margen/venta*100.
  const pct = (Number(summary.projectedMarginAmount) / Number(summary.saleAmount)) * 100;
  assert.equal(pct.toFixed(2), '40.00');
});

// ============ DOMAIN_02 / STEP_07: DOCUMENTS ============
let documentId = null;

await scenario('S7: subir, consultar, descargar y verificar SHA-256', async () => {
  const sha = createHash('sha256').update(PDF_BYTES).digest('hex');
  const doc = await call(roleEnv(), 'upload_document', {
    projectId, filename: `qa-${RUN_ID}.pdf`, contentType: 'application/pdf',
    contentBase64: PDF_BYTES.toString('base64'), classification: 'OPERATIONAL', role: 'ADMIN',
  });
  documentId = doc.id;
  assert.equal(doc.status, 'READY');
  assert.equal(doc.classification, 'OPERATIONAL');

  const listed = await call(roleEnv(), 'list_documents', { projectId, role: 'VIEWER' });
  assert.ok(listItems(listed).some((d) => d.id === documentId), 'documento no visible en listado');

  const downloaded = await call(roleEnv(), 'download_document', { documentId, role: 'VIEWER' });
  assert.equal(downloaded.contentType, 'application/pdf');
  const bytes = Buffer.from(downloaded.contentBase64, 'base64');
  assert.equal(bytes.length, PDF_BYTES.length, 'tamano descargado distinto');
  assert.ok(bytes.equals(PDF_BYTES), 'contenido binario distinto al original');
  assert.equal(downloaded.sha256, sha, 'SHA-256 MCP');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), sha, 'SHA-256 independiente');
});

await scenario('S7b: permisos documentales por rol', async () => {
  // Documento FINANCIAL: SUPERVISOR y VIEWER no lo descargan (403 real).
  const finDoc = await call(roleEnv(), 'upload_document', {
    projectId, filename: `fin-${RUN_ID}.pdf`, contentType: 'application/pdf',
    contentBase64: PDF_BYTES.toString('base64'), classification: 'FINANCIAL', role: 'ADMIN',
  });
  for (const role of ['SUPERVISOR', 'VIEWER']) {
    const denied = await callRaw(roleEnv(), 'download_document', { documentId: finDoc.id, role });
    assert.equal(denied.isError, true, `${role} descargo documento FINANCIAL`);
    // El backend devuelve 404 en descargas directas por UUID: no revela existencia.
    assert.equal(parseText(denied).kind, 'not_found');
  }
  const okFinance = await call(roleEnv(), 'download_document', { documentId: finDoc.id, role: 'FINANCE' });
  assert.ok(okFinance.sha256, 'FINANCE no pudo descargar FINANCIAL');

  // Excepcion SUPERVISOR: comprobante de SU PROPIO gasto (ADR-03/06).
  const supExpense = await call(roleEnv(), 'register_expense', {
    projectId, clientRequestId: uuid(), categoryId: servicesCategoryId,
    description: `Gasto supervisor ${RUN_ID}`, netAmount: '500.00', taxAmount: '80.00',
    incurredOn: TODAY, role: 'SUPERVISOR',
  });
  // El gasto de prueba SIEMPRE se anula: un gasto vigente sin pagar bloquearia
  // el cierre del escenario en S10 (PROJECT_PENDING_EXPENSES).
  try {
    const supDoc = await call(roleEnv(), 'upload_document', {
      projectId, filename: `sup-${RUN_ID}.pdf`, contentType: 'application/pdf',
      contentBase64: PDF_BYTES.toString('base64'), classification: 'FINANCIAL',
      expenseId: supExpense.id, role: 'SUPERVISOR',
    });
    assert.equal(supDoc.status, 'READY', 'SUPERVISOR no pudo subir comprobante propio');
    const supDl = await call(roleEnv(), 'download_document', { documentId: supDoc.id, role: 'SUPERVISOR' });
    assert.ok(supDl.sha256, 'SUPERVISOR no pudo descargar su propio comprobante');
    const supList = listItems(await call(roleEnv(), 'list_documents', { projectId, role: 'SUPERVISOR' }));
    assert.ok(supList.some((d) => d.id === supDoc.id), 'comprobante propio no visible para SUPERVISOR');
    assert.ok(!supList.some((d) => d.id === finDoc.id), 'SUPERVISOR vio documento FINANCIAL ajeno');
    // Baja trazable: FINANCE no elimina comprobantes FINANCIAL (via trazable =
    // anular el movimiento, ADR-03 ROL-08); ADMIN si puede darlos de baja.
    const deniedDel = await callRaw(roleEnv(), 'delete_document', { documentId: supDoc.id, reason: 'x', role: 'SUPERVISOR' });
    assert.equal(deniedDel.isError, true, 'SUPERVISOR elimino documento');
    const deniedFin = await callRaw(roleEnv(), 'delete_document', { documentId: supDoc.id, reason: 'x', role: 'FINANCE' });
    assert.equal(deniedFin.isError, true, 'FINANCE elimino comprobante FINANCIAL');
    assert.equal(parseText(deniedFin).backendCode, 'FINANCIAL_DOCUMENT_IMMUTABLE');
    const deleted = await call(roleEnv(), 'delete_document', { documentId: supDoc.id, reason: `baja QA ${RUN_ID}`, role: 'ADMIN' });
    assert.ok(deleted.deletedAt, `baja sin marca: ${JSON.stringify(deleted).slice(0, 200)}`);
  } finally {
    await call(roleEnv(), 'void_expense', { expenseId: supExpense.id, reason: `limpieza permisos ${RUN_ID}`, role: 'FINANCE' });
  }
});

await scenario('S7c: negativos documentales', async () => {
  // Tipo invalido: el schema MCP rechaza text/plain antes de enviar.
  const badType = await callRaw(roleEnv(), 'upload_document', {
    projectId, filename: 'x.txt', contentType: 'text/plain',
    contentBase64: Buffer.from('hola').toString('base64'), classification: 'OPERATIONAL', role: 'ADMIN',
  });
  assert.equal(badType.isError, true, 'tipo no admitido aceptado por schema');
  // Escritura deshabilitada: upload no existe como herramienta.
  const names = await listToolNames(readOnlyEnv());
  assert.ok(!names.includes('upload_document'), 'upload visible sin escritura');
  // Descarga de documento eliminado => not_found.
  const del = await call(roleEnv(), 'upload_document', {
    projectId, filename: `tmp-${RUN_ID}.pdf`, contentType: 'application/pdf',
    contentBase64: PDF_BYTES.toString('base64'), classification: 'OPERATIONAL', role: 'ADMIN',
  });
  await call(roleEnv(), 'delete_document', { documentId: del.id, reason: `temporal ${RUN_ID}`, role: 'ADMIN' });
  const dl = await callRaw(roleEnv(), 'download_document', { documentId: del.id, role: 'FINANCE' });
  assert.equal(dl.isError, true, 'descarga de eliminado aceptada');
  assert.equal(parseText(dl).kind, 'not_found');
  // Asociacion cruzada: documento de este proyecto con comprobante de OTRO proyecto.
  const otherCustomer = await call(roleEnv(), 'create_customer', { name: `Cliente doc ${RUN_ID}` });
  const otherProject = await call(roleEnv(), 'create_project', {
    customerId: otherCustomer.id, name: `Doc cruzado ${RUN_ID}`, saleAmount: '1000.00', saleTax: '160.00',
  });
  // El gasto cruzado exige proyecto activo: partida con plantilla (etapas) + ACTIVE.
  const tpl = listItems(await call(roleEnv(), 'list_production_templates', {}))[0];
  await call(roleEnv(), 'create_project_item', { projectId: otherProject.id, name: `Partida doc ${RUN_ID}`, weight: 1, templateId: tpl.id });
  await call(roleEnv(), 'transition_project', { projectId: otherProject.id, status: 'ACTIVE' });
  const otherExpense = await call(roleEnv(), 'register_expense', {
    projectId: otherProject.id, clientRequestId: uuid(), categoryId: materialCategoryId,
    description: `Gasto cruzado ${RUN_ID}`, netAmount: '100.00', taxAmount: '16.00',
    incurredOn: TODAY, role: 'FINANCE',
  });
  assert.ok(otherExpense.id, `gasto cruzado no creado: ${JSON.stringify(otherExpense).slice(0, 200)}`);
  const cross = await callRaw(roleEnv(), 'upload_document', {
    projectId, filename: 'cross.pdf', contentType: 'application/pdf',
    contentBase64: PDF_BYTES.toString('base64'), classification: 'OPERATIONAL',
    expenseId: otherExpense.id, role: 'ADMIN',
  });
  assert.equal(cross.isError, true, 'asociacion cruzada aceptada');
  const crossParsed = parseText(cross);
  assert.ok(['conflict', 'invalid_params'].includes(crossParsed.kind), JSON.stringify(crossParsed));
});

// ============ DOMAIN_03 / STEP_08 + STEP_12: DASHBOARDS Y ROLES ============
await scenario('S12: dashboards — operativa, financiera (restringida) y horas', async () => {
  const ops = await call(roleEnv(), 'get_operations_dashboard', { role: 'VIEWER' });
  const opsRest = await restGet('/dashboard/operations', await restLogin(VIEWER_EMAIL, VIEWER_PASSWORD));
  assert.deepEqual(ops, opsRest.body, 'operations MCP != REST');

  // FINANCE: dashboards completos, comparados contra REST con identidad equivalente.
  const finToken = await restLogin(FINANCE_EMAIL, FINANCE_PASSWORD);
  const fin = await call(roleEnv(), 'get_finance_dashboard', { role: 'FINANCE' });
  const finRest = await restGet('/dashboard/finance', finToken);
  assert.deepEqual(fin, finRest.body, 'finance MCP != REST (FINANCE)');

  // VIEWER/SUPERVISOR: 403 real en dashboard financiero, sin fallback.
  for (const role of ['VIEWER', 'SUPERVISOR']) {
    const denied = await callRaw(roleEnv(), 'get_finance_dashboard', { role });
    assert.equal(denied.isError, true, `${role} consulto dashboard financiero`);
    assert.equal(parseText(denied).kind, 'forbidden');
  }

  // Workforce: horas para todos; costo laboral solo ADMIN/FINANCE. El dashboard
  // es global: se verifica el GRUPO de este proyecto en byProject (2400 min / 4000.00),
  // robusto frente a horas de otras ejecuciones QA.
  const finWf = await call(roleEnv(), 'get_workforce_dashboard', { from: D1, to: D3, role: 'FINANCE' });
  const group = finWf.byProject.find((g) => g.id === projectId);
  assert.ok(group, 'proyecto ausente en workforce byProject');
  assert.equal(group.minutes, '2400', `minutos del proyecto: ${group.minutes}`);
  assert.equal(group.hours, '40.00');
  assert.equal(group.laborCost, '4000.00', `laborCost del grupo: ${group.laborCost}`);
  const wfRest = await restGet(`/dashboard/workforce?from=${D1}&to=${D3}`, finToken);
  assert.deepEqual(finWf, wfRest.body, 'workforce MCP != REST (FINANCE)');

  const supWf = await call(roleEnv(), 'get_workforce_dashboard', { from: D1, to: D3, role: 'SUPERVISOR' });
  const supGroup = supWf.byProject.find((g) => g.id === projectId);
  assert.equal(supGroup.hours, '40.00');
  assert.equal(supGroup.laborCost, null, 'SUPERVISOR vio costo laboral en workforce');
  const supToken = await restLogin(SUPERVISOR_EMAIL, SUPERVISOR_PASSWORD);
  const supRest = await restGet(`/dashboard/workforce?from=${D1}&to=${D3}`, supToken);
  assert.deepEqual(supWf, supRest.body, 'workforce MCP != REST (SUPERVISOR)');

  // Estimaciones desconocidas: proyecto DRAFT sin remainingCostEstimate =>
  // proyeccion null en el dashboard financiero filtrado por DRAFT.
  await call(roleEnv(), 'create_project', {
    customerId, name: `Sin estimado ${RUN_ID}`, saleAmount: '1000.00', saleTax: '160.00', remainingCostEstimate: null,
  });
  const draftFin = await call(roleEnv(), 'get_finance_dashboard', { status: ['DRAFT'], role: 'FINANCE' });
  const draftRest = await restGet('/dashboard/finance?status=DRAFT', finToken);
  assert.deepEqual(draftFin, draftRest.body, 'finance DRAFT MCP != REST');
  assert.equal(draftFin.projectedCost, null, 'proyeccion no null con estimacion faltante');
  assert.equal(draftFin.missingEstimateCount >= 1, true, 'sin conteo de estimaciones faltantes');
});

// ============ STEP_08: ROLE_VALIDATION ============
await scenario('S8: proyecto y resumen financiero con cuatro roles (sin fallback)', async () => {
  for (const role of ['ADMIN', 'FINANCE', 'SUPERVISOR', 'VIEWER']) {
    const p = await call(roleEnv(), 'get_project', { projectId, role });
    assert.equal(p.id, projectId, `${role} no leyo proyecto`);
  }
  for (const role of ['SUPERVISOR', 'VIEWER']) {
    const denied = await callRaw(roleEnv(), 'get_financial_summary', { projectId, role });
    assert.equal(denied.isError, true, `${role} consulto resumen financiero`);
    assert.equal(parseText(denied).kind, 'forbidden');
  }
  const fin = await call(roleEnv(), 'get_financial_summary', { projectId, role: 'FINANCE' });
  assert.equal(fin.saleAmount, '100000.00');
});

// ============ STEP_09: DELIVERY ============
await scenario('S9: completar produccion, avance 100%, DELIVERED; cierre con saldo rechazado', async () => {
  // DELIVERED exige TODAS las etapas de todas las partidas completas: las
  // partidas sobrantes de plantillas no aptas tambien deben completarse.
  for (const leftover of leftoverItems) {
    for (const stage of listItems(await call(roleEnv(), 'list_project_stages', { itemId: leftover }))) {
      if (stage.progress < 100) {
        await call(roleEnv(), 'update_stage_progress', { stageId: stage.id, progress: 100, role: 'SUPERVISOR' });
      }
    }
  }
  for (const stage of stagesB) {
    const current = listItems(await call(roleEnv(), 'list_project_stages', { itemId: itemBId }))
      .find((s) => s.id === stage.id);
    if (current.progress < 100) {
      await call(roleEnv(), 'update_stage_progress', { stageId: stage.id, progress: 100, role: 'SUPERVISOR' });
    }
  }
  const project = await call(roleEnv(), 'get_project', { projectId });
  assert.equal(project.progress, 100, `avance final: ${project.progress}`);
  await call(roleEnv(), 'transition_project', { projectId, status: 'DELIVERED' });
  const closedEarly = await callRaw(roleEnv(), 'transition_project', { projectId, status: 'CLOSED', role: 'ADMIN' });
  assert.equal(closedEarly.isError, true, 'cierre con saldo pendiente aceptado');
  assert.equal(parseText(closedEarly).backendCode, 'PROJECT_NOT_SETTLED');
});

// ============ STEP_10: FINANCIAL_CLOSURE ============
await scenario('S10: segundo cobro, costo restante 0, cierre ADMIN => CLOSED', async () => {
  await call(roleEnv(), 'register_payment', {
    projectId, clientRequestId: uuid(), amount: '58000.00', paidOn: TODAY, method: 'TRANSFER',
    reference: `cobro2 ${RUN_ID}`, role: 'FINANCE',
  });
  await call(roleEnv(), 'update_project_financial', { projectId, remainingCostEstimate: '0.00', role: 'FINANCE' });
  const closed = await call(roleEnv(), 'transition_project', { projectId, status: 'CLOSED', role: 'ADMIN' });
  assert.equal(closed.status, 'CLOSED');
  const summary = await call(roleEnv(), 'get_financial_summary', { projectId });
  assert.equal(summary.collected, '116000.00');
  assert.equal(summary.receivable, '0.00');
  assert.equal(summary.directCost, '30000.00');
  // Assertion independiente: margen final = venta neta - costo directo.
  const finalMargin = Number(summary.saleAmount) - Number(summary.directCost);
  assert.equal(finalMargin.toFixed(2), '70000.00', `margen final: ${finalMargin}`);
  const finalPct = (finalMargin / Number(summary.saleAmount)) * 100;
  assert.equal(finalPct.toFixed(2), '70.00');
  // El backend expone el margen final del proyecto cerrado; se valida coincidencia.
  assert.equal(summary.finalMarginAmount, '70000.00', 'finalMarginAmount del backend');
});

// ============ STEP_11: CLOSED_PROJECT_PROTECTION ============
await scenario('S11: operaciones prohibidas sobre proyecto CLOSED', async () => {
  const payDenied = await callRaw(roleEnv(), 'register_payment', {
    projectId, clientRequestId: uuid(), amount: '1.00', paidOn: TODAY, method: 'CASH', role: 'FINANCE',
  });
  assert.equal(payDenied.isError, true, 'cobro aceptado en CLOSED');
  const expDenied = await callRaw(roleEnv(), 'register_expense', {
    projectId, clientRequestId: uuid(), categoryId: materialCategoryId, description: 'x',
    netAmount: '1.00', taxAmount: '0.00', incurredOn: TODAY, role: 'FINANCE',
  });
  assert.equal(expDenied.isError, true, 'gasto aceptado en CLOSED');
  assert.equal(parseText(expDenied).backendCode, 'PROJECT_NOT_EXPENSIBLE');
  const timeDenied = await callRaw(roleEnv(), 'register_time_entry', {
    projectId, clientRequestId: uuid(), workerId: workerB.id, workedOn: TODAY, minutes: 30, role: 'SUPERVISOR',
  });
  assert.equal(timeDenied.isError, true, 'horas aceptadas en CLOSED');
  assert.equal(parseText(timeDenied).backendCode, 'PROJECT_NOT_TIMEABLE');
  const finDenied = await callRaw(roleEnv(), 'update_project_financial', { projectId, remainingCostEstimate: '0.00', role: 'FINANCE' });
  assert.equal(finDenied.isError, true, 'modificacion financiera aceptada en CLOSED');
  assert.equal(parseText(finDenied).backendCode, 'PROJECT_IMMUTABLE');
  const docDenied = await callRaw(roleEnv(), 'upload_document', {
    projectId, filename: 'closed.pdf', contentType: 'application/pdf',
    contentBase64: PDF_BYTES.toString('base64'), classification: 'OPERATIONAL', role: 'FINANCE',
  });
  assert.equal(docDenied.isError, true, 'documento aceptado en CLOSED');
  assert.equal(parseText(docDenied).backendCode, 'PROJECT_READ_ONLY');
  const summary = await call(roleEnv(), 'get_financial_summary', { projectId });
  assert.equal(summary.collected, '116000.00', 'estado financiero alterado tras intentos');
  assert.equal(summary.receivable, '0.00');
});

await scenario('S11b: reapertura autorizada (ADMIN con motivo) y no autorizada', async () => {
  // FINANCE no reabre (matriz ADR-07: CLOSED->DELIVERED solo ADMIN).
  const deniedFin = await callRaw(roleEnv(), 'transition_project', { projectId, status: 'DELIVERED', role: 'FINANCE' });
  assert.equal(deniedFin.isError, true, 'FINANCE reabrio proyecto');
  assert.equal(parseText(deniedFin).kind, 'forbidden');
  // Reapertura sin motivo => REASON_REQUIRED del backend (ADR-07).
  const deniedNoReason = await callRaw(roleEnv(), 'transition_project', { projectId, status: 'DELIVERED', role: 'ADMIN' });
  assert.equal(deniedNoReason.isError, true, 'reapertura sin motivo aceptada');
  assert.equal(parseText(deniedNoReason).backendCode, 'REASON_REQUIRED');
  // Reapertura autorizada con motivo; regreso a produccion tambien exige motivo.
  const reopened = await call(roleEnv(), 'transition_project', { projectId, status: 'DELIVERED', role: 'ADMIN', reason: `reapertura QA ${RUN_ID}` });
  assert.equal(reopened.status, 'DELIVERED');
  const toActive = await call(roleEnv(), 'transition_project', { projectId, status: 'ACTIVE', role: 'ADMIN', reason: `produccion QA ${RUN_ID}` });
  assert.equal(toActive.status, 'ACTIVE');
  const reclosed = await call(roleEnv(), 'transition_project', { projectId, status: 'DELIVERED' });
  assert.equal(reclosed.status, 'DELIVERED');
  const finalClosed = await call(roleEnv(), 'transition_project', { projectId, status: 'CLOSED', role: 'ADMIN' });
  assert.equal(finalClosed.status, 'CLOSED');
});

// ============ STEP_13: PERSISTENCE ============
await scenario('S13: reinicio MCP — informacion persistente identica', async () => {
  // Cada call() levanta un proceso MCP nuevo; se compara contra REST directo.
  const project = await call(roleEnv(), 'get_project', { projectId });
  assert.equal(project.status, 'CLOSED');
  assert.equal(project.progress, 100);
  const adminToken = await restLogin(ADMIN_EMAIL, ADMIN_PASSWORD);
  const restProject = await restGet(`/projects/${projectId}`, adminToken);
  assert.equal(restProject.body.status, 'CLOSED');
  assert.equal(restProject.body.progress, 100);
  const summary = await call(roleEnv(), 'get_financial_summary', { projectId });
  const restSummary = await restGet(`/projects/${projectId}/financial-summary`, adminToken);
  assert.deepEqual(summary, restSummary.body, 'resumen MCP != REST tras reinicio');
  const items = listItems(await call(roleEnv(), 'list_project_items', { projectId }));
  const live = items.filter((i) => i.status !== 'CANCELLED');
  assert.deepEqual(live.map((i) => i.id).sort(), [itemAId, itemBId].sort(), 'partidas no persistentes');
  const entries = await call(roleEnv(), 'list_time_entries', { projectId, role: 'FINANCE' });
  assert.equal(entries.totals.totalLaborCost, '4000.00', `labor persistente: ${entries.totals.totalLaborCost}`);
  assert.equal(entries.totals.totalHours, '40.00');
  const listed = listItems(await call(roleEnv(), 'list_documents', { projectId, role: 'VIEWER' }));
  assert.ok(listed.some((d) => d.id === documentId && d.status === 'READY'), 'documento no persistente');
  // Descarga persistente con integridad intacta.
  const dl = await call(roleEnv(), 'download_document', { documentId, role: 'VIEWER' });
  assert.equal(dl.sha256, createHash('sha256').update(PDF_BYTES).digest('hex'));
});

const failed = results.filter((r) => !r.pass);
console.log(`\n== RESUMEN M03.3: ${results.length - failed.length}/${results.length} escenarios PASS ==`);
if (failed.length > 0) {
  for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
  process.exit(1);
}
