#!/usr/bin/env bash
# Try-it kit: Keycloak (Docker, dev mode) -> oauth2-proxy -> Relyk Chains, all on localhost over plain http.
#
#   ./start.sh [--chains PATH] [--oauth2-proxy PATH]
#
# --chains        a relyk-chains binary; without it, `bun run server/main.ts` from this checkout
# --oauth2-proxy  an oauth2-proxy binary; without it, one on PATH, else it is downloaded once
# Stop everything with ./stop.sh. Demo only: fixed passwords and secrets, no TLS.
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/../.." && pwd)
STATE=${TMPDIR:-/tmp}
STATE=${STATE%/}/chains-keycloak-demo
KC_IMAGE=${KC_IMAGE:-quay.io/keycloak/keycloak:26.4}
O2P_VERSION=${O2P_VERSION:-v7.15.6}
KC_PORT=8180 PROXY_PORT=4180 CHAINS_PORT=8091
CONTAINER="chains-keycloak-demo"

chains="" o2p=""
while [ $# -gt 0 ]; do
  case $1 in
    --chains) chains=$2; shift 2 ;;
    --oauth2-proxy) o2p=$2; shift 2 ;;
    *) echo "Unknown option $1 (see the top of $0)" >&2; exit 2 ;;
  esac
done

mkdir -p "$STATE/pids" "$STATE/logs" "$STATE/bin" "$STATE/data"

running() { [ -f "$STATE/pids/$1.pid" ] && kill -0 "$(cat "$STATE/pids/$1.pid")" 2>/dev/null; }
wait_for() { # url, what
  for _ in $(seq 1 120); do curl -fs -o /dev/null "$1" && return 0; sleep 1; done
  echo "$2 did not come up; see $STATE/logs" >&2; exit 1
}

# 1. Keycloak, with the chains realm imported on first start. The realm is copied in rather than mounted, so it
# works wherever Docker runs (colima and Docker Desktop only share some host folders).
if [ -z "$(docker ps -aq -f "name=^$CONTAINER\$")" ]; then
  docker create --name "$CONTAINER" -p "127.0.0.1:$KC_PORT:8080" \
    -e KC_BOOTSTRAP_ADMIN_USERNAME=admin -e KC_BOOTSTRAP_ADMIN_PASSWORD=admin \
    "$KC_IMAGE" start-dev --import-realm >/dev/null
  mkdir -p "$STATE/import" && cp "$HERE/realm.json" "$STATE/import/"
  docker cp "$STATE/import" "$CONTAINER:/opt/keycloak/data/"
fi
docker start "$CONTAINER" >/dev/null
echo "Waiting for Keycloak (a minute on first start)..."
wait_for "http://localhost:$KC_PORT/realms/chains/.well-known/openid-configuration" Keycloak

# 2. oauth2-proxy: the path given, one on PATH, or a download for this machine.
if [ -z "$o2p" ]; then
  o2p=$(command -v oauth2-proxy || true)
fi
if [ -z "$o2p" ]; then
  o2p="$STATE/bin/oauth2-proxy"
  if [ ! -x "$o2p" ]; then
    os=$(uname -s | tr '[:upper:]' '[:lower:]')
    case $(uname -m) in x86_64|amd64) arch=amd64 ;; arm64|aarch64) arch=arm64 ;; *) echo "Unsupported CPU $(uname -m)" >&2; exit 1 ;; esac
    name="oauth2-proxy-$O2P_VERSION.$os-$arch"
    echo "Downloading $name..."
    curl -fsSL "https://github.com/oauth2-proxy/oauth2-proxy/releases/download/$O2P_VERSION/$name.tar.gz" | tar -xz -C "$STATE/bin"
    mv "$STATE/bin/$name/oauth2-proxy" "$o2p"
    rm -rf "${STATE:?}/bin/$name"
  fi
fi

# 3. Chains, only on 127.0.0.1, taking the person from the header oauth2-proxy sets.
chains_args=(--host 127.0.0.1 --port "$CHAINS_PORT" --data "$STATE/data"
  --trust-user-header X-Forwarded-Email --admins admin@chains.test)
if ! running chains; then
  if [ -n "$chains" ]; then
    "$chains" "${chains_args[@]}" >"$STATE/logs/chains.log" 2>&1 &
  else
    if [ ! -f "$REPO/web/dist/index.html" ]; then
      echo "Building the page (first run from the checkout)..."
      (cd "$REPO" && bun install --frozen-lockfile && bun web/scripts/build.ts)
    fi
    (cd "$REPO" && exec bun run server/main.ts "${chains_args[@]}") >"$STATE/logs/chains.log" 2>&1 &
  fi
  echo $! >"$STATE/pids/chains.pid"
fi
wait_for "http://127.0.0.1:$CHAINS_PORT/api/health" Chains

# 4. oauth2-proxy in front of Chains. Secrets go in through the environment, not the process list.
if ! running oauth2-proxy; then
  [ -f "$STATE/cookie-secret" ] || head -c 24 /dev/urandom | base64 >"$STATE/cookie-secret"
  OAUTH2_PROXY_CLIENT_SECRET=chains-demo-secret-not-for-real-use \
  OAUTH2_PROXY_COOKIE_SECRET=$(cat "$STATE/cookie-secret") \
  "$o2p" \
    --provider=keycloak-oidc \
    --oidc-issuer-url="http://localhost:$KC_PORT/realms/chains" \
    --client-id=chains \
    --scope="openid email profile" \
    --code-challenge-method=S256 \
    --redirect-url="http://localhost:$PROXY_PORT/oauth2/callback" \
    --http-address="127.0.0.1:$PROXY_PORT" \
    --upstream="http://127.0.0.1:$CHAINS_PORT/" \
    --email-domain='*' \
    --allowed-group=chains-users \
    --cookie-secure=false \
    --skip-provider-button \
    --whitelist-domain="localhost:$KC_PORT" \
    >"$STATE/logs/oauth2-proxy.log" 2>&1 &
  echo $! >"$STATE/pids/oauth2-proxy.pid"
fi
wait_for "http://localhost:$PROXY_PORT/ping" oauth2-proxy

cat <<EOF

Ready. Open http://localhost:$PROXY_PORT and sign in (see README.md for users).
  Keycloak admin console: http://localhost:$KC_PORT  (admin / admin)
  Logs and data:          $STATE
Stop with ./stop.sh
EOF
