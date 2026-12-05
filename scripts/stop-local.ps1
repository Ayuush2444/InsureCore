$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if (Test-Path .local-data/service-pids) {
  Get-Content .local-data/service-pids | ForEach-Object {
    $item = Get-CimInstance Win32_Process -Filter "ProcessId = $_"
    if ($item.CommandLine -match 'uvicorn app:app|dist/server.js|scripts/worker.mjs|next/dist/bin/next start') {
      Stop-Process -Id $_
    }
  }
  Remove-Item -LiteralPath .local-data/service-pids
}
docker compose stop postgres redis

