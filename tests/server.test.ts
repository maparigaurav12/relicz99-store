// @ts-nocheck
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, beforeEach, describe, test } from 'node:test';
import { createApp } from '@/lib/api-app';
import { createFirebaseVerifier } from '@/lib/auth';
import { readConfig } from '@/lib/config';
import { createExeqraRecords } from '@/lib/exeqra-records';
import { cleanPhone, walletOf } from '@/lib/profile';
import { INGEST_TOKEN, createMockExeqra } from './mock-exeqra';
import { PROJECT, createTokens } from './tokens';

async function serve(handler: (req: Request) => Promise<Response>, port: number) {
  return new Promise<http.Server>((resolve) => {
    const server = http.createServer(async (req, res) => {
      const addr = server.address() as AddressInfo;
      const url = `http://127.0.0.1:${addr.port}${req.url}`;
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const request = new Request(url, {
        method: req.method,
        headers: req.headers as HeadersInit,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks),
      });
      const response = await handler(request);
      res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
      res.end(Buffer.from(await response.arrayBuffer()));
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

const SITE = 'https://maparigaurav12.github.io';
const settings = (extra = {}) => readConfig({ FIREBASE_PROJECT_ID: PROJECT, EXEQRA_BASE_URL: 'https://exeqra.test', EXEQRA_INGEST_TOKEN: INGEST_TOKEN, ALLOWED_ORIGINS: SITE + ',http://localhost:*', ...extra });
const seed = () => ({
  users: [{ firebase_uid: 'uid-ravi', full_name: 'Ravi Rao', email: 'ravi@example.com', phone: '+919811111111', default_pincode: '403001' }],
  ledger: [
    { entry_id: 'l-1', firebase_uid: 'uid-ravi', amount_inr: 75, entry_type: 'referral', status: 'ACTIVE', description: 'Friend’s first order', created_at: '2026-12-01T10:00:00Z' },
    { entry_id: 'l-2', firebase_uid: 'uid-ravi', amount_inr: 50, entry_type: 'photo_review', status: 'PENDING', created_at: '2026-12-05T10:00:00Z' },
    { entry_id: 'l-3', firebase_uid: 'uid-ravi', amount_inr: 100, entry_type: 'birthday', status: 'ACTIVE', expires_at: '2020-01-01T00:00:00Z', created_at: '2019-01-01T10:00:00Z' },
    { entry_id: 'l-4', firebase_uid: 'UID-RAVI', amount_inr: 999, entry_type: 'campaign', status: 'ACTIVE', created_at: '2026-12-06T10:00:00Z' }
  ],
  products: [{ product_id: 'p-liv', slug: 'liverpool-26-27', product_name: 'Liverpool 26/27' }, { product_id: 'p-ars', slug: 'arsenal-26-27', product_name: 'Arsenal 26/27' }],
  product_variants: [{ variant_id: 'v-liv-m', product_id: 'p-liv', size: 'M' }, { variant_id: 'v-liv-l', product_id: 'p-liv', size: 'L' }, { variant_id: 'v-ars-m', product_id: 'p-ars', size: 'M' }],
  orders: [
    { order_id: 'o-1', order_number: 'R99-1001', firebase_uid: 'uid-asha', order_status: 'DELIVERED', placed_at: '2026-12-01T10:00:00Z', total_amount: 1199, internal_note: 'SECRET' },
    { order_id: 'o-2', order_number: 'R99-1002', firebase_uid: 'uid-asha', coupon_code: 'WELCOME10', order_status: 'SHIPPED', placed_at: '2026-12-20T10:00:00Z', total_amount: 1199, items: JSON.stringify([{ product_id: 'p-ars', product_name: 'Arsenal 26/27', size: 'M', quantity: 1 }]) },
    { order_id: 'o-3', order_number: 'R99-2001', firebase_uid: 'uid-ravi', order_status: 'DELIVERED', placed_at: '2026-12-02T10:00:00Z', total_amount: 5000 },
    { order_id: 'o-4', order_number: 'R99-3001', firebase_uid: 'UID-ASHA', order_status: 'DELIVERED', placed_at: '2026-12-03T10:00:00Z', total_amount: 7000 }
  ],
  order_items: [
    { order_item_id: 'i-1', order_id: 'o-1', product_id: 'p-liv', variant_id: 'v-liv-l', size: 'L', quantity: 1, unit_price: 1199, line_total: 1199 },
    { order_item_id: 'i-3', order_id: 'o-3', product_id: 'p-ars', size: 'M', quantity: 1 },
    { order_item_id: 'i-4', order_id: 'o-4', product_id: 'p-ars', size: 'M', quantity: 1 }
  ],
  product_reviews: [],
  review_media: []
});

const USERS_COLLECTION = 'cmy4rvhm500bgqp07qku6jauo';
const COUPONS_COLLECTION = 'cmy4h35jz003fqp073oemhzis';
const CAMPAIGNS_COLLECTION = 'cmy5mok1q00hoqp07rxv57pp0';
const MATCHDAY_PRODUCTS_COLLECTION = 'cmy6785kr00l2qp07kh27x3tk';
const ORDERS_COLLECTION = 'cmy4e8iy200b7on07yx9ux0ni';
const ORDER_ITEMS_COLLECTION = 'cmy4eayoq00cdon07vqd9gg8g';
const CREATORS_COLLECTION = 'cmy4h0vk4002jqp07flvtpdex';
const VARIANTS_COLLECTION = 'cmy4db3660087on07hku1iv39';

let mock: ReturnType<typeof createMockExeqra>;
let tokens: ReturnType<typeof createTokens>;
let app: ReturnType<typeof createApp>;
let logs: unknown[];

function start(data = seed(), env: Record<string, string> = {}) {
  const s = settings({ EXEQRA_INGEST_TOKEN: INGEST_TOKEN, ...env });
  mock = createMockExeqra(data);
  tokens = createTokens();
  logs = [];
  app = createApp({
    settings: s,
    log: (m) => logs.push(m),
    verify: createFirebaseVerifier({ projectId: PROJECT, fetch: tokens.fetchKeys }),
    db: createExeqraRecords({
      ...s.exeqra,
      fetch: (url, init) => mock.handle(new Request(url, init)),
    }),
  });
}

async function call(
  method: string,
  path: string,
  { token = tokens.mint(), body, origin = SITE }: { token?: string | null; body?: unknown; origin?: string | null } = {},
) {
  const res = await app(
    new Request('https://api.test' + path, {
      method,
      headers: {
        ...(origin && { origin }),
        ...(token && { authorization: 'Bearer ' + token }),
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  return { status: res.status, headers: res.headers, body: res.status === 204 ? null : await res.json() };
}

const user = (uid: string) => mock.rows('users')?.find((u) => u.firebase_uid === uid);

const userWrites = () =>
  mock.calls.filter(
    (c) =>
      c.path.includes(USERS_COLLECTION) &&
      !c.path.endsWith('/query') &&
      ((c.method === 'POST' && c.path.endsWith('/records')) || (c.method === 'PATCH' && c.path.endsWith('/merge'))),
  );

const userWriteData = () =>
  userWrites().map((c) => (c.body as { data?: Record<string, unknown> })?.data).filter(Boolean) as Record<string, unknown>[];

const adminWrites = () =>
  mock.calls.filter(
    (c) =>
      ['POST', 'PATCH'].includes(c.method) &&
      !c.path.endsWith('/query') &&
      [COUPONS_COLLECTION, CAMPAIGNS_COLLECTION, MATCHDAY_PRODUCTS_COLLECTION].some((id) => c.path.includes(id)),
  );

const recordCreate = (collectionId: string) =>
  mock.calls.find((c) => c.method === 'POST' && c.path.includes(collectionId) && c.path.endsWith('/records'));
beforeEach(() => start());

describe('sign-in', () => {
  const routes = [['POST', '/api/me/sync', {}], ['GET', '/api/me/profile'], ['PATCH', '/api/me/profile', { full_name: 'x' }], ['GET', '/api/me/orders'], ['GET', '/api/reviews?product_id=p-liv'], ['POST', '/api/reviews', { product_id: 'p-liv', rating: 5 }]];
  const refused = async (name, token) => {
    for (const [method, path, body] of routes) assert.equal((await call(method, path, { token, body })).status, 401, name + ' ' + path);
    assert.equal(mock.calls.length, 0, 'EXEQRA is never asked');
  };
  test('health needs no sign-in', async () => { const r = await call('GET', '/api/health', { token: null }); assert.deepEqual([r.status, r.body], [200, { ok: true }]); });
  test('missing token', () => refused('missing', null));
  test('nonsense token', () => refused('nonsense', 'a.b.c'));
  test('expired token', () => refused('expired', tokens.mint({ exp: Math.floor(Date.now() / 1000) - 1 })));
  test('token for another Firebase project', () => refused('aud', tokens.mint({ aud: 'other' })));
  test('token from another issuer', () => refused('iss', tokens.mint({ iss: 'https://securetoken.google.com/other' })));
  test('token from the future', () => refused('iat', tokens.mint({ iat: Math.floor(Date.now() / 1000) + 900 })));
  test('token with no user', () => refused('sub', tokens.mint({ sub: '' })));
  test('unsigned token', () => refused('none', tokens.mint({}, { alg: 'none' }).replace(/[^.]+$/, '')));
  test('token signed with another key', () => refused('key', createTokens().mint()));
  test('token changed after signing', () => { const [h, , s] = tokens.mint().split('.'), p = tokens.mint({ sub: 'uid-ravi' }).split('.')[1]; return refused('changed', [h, p, s].join('.')); });
  test('Google’s keys are kept, and unknown key ids don’t cause a request each', async () => {
    for (let i = 0; i < 4; i++) await call('GET', '/api/me/orders');
    for (let i = 0; i < 4; i++) assert.equal((await call('GET', '/api/me/orders', { token: tokens.mint({}, { kid: 'made-up-' + i }) })).status, 401);
    assert.equal(tokens.keyRequests.length, 1);
  });
  test('when Google’s keys can’t be read the answer is 503, not "signed out"', async () => {
    const verify = createFirebaseVerifier({ projectId: PROJECT, fetch: async () => { throw new Error('offline'); } });
    await assert.rejects(verify(tokens.mint()), e => e.status === 503);
  });
});

describe('allowed sites', () => {
  test('the shop and localhost can call, others can’t', async () => {
    for (const o of [SITE, 'http://localhost', 'http://localhost:8080']) { const r = await call('OPTIONS', '/api/me/profile', { origin: o, token: null }); assert.equal(r.status, 204); assert.equal(r.headers.get('access-control-allow-origin'), o); assert.match(r.headers.get('access-control-allow-headers'), /Authorization.*Content-Type/); }
    for (const o of ['https://evil.example', SITE + '.evil.example', 'http://localhost.evil.example', 'http://localhost:80.evil.example', 'http://' + SITE.slice(8), 'null']) { const r = await call('GET', '/api/me/profile', { origin: o }); assert.equal(r.status, 403, o); assert.equal(r.headers.get('access-control-allow-origin'), null); }
    assert.equal(mock.calls.length, 0);
  });
  test('settings refuse an open list and a plain-http EXEQRA address', () => {
    assert.throws(() => settings({ ALLOWED_ORIGINS: '*' }), /ALLOWED_ORIGINS/);
    assert.throws(() => settings({ EXEQRA_BASE_URL: 'http://exeqra.test' }), /https/);
  });
});

describe('profile', () => {
  test('sync makes one private users record keyed by the Firebase id, through the Records API', async () => {
    const token = tokens.mint({ email: 'asha@example.com', email_verified: true, name: 'Asha Kulkarni' });
    const r = await call('POST', '/api/me/sync', { token, body: { firebase_uid: 'uid-ravi', user_id: 'uid-ravi', email: 'x@example.com' } });
    assert.equal(r.status, 200);
    const { created_at, updated_at, referral_code, ...saved } = user('uid-asha');
    assert.match(referral_code, /^[A-Z]{2,5}[A-Z2-9]{3,5}$/, 'sync gives the shopper a referral code');
    assert.deepEqual(saved, { firebase_uid: 'uid-asha', full_name: 'Asha Kulkarni', display_name: 'Asha Kulkarni', email: 'asha@example.com' });
    assert.ok(created_at && updated_at);
    assert.equal(r.body.profile.firebase_uid, 'uid-asha');
    assert.deepEqual(userWriteData().map((x) => x.firebase_uid), ['uid-asha']);
    assert.ok(userWrites().every((c) => c.authorization === 'Bearer ' + INGEST_TOKEN), 'writes use EXEQRA_INGEST_TOKEN');
    await Promise.all([1, 2, 3].map(() => call('POST', '/api/me/sync', { token, body: {} })));
    assert.equal(mock.rows('users')?.length, 2);
    assert.ok(userWrites().length >= 1, 'sync upserts through merge or create');
  });
  test('two first visits at once make one record', async () => {
    const answers = await Promise.all([1, 2, 3].map(() => call('POST', '/api/me/sync', { body: {} })));
    assert.deepEqual(answers.map(a => a.status), [200, 200, 200]);
    assert.equal(mock.rows('users').length, 2);
  });
  test('sync takes details from a first checkout but never overwrites edits', async () => {
    await call('POST', '/api/me/sync', { body: { default_pincode: '403001', phone: '98765 43210' } });
    await call('PATCH', '/api/me/profile', { body: { full_name: 'Asha K' } });
    await call('POST', '/api/me/sync', { token: tokens.mint({ name: 'Google Name', phone_number: '+919000000000' }), body: { default_pincode: '110001' } });
    const { created_at, updated_at, referral_code, ...saved } = user('uid-asha');
    assert.match(referral_code, /^[A-Z]{2,5}[A-Z2-9]{3,5}$/, 'sync gives the shopper a referral code');
    assert.deepEqual(saved, { firebase_uid: 'uid-asha', full_name: 'Asha K', phone: '+919876543210', default_pincode: '403001' });
  });
  test('an unverified email isn’t saved, and someone with the same email gets their own record', async () => {
    await call('POST', '/api/me/sync', { token: tokens.mint({ sub: 'uid-new', email: 'new@example.com', email_verified: false }), body: {} });
    assert.equal(user('uid-new').email, undefined);
    const r = await call('POST', '/api/me/sync', { token: tokens.mint({ sub: 'uid-other', email: 'ravi@example.com', email_verified: true }), body: {} });
    assert.equal(r.status, 200);
    assert.equal(user('uid-ravi').full_name, 'Ravi Rao');
    assert.equal(user('uid-other').email, 'ravi@example.com');
  });
  test('edit changes only this shopper’s own fields, sent as a partial upsert', async () => {
    await call('POST', '/api/me/sync', { token: tokens.mint({ email: 'asha@example.com', email_verified: true }), body: {} });
    const before = structuredClone(user('uid-ravi'));
    const r = await call('PATCH', '/api/me/profile', { body: { firebase_uid: 'uid-ravi', user_id: 'uid-ravi', email: 'evil@example.com', referral_code: 'HACK', full_name: ' Asha K ', phone: '098765-43210', default_pincode: '403002', birthday: '1998-04-23' } });
    assert.equal(r.status, 200);
    const { created_at, updated_at, referral_code, ...saved } = user('uid-asha');
    assert.match(referral_code, /^[A-Z]{2,5}[A-Z2-9]{3,5}$/, 'sync gives the shopper a referral code');
    assert.deepEqual(saved, { firebase_uid: 'uid-asha', full_name: 'Asha K', email: 'asha@example.com', phone: '+919876543210', default_pincode: '403002', birthday: '1998-04-23' });
    assert.deepEqual(Object.keys(userWriteData().at(-1) || {}).sort(), ['birthday', 'default_pincode', 'firebase_uid', 'full_name', 'phone', 'updated_at']);
    assert.deepEqual(user('uid-ravi'), before);
    assert.ok(userWrites().length >= 1);
    const seen = await call('GET', '/api/me/profile');
    assert.equal(seen.body.profile.firebase_uid, 'uid-asha');
    assert.equal(seen.body.profile.phone, '+919876543210');
    assert.equal(seen.body.profile.birthday, '1998-04-23');
  });
  test('each shopper reads only their own, even when ids differ only by case', async () => {
    assert.equal((await call('GET', '/api/me/profile?firebase_uid=uid-ravi')).status, 404);
    assert.equal((await call('GET', '/api/me/profile', { token: tokens.mint({ sub: 'UID-RAVI' }) })).status, 404);
    assert.equal((await call('GET', '/api/me/profile', { token: tokens.mint({ sub: 'uid-ravi' }) })).body.profile.full_name, 'Ravi Rao');
  });
  test('bad details are refused with a message for each field', async () => {
    const r = await call('PATCH', '/api/me/profile', { body: { phone: '12345', full_name: 'x'.repeat(101), default_pincode: '12', birthday: '2026-02-30' } });
    assert.equal(r.status, 400);
    assert.deepEqual(Object.keys(r.body.error.fields).sort(), ['birthday', 'default_pincode', 'full_name', 'phone']);
    assert.equal((await call('PATCH', '/api/me/profile', { body: { referral_code: 'X' } })).status, 400);
    assert.equal((await call('PATCH', '/api/me/profile', { body: { full_name: 'x'.repeat(40_000) } })).status, 413);
  });
  test('sync and profile return the wallet from the Store Credit Ledger', async () => {
    const ravi = tokens.mint({ sub: 'uid-ravi' });
    for (const [m, p] of [['POST', '/api/me/sync'], ['GET', '/api/me/profile']]) {
      const r = await call(m, p, { token: ravi, body: m === 'POST' ? {} : undefined });
      assert.equal(r.status, 200, p);
      assert.equal(r.body.wallet.balanceInr, 75, p); // the expired birthday ₹100 and the other person's ₹999 don't count
      assert.equal(r.body.wallet.pendingInr, 50, p);
      assert.deepEqual(r.body.wallet.entries.map(e => [e.entry_id, e.status]), [['l-2', 'PENDING'], ['l-1', 'ACTIVE'], ['l-3', 'EXPIRED']]);
    }
    const edit = await call('PATCH', '/api/me/profile', { token: ravi, body: { full_name: 'Ravi R' } });
    assert.equal(edit.body.wallet.balanceInr, 75);
    const asha = await call('POST', '/api/me/sync', { body: {} });
    assert.deepEqual(asha.body.wallet, { balanceInr: 0, pendingInr: 0, entries: [] });
  });
  test('without a ledger collection the wallet is left out', async () => {
    const { ledger, ...rest } = seed();
    start(rest);
    const r = await call('POST', '/api/me/sync', { body: {} });
    assert.equal(r.status, 200);
    assert.equal('wallet' in r.body, false);
  });
  test('wallet balance adds ACTIVE unexpired credit and sums PENDING separately', () => {
    const now = Date.parse('2026-12-27T00:00:00Z');
    const w = walletOf([
      { data: { amount_inr: 75, status: 'ACTIVE', expires_at: '2027-01-01T00:00:00Z' } },
      { data: { amount_inr: '25', status: 'active' } },
      { data: { amount_inr: -20, status: 'ACTIVE' } },
      { data: { amount_inr: 100, status: 'ACTIVE', expires_at: '2026-12-01T00:00:00Z' } },
      { data: { amount_inr: 50, status: 'PENDING' } },
      { data: { amount_inr: 30, status: 'REDEEMED' } },
      { data: { amount_inr: 10, status: 'CANCELLED' } }
    ], now);
    assert.deepEqual([w.balanceInr, w.pendingInr], [80, 50]);
  });
  test('when EXEQRA refuses the ingest token, sync fails without revealing the token', async () => {
    start(seed(), { EXEQRA_INGEST_TOKEN: 'wrong-ingest-token' });
    const r = await call('POST', '/api/me/sync', { body: {} });
    assert.equal(r.status, 502);
    assert.doesNotMatch(JSON.stringify(r.body) + logs.join(), /wrong-ingest-token|test-ingest-token/);
  });
  test('phone numbers', () => {
    for (const v of ['9876543210', '+91 98765 43210', '919876543210', '09876543210', '(98765) 43210']) assert.equal(cleanPhone(v), '+919876543210', v);
    assert.equal(cleanPhone('+44 7911 123456'), '+447911123456');
    for (const v of ['12345', '1234567890', '+91 12345', 'abc', '+', '98765432101']) assert.equal(cleanPhone(v), null, v);
  });

  const CODE = /^[A-Z]{2,5}[A-Z2-9]{3,5}$/;
  const referrerSeed = () => { const data = seed(); data.users.push({ firebase_uid: 'uid-meera', full_name: 'Meera Shah', referral_code: 'MEERA7QK' }); return data; };
  test('sync gives a new shopper a unique shareable referral code', async () => {
    const r = await call('POST', '/api/me/sync', { token: tokens.mint({ name: 'Shubham Parvatkar' }), body: {} });
    assert.equal(r.status, 200);
    const code = user('uid-asha').referral_code;
    assert.match(code, CODE);
    assert.ok(code.startsWith('SHUBH') && code.length >= 6 && code.length <= 10, code);
    assert.equal(r.body.profile.referral_code, code);
    assert.deepEqual([r.body.profile.referred_by_uid, r.body.profile.has_referrer], ['', false]);
    const again = await call('POST', '/api/me/sync', { body: {} });
    assert.equal(again.body.profile.referral_code, code, 'the code stays the same on later visits');
    const other = await call('POST', '/api/me/sync', { token: tokens.mint({ sub: 'uid-new', name: 'Shubham Patil' }), body: {} });
    assert.match(other.body.profile.referral_code, CODE);
    assert.notEqual(other.body.profile.referral_code, code);
  });
  test('sync gives an existing shopper without a referral code one, and keeps a code they already have', async () => {
    const ravi = tokens.mint({ sub: 'uid-ravi' });
    assert.equal(user('uid-ravi').referral_code, undefined);
    const r = await call('POST', '/api/me/sync', { token: ravi, body: {} });
    assert.equal(r.status, 200);
    assert.match(r.body.profile.referral_code, CODE);
    assert.ok(r.body.profile.referral_code.startsWith('RAVI'), r.body.profile.referral_code);
    assert.equal(user('uid-ravi').full_name, 'Ravi Rao');
    start(referrerSeed());
    const kept = await call('POST', '/api/me/sync', { token: tokens.mint({ sub: 'uid-meera' }), body: {} });
    assert.equal(kept.body.profile.referral_code, 'MEERA7QK');
  });
  test('a referral code that is already taken is not handed out twice', async () => {
    const data = seed();
    data.users.push({ firebase_uid: 'uid-taken', referral_code: 'ASHAKAAA' }); // the first code the fixed randomness below would make
    start(data);
    const realRandom = crypto.getRandomValues;
    let n = 0;
    crypto.getRandomValues = a => { a.fill(n++ === 0 ? 0 : 5); return a; }; // the first try spells ASHAKAAA, later tries differ
    try { await call('POST', '/api/me/sync', { token: tokens.mint({ name: 'Asha Kulkarni' }), body: {} }); } finally { crypto.getRandomValues = realRandom; }
    const code = user('uid-asha').referral_code;
    assert.match(code, CODE);
    assert.notEqual(code, 'ASHAKAAA');
    assert.ok(n >= 2, 'a second code was tried after the clash');
  });
  test('sync saves referred_by_uid when a valid referred_by_code is sent, ignoring case', async () => {
    start(referrerSeed());
    const r = await call('POST', '/api/me/sync', { token: tokens.mint({ name: 'Asha Kulkarni' }), body: { referred_by_code: ' meera7qk ' } });
    assert.equal(r.status, 200);
    assert.equal(user('uid-asha').referred_by_uid, 'uid-meera');
    assert.deepEqual([r.body.profile.referred_by_uid, r.body.profile.has_referrer], ['uid-meera', true]);
    assert.equal(user('uid-meera').referred_by_uid, undefined, 'the referrer is not changed');
    const read = await call('GET', '/api/me/profile');
    assert.equal(read.body.profile.referred_by_uid, 'uid-meera');
  });
  test('an existing shopper without a referrer can still be referred on a later sign-in', async () => {
    const data = referrerSeed();
    start(data);
    const r = await call('POST', '/api/me/sync', { token: tokens.mint({ sub: 'uid-ravi' }), body: { referred_by_code: 'MEERA7QK' } });
    assert.equal(r.body.profile.referred_by_uid, 'uid-meera');
  });
  test('self-referral is blocked, unknown or malformed codes are ignored, and referral_code alone is not a referrer', async () => {
    start(referrerSeed());
    await call('POST', '/api/me/sync', { token: tokens.mint({ sub: 'uid-meera' }), body: { referred_by_code: 'MEERA7QK' } });
    assert.equal(user('uid-meera').referred_by_uid, undefined, 'own code');
    for (const body of [{ referred_by_code: 'NOSUCH99' }, { referred_by_code: '!!' }, { referred_by_code: 42 }, { referred_by_code: '' }, { referral_code: 'MEERA7QK' }]) {
      const r = await call('POST', '/api/me/sync', { body });
      assert.equal(r.status, 200, JSON.stringify(body));
      assert.equal(user('uid-asha').referred_by_uid, undefined, JSON.stringify(body));
      assert.equal(r.body.profile.has_referrer, false);
    }
  });
  test('an existing referred_by_uid is never overwritten', async () => {
    const data = referrerSeed();
    data.users.push({ firebase_uid: 'uid-other', full_name: 'Other', referral_code: 'OTHER8XZ' });
    data.users.find(u => u.firebase_uid === 'uid-ravi').referred_by_uid = 'uid-meera';
    start(data);
    const r = await call('POST', '/api/me/sync', { token: tokens.mint({ sub: 'uid-ravi' }), body: { referred_by_code: 'OTHER8XZ' } });
    assert.equal(r.status, 200);
    assert.equal(user('uid-ravi').referred_by_uid, 'uid-meera');
    assert.equal(r.body.profile.referred_by_uid, 'uid-meera');
  });
  test('shoppers cannot set referred_by_uid or referral_code through sync or profile edits', async () => {
    start(referrerSeed());
    await call('POST', '/api/me/sync', { body: { referred_by_uid: 'uid-meera' } });
    assert.equal(user('uid-asha').referred_by_uid, undefined);
    const code = user('uid-asha').referral_code;
    await call('PATCH', '/api/me/profile', { body: { full_name: 'Asha', referred_by_uid: 'uid-meera', referral_code: 'HACK22' } });
    assert.equal(user('uid-asha').referred_by_uid, undefined);
    assert.equal(user('uid-asha').referral_code, code);
  });
});

describe('orders', () => {
  test('only this shopper’s orders, newest first, with nothing internal', async () => {
    const r = await call('GET', '/api/me/orders?customer_id=uid-ravi');
    assert.deepEqual(r.body.orders.map(o => o.order_number), ['R99-1002', 'R99-1001']);
    assert.deepEqual(r.body.orders[1].items, [{ product_name: 'Liverpool 26/27', slug: 'liverpool-26-27', size: 'L', quantity: 1, unit_price: 1199, line_total: 1199 }]);
    assert.equal(r.body.orders[0].coupon_code, 'WELCOME10');
    assert.equal('coupon_code' in r.body.orders[1], false);
    assert.doesNotMatch(JSON.stringify(r.body), /SECRET|uid-|R99-2001|R99-3001/);
  });
  test('order details include images, totals, delivery and tracking, without internal notes', async () => {
    const data = seed();
    data.products[0].primary_image_url = 'assets/products/liv.jpg';
    Object.assign(data.orders[0], {
      subtotal: 1199, shipping_amount: 0, shipping_address: '12 Main St', city: 'Panaji', pincode: '403001',
      notes: 'SECRET staff note\n[Tracking courier] Delhivery\n[Tracking number] AWB1\n[Tracking link] javascript:alert(1)',
    });
    data.order_items.push({ order_item_id: 'i-x', order_id: 'o-1', product_id: 'p-ars', product_name: '(Removed) Arsenal', size: 'M', quantity: 1, unit_price: 0, line_total: 0 });
    start(data);
    const r = await call('GET', '/api/me/orders');
    const o = r.body.orders[1];
    assert.equal(o.items.length, 1);
    assert.equal(o.items[0].image, '/assets/products/liv.jpg');
    assert.equal(o.item_count, 1);
    assert.equal(o.subtotal, 1199);
    assert.equal(o.delivery.line, '12 Main St');
    assert.deepEqual(o.tracking, { courier: 'Delhivery', number: 'AWB1' });
    assert.equal(o.can_cancel, false);
    assert.doesNotMatch(JSON.stringify(r.body), /SECRET/);
  });
  test('a shopper can cancel their own open order with a note', async () => {
    const data = seed();
    Object.assign(data.orders[0], { order_status: 'CONFIRMED', notes: 'Coupon: X' });
    start(data);
    const path = '/api/me/orders/cancel';
    assert.equal((await call('POST', path, { body: { order_number: 'R99-1001', note: '' } })).status, 400);
    assert.equal((await call('POST', path, { body: { order_number: 'R99-2001', note: 'Nope' } })).status, 404);
    assert.equal((await call('POST', path, { body: { order_number: 'R99-1002', note: 'Too late' } })).status, 409);
    const r = await call('POST', path, { body: { order_number: 'R99-1001', note: 'Wrong size' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.order.order_status, 'CANCELLED');
    assert.equal(r.body.order.cancellation.note, 'Wrong size');
    const row = mock.rows('orders').find((o) => o.order_id === 'o-1');
    assert.equal(row.order_status, 'CANCELLED');
    assert.match(row.notes, /^Coupon: X\n\[Cancelled by customer \S+\] Wrong size$/);
    const again = (await call('GET', '/api/me/orders')).body.orders.find((o) => o.order_number === 'R99-1001');
    assert.equal(again.cancellation.note, 'Wrong size');
  });
  test('an order linked only by the profile phone cannot be cancelled', async () => {
    start({ ...seed(), users: [{ firebase_uid: 'uid-asha', phone: '+919811111111' }], orders: [{ order_id: 'w-1', order_number: 'R99-W1', customer_phone: '+919811111111', shipping_address: 'Elsewhere', order_status: 'CONFIRMED' }], order_items: [] });
    const o = (await call('GET', '/api/me/orders')).body.orders[0];
    assert.equal(o.can_cancel, false);
    assert.equal(o.delivery, undefined);
    assert.equal((await call('POST', '/api/me/orders/cancel', { body: { order_number: 'R99-W1', note: 'Mine now' } })).status, 403);
  });
  test('empty for a new shopper, and when EXEQRA has no orders collection', async () => {
    assert.deepEqual((await call('GET', '/api/me/orders', { token: tokens.mint({ sub: 'uid-new' }) })).body, { orders: [] });
    const { orders, order_items, ...rest } = seed();
    start(rest);
    const r = await call('GET', '/api/me/orders');
    assert.deepEqual([r.status, r.body], [200, { orders: [] }]);
  });
  test('more than one page of orders', async () => {
    start({ ...seed(), order_items: [], orders: Array.from({ length: 130 }, (_, i) => ({ order_id: 'n-' + i, firebase_uid: 'uid-asha' })) });
    assert.equal((await call('GET', '/api/me/orders')).body.orders.length, 130);
  });

  // Every field the orders route filters on, from POST …/query bodies and GET …/records filters.
  const fieldsAsked = () => mock.calls.filter(c => /\/collections\//.test(c.path)).flatMap(c => {
    const fields = [];
    const walk = w => { if (!w) return; if (w.field) fields.push(w.field); (w.and || w.or || []).forEach(walk); };
    walk(c.body?.where);
    try { (JSON.parse(new URLSearchParams(c.query).get('filters')) || []).forEach(f => fields.push(f.fieldKey)); } catch {}
    return fields.map(f => [c.path, f]);
  });
  test('queries only real Orders fields: firebase_uid, customer_email and customer_phone, never customer_id', async () => {
    const r = await call('GET', '/api/me/orders', { token: tokens.mint({ email: 'asha@example.com', email_verified: true, phone_number: '+919876543210' }) });
    assert.equal(r.status, 200);
    const asked = fieldsAsked(), ordersAsked = asked.filter(([p]) => p.includes('cmy4e8iy200b7on07yx9ux0ni')).map(([, f]) => f);
    assert.ok(ordersAsked.includes('firebase_uid'), 'firebase_uid');
    assert.ok(ordersAsked.includes('customer_email'), 'customer_email');
    assert.ok(ordersAsked.includes('customer_phone'), 'customer_phone');
    assert.deepEqual([...new Set(asked.map(([, f]) => f))].filter(f => /^(customer_id|user_id)$/.test(f)), []);
    const real = { cmy4e8iy200b7on07yx9ux0ni: ['order_id', 'order_number', 'channel', 'order_status', 'customer_name', 'customer_phone', 'customer_email', 'shipping_address', 'city', 'pincode', 'currency', 'subtotal', 'discount_amount', 'shipping_amount', 'total_amount', 'item_count', 'whatsapp_message', 'notes', 'source_url', 'enquiry_sent_at', 'coupon_id', 'coupon_code', 'creator_id', 'firebase_uid'], cmy4eayoq00cdon07vqd9gg8g: ['order_id', 'order_item_id', 'product_id', 'variant_id', 'product_name', 'sku', 'size', 'color', 'quantity', 'unit_price', 'line_total'] };
    for (const [p, f] of asked) for (const [id, fields] of Object.entries(real)) if (p.includes(id)) assert.ok(fields.includes(f), 'unknown field ' + f + ' on ' + id);
  });
  test('WhatsApp enquiry orders are found by verified email, verified phone, or the saved profile phone, once each', async () => {
    start({ ...seed(),
      users: [{ firebase_uid: 'uid-asha', full_name: 'Asha', phone: '+919811111111' }],
      orders: [
        { order_id: 'w-1', order_number: 'R99-W1', customer_email: 'asha@example.com', order_status: 'CONFIRMED', enquiry_sent_at: '2026-12-10T10:00:00Z', total_amount: 1199 },
        { order_id: 'w-2', order_number: 'R99-W2', customer_phone: '9822222222', firebase_uid: 'uid-asha', order_status: 'CONFIRMED', enquiry_sent_at: '2026-12-11T10:00:00Z', total_amount: 1199 },
        { order_id: 'w-3', order_number: 'R99-W3', customer_phone: '09811111111', order_status: 'CONFIRMED', enquiry_sent_at: '2026-12-12T10:00:00Z', total_amount: 1199 },
        { order_id: 'w-4', order_number: 'R99-W4', customer_email: 'other@example.com', customer_phone: '9800000000', order_status: 'CONFIRMED', enquiry_sent_at: '2026-12-13T10:00:00Z', total_amount: 1199 },
        { order_id: 'w-5', order_number: 'R99-W5', customer_email: 'unverified@example.com', order_status: 'CONFIRMED', enquiry_sent_at: '2026-12-14T10:00:00Z', total_amount: 1199 }
      ], order_items: [] });
    const r = await call('GET', '/api/me/orders', { token: tokens.mint({ email: 'asha@example.com', email_verified: true, phone_number: '+919822222222' }) });
    assert.deepEqual(r.body.orders.map(o => o.order_number), ['R99-W3', 'R99-W2', 'R99-W1']);
    assert.equal(r.body.orders[2].placed_at, '2026-12-10T10:00:00Z');
    const unverified = await call('GET', '/api/me/orders', { token: tokens.mint({ sub: 'uid-nobody', email: 'unverified@example.com', email_verified: false }) });
    assert.deepEqual(unverified.body.orders, []);
  });
  test('an EXEQRA failure is an error, not an empty list, and says nothing private', async () => {
    for (const status of [500, 401]) {
      mock.state.fail = status;
      const r = await call('GET', '/api/me/orders');
      assert.equal(r.status, 502);
      assert.equal(r.body.error.message, 'Our store server isn’t answering. Try again in a minute.');
      assert.match(r.body.error.detail, /EXEQRA/); // the safe reason is visible for diagnosis
      assert.doesNotMatch(JSON.stringify(r.body), new RegExp(INGEST_TOKEN + '|boom'));
    }
    assert.match(logs.at(-1), /EXEQRA_INGEST_TOKEN/);
    assert.doesNotMatch(logs.join(), new RegExp(INGEST_TOKEN));
  });
});

describe('reviews', () => {
  const review = (extra = {}) => ({ product_id: 'p-liv', rating: 5, fit_rating: 4, quality_rating: 5, review_title: 'Good', review_text: 'Fits well.', purchased_size: 'M', display_consent: true, ...extra });
  const saved = () => mock.rows('product_reviews').at(-1);
  test('a delivered order makes it verified, using the order’s own size', async () => {
    const r = await call('POST', '/api/reviews', { token: tokens.mint({ name: 'Asha Rani Kulkarni' }), body: review() });
    assert.equal(r.status, 201);
    assert.equal(r.body.review.verified_purchase, true);
    const { review_id, ...data } = saved();
    assert.match(review_id, /^rev_[0-9a-f]{32}$/);
    assert.deepEqual(data, { rating: 5, fit_rating: 4, quality_rating: 5, review_title: 'Good', review_text: 'Fits well.', purchased_size: 'L', display_consent: true, product_id: 'p-liv', variant_id: 'v-liv-l', customer_id: 'uid-asha', order_id: 'o-1', order_item_id: 'i-1', reviewer_name: 'Asha K.', verified_purchase: true, review_status: 'PENDING' });
  });
  test('claims in the request are ignored', async () => {
    const r = await call('POST', '/api/reviews', { body: review({ verified_purchase: false, review_status: 'PUBLISHED', customer_id: 'uid-ravi', order_id: 'o-3', reviewer_name: 'Ravi', merchant_reply: 'x', source: 'x', review_id: 'mine' }) });
    assert.equal(r.status, 201);
    const d = saved();
    assert.deepEqual([d.verified_purchase, d.review_status, d.customer_id, d.order_id, d.reviewer_name, d.merchant_reply, d.source], [true, 'PENDING', 'uid-asha', 'o-1', undefined, undefined, undefined]);
    assert.notEqual(d.review_id, 'mine');
  });
  test('never bought it', async () => {
    const r = await call('POST', '/api/reviews', { token: tokens.mint({ sub: 'uid-new' }), body: review({ verified_purchase: true }) });
    assert.equal(r.status, 403);
    assert.equal(r.body.error.code, 'not_purchased');
    assert.equal(mock.rows('product_reviews').length, 0);
  });
  test('a shipped order is not enough to review', async () => {
    const r = await call('POST', '/api/reviews', { body: review({ product_id: 'p-ars' }) });
    assert.equal(r.status, 403);
    assert.equal(r.body.error.code, 'not_purchased');
    assert.equal(mock.rows('product_reviews').length, 0);
  });
  test('works by page address', async () => {
    const r = await call('POST', '/api/reviews', { body: review({ product_id: undefined, product_slug: 'liverpool-26-27' }) });
    assert.equal(r.status, 201);
    assert.deepEqual([saved().product_id, saved().variant_id, saved().verified_purchase], ['p-liv', 'v-liv-l', true]);
  });
  test('with no orders collection nobody can review', async () => {
    const { orders, order_items, ...rest } = seed();
    start(rest);
    const r = await call('POST', '/api/reviews', { body: review({ product_id: undefined, product_slug: 'liverpool-26-27' }) });
    assert.equal(r.status, 403);
    assert.equal(mock.rows('product_reviews').length, 0);
  });
  test('eligibility follows a delivered order', async () => {
    const bought = await call('GET', '/api/reviews?product_id=p-liv');
    assert.deepEqual(bought.body, { can_review: true, purchased: true, already_reviewed: false, purchased_size: 'L' });
    const shipped = await call('GET', '/api/reviews?product_id=p-ars');
    assert.deepEqual(shipped.body, { can_review: false, purchased: false, already_reviewed: false });
    await call('POST', '/api/reviews', { body: review() });
    const again = await call('GET', '/api/reviews?product_slug=liverpool-26-27');
    assert.equal(again.body.can_review, false);
    assert.equal(again.body.already_reviewed, true);
  });
  test('one review for each shopper and jersey', async () => {
    const answers = [await call('POST', '/api/reviews', { body: review() }), await call('POST', '/api/reviews', { body: review({ rating: 1 }) })];
    assert.deepEqual(answers.map(a => a.status), [201, 409]);
    assert.equal(mock.rows('product_reviews').length, 1);
  });
  test('bad reviews are refused', async () => {
    for (const [extra, field] of [[{ rating: 0 }, 'rating'], [{ rating: 6 }, 'rating'], [{ rating: 4.5 }, 'rating'], [{ rating: '5' }, 'rating'], [{ rating: undefined }, 'rating'], [{ fit_rating: 9 }, 'fit_rating'], [{ quality_rating: -1 }, 'quality_rating'], [{ review_text: 'x'.repeat(3001) }, 'review_text'], [{ display_consent: 'yes' }, 'display_consent'], [{ variant_id: 'v-ars-m' }, 'variant_id'], [{ product_id: undefined }, 'product_id']]) {
      const r = await call('POST', '/api/reviews', { token: tokens.mint({ sub: 'uid-' + Math.random() }), body: review(extra) });
      assert.equal(r.status, 400, JSON.stringify(extra));
      assert.ok(r.body.error.fields[field], field);
    }
    assert.equal((await call('POST', '/api/reviews', { body: review({ product_id: 'nope' }) })).status, 404);
    assert.equal(mock.rows('product_reviews').length, 0);
  });
  test('without consent the review is saved as not for display', async () => { await call('POST', '/api/reviews', { body: review({ display_consent: undefined }) }); assert.equal(saved().display_consent, false); });
  test('photos only from allowed hosts, and always waiting for approval', async () => {
    assert.equal((await call('POST', '/api/reviews', { body: review({ media: ['https://cdn.test/a.jpg'] }) })).status, 400);
    start(seed(), { REVIEW_MEDIA_HOSTS: 'cdn.test' });
    for (const bad of ['http://cdn.test/a.jpg', 'https://evil.test/a.jpg', 'https://cdn.test@evil.test/a.jpg', 'javascript:alert(1)']) assert.equal((await call('POST', '/api/reviews', { token: tokens.mint({ sub: bad }), body: review({ media: [bad] }) })).status, 400, bad);
    const r = await call('POST', '/api/reviews', { body: review({ media: ['https://cdn.test/a.jpg', 'https://cdn.test/b.jpg'] }) });
    assert.equal(r.body.review.media_saved, 2);
    assert.deepEqual(mock.rows('review_media').map(m => m.moderation_status), ['PENDING', 'PENDING']);
  });
  test('too many tries in a minute', async () => {
    const answers = [];
    for (let i = 0; i < 8; i++) answers.push((await call('POST', '/api/reviews', { body: review({ rating: 9 }) })).status);
    assert.deepEqual(answers, [400, 400, 400, 400, 400, 400, 429, 429]);
  });
});

test('runs over real HTTP on Node', async () => {
  const server = await serve(app, 0), at = 'http://127.0.0.1:' + server.address().port;
  try {
    assert.deepEqual(await (await fetch(at + '/api/health')).json(), { ok: true });
    const r = await fetch(at + '/api/me/sync', { method: 'POST', headers: { authorization: 'Bearer ' + tokens.mint({ name: 'नेहा शाह' }), 'content-type': 'application/json' }, body: '{}' });
    assert.equal((await r.json()).profile.full_name, 'नेहा शाह');
    assert.equal((await fetch(at + '/api/nope')).status, 404);
    assert.equal((await fetch(at + '/api/health', { method: 'DELETE' })).status, 405);
  } finally { server.close(); server.closeAllConnections(); }
});

describe('WhatsApp enquiry', () => {
  const INGEST = 'test-ingest-token';
  let ingest, ingestServer, realFetch;
  async function startIngest(status = 200) {
    ingest = [];
    ingestServer = http.createServer(async (req, res) => {
      const chunks = []; for await (const c of req) chunks.push(c);
      ingest.push({ method: req.method, url: req.url, authorization: req.headers.authorization, type: req.headers['content-type'], body: JSON.parse(Buffer.concat(chunks).toString() || 'null') });
      res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: status < 300 }));
    });
    await new Promise(r => ingestServer.listen(0, '127.0.0.1', r));
    return 'http://127.0.0.1:' + ingestServer.address().port + '/api/ingest/workflows/wka_test';
  }
  const enquiry = (extra = {}) => ({
    customer_name: 'Customer Name', pincode: '400001', currency: 'INR', subtotal: 1, discount_amount: 0, total_amount: 1, item_count: 99,
    whatsapp_message: "Hi! I'd like to order these jerseys:", notes: 'Referral Code: ASHA10', source_url: 'https://relicz99.com/jerseys/manchester-united-26-27/',
    items: [
      { product_id: 'R99-P001', variant_id: 'R99-P001-M', product_name: 'Manchester United 26/27', sku: 'R99-1-M', size: 'M', color: 'Red', quantity: 1, unit_price: 1199, line_total: 5 },
      { product_id: 'R99-P002', variant_id: 'R99-P002-L', product_name: 'FC Barcelona 26/27', sku: 'R99-2-L', size: 'L', color: 'Blue', quantity: 2, unit_price: 1199 }
    ], ...extra
  });
  const post = (body, origin = SITE) => call('POST', '/api/whatsapp-enquiry', { token: null, body, origin });
  beforeEach(async () => { if (ingestServer) { ingestServer.close(); ingestServer.closeAllConnections(); ingestServer = null; } });
  after(() => { if (ingestServer) { ingestServer.close(); ingestServer.closeAllConnections(); } });

  test('a multi-item bag is forwarded as { data } with the Bearer ingest token, and totals are worked out again', async () => {
    const url = await startIngest();
    start(seed(), { EXEQRA_ORDER_INGEST_TOKEN: INGEST, EXEQRA_WHATSAPP_WORKFLOW_URL: url });
    const r = await post(enquiry({ discount_amount: 100 }));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.ok, true);
    assert.match(r.body.order_id, /^ORD-\d{8}-[A-Z2-9]{6}$/);
    assert.match(r.body.order_number, /^R99-[A-Z2-9]{6}$/);
    assert.equal(ingest.length, 1);
    assert.equal(ingest[0].method, 'POST');
    assert.equal(ingest[0].authorization, 'Bearer ' + INGEST);
    assert.match(ingest[0].type, /^application\/json/);
    assert.deepEqual(Object.keys(ingest[0].body), ['data']);
    const d = ingest[0].body.data;
    assert.equal(d.order_id, r.body.order_id);
    assert.equal(d.order_number, r.body.order_number);
    // The browser's discount_amount is not trusted: without a signed-in shopper and a checked coupon, no discount is recorded.
    assert.deepEqual([d.subtotal, d.discount_amount, d.shipping_amount, d.total_amount, d.item_count, d.currency], [3597, 0, 0, 3597, 3, 'INR']);
    assert.equal('coupon_code' in d, false);
    assert.deepEqual(d.items.map(i => [i.order_item_id, i.line_total]), [[d.order_id + '-1', 1199], [d.order_id + '-2', 2398]]);
    assert.deepEqual(d.items[0], { order_item_id: d.order_id + '-1', product_id: 'R99-P001', variant_id: 'R99-P001-M', product_name: 'Manchester United 26/27', sku: 'R99-1-M', size: 'M', color: 'Red', quantity: 1, unit_price: 1199, line_total: 1199 });
    assert.deepEqual([d.customer_name, d.pincode, d.notes, d.source_url], ['Customer Name', '400001', 'Referral Code: ASHA10', 'https://relicz99.com/jerseys/manchester-united-26-27/']);
    assert.equal('customer_phone' in d, false);
    assert.equal('customer_email' in d, false);
    assert.equal(JSON.stringify(r.body).includes(INGEST), false);
    assert.equal(logs.join(' ').includes(INGEST), false);
  });
  test('a single jersey keeps ids the shop supplied, and a discount the browser made up is not recorded', async () => {
    const url = await startIngest();
    start(seed(), { EXEQRA_ORDER_INGEST_TOKEN: INGEST, EXEQRA_WHATSAPP_WORKFLOW_URL: url });
    const r = await post(enquiry({ order_id: 'ORD-20261226-0001', order_number: 'R99-1001', discount_amount: 5000, items: [{ order_item_id: 'ORD-20261226-0001-1', product_id: 'R99-P001', product_name: 'Manchester United 26/27', quantity: 2, unit_price: '1199' }] }));
    assert.equal(r.status, 200);
    const d = ingest[0].body.data;
    assert.deepEqual([d.order_id, d.order_number, d.items[0].order_item_id], ['ORD-20261226-0001', 'R99-1001', 'ORD-20261226-0001-1']);
    assert.equal('variant_id' in d.items[0], false);
    assert.deepEqual([d.subtotal, d.discount_amount, d.total_amount, d.item_count], [2398, 0, 2398, 2]);
  });
  test('bad requests are refused with 400 and nothing is sent to EXEQRA', async () => {
    const url = await startIngest();
    start(seed(), { EXEQRA_ORDER_INGEST_TOKEN: INGEST, EXEQRA_WHATSAPP_WORKFLOW_URL: url });
    const item = enquiry().items[0];
    for (const body of [{}, enquiry({ items: [] }), enquiry({ items: 'x' }), enquiry({ items: [{ ...item, product_id: '' }] }), enquiry({ items: [{ ...item, product_name: ' ' }] }),
      enquiry({ items: [{ ...item, quantity: 0 }] }), enquiry({ items: [{ ...item, quantity: 1.5 }] }), enquiry({ items: [{ ...item, unit_price: -1 }] }), enquiry({ items: [{ ...item, unit_price: 'abc' }] }),
      enquiry({ items: [{ ...item, unit_price: undefined }] }), enquiry({ discount_amount: -5 }), enquiry({ order_id: 'bad id!' }), enquiry({ items: Array(21).fill(item) })]) {
      const r = await post(body);
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.equal(r.body.error.code, 'invalid');
    }
    const notJson = await app(new Request('https://api.test/api/whatsapp-enquiry', { method: 'POST', headers: { origin: SITE, 'content-type': 'text/plain' }, body: 'x' }));
    assert.equal(notJson.status, 415);
    assert.equal((await call('GET', '/api/whatsapp-enquiry', { token: null })).status, 405);
    assert.equal(ingest.length, 0);
  });
  test('without EXEQRA_ORDER_INGEST_TOKEN it answers 503 and sends nothing', async () => {
    const url = await startIngest();
    start(seed(), { EXEQRA_WHATSAPP_WORKFLOW_URL: url });
    const r = await post(enquiry());
    assert.equal(r.status, 503);
    assert.equal(r.body.error.code, 'not_configured');
    assert.equal(ingest.length, 0);
  });
  test('when EXEQRA refuses, the shop gets 502 and the token is not revealed', async () => {
    const url = await startIngest(401);
    start(seed(), { EXEQRA_ORDER_INGEST_TOKEN: INGEST, EXEQRA_WHATSAPP_WORKFLOW_URL: url });
    const r = await post(enquiry());
    assert.equal(r.status, 502);
    assert.equal(JSON.stringify(r.body).includes(INGEST), false);
    assert.equal(logs.join(' ').includes(INGEST), false);
  });
  test('other sites still can’t call it', async () => {
    assert.equal((await post(enquiry(), 'https://evil.example')).status, 403);
  });
  test('a signed-in shopper’s WhatsApp enquiry is saved with their verified firebase_uid', async () => {
    const url = await startIngest();
    start(seed(), { EXEQRA_ORDER_INGEST_TOKEN: INGEST, EXEQRA_WHATSAPP_WORKFLOW_URL: url });
    const real = globalThis.fetch;
    globalThis.fetch = (input, init) => String(input).startsWith('https://www.googleapis.com/') ? tokens.fetchKeys(input) : real(input, init);
    try {
      const send = (token, body) => app(new Request('https://api.test/api/whatsapp-enquiry', { method: 'POST', headers: { origin: SITE, 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) }, body: JSON.stringify(body) }));
      assert.equal((await send(tokens.mint({ sub: 'uid-ravi' }), enquiry())).status, 200);
      assert.equal(ingest[0].body.data.firebase_uid, 'uid-ravi');
      // A firebase_uid typed into the body is ignored, signed in or not.
      assert.equal((await send(null, enquiry({ firebase_uid: 'uid-ravi' }))).status, 200);
      assert.equal('firebase_uid' in ingest[1].body.data, false);
      assert.equal((await send(tokens.mint({ sub: 'uid-asha' }), enquiry({ firebase_uid: 'uid-ravi' }))).status, 200);
      assert.equal(ingest[2].body.data.firebase_uid, 'uid-asha');
      // A bad token doesn't stop the order; it is recorded without firebase_uid.
      const bad = await send(tokens.mint({ sub: 'uid-ravi', exp: Math.floor(Date.now() / 1000) - 10 }), enquiry());
      assert.equal(bad.status, 200);
      assert.equal('firebase_uid' in ingest[3].body.data, false);
    } finally { globalThis.fetch = real; }
  });
  test('guest enquiries omit firebase_uid and profile fields; signed-in enquiries fill fallbacks from Users and token claims', async () => {
    const url = await startIngest();
    start(seed(), { EXEQRA_ORDER_INGEST_TOKEN: INGEST, EXEQRA_WHATSAPP_WORKFLOW_URL: url });
    const real = globalThis.fetch;
    globalThis.fetch = (input, init) => String(input).startsWith('https://www.googleapis.com/') ? tokens.fetchKeys(input) : real(input, init);
    const baseItems = enquiry().items;
    const bare = () => ({ currency: 'INR', items: baseItems, whatsapp_message: enquiry().whatsapp_message, notes: enquiry().notes, source_url: enquiry().source_url });
    let profileVisitor = 0;
    const send = (token, body) => app(new Request('https://api.test/api/whatsapp-enquiry', { method: 'POST', headers: { origin: SITE, 'content-type': 'application/json', 'x-forwarded-for': '10.7.0.' + (++profileVisitor), ...(token && { authorization: 'Bearer ' + token }) }, body: JSON.stringify(body) }));
    try {
      assert.equal((await send(null, { ...bare(), firebase_uid: 'uid-ravi' })).status, 200);
      const guest = ingest.at(-1).body.data;
      assert.equal('firebase_uid' in guest, false);
      assert.equal('customer_email' in guest, false);
      assert.equal('customer_name' in guest, false);
      assert.equal('customer_phone' in guest, false);
      assert.equal('pincode' in guest, false);

      assert.equal((await send(tokens.mint({ sub: 'uid-ravi' }), bare())).status, 200);
      const logged = ingest.at(-1).body.data;
      assert.equal(logged.firebase_uid, 'uid-ravi');
      assert.deepEqual(
        [logged.customer_name, logged.customer_email, logged.customer_phone, logged.pincode],
        ['Ravi Rao', 'ravi@example.com', '+919811111111', '403001'],
      );

      assert.equal(
        (await send(tokens.mint({ sub: 'uid-ravi' }), { ...bare(), customer_name: 'Form Name', customer_email: 'form@example.com', customer_phone: '+910000000000', pincode: '400001' })).status,
        200,
      );
      const overridden = ingest.at(-1).body.data;
      assert.deepEqual(
        [overridden.customer_name, overridden.customer_email, overridden.customer_phone, overridden.pincode],
        ['Form Name', 'form@example.com', '+910000000000', '400001'],
      );

      assert.equal(
        (await send(
          tokens.mint({ sub: 'uid-nobody', email: 'only@token.example', email_verified: true, name: 'Token Only', phone_number: '+919999999999' }),
          bare(),
        )).status,
        200,
      );
      const tokenOnly = ingest.at(-1).body.data;
      assert.deepEqual(
        [tokenOnly.customer_name, tokenOnly.customer_email, tokenOnly.customer_phone],
        ['Token Only', 'only@token.example', '+919999999999'],
      );
      assert.equal('pincode' in tokenOnly, false);

      mock.state.fail = 502;
      assert.equal((await send(tokens.mint({ sub: 'uid-nobody', email: 'fail@token.example', email_verified: true, name: 'After Fail' }), bare())).status, 200);
      mock.state.fail = 0;
      const afterFail = ingest.at(-1).body.data;
      assert.deepEqual([afterFail.customer_name, afterFail.customer_email], ['After Fail', 'fail@token.example']);
    } finally { globalThis.fetch = real; }
  });
  test('guest capture stores verified-format contact details, skip stores none, and browser identity fields are ignored', async () => {
    const url = await startIngest();
    start(seed(), { EXEQRA_ORDER_INGEST_TOKEN: INGEST, EXEQRA_WHATSAPP_WORKFLOW_URL: url });
    const items = enquiry().items;
    let guestVisitor = 0;
    const send = async (body) => {
      const res = await app(new Request('https://api.test/api/whatsapp-enquiry', { method: 'POST', headers: { origin: SITE, 'content-type': 'application/json', 'x-forwarded-for': '10.8.0.' + (++guestVisitor) }, body: JSON.stringify({ currency: 'INR', items, whatsapp_message: enquiry().whatsapp_message, source_url: enquiry().source_url, ...body }) }));
      return { status: res.status, body: await res.json() };
    };

    const captured = await send({
      customer_details_captured: true,
      customer_name: 'Asha Guest',
      customer_phone: '98765 43210',
      customer_email: 'Asha@Example.com',
      guest_session_id: 'GS-ABCDEFGHJKLM',
      device_type: 'mobile',
      referrer: 'https://instagram.com/relicz99',
      customer_type: 'LOGGED_IN',
      customer_id: 'uid-ravi',
      firebase_uid: 'uid-ravi',
    });
    assert.equal(captured.status, 200, JSON.stringify(captured.body));
    const saved = ingest.at(-1).body.data;
    assert.equal(saved.customer_name, 'Asha Guest');
    assert.equal(saved.customer_phone, '+919876543210');
    assert.equal(saved.customer_email, 'asha@example.com');
    assert.equal(saved.customer_details_captured, true);
    assert.equal(saved.guest_session_id, 'GS-ABCDEFGHJKLM');
    assert.equal(saved.device_type, 'mobile');
    assert.equal(saved.referrer, 'https://instagram.com/relicz99');
    assert.equal('firebase_uid' in saved, false);
    assert.equal('customer_id' in saved, false);
    assert.equal('customer_type' in saved, false);

    const noEmail = await send({
      customer_details_captured: true,
      customer_name: 'Asha Guest',
      customer_phone: '+91 98765 43210',
      guest_session_id: 'GS-ABCDEFGHJKLM',
    });
    assert.equal(noEmail.status, 200);
    assert.equal(ingest.at(-1).body.data.customer_phone, '+919876543210');
    assert.equal('customer_email' in ingest.at(-1).body.data, false);

    const skipped = await send({
      customer_details_captured: false,
      customer_name: 'Should Not Save',
      customer_phone: '+919876543210',
      customer_email: 'skip@example.com',
      guest_session_id: 'GS-ABCDEFGHJKLM',
    });
    assert.equal(skipped.status, 200);
    const guestSkip = ingest.at(-1).body.data;
    assert.equal(guestSkip.customer_details_captured, false);
    assert.equal(guestSkip.guest_session_id, 'GS-ABCDEFGHJKLM');
    assert.equal('customer_name' in guestSkip, false);
    assert.equal('customer_phone' in guestSkip, false);
    assert.equal('customer_email' in guestSkip, false);
    assert.equal('firebase_uid' in guestSkip, false);

    const badPhone = await send({ customer_details_captured: true, customer_name: 'Asha Guest', customer_phone: '12345' });
    assert.equal(badPhone.status, 400);
    assert.equal(badPhone.body.error.fields.customer_phone.includes('mobile'), true);
    const badEmail = await send({ customer_details_captured: true, customer_name: 'Asha Guest', customer_phone: '9876543210', customer_email: 'not-an-email' });
    assert.equal(badEmail.status, 400);
    const missingName = await send({ customer_details_captured: true, customer_phone: '9876543210' });
    assert.equal(missingName.status, 400);
    assert.equal(ingest.length, 3);

    const first = await send({
      order_id: 'ORD-20261229-GUEST1',
      order_number: 'R99-GUEST1',
      customer_details_captured: true,
      customer_name: 'Asha Guest',
      customer_phone: '9876543210',
    });
    assert.equal(first.status, 200);
    const again = await send({
      order_id: 'ORD-20261229-GUEST1',
      order_number: 'R99-GUEST1',
      customer_details_captured: true,
      customer_name: 'Asha Guest',
      customer_phone: '9876543210',
    });
    assert.equal(again.status, 200);
    assert.equal(again.body.order_id, 'ORD-20261229-GUEST1');
    assert.equal(ingest.length, 4);
  });
  test('EXEQRA_ORDER_INGESTION_TOKEN and EXEQRA_ORDER_INGESTION_URL are accepted as names too', async () => {
    const url = await startIngest();
    start(seed(), { EXEQRA_ORDER_INGESTION_TOKEN: INGEST, EXEQRA_ORDER_INGESTION_URL: url });
    const r = await post(enquiry());
    assert.equal(r.status, 200);
    assert.equal(ingest.length, 1);
    assert.ok(ingest[0].authorization === 'Bearer ' + INGEST, 'alias token is sent');
    const c = settings({ EXEQRA_ORDER_INGESTION_TOKEN: 'alias-token', EXEQRA_ORDER_INGESTION_URL: 'https://example.test/hook' });
    assert.deepEqual(c.enquiry, { EXEQRA_ORDER_INGEST_TOKEN: 'alias-token', EXEQRA_WHATSAPP_WORKFLOW_URL: 'https://example.test/hook' });
  });
});

describe('settings and orders by firebase_uid', () => {
  test('default collection ids are the live EXEQRA ones, and EXEQRA_INGEST_TOKEN comes from env', () => {
    const c = settings();
    assert.deepEqual([c.exeqra.collections.users, c.exeqra.collections.ledger, c.exeqra.collections.orders, c.exeqra.collections.orderItems], ['cmy4rvhm500bgqp07qku6jauo', 'cmy4ryatf00c4qp07lbneitxc', 'cmy4e8iy200b7on07yx9ux0ni', 'cmy4eayoq00cdon07vqd9gg8g']);
    assert.equal(c.exeqra.ingestToken, INGEST_TOKEN);
    assert.ok(settings({ EXEQRA_INGEST_TOKEN: 'alias' }).exeqra.ingestToken === 'alias');
  });
  test('orders linked by firebase_uid are listed together with email and phone matches, once each', async () => {
    const data = seed();
    data.orders.push(
      { order_id: 'o-5', order_number: 'R99-5001', firebase_uid: 'uid-asha', order_status: 'CONFIRMED', placed_at: '2026-12-22T10:00:00Z', total_amount: 999 },
      { order_id: 'o-6', order_number: 'R99-6001', firebase_uid: 'uid-asha', customer_email: 'asha@example.com', order_status: 'CONFIRMED', placed_at: '2026-12-23T10:00:00Z', total_amount: 999 },
      { order_id: 'o-7', order_number: 'R99-7001', customer_email: 'asha@example.com', order_status: 'CONFIRMED', placed_at: '2026-12-21T10:00:00Z', total_amount: 999 },
      { order_id: 'o-8', order_number: 'R99-8001', firebase_uid: 'uid-ravi', order_status: 'CONFIRMED', placed_at: '2026-12-24T10:00:00Z', total_amount: 999 }
    );
    start(data);
    const r = await call('GET', '/api/me/orders', { token: tokens.mint({ email: 'asha@example.com', email_verified: true }) });
    assert.deepEqual(r.body.orders.map(o => o.order_number), ['R99-6001', 'R99-5001', 'R99-7001', 'R99-1002', 'R99-1001']);
  });
});

describe('EXEQRA addresses and collection ids', () => {
  test('EXEQRA_BASE_URL may end in /api or slashes without doubling /api', () => {
    for (const v of ['https://api.exeqra.com', 'https://api.exeqra.com/', 'https://api.exeqra.com/api', 'https://api.exeqra.com/api/', ' https://api.exeqra.com/API ']) assert.equal(settings({ EXEQRA_BASE_URL: v }).exeqra.baseUrl, 'https://api.exeqra.com', v);
  });
  test('collection ids are used directly via POST …/query, without GET /api/collections', async () => {
    const { orders, order_items, ...rest } = seed();
    start(rest);
    const urls: string[] = [];
    const db = createExeqraRecords({
      ...settings({ EXEQRA_INGEST_TOKEN: INGEST_TOKEN }).exeqra,
      fetch: (url, init) => {
        urls.push(new URL(url).pathname);
        return mock.handle(new Request(url, init));
      },
    });
    assert.deepEqual(
      await db.list('users', { firebase_uid: 'uid-ravi' }).then((rows) => rows?.map((r) => r.data.firebase_uid)),
      ['uid-ravi'],
    );
    assert.equal(await db.list('orders', { customer_id: 'uid-asha' }), null);
    assert.deepEqual(
      await db.list('products', { slug: 'liverpool-26-27' }).then((rows) => rows?.map((r) => r.data.product_id)),
      ['p-liv'],
    );
    assert.ok(urls.every((p) => !p.includes('/api/collections') || p.endsWith('/query')), urls.join(' '));
    assert.ok(urls.some((p) => p.endsWith('/query')), 'lists use the query endpoint');
  });
  test('query answers with flat rows are read like records', async () => {
    const flat = async (url, init) => {
      const u = new URL(url);
      if (u.pathname.endsWith('/query')) return Response.json({ records: [{ _id: 'rec1', firebase_uid: 'uid-ravi', full_name: 'Ravi Rao' }], total: 1 });
      return mock.handle(new Request(url, init));
    };
    start();
    const db = createExeqraRecords({ ...settings().exeqra, fetch: flat });
    const rows = await db.list('users', { firebase_uid: 'uid-ravi' });
    assert.deepEqual(rows.map(r => [r.id, r.data.full_name]), [['rec1', 'Ravi Rao']]);
  });
  test('a 502 names the EXEQRA failure in detail without any token', async () => {
    start(seed(), { EXEQRA_INGEST_TOKEN: 'wrong-ingest-token' });
    const r = await call('POST', '/api/me/sync', { body: {} });
    assert.equal(r.status, 502);
    assert.match(r.body.error.detail, /EXEQRA_INGEST_TOKEN \(401\)/);
    assert.doesNotMatch(JSON.stringify(r.body) + logs.join(), /wrong-ingest-token|test-ingest-token/);
  });
});

describe('WhatsApp enquiry coupons', () => {
  const INGEST = 'test-ingest-token';
  let ingest, ingestServer, coupons, couponsFail = 0, couponCalls = 0, realFetch;
  const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const COUPONS = [
    { coupon_id: 'CPN-FLAT150', code: 'FLAT150', coupon_type: 'PUBLIC', discount_type: 'FLAT', discount_value: 150, min_order_amount: 999, is_active: true, description: 'Flat ₹150 off' },
    { coupon_id: 'CPN-TEN', code: 'TENOFF', coupon_type: 'PUBLIC', discount_type: 'PERCENTAGE', discount_value: 10, max_discount_amount: 300, is_active: true },
    { coupon_id: 'CPN-BIG', code: 'BIG5000', coupon_type: 'PUBLIC', discount_type: 'FLAT', discount_value: 200, min_order_amount: 5000, is_active: true },
    { coupon_id: 'CPN-OLD', code: 'OLDCODE', coupon_type: 'PUBLIC', discount_type: 'FLAT', discount_value: 100, ends_at: day(-2), is_active: true },
    { coupon_id: 'CPN-OFF', code: 'SWITCHEDOFF', coupon_type: 'PUBLIC', discount_type: 'FLAT', discount_value: 100, is_active: false }
  ];
  beforeEach(async () => {
    ingest = []; coupons = COUPONS; couponsFail = 0; couponCalls = 0;
    ingestServer = http.createServer(async (req, res) => {
      const chunks = []; for await (const c of req) chunks.push(c);
      ingest.push(JSON.parse(Buffer.concat(chunks).toString() || 'null'));
      res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}');
    });
    await new Promise(r => ingestServer.listen(0, '127.0.0.1', r));
    realFetch = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      const url = String(input);
      if (url.startsWith('https://www.googleapis.com/')) return tokens.fetchKeys(input);
      if (url.includes('/api/public/views/vw_7a7c74a0c03ab585/query')) {
        couponCalls++;
        if (couponsFail) return Promise.resolve(Response.json({ error: 'boom' }, { status: couponsFail }));
        return Promise.resolve(Response.json({ collection: { slug: 'coupons' }, records: coupons.map((data, i) => ({ _id: 'c' + i, data })), page: 1, limit: 50, total: coupons.length }));
      }
      return realFetch(input, init);
    };
    start(seed(), { EXEQRA_ORDER_INGEST_TOKEN: INGEST, EXEQRA_WHATSAPP_WORKFLOW_URL: 'http://127.0.0.1:' + ingestServer.address().port + '/api/ingest/workflows/wka_test' });
  });
  after(() => { if (ingestServer) { ingestServer.close(); ingestServer.closeAllConnections(); } });
  const done = () => { globalThis.fetch = realFetch; if (ingestServer) { ingestServer.close(); ingestServer.closeAllConnections(); ingestServer = null; } };
  const items = [{ product_id: 'R99-P001', product_name: 'Manchester United 26/27', size: 'M', quantity: 2, unit_price: 1199 }]; // subtotal 2398
  const send = (token, body) => app(new Request('https://api.test/api/whatsapp-enquiry', { method: 'POST', headers: { origin: SITE, 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) }, body: JSON.stringify({ currency: 'INR', items, ...body }) }));

  test('a signed-in enquiry with a valid EXEQRA coupon passes coupon_id, coupon_code, discount_amount, subtotal and total_amount', async () => {
    try {
      const r = await send(tokens.mint({ sub: 'uid-ravi' }), { coupon_code: 'flat150', discount_amount: 5 });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      const d = ingest[0].data;
      assert.equal(d.firebase_uid, 'uid-ravi');
      assert.deepEqual([d.coupon_id, d.coupon_code, d.discount_amount, d.subtotal, d.total_amount], ['CPN-FLAT150', 'FLAT150', 150, 2398, 2248]);
      // A percentage coupon is capped by max_discount_amount, and the server works the discount out itself.
      assert.equal((await send(tokens.mint({ sub: 'uid-ravi' }), { coupon_codes: ['TENOFF'], discount_amount: 2000 })).status, 200);
      assert.deepEqual([ingest[1].data.coupon_id, ingest[1].data.coupon_code, ingest[1].data.discount_amount, ingest[1].data.total_amount], ['CPN-TEN', 'TENOFF', 240, 2158]);
    } finally { done(); }
  });
  test('a signed-out enquiry that tries to pass a coupon gets no discount and no coupon on the order', async () => {
    try {
      const r = await send(null, { coupon_code: 'FLAT150', discount_amount: 150 });
      assert.equal(r.status, 200);
      const d = ingest[0].data;
      assert.deepEqual([d.discount_amount, d.subtotal, d.total_amount], [0, 2398, 2398]);
      assert.equal('coupon_code' in d, false);
      assert.equal('coupon_id' in d, false);
      assert.equal(couponCalls, 0);
      // A bad token counts as signed out.
      assert.equal((await send(tokens.mint({ sub: 'uid-ravi', exp: Math.floor(Date.now() / 1000) - 10 }), { coupon_code: 'FLAT150', discount_amount: 150 })).status, 200);
      assert.equal(ingest[1].data.discount_amount, 0);
    } finally { done(); }
  });
  test('unknown, expired, switched-off and below-minimum coupons are left off without breaking the order', async () => {
    try {
      for (const code of ['NOSUCHCODE', 'OLDCODE', 'SWITCHEDOFF', 'BIG5000']) {
        const r = await send(tokens.mint({ sub: 'uid-ravi' }), { coupon_code: code, discount_amount: 200 });
        assert.equal(r.status, 200, code);
        const d = ingest.at(-1).data;
        assert.deepEqual([d.discount_amount, d.total_amount], [0, 2398], code);
        assert.equal('coupon_code' in d, false, code);
      }
      couponsFail = 500;
      const r = await send(tokens.mint({ sub: 'uid-ravi' }), { coupon_code: 'FLAT150', discount_amount: 150 });
      assert.equal(r.status, 200);
      assert.equal(ingest.at(-1).data.discount_amount, 0);
      assert.equal(ingest.length, 5);
    } finally { done(); }
  });
});

describe('Matchday Specials campaigns', () => {
  const H = 36e5, D = 24 * H;
  const NOW = Date.parse('2026-12-27T09:20:00Z');
  const camp = (id, kickoff, extra = {}) => ({ data: { campaign_id: id, slug: id.toLowerCase(), match_title: id, home_team: 'Home ' + id, away_team: 'Away ' + id, competition: 'Premier League', kickoff_at: new Date(kickoff).toISOString(), opens_at: new Date(kickoff - 5 * D).toISOString(), closes_at: new Date(kickoff + 2 * D).toISOString(), coupon_code: id + '15', discount_percentage: 15, is_cancelled: false, ...extra } });

  test('status comes from the server clock: UPCOMING, ACTIVE (inclusive), CLOSED, and CANCELLED', async () => {
    const { statusAt, normaliseCampaign } = await import('@/lib/matchday');
    const c = normaliseCampaign(camp('A', NOW + D));
    const opens = Date.parse(c.opens_at), closes = Date.parse(c.closes_at);
    assert.equal(statusAt(c, opens - 1), 'UPCOMING');
    assert.equal(statusAt(c, opens), 'ACTIVE');
    assert.equal(statusAt(c, closes), 'ACTIVE');
    assert.equal(statusAt(c, closes + 1), 'CLOSED');
    assert.equal(statusAt(normaliseCampaign(camp('B', NOW, { is_cancelled: true })), NOW), 'CANCELLED');
    // A stored status is ignored: the timestamps decide.
    assert.equal(statusAt(normaliseCampaign(camp('C', NOW + 10 * D, { campaign_status: 'ACTIVE' })), NOW), 'UPCOMING');
  });

  test('all ACTIVE first by kickoff, at most 5 UPCOMING chronologically, CLOSED reverse chronologically, CANCELLED omitted', async () => {
    const { organise } = await import('@/lib/matchday');
    const records = [
      camp('ACTIVE-LATE', NOW + 3 * D), camp('ACTIVE-SOON', NOW + 2 * H),
      ...[6, 1, 4, 2, 5, 3, 7].map(n => camp('UP-' + n, NOW + (5 + n) * D)),
      camp('CLOSED-OLD', NOW - 20 * D), camp('CLOSED-NEW', NOW - 4 * D),
      camp('CANCELLED', NOW + D, { is_cancelled: true })
    ];
    const out = organise(records, NOW);
    assert.deepEqual(out.active.map(c => c.campaign_id), ['ACTIVE-SOON', 'ACTIVE-LATE']);
    assert.deepEqual(out.upcoming.map(c => c.campaign_id), ['UP-1', 'UP-2', 'UP-3', 'UP-4', 'UP-5']);
    assert.deepEqual(out.closed.map(c => c.campaign_id), ['CLOSED-NEW', 'CLOSED-OLD']);
    assert.equal(JSON.stringify(out).includes('CANCELLED'), false);
    assert.equal(out.server_now, new Date(NOW).toISOString());
    // Every active campaign is shown, even when there are more than five.
    const many = organise([1, 2, 3, 4, 5, 6, 7].map(n => camp('A' + n, NOW + n * H)), NOW);
    assert.equal(many.active.length, 7);
  });

  test('GET /api/matchday reads the live view and answers with server-timed lists; unconfigured answers empty', async () => {
    const realFetch = globalThis.fetch, before = process.env.EXEQRA_MATCHDAY_VIEW;
    let asked = [];
    globalThis.fetch = (input, init) => {
      const url = String(input);
      if (url.startsWith('https://www.googleapis.com/')) return tokens.fetchKeys(input);
      if (url.includes('/api/public/views/')) { asked.push(url); return Promise.resolve(Response.json({ records: [camp('ACTIVE', Date.now() + D), camp('GONE', Date.now() - 10 * D)], total: 2 })); }
      return realFetch(input, init);
    };
    try {
      process.env.EXEQRA_MATCHDAY_VIEW = 'vw_test_matchday';
      const r = await call('GET', '/api/matchday', { token: null });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.configured, true);
      assert.deepEqual(r.body.active.map(c => c.campaign_id), ['ACTIVE']);
      assert.deepEqual(r.body.closed.map(c => c.campaign_id), ['GONE']);
      assert.match(asked[0], /vw_test_matchday/);
      assert.equal(r.headers.get('cache-control'), 'no-store');
      process.env.EXEQRA_MATCHDAY_VIEW = '';
      const live = await call('GET', '/api/matchday', { token: null });
      assert.equal(live.body.configured, true); // default view key is the live Public Matchday Campaigns view
      assert.ok(asked.some(u => /vw_af603cf8cd3005e0/.test(u)), asked.join(' ')); // campaigns, product links and coupons are read in parallel
      assert.equal((await call('POST', '/api/matchday', { token: null })).status, 405);
    } finally { globalThis.fetch = realFetch; if (before === undefined) delete process.env.EXEQRA_MATCHDAY_VIEW; else process.env.EXEQRA_MATCHDAY_VIEW = before; }
  });
});

describe('Matchday coupons', () => {
  const INGEST = 'test-ingest-token';
  let ingest, ingestServer, realFetch;
  const iso = ms => new Date(ms).toISOString(), D = 864e5;
  const COUPONS = [
    { coupon_id: 'cpn_munforest15', code: 'MUNFOREST15', coupon_type: 'MATCHDAY', discount_type: 'PERCENTAGE', discount_value: 15, starts_at: iso(Date.now() - 2 * D), ends_at: iso(Date.now() + 2 * D), is_active: true, campaign_id: 'MC-MUN-NFO', eligible_product_ids: 'R99-P001' },
    { coupon_id: 'cpn_barca15', code: 'BARCA15', coupon_type: 'MATCHDAY', discount_type: 'PERCENTAGE', discount_value: 15, starts_at: iso(Date.now() + D), ends_at: iso(Date.now() + 6 * D), is_active: true, campaign_id: 'MC-ESP-BAR', eligible_product_ids: ['R99-P002', 'R99-P014'] },
    { coupon_id: 'cpn_old15', code: 'OLD15', coupon_type: 'MATCHDAY', discount_type: 'PERCENTAGE', discount_value: 15, starts_at: iso(Date.now() - 9 * D), ends_at: iso(Date.now() - D), is_active: true, campaign_id: 'MC-OLD', eligible_product_ids: 'R99-P001' },
    { coupon_id: 'cpn_welcome5', code: 'WELCOME5', coupon_type: 'GENERAL', discount_type: 'PERCENTAGE', discount_value: 5, is_active: true }
  ];
  beforeEach(async () => {
    ingest = [];
    ingestServer = http.createServer(async (req, res) => { const chunks = []; for await (const c of req) chunks.push(c); ingest.push(JSON.parse(Buffer.concat(chunks).toString() || 'null')); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); });
    await new Promise(r => ingestServer.listen(0, '127.0.0.1', r));
    realFetch = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      const url = String(input);
      if (url.startsWith('https://www.googleapis.com/')) return tokens.fetchKeys(input);
      if (url.includes('/api/public/views/vw_7a7c74a0c03ab585/query')) return Promise.resolve(Response.json({ records: COUPONS.map((data, i) => ({ _id: 'c' + i, data })), page: 1, limit: 50, total: COUPONS.length }));
      return realFetch(input, init);
    };
    start(seed(), { EXEQRA_ORDER_INGEST_TOKEN: INGEST, EXEQRA_WHATSAPP_WORKFLOW_URL: 'http://127.0.0.1:' + ingestServer.address().port + '/api/ingest/workflows/wka_test' });
  });
  const done = () => { globalThis.fetch = realFetch; if (ingestServer) { ingestServer.close(); ingestServer.closeAllConnections(); ingestServer = null; } };
  const MU = { product_id: 'R99-P001', product_name: 'Manchester United 26/27', size: 'M', quantity: 1, unit_price: 1299 };
  const BARCA = { product_id: 'R99-P002', product_name: 'FC Barcelona 26/27', size: 'M', quantity: 1, unit_price: 1199 };
  const INDIA = { product_id: 'R99-P011', product_name: 'India T20', size: 'L', quantity: 2, unit_price: 1199 };
  let visitor = 0;
  const send = (token, items, body) => app(new Request('https://api.test/api/whatsapp-enquiry', { method: 'POST', headers: { origin: SITE, 'content-type': 'application/json', 'x-forwarded-for': '10.9.0.' + (++visitor), ...(token && { authorization: 'Bearer ' + token }) }, body: JSON.stringify({ currency: 'INR', items, ...body }) }));
  const signed = () => tokens.mint({ sub: 'uid-ravi' });

  test('an active matchday coupon takes exactly 15% off eligible jerseys only, not unrelated jerseys in the same bag', async () => {
    try {
      assert.equal((await send(signed(), [MU, INDIA], { coupon_code: 'MUNFOREST15', discount_amount: 999 })).status, 200);
      const d = ingest[0].data;
      // 15% of 1299 = 194.85, rounded to 195. India T20 (2398) is not discounted.
      assert.deepEqual([d.coupon_id, d.coupon_code, d.discount_amount, d.subtotal, d.total_amount], ['cpn_munforest15', 'MUNFOREST15', 195, 3697, 3502]);
      assert.equal((await send(signed(), [{ ...MU, quantity: 2 }], { coupon_code: 'munforest15' })).status, 200);
      assert.equal(ingest[1].data.discount_amount, Math.round(2598 * 0.15));
    } finally { done(); }
  });

  test('an unrelated jersey alone cannot use a matchday coupon', async () => {
    try {
      await send(signed(), [INDIA], { coupon_code: 'MUNFOREST15', discount_amount: 300 });
      const d = ingest[0].data;
      assert.deepEqual([d.discount_amount, d.total_amount], [0, 2398]);
      assert.equal('coupon_code' in d, false);
    } finally { done(); }
  });

  test('an upcoming matchday coupon and an expired matchday coupon are rejected', async () => {
    try {
      await send(signed(), [BARCA], { coupon_code: 'BARCA15', discount_amount: 180 });
      await send(signed(), [MU], { coupon_code: 'OLD15', discount_amount: 195 });
      for (const d of ingest.map(x => x.data)) { assert.equal(d.discount_amount, 0); assert.equal('coupon_code' in d, false); }
    } finally { done(); }
  });

  test('coupons do not stack: only one coupon is recorded per order, and signed-out shoppers get none', async () => {
    try {
      const rr = await send(signed(), [MU], { coupon_code: 'MUNFOREST15,WELCOME5', coupon_codes: ['WELCOME5'] }); assert.equal(rr.status, 200, JSON.stringify(rr.body));
      const d = ingest[0].data;
      // Several codes were sent, but only one coupon is ever recorded, and its own discount only.
      assert.ok(['MUNFOREST15', 'WELCOME5'].includes(d.coupon_code), d.coupon_code);
      assert.equal(d.discount_amount, d.coupon_code === 'MUNFOREST15' ? 195 : Math.round(1299 * 0.05));
      assert.equal(d.coupon_code.includes(','), false);
      await send(null, [MU], { coupon_code: 'MUNFOREST15', discount_amount: 195 });
      assert.equal(ingest[1].data.discount_amount, 0);
      assert.equal('coupon_code' in ingest[1].data, false);
      // WELCOME5 still works on the whole bag.
      await send(signed(), [MU, INDIA], { coupon_code: 'WELCOME5' });
      assert.equal(ingest[2].data.discount_amount, Math.round(3697 * 0.05));
    } finally { done(); }
  });
});

describe('Normalized Matchday references', () => {
  const D = 864e5;
  const campaigns = [
    { data: { campaign_id: 'MC-A', slug: 'a', match_title: 'A vs B', home_team: 'A', away_team: 'B', kickoff_at: new Date(Date.now() + D).toISOString(), opens_at: new Date(Date.now() - D).toISOString(), closes_at: new Date(Date.now() + 3 * D).toISOString(), home_product_ids: 'LEGACY-H', away_product_ids: 'LEGACY-A', eligible_product_ids: 'LEGACY-H,LEGACY-A', coupon_code: 'LEGACYCODE', discount_percentage: 10, coupon_id: 'cpn_new', is_cancelled: false } },
    { data: { campaign_id: 'MC-B', slug: 'b', match_title: 'C vs D', home_team: 'C', away_team: 'D', kickoff_at: new Date(Date.now() + D).toISOString(), opens_at: new Date(Date.now() - D).toISOString(), closes_at: new Date(Date.now() + 3 * D).toISOString(), home_product_ids: 'R99-P020', coupon_code: 'ONLYLEGACY', discount_percentage: 12, is_cancelled: false } }
  ];
  const mappings = [
    { data: { mapping_id: 'MC-A__R99-P001', campaign_id: 'MC-A', product_id: 'R99-P001', side: 'HOME', is_active: true } },
    { data: { mapping_id: 'MC-A__R99-P002', campaign_id: 'MC-A', product_id: 'R99-P002', side: 'AWAY', is_active: true } },
    { data: { mapping_id: 'MC-A__R99-P003', campaign_id: 'MC-A', product_id: 'R99-P003', side: 'AWAY', is_active: false } },
    { data: { mapping_id: 'MC-B__R99-P020', campaign_id: 'MC-B', product_id: 'R99-P020', side: 'HOME', is_active: false } }
  ];
  const coupons = [{ data: { coupon_id: 'cpn_new', code: 'NEWCODE15', coupon_type: 'MATCHDAY', discount_type: 'PERCENTAGE', discount_value: 15, is_active: true } }];

  test('product links and coupon_id -> Coupons win over the legacy text fields; legacy is used only without active links', async () => {
    const { resolveCampaigns } = await import('@/lib/matchday-refs');
    const [a, b] = resolveCampaigns(campaigns, mappings, coupons).map(r => r.data);
    assert.deepEqual([a.home_product_ids, a.away_product_ids, a.eligible_product_ids], ['R99-P001', 'R99-P002', 'R99-P001,R99-P002']);
    assert.equal(a.coupon_code, 'NEWCODE15');
    assert.equal(a.discount_percentage, 15);
    assert.equal(a.coupon.code, 'NEWCODE15');
    // MC-B only has an inactive link, so its legacy fields stay.
    assert.equal(b.home_product_ids, 'R99-P020');
    assert.equal(b.coupon_code, 'ONLYLEGACY');
    assert.equal(b.discount_percentage, 12);
  });

  test('GET /api/matchday reads campaigns, product links and coupons in parallel and answers with resolved references', async () => {
    const realFetch = globalThis.fetch, asked = [];
    globalThis.fetch = (input, init) => {
      const url = String(input);
      if (url.startsWith('https://www.googleapis.com/')) return tokens.fetchKeys(input);
      if (url.includes('/api/public/views/')) {
        asked.push(url);
        const body = url.includes('vw_56be3ba36dec0f0a') ? mappings : url.includes('vw_7a7c74a0c03ab585') ? coupons : campaigns;
        return Promise.resolve(Response.json({ records: body, total: body.length }));
      }
      return realFetch(input, init);
    };
    try {
      const r = await call('GET', '/api/matchday', { token: null });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      for (const v of ['vw_af603cf8cd3005e0', 'vw_56be3ba36dec0f0a', 'vw_7a7c74a0c03ab585']) assert.ok(asked.some(u => u.includes(v)), v + ' ' + asked.join(' '));
      const a = r.body.active.find(c => c.campaign_id === 'MC-A');
      assert.deepEqual(a.home_product_ids, ['R99-P001']);
      assert.deepEqual(a.away_product_ids, ['R99-P002']);
      assert.equal(a.coupon_code, 'NEWCODE15');
      assert.equal(a.discount_percentage, 15);
      assert.equal(a.coupon_id, 'cpn_new');
    } finally { globalThis.fetch = realFetch; }
  });

  test('a Matchday coupon discounts the jerseys linked in Matchday Campaign Products, not its own stale eligible_product_ids', async () => {
    const { resolveCoupon } = await import('@/lib/coupons');
    const stale = [{ coupon_id: 'cpn_new', code: 'NEWCODE15', coupon_type: 'MATCHDAY', discount_type: 'PERCENTAGE', discount_value: 15, is_active: true, eligible_product_ids: 'R99-P099', campaign_id: 'MC-A' }];
    const fetchImpl = async input => {
      const url = String(input);
      const body = url.includes('vw_56be3ba36dec0f0a') ? mappings : url.includes('vw_7a7c74a0c03ab585') ? stale : campaigns.map(c => c.data);
      return Response.json({ records: body.map(d => d.data ? d : { data: d }), total: body.length });
    };
    const linked = await resolveCoupon({ coupon_code: 'NEWCODE15' }, { signedIn: true, subtotal: 1199, items: [{ product_id: 'R99-P002', line_total: 1199 }], fetch: fetchImpl });
    assert.equal(linked?.discount_amount, 180);
    const staleOnly = await resolveCoupon({ coupon_code: 'NEWCODE15' }, { signedIn: true, subtotal: 1199, items: [{ product_id: 'R99-P099', line_total: 1199 }], fetch: fetchImpl });
    assert.equal(staleOnly, null);
  });
});

describe('Admin role and /api/admin/matchday', () => {
  const savedIngest = process.env.EXEQRA_INGEST_TOKEN;
  let realFetch: typeof fetch;
  let campaigns: { data: Record<string, unknown> }[];
  let mappings: { data: Record<string, unknown> }[];
  let coupons: { data: Record<string, unknown> }[];
  const D = 864e5;
  const users = () => ({
    ...seed(),
    coupons: [],
    matchdayCampaigns: [],
    matchdayProducts: [],
    users: [
      { firebase_uid: 'uid-admin', email: 'admin@example.com', role: 'admin' },
      { firebase_uid: 'uid-shopper', email: 'shopper@example.com', role: 'user' },
      { firebase_uid: 'uid-norole', email: 'norole@example.com' },
    ],
  });
  beforeEach(() => {
    process.env.EXEQRA_INGEST_TOKEN = INGEST_TOKEN;
    campaigns = [
      {
        data: {
          campaign_id: 'MC-EVE-MCI-20261229',
          slug: 'everton-vs-manchester-city',
          match_title: 'Everton vs Manchester City',
          home_team: 'Everton',
          away_team: 'Manchester City',
          competition: 'Premier League',
          kickoff_at: new Date(Date.now() + 2 * D).toISOString(),
          opens_at: new Date(Date.now() - D).toISOString(),
          closes_at: new Date(Date.now() + 4 * D).toISOString(),
          coupon_id: 'cpn_city15',
          coupon_code: 'CITY15',
          discount_percentage: 15,
          is_cancelled: false,
        },
      },
      {
        data: {
          campaign_id: 'MC-OLD',
          slug: 'old',
          match_title: 'Old vs Match',
          home_team: 'Old',
          away_team: 'Match',
          kickoff_at: new Date(Date.now() - 20 * D).toISOString(),
          is_cancelled: true,
        },
      },
    ];
    mappings = [
      { data: { mapping_id: 'MC-EVE-MCI-20261229__R99-P004', campaign_id: 'MC-EVE-MCI-20261229', product_id: 'R99-P004', side: 'AWAY', is_active: true } },
      { data: { mapping_id: 'MC-EVE-MCI-20261229__R99-P006', campaign_id: 'MC-EVE-MCI-20261229', product_id: 'R99-P006', side: 'HOME', is_active: true } },
    ];
    coupons = [
      { data: { coupon_id: 'cpn_city15', code: 'CITY15', coupon_type: 'MATCHDAY', discount_type: 'PERCENTAGE', discount_value: 15, is_active: true, campaign_id: 'MC-EVE-MCI-20261229' } },
      { data: { coupon_id: 'cpn_welcome5', code: 'WELCOME5', coupon_type: 'GENERAL', discount_type: 'PERCENTAGE', discount_value: 5, is_active: true } },
    ];
    realFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith('https://www.googleapis.com/')) return tokens.fetchKeys(input);
      if (url.includes('/api/public/views/')) {
        const body = url.includes('vw_56be3ba36dec0f0a')
          ? mappings
          : url.includes('vw_7a7c74a0c03ab585')
            ? coupons
            : url.includes('vw_94af1a337383c8e5')
              ? [
                  { data: { product_id: 'R99-P004', product_name: 'Manchester City 26/27', team_name: 'Manchester City', selling_price: 1199, available_stock: 50, is_active: true } },
                  { data: { product_id: 'R99-P006', product_name: 'Everton 26/27', team_name: 'Everton', selling_price: 1199, is_active: true } },
                  { data: { product_id: 'R99-P001', product_name: 'Manchester United 26/27', team_name: 'Manchester United', selling_price: 1199, is_active: true } },
                ]
              : url.includes('vw_c8c1f06ab453923b')
                ? [
                    { data: { product_id: 'R99-P004', size: 'M', available_quantity: 10, is_active: true } },
                    { data: { product_id: 'R99-P001', size: 'M', available_quantity: 0, is_active: true } },
                  ]
                : campaigns;
        return Response.json({ records: body, total: body.length });
      }
      return realFetch(input, init);
    };
    start(users());
  });
  after(() => {
    globalThis.fetch = realFetch;
    if (savedIngest === undefined) delete process.env.EXEQRA_INGEST_TOKEN;
    else process.env.EXEQRA_INGEST_TOKEN = savedIngest;
  });
  const restore = () => {
    process.env.EXEQRA_INGEST_TOKEN = INGEST_TOKEN;
  };
  const admin = () => tokens.mint({ sub: 'uid-admin', email: 'admin@example.com', email_verified: true });
  const shopper = () => tokens.mint({ sub: 'uid-shopper', email: 'shopper@example.com', email_verified: true });
  const newCampaign = (extra = {}) => ({
    match_title: 'Chelsea vs Arsenal', home_team: 'Chelsea', away_team: 'Arsenal', competition: 'Premier League',
    kickoff_at: '2027-01-10T20:00', opens_at: '2027-01-05T20:00', closes_at: '2027-01-11T23:59',
    home_product_ids: [], away_product_ids: ['R99-P004'], coupon: { mode: 'new', code: 'CHELSEAARS15', discount_value: 15 }, ...extra
  });

  test('profile answers include role, and login sync never writes role', async () => {
    try {
      const a = await call('GET', '/api/me', { token: admin() });
      assert.equal(a.status, 200, JSON.stringify(a.body));
      assert.equal(a.body.profile.role, 'admin');
      const s = await call('POST', '/api/me/sync', { token: shopper(), body: { role: 'admin' } });
      assert.equal(s.body.profile.role, 'user');
      const n = await call('POST', '/api/me/sync', { token: tokens.mint({ sub: 'uid-norole' }), body: {} });
      assert.equal(n.body.profile.role, 'user');
      for (const data of userWriteData()) assert.equal('role' in data, false, JSON.stringify(data));
      assert.equal(user('uid-admin').role, 'admin');
    } finally { restore(); }
  });

  test('GET/POST/PUT /api/admin/matchday: 401 signed out, 403 role user, 200 role admin', async () => {
    try {
      for (const method of ['GET', 'POST', 'PUT']) {
        assert.equal((await call(method, '/api/admin/matchday', { token: null, body: method === 'GET' ? undefined : newCampaign() })).status, 401, method + ' signed out');
        assert.equal((await call(method, '/api/admin/matchday', { token: 'a.b.c', body: method === 'GET' ? undefined : newCampaign() })).status, 401, method + ' bad token');
        const denied = await call(method, '/api/admin/matchday', { token: shopper(), body: method === 'GET' ? undefined : newCampaign() });
        assert.equal(denied.status, 403, method + ' shopper');
        assert.equal(denied.body.campaigns, undefined);
        assert.equal((await call(method, '/api/admin/matchday', { token: tokens.mint({ sub: 'uid-norole' }), body: method === 'GET' ? undefined : newCampaign() })).status, 403, method + ' no role');
      }
      assert.equal(adminWrites().length, 0, 'nothing is written for non-admins');
      const r = await call('GET', '/api/admin/matchday', { token: admin() });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.deepEqual(r.body.user, { email: 'admin@example.com', role: 'admin' });
      assert.deepEqual(r.body.campaigns.map((c: { campaign_id: string; status: string }) => [c.campaign_id, c.status]), [['MC-EVE-MCI-20261229', 'ACTIVE'], ['MC-OLD', 'CANCELLED']]);
      assert.deepEqual(r.body.campaigns[0].away_product_ids, ['R99-P004']);
      assert.deepEqual(r.body.campaigns[0].home_product_ids, ['R99-P006']);
      assert.equal(r.body.products.find((p: { product_id: string }) => p.product_id === 'R99-P004').available_stock, 10);
      assert.equal(r.body.products.find((p: { product_id: string }) => p.product_id === 'R99-P001').in_stock, false);
      assert.equal(r.body.coupons.length, 2);
      assert.equal(r.body.write_configured, true);
      assert.equal(JSON.stringify(r.body).includes(INGEST_TOKEN), false, 'tokens never reach the browser');
    } finally { restore(); }
  });

  test('POST creates coupon, then campaign with coupon_id, then product links; IST form times are stored as UTC', async () => {
    try {
      const r = await call('POST', '/api/admin/matchday', { token: admin(), body: newCampaign({ home_product_ids: ['R99-P006'] }) });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.ok(adminWrites().length >= 3);
      assert.ok(adminWrites().every((c) => c.authorization === 'Bearer ' + INGEST_TOKEN));
      const coupon = (recordCreate(COUPONS_COLLECTION)!.body as { data: Record<string, unknown> }).data;
      const camp = (recordCreate(CAMPAIGNS_COLLECTION)!.body as { data: Record<string, unknown> }).data;
      const links = adminWrites()
        .filter((c) => c.path.includes(MATCHDAY_PRODUCTS_COLLECTION) && c.method === 'POST')
        .map((c) => (c.body as { data: Record<string, unknown> }).data);
      assert.equal(coupon.code, 'CHELSEAARS15');
      assert.equal(coupon.coupon_type, 'MATCHDAY');
      assert.equal(coupon.starts_at, '2027-01-05T14:30:00.000Z');
      assert.equal(camp.kickoff_at, '2027-01-10T14:30:00.000Z');
      assert.equal(camp.closes_at, '2027-01-11T18:29:00.000Z');
      assert.equal(camp.coupon_id, coupon.coupon_id);
      assert.equal(camp.slug, 'chelsea-vs-arsenal');
      assert.equal(camp.campaign_id, 'MC-CHE-ARS-20270110');
      assert.deepEqual(links.map((l) => [l.mapping_id, l.side, l.is_active]), [['MC-CHE-ARS-20270110__R99-P006', 'HOME', true], ['MC-CHE-ARS-20270110__R99-P004', 'AWAY', true]]);
    } finally { restore(); }
  });

  test('POST rejects duplicates, missing jerseys and bad dates', async () => {
    try {
      assert.equal((await call('POST', '/api/admin/matchday', { token: admin(), body: newCampaign({ slug: 'everton-vs-manchester-city' }) })).status, 400);
      assert.equal((await call('POST', '/api/admin/matchday', { token: admin(), body: newCampaign({ away_product_ids: [] }) })).status, 400);
      assert.equal((await call('POST', '/api/admin/matchday', { token: admin(), body: newCampaign({ kickoff_at: 'not a date' }) })).status, 400);
      assert.equal((await call('POST', '/api/admin/matchday', { token: admin(), body: newCampaign({ coupon: { mode: 'new', code: 'CITY15' } }) })).status, 400);
      assert.equal(adminWrites().length, 0);
    } finally { restore(); }
  });

  test('PUT updates the campaign and switches removed product links off with is_active false', async () => {
    try {
      mock.calls.length = 0;
      const r = await call('PUT', '/api/admin/matchday', { token: admin(), body: newCampaign({
        campaign_id: 'MC-EVE-MCI-20261229', match_title: 'Everton vs Manchester City', home_team: 'Everton', away_team: 'Manchester City',
        home_product_ids: ['R99-P006'], away_product_ids: ['R99-P001'], is_cancelled: false,
        coupon: { mode: 'new', code: 'CITY15', discount_value: 20 }
      }) });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      const couponPatch = adminWrites().find((c) => c.path.includes(COUPONS_COLLECTION));
      const campPatch = adminWrites().find((c) => c.path.includes(CAMPAIGNS_COLLECTION));
      const links = adminWrites()
        .filter((c) => c.path.includes(MATCHDAY_PRODUCTS_COLLECTION))
        .map((c) => (c.body as { data: Record<string, unknown> }).data);
      const couponData = (couponPatch!.body as { data: Record<string, unknown> }).data;
      const campData = (campPatch!.body as { data: Record<string, unknown> }).data;
      assert.equal(couponData.coupon_id, 'cpn_city15');
      assert.equal(couponData.discount_value, 20);
      assert.equal(campData.slug, 'everton-vs-manchester-city');
      assert.deepEqual(links.find((l) => l.product_id === 'R99-P004'), { mapping_id: 'MC-EVE-MCI-20261229__R99-P004', campaign_id: 'MC-EVE-MCI-20261229', product_id: 'R99-P004', side: 'AWAY', is_active: false });
      assert.equal(links.find((l) => l.product_id === 'R99-P001')?.is_active, true);
      assert.equal(links.find((l) => l.product_id === 'R99-P006')?.side, 'HOME');
      const missing = await call('PATCH', '/api/admin/matchday', { token: admin(), body: newCampaign({ campaign_id: 'MC-NOPE' }) });
      assert.equal(missing.status, 404);
    } finally { restore(); }
  });

  test('linking an existing coupon skips the coupon write but keeps the reference order', async () => {
    try {
      mock.calls.length = 0;
      const r = await call('POST', '/api/admin/matchday', { token: admin(), body: newCampaign({ coupon: { mode: 'existing', coupon_id: 'cpn_welcome5' } }) });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(adminWrites().some((c) => c.path.includes(COUPONS_COLLECTION)), false);
      const camp = (adminWrites().find((c) => c.path.includes(CAMPAIGNS_COLLECTION))!.body as { data: Record<string, unknown> }).data;
      assert.equal(camp.coupon_id, 'cpn_welcome5');
      assert.equal(camp.coupon_code, 'WELCOME5');
    } finally { restore(); }
  });

  test('missing EXEQRA_INGEST_TOKEN answers 503 and names the missing environment variable', async () => {
    try {
      delete process.env.EXEQRA_INGEST_TOKEN;
      const r = await call('POST', '/api/admin/matchday', { token: admin(), body: newCampaign() });
      assert.equal(r.status, 503, JSON.stringify(r.body));
      assert.match(r.body.error.message, /EXEQRA_INGEST_TOKEN/);
      assert.equal((await call('PUT', '/api/admin/matchday', { token: admin(), body: newCampaign({ campaign_id: 'MC-EVE-MCI-20261229' }) })).status, 503);
      assert.equal(adminWrites().length, 0);
      const g = await call('GET', '/api/admin/matchday', { token: admin() });
      assert.equal(g.status, 200);
      assert.equal(g.body.write_configured, false);
      assert.deepEqual(g.body.missing_write_env, ['EXEQRA_INGEST_TOKEN']);
    } finally { restore(); }
  });
});

describe('Admin order pricing', () => {
  test('variant price, coupons, shipping override, and totals', async () => {
    const { variantUnitPrice, priceOrderLines, orderTotals, defaultShippingAmount } = await import('@/lib/admin-order-pricing');
    const products = [{ product_id: 'R99-P001', product_name: 'United', selling_price: 1299 }];
    const variants = [{ product_id: 'R99-P001', variant_id: 'R99-P001-M', size: 'M', selling_price: 1199 }];
    assert.equal(variantUnitPrice(products[0], variants[0]), 1199);
    assert.equal(variantUnitPrice(products[0], null), 1299);
    const { items } = priceOrderLines([{ product_id: 'R99-P001', size: 'M', quantity: 2 }], products, variants);
    assert.equal(items[0].line_total, 2398);
    const coupon = { code: 'SAVE10', discount_type: 'PERCENTAGE', discount_value: 10, is_active: true };
    const t1 = orderTotals(items, coupon, Date.now(), 0);
    assert.equal(t1.discount_amount, 240);
    assert.equal(t1.total_amount, 2158);
    assert.equal(defaultShippingAmount(99), 99);
    assert.equal(defaultShippingAmount(undefined), 0);
    const fixed = orderTotals(items, { ...coupon, discount_type: 'FIXED', discount_value: 100 }, Date.now());
    assert.equal(fixed.discount_amount, 100);
    const restricted = orderTotals(
      items,
      { ...coupon, eligible_product_ids: 'R99-P099' },
      Date.now(),
    );
    assert.equal(restricted.discount_amount, 0);
    const capped = orderTotals(
      items,
      { ...coupon, max_discount_amount: 50 },
      Date.now(),
    );
    assert.equal(capped.discount_amount, 50);
    const inactive = orderTotals(items, { ...coupon, is_active: false }, Date.now());
    assert.equal(inactive.discount_amount, 0);
  });
});

describe('Admin orders, users, creators, coupons API', () => {
  const admin = () => tokens.mint({ sub: 'uid-admin', email: 'admin@example.com', email_verified: true });
  const shopper = () => tokens.mint({ sub: 'uid-shopper', email: 'shopper@example.com', email_verified: true });

  const mgmtSeed = () => ({
    ...seed(),
    users: [
      { firebase_uid: 'uid-admin', email: 'admin@example.com', role: 'admin' },
      { firebase_uid: 'uid-shopper', email: 'shopper@example.com', role: 'user', full_name: 'Shopper' },
    ],
    products: [{ product_id: 'p-liv', product_name: 'Liverpool 26/27', selling_price: 1299, is_active: true }],
    product_variants: [{ product_id: 'p-liv', variant_id: 'v-liv-m', size: 'M', selling_price: 1199, is_active: true }],
    coupons: [
      { coupon_id: 'cpn_test10', code: 'TEST10', coupon_type: 'GENERAL', discount_type: 'PERCENTAGE', discount_value: 10, is_active: true },
    ],
    creators: [],
    orders: [],
    order_items: [],
  });

  const mgmtWrites = () =>
    mock.calls.filter(
      (c) =>
        ['POST', 'PATCH'].includes(c.method) &&
        !c.path.endsWith('/query') &&
        [ORDERS_COLLECTION, ORDER_ITEMS_COLLECTION, CREATORS_COLLECTION, COUPONS_COLLECTION, USERS_COLLECTION].some((id) =>
          c.path.includes(id),
        ),
    );

  beforeEach(() => {
    process.env.EXEQRA_INGEST_TOKEN = INGEST_TOKEN;
    start(mgmtSeed());
  });

  const routes = [
    ['GET', '/api/admin/session'],
    ['GET', '/api/admin/dashboard'],
    ['GET', '/api/admin/orders'],
    ['POST', '/api/admin/orders'],
    ['POST', '/api/admin/orders/quote'],
    ['PATCH', '/api/admin/orders/ORD-PLACEHOLDER'],
    ['GET', '/api/admin/users'],
    ['POST', '/api/admin/users'],
    ['PATCH', '/api/admin/users/uid-shopper'],
    ['GET', '/api/admin/creators'],
    ['POST', '/api/admin/creators'],
    ['PATCH', '/api/admin/creators/cr_test'],
    ['GET', '/api/admin/coupons'],
    ['POST', '/api/admin/coupons'],
    ['PATCH', '/api/admin/coupons/cpn_test10'],
    ['PUT', '/api/admin/coupons/cpn_test10'],
    ['PUT', '/api/admin/creators/cr_test'],
  ];

  test('401/403 on all new admin routes; non-admins do not write', async () => {
    for (const [method, path] of routes) {
      assert.equal((await call(method, path, { token: null, body: method === 'GET' ? undefined : {} })).status, 401, method + ' ' + path);
      assert.equal((await call(method, path, { token: shopper(), body: method === 'GET' ? undefined : {} })).status, 403, method + ' ' + path);
    }
    assert.equal(mgmtWrites().length, 0);
    assert.equal((await call('GET', '/api/admin/orders', { token: admin() })).status, 200);
  });

  test('GET /api/admin/session and dashboard return overview data for admins', async () => {
    const session = await call('GET', '/api/admin/session', { token: admin() });
    assert.equal(session.status, 200);
    assert.equal(session.body.user.role, 'admin');

    const created = await call('POST', '/api/admin/orders', {
      token: admin(),
      body: {
        customer_name: 'Dash Buyer',
        items: [{ product_id: 'p-liv', size: 'M', quantity: 1 }],
      },
    });
    assert.equal(created.status, 200, JSON.stringify(created.body));

    const dash = await call('GET', '/api/admin/dashboard', { token: admin() });
    assert.equal(dash.status, 200, JSON.stringify(dash.body));
    assert.equal(dash.body.totals.users, 2);
    assert.equal(dash.body.totals.orders, 1);
    assert.equal(dash.body.latest_orders.length, 1);
    assert.equal(dash.body.latest_orders[0].customer_name, 'Dash Buyer');
    assert.ok(dash.body.orders_by_status);
  });

  test('POST /api/admin/users creates a store user', async () => {
    const missing = await call('POST', '/api/admin/users', { token: admin(), body: { email: 'new@example.com' } });
    assert.equal(missing.status, 400);
    const created = await call('POST', '/api/admin/users', {
      token: admin(),
      body: { firebase_uid: 'uid-new', email: 'new@example.com', full_name: 'New Shopper', role: 'user' },
    });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    assert.equal(created.body.profile.firebase_uid, 'uid-new');
    assert.equal(created.body.profile.email, 'new@example.com');
    const clash = await call('POST', '/api/admin/users', {
      token: admin(),
      body: { firebase_uid: 'uid-new', email: 'again@example.com', full_name: 'Again' },
    });
    assert.equal(clash.status, 409);
    const list = await call('GET', '/api/admin/users', { token: admin() });
    assert.ok(list.body.users.some((u: { firebase_uid: string }) => u.firebase_uid === 'uid-new'));
  });

  test('POST order uses variant price and coupon; creates order + items', async () => {
    const before = mgmtWrites().length;
    const r = await call('POST', '/api/admin/orders', {
      token: admin(),
      body: {
        customer_name: 'Test Buyer',
        items: [{ product_id: 'p-liv', size: 'M', quantity: 1 }],
        coupon_code: 'TEST10',
        order_status: 'CONFIRMED',
      },
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(mgmtWrites().length > before);
    assert.ok(r.body.order.order_id.startsWith('ORD-'));
    assert.equal(r.body.order.channel, 'MANUAL');
    assert.equal(r.body.order.subtotal, 1199);
    assert.equal(r.body.order.discount_amount, 120);
    assert.equal(r.body.order.total_amount, 1079);
    assert.ok(mock.calls.some((c) => c.path.includes(ORDER_ITEMS_COLLECTION) && c.method === 'POST'));
  });

  test('creators and coupons CRUD on mock EXEQRA', async () => {
    const cr = await call('POST', '/api/admin/creators', {
      token: admin(),
      body: {
        creator_name: 'Creator One',
        creator_type: 'INFLUENCER',
        commission_type: 'PERCENTAGE',
        commission_value: 15,
        is_active: true,
      },
    });
    assert.equal(cr.status, 200, JSON.stringify(cr.body));
    const cid = cr.body.creator.creator_id;
    const cp = await call('POST', '/api/admin/coupons', {
      token: admin(),
      body: {
        code: 'CREATOR5',
        coupon_type: 'CREATOR',
        creator_id: cid,
        discount_type: 'PERCENTAGE',
        discount_value: 5,
        is_active: true,
      },
    });
    assert.equal(cp.status, 200, JSON.stringify(cp.body));
    const patch = await call('PATCH', '/api/admin/users/uid-shopper', {
      token: admin(),
      body: { full_name: 'Shopper Updated', role: 'user' },
    });
    assert.equal(patch.status, 200);
    assert.equal(patch.body.profile.full_name, 'Shopper Updated');
    const self = await call('PATCH', '/api/admin/users/uid-admin', { token: admin(), body: { role: 'user' } });
    assert.equal(self.status, 400);

    const renameOnly = await call('PATCH', '/api/admin/creators/' + encodeURIComponent(cid), {
      token: admin(),
      body: { creator_name: 'Creator Renamed' },
    });
    assert.equal(renameOnly.status, 200);
    assert.equal(renameOnly.body.creator.commission_value, 15);

    assert.equal(
      (await call('PATCH', '/api/admin/creators/' + encodeURIComponent(cid), {
        token: shopper(),
        body: { creator_name: 'Hijack' },
      })).status,
      403,
    );
    assert.equal(
      (await call('PATCH', '/api/admin/coupons/' + encodeURIComponent(cp.body.coupon.coupon_id), {
        token: shopper(),
        body: { description: 'nope' },
      })).status,
      403,
    );
  });

  test('PATCH order keeps line prices and notes; quote shows min-order and shipping', async () => {
    const created = await call('POST', '/api/admin/orders', {
      token: admin(),
      body: {
        customer_name: 'Patch Test',
        notes: 'Keep this note',
        shipping_address: '12 Main St',
        items: [{ product_id: 'p-liv', size: 'M', quantity: 1 }],
        order_status: 'CONFIRMED',
      },
    });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    const oid = created.body.order.order_id;
    assert.equal(created.body.items[0].unit_price, 1199);

    const bigMin = await call('POST', '/api/admin/coupons', {
      token: admin(),
      body: {
        code: 'BIGMIN',
        coupon_type: 'GENERAL',
        discount_type: 'PERCENTAGE',
        discount_value: 10,
        min_order_amount: 5000,
        is_active: true,
      },
    });
    assert.equal(bigMin.status, 200);
    const quote = await call('POST', '/api/admin/orders/quote', {
      token: admin(),
      body: {
        items: [{ product_id: 'p-liv', size: 'M', quantity: 1 }],
        coupon_code: 'BIGMIN',
        shipping_amount: 99,
      },
    });
    assert.equal(quote.status, 200);
    assert.match(String(quote.body.coupon_reject_reason || ''), /minimum/i);
    assert.equal(quote.body.shipping_amount, 99);
    assert.equal(quote.body.total_amount, quote.body.subtotal + 99);

    const variants = mock.rows('product_variants');
    if (variants?.[0]) variants[0].selling_price = 500;

    const patched = await call('PATCH', '/api/admin/orders/' + encodeURIComponent(oid), {
      token: admin(),
      body: { order_status: 'PAID' },
    });
    assert.equal(patched.status, 200, JSON.stringify(patched.body));
    assert.equal(patched.body.order.order_status, 'PAID');
    assert.equal(patched.body.order.notes, 'Keep this note');
    assert.equal(patched.body.order.shipping_address, '12 Main St');
    assert.equal(patched.body.items[0].unit_price, 1199);
    assert.equal(patched.body.order.subtotal, 1199);
    assert.ok(mock.calls.some((c) => c.path.includes(ORDER_ITEMS_COLLECTION) && c.method === 'PATCH'));

    const tracked = await call('PATCH', '/api/admin/orders/' + encodeURIComponent(oid), {
      token: admin(),
      body: { notes: 'Keep this note', tracking_courier: 'Delhivery', tracking_number: 'AWB9', tracking_url: 'https://track.example/9' },
    });
    assert.equal(tracked.status, 200, JSON.stringify(tracked.body));
    assert.equal(tracked.body.order.notes, 'Keep this note');
    assert.equal(tracked.body.order.tracking_number, 'AWB9');
    const kept = await call('PATCH', '/api/admin/orders/' + encodeURIComponent(oid), { token: admin(), body: { order_status: 'SHIPPED' } });
    assert.equal(kept.body.order.tracking_courier, 'Delhivery');
  });
});
