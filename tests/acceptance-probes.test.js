const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/server');
const pool = require('../src/db/pool');

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const { port } = server.address();
      baseUrl = `http://localhost:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

test('Widget Management & Multi-Tenant Isolation (Section 6)', async () => {
  // 1. Unauthenticated request rejected (401)
  const unauthRes = await fetch(`${baseUrl}/api/widgets`);
  assert.equal(unauthRes.status, 401);

  // 2. Login as Tenant A & Tenant B
  const loginA = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'owner@acme.dev', password: 'Password123!' }),
  }).then((r) => r.json());

  const loginB = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'other@beta.dev', password: 'Password123!' }),
  }).then((r) => r.json());

  assert.ok(loginA.token && loginB.token);

  // 3. Tenant B cannot read Tenant A's seeded widget
  const crossRead = await fetch(`${baseUrl}/api/widgets/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa`, {
    headers: { Authorization: `Bearer ${loginB.token}` },
  });
  assert.equal(crossRead.status, 404);

  // 4. Tenant A can read own widget and receives embedSnippet
  const ownRead = await fetch(`${baseUrl}/api/widgets/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa`, {
    headers: { Authorization: `Bearer ${loginA.token}` },
  });
  assert.equal(ownRead.status, 200);
  const widget = await ownRead.json();
  assert.match(widget.embedSnippet, /widget\.v1\.js/);
  console.log('[PASS] Multi-tenant isolation & embed snippet:', widget.embedSnippet);
});

test('Widget Delivery & HTTP Cache Headers (Section 6)', async () => {
  const bundleRes = await fetch(`${baseUrl}/widget.v1.js`);
  assert.equal(bundleRes.status, 200);
  assert.match(bundleRes.headers.get('cache-control'), /max-age=31536000/);

  const configRes = await fetch(`${baseUrl}/api/public/widgets/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/config`);
  assert.equal(configRes.status, 200);
  assert.match(configRes.headers.get('cache-control'), /max-age=60/);
  console.log('[PASS] Cache headers verified:', {
    bundleCache: bundleRes.headers.get('cache-control'),
    configCache: configRes.headers.get('cache-control'),
  });
});

test('PROBE 1 — Cross-Origin Preflight, Valid Submission & Dashboard Visibility', async () => {
  const preflight = await fetch(`${baseUrl}/api/public/submissions`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://localhost:5500',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'Content-Type',
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');

  const submitRes = await fetch(`${baseUrl}/api/public/submissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5500' },
    body: JSON.stringify({
      widgetId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      data: { name: 'Grace Hopper', email: 'grace@compiler.org' },
      _hp_website: '',
    }),
  });
  assert.equal(submitRes.status, 201);
  const submitted = await submitRes.json();

  const loginA = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'owner@acme.dev', password: 'Password123!' }),
  }).then((r) => r.json());

  const statsRes = await fetch(`${baseUrl}/api/dashboard/stats`, {
    headers: { Authorization: `Bearer ${loginA.token}` },
  });
  assert.equal(statsRes.status, 200);
  const stats = await statsRes.json();
  assert.ok(stats.totalSubmissions >= 1);
  console.log('[PASS] PROBE 1:', { submissionId: submitted.submissionId, totalSubmissions: stats.totalSubmissions });
});

test('PROBE 2 — Malformed & Oversized Payload Rejection (4xx, Never 500)', async () => {
  // Invalid email -> 400
  const badEmail = await fetch(`${baseUrl}/api/public/submissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      widgetId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      data: { name: 'Bad Input', email: 'not-an-email' },
    }),
  });
  assert.equal(badEmail.status, 400);

  // Oversized (>10KB) -> 413
  const hugeString = 'x'.repeat(12000);
  const oversized = await fetch(`${baseUrl}/api/public/submissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      widgetId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      data: { name: hugeString, email: 'ok@test.com' },
    }),
  });
  assert.equal(oversized.status, 413);
  console.log('[PASS] PROBE 2:', { badEmailStatus: badEmail.status, oversizedStatus: oversized.status });
});

test('PROBE 4 — Geo-Enrichment Fallback Chain (A Down -> B Works; Both Down -> Degrades)', async () => {
  // Disable Provider A -> must fall back to Provider B ('ipapi')
  process.env.GEO_PROVIDER_A_MODE = 'down';
  process.env.GEO_PROVIDER_B_MODE = 'mock';
  const fallbackRes = await fetch(`${baseUrl}/api/public/submissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      widgetId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      data: { name: 'Fallback User', email: 'fb@test.com' },
    }),
  }).then((r) => r.json());
  assert.equal(fallbackRes.geoProvider, 'ipapi');

  // Disable both Provider A and Provider B -> must still succeed with 'none'
  process.env.GEO_PROVIDER_A_MODE = 'down';
  process.env.GEO_PROVIDER_B_MODE = 'down';
  const degradedRes = await fetch(`${baseUrl}/api/public/submissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      widgetId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      data: { name: 'Offline Geo User', email: 'none@test.com' },
    }),
  }).then((r) => r.json());
  assert.equal(degradedRes.geoProvider, 'none');

  // Restore defaults
  process.env.GEO_PROVIDER_A_MODE = 'live';
  process.env.GEO_PROVIDER_B_MODE = 'live';
  console.log('[PASS] PROBE 4:', { fallbackProvider: fallbackRes.geoProvider, bothDownProvider: degradedRes.geoProvider });
});

test('PROBE 5 — Failing Side Effect Does Not Block Submission', async () => {
  process.env.SIDE_EFFECT_MODE = 'fail';
  const res = await fetch(`${baseUrl}/api/public/submissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      widgetId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      data: { name: 'Resilient Lead', email: 'resilient@test.com' },
    }),
  });
  process.env.SIDE_EFFECT_MODE = 'live';
  assert.equal(res.status, 201);
  console.log('[PASS] PROBE 5: Submission returned 201 despite simulated SMTP/webhook failure.');
});

test('PROBE 6 — Honeypot Field Blocks Automated Bot Spam', async () => {
  const spamRes = await fetch(`${baseUrl}/api/public/submissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      widgetId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      data: { name: 'Spam Bot', email: 'bot@spam.xyz' },
      _hp_website: 'http://buy-cheap-links.spam',
    }),
  });
  assert.equal(spamRes.status, 422);
  console.log('[PASS] PROBE 6: Bot rejected with status', spamRes.status);
});

test('PROBE 3 — Rate Limiting Burst Returns 429 and Keeps Serving Other Widgets', async () => {
  const burstWidgetId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  let saw429 = false;

  for (let i = 0; i < 18; i++) {
    const r = await fetch(`${baseUrl}/api/public/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        widgetId: burstWidgetId,
        data: { email: `flood${i}@test.com` },
      }),
    });
    if (r.status === 429) saw429 = true;
  }
  assert.equal(saw429, true);

  // Legitimate request to seeded widget right after still succeeds
  const legit = await fetch(`${baseUrl}/api/public/submissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      widgetId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      data: { name: 'Normal User', email: 'normal@legit.com' },
    }),
  });
  assert.equal(legit.status, 201);
  console.log('[PASS] PROBE 3: Burst triggered 429 while legitimate traffic returned 201.');
});