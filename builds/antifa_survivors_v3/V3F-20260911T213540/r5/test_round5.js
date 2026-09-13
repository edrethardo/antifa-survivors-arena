// Antifa Survivors — ROUND 5 verification: passives, elite→chest, evolutions.
//
// Loads the real scripts against the same browser stub as test_harness.js, then
// drives the 60 Hz loop by hand and deterministically exercises every round-5
// mechanic:
//   1. the six passives grant their stat effects through the real recalc() path
//   2. an elite walks in (spawnEliteNow) and drops a chest on death
//   3. opening a chest fires an evolution when a weapon is maxed + passive held
//   4. each of the five evolutions replaces its base weapon with the right
//      NEW-BEHAVIOUR weapon (sweep/firewall/orbitmulti/bigaura/mobilise)
//   5. Mass Mobilisation allies never expire (the lifetime-rule change)
//
// Run:  node test_round5.js
"use strict";
const fs = require("fs");
const path = require("path");

// --- minimal browser stubs (same shape as test_harness.js) -------------------
function makeCtx() {
  const noop = () => {};
  return {
    canvas: null, fillStyle: "", strokeStyle: "", lineWidth: 1, font: "",
    textAlign: "", textBaseline: "", lineCap: "round", shadowColor: "",
    shadowBlur: 0, globalAlpha: 1,
    setTransform: noop, save: noop, restore: noop, scale: noop, rotate: noop,
    translate: noop, beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    quadraticCurveTo: noop, bezierCurveTo: noop, arc: noop, ellipse: noop,
    arcTo: noop, rect: noop, fill: noop, stroke: noop, clip: noop,
    fillRect: noop, strokeRect: noop, fillText: noop, strokeText: noop,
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
  if (canvasEl) return canvasEl;
  const el = {
    tagName: "CANVAS", width: 390, height: 844, style: {}, _listeners: {},
    addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
    removeEventListener() {},
    getContext() { if (!this._ctx) this._ctx = makeCtx(); return this._ctx; },
    getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height, x: 0, y: 0 }; },
  };
  canvasEl = el; return el;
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
const timers = new Set();
function armTimer(fn, delay, isInterval) {
  const t = { fn, at: perfNow + (delay || 0), interval: isInterval ? (delay || 0) : 0 };
  timers.add(t); return 1;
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
const winStub = {
  document: documentStub,
  innerWidth: 390, innerHeight: 844, devicePixelRatio: 2,
  addEventListener(t, fn) { (winListeners[t] = winListeners[t] || []).push(fn); },
  removeEventListener() {},
  requestAnimationFrame: rafStub, cancelAnimationFrame: cancelRafStub,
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
    setTimeoutStub, setIntervalStub, () => {}, () => {},
    winStub.location, winStub.navigator, console);
}
const TICK = 1000 / 60;
function tick(n) {
  for (let i = 0; i < n; i++) {
    perfNow += TICK;
    flushTimers();
    const cb = rafCb; rafCb = null;
    if (cb) cb(perfNow);
  }
  flushTimers();
}
let failures = 0;
function check(label, cond, detail) {
  const ok = !!cond; if (!ok) failures++;
  console.log((ok ? "  PASS " : "  FAIL ") + label + (detail ? "  [" + detail + "]" : ""));
  return ok;
}

console.log("== Antifa Survivors — round-5 verification ==");
loadScript("js/data.js");
loadScript("js/audio.js");
loadScript("js/game.js");
const dbg = winStub.ANTIFA_DEBUG;
const world = dbg.state;
// The published window.__state is only republished once per frame (in render()),
// so to inspect a mutation the INSTANT it happens we read the live world object
// directly (the same one the game mutates). We validate the published __state
// once at the end, after a tick, to confirm the republish is faithful.
const live = world; // the live g object, mutated in place by the game
const CFG = winStub.ANTIFA; // the declared data (WEAPONS/PASSIVES/EVOLUTIONS/TUNING)
const liveEvolNames = () => Object.keys(live.evolutions)
  .map((k) => CFG.EVOLUTIONS[k].name);
const liveWeaponNames = () => live.weapons.map((w) => w.def.name);
const livePassiveNames = () => Object.keys(live.passives)
  .filter((k) => (live.passives[k] || 0) > 0)
  .map((k) => CFG.PASSIVES[k].name);

// boot to a running state
tick(1);
dbg.startRun(true);
tick(60); // let it run a moment

// ---------------------------------------------------------------------------
// 1. the six passives change derived stats through the real recalc path
// ---------------------------------------------------------------------------
const s0 = { ...world.player.stats };
dbg.grantPassive("toecaps", 1);
check("Steel Toecaps +damage", world.player.stats.dmg > s0.dmg, "dmg " + s0.dmg + "->" + world.player.stats.dmg);
dbg.grantPassive("shoes", 1);
check("Running Shoes +move speed", world.player.stats.speed > 1, "speed " + world.player.stats.speed);
dbg.grantPassive("mask", 1);
check("Black Bloc Mask +armour", world.player.stats.armor >= 1, "armor " + world.player.stats.armor);
dbg.grantPassive("affinity", 1);
check("Affinity Group +1 projectile", world.player.stats.ammo >= 2, "ammo " + world.player.stats.ammo);
dbg.grantPassive("adrenaline", 1);
check("Adrenaline -cooldown", world.player.stats.cd < 1, "cd " + world.player.stats.cd);
dbg.grantPassive("spray", 1);
check("Spray Paint +area size", world.player.stats.area > 1, "area " + world.player.stats.area);
check("all six passives are held (live state)",
  ["Steel Toecaps", "Running Shoes", "Black Bloc Mask", "Affinity Group", "Adrenaline", "Spray Paint"]
    .every((n) => livePassiveNames().indexOf(n) >= 0),
  livePassiveNames().join(", "));

// ---------------------------------------------------------------------------
// 2. an elite walks in and drops a chest on death
// ---------------------------------------------------------------------------
const chestsBefore = world.chests.length;
dbg.spawnEliteNow();
const elite = world.enemies[world.enemies.length - 1];
check("spawnEliteNow created an elite-marked entity", elite && elite.elite === true && elite.key === "elite");
check("elite is a hostile on-screen enemy", elite && !elite.dead && world.enemies.indexOf(elite) >= 0);
// kill the elite through the REAL dealDamage path (the one bricks/zones use)
// so its chest drop fires exactly like in a real game.
dbg.damageEnemy(elite, 99999);
check("elite death dropped a chest into the world", world.chests.length > chestsBefore, "chests " + chestsBefore + "->" + world.chests.length);
check("counters.chestsDropped advanced", dbg.counters.chestsDropped > 0, "dropped=" + dbg.counters.chestsDropped);

// ---------------------------------------------------------------------------
// 3. opening a chest fires an evolution (maxed weapon + held passive)
// ---------------------------------------------------------------------------
const evoBefore = live.evolutionsFired;
dbg.grantWeapon("bat", 8);     // maxed baseball bat
dbg.grantPassive("toecaps", 1); // its paired passive (already held, stack again)
dbg.openChestAt();            // the canonical chest-open trigger
check("opening a chest fired the Sweep evolution (bat+toecaps)",
  liveEvolNames().indexOf("Sweep") >= 0, "evolutions=" + liveEvolNames().join(","));
check("the bat was REPLACED by the Sweep weapon (new behaviour)",
  liveWeaponNames().indexOf("Sweep") >= 0 && liveWeaponNames().indexOf("Baseball Bat") < 0,
  liveWeaponNames().join(","));
check("counters.evolutionsFired advanced", dbg.counters.evolutionsFired > evoBefore, "fired=" + dbg.counters.evolutionsFired);

// ---------------------------------------------------------------------------
// 4. each of the other four evolutions fires with its own new behaviour
// ---------------------------------------------------------------------------
function evolve(weaponKey, passiveKey, evoName) {
  dbg.grantWeapon(weaponKey, 8);   // max the base weapon
  dbg.grantPassive(passiveKey, 1); // hold the paired passive
  dbg.openChestAt();               // chest triggers the evolution
  check("chest evolution: " + evoName,
    liveEvolNames().indexOf(evoName) >= 0 && liveWeaponNames().indexOf(evoName) >= 0,
    "evolutions=" + liveEvolNames().join(","));
}
evolve("molotov", "spray", "Firewall");            // Molotov + Spray Paint
evolve("banner", "affinity", "Bloc Formation");    // Banner + Affinity Group
evolve("megaphone", "adrenaline", "Sound Cannon"); // Megaphone + Adrenaline
evolve("bloc", "mask", "Mass Mobilisation");       // Solidarity bloc + Black bloc mask

// verify the evolved weapon instances carry the correct NEW type
const byType = (t) => world.weapons.find((w) => w.def.type === t);
check("Sweep uses the 'sweep' handler type", byType("sweep") && byType("sweep").def.type === "sweep");
check("Firewall uses the 'firewall' handler type", byType("firewall") && byType("firewall").def.type === "firewall");
check("Bloc Formation uses the 'orbitmulti' handler type", byType("orbitmulti") && byType("orbitmulti").def.banners >= 2);
check("Sound Cannon uses the 'bigaura' handler type", byType("bigaura") && byType("bigaura").def.radius > 60);
check("Mass Mobilisation uses the 'mobilise' handler type", byType("mobilise") && byType("mobilise").def.infinite === true);

// ---------------------------------------------------------------------------
// 5. Mass Mobilisation: its allies never expire (the lifetime-rule change)
// ---------------------------------------------------------------------------
// Let the mobilisation weapon summon, then run well past the 7 s bloc-expiry
// window and confirm the mobilisation-tagged allies are still alive.
const mobil = byType("mobilise");
if (mobil) {
  const mobBefore = world.allies.filter((a) => a.fromMobilisation).length;
  for (let i = 0; i < 60 * 10; i++) {
    tick(1);
    if (winStub.__state.mode !== "running") break;
  }
  const mobNow = world.allies.filter((a) => a.fromMobilisation);
  check("Mass Mobilisation allies survive past the 7 s expiry window",
    mobNow.length > mobBefore && mobNow.every((a) => a.permanent === true),
    "mobilisation allies " + mobBefore + "->" + mobNow.length);
} else {
  check("Mass Mobilisation allies survive past the 7 s expiry window", false, "no mobilise weapon");
}

// ---------------------------------------------------------------------------
// 6. final coherence: tick once so the per-frame republish runs, then confirm
//    the PUBLISHED window.__state (what the checker reads) reflects reality.
// ---------------------------------------------------------------------------
tick(1);
const stF = winStub.__state;
check("published __state.evolutions lists the five round-5 evolutions",
  stF.evolutions.length >= 5, "n=" + stF.evolutions.length + " -> " + stF.evolutions.join(","));
check("published __state.passives lists the six owned passives",
  stF.passives.length >= 6, "n=" + stF.passives.length + " -> " + stF.passives.join(","));
check("published __state.weapons includes the evolved weapons (base replaced)",
  stF.weapons.indexOf("Sweep") >= 0 && stF.weapons.indexOf("Firewall") >= 0,
  stF.weapons.join(","));
check("state mode is still coherent", ["running", "ended"].indexOf(stF.mode) >= 0, stF.mode);
check("player still has finite coords (no crash)", isFinite(stF.player.x) && isFinite(stF.player.y));

console.log("== done ==");
if (failures) { console.log(failures + " CHECK(S) FAILED"); process.exit(1); }
else { console.log("ALL ROUND-5 CHECKS PASSED"); process.exit(0); }
