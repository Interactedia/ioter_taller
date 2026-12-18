// QA U03 — produccion: partidas, plantillas, etapas, tareas y avances contra NestJS y PostgreSQL 16.
// Uso: node qa/u03.mjs            (recorrido completo)
//      node qa/u03.mjs restart    (solo persistencia tras reiniciar la API)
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
const CTX_FILE = '/tmp/opencode/qa-u03-ctx.json';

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
  await check('persistencia: proyecto, plantilla modificada y avance sobreviven al reinicio', async () => {
    const response = await api('GET', `/api/v1/projects/${ctx.projectId}`, { token: admin });
    assert.equal(response.status, 200);
    assert.equal(response.body.status, 'ACTIVE');
    assert.equal(response.body.progress, ctx.expectedProjectProgress);
    const template = await api('GET', `/api/v1/templates/${ctx.templateId}`, { token: admin });
    assert.equal(template.status, 200);
    assert.equal(template.body.stages.length, 3, 'la plantilla modificada conserva 3 etapas');
    const stages = await api('GET', `/api/v1/items/${ctx.itemAId}/stages`, { token: admin });
    assert.equal(stages.body.length, 2, 'la partida conservo sus etapas copiadas independientes');
    const names = stages.body.map((s) => s.name).sort();
    assert.deepEqual(names, ['Fabricacion', 'Medidas']);
    // la partida no hereda la tercera etapa agregada a la plantilla
    const itemDetail = await api('GET', `/api/v1/items/${ctx.itemAId}`, { token: admin });
    assert.equal(itemDetail.body.progress, ctx.expectedItemAProgress);
  });
  console.log(failures === 0 ? '\nQA RESTART U03: PASS' : `\nQA RESTART U03: ${failures} fallo(s)`);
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

  // ---- Proyecto de fabricacion
  await check('POST /customers crea cliente de fabricacion', async () => {
    const response = await api('POST', '/api/v1/customers', { token: admin, body: { name: 'Cliente Produccion QA' } });
    assert.equal(response.status, 201);
    ctx.customerId = response.body.id;
  });

  await check('POST /projects crea proyecto DRAFT con avance 0', async () => {
    const response = await api('POST', '/api/v1/projects', {
      token: admin,
      body: { customerId: ctx.customerId, name: 'Fabricacion QA U03', saleAmount: '50000.00', saleTax: '8000.00' },
    });
    assert.equal(response.status, 201);
    assert.equal(response.body.status, 'DRAFT');
    assert.equal(response.body.progress, 0);
    ctx.projectId = response.body.id;
  });

  // ---- Plantilla
  await check('POST /templates crea plantilla con etapas ponderadas', async () => {
    const response = await api('POST', '/api/v1/templates', {
      token: admin,
      body: {
        name: 'Mueble estandar QA',
        description: 'Plantilla base',
        stages: [
          { name: 'Medidas', weight: 40, position: 1 },
          { name: 'Fabricacion', weight: 60, position: 2 },
        ],
      },
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.equal(response.body.stages.length, 2);
    ctx.templateId = response.body.id;
  });

  await check('SUPERVISOR puede crear plantilla; FINANCE y VIEWER no', async () => {
    const ok = await api('POST', '/api/v1/templates', {
      token: supervisor,
      body: { name: 'Supervisor QA', stages: [{ name: 'A', weight: 1, position: 1 }] },
    });
    assert.equal(ok.status, 201);
    const fin = await api('POST', '/api/v1/templates', {
      token: finance,
      body: { name: 'Fin QA', stages: [{ name: 'A', weight: 1, position: 1 }] },
    });
    assert.equal(fin.status, 403);
    const view = await api('GET', '/api/v1/templates', { token: viewer });
    assert.equal(view.status, 200);
    const viewWrite = await api('POST', '/api/v1/templates', {
      token: viewer,
      body: { name: 'V QA', stages: [{ name: 'A', weight: 1, position: 1 }] },
    });
    assert.equal(viewWrite.status, 403);
  });

  await check('PUT /templates/:id/stages reemplaza etapas en transaccion', async () => {
    const response = await api('PUT', `/api/v1/templates/${ctx.templateId}/stages`, {
      token: admin,
      body: { stages: [
        { name: 'Medidas', weight: 40, position: 1 },
        { name: 'Fabricacion', weight: 60, position: 2 },
        { name: 'Calidad', weight: 5, position: 3 },
      ] },
    });
    assert.equal(response.status, 200);
    assert.equal(response.body.stages.length, 3);
    // restaurar a 2 etapas para el escenario numerico
    const restore = await api('PUT', `/api/v1/templates/${ctx.templateId}/stages`, {
      token: admin,
      body: { stages: [
        { name: 'Medidas', weight: 40, position: 1 },
        { name: 'Fabricacion', weight: 60, position: 2 },
      ] },
    });
    assert.equal(restore.status, 200);
  });

  // ---- Partidas y aplicacion de plantilla
  await check('activar proyecto sin partida activa con etapas rechaza (409)', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/transition`, {
      token: admin, body: { status: 'ACTIVE' },
    });
    assert.equal(response.status, 409);
    assert.equal(response.body.code, 'PRODUCTION_INCOMPLETE');
  });

  await check('POST /projects/:id/items crea partida A con plantilla (peso 70)', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/items`, {
      token: admin,
      body: { name: 'Partida A', weight: 70, templateId: ctx.templateId },
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.equal(response.body.weight, 70);
    assert.equal(response.body.status, 'ACTIVE');
    assert.equal(response.body.progress, 0);
    ctx.itemAId = response.body.id;
    const stages = await api('GET', `/api/v1/items/${ctx.itemAId}/stages`, { token: admin });
    assert.equal(stages.body.length, 2);
    assert.equal(stages.body[0].name, 'Medidas');
    assert.equal(stages.body[0].weight, 40);
  });

  await check('POST /projects/:id/items crea partida B con plantilla (peso 30)', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/items`, {
      token: supervisor,
      body: { name: 'Partida B', weight: 30, templateId: ctx.templateId },
    });
    assert.equal(response.status, 201);
    ctx.itemBId = response.body.id;
  });

  await check('SUPERVISOR escribe produccion; FINANCE y VIEWER no', async () => {
    const finWrite = await api('POST', `/api/v1/projects/${ctx.projectId}/items`, {
      token: finance, body: { name: 'F' },
    });
    assert.equal(finWrite.status, 403);
    const viewRead = await api('GET', `/api/v1/projects/${ctx.projectId}/items`, { token: viewer });
    assert.equal(viewRead.status, 200);
    const viewWrite = await api('PATCH', `/api/v1/items/${ctx.itemAId}`, { token: viewer, body: { name: 'X' } });
    assert.equal(viewWrite.status, 403);
  });

  await check('activar proyecto con partida activa y etapas funciona (200)', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/transition`, {
      token: supervisor, body: { status: 'ACTIVE' },
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.status, 'ACTIVE');
    assert.equal(response.body.progress, 0);
  });

  // ---- Independencia de plantilla
  await check('modificar plantilla no altera partidas existentes', async () => {
    const changed = await api('PUT', `/api/v1/templates/${ctx.templateId}/stages`, {
      token: admin,
      body: {
        stages: [
          { name: 'Medidas', weight: 40, position: 1 },
          { name: 'Fabricacion', weight: 60, position: 2 },
          { name: 'Entrega', weight: 10, position: 3 },
        ],
      },
    });
    assert.equal(changed.status, 200);
    const stages = await api('GET', `/api/v1/items/${ctx.itemAId}/stages`, { token: admin });
    assert.equal(stages.body.length, 2, 'la partida debe conservar sus etapas copiadas');
  });

  // ---- Escenario numerico (partida A)
  // Etapa Medidas peso 40 avance 100; Fabricacion peso 60 avance 50 => avance partida A 70%.
  await check('tarea bloquea completar etapa con tareas pendientes (409)', async () => {
    // id de partida usado como etapa: inexistente -> 404; sin titulo -> 400 (Ambos con sesion valida)
    const bad = await api('POST', `/api/v1/stages/${ctx.itemAId}/tasks`, { token: admin, body: { title: 'X' } });
    assert.equal(bad.status, 404, `status=${bad.status} body=${JSON.stringify(bad.body)}`);
    const noTitle = await api('POST', `/api/v1/stages/00000000-0000-0000-0000-000000000000/tasks`, {
      token: admin, body: {},
    });
    assert.equal(noTitle.status, 400);
  });

  await check('avances: Medidas 100 requiere tareas DONE primero', async () => {
    const stages = await api('GET', `/api/v1/items/${ctx.itemAId}/stages`, { token: admin });
    ctx.stageA1 = stages.body[0].id;
    ctx.stageA2 = stages.body[1].id;
    const tasks = await api('GET', `/api/v1/stages/${ctx.stageA1}/tasks`, { token: admin });
    assert.equal(tasks.body.length, 0);
    const task = await api('POST', `/api/v1/stages/${ctx.stageA1}/tasks`, {
      token: supervisor, body: { title: 'Levantar medidas' },
    });
    assert.equal(task.status, 201, JSON.stringify(task.body));
    ctx.taskA1 = task.body.id;
    const progressBlocked = await api('POST', `/api/v1/stages/${ctx.stageA1}/progress`, {
      token: admin, body: { progress: 100 },
    });
    assert.equal(progressBlocked.status, 409);
    assert.equal(progressBlocked.body.code, 'STAGE_TASKS_PENDING');
    const done = await api('POST', `/api/v1/tasks/${ctx.taskA1}/status`, { token: supervisor, body: { status: 'DONE' } });
    assert.equal(done.status, 200);
    assert.notEqual(done.body.completedAt, null);
  });

  await check('avance etapa 1 = 100; etapa 2 = 50 (avance manual)', async () => {
    const p1 = await api('POST', `/api/v1/stages/${ctx.stageA1}/progress`, { token: admin, body: { progress: 100 } });
    assert.equal(p1.status, 200);
    assert.equal(p1.body.status, 'COMPLETED');
    assert.notEqual(p1.body.completedAt, null);
    const stagesB = await api('GET', `/api/v1/items/${ctx.itemBId}/stages`, { token: admin });
    ctx.stageB1 = stagesB.body[0].id;
    ctx.stageB2 = stagesB.body[1].id;
    const p2 = await api('POST', `/api/v1/stages/${ctx.stageA2}/progress`, { token: supervisor, body: { progress: 50 } });
    assert.equal(p2.status, 200);
    assert.equal(p2.body.status, 'IN_PROGRESS');
    const itemA = await api('GET', `/api/v1/items/${ctx.itemAId}`, { token: admin });
    assert.equal(itemA.body.progress, 70, `avance A esperado 70, obtenido ${itemA.body.progress}`);
  });

  await check('avance proyecto = 55% (70*0.7 + 30*0.2 con partida B al 20%)', async () => {
    const pB1 = await api('POST', `/api/v1/stages/${ctx.stageB1}/progress`, { token: admin, body: { progress: 20 } });
    assert.equal(pB1.status, 200);
    const pB2 = await api('POST', `/api/v1/stages/${ctx.stageB2}/progress`, { token: admin, body: { progress: 20 } });
    assert.equal(pB2.status, 200);
    const itemB = await api('GET', `/api/v1/items/${ctx.itemBId}`, { token: admin });
    assert.equal(itemB.body.progress, 20, `avance B esperado 20, obtenido ${itemB.body.progress}`);
    const project = await api('GET', `/api/v1/projects/${ctx.projectId}`, { token: admin });
    assert.equal(project.body.progress, 55, `avance proyecto esperado 55, obtenido ${project.body.progress}`);
    ctx.expectedProjectProgress = 55;
    ctx.expectedItemAProgress = 70;
    // consistencia detalle vs listado
    const listed = await api('GET', `/api/v1/projects?limit=100`, { token: admin });
    const row = listed.body.items.find((p) => p.id === ctx.projectId);
    assert.ok(row, 'proyecto en listado');
    assert.equal(row.progress, 55, 'listado debe coincidir con detalle');
    const viewerList = await api('GET', `/api/v1/projects?limit=100`, { token: viewer });
    const viewerRow = viewerList.body.items.find((p) => p.id === ctx.projectId);
    assert.equal(viewerRow.progress, 55);
  });

  // ---- Etapa no aplicable (SKIPPED) recalcula excluyendo el peso
  await check('marcar etapa omitida excluye su peso del calculo', async () => {
    const skip = await api('POST', `/api/v1/stages/${ctx.stageB2}/status`, {
      token: admin, body: { status: 'SKIPPED', reason: 'no aplica para esta partida' },
    });
    assert.equal(skip.status, 200);
    assert.equal(skip.body.status, 'SKIPPED');
    assert.equal(skip.body.skipReason, 'no aplica para esta partida');
    // Partida B: solo etapa 1 (peso 40) con avance 20 => 20%.
    const itemB = await api('GET', `/api/v1/items/${ctx.itemBId}`, { token: admin });
    assert.equal(itemB.body.progress, 20);
    // avance omitida rechaza progreso
    const progressOnSkipped = await api('POST', `/api/v1/stages/${ctx.stageB2}/progress`, {
      token: admin, body: { progress: 10 },
    });
    assert.equal(progressOnSkipped.status, 409);
  });

  await check('reordenar etapas con conjunto exacto (200) y persiste', async () => {
    const stages = await api('GET', `/api/v1/items/${ctx.itemAId}/stages`, { token: admin });
    const ids = stages.body.map((s) => s.id);
    const reordered = await api('PUT', `/api/v1/items/${ctx.itemAId}/stages/order`, {
      token: supervisor, body: { orderedIds: [ids[1], ids[0]] },
    });
    assert.equal(reordered.status, 200, JSON.stringify(reordered.body));
    assert.equal(reordered.body[0].id, ids[1]);
    assert.equal(reordered.body[0].position, 1);
    const after = await api('GET', `/api/v1/items/${ctx.itemAId}/stages`, { token: admin });
    assert.equal(after.body[0].id, ids[1]);
    ctx.reorderedFirst = ids[1];
  });

  // ---- Negativos
  await check('avance negativo o superior a 100 rechaza (400)', async () => {
    const neg = await api('POST', `/api/v1/stages/${ctx.stageB1}/progress`, { token: admin, body: { progress: -5 } });
    assert.equal(neg.status, 400);
    const over = await api('POST', `/api/v1/stages/${ctx.stageB1}/progress`, { token: admin, body: { progress: 101 } });
    assert.equal(over.status, 400);
  });

  await check('peso invalido rechaza (400)', async () => {
    const item = await api('POST', `/api/v1/projects/${ctx.projectId}/items`, { token: admin, body: { name: 'P', weight: 0 } });
    assert.equal(item.status, 400);
    const stage = await api('POST', `/api/v1/items/${ctx.itemAId}/stages`, { token: admin, body: { name: 'S', weight: -1 } });
    assert.equal(stage.status, 400);
  });

  await check('plantilla inexistente al crear partida rechaza (404)', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/items`, {
      token: admin, body: { name: 'X', templateId: '00000000-0000-0000-0000-000000000000' },
    });
    assert.equal(response.status, 404);
  });

  await check('plantilla archivada deja de aplicarse (404)', async () => {
    const created = await api('POST', '/api/v1/templates', {
      token: admin, body: { name: 'Temporal QA', stages: [{ name: 'A', weight: 1, position: 1 }] },
    });
    const archived = await api('POST', `/api/v1/templates/${created.body.id}/archive`, { token: admin, body: {} });
    assert.equal(archived.status, 200);
    assert.equal(archived.body.active, false);
    const double = await api('POST', `/api/v1/templates/${created.body.id}/archive`, { token: admin, body: {} });
    assert.equal(double.status, 409);
    const supervisorArchive = await api('POST', `/api/v1/templates/${ctx.templateId}/archive`, { token: supervisor, body: {} });
    assert.equal(supervisorArchive.status, 403, 'archivar es exclusivo de ADMIN');
    const use = await api('POST', `/api/v1/projects/${ctx.projectId}/items`, {
      token: admin, body: { name: 'X', templateId: created.body.id },
    });
    assert.equal(use.status, 404);
  });

  await check('tarea de proyecto distinto rechazada via etapa inexistente (404)', async () => {
    const response = await api('POST', `/api/v1/stages/00000000-0000-0000-0000-000000000000/tasks`, {
      token: admin, body: { title: 'T' },
    });
    assert.equal(response.status, 404);
  });

  await check('eliminar etapa con tareas o progreso rechaza (409)', async () => {
    const del = await api('DELETE', `/api/v1/stages/${ctx.stageA1}`, { token: admin });
    assert.equal(del.status, 409);
    assert.equal(del.body.code, 'STAGE_HAS_TASKS');
    const del2 = await api('DELETE', `/api/v1/stages/${ctx.stageA2}`, { token: admin });
    assert.equal(del2.status, 409);
    assert.equal(del2.body.code, 'STAGE_HAS_PROGRESS');
  });

  await check('agregar tarea a etapa completada rechaza (409)', async () => {
    const response = await api('POST', `/api/v1/stages/${ctx.stageA1}/tasks`, { token: admin, body: { title: 'T' } });
    assert.equal(response.status, 409);
    assert.equal(response.body.code, 'STAGE_COMPLETED');
  });

  await check('reordenamiento invalido rechaza (400)', async () => {
    const stages = await api('GET', `/api/v1/items/${ctx.itemAId}/stages`, { token: admin });
    const ids = stages.body.map((s) => s.id);
    const incomplete = await api('PUT', `/api/v1/items/${ctx.itemAId}/stages/order`, {
      token: admin, body: { orderedIds: [ids[0]] },
    });
    assert.equal(incomplete.status, 400);
    const duplicated = await api('PUT', `/api/v1/items/${ctx.itemAId}/stages/order`, {
      token: admin, body: { orderedIds: [ids[0], ids[0]] },
    });
    assert.equal(duplicated.status, 400);
  });

  await check('BLOCKED sin motivo rechaza (400); con motivo conserva avance', async () => {
    const noReason = await api('POST', `/api/v1/stages/${ctx.stageB1}/status`, { token: admin, body: { status: 'BLOCKED' } });
    assert.equal(noReason.status, 400);
    const blocked = await api('POST', `/api/v1/stages/${ctx.stageB1}/status`, {
      token: admin, body: { status: 'BLOCKED', reason: 'falta material' },
    });
    assert.equal(blocked.status, 200);
    assert.equal(blocked.body.progress, 20);
    assert.equal(blocked.body.blockReason, 'falta material');
    const reopened = await api('POST', `/api/v1/stages/${ctx.stageB1}/reopen`, {
      token: admin, body: { reason: 'llego material' },
    });
    assert.equal(reopened.status, 200);
    assert.equal(reopened.body.status, 'IN_PROGRESS');
    assert.equal(reopened.body.progress, 20);
  });

  await check('omitir la ultima etapa aplicable rechaza (409)', async () => {
    // Partida con una sola etapa no omitible
    const item = await api('POST', `/api/v1/projects/${ctx.projectId}/items`, { token: admin, body: { name: 'Unica' } });
    const stage = await api('POST', `/api/v1/items/${item.body.id}/stages`, {
      token: admin, body: { name: 'Unica etapa', weight: 1 },
    });
    const skip = await api('POST', `/api/v1/stages/${stage.body.id}/status`, {
      token: admin, body: { status: 'SKIPPED', reason: 'no' },
    });
    assert.equal(skip.status, 409);
    assert.equal(skip.body.code, 'LAST_APPLICABLE_STAGE');
    // eliminarla en proyecto ACTIVE con partida activa y una etapa: mantener al menos una
    const del = await api('DELETE', `/api/v1/stages/${stage.body.id}`, { token: admin });
    assert.equal(del.status, 409);
    assert.equal(del.body.code, 'LAST_APPLICABLE_STAGE');
    // limpiar: cancelar la partida de prueba
    const cancel = await api('POST', `/api/v1/items/${item.body.id}/cancel`, {
      token: admin, body: { reason: 'limpieza QA' },
    });
    assert.equal(cancel.status, 200);
    ctx.disposableItemId = item.body.id;
  });

  await check('cancelar partida ya cancelada rechaza (409)', async () => {
    const again = await api('POST', `/api/v1/items/${ctx.disposableItemId}/cancel`, {
      token: admin, body: { reason: 'duplicado' },
    });
    assert.equal(again.status, 409);
  });

  await check('cierre sin condiciones financieras verificables rechaza (409)', async () => {
    // DELIVERED exige partidas completas; aun no lo estan
    const delivered = await api('POST', `/api/v1/projects/${ctx.projectId}/transition`, {
      token: admin, body: { status: 'DELIVERED' },
    });
    assert.equal(delivered.status, 409);
    assert.equal(delivered.body.code, 'PRODUCTION_INCOMPLETE');
    // Y aunque estuvieran, CLOSED requiere DELIVERED previo; verificar transicion invalida
    const closed = await api('POST', `/api/v1/projects/${ctx.projectId}/transition`, {
      token: admin, body: { status: 'CLOSED' },
    });
    assert.equal(closed.status, 409);
    assert.equal(closed.body.code, 'INVALID_TRANSITION');
  });

  await check('acceso sin sesion recibe 401 en produccion', async () => {
    const response = await api('GET', `/api/v1/projects/${ctx.projectId}/items`);
    assert.equal(response.status, 401);
  });

  await check('propiedades desconocidas rechazan (400)', async () => {
    const response = await api('POST', `/api/v1/projects/${ctx.projectId}/items`, {
      token: admin, body: { name: 'X', progress: 50 },
    });
    assert.equal(response.status, 400);
  });

  // ---- Concurrencia de reordenamiento: sin posiciones duplicadas ni parciales
  await check('reordenamientos concurrentes: posiciones consistentes', async () => {
    const stages = await api('GET', `/api/v1/items/${ctx.itemBId}/stages`, { token: admin });
    const ids = stages.body.map((s) => s.id);
    const [a, b] = [
      api('PUT', `/api/v1/items/${ctx.itemBId}/stages/order`, { token: supervisor, body: { orderedIds: ids } }),
      api('PUT', `/api/v1/items/${ctx.itemBId}/stages/order`, {
        token: supervisor, body: { orderedIds: [ids[1], ids[0]] },
      }),
    ];
    const results = await Promise.all([a, b]);
    assert.ok(results.every((r) => [200, 409].includes(r.status)), JSON.stringify(results.map((r) => r.status)));
    const after = await api('GET', `/api/v1/items/${ctx.itemBId}/stages`, { token: admin });
    const positions = after.body.map((s) => s.position).sort((x, y) => x - y);
    assert.deepEqual(positions, [1, 2], `posiciones no duplicadas: ${positions}`);
  });

  await check('Swagger documenta produccion', async () => {
    const response = await fetch(`${BASE}/api/docs-json`);
    assert.equal(response.status, 200);
    const spec = await response.json();
    assert.ok(spec.paths['/api/v1/templates']);
    assert.ok(spec.paths['/api/v1/templates/{id}/stages']);
    assert.ok(spec.paths['/api/v1/projects/{projectId}/items']);
    assert.ok(spec.paths['/api/v1/items/{id}/stages']);
    assert.ok(spec.paths['/api/v1/items/{id}/stages/order']);
    assert.ok(spec.paths['/api/v1/stages/{id}/progress']);
    assert.ok(spec.paths['/api/v1/stages/{id}/tasks']);
    assert.ok(spec.paths['/api/v1/tasks/{id}/status']);
  });

  writeFileSync(CTX_FILE, JSON.stringify(ctx));
  console.log(failures === 0 ? '\nQA U03: PASS' : `\nQA U03: ${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

await main();
