import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool, query, withTransaction } from '../db.js';
import { authenticate as authenticateWithDatabase, allowRoles } from '../middleware/auth.js';
import {
  registration, login, profile as profileSchema, soilRecord, prediction,
  expertReview, cropInput, cropUpdate, adminUserUpdate, adminGuideInput, adminGuideUpdate, mlPrediction, validate,
} from '../validators/schemas.js';
import { weather as weatherProvider } from '../services/weather.js';
import { prices as marketProvider } from '../services/market.js';

const coordinate = (min, max) => z.preprocess(
  value => value === '' || value === undefined ? undefined : value,
  z.coerce.number().finite().min(min).max(max),
);
const weatherQuery = z.object({
  lat: coordinate(-90, 90),
  lon: coordinate(-180, 180),
});
const marketQuery = z.object({
  crop: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  district: z.string().trim().max(100).optional(),
});
const adminUsersQuery = z.object({
  role: z.enum(['farmer', 'expert', 'admin']).optional(),
  q: z.string().trim().max(100).optional(),
}).strict();
const statusError = (status, message) => Object.assign(new Error(message), { status });

function parsedQuery(schema, value) {
  const result = schema.safeParse(value);
  return result.success ? { value: result.data } : { error: result.error.issues.map(issue => ({ field: issue.path.join('.'), message: issue.message })) };
}

function safeProviderError(res, message = 'External data provider is unavailable') {
  return res.status(503).json({ available: false, cacheStatus: 'unavailable', reason: message });
}

function validateUuidParam(name) {
  return (req, res, next) => {
    if (!z.string().uuid().safeParse(req.params[name]).success) {
      return res.status(400).json({ error: `Invalid ${name}` });
    }
    return next();
  };
}

export function createApi(dependencies = {}) {
  const api = Router();
  const dbQuery = dependencies.query || query;
  const transaction = dependencies.withTransaction || (work => withTransaction(work, dependencies.pool || pool));
  const weather = dependencies.weather || weatherProvider;
  const marketPrices = dependencies.prices || marketProvider;
  const fetchImpl = dependencies.fetch || globalThis.fetch;
  const environment = dependencies.environment || process.env;
  const authenticate = (req, res, next) => authenticateWithDatabase(req, res, next, dbQuery);

  api.post('/auth/register', validate(registration), async (req, res, next) => {
    try {
      const { name, email, password, role, preferredLanguage } = req.body;
      const passwordHash = await bcrypt.hash(password, 12);
      const user = await transaction(async tx => {
        const result = await tx(
          'INSERT INTO users(name,email,password_hash,role,preferred_language) VALUES($1,$2,$3,$4,$5) RETURNING id,name,email,role,preferred_language',
          [name, email.toLowerCase(), passwordHash, role, preferredLanguage],
        );
        const created = result.rows[0];
        await tx('INSERT INTO farmer_profiles(user_id) VALUES($1)', [created.id]);
        return created;
      });
      const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || '7d',
      });
      return res.status(201).json({ user, token });
    } catch (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'An account with this email already exists' });
      return next(error);
    }
  });

  api.post('/auth/login', validate(login), async (req, res, next) => {
    try {
      const result = await dbQuery(
        'SELECT id,name,email,password_hash,role,preferred_language,is_active FROM users WHERE email=$1',
        [req.body.email.toLowerCase()],
      );
      const user = result.rows[0];
      if (!user || user.is_active === false || !await bcrypt.compare(req.body.password, user.password_hash)) {
        return res.status(401).json({ error: 'Email or password is incorrect' });
      }
      const safeUser = {
        id: user.id, name: user.name, email: user.email, role: user.role,
        preferred_language: user.preferred_language,
      };
      const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || '7d',
      });
      return res.json({ user: safeUser, token });
    } catch (error) {
      return next(error);
    }
  });

  api.get('/auth/me', authenticate, async (req, res, next) => {
    try {
      const result = await dbQuery(
        'SELECT id,name,email,role,preferred_language FROM users WHERE id=$1', [req.user.id],
      );
      if (!result.rowCount) return res.status(401).json({ error: 'Account is no longer available' });
      return res.json({ user: result.rows[0] });
    } catch (error) {
      return next(error);
    }
  });

  api.get('/farmers/profile', authenticate, allowRoles('farmer'), async (req, res, next) => {
    try {
      const result = await dbQuery('SELECT * FROM farmer_profiles WHERE user_id=$1', [req.user.id]);
      return res.json({ profile: result.rows[0] || null });
    } catch (error) {
      return next(error);
    }
  });

  api.put('/farmers/profile', authenticate, allowRoles('farmer'), validate(profileSchema), async (req, res, next) => {
    try {
      const b = req.body;
      const result = await dbQuery(
        `INSERT INTO farmer_profiles(user_id,state,district,village,land_area,soil_type,irrigation_type)
         VALUES($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT(user_id) DO UPDATE SET state=EXCLUDED.state,district=EXCLUDED.district,
         village=EXCLUDED.village,land_area=EXCLUDED.land_area,soil_type=EXCLUDED.soil_type,
         irrigation_type=EXCLUDED.irrigation_type,updated_at=now() RETURNING *`,
        [req.user.id, b.state, b.district, b.village, b.land_area, b.soil_type, b.irrigation_type],
      );
      return res.json({ profile: result.rows[0] });
    } catch (error) {
      return next(error);
    }
  });

  api.post('/farmers/soil-records', authenticate, allowRoles('farmer'), validate(soilRecord), async (req, res, next) => {
    try {
      const b = req.body;
      const result = await dbQuery(
        'INSERT INTO soil_records(farmer_id,nitrogen,phosphorus,potassium,soil_ph) VALUES($1,$2,$3,$4,$5) RETURNING *',
        [req.user.id, b.N, b.P, b.K, b.ph],
      );
      return res.status(201).json({ record: result.rows[0] });
    } catch (error) {
      return next(error);
    }
  });

  api.get('/farmers/soil-records', authenticate, allowRoles('farmer'), async (req, res, next) => {
    try {
      const result = await dbQuery(
        'SELECT * FROM soil_records WHERE farmer_id=$1 ORDER BY recorded_at DESC LIMIT 100',
        [req.user.id],
      );
      return res.json({ records: result.rows });
    } catch (error) {
      return next(error);
    }
  });

  api.post('/recommendations/predict', authenticate, allowRoles('farmer'), validate(prediction), async (req, res, next) => {
    let response;
    try {
      const mlUrl = (process.env.ML_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, '');
      response = await fetchImpl(`${mlUrl}/predict`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(req.body),
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      if (error.name === 'TimeoutError' || error.name === 'AbortError') {
        return res.status(504).json({ error: 'Crop prediction service timed out. Please retry.' });
      }
      return res.status(503).json({ error: 'Crop prediction service is offline. No recommendation was created.' });
    }
    if (!response.ok) return safeProviderError(res, 'Crop prediction service is not ready. No recommendation was created.');

    let body;
    try {
      body = await response.json();
    } catch {
      return res.status(502).json({ error: 'Crop prediction service returned an invalid response. No recommendation was created.' });
    }
    const parsed = mlPrediction.safeParse(body);
    if (!parsed.success) {
      return res.status(502).json({ error: 'Crop prediction service returned an invalid response. No recommendation was created.' });
    }
    const result = parsed.data;

    try {
      const recommendation = await transaction(async tx => {
        const saved = await tx(
          'INSERT INTO recommendations(farmer_id,recommended_crop,confidence,input_data,explanation) VALUES($1,$2,$3,$4,$5) RETURNING *',
          [req.user.id, result.recommended_crop, result.confidence, JSON.stringify(req.body), JSON.stringify(result.explanation)],
        );
        const row = saved.rows[0];
        const alternatives = [];
        for (const [index, alternative] of result.alternatives.entries()) {
          const inserted = await tx(
            'INSERT INTO recommendation_alternatives(recommendation_id,crop_name,model_score,rank) VALUES($1,$2,$3,$4) RETURNING *',
            [row.id, alternative.crop, alternative.score, index + 1],
          );
          alternatives.push(inserted.rows[0]);
        }
        return { ...row, alternatives };
      });
      return res.status(201).json({ recommendation: { ...recommendation, ...result } });
    } catch (error) {
      return next(error);
    }
  });

  api.get('/recommendations/history', authenticate, async (req, res, next) => {
    try {
      const privileged = req.user.role !== 'farmer';
      const where = privileged ? '' : 'WHERE r.farmer_id=$1';
      const params = privileged ? [] : [req.user.id];
      const result = await dbQuery(
        `SELECT r.*,COALESCE(json_agg(json_build_object('crop',a.crop_name,'score',a.model_score,'rank',a.rank) ORDER BY a.rank) FILTER(WHERE a.id IS NOT NULL),'[]') alternatives
         FROM recommendations r LEFT JOIN recommendation_alternatives a ON a.recommendation_id=r.id
         ${where} GROUP BY r.id ORDER BY r.created_at DESC LIMIT 100`,
        params,
      );
      return res.json({ recommendations: result.rows });
    } catch (error) {
      return next(error);
    }
  });

  api.get('/recommendations/:id', authenticate, validateUuidParam('id'), async (req, res, next) => {
    try {
      const result = await dbQuery(
        'SELECT * FROM recommendations WHERE id=$1 AND (farmer_id=$2 OR $3::boolean)',
        [req.params.id, req.user.id, req.user.role !== 'farmer'],
      );
      if (!result.rowCount) return res.status(404).json({ error: 'Recommendation not found' });
      return res.json({ recommendation: result.rows[0] });
    } catch (error) {
      return next(error);
    }
  });

  const weatherHandler = kind => async (req, res, next) => {
    const parsed = parsedQuery(weatherQuery, req.query);
    if (parsed.error) return res.status(400).json({ error: 'Valid latitude and longitude are required', details: parsed.error });
    try {
      return res.json(await weather(kind, parsed.value));
    } catch {
      return safeProviderError(res, 'Weather service is unavailable');
    }
  };
  api.get('/weather/current', weatherHandler('current'));
  api.get('/weather/forecast', weatherHandler('forecast'));

  const marketHandler = cropFromPath => async (req, res) => {
    const crop = typeof cropFromPath === 'function' ? cropFromPath(req) : cropFromPath;
    const parsed = parsedQuery(marketQuery, { ...req.query, crop: crop || req.query.crop });
    if (parsed.error) return res.status(400).json({ error: 'Invalid market price filters', details: parsed.error });
    try {
      return res.json(await marketPrices(parsed.value));
    } catch {
      return safeProviderError(res, 'Market price service is unavailable');
    }
  };
  api.get('/market-prices', marketHandler());
  api.get('/market-prices/:crop', marketHandler(req => req.params.crop));

  api.get('/guides', async (req, res, next) => {
    try {
      const language = typeof req.query.language === 'string' && req.query.language.length <= 10 ? req.query.language : 'en';
      const result = await dbQuery(
        `SELECT guide.* FROM farming_guides guide
         WHERE guide.language=$1 OR (guide.language='en' AND NOT EXISTS(
           SELECT 1 FROM farming_guides translated
           WHERE translated.translation_key=guide.translation_key
             AND translated.language=$1 AND guide.translation_key IS NOT NULL
         )) ORDER BY guide.category,guide.title`, [language],
      );
      return res.json({ guides: result.rows });
    } catch (error) {
      return next(error);
    }
  });
  api.get('/guides/:id', validateUuidParam('id'), async (req, res, next) => {
    try {
      const result = await dbQuery('SELECT * FROM farming_guides WHERE id=$1', [req.params.id]);
      if (!result.rowCount) return res.status(404).json({ error: 'Guide not found' });
      return res.json({ guide: result.rows[0] });
    } catch (error) {
      return next(error);
    }
  });

  api.get('/expert/reviews', authenticate, allowRoles('expert', 'admin'), async (req, res, next) => {
    try {
      const result = await dbQuery(
        `SELECT r.*,u.name farmer_name FROM recommendations r JOIN users u ON u.id=r.farmer_id
         WHERE NOT EXISTS(SELECT 1 FROM expert_reviews e WHERE e.recommendation_id=r.id)
         ORDER BY r.created_at DESC LIMIT 100`,
      );
      return res.json({ reviews: result.rows });
    } catch (error) {
      return next(error);
    }
  });
  api.post('/expert/reviews', authenticate, allowRoles('expert', 'admin'), validate(expertReview), async (req, res, next) => {
    try {
      const result = await dbQuery(
        'INSERT INTO expert_reviews(recommendation_id,expert_id,comments) VALUES($1,$2,$3) RETURNING *',
        [req.body.recommendationId, req.user.id, req.body.comments],
      );
      return res.status(201).json({ review: result.rows[0] });
    } catch (error) {
      if (error.code === '23503') return res.status(404).json({ error: 'Recommendation or expert account not found' });
      return next(error);
    }
  });

  api.get('/admin/dashboard', authenticate, allowRoles('admin'), async (req, res, next) => {
    try {
      const [users, recommendations, popularCrops, recentUsers, recentRecommendations] = await Promise.all([
        dbQuery('SELECT role,count(*)::int total FROM users GROUP BY role'),
        dbQuery('SELECT count(*)::int total FROM recommendations'),
        dbQuery('SELECT recommended_crop,count(*)::int total FROM recommendations GROUP BY recommended_crop ORDER BY total DESC LIMIT 8'),
        dbQuery('SELECT id,name,role,created_at FROM users ORDER BY created_at DESC LIMIT 8'),
        dbQuery('SELECT r.id,r.recommended_crop,r.created_at,u.name farmer_name FROM recommendations r JOIN users u ON u.id=r.farmer_id ORDER BY r.created_at DESC LIMIT 8'),
      ]);
      return res.json({
        users: users.rows,
        totals: Object.fromEntries(['farmer', 'expert', 'admin'].map(role => [role, users.rows.find(item => item.role === role)?.total || 0])),
        recommendations: recommendations.rows[0]?.total || 0,
        popularCrops: popularCrops.rows,
        recentUsers: recentUsers.rows,
        recentRecommendations: recentRecommendations.rows,
      });
    } catch (error) {
      return next(error);
    }
  });
  api.get('/admin/users', authenticate, allowRoles('admin'), async (req, res, next) => {
    try {
      const parsed = parsedQuery(adminUsersQuery, req.query);
      if (parsed.error) return res.status(400).json({ error: 'Invalid user filters', details: parsed.error });
      const result = await dbQuery(
        `SELECT id,name,email,role,is_active,preferred_language,created_at
         FROM users WHERE ($1::text IS NULL OR role=$1)
           AND ($2::text IS NULL OR name ILIKE '%' || $2 || '%' OR email ILIKE '%' || $2 || '%')
         ORDER BY created_at DESC LIMIT 500`,
        [parsed.value.role || null, parsed.value.q || null],
      );
      return res.json({ users: result.rows });
    } catch (error) {
      return next(error);
    }
  });
  api.get('/admin/users/:id', authenticate, allowRoles('admin'), validateUuidParam('id'), async (req, res, next) => {
    try {
      const result = await dbQuery('SELECT id,name,email,role,is_active,preferred_language,created_at FROM users WHERE id=$1', [req.params.id]);
      if (!result.rowCount) return res.status(404).json({ error: 'User not found' });
      const user = result.rows[0];
      const [profile, recommendations] = await Promise.all([
        user.role === 'farmer'
          ? dbQuery('SELECT state,district,village,land_area,soil_type,irrigation_type,updated_at FROM farmer_profiles WHERE user_id=$1', [user.id])
          : Promise.resolve({ rows: [] }),
        dbQuery('SELECT count(*)::int total FROM recommendations WHERE farmer_id=$1', [user.id]),
      ]);
      return res.json({ user, profile: profile.rows[0] || null, recommendations: recommendations.rows[0]?.total || 0 });
    } catch (error) {
      return next(error);
    }
  });
  api.patch('/admin/users/:id', authenticate, allowRoles('admin'), validateUuidParam('id'), validate(adminUserUpdate), async (req, res, next) => {
    try {
      if (req.params.id === req.user.id && (req.body.role === 'farmer' || req.body.role === 'expert' || req.body.is_active === false)) {
        return res.status(409).json({ error: 'Administrators cannot remove their own administrator access' });
      }
      const user = await transaction(async tx => {
        await tx('SELECT pg_advisory_xact_lock(74839201)');
        const current = await tx('SELECT id,role,is_active FROM users WHERE id=$1 FOR UPDATE', [req.params.id]);
        if (!current.rowCount) throw statusError(404, 'User not found');
        const account = current.rows[0];
        const willLoseAdminAccess = account.role === 'admin' && account.is_active !== false
          && ((req.body.role !== undefined && req.body.role !== 'admin') || req.body.is_active === false);
        if (willLoseAdminAccess) {
          const admins = await tx("SELECT count(*)::int total FROM users WHERE role='admin' AND is_active=TRUE");
          if (Number(admins.rows[0]?.total || 0) <= 1) throw statusError(409, 'The last active administrator cannot be demoted or suspended');
        }
        const updated = await tx(
          `UPDATE users SET role=COALESCE($2,role),is_active=COALESCE($3,is_active)
           WHERE id=$1 RETURNING id,name,email,role,is_active,preferred_language,created_at`,
          [req.params.id, req.body.role ?? null, req.body.is_active ?? null],
        );
        return updated.rows[0];
      });
      return res.json({ user });
    } catch (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'Account update conflicts with an existing record' });
      if (error.status === 404 || error.status === 409) return res.status(error.status).json({ error: error.message });
      return next(error);
    }
  });
  api.get('/admin/guides', authenticate, allowRoles('admin'), async (_req, res, next) => {
    try {
      const result = await dbQuery('SELECT id,translation_key,title,content,category,language,created_at FROM farming_guides ORDER BY translation_key,language');
      return res.json({ guides: result.rows });
    } catch (error) {
      return next(error);
    }
  });
  api.post('/admin/guides', authenticate, allowRoles('admin'), validate(adminGuideInput), async (req, res, next) => {
    try {
      const { translation_key, title, content, category, language } = req.body;
      const result = await dbQuery(
        'INSERT INTO farming_guides(translation_key,title,content,category,language) VALUES($1,$2,$3,$4,$5) RETURNING id,translation_key,title,content,category,language,created_at',
        [translation_key,title,content,category,language],
      );
      return res.status(201).json({ guide: result.rows[0] });
    } catch (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'A guide for this translation key and language already exists' });
      return next(error);
    }
  });
  api.put('/admin/guides/:id', authenticate, allowRoles('admin'), validateUuidParam('id'), validate(adminGuideUpdate), async (req, res, next) => {
    try {
      const b = req.body;
      const result = await dbQuery(
        `UPDATE farming_guides SET translation_key=COALESCE($2,translation_key),title=COALESCE($3,title),
         content=COALESCE($4,content),category=COALESCE($5,category),language=COALESCE($6,language)
         WHERE id=$1 RETURNING id,translation_key,title,content,category,language,created_at`,
        [req.params.id,b.translation_key,b.title,b.content,b.category,b.language],
      );
      if (!result.rowCount) return res.status(404).json({ error: 'Guide not found' });
      return res.json({ guide: result.rows[0] });
    } catch (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'A guide for this translation key and language already exists' });
      return next(error);
    }
  });
  api.get('/admin/system-status', authenticate, allowRoles('admin'), async (_req, res) => {
    const status = {
      express: 'online',
      database: 'unavailable',
      ml: environment.ML_SERVICE_URL ? 'unavailable' : 'unconfigured',
      weather: String(environment.OPENWEATHER_API_KEY || '').trim() ? 'configured' : 'unconfigured',
      market: (String(environment.AGMARKET_API_KEY || environment.AGMARKNET_API_KEY || '').trim()
        && String(environment.AGMARKNET_RESOURCE_ID || '').trim()) ? 'configured' : 'unconfigured',
    };
    try {
      await dbQuery('SELECT 1');
      status.database = 'online';
    } catch {
      status.database = 'unavailable';
    }
    if (environment.ML_SERVICE_URL) {
      try {
        const response = await fetchImpl(new URL('/health', environment.ML_SERVICE_URL), { signal: AbortSignal.timeout(2500) });
        const health = response.ok ? await response.json() : null;
        status.ml = health?.status === 'ok' && health?.model_available ? 'online' : 'unavailable';
      } catch {
        status.ml = 'unavailable';
      }
    }
    return res.json({ status, checkedAt: new Date().toISOString() });
  });
  api.post('/admin/crops', authenticate, allowRoles('admin'), validate(cropInput), async (req, res, next) => {
    try {
      const b = req.body;
      const result = await dbQuery(
        'INSERT INTO crop_information(crop_name,scientific_name,season,soil_requirements,water_requirements,growth_duration_days) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',
        [b.crop_name,b.scientific_name,b.season,b.soil_requirements || {},b.water_requirements,b.growth_duration_days],
      );
      return res.status(201).json({ crop: result.rows[0] });
    } catch (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'Crop already exists' });
      return next(error);
    }
  });
  api.put('/admin/crops/:id', authenticate, allowRoles('admin'), validateUuidParam('id'), validate(cropUpdate), async (req, res, next) => {
    try {
      const b = req.body;
      const result = await dbQuery(
        `UPDATE crop_information SET crop_name=COALESCE($2,crop_name),scientific_name=COALESCE($3,scientific_name),
         season=COALESCE($4,season),soil_requirements=COALESCE($5,soil_requirements),
         water_requirements=COALESCE($6,water_requirements),growth_duration_days=COALESCE($7,growth_duration_days)
         WHERE id=$1 RETURNING *`,
        [req.params.id,b.crop_name,b.scientific_name,b.season,b.soil_requirements,b.water_requirements,b.growth_duration_days],
      );
      if (!result.rowCount) return res.status(404).json({ error: 'Crop not found' });
      return res.json({ crop: result.rows[0] });
    } catch (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'Crop already exists' });
      return next(error);
    }
  });
  api.delete('/admin/crops/:id', authenticate, allowRoles('admin'), validateUuidParam('id'), async (req, res, next) => {
    try {
      const result = await dbQuery('DELETE FROM crop_information WHERE id=$1', [req.params.id]);
      return res.status(result.rowCount ? 204 : 404).end();
    } catch (error) {
      return next(error);
    }
  });

  return api;
}

export const api = createApi();
