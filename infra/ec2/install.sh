#!/usr/bin/env bash
# Called by the restricted SSM document from a verified release directory.
set -euo pipefail
revision=$1
base=/opt/sikora
[[ $revision =~ ^[0-9a-f]{40}$ && $PWD == "$base/$revision" ]] || exit 2
umask 077

plugin=/usr/local/lib/docker/cli-plugins/docker-compose
digest=40343e21ca777173e69cff5dbafeb37c6f81f3b0d57d9e597f036e95eb63e76a
if ! echo "$digest  $plugin" | sha256sum --check --status 2>/dev/null; then
  curl --fail --location --retry 3 --silent --show-error \
    https://github.com/docker/compose/releases/download/v5.6.0/docker-compose-linux-x86_64 \
    -o compose.bin
  echo "$digest  compose.bin" | sha256sum --check
  install -D -m 755 compose.bin "$plugin"
  rm compose.bin
fi

# Keep the original database password and signing key across releases.
if [[ ! -e $base/secrets ]]; then
  password=$(openssl rand -hex 32)
  key=$(openssl rand -hex 48)
  printf 'POSTGRES_PASSWORD=%s\nJWT_SECRET=%s\n' "$password" "$key" > "$base/secrets.new"
  mv "$base/secrets.new" "$base/secrets"
fi
docker build -t "sikora-app:$revision" .
{
  cat "$base/secrets"
  printf 'REVISION=%s\nINSTANCE_ID=%s\nAWS_REGION=%s\n' "$revision" "$2" "$3"
  echo 'COMPOSE_FILE=compose.ec2.yaml'
  echo 'COMPOSE_PROJECT_NAME=sikora'
} > .env

activate() (
  cd "$1" || return 1
  docker compose up -d --no-build || return 1
  for attempt in {1..15}; do
    if scripts/health-check.sh; then return 0; fi
    sleep 2
  done
  return 1
)

if ! activate "$PWD"; then
  echo "Release failed its health gate" >&2
  if [[ -d $base/current && ! $base/current -ef . ]]; then
    echo "Restoring previous application release" >&2
    activate "$base/current" || echo "Rollback failed, inspect host logs" >&2
  fi
  exit 1
fi

ln -sfn "$PWD" "$base/current"
install -m 644 infra/ec2/sikora-health.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now sikora-health.timer
systemctl start sikora-health.service
echo "Sikora $revision is healthy"
