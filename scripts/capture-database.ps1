$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$folder = 'evidence/assessment-03-database'
New-Item -ItemType Directory -Force $folder | Out-Null
function Snapshot([string]$Name,[string]$Query) {
  docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U insurecore -d insurecore -P pager=off -c $Query |
    Set-Content "$folder/$Name.txt"
  if ($LASTEXITCODE) { throw "Database capture failed for $Name" }
}
Snapshot 'migrations' 'SELECT name,applied_at FROM schema_migrations ORDER BY name'
Snapshot 'constraints' "SELECT conrelid::regclass AS tbl,conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE connamespace='public'::regnamespace ORDER BY 1,2"
Snapshot 'indexes' "SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY tablename,indexname"
Snapshot 'seed-counts' 'SELECT (SELECT count(*) FROM customers) AS customers,(SELECT count(*) FROM products) AS products,(SELECT count(*) FROM policies) AS policies,(SELECT count(*) FROM claims) AS claims,(SELECT count(*) FROM payments) AS payments'
Snapshot 'job-counts' 'SELECT status,count(*) FROM background_jobs GROUP BY status ORDER BY status'

