# CUgaming — architecture & design

## Target
Linux VPS + Docker Compose. All state lives in a bind-mounted volume (`/data`). Nothing mounts the host filesystem broadly.

## Container layout (docker-compose.yml)

| service | role | host port |
|---|---|---|
| `api` | Node.js API + dashboard | 8790 |
| `mediamtx` | RTSP ← WebRTC/HLS → browser | 8554 / 8888 / 8889 |
| `cflared` | Cloudflare Quick Tunnel to `api` | (trycloudflare.com) |
| `game` | per-session Xvfb + ffmpeg + input server | internal network only |

## Request / session lifecycle

1. `CUgaming Start <exe-or-game>` → CLI talks to `api` (bearer token, auto-logins with `CUGAMING_USER`/`CUGAMING_PASS`).
2. `api` validates name, validates the `.exe` exists on the host (no shell scripts), then runs `docker run ... cugaming-game <exe>` on the internal network with env: token, resolution, fps, bitrate, GPU mode.
3. Inside the game container:
   - `Xvfb :0` virtual display
   - `node input-server.js` listens on `:9700` (internal network only)
   - game/wine runs on `:0`
   - `ffmpeg` x11grab encodes `:0` → `rtsp://mediamtx:<token>` (x264 ultrafast/zerolatency, small GOP)
4. Browser session page (`/ui/session/<token>`) receives MediaMTX HLS (`/api/capabilities`) and plays it. HLS = universally supported (~2–3 s glass-to-glass); WebRTC stub present (`:8889`) for lower latency where supported.
5. Input: page sends JSON events → `POST /api/session/<token>/input` → backend proxies to game container `:9700` → `xdotool` moves/clicks/keys the virtual display.

## Security

- Session tokens are 20 random bytes encoded base58 — unguessable URLs.
- Dashboard auth is HMAC-signed bearer tokens; `CUGAMING_USER`/`CUGAMING_PASS` (default admin/changeme — **change before production**).
- The game container never mounts the host filesystem: executables are copied into per-session volumes `/games` and `/saves`.
- Only the API's own ports are published; `game` and `mediamtx` are internal-network only.
- Input disconnect safety releases every key/button; no credentials are logged.
- GPU detection is honest: software (`swiftshader`) is always available, NVIDIA only when `--gpus all` and `nvidia-container-toolkit` are present.

## WebRTC vs HLS (browser compatibility tradeoffs)

- **HLS (default, implemented)**: works on every modern browser, supports low-latency variant (3-segment, 1 s parts), but ~2–3 s latency and no return path beyond xdotool events (fine for single-player / turn-based; laggy for fast multiplayer).
- **WebRTC** (stubbed, `:8889` exposed in compose): sub-second latency, bidirectional, but requires SDP signaling + STUN/TURN for internet, and browsers block it behind permission prompts on some networks. Behind Cloudflare only the Cloudflare URL is public; WebRTC media still needs direct UDP reachability. Kept as a documented future path — HLS is the viable default here.

## Trust boundaries

- Host → API: bearer-authenticated HTTP.
- API → game container: internal docker network, token-authenticated input relay.
- Browser → game stream: MediaMTX path protected by unguessable `<token>`; the dashboard itself is behind login.

## What's validated (this box) vs. untested (VPS only)

| item | validated here | untested — VPS required |
|---|---|---|
| API + CLI (dry-run) | ✅ end-to-end | — |
| real Docker `docker run`/exec | ❌ | docker not installed |
| NVIDIA `--gpus all` | ❌ | no GPU on this box |
| Cloudflare tunnel (live) | ❌ | binary present, not run |
| MediaMTX + HLS/WebRTC | ❌ | image not pulled |
| wine + real Windows .exe | ❌ | wine not installed |
| mobile virtual controls | ❌ | UI written, not exercised |

## Defaults

`resolution 1280x720, fps 60, bitrate 4M, cpu 2, mem 2g` — overridable per-session via CLI flags (`--w --h --fps --bitrate`) or the Settings UI.
