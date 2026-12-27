#!/usr/bin/env bash
# Rehearse two outages on a disposable local installation, never on Compose
# or a supplied database. Requires PostgreSQL CLI tools and installed app deps.
set -euo pipefail
if [[ $# != 1 || $1 != --run ]]; then
  echo 'Usage: scripts/drill-postgres.sh --run' >&2
  exit 2
fi

cd "$(dirname "$0")/.."
if [[ -x .venv/bin/python ]]; then PATH="$PWD/.venv/bin:$PATH"; fi
for tool in initdb pg_ctl psql curl python3 node; do
  command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 2; }
done

# Use a short path for Unix sockets. Restrict the cluster to this user and
# keep every participant independent of the user's PG* and .env settings.
umask 077
for var in "${!PG@}"; do unset "$var"; done
lab=$(mktemp -d /tmp/sikora-drill.XXXXXXXX)
export PGHOST=$lab PGUSER=sikora PGDATABASE=postgres PGPORT=5432
export DATABASE_URL="postgresql://sikora@localhost:5432/postgres?host=$lab"
export DATABASE_SSL=false DOTENV_CONFIG_PATH=/dev/null NODE_ENV=test HEALTH_MODE=native
export JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
api_pid=
matcher_pid=

stop_child() {
  if [[ -n $1 ]]; then
    kill "$1" 2>/dev/null || true
    wait "$1" 2>/dev/null || true
  fi
}

cleanup() {
  stop_child "$matcher_pid"
  stop_child "$api_pid"
  if [[ -f $lab/data/postmaster.pid ]]; then
    pg_ctl -D "$lab/data" -s -w -m fast stop || {
      echo "Could not stop lab database. Retained $lab." >&2
      return 1
    }
  fi
  rm -rf -- "$lab"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
start_db() {
  pg_ctl -D "$lab/data" -s -w -l "$lab/database.log" \
    -o "-c listen_addresses='' -k $lab -p $PGPORT" start
}

start_matcher() {
  python3 -m uvicorn app.main:app --app-dir skill-matching-fastapi \
    --host 127.0.0.1 --port "$matcher_port" >"$lab/matcher.log" 2>&1 &
  matcher_pid=$!
}

wait_healthy() {
  local attempt
  for attempt in {1..60}; do
    kill -0 "$api_pid" "$matcher_pid" || break
    if scripts/health-check.sh >"$lab/health.log"; then
      cat "$lab/health.log"
      return
    fi
    sleep 0.2
  done
  echo 'Lab did not become healthy.' >&2
  tail -n 10 "$lab/health.log" "$lab/api.log" "$lab/matcher.log" >&2
  return 1
}

assert_outage() {
  local result=0
  scripts/health-check.sh >"$lab/health.log" || result=$?
  cat "$lab/health.log"
  [[ $result == 1 && $(grep -c 'status=failed' "$lab/health.log") == "$#" ]]
  for check in "$@"; do
    grep -q "check=$check status=failed" "$lab/health.log"
  done
}

assert_matches() {
  local code
  code=$(curl -q --noproxy '*' -sS --max-time 8 -o /dev/null -w '%{http_code}' \
    -H "@$lab/header" "$API_BASE_URL/api/best-matches")
  log "GET /api/best-matches HTTP_$code"
  [[ $code == "$1" ]]
}

log "Creating isolated lab with $(pg_ctl --version), Node $(node --version)"
initdb -D "$lab/data" -U sikora --auth-local=trust --auth-host=reject \
  --no-locale -E UTF8 >"$lab/init.log"
start_db
node backend/db/migrate.js

matcher_port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
export MATCHING_API_URL="http://127.0.0.1:$matcher_port"
start_matcher
# In test mode the exported HTTP server allows binding only to loopback.
node --input-type=module -e '
  import { server } from "./backend/server.js";
  server.listen(0, "127.0.0.1", () => console.log(server.address().port));
' >"$lab/api.port" 2>"$lab/api.log" &
api_pid=$!
for attempt in {1..100}; do
  [[ -s $lab/api.port ]] && break
  sleep 0.1
done
port=$(head -n 1 "$lab/api.port")
[[ $port =~ ^[0-9]+$ ]] || { cat "$lab/api.log" >&2; exit 1; }
export API_BASE_URL="http://127.0.0.1:$port"
log 'Baseline'
wait_healthy
curl -q --noproxy '*' -fsS --max-time 5 -H 'Content-Type: application/json' \
  -d '{"name":"Drill","email":"drill@example.invalid","password":"lab-only-test"}' \
  "$API_BASE_URL/api/auth/signup" | python3 -c '
import json, sys
print("Authorization: Bearer " + json.load(sys.stdin)["token"])
' >"$lab/header"
assert_matches 200

log 'Stopping lab PostgreSQL'
pg_ctl -D "$lab/data" -s -w -m fast stop
assert_outage database catalog
grep -m1 '^PostgreSQL idle connection lost' "$lab/api.log" || true
log 'Restarting lab PostgreSQL'
start_db
wait_healthy
assert_matches 200

log 'Stopping lab FastAPI'
stop_child "$matcher_pid"
matcher_pid=
assert_outage matcher
assert_matches 503
log 'Restarting lab FastAPI'
start_matcher
wait_healthy
assert_matches 200
log 'Both outages detected and recovered without restarting Node'
