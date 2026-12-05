# InsureCore

InsureCore runs a synthetic insurance workspace for policyholders, agents, underwriters, claims officers, finance officers, and administrators. The Next.js portal calls an Express REST API. PostgreSQL owns the records, FastAPI evaluates versioned Decimal rules and reports claim trends, and the worker handles local sandbox notifications with Redis.

## Start the stack locally

Run PowerShell 7 with Python 3.11+, Node 24+, npm and Docker Compose available. Docker Desktop must be running. First-time setup downloads packages and images. Use a shell with Docker access.

```powershell
Set-Location 'D:\Ayush\Assessment 12\InsureCore'
./scripts/setup.ps1
docker compose up -d --build --wait
docker compose ps
```

Open the [portal](http://localhost:12312), [Express Swagger UI](http://localhost:12412/docs), or [FastAPI Swagger UI](http://localhost:12812/docs). Alternatively, run the host application processes with `npm.cmd run build --prefix backend`, `npm.cmd run build --prefix frontend`, then `./scripts/start-local.ps1`. Use one startup method at a time. The Compose services are frontend, api, analytics, worker, postgres and redis. Database and Redis bind to loopback ports 56432 and 57379.

The migration runner records applied filenames in `schema_migrations`. The API startup applies outstanding migrations and creates deterministic demo fixture categories using randomized database identifiers. PostgreSQL and Redis use bind mounts under `.local-data/`. Uploaded evidence is transactionally stored as PostgreSQL bytea and included in database backups. Local Python and npm dependencies live in `.venv/`, `frontend/node_modules/`, and `backend/node_modules/`. Package and Playwright caches live in `.local-cache/`.

## Demo access

Use `policyholder@insurecore.test`, `agent@insurecore.test`, `underwriter@insurecore.test`, `claims@insurecore.test`, `finance@insurecore.test`, or `admin@insurecore.test`. The password is the generated `DEMO_PASSWORD` in your local `.env`. Accounts and records are synthetic. Keep `.env` private.

## Verify

Keep the services running for API and browser tests. The API tests create and drop a dedicated database.

```powershell
. ./scripts/local-env.ps1
npm.cmd exec --prefix frontend -- playwright install chromium
./scripts/test.ps1 -Browser
./scripts/ci.ps1
```

Use `docker compose --profile https down` to stop the containerized stack while retaining the local bind-mount data. If you used the host startup script, run `./scripts/stop-local.ps1`. The [HTTPS profile](documentation/LOCAL_DEPLOYMENT_READINESS.md) supports a local certificate verification drill.

## Review materials

- [Project status](PROJECT_STATUS.md)
- [Assessment traceability](documentation/ASSESSMENT_TRACEABILITY_MATRIX.md)
- [Architecture and diagrams](documentation/SYSTEM_ARCHITECTURE.md)
- [Database model](documentation/DATABASE_DESIGN.md)
- [OpenAPI](backend/openapi.json) and [Postman collection](documentation/InsureCore.postman_collection.json)
- [Evidence index](evidence/final-project/REQUIRED_EVIDENCE_INDEX.md)

