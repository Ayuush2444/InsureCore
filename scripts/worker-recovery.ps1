$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
. ./scripts/local-env.ps1
$base = 'http://localhost:12412/api/v1'
$folder = 'evidence/assessment-08-integrations'
New-Item -ItemType Directory -Force $folder | Out-Null
function Send([string]$Path,[hashtable]$Body,[string]$Token='') {
  $headers = @{ 'Idempotency-Key' = [guid]::NewGuid().ToString() }
  if ($Token) { $headers.Authorization = "Bearer $Token" }
  (Invoke-RestMethod "$base$Path" -Method Post -Headers $headers -ContentType application/json -Body ($Body | ConvertTo-Json -Compress)).data
}
function Await-Job([string]$Wanted,[string]$CustomerId) {
  if ($CustomerId -notmatch '^[0-9a-f-]{36}$') { throw 'Invalid synthetic customer ID' }
  $query = "SELECT j.id||'|'||j.status||'|'||j.attempts FROM background_jobs j JOIN notifications n ON n.id=j.notification_id WHERE n.user_id='$CustomerId' ORDER BY n.created_at DESC LIMIT 1"
  $deadline = [datetime]::UtcNow.AddSeconds(30)
  do {
    $result = docker compose exec -T postgres psql -U insurecore -d insurecore -Atc $query
    if ($LASTEXITCODE) { throw 'Could not inspect the recovery job' }
    if ($result -match "\|$Wanted\|") { return $result }
    Start-Sleep -Milliseconds 850
  } while ([datetime]::UtcNow -lt $deadline)
  throw "Job did not reach $Wanted"
}
$admin = Send '/auth/login' @{email='admin@insurecore.test';password=$env:DEMO_PASSWORD}
$owner = Send '/auth/register' @{name='Synthetic Recovery Tester';email=([guid]::NewGuid().ToString()+'@insurecore.test');password=$env:DEMO_PASSWORD}
$products = (Invoke-RestMethod "$base/products?limit=1" -Headers @{Authorization="Bearer $($owner.accessToken)"}).data
try {
  docker compose stop redis
  if ($LASTEXITCODE) { throw 'Could not pause InsureCore Redis' }
  $quote = Send '/quotes' @{productId=$products[0].id} $owner.accessToken
  $policy = Send "/quotes/$($quote.id)/issue" @{payment='success'} $owner.accessToken
  if ($policy.status -ne 'ACTIVE') { throw 'Issuance did not stay available during notification outage' }
  $failed = Await-Job 'FAILED' $owner.user.id
} finally {
  docker compose up -d --wait redis
  if ($LASTEXITCODE) { throw 'Could not restore InsureCore Redis' }
}
$jobId = ($failed -split '\|')[0]
$retry = Send "/jobs/$jobId/retry" @{} $admin.accessToken
$delivered = Await-Job 'DELIVERED' $owner.user.id
@{scenario='Redis unavailable during policy issuance';policy=$policy.status;before=$failed;retry=$retry.status;after=$delivered} |
  ConvertTo-Json | Tee-Object "$folder/worker-recovery.json"
foreach($token in @($admin.accessToken,$owner.accessToken)) {
  Invoke-RestMethod "$base/auth/logout" -Method Post -Headers @{Authorization="Bearer $token"}
}

