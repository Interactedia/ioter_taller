// QA U04 — cobranza: anticipos, abonos, liquidaciones, saldo, idempotencia,
// anulaciones y concurrencia contra NestJS y PostgreSQL 16 reales.
// Uso: node qa/u04.mjs            (recorrido completo)
//      node qa/u04.mjs restart    (solo persistencia tras reiniciar la API)
// DB: ioter_taller_qa (exclusiva de QA). No ejecutar contra ioter_taller.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const BASE = process.env.QA_BASE_URL ?? 'http://127.0.0.1:3311';
const ADMIN_EMAIL = 'admin@ioter.mx';
const ADMIN_PASSWORD = 'QaAdmin#2026';
const SUPERVISOR_PASSWORD = 'QaSuper#2026';
const FINANCE_PASSWORD = 'QaFin#2026';
const VIEWER_PASSWORD = 'QaView#2026';

const CTX_FILE = '/tmp/opencode/qa-u04-ctx.json';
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

/** Proyecto facturable: template + partida con etapa y activacion (regla U03). */
async function createPayableProject(token, name, saleAmount, saleTax, templateId) {
  const customer = await api('POST', '/api/v1/customers', { token, body: { name: `Cliente ${name}` } });
  assert.equal(customer.status, 201);
  const project = await api('POST', '/api/v1/projects', {
    token,
    body: { customerId: customer.body.id, name, saleAmount, saleTax },
  });
  assert.equal(project.status, 201, JSON.stringify(project.body));
  const item = await api('POST', `/api/v1/projects/${project.body.id}/items`, {
    token,
    body: { name: 'Partida cobranza', templateId },
  });
  assert.equal(item.status, 201, JSON.stringify(item.body));
  const active = await api('POST', `/api/v1/projects/${project.body.id}/transition`, {
    token, body: { status: 'ACTIVE' },
  });
  assert.equal(active.status, 200, JSON.stringify(active.body));
  return project.body.id;
}

async function restartCheck() {
  const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  await check('persistencia: movimientos, anulacion y saldos sobreviven al reinicio', async () => {
    const project = await api('GET', `/api/v1/projects/${ctx.p1}`, { token: admin });
    assert.equal(project.status, 200);
    assert.equal(project.body.collected, '96000.00');
    assert.equal(project.body.receivable, '20000.00');
    assert.equal(project.body.financialStatus, 'PARTIAL');
    const payments = await api('GET', `/api/v1/projects/${ctx.p1}/payments`, { token: admin });
    assert.equal(payments.status, 200);
    assert.equal(payments.body.total, 3, `esperaba 3 movimientos, hay ${payments.body.total}`);
    const voided = payments.body.items.find((p) => p.id === ctx.p2PaymentId);
    assert.ok(voided, 'el abono anulado conserva su registro');
    assert.equal(voided.amount, '20000.00', 'el importe original no se edito');
    assert.ok(voided.voidedAt, 'la anulacion conserva fecha');
    assert.equal(voided.voidReason, 'correccion QA');
    const second = await api('GET', `/api/v1/projects/${ctx.p2}`, { token: admin });
    assert.equal(second.body.collected, '8000.00');
    assert.equal(second.body.financialStatus, 'PAID');
  });
  console.log(failures === 0 ? '\nQA RESTART U04: PASS' : `\nQA RESTART U04: ${failures} fallo(s)`);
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

  // ---- Proyecto principal: venta 100000 + IVA 16000 = 116000
  await check('preparacion: proyecto activo con partida y etapa', async () => {
    const template = await api('POST', '/api/v1/templates', {
      token: admin,
      body: { name: 'Plantilla cobranza QA', stages: [{ name: 'Fabricacion', weight: 1, position: 1 }] },
    });
    assert.equal(template.status, 201);
    ctx.templateId = template.body.id;
    ctx.p1 = await createPayableProject(admin, 'Cobranza QA U04', '100000.00', '16000.00', ctx.templateId);
    ctx.p1Key = crypto.randomUUID();
    ctx.customerId = (await api('GET', `/api/v1/projects/${ctx.p1}`, { token: admin })).body.customerId;
    assert.ok(ctx.customerId, 'customerId disponible para escenarios posteriores');
  });

  await check('A. anticipo 58000 (FINANCE): cobrado 58000, pendiente 58000', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.p1}/payments`, {
      token: finance,
      body: { clientRequestId: ctx.p1Key, amount: '58000.00', paidOn, method: 'TRANSFER' },
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.equal(response.body.amount, '58000.00');
    const project = await api('GET', `/api/v1/projects/${ctx.p1}`, { token: admin });
    assert.equal(project.body.collected, '58000.00');
    assert.equal(project.body.receivable, '58000.00');
    assert.equal(project.body.financialStatus, 'PARTIAL');
    assert.equal(project.body.saleTotal, '116000.00');
  });

  await check('B. abono 20000 (ADMIN): cobrado 78000, pendiente 38000', async () => {
    ctx.p2Key = crypto.randomUUID();
    const response = await api('POST', `/api/v1/projects/${ctx.p1}/payments`, {
      token: admin,
      body: { clientRequestId: ctx.p2Key, amount: '20000.00', paidOn, method: 'CASH' },
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    ctx.p2PaymentId = response.body.id;
    const project = await api('GET', `/api/v1/projects/${ctx.p1}`, { token: admin });
    assert.equal(project.body.collected, '78000.00');
    assert.equal(project.body.receivable, '38000.00');
    assert.equal(project.body.financialStatus, 'PARTIAL');
  });

  await check('C. replay exacto de B: 200, mismo movimiento, sin duplicado', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.p1}/payments`, {
      token: admin,
      body: { clientRequestId: ctx.p2Key, amount: '20000.00', paidOn, method: 'CASH' },
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.id, ctx.p2PaymentId, 'replay devuelve el registro existente');
    const payments = await api('GET', `/api/v1/projects/${ctx.p1}/payments`, { token: admin });
    assert.equal(payments.body.total, 2, 'solo dos movimientos');
    const project = await api('GET', `/api/v1/projects/${ctx.p1}`, { token: admin });
    assert.equal(project.body.collected, '78000.00');
    assert.equal(project.body.receivable, '38000.00');
  });

  await check('D. liquidacion 38000: cobrado 116000, pendiente 0.00, PAID', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.p1}/payments`, {
      token: finance,
      body: { clientRequestId: crypto.randomUUID(), amount: '38000.00', paidOn, method: 'TRANSFER' },
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    const project = await api('GET', `/api/v1/projects/${ctx.p1}`, { token: admin });
    assert.equal(project.body.collected, '116000.00');
    assert.equal(project.body.receivable, '0.00');
    assert.equal(project.body.financialStatus, 'PAID');
  });

  await check('E. anular abono 20000 (FINANCE): cobrado 96000, PARTIAL, historial intacto', async () => {
    const response = await api('POST', `/api/v1/payments/${ctx.p2PaymentId}/void`, {
      token: finance,
      body: { reason: 'correccion QA' },
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.amount, '20000.00', 'el importe original no se edita');
    assert.ok(response.body.voidedAt);
    assert.equal(response.body.voidReason, 'correccion QA');
    const project = await api('GET', `/api/v1/projects/${ctx.p1}`, { token: admin });
    assert.equal(project.body.collected, '96000.00');
    assert.equal(project.body.receivable, '20000.00');
    assert.equal(project.body.financialStatus, 'PARTIAL');
  });

  await check('listado de cobros con filtros from/to y voided', async () => {
    const all = await api('GET', `/api/v1/projects/${ctx.p1}/payments`, { token: admin });
    assert.equal(all.body.total, 3);
    const activeOnly = await api('GET', `/api/v1/projects/${ctx.p1}/payments?voided=false`, { token: admin });
    assert.equal(activeOnly.body.total, 2);
    const voidedOnly = await api('GET', `/api/v1/projects/${ctx.p1}/payments?voided=true`, { token: admin });
    assert.equal(voidedOnly.body.total, 1);
    assert.equal(voidedOnly.body.items[0].id, ctx.p2PaymentId);
    const fromToday = await api('GET', `/api/v1/projects/${ctx.p1}/payments?from=${paidOn}&to=${paidOn}`, { token: admin });
    assert.equal(fromToday.body.total, 3);
    const fromFuture = await api('GET', `/api/v1/projects/${ctx.p1}/payments?from=${tomorrow()}`, { token: admin });
    assert.equal(fromFuture.body.total, 0);
  });

  // ---- Negativos
  await check('importe cero, negativo, tres decimales o invalido rechaza (400)', async () => {
    const base = { clientRequestId: crypto.randomUUID(), paidOn, method: 'TRANSFER' };
    for (const amount of ['0.00', '-1', '100.005', 'abc', '']) {      const response = await api('POST', `/api/v1/projects/${ctx.p1}/payments`, {
        token: admin, body: { ...base, amount },
      });
      assert.equal(response.status, 400, `amount=${amount} -> ${response.status}`);
    }
  });

  await check('fecha futura rechaza (400)', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.p1}/payments`, {
      token: admin,
      body: { clientRequestId: crypto.randomUUID(), amount: '1.00', paidOn: tomorrow(), method: 'TRANSFER' },
    });
    assert.equal(response.status, 400, JSON.stringify(response.body));
  });

  await check('metodo invalido rechaza (400)', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.p1}/payments`, {
      token: admin,
      body: { clientRequestId: crypto.randomUUID(), amount: '1.00', paidOn, method: 'BITCOIN' },
    });
    assert.equal(response.status, 400);
  });

  await check('proyecto inexistente rechaza (404)', async () => {
    const response = await api('POST', '/api/v1/projects/00000000-0000-0000-0000-000000000000/payments', {
      token: admin,
      body: { clientRequestId: crypto.randomUUID(), amount: '1.00', paidOn, method: 'TRANSFER' },
    });
    assert.equal(response.status, 404);
  });

  await check('sobrepago rechaza (409) sin cambiar saldo', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.p1}/payments`, {
      token: admin,
      body: { clientRequestId: crypto.randomUUID(), amount: '20000.01', paidOn, method: 'TRANSFER' },
    });
    assert.equal(response.status, 409, JSON.stringify(response.body));
    const project = await api('GET', `/api/v1/projects/${ctx.p1}`, { token: admin });
    assert.equal(project.body.collected, '96000.00');
  });

  await check('misma clave con contenido diferente rechaza (409)', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.p1}/payments`, {
      token: admin,
      body: { clientRequestId: ctx.p1Key, amount: '1.00', paidOn, method: 'TRANSFER' },
    });
    assert.equal(response.status, 409);
    assert.equal(response.body.code, 'IDEMPOTENCY_KEY_CONFLICT');
  });

  await check('replay de movimiento anulado no reactiva ni duplica', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.p1}/payments`, {
      token: admin,
      body: { clientRequestId: ctx.p2Key, amount: '20000.00', paidOn, method: 'CASH' },
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.ok(response.body.voidedAt, 'devuelve el registro anulado');
    const project = await api('GET', `/api/v1/projects/${ctx.p1}`, { token: admin });
    assert.equal(project.body.collected, '96000.00');
    const payments = await api('GET', `/api/v1/projects/${ctx.p1}/payments`, { token: admin });
    assert.equal(payments.body.total, 3);
  });

  await check('anulacion sin motivo rechaza (400); repetida rechaza (409)', async () => {
    const noReason = await api('POST', `/api/v1/payments/${ctx.p2PaymentId}/void`, { token: admin, body: {} });
    assert.equal(noReason.status, 400);
    const repeated = await api('POST', `/api/v1/payments/${ctx.p2PaymentId}/void`, {
      token: admin, body: { reason: 'otra vez' },
    });
    assert.equal(repeated.status, 409);
    assert.equal(repeated.body.code, 'PAYMENT_ALREADY_VOIDED');
  });

  // ---- Permisos y exposicion financiera
  await check('SUPERVISOR y VIEWER sin acceso a cobranza (403)', async () => {
    const supPost = await api('POST', `/api/v1/projects/${ctx.p1}/payments`, {
      token: supervisor, body: { clientRequestId: crypto.randomUUID(), amount: '1.00', paidOn, method: 'CASH' },
    });
    assert.equal(supPost.status, 403);
    const supList = await api('GET', `/api/v1/projects/${ctx.p1}/payments`, { token: supervisor });
    assert.equal(supList.status, 403);
    const supVoid = await api('POST', `/api/v1/payments/${ctx.p2PaymentId}/void`, {
      token: supervisor, body: { reason: 'x' },
    });
    assert.equal(supVoid.status, 403);
    const viewList = await api('GET', `/api/v1/projects/${ctx.p1}/payments`, { token: viewer });
    assert.equal(viewList.status, 403);
    const unauth = await api('GET', `/api/v1/projects/${ctx.p1}/payments`);
    assert.equal(unauth.status, 401);
  });

  await check('detalle y listado de proyecto sin datos financieros para roles restringidos', async () => {
    for (const token of [supervisor, viewer]) {
      const detail = await api('GET', `/api/v1/projects/${ctx.p1}`, { token });
      assert.equal('collected' in detail.body, false);
      assert.equal('receivable' in detail.body, false);
      assert.equal('financialStatus' in detail.body, false);
      assert.equal('saleAmount' in detail.body, false);
      const listed = await api('GET', '/api/v1/projects?limit=100', { token });
      const row = listed.body.items.find((p) => p.id === ctx.p1);
      assert.ok(row);
      assert.equal('collected' in row, false);
    }
    const adminDetail = await api('GET', `/api/v1/projects/${ctx.p1}`, { token: admin });
    assert.equal(adminDetail.body.collected, '96000.00');
  });

  // ---- Concurrencia: sobrepago con claves distintas
  await check('preparacion: segundo proyecto con saldo 10000', async () => {
    ctx.p2 = await createPayableProject(admin, 'Concurrencia QA', '10000.00', '0.00', ctx.templateId);
  });

  await check('dos cobros concurrentes de 7000: uno acepta, otro 409', async () => {
    const bodies = [crypto.randomUUID(), crypto.randomUUID()].map((clientRequestId) => ({
      clientRequestId, amount: '7000.00', paidOn, method: 'TRANSFER',
    }));
    const results = await Promise.all(
      bodies.map((body) => api('POST', `/api/v1/projects/${ctx.p2}/payments`, { token: admin, body })),
    );
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [201, 409], `statuses=${JSON.stringify(statuses)}`);
    const project = await api('GET', `/api/v1/projects/${ctx.p2}`, { token: admin });
    assert.equal(project.body.collected, '7000.00');
    assert.equal(project.body.receivable, '3000.00');
    assert.equal(project.body.financialStatus, 'PARTIAL');
    const payments = await api('GET', `/api/v1/projects/${ctx.p2}/payments`, { token: admin });
    assert.equal(payments.body.total, 1, 'sin movimientos parciales ni duplicados');
  });

  await check('dos cobros concurrentes con la misma clave: un solo movimiento', async () => {
    const sharedKey = crypto.randomUUID();
    const body = { clientRequestId: sharedKey, amount: '1000.00', paidOn, method: 'CASH' };
    const results = await Promise.all([
      api('POST', `/api/v1/projects/${ctx.p2}/payments`, { token: admin, body }),
      api('POST', `/api/v1/projects/${ctx.p2}/payments`, { token: admin, body }),
    ]);
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [200, 201], `statuses=${JSON.stringify(statuses)} bodies=${JSON.stringify(results.map((r) => r.body))}`);
    assert.equal(results[0].body.id, results[1].body.id, 'misma clave devuelve el mismo registro');
    const project = await api('GET', `/api/v1/projects/${ctx.p2}`, { token: admin });
    assert.equal(project.body.collected, '8000.00');
    const payments = await api('GET', `/api/v1/projects/${ctx.p2}/payments`, { token: admin });
    assert.equal(payments.body.total, 2);
  });

  await check('reducir total contratado por debajo de lo cobrado rechaza (409)', async () => {
    const response = await api('PATCH', `/api/v1/projects/${ctx.p2}/financial`, {
      token: admin, body: { saleAmount: '6000.00' },
    });
    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.equal(response.body.code, 'SALE_BELOW_COLLECTED');
    const ok = await api('PATCH', `/api/v1/projects/${ctx.p2}/financial`, {
      token: admin, body: { saleAmount: '8000.00' },
    });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.saleTotal, '8000.00');
    assert.equal(ok.body.collected, '8000.00');
    assert.equal(ok.body.receivable, '0.00');
    assert.equal(ok.body.financialStatus, 'PAID');
    const changes = await api('GET', `/api/v1/projects/${ctx.p2}/financial-changes`, { token: admin });
    assert.equal(changes.status, 200);
    assert.ok(changes.body.length >= 1, 'auditoria before/after conservada');
  });

  // ---- Cambio de precio concurrente con cobro
  await check('cambio de precio concurrente con cobro: nunca cobrado > total', async () => {
    ctx.p3 = await createPayableProject(admin, 'Precio concurrente QA', '10000.00', '0.00', ctx.templateId);
    const [priceChange, payment] = await Promise.all([
      api('PATCH', `/api/v1/projects/${ctx.p3}/financial`, { token: admin, body: { saleAmount: '8000.00' } }),
      api('POST', `/api/v1/projects/${ctx.p3}/payments`, {
        token: admin,
        body: { clientRequestId: crypto.randomUUID(), amount: '9000.00', paidOn, method: 'TRANSFER' },
      }),
    ]);
    assert.ok([200, 409].includes(priceChange.status), `precio -> ${priceChange.status}`);
    assert.ok([201, 409].includes(payment.status), `cobro -> ${payment.status}`);
    assert.ok(
      (priceChange.status === 409) !== (payment.status === 409),
      'exactamente una operacion debe ser rechazada',
    );
    const project = await api('GET', `/api/v1/projects/${ctx.p3}`, { token: admin });
    assert.ok(
      Number(project.body.collected) <= Number(project.body.saleTotal),
      `cobrado ${project.body.collected} > total ${project.body.saleTotal}`,
    );
    if (project.body.financialStatus === 'PAID' && Number(project.body.saleTotal) === 0) {
      assert.fail('total cero no debe coexistir con cobros');
    }
  });

  // ---- Estados de proyecto que no admiten cobros
  await check('cobro en proyecto CLOSED rechaza (409)', async () => {
    const closed = await createPayableProject(admin, 'Cerrado QA', '1000.00', '0.00', ctx.templateId);
    // U07: el cierre exige saldo cero, estimacion restante en cero y gastos pagados.
    const settled = await api('POST', `/api/v1/projects/${closed}/payments`, {
      token: admin,
      body: { clientRequestId: crypto.randomUUID(), amount: '1000.00', paidOn, method: 'TRANSFER' },
    });
    assert.equal(settled.status, 201, JSON.stringify(settled.body));
    const estimate = await api('PATCH', `/api/v1/projects/${closed}/financial`, {
      token: admin,
      body: { remainingCostEstimate: '0.00' },
    });
    assert.equal(estimate.status, 200, JSON.stringify(estimate.body));
    const items = await api('GET', `/api/v1/projects/${closed}/items`, { token: admin });
    const stages = await api('GET', `/api/v1/items/${items.body[0].id}/stages`, { token: admin });
    const done = await api('POST', `/api/v1/stages/${stages.body[0].id}/progress`, {
      token: admin, body: { progress: 100 },
    });
    assert.equal(done.status, 200);
    const delivered = await api('POST', `/api/v1/projects/${closed}/transition`, {
      token: admin, body: { status: 'DELIVERED' },
    });
    assert.equal(delivered.status, 200, JSON.stringify(delivered.body));
    const close = await api('POST', `/api/v1/projects/${closed}/transition`, {
      token: admin, body: { status: 'CLOSED' },
    });
    assert.equal(close.status, 200, JSON.stringify(close.body));
    const response = await api('POST', `/api/v1/projects/${closed}/payments`, {
      token: admin,
      body: { clientRequestId: crypto.randomUUID(), amount: '1.00', paidOn, method: 'CASH' },
    });
    assert.equal(response.status, 409);
    assert.equal(response.body.code, 'PROJECT_NOT_PAYABLE');
  });

    await check('cobro en proyecto CANCELLED rechaza (409)', async () => {
      const cancelled = await api('POST', '/api/v1/projects', {
        token: admin,
        body: { customerId: ctx.customerId, name: 'Cancelado QA', saleAmount: '100.00', saleTax: '0.00' },
      });
      assert.equal(cancelled.status, 201, JSON.stringify(cancelled.body));
      const cancel = await api('POST', `/api/v1/projects/${cancelled.body.id}/transition`, {
        token: admin, body: { status: 'CANCELLED', reason: 'prueba QA' },
      });
      assert.equal(cancel.status, 200);
      const response = await api('POST', `/api/v1/projects/${cancelled.body.id}/payments`, {
        token: admin,
        body: { clientRequestId: crypto.randomUUID(), amount: '1.00', paidOn, method: 'CASH' },
      });
      assert.equal(response.status, 409);
      assert.equal(response.body.code, 'PROJECT_NOT_PAYABLE');
    });

    await check('cobro en proyecto DRAFT rechaza (409): anticipos solo despues de activar', async () => {
      const draft = await api('POST', '/api/v1/projects', {
        token: admin,
        body: { customerId: ctx.customerId, name: 'Borrador QA', saleAmount: '100.00', saleTax: '0.00' },
      });
      assert.equal(draft.status, 201, JSON.stringify(draft.body));
      const response = await api('POST', `/api/v1/projects/${draft.body.id}/payments`, {
        token: admin,
        body: { clientRequestId: crypto.randomUUID(), amount: '1.00', paidOn, method: 'CASH' },
      });
      assert.equal(response.status, 409);
      assert.equal(response.body.code, 'PROJECT_NOT_PAYABLE');
    });

  await check('Swagger documenta cobranza', async () => {
    const response = await fetch(`${BASE}/api/docs-json`);
    assert.equal(response.status, 200);
    const spec = await response.json();
    assert.ok(spec.paths['/api/v1/projects/{projectId}/payments']);
    assert.ok(spec.paths['/api/v1/payments/{id}/void']);
  });

  writeFileSync(CTX_FILE, JSON.stringify(ctx));
  console.log(failures === 0 ? '\nQA U04: PASS' : `\nQA U04: ${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

await main();
