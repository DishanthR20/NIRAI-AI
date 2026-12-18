# Verification record
Environment: Python 3.12, Node 24, SQLite, Chromium via Playwright, 18 December 2026.

## Tested locally
- SQLite migration applied and seed command created three fictional projects and five demo users.
- API acceptance suite checked A–E, immutable historical plan, policy publishing, wrong-state and expired eligibility, pending evidence, access policy, stale edits, exports and worker.
- Browser smoke tested officer/reviewer workflow, draft creation, evidence, correction, locale navigation, PDF download and page width.
- PDF exported in English, Tamil and Hindi. First renderer produced missing glyph boxes; replaced it with WeasyPrint/Pango. The subsequent rendered Tamil and Hindi titles were visually inspected; sample report is a single A4 page. Numeric cost totals and citations inspected. DOCX opened using python-docx and XLSX reopened using openpyxl; numeric sum is ₹70 lakh.
- No external government API or model credentials were used. Disconnected local-model fallback tested.

## Not verified
Docker Engine is not installed in the execution environment: Compose build, PostgreSQL/PostGIS/pgvector image setup, restart using Docker volumes, and multi-worker concurrency remain unverified. The app was tested natively against SQLite, not against live PostgreSQL. An actual Ollama endpoint and scanned-document OCR are not verified. Interface translation and PDF body localization remain partial. The PDF visual title renderer is correct for the sample, but text extraction of shaped glyph sequences may be imperfect. See architecture notes for scope limitations.

## Clean extraction results
- Archive was extracted to a new temporary folder; migration then idempotent second seed succeeded.
- `pytest -q tests/test_acceptance.py`: **4 passed** (two upstream deprecation warnings).
- `ruff format --check`: 14 Python files formatted. `ruff check --select E9,F63,F7,F82`: passed syntax/name checks; not an exhaustive style audit.
- Fresh `npm ci`, TypeScript type check and Vite production build: passed.
- Chromium Playwright smoke from clean extraction: passed. Width assertions checked no page-level overflow at 360, 768 and 1440 pixels on the funding tab; no sidebar element. Browser checks did not cover every page and role.
- A fresh database-reading process after the browser run confirmed saved project correction status, accepted evidence, zero-gap plan and newly created project persisted.
- Archive integrity via ZIP CRC validation. Verification document was updated after extraction; application sources unchanged.
