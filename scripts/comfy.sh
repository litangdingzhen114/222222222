#!/usr/bin/env bash
set -euo pipefail

COMFY_HOME="${STRAW_COMFY_HOME:-$HOME/.local/share/straw-studio}"
COMFY_VERSION="${STRAW_COMFY_VERSION:-0.50.0}"
COMFY_DIR="$COMFY_HOME/ComfyUI-$COMFY_VERSION"
VENV_DIR="$COMFY_HOME/venv"
RUNTIME_DIR="$COMFY_HOME/runtime"
HOST="${COMFY_HOST:-127.0.0.1}"
PORT="${COMFY_PORT:-8188}"

mkdir -p "$RUNTIME_DIR/input" "$RUNTIME_DIR/output" "$RUNTIME_DIR/temp" "$RUNTIME_DIR/user"

if [[ "${1:-start}" == "status" ]]; then
  if curl -fsS -m 2 "http://$HOST:$PORT/system_stats" >/dev/null 2>&1; then
    echo "running http://$HOST:$PORT"
    exit 0
  else
    echo "stopped"
    exit 1
  fi
fi

if [[ ! -f "$COMFY_DIR/main.py" || ! -x "$VENV_DIR/bin/python" ]]; then
  bash "$(dirname "$0")/setup-comfy.sh"
fi

exec "$VENV_DIR/bin/python" -u "$COMFY_DIR/main.py" \
  --listen "$HOST" \
  --port "$PORT" \
  --cpu \
  --disable-auto-launch \
  --disable-all-custom-nodes \
  --disable-api-nodes \
  --offline \
  --disable-product-tips \
  --input-directory "$RUNTIME_DIR/input" \
  --output-directory "$RUNTIME_DIR/output" \
  --temp-directory "$RUNTIME_DIR/temp" \
  --user-directory "$RUNTIME_DIR/user"
