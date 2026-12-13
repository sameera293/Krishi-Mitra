const cache = new Map();
const latestDateCache = new Map();
const LATEST_DATE_TTL_MS = 10 * 60 * 1000;

function field(record, name) {
  const match = Object.entries(record).find(([key]) => key.toLowerCase() === name.toLowerCase());
  return match ? match[1] : null;
}

function price(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeRecord(record) {
  return {
    commodity: field(record, 'commodity'),
    state: field(record, 'state'),
    district: field(record, 'district'),
    market: field(record, 'market'),
    arrival_date: field(record, 'arrival_date'),
    min_price: price(field(record, 'min_price')),
    max_price: price(field(record, 'max_price')),
    modal_price: price(field(record, 'modal_price')),
    unit: 'INR/quintal',
  };
}

class ProviderError extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

function failureReason(error) {
  if (error?.reason) return error.reason;
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return 'Market price provider timed out';
  if (error instanceof SyntaxError) return 'Market price provider returned invalid JSON';
  return 'Market price service could not be reached';
}

async function getJson(fetchImpl, url) {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new ProviderError(`data.gov.in rejected the market API credentials (HTTP ${response.status})`);
    }
    if (response.status === 429) throw new ProviderError('data.gov.in market API rate limit exceeded (HTTP 429)');
    if (response.status >= 500) throw new ProviderError(`data.gov.in market API is temporarily unavailable (HTTP ${response.status})`);
    throw new ProviderError(`data.gov.in rejected the market request (HTTP ${response.status})`);
  }
  try {
    return await response.json();
  } catch {
    throw new ProviderError('data.gov.in returned an invalid JSON response');
  }
}

function endpoint(base, resourceId, apiKey) {
  const url = new URL(`${base.replace(/\/+$/, '')}/${encodeURIComponent(resourceId)}`);
  url.searchParams.set('api-key', apiKey);
  url.searchParams.set('format', 'json');
  return url;
}

async function latestArrivalDate({ base, resourceId, apiKey, fetchImpl, now, dateCache }) {
  const cached = dateCache.get(resourceId);
  if (cached && now - cached.time < LATEST_DATE_TTL_MS) return cached.value;

  const url = endpoint(base, resourceId, apiKey);
  url.searchParams.set('offset', '0');
  url.searchParams.set('limit', '1');
  const metadata = await getJson(fetchImpl, url);
  const timestamp = typeof metadata?.updated_date === 'string' ? metadata.updated_date : '';
  const date = timestamp.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  const parsedTimestamp = Date.parse(timestamp);
  if (!Array.isArray(metadata?.records) || !date || !Number.isFinite(parsedTimestamp)) {
    throw new ProviderError('data.gov.in response did not contain a valid resource update date');
  }
  const value = { arrivalDate: date, updatedAt: new Date(parsedTimestamp).toISOString() };
  dateCache.set(resourceId, { time: now, value });
  return value;
}

export async function prices(filters = {}, options = {}) {
  const cacheStore = options.cacheStore || cache;
  const dateCache = options.latestDateCache || latestDateCache;
  const now = (options.now || Date.now)();
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  // AGMARKNET_API_KEY is canonical; keep AGMARKET_API_KEY as a legacy fallback.
  const apiKey = String(options.apiKey ?? process.env.AGMARKNET_API_KEY ?? process.env.AGMARKET_API_KEY ?? '').trim();
  const base = String(options.baseUrl ?? process.env.AGMARKNET_BASE_URL ?? '').trim();
  const resourceId = String(options.resourceId ?? process.env.AGMARKNET_RESOURCE_ID ?? '').trim();
  const cacheKey = JSON.stringify([resourceId, filters]);
  const cached = cacheStore.get(cacheKey);
  const ttlSeconds = Math.max(30, Math.min(86400, Number(process.env.MARKET_CACHE_TTL_SECONDS) || 1800));
  if (cached && now - cached.time < ttlSeconds * 1000) {
    return { ...cached.result, cacheStatus: 'cached' };
  }

  if (!apiKey || !base || !resourceId) {
    const reason = 'Market price provider credentials/resource ID are not configured';
    return cached
      ? { ...cached.result, cacheStatus: 'stale', stale: true, reason }
      : { available: false, source: 'data.gov.in Agmarknet', cacheStatus: 'unavailable', reason, records: [] };
  }

  try {
    const latest = await latestArrivalDate({ base, resourceId, apiKey, fetchImpl, now, dateCache });
    const url = endpoint(base, resourceId, apiKey);
    url.searchParams.set('offset', '0');
    url.searchParams.set('limit', '100');
    // data.gov.in field identifiers are case-sensitive and follow the resource
    // schema (State, District, Commodity, Arrival_Date).
    if (filters.state) url.searchParams.set('filters[State]', filters.state);
    if (filters.district) url.searchParams.set('filters[District]', filters.district);
    if (filters.crop) url.searchParams.set('filters[Commodity]', filters.crop);
    // The resource's default ordering starts with historical rows. Restrict the
    // query to its published update date so old prices are never called live.
    url.searchParams.set('filters[Arrival_Date]', latest.arrivalDate);

    const json = await getJson(fetchImpl, url);
    if (!json || !Array.isArray(json.records)) {
      throw new ProviderError('data.gov.in returned an unexpected market records response');
    }
    const result = {
      available: true,
      source: 'data.gov.in Agmarknet',
      cacheStatus: 'live',
      updatedAt: latest.updatedAt,
      records: json.records.map(normalizeRecord),
    };
    cacheStore.set(cacheKey, { time: now, result });
    return result;
  } catch (error) {
    const reason = failureReason(error);
    return cached
      ? { ...cached.result, cacheStatus: 'stale', stale: true, reason }
      : { available: false, source: 'data.gov.in Agmarknet', cacheStatus: 'unavailable', reason, records: [] };
  }
}
