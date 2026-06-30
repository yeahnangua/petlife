#!/usr/bin/env bash
set -Eeuo pipefail

SERVER="root@8.136.33.158"
REMOTE_MOBILE_DIR="/srv/petlife/mobile"
REMOTE_ADMIN_DIR="/srv/petlife/admin"
REMOTE_MODEL_DIR="/srv/petlife/server/models/mobilenet-v2"
CADDYFILE="/etc/caddy/Caddyfile"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

log() {
  printf '\n[%s] %s\n' "$(date '+%H:%M:%S')" "$*"
}

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    printf 'Missing required command: %s\n' "$1" >&2
    exit 1
  fi
}

require_command npm
require_command ssh
require_command rsync

cd "$ROOT_DIR"

log "Building mobile site"
npm run build

log "Building admin site"
npm run build:admin

log "Preparing remote directories"
ssh "$SERVER" "mkdir -p '$REMOTE_MOBILE_DIR' '$REMOTE_ADMIN_DIR' '$REMOTE_MODEL_DIR'"

log "Uploading mobile dist to $SERVER:$REMOTE_MOBILE_DIR"
rsync -az --delete --progress "$ROOT_DIR/dist/" "$SERVER:$REMOTE_MOBILE_DIR/"

log "Uploading admin dist to $SERVER:$REMOTE_ADMIN_DIR"
rsync -az --delete --progress "$ROOT_DIR/admin/dist/" "$SERVER:$REMOTE_ADMIN_DIR/"

log "Uploading MobileNet model assets to $SERVER:$REMOTE_MODEL_DIR"
rsync -az --delete --progress "$ROOT_DIR/server/models/mobilenet-v2/" "$SERVER:$REMOTE_MODEL_DIR/"

log "Validating Caddy config"
ssh "$SERVER" "caddy validate --config '$CADDYFILE'"

log "Reloading Caddy"
ssh "$SERVER" "systemctl reload caddy"

log "Deployment complete"
