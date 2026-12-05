$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$processing = 'http://localhost:12812/v1'
$folder = 'evidence/assessment-05-premium-engine'
New-Item -ItemType Directory -Force $folder | Out-Null
$rating = @{base='100.00';limit='1000.00';deductible='100.00';risk='standard';loyalty=$true;version='2026.1'}
$request = $rating | ConvertTo-Json
$request | Set-Content "$folder/premium-input.json"
Invoke-RestMethod "$processing/premium" -Method Post -ContentType application/json -Body $request |
  ConvertTo-Json | Set-Content "$folder/premium-output.json"
$claim = @{start='2025-01-01';end='2025-12-31';incident='2025-12-31';limit='1000.00';deductible='100.00';requested='1800.00';excluded=$false;version='2026.1'}
$request = $claim | ConvertTo-Json
$request | Set-Content "$folder/eligibility-input.json"
Invoke-RestMethod "$processing/eligibility" -Method Post -ContentType application/json -Body $request |
  ConvertTo-Json | Set-Content "$folder/eligibility-output.json"

