$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
New-Item -ItemType Directory -Force .local-data/reports,evidence/assessment-14-deployment | Out-Null
$suffix = [guid]::NewGuid().ToString('N').Substring(0,12)
$raw = ".local-data/reports/$suffix.dump"
$encrypted = "$raw.enc"
$restored = "$raw.restore"
$database = "insurecore_restore_$suffix"
$inside = "/tmp/insurecore-$suffix.dump"
$priorKey = $env:BACKUP_KEY
function Check([scriptblock]$Command) {
  & $Command
  if ($LASTEXITCODE) { throw "Restore drill command exited $LASTEXITCODE" }
}
try {
  # Use an ephemeral key for this drill unless a separately managed key is supplied.
  if (-not $env:BACKUP_KEY) {
    $bytes = [byte[]]::new(32)
    [Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
    $env:BACKUP_KEY = [Convert]::ToHexString($bytes)
  }
  Check { docker compose exec -T postgres pg_dump -U insurecore -Fc -f $inside insurecore }
  $container = docker compose ps -q postgres
  Check { docker cp "${container}:$inside" $raw }
  Check { node scripts/backup.mjs encrypt $raw $encrypted }
  Check { node scripts/backup.mjs decrypt $encrypted $restored }
  if ((Get-FileHash $raw).Hash -ne (Get-FileHash $restored).Hash) { throw 'Decrypted backup differs' }
  Check { docker cp $restored "${container}:$inside" }
  Check { docker compose exec -T postgres createdb -U insurecore $database }
  Check { docker compose exec -T postgres pg_restore -U insurecore --exit-on-error -d $database $inside }
  $query = 'SELECT (SELECT count(*) FROM customers),(SELECT count(*) FROM products),(SELECT count(*) FROM claims),(SELECT count(*) FROM payments),(SELECT count(*) FROM claim_evidence)'
  $counts = docker compose exec -T postgres psql -U insurecore -d $database -Atc $query
  if ($LASTEXITCODE -or $counts -notmatch '^\d+\|10\|\d+\|\d+\|\d+$') { throw "Unexpected restored counts: $counts" }
  "Restored tables customers|products|claims|payments|evidence = $counts" |
    Tee-Object evidence/assessment-14-deployment/restore-drill.log
} finally {
  docker compose exec -T postgres dropdb -U insurecore --if-exists $database
  docker compose exec -T postgres rm -f $inside
  foreach ($file in @($raw,$encrypted,$restored)) {
    if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
  }
  $env:BACKUP_KEY = $priorKey
}

