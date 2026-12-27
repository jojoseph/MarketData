#!/usr/bin/env bash
# Starts the app in Docker (macOS/Linux). Safe to run repeatedly.
#
# Usage: scripts/start_mac.sh [--build] [--open]
#   --build  rebuild the image, needed after code changes
#   --open   open the app in the browser
#
# FINALLY_PORT (default 8000) and FINALLY_NAME (default finally) allow a second
# copy to run next to the first; the data volume is named <FINALLY_NAME>-data.
# FINALLY_CA_BUNDLE is an optional PEM file of trusted root certificates, for
# networks that inspect HTTPS (see README.md).
set -euo pipefail

port="${FINALLY_PORT:-8000}"
name="${FINALLY_NAME:-finally}"
image="finally"
ca_bundle="${FINALLY_CA_BUNDLE:-}"
build_args=()
run_args=()
build=false
open=false

for arg in "$@"; do
  case "$arg" in
    --build) build=true ;;
    --open) open=true ;;
    *) echo "Usage: $0 [--build] [--open]" >&2; exit 2 ;;
  esac
done

if [ -n "$ca_bundle" ]; then
  if [ ! -f "$ca_bundle" ]; then
    echo "FINALLY_CA_BUNDLE is not a file: $ca_bundle" >&2
    exit 1
  fi
  ca_bundle="$(cd "$(dirname "$ca_bundle")" && pwd)/$(basename "$ca_bundle")"
  build_args=(--secret "id=ca_bundle,src=$ca_bundle")
  run_args=(--mount "type=bind,src=$ca_bundle,dst=/etc/ssl/ca-bundle.pem,readonly" -e SSL_CERT_FILE=/etc/ssl/ca-bundle.pem)
fi

cd "$(dirname "${BASH_SOURCE[0]}")/.."

if ! command -v docker >/dev/null; then
  echo "Docker is not installed. See https://docs.docker.com/get-docker/" >&2
  exit 1
fi
if ! docker info >/dev/null 2>&1; then
  echo "Docker is not running. Start Docker and try again." >&2
  exit 1
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "NOTICE: .env was missing, so it was created from .env.example."
  echo "        AI chat needs a real OPENROUTER_API_KEY in it; everything else works without."
fi

if $build || ! docker image inspect "$image" >/dev/null 2>&1; then
  echo "Building the image..."
  docker build ${build_args[@]+"${build_args[@]}"} -t "$image" .
fi

running="$(docker container inspect -f '{{.State.Running}}' "$name" 2>/dev/null || true)"
if [ "$running" = "true" ] && ! $build; then
  echo "Already running. To apply changes to .env, stop and start again."
else
  if [ -n "$running" ]; then
    docker stop "$name" >/dev/null
    docker rm "$name" >/dev/null
  fi
  docker run -d --name "$name" \
    -p "127.0.0.1:$port:8000" \
    -v "$name-data:/app/db" \
    --env-file .env \
    ${run_args[@]+"${run_args[@]}"} \
    "$image" >/dev/null
fi

echo "Waiting for the app to become healthy..."
health=""
for _ in $(seq 60); do
  health="$(docker container inspect -f '{{.State.Status}} {{.State.Health.Status}}' "$name")"
  case "$health" in
    "running starting") sleep 1 ;;
    *) break ;;
  esac
done
if [ "$health" != "running healthy" ]; then
  echo "The app did not become healthy (state: $health). Last log lines:" >&2
  docker logs --tail 30 "$name" >&2
  exit 1
fi

address="$(docker port "$name" 8000/tcp | head -n 1)"
url="http://localhost:${address##*:}"
echo "Ready: $url"

if $open; then
  if command -v open >/dev/null; then open "$url"
  elif command -v xdg-open >/dev/null; then xdg-open "$url"
  fi
fi
