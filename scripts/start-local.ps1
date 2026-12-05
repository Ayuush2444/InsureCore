$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
. ./scripts/local-env.ps1
docker compose up -d --wait postgres redis
if ($LASTEXITCODE) { throw 'Could not start PostgreSQL and Redis' }
node backend/scripts/migrate.mjs
if ($LASTEXITCODE) { throw 'Migration failed' }
node backend/scripts/seed.mjs
if ($LASTEXITCODE) { throw 'Seed failed' }
$root = Get-Location
New-Item -ItemType Directory -Force .local-data/logs | Out-Null
$env:NODE_PATH = Join-Path $root 'backend/node_modules'
$processes = @(
  (Start-Process (Join-Path $root '.venv/Scripts/python.exe') -ArgumentList '-m uvicorn app:app --port 12812' -WorkingDirectory (Join-Path $root 'analytics-service') -WindowStyle Hidden -PassThru -RedirectStandardOutput .local-data/logs/analytics.log -RedirectStandardError .local-data/logs/analytics.err)
  (Start-Process node -ArgumentList 'dist/server.js' -WorkingDirectory (Join-Path $root 'backend') -WindowStyle Hidden -PassThru -RedirectStandardOutput .local-data/logs/api.log -RedirectStandardError .local-data/logs/api.err)
  (Start-Process node -ArgumentList 'scripts/worker.mjs' -WorkingDirectory (Join-Path $root 'backend') -WindowStyle Hidden -PassThru -RedirectStandardOutput .local-data/logs/worker.log -RedirectStandardError .local-data/logs/worker.err)
  (Start-Process node -ArgumentList 'node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 12312' -WorkingDirectory (Join-Path $root 'frontend') -WindowStyle Hidden -PassThru -RedirectStandardOutput .local-data/logs/frontend.log -RedirectStandardError .local-data/logs/frontend.err)
)
$processes.Id | Set-Content .local-data/service-pids
Write-Output 'Portal http://localhost:12312 | API http://localhost:12412/docs | Analytics http://localhost:12812/docs'

