#!/usr/bin/env bash
# Run from the Compose project directory. COMPOSE_FILE and COMPOSE_PROJECT_NAME
# are honored by docker compose. For host services use HEALTH_MODE=native and
# set PGHOST, PGPORT, PGDATABASE and PGUSER as for psql.
set -uo pipefail

mode=${HEALTH_MODE:-compose}
api=${API_BASE_URL:-http://127.0.0.1:4000}
matcher=${MATCHING_API_URL:-http://127.0.0.1:8000}
case "$mode" in
  compose) client=docker ;;
  native) client=psql ;;
  *) echo 'HEALTH_MODE must be compose or native' >&2; exit 2 ;;
esac
for tool in curl "$client"; do
  command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 2; }
done

# Bound Docker and psql calls too, including when a daemon is unresponsive.
run_probe() {
  if command -v timeout >/dev/null; then
    timeout -k 2 7 "$@"
  else
    "$@"
  fi
}

http_probe() {
  local code
  code=$(curl -q -s --noproxy '*' --max-time 5 -o /dev/null -w '%{http_code}' "$1") || {
    echo unreachable
    return 1
  }
  echo "HTTP_$code"
  [[ $code == 200 ]]
}

matcher_probe() {
  if [[ $mode == native ]]; then
    http_probe "${matcher%/}/health"
  else
    # FastAPI is only accessible on the app container's loopback interface.
    run_probe docker compose exec -T app python3 -c '
import json, sys, urllib.request
with urllib.request.urlopen("http://127.0.0.1:8000/health", timeout=5) as response:
    print("HTTP_" + str(response.status))
    sys.exit(0 if response.status == 200 and json.load(response).get("status") == "ok" else 1)
'
  fi
}

database_probe() {
  local result
  if [[ $mode == native ]]; then
    result=$(PGCONNECT_TIMEOUT=4 run_probe psql -XwqAt -c 'SELECT 1') || return 1
  else
    result=$(run_probe docker compose exec -T database sh -c '
      PGCONNECT_TIMEOUT=4 psql -XwqAt -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT 1"
    ') || return 1
  fi
  [[ $result == 1 ]] || return 1
  echo SELECT_1
}

failed=0
check() {
  local name=$1 detail status
  shift
  if detail=$("$@" 2>/dev/null); then
    status=ok
  else
    status=failed
    failed=1
  fi
  printf '%s check=%s status=%s detail=%s\n' "$(date -u +%FT%TZ)" "$name" "$status" "${detail:-unavailable}"
}

check api http_probe "${api%/}/api/health"
check matcher matcher_probe
check database database_probe
# This read also verifies the application's actual credentials and schema.
check catalog http_probe "${api%/}/api/all-skills"
exit "$failed"
