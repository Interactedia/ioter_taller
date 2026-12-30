// Run with the local U09 QA fixtures, Swagger enabled, and QA_<ROLE>_PASSWORD variables.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const url = new URL(process.env.DATABASE_URL);
assert.equal(url.pathname, '/ioter_taller_qa');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
const db = new PrismaClient();
const base = 'http://127.0.0.1:' + Number(process.env.PORT ?? 3311);
const path = '/api/v1/treasury/accounts';
const tokens = {};
const prefix = randomUUID().slice(0, 8).toUpperCase();
const data = (type, suffix, creditLimit) => ({
  type,
  code: prefix + suffix,
  name: 'QA ' + type,
  creditLimit,
});

async function request(role, method, suffix, body, expected) {
  const headers = { 'Content-Type': 'application/json' };
  if (role) headers.Authorization = 'Bearer ' + tokens[role];
  const res = await fetch(base + (suffix.startsWith('/api/') ? suffix : path + suffix), {
    method,
    headers,
    body: JSON.stringify(body),
  });
  if (expected !== undefined && res.status !== expected) console.error((await res.clone().json()).code);
  if (expected !== undefined)
    assert.equal(res.status, expected, role + ' ' + method + ' ' + suffix + ': ' + res.status);
  return { status: res.status, value: await res.json() };
}

try {
  const [target] = await db.$queryRaw`SELECT current_database() AS name`;
  assert.equal(target.name, 'ioter_taller_qa');
  const spec = await (await fetch(base + '/api/docs-json')).json();
  for (const [route, verbs] of [
    ['', ['get', 'post']],
    ['/{id}', ['get', 'patch']],
    ['/{id}/archive', ['post']],
  ]) {
    for (const verb of verbs) assert.ok(spec.paths[path + route]?.[verb]);
  }
  for (const role of ['ADMIN', 'FINANCE', 'SUPERVISOR', 'VIEWER']) {
    const password = process.env['QA_' + role + '_PASSWORD'];
    assert.ok(password);
    const res = await fetch(base + '/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: role.toLowerCase() + '@ioter.mx', password }),
    });
    assert.equal(res.status, 201);
    tokens[role] = (await res.json()).token;
    const tokenHash = createHash('sha256').update(tokens[role]).digest('hex');
    assert.ok(
      await db.session.findUnique({ where: { tokenHash } }),
      'API session must exist in the QA database',
    );
  }
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
  const call = async (url, body, status = 201, role = 'FINANCE') =>
    (await request(role, body ? 'POST' : 'GET', '/api/v1/' + url, body, status)).value;
  assert.equal(process.env.MINIO_BUCKET, 'ioter-taller-qa');
  assert.equal(process.env.MINIO_ENDPOINT ?? '127.0.0.1', '127.0.0.1');
  const index = 'financial-documents';
  assert.ok(spec.paths['/api/v1/' + index].get);
  const upload = async (route, role = 'FINANCE', classification, status = 201) => {
    const form = new FormData();
    if (classification) form.append('classification', classification);
    form.append(
      'file',
      new Blob(['%PDF-1.4\n' + prefix + '\n%%EOF'], { type: 'application/pdf' }),
      prefix + '.pdf',
    );
    const response = await fetch(base + '/api/v1/' + route, {
      method: 'POST',
      headers: role ? { Authorization: 'Bearer ' + tokens[role] } : {},
      body: form,
    });
    const result = await response.json();
    assert.equal(response.status, status, route + ' ' + result.code);
    return result;
  };
  const customer = await call('customers', { name: prefix }, 201, 'ADMIN');
  const project = await call(
    'projects',
    { name: prefix, customerId: customer.id, saleAmount: '100', saleTax: '0' },
    201,
    'ADMIN',
  );
  const projectDocs = 'projects/' + project.id + '/documents';
  const doc = await upload(projectDocs, 'ADMIN', 'FINANCIAL');
  await upload(projectDocs, 'ADMIN', 'OPERATIONAL');
  const category = await call('expense-categories', { name: prefix }, 201, 'ADMIN');
  const account = await call('treasury/accounts', { type: 'CASH', name: prefix, code: prefix }, 201, 'ADMIN');
  const cut = await db.treasuryCutover.findFirst();
  const operation = () => ({ clientRequestId: randomUUID(), reason: 'QA', occurredOn: day });
  await call(
    'treasury/accounts/' + account.id + '/opening',
    { ...operation(), amount: '5000', occurredOn: cut?.startsOn.toISOString().slice(0, 10) ?? day },
    201,
    'ADMIN',
  );
  const create = () =>
    call('general-expenses', {
      categoryId: category.id,
      description: prefix,
      clientRequestId: randomUUID(),
      incurredOn: day,
      dueDate: day,
      netAmount: '1000',
      taxAmount: '160',
    });
  const a = await create(),
    b = await create();
  const payments = 'payables/' + a.payable.id + '/payments';
  const result = await call(payments, { ...operation(), amount: '500', accountId: account.id });
  const app = result.applications[0].id;
  const root = 'general-expenses/' + a.id;
  const route = (id) => 'general-expenses/' + id + '/payments/' + app + '/receipts';
  for (const role of [null, 'SUPERVISOR', 'VIEWER']) {
    await call(index, undefined, role ? 403 : 401, role);
    await upload(route(a.id), role, undefined, role ? 403 : 401);
  }
  await upload(route(b.id), 'FINANCE', undefined, 404);
  const proof = await upload(route(a.id));
  const invoice = await upload(root + '/receipts', 'ADMIN');
  const list = (q, role = 'FINANCE') => call(index + '?q=' + prefix + q, undefined, 200, role);
  const all = await list('&from=' + day + '&to=' + day);
  assert.equal(all.total, 3);
  assert.ok(!JSON.stringify(all).includes('objectKey'));
  assert.equal((await list('&source=PROJECT', 'ADMIN')).items[0].id, doc.id);
  assert.equal((await list('&generalExpenseId=' + a.id)).total, 2);
  assert.equal((await list('&paymentApplicationId=' + app)).items[0].id, proof.id);
  assert.equal((await list('&page=2&limit=1')).items[0].id, all.items[1].id);
  await call(index + '?projectId=' + project.id + '&source=GENERAL', undefined, 400);
  await call(payments + '/' + app + '/reverse', operation());
  await upload(route(a.id), 'FINANCE', undefined, 404);
  await call(root + '/void', { reason: 'QA' });
  const historical = (await list('&paymentApplicationId=' + app)).items[0];
  assert.equal(historical.reversed, true);
  assert.equal(historical.voided, true);
  const read = async (id) =>
    fetch(base + '/api/v1/' + root + '/receipts/' + id + '/download', {
      headers: { Authorization: 'Bearer ' + tokens.ADMIN },
    });
  const file = await read(proof.id);
  assert.equal(file.status, 200);
  assert.match(file.headers.get('cache-control'), /no-store/);
  assert.equal(await file.text(), '%PDF-1.4\n' + prefix + '\n%%EOF');
  console.log('FIN10 PASS search, pagination, roles, association, reversal and historical receipt');
  const old = new Date(Date.now() - 48 * 3600000);
  await db.generalReceipt.update({ where: { id: invoice.id }, data: { status: 'PENDING', createdAt: old } });
  assert.equal((await read(invoice.id)).status, 404);
  const { execFileSync } = await import('node:child_process');
  const run = (...args) =>
    execFileSync(process.execPath, ['dist/cli/reconcile-receipts.js', '--id', invoice.id, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  run();
  assert.equal((await read(invoice.id)).status, 404);
  run('--apply');
  assert.equal((await read(invoice.id)).status, 200);
  assert.equal((await read(proof.id)).status, 200);
  const key = { where: { id: invoice.id } };
  const saved = await db.generalReceipt.findUniqueOrThrow(key);
  await db.generalReceipt.update({ ...key, data: { status: 'PENDING', sha256: '0'.repeat(64) } });
  assert.throws(
    () => run('--apply'),
    (e) => e.status === 1 && e.stderr.includes('HASH_MISMATCH'),
  );
  assert.equal((await read(invoice.id)).status, 404);
  await db.generalReceipt.update({ ...key, data: { sha256: saved.sha256, createdAt: new Date() } });
  run('--apply');
  assert.equal((await read(invoice.id)).status, 404);
  await db.generalReceipt.update({ ...key, data: { status: 'FAILED', createdAt: old } });
  assert.match(run('--apply'), /"cleaned":1/);
  await db.generalReceipt.update({ ...key, data: { status: 'PENDING' } });
  assert.match(run('--apply'), /"missing":1/);
  assert.equal((await db.generalReceipt.findUniqueOrThrow(key)).status, 'FAILED');
  assert.equal((await read(proof.id)).status, 200);
  console.log('FIN10 PASS recovery, dry run, corruption, age, failed object cleanup and missing file');
} finally {
  await db.$disconnect();
}
