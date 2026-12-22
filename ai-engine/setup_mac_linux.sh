#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
PYTHON="${PYTHON:-python3.11}"
if ! command -v "$PYTHON" >/dev/null 2>&1; then
  echo "Python 3.11 not found. Install Python 3.11 and rerun this script."
  exit 1
fi
"$PYTHON" -m venv .venv
.venv/bin/python -m pip install --upgrade pip
.venv/bin/pip install -r requirements.txt
read -r -p "Install Demucs stem separation? This downloads a large PyTorch package [y/N] " answer
if [[ "$answer" =~ ^[Yy]$ ]]; then
  .venv/bin/pip install demucs
fi
echo
echo "Setup complete."
echo "Install Ollama separately, then run: ollama pull qwen2.5:7b-instruct"
