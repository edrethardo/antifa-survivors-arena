// Antifa Survivors — ROUND 6 verification: podium bosses, districts, ending.
//
// Loads the real scripts against the same browser stub as the other tests, then
// drives the 60 Hz loop by hand and deterministically exercises every round-6
// mechanic:
//   1. the two podium bosses (Der Redner / Die Funktionärin) spawn with the
//      RIGHT role + distinct data, and the Redner's amplifier sub-target comes
//      with him (hittable, in the enemy list, not counted as a mob)
//   2. while his amplifier is INTACT the Redner summons; once it is BROKEN the
//      summons stop (the core round-6 mechanic) — measured as a clean delta
//      with the wave-spawner frozen so the signal isn't drowned
//   3. destroying the amplifier clears g.amplifier (the live reference)
//   4. the Funktionärin's coordination field actually buffs nearby minions
//      (suitBuff + buffArmor + buffDmg + regen) — the round-6 buff mechanic
//   5. defeating a NON-FINAL boss advances the district (stage increments)
//   6. defeating the FINAL boss ends the run with a real VICTORY
//      (mode "ended", ended "victory", alive true, bosses tallies correct)
//   7. the published window.__state reflects all of the above
//
// Run:  node test_round6.js
"use strict";
const fs = require("fs");
const path = require("path");

// --- minimal browser stubs (same shape as test_round5.js) -------------------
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
let canvasEl;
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
let docListeners = {}, winListeners = {};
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

// helpers
const liveEnemies = () => world.enemies.filter((e) => !e.dead).length;
const liveMobs = () => world.enemies.filter((e) => !e.dead && e.type !== "boss" && e.type !== "amplifier").length;
const liveBoss = () => world.enemies.filter((e) => e.type === "boss" && !e.dead);
const liveAmp = () => world.enemies.filter((e) => e.type === "amplifier" && !e.dead);
// freeze the normal wave-spawner so a summon delta reads cleanly.
function freezeWave() { world.spawnTimer = 999; }
// tick until a predicate holds (or we give up) — the run can pause on a
// level-up choice panel for a frame, so a fixed tick count isn't enough.
function tickUntil(pred, maxTicks) {
  let n = 0;
  while (n < (maxTicks || 600)) { tick(1); n++; if (pred()) return n; }
  return n;
}

console.log("== Antifa Survivors — round-6 verification ==");
loadScript("js/data.js");
loadScript("js/audio.js");
loadScript("js/game.js");
const dbg = winStub.ANTIFA_DEBUG;
const world = dbg.state;
const CFG = winStub.ANTIFA; // the declared data (TUNING etc.)

// boot to a running state
tick(1);
dbg.startRun(true);
tick(30);

// ---------------------------------------------------------------------------
// 1. Der Redner: podium boss with the right role + his amplifier sub-target
// ---------------------------------------------------------------------------
freezeWave();
const redner = dbg.spawnBossNow(1); // district 1 -> Der Redner (boss1)
tick(1);
check("Der Redner spawns as a podium boss (type boss, role redner)",
  redner && redner.type === "boss" && redner.role === "redner",
  "role=" + (redner && redner.role));
check("Redner's amplifier sub-target is in the enemy list (weapon-hittable)",
  liveAmp().length === 1, "amps=" + liveAmp().length);
check("Redner's amplifier deals no damage (dmg 0) — a target, not a mob",
  liveAmp().length && liveAmp()[0].dmg === 0, "amp dmg=" + (liveAmp()[0] && liveAmp()[0].dmg));
check("__state.bosses.spawned is 1 after the Redner walked in",
  winStub.__state.bosses.spawned === 1, "spawned=" + winStub.__state.bosses.spawned);
check("__state.enemies excludes the amplifier (counts hostiles, not the sub-target)",
  winStub.__state.enemies === liveEnemies() - liveAmp().length,
  "__state.enemies=" + winStub.__state.enemies + " (live=" + liveEnemies() + ", amps=" + liveAmp().length + ")");

// ---------------------------------------------------------------------------
// 2. INTACT amplifier -> the Redner summons (measured synchronously — the
//    summon pushes minions straight into g.enemies; a tick after would let
//    the player's own weapons clear them before we could count them).
// ---------------------------------------------------------------------------
freezeWave();
{
  const before = liveMobs();
  dbg.triggerRednerSummon();
  const after = liveMobs(); // same synchronous moment — no tick yet
  check("intact amplifier -> the Redner is summoning minions",
    after - before >= 4, "non-boss " + before + "->" + after + " (+" + (after - before) + ")");
}
// tidy the summoned mob so later sections run on a clean board
for (const e of world.enemies) if (e.type !== "boss" && e.type !== "amplifier") e.dead = true;
tick(2);

// ---------------------------------------------------------------------------
// 3. BREAKING the amplifier halts the summons + clears the live reference
// ---------------------------------------------------------------------------
{
  const amp = world.amplifier;
  check("the Redner's amplifier is still the live g.amplifier", !!amp && !amp.dead);
  dbg.damageEnemy(amp, 99999); // break it through the real damage path
  tickUntil(() => world.amplifier === null, 240);
  check("destroying the amplifier clears g.amplifier (live reference)",
    world.amplifier === null, "amplifier=" + (world.amplifier ? "present" : "gone"));
  check("the amplifier is no longer in the enemy list once destroyed",
    liveAmp().length === 0, "amps=" + liveAmp().length);
}
// now the summon trigger must be a no-op. Force the cleared state exactly the
// way updateBosses does (g.amplifier = null) so the test is deterministic —
// it exercises the guard (amplifier gone -> no summon) with no live-tick race.
{
  freezeWave();
  world.amplifier = null; // updateBosses' cleared state
  const before = liveMobs();
  const ret = dbg.triggerRednerSummon(); // should be a no-op
  const after = liveMobs();
  check("BROKEN amplifier -> the Redner no longer summons (the core mechanic)",
    ret === 0 && after - before <= 2, "trigger ret=" + ret + ", non-boss " + before + "->" + after + " (+" + (after - before) + ")");
}
// tidy again
for (const e of world.enemies) if (e.type !== "boss" && e.type !== "amplifier") e.dead = true;
tick(2);

// ---------------------------------------------------------------------------
// 4. defeating a NON-FINAL boss advances the district (stage increments)
// ---------------------------------------------------------------------------
const stageBefore = world.stage;
{
  const boss = liveBoss()[0];
  check("a Redner is on stage before we kill it", !!boss && boss.role === "redner");
  dbg.damageEnemy(boss, 99999); // kill the (non-final) district-1 Redner
  tickUntil(() => winStub.__state.stage > stageBefore || winStub.__state.mode !== "running", 240);
}
check("defeating the district-1 boss advanced to district 2",
  world.stage === stageBefore + 1, "stage " + stageBefore + "->" + world.stage);
check("__state.bosses.defeated is 1 after the first podium kill",
  winStub.__state.bosses.defeated === 1, "defeated=" + winStub.__state.bosses.defeated);
check("__state.stage reflects the district the run is now in",
  winStub.__state.stage === world.stage, "stage=" + winStub.__state.stage);

// ---------------------------------------------------------------------------
// 5. Die Funktionärin: the coordination-field buff mechanic
//    Fully isolated: no ticks, no movement, no contact, no weapons — we call
//    the internal applyBuffs() on demand so the aura is measured in
//    isolation (the update loop would let the player's weapons kill the test
//    minion before we could read the regen).
// ---------------------------------------------------------------------------
const STAGES = CFG.TUNING.bosses.length;
const funk = dbg.spawnBossNow(world.stage);
const isFunk = funk && funk.role === "funktion";
check("the next podium boss is Die Funktionärin (role funktion)", isFunk,
  "role=" + (funk && funk.role));
if (isFunk) {
  // clear every non-boss enemy so only our test minion (and the boss) exist
  for (const e of world.enemies) if (e.type !== "boss") e.dead = true;
  // drop one plain minion right on her (well inside the 260 px buff radius)
  const mk = (dx, dy) => ({
    key: "goon", type: "brawler",
    x: funk.x + dx, y: funk.y + dy, vx: 0, vy: 0, ix: 0, iy: 0,
    baseSpeed: 40, speed: 40, hp: 40, maxHp: 60, dmg: 5, r: 12, xp: 1,
    color: "#1f4fd8", seed: 1, dead: false, iFrame: 0,
    fireTimer: 0, disoriented: 0, stagger: 0, slow: 0, accDebuff: 0, suitBuff: 0,
  });
  const m1 = mk(12, 12);
  world.enemies.push(m1);
  // one pass of the aura: buff fields must land
  dbg.applyBuffsOnce();
  check("the Funktionärin's aura buffs nearby minions (suitBuff set)",
    m1.suitBuff === 1, "suitBuff=" + m1.suitBuff);
  check("buffed minions gain flat damage reduction (buffArmor)",
    (m1.buffArmor || 0) > 0, "buffArmor=" + m1.buffArmor);
  check("buffed minions gain a damage boost (buffDmg)",
    (m1.buffDmg || 0) > 0, "buffDmg=" + m1.buffDmg);
  // several passes of the aura: a hurt buffed minion regains hp (regen 14/s)
  const hpBefore = m1.hp;
  for (let i = 0; i < 8; i++) dbg.applyBuffsOnce();
  check("the Funktionärin's aura regens hurt buffed minions",
    (!m1.dead && m1.hp > hpBefore), "hp " + hpBefore.toFixed(1) + "->" + m1.hp.toFixed(1));
  // tidy: the minion is a test-only entity, remove it from the board
  m1.dead = true;
}

// ---------------------------------------------------------------------------
// 6. defeating the FINAL boss ends the run with a real VICTORY
// ---------------------------------------------------------------------------
// walk each remaining district to the last one, then kill the final boss.
let cur = world.stage;
while (winStub.__state.mode === "running" && cur < STAGES) {
  const b = dbg.spawnBossNow(cur);      // the closing boss of district `cur`
  if (b) {
    dbg.damageEnemy(b, 99999);          // the (non-final) boss falls
    tickUntil(() => world.stage > cur || winStub.__state.mode !== "running", 240);
  }
  cur = world.stage;                   // we're now in the next district
}
const finalBoss = dbg.spawnBossNow(STAGES); // the final district's boss
check("the FINAL boss spawns on the last district",
  finalBoss && finalBoss.final === true, "final=" + (finalBoss && finalBoss.final));
const stageAtFinal = world.stage;
dbg.damageEnemy(finalBoss, 99999); // the final boss falls
tickUntil(() => winStub.__state.mode === "ended", 240);
check("defeating the final boss ends the run (mode ended)",
  winStub.__state.mode === "ended", "mode=" + winStub.__state.mode);
check("the run ended with a VICTORY (ended=victory)",
  winStub.__state.ended === "victory", "ended=" + winStub.__state.ended);
check("victory leaves the player alive (alive=true)", winStub.__state.alive === true,
  "alive=" + winStub.__state.alive);
check("victory stays at the final district (didn't advance past)",
  world.stage === stageAtFinal, "stage=" + world.stage + " (final district " + STAGES + ")");
check("boss tallies: every spawned boss was defeated over the full run",
  winStub.__state.bosses.defeated >= 1 && winStub.__state.bosses.spawned === winStub.__state.bosses.defeated,
  "spawned=" + winStub.__state.bosses.spawned + " defeated=" + winStub.__state.bosses.defeated);

// ---------------------------------------------------------------------------
// 7. final coherence: a published window.__state snapshot is well-formed
// ---------------------------------------------------------------------------
const stF = winStub.__state;
check("__state has every required contract field",
  ["mode", "alive", "kills", "level", "elapsed", "weapons", "enemies", "player", "autoplay", "audio"]
    .every((k) => k in stF),
  Object.keys(stF).join(","));
check("__state.ended is one of false|victory|death",
  [false, "victory", "death"].indexOf(stF.ended) >= 0, "ended=" + stF.ended);
check("__state.bosses is {spawned, defeated} ints",
  stF.bosses && Number.isInteger(stF.bosses.spawned) && Number.isInteger(stF.bosses.defeated));
check("player coords are finite (no NaN crash through the boss flow)",
  isFinite(stF.player.x) && isFinite(stF.player.y));

console.log("== done ==");
if (failures) { console.log(failures + " CHECK(S) FAILED"); process.exit(1); }
else { console.log("ALL ROUND-6 CHECKS PASSED"); process.exit(0); }
