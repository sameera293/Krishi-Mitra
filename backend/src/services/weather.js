const cache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;

export async function weather(kind, { lat, lon }, options = {}) {
  if (!['current', 'forecast'].includes(kind)) throw new TypeError('Unsupported weather endpoint');
  const cacheStore = options.cacheStore || cache;
  const now = (options.now || Date.now)();
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const key = `${kind}:${lat}:${lon}`;
  const cached = cacheStore.get(key);
  if (cached && now - cached.time < CACHE_TTL_MS) {
    return { ...cached.data, cacheStatus: 'cached' };
  }

  const configuredKey = options.apiKey ?? process.env.OPENWEATHER_API_KEY;
  const apiKey = typeof configuredKey === 'string' ? configuredKey.trim() : '';
  if (!apiKey) {
    return cached
      ? { ...cached.data, cacheStatus: 'stale', stale: true }
      : { available: false, reason: 'Weather provider is not configured', cacheStatus: 'unavailable' };
  }

  try {
    const endpoint = kind === 'forecast' ? 'forecast' : 'weather';
    const base = options.baseUrl || process.env.OPENWEATHER_BASE_URL || 'https://api.openweathermap.org/data/2.5';
    const url = new URL(`${base.replace(/\/+$/, '')}/${endpoint}`);
    url.searchParams.set('lat', String(lat));
    url.searchParams.set('lon', String(lon));
    url.searchParams.set('appid', apiKey);
    url.searchParams.set('units', 'metric');
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) {
      const error = new Error('Weather provider returned an unsuccessful response');
      error.status = response.status;
      throw error;
    }
    const data = await response.json();
    if (!data || typeof data !== 'object' || (kind === 'current' ? !Array.isArray(data.weather) : !Array.isArray(data.list))) {
      throw new Error('Weather provider response is malformed');
    }
    const result = {
      available: true,
      source: 'OpenWeatherMap',
      updatedAt: new Date(now).toISOString(),
      cacheStatus: 'live',
      data,
    };
    cacheStore.set(key, { time: now, data: result });
    return result;
  } catch (error) {
    if (cached) return { ...cached.data, cacheStatus: 'stale', stale: true };
    let reason = 'Weather service is unavailable';
    if (error.status === 401 || error.status === 403) reason = `OpenWeatherMap rejected the API key (HTTP ${error.status})`;
    else if (error.status === 429) reason = 'OpenWeatherMap rate limit reached (HTTP 429)';
    else if (error.status === 400) reason = 'OpenWeatherMap rejected the location request (HTTP 400)';
    else if (error.name === 'TimeoutError' || error.name === 'AbortError') reason = 'Weather service timed out';
    return { available: false, reason, cacheStatus: 'unavailable' };
  }
}
