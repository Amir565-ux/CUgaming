// CUgaming session view: remote play + input.
// Plays the stream (HLS low-latency via MediaMTX, native WebRTC stub) and sends
// pointer/keyboard input to the backend input relay which reaches the game container.
(() => {
  const API = "http://localhost:8790";
  const token = location.pathname.split("/session/")[1];
  const video = document.getElementById("video");
  const hud = document.getElementById("hudState");
  const connectEl = document.getElementById("connect");
  const connectMsg = document.getElementById("connectMsg");
  const startBtn = document.getElementById("startBtn");
  const lockHint = document.getElementById("lockHint");

  let sessionInfo = null;
  let hls = null;
  let pointerLocked = false;
  let isMobile = /Mobi|Android|iPhone|iPad|iPod|Touch/i.test(navigator.userAgent);

  async function set(msg, kind) {
    connectMsg.textContent = msg; connectMsg.className = kind || "";
  }
  async function loadSession() {
    const r = await fetch(`${API}/api/session/${token}`);
    if (!r.ok) { set("session not found", "bad"); return; }
    sessionInfo = await r.json();
    return sessionInfo;
  }

  // ---- stream ----
  function playHls(url) {
    const Hls = window.Hls;
    if (Hls && Hls.isSupported()) {
      hls = new Hls({ lowLatencyMode: true, backBufferLength: 0, liveSyncDurationCount: 1 });
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => { set("live", "ok"); connectEl.style.display = "none"; });
      hls.on(Hls.Events.ERROR, () => { set("stream error — refresh", "bad"); });
      return;
    }
    // native HLS (Safari)
    video.src = url;
    video.onloadedmetadata = () => { set("live", "ok"); connectEl.style.display = "none"; };
    video.onerror = () => { set("stream not supported", "bad"); };
  }

  async function startStream() {
    const r = await fetch(`${API}/api/capabilities`);
    const caps = r.ok ? (await r.json()) : {};
    const mediaHost = sessionInfo?.urls?.stream?.replace("http://", "").replace(/\/:.*/, "") || "localhost";
    const webrtcUrl = `http://${mediaHost}:8889/${token}`;
    const hlsUrl = `http://${mediaHost}:8888/${token}.m3u8`;

    // WebRTC offers the lowest glass-to-glass (~<1s) but needs SDP signaling +
    // STUN/TURN and a browser that supports WebRTC; keep HLS as the reliable,
    // universally-supported path (~2-3s latency) and expose WebRTC below.
    try { playHls(hlsUrl); } catch { set("no stream", "bad"); }

    // WebRTC opt-in (stub — wiring not implemented here; MediaMTX exposes :8889)
    startBtn.onclick = () => {
      set("WebRTC not wired — using HLS (reliable)", "warn");
    };
  }

  // ---- input ----
  function postInput(ev) {
    ev.t = ev.t || "key";
    fetch(`${API}/api/session/${token}/input`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Cugaming-Token": token },
      body: JSON.stringify([ev]),
    }).catch(() => {});
  }

  // pointer
  const stage = document.getElementById("stage");
  stage.addEventListener("mousedown", (e) => { if (!pointerLocked) stage.requestPointerLock(); postInput({ t: "mousedown", button: e.button }); });
  stage.addEventListener("mousemove", (e) => {
    if (pointerLocked) postInput({ t: "mousemove_rel", dx: e.movementX, dy: e.movementY });
    else postInput({ t: "mousemove", x: e.clientX, y: e.clientY });
  });
  window.addEventListener("mouseup", (e) => postInput({ t: "mouseup", button: e.button }));
  document.addEventListener("pointerlockchange", () => {
    pointerLocked = !!document.pointerLockElement;
    lockHint.style.display = pointerLocked ? "none" : "block";
    set(pointerLocked ? "locked" : "unlocked", pointerLocked ? "ok" : "warn");
  });
  document.addEventListener("pointerlockerror", () => { pointerLocked = false; });

  // keyboard
  window.addEventListener("keydown", (e) => {
    if (e.key === "g" || e.key === "G") { if (!pointerLocked) stage.requestPointerLock(); else document.exitPointerLock(); return; }
    if (e.key === "Escape") document.exitPointerLock();
    postInput({ t: "keydown", key: e.key });
  });
  window.addEventListener("keyup", (e) => postInput({ t: "keyup", key: e.key }));

  // disconnect safety: release all keys/buttons
  window.addEventListener("beforeunload", () => postInput({ t: "release" }));

  // ---- mobile controls ----
  const touchToggle = document.getElementById("touchToggle");
  const mobileControls = document.getElementById("mobileControls");
  if (isMobile) { touchToggle.style.display = "block"; }
  let touchOpen = false;
  touchToggle.onclick = () => { touchOpen = !touchOpen; mobileControls.classList.toggle("show", touchOpen); };

  const joyBase = document.getElementById("joyBase");
  const joyKnob = document.getElementById("joyKnob");
  let joyActive = false, joyCx = joyBase.offsetLeft + 70, joyCy = joyBase.offsetTop + 70;
  joyBase.addEventListener("touchstart", (e) => { joyActive = true; moveJoy(e.touches[0]); }, { passive: false });
  window.addEventListener("touchmove", (e) => { if (joyActive) { e.preventDefault(); moveJoy(e.touches[0]); } }, { passive: false });
  window.addEventListener("touchend", () => { joyActive = false; resetJoy(); });
  function moveJoy(t) {
    const r = joyBase.getBoundingClientRect();
    let x = Math.max(0, Math.min(140, t.clientX - r.left - 30));
    let y = Math.max(0, Math.min(140, t.clientY - r.top - 30));
    const dx = x - 70, dy = y - 70;
    const dist = Math.min(Math.hypot(dx, dy), 60);
    const ang = Math.atan2(dy, dx);
    joyKnob.style.left = `calc(50% + ${Math.cos(ang) * dist}px)`;
    joyKnob.style.top = `calc(50% + ${Math.sin(ang) * dist}px)`;
    postInput({ t: "mousemove_rel", dx: Math.cos(ang) * dist * 0.6, dy: Math.sin(ang) * dist * 0.6 });
  }
  function resetJoy() {
    joyKnob.style.left = "50%"; joyKnob.style.top = "50%";
    postInput({ t: "release" });
  }
  function btn(el, key, down) { return (e) => { e.preventDefault(); postInput({ t: down ? "keydown" : "keyup", key }); }; }
  const btnMap = [["btnA"," "],["btnB","Shift"],["btnX","e"],["btnY","q"]];
  btnMap.forEach(([id, key]) => {
    const el = document.getElementById(id);
    el.addEventListener("touchstart", btn(el, key, true), { passive: false });
    el.addEventListener("touchend", btn(el, key, false), { passive: false });
  });

  // boot
  (async () => {
    await loadSession();
    await startStream();
    startBtn.style.display = "inline-block";
  })();
})();
