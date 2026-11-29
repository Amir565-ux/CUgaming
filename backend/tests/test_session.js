// Unit tests for core session logic (pure JS, no network).
// Run: node --test backend/tests/
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { newSessionRecord, normalizeSessionName, detectGpu } = require(path.join(__dirname, "..", "..", "common", "session.js"));

test("newSessionRecord creates token and URLs", () => {
  const rec = newSessionRecord({ name: "test", exe: "demo.exe" });
  assert.ok(rec.token);
  assert.ok(rec.urls.dashboard);
  assert.strictEqual(rec.status, "created");
});

test("normalizes valid names", () => {
  assert.strictEqual(normalizeSessionName("Factorio-1"), "factorio-1");
});
test("rejects empty name", () => { assert.throws(() => normalizeSessionName("")); });
test("rejects too-long name", () => { assert.throws(() => normalizeSessionName("a".repeat(33))); });

test("detects software GPU when nvidia off", () => {
  const { devices, software, best } = detectGpu({ hasNvidia: false, nvidiaDeviceCount: 0 });
  assert.strictEqual(software, true);
  assert.strictEqual(best, "swiftshader");
  assert.deepStrictEqual(devices, []);
});

test("detects nvidia when flag on", () => {
  const { devices, software, best } = detectGpu({ hasNvidia: true, nvidiaDeviceCount: 1 });
  assert.strictEqual(software, true);
  assert.strictEqual(best, "nvidia");
  assert.strictEqual(devices.length, 1);
});
