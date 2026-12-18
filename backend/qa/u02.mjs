// QA U02 — recorrido real HTTP: clientes y proyectos contra NestJS y PostgreSQL 16.
// Uso: node qa/u02.mjs            (recorrido completo)
//      node qa/u02.mjs restart    (solo persistencia tras reiniciar la API)
// DB: ioter_taller_qa (exclusiva de QA). No ejecutar contra ioter_taller.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const BASE = process.env.QA_BASE_URL ?? 'http://127.0.0.1:3311';
const ADMIN_EMAIL = 'admin@ioter.mx';
const ADMIN_PASSWORD = 'QaAdmin#2026';
const SUPERVISOR_PASSWORD = 'QaSuper#2026';
const FINANCE_PASSWORD = 'QaFin#2026';
const VIEWER_PASSWORD = 'QaView#2026';

let failures = 0;
const CTX_FILE = '/tmp/opencode/qa-u02-ctx.json';

function loadCtx() {
  try {
    return JSON.parse(readFileSync(CTX_FILE, 'utf8'));
  } catch {
    return {};
  }
}

const ctx = process.argv[2] === 'restart' ? loadCtx() : {};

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

async function restartCheck() {
  const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  await check('persistencia: proyecto y folio sobreviven al reinicio', async () => {
    const response = await api('GET', `/api/v1/projects/${ctx.projectId}`, { token: admin });
    assert.equal(response.status, 200);
    assert.equal(response.body.folio, ctx.folio);
    assert.equal(response.body.name, 'Mueble cocina QA');
    assert.equal(response.body.status, 'ON_HOLD');
  });
  await check('persistencia: cliente sobrevive al reinicio', async () => {
    const response = await api('GET', `/api/v1/customers/${ctx.customerId}`, { token: admin });
    assert.equal(response.status, 200);
    assert.equal(response.body.name, ctx.customerName);
  });
  console.log(failures === 0 ? '\nQA RESTART U02: PASS' : `\nQA RESTART U02: ${failures} fallo(s)`);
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

  // ---- Escenario principal: ADMIN crea cliente y proyecto, obtiene folio, consulta expediente.
  await check('POST /customers crea cliente (201)', async () => {
    const response = await api('POST', '/api/v1/customers', {
      token: admin,
      body: { name: 'Cliente QA Dos', email: 'cliente2@qa.mx', phone: '9991234567', address: 'Calle 1', notes: 'QA' },
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.equal('archivedAt' in response.body, true);
    ctx.customerId = response.body.id;
    ctx.customerName = response.body.name;
  });

  await check('POST /projects crea proyecto con folio IOT-{n} (201)', async () => {
    const response = await api('POST', '/api/v1/projects', {
      token: admin,
      body: {
        customerId: ctx.customerId,
        name: 'Mueble cocina QA',
        description: 'Pedido de prueba',
        saleAmount: '15000.00',
        saleTax: '2400.00',
        budgetAmount: '9000.00',
        remainingCostEstimate: '500.00',
        startDate: '2026-12-01',
        dueDate: '2027-01-15',
      },
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.match(response.body.folio, /^\d+$/, 'folio debe ser string numerico');
    ctx.projectId = response.body.id;
    ctx.folio = response.body.folio;
  });

  await check('GET /projects/:id devuelve expediente financiero para ADMIN', async () => {
    const response = await api('GET', `/api/v1/projects/${ctx.projectId}`, { token: admin });
    assert.equal(response.status, 200);
    assert.equal(response.body.saleAmount, '15000.00');
    assert.equal(response.body.saleTax, '2400.00');
    assert.equal(response.body.status, 'DRAFT');
    assert.equal(response.body.progress, 0);
  });

  await check('GET /projects/:id/status-events registra la creacion', async () => {
    const response = await api('GET', `/api/v1/projects/${ctx.projectId}/status-events`, { token: admin });
    assert.equal(response.status, 200);
    assert.equal(response.body.length, 1);
    assert.equal(response.body[0].toStatus, 'DRAFT');
    assert.equal(response.body[0].fromStatus, null);
  });

  await check('PATCH /projects/:id modifica datos operativos', async () => {
    const users = await api('GET', '/api/v1/users?q=supervisor', { token: admin });
    const supervisorId = users.body.items[0].id;
    ctx.supervisorId = supervisorId;
    const response = await api('PATCH', `/api/v1/projects/${ctx.projectId}`, {
      token: admin,
      body: { name: 'Mueble cocina QA', dueDate: '2027-01-20', responsibleUserId: supervisorId },
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.dueDate.slice(0, 10), '2027-01-20');
    assert.equal(response.body.responsibleUserId, supervisorId);
  });

  await check('PATCH /projects/:id/financial modifica datos financieros (FINANCE)', async () => {
    const response = await api('PATCH', `/api/v1/projects/${ctx.projectId}/financial`, {
      token: finance,
      body: { saleAmount: '16000.00', budgetAmount: '9500.00' },
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.saleAmount, '16000.00');
    assert.equal(response.body.budgetAmount, '9500.00');
  });

  await check('GET /projects/:id/financial-changes audita antes/despues', async () => {
    const response = await api('GET', `/api/v1/projects/${ctx.projectId}/financial-changes`, { token: admin });
    assert.equal(response.status, 200);
    assert.equal(response.body.length, 1);
    assert.equal(response.body[0].before.saleAmount, '15000.00');
    assert.equal(response.body[0].after.saleAmount, '16000.00');
    assert.equal(response.body[0].before.budgetAmount, '9000.00');
    assert.equal(response.body[0].after.budgetAmount, '9500.00');
  });

  await check('PATCH financiero sin cambios no registra auditoria vacia', async () => {
    await api('PATCH', `/api/v1/projects/${ctx.projectId}/financial`, { token: finance, body: { saleAmount: '16000.00' } });
    const response = await api('GET', `/api/v1/projects/${ctx.projectId}/financial-changes`, { token: admin });
    assert.equal(response.body.length, 1);
  });

  await check('fixture U03: partida con etapas para permitir activacion (ADR-07)', async () => {
    const template = await api('POST', '/api/v1/templates', {
      token: admin,
      body: { name: 'Fixture U02 QA', stages: [{ name: 'Etapa fixture', weight: 1, position: 1 }] },
    });
    assert.equal(template.status, 201, JSON.stringify(template.body));
    const item = await api('POST', `/api/v1/projects/${ctx.projectId}/items`, {
      token: admin,
      body: { name: 'Partida fixture U02', weight: 1, templateId: template.body.id },
    });
    assert.equal(item.status, 201, JSON.stringify(item.body));
  });

  await check('POST /projects/:id/transition ACTIVE->ON_HOLD requiere motivo y lo registra', async () => {
    const activate = await api('POST', `/api/v1/projects/${ctx.projectId}/transition`, {
      token: admin,
      body: { status: 'ACTIVE' },
    });
    assert.equal(activate.status, 200, JSON.stringify(activate.body));
    const hold = await api('POST', `/api/v1/projects/${ctx.projectId}/transition`, {
      token: supervisor,
      body: { status: 'ON_HOLD', reason: 'esperando medidas' },
    });
    assert.equal(hold.status, 200, JSON.stringify(hold.body));
    assert.equal(hold.body.status, 'ON_HOLD');
    const events = await api('GET', `/api/v1/projects/${ctx.projectId}/status-events`, { token: admin });
    assert.equal(events.body.length, 3);
    const last = events.body[2];
    assert.equal(last.fromStatus, 'ACTIVE');
    assert.equal(last.toStatus, 'ON_HOLD');
    assert.equal(last.reason, 'esperando medidas');
  });

  await check('GET /projects lista y filtra por customerId', async () => {
    const response = await api('GET', `/api/v1/projects?customerId=${ctx.customerId}`, { token: admin });
    assert.equal(response.status, 200);
    assert.ok(response.body.total >= 1);
    assert.ok(response.body.items.every((item) => item.customerId === ctx.customerId));
    const filtered = await api('GET', `/api/v1/projects?customerId=${ctx.customerId}&status=ON_HOLD`, { token: admin });
    assert.ok(filtered.body.items.every((item) => item.status === 'ON_HOLD'));
  });

  await check('GET /projects?q=folio encuentra por folio', async () => {
    const response = await api('GET', `/api/v1/projects?q=${ctx.folio}`, { token: admin });
    assert.equal(response.status, 200);
    assert.ok(response.body.items.some((item) => item.id === ctx.projectId));
  });

  // ---- Negativos
  await check('cliente inexistente rechaza creacion de proyecto (404)', async () => {
    const response = await api('POST', '/api/v1/projects', {
      token: admin,
      body: { customerId: '00000000-0000-0000-0000-000000000000', name: 'X', saleAmount: '1', saleTax: '0' },
    });
    assert.equal(response.status, 404);
    assert.equal(response.body.code, 'CUSTOMER_NOT_FOUND');
  });

  await check('cliente archivado rechaza nuevo proyecto (409)', async () => {
    const created = await api('POST', '/api/v1/customers', { token: admin, body: { name: 'Archivo QA' } });
    const archived = await api('POST', `/api/v1/customers/${created.body.id}/archive`, { token: admin, body: {} });
    assert.equal(archived.status, 200);
    assert.notEqual(archived.body.archivedAt, null);
    const doubleArchive = await api('POST', `/api/v1/customers/${created.body.id}/archive`, { token: admin, body: {} });
    assert.equal(doubleArchive.status, 409);
    const response = await api('POST', '/api/v1/projects', {
      token: admin,
      body: { customerId: created.body.id, name: 'X', saleAmount: '1', saleTax: '0' },
    });
    assert.equal(response.status, 409);
    assert.equal(response.body.code, 'CUSTOMER_ARCHIVED');
  });

  await check('dato monetario invalido rechaza creacion (400)', async () => {
    for (const bad of ['-5', '12.345', 'abc', '1,000']) {
      const response = await api('POST', '/api/v1/projects', {
        token: admin,
        body: { customerId: ctx.customerId, name: 'X', saleAmount: bad, saleTax: '0' },
      });
      assert.equal(response.status, 400, `saleAmount=${bad} -> ${response.status}`);
    }
  });

  await check('fecha de entrega anterior al inicio rechaza (400)', async () => {
    const response = await api('POST', '/api/v1/projects', {
      token: admin,
      body: {
        customerId: ctx.customerId, name: 'X', saleAmount: '1', saleTax: '0',
        startDate: '2027-02-01', dueDate: '2027-01-01',
      },
    });
    assert.equal(response.status, 400);
    assert.equal(response.body.code, 'INVALID_DATE_RANGE');
  });

  await check('responsable invalido rechaza (400)', async () => {
    const response = await api('POST', '/api/v1/projects', {
      token: admin,
      body: {
        customerId: ctx.customerId, name: 'X', saleAmount: '1', saleTax: '0',
        responsibleUserId: '00000000-0000-0000-0000-000000000000',
      },
    });
    assert.equal(response.status, 400);
    assert.equal(response.body.code, 'INVALID_RESPONSIBLE');
  });

  await check('propiedades desconocidas rechazan (400)', async () => {
    const response = await api('POST', '/api/v1/projects', {
      token: admin,
      body: { customerId: ctx.customerId, name: 'X', saleAmount: '1', saleTax: '0', status: 'ACTIVE' },
    });
    assert.equal(response.status, 400);
  });

  await check('usuario sin sesion recibe 401', async () => {
    const response = await api('GET', '/api/v1/customers');
    assert.equal(response.status, 401);
  });

  await check('VIEWER no puede modificar cliente (403) ni proyecto (403)', async () => {
    const patch = await api('PATCH', `/api/v1/customers/${ctx.customerId}`, { token: viewer, body: { name: 'Hack' } });
    assert.equal(patch.status, 403);
    const patchProject = await api('PATCH', `/api/v1/projects/${ctx.projectId}`, { token: viewer, body: { name: 'Hack' } });
    assert.equal(patchProject.status, 403);
    const transition = await api('POST', `/api/v1/projects/${ctx.projectId}/transition`, {
      token: viewer, body: { status: 'ACTIVE' },
    });
    assert.equal(transition.status, 403);
  });

  await check('SUPERVISOR no puede crear clientes, proyectos ni tocar financiero', async () => {
    const createCustomer = await api('POST', '/api/v1/customers', { token: supervisor, body: { name: 'S' } });
    assert.equal(createCustomer.status, 403);
    const createProject = await api('POST', '/api/v1/projects', {
      token: supervisor,
      body: { customerId: ctx.customerId, name: 'S', saleAmount: '1', saleTax: '0' },
    });
    assert.equal(createProject.status, 403);
    const financial = await api('PATCH', `/api/v1/projects/${ctx.projectId}/financial`, {
      token: supervisor, body: { saleAmount: '999999' },
    });
    assert.equal(financial.status, 403);
    const finChanges = await api('GET', `/api/v1/projects/${ctx.projectId}/financial-changes`, { token: supervisor });
    assert.equal(finChanges.status, 403);
  });

  await check('SUPERVISOR no puede transicionar a estados exclusivos de ADMIN (403)', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/transition`, {
      token: supervisor, body: { status: 'CANCELLED', reason: 'intentando' },
    });
    assert.equal(response.status, 403);
  });

  await check('SUPERVISOR y VIEWER no ven campos financieros en detalle ni listado', async () => {
    const detail = await api('GET', `/api/v1/projects/${ctx.projectId}`, { token: supervisor });
    assert.equal(detail.status, 200);
    for (const field of ['saleAmount', 'saleTax', 'budgetAmount', 'remainingCostEstimate']) {
      assert.equal(field in detail.body, false, `detalle expone ${field}`);
    }
    const viewerDetail = await api('GET', `/api/v1/projects/${ctx.projectId}`, { token: viewer });
    assert.equal(viewerDetail.status, 200);
    assert.equal('saleAmount' in viewerDetail.body, false);
    const listed = await api('GET', '/api/v1/projects?limit=100', { token: viewer });
    for (const item of listed.body.items) {
      assert.equal('saleAmount' in item, false, 'listado expone saleAmount a VIEWER');
    }
    const superList = await api('GET', '/api/v1/projects?limit=100', { token: supervisor });
    for (const item of superList.body.items) {
      assert.equal('saleAmount' in item, false, 'listado expone saleAmount a SUPERVISOR');
    }
    const adminList = await api('GET', '/api/v1/projects?limit=100', { token: admin });
    assert.ok(adminList.body.items.some((item) => 'saleAmount' in item), 'ADMIN debe ver saleAmount');
  });

  await check('estado sin sesion en escritura: 401', async () => {
    const response = await api('POST', '/api/v1/projects', {
      body: { customerId: ctx.customerId, name: 'X', saleAmount: '1', saleTax: '0' },
    });
    assert.equal(response.status, 401);
  });

  await check('folios concurrentes: sin duplicados ni huecos logicos', async () => {
    const bodies = Array.from({ length: 8 }, (_, i) => ({
      customerId: ctx.customerId,
      name: `Concurrencia ${i}`,
      saleAmount: '1',
      saleTax: '0',
    }));
    const results = await Promise.all(
      bodies.map((body) => api('POST', '/api/v1/projects', { token: finance, body })),
    );
    assert.ok(results.every((r) => r.status === 201), JSON.stringify(results.map((r) => r.status)));
    const folios = results.map((r) => r.body.folio);
    assert.equal(new Set(folios).size, folios.length, `folios duplicados: ${folios}`);
    const folioInts = folios.map(Number).sort((a, b) => a - b);
    for (let i = 1; i < folioInts.length; i += 1) {
      assert.ok(folioInts[i] > folioInts[i - 1]);
    }
    ctx.concFolios = folioInts;
  });

  await check('Swagger documenta customers y projects', async () => {
    const response = await fetch(`${BASE}/api/docs-json`);
    assert.equal(response.status, 200);
    const spec = await response.json();
    assert.ok(spec.paths['/api/v1/customers']);
    assert.ok(spec.paths['/api/v1/projects']);
    assert.ok(spec.paths['/api/v1/projects/{id}/financial']);
    assert.ok(spec.paths['/api/v1/projects/{id}/transition']);
  });

  writeFileSync(CTX_FILE, JSON.stringify(ctx));
  console.log(failures === 0 ? '\nQA U02: PASS' : `\nQA U02: ${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

await main();
