param([switch]$Images,[switch]$Browser)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
. ./scripts/local-env.ps1
function Check([scriptblock]$Command) {
  & $Command
  if ($LASTEXITCODE) { throw "CI command exited $LASTEXITCODE" }
}
$npmCache = Join-Path (Get-Location) '.local-cache/npm'
Check { node scripts/governance.mjs }
Check { npm.cmd run build --prefix backend }
Check { npm.cmd run build --prefix frontend }
Check { ./.venv/Scripts/python.exe -m compileall -q analytics-service }
Check { ./scripts/test.ps1 -Browser:$Browser }
if ($Images) { Check { docker compose build } }
Check { npm.cmd audit --prefix backend --cache $npmCache --audit-level=high }
Check { npm.cmd audit --prefix frontend --cache $npmCache --audit-level=high }

