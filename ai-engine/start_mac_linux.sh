#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ ! -x ".venv/bin/python" ]]; then
  echo "Run ./setup_mac_linux.sh first."
  exit 1
fi
echo "Starting BOKAN local engine at http://127.0.0.1:8765"
echo "Keep this terminal open while using the AI workspace."
exec .venv/bin/python -m uvicorn server:app --host 127.0.0.1 --port 8765
