// QA U10 — certificación integral sobre entorno aislado (ioter_u10_install_r01 / bucket ioter-u10-install-r01).
// Fases C (escenario integral), D-parcial (venta cero, tarifa histórica, corrección financiera),
// E-parcial (permisos) y C-documents, conforme al IMPLEMENTATION_PACKET U10.
// HTTP real + PostgreSQL 16 real + MinIO real. Sin mocks.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const BASE = process.env.QA_BASE_URL ?? 'http://127.0.0.1:3100';
const RUN_ID = crypto.randomUUID().slice(0, 8);
const FIXTURES = import.meta.dirname + '/fixtures';
const DB_URL = process.env.QA_DB_URL ?? 'postgresql://ioter_u10_app:U10certPass2026x@127.0.0.1:5432/ioter_u10_install_r01';
const BUCKET = process.env.QA_BUCKET ?? 'ioter-u10-install-r01';
const MC_ALIAS = 'u10local';
const OUT = process.env.U10_OUT ?? '/tmp/opencode/u10-r01-ctx.json';

let failures = 0;
function check(name, fn) {
  return fn().then(
    () => console.log(`PASS  ${name}`),
    (e) => { failures += 1; console.log(`FAIL  ${name} -> ${e?.message ?? e} ${e?.expected !== undefined ? `[esperado=${JSON.stringify(e.expected)} observado=${JSON.stringify(e.actual)}]` : ''}\n${e?.stack ?? ''}`); },
  );
}
async function api(method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await r.json(); } catch {}
  return { status: r.status, body: json };
}
async function upload(path, { token, buffer, filename, mime, fields }) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields ?? {})) form.append(k, v);
  form.append('file', new Blob([buffer], { type: mime }), filename);
  const r = await fetch(`${BASE}${path}`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
  let json = null;
  try { json = await r.json(); } catch {}
  return { status: r.status, body: json };
}
async function downloadRaw(path, token) {
  const r = await fetch(`${BASE}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  const buffer = Buffer.from(await r.arrayBuffer());
  return { status: r.status, buffer };
}
async function login(email, password) {
  const r = await api('POST', '/api/v1/auth/login', { body: { email, password } });
  assert.equal(r.status, 201, `login ${email} -> ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.token;
}
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
const dayOffset = (days) => {
  const d = new Date(Date.now() + days * 24 * 3600 * 1000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(d);
};
function assertSummary(summary, expected, label) {
  for (const [key, value] of Object.entries(expected)) {
    assert.equal(summary[key], value, `${label}: ${key} esperado ${value}, observado ${summary[key]}`);
  }
}
async function summaryOf(token, projectId) {
  const r = await api('GET', `/api/v1/projects/${projectId}/financial-summary`, { token });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
}

const admin = await login('admin@u10.ioter', 'U10Admin!Cert2026');
const supervisor = await login('supervisor@u10.ioter', 'U10Super!Cert2026');
const finance = await login('finance@u10.ioter', 'U10Fin!Cert2026');
const viewer = await login('viewer@u10.ioter', 'U10View!Cert2026');
const ctx = {};

// ---------------------------------------------------------------- Catálogo común
const template = await api('POST', '/api/v1/templates', {
  token: admin,
  body: { name: `Plantilla U10 ${RUN_ID}`, stages: [{ name: 'Fabricacion', weight: 5, position: 1 }] },
});
assert.equal(template.status, 201, JSON.stringify(template.body));
ctx.templateId = template.body.id;
const category = await api('POST', '/api/v1/expense-categories', {
  token: admin, body: { name: `Materiales U10 ${RUN_ID}` },
});
assert.equal(category.status, 201, JSON.stringify(category.body));
ctx.categoryId = category.body.id;
const supplier = await api('POST', '/api/v1/suppliers', {
  token: admin, body: { name: `Proveedor U10 ${RUN_ID}` },
});
assert.equal(supplier.status, 201, JSON.stringify(supplier.body));
const worker = await api('POST', '/api/v1/workers', { token: admin, body: { name: `Operario U10 ${RUN_ID}`, specialty: 'Fabricacion' } });
assert.equal(worker.status, 201, JSON.stringify(worker.body));
ctx.workerId = worker.body.id;
const rate = await api('POST', `/api/v1/workers/${ctx.workerId}/rates`, {
  token: admin, body: { effectiveFrom: dayOffset(-30), hourlyRate: '100.0000' },
});
assert.equal(rate.status, 201, JSON.stringify(rate.body));

// ---------------------------------------------------------------- Proyecto integral
const customer = await api('POST', '/api/v1/customers', { token: admin, body: { name: `Cliente U10 ${RUN_ID}` } });
assert.equal(customer.status, 201, JSON.stringify(customer.body));
const project = await api('POST', '/api/v1/projects', {
  token: admin,
  body: {
    customerId: customer.body.id,
    name: 'Proyecto integral U10',
    saleAmount: '100000.00',
    saleTax: '16000.00',
    budgetAmount: '60000.00',
    remainingCostEstimate: '30000.00',
  },
});
assert.equal(project.status, 201, JSON.stringify(project.body));
const P = project.body.id;

// Dos partidas de igual peso.
const itemA = await api('POST', `/api/v1/projects/${P}/items`, { token: admin, body: { name: 'Partida A', weight: 1, templateId: ctx.templateId } });
assert.equal(itemA.status, 201, JSON.stringify(itemA.body));
const itemB = await api('POST', `/api/v1/projects/${P}/items`, { token: admin, body: { name: 'Partida B', weight: 1, templateId: ctx.templateId } });
assert.equal(itemB.status, 201, JSON.stringify(itemB.body));
const stagesA = await api('GET', `/api/v1/items/${itemA.body.id}/stages`, { token: admin });
const stagesB = await api('GET', `/api/v1/items/${itemB.body.id}/stages`, { token: admin });
const stageA = stagesA.body[0].id;
const stageB = stagesB.body[0].id;

const active = await api('POST', `/api/v1/projects/${P}/transition`, { token: admin, body: { status: 'ACTIVE' } });
assert.equal(active.status, 200, JSON.stringify(active.body));

await check('C1. cobro inicial 58000 → saldo 58000', async () => {
  const pay = await api('POST', `/api/v1/projects/${P}/payments`, {
    token: finance,
    body: { clientRequestId: crypto.randomUUID(), amount: '58000.00', paidOn: today(), method: 'TRANSFER' },
  });
  assert.equal(pay.status, 201, JSON.stringify(pay.body));
  const s = await summaryOf(admin, P);
  assert.equal(s.collected, '58000.00');
  assert.equal(s.receivable, '58000.00');
});

await check('C2. gastos: materiales 20000 + servicio 6000 → 26000', async () => {
  const mat = await api('POST', `/api/v1/projects/${P}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(), categoryId: ctx.categoryId, supplierId: supplier.body.id,
      description: 'Materiales U10', netAmount: '20000.00', taxAmount: '3200.00', nonRecoverableTax: '0.00',
      incurredOn: today(), paidOn: today(),
    },
  });
  assert.equal(mat.status, 201, JSON.stringify(mat.body));
  ctx.materialsExpenseId = mat.body.id;
  const srv = await api('POST', `/api/v1/projects/${P}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(), categoryId: ctx.categoryId, supplierId: supplier.body.id,
      description: 'Servicio externo U10', netAmount: '6000.00', taxAmount: '960.00', nonRecoverableTax: '0.00',
      incurredOn: today(), paidOn: today(),
    },
  });
  assert.equal(srv.status, 201, JSON.stringify(srv.body));
  const s = await summaryOf(admin, P);
  assert.equal(s.expenseCost, '26000.00');
});

await check('C3. mano de obra 40h a 100.0000 → costo laboral 4000', async () => {
  // 40 horas = 2400 minutos en cinco jornadas de 480 minutos.
  for (let i = 0; i < 5; i += 1) {
    const entry = await api('POST', `/api/v1/projects/${P}/time-entries`, {
      token: admin,
      body: {
        clientRequestId: crypto.randomUUID(), workerId: ctx.workerId,
        workedOn: dayOffset(-1 - i), minutes: 480, itemId: itemA.body.id, stageId: stageA,
      },
    });
    assert.equal(entry.status, 201, JSON.stringify(entry.body));
  }
  const s = await summaryOf(admin, P);
  assert.equal(s.laborCost, '4000.00');
  assert.equal(s.directCost, '30000.00');
});

await check('C4. resultados financieros proyectados exactos', async () => {
  const s = await summaryOf(admin, P);
  assertSummary(s, {
    saleAmount: '100000.00',
    saleTax: '16000.00',
    saleTotal: '116000.00',
    collected: '58000.00',
    receivable: '58000.00',
    expenseCost: '26000.00',
    laborCost: '4000.00',
    directCost: '30000.00',
    budgetAmount: '60000.00',
    remainingCostEstimate: '30000.00',
    projectedCost: '60000.00',
    projectedMarginAmount: '40000.00',
    projectedMarginPct: '40.00',
  }, 'resumen proyectado');
});

await check('C5. producción 65%: partida A al 100%, partida B al 30%', async () => {
  const pa = await api('POST', `/api/v1/stages/${stageA}/progress`, { token: admin, body: { progress: 100 } });
  assert.equal(pa.status, 200, JSON.stringify(pa.body));
  const pb = await api('POST', `/api/v1/stages/${stageB}/progress`, { token: admin, body: { progress: 30 } });
  assert.equal(pb.status, 200, JSON.stringify(pb.body));
  const proj = await api('GET', `/api/v1/projects/${P}`, { token: admin });
  assert.equal(proj.status, 200, JSON.stringify(proj.body));
  assert.equal(proj.body.progress, 65, `progreso esperado 65, observado ${proj.body.progress}`);
});

await check('C6. documentos: operativo y financiero, SHA-256 y permisos', async () => {
  const planoBuf = readFileSync(`${FIXTURES}/plano.pdf`);
  const opDoc = await upload(`/api/v1/projects/${P}/documents`, {
    token: admin, buffer: planoBuf, filename: 'plano.pdf', mime: 'application/pdf',
    fields: { classification: 'OPERATIONAL', itemId: itemA.body.id },
  });
  assert.equal(opDoc.status, 201, JSON.stringify(opDoc.body));
  ctx.opDocId = opDoc.body.id;
  const finBuf = readFileSync(`${FIXTURES}/foto.png`);
  const finDoc = await upload(`/api/v1/projects/${P}/documents`, {
    token: finance, buffer: finBuf, filename: 'comprobante.png', mime: 'image/png',
    fields: { classification: 'FINANCIAL', expenseId: ctx.materialsExpenseId },
  });
  assert.equal(finDoc.status, 201, JSON.stringify(finDoc.body));
  ctx.finDocId = finDoc.body.id;
  // Descarga operativa: bytes idénticos.
  const dl = await downloadRaw(`/api/v1/documents/${ctx.opDocId}/download`, admin);
  assert.equal(dl.status, 200);
  const sha = crypto.createHash('sha256').update(dl.buffer).digest('hex');
  const row = execFileSync('psql', [DB_URL, '-tAc',
    `SELECT sha256 FROM documents WHERE id='${ctx.opDocId}'`], { encoding: 'utf8' }).trim();
  assert.equal(sha, row, 'SHA-256 descargado = SHA-256 registrado');
  // SUPERVISOR puede el operativo...
  const dlSup = await downloadRaw(`/api/v1/documents/${ctx.opDocId}/download`, supervisor);
  assert.equal(dlSup.status, 200);
  // ...pero no el financiero ajeno.
  const denied = await downloadRaw(`/api/v1/documents/${ctx.finDocId}/download`, supervisor);
  assert.equal(denied.status, 404, `supervisor descargó financiero ajeno (${denied.status})`);
});

await check('C7. tarifa histórica: subir a 120 no recalcula las 40h (4000)', async () => {
  const newRate = await api('POST', `/api/v1/workers/${ctx.workerId}/rates`, {
    token: admin, body: { effectiveFrom: dayOffset(1), hourlyRate: '120.0000' },
  });
  assert.equal(newRate.status, 201, JSON.stringify(newRate.body));
  const s = await summaryOf(admin, P);
  assert.equal(s.laborCost, '4000.00');
});

await check('C8. corrección financiera: registrar y anular gasto de prueba', async () => {
  const before = await summaryOf(admin, P);
  const test = await api('POST', `/api/v1/projects/${P}/expenses`, {
    token: finance,
    body: {
      clientRequestId: crypto.randomUUID(), categoryId: ctx.categoryId,
      description: 'Gasto de prueba U10', netAmount: '777.00', taxAmount: '0.00', nonRecoverableTax: '0.00',
      incurredOn: today(),
    },
  });
  assert.equal(test.status, 201, JSON.stringify(test.body));
  const mid = await summaryOf(admin, P);
  assert.equal(mid.expenseCost, '26777.00');
  const voided = await api('POST', `/api/v1/expenses/${test.body.id}/void`, {
    token: finance, body: { reason: 'Corrección de escenario U10' },
  });
  assert.equal(voided.status, 200, JSON.stringify(voided.body));
  const after = await summaryOf(admin, P);
  assert.equal(after.expenseCost, before.expenseCost, 'totales vigentes restaurados');
  // Historial conservado con importe original.
  const history = await api('GET', `/api/v1/projects/${P}/expenses?voided=true`, { token: finance });
  assert.equal(history.status, 200);
  const v = history.body.items.find((e) => e.id === test.body.id);
  assert.ok(v, 'gasto anulado visible en historial');
  assert.equal(v.netAmount, '777.00', 'importe original conservado');
});

await check('C9. dashboard refleja el expediente', async () => {
  const ops = await api('GET', '/api/v1/dashboard/operations', { token: admin });
  assert.equal(ops.status, 200, `operations -> ${ops.status} ${JSON.stringify(ops.body)}`);
  const fin = await api('GET', '/api/v1/dashboard/finance', { token: admin });
  assert.equal(fin.status, 200, `finance -> ${fin.status} ${JSON.stringify(fin.body)}`);
});

// ---------------------------------------------------------------- Finalización
await check('C10. cierre ADMIN: entrega, liquidación, estimate 0, CLOSED', async () => {
  const pb2 = await api('POST', `/api/v1/stages/${stageB}/progress`, { token: admin, body: { progress: 100 } });
  assert.equal(pb2.status, 200, JSON.stringify(pb2.body));
  const delivered = await api('POST', `/api/v1/projects/${P}/transition`, { token: admin, body: { status: 'DELIVERED' } });
  assert.equal(delivered.status, 200, JSON.stringify(delivered.body));
  // Cierre con saldo pendiente se rechaza.
  const early = await api('POST', `/api/v1/projects/${P}/transition`, { token: admin, body: { status: 'CLOSED' } });
  assert.equal(early.status, 409, JSON.stringify(early.body));
  const settle = await api('POST', `/api/v1/projects/${P}/payments`, {
    token: finance,
    body: { clientRequestId: crypto.randomUUID(), amount: '58000.00', paidOn: today(), method: 'TRANSFER' },
  });
  assert.equal(settle.status, 201, JSON.stringify(settle.body));
  // Gastos pendientes: todos ya pagados o marcados como pagados.
  const allExp = await api('GET', `/api/v1/projects/${P}/expenses`, { token: finance });
  assert.equal(allExp.status, 200, JSON.stringify(allExp.body));
  for (const e of allExp.body.items ?? []) {
    // Los gastos anulados no se pagan (ADR-07): el backend responde 409 EXPENSE_VOIDED.
    if (e.voidedAt) continue;
    if (e.paymentStatus !== 'PAID') {
      const paid = await api('POST', `/api/v1/expenses/${e.id}/mark-paid`, { token: finance, body: { paidOn: today() } });
      assert.equal(paid.status, 200, JSON.stringify(paid.body));
    }
  }
  const est = await api('PATCH', `/api/v1/projects/${P}/financial`, {
    token: finance, body: { remainingCostEstimate: '0.00' },
  });
  assert.equal(est.status, 200, JSON.stringify(est.body));
  const closed = await api('POST', `/api/v1/projects/${P}/transition`, { token: admin, body: { status: 'CLOSED' } });
  assert.equal(closed.status, 200, JSON.stringify(closed.body));
  const proj = await api('GET', `/api/v1/projects/${P}`, { token: admin });
  assert.equal(proj.body.status, 'CLOSED');
  const s = await summaryOf(admin, P);
  assertSummary(s, {
    collected: '116000.00',
    receivable: '0.00',
    directCost: '30000.00',
    finalMarginAmount: '70000.00',
  }, 'cierre');
  // El contrato expone el margen final en importe; el porcentaje se deriva de la venta neta.
  const pct = (Number(s.finalMarginAmount) / Number(s.saleAmount)) * 100;
  assert.equal(pct.toFixed(2), '70.00', `margen directo final esperado 70.00%, observado ${pct.toFixed(2)}%`);
});

await check('C11. proyecto cerrado: historial y protección contra cambios', async () => {
  const pay = await api('POST', `/api/v1/projects/${P}/payments`, {
    token: admin, body: { clientRequestId: crypto.randomUUID(), amount: '1.00', paidOn: today(), method: 'CASH' },
  });
  assert.equal(pay.status, 409, `pago post-cierre -> ${pay.status}`);
  const change = await api('PATCH', `/api/v1/projects/${P}/financial`, {
    token: finance, body: { remainingCostEstimate: '10.00' },
  });
  assert.equal(change.status, 409, `cambio financiero post-cierre -> ${change.status}`);
  const events = await api('GET', `/api/v1/projects/${P}/status-events`, { token: admin });
  assert.equal(events.status, 200);
  assert.ok(events.body.find((e) => e.toStatus === 'CLOSED'), 'evento de cierre registrado');
});

// ---------------------------------------------------------------- D. venta cero
await check('D1. proyecto con saleAmount=0: sin división entre cero, serialización ADR', async () => {
  const c0 = await api('POST', '/api/v1/customers', { token: admin, body: { name: `Cliente cero U10 ${RUN_ID}` } });
  assert.equal(c0.status, 201);
  const p0 = await api('POST', '/api/v1/projects', {
    token: admin,
    body: { customerId: c0.body.id, name: 'Proyecto venta cero U10', saleAmount: '0.00', saleTax: '0.00' },
  });
  assert.equal(p0.status, 201, JSON.stringify(p0.body));
  const i0 = await api('POST', `/api/v1/projects/${p0.body.id}/items`, { token: admin, body: { name: 'Partida cero', templateId: ctx.templateId } });
  assert.equal(i0.status, 201);
  const act = await api('POST', `/api/v1/projects/${p0.body.id}/transition`, { token: admin, body: { status: 'ACTIVE' } });
  assert.equal(act.status, 200, JSON.stringify(act.body));
  const s0 = await summaryOf(admin, p0.body.id);
  assert.equal(s0.saleAmount, '0.00');
  assert.equal(s0.collected, '0.00');
  // margen porcentual debe ser null (no NaN/Infinity) con venta cero; serialización ADR intacta.
  assert.equal(s0.projectedMarginPct, null, `projectedMarginPct con venta cero: ${JSON.stringify(s0.projectedMarginPct)}`);
  const dash = await api('GET', '/api/v1/dashboard/finance', { token: admin });
  assert.equal(dash.status, 200, `dashboard finance con venta cero -> ${dash.status}`);
  const body = JSON.stringify(dash.body);
  assert.ok(!body.includes('NaN') && !body.includes('Infinity'), 'dashboard sin NaN/Infinity');
});

// ---------------------------------------------------------------- E. seguridad
await check('E1. sesión: logout revoca la sesión y /auth/me deja de funcionar', async () => {
  // Sesión propia para no invalidar el token usado por otros chequeos.
  const throwaway = await login('viewer@u10.ioter', 'U10View!Cert2026');
  const before = await api('GET', '/api/v1/auth/me', { token: throwaway });
  assert.equal(before.status, 200);
  const r = await api('POST', '/api/v1/auth/logout', { token: throwaway });
  assert.ok([200, 201, 204].includes(r.status), `logout -> ${r.status} ${JSON.stringify(r.body)}`);
  const me = await api('GET', '/api/v1/auth/me', { token: throwaway });
  assert.equal(me.status, 401, `me tras logout -> ${me.status}`);
});
await check('E2. denegación por defecto: anónimo sin sesión', async () => {
  const r = await api('GET', '/api/v1/projects', {});
  assert.equal(r.status, 401, `anónimo -> ${r.status}`);
});
await check('E4. SUPERVISOR sin resumen financiero, sin cobros y proyecto operativo sin precios', async () => {
  const denied = await api('GET', `/api/v1/projects/${P}/payments`, { token: supervisor });
  assert.ok([403, 404].includes(denied.status), `pagos para supervisor -> ${denied.status} ${JSON.stringify(denied.body)}`);
  const deniedSummary = await api('GET', `/api/v1/projects/${P}/financial-summary`, { token: supervisor });
  assert.ok([403, 404].includes(deniedSummary.status), `financial-summary para supervisor -> ${deniedSummary.status}`);
  // El proyecto operativo no debe exponer importes.
  const proj = await api('GET', `/api/v1/projects/${P}`, { token: supervisor });
  assert.equal(proj.status, 200);
  const body = JSON.stringify(proj.body);
  for (const banned of ['saleAmount', 'saleTax', 'budgetAmount', 'remainingCostEstimate']) {
    assert.ok(!body.includes(banned), `campo financiero expuesto a SUPERVISOR en proyecto: ${banned}`);
  }
});
await check('E5. VIEWER denegación por defecto en escritura', async () => {
  const r = await api('POST', '/api/v1/customers', { token: viewer, body: { name: 'X' } });
  assert.ok([403, 404].includes(r.status), `customer create viewer -> ${r.status}`);
});
await check('E6. DTO estricto: propiedades desconocidas rechazadas', async () => {
  const r = await api('POST', '/api/v1/customers', { token: admin, body: { name: 'Y', hackerField: 'x' } });
  assert.equal(r.status, 400, `propiedad desconocida -> ${r.status}`);
});
await check('E7. rate limit de login: 6 fallos del mismo correo -> 429; credencial correcta de otro correo sigue OK', async () => {
  let limited = false;
  for (let i = 0; i < 8; i += 1) {
    const r = await api('POST', '/api/v1/auth/login', { body: { email: 'victim@u10.ioter', password: 'incorrecta' } });
    if (r.status === 429) { limited = true; break; }
    assert.ok([401, 400].includes(r.status), `login inválido -> ${r.status}`);
  }
  assert.ok(limited, 'rate limit no alcanzado tras 8 intentos');
  const ok = await api('POST', '/api/v1/auth/login', { body: { email: 'admin@u10.ioter', password: 'U10Admin!Cert2026' } });
  assert.equal(ok.status, 201, `login correcto tras bloqueo de otro correo -> ${ok.status}`);
});

// ---------------------------------------------------------------- Persistencia de resultados para backup/restore
const fs = await import('node:fs');
fs.writeFileSync(OUT, JSON.stringify({ P, ctx, RUN_ID }, null, 2));
console.log(failures === 0 ? '\nQA U10 escenarios: PASS' : `\nQA U10 escenarios: ${failures} fallo(s)`);
process.exit(failures === 0 ? 0 : 1);
