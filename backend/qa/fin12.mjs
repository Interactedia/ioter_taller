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
  const call = async (url, body, status = 201, role = 'ADMIN') =>
    (await request(role, body ? 'POST' : 'GET', '/api/v1/' + url, body, status)).value;
  const cut = (await db.treasuryCutover.findFirst())?.startsOn.toISOString().slice(0, 10) ?? '2025-01-01';
  const operation = () => ({ clientRequestId: randomUUID(), reason: 'QA', occurredOn: day });
  const root = 'shareholders';
  const create = (percentage) => ({ name: prefix + randomUUID().slice(0, 6), percentage, reason: 'QA' });
  const a = await call(root, create('60'));
  const race = await Promise.all([1, 2].map(() => request('ADMIN', 'POST', '/api/v1/' + root, create('40'))));
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
  const b = race.find((r) => r.status === 201).value;
  const url = (id) => root + '/' + id + '/movements',
    p = url(a.id),
    q = url(b.id);
  const update = root + '/' + a.id + '/participation';
  await call(update, { reason: 'QA', percentage: '61' }, 409);
  await call(update, { reason: 'QA', percentage: '55' });
  assert.equal((await call(root, undefined, 200)).assigned, '95.00');
  assert.equal(await db.shareChange.count({ where: { shareholderId: a.id } }), 2);
  const { id: accountId } = await call('treasury/accounts', data('BANK', 'QA'));
  const bank = 'treasury/accounts/' + accountId;
  await call(bank + '/opening', { ...operation(), amount: '10000', occurredOn: cut });
  const move = (kind, amount) => ({ ...operation(), reason: prefix, accountId, kind, amount });
  const first = move('BORROW_FROM_PARTNER', '2000');
  const [one, two] = await Promise.all([call(p, first), call(p, first)]);
  assert.equal(one.id, two.id);
  await call(p, { ...first, amount: '2100' }, 409);
  const rev = p + '/' + one.id + '/reverse';
  const receipt = root + '/movements/' + one.id + '/receipts';
  const upload = async (role, status) => {
    const form = new FormData();
    form.append(
      'file',
      new Blob(['%PDF-1.4\n' + prefix + '\n%%EOF'], { type: 'application/pdf' }),
      prefix + '.pdf',
    );
    const r = await fetch(base + '/api/v1/' + receipt, {
      method: 'POST',
      body: form,
      headers: role ? { Authorization: 'Bearer ' + tokens[role] } : {},
    });
    assert.equal(r.status, status);
    return r.json();
  };
  const file = await upload('ADMIN', 201);
  const download = receipt + '/' + file.id + '/download';
  for (const role of [null, 'FINANCE', 'SUPERVISOR', 'VIEWER']) {
    const code = role ? 403 : 401;
    for (const [route, body] of [
      [root],
      [root, create('0')],
      [update, { percentage: '0', reason: 'QA' }],
      [p],
      [p, first],
      [rev, operation()],
      [download],
    ])
      await call(route, body, code, role);
    await upload(role, code);
  }
  const check = async (balance) => {
    const visible = await call(bank + '/movements', undefined, 200, 'FINANCE');
    assert.equal(visible.balance, balance);
    assert.equal(visible.total, 1);
    assert.equal(visible.items.length, 1);
    assert.ok(!JSON.stringify(visible).includes(prefix));
  };
  await check('12000.00');
  await call('treasury/operations/' + one.id + '/reverse', operation(), 404, 'FINANCE');
  await call(q + '/' + one.id + '/reverse', operation(), 404);
  await call(q, move('REPAY_PARTNER', '1'), 409);
  await call(p, move('WITHDRAWAL', '12001'), 409);
  await call(p, move('REPAY_PARTNER', '2001'), 409);
  await call(p, move('COLLECT_PRINCIPAL', '1'), 409);
  await check('12000.00');
  const repayment = await call(p, move('REPAY_PARTNER', '500'));
  await call(rev, operation(), 409);
  for (const [kind, amount] of [
    ['LEND_TO_PARTNER', '700'],
    ['COLLECT_PRINCIPAL', '200'],
    ['INTEREST_RECEIVED', '50'],
    ['INTEREST_PAID', '30'],
    ['CONTRIBUTION', '1000'],
    ['WITHDRAWAL', '120'],
  ])
    await call(p, move(kind, amount));
  await call(q, move('WITHDRAWAL', '80'));
  const history = async () => call(p, undefined, 200);
  const h = await history();
  assert.deepEqual(
    [h.companyOwes, h.partnerOwes, h.interestReceived, h.interestPaid, h.contributions, h.withdrawals],
    ['1500.00', '500.00', '50.00', '30.00', '1000.00', '120.00'],
  );
  assert.equal((await call(q, undefined, 200)).withdrawals, '80.00');
  await check('11820.00');
  await call(p + '/' + repayment.id + '/reverse', operation());
  const undo = operation();
  const reversed = await call(rev, undo);
  assert.equal((await call(rev, undo)).id, reversed.id);
  await call(rev, operation(), 409);
  await call('treasury/operations/' + reversed.id + '/reverse', operation(), 404, 'FINANCE');
  await check('10320.00');
  assert.equal((await history()).companyOwes, '0.00');
  assert.equal((await call('financial-documents?q=' + prefix, undefined, 200, 'FINANCE')).total, 0);
  const result = await fetch(base + '/api/v1/' + download, {
    headers: { Authorization: 'Bearer ' + tokens.ADMIN },
  });
  assert.equal(result.status, 200);
  assert.ok((await result.text()).includes(prefix));
  assert.ok((await history()).items.find((x) => x.id === one.id).receipts.some((r) => r.id === file.id));
  console.log(
    'FIN12 PASS ownership race, loans, interest, withdrawals, audit, replay, rollback, reversal, private receipts and role isolation',
  );
} finally {
  await db.$disconnect();
}
