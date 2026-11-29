// Game session lifecycle + URL construction. Pure logic (no docker calls here)
// so it is unit-testable on any machine. The backend calls runStart/runStop which
// shell out to docker on the VPS; in test/dev mode it uses a dry-run executor.
const crypto = require("crypto");
const { cfg } = require("./config");

const SESSION_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;

function normalizeSessionName(name) {
  const clean = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!clean) throw new Error("session name is empty");
  if (clean.length > 32) throw new Error("session name too long (max 32)");
  if (!SESSION_NAME.test(clean)) throw new Error("session name must start with a letter/digit");
  return clean;
}

// Public browser URL for a session. Two tiers:
//  - dashboard: the CUgaming web UI
//  - stream:    MediaMTX WebRTC source for this session's video
function sessionUrl({ token, baseUrl }) {
  const base = (baseUrl || cfg.apiBaseUrl).replace(/\/$/, "");
  return {
    dashboard: `${base}/ui/session/${token}`,
    stream: `http://${cfg.mediaHost}:${cfg.mediaWebrtcPort}/${token}`,
    hls: `http://${cfg.mediaHost}:${cfg.mediaHlsPort}/${token}`,
    path: `/session/${token}`,
  };
}

function newSessionRecord({ name, exe, args, profile, opts }) {
  const token = require("./crypto").sessionToken();
  const rec = {
    name,
    token,
    status: "created",
    exe: exe || null,
    args: args || [],
    profile: profile || null,
    // per-session config = global defaults + overrides
    config: { ...cfg.defaults, ...(opts || {}) },
    created: Date.now(),
    started: null,
    stopped: null,
  };
  rec.urls = sessionUrl({ token });
  return rec;
}

// Detect what GPU a container can actually use. We never fake availability:
//  - nvidia: nvidia-container-toolkit installed AND an nvidia-smi device present
//  - swiftshader/llvmpipe: always available (software)
//  - auto: pick nvidia if present else swiftshader
function detectGpu({ hasNvidia, nvidiaDeviceCount } = {}) {
  const nvidiaOk = !!hasNvidia && nvidiaDeviceCount > 0;
  return {
    devices: nvidiaOk ? [{ name: "NVIDIA", count: nvidiaDeviceCount, usable: true }] : [],
    software: true,
    best: nvidiaOk ? "nvidia" : "swiftshader",
  };
}

module.exports = {
  normalizeSessionName,
  sessionUrl,
  newSessionRecord,
  detectGpu,
  SESSION_NAME,
};
