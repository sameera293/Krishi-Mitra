import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { api } from './routes/api.js';
import { notFound, errors } from './middleware/errors.js';

export function createApp({ apiRouter = api, frontendOrigins, rateLimitLimit = 300 } = {}) {
  const configuredOrigins = frontendOrigins || process.env.FRONTEND_ORIGIN || 'http://localhost:5173,http://localhost:4173';
  const allowedOrigins = (Array.isArray(configuredOrigins) ? configuredOrigins : configuredOrigins.split(','))
    .map(origin => origin.trim()).filter(Boolean);
  const app = express();
  app.disable('x-powered-by');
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
  }));
  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'krishi-mitra-api' }));
  app.use('/api', apiRouter);
  app.use(notFound);
  app.use(errors);
  return app;
}
