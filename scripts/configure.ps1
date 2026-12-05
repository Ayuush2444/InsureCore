$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
function New-LocalSecret {
  $bytes = [byte[]]::new(32)
  [Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
  [Convert]::ToHexString($bytes).ToLowerInvariant()
}
if (-not (Test-Path .env)) {
  @(
    "POSTGRES_PASSWORD=$(New-LocalSecret)"
    "JWT_SECRET=$(New-LocalSecret)"
    "WEBHOOK_SECRET=$(New-LocalSecret)"
    "DEMO_PASSWORD=$(New-LocalSecret)"
  ) | Set-Content -Encoding ascii .env
}
New-Item -ItemType Directory -Force .local-data/postgres,.local-data/redis,.local-data/uploads,.local-data/reports,.local-cache | Out-Null

