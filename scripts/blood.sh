#!/bin/bash
# Runs a command in the pinned Blood toolchain, for example: scripts/blood.sh blood test client
set -euo pipefail
cd "$(dirname "$0")/.."
docker build --quiet --target toolchain --tag gamelist-blood . >/dev/null
# Blood keeps one build store per absolute path, so the checkout is mounted at its own path.
exec docker run --rm --init --cpus "${GL_CPUS:-6}" --memory "${GL_MEMORY:-8g}" \
  --volume "$PWD:$PWD" --workdir "$PWD" --volume gamelist-blood-cache:/root/.cache \
  gamelist-blood "$@"
