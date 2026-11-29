FROM cloudflare/mediamtx:latest

# Runtime deps
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY config.yml /mediamtx/config.yml
CMD ["/usr/bin/mediamtx", "/mediamtx/config.yml"]