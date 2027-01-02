#!/usr/bin/env bash
set -euo pipefail

COMFY_HOME="${STRAW_COMFY_HOME:-$HOME/.local/share/straw-studio}"
COMFY_VERSION="${STRAW_COMFY_VERSION:-0.50.0}"
COMFY_DIR="$COMFY_HOME/ComfyUI-$COMFY_VERSION"
VENV_DIR="$COMFY_HOME/venv"
RUNTIME_DIR="$COMFY_HOME/runtime"

mkdir -p "$COMFY_HOME" "$RUNTIME_DIR/input" "$RUNTIME_DIR/output" "$RUNTIME_DIR/temp" "$RUNTIME_DIR/user"

if [[ ! -f "$COMFY_DIR/main.py" ]]; then
  echo "[setup-comfy] Downloading ComfyUI v$COMFY_VERSION..."
  curl --fail -sSL --retry 2 --max-time 180 \
    "https://codeload.github.com/Comfy-Org/ComfyUI/tar.gz/refs/tags/v$COMFY_VERSION" \
    -o "$COMFY_HOME/v$COMFY_VERSION.tar.gz"
  tar -xzf "$COMFY_HOME/v$COMFY_VERSION.tar.gz" -C "$COMFY_HOME"
fi

if [[ ! -x "$VENV_DIR/bin/python" ]]; then
  echo "[setup-comfy] Creating Python 3.12 venv..."
  uv venv --python 3.12 "$VENV_DIR"
fi

if ! "$VENV_DIR/bin/python" -c "import torch, PIL, aiohttp, scipy, av" >/dev/null 2>&1; then
  echo "[setup-comfy] Installing ComfyUI requirements..."
  uv pip install --python "$VENV_DIR/bin/python" -r "$COMFY_DIR/requirements.txt"
fi

echo "[setup-comfy] Ready: $COMFY_DIR ($("$VENV_DIR/bin/python" --version))"
