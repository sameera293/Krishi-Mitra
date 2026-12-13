import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { createApi } from '../src/routes/api.js';

export async function startTestServer({
  query, withTransaction, weather, prices, fetch, environment,
  frontendOrigins = ['http://client.test'], rateLimitLimit = 1000,
  loginRateLimit = 1000, registerRateLimit = 1000, readinessCheck, nodeEnv, trustProxy,
}) {
  const api = createApi({ query, withTransaction, weather, prices, fetch, environment });
  const app = createApp({ apiRouter: api, frontendOrigins, rateLimitLimit, loginRateLimit, registerRateLimit, readinessCheck, nodeEnv, trustProxy });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  return {
    app,
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}

export async function request(baseUrl, path, { method = 'GET', token, body, headers = {} } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: response.status, data, headers: response.headers };
}

export function createMemoryDb() {
  const state = {
    users: [], profiles: new Map(), soils: [], recommendations: [], alternatives: [],
    guides: [], reviews: [], crops: [], calls: [], nextId: 1,
  };
  const id = () => randomUUID();
  async function query(sql, params = []) {
    const statement = sql.replace(/\s+/g, ' ').trim();
    state.calls.push({ statement, params });
    if (statement.startsWith('INSERT INTO users')) {
      if (state.users.some(user => user.email === params[1])) {
        const error = new Error('duplicate'); error.code = '23505'; throw error;
      }
      const user = { id: id('user'), name: params[0], email: params[1], password_hash: params[2], role: params[3], preferred_language: params[4], is_active: true, created_at: new Date().toISOString() };
      state.users.push(user);
      return { rows: [{ id: user.id, name: user.name, email: user.email, role: user.role, preferred_language: user.preferred_language }], rowCount: 1 };
    }
    if (statement.startsWith('INSERT INTO farmer_profiles(user_id,state')) {
      const profile = { id: state.profiles.get(params[0])?.id || id('profile'), user_id: params[0], state: params[1], district: params[2], village: params[3], land_area: params[4], soil_type: params[5], irrigation_type: params[6] };
      state.profiles.set(params[0], profile);
      return { rows: [profile], rowCount: 1 };
    }
    if (statement.startsWith('INSERT INTO farmer_profiles')) {
      const profile = { id: id('profile'), user_id: params[0] };
      state.profiles.set(params[0], profile);
      return { rows: [profile], rowCount: 1 };
    }
    if (statement.startsWith('SELECT id,role,is_active FROM users WHERE id=$1')) {
      const user = state.users.find(item => item.id === params[0]);
      return { rows: user ? [{ id: user.id, role: user.role, is_active: user.is_active !== false }] : [], rowCount: user ? 1 : 0 };
    }
    if (statement.startsWith('SELECT id,name,email,password_hash,role,preferred_language,is_active FROM users')) {
      const user = state.users.find(item => item.email === params[0]);
      return { rows: user ? [{ ...user }] : [], rowCount: user ? 1 : 0 };
    }
    if (statement.startsWith('SELECT id,name,email,role,preferred_language FROM users')) {
      const user = state.users.find(item => item.id === params[0]);
      if (!user) return { rows: [], rowCount: 0 };
      const { password_hash, ...safeUser } = user;
      return { rows: [safeUser], rowCount: 1 };
    }
    if (statement.startsWith('SELECT * FROM farmer_profiles')) {
      const profile = state.profiles.get(params[0]);
      return { rows: profile ? [profile] : [], rowCount: profile ? 1 : 0 };
    }
    if (statement.startsWith('INSERT INTO soil_records')) {
      const record = { id: id('soil'), farmer_id: params[0], nitrogen: params[1], phosphorus: params[2], potassium: params[3], soil_ph: params[4], recorded_at: new Date().toISOString() };
      state.soils.push(record);
      return { rows: [record], rowCount: 1 };
    }
    if (statement.startsWith('SELECT * FROM soil_records')) {
      const rows = state.soils.filter(row => row.farmer_id === params[0]);
      return { rows, rowCount: rows.length };
    }
    if (statement.startsWith('INSERT INTO recommendations(')) {
      const row = { id: id('recommendation'), farmer_id: params[0], recommended_crop: params[1], confidence: params[2], input_data: JSON.parse(params[3]), explanation: JSON.parse(params[4]), created_at: new Date().toISOString() };
      state.recommendations.push(row);
      return { rows: [row], rowCount: 1 };
    }
    if (statement.startsWith('INSERT INTO recommendation_alternatives')) {
      const row = { id: id('alternative'), recommendation_id: params[0], crop_name: params[1], model_score: params[2], rank: params[3] };
      state.alternatives.push(row);
      return { rows: [row], rowCount: 1 };
    }
    if (statement.includes('FROM recommendations r LEFT JOIN recommendation_alternatives')) {
      const farmerId = statement.includes('WHERE r.farmer_id=$1') ? params[0] : null;
      const rows = state.recommendations.filter(row => !farmerId || row.farmer_id === farmerId).map(row => ({
        ...row,
        alternatives: state.alternatives.filter(item => item.recommendation_id === row.id).map(item => ({ crop: item.crop_name, score: item.model_score, rank: item.rank })),
      }));
      return { rows, rowCount: rows.length };
    }
    if (statement.startsWith('SELECT * FROM recommendations WHERE id=$1')) {
      const row = state.recommendations.find(item => item.id === params[0] && (item.farmer_id === params[1] || params[2] === true));
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }
    if (statement.startsWith('SELECT * FROM farming_guides WHERE id=$1')) {
      const row = state.guides.find(item => item.id === params[0]);
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }
    if (statement.startsWith('SELECT * FROM farming_guides WHERE language=')) {
      const rows = state.guides.filter(row => row.language === params[0] || row.language === params[1]);
      return { rows, rowCount: rows.length };
    }
    if (statement.startsWith('SELECT r.*,u.name farmer_name')) {
      const rows = state.recommendations.filter(r => !state.reviews.some(review => review.recommendation_id === r.id)).map(r => ({ ...r, farmer_name: state.users.find(u => u.id === r.farmer_id)?.name }));
      return { rows, rowCount: rows.length };
    }
    if (statement.startsWith('INSERT INTO expert_reviews')) {
      const row = { id: id('review'), recommendation_id: params[0], expert_id: params[1], comments: params[2], created_at: new Date().toISOString() };
      state.reviews.push(row);
      return { rows: [row], rowCount: 1 };
    }
    if (statement.startsWith('SELECT role,count(*)::int total FROM users')) {
      const totals = [...new Set(state.users.map(user => user.role))].map(role => ({ role, total: state.users.filter(user => user.role === role).length }));
      return { rows: totals, rowCount: totals.length };
    }
    if (statement.startsWith('SELECT count(*)::int total FROM recommendations WHERE farmer_id=$1')) {
      const total = state.recommendations.filter(row => row.farmer_id === params[0]).length;
      return { rows: [{ total }], rowCount: 1 };
    }
    if (statement.startsWith('SELECT count(*)::int total FROM recommendations')) return { rows: [{ total: state.recommendations.length }], rowCount: 1 };
    if (statement.startsWith('SELECT recommended_crop,count(*)::int total FROM recommendations')) return { rows: [], rowCount: 0 };
    if (statement.startsWith('SELECT id,name,role,created_at FROM users')) {
      const rows = state.users.map(({ id, name, role, created_at }) => ({ id, name, role, created_at }));
      return { rows, rowCount: rows.length };
    }
    if (statement.startsWith('SELECT r.id,r.recommended_crop,r.created_at,u.name farmer_name FROM recommendations')) {
      const rows = state.recommendations.map(row => ({ id: row.id, recommended_crop: row.recommended_crop, created_at: row.created_at, farmer_name: state.users.find(user => user.id === row.farmer_id)?.name }));
      return { rows, rowCount: rows.length };
    }
    if (statement.startsWith('SELECT id,name,email,role,is_active,preferred_language,created_at FROM users WHERE ($1::text IS NULL OR role=$1)')) {
      const queryText = String(params[1] || '').toLowerCase();
      const rows = state.users.filter(user => (!params[0] || user.role === params[0]) && (!queryText || user.name.toLowerCase().includes(queryText) || user.email.toLowerCase().includes(queryText)))
        .map(({ password_hash, ...user }) => ({ ...user, is_active: user.is_active !== false }));
      return { rows, rowCount: rows.length };
    }
    if (statement.startsWith('SELECT id,name,email,role,is_active,preferred_language,created_at FROM users WHERE id=$1')) {
      const user = state.users.find(item => item.id === params[0]);
      const safeUser = user && (({ password_hash, ...row }) => ({ ...row, is_active: row.is_active !== false }))(user);
      return { rows: safeUser ? [safeUser] : [], rowCount: safeUser ? 1 : 0 };
    }
    if (statement.startsWith('SELECT state,district,village,land_area,soil_type,irrigation_type,updated_at FROM farmer_profiles')) {
      const profile = state.profiles.get(params[0]);
      return { rows: profile ? [profile] : [], rowCount: profile ? 1 : 0 };
    }
    if (statement.startsWith('SELECT 1')) return { rows: [{ '?column?': 1 }], rowCount: 1 };
    if (statement.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [], rowCount: 1 };
    if (statement.startsWith('SELECT id,role,is_active FROM users WHERE id=$1 FOR UPDATE')) {
      const user = state.users.find(item => item.id === params[0]);
      return { rows: user ? [{ id: user.id, role: user.role, is_active: user.is_active !== false }] : [], rowCount: user ? 1 : 0 };
    }
    if (statement.startsWith("SELECT count(*)::int total FROM users WHERE role='admin' AND is_active=TRUE")) {
      const total = state.users.filter(user => user.role === 'admin' && user.is_active !== false).length;
      return { rows: [{ total }], rowCount: 1 };
    }
    if (statement.startsWith('UPDATE users SET role=COALESCE($2,role),is_active=COALESCE($3,is_active)')) {
      const user = state.users.find(item => item.id === params[0]);
      if (!user) return { rows: [], rowCount: 0 };
      if (params[1] !== null) user.role = params[1];
      if (params[2] !== null) user.is_active = params[2];
      const { password_hash, ...safeUser } = user;
      return { rows: [{ ...safeUser }], rowCount: 1 };
    }
    if (statement.startsWith('SELECT guide.* FROM farming_guides guide')) {
      const lang = params[0];
      const rows = state.guides.filter(guide => guide.language === lang || (guide.language === 'en' && !state.guides.some(translated => guide.translation_key && translated.translation_key === guide.translation_key && translated.language === lang)));
      return { rows, rowCount: rows.length };
    }
    if (statement.startsWith('SELECT id,translation_key,title,content,category,language,created_at FROM farming_guides ORDER BY')) {
      return { rows: [...state.guides], rowCount: state.guides.length };
    }
    if (statement.startsWith('INSERT INTO farming_guides(translation_key,title,content,category,language)')) {
      if (state.guides.some(guide => guide.translation_key === params[0] && guide.language === params[4])) { const error = new Error('duplicate'); error.code = '23505'; throw error; }
      const guide = { id: id('guide'), translation_key: params[0], title: params[1], content: params[2], category: params[3], language: params[4], created_at: new Date().toISOString() };
      state.guides.push(guide);
      return { rows: [guide], rowCount: 1 };
    }
    if (statement.startsWith('UPDATE farming_guides SET translation_key=COALESCE')) {
      const guide = state.guides.find(item => item.id === params[0]);
      if (!guide) return { rows: [], rowCount: 0 };
      const fields = ['translation_key','title','content','category','language'];
      fields.forEach((field, index) => { if (params[index + 1] !== undefined && params[index + 1] !== null) guide[field] = params[index + 1]; });
      return { rows: [guide], rowCount: 1 };
    }
    if (statement.startsWith('SELECT id,name,email,role,created_at FROM users')) {
      const rows = state.users.map(({ password_hash, ...user }) => user);
      return { rows, rowCount: rows.length };
    }
    if (statement.startsWith('INSERT INTO crop_information')) {
      const row = { id: id('crop'), crop_name: params[0], scientific_name: params[1], season: params[2], soil_requirements: params[3], water_requirements: params[4], growth_duration_days: params[5] };
      state.crops.push(row);
      return { rows: [row], rowCount: 1 };
    }
    if (statement.startsWith('UPDATE crop_information')) {
      const row = state.crops.find(item => item.id === params[0]);
      if (!row) return { rows: [], rowCount: 0 };
      const fields = ['crop_name','scientific_name','season','soil_requirements','water_requirements','growth_duration_days'];
      fields.forEach((field, index) => { if (params[index + 1] !== undefined && params[index + 1] !== null) row[field] = params[index + 1]; });
      return { rows: [row], rowCount: 1 };
    }
    if (statement.startsWith('DELETE FROM crop_information')) {
      const index = state.crops.findIndex(item => item.id === params[0]);
      if (index < 0) return { rows: [], rowCount: 0 };
      state.crops.splice(index, 1);
      return { rows: [], rowCount: 1 };
    }
    throw new Error(`Unexpected SQL in test double: ${statement}`);
  }
  return { state, query };
}
