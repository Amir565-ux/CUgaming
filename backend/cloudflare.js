// Cloudflare Quick Tunnel (trycloudflare.com) — no purchased domain needed.
// Runs `cloudflared tunnel --url http://localhost:PORT` as a child process,
// scrapes the public https URL it prints, and auto-restarts on crash.
// The public URL is what the CLI and dashboard surface to the user.
const { spawn } = require("child_process");
const { cfg } = require("../common/config");

let proc = null;
let state = { publicUrl: null, up: false, restarts: 0, lastError: null };

function extractUrl(text) {
  const m = String(text).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  return m ? m[0] : null;
}
function isAvailable() {
  try { require("child_process").execSync("cloudflared version", { stdio: "ignore" }); return true; }
  catch { return false; }
}

function start({ url = `http://localhost:${cfg.dashboardPort}`, onLog } = {}) {
  if (!isAvailable()) { state.lastError = "cloudflared binary not found"; return state; }
  if (proc) return state;
  state.restart = 0;
  const child = spawn("cloudflared", ["tunnel", "--no-autoupdate", "tunnel", "--url", url], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  proc = child;
  state.up = true;
  let buf = "";
  const onData = (d) => {
    buf += String(d);
    if (onLog) onLog(buf.slice(-4000));
    const u = extractUrl(buf);
    if (u && u !== state.publicUrl) { state.publicUrl = u; state.publicUrl = u; }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData); // cloudflared logs the URL to stderr
  child.on("close", (code) => {
    proc = null; state.up = false;
    state.lastError = `exited code=${code}`;
    // auto-reconnect up to 5x
    if (state.restart < 5) { state.restart += 1; setTimeout(() => start({ url, onLog }), 1500); }
  });
  child.on("error", (e) => { state.lastError = String(e); });
  return state;
}
function stop() {
  if (proc) { proc.kill(); proc = null; state.up = false; }
  return state;
}
function status() { return { ...state, available: isAvailable() }; }

module.exports = { start, stop, status, extractUrl, isAvailable };
