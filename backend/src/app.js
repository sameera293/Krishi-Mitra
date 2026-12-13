import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { api } from './routes/api.js';
import { query } from './db.js';
import { notFound, errors } from './middleware/errors.js';

export function resolveFrontendOrigins({ frontendOrigins = process.env.FRONTEND_ORIGIN, nodeEnv = process.env.NODE_ENV } = {}) {
  const isProduction = nodeEnv === 'production';
  const hasExplicitOrigins = Array.isArray(frontendOrigins)
    ? frontendOrigins.length > 0
    : typeof frontendOrigins === 'string' && frontendOrigins.trim().length > 0;

  if (isProduction && !hasExplicitOrigins) {
    throw new Error('FRONTEND_ORIGIN must explicitly list trusted HTTPS origins in production');
  }

  const origins = hasExplicitOrigins
    ? (Array.isArray(frontendOrigins) ? frontendOrigins : frontendOrigins.split(','))
    : ['http://localhost:5173', 'http://localhost:4173'];

  const normalized = origins.map(value => {
    const origin = String(value).trim();
    if (origin.includes('*')) {
      throw new Error('FRONTEND_ORIGIN entries must be exact HTTP(S) origins without paths or wildcards');
    }
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error('FRONTEND_ORIGIN contains an invalid origin');
    }
    if (parsed.origin !== origin || !['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('FRONTEND_ORIGIN entries must be exact HTTP(S) origins without paths or wildcards');
    }
    if (isProduction && parsed.protocol !== 'https:') {
      throw new Error('Production FRONTEND_ORIGIN entries must use HTTPS');
    }
    return origin;
  });

  return [...new Set(normalized)];
}

function trustProxyHops(value) {
  if (value === undefined || value === '') return undefined;
  const hops = Number(value);
  if (!Number.isSafeInteger(hops) || hops < 1 || hops > 10) {
    throw new Error('TRUST_PROXY_HOPS must be an integer from 1 to 10');
  }
  return hops;
}

export function createApp({
  apiRouter = api,
  frontendOrigins,
  nodeEnv = process.env.NODE_ENV,
  trustProxy = process.env.TRUST_PROXY_HOPS,
  rateLimitLimit = 300,
  loginRateLimit = 10,
  registerRateLimit = 5,
  readinessCheck = query,
} = {}) {
  const allowedOrigins = resolveFrontendOrigins({ frontendOrigins, nodeEnv });
  const app = express();
  app.disable('x-powered-by');
  const proxyHops = trustProxyHops(trustProxy);
  if (proxyHops !== undefined) app.set('trust proxy', proxyHops);

  const corsOptions = {
    origin(origin, callback) {
      // Native clients and same-origin requests do not send Origin.
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    // The frontend sends no-store headers to prevent private API responses
    // from being reused by browser caches. Keep this an explicit allowlist.
    allowedHeaders: ['Content-Type', 'Authorization', 'Cache-Control', 'Pragma'],
    maxAge: 600,
  };
  // CORS must handle OPTIONS before security headers, parsers, rate limits,
  // and route handlers can terminate the request.
  app.use(cors(corsOptions));
  app.use(helmet());
  // The guide editor accepts up to 30,000 Unicode characters. Allow enough
  // UTF-8 bytes for Hindi/Telugu article bodies while keeping requests bounded.
  app.use(express.json({ limit: '128kb' }));
  app.use('/api', rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: rateLimitLimit,
    standardHeaders: true,
    legacyHeaders: false,
    handler(_req, res) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    },
  }));

  const authLimiter = (limit, windowMs, skipSuccessfulRequests = false) => rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    handler(_req, res) {
      return res.status(429).json({ error: 'Too many authentication attempts. Please try again later.' });
    },
  });
  app.use('/api/auth/login', authLimiter(loginRateLimit, 15 * 60 * 1000, true));
  app.use('/api/auth/register', authLimiter(registerRateLimit, 60 * 60 * 1000));

  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'krishi-mitra-api' }));
  app.get('/ready', async (_req, res) => {
    try {
      await readinessCheck('SELECT 1');
      return res.json({ status: 'ready', service: 'krishi-mitra-api' });
    } catch {
      return res.status(503).json({ status: 'not_ready', service: 'krishi-mitra-api', dependency: 'database' });
    }
  });
  app.use('/api', apiRouter);
  app.use(notFound);
  app.use(errors);
  return app;
}
