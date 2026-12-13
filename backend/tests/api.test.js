import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { startTestServer, request, createMemoryDb } from './helpers.js';

process.env.JWT_SECRET = 'test-only-secret-with-enough-entropy';
process.env.JWT_EXPIRES_IN = '1h';
process.env.ML_SERVICE_URL = 'http://localhost:8000';

const password = 'Correct Horse Battery 42!';
const modelInput = { N: 80, P: 40, K: 40, temperature: 25, humidity: 70, ph: 6.5, rainfall: 100 };
const modelOutput = {
  recommended_crop: 'maize', confidence: 0.82,
  alternatives: [{ crop: 'maize', score: 0.82 }, { crop: 'rice', score: 0.11 }, { crop: 'chickpea', score: 0.04 }],
  explanation: { summary: 'Test model response', used_features: ['N', 'P', 'K', 'temperature', 'humidity', 'ph', 'rainfall'] },
};

function tokenFor(user, secret = process.env.JWT_SECRET, options = { expiresIn: '1h' }) {
  return jwt.sign({ id: user.id, role: user.role }, secret, options);
}

function transactionFor(query, state, stats = { begin: 0, commit: 0, rollback: 0 }) {
  const transaction = async work => {
    stats.begin += 1;
    const before = {
      users: structuredClone(state.users), profiles: structuredClone(state.profiles),
      recommendations: structuredClone(state.recommendations), alternatives: structuredClone(state.alternatives),
    };
    try {
      const value = await work(query);
      stats.commit += 1;
      return value;
    } catch (error) {
      state.users = before.users;
      state.profiles = before.profiles;
      state.recommendations = before.recommendations;
      state.alternatives = before.alternatives;
      stats.rollback += 1;
      throw error;
    }
  };
  return { transaction, stats };
}

async function seedUser(memory, role = 'farmer', email = `${role}@example.test`) {
  const passwordHash = await bcrypt.hash(password, 4);
  const user = { id: randomUUID(), name: role, email, password_hash: passwordHash, role, preferred_language: 'en', is_active: true, created_at: new Date().toISOString() };
  memory.state.users.push(user);
  if (role === 'farmer') memory.state.profiles.set(user.id, { id: `profile-${user.id}`, user_id: user.id });
  return user;
}

test('public registration creates only a farmer and commits user/profile atomically', async t => {
  const memory = createMemoryDb();
  const { transaction, stats } = transactionFor(memory.query, memory.state);
  const server = await startTestServer({ query: memory.query, withTransaction: transaction });
  t.after(server.close);

  const response = await request(server.baseUrl, '/api/auth/register', {
    method: 'POST', body: { name: 'A Farmer', email: ' FARMER@example.test ', password },
  });
  assert.equal(response.status, 201);
  assert.equal(response.data.user.role, 'farmer');
  assert.equal(response.data.user.email, 'farmer@example.test');
  assert.equal(memory.state.users[0].password_hash === password, false);
  assert.ok(await bcrypt.compare(password, memory.state.users[0].password_hash));
  const decoded = jwt.verify(response.data.token, process.env.JWT_SECRET);
  assert.equal(decoded.id, response.data.user.id);
  assert.equal(decoded.role, 'farmer');
  assert.ok(decoded.exp > Math.floor(Date.now() / 1000));
  assert.equal(memory.state.profiles.has(response.data.user.id), true);
  assert.deepEqual(stats, { begin: 1, commit: 1, rollback: 0 });
});

test('public registration rejects expert/admin roles and malformed registration', async t => {
  const memory = createMemoryDb();
  const server = await startTestServer({ query: memory.query, withTransaction: transactionFor(memory.query, memory.state).transaction });
  t.after(server.close);
  for (const role of ['expert', 'admin']) {
    const response = await request(server.baseUrl, '/api/auth/register', { method: 'POST', body: { name: 'Privileged', email: `${role}@example.test`, password, role } });
    assert.equal(response.status, 400);
  }
  const invalid = await request(server.baseUrl, '/api/auth/register', { method: 'POST', body: { name: 'x', email: 'not-an-email', password: 'short' } });
  assert.equal(invalid.status, 400);
  assert.equal(memory.state.users.length, 0);
});

test('duplicate registration returns conflict and login handles valid/invalid credentials', async t => {
  const memory = createMemoryDb();
  const server = await startTestServer({ query: memory.query, withTransaction: transactionFor(memory.query, memory.state).transaction });
  t.after(server.close);
  const payload = { name: 'Farmer One', email: 'farmer@example.test', password };
  assert.equal((await request(server.baseUrl, '/api/auth/register', { method: 'POST', body: payload })).status, 201);
  assert.equal((await request(server.baseUrl, '/api/auth/register', { method: 'POST', body: payload })).status, 409);
  const login = await request(server.baseUrl, '/api/auth/login', { method: 'POST', body: { email: payload.email, password } });
  assert.equal(login.status, 200);
  assert.ok(login.data.token);
  assert.equal(Object.hasOwn(login.data.user, 'password_hash'), false);
  assert.equal((await request(server.baseUrl, '/api/auth/login', { method: 'POST', body: { email: payload.email, password: 'Wrong password 123!' } })).status, 401);
  assert.equal((await request(server.baseUrl, '/api/auth/login', { method: 'POST', body: { email: 'missing@example.test', password } })).status, 401);
});

test('JWT authentication rejects missing, malformed, expired, and unknown-account tokens', async t => {
  const memory = createMemoryDb();
  const user = await seedUser(memory);
  const server = await startTestServer({ query: memory.query });
  t.after(server.close);
  assert.equal((await request(server.baseUrl, '/api/auth/me')).status, 401);
  assert.equal((await request(server.baseUrl, '/api/auth/me', { token: 'not-a-jwt' })).status, 401);
  const expired = tokenFor(user, process.env.JWT_SECRET, { expiresIn: -1 });
  assert.equal((await request(server.baseUrl, '/api/auth/me', { token: expired })).status, 401);
  const wrongKey = tokenFor(user, 'another-test-secret-with-enough-length');
  assert.equal((await request(server.baseUrl, '/api/auth/me', { token: wrongKey })).status, 401);
  const current = await request(server.baseUrl, '/api/auth/me', { token: tokenFor(user) });
  assert.equal(current.status, 200);
  assert.equal(current.data.user.id, user.id);
  memory.state.users.splice(0);
  assert.equal((await request(server.baseUrl, '/api/auth/me', { token: tokenFor(user) })).status, 401);
});

test('farmer profile and soil routes require auth, validate values, and isolate records by farmer', async t => {
  const memory = createMemoryDb();
  const farmerA = await seedUser(memory, 'farmer', 'a@example.test');
  const farmerB = await seedUser(memory, 'farmer', 'b@example.test');
  const server = await startTestServer({ query: memory.query });
  t.after(server.close);
  assert.equal((await request(server.baseUrl, '/api/farmers/profile')).status, 401);
  assert.equal((await request(server.baseUrl, '/api/farmers/soil-records', { method: 'POST', body: { N: 1, P: 1, K: 1, ph: 6 } })).status, 401);

  const tokenA = tokenFor(farmerA), tokenB = tokenFor(farmerB);
  const profile = await request(server.baseUrl, '/api/farmers/profile', { method: 'PUT', token: tokenA, body: { state: 'Telangana', district: 'Nalgonda', village: 'Village A', land_area: 2.5, soil_type: 'Red', irrigation_type: 'Rainfed' } });
  assert.equal(profile.status, 200);
  assert.equal(profile.data.profile.district, 'Nalgonda');
  assert.equal((await request(server.baseUrl, '/api/farmers/profile', { token: tokenB })).data.profile.district, undefined);

  assert.equal((await request(server.baseUrl, '/api/farmers/soil-records', { method: 'POST', token: tokenA, body: { N: 301, P: 1, K: 1, ph: 6 } })).status, 400);
  assert.equal((await request(server.baseUrl, '/api/farmers/soil-records', { method: 'POST', token: tokenA, body: { N: 1, P: 1 } })).status, 400);
  const created = await request(server.baseUrl, '/api/farmers/soil-records', { method: 'POST', token: tokenA, body: { N: 80, P: 30, K: 40, ph: 6.4 } });
  assert.equal(created.status, 201);
  assert.equal(created.data.record.farmer_id, farmerA.id);
  assert.equal((await request(server.baseUrl, '/api/farmers/soil-records', { token: tokenA })).data.records.length, 1);
  assert.equal((await request(server.baseUrl, '/api/farmers/soil-records', { token: tokenB })).data.records.length, 0);
});

test('recommendation flow validates ML contract, stores result and alternatives transactionally, and scopes history', async t => {
  const memory = createMemoryDb();
  const farmerA = await seedUser(memory, 'farmer', 'a@example.test');
  const farmerB = await seedUser(memory, 'farmer', 'b@example.test');
  const { transaction, stats } = transactionFor(memory.query, memory.state);
  let forwarded;
  const server = await startTestServer({
    query: memory.query,
    withTransaction: transaction,
    fetch: async (url, options) => {
      assert.equal(url, 'http://localhost:8000/predict');
      forwarded = JSON.parse(options.body);
      return new Response(JSON.stringify(modelOutput), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  t.after(server.close);

  const invalid = await request(server.baseUrl, '/api/recommendations/predict', { method: 'POST', token: tokenFor(farmerA), body: { ...modelInput, ph: 15 } });
  assert.equal(invalid.status, 400);
  assert.equal(forwarded, undefined);
  const predicted = await request(server.baseUrl, '/api/recommendations/predict', { method: 'POST', token: tokenFor(farmerA), body: { ...modelInput, season: 'Kharif', district: 'Nalgonda' } });
  assert.equal(predicted.status, 201);
  assert.deepEqual(forwarded, { ...modelInput, season: 'Kharif', district: 'Nalgonda' });
  assert.equal(predicted.data.recommendation.recommended_crop, 'maize');
  assert.equal(memory.state.recommendations.length, 1);
  assert.equal(memory.state.alternatives.length, 3);
  assert.deepEqual(stats, { begin: 1, commit: 1, rollback: 0 });
  assert.ok(memory.state.calls.some(call => call.statement.includes('VALUES($1,$2,$3,$4)')));
  const ownHistory = await request(server.baseUrl, '/api/recommendations/history', { token: tokenFor(farmerA) });
  assert.equal(ownHistory.data.recommendations.length, 1);
  assert.equal(ownHistory.data.recommendations[0].alternatives.length, 3);
  assert.equal((await request(server.baseUrl, '/api/recommendations/history', { token: tokenFor(farmerB) })).data.recommendations.length, 0);
  assert.equal((await request(server.baseUrl, `/api/recommendations/${predicted.data.recommendation.id}`, { token: tokenFor(farmerB) })).status, 404);
  assert.equal((await request(server.baseUrl, `/api/recommendations/${predicted.data.recommendation.id}`, { token: tokenFor(farmerA) })).status, 200);
});

test('prediction service failures never create fabricated or partial recommendations', async t => {
  const memory = createMemoryDb();
  const farmer = await seedUser(memory);
  const transactions = transactionFor(memory.query, memory.state);
  const cases = [
    { fetch: async () => { throw new DOMException('timeout', 'TimeoutError'); }, expected: 504 },
    { fetch: async () => { throw new TypeError('network failure'); }, expected: 503 },
    { fetch: async () => new Response('{}', { status: 503 }), expected: 503 },
    { fetch: async () => new Response('{invalid', { status: 200 }), expected: 502 },
    { fetch: async () => new Response(JSON.stringify({ ...modelOutput, alternatives: [] }), { status: 200 }), expected: 502 },
  ];
  for (const scenario of cases) {
    const server = await startTestServer({ query: memory.query, withTransaction: transactions.transaction, fetch: scenario.fetch });
    const response = await request(server.baseUrl, '/api/recommendations/predict', { method: 'POST', token: tokenFor(farmer), body: modelInput });
    await server.close();
    assert.equal(response.status, scenario.expected);
  }
  assert.equal(memory.state.recommendations.length, 0);
  assert.equal(memory.state.alternatives.length, 0);
  assert.equal(transactions.stats.begin, 0);
});

test('failed alternative persistence rolls back the recommendation and hides database details', async t => {
  const memory = createMemoryDb();
  const farmer = await seedUser(memory);
  const stats = { begin: 0, commit: 0, rollback: 0 };
  const query = async (sql, params) => {
    if (sql.includes('INSERT INTO recommendation_alternatives')) throw new Error('db secret detail');
    return memory.query(sql, params);
  };
  const transaction = transactionFor(query, memory.state, stats).transaction;
  const server = await startTestServer({
    query, withTransaction: transaction,
    fetch: async () => new Response(JSON.stringify(modelOutput), { status: 200 }),
  });
  t.after(server.close);
  const response = await request(server.baseUrl, '/api/recommendations/predict', { method: 'POST', token: tokenFor(farmer), body: modelInput });
  assert.equal(response.status, 500);
  assert.equal(response.data.error, 'Service temporarily unavailable');
  assert.equal(response.data.error.includes('db secret'), false);
  assert.equal(memory.state.recommendations.length, 0);
  assert.deepEqual(stats, { begin: 1, commit: 0, rollback: 1 });
});

test('weather endpoints validate coordinates and distinguish current/forecast provider calls', async t => {
  const memory = createMemoryDb();
  const calls = [];
  const server = await startTestServer({
    query: memory.query,
    weather: async (kind, coordinates) => { calls.push({ kind, coordinates }); return { available: true, cacheStatus: 'live', data: { kind } }; },
  });
  t.after(server.close);
  assert.equal((await request(server.baseUrl, '/api/weather/current')).status, 400);
  assert.equal((await request(server.baseUrl, '/api/weather/current?lat=&lon=0')).status, 400);
  assert.equal((await request(server.baseUrl, '/api/weather/current?lat=91&lon=0')).status, 400);
  assert.equal((await request(server.baseUrl, '/api/weather/current?lat=17.4&lon=78.5')).data.data.kind, 'current');
  assert.equal((await request(server.baseUrl, '/api/weather/forecast?lat=17.4&lon=78.5')).data.data.kind, 'forecast');
  assert.deepEqual(calls[1], { kind: 'forecast', coordinates: { lat: 17.4, lon: 78.5 } });
});

test('weather provider caches successful data and serves stale data after provider failure', async () => {
  const { weather } = await import('../src/services/weather.js');
  const cacheStore = new Map();
  const live = await weather('current', { lat: 1, lon: 2 }, {
    cacheStore, now: () => 1000, apiKey: 'test-key',
    fetchImpl: async url => {
      assert.equal(new URL(url).pathname.endsWith('/weather'), true);
      return new Response(JSON.stringify({ weather: [{}], main: { temp: 20 } }), { status: 200 });
    },
  });
  assert.equal(live.cacheStatus, 'live');
  const fresh = await weather('current', { lat: 1, lon: 2 }, { cacheStore, now: () => 2000, apiKey: '' });
  assert.equal(fresh.cacheStatus, 'cached');
  const stale = await weather('current', { lat: 1, lon: 2 }, { cacheStore, now: () => 700000, apiKey: '', fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(stale.cacheStatus, 'stale');
  assert.equal(stale.stale, true);
});

test('weather provider identifies rejected credentials without exposing provider response details', async () => {
  const { weather } = await import('../src/services/weather.js');
  const result = await weather('current', { lat: 17.385, lon: 78.4867 }, {
    cacheStore: new Map(), now: () => 1000, apiKey: 'invalid-test-value',
    fetchImpl: async () => new Response(JSON.stringify({ message: 'Invalid API key: invalid-test-value' }), { status: 401 }),
  });
  assert.deepEqual(
    { available: result.available, cacheStatus: result.cacheStatus, reason: result.reason },
    { available: false, cacheStatus: 'unavailable', reason: 'OpenWeatherMap rejected the API key (HTTP 401)' },
  );
  assert.equal(JSON.stringify(result).includes('invalid-test-value'), false);
});

test('weather provider treats whitespace-only environment credentials as unconfigured', async () => {
  const { weather } = await import('../src/services/weather.js');
  let called = false;
  const result = await weather('forecast', { lat: 17.385, lon: 78.4867 }, {
    cacheStore: new Map(), apiKey: '   ', fetchImpl: async () => { called = true; throw new Error('should not request'); },
  });
  assert.equal(result.reason, 'Weather provider is not configured');
  assert.equal(called, false);
});

test('weather provider reports timeouts and serves any cached reading as stale', async () => {
  const { weather } = await import('../src/services/weather.js');
  const fetchImpl = async () => { const error = new Error('request aborted'); error.name = 'TimeoutError'; throw error; };
  const unavailable = await weather('forecast', { lat: 17.385, lon: 78.4867 }, {
    cacheStore: new Map(), apiKey: 'test-key', fetchImpl,
  });
  assert.equal(unavailable.reason, 'Weather service timed out');

  const cacheStore = new Map([['forecast:17.385:78.4867', {
    time: 0,
    data: { available: true, data: { list: [] }, updatedAt: new Date(0).toISOString(), cacheStatus: 'live' },
  }]]);
  const stale = await weather('forecast', { lat: 17.385, lon: 78.4867 }, {
    cacheStore, now: () => 700000, apiKey: 'test-key', fetchImpl,
  });
  assert.equal(stale.available, true);
  assert.equal(stale.cacheStatus, 'stale');
  assert.equal(stale.stale, true);
});

test('market endpoint validates and forwards crop/state/district filters', async t => {
  const memory = createMemoryDb();
  let received;
  const server = await startTestServer({ query: memory.query, prices: async filters => { received = filters; return { available: false, cacheStatus: 'unavailable', records: [] }; } });
  t.after(server.close);
  assert.equal((await request(server.baseUrl, '/api/market-prices?district[]=bad')).status, 400);
  assert.equal((await request(server.baseUrl, '/api/market-prices?crop=rice&state=Telangana&district=Nalgonda')).status, 200);
  assert.deepEqual(received, { crop: 'rice', state: 'Telangana', district: 'Nalgonda' });
  await request(server.baseUrl, '/api/market-prices/maize?state=Karnataka');
  assert.deepEqual(received, { crop: 'maize', state: 'Karnataka' });
});

test('market provider normalizes actual Agmarknet fields, caches records, and marks stale data', async () => {
  const { prices } = await import('../src/services/market.js');
  const cacheStore = new Map();
  const latestDateCache = new Map();
  const requestUrls = [];
  const filters = { crop: 'Rice', state: 'Telangana', district: 'Nalgonda' };
  const live = await prices(filters, {
    cacheStore, latestDateCache, now: () => 1000, apiKey: 'test-key', baseUrl: 'https://data.gov.in/resource', resourceId: 'resource-id',
    fetchImpl: async url => {
      requestUrls.push(new URL(url));
      if (requestUrls.length === 1) return new Response(JSON.stringify({ updated_date: '2026-12-01T12:00:00Z', records: [] }), { status: 200 });
      return new Response(JSON.stringify({ records: [{ Commodity: 'Rice', State: 'Telangana', District: 'Nalgonda', Market: 'Miryalaguda', Arrival_Date: '01/12/2026', Min_Price: '2300', Max_Price: '2500', Modal_Price: '2400' }] }), { status: 200 });
    },
  });
  const requestUrl = requestUrls[1];
  assert.equal(requestUrl.searchParams.get('filters[Commodity]'), 'Rice');
  assert.equal(requestUrl.searchParams.get('filters[State]'), 'Telangana');
  assert.equal(requestUrl.searchParams.get('filters[District]'), 'Nalgonda');
  assert.equal(requestUrl.searchParams.get('filters[Arrival_Date]'), '2026-12-01');
  assert.equal(live.records[0].market, 'Miryalaguda');
  assert.equal(live.records[0].modal_price, 2400);
  assert.equal(live.records[0].arrival_date, '01/12/2026');
  const cached = await prices(filters, { cacheStore, latestDateCache, now: () => 2000, apiKey: '', resourceId: 'resource-id' });
  assert.equal(cached.cacheStatus, 'cached');
  const stale = await prices(filters, { cacheStore, latestDateCache, now: () => 2000000, apiKey: '', resourceId: 'resource-id', fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(stale.cacheStatus, 'stale');
  assert.equal(stale.stale, true);
});

test('guides are public; expert and admin endpoints enforce roles and admin crop management validates data', async t => {
  const memory = createMemoryDb();
  const farmer = await seedUser(memory, 'farmer', 'farmer@example.test');
  const expert = await seedUser(memory, 'expert');
  const admin = await seedUser(memory, 'admin');
  const guideId = '00000000-0000-4000-8000-000000000002';
  memory.state.guides.push({ id: guideId, title: 'Soil test', language: 'en', content: 'Use a lab soil test.' });
  const server = await startTestServer({ query: memory.query });
  t.after(server.close);
  assert.equal((await request(server.baseUrl, '/api/guides?language=en')).data.guides.length, 1);
  assert.equal((await request(server.baseUrl, '/api/guides/missing')).status, 400);
  assert.equal((await request(server.baseUrl, '/api/guides/00000000-0000-4000-8000-000000000001')).status, 404);
  assert.equal((await request(server.baseUrl, `/api/guides/${guideId}`)).data.guide.title, 'Soil test');
  assert.equal((await request(server.baseUrl, '/api/expert/reviews', { token: tokenFor(farmer) })).status, 403);
  assert.equal((await request(server.baseUrl, '/api/admin/dashboard', { token: tokenFor(expert) })).status, 403);
  assert.equal((await request(server.baseUrl, '/api/expert/reviews', { token: tokenFor(expert) })).status, 200);
  assert.equal((await request(server.baseUrl, '/api/admin/dashboard', { token: tokenFor(admin) })).status, 200);
  assert.equal((await request(server.baseUrl, '/api/admin/users', { token: tokenFor(admin) })).data.users.every(user => !Object.hasOwn(user, 'password_hash')), true);
  assert.equal((await request(server.baseUrl, '/api/admin/crops', { method: 'POST', token: tokenFor(admin), body: { crop_name: 'rice', growth_duration_days: -10 } })).status, 400);
  const created = await request(server.baseUrl, '/api/admin/crops', { method: 'POST', token: tokenFor(admin), body: { crop_name: 'Sorghum', season: 'Kharif', growth_duration_days: 95 } });
  assert.equal(created.status, 201);
  assert.equal((await request(server.baseUrl, `/api/admin/crops/${created.data.crop.id}`, { method: 'PUT', token: tokenFor(admin), body: { season: 'Rabi' } })).data.crop.season, 'Rabi');
  assert.equal((await request(server.baseUrl, `/api/admin/crops/${created.data.crop.id}`, { method: 'DELETE', token: tokenFor(admin) })).status, 204);
});

test('expert review submission validates UUID/comments and farmer cannot submit one', async t => {
  const memory = createMemoryDb();
  const farmer = await seedUser(memory, 'farmer');
  const expert = await seedUser(memory, 'expert');
  const server = await startTestServer({ query: memory.query });
  t.after(server.close);
  assert.equal((await request(server.baseUrl, '/api/expert/reviews', { method: 'POST', token: tokenFor(farmer), body: { recommendationId: 'bad', comments: 'ok' } })).status, 403);
  assert.equal((await request(server.baseUrl, '/api/expert/reviews', { method: 'POST', token: tokenFor(expert), body: { recommendationId: 'bad', comments: 'Short' } })).status, 400);
});

test('database errors return a safe response and allowed CORS origins are exact', async t => {
  const memory = createMemoryDb();
  const user = await seedUser(memory);
  const brokenQuery = async () => { throw new Error('postgres password must not leak'); };
  const server = await startTestServer({ query: brokenQuery });
  t.after(server.close);
  const response = await request(server.baseUrl, '/api/farmers/profile', { token: tokenFor(user), headers: { origin: 'http://evil.test' } });
  assert.equal(response.status, 500);
  assert.equal(JSON.stringify(response.data).includes('postgres password'), false);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
  const allowed = await request(server.baseUrl, '/health', { headers: { origin: 'http://client.test' } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://client.test');
  assert.equal(allowed.headers.get('x-powered-by'), null);
  assert.equal(allowed.headers.get('x-content-type-options'), 'nosniff');
});

test('CORS preflight allows configured local frontends and explicit cache/auth headers only', async t => {
  const server = await startTestServer({
    frontendOrigins: ['http://localhost:5173', 'http://localhost:4173'],
  });
  t.after(server.close);
  for (const origin of ['http://localhost:5173', 'http://localhost:4173']) {
    const response = await request(server.baseUrl, '/api/auth/register', {
      method: 'OPTIONS',
      headers: {
        origin,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'cache-control,content-type,pragma',
      },
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), origin);
    assert.equal(response.headers.get('access-control-allow-credentials'), null);
    const allowedHeaders = response.headers.get('access-control-allow-headers').toLowerCase();
    for (const header of ['cache-control', 'content-type', 'pragma']) assert.ok(allowedHeaders.includes(header));
    assert.equal(response.headers.get('access-control-allow-methods').includes('POST'), true);
  }
  const rejected = await request(server.baseUrl, '/api/auth/register', {
    method: 'OPTIONS',
    headers: {
      origin: 'http://attacker.test',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'cache-control,content-type,pragma',
    },
  });
  assert.equal(rejected.headers.get('access-control-allow-origin'), null);
});

test('health, not-found, and API rate-limit responses are configured', async t => {
  const memory = createMemoryDb();
  const server = await startTestServer({ query: memory.query, rateLimitLimit: 1 });
  t.after(server.close);
  const health = await request(server.baseUrl, '/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.service, 'krishi-mitra-api');
  assert.equal((await request(server.baseUrl, '/route-that-does-not-exist')).status, 404);
  assert.equal((await request(server.baseUrl, '/api/guides')).status, 200);
  assert.equal((await request(server.baseUrl, '/api/guides')).status, 429);
});

test('admin endpoints deny farmers and experts based on the current database role', async t => {
  const memory = createMemoryDb();
  const farmer = await seedUser(memory, 'farmer');
  const expert = await seedUser(memory, 'expert');
  const admin = await seedUser(memory, 'admin');
  const { transaction } = transactionFor(memory.query, memory.state);
  const server = await startTestServer({ query: memory.query, withTransaction: transaction, environment: {} });
  t.after(server.close);
  const paths = ['/api/admin/dashboard', '/api/admin/users', '/api/admin/guides', '/api/admin/system-status'];
  for (const token of [tokenFor(farmer), tokenFor(expert)]) {
    for (const path of paths) assert.equal((await request(server.baseUrl, path, { token })).status, 403, `${path} must reject non-admins`);
  }
  // A forged/stale role claim cannot override the database role.
  const forgedAdminToken = jwt.sign({ id: farmer.id, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
  assert.equal((await request(server.baseUrl, '/api/admin/dashboard', { token: forgedAdminToken })).status, 403);
  assert.equal((await request(server.baseUrl, '/api/admin/dashboard', { token: tokenFor(admin) })).status, 200);
});

test('admin can search, inspect and control accounts; suspension immediately invalidates sessions', async t => {
  const memory = createMemoryDb();
  const admin = await seedUser(memory, 'admin');
  const farmer = await seedUser(memory, 'farmer', 'field@example.test');
  const expert = await seedUser(memory, 'expert', 'expert@example.test');
  memory.state.profiles.set(farmer.id, { user_id: farmer.id, state: 'Telangana', district: 'Warangal', village: 'Test village', land_area: 2 });
  const { transaction } = transactionFor(memory.query, memory.state);
  const server = await startTestServer({ query: memory.query, withTransaction: transaction, environment: {} });
  t.after(server.close);
  const adminToken = tokenFor(admin);
  const filtered = await request(server.baseUrl, '/api/admin/users?q=field&role=farmer', { token: adminToken });
  assert.equal(filtered.status, 200);
  assert.deepEqual(filtered.data.users.map(user => user.id), [farmer.id]);
  assert.equal(Object.hasOwn(filtered.data.users[0], 'password_hash'), false);
  const details = await request(server.baseUrl, `/api/admin/users/${farmer.id}`, { token: adminToken });
  assert.equal(details.data.profile.district, 'Warangal');
  assert.equal(details.data.recommendations, 0);
  const changedRole = await request(server.baseUrl, `/api/admin/users/${farmer.id}`, { method: 'PATCH', token: adminToken, body: { role: 'expert' } });
  assert.equal(changedRole.status, 200);
  assert.equal(changedRole.data.user.role, 'expert');
  assert.equal(Object.hasOwn(changedRole.data.user, 'password_hash'), false);
  assert.equal((await request(server.baseUrl, `/api/admin/users/${expert.id}`, { method: 'PATCH', token: adminToken, body: { is_active: false } })).status, 200);
  assert.equal((await request(server.baseUrl, '/api/auth/me', { token: tokenFor(expert) })).status, 401);
  assert.equal((await request(server.baseUrl, `/api/admin/users/${admin.id}`, { method: 'PATCH', token: adminToken, body: { role: 'farmer' } })).status, 409);
  assert.equal((await request(server.baseUrl, `/api/admin/users/${farmer.id}`, { method: 'PATCH', token: adminToken, body: { role: 'superuser' } })).status, 400);
});

test('admin guide management preserves localized rows and rejects incomplete article structures', async t => {
  const memory = createMemoryDb();
  const farmer = await seedUser(memory, 'farmer');
  const admin = await seedUser(memory, 'admin');
  const { transaction } = transactionFor(memory.query, memory.state);
  const server = await startTestServer({ query: memory.query, withTransaction: transaction, environment: {} });
  t.after(server.close);
  const guideBody = language => {
    const headings = language === 'te'
      ? ['పరిచయం','ఇది ఎందుకు ముఖ్యం','ఆచరణలో చేయాల్సినవి','ఉదాహరణ','సాధారణ తప్పులు','జాగ్రత్తలు','గుర్తుంచుకోవాల్సినవి','మూలాలు']
      : ['परिचय','यह क्यों ज़रूरी है','काम के कदम','उदाहरण','आम गलतियाँ','सावधानियाँ','याद रखने योग्य बातें','स्रोत'];
    // A realistic long Unicode article exceeds the old 32 KiB JSON limit while
    // remaining below the guide validator's 30,000-character ceiling.
    return headings.map(title => `## ${title}\n\n${'స్థానిక వ్యవసాయ పరిస్థితులను పరిశీలించి నిపుణుల సలహా ప్రకారం నిర్ణయం తీసుకోండి. '.repeat(40)}`).join('\n\n');
  };
  const denied = await request(server.baseUrl, '/api/admin/guides', { token: tokenFor(farmer) });
  assert.equal(denied.status, 403);
  assert.equal((await request(server.baseUrl, '/api/admin/guides', { token: tokenFor(admin) })).status, 200);
  const payload = { translation_key: 'test-water-guide', title: 'నీటి నిర్వహణ', content: guideBody('te'), category: 'నీరు', language: 'te' };
  assert.equal((await request(server.baseUrl, '/api/admin/guides', { method: 'POST', token: tokenFor(admin), body: { ...payload, content: 'చిన్నది' } })).status, 400);
  const created = await request(server.baseUrl, '/api/admin/guides', { method: 'POST', token: tokenFor(admin), body: payload });
  assert.equal(created.status, 201);
  assert.equal(created.data.guide.language, 'te');
  assert.equal((await request(server.baseUrl, '/api/guides?language=te')).data.guides[0].translation_key, 'test-water-guide');
  const updated = await request(server.baseUrl, `/api/admin/guides/${created.data.guide.id}`, { method: 'PUT', token: tokenFor(admin), body: { ...payload, title: 'నీటి సంరక్షణ' } });
  assert.equal(updated.status, 200);
  assert.equal(memory.state.guides.length, 1);
});

test('admin dashboard analytics are database-backed and system status distinguishes configured integrations', async t => {
  const memory = createMemoryDb();
  const admin = await seedUser(memory, 'admin');
  await seedUser(memory, 'farmer');
  await seedUser(memory, 'expert');
  const { transaction } = transactionFor(memory.query, memory.state);
  const server = await startTestServer({
    query: memory.query, withTransaction: transaction,
    environment: { ML_SERVICE_URL: 'http://ml.internal', OPENWEATHER_API_KEY: 'configured', AGMARKET_API_KEY: '', AGMARKNET_RESOURCE_ID: '' },
    fetch: async url => {
      assert.equal(String(url), 'http://ml.internal/health');
      return new Response(JSON.stringify({ status: 'ok', model_available: true }), { status: 200 });
    },
  });
  t.after(server.close);
  const token = tokenFor(admin);
  const dashboard = await request(server.baseUrl, '/api/admin/dashboard', { token });
  assert.equal(dashboard.data.totals.farmer, 1);
  assert.equal(dashboard.data.totals.expert, 1);
  assert.equal(dashboard.data.totals.admin, 1);
  assert.equal(dashboard.data.recommendations, 0);
  const system = await request(server.baseUrl, '/api/admin/system-status', { token });
  assert.deepEqual(system.data.status, { express: 'online', database: 'online', ml: 'online', weather: 'configured', market: 'unconfigured' });
  assert.ok(system.data.checkedAt);
});
