#!/usr/bin/env bash
# CUgaming install script — run on the target Linux VPS.
# Copies the project into place, builds + starts the Docker stack.
set -euo pipefail

if [ "$EUID" -ne 0 ]; then echo "run as root (docker)"; exit 1; fi
if ! command -v docker >/dev/null; then echo "docker required"; exit 1; fi
if ! command -v node >/dev/null; then echo "node required"; exit 1; fi

APP=/opt/cugaming
mkdir -p "$APP"
cp -r ./* "$APP/"
cd "$APP"

# env defaults
cat > .env <<EOF
CUGAMING_USER=admin
CUGAMING_PASS=changeme
CUGAMING_NVIDIA=0
EOF
echo "NOTE: edit .env to set your CUGAMING_USER/CUGAMING_PASS before first start"

# nvidia detection (optional GPU acceleration)
if command -v nvidia-smi >/dev/null && nvidia-smi >/dev/null 2>&1; then
  sed -i 's/CUGAMING_NVIDIA=0/CUGAMING_NVIDIA=1/' .env
  echo "NVIDIA GPU detected -> CUGAMING_NVIDIA=1"
fi

docker compose up -d --build

echo
echo "CUgaming is running:"
echo "  API:            http://localhost:8790"
echo "  Web dashboard:  http://localhost:3000   (inside the compose network)"
echo "  Cloudflare URL: check 'docker logs cugaming_cflared_1' (trycloudflare.com)"
echo "  CLI:            node cli/cugaming.js Start <exe> --name <game>"
echo
echo "First login: admin / changeme  (change in .env)"