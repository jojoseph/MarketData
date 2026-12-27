#!/usr/bin/env bash
# Stops and removes the app container (macOS/Linux). The data volume is kept.
# Set FINALLY_NAME if the app was started with it.
set -euo pipefail

name="${FINALLY_NAME:-finally}"

if ! docker info >/dev/null 2>&1; then
  echo "Docker is not running, so the app is not running either."
  exit 0
fi

if docker container inspect "$name" >/dev/null 2>&1; then
  docker stop "$name" >/dev/null
  docker rm "$name" >/dev/null
  echo "Stopped. Your data is kept in the Docker volume $name-data."
else
  echo "The app is not running."
fi
