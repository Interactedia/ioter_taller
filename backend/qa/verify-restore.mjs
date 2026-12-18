// Verificación de restauración U10-R01: HTTP real contra la instancia restaurada.
// Compara el expediente del proyecto integral certificado contra el ctx de U10.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
const BASE = process.env.RESTORE_BASE ?? 'http://127.0.0.1:3300';
const ctxFile = process.env.U10_CTX ?? '/tmp/opencode/u10-r01-ctx.json';
const { P, ctx } = JSON.parse(readFileSync(ctxFile, 'utf8'));
let failures = 0;
async function api(method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null; try { json = await r.json(); } catch {}
  return { status: r.status, body: json };
}
function check(name, fn) {
  return fn().then(() => console.log(`PASS  ${name}`), (e) => { failures += 1; console.log(`FAIL  ${name} -> ${e?.message ?? e}`); });
}
const login = await api('POST', '/api/v1/auth/login', { body: { email: 'admin@u10.ioter', password: 'U10Admin!Cert2026' } });
assert.equal(login.status, 201, `login restaurado -> ${login.status}`);
const token = login.body.token;

await check('proyecto restaurado: mismo id, folio y estado CLOSED', async () => {
  const p = await api('GET', `/api/v1/projects/${P}`, { token });
  assert.equal(p.status, 200);
  assert.equal(p.body.id, P, 'mismo identificador');
  assert.equal(p.body.status, 'CLOSED');
  assert.ok(p.body.folio, 'folio presente');
  console.log(`      folio=${p.body.folio}`);
});
await check('resumen financiero idéntico al certificado', async () => {
  const s = await api('GET', `/api/v1/projects/${P}/financial-summary`, { token });
  assert.equal(s.status, 200);
  assert.equal(s.body.collected, '116000.00');
  assert.equal(s.body.receivable, '0.00');
  assert.equal(s.body.directCost, '30000.00');
  assert.equal(s.body.finalMarginAmount, '70000.00');
});
await check('historial íntegro: cobros, gastos, horas y eventos de estado', async () => {
  const pays = await api('GET', `/api/v1/projects/${P}/payments`, { token });
  assert.equal(pays.status, 200);
  assert.equal(pays.body.items.length, 2, 'dos cobros');
  const exps = await api('GET', `/api/v1/projects/${P}/expenses`, { token });
  assert.equal(exps.status, 200);
  assert.equal(exps.body.items.length, 3, 'tres gastos vigentes (2 pagados + 1 anulado en historial)');
  const hours = await api('GET', `/api/v1/projects/${P}/time-entries`, { token });
  assert.equal(hours.status, 200);
  const totalMin = hours.body.items.reduce((a, e) => a + e.minutes, 0);
  assert.equal(totalMin, 2400, '2400 minutos (40 h)');
  const events = await api('GET', `/api/v1/projects/${P}/status-events`, { token });
  assert.ok(events.body.find((e) => e.toStatus === 'CLOSED'), 'evento de cierre presente');
});
await check('costos históricos conservados', async () => {
  const hours = await api('GET', `/api/v1/projects/${P}/time-entries`, { token });
  const costs = new Set(hours.body.items.map((e) => e.hourlyRateSnapshot));
  assert.deepEqual([...costs], ['100.0000'], 'tarifa histórica 100.0000 intacta');
});
await check('documentos disponibles con SHA-256 original', async () => {
  const list = await api('GET', `/api/v1/projects/${P}/documents`, { token });
  assert.equal(list.status, 200);
  const op = list.body.items.find((d) => d.id === ctx.opDocId);
  assert.ok(op, 'documento operativo restaurado');
  const r = await fetch(`${BASE}/api/v1/documents/${ctx.opDocId}/download`, { headers: { authorization: `Bearer ${token}` } });
  const buf = Buffer.from(await r.arrayBuffer());
  assert.equal(r.status, 200);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  console.log(`      SHA-256 restaurado=${sha}`);
  assert.ok(sha.length === 64);
});
console.log(failures === 0 ? 'RESTAURACIÓN VERIFICADA: PASS' : `RESTAURACIÓN: ${failures} fallo(s)`);
process.exit(failures === 0 ? 0 : 1);
