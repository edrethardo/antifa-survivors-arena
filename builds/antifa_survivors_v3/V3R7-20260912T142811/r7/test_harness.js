// Antifa Survivors — Round-4 headless verification harness.
//
// Loads the three real scripts (data/audio/game) against a minimal browser
// stub, then drives the game's own fixed-timestep loop by hand at a true 60 Hz
// (16.67 ms per tick). It checks:
//   1. title screen + ?autoplay=1 autostart within 1 s
//   2. the Nipster signature mechanic: a DISGUISED (hidden) nipster, once
//      revealed, converts an idle bystander into a hostile mook (state.nipsters
//      + a runtime counter)
//   3. the four new ally-side weapons actually fire (bloc summons, flyer
//      converts, sound applies CD reduction, flare strikes) via runtime counters
//      and appear in state.weapons
//   4. a long unattended run: the full state contract stays valid and coherent
//
// Run:  node test_harness.js
"use strict";

const fs = require("fs");
const path = require("path");

// ---------------------------------------------------------------------------
// Minimal browser stubs
// ---------------------------------------------------------------------------
function makeCtx() {
  const noop = () => {};
  return {
    canvas: null,
    fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", textAlign: "",
    textBaseline: "", lineCap: "round", shadowColor: "", shadowBlur: 0,
    globalAlpha: 1,
    setTransform: noop, save: noop, restore: noop, scale: noop, rotate: noop,
    translate: noop,
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    quadraticCurveTo: noop, bezierCurveTo: noop, arc: noop, ellipse: noop,
    arcTo: noop, rect: noop,
    fill: noop, stroke: noop, clip: noop, fillRect: noop, strokeRect: noop,
    fillText: noop, strokeText: noop,
    measureText: (s) => ({ width: (s ? s.length : 0) * 8 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    clearRect: noop, drawImage: noop,
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    putImageData: noop,
  };
}

let canvasEl, docListeners = {}, winListeners = {};
function makeCanvas() {
  if (canvasEl) return canvasEl; // idempotent: one shared element
  const el = {
    tagName: "CANVAS", width: 390, height: 844, style: {}, _listeners: {},
    addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
    removeEventListener() {},
    getContext() { if (!this._ctx) this._ctx = makeCtx(); return this._ctx; },
    getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height, x: 0, y: 0 }; },
  };
  canvasEl = el;
  return el;
}

const documentStub = {
  createElement: (t) => (t === "canvas" ? makeCanvas() : { style: {}, setAttribute: () => {} }),
  getElementById: (id) => { if (id === "game") { if (!canvasEl) makeCanvas(); return canvasEl; } return null; },
  body: { style: {}, appendChild: () => {}, removeChild: () => {} },
  head: { appendChild: () => {} },
  addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); },
  removeEventListener() {},
  hidden: false, visibilityState: "visible",
};

let perfNow = 0;
const performanceStub = { now: () => perfNow };

let rafCb = null;
const rafStub = (cb) => { rafCb = cb; return 1; };
const cancelRafStub = () => { rafCb = null; };

// Controllable timers (the game arms a real setTimeout for the autostart).
const timers = new Set();
function armTimer(fn, delay, isInterval) {
  const t = { fn, at: perfNow + (delay || 0), interval: isInterval ? (delay || 0) : 0 };
  timers.add(t);
  return 1;
}
function flushTimers() {
  for (const t of [...timers]) {
    if (t.at <= perfNow) {
      timers.delete(t);
      try { t.fn(); } catch (e) { console.error("timer err", e.message); }
      if (t.interval) { t.at = perfNow + t.interval; timers.add(t); }
    }
  }
}
const setTimeoutStub = (fn, d) => armTimer(fn, d, false);
const setIntervalStub = (fn, d) => armTimer(fn, d, true);
const clearTimeoutStub = () => {};
const clearIntervalStub = () => {};

const winStub = {
  document: documentStub,
  innerWidth: 390, innerHeight: 844, devicePixelRatio: 2,
  addEventListener(t, fn) { (winListeners[t] = winListeners[t] || []).push(fn); },
  removeEventListener() {},
  requestAnimationFrame: rafStub,
  cancelAnimationFrame: cancelRafStub,
  performance: performanceStub,
  location: { search: "?autoplay=1" },
  navigator: { userAgent: "node" },
  AudioContext: undefined, webkitAudioContext: undefined,
};

function loadScript(rel) {
  const code = fs.readFileSync(path.join(__dirname, rel), "utf8");
  const fn = new Function("window", "document", "performance", "requestAnimationFrame",
    "cancelAnimationFrame", "setTimeout", "setInterval", "clearTimeout", "clearInterval",
    "location", "navigator", "console", code);
  fn(winStub, documentStub, performanceStub, rafStub, cancelRafStub,
    setTimeoutStub, setIntervalStub, clearTimeoutStub, clearIntervalStub,
    winStub.location, winStub.navigator, console);
}

const TICK = 1000 / 60; // one 60 Hz tick
function tick(n) {
  for (let i = 0; i < n; i++) {
    perfNow += TICK;
    flushTimers();
    const cb = rafCb;
    rafCb = null;
    if (cb) cb(perfNow);
  }
  flushTimers();
}

let failures = 0;
function check(label, cond, detail) {
  const ok = !!cond;
  if (!ok) failures++;
  console.log((ok ? "  PASS " : "  FAIL ") + label + (detail ? "  [" + detail + "]" : ""));
  return ok;
}

// ===========================================================================
console.log("== Antifa Survivors — round-4 verification ==");
loadScript("js/data.js");
loadScript("js/audio.js");
loadScript("js/game.js");

const dbg = winStub.ANTIFA_DEBUG;
const world = dbg.state;

// 1. title screen
tick(1); // create __state + render title
const st0 = winStub.__state;
check("state contract exists at boot", !!st0 && typeof st0 === "object");
check("mode === 'title' before start", st0 && st0.mode === "title", st0 && st0.mode);
check("autoplay flag true (?autoplay=1)", st0 && st0.autoplay === true);

// autostart within 1 s
tick(60);
check("run auto-started within 1s (mode running)", winStub.__state.mode === "running", winStub.__state.mode);

// 2. Nipster: reveal + recruit
//    Let some organic bystanders populate, then place a DISGUISED nipster
//    exactly on a bystander with a short (0.5 s) lurk so it reveals while the
//    bystander is still there, then let it run a full 20 s to convert.
tick(300); // +5 s: bystanders accumulate
const bystandersBefore = world.bystanders.length;
check("organic bystanders exist before nipster test", bystandersBefore > 0, "bystanders=" + bystandersBefore);
let far = null, farD = -1;
for (const b of world.bystanders) {
  const d = Math.hypot(b.x - world.player.x, b.y - world.player.y);
  if (d > farD) { farD = d; far = b; }
}
let recruitBefore = world.npcRecruits || 0;
let revealedSeen = false;
if (far) {
  const n = dbg.spawnNipsterAt(far.x, far.y, 0.5);
  check("injected nipster is a real enemy entity", n != null && n.type === "nipster");
  for (let i = 0; i < 60 * 20; i++) { // up to 20 s
    tick(1);
    if (winStub.__state.nipsters && winStub.__state.nipsters.revealed > 0) revealedSeen = true;
    if ((world.npcRecruits || 0) > recruitBefore) break;
    if (winStub.__state.mode !== "running") break;
  }
}
const st2 = winStub.__state;
check("a nipster REVEALED (became a hostile brawler)", revealedSeen || (st2.nipsters && st2.nipsters.revealed > 0), "nipsters=" + JSON.stringify(st2.nipsters));
check("state.nipsters tracks hidden/revealed", st2.nipsters && typeof st2.nipsters.hidden === "number" && typeof st2.nipsters.revealed === "number");
const recruited = (world.npcRecruits || 0) - recruitBefore;
check("nipster converted an idle bystander into a hostile mook", recruited > 0, "recruits=" + recruited);
check("bystander count dropped by the conversion", world.bystanders.length < bystandersBefore, "before=" + bystandersBefore + " now=" + world.bystanders.length);

// 3. ally-side weapons fire
//    Grant each of the four round-4 weapons (via the real equip path) and
//    confirm each runtime counter advances + each weapon appears in state.
dbg.grantWeapon("bloc", 3);
dbg.grantWeapon("flyer", 2);
dbg.grantWeapon("sound", 2);
dbg.grantWeapon("flare", 2);
const cnt0 = dbg.counters;
// give real time: 12 s at 60 Hz (the level-up panel auto-picks during this)
for (let i = 0; i < 60 * 12; i++) {
  tick(1);
  if (winStub.__state.mode !== "running") break;
}
const cnt1 = dbg.counters;
const stW = winStub.__state;
console.log("  [dbg] weapons after grants:", stW.weapons.join(","));
check("Solidarity bloc summons allied figures", cnt1.npcSummons > cnt0.npcSummons, "summons " + cnt0.npcSummons + "->" + cnt1.npcSummons);
check("allied figures are present on screen", world.allies && world.allies.length > 0, "allies=" + (world.allies ? world.allies.length : 0));
check("Sound system applied cooldown reduction", cnt1.cdAuraTicks > cnt0.cdAuraTicks, "auraTicks " + cnt0.cdAuraTicks + "->" + cnt1.cdAuraTicks);
check("Flare struck random enemies", cnt1.flareStrikes > cnt0.flareStrikes, "flareStrikes " + cnt0.flareStrikes + "->" + cnt1.flareStrikes);
check("Flyer drop converted a weak enemy into an ally", cnt1.npcConversions > cnt0.npcConversions, "conversions " + cnt0.npcConversions + "->" + cnt1.npcConversions);
check("state.weapons lists the owned round-4 weapons",
  ["Solidarity Bloc", "Flyer Drop", "Sound System", "Flare"].every((n) => stW.weapons.indexOf(n) >= 0),
  stW.weapons.join(", "));

// 4. long unattended organic run
for (let i = 0; i < 60 * 30; i++) { // +30 s
  tick(1);
  if (winStub.__state.mode !== "running") break;
}
const st3 = winStub.__state;
check("still a coherent mode after long run", ["running", "ended"].indexOf(st3.mode) >= 0, st3.mode);
check("state: kills is a number", typeof st3.kills === "number", st3.kills);
check("state: enemies counts hostiles on screen", typeof st3.enemies === "number" && st3.enemies >= 0, st3.enemies);
check("state: player has finite coords", isFinite(st3.player.x) && isFinite(st3.player.y), st3.player.x.toFixed(0) + "," + st3.player.y.toFixed(0));
check("state: elapsed advanced well past 30 s", st3.elapsed > 30, st3.elapsed.toFixed(1) + "s");
check("state: audio object present", st3.audio && typeof st3.audio.playing === "boolean" && typeof st3.audio.muted === "boolean");
check("state: bystanders is a number", typeof st3.bystanders === "number", st3.bystanders);
check("state: passives array present", Array.isArray(st3.passives));
check("state: evolutions array present (empty until r5)", Array.isArray(st3.evolutions), st3.evolutions.join(","));
check("state: stage is a 1-based int", st3.stage >= 1, st3.stage);
check("state: ended is false/victory/death", st3.ended === false || st3.ended === "victory" || st3.ended === "death", String(st3.ended));
check("player survived long run or ended coherently (no crash)", st3.alive === true || st3.ended === "death" || st3.ended === "victory");

console.log("== done ==");
if (failures) {
  console.log(failures + " CHECK(S) FAILED");
  process.exit(1);
} else {
  console.log("ALL CHECKS PASSED");
  process.exit(0);
}
