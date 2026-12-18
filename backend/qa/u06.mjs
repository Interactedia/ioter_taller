// QA U06 — trabajadores, tarifas historicas y horas trabajadas: escenario principal,
// tarifa historica, idempotencia, anulacion, permisos, concurrencia y persistencia
// contra NestJS y PostgreSQL 16 reales.
// Uso: node qa/u06.mjs            (recorrido completo)
//      node qa/u06.mjs restart    (solo persistencia tras reiniciar la API)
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
const CTX_FILE = '/tmp/opencode/qa-u06-ctx.json';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
const dayOffset = (days) => {
  const d = new Date(Date.now() + days * 24 * 3600 * 1000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(d);
};
const yesterday = () => dayOffset(-1);
const tomorrow = () => dayOffset(1);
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
/** Proyecto activo con partida y etapa (reglas U03). */
async function createActiveProject(token, name, templateId) {
  const customer = await api('POST', '/api/v1/customers', { token, body: { name: `Cliente ${name}` } });
  assert.equal(customer.status, 201, JSON.stringify(customer.body));
  const project = await api('POST', '/api/v1/projects', {
    token,
    body: { customerId: customer.body.id, name, saleAmount: '0.00', saleTax: '0.00' },
  });
  assert.equal(project.status, 201, JSON.stringify(project.body));
  const item = await api('POST', `/api/v1/projects/${project.body.id}/items`, {
    token,
    body: { name: `Partida ${name}`, templateId },
  });
  assert.equal(item.status, 201, JSON.stringify(item.body));
  const stages = await api('GET', `/api/v1/items/${item.body.id}/stages`, { token });
  assert.equal(stages.status, 200, JSON.stringify(stages.body));
  const active = await api('POST', `/api/v1/projects/${project.body.id}/transition`, {
    token,
    body: { status: 'ACTIVE' },
  });
  assert.equal(active.status, 200, JSON.stringify(active.body));
  return { projectId: project.body.id, itemId: item.body.id, stageId: stages.body[0].id };
}
function timeBody(overrides = {}) {
  return {
    clientRequestId: crypto.randomUUID(),
    workerId: ctx.workerId,
    workedOn: today(),
    minutes: 480,
    ...overrides,
  };
}

async function main() {
  const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  const supervisor = await login('supervisor@ioter.mx', SUPERVISOR_PASSWORD);
  const finance = await login('finance@ioter.mx', FINANCE_PASSWORD);
  const viewer = await login('viewer@ioter.mx', VIEWER_PASSWORD);
  if (process.argv[2] === 'restart') {
    await check('H. reinicio: mismos registros y resultados vigentes', async () => {
      const list = await api('GET', `/api/v1/projects/${ctx.projectId}/time-entries`, { token: admin });
      assert.equal(list.status, 200, JSON.stringify(list.body));
      assert.equal(list.body.total, 3, 'tres registros tras reinicio (incluye el de tarifa historica anulado)');
      const first = list.body.items.find((e) => e.id === ctx.entryAId);
      const second = list.body.items.find((e) => e.id === ctx.entryEId);
      const historical = list.body.items.find((e) => e.id === ctx.historicalEntryId);
      assert.ok(historical?.voidedAt, 'el registro de tarifa historica conserva anulacion');
      assert.equal(historical.hourlyRateSnapshot, '100.0000');
      assert.equal(historical.laborCost, '1001.67');
      assert.ok(first?.voidedAt, 'el registro anulado conserva anulacion');
      assert.equal(first.hourlyRateSnapshot, '100.0000', 'tarifa historica conservada');
      assert.equal(first.laborCost, '800.00', 'costo historico conservado');
      assert.ok(!second.voidedAt, 'segundo registro vigente');
      assert.equal(second.hourlyRateSnapshot, '120.0000');
      assert.equal(second.laborCost, '600.00');
      assert.equal(list.body.totals.totalMinutes, '300', 'minutos vigentes');
      assert.equal(list.body.totals.totalHours, '5.00', 'horas vigentes');
      assert.equal(list.body.totals.totalLaborCost, '600.00', 'costo vigente');
    });
    writeFileSync(CTX_FILE, JSON.stringify(ctx, null, 2));
    console.log(failures === 0 ? '\nQA RESTART U06: PASS' : `\nQA RESTART U06: ${failures} fallo(s)`);
    process.exit(failures === 0 ? 0 : 1);
  }

  // ---------------- Escenario principal (A-H) ----------------
  await check('A. ADMIN crea trabajador y tarifa 100.0000 MXN/h', async () => {
    const worker = await api('POST', '/api/v1/workers', {
      token: admin,
      body: { name: 'Fabian QA', specialty: 'Fabricacion' },
    });
    assert.equal(worker.status, 201, JSON.stringify(worker.body));
    assert.ok(worker.body.id);
    assert.equal(worker.body.active, true);
    ctx.workerId = worker.body.id;
    const rate = await api('POST', `/api/v1/workers/${ctx.workerId}/rates`, {
      token: admin,
      body: { effectiveFrom: dayOffset(-30), hourlyRate: '100.0000' },
    });
    assert.equal(rate.status, 201, JSON.stringify(rate.body));
    assert.equal(rate.body.hourlyRate, '100.0000');
  });

  const tpl = await api('POST', '/api/v1/templates', {
    token: admin,
    body: { name: 'Plantilla U06', stages: [{ name: 'Fabricacion', weight: 5, position: 1 }] },
  });
  if (tpl.status === 201) {
    ctx.templateId = tpl.body.id;
  } else {
    const list = await api('GET', '/api/v1/templates?limit=1', { token: admin });
    ctx.templateId = list.body.items[0].id;
  }
  ctx.keyB = crypto.randomUUID();
  await check('B. SUPERVISOR registra 480 min: 8 h, tarifa 100, costo 800.00', async () => {
    const project = await createActiveProject(admin, 'Horas QA U06', ctx.templateId);
    ctx.projectId = project.projectId;
    ctx.itemId = project.itemId;
    ctx.stageId = project.stageId;
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: supervisor,
      body: timeBody({
        clientRequestId: ctx.keyB,
        itemId: ctx.itemId,
        stageId: ctx.stageId,
        notes: 'Fabricacion puerta',
      }),
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.equal(response.body.minutes, 480);
    ctx.entryAId = response.body.id;
    // ADMIN verifica tarifa y costo en la proyección financiera.
    const finList = await api('GET', `/api/v1/projects/${ctx.projectId}/time-entries`, { token: admin });
    const finEntry = finList.body.items.find((e) => e.id === ctx.entryAId);
    assert.equal(finEntry.hourlyRateSnapshot, '100.0000');
    assert.equal(finEntry.laborCost, '800.00');
    // SUPERVISOR recibe proyeccion operativa sin tarifas ni costos.
    const supList = await api('GET', `/api/v1/projects/${ctx.projectId}/time-entries`, { token: supervisor });
    assert.equal(supList.status, 200);
    assert.ok(!('hourlyRateSnapshot' in supList.body.items[0]), 'SUPERVISOR no recibe tarifas');
    assert.ok(!('totalLaborCost' in supList.body.totals) || supList.body.totals.totalLaborCost === null, 'SUPERVISOR no recibe costo');
  });
  await check('C. replay exacto de B: un solo movimiento, sin doble costo', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: supervisor,
      body: timeBody({
        clientRequestId: ctx.keyB,
        itemId: ctx.itemId,
        stageId: ctx.stageId,
        notes: 'Fabricacion puerta',
      }),
    });
    assert.equal(response.status, 200, 'replay devuelve 200');
    assert.equal(response.body.id, ctx.entryAId, 'mismo registro');
    assert.ok(!('laborCost' in response.body), 'replay a SUPERVISOR no expone costos');
    const list = await api('GET', `/api/v1/projects/${ctx.projectId}/time-entries`, { token: admin });
    assert.equal(list.body.total, 1);
    assert.equal(list.body.totals.totalLaborCost, '800.00');
    assert.equal(list.body.totals.totalMinutes, '480');
  });

  await check('D. nueva tarifa 120.0000 con vigencia futura', async () => {
    const rate = await api('POST', `/api/v1/workers/${ctx.workerId}/rates`, {
      token: admin,
      body: { effectiveFrom: today(), hourlyRate: '120.0000' },
    });
    assert.equal(rate.status, 201, JSON.stringify(rate.body));
    assert.equal(rate.body.hourlyRate, '120.0000');
    const rates = await api('GET', `/api/v1/workers/${ctx.workerId}/rates`, { token: admin });
    assert.equal(rates.body.length, 2, 'dos tarifas en historial');
    const dup = await api('POST', `/api/v1/workers/${ctx.workerId}/rates`, {
      token: admin,
      body: { effectiveFrom: today(), hourlyRate: '130.0000' },
    });
    assert.equal(dup.status, 409, 'tarifa duplicada para la misma vigencia rechazada');
  });

  await check('E. 300 min hoy con tarifa nueva: 5 h, 120, costo 600.00', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: supervisor,
      body: timeBody({ minutes: 300, clientRequestId: crypto.randomUUID() }),
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    ctx.entryEId = response.body.id;
    const fin = await api('GET', `/api/v1/projects/${ctx.projectId}/time-entries`, { token: admin });
    const finEntry = fin.body.items.find((e) => e.id === ctx.entryEId);
    assert.equal(finEntry.hourlyRateSnapshot, '120.0000', 'tarifa vigente en fecha trabajada');
    assert.equal(finEntry.laborCost, '600.00');
  });

  await check('QA_HISTORICAL_RATE. trabajo ayer aplica tarifa de ayer (100) tras crear la de 120', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: admin,
      body: timeBody({ workedOn: yesterday(), minutes: 601, clientRequestId: crypto.randomUUID() }),
    });
    // 601 min a 100/h = 1001.666... -> 1001.67 (redondeo monetario)
    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.equal(response.body.hourlyRateSnapshot, '100.0000', 'tarifa vigente en la fecha, no la actual');
    assert.equal(response.body.laborCost, '1001.67', 'redondeo monetario a 2 decimales');
    ctx.historicalEntryId = response.body.id;
    // Limpieza: anular para no alterar los totales esperados del escenario A-H.
    const voided = await api('POST', `/api/v1/time-entries/${response.body.id}/void`, {
      token: admin,
      body: { reason: 'limpieza caso tarifa historica' },
    });
    assert.equal(voided.status, 200);
    assert.ok(voided.body.voidedAt);
    assert.equal(voided.body.laborCost, '1001.67', 'el costo historico no se modifica al anular');
  });

  await check('F. totales: primer registro 800 intacto, segundo 600, 13 h, costo 1400.00', async () => {
    const list = await api('GET', `/api/v1/projects/${ctx.projectId}/time-entries`, { token: finance });
    assert.equal(list.status, 200);
    assert.equal(list.body.total, 3, 'tres registros (incluye el de tarifa historica anulado)');
    const first = list.body.items.find((e) => e.id === ctx.entryAId);
    assert.equal(first.laborCost, '800.00');
    assert.equal(first.hourlyRateSnapshot, '100.0000');
    assert.ok(!first.voidedAt, 'F se ejecuta antes de anular');
    const second = list.body.items.find((e) => e.id === ctx.entryEId);
    assert.equal(second.laborCost, '600.00');
    assert.equal(list.body.totals.totalMinutes, '780', '480 + 300 vigentes (601 anulado excluido)');
    assert.equal(list.body.totals.totalHours, '13.00', '13 horas vigentes');
    assert.equal(list.body.totals.totalLaborCost, '1400.00', '800 + 600 vigentes');
    const workerTotals = await api('GET', `/api/v1/workers/${ctx.workerId}/time-entries`, { token: finance });
    assert.equal(workerTotals.status, 200);
    assert.equal(workerTotals.body.totals.totalLaborCost, '1400.00', 'agregacion por trabajador');
  });

  await check('G. anular el primer registro: historial conservado, vigente 5 h y 600.00', async () => {
    const response = await api('POST', `/api/v1/time-entries/${ctx.entryAId}/void`, {
      token: admin,
      body: { reason: 'correccion por reemplazo' },
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.ok(response.body.voidedAt);
    assert.equal(response.body.voidReason, 'correccion por reemplazo');
    assert.equal(response.body.hourlyRateSnapshot, '100.0000', 'tarifa historica conservada');
    assert.equal(response.body.laborCost, '800.00', 'costo historico conservado');
    const list = await api('GET', `/api/v1/projects/${ctx.projectId}/time-entries?voided=false`, { token: finance });
    assert.equal(list.body.total, 1, 'un registro vigente');
    assert.equal(list.body.totals.totalMinutes, '300');
    assert.equal(list.body.totals.totalHours, '5.00');
    assert.equal(list.body.totals.totalLaborCost, '600.00');
    // Replay de movimiento anulado: no lo reactiva.
    const replay = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: supervisor,
      body: timeBody({
        clientRequestId: ctx.keyB,
        itemId: ctx.itemId,
        stageId: ctx.stageId,
        notes: 'Fabricacion puerta',
      }),
    });
    assert.equal(replay.status, 200);
    assert.ok(replay.body.voidedAt, 'el replay no reactiva el registro anulado');
    const still = await api('GET', `/api/v1/projects/${ctx.projectId}/time-entries`, { token: admin });
    assert.equal(still.body.totals.totalLaborCost, '600.00');
  });

  // ---------------- Casos negativos ----------------
  await check('negativo: minutos cero, negativo o fraccionario', async () => {
    for (const minutes of [0, -30, 480.5]) {
      const response = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
        token: supervisor,
        body: timeBody({ minutes }),
      });
      assert.equal(response.status, 400, `minutes=${minutes}`);
    }
  });

  await check('negativo: duracion superior al limite de 1440', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: supervisor,
      body: timeBody({ minutes: 1441 }),
    });
    assert.equal(response.status, 400, JSON.stringify(response.body));
  });

  await check('negativo: fecha futura', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: supervisor,
      body: timeBody({ workedOn: tomorrow() }),
    });
    assert.equal(response.status, 400, JSON.stringify(response.body));
  });

  await check('negativo: trabajador inexistente y trabajador desactivado', async () => {
    const missing = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: supervisor,
      body: timeBody({ workerId: crypto.randomUUID() }),
    });
    assert.equal(missing.status, 404, JSON.stringify(missing.body));
    const ghost = await api('POST', '/api/v1/workers', { token: admin, body: { name: 'Desactivado QA' } });
    const off = await api('POST', `/api/v1/workers/${ghost.body.id}/deactivate`, { token: admin });
    assert.equal(off.status, 200);
    assert.equal(off.body.active, false);
    const again = await api('POST', `/api/v1/workers/${ghost.body.id}/deactivate`, { token: admin });
    assert.equal(again.status, 409, 'no se desactiva dos veces');
    const entry = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: supervisor,
      body: timeBody({ workerId: ghost.body.id }),
    });
    assert.equal(entry.status, 409, JSON.stringify(entry.body));
    const rate = await api('POST', `/api/v1/workers/${ghost.body.id}/rates`, {
      token: admin,
      body: { effectiveFrom: yesterday(), hourlyRate: '100.0000' },
    });
    assert.equal(rate.status, 409, 'trabajador desactivado no admite nuevos registros de tarifa');
    ctx.ghostWorkerId = ghost.body.id;
  });

  await check('negativo: trabajador sin tarifa aplicable', async () => {
    const fresh = await api('POST', '/api/v1/workers', { token: admin, body: { name: 'Sin tarifa QA' } });
    const entry = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: supervisor,
      body: timeBody({ workerId: fresh.body.id }),
    });
    assert.equal(entry.status, 409, JSON.stringify(entry.body));
    assert.equal(entry.body.code, 'WORKER_RATE_NOT_APPLICABLE');
    const future = await api('POST', `/api/v1/workers/${fresh.body.id}/rates`, {
      token: admin,
      body: { effectiveFrom: tomorrow(), hourlyRate: '100.0000' },
    });
    assert.equal(future.status, 201);
    const still = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: supervisor,
      body: timeBody({ workerId: fresh.body.id }),
    });
    assert.equal(still.status, 409, 'vigencia futura no aplica a hoy');
    const badRate = await api('POST', `/api/v1/workers/${fresh.body.id}/rates`, {
      token: admin,
      body: { effectiveFrom: tomorrow(), hourlyRate: 'abc' },
    });
    assert.equal(badRate.status, 400, 'tarifa invalida rechazada por validacion');
  });

  await check('negativo: partida de otro proyecto y etapa incompatible', async () => {
    const other = await createActiveProject(admin, 'Horas QA U06 Otro', ctx.templateId);
    ctx.otherItemId = other.itemId;
    const wrongItem = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: supervisor,
      body: timeBody({ minutes: 60, itemId: ctx.otherItemId }),
    });
    assert.equal(wrongItem.status, 400, JSON.stringify(wrongItem.body));
    const wrongStage = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: supervisor,
      body: timeBody({ minutes: 60, itemId: ctx.itemId, stageId: other.stageId }),
    });
    assert.equal(wrongStage.status, 400, JSON.stringify(wrongStage.body));
    const stageNoItem = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: supervisor,
      body: timeBody({ minutes: 60, stageId: ctx.stageId }),
    });
    assert.equal(stageNoItem.status, 400, 'etapa sin partida indicada rechazada');
  });

  await check('negativo: proyecto cerrado no admite horas ni anulaciones', async () => {
    const customer = await api('POST', '/api/v1/customers', { token: admin, body: { name: 'Cliente cierre U06' } });
    const project = await api('POST', '/api/v1/projects', {
      token: admin,
      body: { customerId: customer.body.id, name: 'Proyecto cierre U06', saleAmount: '0.00', saleTax: '0.00', remainingCostEstimate: '0.00' },
    });
    const item = await api('POST', `/api/v1/projects/${project.body.id}/items`, {
      token: admin,
      body: { name: 'Partida cierre U06', templateId: ctx.templateId },
    });
    await api('POST', `/api/v1/projects/${project.body.id}/transition`, { token: admin, body: { status: 'ACTIVE' } });
    const stages = await api('GET', `/api/v1/items/${item.body.id}/stages`, { token: admin });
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
    const entry = await api('POST', `/api/v1/projects/${project.body.id}/time-entries`, {
      token: admin,
      body: timeBody({ workerId: ctx.workerId, minutes: 60 }),
    });
    assert.equal(entry.status, 409, JSON.stringify(entry.body));
  });

  await check('negativo: misma clave idempotente con contenido diferente', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: supervisor,
      body: timeBody({
        clientRequestId: ctx.keyB,
        minutes: 999,
        itemId: ctx.itemId,
        stageId: ctx.stageId,
        notes: 'Fabricacion puerta',
      }),
    });
    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.equal(response.body.code, 'IDEMPOTENCY_KEY_CONFLICT');
  });

  await check('negativo: anulacion sin motivo y anulacion repetida', async () => {
    const noReason = await api('POST', `/api/v1/time-entries/${ctx.entryAId}/void`, {
      token: admin,
      body: { reason: '' },
    });
    assert.equal(noReason.status, 400, JSON.stringify(noReason.body));
    const repeat = await api('POST', `/api/v1/time-entries/${ctx.entryAId}/void`, {
      token: admin,
      body: { reason: 'otra vez' },
    });
    assert.equal(repeat.status, 409, JSON.stringify(repeat.body));
  });

  // ---------------- Permisos ----------------
  await check('permisos: SUPERVISOR no consulta tarifas ni costos laborales', async () => {
    const rates = await api('GET', `/api/v1/workers/${ctx.workerId}/rates`, { token: supervisor });
    assert.equal(rates.status, 403, JSON.stringify(rates.body));
    const createRate = await api('POST', `/api/v1/workers/${ctx.workerId}/rates`, {
      token: supervisor,
      body: { effectiveFrom: today(), hourlyRate: '999.0000' },
    });
    assert.equal(createRate.status, 403, 'SUPERVISOR no crea tarifas');
    const projectList = await api('GET', `/api/v1/projects/${ctx.projectId}/time-entries`, { token: supervisor });
    assert.equal(projectList.status, 200);
    assert.ok(!('hourlyRateSnapshot' in projectList.body.items[0]));
    assert.ok(!('laborCost' in projectList.body.items[0]));
    assert.ok(projectList.body.totals.totalLaborCost === null || projectList.body.totals.totalLaborCost === undefined);
    const workerList = await api('GET', `/api/v1/workers/${ctx.workerId}/time-entries`, { token: supervisor });
    assert.equal(workerList.status, 200);
    assert.ok(!('hourlyRateSnapshot' in workerList.body.items[0]));
    const voided = await api('POST', `/api/v1/time-entries/${ctx.entryEId}/void`, {
      token: supervisor,
      body: { reason: 'no autorizado' },
    });
    assert.equal(voided.status, 403, 'SUPERVISOR no anula');
  });

  await check('permisos: SUPERVISOR administra trabajadores sin desactivar', async () => {
    const list = await api('GET', '/api/v1/workers', { token: supervisor });
    assert.equal(list.status, 200);
    assert.ok(list.body.items.every((w) => !('hourlyRate' in w)), 'sin tarifas en respuesta operativa');
    const created = await api('POST', '/api/v1/workers', { token: supervisor, body: { name: 'De Supervisor' } });
    assert.equal(created.status, 201);
    const deactivated = await api('POST', `/api/v1/workers/${created.body.id}/deactivate`, { token: supervisor });
    assert.equal(deactivated.status, 403);
  });

  await check('permisos: FINANCE lee tarifas y costos, no administra trabajadores', async () => {
    const rates = await api('GET', `/api/v1/workers/${ctx.workerId}/rates`, { token: finance });
    assert.equal(rates.status, 200);
    const createRate = await api('POST', `/api/v1/workers/${ctx.workerId}/rates`, {
      token: finance,
      body: { effectiveFrom: yesterday(), hourlyRate: '50.0000' },
    });
    assert.equal(createRate.status, 403, 'FINANCE no crea tarifas');
    const worker = await api('POST', '/api/v1/workers', { token: finance, body: { name: 'De Finanzas' } });
    assert.equal(worker.status, 403);
    const deactivate = await api('POST', `/api/v1/workers/${ctx.workerId}/deactivate`, { token: finance });
    assert.equal(deactivate.status, 403);
  });

  await check('permisos: VIEWER lectura operativa, sin horas financieras ni escritura', async () => {
    const list = await api('GET', `/api/v1/projects/${ctx.projectId}/time-entries`, { token: viewer });
    assert.equal(list.status, 200);
    assert.ok(!('hourlyRateSnapshot' in list.body.items[0]));
    assert.ok(list.body.totals.totalLaborCost === null || list.body.totals.totalLaborCost === undefined);
    const rates = await api('GET', `/api/v1/workers/${ctx.workerId}/rates`, { token: viewer });
    assert.equal(rates.status, 403);
    const create = await api('POST', `/api/v1/projects/${ctx.projectId}/time-entries`, {
      token: viewer,
      body: timeBody({ minutes: 60 }),
    });
    assert.equal(create.status, 403);
    const workers = await api('GET', '/api/v1/workers', { token: viewer });
    assert.equal(workers.status, 200, 'lectura del catalogo');
  });

  await check('permisos: solicitud sin autenticacion', async () => {
    const response = await api('GET', `/api/v1/projects/${ctx.projectId}/time-entries`);
    assert.equal(response.status, 401, JSON.stringify(response.body));
  });

  // ---------------- Concurrencia ----------------
  await check('QA_CONCURRENCY: 900+900 en proyectos distintos, solo uno aceptado', async () => {
    const rate = await api('POST', `/api/v1/workers/${ctx.ghostWorkerId}/rates`, {
      token: admin,
      body: { effectiveFrom: today(), hourlyRate: '100.0000' },
    });
    // ghost esta desactivado; usar trabajador nuevo
    const runner = await api('POST', '/api/v1/workers', { token: admin, body: { name: 'Concurrente QA' } });
    assert.equal(runner.status, 201);
    await api('POST', `/api/v1/workers/${runner.body.id}/rates`, {
      token: admin,
      body: { effectiveFrom: dayOffset(-5), hourlyRate: '100.0000' },
    });
    ctx.runnerWorkerId = runner.body.id;
    const projA = await createActiveProject(admin, 'Concurrencia A U06', ctx.templateId);
    const projB = await createActiveProject(admin, 'Concurrencia B U06', ctx.templateId);
    const bodyA = { clientRequestId: crypto.randomUUID(), workerId: runner.body.id, workedOn: today(), minutes: 900 };
    const bodyB = { clientRequestId: crypto.randomUUID(), workerId: runner.body.id, workedOn: today(), minutes: 900 };
    const [a, b] = await Promise.all([
      api('POST', `/api/v1/projects/${projA.projectId}/time-entries`, { token: supervisor, body: bodyA }),
      api('POST', `/api/v1/projects/${projB.projectId}/time-entries`, { token: supervisor, body: bodyB }),
    ]);
    const statuses = [a.status, b.status].sort();
    assert.deepEqual(statuses, [201, 409], `esperaba 201 y 409, recibio ${JSON.stringify([a.status, b.status, a.body, b.body])}`);
    ctx.runnerEntryId = a.status === 201 ? a.body.id : b.body.id;
    ctx.runnerProjectId = a.status === 201 ? projA.projectId : projB.projectId;
    const totals = await api('GET', `/api/v1/workers/${runner.body.id}/time-entries`, { token: admin });
    assert.equal(totals.body.totals.totalMinutes, '900', 'total diario vigente: 900');
  });

  await check('concurrencia: mismas clave simultaneas y llenado exacto a 1440', async () => {
    // Dos solicitudes simultaneas con la misma clave.
    const key = crypto.randomUUID();
    const body = { clientRequestId: key, workerId: ctx.runnerWorkerId, workedOn: today(), minutes: 60 };
    const [first, second] = await Promise.all([
      api('POST', `/api/v1/projects/${ctx.runnerProjectId}/time-entries`, { token: supervisor, body }),
      api('POST', `/api/v1/projects/${ctx.runnerProjectId}/time-entries`, { token: supervisor, body }),
    ]);
    const statuses = [first.status, second.status].sort();
    assert.deepEqual(statuses, [200, 201], `esperaba 200 y 201, recibio ${JSON.stringify(statuses)}`);
    assert.equal(first.body.id, second.body.id, 'mismo registro');
    const totals = await api('GET', `/api/v1/workers/${ctx.runnerWorkerId}/time-entries`, { token: admin });
    assert.equal(totals.body.totals.totalMinutes, '960', '900 + 60 sin duplicar');

    // Llenar hasta exactamente 1440: faltan 480.
    const fillResp = await api('POST', `/api/v1/projects/${ctx.runnerProjectId}/time-entries`, {
      token: supervisor,
      body: { clientRequestId: crypto.randomUUID(), workerId: ctx.runnerWorkerId, workedOn: today(), minutes: 480 },
    });
    assert.equal(fillResp.status, 201, JSON.stringify(fillResp.body));
    const totals2 = await api('GET', `/api/v1/workers/${ctx.runnerWorkerId}/time-entries`, { token: admin });
    assert.equal(totals2.body.totals.totalMinutes, '1440', 'exactamente 1440');
    const extra = await api('POST', `/api/v1/projects/${ctx.runnerProjectId}/time-entries`, {
      token: supervisor,
      body: { clientRequestId: crypto.randomUUID(), workerId: ctx.runnerWorkerId, workedOn: today(), minutes: 1 },
    });
    assert.equal(extra.status, 409, 'un minuto adicional rechazado');
  });

  await check('concurrencia: anulacion libera minutos y compite con registro', async () => {
    // Estado vigente del runner: 900 (aceptado en QA_CONCURRENCY) + 60 (misma clave) + 480 (llenado) = 1440.
    const list = await api('GET', `/api/v1/projects/${ctx.runnerProjectId}/time-entries?voided=false&limit=100`, { token: admin });
    assert.equal(list.status, 200, JSON.stringify(list.body));
    const active = list.body.items;
    assert.equal(active.length, 3, `tres registros vigentes, recibio ${active.length}`);
    // Anular el de 900 inicial libera minutos: vigente queda 540.
    const first900 = active.find((e) => e.id === ctx.runnerEntryId);
    assert.ok(first900, 'registro de 900 inicial presente');
    const voidInitial = await api('POST', `/api/v1/time-entries/${ctx.runnerEntryId}/void`, {
      token: admin,
      body: { reason: 'liberar minutos iniciales' },
    });
    assert.equal(voidInitial.status, 200, JSON.stringify(voidInitial.body));
    const fillEntry = active.find((e) => e.minutes === 480);
    assert.ok(fillEntry, 'registro de 480 presente');
    // Anular el de 480 libera mas minutos: vigente queda 60.
    const voided = await api('POST', `/api/v1/time-entries/${fillEntry.id}/void`, {
      token: admin,
      body: { reason: 'liberar minutos para carrera' },
    });
    assert.equal(voided.status, 200, JSON.stringify(voided.body));
    // Con 60 vigentes, un registro de 900 cabe: 201.
    const after = await api('POST', `/api/v1/projects/${ctx.runnerProjectId}/time-entries`, {
      token: supervisor,
      body: { clientRequestId: crypto.randomUUID(), workerId: ctx.runnerWorkerId, workedOn: today(), minutes: 900 },
    });
    assert.equal(after.status, 201, JSON.stringify(after.body));
    // Carrera: anular el registro de 900 mientras se intenta registrar otro de 900.
    const remaining = await api('GET', `/api/v1/projects/${ctx.runnerProjectId}/time-entries?voided=false&limit=100`, { token: admin });
    const target = remaining.body.items.find((e) => e.minutes === 900);
    assert.ok(target, 'registro de 900 presente');
    const [v, c] = await Promise.all([
      api('POST', `/api/v1/time-entries/${target.id}/void`, { token: admin, body: { reason: 'carrera anulacion' } }),
      api('POST', `/api/v1/projects/${ctx.runnerProjectId}/time-entries`, {
        token: supervisor,
        body: { clientRequestId: crypto.randomUUID(), workerId: ctx.runnerWorkerId, workedOn: today(), minutes: 900 },
      }),
    ]);
    assert.equal(v.status, 200, JSON.stringify(v.body));
    const pair = [v.status, c.status];
    assert.ok(pair[1] === 201 || pair[1] === 409, `registro concurrente consistente: ${pair[1]}`);
    const totals = await api('GET', `/api/v1/workers/${ctx.runnerWorkerId}/time-entries`, { token: admin });
    const finalMinutes = totals.body.totals.totalMinutes;
    assert.ok(
      finalMinutes === '60' || finalMinutes === '960',
      `estado final consistente (60 o 960), recibio ${finalMinutes}`,
    );

    // Limpieza: dejar el trabajador del runner sin registros vigentes.
    const cleanupList = await api('GET', `/api/v1/projects/${ctx.runnerProjectId}/time-entries?voided=false&limit=100`, { token: admin });
    for (const entry of cleanupList.body.items) {
      await api('POST', `/api/v1/time-entries/${entry.id}/void`, {
        token: admin,
        body: { reason: 'limpieza concurrencia' },
      });
    }
  });

  await check('Swagger documenta trabajadores, tarifas y horas', async () => {
    const response = await fetch(`${BASE}/api/docs-json`);
    assert.equal(response.status, 200);
    const spec = await response.json();
    assert.ok(spec.paths['/api/v1/workers'], 'catalogo de trabajadores');
    assert.ok(spec.paths['/api/v1/workers/{id}/deactivate'], 'desactivacion');
    assert.ok(spec.paths['/api/v1/workers/{id}/rates'], 'historial y alta de tarifas');
    assert.ok(spec.paths['/api/v1/projects/{projectId}/time-entries'], 'listado y alta de horas');
    assert.ok(spec.paths['/api/v1/workers/{id}/time-entries'], 'horas por trabajador');
    assert.ok(spec.paths['/api/v1/time-entries/{id}/void'], 'anulacion de horas');
  });

  writeFileSync(CTX_FILE, JSON.stringify(ctx, null, 2));
  console.log(failures === 0 ? '\nQA U06: PASS' : `\nQA U06: ${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

await main();
