#!/usr/bin/env bash
# One playbook script for the home Linux machine.
#
# It does these steps:
#   1. Creates server/.env with random passwords, if it does not exist.
#   2. Starts the Postgres container on a non-default port (default 15432).
#   3. Builds and starts the API container on a non-default port (default 18080).
#   4. Starts the Cloudflare Tunnel container, if a tunnel token is set.
#   5. Waits for the API and prints the settings for the app.
#
# Run it again after a git pull to rebuild and restart the API.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is not installed. Install Docker Engine and the Docker Compose plugin, then run this script again."
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Cannot talk to Docker. Is the Docker service running, and can this user use docker? Try: sudo ./scripts/setup.sh"
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "The Docker Compose plugin is missing. Install docker-compose-plugin, then run this script again."
  exit 1
fi

rand() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "${1:-24}"
  else
    head -c "${1:-24}" /dev/urandom | od -An -tx1 | tr -d ' \n'
  fi
}

envval() {
  grep -E "^$1=" .env | tail -n 1 | cut -d= -f2-
}

if [ ! -f .env ]; then
  echo "Creating server/.env with default ports and random passwords."
  domain=""
  token="${CLOUDFLARE_TUNNEL_TOKEN:-}"
  if [ -t 0 ]; then
    read -r -p "Public API hostname for the tunnel (for example api.example.com, leave empty to add later): " domain
    if [ -n "$domain" ] && [ -z "$token" ]; then
      read -r -s -p "Cloudflare Tunnel token (leave empty to add later): " token
      echo
    fi
  fi
  cat > .env <<EOF
# Created by scripts/setup.sh. Keep this file private.
POSTGRES_PORT=${POSTGRES_PORT:-15432}
POSTGRES_DB=interview_tool
POSTGRES_USER=interview
POSTGRES_PASSWORD=$(rand 24)
API_PORT=${API_PORT:-18080}
PISTON_PORT=${PISTON_PORT:-19000}
PISTON_JAVA_VERSION=15
ADMIN_USER=admin
ADMIN_KEY=$(rand 24)
ALLOWED_ORIGINS=*
API_DOMAIN=$domain
CLOUDFLARE_TUNNEL_TOKEN=$token
# AI ranking for CSV imports without a Rank column. Leave the key empty to turn it off.
# OpenAI: LLM_API_URL=https://api.openai.com/v1/chat/completions  LLM_MODEL=gpt-4o-mini
# Gemini: LLM_API_URL=https://generativelanguage.googleapis.com/v1beta/openai/chat/completions  LLM_MODEL=gemini-3.5-flash-lite
LLM_API_KEY=
LLM_API_URL=
LLM_MODEL=
EOF
  chmod 600 .env
  echo "Wrote server/.env"
fi

API_PORT_VALUE="${API_PORT:-$(envval API_PORT)}"
API_PORT_VALUE="${API_PORT_VALUE:-18080}"
POSTGRES_PORT_VALUE="${POSTGRES_PORT:-$(envval POSTGRES_PORT)}"
POSTGRES_PORT_VALUE="${POSTGRES_PORT_VALUE:-15432}"
PISTON_PORT_VALUE="${PISTON_PORT:-$(envval PISTON_PORT)}"
PISTON_PORT_VALUE="${PISTON_PORT_VALUE:-19000}"
ADMIN_KEY_VALUE="$(envval ADMIN_KEY)"
DOMAIN_VALUE="$(envval API_DOMAIN)"
TOKEN_VALUE="$(envval CLOUDFLARE_TUNNEL_TOKEN)"

echo
echo "1/4  Postgres container on 127.0.0.1:${POSTGRES_PORT_VALUE}"
./scripts/postgres.sh start

echo
echo "2/4  Building and starting the API container on 127.0.0.1:${API_PORT_VALUE}"
docker compose up -d --build api

echo -n "Waiting for the API"
api_ok=0
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${API_PORT_VALUE}/api/health" >/dev/null 2>&1; then
    api_ok=1
    break
  fi
  echo -n "."
  sleep 2
done
echo
if [ "$api_ok" != "1" ]; then
  echo "The API did not answer. Check the logs with: docker compose logs api"
  exit 1
fi
curl -fsS "http://127.0.0.1:${API_PORT_VALUE}/api/health"
echo

echo
echo "3/4  Java sandbox (Piston) on 127.0.0.1:${PISTON_PORT_VALUE}"
docker compose up -d piston
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${PISTON_PORT_VALUE}/api/v2/runtimes" >/dev/null 2>&1; then break; fi
  sleep 2
done
if curl -fsS "http://127.0.0.1:${PISTON_PORT_VALUE}/api/v2/runtimes" 2>/dev/null | grep -q '"language":"java"'; then
  echo "Java is installed in Piston."
elif curl -fsS -X POST "http://127.0.0.1:${PISTON_PORT_VALUE}/api/v2/packages" -H 'content-type: application/json' -d '{"language":"java","version":"15.x"}' >/dev/null 2>&1; then
  echo "Java 15 is installed in Piston."
else
  echo "Java install in Piston failed. Check: docker compose logs piston"
  echo "Then run: curl -X POST http://127.0.0.1:${PISTON_PORT_VALUE}/api/v2/packages -H 'content-type: application/json' -d '{\"language\":\"java\",\"version\":\"15.x\"}'"
fi

echo
echo "4/4  Cloudflare Tunnel"
if [ -n "$TOKEN_VALUE" ]; then
  docker compose --profile tunnel up -d tunnel
  echo "Tunnel container started."
else
  echo "No CLOUDFLARE_TUNNEL_TOKEN in server/.env, so the tunnel container is not started."
fi

echo
echo "================================================================"
echo "Server is running."
echo "  API on this machine:      http://127.0.0.1:${API_PORT_VALUE}"
echo "  Postgres on this machine: 127.0.0.1:${POSTGRES_PORT_VALUE} (data in docker volume interview-tool-db)"
echo
if [ -n "$(envval LLM_API_KEY)" ]; then
  echo "  AI question ranking:      on"
else
  echo "  AI question ranking:      off (set LLM_API_KEY in server/.env)"
fi
echo
if [ -n "$DOMAIN_VALUE" ]; then
  echo "  Public API URL:           https://${DOMAIN_VALUE}"
else
  echo "  Public API URL:           not set yet (API_DOMAIN in server/.env)"
fi
echo
echo "Cloudflare Tunnel setup, if not done yet:"
echo "  1. Open Cloudflare Zero Trust > Networks > Tunnels > Create a tunnel > Cloudflared."
echo "  2. Copy the tunnel token. Put it in server/.env as CLOUDFLARE_TUNNEL_TOKEN."
echo "  3. Add a public hostname: subdomain + your domain, service URL http://api:18080"
echo "  4. Run ./scripts/setup.sh again to start the tunnel container."
echo "     Note: use a domain that is added to Cloudflare."
echo
echo "Settings for the app (put these in .env.production at the repo root, then push):"
echo "  VITE_API_URL=https://${DOMAIN_VALUE:-api.example.com}"
echo
echo "Admin sign-in: ADMIN_USER and ADMIN_KEY in server/.env."
echo
echo "GitHub Pages: in the repo, open Settings > Pages and choose Source: GitHub Actions."
echo "The workflow .github/workflows/deploy-pages.yml builds and deploys on push to main."
echo "================================================================"
