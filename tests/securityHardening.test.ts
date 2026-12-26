import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

// Helper to invoke a Vercel-style (req, res) handler in memory
function createMockRes() {
  const headers = new Map<string, string>();
  let statusCode = 200;
  let body: unknown = undefined;
  const res = {
    setHeader(k: string, v: string) {
      headers.set(k.toLowerCase(), String(v));
      return res;
    },
    getHeader(k: string) {
      return headers.get(k.toLowerCase());
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
      return res;
    },
    end() {
      return res;
    },
  };
  return {
    res,
    get status() {
      return statusCode;
    },
    get body() {
      return body as Record<string, unknown>;
    },
    get headers() {
      return headers;
    },
  };
}

test('api/admin.js blocks wildcard CORS and enforces HS256/auth', async () => {
  const mod = await import('../api/admin.js');
  const handler = mod.default;

  // Unknown origin must not get Access-Control-Allow-Origin
  const evil = createMockRes();
  await handler(
    {
      method: 'GET',
      url: '/api/admin/auth/status',
      query: { slug: 'auth/status' },
      headers: { origin: 'https://evil.example' },
    },
    evil.res
  );
  assert.equal(evil.status, 200);
  assert.equal(evil.headers.get('access-control-allow-origin'), undefined);

  // Official origin gets echoed back
  const good = createMockRes();
  await handler(
    {
      method: 'GET',
      url: '/api/admin/auth/status',
      query: { slug: 'auth/status' },
      headers: { origin: 'https://ennvo.vercel.app' },
    },
    good.res
  );
  assert.equal(good.headers.get('access-control-allow-origin'), 'https://ennvo.vercel.app');

  // Forged alg:none JWT must be rejected with 401
  const noneHdr = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub: 'x', role: 'superadmin', exp: Math.floor(Date.now() / 1000) + 3600 })
  ).toString('base64url');
  const forged = createMockRes();
  await handler(
    {
      method: 'GET',
      url: '/api/admin/telemetry',
      query: { slug: 'telemetry' },
      headers: { authorization: `Bearer ${noneHdr}.${payload}.fake` },
    },
    forged.res
  );
  assert.equal(forged.status, 401);
});

test('api/admin.js locks out repeated invalid passcode attempts', async () => {
  const prev = process.env.ADMIN_MASTER_PASSCODE;
  process.env.ADMIN_MASTER_PASSCODE = 'super-strong-test-passcode-123';
  try {
    const mod = await import('../api/admin.js');
    const handler = mod.default;
    const ip = '203.0.113.77';

    for (let i = 1; i <= 4; i++) {
      const m = createMockRes();
      await handler(
        {
          method: 'POST',
          url: '/api/admin/auth/login',
          query: { slug: 'auth/login' },
          headers: { 'x-forwarded-for': ip },
          body: { passcode: `wrong-${i}` },
        },
        m.res
      );
      assert.equal(m.status, 401);
    }

    const fifth = createMockRes();
    await handler(
      {
        method: 'POST',
        url: '/api/admin/auth/login',
        query: { slug: 'auth/login' },
        headers: { 'x-forwarded-for': ip },
        body: { passcode: 'wrong-5' },
      },
      fifth.res
    );
    assert.equal(fifth.status, 429);
  } finally {
    if (prev === undefined) delete process.env.ADMIN_MASTER_PASSCODE;
    else process.env.ADMIN_MASTER_PASSCODE = prev;
  }
});

test('api/telemetry/track.js handles malformed JSON with 400', async () => {
  const mod = await import('../api/telemetry/track.js');
  const handler = mod.default;
  const mock = createMockRes();
  await handler({ method: 'POST', body: '{bad json', headers: {} }, mock.res);
  assert.equal(mock.status, 400);
});

test('api/push.js rejects unauthenticated POST with 401', async () => {
  const mod = await import('../api/push.js');
  const handler = mod.default;
  const mock = createMockRes();
  await handler(
    {
      method: 'POST',
      headers: {},
      body: { recipientUid: 'user123', type: 'message', convId: 'c1', title: 'Hi' },
    },
    mock.res
  );
  assert.equal(mock.status, 401);
});

test('firestore.rules enforces key ownership and counter safeguards', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.ok(rules.includes('function isValidCounterDelta(field)'));
  assert.ok(!rules.includes("!('creatorId' in resource.data)"));
  assert.ok(!rules.includes("!('authorId' in resource.data)"));
  assert.ok(rules.includes('get(/databases/$(database)/documents/calls/$(callId)).data.callerId == request.auth.uid'));
  assert.ok(rules.includes('allow update, delete: if false; // STRICT IMMUTABILITY'));
});
