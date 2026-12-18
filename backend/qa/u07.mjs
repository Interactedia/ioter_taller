// QA U07 — rentabilidad consolidada y cierre de proyectos: resumen financiero,
// actualizaciones (pago de gasto, gasto nuevo, anulacion, tarifa, liquidacion),
// casos limite, cierre, cancelacion, reapertura, permisos, concurrencia,
// idempotencia y persistencia contra NestJS y PostgreSQL 16 reales.
// Uso: node qa/u07.mjs            (recorrido completo)
//      node qa/u07.mjs restart    (solo persistencia tras reiniciar la API)
// DB: ioter_taller_qa (exclusiva de QA). No ejecutar contra ioter_taller.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const BASE = process.env.QA_BASE_URL ?? 'http://127.0.0.1:3311';
const ADMIN_EMAIL = 'admin@ioter.mx';
const ADMIN_PASSWORD = 'QaAdmin#2026';
const SUPERVISOR_PASSWORD = 'QaSuper#2026';
const FINANCE_PASSWORD = 'QaFin#2026';
const VIEWER_PASSWORD = 'QaView#2026';
const CTX_FILE = '/tmp/opencode/qa-u07-ctx.json';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
const dayOffset = (days) => {
  const d = new Date(Date.now() + days * 24 * 3600 * 1000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(d);
};

function loadCtx() {
  try {
    return JSON.parse(readFileSync(CTX_FILE, 'utf8'));
  } catch {
    return {};
  }
}
const ctx = process.argv[2] === 'restart' ? loadCtx() : {};
let failures = 0;

function check(name, fn) {
  return fn().then(
    () => console.log(`PASS  ${name}`),
    (error) => {
      failures += 1;
      console.log(`FAIL  ${name} -> ${error?.message ?? error}`);
    },
  );
}

async function api(method, path, { token, body } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await response.json();
  } catch {
    // sin cuerpo
  }
  return { status: response.status, body: json };
}

async function login(email, password) {
  const response = await api('POST', '/api/v1/auth/login', { body: { email, password } });
  assert.equal(response.status, 201, `login ${email} -> ${response.status} ${JSON.stringify(response.body)}`);
  return response.body.token;
}

/** Compara campo a campo el resumen financiero con lo esperado. */
function assertSummary(summary, expected, label) {
  for (const [key, value] of Object.entries(expected)) {
    assert.equal(summary[key], value, `${label}: ${key} esperado ${value}, observado ${summary[key]}`);
  }
}

/** Proyecto con partida y etapa lista; devuelve ids utiles. */
async function createProjectWithItem(token, body, templateId) {
  const customer = await api('POST', '/api/v1/customers', { token, body: { name: `Cliente ${body.name}` } });
  assert.equal(customer.status, 201, JSON.stringify(customer.body));
  const project = await api('POST', '/api/v1/projects', { token, body: { ...body, customerId: customer.body.id } });
  assert.equal(project.status, 201, JSON.stringify(project.body));
  const item = await api('POST', `/api/v1/projects/${project.body.id}/items`, {
    token,
    body: { name: `Partida ${body.name}`, templateId },
  });
  assert.equal(item.status, 201, JSON.stringify(item.body));
  const stages = await api('GET', `/api/v1/items/${item.body.id}/stages`, { token });
  assert.equal(stages.status, 200, JSON.stringify(stages.body));
  return {
    projectId: project.body.id,
    itemId: item.body.id,
    stageId: stages.body[0].id,
    customerId: customer.body.id,
  };
}

async function activateProject(token, ids) {
  const active = await api('POST', `/api/v1/projects/${ids.projectId}/transition`, {
    token,
    body: { status: 'ACTIVE' },
  });
  assert.equal(active.status, 200, JSON.stringify(active.body));
}

async function activateAndDeliver(token, ids, { complete = true } = {}) {
  const active = await api('POST', `/api/v1/projects/${ids.projectId}/transition`, {
    token,
    body: { status: 'ACTIVE' },
  });
  assert.equal(active.status, 200, JSON.stringify(active.body));
  if (complete) {
    const progress = await api('POST', `/api/v1/stages/${ids.stageId}/progress`, {
      token,
      body: { progress: 100 },
    });
    assert.equal(progress.status, 200, JSON.stringify(progress.body));
  }
  const delivered = await api('POST', `/api/v1/projects/${ids.projectId}/transition`, {
    token,
    body: { status: 'DELIVERED' },
  });
  assert.equal(delivered.status, 200, JSON.stringify(delivered.body));
}

async function summaryOf(token, projectId) {
  const response = await api('GET', `/api/v1/projects/${projectId}/financial-summary`, { token });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body;
}

if (process.argv[2] === 'restart') {
  const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  await check('persistencia: resumen financiero y estado sobreviven al reinicio de la API', async () => {
    const summary = await summaryOf(admin, ctx.projectId);
    assertSummary(
      summary,
      {
        saleAmount: '100000.00',
        saleTax: '16000.00',
        saleTotal: '116000.00',
        collected: '116000.00',
        receivable: '0.00',
        expenseCost: '30000.00',
        laborCost: '8000.00',
        directCost: '38000.00',
        budgetAmount: '60000.00',
        remainingCostEstimate: '20000.00',
        projectedCost: '58000.00',
        projectedMarginAmount: '42000.00',
        projectedMarginPct: '42.00',
        budgetVariance: '2000.00',
        financialStatus: 'PAID',
        finalMarginAmount: null,
      },
      'persistencia',
    );
    const project = await api('GET', `/api/v1/projects/${ctx.projectId}`, { token: admin });
    assert.equal(project.status, 200);
    assert.equal(project.body.status, ctx.expectedStatus);
  });
  console.log(failures === 0 ? '\nQA U07 restart: TODO OK' : `\nQA U07 restart: ${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
const supervisor = await login('supervisor@ioter.mx', SUPERVISOR_PASSWORD);
const finance = await login('finance@ioter.mx', FINANCE_PASSWORD);
const viewer = await login('viewer@ioter.mx', VIEWER_PASSWORD);

// Catalogo comun: plantilla de una etapa, categoria de gasto y trabajador con tarifa.
const template = await api('POST', '/api/v1/templates', {
  token: admin,
  body: { name: 'Plantilla U07', stages: [{ name: 'Fabricacion', weight: 5, position: 1 }] },
});
assert.equal(template.status, 201, JSON.stringify(template.body));
ctx.templateId = template.body.id;

// El catalogo de categorias no se trunca entre corridas: se usa un nombre unico.
const category = await api('POST', '/api/v1/expense-categories', {
  token: admin,
  body: { name: `Materiales U07 ${crypto.randomUUID().slice(0, 8)}` },
});
assert.equal(category.status, 201, JSON.stringify(category.body));
ctx.categoryId = category.body.id;

const worker = await api('POST', '/api/v1/workers', {
  token: admin,
  body: { name: 'Operario U07', specialty: 'Fabricacion' },
});
assert.equal(worker.status, 201, JSON.stringify(worker.body));
ctx.workerId = worker.body.id;
const rate = await api('POST', `/api/v1/workers/${ctx.workerId}/rates`, {
  token: admin,
  body: { effectiveFrom: dayOffset(-30), hourlyRate: '100.0000' },
});
assert.equal(rate.status, 201, JSON.stringify(rate.body));

// ---------------------------------------------------------------- Escenario principal
const main = await createProjectWithItem(
  admin,
  {
    name: 'Rentabilidad QA U07',
    saleAmount: '100000.00',
    saleTax: '16000.00',
    budgetAmount: '60000.00',
    remainingCostEstimate: '20000.00',
  },
  ctx.templateId,
);
ctx.projectId = main.projectId;
ctx.itemId = main.itemId;
ctx.stageId = main.stageId;
ctx.expectedStatus = 'ACTIVE';

await check('A. proyecto con anticipo, materiales, servicio y 80 horas', async () => {
  const active = await api('POST', `/api/v1/projects/${main.projectId}/transition`, {
    token: admin,
    body: { status: 'ACTIVE' },
  });
  assert.equal(active.status, 200, JSON.stringify(active.body));

  const payment = await api('POST', `/api/v1/projects/${main.projectId}/payments`, {
    token: admin,
    body: {
      clientRequestId: crypto.randomUUID(),
      amount: '58000.00',
      paidOn: today(),
      method: 'TRANSFER',
    },
  });
  assert.equal(payment.status, 201, JSON.stringify(payment.body));

  const materials = await api('POST', `/api/v1/projects/${main.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'Materiales',
      netAmount: '25000.00',
      taxAmount: '4000.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
      paidOn: today(),
    },
  });
  assert.equal(materials.status, 201, JSON.stringify(materials.body));

  const service = await api('POST', `/api/v1/projects/${main.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'Servicio externo',
      netAmount: '5000.00',
      taxAmount: '800.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
      paidOn: today(),
    },
  });
  assert.equal(service.status, 201, JSON.stringify(service.body));

  // 80 horas a 100.0000 MXN/h en diez jornadas de 480 minutos.
  for (let day = 12; day >= 3; day -= 1) {
    const entry = await api('POST', `/api/v1/projects/${main.projectId}/time-entries`, {
      token: admin,
      body: {
        clientRequestId: crypto.randomUUID(),
        workerId: ctx.workerId,
        workedOn: dayOffset(-day),
        minutes: 480,
        itemId: main.itemId,
        stageId: main.stageId,
      },
    });
    assert.equal(entry.status, 201, JSON.stringify(entry.body));
  }
});

await check('B. resumen financiero consolidado con importes exactos', async () => {
  const summary = await summaryOf(admin, main.projectId);
  ctx.expectedStatus = 'ACTIVE';
  assertSummary(
    summary,
    {
      projectId: main.projectId,
      saleAmount: '100000.00',
      saleTax: '16000.00',
      saleTotal: '116000.00',
      collected: '58000.00',
      receivable: '58000.00',
      expenseCost: '30000.00',
      laborCost: '8000.00',
      directCost: '38000.00',
      budgetAmount: '60000.00',
      remainingCostEstimate: '20000.00',
      projectedCost: '58000.00',
      projectedMarginAmount: '42000.00',
      projectedMarginPct: '42.00',
      budgetVariance: '2000.00',
      financialStatus: 'PARTIAL',
      currentDirectMarginAmount: '62000.00',
      finalMarginAmount: null,
    },
    'escenario principal',
  );
});

await check('C. pagar un gasto pendiente no cambia el costo directo', async () => {
  const pending = await api('POST', `/api/v1/projects/${main.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'Gasto pendiente de pago',
      netAmount: '500.00',
      taxAmount: '80.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
    },
  });
  assert.equal(pending.status, 201, JSON.stringify(pending.body));
  const before = await summaryOf(admin, main.projectId);
  assert.equal(before.expenseCost, '30500.00');
  const paid = await api('POST', `/api/v1/expenses/${pending.body.id}/mark-paid`, {
    token: finance,
    body: { paidOn: today() },
  });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  const after = await summaryOf(admin, main.projectId);
  assert.equal(after.expenseCost, '30500.00', 'el pago no altera el costo directo');
  assert.equal(after.directCost, '38500.00', 'el pago no altera el costo directo');
  // Se anula para continuar con el resto de actualizaciones sobre la base esperada.
  const voided = await api('POST', `/api/v1/expenses/${pending.body.id}/void`, {
    token: finance,
    body: { reason: 'Ajuste de escenario QA' },
  });
  assert.equal(voided.status, 200, JSON.stringify(voided.body));
  const restored = await summaryOf(admin, main.projectId);
  assert.equal(restored.expenseCost, '30000.00');
  assert.equal(restored.directCost, '38000.00');
});

await check('D. gasto adicional con IVA no recuperable recalcula margen', async () => {
  const expense = await api('POST', `/api/v1/projects/${main.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'Gasto adicional',
      netAmount: '1000.00',
      taxAmount: '160.00',
      nonRecoverableTax: '160.00',
      incurredOn: today(),
    },
  });
  assert.equal(expense.status, 201, JSON.stringify(expense.body));
  const summary = await summaryOf(admin, main.projectId);
  assertSummary(
    summary,
    {
      expenseCost: '31160.00',
      directCost: '39160.00',
      projectedCost: '59160.00',
      projectedMarginAmount: '40840.00',
      projectedMarginPct: '40.84',
      budgetVariance: '840.00',
    },
    'gasto adicional',
  );
  // Anulacion: restaura los valores sin eliminar el movimiento historico.
  const voided = await api('POST', `/api/v1/expenses/${expense.body.id}/void`, {
    token: finance,
    body: { reason: 'Anulacion de escenario QA' },
  });
  assert.equal(voided.status, 200, JSON.stringify(voided.body));
  const restored = await summaryOf(admin, main.projectId);
  assertSummary(
    restored,
    {
      expenseCost: '30000.00',
      directCost: '38000.00',
      projectedCost: '58000.00',
      projectedMarginAmount: '42000.00',
      projectedMarginPct: '42.00',
    },
    'tras anulacion',
  );
  const history = await api('GET', `/api/v1/projects/${main.projectId}/expenses?voided=true`, { token: finance });
  assert.equal(history.status, 200, JSON.stringify(history.body));
  assert.ok(
    history.body.items.some((e) => e.id === expense.body.id),
    'el gasto anulado conserva su registro historico',
  );
});

await check('E. cambiar la tarifa no altera costos laborales historicos', async () => {
  const newRate = await api('POST', `/api/v1/workers/${ctx.workerId}/rates`, {
    token: admin,
    body: { effectiveFrom: dayOffset(1), hourlyRate: '120.0000' },
  });
  assert.equal(newRate.status, 201, JSON.stringify(newRate.body));
  const summary = await summaryOf(admin, main.projectId);
  assert.equal(summary.laborCost, '8000.00', 'el costo laboral historico no se recalcula');
  assert.equal(summary.directCost, '38000.00');
});

await check('F. liquidacion del cliente no altera el margen directo', async () => {
  const payment = await api('POST', `/api/v1/projects/${main.projectId}/payments`, {
    token: admin,
    body: {
      clientRequestId: crypto.randomUUID(),
      amount: '58000.00',
      paidOn: today(),
      method: 'TRANSFER',
    },
  });
  assert.equal(payment.status, 201, JSON.stringify(payment.body));
  const summary = await summaryOf(admin, main.projectId);
  assertSummary(
    summary,
    {
      collected: '116000.00',
      receivable: '0.00',
      financialStatus: 'PAID',
      projectedMarginAmount: '42000.00',
      projectedMarginPct: '42.00',
    },
    'liquidacion',
  );
});

// ---------------------------------------------------------------- Casos limite
await check('G. proyecto sin movimientos: estimaciones ausentes en null', async () => {
  const empty = await createProjectWithItem(
    admin,
    { name: 'Sin movimientos U07', saleAmount: '50000.00', saleTax: '0.00' },
    ctx.templateId,
  );
  const summary = await summaryOf(admin, empty.projectId);
  assertSummary(
    summary,
    {
      collected: '0.00',
      receivable: '50000.00',
      expenseCost: '0.00',
      laborCost: '0.00',
      directCost: '0.00',
      budgetAmount: null,
      remainingCostEstimate: null,
      projectedCost: null,
      projectedMarginAmount: null,
      projectedMarginPct: null,
      budgetVariance: null,
      financialStatus: 'UNPAID',
      currentDirectMarginAmount: '50000.00',
      finalMarginAmount: null,
    },
    'sin movimientos',
  );
});

await check('H. proyecto sin presupuesto: budgetVariance null y estimacion en cero', async () => {
  const noBudget = await createProjectWithItem(
    admin,
    {
      name: 'Sin presupuesto U07',
      saleAmount: '20000.00',
      saleTax: '0.00',
      remainingCostEstimate: '0.00',
    },
    ctx.templateId,
  );
  const summary = await summaryOf(admin, noBudget.projectId);
  assertSummary(
    summary,
    {
      budgetAmount: null,
      remainingCostEstimate: '0.00',
      projectedCost: '0.00',
      projectedMarginAmount: '20000.00',
      projectedMarginPct: '100.00',
      budgetVariance: null,
    },
    'sin presupuesto',
  );
});

await check('I. venta neta cero: margen porcentual null', async () => {
  const zero = await createProjectWithItem(
    admin,
    { name: 'Venta cero U07', saleAmount: '0.00', saleTax: '0.00', remainingCostEstimate: '0.00' },
    ctx.templateId,
  );
  const summary = await summaryOf(admin, zero.projectId);
  assertSummary(
    summary,
    {
      projectedCost: '0.00',
      projectedMarginAmount: '0.00',
      projectedMarginPct: null,
      financialStatus: 'PAID',
    },
    'venta neta cero',
  );
});

await check('J. perdida proyectada: margenes negativos conservados', async () => {
  const loss = await createProjectWithItem(
    admin,
    {
      name: 'Perdida U07',
      saleAmount: '1000.00',
      saleTax: '0.00',
      remainingCostEstimate: '5000.00',
    },
    ctx.templateId,
  );
  await activateProject(admin, loss);
  const expense = await api('POST', `/api/v1/projects/${loss.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'Costo de la perdida',
      netAmount: '2000.00',
      taxAmount: '0.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
      paidOn: today(),
    },
  });
  assert.equal(expense.status, 201, JSON.stringify(expense.body));
  const summary = await summaryOf(admin, loss.projectId);
  assertSummary(
    summary,
    {
      directCost: '2000.00',
      projectedCost: '7000.00',
      projectedMarginAmount: '-6000.00',
      projectedMarginPct: '-600.00',
      currentDirectMarginAmount: '-1000.00',
    },
    'perdida proyectada',
  );
});

await check('K. gastos y horas anulados quedan fuera del costo; IVA parcial y partida cancelada se conservan', async () => {
  const mixed = await createProjectWithItem(
    admin,
    { name: 'Mezcla U07', saleAmount: '30000.00', saleTax: '0.00', remainingCostEstimate: '0.00' },
    ctx.templateId,
  );
  await activateProject(admin, mixed);
  // Gasto con IVA parcialmente recuperable: entra solo el no recuperable.
  const partial = await api('POST', `/api/v1/projects/${mixed.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'IVA parcial',
      netAmount: '1000.00',
      taxAmount: '160.00',
      nonRecoverableTax: '40.00',
      incurredOn: today(),
      paidOn: today(),
    },
  });
  assert.equal(partial.status, 201, JSON.stringify(partial.body));
  // Gasto en partida que luego se cancela: su costo historico se conserva.
  const cancelledItem = await api('POST', `/api/v1/projects/${mixed.projectId}/items`, {
    token: admin,
    body: { name: 'Partida cancelada', templateId: ctx.templateId },
  });
  assert.equal(cancelledItem.status, 201, JSON.stringify(cancelledItem.body));
  const onCancelled = await api('POST', `/api/v1/projects/${mixed.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'Costo de partida cancelada',
      netAmount: '500.00',
      taxAmount: '0.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
      paidOn: today(),
      itemId: cancelledItem.body.id,
    },
  });
  assert.equal(onCancelled.status, 201, JSON.stringify(onCancelled.body));
  const cancel = await api('POST', `/api/v1/items/${cancelledItem.body.id}/cancel`, {
    token: admin,
    body: { reason: 'Partida cancelada en QA' },
  });
  assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
  // La partida cancelada ya no admite nuevos cargos, pero conserva los previos.
  const rejected = await api('POST', `/api/v1/projects/${mixed.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'Cargo posterior a la cancelacion',
      netAmount: '10.00',
      taxAmount: '0.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
      paidOn: today(),
      itemId: cancelledItem.body.id,
    },
  });
  assert.equal(rejected.status, 409, JSON.stringify(rejected.body));
  // Gasto anulado: excluido del costo.
  const voidedExpense = await api('POST', `/api/v1/projects/${mixed.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'Gasto anulado',
      netAmount: '7000.00',
      taxAmount: '0.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
      paidOn: today(),
    },
  });
  assert.equal(voidedExpense.status, 201, JSON.stringify(voidedExpense.body));
  const voidExpense = await api('POST', `/api/v1/expenses/${voidedExpense.body.id}/void`, {
    token: finance,
    body: { reason: 'Anulacion QA' },
  });
  assert.equal(voidExpense.status, 200, JSON.stringify(voidExpense.body));
  // Hora anulada: excluida del costo laboral.
  const entry = await api('POST', `/api/v1/projects/${mixed.projectId}/time-entries`, {
    token: admin,
    body: {
      clientRequestId: crypto.randomUUID(),
      workerId: ctx.workerId,
      workedOn: dayOffset(-3),
      minutes: 60,
      itemId: mixed.itemId,
      stageId: mixed.stageId,
    },
  });
  assert.equal(entry.status, 201, JSON.stringify(entry.body));
  const voidEntry = await api('POST', `/api/v1/time-entries/${entry.body.id}/void`, {
    token: admin,
    body: { reason: 'Anulacion QA' },
  });
  assert.equal(voidEntry.status, 200, JSON.stringify(voidEntry.body));

  const summary = await summaryOf(admin, mixed.projectId);
  assertSummary(
    summary,
    {
      expenseCost: '1540.00',
      laborCost: '0.00',
      directCost: '1540.00',
      projectedCost: '1540.00',
    },
    'mezcla de gastos y horas',
  );
});

await check('L. multiples pagos, gastos y horas sin multiplicacion por joins', async () => {
  const multi = await createProjectWithItem(
    admin,
    { name: 'Multiples U07', saleAmount: '10000.00', saleTax: '0.00', remainingCostEstimate: '0.00' },
    ctx.templateId,
  );
  await activateProject(admin, multi);
  for (const amount of ['100.00', '200.00', '300.00']) {
    const payment = await api('POST', `/api/v1/projects/${multi.projectId}/payments`, {
      token: admin,
      body: { clientRequestId: crypto.randomUUID(), amount, paidOn: today(), method: 'CASH' },
    });
    assert.equal(payment.status, 201, JSON.stringify(payment.body));
    const expense = await api('POST', `/api/v1/projects/${multi.projectId}/expenses`, {
      token: finance,
      body: {
        clientRequestId: crypto.randomUUID(),
        categoryId: ctx.categoryId,
        description: `Gasto ${amount}`,
        netAmount: amount,
        taxAmount: '0.00',
        nonRecoverableTax: '0.00',
        incurredOn: today(),
        paidOn: today(),
      },
    });
    assert.equal(expense.status, 201, JSON.stringify(expense.body));
  }
  for (const day of [dayOffset(-4), dayOffset(-3), dayOffset(-2)]) {
    const entry = await api('POST', `/api/v1/projects/${multi.projectId}/time-entries`, {
      token: admin,
      body: {
        clientRequestId: crypto.randomUUID(),
        workerId: ctx.workerId,
        workedOn: day,
        minutes: 60,
        itemId: multi.itemId,
        stageId: multi.stageId,
      },
    });
    assert.equal(entry.status, 201, JSON.stringify(entry.body));
  }
  const summary = await summaryOf(admin, multi.projectId);
  assertSummary(
    summary,
    {
      collected: '600.00',
      receivable: '9400.00',
      expenseCost: '600.00',
      laborCost: '300.00',
      directCost: '900.00',
      projectedCost: '900.00',
      projectedMarginAmount: '9100.00',
    },
    'multiples movimientos',
  );
});

// ---------------------------------------------------------------- Cierre
const closing = await createProjectWithItem(
  admin,
  {
    name: 'Cierre U07',
    saleAmount: '100000.00',
    saleTax: '16000.00',
    budgetAmount: '60000.00',
    remainingCostEstimate: '20000.00',
  },
  ctx.templateId,
);

await check('M. cerrar proyecto incompleto se rechaza', async () => {
  const close = await api('POST', `/api/v1/projects/${closing.projectId}/transition`, {
    token: admin,
    body: { status: 'CLOSED' },
  });
  assert.equal(close.status, 409, JSON.stringify(close.body));
});

await check('N. entregar proyecto y rechazar cierre con saldo pendiente', async () => {
  await activateAndDeliver(admin, closing);
  const close = await api('POST', `/api/v1/projects/${closing.projectId}/transition`, {
    token: admin,
    body: { status: 'CLOSED' },
  });
  assert.equal(close.status, 409, JSON.stringify(close.body));
  assert.equal(close.body.code, 'PROJECT_NOT_SETTLED');
});

await check('O. cerrar con costo restante distinto de cero se rechaza', async () => {
  const payment = await api('POST', `/api/v1/projects/${closing.projectId}/payments`, {
    token: admin,
    body: {
      clientRequestId: crypto.randomUUID(),
      amount: '116000.00',
      paidOn: today(),
      method: 'TRANSFER',
    },
  });
  assert.equal(payment.status, 201, JSON.stringify(payment.body));
  const close = await api('POST', `/api/v1/projects/${closing.projectId}/transition`, {
    token: admin,
    body: { status: 'CLOSED' },
  });
  assert.equal(close.status, 409, JSON.stringify(close.body));
  assert.equal(close.body.code, 'PROJECT_REMAINING_ESTIMATE_NOT_ZERO');
});

await check('P. gasto pendiente bloquea el cierre; resuelto, el cierre procede', async () => {
  const expense = await api('POST', `/api/v1/projects/${closing.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'Gasto pendiente de cierre',
      netAmount: '1000.00',
      taxAmount: '160.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
    },
  });
  assert.equal(expense.status, 201, JSON.stringify(expense.body));
  const blocked = await api('POST', `/api/v1/projects/${closing.projectId}/transition`, {
    token: admin,
    body: { status: 'CLOSED' },
  });
  assert.equal(blocked.status, 409, JSON.stringify(blocked.body));
  assert.equal(blocked.body.code, 'PROJECT_PENDING_EXPENSES');
  const paid = await api('POST', `/api/v1/expenses/${expense.body.id}/mark-paid`, {
    token: finance,
    body: { paidOn: today() },
  });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  const estimate = await api('PATCH', `/api/v1/projects/${closing.projectId}/financial`, {
    token: finance,
    body: { remainingCostEstimate: '0.00' },
  });
  assert.equal(estimate.status, 200, JSON.stringify(estimate.body));
  const close = await api('POST', `/api/v1/projects/${closing.projectId}/transition`, {
    token: admin,
    body: { status: 'CLOSED' },
  });
  assert.equal(close.status, 200, JSON.stringify(close.body));
  ctx.expectedStatus = 'ACTIVE';
});

await check('Q. proyecto cerrado: estado, historial, resumen y bloqueos', async () => {
  const project = await api('GET', `/api/v1/projects/${closing.projectId}`, { token: admin });
  assert.equal(project.status, 200);
  assert.equal(project.body.status, 'CLOSED');
  assert.ok(project.body.closedAt, 'closedAt registrado');
  const events = await api('GET', `/api/v1/projects/${closing.projectId}/status-events`, { token: admin });
  assert.equal(events.status, 200, JSON.stringify(events.body));
  const closeEvent = events.body.find((e) => e.toStatus === 'CLOSED');
  assert.ok(closeEvent, 'evento de cierre registrado');
  const summary = await summaryOf(admin, closing.projectId);
  assert.equal(summary.collected, '116000.00');
  assert.equal(summary.receivable, '0.00');
  assert.equal(summary.expenseCost, '1000.00');
  assert.equal(summary.finalMarginAmount, '99000.00');
  // Movimientos incompatibles rechazados.
  const payment = await api('POST', `/api/v1/projects/${closing.projectId}/payments`, {
    token: admin,
    body: { clientRequestId: crypto.randomUUID(), amount: '1.00', paidOn: today(), method: 'CASH' },
  });
  assert.equal(payment.status, 409, JSON.stringify(payment.body));
  const expense = await api('POST', `/api/v1/projects/${closing.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'Gasto post cierre',
      netAmount: '10.00',
      taxAmount: '0.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
    },
  });
  assert.equal(expense.status, 409, JSON.stringify(expense.body));
  const entry = await api('POST', `/api/v1/projects/${closing.projectId}/time-entries`, {
    token: admin,
    body: {
      clientRequestId: crypto.randomUUID(),
      workerId: ctx.workerId,
      workedOn: today(),
      minutes: 60,
      itemId: closing.itemId,
      stageId: closing.stageId,
    },
  });
  assert.equal(entry.status, 409, JSON.stringify(entry.body));
  const change = await api('PATCH', `/api/v1/projects/${closing.projectId}/financial`, {
    token: finance,
    body: { remainingCostEstimate: '10.00' },
  });
  assert.equal(change.status, 409, JSON.stringify(change.body));
  const payments = await api('GET', `/api/v1/projects/${closing.projectId}/payments`, { token: admin });
  assert.equal(payments.status, 200);
  assert.equal(payments.body.total, 1, 'el cobro previo se conserva');
});

await check('R. reabrir: FINANCE y SUPERVISOR rechazados, ADMIN con motivo', async () => {
  const financeReopen = await api('POST', `/api/v1/projects/${closing.projectId}/transition`, {
    token: finance,
    body: { status: 'DELIVERED', reason: 'Intento FINANCE' },
  });
  assert.equal(financeReopen.status, 403, JSON.stringify(financeReopen.body));
  const supervisorReopen = await api('POST', `/api/v1/projects/${closing.projectId}/transition`, {
    token: supervisor,
    body: { status: 'DELIVERED', reason: 'Intento SUPERVISOR' },
  });
  assert.equal(supervisorReopen.status, 403, JSON.stringify(supervisorReopen.body));
  const withoutReason = await api('POST', `/api/v1/projects/${closing.projectId}/transition`, {
    token: admin,
    body: { status: 'DELIVERED' },
  });
  assert.equal(withoutReason.status, 400, JSON.stringify(withoutReason.body));
  assert.equal(withoutReason.body.code, 'REASON_REQUIRED');
  const reopen = await api('POST', `/api/v1/projects/${closing.projectId}/transition`, {
    token: admin,
    body: { status: 'DELIVERED', reason: 'Correccion de cierre autorizada' },
  });
  assert.equal(reopen.status, 200, JSON.stringify(reopen.body));
  const events = await api('GET', `/api/v1/projects/${closing.projectId}/status-events`, { token: admin });
  const closeEvent = events.body.find((e) => e.toStatus === 'CLOSED');
  const reopenEvent = events.body.find((e) => e.fromStatus === 'CLOSED' && e.toStatus === 'DELIVERED');
  assert.ok(closeEvent, 'historial de cierre conservado');
  assert.ok(reopenEvent, 'evento de reapertura registrado');
  assert.equal(reopenEvent.reason, 'Correccion de cierre autorizada');
  const payments = await api('GET', `/api/v1/projects/${closing.projectId}/payments`, { token: admin });
  assert.equal(payments.body.total, 1, 'los movimientos anteriores no se alteran');
});

await check('S. cierre con estimacion de costo restante desconocida se rechaza', async () => {
  const unknown = await createProjectWithItem(
    admin,
    { name: 'Estimacion desconocida U07', saleAmount: '100.00', saleTax: '0.00' },
    ctx.templateId,
  );
  await activateAndDeliver(admin, unknown);
  const close = await api('POST', `/api/v1/projects/${unknown.projectId}/transition`, {
    token: admin,
    body: { status: 'CLOSED' },
  });
  assert.equal(close.status, 409, JSON.stringify(close.body));
  assert.equal(close.body.code, 'PROJECT_NOT_SETTLED');
  const payment = await api('POST', `/api/v1/projects/${unknown.projectId}/payments`, {
    token: admin,
    body: { clientRequestId: crypto.randomUUID(), amount: '100.00', paidOn: today(), method: 'CASH' },
  });
  assert.equal(payment.status, 201, JSON.stringify(payment.body));
  const close2 = await api('POST', `/api/v1/projects/${unknown.projectId}/transition`, {
    token: admin,
    body: { status: 'CLOSED' },
  });
  assert.equal(close2.status, 409, JSON.stringify(close2.body));
  assert.equal(close2.body.code, 'PROJECT_REMAINING_ESTIMATE_UNKNOWN');
});

await check('T. cancelacion con cobros vigentes se rechaza', async () => {
  const cancel = await api('POST', `/api/v1/projects/${main.projectId}/transition`, {
    token: admin,
    body: { status: 'CANCELLED', reason: 'Intento de cancelacion' },
  });
  assert.equal(cancel.status, 409, JSON.stringify(cancel.body));
  assert.equal(cancel.body.code, 'PROJECT_HAS_PAYMENTS');
});

await check('U. cancelacion sin cobros conserva costos e historial', async () => {
  const orphan = await createProjectWithItem(
    admin,
    { name: 'Cancelable U07', saleAmount: '1000.00', saleTax: '0.00' },
    ctx.templateId,
  );
  const active = await api('POST', `/api/v1/projects/${orphan.projectId}/transition`, {
    token: admin,
    body: { status: 'ACTIVE' },
  });
  assert.equal(active.status, 200, JSON.stringify(active.body));
  const expense = await api('POST', `/api/v1/projects/${orphan.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'Costo de proyecto cancelado',
      netAmount: '250.00',
      taxAmount: '0.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
      paidOn: today(),
    },
  });
  assert.equal(expense.status, 201, JSON.stringify(expense.body));
  const cancel = await api('POST', `/api/v1/projects/${orphan.projectId}/transition`, {
    token: admin,
    body: { status: 'CANCELLED', reason: 'Cancelacion administrativa QA' },
  });
  assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
  const summary = await summaryOf(admin, orphan.projectId);
  assert.equal(summary.expenseCost, '250.00', 'los costos no se borran al cancelar');
  const expenses = await api('GET', `/api/v1/projects/${orphan.projectId}/expenses`, { token: finance });
  assert.equal(expenses.body.total, 1, 'el gasto historico se conserva');
});

// ---------------------------------------------------------------- Permisos
await check('V. resumen financiero: ADMIN y FINANCE 200, SUPERVISOR/VIEWER 403, sin sesion 401', async () => {
  assert.equal((await api('GET', `/api/v1/projects/${main.projectId}/financial-summary`, { token: admin })).status, 200);
  assert.equal((await api('GET', `/api/v1/projects/${main.projectId}/financial-summary`, { token: finance })).status, 200);
  assert.equal((await api('GET', `/api/v1/projects/${main.projectId}/financial-summary`, { token: supervisor })).status, 403);
  assert.equal((await api('GET', `/api/v1/projects/${main.projectId}/financial-summary`, { token: viewer })).status, 403);
  assert.equal((await api('GET', `/api/v1/projects/${main.projectId}/financial-summary`)).status, 401);
});

await check('W. listados operativos sin importes para SUPERVISOR y VIEWER', async () => {
  for (const token of [supervisor, viewer]) {
    const list = await api('GET', '/api/v1/projects?limit=5', { token });
    assert.equal(list.status, 200, JSON.stringify(list.body));
    for (const item of list.body.items) {
      assert.equal(item.saleAmount, undefined, 'sin importes en listados operativos');
      assert.equal(item.collected, undefined);
      assert.equal(item.budgetAmount, undefined);
    }
    const one = await api('GET', `/api/v1/projects/${main.projectId}`, { token });
    assert.equal(one.status, 200);
    assert.equal(one.body.saleAmount, undefined);
    assert.equal(one.body.collected, undefined);
  }
});

await check('X. cierre y reapertura reservados a ADMIN', async () => {
  const target = await createProjectWithItem(
    admin,
    { name: 'Permisos cierre U07', saleAmount: '0.00', saleTax: '0.00', remainingCostEstimate: '0.00' },
    ctx.templateId,
  );
  await activateAndDeliver(admin, target);
  const financeClose = await api('POST', `/api/v1/projects/${target.projectId}/transition`, {
    token: finance,
    body: { status: 'CLOSED' },
  });
  assert.equal(financeClose.status, 403, JSON.stringify(financeClose.body));
  const supervisorClose = await api('POST', `/api/v1/projects/${target.projectId}/transition`, {
    token: supervisor,
    body: { status: 'CLOSED' },
  });
  assert.equal(supervisorClose.status, 403, JSON.stringify(supervisorClose.body));
  const adminClose = await api('POST', `/api/v1/projects/${target.projectId}/transition`, {
    token: admin,
    body: { status: 'CLOSED' },
  });
  assert.equal(adminClose.status, 200, JSON.stringify(adminClose.body));
  const financeReopen = await api('POST', `/api/v1/projects/${target.projectId}/transition`, {
    token: finance,
    body: { status: 'DELIVERED', reason: 'Intento FINANCE' },
  });
  assert.equal(financeReopen.status, 403, JSON.stringify(financeReopen.body));
});

// ---------------------------------------------------------------- Concurrencia
await check('Y. cierre vs gasto concurrente: resultado serializable', async () => {
  const race = await createProjectWithItem(
    admin,
    {
      name: 'Carrera gasto U07',
      saleAmount: '1000.00',
      saleTax: '0.00',
      remainingCostEstimate: '0.00',
    },
    ctx.templateId,
  );
  await activateAndDeliver(admin, race);
  const payment = await api('POST', `/api/v1/projects/${race.projectId}/payments`, {
    token: admin,
    body: { clientRequestId: crypto.randomUUID(), amount: '1000.00', paidOn: today(), method: 'CASH' },
  });
  assert.equal(payment.status, 201, JSON.stringify(payment.body));
  const [close, expense] = await Promise.all([
    api('POST', `/api/v1/projects/${race.projectId}/transition`, {
      token: admin,
      body: { status: 'CLOSED' },
    }),
    api('POST', `/api/v1/projects/${race.projectId}/expenses`, {
      token: finance,
      body: {
        clientRequestId: crypto.randomUUID(),
        categoryId: ctx.categoryId,
        description: 'Gasto concurrente',
        netAmount: '100.00',
        taxAmount: '0.00',
        nonRecoverableTax: '0.00',
        incurredOn: today(),
      },
    }),
  ]);
  const project = await api('GET', `/api/v1/projects/${race.projectId}`, { token: admin });
  const summary = await summaryOf(admin, race.projectId);
  if (project.body.status === 'CLOSED') {
    assert.equal(close.status, 200, JSON.stringify(close.body));
    assert.equal(expense.status, 409, 'el gasto concurrente no se confirma despues del cierre');
    assert.equal(summary.expenseCost, '0.00');
  } else {
    assert.equal(expense.status, 201, JSON.stringify(expense.body));
    assert.equal(close.status, 409, JSON.stringify(close.body));
    assert.equal(close.body.code, 'PROJECT_PENDING_EXPENSES');
    assert.equal(summary.expenseCost, '100.00');
  }
});

await check('Z. cierre vs hora concurrente: ninguna hora queda confirmada despues del cierre', async () => {
  const race = await createProjectWithItem(
    admin,
    {
      name: 'Carrera horas U07',
      saleAmount: '1000.00',
      saleTax: '0.00',
      remainingCostEstimate: '0.00',
    },
    ctx.templateId,
  );
  await activateAndDeliver(admin, race);
  const payment = await api('POST', `/api/v1/projects/${race.projectId}/payments`, {
    token: admin,
    body: { clientRequestId: crypto.randomUUID(), amount: '1000.00', paidOn: today(), method: 'CASH' },
  });
  assert.equal(payment.status, 201, JSON.stringify(payment.body));
  const [close, entry] = await Promise.all([
    api('POST', `/api/v1/projects/${race.projectId}/transition`, {
      token: admin,
      body: { status: 'CLOSED' },
    }),
    api('POST', `/api/v1/projects/${race.projectId}/time-entries`, {
      token: admin,
      body: {
        clientRequestId: crypto.randomUUID(),
        workerId: ctx.workerId,
        workedOn: today(),
        minutes: 60,
        itemId: race.itemId,
        stageId: race.stageId,
      },
    }),
  ]);
  const project = await api('GET', `/api/v1/projects/${race.projectId}`, { token: admin });
  const summary = await summaryOf(admin, race.projectId);
  if (project.body.status === 'CLOSED') {
    assert.equal(entry.status, 409, 'no se confirman horas despues del cierre');
    assert.equal(summary.laborCost, '0.00');
    assert.equal(summary.collected, '1000.00');
    assert.equal(summary.receivable, '0.00');
  } else {
    assert.equal(entry.status, 201, JSON.stringify(entry.body));
    assert.equal(summary.laborCost, '100.00');
    assert.equal(close.status, 409);
  }
});

await check('AA. cierre vs anulacion de cobro concurrente', async () => {
  const race = await createProjectWithItem(
    admin,
    {
      name: 'Carrera anulacion U07',
      saleAmount: '1000.00',
      saleTax: '0.00',
      remainingCostEstimate: '0.00',
    },
    ctx.templateId,
  );
  await activateAndDeliver(admin, race);
  const payment = await api('POST', `/api/v1/projects/${race.projectId}/payments`, {
    token: admin,
    body: { clientRequestId: crypto.randomUUID(), amount: '1000.00', paidOn: today(), method: 'CASH' },
  });
  assert.equal(payment.status, 201, JSON.stringify(payment.body));
  const pendingExpense = await api('POST', `/api/v1/projects/${race.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'Gasto pendiente carrera',
      netAmount: '10.00',
      taxAmount: '0.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
    },
  });
  assert.equal(pendingExpense.status, 201, JSON.stringify(pendingExpense.body));
  const [close, voided] = await Promise.all([
    api('POST', `/api/v1/projects/${race.projectId}/transition`, {
      token: admin,
      body: { status: 'CLOSED' },
    }),
    api('POST', `/api/v1/payments/${payment.body.id}/void`, {
      token: admin,
      body: { reason: 'Anulacion concurrente QA' },
    }),
  ]);
  assert.equal(voided.status, 200, JSON.stringify(voided.body));
  assert.equal(close.status, 409, JSON.stringify(close.body));
  const project = await api('GET', `/api/v1/projects/${race.projectId}`, { token: admin });
  assert.notEqual(project.body.status, 'CLOSED', 'no queda cerrado con un cobro anulado');
  const summary = await summaryOf(admin, race.projectId);
  assert.equal(summary.collected, '0.00', 'el cobro anulado no cuenta como cobrado');
});

// ---------------------------------------------------------------- Idempotencia (U06)
await check('AB. idempotencia: replay, conflicto por payload distinto y operacion independiente', async () => {
  const target = await createProjectWithItem(
    admin,
    { name: 'Idempotencia U07', saleAmount: '0.00', saleTax: '0.00', remainingCostEstimate: '0.00' },
    ctx.templateId,
  );
  const active = await api('POST', `/api/v1/projects/${target.projectId}/transition`, {
    token: admin,
    body: { status: 'ACTIVE' },
  });
  assert.equal(active.status, 200, JSON.stringify(active.body));
  const key = crypto.randomUUID();
  const body = {
    clientRequestId: key,
    workerId: ctx.workerId,
    workedOn: dayOffset(-5),
    minutes: 60,
    itemId: target.itemId,
    stageId: target.stageId,
  };
  const first = await api('POST', `/api/v1/projects/${target.projectId}/time-entries`, { token: admin, body });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  const replay = await api('POST', `/api/v1/projects/${target.projectId}/time-entries`, { token: admin, body });
  assert.equal(replay.status, 200, JSON.stringify(replay.body));
  assert.equal(replay.body.id, first.body.id, 'replay devuelve el registro existente');
  const conflict = await api('POST', `/api/v1/projects/${target.projectId}/time-entries`, {
    token: admin,
    body: { ...body, minutes: 120 },
  });
  assert.equal(conflict.status, 409, JSON.stringify(conflict.body));
  assert.equal(conflict.body.code, 'IDEMPOTENCY_KEY_CONFLICT');
  const independent = await api('POST', `/api/v1/projects/${target.projectId}/time-entries`, {
    token: admin,
    body: { ...body, clientRequestId: crypto.randomUUID() },
  });
  assert.equal(independent.status, 201, JSON.stringify(independent.body));
  assert.notEqual(independent.body.id, first.body.id, 'clave nueva es operacion independiente');
  const entries = await api('GET', `/api/v1/projects/${target.projectId}/time-entries?voided=false`, { token: admin });
  assert.equal(entries.body.total, 2, `esperaba 2 registros vigentes, hay ${entries.body.total}`);
});

writeFileSync(CTX_FILE, JSON.stringify(ctx, null, 2));
console.log(failures === 0 ? '\nQA U07: TODO OK' : `\nQA U07: ${failures} fallo(s)`);
process.exit(failures === 0 ? 0 : 1);
