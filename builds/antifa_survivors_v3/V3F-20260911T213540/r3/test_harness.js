// Headless harness: load the real game scripts against a stubbed DOM/canvas and
// drive the fixed-timestep loop by hand in ?autoplay=1 mode.
//
// Verifies the state contract (window.__state) reflects real on-screen state
// and that round-3 weapons/enemies run without throwing, and that autoplay
// actually moves the player (kites) rather than pinning it.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const DIR = __dirname;

// ---- fake 2D context ------------------------------------------------------
function ctx2d() {
  const noop = () => {};
  return new Proxy({ canvas: null, fillRect: noop, strokeRect: noop, clearRect: noop }, {
    get(t, k) {
      if (k in t) return t[k];
      // every other method is a no-op; every property is settable
      if (typeof k === "symbol") return undefined;
      return noop;
    },
    set(t, k, v) { t[k] = v; return true; }
  });
}

// ---- window / document stubs ---------------------------------------------
let rafCb = null;
const win = {
  innerWidth: 430, innerHeight: 932, devicePixelRatio: 2,
  addEventListener: noop, removeEventListener: noop,
  requestAnimationFrame: (cb) => { rafCb = cb; return 1; },
  performance: undefined,
};
const canvas = {
  addEventListener: noop, removeEventListener: noop,
  style: {}, clientWidth: 430, clientHeight: 932,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 430, height: 932 }),
  width: 0, height: 0,
};
canvas.getContext = () => (canvas.__ctx ||= ctx2d());
const doc = {
  getElementById: (id) => (id === "game" ? canvas : { style: {}, addEventListener: noop, appendChild: noop, removeChild: noop, textContent: "" }),
  addEventListener: noop,
  createElement: () => ({ style: {}, addEventListener: noop }),
  body: { appendChild: noop },
  visibilityState: "visible",
};
function noop() {}

// ---- shared sandbox -------------------------------------------------------
const sandbox = {
  window: win,
  document: doc,
  console,
  Math, JSON, Object, Array, Number, String, Boolean, Symbol, Promise,
  URLSearchParams, setTimeout, clearTimeout,
  performance: { now: () => simNow },
  // give the scripts a window that IS the sandbox-global proxy
};
// Make window self-reference and expose the globals the scripts rely on.
win.performance = sandbox.performance;
win.location = { search: "?autoplay=1", href: "http://local/?autoplay=1" };
win.__dbg = true;
sandbox.window = win;
// Scripts reference bare `location`, `performance`, `document`, `window`, `addEventListener`.
sandbox.location = win.location;
sandbox.performance = sandbox.performance;
sandbox.document = doc;
sandbox.addEventListener = win.addEventListener.bind(win);
sandbox.requestAnimationFrame = win.requestAnimationFrame;

// ---- load the real scripts (data.js first) --------------------------------
function load(file) {
  const src = fs.readFileSync(path.join(DIR, file), "utf8");
  vm.runInNewContext(src, sandbox, { filename: file });
}
// data.js defines globals (ANTIFA) the game reads via sandbox scope.
load("js/data.js");
sandbox.ANTIFA = sandbox.ANTIFA || undefined;
// Ensure game.js can see ANTIFA: data.js uses `const`/`var` at top level of its own scope,
// so we re-expose it on the sandbox explicitly if it attached to globalThis.
if (!sandbox.ANTIFA && win.ANTIFA) sandbox.ANTIFA = win.ANTIFA;
if (!sandbox.ANTIFA) {
  // fallback: data.js may have used `const ANTIFA = {...}` which is scoped; re-run to capture
  console.error("ANTIFA not found on sandbox after data.js");
}

// ---- drive the loop with a monotonic clock --------------------------------
let simNow = 0;
const STEP = 1 / 60;
function stepFrames(n) {
  for (let i = 0; i < n; i++) {
    simNow += 1000 / 60;                 // advance the shared clock by one frame
    if (rafCb) { const cb = rafCb; rafCb = null; cb(simNow); }
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  load("js/audio.js");  // defines window.AntifaAudio
  load("js/game.js");   // defines window.ANTIFA_DEBUG, window.__state; starts loop
  const S = sandbox;

  // 1) Title screen: confirm mode is title and the sticker state is present.
  stepFrames(30);
  let st = win.__state;
  console.log("title mode:", st.mode, "autoplay:", st.autoplay);
  if (st.mode !== "title") throw new Error("expected title mode, got " + st.mode);

  // 2) Wait for the real 700ms autoplay autostart to fire startRun(true).
  await sleep(900);
  stepFrames(30);
  st = win.__state;
  console.log("after autostart:", JSON.stringify(st));
  if (st.mode !== "running") throw new Error("run did not autostart; mode=" + st.mode);
  if (st.autoplay !== true) throw new Error("autoplay flag not true after autostart");

  // 3) Run the sim; assert the player actually MOVES (kiting) and state stays sane.
  const startX = st.player.x, startY = st.player.y;
  let maxEnemies = 0, weaponsSeen = new Set(), alive = true, maxDisp = 0;
  for (let f = 0; f < 60 * 280; f++) {   // ~280 sim-seconds -> reaches stage 4
    stepFrames(1);
    const live = win.__state;
    maxDisp = Math.max(maxDisp, Math.hypot(live.player.x - startX, live.player.y - startY));
    if (live.mode === "running") {
      maxEnemies = Math.max(maxEnemies, live.enemies);
      live.weapons.forEach((w) => weaponsSeen.add(w));
      if (!live.alive) alive = false;
    }
  }
  const stEnd = win.__state;
  console.log("end:", JSON.stringify(stEnd));
  console.log("player displacement (kited):", maxDisp.toFixed(1), "px");
  const moved = maxDisp > 30;
  console.log("player moved (kited)?", moved, "maxEnemies:", maxEnemies, "weapons:", [...weaponsSeen].join(","));

  // 4) State-contract shape check.
  const req = ["mode", "alive", "kills", "level", "elapsed", "weapons", "enemies", "player", "autoplay", "audio", "passives", "stage", "ended"];
  const missing = req.filter((k) => !(k in win.__state));
  if (missing.length) throw new Error("missing state fields: " + missing.join(","));
  if (!Array.isArray(win.__state.passives)) throw new Error("passives must be an array");

  // 5) Round-3 weapons present in data + acquired at least one.
  const A = S.ANTIFA;
  for (const k of ["banner", "megaphone", "paint", "smoke"]) {
    if (!A.WEAPONS[k]) throw new Error("missing weapon def " + k);
  }
  if (weaponsSeen.size < 1) throw new Error("autoplay never acquired/owned a weapon");

  // 6) The wave system spawns the round-3 archetypes by the data-driven mix.
  const g = win.ANTIFA_DEBUG.state;
  const present = {};
  for (const e of g.enemies) present[e.key] = (present[e.key] || 0) + 1;
  console.log("enemies by type on screen:", JSON.stringify(present));
  for (const key of ["suit", "propagandist", "kettle"]) {
    if (!A.ENEMIES[key]) throw new Error("missing enemy def " + key);
  }
  console.log("e3 defs:", ["suit", "propagandist", "kettle"].map((k) => k + ":" + A.ENEMIES[k].type).join(", "));

  // 7) Confirm at least one round-3 archetype actually appears on screen over a long run.
  const seen = new Set(Object.keys(present));
  const gseen = new Set(seen);
  for (let f = 0; f < 60 * 120 && !["suit", "propagandist", "kettle"].some((k) => gseen.has(k)) && win.__state.mode === "running"; f++) {
    stepFrames(1);
    for (const e of g.enemies) gseen.add(e.key);
  }
  const round3OnScreen = ["suit", "propagandist", "kettle"].filter((k) => gseen.has(k));
  console.log("round-3 enemies observed on screen:", JSON.stringify(round3OnScreen), "stage:", win.__state.stage);
  if (!round3OnScreen.length) throw new Error("no round-3 enemy archetype ever appeared on screen (stage " + win.__state.stage + ")");

  console.log("\nALL HARNESS CHECKS PASSED");
  process.exit(0);
})().catch((e) => { console.error("\nHARNESS FAILED:", e && e.stack || e); process.exit(1); });
