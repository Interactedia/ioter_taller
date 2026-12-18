// QA U05 — gastos: proveedores, categorias, costos incurridos, IVA recuperable/no recuperable,
// pago, anulacion, idempotencia, permisos y concurrencia contra NestJS y PostgreSQL 16 reales.
// Uso: node qa/u05.mjs            (recorrido completo)
//      node qa/u05.mjs restart    (solo persistencia tras reiniciar la API)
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

const CTX_FILE = '/tmp/opencode/qa-u05-ctx.json';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
const tomorrow = () => {
  const d = new Date(Date.now() + 24 * 3600 * 1000);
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
  const text = await response.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: response.status, body: json };
}

async function login(email, password) {
  const response = await api('POST', '/api/v1/auth/login', { body: { email, password } });
  assert.equal(response.status, 201, `login ${email} -> ${response.status} ${JSON.stringify(response.body)}`);
  return response.body.token;
}

/** Proyecto con partida y etapa, activo (reglas U03). */
async function createActiveProject(token, name, templateId, saleAmount = '0.00', saleTax = '0.00') {
  const customer = await api('POST', '/api/v1/customers', { token, body: { name: `Cliente ${name}` } });
  assert.equal(customer.status, 201, JSON.stringify(customer.body));
  const project = await api('POST', '/api/v1/projects', {
    token,
    body: { customerId: customer.body.id, name, saleAmount, saleTax },
  });
  assert.equal(project.status, 201, JSON.stringify(project.body));
  const item = await api('POST', `/api/v1/projects/${project.body.id}/items`, {
    token,
    body: { name: `Partida ${name}`, templateId: templateId },
  });
  assert.equal(item.status, 201, JSON.stringify(item.body));
  const active = await api('POST', `/api/v1/projects/${project.body.id}/transition`, {
    token,
    body: { status: 'ACTIVE' },
  });
  assert.equal(active.status, 200, JSON.stringify(active.body));
  return { projectId: project.body.id, itemId: item.body.id };
}

function expenseBody(overrides = {}) {
  return {
    clientRequestId: crypto.randomUUID(),
    categoryId: '',
    description: 'Compra QA',
    netAmount: '1000.00',
    taxAmount: '160.00',
    nonRecoverableTax: '0.00',
    incurredOn: today(),
    ...overrides,
  };
}

async function restartCheck() {
  const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  await check('persistencia: gastos, pago, anulacion y totales sobreviven al reinicio', async () => {
    const expenses = await api('GET', `/api/v1/projects/${ctx.projectId}/expenses`, { token: admin });
    assert.equal(expenses.status, 200, JSON.stringify(expenses.body));
    assert.equal(expenses.body.total, 4, `esperaba 4 gastos, hay ${expenses.body.total}`);
    assert.equal(expenses.body.totals.directCost, '30000.00', 'costo directo vigente tras reinicio');
    assert.equal(expenses.body.totals.totalPaid, '34800.00', 'total pagado tras reinicio');
    assert.equal(expenses.body.totals.totalPending, '0.00', 'pendiente tras reinicio');
    const paid = expenses.body.items.find((e) => e.id === ctx.serviceExpenseId);
    assert.equal(paid.paymentStatus, 'PAID');
    assert.equal(paid.nonRecoverableTax, '0.00');
    assert.equal(paid.recoverableTax, '800.00');
    assert.ok(paid.paidRecordedAt, 'el pago conserva fecha de registro');
    const voided = expenses.body.items.find((e) => e.id === ctx.voidedExpenseId);
    assert.ok(voided, 'el gasto anulado conserva su registro');
    assert.ok(voided.voidedAt, 'la anulacion conserva fecha');
    assert.equal(voided.voidReason, 'prueba duplicada QA');
    assert.equal(voided.netAmount, '1000.00', 'el importe original no se edito');
    const voidedList = await api('GET', `/api/v1/projects/${ctx.projectId}/expenses?voided=true`, { token: admin });
    assert.equal(voidedList.body.total, 2, 'los gastos anulados siguen listados con voided=true');
    const totalsWithVoided = await api('GET', `/api/v1/projects/${ctx.projectId}/expenses`, { token: admin });
    assert.equal(totalsWithVoided.body.totals.directCost, '30000.00', 'los gastos anulados no entran al costo');
  });
  console.log(failures === 0 ? '\nQA RESTART U05: PASS' : `\nQA RESTART U05: ${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

async function main() {
  if (process.argv[2] === 'restart') {
    await restartCheck();
    return;
  }

  const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  const supervisor = await login('supervisor@ioter.mx', SUPERVISOR_PASSWORD);
  const finance = await login('finance@ioter.mx', FINANCE_PASSWORD);
  const viewer = await login('viewer@ioter.mx', VIEWER_PASSWORD);
  const paidOn = today();

  await check('preparacion: proveedor, categoria y proyecto activo', async () => {
    const supplier = await api('POST', '/api/v1/suppliers', {
      token: finance,
      body: { name: 'Proveedor QA', contactName: 'Contacto QA', email: 'proveedor@qa.mx', phone: '9999999999' },
    });
    assert.equal(supplier.status, 201, JSON.stringify(supplier.body));
    ctx.supplierId = supplier.body.id;

    const category = await api('POST', '/api/v1/expense-categories', {
      token: admin,
      body: { name: `Materiales QA ${Date.now()}` },
    });
    assert.equal(category.status, 201, JSON.stringify(category.body));
    ctx.categoryId = category.body.id;

    const activeCategory = await api('POST', '/api/v1/expense-categories', {
      token: admin,
      body: { name: `Categoria activa QA ${Date.now()}` },
    });
    assert.equal(activeCategory.status, 201, JSON.stringify(activeCategory.body));
    ctx.activeCategoryId = activeCategory.body.id;

    const seeded = await api('GET', '/api/v1/expense-categories?limit=100', { token: admin });
    assert.equal(seeded.status, 200);
    assert.ok(seeded.body.total >= 5, `catalogo inicial sembrado, hay ${seeded.body.total}`);

    const template = await api('POST', '/api/v1/templates', {
      token: admin,
      body: { name: `Plantilla gastos QA ${Date.now()}`, stages: [{ name: 'Fabricacion', weight: 1, position: 1 }] },
    });
    assert.equal(template.status, 201, JSON.stringify(template.body));
    ctx.templateId = template.body.id;

    const main = await createActiveProject(admin, 'Gastos QA U05', ctx.templateId);
    ctx.projectId = main.projectId;
    ctx.itemId = main.itemId;
    const other = await createActiveProject(admin, 'Gastos QA U05 Otro', ctx.templateId);
    ctx.otherProjectId = other.projectId;
    ctx.otherItemId = other.itemId;
  });

  await check('A. materiales pagados: neto 25000, IVA 4000, costo directo 25000', async () => {
    ctx.materialsKey = crypto.randomUUID();
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, {
      token: finance,
      body: expenseBody({
        clientRequestId: ctx.materialsKey,
        categoryId: ctx.categoryId,
        supplierId: ctx.supplierId,
        description: 'Materiales de fabricacion',
        netAmount: '25000.00',
        taxAmount: '4000.00',
        nonRecoverableTax: '0.00',
        paidOn,
        reference: 'FACT-001',
      }),
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.equal(response.body.netAmount, '25000.00');
    assert.equal(response.body.taxAmount, '4000.00');
    assert.equal(response.body.recoverableTax, '4000.00');
    assert.equal(response.body.nonRecoverableTax, '0.00');
    assert.equal(response.body.paymentStatus, 'PAID');
    ctx.materialsExpenseId = response.body.id;
  });

  await check('B. servicio externo pendiente: neto 5000, IVA 800, costo directo 5000', async () => {
    ctx.serviceKey = crypto.randomUUID();
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, {
      token: supervisor,
      body: expenseBody({
        clientRequestId: ctx.serviceKey,
        categoryId: ctx.categoryId,
        supplierId: ctx.supplierId,
        description: 'Servicio externo de transporte',
        netAmount: '5000.00',
        taxAmount: '800.00',
        nonRecoverableTax: '0.00',
        itemId: ctx.itemId,
      }),
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.equal(response.body.paymentStatus, 'PENDING');
    ctx.serviceExpenseId = response.body.id;
  });

  await check('resultado acumulado: costo directo 30000, pagado 29000, pendiente 5800', async () => {
    const response = await api('GET', `/api/v1/projects/${ctx.projectId}/expenses`, { token: admin });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.total, 2);
    assert.equal(response.body.totals.directCost, '30000.00');
    assert.equal(response.body.totals.totalPaid, '29000.00');
    assert.equal(response.body.totals.totalPending, '5800.00');
    assert.equal(response.body.totals.totalNet, '30000.00');
    assert.equal(response.body.totals.totalTax, '4800.00');
  });

  await check('C. marcar el servicio como pagado: costo directo 30000, pagado 34800, pendiente 0', async () => {
    const response = await api('POST', `/api/v1/expenses/${ctx.serviceExpenseId}/mark-paid`, {
      token: finance,
      body: { paidOn },
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.paymentStatus, 'PAID');
    assert.equal(response.body.netAmount, '5000.00', 'el importe no se modifica al pagar');
    assert.equal(response.body.taxAmount, '800.00', 'el impuesto no se modifica al pagar');
    const list = await api('GET', `/api/v1/projects/${ctx.projectId}/expenses`, { token: admin });
    assert.equal(list.body.totals.directCost, '30000.00', 'el costo directo no se duplica al pagar');
    assert.equal(list.body.totals.totalPaid, '34800.00');
    assert.equal(list.body.totals.totalPending, '0.00');
  });

  await check('D. gasto con IVA no recuperable 160: costo directo acumulado 31160', async () => {
    ctx.voidedKey = crypto.randomUUID();
    ctx.voidedBody = expenseBody({
      clientRequestId: ctx.voidedKey,
      categoryId: ctx.categoryId,
      description: 'Flete con IVA no recuperable',
      netAmount: '1000.00',
      taxAmount: '160.00',
      nonRecoverableTax: '160.00',
    });
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, {
      token: finance,
      body: ctx.voidedBody,
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.equal(response.body.recoverableTax, '0.00');
    ctx.voidedExpenseId = response.body.id;
    const list = await api('GET', `/api/v1/projects/${ctx.projectId}/expenses`, { token: admin });
    assert.equal(list.body.totals.directCost, '31160.00');
  });

  await check('E. replay exacto de D: sin movimiento adicional', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, {
      token: finance,
      body: ctx.voidedBody,
    });
    assert.equal(response.status, 200, `esperaba 200 por replay, recibio ${response.status}`);
    assert.equal(response.body.id, ctx.voidedExpenseId, 'el replay devuelve el mismo registro');
    const list = await api('GET', `/api/v1/projects/${ctx.projectId}/expenses`, { token: admin });
    assert.equal(list.body.total, 3, 'no se duplico el gasto');
    assert.equal(list.body.totals.directCost, '31160.00');
  });

  await check('F. anulacion con motivo: costo directo 30000 e historial conservado', async () => {
    const response = await api('POST', `/api/v1/expenses/${ctx.voidedExpenseId}/void`, {
      token: finance,
      body: { reason: 'prueba duplicada QA' },
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.ok(response.body.voidedAt, 'la anulacion conserva fecha');
    assert.equal(response.body.voidReason, 'prueba duplicada QA');
    assert.equal(response.body.netAmount, '1000.00', 'el importe original no se edita');
    const list = await api('GET', `/api/v1/projects/${ctx.projectId}/expenses`, { token: admin });
    assert.equal(list.body.totals.directCost, '30000.00', 'el gasto anulado sale del costo vigente');
    const withVoided = await api('GET', `/api/v1/projects/${ctx.projectId}/expenses?voided=true`, { token: admin });
    assert.equal(withVoided.body.total, 1, 'el gasto anulado se conserva en el historial');
  });

  await check('replay de gasto anulado no reactiva el registro', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, {
      token: finance,
      body: ctx.voidedBody,
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.id, ctx.voidedExpenseId);
    assert.ok(response.body.voidedAt, 'el replay no reactiva el gasto anulado');
    const list = await api('GET', `/api/v1/projects/${ctx.projectId}/expenses`, { token: admin });
    assert.equal(list.body.totals.directCost, '30000.00');
  });

  await check('catálogos: listar, actualizar y archivar proveedor y categoría', async () => {
    const patch = await api('PATCH', `/api/v1/suppliers/${ctx.supplierId}`, {
      token: finance,
      body: { phone: '9990001111' },
    });
    assert.equal(patch.status, 200, JSON.stringify(patch.body));
    assert.equal(patch.body.phone, '9990001111');

    const archive = await api('POST', `/api/v1/suppliers/${ctx.supplierId}/archive`, { token: admin });
    assert.equal(archive.status, 200, JSON.stringify(archive.body));
    assert.ok(archive.body.archivedAt, 'el proveedor queda archivado');
    const again = await api('POST', `/api/v1/suppliers/${ctx.supplierId}/archive`, { token: admin });
    assert.equal(again.status, 409, 'no se archiva dos veces');

    const catArchive = await api('POST', `/api/v1/expense-categories/${ctx.categoryId}/archive`, { token: admin });
    assert.equal(catArchive.status, 200, JSON.stringify(catArchive.body));
    assert.equal(catArchive.body.active, false);
    const catList = await api('GET', '/api/v1/expense-categories?active=true&limit=100', { token: admin });
    assert.ok(!catList.body.items.some((c) => c.id === ctx.categoryId), 'la categoria archivada no queda activa');
  });

  // ---------------- Casos negativos ----------------

  await check('negativo: importe neto no positivo', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, {
      token: finance,
      body: expenseBody({ categoryId: ctx.activeCategoryId, netAmount: '-5.00' }),
    });
    assert.equal(response.status, 400, JSON.stringify(response.body));
  });

  await check('negativo: impuesto negativo', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, {
      token: finance,
      body: expenseBody({ categoryId: ctx.activeCategoryId, taxAmount: '-160.00' }),
    });
    assert.equal(response.status, 400, JSON.stringify(response.body));
  });

  await check('negativo: IVA no recuperable superior al impuesto registrado', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, {
      token: finance,
      body: expenseBody({ categoryId: ctx.activeCategoryId, taxAmount: '160.00', nonRecoverableTax: '200.00' }),
    });
    assert.equal(response.status, 400, JSON.stringify(response.body));
  });

  await check('negativo: fecha de gasto futura', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, {
      token: finance,
      body: expenseBody({ categoryId: ctx.activeCategoryId, incurredOn: tomorrow() }),
    });
    assert.equal(response.status, 400, JSON.stringify(response.body));
  });

  await check('negativo: fecha de pago anterior al gasto', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, {
      token: finance,
      body: expenseBody({ categoryId: ctx.activeCategoryId, incurredOn: today(), paidOn: '2020-01-01' }),
    });
    assert.equal(response.status, 400, JSON.stringify(response.body));
  });

  await check('negativo: proyecto inexistente', async () => {
    const response = await api('POST', `/api/v1/projects/${crypto.randomUUID()}/expenses`, {
      token: finance,
      body: expenseBody({ categoryId: ctx.activeCategoryId }),
    });
    assert.equal(response.status, 404, JSON.stringify(response.body));
  });

  await check('negativo: proveedor archivado no admite nuevas asignaciones', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, {
      token: finance,
      body: expenseBody({ categoryId: ctx.activeCategoryId, supplierId: ctx.supplierId }),
    });
    assert.equal(response.status, 409, JSON.stringify(response.body));
  });

  await check('negativo: categoría archivada no admite nuevos gastos', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, {
      token: finance,
      body: expenseBody({ categoryId: ctx.categoryId }),
    });
    assert.equal(response.status, 409, JSON.stringify(response.body));
  });

  await check('negativo: partida de otro proyecto', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, {
      token: finance,
      body: expenseBody({ categoryId: ctx.activeCategoryId, itemId: ctx.otherItemId }),
    });
    assert.equal(response.status, 400, JSON.stringify(response.body));
  });

  await check('negativo: misma clave idempotente con contenido diferente', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, {
      token: finance,
      body: { ...ctx.voidedBody, netAmount: '2000.00' },
    });
    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.equal(response.body.code, 'IDEMPOTENCY_KEY_CONFLICT');
  });

  await check('negativo: registro duplicado de pago', async () => {
    const response = await api('POST', `/api/v1/expenses/${ctx.serviceExpenseId}/mark-paid`, {
      token: finance,
      body: { paidOn },
    });
    assert.equal(response.status, 409, JSON.stringify(response.body));
  });

  await check('negativo: anulación sin motivo', async () => {
    const response = await api('POST', `/api/v1/expenses/${ctx.materialsExpenseId}/void`, {
      token: finance,
      body: { reason: '' },
    });
    assert.equal(response.status, 400, JSON.stringify(response.body));
  });

  await check('negativo: anulación repetida', async () => {
    const response = await api('POST', `/api/v1/expenses/${ctx.voidedExpenseId}/void`, {
      token: finance,
      body: { reason: 'otra vez' },
    });
    assert.equal(response.status, 409, JSON.stringify(response.body));
  });

  await check('negativo: proyecto en DRAFT no admite gastos', async () => {
    const customer = await api('POST', '/api/v1/customers', { token: admin, body: { name: 'Cliente borrador' } });
    const project = await api('POST', '/api/v1/projects', {
      token: admin,
      body: { customerId: customer.body.id, name: 'Proyecto borrador QA', saleAmount: '0.00', saleTax: '0.00' },
    });
    assert.equal(project.status, 201, JSON.stringify(project.body));
    const response = await api('POST', `/api/v1/projects/${project.body.id}/expenses`, {
      token: finance,
      body: expenseBody({ categoryId: ctx.categoryId }),
    });
    assert.equal(response.status, 409, JSON.stringify(response.body));
  });

  await check('negativo: proyecto cerrado no admite gastos ni anulaciones', async () => {
    const customer = await api('POST', '/api/v1/customers', { token: admin, body: { name: 'Cliente cierre' } });
    const project = await api('POST', '/api/v1/projects', {
      token: admin,
      body: { customerId: customer.body.id, name: 'Proyecto cierre QA', saleAmount: '0.00', saleTax: '0.00', remainingCostEstimate: '0.00' },
    });
    const item = await api('POST', `/api/v1/projects/${project.body.id}/items`, {
      token: admin,
      body: { name: 'Partida cierre', templateId: ctx.templateId },
    });
    await api('POST', `/api/v1/projects/${project.body.id}/transition`, { token: admin, body: { status: 'ACTIVE' } });
    const stages = await api('GET', `/api/v1/items/${item.body.id}/stages`, { token: admin });
    assert.equal(stages.status, 200, JSON.stringify(stages.body));
    const progress = await api('POST', `/api/v1/stages/${stages.body[0].id}/progress`, {
      token: admin,
      body: { progress: 100 },
    });
    assert.equal(progress.status, 200, JSON.stringify(progress.body));
    await api('POST', `/api/v1/projects/${project.body.id}/transition`, { token: admin, body: { status: 'DELIVERED' } });
    const close = await api('POST', `/api/v1/projects/${project.body.id}/transition`, {
      token: admin,
      body: { status: 'CLOSED' },
    });
    if (close.status !== 200) {
      throw new Error(`no se pudo cerrar el proyecto de prueba: ${close.status} ${JSON.stringify(close.body)}`);
    }
    const response = await api('POST', `/api/v1/projects/${project.body.id}/expenses`, {
      token: finance,
      body: expenseBody({ categoryId: ctx.activeCategoryId }),
    });
    assert.equal(response.status, 409, JSON.stringify(response.body));
  });

  await check('permisos: SUPERVISOR no consulta gastos ajenos', async () => {
    const response = await api('GET', `/api/v1/expenses/${ctx.materialsExpenseId}`, { token: supervisor });
    assert.equal(response.status, 403, JSON.stringify(response.body));
  });

  await check('permisos: SUPERVISOR consulta su propio gasto', async () => {
    const response = await api('GET', `/api/v1/expenses/${ctx.serviceExpenseId}`, { token: supervisor });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.id, ctx.serviceExpenseId);
  });

  await check('permisos: SUPERVISOR no consulta costos consolidados', async () => {
    const response = await api('GET', `/api/v1/projects/${ctx.projectId}/expenses`, { token: supervisor });
    assert.equal(response.status, 403, JSON.stringify(response.body));
  });

  await check('permisos: SUPERVISOR no anula ni registra pago', async () => {
    const voidResponse = await api('POST', `/api/v1/expenses/${ctx.materialsExpenseId}/void`, {
      token: supervisor,
      body: { reason: 'no autorizado' },
    });
    assert.equal(voidResponse.status, 403, JSON.stringify(voidResponse.body));
    const payResponse = await api('POST', `/api/v1/expenses/${ctx.materialsExpenseId}/mark-paid`, {
      token: supervisor,
      body: { paidOn },
    });
    assert.equal(payResponse.status, 403, JSON.stringify(payResponse.body));
  });

  await check('permisos: VIEWER sin acceso financiero', async () => {
    const list = await api('GET', `/api/v1/projects/${ctx.projectId}/expenses`, { token: viewer });
    assert.equal(list.status, 403, JSON.stringify(list.body));
    const detail = await api('GET', `/api/v1/expenses/${ctx.materialsExpenseId}`, { token: viewer });
    assert.equal(detail.status, 403, JSON.stringify(detail.body));
    const create = await api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, {
      token: viewer,
      body: expenseBody({ categoryId: ctx.activeCategoryId }),
    });
    assert.equal(create.status, 403, JSON.stringify(create.body));
    const suppliers = await api('GET', '/api/v1/suppliers', { token: viewer });
    assert.equal(suppliers.status, 403, JSON.stringify(suppliers.body));
  });

  await check('permisos: solicitud sin autenticacion', async () => {
    const response = await api('GET', `/api/v1/projects/${ctx.projectId}/expenses`);
    assert.equal(response.status, 401, JSON.stringify(response.body));
  });

  await check('concurrencia: dos solicitudes simultaneas con la misma clave', async () => {
    const key = crypto.randomUUID();
    const body = expenseBody({
      clientRequestId: key,
      categoryId: ctx.activeCategoryId,
      description: 'Carrera concurrente',
      netAmount: '700.00',
      taxAmount: '112.00',
      nonRecoverableTax: '0.00',
    });
    const [first, second] = await Promise.all([
      api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, { token: finance, body }),
      api('POST', `/api/v1/projects/${ctx.projectId}/expenses`, { token: finance, body }),
    ]);
    const statuses = [first.status, second.status].sort();
    assert.deepEqual(statuses, [200, 201], `esperaba 200 y 201, recibio ${JSON.stringify(statuses)}`);
    assert.equal(first.body.id, second.body.id, 'ambas solicitudes apuntan al mismo registro');
    const list = await api('GET', `/api/v1/projects/${ctx.projectId}/expenses`, { token: admin });
    const concurrent = list.body.items.filter((e) => e.description === 'Carrera concurrente');
    assert.equal(concurrent.length, 1, `se registro mas de un gasto concurrente: ${concurrent.length}`);
    await api('POST', `/api/v1/expenses/${first.body.id}/void`, { token: finance, body: { reason: 'limpieza concurrencia' } });
  });

  await check('Swagger documenta gastos, proveedores y categorias', async () => {
    const response = await fetch(`${BASE}/api/docs-json`);
    assert.equal(response.status, 200);
    const spec = await response.json();
    assert.ok(spec.paths['/api/v1/projects/{projectId}/expenses'], 'listado y alta de gastos');
    assert.ok(spec.paths['/api/v1/expenses/{id}'], 'detalle de gasto');
    assert.ok(spec.paths['/api/v1/expenses/{id}/mark-paid'], 'registro de pago');
    assert.ok(spec.paths['/api/v1/expenses/{id}/void'], 'anulacion de gasto');
    assert.ok(spec.paths['/api/v1/suppliers'], 'catalogo de proveedores');
    assert.ok(spec.paths['/api/v1/expense-categories'], 'catalogo de categorias de gasto');
  });

  writeFileSync(CTX_FILE, JSON.stringify(ctx, null, 2));
  console.log(failures === 0 ? '\nQA U05: PASS' : `\nQA U05: ${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

await main();
