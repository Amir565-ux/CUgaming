// CUgaming dashboard frontend (vanilla JS). Communicates with the backend API.
const API = "http://localhost:8790"; // overridden by VITE_API_BASE at build time
let token = null;
let state = { sessions: [], tunnel: null };

async function api(method, p, body, auth = true) {
  const headers = auth ? { "Authorization": token ? `Bearer ${token}` : "" } : {};
  const init = { method, headers };
  if (body) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
  const res = await fetch(`${API}${p}`, init);
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = { text }; }
  return { status: res.status, json: data, ok: res.ok };
}
function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2500);
}
function statusPill(s) {
  return `<span class="pill ${s === "running" ? "running" : ""}">${s}</span>`;
}
function render() {
  const tb = document.getElementById("tbody");
  tb.innerHTML = state.sessions.map(s => `
    <tr>
      <td><strong>${escape(s.name)}</strong></td>
      <td>${statusPill(s.status)}</td>
      <td class="muted">${escape(s.exe || "demo")}</td>
      <td><a href="${s.urls.dashboard}" target="_blank">${s.urls.dashboard.split("/ui/")[1]?.slice(0,12)}...</a></td>
      <td>
        <button class="alt" onclick="doStop('${escapeHtml(s.name)}')">Stop</button>
        <button onclick="openInNew('${escapeHtml(s.urls.dashboard)}')">Open</button>
      </td>
    </tr>`).join("");
}
function escape(s) { return String(s || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
function escapeHtml(s) { return String(s).replace(/'/g, "\\'"); }
async function openInNew(u) { window.open(u, "_blank"); }
async function loadSessions() {
  const r = await api("GET", "/api/sessions");
  if (r.ok) state.sessions = r.json.sessions;
  render();
}
async function startSession() {
  const target = prompt("exe path or game name:");
  if (!target) return;
  const width = Number(document.getElementById("res").value.split("x")[0]) || 1280;
  const height = Number(document.getElementById("res").value.split("x")[1]) || 720;
  const r = await api("POST", "/api/sessions", {
    name: target, exe: target.endsWith(".exe") ? target : null,
    profile: target.endsWith(".exe") ? null : target,
    config: { width, height, fps: Number(document.getElementById("fps").value) || 60, bitrate: document.getElementById("bitrate").value || "4M" }
  });
  if (!r.ok) { toast("start: " + (r.json.error || "failed")); return; }
  toast("started " + r.json.session.name);
  await loadSessions();
}
async function doStop(name) {
  const r = await api("DELETE", `/api/sessions/${name}`);
  if (r.ok) toast("stopped " + name);
  await loadSessions();
}
async function saveSettings() {
  const patch = {
    resolution: document.getElementById("res").value,
    fps: document.getElementById("fps").value,
    bitrate: document.getElementById("bitrate").value,
    mouseSensitivity: document.getElementById("sens").value,
  };
  const r = await api("PUT", "/api/settings", patch);
  if (r.ok) toast("settings saved"); else toast("save failed");
}
async function doTunnel() {
  const r = await api("POST", "/api/tunnel/start");
  if (r.ok) {
    state.tunnel = r.json;
    document.getElementById("tunnelInfo").textContent = r.json.publicUrl ? `Tunnel: ${r.json.publicUrl} (cloudflare)` : "Tunnel starting...";
    toast(r.json.publicUrl ? "tunnel up" : "tunnel starting...");
  } else toast("tunnel failed: " + (r.json.lastError || ""));
}
async function login() {
  const r = await api("POST", "/api/login", { user: document.getElementById("user").value, pass: document.getElementById("pass").value }, false);
  if (!r.ok) { toast("bad credentials"); return; }
  token = r.json.token;
  document.getElementById("loginCard").style.display = "none";
  document.getElementById("app").style.display = "";
  await loadSessions();
  setInterval(loadSessions, 5000);
}
document.getElementById("loginBtn").onclick = login;
document.getElementById("newBtn").onclick = startSession;
document.getElementById("tunnelBtn").onclick = doTunnel;
document.getElementById("saveBtn").onclick = saveSettings;
