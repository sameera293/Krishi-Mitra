# Krishi Mitra

Krishi Mitra is a mobile-first agricultural decision-support application for Indian farmers. It combines a trained crop classifier with optional live weather and official mandi price providers. The recommendation is advisory: the standard tabular crop dataset covers only N, P, K, temperature, humidity, pH and rainfall, so location, season, soil type, irrigation and previous crop are not treated as learned model inputs.

## Implementation plan and current modules

1. **Database first:** normalized PostgreSQL migration, constraints, indexes and modest guide/crop seed data in `backend/migrations/001_initial.sql`.
2. **ML pipeline:** `ml/src/train.py` cleans and validates `ml/dataset/Crop_recommendation.csv`, uses training-only stratified cross-validation for model selection, evaluates the untouched held-out split, and writes a joblib model, JSON report, feature overview and confusion matrix. A benchmark run is documented in `docs/model-evaluation.md`; benchmark scores are not regional validation.
3. **Backend:** Express API with bcrypt password hashes, expiring JWTs, Zod request validation, role checks, parameterized SQL, rate limits and error middleware. Farmer history is scoped by identity. Weather and market integrations use provider adapters with bounded in-memory caching and explicit live/cached/stale/unavailable status.
4. **Frontend:** React/Vite responsive app with login/registration, farmer dashboard, recommendation form/result, weather, verified market data, saved history, guides, expert reviews and admin usage views. English, Hindi and Telugu UI dictionaries are populated; the other five languages are selectable and currently fall back to English pending human-reviewed translations.
5. **Offline:** installable web manifest, static app service-worker cache, IndexedDB caches for forms, guides, weather and recommendations. Live API routes are not intercepted/cached as live. Offline actions do not pretend to sync or create predictions.
6. **Deployment:** Docker Compose runs PostgreSQL, API, ML service and Nginx frontend.

## Run with Docker (Windows PowerShell)

```powershell
Copy-Item .env.example .env
# Edit .env and set a unique JWT_SECRET. Add provider credentials as needed.
docker compose up --build
```

Open `http://localhost:8080`. API health: `http://localhost:4000/health`; ML health: `http://localhost:8000/health`. The trained model is present at `ml/models/crop_model.joblib`; if it is absent after checkout, retrain it using the commands below.

Database initialization runs automatically on the first fresh PostgreSQL volume. Existing databases should apply new files from `backend/migrations` in numeric order. The current admin controls require `003_admin_dashboard.sql`; apply it after earlier migrations. Do not delete a volume containing data to reset it.

## Run locally

Prerequisites: Node.js 20+, Python 3.11+, PostgreSQL 16+, npm, and (optionally) Docker.

Windows PowerShell:

```powershell
Copy-Item .env.example .env
# Set DATABASE_URL and JWT_SECRET in .env
psql $env:DATABASE_URL -f backend/migrations/001_initial.sql
psql $env:DATABASE_URL -f backend/migrations/002_expand_knowledge_guides.sql
psql $env:DATABASE_URL -f backend/migrations/003_admin_dashboard.sql
npm install
npm run dev
```

Linux/macOS:

```bash
cp .env.example .env
# Set DATABASE_URL and JWT_SECRET in .env
psql "$DATABASE_URL" -f backend/migrations/001_initial.sql
psql "$DATABASE_URL" -f backend/migrations/002_expand_knowledge_guides.sql
psql "$DATABASE_URL" -f backend/migrations/003_admin_dashboard.sql
npm install
npm run dev
```

Frontend: `http://localhost:5173`, API: `http://localhost:4000`. Start the Python service in a second terminal:

```bash
python -m venv .venv
# Windows: .venv\Scripts\Activate.ps1 ; Linux/macOS: source .venv/bin/activate
pip install -r ml/requirements.txt
cd ml
uvicorn src.app:app --reload --port 8000
```

Set `ML_SERVICE_URL=http://localhost:8000` in the backend environment. Apply schema before registration.

## Train and evaluate a model

The benchmark file is `ml/dataset/Crop_recommendation.csv` (case shown as stored). Expected columns are `N,P,K,temperature,humidity,ph,rainfall,label`. The pipeline audits and removes missing/duplicate rows, enforces feature bounds, stratifies an 80/20 split, compares three classifiers using five-fold cross-validation on training data, and saves the selected model and held-out metrics. The dataset's provenance/labeling limits and this run's results are documented in `docs/model-evaluation.md`; these scores do not claim regional validation.

```bash
cd ml
python -m src.train --dataset dataset/Crop_recommendation.csv --output-dir models
```

Review `ml/models/evaluation.json` before enabling inference. Validate the model on independent, representative regional and seasonal observations before field use. Model confidence is the top class score and is not a calibrated probability of yield or success.

## Providers

- **Weather:** set `OPENWEATHER_API_KEY`. Current conditions and forecast endpoints require coordinates. Weather data are a point-in-time supplement, never a growing-season forecast. A process-local ten-minute cache is used; stale values are explicitly marked.
- **Market prices:** register for the relevant Government Open Data (data.gov.in) Agmarknet resource and configure `AGMARKNET_API_KEY`, `AGMARKNET_BASE_URL`, and `AGMARKNET_RESOURCE_ID`. The adapter retains `AGMARKET_API_KEY` as a legacy fallback. It returns provider records without manufacturing values; verify the resource's field names and API access in your account before launch. Cached, stale and unavailable status are explicit.
- Keep credentials on the server. Never put provider secrets in `VITE_*` variables.

## Roles and initial admin

Public registration permits farmer and expert roles only. Provision the first administrator through a controlled database operation after registration: update one trusted account's `users.role` to `admin`. Never expose public admin registration. Add an audited administrative provisioning process before production.

## Deployment notes

Build and deploy frontend, backend, database and ML as separate services. Set `NODE_ENV=production` on the backend. Set `VITE_API_URL` to the public API origin/path at frontend build time; set `DATABASE_URL`, a random `JWT_SECRET` (at least 32 bytes in production), `FRONTEND_ORIGIN`, `ML_SERVICE_URL`, and provider credentials on the backend. Production `FRONTEND_ORIGIN` must be a comma-separated list of exact HTTPS origins with no wildcard, path, or trailing slash. `TRUST_PROXY_HOPS` is optional and must match the verified number of trusted reverse-proxy hops for the selected host; leave it unset when serving directly. The backend exposes `/health` for process liveness and `/ready` for a bounded PostgreSQL readiness check. Use TLS, managed PostgreSQL backups, secret management and restricted database networking. Run `backend/migrations` through a controlled migration job. For Vercel, configure SPA rewrites to `index.html`; deploy API/ML on Render or equivalent and PostgreSQL on Supabase or equivalent. Configure CORS to exact trusted origins.

## Verification

```powershell
npm install
npm run build
npm test --workspace backend
python -m unittest discover -s ml\tests -v
```

The backend suite covers request schemas and the ML suite covers input bounds, top-three ordering and explanations. Frontend component/auth-flow, database/API integration, weather/market provider, and online/offline synchronization tests still need to be added before production rollout. Live provider behavior requires valid credentials and network access.

## Current limitations

- The bundled benchmark provides a reproducible prototype model, but its undocumented provenance and lack of observed yield/farm outcomes mean it is not validated for regional or farmer-specific recommendations.
- Non-English translations beyond English/Hindi/Telugu are fallback English and need reviewed translation work.
- Offline mode reads cached forms, guides, weather, and saved recommendations. There is no action queue or automatic sync yet; the app avoids implying that offline predictions, weather or market prices are current.
- Password reset/email delivery, expert farmer-query workflow, detailed crop content editing UI, historical mandi trend storage/charts, detailed forecast UI, frontend tests, and real PostgreSQL integration tests need follow-up before production deployment. Backend route tests use controlled query/provider mocks and do not mutate the development database.
- Weather/market cache is process-local. Use a shared cache and provider schema adapters for multi-instance production.
