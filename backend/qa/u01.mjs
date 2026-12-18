// QA U01 — recorrido real HTTP contra NestJS y PostgreSQL 16.
// Uso: node qa/u01.mjs            (recorrido completo)
//      node qa/u01.mjs restart    (solo persistencia tras reiniciar la API)
// DB: ioter_taller_qa (exclusiva de QA). No ejecutar contra ioter_taller.
import assert from 'node:assert/strict';

const BASE = process.env.QA_BASE_URL ?? 'http://127.0.0.1:3311';
const ADMIN_EMAIL = process.env.QA_ADMIN_EMAIL ?? 'admin@ioter.mx';
const ADMIN_PASSWORD = process.env.QA_ADMIN_PASSWORD ?? 'QaAdmin#2026';
const SUPERVISOR_PASSWORD = 'QaSuper#2026';
const FINANCE_PASSWORD = 'QaFin#2026';
const VIEWER_PASSWORD = 'QaView#2026';
const NEW_ADMIN_PASSWORD = 'QaAdmin#2027';

let failures = 0;

async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL  ${name} -> ${error?.message ?? error}`);
  }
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
  return { status: response.status, body: json, headers: response.headers };
}

async function login(email, password) {
  const response = await api('POST', '/api/v1/auth/login', { body: { email, password } });
  assert.equal(response.status, 201, `login ${email} -> ${response.status} ${JSON.stringify(response.body)}`);
  return response.body;
}

async function restartCheck() {
  await check('persistencia: admin puede volver a iniciar sesion tras reinicio', async () => {
    const session = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
    assert.equal(typeof session.token, 'string');
  });

  await check('persistencia: usuario no admin conserva su cuenta', async () => {
    const session = await login('supervisor@ioter.mx', SUPERVISOR_PASSWORD);
    const me = await api('GET', '/api/v1/auth/me', { token: session.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.email, 'supervisor@ioter.mx');
  });

  console.log(failures === 0 ? '\nQA RESTART: PASS' : `\nQA RESTART: ${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

async function main() {
  if (process.argv[2] === 'restart') {
    await restartCheck();
    return;
  }

  await check('health live es publico y responde 200', async () => {
    const response = await api('GET', '/api/v1/health/live');
    assert.equal(response.status, 200);
    assert.equal(response.body.status, 'ok');
  });

  await check('health ready verifica PostgreSQL real', async () => {
    const response = await api('GET', '/api/v1/health/ready');
    assert.equal(response.status, 200);
    assert.equal(response.body.database, 'up');
  });

  await check('ruta protegida sin token responde 401', async () => {
    const response = await api('GET', '/api/v1/users');
    assert.equal(response.status, 401);
    assert.equal(response.body.code, 'UNAUTHENTICATED');
    assert.ok(response.body.requestId, 'la respuesta debe traer requestId');
  });

  await check('login con contrasena incorrecta responde 401 generico', async () => {
    const response = await api('POST', '/api/v1/auth/login', {
      body: { email: ADMIN_EMAIL, password: 'incorrecta' },
    });
    assert.equal(response.status, 401);
    assert.equal(response.body.code, 'INVALID_CREDENTIALS');
  });

  await check('login de usuario inexistente responde 401 generico', async () => {
    const response = await api('POST', '/api/v1/auth/login', {
      body: { email: 'nadie@ioter.mx', password: 'cualquiera' },
    });
    assert.equal(response.status, 401);
    assert.equal(response.body.code, 'INVALID_CREDENTIALS');
  });

  await check('login rechaza propiedades desconocidas (400)', async () => {
    const response = await api('POST', '/api/v1/auth/login', {
      body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, role: 'ADMIN' },
    });
    assert.equal(response.status, 400);
  });

  const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  await check('login devuelve token y expiracion a 12 horas', async () => {
    assert.equal(typeof admin.token, 'string');
    const hours = (new Date(admin.expiresAt).getTime() - Date.now()) / 3600000;
    assert.ok(hours > 11.5 && hours <= 12, `expiracion ${hours}`);
  });

  await check('GET /auth/me devuelve identidad sin passwordHash', async () => {
    const response = await api('GET', '/api/v1/auth/me', { token: admin.token });
    assert.equal(response.status, 200);
    assert.equal(response.body.email, ADMIN_EMAIL);
    assert.equal(response.body.role, 'ADMIN');
    assert.equal('passwordHash' in response.body, false);
  });

  await check('GET /users exige ADMIN (SUPERVISOR recibe 403)', async () => {
    const supervisor = await login('supervisor@ioter.mx', SUPERVISOR_PASSWORD);
    const response = await api('GET', '/api/v1/users', { token: supervisor.token });
    assert.equal(response.status, 403);
    assert.equal(response.body.code, 'FORBIDDEN');
  });

  await check('SUPERVISOR conserva acceso a su propia identidad', async () => {
    const supervisor = await login('supervisor@ioter.mx', SUPERVISOR_PASSWORD);
    const response = await api('GET', '/api/v1/auth/me', { token: supervisor.token });
    assert.equal(response.status, 200);
    assert.equal(response.body.role, 'SUPERVISOR');
  });

  await check('GET /users devuelve lista paginada {items,page,limit,total}', async () => {
    const response = await api('GET', '/api/v1/users?page=1&limit=25', { token: admin.token });
    assert.equal(response.status, 200);
    assert.ok(Array.isArray(response.body.items));
    assert.equal(response.body.page, 1);
    assert.equal(response.body.limit, 25);
    assert.ok(response.body.total >= 3);
    assert.equal('passwordHash' in (response.body.items[0] ?? {}), false);
  });

  await check('GET /users filtra por q', async () => {
    const response = await api('GET', '/api/v1/users?q=finance', { token: admin.token });
    assert.equal(response.status, 200);
    assert.ok(response.body.items.every((item) => item.email.includes('finance')));
  });

  await check('GET /users con limite mayor a 100 responde 400', async () => {
    const response = await api('GET', '/api/v1/users?limit=500', { token: admin.token });
    assert.equal(response.status, 400);
  });

  await check('POST /users crea usuario y devuelve 201 sin hash', async () => {
    const response = await api('POST', '/api/v1/users', {
      token: admin.token,
      body: { email: 'viewer2@ioter.mx', name: 'Vista QA', password: VIEWER_PASSWORD, role: 'VIEWER' },
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.equal(response.body.role, 'VIEWER');
    assert.equal('passwordHash' in response.body, false);
  });

  await check('POST /users con correo duplicado responde 409', async () => {
    const response = await api('POST', '/api/v1/users', {
      token: admin.token,
      body: { email: 'viewer2@ioter.mx', name: 'Otro', password: VIEWER_PASSWORD, role: 'VIEWER' },
    });
    assert.equal(response.status, 409);
    assert.equal(response.body.code, 'CONFLICT');
  });

  await check('POST /users con rol invalido responde 400', async () => {
    const response = await api('POST', '/api/v1/users', {
      token: admin.token,
      body: { email: 'x@ioter.mx', name: 'X', password: 'QaTmp#2026', role: 'GERENTE' },
    });
    assert.equal(response.status, 400);
  });

  await check('VIEWER no puede crear usuarios (403)', async () => {
    const viewer = await login('viewer2@ioter.mx', VIEWER_PASSWORD);
    const response = await api('POST', '/api/v1/users', {
      token: viewer.token,
      body: { email: 'nuevo@ioter.mx', name: 'Nuevo', password: 'QaTmp#2026', role: 'VIEWER' },
    });
    assert.equal(response.status, 403);
  });

  await check('logout revoca la sesion y el token deja de servir', async () => {
    const session = await login('finance@ioter.mx', FINANCE_PASSWORD);
    const logout = await api('POST', '/api/v1/auth/logout', { token: session.token });
    assert.equal(logout.status, 204);
    const after = await api('GET', '/api/v1/auth/me', { token: session.token });
    assert.equal(after.status, 401);
  });

  await check('cambio de contrasena propia revoca todas las sesiones', async () => {
    const session = await login('finance@ioter.mx', FINANCE_PASSWORD);
    const change = await api('POST', '/api/v1/auth/change-password', {
      token: session.token,
      body: { currentPassword: FINANCE_PASSWORD, newPassword: 'QaFin#2027' },
    });
    assert.equal(change.status, 200, JSON.stringify(change.body));
    const after = await api('GET', '/api/v1/auth/me', { token: session.token });
    assert.equal(after.status, 401, 'la sesion actual debe quedar revocada');
    const relogin = await api('POST', '/api/v1/auth/login', {
      body: { email: 'finance@ioter.mx', password: 'QaFin#2027' },
    });
    assert.equal(relogin.status, 201); // el login crea sesion: "alta" (ADR-06)
  });

  await check('reset de contrasena por ADMIN revoca sesiones del usuario', async () => {
    const session = await login('viewer2@ioter.mx', VIEWER_PASSWORD);
    const reset = await api('POST', '/api/v1/users', { token: admin.token, body: {} });
    assert.equal(reset.status, 400, 'no debe existir POST /users generico');

    const users = await api('GET', '/api/v1/users?q=viewer', { token: admin.token });
    const viewerId = users.body.items[0].id;
    const response = await api('POST', `/api/v1/users/${viewerId}/reset-password`, {
      token: admin.token,
      body: { newPassword: 'QaView#2027' },
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    const after = await api('GET', '/api/v1/auth/me', { token: session.token });
    assert.equal(after.status, 401);
    const relogin = await api('POST', '/api/v1/auth/login', {
      body: { email: 'viewer2@ioter.mx', password: 'QaView#2027' },
    });
    assert.equal(relogin.status, 201); // el login crea sesion: "alta" (ADR-06)
  });

  await check('desactivar usuario revoca su sesion e impide login', async () => {
    const users = await api('GET', '/api/v1/users?q=viewer', { token: admin.token });
    const viewerId = users.body.items[0].id;
    const session = await login('viewer2@ioter.mx', 'QaView#2027');
    const response = await api('POST', `/api/v1/users/${viewerId}/deactivate`, {
      token: admin.token,
      body: {},
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.active, false);
    const after = await api('GET', '/api/v1/auth/me', { token: session.token });
    assert.equal(after.status, 401);
    const relogin = await api('POST', '/api/v1/auth/login', {
      body: { email: 'viewer2@ioter.mx', password: 'QaView#2027' },
    });
    assert.equal(relogin.status, 401);
  });

  await check('no se puede desactivar al ultimo administrador activo (409)', async () => {
    const users = await api('GET', '/api/v1/users?q=admin', { token: admin.token });
    const adminId = users.body.items.find((item) => item.role === 'ADMIN').id;
    const response = await api('POST', `/api/v1/users/${adminId}/deactivate`, {
      token: admin.token,
      body: {},
    });
    assert.equal(response.status, 409);
    assert.equal(response.body.code, 'LAST_ACTIVE_ADMIN');
  });

  await check('no se puede degradar al ultimo administrador activo (409)', async () => {
    const users = await api('GET', '/api/v1/users?q=admin', { token: admin.token });
    const adminId = users.body.items.find((item) => item.role === 'ADMIN').id;
    const response = await api('PATCH', `/api/v1/users/${adminId}`, {
      token: admin.token,
      body: { role: 'VIEWER' },
    });
    assert.equal(response.status, 409);
    assert.equal(response.body.code, 'LAST_ACTIVE_ADMIN');
  });

  await check('PATCH de usuario con propiedad desconocida responde 400', async () => {
    const response = await api('PATCH', `/api/v1/users/${'00000000-0000-0000-0000-000000000000'}`, {
      token: admin.token,
      body: { passwordHash: 'x' },
    });
    assert.equal(response.status, 400);
  });

  await check('login repetido fallido se limita por rate limit (429)', async () => {
    const email = 'ratelimit@ioter.mx';
    let saw429 = false;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const response = await api('POST', '/api/v1/auth/login', {
        body: { email, password: 'incorrecta' },
      });
      if (response.status === 429) {
        saw429 = true;
        assert.equal(response.body.code, 'RATE_LIMITED');
        break;
      }
    }
    assert.equal(saw429, true, 'debe responder 429 tras superar el limite de intentos');
  });

  await check('Swagger expone el contrato real', async () => {
    const response = await fetch(`${BASE}/api/docs-json`);
    assert.equal(response.status, 200);
    const spec = await response.json();
    assert.ok(spec.paths['/api/v1/auth/login'], 'debe documentar el login');
    assert.ok(spec.paths['/api/v1/users'], 'debe documentar el catalogo de usuarios');
  });

  console.log(failures === 0 ? '\nQA U01: PASS' : `\nQA U01: ${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

await main();
