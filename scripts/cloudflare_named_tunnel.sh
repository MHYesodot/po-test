#!/usr/bin/env bash
set -euo pipefail

# Creates a named Cloudflare Tunnel + DNS route + config.
# Requires: cloudflared, a Cloudflare account, and a zone (domain) on Cloudflare.

TUNNEL_NAME="${1:-po-test}"
APP_HOSTNAME="${2:-}"
WS_HOSTNAME="${3:-}"
S3_HOSTNAME="${4:-}"

if ! command -v cloudflared >/dev/null 2>&1; then
  echo "ERROR: cloudflared not found. Install it first." >&2
  exit 1
fi

if [[ -z "$APP_HOSTNAME" ]]; then
  echo "Usage: $0 <tunnel-name> <app-hostname> [ws-hostname] [s3-hostname]" >&2
  echo "Example: $0 po-test app.example.com ws.example.com s3.example.com" >&2
  echo "Tip: If you pass app.<domain>, ws.<domain> and s3.<domain> default automatically." >&2
  exit 2
fi

# Derive defaults for ws/s3 when app-hostname is app.<domain>
ROOT_DOMAIN="$APP_HOSTNAME"
if [[ "$APP_HOSTNAME" == app.* ]]; then
  ROOT_DOMAIN="${APP_HOSTNAME#app.}"
fi

if [[ -z "$WS_HOSTNAME" ]]; then
  WS_HOSTNAME="ws.${ROOT_DOMAIN}"
fi

if [[ -z "$S3_HOSTNAME" ]]; then
  S3_HOSTNAME="s3.${ROOT_DOMAIN}"
fi

echo "[1/5] Logging into Cloudflare (browser approval may be required)..." >&2
if [[ -f "$HOME/.cloudflared/cert.pem" ]]; then
  echo "Already logged in (found ~/.cloudflared/cert.pem)." >&2
else
  cloudflared tunnel login
fi

echo "[2/5] Creating tunnel '$TUNNEL_NAME' (or reusing if it exists)..." >&2
if cloudflared tunnel list 2>/dev/null | grep -qE "\b${TUNNEL_NAME}\b"; then
  echo "Tunnel '$TUNNEL_NAME' already exists; skipping create." >&2
else
  cloudflared tunnel create "$TUNNEL_NAME"
fi

# Get tunnel UUID for this name.
TUNNEL_ID=""

# Used by the JSON-parsing snippet below.
export TUNNEL_NAME

# Preferred: JSON output (newer cloudflared)
if cloudflared tunnel list --output json >/dev/null 2>&1; then
  TUNNEL_ID="$(cloudflared tunnel list --output json | python3 - <<'PY'
import json,sys,os
name=os.environ.get('TUNNEL_NAME')
try:
  data=json.load(sys.stdin)
except Exception:
  raise SystemExit(3)
for t in data:
  if t.get('name')==name:
    print(t.get('id',''))
    raise SystemExit(0)
raise SystemExit(3)
PY
  )" || true
fi

# Fallback: parse table output (older cloudflared)
if [[ -z "$TUNNEL_ID" ]]; then
  TUNNEL_ID="$(cloudflared tunnel list 2>/dev/null | awk -v name="$TUNNEL_NAME" 'BEGIN{IGNORECASE=0} NR>1 && $2==name {print $1; exit 0} END{exit 3}')" || true
fi

if [[ -z "$TUNNEL_ID" ]]; then
  echo "ERROR: Could not determine tunnel ID for '$TUNNEL_NAME'." >&2
  echo "Try: cloudflared tunnel list" >&2
  exit 3
fi

CRED_FILE="$HOME/.cloudflared/${TUNNEL_ID}.json"
CONF_DIR="$HOME/.cloudflared"
CONF_FILE="$CONF_DIR/config.yml"

if [[ ! -f "$CRED_FILE" ]]; then
  echo "ERROR: credentials file not found at $CRED_FILE" >&2
  echo "Check cloudflared login/create output." >&2
  exit 4
fi

echo "[3/5] Creating DNS routes:" >&2
echo "- $APP_HOSTNAME -> tunnel $TUNNEL_NAME" >&2
echo "- $WS_HOSTNAME  -> tunnel $TUNNEL_NAME" >&2
echo "- $S3_HOSTNAME  -> tunnel $TUNNEL_NAME" >&2
cloudflared tunnel route dns "$TUNNEL_NAME" "$APP_HOSTNAME"
cloudflared tunnel route dns "$TUNNEL_NAME" "$WS_HOSTNAME"
cloudflared tunnel route dns "$TUNNEL_NAME" "$S3_HOSTNAME"

echo "[4/5] Writing config: $CONF_FILE" >&2
mkdir -p "$CONF_DIR"
cat > "$CONF_FILE" <<EOF
tunnel: ${TUNNEL_ID}
credentials-file: ${CRED_FILE}

ingress:
  - hostname: ${APP_HOSTNAME}
    service: http://localhost:3000
  - hostname: ${WS_HOSTNAME}
    service: http://localhost:8787
  - hostname: ${S3_HOSTNAME}
    service: http://localhost:9000
  - service: http_status:404
EOF

echo "[5/5] Starting tunnel: cloudflared tunnel run $TUNNEL_NAME" >&2
echo "Tip: run this in a separate terminal, or install as a service." >&2
cloudflared tunnel run "$TUNNEL_NAME"
