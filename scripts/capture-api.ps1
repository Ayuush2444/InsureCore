$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
. ./scripts/local-env.ps1
$base = 'http://localhost:12412/api/v1'
New-Item -ItemType Directory -Force evidence/assessment-02-backend,evidence/assessment-04-security,evidence/assessment-06-analytics | Out-Null
$account = @{email='admin@insurecore.test';password=$env:DEMO_PASSWORD} | ConvertTo-Json
$login = Invoke-RestMethod "$base/auth/login" -Method Post -Body $account -ContentType application/json
$header = @{Authorization="Bearer $($login.data.accessToken)"}
try {
  $products = Invoke-RestMethod "$base/products?limit=2&page=2" -Headers $header
  $products | ConvertTo-Json -Depth 12 | Set-Content evidence/assessment-02-backend/product-pagination.json
  $denied = Invoke-WebRequest "$base/claims" -SkipHttpErrorCheck
  @{status=[int]$denied.StatusCode;response=($denied.Content | ConvertFrom-Json)} |
    ConvertTo-Json -Depth 8 | Set-Content evidence/assessment-04-security/unauthenticated.json
  Invoke-RestMethod "$base/analytics" -Headers $header | ConvertTo-Json -Depth 12 |
    Set-Content evidence/assessment-06-analytics/claim-metrics.json
} finally {
  Invoke-RestMethod "$base/auth/logout" -Method Post -Headers $header
}

