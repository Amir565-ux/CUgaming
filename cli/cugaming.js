#!/usr/bin/env node
// CUgaming CLI. Talks to the backend API (in docker) and drives it.
// Commands: Start | Stop | Setting | List | Status | Help
//   CUgaming Start <exe-or-game> [--name mygame] [--w 1280 --h 720 --fps 60] [--dry-run]
//   CUgaming Stop <session-name>
//   CUgaming Setting          # opens the dashboard URL (or prints it + tunnel)
//   CUgaming List             # list sessions
//   CUgaming Status [name]    # show live status + browser URL
//   CUgaming Help
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { cfg } = require("../common/config");

// The CLI runs on the Docker host; the API listens on the published port.
const API = process.env.CUGAMING_API_URL || `http://127.0.0.1:${cfg.dashboardPort}`;
const TOKEN = process.env.CUGAMING_TOKEN;

// Persist the dashboard bearer token so subsequent commands need not re-login.
const TOKEN_FILE = path.join(process.env.CUGAMING_DATA || path.join(os.homedir(), ".cugaming"), "cli-token");
function loadToken() {
  if (TOKEN) return TOKEN;
  try { return fs.readFileSync(TOKEN_FILE, "utf8").trim() || null; } catch { return null; }
}
function saveToken(t) { try { fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true }); fs.writeFileSync(TOKEN_FILE, t); } catch {} }

// Auto-login when creds are available (via env or a stored .env), else use cached token.
async function ensureAuth() {
  if (loadToken()) return;
  const user = process.env.CUGAMING_USER;
  const pass = process.env.CUGAMING_PASS;
  if (!user || !pass) return; // no creds -> 401, which the caller surfaces
  const r = await apiRaw("POST", "/api/login", { user, pass });
  if (r.status === 200 && r.json?.token) saveToken(r.json.token);
}

function apiRaw(method, p, body, headers = {}) {
  const host = API.replace(/^http:\/\//, "");
  const [h, port] = host.split(":");
  const data = body ? JSON.stringify(body) : null;
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: h, port: port || 80, method, path: p,
      headers: { "Content-Type": "application/json", ...(data ? { "Content-Length": Buffer.byteLength(data) } : {}), ...headers },
    }, (res) => {
      let out = "";
      res.on("data", (d) => (out += d));
      res.on("end", () => { try { resolve({ status: res.statusCode, json: out ? JSON.parse(out) : null, text: out }); } catch { resolve({ status: res.statusCode, json: null, text: out }); } });
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

async function api(method, p, body) {
  const t = loadToken();
  return apiRaw(method, p, body, t ? { Authorization: "Bearer " + t } : {});
}

async function cmdStart(args) {
  const flags = parseFlags(args);
  const target = flags._[0];
  if (!target) return fail("usage: CUgaming Start <exe-path-or-game> [--name NAME]");
  // Game-name -> known exe mapping (persisted profiles) — fall back to raw path.
  const body = {
    name: flags.name || target,
    exe: looksLikePath(target) ? target : null,
    profile: looksLikePath(target) ? null : target,
    args: flags.args || [],
    config: {
      ...(flags.w ? { width: +flags.w } : {}),
      ...(flags.h ? { height: +flags.h } : {}),
      ...(flags.fps ? { fps: +flags.fps } : {}),
    },
  };
  if (flags["dry-run"]) body["dry-run"] = true;
  const r = await api("POST", "/api/sessions", body);
  if (r.status === 200) {
    const s = r.json.session;
    ok(`session "${s.name}" started (status: ${s.status})`);
    ok(`browser URL: ${s.urls.dashboard}`);
    ok(`stop with:   CUgaming Stop ${s.name}`);
    return;
  }
  return fail(`start failed (${r.status}): ${r.json?.error || r.text}`);
}
async function cmdStop(name) {
  if (!name) return fail("usage: CUgaming Stop <session-name>");
  const r = await api("DELETE", `/api/sessions/${encodeURIComponent(name)}`);
  if (r.status === 200) return ok(`stopped "${name}"`);
  return fail(`stop failed (${r.status}): ${r.json?.error || r.text}`);
}
function parseFlags(a) {
  const f = { _: [] };
  for (let i = 0; i < a.length; i++) {
    const t = a[i];
    if (t.startsWith("--")) f[t.slice(2)] = a[++i] ?? true;
    else f._.push(t);
  }
  return f;
}
function looksLikePath(s) { return /\.exe$/i.test(s) || s.includes("/") || s.includes("\\"); }

async function main() {
  await ensureAuth();
  const [cmd, ...rest] = process.argv.slice(2);
  switch ((cmd || "help").toLowerCase()) {
    case "start": return cmdStart(rest);
    case "stop": return cmdStop(rest[0]);
    case "list": {
      const r = await api("GET", "/api/sessions");
      if (r.status !== 200) return fail(`list failed: ${r.json?.error || r.text}`);
      if (!r.json.sessions.length) return ok("no sessions");
      for (const s of r.json.sessions) ok(`${s.name}  [${s.status}]  ${s.url}`);
      return;
    }
    case "status": {
      const r = await api("GET", "/api/sessions");
      if (r.status !== 200) return fail("no API — is the stack running?");
      const all = r.json.sessions;
      const list = rest[0] ? all.filter((s) => s.name === rest[0]) : all;
      if (!list.length) return fail("session not found");
      for (const s of list) {
        console.log(`\n  ${s.name}  —  ${s.status}`);
        console.log(`  exe      : ${s.exe || "(builtin demo)"}`);
        console.log(`  browser  : ${s.url}`);
      }
      return;
    }
    case "setting": case "settings": {
      const r = await api("GET", "/api/sessions"); // just to reach the UI base
      const ui = `${API}/ui`;
      ok(`dashboard: ${ui}`);
      ok(`(on the VPS, open the Cloudflare Quick Tunnel URL instead — see 'CUgaming tunnel')`);
      return;
    }
    case "tunnel": {
      const r = await api("POST", "/api/tunnel/start");
      if (r.status !== 200) return fail(`tunnel: ${r.json?.lastError || "start"}`);
      ok(`tunnel ${r.json.up ? "up" : "starting"}`);
      if (r.json.publicUrl) ok(`public URL: ${r.json.publicUrl}`);
      else ok("URL pending — re-run 'CUgaming tunnel' once (trycloudflare prints it)");
      return;
    }
    case "help": default: printHelp();
  }
}

function ok(m) { console.log("\x1b[32m•\x1b[0m " + m); }
function fail(m) { console.error("\x1b[31m✗\x1b[0m " + m); process.exitCode = 1; }
function printHelp() {
  console.log(`CUgaming — self-hosted remote gaming platform

  CUgaming Start <exe-or-game> [--name N] [--w 1280 --h 720 --fps 60] [--dry-run]
  CUgaming Stop <session-name>
  CUgaming List
  CUgaming Status [name]
  CUgaming Setting      # print dashboard URL
  CUgaming tunnel       # start Cloudflare Quick Tunnel + print public URL
  CUgaming Help

Backend must be running (docker compose up). Set CUGAMING_API_URL / CUGAMING_TOKEN for non-default.`);
}
main().catch((e) => fail(String(e?.message || e)));
