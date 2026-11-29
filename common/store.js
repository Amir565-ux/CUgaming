// Persistent JSON store with atomic writes. Sessions/config live under CUGAMING_DATA.
// No external deps: synchronous fs so the API stays deterministic and easy to test.
const fs = require("fs");
const path = require("path");
const { cfg } = require("./config");

function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); }

function readJson(p, def) {
  try {
    const raw = fs.readFileSync(p, "utf8");
    return JSON.parse(raw);
  } catch {
    return def;
  }
}
function writeJsonAtomic(p, obj) {
  ensureDir(path.dirname(p));
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, p); // atomic replace on POSIX
}

class Store {
  constructor() {
    this.keys = readJson(cfg.data.keys, { secretKey: "", users: {} });
    this.sessions = readJson(cfg.data.sessions, {});
    this.settings = readJson(cfg.data.settings, {});
  }
  // --- secret key (HMAC root for session/dashboard tokens) ---
  getSecret() {
    if (!this.keys.secretKey) {
      const { secretKey } = require("./crypto");
      this.keys.secretKey = secretKey();
      writeJsonAtomic(cfg.data.keys, this.keys);
    }
    return this.keys.secretKey;
  }
  // --- users ---
  ensureUser(user, pass) {
    if (!this.keys.users[user]) {
      const { hashPassword } = require("./crypto");
      this.keys.users[user] = hashPassword(pass);
      writeJsonAtomic(cfg.data.keys, this.keys);
    }
    return this.keys.users[user];
  }
  checkUser(user, pass) {
    const stored = this.keys.users[user];
    if (!stored) return false;
    const { verifyPassword } = require("./crypto");
    return verifyPassword(pass, stored);
  }
  // --- settings (global) ---
  getSettings() { return this.settings; }
  setSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    writeJsonAtomic(cfg.data.settings, this.settings);
    return this.settings;
  }
  // --- sessions (in-memory map name -> record; persisted to disk on change) ---
  listSessions() { return Object.values(this.sessions); }
  getSession(name) { return this.sessions[name] || null; }
  putSession(rec) {
    this.sessions[rec.name] = rec;
    writeJsonAtomic(cfg.data.sessions, this.sessions);
    return rec;
  }
  deleteSession(name) {
    delete this.sessions[name];
    writeJsonAtomic(cfg.data.sessions, this.sessions);
  }
}

module.exports = { Store, readJson, writeJsonAtomic, ensureDir };
