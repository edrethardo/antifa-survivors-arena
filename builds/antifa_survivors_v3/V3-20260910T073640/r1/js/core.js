// ===========================================================================
// core.js -- engine: fixed-timestep 60 Hz loop, input (keyboard + touch
// joystick), state contract, title screen, audio primitives.
// ===========================================================================
//  * Fixed timestep 60 Hz logic, decoupled from display refresh via a
//    time accumulator (deterministic, frame-rate independent).
//  * Input chosen at runtime: WASD + arrow keys on desktop, a virtual
//    joystick (drag anywhere on the canvas) on touch. Both are always
//    installed; the joystick simply stays idle until a touch starts.
//  * The state contract `window.__state` is refreshed every frame and holds
//    only values that are actually true on screen / actually owned.
//  * AudioContext is created lazily on the first user gesture (browsers block
//    audio until then); under ?autoplay=1 it is created immediately and
//    resumed as soon as the browser allows.
// ===========================================================================

const Core = (() => {
  "use strict";

  // ---- canvas ----------------------------------------------------------------
  const canvas = document.getElementById("game");
  if (!canvas) throw new Error("canvas#game not found");
  const ctx = canvas.getContext("2d");

  let Wpx = 390, Hpx = 844;   // portrait default (iPhone-ish)
  let DPR = 1;

  function layout() {
    DPR = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    Wpx = Math.max(240, Math.floor(window.innerWidth));
    Hpx = Math.max(320, Math.floor(window.innerHeight));
    canvas.width = Math.floor(Wpx * DPR);
    canvas.height = Math.floor(Hpx * DPR);
    canvas.style.width = Wpx + "px";
    canvas.style.height = Hpx + "px";
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  layout();
  window.addEventListener("resize", layout);

  // ---- state contract ---------------------------------------------------------
  const STATE = {
    mode: "title",        // "title" | "running" | "ended"
    alive: true,
    kills: 0,
    level: 1,
    elapsed: 0,
    weapons: [],
    enemies: 0,
    player: { x: 0, y: 0 },
    autoplay: false,
    audio: { playing: false, muted: false },
    ended: false,
  };
  // Publish immediately so game code that captures it at load time sees the
  // same object every frame update writes into.
  window.__state = STATE;

  // ?autoplay=1 -> the autoplay policy drives the run; otherwise player-driven.
  // Read via window.location first (robust in workers/sandboxes too).
  const loc = (typeof window !== "undefined" && window.location)
            || (typeof location !== "undefined" ? location : null);
  const qs = loc && loc.search ? loc.search : "";
  const autoplay = new URLSearchParams(qs).get("autoplay") === "1";

  // ---- audio -------------------------------------------------------------------
  let actx = null;
  let muted = false;

  function ensureAudio() {
    if (!actx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          actx = new AC();
          // master gain for SFX (music has its own chain in main.js)
          actx._sfxMaster = actx.createGain();
          actx._sfxMaster.gain.value = 0.6;
          actx._sfxMaster.connect(actx.destination);
        }
      } catch (_) { actx = null; }
    }
    return actx;
  }
  function resumeAudio() {
    if (actx && actx.state === "suspended") {
      const p = actx.resume();
      if (p && p.then) p.then(() => {});
    }
  }
  function setAudio(m) {
    muted = !!m;
    if (actx && actx._sfxMaster) actx._sfxMaster.gain.value = muted ? 0 : 0.6;
    STATE.audio.muted = muted;
  }
  // main.js calls Core.audio() and expects { ctx, ready(), muted() }
  function audio() {
    return {
      ctx: actx,
      ready: () => !!(actx && actx.state === "running"),
      muted: () => muted,
    };
  }
  function blip(freq, dur = 0.08, type = "square", vol = 0.15) {
    if (!actx || muted) return;
    const t = actx.currentTime;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(actx._sfxMaster);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur = 0.06, vol = 0.12, lp = 3000) {
    if (!actx || muted) return;
    const t = actx.currentTime;
    const len = Math.max(1, Math.floor(actx.sampleRate * dur));
    const buf = actx.createBuffer(1, len, actx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = actx.createBufferSource(); src.buffer = buf;
    const g = actx.createGain(); g.gain.value = vol;
    const f = actx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lp;
    src.connect(f); f.connect(g); g.connect(actx._sfxMaster);
    src.start(t);
  }
  function distortionCurve(amount) {
    const n = 256, c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = Math.tanh(amount * x);
    }
    return c;
  }

  // ---- input: keyboard ----------------------------------------------------------
  const keys = {};
  const KEYMAP = {
    KeyW: "up", ArrowUp: "up",
    KeyS: "down", ArrowDown: "down",
    KeyA: "left", ArrowLeft: "left",
    KeyD: "right", ArrowRight: "right",
  };
  window.addEventListener("keydown", (e) => {
    ensureAudio(); resumeAudio();
    if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = true; e.preventDefault(); }
    if (e.code === "Enter" || e.code === "Space") {
      e.preventDefault();
      if (mode === "title") { startRun(); return; }
      if (mode === "ended") { toTitle(); return; }
    }
    if (e.code === "KeyM") setAudio(!muted);
  });
  window.addEventListener("keyup", (e) => {
    if (KEYMAP[e.code]) keys[KEYMAP[e.code]] = false;
  });

  // ---- input: virtual joystick (drag anywhere on the canvas) --------------------
  const JOY_R = 64, JOY_DEAD = 14;
  let joy = null;  // null = inactive; {sx, sy, x, y, id} = active

  // returns null or {sx, sy, x, y} in canvas coords
  function getJoy() {
    if (!joy) return null;
    return { sx: joy.sx, sy: joy.sy, x: joy.x, y: joy.y };
  }

  // ---- touch on canvas (start + joystick) ---------------------------------------
  canvas.addEventListener("touchstart", (e) => {
    ensureAudio(); resumeAudio();
    if (mode === "title") { startRun(); e.preventDefault(); return; }
    if (mode === "ended") { toTitle(); e.preventDefault(); return; }
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    for (const t of e.changedTouches) {
      if (!joy) {
        joy = {
          id: t.identifier,
          sx: t.clientX - r.left,
          sy: t.clientY - r.top,
          x: t.clientX - r.left,
          y: t.clientY - r.top,
        };
      }
    }
  }, { passive: false });

  canvas.addEventListener("touchmove", (e) => {
    e.preventDefault();
    if (!joy) return;
    const r = canvas.getBoundingClientRect();
    for (const t of e.changedTouches) {
      if (t.identifier === joy.id) {
        joy.x = t.clientX - r.left;
        joy.y = t.clientY - r.top;
      }
    }
  }, { passive: false });

  function joyEnd(e) {
    for (const t of e.changedTouches) {
      if (joy && t.identifier === joy.id) { joy = null; }
    }
  }
  canvas.addEventListener("touchend", joyEnd);
  canvas.addEventListener("touchcancel", joyEnd);

  // mouse fallback for desktop (drag = joystick)
  let mouseDown = false;
  canvas.addEventListener("mousedown", (e) => {
    if (mode === "title") { startRun(); return; }
    if (mode === "ended") { toTitle(); return; }
    ensureAudio();
    const r = canvas.getBoundingClientRect();
    mouseDown = true;
    joy = { id: "mouse",
            sx: e.clientX - r.left, sy: e.clientY - r.top,
            x: e.clientX - r.left, y: e.clientY - r.top };
  });
  window.addEventListener("mousemove", (e) => {
    if (!mouseDown || !joy) return;
    const r = canvas.getBoundingClientRect();
    joy.x = e.clientX - r.left;
    joy.y = e.clientY - r.top;
  });
  window.addEventListener("mouseup", () => { mouseDown = false; joy = null; });

  // ---- run lifecycle -------------------------------------------------------------
  let mode = "title";
  let titleTimer = 0;

  // hooks registered by main.js
  let cbs = {};
  function setHooks(h) { cbs = Object.assign({}, cbs, h); }

  function startRun() {
    mode = "running";
    titleTimer = 0;
    STATE.mode = "running";
    STATE.alive = true;
    STATE.kills = 0;
    STATE.level = 1;
    STATE.elapsed = 0;
    STATE.enemies = 0;
    STATE.ended = false;
    if (cbs.onStartRun) cbs.onStartRun(autoplay);
  }
  function toTitle() {
    mode = "title";
    titleTimer = 0;
    STATE.mode = "title";
    STATE.alive = true;
    STATE.kills = 0;
    STATE.level = 1;
    STATE.elapsed = 0;
    STATE.enemies = 0;
    STATE.weapons = [];
    STATE.ended = false;
    if (cbs.onToTitle) cbs.onToTitle();
  }
  function endRun(why) {
    mode = "ended";
    STATE.mode = "ended";
    STATE.ended = why;
    STATE.alive = why !== "death";
    if (cbs.onEndRun) cbs.onEndRun(why);
  }
  function getMode() { return mode; }
  function setMode(m) { mode = m; STATE.mode = m; }

  // ---- title screen (canvas-drawn antifascist sticker) ----------------------------
  function drawTitle(t) {
    const w = Wpx, h = Hpx;
    ctx.fillStyle = "#0b0b0d";
    ctx.fillRect(0, 0, w, h);

    // faint crowd dots
    ctx.fillStyle = "rgba(255,255,255,0.03)";
    for (let i = 0; i < 80; i++) {
      const x = (i * 97.3) % w;
      const y = (i * 57.1) % h;
      ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
    }

    // sticker plate
    const cx = w / 2, cy = h * 0.34;
    const R = Math.min(w, h) * 0.3;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.06);
    // border
    ctx.fillStyle = "#111";
    ctx.beginPath();
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const rr = R + Math.sin(a * 16) * 4;
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#000";
    ctx.beginPath(); ctx.arc(0, 0, R * 0.93, 0, Math.PI * 2); ctx.fill();

    // three arrows pointing down-left
    ctx.strokeStyle = "#e11";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    for (let k = -1; k <= 1; k++) {
      const ox = k * R * 0.42;
      const oy = k * R * 0.42 * 0.6;
      ctx.beginPath();
      ctx.moveTo(ox + R * 0.28, oy - R * 0.28);
      ctx.lineTo(ox - R * 0.28, oy + R * 0.28);
      ctx.stroke();
      // arrowhead
      const hx = ox - R * 0.28, hy = oy + R * 0.28;
      ctx.beginPath();
      ctx.moveTo(hx, hy); ctx.lineTo(hx + R * 0.16, hy - R * 0.05);
      ctx.moveTo(hx, hy); ctx.lineTo(hx + R * 0.05, hy - R * 0.16);
      ctx.stroke();
    }

    // two flags (red + blue) crossed behind
    ctx.strokeStyle = "#444"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-R * 0.55, R * 0.55); ctx.lineTo(-R * 0.55, -R * 0.55); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(R * 0.55, R * 0.55); ctx.lineTo(R * 0.55, -R * 0.55); ctx.stroke();
    ctx.fillStyle = "#e11";
    ctx.beginPath();
    ctx.moveTo(-R * 0.55, -R * 0.55); ctx.lineTo(-R * 0.15, -R * 0.42);
    ctx.lineTo(-R * 0.15, -R * 0.12); ctx.lineTo(-R * 0.55, -R * 0.25); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#1a4fff";
    ctx.beginPath();
    ctx.moveTo(R * 0.55, -R * 0.55); ctx.lineTo(R * 0.15, -R * 0.42);
    ctx.lineTo(R * 0.15, -R * 0.12); ctx.lineTo(R * 0.55, -R * 0.25); ctx.closePath(); ctx.fill();

    // name
    ctx.rotate(0.06);
    ctx.fillStyle = "#e11";
    ctx.font = "900 " + Math.floor(R * 0.30) + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    try { ctx.letterSpacing = "2px"; } catch (_) {}
    ctx.fillText("ANTIFA", 0, -R * 0.02);
    ctx.fillStyle = "#fff";
    ctx.font = "900 " + Math.floor(R * 0.22) + "px system-ui, sans-serif";
    ctx.fillText("SURVIVORS", 0, R * 0.28);
    try { ctx.letterSpacing = "0px"; } catch (_) {}
    ctx.restore();

    // start prompt
    const pulse = 0.55 + 0.45 * Math.sin(t * 4);
    ctx.fillStyle = "rgba(255,255,255," + pulse + ")";
    ctx.font = "700 20px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("PRESS ENTER / SPACE  OR  TAP TO START", cx, h * 0.72);
    ctx.fillStyle = "rgba(255,255,255,0.4)";
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.fillText("MUTE: M   \u2022   DRAG TO MOVE", cx, h * 0.77);
  }

  // ---- fixed-timestep loop --------------------------------------------------------
  const STEP = 1 / 60;
  let acc = 0;
  let last = 0;
  let running = true;

  function frame(nowMs) {
    if (!running) return;
    if (!last) last = nowMs;
    let dt = (nowMs - last) / 1000;
    last = nowMs;
    if (dt > 0.25) dt = 0.25; // clamp after tab-sleep
    acc += dt;

    let stepped = false;
    while (acc >= STEP) {
      step(STEP);
      acc -= STEP;
      stepped = true;
    }
    if (stepped || true) render(performance.now() / 1000);
    updateState();
    requestAnimationFrame(frame);
  }

  function step(dt) {
    if (mode === "title") {
      titleTimer += dt;
      if (autoplay && titleTimer >= 1.0) {
        titleTimer = 0;
        startRun();
      }
    } else if (mode === "running") {
      if (cbs.tick) cbs.tick(dt);
    }
    // "ended": no logic, just hold
  }

  function render(t) {
    if (cbs.render) { cbs.render(t, mode); return; }
    if (mode === "title") drawTitle(t);
  }

  function updateState() {
    // keep audio state in sync
    if (cbs.musicActive) STATE.audio.playing = cbs.musicActive();
    STATE.audio.muted = muted;
    STATE.autoplay = autoplay;
    window.__state = STATE;
  }

  // ensure autoplay starts audio as soon as the browser allows
  if (autoplay) {
    const iv = setInterval(() => {
      if (actx && actx.state === "suspended") resumeAudio();
    }, 100);
    setTimeout(() => clearInterval(iv), 10000);
  }

  requestAnimationFrame(frame);

  // ---- exports (all in the return object; `Core` is in TDZ up to here) -----------
  return {
    ctx,
    canvas,
    keys,
    joy: getJoy,
    size: () => ({ w: Wpx, h: Hpx }),
    mode: getMode,
    setMode,
    startRun,
    toTitle,
    endRun,
    setHooks,
    isAutoplay: () => autoplay,
    ensureAudio,
    resumeAudio,
    setAudio,
    audio,
    blip,
    noise,
    distortionCurve,
    get audioCtx() { return actx; },
  };
})();
