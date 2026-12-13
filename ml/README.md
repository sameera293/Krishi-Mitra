# Krishi Mitra ML service

## Local development

Run from the repository's `ml` directory so Python resolves the `src` package:

```powershell
Set-Location ml
$env:ML_ENV = 'development'
$port = if ($env:PORT) { $env:PORT } else { '8000' }
python -m uvicorn src.app:app --reload --host 0.0.0.0 --port $port
```

```bash
cd ml
ML_ENV=development python -m uvicorn src.app:app --reload --host 0.0.0.0 --port "${PORT:-8000}"
```

Swagger is available at `/docs`, ReDoc at `/redoc`, and OpenAPI JSON at `/openapi.json` in development. The default listening port is 8000; set `PORT` to override it. The model path is resolved relative to `src/predict.py`, so the process working directory does not affect artifact lookup.

## Render private service

Create a **Private Service** in the same Render workspace and region as the Express backend. It must accept inbound traffic from the private network; do not create it as a background worker or public web service. Render private services have an internal address and are not reachable from the public internet.

### Docker deployment (recommended)

- Runtime: Docker.
- Root directory / Docker context: repository root (`.`).
- Dockerfile path: `Dockerfile.ml`.
- Environment: `ML_ENV=production`.
- Leave `ML_DOCS_ENABLED` unset or set it to `false`.
- Use Render's `PORT` value; Render's standard default is `10000`. The image listens on `${PORT}` when set and falls back to 8000 for local runs.
- The Docker build explicitly copies `ml/models/crop_model.joblib`; Docker build fails if the required tracked artifact is absent.
- No Docker build command or start-command override is needed; `Dockerfile.ml` contains both.

### Native Python alternative

- Runtime: Python 3.
- Root directory: `ml`.
- Build command: `pip install -r requirements.txt`.
- Start command: `uvicorn src.app:app --host 0.0.0.0 --port $PORT`.
- Ensure `ml/models/crop_model.joblib` is present in the checked-out deployment revision. The native runtime does not use `Dockerfile.ml` to copy it.
- Set `ML_ENV=production`; leave `ML_DOCS_ENABLED` unset or set it to `false`.

In production, `/docs`, `/redoc`, and `/openapi.json` are disabled unless `ML_DOCS_ENABLED=true` is explicitly configured. The `/health` endpoint returns HTTP 200 only after the model loads and completes a readiness inference; otherwise it returns a generic HTTP 503 without filesystem paths or loader details. Render private services support TCP health checks rather than configurable HTTP health-check paths, so use Render's TCP check and call `/health` from a private-network diagnostic or the backend's integration monitoring.

## Express private-network connection

In the Express service's environment, set `ML_SERVICE_URL` to the ML service's **Internal Address** shown in Render's Connect panel, including `http://` and the bound port, for example `http://<internal-hostname>:10000` when the service listens on port 10000. Do not use a public `onrender.com` URL. Keep the two services in the same Render workspace and region. Express should continue calling `POST ${ML_SERVICE_URL}/predict` and `GET ${ML_SERVICE_URL}/health`.
