#!/usr/bin/env bash
# Deploy main to the Raspberry Pi and verify the new code is really running.
#
#   ./deploy.sh                  # deploy to pi5
#   DEPLOY_HOST=other ./deploy.sh
#
# Steps: push main -> pull on Pi -> restart service -> wait until
# /api/status reports the local commit and the kiosk browser is back.
set -euo pipefail

HOST="${DEPLOY_HOST:-pi5}"
DIR="${DEPLOY_DIR:-Entwicklung/splitflap}"   # relative to remote $HOME
SERVICE="${DEPLOY_SERVICE:-splitflap}"
PORT="${DEPLOY_PORT:-8001}"
TIMEOUT="${DEPLOY_TIMEOUT:-60}"

cd "$(dirname "$0")"

fail() { echo "✗ $*" >&2; exit 1; }
step() { echo "→ $*"; }

# --- local checks ----------------------------------------------------------
[ "$(git rev-parse --abbrev-ref HEAD)" = "main" ] || fail "nicht auf main"
git diff --quiet && git diff --cached --quiet || fail "uncommittete Änderungen an versionierten Dateien"

LOCAL=$(git rev-parse --short HEAD)
step "Pushe main ($LOCAL)"
git push -q origin main

# --- remote update ---------------------------------------------------------
step "Aktualisiere $HOST:$DIR"
ssh -o ConnectTimeout=10 "$HOST" bash -s -- "$DIR" "$SERVICE" <<'REMOTE'
set -euo pipefail
cd "$HOME/$1"
if ! git diff --quiet || ! git diff --cached --quiet; then
    echo "✗ Pi hat lokale Änderungen – abgebrochen:" >&2
    git status --short >&2
    exit 1
fi
git pull -q --ff-only
sudo -n systemctl restart "$2"
REMOTE

# --- verify ----------------------------------------------------------------
step "Warte auf Server und Browser (max. ${TIMEOUT}s)"
deadline=$((SECONDS + TIMEOUT))
running="" browser=""
while [ $SECONDS -lt $deadline ]; do
    result=$(ssh -o ConnectTimeout=10 "$HOST" "curl -sf localhost:$PORT/api/status; echo; curl -sf localhost:$PORT/api/health" 2>/dev/null || true)
    running=$(printf '%s' "$result" | head -1 | python3 -c 'import json,sys; print(json.load(sys.stdin).get("build",{}).get("commit") or "")' 2>/dev/null || true)
    browser=$(printf '%s' "$result" | sed -n 2p | python3 -c 'import json,sys; print(json.load(sys.stdin).get("browser_alive"))' 2>/dev/null || true)
    if [ "$running" = "$LOCAL" ] && [ "$browser" = "True" ]; then
        echo "✓ $HOST läuft auf $LOCAL, Browser verbunden"
        exit 0
    fi
    sleep 2
done

[ "$running" = "$LOCAL" ] || fail "Server meldet Commit '${running:-keine Antwort}', erwartet $LOCAL (journalctl -u $SERVICE prüfen)"
fail "Server läuft auf $LOCAL, aber der Kiosk-Browser hat sich nicht wieder verbunden"
