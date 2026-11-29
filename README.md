# CUgaming — self-hosted remote gaming platform

## Overview
Self-hosted remote gaming with Docker Compose. From the CLI you start/stop/manage isolated game sessions, and a web dashboard lets you view and control them via a browser stream.

## Quick start (on the VPS)

1. `git clone https://github.com/yourname/cugaming.git`
2. `cd cugaming`
3. `./install.sh` (or run `docker compose up -d --build` manually)
4. Open `http://localhost:3000` in your browser
5. Login: `admin` / `changeme` (change in `.env` first)

## CLI commands

```
CUgaming Start <exe-path-or-game> [--name NAME] [--w 1280 --h 720 --fps 60] [--bitrate 4M] [--dry-run]
CUgaming Stop <session-name>
CUgaming List
CUgaming Status [name]
CUgaming Setting        # opens dashboard URL
CUgaming tunnel         # start Cloudflare Quick Tunnel + print public URL
CUgaming Help
```

## Settings (dashboard)

- Resolution (e.g. 1280x720)
- FPS cap (15–144)
- Bitrate (e.g. 4M)
- Mouse sensitivity (0.0–1.0)
- Mouse sensitivity
- Mouse sensitivity
- GPU mode (auto = swiftshader; nvidia = `--gpus all` in docker run)

## Security

- Session tokens are unguessable 20‑byte base58 strings.
- Dashboard login is HMAC‑signed; change `CUGAMING_USER`/`CUGAMING_PASS` before deploying.
- Game containers run with no host filesystem mount — only `/games` and `/saves` volumes are exposed.
- Cloudflare tunnel hides the API endpoint; the public URL is the only way in.

## Supported platforms

- **Windows**: any .exe (Wine + Xvfb + ffmpeg)
- **Linux**: native binaries or Wine
- **Mobile**: not yet (planned)

## Next steps

- Add mobile virtual controls (touch UI)
- Add real-time input (WebSocket) for multiplayer
- Harden auth (OAuth, 2FA)
- Write integration tests

```