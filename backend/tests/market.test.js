import test from 'node:test';
import assert from 'node:assert/strict';
import { prices } from '../src/services/market.js';

const config = {
  apiKey: 'test-secret-value',
  baseUrl: 'https://api.data.gov.in/resource',
  resourceId: '35985678-0d79-46b4-9ed6-6f13308a1d24',
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

test('builds documented data.gov.in requests and maps current Agmarknet records', async () => {
  const urls = [];
  const result = await prices({ crop: 'Rice', state: 'Telangana', district: 'Nalgonda' }, {
    ...config,
    cacheStore: new Map(), latestDateCache: new Map(), now: () => 1000,
    fetchImpl: async (url, options) => {
      urls.push({ url: new URL(url), options });
      if (urls.length === 1) return jsonResponse({ updated_date: '2026-12-11T23:31:55Z', records: [] });
      return jsonResponse({ records: [{
        Commodity: 'Rice', State: 'Telangana', District: 'Nalgonda', Market: 'Miryalaguda',
        Arrival_Date: '11/12/2026', Min_Price: '2100', Max_Price: '2500', Modal_Price: '2300',
      }] });
    },
  });

  assert.equal(urls.length, 2);
  assert.match(urls[0].url.pathname, /\/35985678-0d79-46b4-9ed6-6f13308a1d24$/);
  assert.equal(urls[0].url.searchParams.get('api-key'), config.apiKey);
  assert.equal(urls[0].url.searchParams.get('format'), 'json');
  assert.equal(urls[0].url.searchParams.get('offset'), '0');
  assert.equal(urls[0].url.searchParams.get('limit'), '1');
  assert.equal(urls[1].url.searchParams.get('filters[State]'), 'Telangana');
  assert.equal(urls[1].url.searchParams.get('filters[District]'), 'Nalgonda');
  assert.equal(urls[1].url.searchParams.get('filters[Commodity]'), 'Rice');
  assert.equal(urls[1].url.searchParams.get('filters[Arrival_Date]'), '2026-12-11');
  assert.equal(urls[1].url.searchParams.get('limit'), '100');
  assert.equal(urls[1].options.signal instanceof AbortSignal, true);
  assert.equal(result.available, true);
  assert.equal(result.cacheStatus, 'live');
  assert.equal(result.updatedAt, '2026-12-11T23:31:55.000Z');
  assert.deepEqual(result.records[0], {
    commodity: 'Rice', state: 'Telangana', district: 'Nalgonda', market: 'Miryalaguda',
    arrival_date: '11/12/2026', min_price: 2100, max_price: 2500, modal_price: 2300, unit: 'INR/quintal',
  });
});

test('uses the canonical Agmarknet key and retains the legacy key fallback', async () => {
  const previous = {
    canonical: process.env.AGMARKNET_API_KEY,
    legacy: process.env.AGMARKET_API_KEY,
    base: process.env.AGMARKNET_BASE_URL,
    resource: process.env.AGMARKNET_RESOURCE_ID,
  };
  process.env.AGMARKNET_API_KEY = 'canonical-test-key';
  process.env.AGMARKET_API_KEY = 'legacy-test-key';
  process.env.AGMARKNET_BASE_URL = config.baseUrl;
  process.env.AGMARKNET_RESOURCE_ID = config.resourceId;

  async function capturedKey() {
    const requested = [];
    await prices({}, {
      cacheStore: new Map(), latestDateCache: new Map(), now: () => 1000,
      fetchImpl: async url => {
        requested.push(new URL(url).searchParams.get('api-key'));
        return requested.length === 1
          ? jsonResponse({ updated_date: '2026-12-11T23:31:55Z', records: [] })
          : jsonResponse({ records: [] });
      },
    });
    return requested[0];
  }

  try {
    assert.equal(await capturedKey(), 'canonical-test-key');
    delete process.env.AGMARKNET_API_KEY;
    assert.equal(await capturedKey(), 'legacy-test-key');
  } finally {
    for (const [key, value] of [
      ['AGMARKNET_API_KEY', previous.canonical],
      ['AGMARKET_API_KEY', previous.legacy],
      ['AGMARKNET_BASE_URL', previous.base],
      ['AGMARKNET_RESOURCE_ID', previous.resource],
    ]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('reports a genuine empty result without substituting old or sample prices', async () => {
  let calls = 0;
  const result = await prices({ crop: 'Rice' }, {
    ...config, cacheStore: new Map(), latestDateCache: new Map(),
    fetchImpl: async () => ++calls === 1
      ? jsonResponse({ updated_date: '2026-12-11T23:31:55Z', records: [] })
      : jsonResponse({ records: [] }),
  });
  assert.equal(result.available, true);
  assert.equal(result.records.length, 0);
  assert.equal(result.cacheStatus, 'live');
});

test('maps provider authentication, rate limit, server and timeout errors safely', async t => {
  for (const [name, status, expectedReason] of [
    ['invalid credentials', 401, 'credentials'],
    ['rate limit', 429, 'rate limit'],
    ['provider failure', 503, 'temporarily unavailable'],
  ]) {
    await t.test(name, async () => {
      let calls = 0;
      const result = await prices({}, {
        ...config, cacheStore: new Map(), latestDateCache: new Map(),
        fetchImpl: async () => { calls += 1; return calls === 1 ? jsonResponse({ updated_date: '2026-12-11T23:31:55Z', records: [] }) : jsonResponse({ message: config.apiKey }, status); },
      });
      assert.equal(result.available, false);
      assert.match(result.reason, new RegExp(expectedReason, 'i'));
      assert.equal(result.reason.includes(config.apiKey), false);
    });
  }
  const timedOut = await prices({}, {
    ...config, cacheStore: new Map(), latestDateCache: new Map(),
    fetchImpl: async () => { const error = new Error('timeout'); error.name = 'TimeoutError'; throw error; },
  });
  assert.equal(timedOut.available, false);
  assert.equal(timedOut.reason, 'Market price provider timed out');
});

test('uses stale cached prices only with explicit stale status when provider fails', async () => {
  const cacheStore = new Map();
  const latestDateCache = new Map();
  const filters = { state: 'Telangana' };
  let firstFetches = 0;
  const initial = await prices(filters, {
    ...config, cacheStore, latestDateCache, now: () => 0,
    fetchImpl: async () => {
      firstFetches += 1;
      return firstFetches === 1
        ? jsonResponse({ updated_date: '2026-12-11T23:31:55Z', records: [] })
        : jsonResponse({ records: [{ Commodity: 'Rice', State: 'Telangana', District: 'Nalgonda', Market: 'M', Arrival_Date: '11/12/2026', Min_Price: 1, Max_Price: 2, Modal_Price: 2 }] });
    },
  });
  assert.equal(initial.cacheStatus, 'live');
  const stale = await prices(filters, {
    ...config, cacheStore, latestDateCache, now: () => 2_000_000,
    fetchImpl: async () => { throw new Error('network down'); },
  });
  assert.equal(stale.available, true);
  assert.equal(stale.cacheStatus, 'stale');
  assert.equal(stale.stale, true);
  assert.ok(stale.reason);
});

test('rejects malformed provider JSON and missing credentials without inventing data', async () => {
  const malformed = await prices({}, {
    ...config, cacheStore: new Map(), latestDateCache: new Map(),
    fetchImpl: async () => jsonResponse({ records: [] }),
  });
  assert.equal(malformed.available, false);
  assert.match(malformed.reason, /update date/i);

  let called = false;
  const unconfigured = await prices({}, {
    ...config, apiKey: ' ', cacheStore: new Map(),
    fetchImpl: async () => { called = true; throw new Error('should not be called'); },
  });
  assert.equal(called, false);
  assert.equal(unconfigured.available, false);
  assert.deepEqual(unconfigured.records, []);
});
