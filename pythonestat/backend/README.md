# ESTATIQ AI — Python Backend

The application runtime is now split intentionally:

- **Next.js / React / CSS / Three.js**: presentation only. Existing UI, the 3D Earth globe, and procedural 3D house studio are retained.
- **Python / FastAPI**: authentication, PostgreSQL persistence, datasets, CSV import, diagnostics, repairs, neighborhood analytics, all model training/prediction/evaluation, explanations, anomaly detection, experiments, submissions, projects, settings, and sync endpoints.

The Python API preserves the existing `/api/...` URL contract. `next.config.ts` proxies `/api/*` to FastAPI, so the UI does not need a redesign or API URL rewrite.

## Requirements

- Python 3.11 or newer (3.12 recommended)
- PostgreSQL / Supabase PostgreSQL database
- Node.js 20+ for the existing Next.js interface

## Setup

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Set `DATABASE_URL` in `backend/.env` to the PostgreSQL connection string. For Supabase use the **direct connection** or **session pooler** URL, with SSL enabled, e.g. `postgresql://postgres:DB_PASSWORD@HOST:5432/postgres?sslmode=require`. Do not use the Supabase publishable/anon key as a database password. If your database password contains characters such as `@`, `#`, `?`, or `/`, URL-encode them in the connection string. The Python server connects directly to PostgreSQL; no service-role key is needed.

Start FastAPI:

```bash
uvicorn app.main:app --reload --port 8000
```

In a second terminal at the project root:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. FastAPI docs: `http://localhost:8000/docs`; health check: `http://localhost:8000/api/health`.

If FastAPI runs on another host/port, set `PYTHON_API_URL` before starting Next.js, for example `PYTHON_API_URL=http://127.0.0.1:8001`.

## Database

On startup SQLAlchemy creates missing tables matching the application's existing PostgreSQL schema. It does not drop existing data. Back up the database before changing schemas. If you previously applied the older Supabase migration that uses `auth.users`/`profiles` and different dataset/model column names, do not blindly run this version over that database: migrate/backup the schema first. The app's own account system uses `public.users` and stores scrypt password hashes.

## Python modules

- `app/main.py`: all REST endpoints and database-backed workflows.
- `app/db.py`: PostgreSQL schema and SQLAlchemy session.
- `app/ml_engine.py`: preprocessing, 12 model presets, training, cross-validation, model persistence, prediction, ensemble, tuning, feature importance, similar records, anomaly detection.

## Algorithm port notes

All original model IDs are preserved: `mean`, `linear`, `ridge`, `lasso`, `elasticnet`, `tree`, `rf`, `et`, `gb`, `hgb`, `blend`, `stack`.

The Python backend uses scikit-learn implementations of these algorithm families. It preserves their modelling intent and the API names, but it is not a line-by-line translation of the original custom TypeScript histogram-tree and coordinate-descent implementations. Metrics may therefore differ from the old TypeScript implementation. Cross-validation fits preprocessing within each fold, the target is `log1p(SalePrice)`, and RMSLE remains the primary metric.

Anomaly detection includes Isolation Forest, LOF, IQR/statistical checks and model-residual analysis. Feature explanations are marked as model-importance approximations; they are not claimed to be exact SHAP values.

## Tests

```bash
cd backend
python -m pytest -q
```
