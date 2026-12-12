<#
  CareQ pre-recording runbook. Run from the repo root in PowerShell:
      powershell -ExecutionPolicy Bypass -File scripts\pre-record.ps1            # full clean start
      powershell -ExecutionPolicy Bypass -File scripts\pre-record.ps1 -SkipLoad  # skip the k6 load test
  Needs: Docker Desktop running, Node 20+. k6 is optional (https://k6.io).
#>
param([switch]$SkipLoad)
$ErrorActionPreference = 'Stop'
function Step($m) { Write-Host "`n==> $m" -ForegroundColor Cyan }
function WaitFor($name, [scriptblock]$test, $timeoutSec = 180) {
  $end = (Get-Date).AddSeconds($timeoutSec)
  while ((Get-Date) -lt $end) { try { if (& $test) { Write-Host "  OK  $name" -ForegroundColor Green; return } } catch {}; Start-Sleep 3 }
  throw "Timed out waiting for $name"
}

Step 'Docker available?'
docker version --format '{{.Server.Version}}' | Out-Null

Step 'Unit tests + lint'
npm install --no-audit --no-fund
npm run test:services
npm run lint

Step 'Fresh stack (wipes volumes so the demo starts from seed data)'
docker compose down -v
docker compose up --build -d

Step 'Waiting for services'
WaitFor 'BFF'            { (Invoke-RestMethod http://localhost:4000/health).ok }
WaitFor 'core-api'       { (Invoke-RestMethod http://localhost:3001/health).ok }
WaitFor 'lab-service'    { (Invoke-RestMethod http://localhost:3002/health).ok }
WaitFor 'stream-processor' { (Invoke-RestMethod http://localhost:3003/health).ok }
WaitFor 'Debezium connector RUNNING' { (Invoke-RestMethod http://localhost:8083/connectors/clinic-tokens-cdc/status).connector.state -eq 'RUNNING' }
WaitFor 'Prometheus'     { (Invoke-WebRequest http://localhost:9090/-/ready -UseBasicParsing).StatusCode -eq 200 }
WaitFor 'Grafana'        { (Invoke-RestMethod http://localhost:3000/api/health).database -eq 'ok' }

Step 'End-to-end smoke test (token -> CDC -> notification path)'
$q = '{"query":"{ doctors { id name } patients { id } }"}'
$r = Invoke-RestMethod -Method Post -Uri http://localhost:4000/graphql -ContentType 'application/json' -Body $q
if (-not $r.data.doctors) { throw 'GraphQL returned no doctors' }
$m = '{"query":"mutation { takeToken(doctorId:1, patientId:2){ tokenId number } }"}'
$t = Invoke-RestMethod -Method Post -Uri http://localhost:4000/graphql -ContentType 'application/json' -Body $m
Write-Host "  token issued: #$($t.data.takeToken.number)" -ForegroundColor Green
WaitFor 'CDC event processed' {
  (Invoke-RestMethod http://localhost:3003/metrics) -match 'stream_cdc_events_processed_total\{[^}]*op="c"[^}]*\} [1-9]'
} 60
# put the demo back to a clean queue
docker compose exec -T postgres psql -U careq -d careq -c "DELETE FROM tokens WHERE patient_id=2;" | Out-Null

if (-not $SkipLoad -and (Get-Command k6 -ErrorAction SilentlyContinue)) {
  Step 'k6 peak-hour load test (copy the numbers into slide 13)'
  k6 run tools/k6/queue-load.js
} else { Write-Host "`n(load test skipped - install k6 and re-run without -SkipLoad to get slide-13 numbers)" -ForegroundColor Yellow }

Step 'Ready to record'
@'
  App          : npm run app:web   (press w)
  GraphQL      : http://localhost:4000/graphql
  Grafana      : http://localhost:3000   (dashboard: CareQ - Clinic Operations)
  Prometheus   : http://localhost:9090/alerts
  CDC topic    : docker compose exec redpanda rpk topic consume clinic.public.tokens -n 3
  Alert demo   : docker compose stop debezium  -> take 2 tokens -> wait ~90 s ; restore: docker compose start debezium
Screenshots to capture for the deck: app (queue, medicines, labs), Grafana dashboard, firing alert, GitHub Actions run.
'@ | Write-Host
