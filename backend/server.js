// CUgaming backend — dashboard API + session control.
// Dependency-free (Node built-ins only) so it runs anywhere Node >= 18.
// Routes are thin; the real work is in ../common/* which is unit-tested separately.
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { hmacSha256 } = require("../common/crypto");
const { cfg } = require("../common/config");
const { Store } = require("../common/store");
const { sign, verify, hashPassword, verifyPassword } = require("../common/crypto");
const {
  normalizeSessionName, newSessionRecord, sessionUrl,
} = require("../common/session");
const { launch } = require("./runners"); // pluggable: real docker or dry-run

// ---- server state ----
const store = new Store();
store.ensureUser(cfg.dashboardUser, cfg.dashboardPass);
const SECRET = store.getSecret();
const AUTH_TTL_MS = 8 * 3600 * 1000; // 8h dashboard sessions

// ---- body parsing ----
function readBody(req, limit = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > limit) { reject(new Error("body too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

// ---- auth: signed bearer token in Authorization header or ?t= ----
function authenticate(req) {
  const h = req.headers["authorization"] || "";
  let token = null;
  if (h.toLowerCase().startsWith("bearer ")) token = h.slice(7).trim();
  if (!token) { const u = new URL(req.url, "http://x"); token = u.searchParams.get("t"); }
  if (!token) return null;
  const payload = verify(token, SECRET);
  return payload || null;
}
function requireAuth(req) {
  const user = authenticate(req);
  if (!user || user.scope !== "dashboard") return null;
  return user;
}

// ---- helpers ----
function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
  res.end(body);
}
function sendStatic(res, file, ct) {
  const p = path.join(__dirname, "..", "web", "public", file);
  fs.readFile(p, (err, data) => {
    if (err) return json(res, 404, { error: "not found" });
    res.writeHead(200, { "Content-Type": ct || mime(file) });
    res.end(data);
  });
}
function mime(file) {
  if (file.endsWith(".js")) return "application/javascript";
  if (file.endsWith(".css")) return "text/css";
  if (file.endsWith(".html")) return "text/html";
  return "application/octet-stream";
}
// Serve a file under web/public with traversal protection. Session pages
// (session/<token>) are routed to session.html so the URL stays clean.
function serveWebAsset(res, rest) {
  let file = rest.replace(/^\/+/, "");
  if (!file || file === "session" || file.startsWith("session/")) file = "session.html";
  const base = path.join(__dirname, "..", "web", "public");
  const full = path.normalize(path.join(base, file));
  if (!full.startsWith(base)) return json(res, 403, { error: "forbidden" });
  fs.readFile(full, (err, data) => {
    if (err) return json(res, 404, { error: "not found" });
    res.writeHead(200, { "Content-Type": mime(safeFile(file)) });
    res.end(data);
  });
}
function safeFile(f) { return String(f); }


// ---- route handlers ----
async function handle(req, res) {
  const url = new URL(req.url, cfg.apiBaseUrl);
  const m = req.method;

  // CORS preflight
  if (m === "OPTIONS") {
    res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS", "Access-Control-Allow-Headers": "*" });
    return res.end();
  }

  // --- public ---
  if (m === "POST" && url.pathname === "/api/login") {
    const raw = await readBody(req);
    const { user, pass } = JSON.parse(raw || "{}");
    if (!store.checkUser(user, pass)) return json(res, 401, { error: "invalid credentials" });
    const token = sign({ user, scope: "dashboard" }, SECRET, AUTH_TTL_MS);
    return json(res, 200, { token, user });
  }
  if (m === "GET" && url.pathname === "/api/health") {
    return json(res, 200, { ok: true, sessions: store.listSessions().length, time: new Date().toISOString() });
  }

  // --- dashboard UI (open; session pages self-auth via token) ---
  if (m === "GET" && (url.pathname === "/" || url.pathname === "/ui" || url.pathname === "/ui/")) {
    return sendStatic(res, "index.html");
  }
  if (m === "GET" && url.pathname.startsWith("/ui/")) {
    return serveWebAsset(res, url.pathname.slice(4)); // strip "/ui"
  }

  // --- authenticated ---
  const user = requireAuth(req);
  if (!user) return json(res, 401, { error: "unauthorized" });

  if (m === "GET" && url.pathname === "/api/sessions") {
    const list = store.listSessions().map((s) => ({
      name: s.name, status: s.status, exe: s.exepath, profile: s.profile,
      url: sessionUrl({ token: s.token, baseUrl: publicBase(req) }).dashboard,
      created: s.created, started: s.started,
    }));
    return json(res, 200, { sessions: list });
  }

  // start a session
  if (m === "POST" && url.pathname === "/api/sessions") {
    const raw = await readBody(req);
    const body = JSON.parse(raw || "{}");
    let name;
    try { name = normalizeSessionName(body.name || body.exe || "game"); }
    catch (e) { return json(res, 400, { error: e.message }); }
    let rec = store.getSession(name);
    if (rec) {
      // allow clean restart: stop (best effort) then replace with a fresh record
      await launch.stop({ rec, store });
    }
    rec = newSessionRecord({ name, exe: body.exe, args: body.args, profile: body.profile, opts: body.config });
    const r = await launch.start({ rec, store, publicBase: publicBase(req) });
    if (!r.ok) return json(res, 500, { error: r.error, name });
    rec.status = "running"; rec.started = Date.now();
    store.putSession(rec);
    return json(res, 200, { session: publicView(rec, req) });
  }

  const stopMatch = url.pathname.match(/^\/api\/sessions\/([a-z0-9-]+)$/i);
  if (m === "DELETE" && stopMatch) {
    const rec = store.getSession(stopMatch[1]);
    if (!rec) return json(res, 404, { error: "not found" });
    const r = await launch.stop({ rec, store });
    if (!r.ok) return json(res, 500, { error: r.error });
    rec.status = "stopped"; rec.stopped = Date.now();
    store.putSession(rec);
    return json(res, 200, { ok: true, name: rec.name });
  }

  // --- cloudflare quick tunnel (authed) ---
  if (m === "POST" && url.pathname === "/api/tunnel/start") {
    const { start } = require("./cloudflare");
    const s = start({ url: publicBase(req) + "/ui" });
    return json(res, 200, s);
  }
  if (m === "GET" && url.pathname === "/api/tunnel") {
    const { status } = require("./cloudflare");
    return json(res, 200, status());
  }
  if (m === "DELETE" && url.pathname === "/api/tunnel") {
    const { stop } = require("./cloudflare");
    return json(res, 200, stop());
  }

  // --- session by token (self-authing: the token IS the credential) ---
  const tokMatch = url.pathname.match(/^\/api\/session\/([a-z0-9-]+)$/i);
  if (m === "GET" && tokMatch) {
    const rec = store.listSessions().find((s) => s.token === tokMatch[1]);
    if (!rec) return json(res, 404, { error: "unknown session" });
    return json(res, 200, { name: rec.name, status: rec.status, token: rec.token, config: rec.config, urls: publicView(rec, req).urls });
  }

  // --- input relay: browser -> backend -> game container's input server (:9700) ---
  const inMatch = url.pathname.match(/^\/api\/session\/([a-z0-9-]+)\/input$/);
  if (m === "POST" && inMatch) {
    const rec = store.listSessions().find((s) => s.token === inMatch[1]);
    if (!rec) return json(res, 404, { error: "unknown session" });
    const raw = await readBody(req, 8192);
    const ok = await relayInput(rec, raw);
    return json(res, ok ? 204 : 502, ok ? {} : { error: "input relay down" });
  }

  // --- settings ---
  // --- input relay helper ---
  function relayInput(rec, raw) {
    return new Promise((resolve) => {
      const host = `cugaming-game-${rec.name}`;
      const data = raw;
      const req2 = http.request({
        host, port: 9700, path: "/input", method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data), "x-cugaming-token": rec.token },
        timeout: 1500,
      }, (r) => { r.resume(); resolve(r.statusCode >= 200 && r.statusCode < 300); });
    req2.on("error", () => resolve(false));
    req2.on("timeout", () => { req2.destroy(); resolve(false); });
    req2.write(data); req2.end();
  });
}

  // --- settings ---
  if (m === "GET" && url.pathname === "/api/settings") {
    const settings = store.getSettings();
    const { detectGpu } = require("../common/session");
    return json(res, 200, { settings, gpu: gpuSnapshot() });
  }
  if (m === "PUT" && url.pathname === "/api/settings") {
    const raw = await readBody(req);
    const patch = JSON.parse(raw || "{}");
    return json(res, 200, { settings: store.setSettings(patch) });
  }

  // --- system / capabilities ---
  if (m === "GET" && url.pathname === "/api/capabilities") {
    return json(res, 200, { ...caps(), gpu: gpuSnapshot() });
  }

  return json(res, 404, { error: "unknown route" });
}

function publicView(rec, req) {
  const urls = sessionUrl({ token: rec.token, baseUrl: publicBase(req) });
  return {
    name: rec.name, status: rec.status, exe: rec.exe, profile: rec.profile,
    token: rec.token, urls,
    config: rec.config,
  };
}
function publicBase(req) {
  const host = req.headers["x-forwarded-host"] || req.headers["host"];
  const proto = req.headers["x-forwarded-proto"] || "http";
  return `${proto}://${host}`;
}

// --- capability reporting (never fake GPU) ---
function gpuSnapshot() {
  const { detectGpu } = require("../common/session");
  return detectGpu({ hasNvidia: process.env.CUGAMING_NVIDIA === "1", nvidiaDeviceCount: parseInt(process.env.CUGAMING_NVIDIA_DEVICES || "0", 10) });
}
function caps() {
  const os = require("os");
  return {
    arch: process.arch, platform: process.platform,
    cpu: os.cpus().length, mem: Math.round(os.totalmem() / 1e6) + "M",
    docker: process.env.CUGAMING_DOCKER === "1",
  };
}

// ---- boot ----
function boot() {
  const server = http.createServer(async (req, res) => {
    try { await handle(req, res); }
    catch (e) {
      // Never leak stack traces to clients; log to stdout only.
      console.error("req error:", e.message);
      json(res, 500, { error: "internal" });
    }
  });
  server.listen(cfg.apiPort, () => {
    console.log(`[cugaming] api on :${cfg.apiPort}, data=${cfg.dataDir}`);
  });
  return server;
}

module.exports = { boot, handle, publicView, sessionUrl };

if (require.main === module) boot();
