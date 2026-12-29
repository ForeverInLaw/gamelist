#!/bin/bash
# Every check: the compiler, the tests, and visits in three real browsers to the image that gets deployed.
# Needs Linux with Docker and curl. Uses its own compose project, so a running site is left alone.
set -euo pipefail
cd "$(dirname "$0")/.."

# One check at a time per host: the limits below are for the whole host, and image builds share one compiler cache.
exec 9>/tmp/gamelist-check.lock
flock 9

project=gamelist-check-$(basename "$PWD" | tr -cd 'a-z0-9-')
export COMPOSE_PROJECT_NAME=$project GAMELIST_PORT=0
work=$(mktemp -d)

cleanup() {
  docker compose down --rmi local --timeout 5 >"$work/down.log" 2>&1 || cat "$work/down.log"
  rm -rf "$work"
}
trap cleanup EXIT

compiler() {
  GL_CPUS=3 GL_MEMORY=4g bash scripts/blood.sh bash -c 'blood check --all-errors && blood lint && blood test'
}

browser_image() { docker build --quiet --tag "$project-e2e" e2e; }

visit() { # arguments for Playwright
  docker run --rm --init --cpus 1.6 --memory 2300m --network "container:$(docker compose ps -q site)" "$project-e2e" npx playwright test "$@"
}

# Kills the server the way a trap would and waits for Docker to bring it back.
comes_back() {
  docker compose exec -T site sh -c 'kill -9 $(cat /proc/1/task/1/children)'
  local container deadline=$((SECONDS + 20))
  container=$(docker compose ps --all -q site)
  until [ "$(docker inspect --format '{{.RestartCount}}' "$container")" -ge 1 ] &&
    curl --fail --silent --output /dev/null "http://$(docker compose port site 8080)/"; do
    [ $SECONDS -lt $deadline ] || { echo "the server did not come back"; return 1; }
    sleep 0.2
  done
  echo "the server came back after kill -9"
}

# `set -e` does not reach into a function called by `if` or `||`, so background jobs report by exit code.
compiler >"$work/compiler.log" 2>&1 & compiler=$!
browser_image >"$work/browser.log" 2>&1 & browser=$!
docker compose up --detach --build --wait >"$work/site.log" 2>&1 & site=$!

failed=0
finish() { # job, title, log
  if wait "$1"; then echo "ok: $2"; else echo "FAILED: $2"; failed=1; cat "$3"; fi
}
finish $browser "browser image" "$work/browser.log"
finish $site "site image" "$work/site.log"
finish $compiler "blood check, lint, test" "$work/compiler.log"
tail -n 2 "$work/compiler.log"
# After the compiler, so that all of this together stays within 6 processors and 8 GB.
if [ $failed = 0 ]; then
  visit --project=chromium --project=firefox >"$work/visits.log" 2>&1 & visits=$!
  visit --project=webkit --shard=1/2 >"$work/webkit-1.log" 2>&1 & webkit_1=$!
  visit --project=webkit --shard=2/2 >"$work/webkit-2.log" 2>&1 & webkit_2=$!
  finish $visits "visits in Chromium and Firefox" "$work/visits.log"
  finish $webkit_1 "visits in WebKit, first half" "$work/webkit-1.log"
  finish $webkit_2 "visits in WebKit, second half" "$work/webkit-2.log"
  tail -qn 3 "$work"/{visits,webkit-1,webkit-2}.log
  [ $failed = 0 ] && comes_back || { failed=1; docker compose logs site; }
fi
exit $failed
