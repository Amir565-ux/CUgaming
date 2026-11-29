// API client for the CUgaming dashboard.
// Uses the bearer token persisted by the CLI or set via localStorage.
import axios from "axios";

const API = process.env.VITE_API_BASE || "http://localhost:8790";

let token = typeof localStorage !== "undefined" ? localStorage.getItem("cg_token") : null;

export function setToken(t) { token = t; if (typeof localStorage !== "undefined") localStorage.setItem("cg_token", t); }
export function getToken() { return token; }
export function clearToken() { token = null; if (typeof localStorage !== "undefined") localStorage.removeItem("cg_token"); }

const client = axios.create({ baseURL: API });
client.interceptors.request.use((c) => {
  c.headers["Authorization"] = token ? `Bearer ${token}` : "";
  return c;
});

export function login(user, pass) { return client.post("/api/login", { user, pass }); }
export function health() { return client.get("/api/health"); }
export function sessions() { return client.get("/api/sessions"); }
export function startSession(body) { return client.post("/api/sessions", body); }
export function stopSession(name) { return client.delete(`/api/sessions/${encodeURIComponent(name)}`); }
export function settings() { return client.get("/api/settings"); }
export function updateSettings(patch) { return client.put("/api/settings", patch); }
export function capabilities() { return client.get("/api/capabilities"); }
export function tunnelStart() { return client.post("/api/tunnel/start"); }
export function tunnelStatus() { return client.get("/api/tunnel"); }
export function sessionByToken(token) { return client.get(`/api/session/${token}`); }
