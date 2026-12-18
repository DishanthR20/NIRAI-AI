# NIRAI AI · KKH-26
Government-scheme planning and decision support. Fictional demonstration data only: this application does not determine real entitlements, grant sanctions or process payments.

## Start with Docker
Requirements: Docker Engine with Compose v2, internet access to pull base images and packages, and free port 8080.
From the extracted **NIRAI-AI** folder:
```sh
docker compose up --build
```
Open **http://localhost:8080**. First startup applies the Alembic migration and seeds synthetic data if DEMO_MODE=1 (default). To read the generated temporary demo password:
```sh
docker compose logs api
```
Sign in as `officer@nirai.local`. Switch roles by signing out and signing in as `reviewer@nirai.local`, `policy@nirai.local`, `admin@nirai.local`, or `auditor@nirai.local` with the same initial temporary demo password. The seed is idempotent; existing passwords and records are not reset on restart. To reset a local account:
```sh
docker compose exec api python -m nirai.account officer@nirai.local --role officer
```
Only the nginx web service is exposed, on loopback. Database and document storage persist in Docker volumes. `docker compose down` preserves volumes; `down -v` deletes them. Copy .env.example to .env to customize settings. Do not use the demo defaults outside isolated local machines.

## Native development mode
Python 3.12 and Node 24, Pango and Noto fonts (PDF rendering); Tesseract optional (for scanned guidance). Bash commands from the root:
```sh
python -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements-dev.txt
export PYTHONPATH=backend
python -m alembic upgrade head
python -m nirai.seed
uvicorn nirai.main:app --host 127.0.0.1 --port 8000
```
In another shell:
```sh
cd frontend
npm ci
npm run dev -- --host 127.0.0.1 --port 5173
```
Open http://localhost:5173. In another shell from the project root run `PYTHONPATH=backend python -m nirai.worker` for imports and queued exports. Native mode defaults to SQLite; set DATABASE_URL to PostgreSQL DSN for shared deployment. On Windows use PowerShell's `$env:PYTHONPATH="backend"` and `.venv\Scripts\Activate.ps1`.

## Verification
```sh
PYTHONPATH=backend python -m pytest -q tests/test_acceptance.py
cd frontend && npm ci && npm run build
```
See [verification](docs/VERIFICATION.md), [demo guide](docs/DEMO.md), [architecture](docs/ARCHITECTURE.md) and [API notes](docs/API.md).

## Optional model
Set OLLAMA_URL to an authorised Ollama server explicitly accessible to the backend (e.g. a private service on the Compose network), OLLAMA_MODEL to an installed chat model, and optionally OLLAMA_EMBED_MODEL to an installed embedding model. The local model answers only in the project context and must cite exact retrieved page identifiers; unsupported citations are rejected. The model cannot change funding decisions. With no model configured, all verified calculations, evidence decisions and exports remain available. Do not configure an external server with private documents without authorisation.

## Scope
This is a working demonstration build, not a certified enterprise/government production system. It supports three fictional state examples and configurable free-text jurisdiction, not exhaustive Indian scheme or administrative data. See the architecture and verification documents for specific implementation boundaries and remaining production work.
