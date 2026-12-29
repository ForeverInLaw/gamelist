#!/bin/bash
# Blood does not run on Windows: this copies the working tree to a Linux host with Docker and works there.
#   scripts/remote.sh check          run every check
#   scripts/remote.sh blood ARGS...  run the compiler, for example: scripts/remote.sh blood test client
#   scripts/remote.sh deploy         build and start the site in /opt/gamelist, with the tunnel if it has a token there
# The host comes from GAMELIST_HOST or `git config gamelist.host`.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
host=${GAMELIST_HOST:-$(git config gamelist.host)} || { echo "set GAMELIST_HOST or git config gamelist.host" >&2; exit 2; }
dir=/opt/gamelist-dev/$(basename "$PWD")

case ${1:-} in
  check) command="bash scripts/check.sh" ;;
  blood) command="bash scripts/blood.sh $(printf '%q ' "$@")" ;;
  # Compose would also read .env to fill in this file, and quotes values from it in its warnings.
  deploy)
    dir=/opt/gamelist
    command='[ ! -e .env.tunnel ] || export COMPOSE_PROFILES=tunnel
COMPOSE_DISABLE_ENV_FILE=1 docker compose up --detach --build --wait'
    ;;
  *) sed -n '2,6s/^# \{0,1\}//p' "$0" >&2; exit 2 ;;
esac

# Replaces everything in the target except .env and .env.tunnel (the secrets) and out (build output).
# Refuses a directory that holds something other than this project.
receive="set -eu; mkdir -p $dir; cd $dir
if [ ! -e workspace.blood ] && [ -n \"\$(find . -mindepth 1 -maxdepth 1 ! -name '.env*')\" ]; then
  echo '$dir holds something else' >&2; exit 1
fi
find . -mindepth 1 -maxdepth 1 ! -name '.env*' ! -name out -exec rm -rf {} +
tar xzf - --no-same-owner
$command"

git ls-files -coz --exclude-standard | while IFS= read -r -d '' file; do
  [ ! -e "$file" ] || printf '%s\0' "$file"
done | tar --null --files-from - -czf - | ssh "$host" "$receive"
