#!/usr/bin/env bash
# No real Docker daemon, database or HTTP listener needed.
set -euo pipefail
cd "$(dirname "$0")/../.."
mock=$(mktemp -d)
trap 'rm -rf -- "$mock"' EXIT
export PATH="$mock:$PATH"
cat > "$mock/curl" <<'STUB'
#!/usr/bin/env bash
case "${!#}" in
  http://localhost:4411/api/health) echo "${API_CODE:-200}" ;;
  http://localhost:4411/api/all-skills) echo "${CATALOG_CODE:-200}" ;;
  http://localhost:8822/health) [[ $MATCHER == up ]] && echo 200 ;;
  *) exit 1 ;;
esac
STUB
cat > "$mock/docker" <<'STUB'
#!/usr/bin/env bash
[[ $COMPOSE_PROJECT_NAME == monitor && $COMPOSE_FILE == custom.yml ]] || exit 1
case "$*" in
  'compose exec -T app python3 -c '*'/health'*) [[ $MATCHER == up ]] && echo HTTP_200 ;;
  'compose exec -T database sh -c '*psql*'SELECT 1'*) echo "$SQL_RESULT" ;;
  *) exit 1 ;;
esac
STUB
cat > "$mock/psql" <<'STUB'
#!/usr/bin/env bash
[[ $* == *'SELECT 1' ]] && echo "$SQL_RESULT"
STUB
chmod +x "$mock"/*
export API_BASE_URL=http://localhost:4411/ MATCHING_API_URL=http://localhost:8822/
export COMPOSE_PROJECT_NAME=monitor COMPOSE_FILE=custom.yml
export SQL_RESULT=1 MATCHER=up API_CODE=200 CATALOG_CODE=200

assert_result() {
  local result=0 output
  output=$(scripts/health-check.sh 2>&1) || result=$?
  if [[ $result != "$1" || $output != *"$2"* ]]; then
    printf 'Unexpected exit %s or output:\n%s\n' "$result" "$output" >&2
    exit 1
  fi
  if [[ $result != 2 ]]; then
    [[ $(grep -c ' check=' <<<"$output") == 4 ]]
  fi
}

for mode in compose native; do
  export HEALTH_MODE=$mode
  assert_result 0 'check=catalog status=ok'
  API_CODE=302 assert_result 1 'check=api status=failed detail=HTTP_302'
  SQL_RESULT=0 assert_result 1 'check=database status=failed'
  MATCHER=down assert_result 1 'check=matcher status=failed'
  CATALOG_CODE=500 assert_result 1 'check=catalog status=failed detail=HTTP_500'
done
HEALTH_MODE=invalid assert_result 2 'HEALTH_MODE must be'
echo 'Health check tests passed'
