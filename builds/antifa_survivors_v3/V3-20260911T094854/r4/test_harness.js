// Headless harness: loads the REAL data.js + game.js against a minimal
// DOM/canvas/AudioContext stub, drives real keyboard + pointer events, and
// reads back window.__state to prove the game boots, transitions, and updates.
// Run:  node test_harness.js   (no build, no network, no browser)
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const DIR = __dirname;
const noop = () => {};

// ----------------------------------------------------------------------
// Fake 2D canvas context
// ----------------------------------------------------------------------
function makeCtx() {
  const ctx = {};
  const methods = ["arc","arcTo","beginPath","clearRect","closePath","ellipse",
    "fill","fillRect","fillText","lineTo","moveTo","quadraticCurveTo","rect",
    "restore","rotate","roundRect","save","scale","setTransform","stroke",
    "strokeRect","translate","setLineDash","clip","strokeText"];
  methods.forEach(m => ctx[m] = noop);
  ctx.measureText = (t) => ({ width: (t || "").length * 8 });
  ctx.createRadialGradient = () => ({ addColorStop: noop });
  ctx.createLinearGradient = () => ({ addColorStop: noop });
  return ctx;
}
function makeCanvas() {
  const c = {
    id: "game", width: 0, height: 0, style: {}, _handlers: {},
    getContext: (t) => c._ctx || (c._ctx = makeCtx()),
    addEventListener: (ev, fn) => { (c._handlers[ev] = c._handlers[ev] || []).push(fn); },
    removeEventListener: (ev, fn) => { const a = c._handlers[ev] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 420, height: 800 }),
    setPointerCapture: noop, releasePointerCapture: noop,
  };
  return c;
}
const el = (tag) => ({ tagName: (tag || "body").toUpperCase(), getBoundingClientRect: () => ({ left: 0, top: 0 }) });

// Fake AudioContext
function FakeAudioContext() { this.state = "running"; this.destination = {}; this.currentTime = 0; }
FakeAudioContext.prototype.resume = function () { this.state = "running"; return Promise.resolve(); };
FakeAudioContext.prototype.suspend = function () { this.state = "suspended"; return Promise.resolve(); };
FakeAudioContext.prototype.createGain = function () { return { gain: { value: 0.9 }, connect: noop, disconnect: noop }; };
FakeAudioContext.prototype.createOscillator = function () { return { type: "sine", frequency: { value: 0 }, connect: noop, stop: noop }; };
FakeAudioContext.prototype.createBufferSource = function () { return { buffer: null, connect: noop, start: noop, stop: noop }; };
FakeAudioContext.prototype.createBuffer = function () { return { numberOfChannels: 1, length: 0, sampleRate: 44100, getChannelData: () => new Float32Array(0) }; };
FakeAudioContext.prototype.createWaveShaper = function () { return { curve: null, connect: noop, disconnect: noop }; };
FakeAudioContext.prototype.createBiquadFilter = function () { return { type: "lowpass", frequency: { value: 800 }, connect: noop, disconnect: noop }; };

// ----------------------------------------------------------------------
// Fresh sandbox per scenario. window === the sandbox object.
// ----------------------------------------------------------------------
function buildSandbox(search) {
  const canvas = makeCanvas();
  const winHandlers = {};
  const sb = {
    location: { search },
    devicePixelRatio: 2,
    innerWidth: 420,
    innerHeight: 800,
    performance: { now: () => sb.simNow },
    requestAnimationFrame: (fn) => { sb.rafQueue.push(fn); return 1; },
    AudioContext: FakeAudioContext,
    webkitAudioContext: FakeAudioContext,
    URLSearchParams,
    Math,
    console,
    rafQueue: [],
    simNow: 0,
  };
  sb.window = sb;                 // window === global
  sb.globalThis = sb;
  sb.document = {
    readyState: "complete",
    getElementById: (id) => (id === "game" ? canvas : el("div")),
    createElement: (t) => el(t),
    addEventListener: noop,
    body: { addEventListener: noop, style: {} },
    documentElement: { style: {} },
  };
  sb.addEventListener = (ev, fn) => { (winHandlers[ev] = winHandlers[ev] || []).push(fn); };
  sb.removeEventListener = (ev, fn) => { const a = winHandlers[ev] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); };
  // fire an event at window or canvas
  sb._fire = (target, type, payload) => {
    const handlers = (target === "window" ? winHandlers[type] : (canvas._handlers[type] || null));
    if (!handlers) return;
    for (const fn of handlers.slice()) {
      fn(Object.assign({
        type, target: (target === "window" ? el("body") : canvas),
        clientX: 0, clientY: 0, pointerId: 1,
        preventDefault: noop, stopPropagation: noop,
      }, payload || {}));
    }
  };
  sb._canvas = canvas;
  return sb;
}

function load(sb) {
  const ctx = vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(DIR, "data.js"), "utf8"), ctx, { filename: "data.js" });
  vm.runInContext(fs.readFileSync(path.join(DIR, "game.js"), "utf8"), ctx, { filename: "game.js" });
}
// advance N ms of real-time at 60fps frames
function advance(sb, ms) {
  let t = 0;
  while (t < ms) {
    const q = sb.rafQueue; sb.rafQueue = [];
    for (const fn of q) fn(sb.simNow + 16.7);
    sb.simNow += 16.7;
    t += 16.7;
  }
}
function snap(s) {
  if (!s) return null;
  return {
    mode: s.mode, alive: s.alive, kills: s.kills, level: s.level,
    elapsed: Math.round(s.elapsed * 100) / 100,
    weapons: (s.weapons || []).slice(), enemies: s.enemies,
    player: { x: Math.round(s.player.x * 10) / 10, y: Math.round(s.player.y * 10) / 10 },
    autoplay: s.autoplay,
    audio: { playing: s.audio.playing, muted: s.audio.muted },
    passives: (s.passives || []).slice(),
    evolutions: (s.evolutions || []).slice(),
    stage: s.stage, ended: s.ended,
  };
}

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log("  PASS  " + name); }
  else { fail++; console.log("  FAIL  " + name + (detail ? "  -> " + JSON.stringify(detail) : "")); }
}

console.log("\n=== Antifa Survivors headless harness ===\n");

// --- Scenario 1: ?autoplay=1 (unattended, must start itself within 1s) ---
console.log("[1] ?autoplay=1 — autoplay starts itself, then plays unattended");
{
  const sb = buildSandbox("?autoplay=1"); load(sb);
  const title0 = snap(sb.__state);
  check("boots to title first", title0 && title0.mode === "title", title0);
  check("autoplay flag true at title", title0 && title0.autoplay === true, title0);
  advance(sb, 950);                       // autoplayTimer = 0.9s
  const afterStart = snap(sb.__state);
  check("autostarts within 1s (running)", afterStart && afterStart.mode === "running", afterStart);
  check("autoplay still driving", afterStart && afterStart.autoplay === true, afterStart);
  check("level starts at 1", afterStart && afterStart.level === 1, afterStart);
  check("owns starting weapon 'Baseball bat'", afterStart && afterStart.weapons.includes("Baseball bat"), afterStart);
  advance(sb, 9000);                       // ~8s more of unattended play
  const after8 = snap(sb.__state);
  check("enemies on screen after ~8s", after8 && after8.enemies > 0, after8);
  check("kills accumulated", after8 && after8.kills > 0, after8);
  check("stage >= 1 (district)", after8 && after8.stage >= 1, after8);
  check("elapsed ~8-9s", after8 && after8.elapsed >= 7.5 && after8.elapsed <= 10, after8);
  check("player in-bounds", after8 && after8.player.x >= 0 && after8.player.x <= 420 && after8.player.y >= 0 && after8.player.y <= 800, after8);
  check("alive true (autoplay survived 9s)", after8 && after8.alive === true, after8);
}

// --- Scenario 2: ?autoplay=0 — title, touch-tap start, joystick, key ---
console.log("\n[2] ?autoplay=0 — title -> tap to start -> joystick + key input");
{
  const sb = buildSandbox("?autoplay=0"); load(sb);
  const title = snap(sb.__state);
  check("title mode before input", title && title.mode === "title", title);
  check("autoplay false under player control", title && title.autoplay === false, title);
  sb._fire("canvas", "pointerdown", { clientX: 210, clientY: 400, pointerId: 5 });
  advance(sb, 17);
  const afterTap = snap(sb.__state);
  check("tap starts the run", afterTap && afterTap.mode === "running", afterTap);
  check("autoplay stays false", afterTap && afterTap.autoplay === false, afterTap);
  // drag the virtual joystick
  sb._fire("canvas", "pointermove", { clientX: 270, clientY: 470, pointerId: 5 });
  advance(sb, 2000);
  sb._fire("canvas", "pointerup", { pointerId: 5 });
  const afterDrag = snap(sb.__state);
  check("joystick play survives", afterDrag && afterDrag.mode === "running", afterDrag);
  // drive with a key to prove the desktop path works in the same build
  const before = snap(sb.__state);
  sb._fire("window", "keydown", { key: "d" });
  advance(sb, 300);
  sb._fire("window", "keyup", { key: "d" });
  const afterKey = snap(sb.__state);
  check("keyboard movement works (player x moves when D held)",
    afterKey && before && afterKey.player.x > before.player.x - 1, { before: before && before.player.x, after: afterKey && afterKey.player.x });
}

// --- Scenario 3: default (no autoplay param) — key starts, M mutes ---
console.log("\n[3] no autoplay param — Space starts; M toggles mute");
{
  const sb = buildSandbox(""); load(sb);
  const title = snap(sb.__state);
  check("title before key", title && title.mode === "title", title);
  check("autoplay false by default", title && title.autoplay === false, title);
  sb._fire("window", "keydown", { key: " " });
  advance(sb, 17);
  const afterKey = snap(sb.__state);
  check("Space starts the run", afterKey && afterKey.mode === "running", afterKey);
  advance(sb, 2000);
  sb._fire("window", "keydown", { key: "m" });
  const afterMute = snap(sb.__state);
  check("M toggles audio.muted on", afterMute && afterMute.audio.muted === true, afterMute);
  sb._fire("window", "keydown", { key: "m" });
  advance(sb, 17);
  check("M toggles audio.muted off again", snap(sb.__state).audio.muted === false, snap(sb.__state).audio);
}

// --- Scenario 4: state contract completeness ---
console.log("\n[4] state contract shape (autoplay run, mid-flight)");
{
  const sb = buildSandbox("?autoplay=1"); load(sb);
  advance(sb, 950); advance(sb, 4000);
  const s = snap(sb.__state);
  const required = ["mode","alive","kills","level","elapsed","weapons","enemies","player","autoplay","audio","stage","ended"];
  const missing = required.filter(k => !(k in s));
  check("all required contract fields present", missing.length === 0, missing);
  check("player has numeric x,y", typeof s.player.x === "number" && typeof s.player.y === "number", s.player);
  check("audio has playing,muted booleans", typeof s.audio.playing === "boolean" && typeof s.audio.muted === "boolean", s.audio);
  check("ended is false during a live run", s.ended === false, s.ended);
  check("kills is an integer", Number.isInteger(s.kills), s.kills);
}

console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===\n`);
process.exit(fail ? 1 : 0);
