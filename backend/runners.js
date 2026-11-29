// Pluggable launch runners. `real` shells to docker on the VPS; `dryrun`
// validates and records state only (used by unit tests and `CUgaming Start --dry-run`).
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const { cfg } = require("../common/config");

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    try {
      const p = spawn(cmd, args, { ...opts, stdio: ["ignore", "pipe", "pipe"] });
      let out = "", err = "";
      p.stdout.on("data", (d) => (out += d));
      p.stderr.on("data", (d) => (err += d));
      p.on("close", (code) => resolve({ code, out, err }));
      p.on("error", (e) => resolve({ code: -1, err: String(e) }));
    } catch (e) {
      resolve({ code: -1, err: String(e) });
    }
  });
}

// Validate a Windows .exe before launch: must exist, be readable, and (if it's a
// real PE) not be a shell script. We do *not* mount the host fs into the game
// container — we copy the exe into a per-session volume instead.
function validateExe(exe) {
  if (!exe) return { ok: true, kind: "builtin" };
  let st;
  try { st = fs.statSync(exe); } catch { return { ok: false, reason: `not found: ${exe}` }; }
  if (!st.isFile()) return { ok: false, reason: "not a file" };
  let head = Buffer.alloc(0);
  try { const fd = fs.openSync(exe, "r"); head = Buffer.alloc(2); fs.readSync(fd, head, 0, 2, 0); fs.closeSync(fd); } catch {}
  const isPe = head.toString("latin1") === "MZ";
  const isShell = head[0] === 0x23 && head[1] === 0x21; // "#!"
  if (isShell) return { ok: false, reason: "shell script, not a Windows exe" };
  return { ok: true, kind: isPe ? "windows-exe" : "unknown", size: st.size };
}

function containerName(rec) { return `cugaming-game-${rec.name}`; }

// Build the docker run command for a game container.
function buildDockerRun(rec, gpu) {
  const cn = containerName(rec);
  const args = [
    "run", "-d", "--name", cn,
    "--network", cfg.dockerNetwork,
    "--restart", "no",
    "--memory", rec.config.memLimit || "2g",
    "--cpus", rec.config.cpuLimit || "2",
    "-v", `cugaming-games-${rec.name}:/games`,
    "-v", `cugaming-saves-${rec.name}:/saves`,
    "-e", "CUGAMING_SESSION=" + rec.name,
    "-e", "CUGAMING_MEDIA=" + `${cfg.mediaHost}:${cfg.mediaRtspPort}`,
    "-e", "CUGAMING_TOKEN=" + rec.token,
    "-e", `CUGAMING_W=${rec.config.width}`, "-e", `CUGAMING_H=${rec.config.height}`,
    "-e", `CUGAMING_FPS=${rec.config.fps}`, "-e", `CUGAMING_BITRATE=${rec.config.bitrate}`,
    "-e", "CUGAMING_GPU=" + gpu,
    "cugaming-game",
  ];
  if (gpu === "nvidia") {
    args.splice(4, 0, "--gpus", "all");
  }
  if (rec.exepath) args.push("/games/" + path.basename(rec.exepath));
  else args.push("/app/demo"); // built-in demo
  return { cmd: "docker", args };
}

const real = {
  async start({ rec, store, publicBase }) {
    const exe = validateExe(rec.exepath);
    if (!exe.ok) return { ok: false, error: exe.reason };
    const gpu = process.env.CUGAMING_NVIDIA === "1" ? "nvidia" : "swiftshader";
    const { cmd, args } = buildDockerRun(rec, gpu);
    const r = await run(cmd, args, { timeout: 60000 });
    if (r.code !== 0) return { ok: false, error: (r.err || r.out).slice(0, 400) };
    return { ok: true, container: containerName(rec) };
  },
  async stop({ rec, store }) {
    const cn = containerName(rec);
    const r = await run("docker", ["stop", "--time", "3", cn], { timeout: 30000 });
    // leave the volume so saves persist
    await run("docker", ["rm", "-f", cn], { timeout: 10000 });
    return { ok: r.code === 0 || /no such/i.test(r.err), error: r.err };
  },
};

const dryrun = {
  async start({ rec }) {
    const exe = validateExe(rec.exepath);
    if (!exe.ok) return { ok: false, error: exe.reason };
    return { ok: true, container: containerName(rec) + "-dry", dryRun: true };
  },
  async stop({ rec }) { return { ok: true, dryRun: true }; },
};

module.exports = {
  // pick by env: CUGAMING_DOCKER=1 -> real, else dryrun
  get launch() { return process.env.CUGAMING_DOCKER === "1" ? real : dryrun; },
  real, dryrun, buildDockerRun, validateExe, containerName,
};
