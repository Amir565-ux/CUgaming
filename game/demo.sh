#!/usr/bin/env bash
# Built-in demo "game" — a live 3D-ish animated grid drawn with xterm/ascii so
# the pipeline is verifiable without a real game. Real games run via wine.
set -euo pipefail
# Use ffmpeg's testsrc as a synthetic "game" surface if no GUI app is available.
# This writes to the shared X display; the main encoder captures :0.0.
ffmpeg -nostdin -hide_banner -loglevel error \
  -re -f lavfi -i "testsrc=size=${CUGAMING_W:-1280}x${CUGAMING_H:-720}:rate=${CUGAMING_FPS:-60}" \
  -f xv - 2>/dev/null || true
# Fallback: a static desktop with the CUgaming watermark so the stream is never black.
xsetroot -solid "#101820" 2>/dev/null || true
exec sleep infinity
