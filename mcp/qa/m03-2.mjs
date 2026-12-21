#!/usr/bin/env node
/**
 * QA funcional M03.2 — herramientas MCP de cobranza, gastos y finanzas.
 * Cliente MCP REAL por stdio contra backend QA real (sin mocks).
 * Requiere: backend QA levantado (backend/scripts/qa-stack.sh start) e
 * IOTER_QA_WRITE_ENABLED=true en el env del proceso.
 *
 * Recorrido primario del packet: proyecto con venta 100000.00 + IVA 16000.00,
 * presupuesto 60000.00, costo restante 30000.00; cobro 58000.00; gastos
 * A (materiales, 20000.00 neto, 3200.00 IVA, pagado) y B (servicios, 6000.00
 * neto, 960.00 IVA, pendiente); resumen financiero exacto; mark-paid B;
 * void+replay de gasto y cobro temporales; negativos A-I.
 *
 * Uso: node qa/m03-2.mjs
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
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
  const client = new Client({ name: 'm03-2-qa-client', version: '0.1.0' });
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

async function call(env, tool, args) {
  const { client, transport } = startClient(env);
  await client.connect(transport);
  const result = await client.callTool({ name: tool, arguments: args });
  await client.close();
  return parseText(result);
}
async function callRaw(env, tool, args) {
  const { client, transport } = startClient(env);
  await client.connect(transport);
  const result = await client.callTool({ name: tool, arguments: args });
  await client.close();
  return result;
}
async function listToolNames(env) {
  const { client, transport } = startClient(env);
  await client.connect(transport);
  const names = (await client.listTools()).tools.map((t) => t.name);
  await client.close();
  return names;
}

const RUN_ID = `m032-${Date.now()}-${process.pid}`;
const TODAY = new Date().toISOString().slice(0, 10);

// ============ Descubrimiento ============
await scenario('D1: herramientas financieras descubiertas (escritura habilitada)', async () => {
  const names = await listToolNames(roleEnv());
  for (const tool of [
    'register_payment', 'list_payments', 'void_payment',
    'list_expense_categories', 'create_expense_category', 'list_suppliers', 'create_supplier',
    'register_expense', 'list_expenses', 'get_expense', 'mark_expense_paid', 'void_expense',
    'update_project_financial', 'get_financial_summary',
  ]) {
    assert.ok(names.includes(tool), `herramienta ${tool} no descubierta`);
  }
});

await scenario('D2 (N-G): escritura deshabilitada => cero herramientas de mutacion', async () => {
  const names = await listToolNames(readOnlyEnv());
  for (const tool of [
    'register_payment', 'void_payment', 'create_expense_category', 'create_supplier',
    'register_expense', 'mark_expense_paid', 'void_expense', 'update_project_financial',
    'create_customer', 'create_project', 'create_project_item',
  ]) {
    assert.ok(!names.includes(tool), `mutacion ${tool} visible con escritura off`);
  }
  for (const tool of ['list_payments', 'list_expenses', 'get_financial_summary']) {
    assert.ok(names.includes(tool), `lectura financiera ${tool} ausente con escritura off`);
  }
});

// ============ Fixture: proyecto QA ============
let customerId = null;
let projectId = null;
let materialCategoryId = null;
let servicesCategoryId = null;
let supplierId = null;
let itemId = null;

await scenario('F1: fixture via MCP — cliente, proyecto, partida y activacion', async () => {
  const customer = await call(roleEnv(), 'create_customer', { name: `Cliente Cobranza ${RUN_ID}` });
  customerId = customer.id;
  const project = await call(roleEnv(), 'create_project', {
    customerId, name: `Cobranza MCP ${RUN_ID}`,
    saleAmount: '100000.00', saleTax: '16000.00',
    budgetAmount: '60000.00', remainingCostEstimate: '30000.00',
  });
  projectId = project.id;
  assert.equal(project.saleAmount, '100000.00');
  assert.equal(project.budgetAmount, '60000.00');
  assert.equal(project.remainingCostEstimate, '30000.00');
  // ACTIVE exige partida activa con etapas: usar plantilla existente (QA repetible
  // de M03.1) para que el backend copie las etapas a la partida.
  const templates = await call(roleEnv(), 'list_production_templates', {});
  const templateList = Array.isArray(templates) ? templates : templates.items ?? [];
  assert.ok(templateList.length > 0, 'no hay plantillas QA para fixture');
  const item = await call(roleEnv(), 'create_project_item', {
    projectId, name: `Partida gastos ${RUN_ID}`, weight: 1, templateId: templateList[0].id,
  });
  itemId = item.id;
  const active = await call(roleEnv(), 'transition_project', { projectId, status: 'ACTIVE' });
  assert.equal(active.status, 'ACTIVE');
});

await scenario('F2: catalogos — categorias y proveedor (create_supplier, list_suppliers, list_expense_categories)', async () => {
  const existing = await call(roleEnv(), 'list_expense_categories');
  const findOrCreate = async (name, createRole) => {
    const found = (Array.isArray(existing) ? existing : existing.items ?? []).find((c) => c.name === name);
    if (found) return found.id;
    const created = await call(roleEnv(), 'create_expense_category', { name });
    return created.id;
  };
  materialCategoryId = await findOrCreate(`Materiales ${RUN_ID}`, { role: 'ADMIN' });
  servicesCategoryId = await findOrCreate(`Servicios ${RUN_ID}`, { role: 'ADMIN' });
  assert.match(materialCategoryId, /^[0-9a-f-]{36}$/i);
  assert.match(servicesCategoryId, /^[0-9a-f-]{36}$/i);

  const supplier = await call(roleEnv(), 'create_supplier', {
    name: `Proveedor QA ${RUN_ID}`, contactName: 'Contacto QA', phone: '5555555555', role: 'FINANCE',
  });
  supplierId = supplier.id;
  const suppliers = await call(roleEnv(), 'list_suppliers', { q: `Proveedor QA ${RUN_ID}` });
  assert.ok((Array.isArray(suppliers) ? suppliers : suppliers.items ?? []).some((s) => s.id === supplierId));
});

// ============ Cobranza ============
let paymentId = null;
await scenario('P1: registrar cobro 58000.00 (register_payment)', async () => {
  const payment = await call(roleEnv(), 'register_payment', {
    projectId, clientRequestId: uuid(), amount: '58000.00', paidOn: TODAY, method: 'TRANSFER',
    reference: `cobro ${RUN_ID}`, role: 'FINANCE',
  });
  paymentId = payment.id;
  assert.equal(payment.amount, '58000.00');
  assert.equal(payment.replay, false);
});

await scenario('P2: resumen tras cobro — cobrado 58000, saldo 58000', async () => {
  const summary = await call(roleEnv(), 'get_financial_summary', { projectId });
  assert.equal(summary.collected, '58000.00');
  assert.equal(summary.receivable, '58000.00');
  assert.equal(summary.saleTotal, '116000.00');
  assert.equal(summary.financialStatus, 'PARTIAL');
});

await scenario('P3: listar cobros (list_payments) y comparar contra REST', async () => {
  const payments = await call(roleEnv(), 'list_payments', { projectId, role: 'FINANCE' });
  const items = Array.isArray(payments) ? payments : payments.items ?? [];
  assert.ok(items.some((p) => p.id === paymentId && p.amount === '58000.00'));
  const token = await restLogin(FINANCE_EMAIL, FINANCE_PASSWORD);
  const rest = await restGet(`/projects/${projectId}/payments`, token);
  assert.equal(rest.status, 200);
  assert.deepEqual(items.find((p) => p.id === paymentId), rest.body.items.find((p) => p.id === paymentId));
});

// ============ Gastos ============
let expenseA = null;
let expenseB = null;
await scenario('E1: registrar gasto A (materiales, pagado) y B (servicios, pendiente)', async () => {
  expenseA = await call(roleEnv(), 'register_expense', {
    projectId, clientRequestId: uuid(), categoryId: materialCategoryId,
    description: `Gasto A materiales ${RUN_ID}`,
    netAmount: '20000.00', taxAmount: '3200.00', nonRecoverableTax: '0.00',
    incurredOn: TODAY, paidOn: TODAY, supplierId, itemId, role: 'FINANCE',
  });
  assert.equal(expenseA.paymentStatus, 'PAID');
  expenseB = await call(roleEnv(), 'register_expense', {
    projectId, clientRequestId: uuid(), categoryId: servicesCategoryId,
    description: `Gasto B servicios ${RUN_ID}`,
    netAmount: '6000.00', taxAmount: '960.00', nonRecoverableTax: '0.00',
    incurredOn: TODAY, role: 'FINANCE',
  });
  assert.equal(expenseB.paymentStatus, 'PENDING');
});

await scenario('E2: resumen financiero exacto (escenario primario del packet)', async () => {
  const summary = await call(roleEnv(), 'get_financial_summary', { projectId });
  assert.equal(summary.saleAmount, '100000.00');
  assert.equal(summary.saleTotal, '116000.00');
  assert.equal(summary.collected, '58000.00');
  assert.equal(summary.receivable, '58000.00');
  assert.equal(summary.expenseCost, '26000.00');
  assert.equal(summary.laborCost, '0.00');
  assert.equal(summary.directCost, '26000.00');
  assert.equal(summary.remainingCostEstimate, '30000.00');
  assert.equal(summary.projectedCost, '56000.00');
  assert.equal(summary.projectedMarginAmount, '44000.00');
  assert.equal(summary.projectedMarginPct, '44.00');
});

await scenario('E3: totales de gastos — pagados 23200.00, pendientes 6960.00', async () => {
  const expenses = await call(roleEnv(), 'list_expenses', { projectId, role: 'FINANCE' });
  assert.equal(expenses.totals.totalPaid, '23200.00');
  assert.equal(expenses.totals.totalPending, '6960.00');
  assert.equal(expenses.totals.directCost, '26000.00');
  assert.equal(expenses.totals.totalNet, '26000.00');
  assert.equal(expenses.totals.totalTax, '4160.00');
});

await scenario('E4: detalle de gasto (get_expense) MCP vs REST', async () => {
  const expense = await call(roleEnv(), 'get_expense', { expenseId: expenseA.id, role: 'FINANCE' });
  const token = await restLogin(FINANCE_EMAIL, FINANCE_PASSWORD);
  const rest = await restGet(`/expenses/${expenseA.id}`, token);
  assert.equal(rest.status, 200);
  assert.deepEqual(expense, rest.body);
  assert.equal(expense.recoverableTax, '3200.00');
});

// ============ Idempotencia ============
await scenario('I1: replay mismo clientRequestId mismo contenido => mismo movimiento, sin duplicacion', async () => {
  const key = uuid();
  const first = await call(roleEnv(), 'register_expense', {
    projectId, clientRequestId: key, categoryId: materialCategoryId,
    description: `Replay ${RUN_ID}`, netAmount: '100.00', taxAmount: '16.00',
    incurredOn: TODAY, role: 'FINANCE',
  });
  assert.equal(first.replay, false);
  const second = await call(roleEnv(), 'register_expense', {
    projectId, clientRequestId: key, categoryId: materialCategoryId,
    description: `Replay ${RUN_ID}`, netAmount: '100.00', taxAmount: '16.00',
    incurredOn: TODAY, role: 'FINANCE',
  });
  assert.equal(second.id, first.id, 'replay devolvio un registro distinto');
  assert.equal(second.replay, true, 'replay no informado');
  // Limpieza: anular el gasto temporal para no alterar los totales esperados.
  await call(roleEnv(), 'void_expense', { expenseId: first.id, reason: `limpieza replay ${RUN_ID}`, role: 'FINANCE' });
  // Idem para cobros.
  const payKey = uuid();
  const pay1 = await call(roleEnv(), 'register_payment', {
    projectId, clientRequestId: payKey, amount: '1.00', paidOn: TODAY, method: 'CASH', role: 'FINANCE',
  });
  const pay2 = await call(roleEnv(), 'register_payment', {
    projectId, clientRequestId: payKey, amount: '1.00', paidOn: TODAY, method: 'CASH', role: 'FINANCE',
  });
  assert.equal(pay2.id, pay1.id);
  assert.equal(pay2.replay, true);
  // Limpieza: anular el cobro temporal para no alterar el saldo esperado.
  const voided = await call(roleEnv(), 'void_payment', { paymentId: pay1.id, reason: `limpieza replay ${RUN_ID}`, role: 'FINANCE' });
  assert.ok(voided.voidedAt);
});

await scenario('I2 (N-B): misma clave con importe diferente => conflicto, sin duplicacion', async () => {
  const key = uuid();
  const first = await call(roleEnv(), 'register_payment', {
    projectId, clientRequestId: key, amount: '2.00', paidOn: TODAY, method: 'CASH', role: 'FINANCE',
  });
  const conflict = await call(roleEnv(), 'register_payment', {
    projectId, clientRequestId: key, amount: '3.00', paidOn: TODAY, method: 'CASH', role: 'FINANCE',
  });
  // Con conflicto se limpia de inmediato para restaurar el saldo.
  await call(roleEnv(), 'void_payment', { paymentId: first.id, reason: `limpieza conflicto ${RUN_ID}`, role: 'FINANCE' });
  assert.equal(conflict.error, true, 'payload distinto con misma clave aceptado');
  assert.equal(conflict.kind, 'conflict', JSON.stringify(conflict));
  // Sin duplicacion: solo un movimiento con esa clave.
  const payments = await call(roleEnv(), 'list_payments', { projectId, voided: 'true', role: 'FINANCE' });
  const items = Array.isArray(payments) ? payments : payments.items ?? [];
  assert.equal(items.filter((p) => p.clientRequestId === key).length, 1);
});

// ============ Mark paid ============
await scenario('M1: marcar gasto B pagado => costo directo intacto, margen intacto', async () => {
  const paid = await call(roleEnv(), 'mark_expense_paid', {
    expenseId: expenseB.id, paidOn: TODAY, role: 'FINANCE',
  });
  assert.equal(paid.paymentStatus, 'PAID');
  assert.ok(paid.paidOn);
  const summary = await call(roleEnv(), 'get_financial_summary', { projectId });
  assert.equal(summary.directCost, '26000.00', `mark-paid altero el costo directo: ${JSON.stringify(summary)}`);
  assert.equal(summary.projectedMarginAmount, '44000.00');
  const expenses = await call(roleEnv(), 'list_expenses', { projectId, role: 'FINANCE' });
  assert.equal(expenses.totals.totalPaid, '30160.00');
  assert.equal(expenses.totals.totalPending, '0.00');
});

// ============ Anulacion y restauracion ============
await scenario('V1: gasto temporal replay+anulacion => importes restaurados', async () => {
  const before = await call(roleEnv(), 'list_expenses', { projectId, role: 'FINANCE' });
  const tmp = await call(roleEnv(), 'register_expense', {
    projectId, clientRequestId: uuid(), categoryId: materialCategoryId,
    description: `Gasto temporal ${RUN_ID}`, netAmount: '500.00', taxAmount: '80.00',
    incurredOn: TODAY, role: 'FINANCE',
  });
  assert.equal(tmp.replay, false);
  const replayed = await call(roleEnv(), 'register_expense', {
    projectId, clientRequestId: tmp.clientRequestId, categoryId: materialCategoryId,
    description: `Gasto temporal ${RUN_ID}`, netAmount: '500.00', taxAmount: '80.00',
    incurredOn: TODAY, role: 'FINANCE',
  });
  assert.equal(replayed.id, tmp.id, 'gasto temporal duplicado');
  const voided = await call(roleEnv(), 'void_expense', { expenseId: tmp.id, reason: `prueba anulacion ${RUN_ID}`, role: 'FINANCE' });
  assert.ok(voided.voidedAt);
  assert.ok(voided.voidReason);
  const after = await call(roleEnv(), 'list_expenses', { projectId, role: 'FINANCE' });
  assert.deepEqual(after.totals, before.totals, 'totales no restaurados tras anulacion');
});

await scenario('V2: cobro temporal registro+replay+anulacion => saldo restaurado', async () => {
  const before = await call(roleEnv(), 'get_financial_summary', { projectId });
  const tmp = await call(roleEnv(), 'register_payment', {
    projectId, clientRequestId: uuid(), amount: '7000.00', paidOn: TODAY, method: 'CARD', role: 'FINANCE',
  });
  const replayed = await call(roleEnv(), 'register_payment', {
    projectId, clientRequestId: tmp.clientRequestId, amount: '7000.00', paidOn: TODAY, method: 'CARD', role: 'FINANCE',
  });
  assert.equal(replayed.id, tmp.id);
  const voided = await call(roleEnv(), 'void_payment', { paymentId: tmp.id, reason: `prueba anulacion cobro ${RUN_ID}`, role: 'FINANCE' });
  assert.ok(voided.voidedAt);
  const after = await call(roleEnv(), 'get_financial_summary', { projectId });
  assert.deepEqual(after.collected, before.collected);
  assert.deepEqual(after.receivable, before.receivable);
});

await scenario('V3 (N-C): anulacion sin motivo y anulacion repetida => rechazo', async () => {
  const tmp = await call(roleEnv(), 'register_expense', {
    projectId, clientRequestId: uuid(), categoryId: servicesCategoryId,
    description: `Anulacion sin motivo ${RUN_ID}`, netAmount: '10.00', taxAmount: '1.60',
    incurredOn: TODAY, role: 'FINANCE',
  });
  const noReason = await callRaw(roleEnv(), 'void_expense', { expenseId: tmp.id, reason: '', role: 'FINANCE' });
  // El schema zod (min 1) rechaza localmente; tambien aceptamos invalid_params del backend.
  assert.equal(noReason.isError, true, 'anulacion sin motivo aceptada');
  const voided = await call(roleEnv(), 'void_expense', { expenseId: tmp.id, reason: `anulacion valida ${RUN_ID}`, role: 'FINANCE' });
  assert.ok(voided.voidedAt);
  const twice = await call(roleEnv(), 'void_expense', { expenseId: tmp.id, reason: `segunda anulacion ${RUN_ID}`, role: 'FINANCE' });
  assert.equal(twice.error, true, 'segunda anulacion aceptada');
  assert.ok(['conflict', 'forbidden'].includes(twice.kind), JSON.stringify(twice));
  // Limpieza ya anulada: sin efecto en totales.
});

// ============ Negativos ============
await scenario('N-A: cobro superior al saldo => rechazo del backend sin mutacion', async () => {
  const before = await call(roleEnv(), 'get_financial_summary', { projectId });
  const rejected = await call(roleEnv(), 'register_payment', {
    projectId, clientRequestId: uuid(), amount: '999999.00', paidOn: TODAY, method: 'TRANSFER', role: 'FINANCE',
  });
  assert.equal(rejected.error, true, 'sobrepago aceptado');
  assert.ok(['conflict', 'invalid_params'].includes(rejected.kind), JSON.stringify(rejected));
  const after = await call(roleEnv(), 'get_financial_summary', { projectId });
  assert.equal(after.collected, before.collected, 'el saldo cambio pese al rechazo');
});

await scenario('N-D: gasto con impuesto no recuperable invalido => rechazo sin mutacion', async () => {
  // nonRecoverableTax mayor a taxAmount debe ser rechazado por el backend.
  const before = await call(roleEnv(), 'list_expenses', { projectId, role: 'FINANCE' });
  const rejected = await call(roleEnv(), 'register_expense', {
    projectId, clientRequestId: uuid(), categoryId: materialCategoryId,
    description: `Impuesto invalido ${RUN_ID}`, netAmount: '100.00', taxAmount: '16.00',
    nonRecoverableTax: '50.00', incurredOn: TODAY, role: 'FINANCE',
  });
  assert.equal(rejected.error, true, 'impuesto no recuperable invalido aceptado');
  const after = await call(roleEnv(), 'list_expenses', { projectId, role: 'FINANCE' });
  assert.equal(after.totals.totalNet, before.totals.totalNet, 'el total cambio pese al rechazo');
});

await scenario('N-E: permisos financieros por rol (matriz ADR-03, sin fallback)', async () => {
  const cases = [
    // [rol, herramienta, args, autorizado]
    ['FINANCE', 'register_payment', { projectId, clientRequestId: uuid(), amount: '1.00', paidOn: TODAY, method: 'CASH', role: 'FINANCE' }, true],
    ['ADMIN', 'register_payment', { projectId, clientRequestId: uuid(), amount: '1.00', paidOn: TODAY, method: 'CASH', role: 'ADMIN' }, true],
    ['SUPERVISOR', 'register_payment', { projectId, clientRequestId: uuid(), amount: '1.00', paidOn: TODAY, method: 'CASH', role: 'SUPERVISOR' }, false],
    ['VIEWER', 'register_payment', { projectId, clientRequestId: uuid(), amount: '1.00', paidOn: TODAY, method: 'CASH', role: 'VIEWER' }, false],
    ['VIEWER', 'list_payments', { projectId, role: 'VIEWER' }, false],
    ['VIEWER', 'get_financial_summary', { projectId, role: 'VIEWER' }, false],
    ['SUPERVISOR', 'get_financial_summary', { projectId, role: 'SUPERVISOR' }, false],
    ['SUPERVISOR', 'list_payments', { projectId, role: 'SUPERVISOR' }, false],
    ['FINANCE', 'mark_expense_paid', { expenseId: expenseB.id, paidOn: TODAY, role: 'FINANCE' }, false], // ya pagado => conflict, no forbidden: se valida aparte
    ['SUPERVISOR', 'register_expense', { projectId, clientRequestId: uuid(), categoryId: servicesCategoryId, description: `Gasto supervisor ${RUN_ID}`, netAmount: '50.00', taxAmount: '8.00', incurredOn: TODAY, role: 'SUPERVISOR' }, true], // se anula despues (limpieza)
    ['VIEWER', 'register_expense', { projectId, clientRequestId: uuid(), categoryId: servicesCategoryId, description: 'x', netAmount: '50.00', taxAmount: '8.00', incurredOn: TODAY, role: 'VIEWER' }, false],
    ['FINANCE', 'create_supplier', { name: `Prov F ${RUN_ID}`, role: 'FINANCE' }, true],
    ['SUPERVISOR', 'create_supplier', { name: `Prov S ${RUN_ID}`, role: 'SUPERVISOR' }, false],
    ['SUPERVISOR', 'create_expense_category', { name: `Cat S ${RUN_ID}`, role: 'SUPERVISOR' }, false],
    ['FINANCE', 'create_expense_category', { name: `Cat F ${RUN_ID}`, role: 'FINANCE' }, false],
    ['FINANCE', 'update_project_financial', { projectId, remainingCostEstimate: '30000.00', role: 'FINANCE' }, true],
    ['SUPERVISOR', 'update_project_financial', { projectId, remainingCostEstimate: '1.00', role: 'SUPERVISOR' }, false],
    ['VIEWER', 'list_expenses', { projectId, role: 'VIEWER' }, false],
    ['FINANCE', 'list_expense_categories', { role: 'FINANCE' }, true],
    ['SUPERVISOR', 'list_suppliers', { role: 'SUPERVISOR' }, true],
  ];
  const paidBefore = (await call(roleEnv(), 'get_expense', { expenseId: expenseB.id, role: 'FINANCE' })).paymentStatus;
  const env = roleEnv();
  const { client, transport } = startClient(env);
  await client.connect(transport);
  const paymentIdsToVoid = [];
  const expenseIdsToVoid = [];
  for (const [role, tool, args, authorized] of cases) {
    const raw = await client.callTool({ name: tool, arguments: args });
    const data = parseText(raw);
    if (authorized) {
      assert.notEqual(raw.isError, true, `${role} debia autorizar ${tool}: ${JSON.stringify(data)}`);
      if (tool === 'register_payment') paymentIdsToVoid.push(data.id);
      if (tool === 'register_expense') expenseIdsToVoid.push(data.id);
    } else {
      assert.equal(raw.isError === true || data.error === true, true, `${role} debia ser denegado en ${tool}: ${JSON.stringify(data)}`);
      // FINANCE mark-paid sobre gasto ya pagado es conflicto de negocio, no permiso.
      if (!(role === 'FINANCE' && tool === 'mark_expense_paid')) {
        assert.equal(data.kind, 'forbidden', `${role}/${tool}: ${JSON.stringify(data)}`);
      } else {
        assert.equal(data.kind, 'conflict', `${role}/${tool} conflicto esperado: ${JSON.stringify(data)}`);
      }
    }
  }
  await client.close();
  // Limpieza: anular cobros de permisos para restaurar el saldo.
  for (const id of paymentIdsToVoid) {
    await call(roleEnv(), 'void_payment', { paymentId: id, reason: `limpieza permisos ${RUN_ID}`, role: 'FINANCE' });
  }
  for (const id of expenseIdsToVoid) {
    await call(roleEnv(), 'void_expense', { expenseId: id, reason: `limpieza permisos ${RUN_ID}`, role: 'FINANCE' });
  }
  const summary = await call(roleEnv(), 'get_financial_summary', { projectId });
  assert.equal(summary.collected, '58000.00', `saldo contaminado por cobros de permisos: ${summary.collected}`);
  assert.equal(paidBefore, 'PAID');
});

await scenario('N-F: SUPERVISOR no consulta gasto ajeno (ExpensesReadOwn)', async () => {
  // El gasto B fue registrado por FINANCE: SUPERVISOR solo ve registros propios.
  const denied = await call(roleEnv(), 'get_expense', { expenseId: expenseB.id, role: 'SUPERVISOR' });
  assert.equal(denied.error, true, 'SUPERVISOR consulto gasto ajeno');
  assert.ok(['forbidden', 'not_found'].includes(denied.kind), JSON.stringify(denied));
  // Su propio registro si es visible.
  const mine = await call(roleEnv(), 'get_expense', { expenseId: expenseA.id, role: 'SUPERVISOR' });
  // expenseA fue de FINANCE, tambien debe ser denegado; se valida por denegacion explicita.
  assert.equal(mine.error, true);
  // SUPERVISOR lista categorias (lectura permitida) pero no list_expenses.
  const cats = await call(roleEnv(), 'list_expense_categories', { role: 'SUPERVISOR' });
  assert.ok(Array.isArray(cats) || Array.isArray(cats.items));
});

await scenario('N-H: gasto con partida de otro proyecto => rechazo (asociacion cruzada)', async () => {
  // Proyecto ajeno del propio QA con su propia partida.
  const otherCustomer = await call(roleEnv(), 'create_customer', { name: `Cliente cruzado ${RUN_ID}` });
  const otherProject = await call(roleEnv(), 'create_project', {
    customerId: otherCustomer.id, name: `Cruzado ${RUN_ID}`, saleAmount: '1000.00', saleTax: '160.00',
  });
  await call(roleEnv(), 'transition_project', { projectId: otherProject.id, status: 'ACTIVE' });
  const otherItem = await call(roleEnv(), 'create_project_item', { projectId: otherProject.id, name: `Partida cruzada ${RUN_ID}`, weight: 1 });
  // Gasto declarado para projectId con itemId de otro proyecto.
  const rejected = await call(roleEnv(), 'register_expense', {
    projectId, clientRequestId: uuid(), categoryId: materialCategoryId,
    description: `Cruzado ${RUN_ID}`, netAmount: '100.00', taxAmount: '16.00',
    incurredOn: TODAY, itemId: otherItem.id, role: 'FINANCE',
  });
  assert.equal(rejected.error, true, 'asociacion cruzada aceptada');
  assert.ok(['conflict', 'invalid_params', 'forbidden'].includes(rejected.kind), JSON.stringify(rejected));
});

await scenario('I3: persistencia — reinicio MCP y comparacion con REST', async () => {
  // Nuevo proceso MCP (reinicio real) lee lo mismo que REST directo.
  const summary = await call(roleEnv(), 'get_financial_summary', { projectId });
  const payments = await call(roleEnv(), 'list_payments', { projectId, role: 'FINANCE' });
  const expenses = await call(roleEnv(), 'list_expenses', { projectId, role: 'FINANCE' });
  const token = await restLogin(FINANCE_EMAIL, FINANCE_PASSWORD);
  const restSummary = await restGet(`/projects/${projectId}/financial-summary`, token);
  assert.equal(restSummary.status, 200);
  assert.deepEqual(summary, restSummary.body, 'resumen MCP != REST tras reinicio');
  const restPayments = await restGet(`/projects/${projectId}/payments`, token);
  const restExpenses = await restGet(`/projects/${projectId}/expenses`, token);
  const paymentItems = Array.isArray(payments) ? payments : payments.items ?? [];
  const expenseItems = Array.isArray(expenses) ? expenses : expenses.items ?? [];
  assert.equal(paymentItems.length, restPayments.body.items.length, 'cobros MCP != REST');
  assert.equal(expenseItems.length, restExpenses.body.items.length, 'gastos MCP != REST');
  // Valores exactos finales del escenario primario.
  assert.equal(summary.collected, '58000.00');
  assert.equal(summary.directCost, '26000.00');
  assert.equal(expenses.totals.totalPaid, '30160.00');
  assert.equal(expenses.totals.totalPending, '0.00');
});

const failed = results.filter((r) => !r.pass);
console.log(`\n== RESUMEN M03.2: ${results.length - failed.length}/${results.length} escenarios PASS ==`);
if (failed.length > 0) {
  for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
  process.exit(1);
}
