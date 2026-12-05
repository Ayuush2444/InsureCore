$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
function Run([scriptblock]$Command) {
  & $Command
  if ($LASTEXITCODE -ne 0) { throw "Command exited $LASTEXITCODE" }
}
./scripts/configure.ps1
if (-not (Test-Path .venv/Scripts/python.exe)) { Run { python -m venv .venv } }
Run { ./.venv/Scripts/python.exe -m pip install --cache-dir .local-cache/pip -r requirements.txt }
$npmCache = Join-Path (Get-Location) '.local-cache/npm'
Run { npm.cmd ci --prefix backend --cache $npmCache --no-audit --no-fund }
Run { npm.cmd ci --prefix frontend --cache $npmCache --no-audit --no-fund }

