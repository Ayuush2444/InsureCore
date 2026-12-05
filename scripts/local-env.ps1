$root = Split-Path $PSScriptRoot -Parent
Get-Content (Join-Path $root '.env') | ForEach-Object {
  if ($_ -match '^([A-Z_]+)=(.+)$') { [Environment]::SetEnvironmentVariable($Matches[1],$Matches[2],'Process') }
}
$env:DATABASE_URL = "postgresql://insurecore:$($env:POSTGRES_PASSWORD)@127.0.0.1:56432/insurecore"
$env:REDIS_URL = 'redis://127.0.0.1:57379'
$env:NEXT_TELEMETRY_DISABLED = '1'
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $root '.local-cache/playwright'

