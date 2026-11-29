#!/usr/bin/env bash
# Per-session entry: start Xvfb, input server, launch game via wine/demo, encode to RTSP.
set -euo pipefail

W=${CUGAMING_W:-1280}
H=${CUGAMING_H:-720}
FPS=${CUGAMING_FPS:-60}
BITRATE=${CUGAMING_BITRATE:-4M}
MEDIA=${CUGAMING_MEDIA:-mediamtx:8554}
TOKEN=${CUGAMING_TOKEN:-default}
GPU=${CUGAMING_GPU:-swiftshader}
GAME="${1:-}"

echo "[session] display=${W}x${H}@${FPS} bitrate=${BITRATE} gpu=${GPU} token=${TOKEN:0:6}..."

# 1) virtual display
Xvfb :0 -screen 0 "${W}x${H}x24" -nolisten tcp +extension GLX +render -noreset &
XVFB_PID=$!
sleep 1

# 2) launch input server (listens on :9700)
node /app/input-server.js &
INPUT_PID=$!

# 3) launch the game
LAUNCH_PID=""
if [[ -n "$GAME" && -f "$GAME" ]]; then
  echo "[session] launching exe via wine: $GAME"
  WINEDEBUG=-all wine "$GAME" &
  LAUNCH_PID=$!
else
  echo "[session] no exe -> starting demo window"
  /app/demo.sh &
  LAUNCH_PID=$!
fi

# 4) encode display to MediaMTX over RTSP. x264 zero-latency, small GOP for
# low latency; webrtc path is published by mediamtx from this RTSP feed.
ffmpeg -nostdin -hide_banner -loglevel warning \
  -f x11grab -framerate "$FPS" -video_size "${W}x${H}" -i :0.0 \
  -c:v libx264 -preset ultrafast -tune zerolatency -profile:v baseline \
  -pix_fmt yuv420p -g "$FPS" -b:v "$BITRATE" -maxrate "$BITRATE" -bufsize "${BITRATE}" \
  -f rtsp -rtsp_transport tcp "rtsp://${MEDIA}/${TOKEN}" &
FFMPEG_PID=$!

# 5) wait for the encoder (and die if it crashes)
wait "$FFMPEG_PID"

cleanup() {
  echo "[session] shutting down"
  kill "$FFMPEG_PID" 2>/dev/null || true
  kill "$LAUNCH_PID" 2>/dev/null || true
  kill "$INPUT_PID" 2>/dev/null || true
  kill "$XVFB_PID" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup TERM INT