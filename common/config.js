// Shared configuration for CUgaming. CommonJS, dependency-free.
// The VPS deploy is Linux + Docker; this file is also used by the CLI on the host.

const path = require("path");
const os = require("os");
const fs = require("fs");

function env(name, def) {
  const v = process.env[name];
  return v === undefined || v === "" ? def : v;
}
function int(name, def) {
  const v = env(name, def);
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? def : n;
}

// Data dir: on the VPS this is a bind-mounted volume under /data; on the host
// the CLI/launcher use the same base. Respect CUGAMING_DATA first, then /data.
function dataDir() {
  const explicit = process.env.CUGAMING_DATA;
  if (explicit) return explicit;
  // In containers we run as root and use /data; on the host fall back to home.
  if (process.getuid && process.getuid() === 0 && fsSafe("/data")) return "/data";
  return path.join(os.homedir(), ".cugaming");
}
function fsSafe(p) {
  try { return require("fs").existsSync(p); } catch { return false; }
}

function platform() {
  // Best-effort: this box is the Docker host (Linux VPS target).
  if (process.platform === "win32") return "windows";
  if (process.platform === "linux") return "linux";
  return process.platform;
}

const cfg = {
  platform: platform(),
  dataDir: dataDir(),
  // Container / service names (must match docker-compose.yml)
  serviceName: "cugaming",
  mediaService: "mediamtx",
  dockerNetwork: "cugaming_default",
  // Backend API
  apiHost: env("CUGAMING_API_HOST", "api"),
  apiPort: int("CUGAMING_API_PORT", 8790),
  // MediaMTX
  mediaHost: env("CUGAMING_MEDIA_HOST", "mediamtx"),
  mediaRtspPort: int("CUGAMING_MEDIA_RTSP", 8554), // game -> server
  mediaHlsPort: int("CUGAMING_MEDIA_HLS", 8888),    // browser (HLS) out
  mediaWebrtcPort: int("CUGAMING_MEDIA_WEBRTC", 8889), // browser (WebRTC) out
  mediaApiPort: int("CUGAMING_MEDIA_API", 9997),    // mediaMTX management API
  // Dashboard public port (forwarded to host on VPS for browser access)
  dashboardPort: int("CUGAMING_DASHBOARD_PORT", 3000),
  // Security
  dashboardUser: env("CUGAMING_USER", "admin"),
  dashboardPass: env("CUGAMING_PASS", "changeme"),
  sessionUrlSalt: env("CUGAMING_SESSION_SALT", "cugaming"),
  // Defaults for new sessions
  defaults: {
    width: 1280, height: 720, fps: 60, bitrate: "4M", codec: "libx264",
    cpuLimit: "0", memLimit: "0", gpu: "auto",
    mouseSensitivity: 1.0,
  },
};

cfg.apiBaseUrl = `http://${cfg.apiHost}:${cfg.apiPort}`;
cfg.data = {
  keys: path.join(cfg.dataDir, "keys.json"),
  sessions: path.join(cfg.dataDir, "sessions.json"),
  settings: path.join(cfg.dataDir, "settings.json"),
  uploads: path.join(cfg.dataDir, "uploads"),
  games: path.join(cfg.dataDir, "games"),
  saves: path.join(cfg.dataDir, "saves"),
};

module.exports = { cfg, env, int, dataDir, platform };
