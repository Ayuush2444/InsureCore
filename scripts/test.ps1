param([switch]$Browser)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
. ./scripts/local-env.ps1
$evidence = Join-Path (Get-Location) 'evidence'
New-Item -ItemType Directory -Force "$evidence/assessment-05-premium-engine","$evidence/assessment-12-testing" | Out-Null
./.venv/Scripts/python.exe -m pytest analytics-service -q --junitxml="$evidence/assessment-05-premium-engine/pytest.xml" 2>&1 | Tee-Object "$evidence/assessment-05-premium-engine/run.log"
if ($LASTEXITCODE) { throw 'Python verification failed' }
# Use a per-run database and remove it when the test command finishes.
$testDb = 'insurecore_test_' + [Guid]::NewGuid().ToString('N').Substring(0,12)
docker compose exec -T postgres createdb -U insurecore $testDb
if ($LASTEXITCODE) { throw 'Could not create test database' }
try {
  $env:DATABASE_URL = $env:DATABASE_URL -replace '/insurecore$',"/$testDb"
  node backend/scripts/migrate.mjs
  if ($LASTEXITCODE) { throw 'Test migration failed' }
  node backend/scripts/seed.mjs
  if ($LASTEXITCODE) { throw 'Test seed failed' }
  npm.cmd test --prefix backend -- --reporter=default --reporter=junit "--outputFile.junit=$evidence/assessment-12-testing/vitest.xml" 2>&1 | Tee-Object "$evidence/assessment-12-testing/run.log"
  if ($LASTEXITCODE) { throw 'API verification failed' }
} finally {
  docker compose exec -T postgres dropdb -U insurecore $testDb
}
if ($Browser) {
  npm.cmd run test:e2e --prefix frontend
  if ($LASTEXITCODE) { throw 'Browser verification failed' }
}

