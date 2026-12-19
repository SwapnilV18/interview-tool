#!/usr/bin/env bash
# Start, stop or check the Postgres container for the Interview Tool.
# It uses a non-default host port (POSTGRES_PORT in server/.env, default 15432)
# and binds to 127.0.0.1, so your other Postgres on 5432 is not touched.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  echo "Missing server/.env. Run ./scripts/setup.sh first, or copy .env.example to .env and fill it in."
  exit 1
fi

cmd="${1:-start}"
case "$cmd" in
  start)
    echo "Starting the Postgres container…"
    docker compose up -d --wait db
    echo
    docker compose ps db
    ;;
  stop)
    docker compose stop db
    ;;
  status)
    docker compose ps db
    ;;
  logs)
    docker compose logs -f db
    ;;
  *)
    echo "Usage: $0 {start|stop|status|logs}"
    exit 1
    ;;
esac
