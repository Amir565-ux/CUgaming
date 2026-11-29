// Tiny per-session input bridge. Listens on :9700 inside the game container and
// translates JSON input events into xdotool calls on the virtual display.
// The backend is the only client (docker-internal network); we never expose it.
const http = require("http");
const { execFile } = require("child_process");

const TOKEN = process.env.CUGAMING_TOKEN || "";
function xdo(args) {
  execFile("xdotool", args, { env: { ...process.env, DISPLAY: ":0" } }, () => {});
}

function apply(ev) {
  switch (ev.t) {
    case "move":            // absolute normalized 0..1 -> pixel move
      xdo(["mousemove", "--sync", String(Math.round(ev.x)), String(Math.round(ev.y))]); break;
    case "moverel":         // relative movement (pointer-locked)
      xdo(["mousemove_relative", "--sync", String(Math.round(ev.dx)), String(Math.round(ev.dy))]); break;
    case "click":
      xdo(["click", String(ev.button || 1)]); break;
    case "down":
      xdo(["mousedown", String(ev.button || 1)]); break;
    case "up":
      xdo(["mouseup", String(ev.button || 1)]); break;
    case "key":
      xdo(ev.down ? ["keydown", ev.key] : ["keyup", ev.key]); break;
    case "keytap":
      xdo(["key", ev.key]); break;
    case "text":
      xdo(["type", "--delay", "0", String(ev.text)]); break;
    case "release":         // release everything (disconnect safety)
      for (const b of [1, 2, 3]) xdo(["mouseup", String(b)]);
      break;
    default: break;
  }
}

const server = http.createServer((req, res) => {
  if (req.method !== "POST" || req.url !== "/input") { res.writeHead(404); return res.end(); }
  if (req.headers["x-cugaming-token"] !== TOKEN) { res.writeHead(401); return res.end(); }
  let body = "";
  req.on("data", (c) => { body += c; if (body.length > 4096) req.destroy(); });
  req.on("end", () => {
    try { const ev = JSON.parse(body || "{}"); if (Array.isArray(ev)) ev.forEach(apply); else apply(ev); }
    catch { /* ignore malformed */ }
    res.writeHead(204); res.end();
  });
});

server.listen(9700, () => console.log("[input] listening on :9700"));
