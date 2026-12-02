#!/bin/sh
# Start Relyk Chains on this machine and open it in the browser.
# Data goes to data/planner.db next to this script unless you pass --data DIR.
# Any server.py option works here, e.g. ./start.sh --port 9000
# For integrations, pass the admin token as PLANNER_INTEGRATIONS_ADMIN_TOKEN or
# --integrations-admin-token-file FILE, not --integrations-admin-token (that shows it to every local user).
cd "$(dirname "$0")" || exit 1

PY=""
for c in python3 python; do
  if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(sys.version_info < (3, 8))' 2>/dev/null; then
    PY=$c; break
  fi
done
if [ -z "$PY" ]; then
  echo "Relyk Chains needs Python 3.8 or newer, and none was found." >&2
  echo "Install python3 from your OS packages (no internet? ask IT for the offline package)," >&2
  echo "or open static/index.html in a browser for single-user use without Python." >&2
  exit 1
fi

# Open a browser only when there is a desktop to open it on.
OPEN=""
if [ -n "$DISPLAY$WAYLAND_DISPLAY" ] || [ "$(uname)" = Darwin ]; then OPEN="--open"; fi

exec "$PY" server.py $OPEN "$@"
