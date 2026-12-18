# API notes
OpenAPI at http://localhost:8000/docs in native mode; API routed under /api in Compose. Requests from browser use session cookie and X-Nirai-Client: 1 on mutations.

| Method and path | Use |
|---|---|
| POST /api/login, /api/logout | Sessions |
| GET /api/me, /api/health | Identity and readiness |
| POST /api/account/password | Change known password and revoke sessions |
| GET/POST /api/projects | Scoped list, create |
| GET/PUT /api/projects/{id} | Whole project, optimistic revision edit |
| POST /api/projects/{id}/plans | Save allocation (mode, local_only, local_budget integer paise) |
| POST /api/projects/{id}/plans/{pid}/validate | Validate alternative line allocation against immutable snapshot |
| POST /api/projects/{id}/evidence | Multipart kind + file |
| GET /api/projects/{id}/evidence/{eid} | Scoped download |
| POST /api/projects/{id}/evidence/{eid}/review | Independent Accepted/Rejected + reason |
| POST /api/projects/{id}/review | Internal status transition + reason |
| POST /api/projects/{id}/progress | External milestones and expenditure |
| GET /api/schemes | Versioned register |
| GET /api/schemes/{id}/source | Original rule text |
| POST /api/schemes/{id}/amend | Draft ceiling change |
| POST /api/schemes/{id}/publish | Independent policy publication |
| POST /api/policy/import | Guidance extraction job |
| GET /api/policy/imports | Job status and pages |
| POST /api/policy/rules | Create draft structured rule from extracted page |
| POST /api/projects/{id}/ask | Optional grounded local model |
| GET /api/projects/{id}/export/{fmt} | Download latest saved plan |
| POST /api/projects/{id}/exports | Queue plan export |
| GET /api/projects/{id}/jobs/{jid} | Job status |
| GET /api/projects/{id}/jobs/{jid}/download | Completed export |
| GET/POST /api/users | Admin account list and invite |

Amounts are integer paise (one lakh = 10,000,000 paise). Status and validation errors are HTTP 4xx with a detail field; health requires a functioning database. IDs are opaque.
