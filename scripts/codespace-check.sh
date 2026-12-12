#!/usr/bin/env bash
# Checks a running CareQ stack: app, API, both database viewers, and that data really is in PostgreSQL.
set -euo pipefail
cd "$(dirname "$0")/.."

wait_url() { for _ in $(seq 1 30); do curl -sf -o /dev/null "$1" && echo "OK  $1" && return 0; sleep 4; done; echo "NOT ANSWERING  $1"; return 1; }
wait_url localhost:8081/
wait_url localhost:4000/health
wait_url localhost:8085
wait_url localhost:8086 || { curl -si localhost:8086 | head -5; docker compose logs --tail=40 mongo-express; exit 1; }

sql() { docker compose exec -T postgres psql -U careq -d careq -c "$1"; }
sql 'SELECT id, name, card_number FROM patients ORDER BY id;'
sql 'SELECT id, doctor_id, patient_id, status FROM tokens ORDER BY id;'
