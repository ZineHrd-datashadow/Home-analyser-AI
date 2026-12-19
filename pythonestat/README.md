# ESTATIQ AI

ESTATIQ AI is now a Python-backed real-estate intelligence application.

- **Frontend retained:** Next.js, React, existing UI/CSS, Three.js 3D Earth Explorer, and procedural 3D House Studio.
- **Backend migrated to Python:** FastAPI, PostgreSQL persistence, authentication, datasets, CSV handling, analytics, diagnostics, repairs, ML training and prediction, explainability, anomaly detection, experiment tracking, project management, settings, and API endpoints.

## Run the application

1. Configure PostgreSQL in `backend/.env` using `backend/.env.example` as the template.
2. Start the Python API:
   ```bash
   cd backend
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn app.main:app --reload --port 8000
   ```
3. In another terminal, install and start the interface:
   ```bash
   npm install
   npm run dev
   ```
4. Open `http://localhost:3000`.

The existing interface calls `/api/...`; Next.js forwards those requests to FastAPI. You do not need to open the Python API directly from browser code.

See `backend/README.md` for the database connection details, API docs, and algorithm compatibility notes.

## Tests

```bash
cd backend
python -m pytest -q
```
