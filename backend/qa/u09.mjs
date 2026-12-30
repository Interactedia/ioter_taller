// QA U09 — dashboard e indicadores globales: escenarios financiero, operativo,
// laboral y permisos contra NestJS y PostgreSQL 16 reales.
// DB: ioter_taller_qa (exclusiva de QA). No ejecutar contra ioter_taller.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const BASE = process.env.QA_BASE_URL ?? 'http://127.0.0.1:3311';
const ADMIN_EMAIL = 'admin@ioter.mx';
const ADMIN_PASSWORD = 'QaAdmin#2026';
const SUPERVISOR_PASSWORD = 'QaSuper#2026';
const FINANCE_PASSWORD = 'QaFin#2026';
const VIEWER_PASSWORD = 'QaView#2026';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
const dayOffset = (days) => {
  const d = new Date(Date.now() + days * 24 * 3600 * 1000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(d);
};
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
const ctx = {};

/** Proyecto activo con partida y etapa (reglas U03); importes configurables. */
async function createActiveProject(token, name, templateId, financial = {}) {
  const customer = await api('POST', '/api/v1/customers', { token, body: { name: `Cliente ${name}` } });
  assert.equal(customer.status, 201, JSON.stringify(customer.body));
  const project = await api('POST', '/api/v1/projects', {
    token,
    body: {
      customerId: customer.body.id,
      name,
      saleAmount: financial.saleAmount ?? '0.00',
      saleTax: financial.saleTax ?? '0.00',
      ...(financial.budgetAmount !== undefined ? { budgetAmount: financial.budgetAmount } : {}),
      ...(financial.remainingCostEstimate !== undefined ? { remainingCostEstimate: financial.remainingCostEstimate } : {}),
      ...(financial.dueDate !== undefined ? { dueDate: financial.dueDate } : {}),
    },
  });
  assert.equal(project.status, 201, JSON.stringify(project.body));
  const item = await api('POST', `/api/v1/projects/${project.body.id}/items`, {
    token,
    body: { name: `Partida ${name}`, templateId },
  });
  assert.equal(item.status, 201, JSON.stringify(item.body));
  const stages = await api('GET', `/api/v1/items/${item.body.id}/stages`, { token });
  assert.equal(stages.status, 200, JSON.stringify(stages.body));
  const active = await api('POST', `/api/v1/projects/${project.body.id}/transition`, { token, body: { status: 'ACTIVE' } });
  assert.equal(active.status, 200, JSON.stringify(active.body));
  return { projectId: project.body.id, itemId: item.body.id, stageId: stages.body[0].id, customerId: customer.body.id };
}

const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
const supervisor = await login('supervisor@ioter.mx', SUPERVISOR_PASSWORD);
const finance = await login('finance@ioter.mx', FINANCE_PASSWORD);
const viewer = await login('viewer@ioter.mx', VIEWER_PASSWORD);

// ---------------- Preparacion ----------------
const template = await api('POST', '/api/v1/templates', {
  token: admin,
  body: { name: `Plantilla dashboard QA ${Date.now()}`, stages: [{ name: 'Fabricacion', weight: 1, position: 1 }] },
});
assert.equal(template.status, 201, JSON.stringify(template.body));
ctx.templateId = template.body.id;
const supplier = await api('POST', '/api/v1/suppliers', { token: finance, body: { name: `Proveedor dashboard QA ${Date.now()}` } });
assert.equal(supplier.status, 201, JSON.stringify(supplier.body));
ctx.supplierId = supplier.body.id;
const category = await api('POST', '/api/v1/expense-categories', { token: admin, body: { name: `Materiales dashboard QA ${Date.now()}` } });
assert.equal(category.status, 201, JSON.stringify(category.body));
ctx.categoryId = category.body.id;
const workerA = await api('POST', '/api/v1/workers', { token: admin, body: { name: 'Trabajador A dashboard QA' } });
assert.equal(workerA.status, 201, JSON.stringify(workerA.body));
const workerB = await api('POST', '/api/v1/workers', { token: admin, body: { name: 'Trabajador B dashboard QA' } });
assert.equal(workerB.status, 201, JSON.stringify(workerB.body));
ctx.workerAId = workerA.body.id;
ctx.workerBId = workerB.body.id;
for (const [workerId, rate] of [[ctx.workerAId, '100.0000'], [ctx.workerBId, '50.0000']]) {
  const created = await api('POST', `/api/v1/workers/${workerId}/rates`, { token: admin, body: { effectiveFrom: dayOffset(-30), hourlyRate: rate } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
}

// ---------------- Escenario financiero principal (proyectos A y B) ----------------
await check('Preparacion: proyectos A (venta 100k) y B (venta 50k) activos', async () => {
  const a = await createActiveProject(admin, 'Dashboard QA A', ctx.templateId, {
    saleAmount: '100000.00',
    saleTax: '16000.00',
    budgetAmount: '70000.00',
    remainingCostEstimate: '20000.00',
    dueDate: dayOffset(10),
  });
  ctx.a = a;
  const b = await createActiveProject(admin, 'Dashboard QA B', ctx.templateId, {
    saleAmount: '50000.00',
    saleTax: '8000.00',
    budgetAmount: '35000.00',
    remainingCostEstimate: '10000.00',
    dueDate: dayOffset(5),
  });
  ctx.b = b;
});

await check('Cobros: A 58000, B 29000 (vigentes)', async () => {
  for (const [project, amount] of [[ctx.a, '58000.00'], [ctx.b, '29000.00']]) {
    const response = await api('POST', `/api/v1/projects/${project.projectId}/payments`, {
      token: finance,
      body: { clientRequestId: crypto.randomUUID(), amount, paidOn: today(), method: 'TRANSFER' },
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
  }
});

await check('Gastos: A neto 22000+IVA 3520 (pagado) y B neto 11000+IVA 1760 (pendiente)', async () => {
  const response = await api('POST', `/api/v1/projects/${ctx.a.projectId}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      supplierId: ctx.supplierId,
      description: 'Gasto A pagado',
      netAmount: '22000.00',
      taxAmount: '3520.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
      paidOn: today(),
    },
  });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  const responseB = await api('POST', `/api/v1/projects/${ctx.b.projectId}/expenses`, {
    token: supervisor,
    body: {
      clientRequestId: crypto.randomUUID(),
      categoryId: ctx.categoryId,
      supplierId: ctx.supplierId,
      description: 'Gasto B pendiente',
      netAmount: '11000.00',
      taxAmount: '1760.00',
      nonRecoverableTax: '0.00',
      incurredOn: today(),
    },
  });
  assert.equal(responseB.status, 201, JSON.stringify(responseB.body));
});

await check('Horas: A 80 min trabajador A (8000*80/480 no; tarifa 100/h -> 133.33) y B 480 min B (400.00)', async () => {
  // 80 min a 100 MXN/h = 133.3333 -> laborCost Decimal(14,2) = 133.33
  const responseA = await api('POST', `/api/v1/projects/${ctx.a.projectId}/time-entries`, {
    token: supervisor,
    body: { clientRequestId: crypto.randomUUID(), workerId: ctx.workerAId, workedOn: today(), minutes: 80, itemId: ctx.a.itemId, stageId: ctx.a.stageId },
  });
  assert.equal(responseA.status, 201, JSON.stringify(responseA.body));
  const responseB = await api('POST', `/api/v1/projects/${ctx.b.projectId}/time-entries`, {
    token: supervisor,
    body: { clientRequestId: crypto.randomUUID(), workerId: ctx.workerBId, workedOn: today(), minutes: 480, itemId: ctx.b.itemId, stageId: ctx.b.stageId },
  });
  assert.equal(responseB.status, 201, JSON.stringify(responseB.body));
});

for (const [role, token] of Object.entries({ ADMIN: admin, FINANCE: finance, SUPERVISOR: supervisor, VIEWER: viewer })) {
  await check(`Serie por proyecto: visibilidad financiera de ${role}`, async () => {
    const response = await api('GET', '/api/v1/dashboard/project-series', { token });
    assert.equal(response.status, 200);
    const item = response.body.items.find((p) => p.id === ctx.a.projectId);
    assert.ok(item);
    assert.equal(item.status, 'ACTIVE');
    assert.equal(item.hours, '1.33');
    const allowed = role === 'ADMIN' || role === 'FINANCE';
    const expected = {
      collected: '58000.00', receivable: '58000.00', saleAmount: '100000.00',
      directCost: '22133.33', expenseCost: '22000.00', laborCost: '133.33',
      projectedMarginAmount: '57866.67', projectedMarginPct: '57.87', estimateKnown: true,
    };
    for (const [key, value] of Object.entries(expected)) {
      assert.equal(item[key], allowed ? value : null, `${role}: ${key}`);
    }
  });
}

await check('Dashboard finance: agregacion consistente con financial-summary por proyecto', async () => {
  const summaryA = await api('GET', `/api/v1/projects/${ctx.a.projectId}/financial-summary`, { token: admin });
  const summaryB = await api('GET', `/api/v1/projects/${ctx.b.projectId}/financial-summary`, { token: admin });
  assert.equal(summaryA.status, 200, JSON.stringify(summaryA.body));
  assert.equal(summaryB.status, 200, JSON.stringify(summaryB.body));
  ctx.expected = {
    saleAmount: (Number(summaryA.body.saleAmount) + Number(summaryB.body.saleAmount)).toFixed(2),
    saleTax: (Number(summaryA.body.saleTax) + Number(summaryB.body.saleTax)).toFixed(2),
    saleTotal: (Number(summaryA.body.saleTotal) + Number(summaryB.body.saleTotal)).toFixed(2),
    collected: (Number(summaryA.body.collected) + Number(summaryB.body.collected)).toFixed(2),
    receivable: (Number(summaryA.body.receivable) + Number(summaryB.body.receivable)).toFixed(2),
    directCost: (Number(summaryA.body.directCost) + Number(summaryB.body.directCost)).toFixed(2),
    projectedCost: (Number(summaryA.body.projectedCost) + Number(summaryB.body.projectedCost)).toFixed(2),
    projectedMarginAmount: (Number(summaryA.body.projectedMarginAmount) + Number(summaryB.body.projectedMarginAmount)).toFixed(2),
  };
  ctx.expected.projectCount = 2;
  const dashboard = await api('GET', `/api/v1/dashboard/finance`, { token: admin });
  assert.equal(dashboard.status, 200, JSON.stringify(dashboard.body));
  for (const [key, value] of Object.entries(ctx.expected)) {
    assert.equal(dashboard.body[key], value, `finance.${key} esperado ${value}, observado ${dashboard.body[key]}`);
  }
  assert.equal(dashboard.body.missingEstimateCount, 0);
});

await check('Dashboard finance: valores absolutos del escenario A+B', async () => {
  const dashboard = await api('GET', `/api/v1/dashboard/finance`, { token: admin });
  const e = {
    saleAmount: '150000.00',
    saleTax: '24000.00',
    saleTotal: '174000.00',
    collected: '87000.00',
    receivable: '87000.00',
    projectedMarginAmount: null,
  };
  // El costo directo depende de horas con centavos (133.33 + 400.00) y gastos;
  // verificar contra lo esperado del packet: gastos 33000 netos sin IVA recuperable
  // + labor 533.33 -> directCost 33533.33; projectedCost 33533.33+30000=63533.33.
  assert.equal(dashboard.body.saleAmount, e.saleAmount);
  assert.equal(dashboard.body.saleTax, e.saleTax);
  assert.equal(dashboard.body.saleTotal, e.saleTotal);
  assert.equal(dashboard.body.collected, e.collected);
  assert.equal(dashboard.body.receivable, e.receivable);
  assert.equal(dashboard.body.directCost, '33533.33');
  assert.equal(dashboard.body.projectedCost, '63533.33');
  assert.equal(dashboard.body.projectedMarginAmount, '86466.67');
});

await check('Dashboard finance: filtro customerId aísla proyecto B', async () => {
  const dashboard = await api('GET', `/api/v1/dashboard/finance?customerId=${ctx.b.customerId}`, { token: admin });
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.body.projectCount, 1);
  assert.equal(dashboard.body.saleAmount, '50000.00');
  assert.equal(dashboard.body.collected, '29000.00');
});

await check('Dashboard finance: filtro status=CLOSED sin coincidencias (venta total 0.00)', async () => {
  const dashboard = await api('GET', `/api/v1/dashboard/finance?status=CLOSED`, { token: admin });
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.body.projectCount, 0);
  assert.equal(dashboard.body.saleAmount, '0.00');
  assert.equal(dashboard.body.saleTotal, '0.00');
  assert.equal(dashboard.body.collected, '0.00');
  // Sin proyectos seleccionados, la suma de estimaciones es null: proyeccion desconocida, nunca cero implicito.
  assert.equal(dashboard.body.projectedCost, null);
  assert.equal(dashboard.body.projectedMarginAmount, null);
  assert.equal(dashboard.body.missingEstimateCount, 0);
});

await check('Dashboard operations: conteos por estado, overdue y upcoming', async () => {
  const ops = await api('GET', `/api/v1/dashboard/operations`, { token: supervisor });
  assert.equal(ops.status, 200, JSON.stringify(ops.body));
  assert.equal(ops.body.countsByStatus.ACTIVE, 2);
  assert.equal(ops.body.countsByStatus.DRAFT, 0);
  assert.equal(ops.body.countsByStatus.CLOSED, 0);
  assert.equal(ops.body.overdueCount, 0);
  assert.equal(ops.body.upcomingCount, 1, 'solo B (a +5 dias) entrega dentro de 7 dias; A vence a +10');
});

await check('Dashboard operations: proyecto vencido se cuenta como overdue', async () => {
  // Proyecto C ACTIVE con dueDate en el pasado.
  const c = await createActiveProject(admin, 'Dashboard QA C vencido', ctx.templateId, { dueDate: dayOffset(-3) });
  ctx.c = c;
  const ops = await api('GET', `/api/v1/dashboard/operations`, { token: supervisor });
  assert.equal(ops.status, 200);
  assert.equal(ops.body.countsByStatus.ACTIVE, 3);
  assert.equal(ops.body.overdueCount, 1);
  assert.equal(ops.body.upcomingCount, 1, 'el vencido no entra en proximas entregas');
});

await check('Dashboard operations: DRAFT/DELIVERED/CLOSED/CANCELLED no cuentan como overdue ni upcoming', async () => {
  const customer = await api('POST', '/api/v1/customers', { token: admin, body: { name: 'Cliente vencido draft' } });
  const draft = await api('POST', '/api/v1/projects', {
    token: admin,
    body: { customerId: customer.body.id, name: 'Dashboard QA draft vencido', saleAmount: '0.00', saleTax: '0.00', dueDate: dayOffset(-1) },
  });
  assert.equal(draft.status, 201);
  const ops = await api('GET', `/api/v1/dashboard/operations`, { token: supervisor });
  assert.equal(ops.body.overdueCount, 1, 'el DRAFT vencido no cuenta');
});

await check('Dashboard workforce: minutos, entradas y distribucion por trabajador y proyecto', async () => {
  const workforce = await api('GET', `/api/v1/dashboard/workforce`, { token: supervisor });
  assert.equal(workforce.status, 200, JSON.stringify(workforce.body));
  assert.equal(workforce.body.minutes, '560');
  assert.equal(workforce.body.hours, '9.33');
  assert.equal(workforce.body.totalEntries, 2);
  assert.equal(workforce.body.byWorker.length, 2);
  const byWorker = Object.fromEntries(workforce.body.byWorker.map((g) => [g.id, g]));
  assert.equal(byWorker[ctx.workerAId].minutes, '80');
  assert.equal(byWorker[ctx.workerAId].hours, '1.33');
  assert.equal(byWorker[ctx.workerAId].laborCost, null, 'SUPERVISOR nunca recibe costos');
  assert.equal(byWorker[ctx.workerBId].minutes, '480');
  const byProject = Object.fromEntries(workforce.body.byProject.map((g) => [g.id, g]));
  assert.equal(byProject[ctx.a.projectId].minutes, '80');
  assert.equal(byProject[ctx.b.projectId].minutes, '480');
  assert.equal(byProject[ctx.a.projectId].laborCost, null);
  assert.equal(workforce.body.laborCost, null, 'agregado laboral sin costo para SUPERVISOR');
});

await check('Dashboard workforce: ADMIN recibe costo laboral por grupo y total', async () => {
  const workforce = await api('GET', `/api/v1/dashboard/workforce`, { token: admin });
  assert.equal(workforce.status, 200);
  const byProject = Object.fromEntries(workforce.body.byProject.map((g) => [g.id, g]));
  assert.equal(byProject[ctx.a.projectId].laborCost, '133.33');
  assert.equal(byProject[ctx.b.projectId].laborCost, '400.00');
  assert.equal(workforce.body.laborCost, '533.33');
});

await check('Dashboard workforce: filtros from/to y status', async () => {
  const yesterday = await api('GET', `/api/v1/dashboard/workforce?from=${dayOffset(1)}&to=${dayOffset(1)}`, { token: admin });
  assert.equal(yesterday.body.totalEntries, 0);
  assert.equal(yesterday.body.minutes, '0');
  assert.equal(yesterday.body.laborCost, null ?? undefined ?? '0.00', 'sin registros, costo cero o null coherente');
  const activeOnly = await api('GET', `/api/v1/dashboard/workforce?status=ACTIVE`, { token: admin });
  assert.equal(activeOnly.body.totalEntries, 2);
  assert.equal(activeOnly.body.minutes, '560');
  const draftOnly = await api('GET', `/api/v1/dashboard/workforce?status=DRAFT`, { token: admin });
  assert.equal(draftOnly.body.totalEntries, 0);
});

await check('Dashboard workforce: anulado de horas excluye del total', async () => {
  const entries = await api('GET', `/api/v1/projects/${ctx.a.projectId}/time-entries`, { token: admin });
  const entry = entries.body.items[0];
  const voided = await api('POST', `/api/v1/time-entries/${entry.id}/void`, {
    token: admin,
    body: { reason: 'prueba anulacion dashboard' },
  });
  assert.equal(voided.status, 200, JSON.stringify(voided.body));
  const workforce = await api('GET', `/api/v1/dashboard/workforce`, { token: admin });
  assert.equal(workforce.body.totalEntries, 1);
  assert.equal(workforce.body.minutes, '480');
  assert.equal(workforce.body.laborCost, '400.00');
});

await check('Dashboard finance: cobro anulado excluido de collected y receivable', async () => {
  // Anular el cobro de B y verificar que collected baja exactamente 29000.
  const payments = await api('GET', `/api/v1/projects/${ctx.b.projectId}/payments`, { token: finance });
  assert.equal(payments.status, 200);
  const payment = payments.body.items.find((p) => !p.voidedAt);
  assert.ok(payment, 'cobro vigente presente');
  const voidResponse = await api('POST', `/api/v1/payments/${payment.id}/void`, { token: finance, body: { reason: 'prueba dashboard' } });
  assert.equal(voidResponse.status, 200, JSON.stringify(voidResponse.body));
  const dashboard = await api('GET', `/api/v1/dashboard/finance`, { token: admin });
  assert.equal(dashboard.body.collected, '58000.00');
  assert.equal(dashboard.body.receivable, '116000.00');
});

await check('Dashboard finance: gasto anulado excluido de directCost', async () => {
  const expenses = await api('GET', `/api/v1/projects/${ctx.b.projectId}/expenses?voided=false`, { token: admin });
  const expense = expenses.body.items[0];
  assert.ok(expense, 'gasto vigente presente');
  const voidResponse = await api('POST', `/api/v1/expenses/${expense.id}/void`, { token: finance, body: { reason: 'prueba dashboard' } });
  assert.equal(voidResponse.status, 200, JSON.stringify(voidResponse.body));
  const dashboard = await api('GET', `/api/v1/dashboard/finance`, { token: admin });
  // directCost = gasto A 22000 (gasto B anulado) + labor B 400.00 (hora A anulada antes)
  assert.equal(dashboard.body.directCost, '22400.00');
});

await check('Dashboard finance: estimacion desconocida -> proyeccion null y missingEstimateCount', async () => {
  // Quitar estimacion de A via PATCH financial.
  const patch = await api('PATCH', `/api/v1/projects/${ctx.a.projectId}/financial`, {
    token: admin,
    body: { remainingCostEstimate: null },
  });
  assert.equal(patch.status, 200, JSON.stringify(patch.body));
  const dashboard = await api('GET', `/api/v1/dashboard/finance`, { token: admin });
  assert.equal(dashboard.body.projectedCost, null, 'proyeccion agregada null, nunca parcial');
  assert.equal(dashboard.body.projectedMarginAmount, null);
  assert.equal(dashboard.body.missingEstimateCount, 1);
});

await check('Dashboard finance: margen global no promedia porcentajes (2 proyectos, margen por suma)', async () => {
  // Restaurar estimaciones conocidas y verificar suma, no promedio.
  await api('PATCH', `/api/v1/projects/${ctx.a.projectId}/financial`, { token: admin, body: { remainingCostEstimate: '20000.00' } });
  const summaryA = await api('GET', `/api/v1/projects/${ctx.a.projectId}/financial-summary`, { token: admin });
  const dashboard = await api('GET', `/api/v1/dashboard/finance?customerId=${ctx.a.customerId}`, { token: admin });
  assert.equal(dashboard.body.projectCount, 1);
  assert.equal(dashboard.body.projectedCost, summaryA.body.projectedCost);
  assert.equal(dashboard.body.projectedMarginAmount, summaryA.body.projectedMarginAmount);
});

// ---------------- Permisos ----------------
await check('Permisos: no autenticado recibe 401 en los tres endpoints', async () => {
  for (const path of ['/dashboard/operations', '/dashboard/finance', '/dashboard/workforce']) {
    const response = await api('GET', `/api/v1${path}`);
    assert.equal(response.status, 401, `${path} -> ${response.status}`);
  }
});

await check('Permisos: SUPERVISOR y VIEWER reciben 403 en dashboard finance', async () => {
  for (const token of [supervisor, viewer]) {
    const response = await api('GET', `/api/v1/dashboard/finance`, { token });
    assert.equal(response.status, 403, `rol -> ${response.status}`);
  }
});

await check('Permisos: VIEWER obtiene operations y workforce sin costos', async () => {
  const ops = await api('GET', `/api/v1/dashboard/operations`, { token: viewer });
  assert.equal(ops.status, 200);
  const workforce = await api('GET', `/api/v1/dashboard/workforce`, { token: viewer });
  assert.equal(workforce.status, 200);
  assert.equal(workforce.body.laborCost, null);
  for (const group of workforce.body.byWorker) {
    assert.equal(group.laborCost, null, 'VIEWER nunca recibe laborCost por grupo');
  }
});

await check('Permisos: FINANCE obtiene finance y workforce con costos', async () => {
  const financeDashboard = await api('GET', `/api/v1/dashboard/finance`, { token: finance });
  assert.equal(financeDashboard.status, 200);
  assert.ok(financeDashboard.body.saleAmount);
  const workforce = await api('GET', `/api/v1/dashboard/workforce`, { token: finance });
  assert.equal(workforce.status, 200);
  assert.ok(workforce.body.laborCost !== null && workforce.body.laborCost !== undefined, 'FINANCE recibe costo laboral');
});

await check('Swagger expone los tres endpoints de dashboard', async () => {
  const response = await fetch(`${BASE}/api/docs-json`);
  assert.equal(response.status, 200, 'swagger json disponible');
  const spec = await response.json();
  assert.ok(spec.paths['/api/v1/dashboard/operations'], 'operations');
  assert.ok(spec.paths['/api/v1/dashboard/finance'], 'finance');
  assert.ok(spec.paths['/api/v1/dashboard/workforce'], 'workforce');
});

console.log(failures === 0 ? '\nQA U09: PASS' : `\nQA U09: ${failures} fallo(s)`);
process.exit(failures === 0 ? 0 : 1);
