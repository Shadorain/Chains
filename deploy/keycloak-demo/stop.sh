#!/usr/bin/env bash
# Stops what start.sh started: the two processes by their saved PIDs, and the Keycloak container.
#   ./stop.sh          stop; keep the data and downloads for next time
#   ./stop.sh --clean  also remove the container and the demo folder (data, logs, oauth2-proxy download)
set -uo pipefail

STATE=${TMPDIR:-/tmp}
STATE=${STATE%/}/chains-keycloak-demo
CONTAINER="chains-keycloak-demo"

for name in oauth2-proxy chains; do
  f="$STATE/pids/$name.pid"
  [ -f "$f" ] || continue
  pid=$(cat "$f")
  if kill -0 "$pid" 2>/dev/null; then
    kill "$pid"
    for _ in $(seq 1 20); do kill -0 "$pid" 2>/dev/null || break; sleep 0.25; done
    echo "Stopped $name ($pid)"
  fi
  rm -f "$f"
done

docker stop "$CONTAINER" >/dev/null 2>&1 && echo "Stopped Keycloak"

if [ "${1:-}" = "--clean" ]; then
  docker rm "$CONTAINER" >/dev/null 2>&1 && echo "Removed the Keycloak container"
  rm -rf "$STATE" && echo "Removed $STATE"
fi
