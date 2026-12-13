import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveFrontendOrigins } from '../src/app.js';
import { validateJwtSecret } from '../src/config/security.js';
import { startTestServer, request, createMemoryDb } from './helpers.js';

test('development CORS keeps local origins while production requires exact HTTPS origins', () => {
  assert.deepEqual(resolveFrontendOrigins({ frontendOrigins: undefined, nodeEnv: 'development' }), [
    'http://localhost:5173', 'http://localhost:4173',
  ]);
  assert.deepEqual(resolveFrontendOrigins({
    frontendOrigins: 'https://krishi.example,https://preview-123.vercel.app',
    nodeEnv: 'production',
  }), ['https://krishi.example', 'https://preview-123.vercel.app']);
  assert.throws(() => resolveFrontendOrigins({ frontendOrigins: undefined, nodeEnv: 'production' }), /FRONTEND_ORIGIN/);
  assert.throws(() => resolveFrontendOrigins({ frontendOrigins: '*', nodeEnv: 'production' }), /exact HTTP\(S\) origins/);
  assert.throws(() => resolveFrontendOrigins({ frontendOrigins: 'http://krishi.example', nodeEnv: 'production' }), /must use HTTPS/);
  assert.throws(() => resolveFrontendOrigins({ frontendOrigins: 'https://krishi.example/path', nodeEnv: 'production' }), /exact HTTP\(S\) origins/);
});

test('JWT validation rejects missing and placeholder values and requires a strong production secret', () => {
  for (const secret of [undefined, '', 'replace-with-a-long-random-secret', 'your-secret', 'change-me', 'secret']) {
    assert.throws(() => validateJwtSecret(secret, 'development'));
  }
  assert.throws(() => validateJwtSecret('short-production-secret', 'production'), /at least 32 bytes/);
  assert.throws(() => validateJwtSecret('a'.repeat(48), 'production'), /varied characters/);
  assert.equal(validateJwtSecret('a9b7c5d3e1f8g6h4j2k0m9n7p5q3r1s8', 'production'), true);
  assert.equal(validateJwtSecret('local-dev-randomish-value', 'development'), true);
});

test('database readiness is separate from liveness and returns no internal error details', async t => {
  const memory = createMemoryDb();
  const failingCheck = async () => { throw new Error('connection string and password must not leak'); };
  const server = await startTestServer({ query: memory.query, readinessCheck: failingCheck });
  t.after(server.close);

  const live = await request(server.baseUrl, '/health');
  assert.equal(live.status, 200);
  assert.equal(live.data.status, 'ok');

  const ready = await request(server.baseUrl, '/ready');
  assert.equal(ready.status, 503);
  assert.deepEqual(ready.data, {
    status: 'not_ready', service: 'krishi-mitra-api', dependency: 'database',
  });
  assert.equal(JSON.stringify(ready.data).includes('password'), false);
});

test('production CORS echoes only an explicitly listed Vercel origin', async t => {
  const memory = createMemoryDb();
  const server = await startTestServer({
    query: memory.query,
    frontendOrigins: ['https://krishi-mitra.vercel.app'],
    nodeEnv: 'production',
  });
  t.after(server.close);

  const allowed = await request(server.baseUrl, '/health', { headers: { origin: 'https://krishi-mitra.vercel.app' } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://krishi-mitra.vercel.app');
  const rejected = await request(server.baseUrl, '/health', { headers: { origin: 'https://other.vercel.app' } });
  assert.equal(rejected.headers.get('access-control-allow-origin'), null);
});

test('login and registration have independent JSON 429 limits', async t => {
  const memory = createMemoryDb();
  const server = await startTestServer({
    query: memory.query,
    loginRateLimit: 1,
    registerRateLimit: 1,
  });
  t.after(server.close);

  const loginBody = { email: 'farmer@example.test', password: 'some-password' };
  assert.equal((await request(server.baseUrl, '/api/auth/login', { method: 'POST', body: loginBody })).status, 401);
  const loginLimited = await request(server.baseUrl, '/api/auth/login', { method: 'POST', body: loginBody });
  assert.equal(loginLimited.status, 429);
  assert.match(loginLimited.data.error, /authentication attempts/i);
  assert.match(loginLimited.headers.get('ratelimit-limit'), /1/);

  const registrationLimitedBody = {};
  const invalidRegistration = await request(server.baseUrl, '/api/auth/register', { method: 'POST', body: registrationLimitedBody });
  assert.equal(invalidRegistration.status, 400);
  const registrationLimited = await request(server.baseUrl, '/api/auth/register', { method: 'POST', body: registrationLimitedBody });
  assert.equal(registrationLimited.status, 429);
  assert.match(registrationLimited.data.error, /authentication attempts/i);
});

