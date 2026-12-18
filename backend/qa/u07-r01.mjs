// QA U07-R01 — protección financiera de proyectos entregados (D-U07-01 y D-U07-02):
// en DELIVERED solo se actualiza la estimación de costo restante; la transición
// DELIVERED -> ACTIVE exige ADMIN y motivo obligatorio, con evento de transición.
// Gates A (campos financieros en DELIVERED), B (reapertura a producción),
// C (proyecto reabierto), D (regresión de cierre) y E (concurrencia).
// Uso: node qa/u07-r01.mjs            (recorrido completo)
//      node qa/u07-r01.mjs restart    (solo persistencia tras reiniciar la API)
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
const CTX_FILE = '/tmp/opencode/qa-u07-r01-ctx.json';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());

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
  return { projectId: project.body.id, itemId: item.body.id, stageId: stages.body[0].id };
}

/** Activa, completa la produccion y entrega el proyecto. */
async function activateAndDeliver(token, ids) {
  const active = await api('POST', `/api/v1/projects/${ids.projectId}/transition`, {
    token,
    body: { status: 'ACTIVE' },
  });
  assert.equal(active.status, 200, JSON.stringify(active.body));
  const progress = await api('POST', `/api/v1/stages/${ids.stageId}/progress`, {
    token,
    body: { progress: 100 },
  });
  assert.equal(progress.status, 200, JSON.stringify(progress.body));
  const delivered = await api('POST', `/api/v1/projects/${ids.projectId}/transition`, {
    token,
    body: { status: 'DELIVERED' },
  });
  assert.equal(delivered.status, 200, JSON.stringify(delivered.body));
}

async function financialOf(token, projectId) {
  const response = await api('GET', `/api/v1/projects/${projectId}`, { token });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body;
}

if (process.argv[2] === 'restart') {
  const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  await check('persistencia: proyecto reabierto en ACTIVE conserva importes y estado', async () => {
    const project = await financialOf(admin, ctx.reopenedProjectId);
    assert.equal(project.status, 'ACTIVE');
    assert.equal(project.saleAmount, '120000.00');
    assert.equal(project.remainingCostEstimate, '15000.00');
  });
  await check('persistencia: proyecto cerrado permanece cerrado e inmutable', async () => {
    const project = await financialOf(admin, ctx.closedProjectId);
    assert.equal(project.status, 'CLOSED');
    const patch = await api('PATCH', `/api/v1/projects/${ctx.closedProjectId}/financial`, {
      token: admin,
      body: { remainingCostEstimate: '5000.00' },
    });
    assert.equal(patch.status, 409, JSON.stringify(patch.body));
  });
  await check('persistencia: evento de reapertura conserva motivo, actor y fecha', async () => {
    const events = await api('GET', `/api/v1/projects/${ctx.reopenedProjectId}/status-events`, { token: admin });
    assert.equal(events.status, 200, JSON.stringify(events.body));
    const reopen = events.body.find((event) => event.toStatus === 'ACTIVE' && event.fromStatus === 'DELIVERED');
    assert.ok(reopen, 'no se encontro el evento de reapertura');
    assert.equal(reopen.fromStatus, 'DELIVERED');
    assert.equal(reopen.reason, 'Reapertura a produccion para ajuste de alcance');
    assert.ok(reopen.actorId, 'el evento no tiene actor');
    assert.ok(reopen.createdAt, 'el evento no tiene fecha');
  });
  console.log(failures === 0 ? '\nQA U07-R01 restart: TODO OK' : `\nQA U07-R01 restart: ${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
const supervisor = await login('supervisor@ioter.mx', SUPERVISOR_PASSWORD);
const finance = await login('finance@ioter.mx', FINANCE_PASSWORD);
const viewer = await login('viewer@ioter.mx', VIEWER_PASSWORD);

const template = await api('POST', '/api/v1/templates', {
  token: admin,
  body: { name: 'Plantilla U07-R01', stages: [{ name: 'Fabricacion', weight: 5, position: 1 }] },
});
assert.equal(template.status, 201, JSON.stringify(template.body));
ctx.templateId = template.body.id;

const category = await api('POST', '/api/v1/expense-categories', {
  token: admin,
  body: { name: `Materiales U07-R01 ${crypto.randomUUID().slice(0, 8)}` },
});
assert.equal(category.status, 201, JSON.stringify(category.body));
ctx.categoryId = category.body.id;

// ---------------------------------------------------------------- Gate A
const protectedProject = await createProjectWithItem(
  admin,
  {
    name: 'Entregado protegido U07-R01',
    saleAmount: '100000.00',
    saleTax: '16000.00',
    budgetAmount: '60000.00',
    remainingCostEstimate: '20000.00',
  },
  ctx.templateId,
);
await activateAndDeliver(admin, protectedProject);

await check('A.1 DELIVERED: actualizar remainingCostEstimate esta permitido', async () => {
  const response = await api('PATCH', `/api/v1/projects/${protectedProject.projectId}/financial`, {
    token: finance,
    body: { remainingCostEstimate: '15000.00' },
  });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.remainingCostEstimate, '15000.00');
});

await check('A.2 DELIVERED: modificar saleAmount es rechazado', async () => {
  const response = await api('PATCH', `/api/v1/projects/${protectedProject.projectId}/financial`, {
    token: finance,
    body: { saleAmount: '999999.00' },
  });
  assert.equal(response.status, 409, JSON.stringify(response.body));
  assert.equal(response.body.code, 'PROJECT_FINANCIAL_LOCKED');
  const project = await financialOf(finance, protectedProject.projectId);
  assert.equal(project.saleAmount, '100000.00', 'saleAmount no debe cambiar');
});

await check('A.3 DELIVERED: modificar saleTax es rechazado', async () => {
  const response = await api('PATCH', `/api/v1/projects/${protectedProject.projectId}/financial`, {
    token: finance,
    body: { saleTax: '25000.00' },
  });
  assert.equal(response.status, 409, JSON.stringify(response.body));
  const project = await financialOf(finance, protectedProject.projectId);
  assert.equal(project.saleTax, '16000.00', 'saleTax no debe cambiar');
});

await check('A.4 DELIVERED: modificar budgetAmount es rechazado', async () => {
  const response = await api('PATCH', `/api/v1/projects/${protectedProject.projectId}/financial`, {
    token: finance,
    body: { budgetAmount: '1.00' },
  });
  assert.equal(response.status, 409, JSON.stringify(response.body));
  const project = await financialOf(finance, protectedProject.projectId);
  assert.equal(project.budgetAmount, '60000.00', 'budgetAmount no debe cambiar');
});

await check('A.5 DELIVERED: estimacion junto con campo prohibido se rechaza completo', async () => {
  const response = await api('PATCH', `/api/v1/projects/${protectedProject.projectId}/financial`, {
    token: finance,
    body: { remainingCostEstimate: '14000.00', saleAmount: '888888.00' },
  });
  assert.equal(response.status, 409, JSON.stringify(response.body));
  const project = await financialOf(finance, protectedProject.projectId);
  assert.equal(project.remainingCostEstimate, '15000.00', 'no debe aplicarse actualizacion parcial');
  assert.equal(project.saleAmount, '100000.00', 'no debe aplicarse actualizacion parcial');
});

await check('A.6 DELIVERED: el resumen financiero se consulta para ADMIN y FINANCE', async () => {
  for (const [label, token] of [
    ['ADMIN', admin],
    ['FINANCE', finance],
  ]) {
    const response = await api('GET', `/api/v1/projects/${protectedProject.projectId}/financial-summary`, { token });
    assert.equal(response.status, 200, `${label}: ${JSON.stringify(response.body)}`);
    assert.equal(response.body.saleAmount, '100000.00');
    assert.equal(response.body.remainingCostEstimate, '15000.00');
  }
  for (const [label, token] of [
    ['SUPERVISOR', supervisor],
    ['VIEWER', viewer],
  ]) {
    const response = await api('GET', `/api/v1/projects/${protectedProject.projectId}/financial-summary`, { token });
    assert.equal(response.status, 403, `${label}: ${JSON.stringify(response.body)}`);
  }
});

await check('A.7 DELIVERED: se admiten cobros y gastos autorizados', async () => {
  const payment = await api('POST', `/api/v1/projects/${protectedProject.projectId}/payments`, {
    token: finance,
    body: { clientRequestId: crypto.randomUUID(), amount: '50000.00', paidOn: today(), method: 'TRANSFER' },
  });
  assert.equal(payment.status, 201, JSON.stringify(payment.body));
  const expense = await api('POST', `/api/v1/projects/${protectedProject.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'Materiales en entrega',
      netAmount: '1000.00',
      taxAmount: '160.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
      paidOn: today(),
    },
  });
  assert.equal(expense.status, 201, JSON.stringify(expense.body));
});

// ---------------------------------------------------------------- Gate B
await check('B.1 DELIVERED -> ACTIVE: ADMIN sin motivo es rechazado', async () => {
  const response = await api('POST', `/api/v1/projects/${protectedProject.projectId}/transition`, {
    token: admin,
    body: { status: 'ACTIVE' },
  });
  assert.equal(response.status, 400, JSON.stringify(response.body));
  assert.equal(response.body.code, 'REASON_REQUIRED');
});

await check('B.2 DELIVERED -> ACTIVE: ADMIN con motivo vacio es rechazado', async () => {
  const response = await api('POST', `/api/v1/projects/${protectedProject.projectId}/transition`, {
    token: admin,
    body: { status: 'ACTIVE', reason: '   ' },
  });
  assert.equal(response.status, 400, JSON.stringify(response.body));
  assert.equal(response.body.code, 'REASON_REQUIRED');
});

await check('B.3 DELIVERED -> ACTIVE: FINANCE es rechazado', async () => {
  const response = await api('POST', `/api/v1/projects/${protectedProject.projectId}/transition`, {
    token: finance,
    body: { status: 'ACTIVE', reason: 'Reapertura no autorizada' },
  });
  assert.equal(response.status, 403, JSON.stringify(response.body));
});

await check('B.4 DELIVERED -> ACTIVE: SUPERVISOR es rechazado', async () => {
  const response = await api('POST', `/api/v1/projects/${protectedProject.projectId}/transition`, {
    token: supervisor,
    body: { status: 'ACTIVE', reason: 'Reapertura no autorizada' },
  });
  assert.equal(response.status, 403, JSON.stringify(response.body));
});

await check('B.5 DELIVERED -> ACTIVE: VIEWER es rechazado', async () => {
  const response = await api('POST', `/api/v1/projects/${protectedProject.projectId}/transition`, {
    token: viewer,
    body: { status: 'ACTIVE', reason: 'Reapertura no autorizada' },
  });
  assert.equal(response.status, 403, JSON.stringify(response.body));
});

await check('B.6 DELIVERED -> ACTIVE: ADMIN con motivo valido reabre a produccion', async () => {
  const response = await api('POST', `/api/v1/projects/${protectedProject.projectId}/transition`, {
    token: admin,
    body: { status: 'ACTIVE', reason: 'Reapertura a produccion para ajuste de alcance' },
  });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.status, 'ACTIVE');
  const project = await financialOf(admin, protectedProject.projectId);
  assert.equal(project.status, 'ACTIVE');
});

await check('B.7 el evento de reapertura registra motivo, actor y fecha', async () => {
  const events = await api('GET', `/api/v1/projects/${protectedProject.projectId}/status-events`, { token: admin });
  assert.equal(events.status, 200, JSON.stringify(events.body));
  const reopen = events.body.find((event) => event.toStatus === 'ACTIVE' && event.fromStatus === 'DELIVERED');
  assert.ok(reopen, 'no se encontro el evento de reapertura');
  assert.equal(reopen.fromStatus, 'DELIVERED');
  assert.equal(reopen.reason, 'Reapertura a produccion para ajuste de alcance');
  assert.ok(reopen.actorId, 'el evento no tiene actor');
  assert.ok(reopen.createdAt, 'el evento no tiene fecha');
  const delivered = events.body.find((event) => event.toStatus === 'DELIVERED');
  assert.ok(delivered, 'el historial de entrega se conserva');
});

// ---------------------------------------------------------------- Gate C
ctx.reopenedProjectId = protectedProject.projectId;

await check('C.1 proyecto reabierto: la modificacion financiera autorizada se aplica', async () => {
  const response = await api('PATCH', `/api/v1/projects/${protectedProject.projectId}/financial`, {
    token: finance,
    body: { saleAmount: '120000.00' },
  });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.saleAmount, '120000.00');
});

await check('C.2 proyecto reabierto: la auditoria before/after se conserva', async () => {
  const changes = await api('GET', `/api/v1/projects/${protectedProject.projectId}/financial-changes`, {
    token: finance,
  });
  assert.equal(changes.status, 200, JSON.stringify(changes.body));
  const entry = changes.body.find((change) => change.after?.saleAmount === '120000.00');
  assert.ok(entry, 'no se encontro la auditoria del cambio de venta');
  assert.equal(entry.before?.saleAmount, '100000.00');
  assert.ok(entry.actorId, 'la auditoria no tiene actor');
  assert.ok(entry.changedAt, 'la auditoria no tiene fecha');
});

await check('C.3 proyecto reabierto: el historial de entrega y reapertura se conserva', async () => {
  const events = await api('GET', `/api/v1/projects/${protectedProject.projectId}/status-events`, { token: admin });
  assert.equal(events.status, 200, JSON.stringify(events.body));
  const statuses = events.body.map((event) => event.toStatus);
  assert.ok(statuses.includes('DRAFT'));
  assert.ok(statuses.includes('ACTIVE'));
  assert.ok(statuses.includes('DELIVERED'));
  assert.ok(statuses.includes('ACTIVE'), 'debe conservarse la reapertura');
});

// ---------------------------------------------------------------- Gate D
const closingProject = await createProjectWithItem(
  admin,
  {
    name: 'Cierre protegido U07-R01',
    saleAmount: '100000.00',
    saleTax: '0.00',
    budgetAmount: '0.00',
    remainingCostEstimate: '1000.00',
  },
  ctx.templateId,
);
await activateAndDeliver(admin, closingProject);

await check('D.1 cierre: liquidar saldo, pagar gastos y estimacion en cero', async () => {
  const estimate = await api('PATCH', `/api/v1/projects/${closingProject.projectId}/financial`, {
    token: finance,
    body: { remainingCostEstimate: '0.00' },
  });
  assert.equal(estimate.status, 200, JSON.stringify(estimate.body));
  const expense = await api('POST', `/api/v1/projects/${closingProject.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'Gasto por pagar',
      netAmount: '1000.00',
      taxAmount: '0.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
    },
  });
  assert.equal(expense.status, 201, JSON.stringify(expense.body));
  const paid = await api('POST', `/api/v1/expenses/${expense.body.id}/mark-paid`, {
    token: finance,
    body: { paidOn: today() },
  });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  const payment = await api('POST', `/api/v1/projects/${closingProject.projectId}/payments`, {
    token: finance,
    body: { clientRequestId: crypto.randomUUID(), amount: '100000.00', paidOn: today(), method: 'TRANSFER' },
  });
  assert.equal(payment.status, 201, JSON.stringify(payment.body));
  const close = await api('POST', `/api/v1/projects/${closingProject.projectId}/transition`, {
    token: admin,
    body: { status: 'CLOSED' },
  });
  assert.equal(close.status, 200, JSON.stringify(close.body));
  assert.equal(close.body.status, 'CLOSED');
  const project = await financialOf(admin, closingProject.projectId);
  assert.equal(project.status, 'CLOSED');
});

await check('D.2 cierre: el proyecto cerrado permanece protegido', async () => {
  ctx.closedProjectId = closingProject.projectId;
  for (const body of [
    { remainingCostEstimate: '5000.00' },
    { saleAmount: '1.00' },
    { saleTax: '1.00' },
    { budgetAmount: '1.00' },
  ]) {
    const response = await api('PATCH', `/api/v1/projects/${closingProject.projectId}/financial`, {
      token: admin,
      body,
    });
    assert.equal(response.status, 409, `${JSON.stringify(body)} -> ${JSON.stringify(response.body)}`);
  }
  const payment = await api('POST', `/api/v1/projects/${closingProject.projectId}/payments`, {
    token: finance,
    body: { clientRequestId: crypto.randomUUID(), amount: '1.00', paidOn: today(), method: 'CASH' },
  });
  assert.equal(payment.status, 409, JSON.stringify(payment.body));
  const expense = await api('POST', `/api/v1/projects/${closingProject.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      description: 'Gasto posterior al cierre',
      netAmount: '1.00',
      taxAmount: '0.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
    },
  });
  assert.equal(expense.status, 409, JSON.stringify(expense.body));
  const project = await financialOf(admin, closingProject.projectId);
  assert.equal(project.status, 'CLOSED');
});

// ---------------------------------------------------------------- Gate E
const raceProject = await createProjectWithItem(
  admin,
  {
    name: 'Carrera U07-R01',
    saleAmount: '50000.00',
    saleTax: '0.00',
    budgetAmount: '0.00',
    remainingCostEstimate: '0.00',
  },
  ctx.templateId,
);
await activateAndDeliver(admin, raceProject);

await check('E.1 concurrencia: actualizacion financiera contra transicion de estado', async () => {
  const [patch, transition] = await Promise.all([
    api('PATCH', `/api/v1/projects/${raceProject.projectId}/financial`, {
      token: finance,
      body: { saleAmount: '111111.00' },
    }),
    api('POST', `/api/v1/projects/${raceProject.projectId}/transition`, {
      token: admin,
      body: { status: 'ACTIVE', reason: 'Reapertura concurrente' },
    }),
  ]);
  assert.equal(transition.status, 200, JSON.stringify(transition.body));
  const project = await financialOf(admin, raceProject.projectId);
  assert.equal(project.status, 'ACTIVE', 'la transicion a ACTIVE debe consolidarse');
  if (patch.status === 200) {
    // La actualizacion solo procede si la transicion ya se consolido: la auditoria
    // debe ser posterior al evento de reapertura.
    assert.equal(project.saleAmount, '111111.00', 'el cambio aprobado debe aplicarse');
    const events = await api('GET', `/api/v1/projects/${raceProject.projectId}/status-events`, { token: admin });
    const reopen = events.body.find((event) => event.toStatus === 'ACTIVE' && event.fromStatus === 'DELIVERED');
    const changes = await api('GET', `/api/v1/projects/${raceProject.projectId}/financial-changes`, {
      token: finance,
    });
    const change = changes.body.find((item) => item.after?.saleAmount === '111111.00');
    assert.ok(reopen && change, 'deben existir evento y auditoria');
    assert.ok(
      Date.parse(change.changedAt) >= Date.parse(reopen.createdAt),
      `la auditoria (${change.changedAt}) es anterior al evento (${reopen.createdAt})`,
    );
  } else {
    assert.equal(patch.status, 409, JSON.stringify(patch.body));
    assert.equal(project.saleAmount, '50000.00', 'un campo prohibido no debe cambiar');
  }
});

writeFileSync(CTX_FILE, JSON.stringify(ctx, null, 2));
console.log(failures === 0 ? '\nQA U07-R01: TODO OK' : `\nQA U07-R01: ${failures} fallo(s)`);
process.exit(failures === 0 ? 0 : 1);
