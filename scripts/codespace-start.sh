#!/usr/bin/env bash
# Starts the whole CareQ stack and the web app. Used by GitHub Codespaces (.devcontainer), also works on any Linux with Docker.
set -euo pipefail
cd "$(dirname "$0")/.."

# one random signing secret per environment, kept in the git-ignored .env that docker compose reads
[ -f .env ] || echo "JWT_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")" > .env

wait_for() { for _ in $(seq 1 90); do eval "$2" >/dev/null 2>&1 && return 0; sleep 4; done; echo "Timed out waiting for $1"; docker compose ps -a; return 1; }

wait_for Docker "docker info"
echo "==> Starting databases, streaming and services (first run downloads images: several minutes)"
docker compose up -d --build
wait_for "the API" "curl -sf localhost:4000/health"
wait_for "change data capture" "curl -sf localhost:8083/connectors/clinic-tokens-cdc/status | grep -q '\"state\":\"RUNNING\"'"
wait_for "the stream processor" "curl -sf localhost:3003/health"
node tools/smoke/seed-queue.mjs >/dev/null 2>&1 && echo "==> Demo queue added" || echo "==> Demo queue already present"

[ -d node_modules/expo ] || npm install --no-audit --no-fund
echo "==> Building the web app"
EXPO_PUBLIC_API_URL=same-origin CI=1 npm run web:build

pkill -f "tools/serve-dist.mjs" 2>/dev/null || true
API_PROXY=http://localhost:4000 setsid nohup node tools/serve-dist.mjs > /tmp/careq-web.log 2>&1 < /dev/null &
wait_for "the web app" "curl -sf localhost:8081/"

cat <<MSG

CareQ is running.
  App        port 8081   (Codespaces: "Ports" tab -> CareQ app -> open in browser)
  PostgreSQL viewer  port 8085   (System: PostgreSQL, Server: postgres, User and Database: careq,
                                  Password: see POSTGRES_PASSWORD in docker-compose.yml)
  MongoDB viewer     port 8086   (database careq_labs)
  Grafana    port 3000
  Prometheus port 9090
Demo accounts: services/common/src/demo-accounts.js
MSG
