# CUgaming game container — Xvfb virtual display + ffmpeg RTSP encoder.
# Runs one session; prints/streams the virtual desktop to MediaMTX over RTSP.
# Software rendering (Mesa llvmpipe / SwiftShader) is always available; NVIDIA
# accelerates when the host passes --gpus all and the toolkit is installed.
FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive
ENV DISPLAY=:0
ENV LIBGL_ALWAYS_SOFTWARE=1
ENV CUGAMING_W=1280
ENV CUGAMING_H=720
ENV CUGAMING_FPS=60
ENV CUGAMING_BITRATE=4M
ENV CUGAMING_MEDIA=mediamtx:8554
ENV CUGAMING_TOKEN=default

# Core: X server, encoder, input tool, GL software/driver libs, wine (opt-in use)
RUN apt-get update && apt-get install -y --no-install-recommends \
      xvfb x11-utils x11-xserver-utils ffmpeg xdotool \
      libgl1-mesa-dri libglx-mesa0 libglu1-mesa mesa-utils \
      ca-certificates curl procps tini \
    && rm -rf /var/lib/apt/lists/*

# Wine is heavy; install it so users can actually try Windows .exe launches.
# (Removed from latest layers only if size is a concern; kept for product realism.)
RUN dpkg --add-architecture i386 \
    && apt-get update && apt-get install -y --no-install-recommends \
      wine64 wine32 wine \
    && rm -rf /var/lib/apt/lists/* || true

# Node runtime for the input bridge
RUN curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY start.sh /app/start.sh
COPY demo.sh /app/demo.sh
COPY input-server.js /app/input-server.js
RUN chmod +x /app/start.sh /app/demo.sh

# Volumes: /games = uploaded .exe, /saves = persisted save data
VOLUME ["/games", "/saves"]

HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD pgrep -f ffmpeg >/dev/null && pgrep Xvfb >/dev/null || exit 1

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["/app/start.sh"]
