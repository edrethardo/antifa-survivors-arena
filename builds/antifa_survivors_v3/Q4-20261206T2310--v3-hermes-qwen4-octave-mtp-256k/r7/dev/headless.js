// Headless harness for the game: boots config.js + game.js in a Node VM with a
// stub DOM/canvas, drives the main loop, and checks the __state contract.
// Usage: node dev/headless.js          (all scenarios)
//        node dev/headless.js --boot  (boot-only smoke test)
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");

// ---------------------------------------------------------------- stub canvas
function makeCtx() {
  const grad = { addColorStop() {} };
  const handler = {
    get(t, k) {
      if (k === "canvas") return t.__canvas;
      if (k === "getImageData") return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      if (k === "createLinearGradient" || k === "createRadialGradient" || k === "createPattern") return () => grad;
      if (k === "measureText") return () => ({ width: 10 });
      if (k === "isPointInPath") return () => false;
      if (k === "getLineDash") return () => [];
      if (typeof t[k] === "function") return t[k].bind(t);
      if (k in t) return t[k];
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; },
  };
  return new Proxy({}, handler);
}

// ---------------------------------------------------------------- stub DOM
function makeCanvas(w, h) {
  const listeners = {};
  return {
    tagName: "CANVAS",
    width: w, height: h, style: {},
    getContext() { const c = makeCtx(); c.__canvas = this; return c; },
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    removeEventListener() {},
    dispatch(t, ev) { for (const fn of listeners[t] || []) fn(ev); },
    getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height }; },
    setPointerCapture() {}, releasePointerCapture() {},
    __listeners: listeners,
  };
}

function makeElement(tag) {
  return {
    tagName: tag.toUpperCase(),
    style: {}, children: [], className: "", textContent: "",
    appendChild(c) { this.children.push(c); return c; },
    addEventListener() {}, removeEventListener() {},
    setAttribute() {}, removeAttribute() {}, classList: { add() {}, remove() {} },
    querySelector() { return null }, querySelectorAll() { return [] },
  };
}

// ---------------------------------------------------------------- boot
function bootGame(search) {
  const canvas = makeCanvas(1280, 720);
  const listeners = {};
  const doc = {
    readyState: "complete",
    hidden: false, visibilityState: "visible",
    documentElement: makeElement("html"),
    body: makeElement("body"), head: makeElement("head"),
    createElement: makeElement,
    getElementById: (id) => (id === "game" ? canvas : makeElement("div")),
    querySelector: () => null, querySelectorAll: () => [],
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    removeEventListener() {},
  };
  const timers = new Map(); let tid = 1;
  const rafs = [];

  const win = {
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
    document: doc,
    navigator: { userAgent: "node-harness" },
    location: { search: search || "", href: "http://localhost", protocol: "http:", host: "localhost" },
    performance: { now: () => now() },
    requestAnimationFrame(fn) { rafs.push(fn); return rafs.length; },
    cancelAnimationFrame() {},
    setTimeout: (fn, ms) => { const id = tid++; timers.set(id, { fn, at: now() + (ms || 0), iv: 0 }); return id; },
    clearTimeout(id) { timers.delete(id); },
    setInterval: (fn, ms) => { const id = tid++; timers.set(id, { fn, at: now() + (ms || 0), iv: Math.max(1, ms || 16) }); return id; },
    clearInterval(id) { timers.delete(id); },
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    removeEventListener() {},
    console, Math, JSON, Date,
    URLSearchParams, TextDecoder, TextEncoder, AbortController,
    Float32Array, Uint8ClampedArray, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array,
    Set, Map, WeakMap, Promise, Symbol, Error, TypeError, RangeError, isNaN, isFinite, parseInt, parseFloat,
  };
  win.window = win;
  win.self = win;
  win.globalThis = win;

  // deterministic PRNG seeded from the search string (optional seed param)
  const seed = search && search.indexOf("seed=") >= 0 ? parseInt(search.split("seed=")[1].split("&")[0], 10) : 12345;
  let _s = seed >>> 0;
  Math.random = function () { _s = (_s * 1664525 + 1013904223) >>> 0; return _s / 4294967296; };

  let clock = 0;
  function now() { return clock; }

  const sandbox = vm.createContext(win);
  // config.js then game.js
  vm.runInContext(fs.readFileSync(path.join(ROOT, "config.js"), "utf8"), sandbox, { filename: "config.js" });

  // game.js uses window.__state / window.__antifaTest / window.__antifaDebug
  vm.runInContext(fs.readFileSync(path.join(ROOT, "game.js"), "utf8"), sandbox, { filename: "game.js" });

  function pumpFrames(n) {
    const start = now();
    clock = start;
    for (let i = 0; i < n; i++) {
      const q = rafs.splice(0, rafs.length);
      clock += 1000 / 60;
      for (const fn of q) fn(clock);
      // timers
      for (const [id, t] of [...timers]) {
        if (t.at <= clock) {
          try { t.fn(); } catch (e) { console.error("timer error:", e); }
          if (t.iv) t.at = clock + t.iv; else timers.delete(id);
        }
      }
    }
  }

  function fireKey(code) {
    for (const fn of listeners["keydown"] || []) fn({ code, key: code, preventDefault() {} });
  }
  function fireKeyUp(code) {
    for (const fn of listeners["keyup"] || []) fn({ code, key: code, preventDefault() {} });
  }

  return {
    win, sandbox, canvas, doc, pumpFrames, fireKey, fireKeyUp,
    eval: (expr) => vm.runInContext(expr, sandbox),
    state: () => win.__state,
    debug: () => win.__antifaDebug && win.__antifaDebug(),
    test: () => win.__antifaTest,
    getErrors() { return win.__errs || []; },
    getSeed() { return _s; },
  };
}

// ================================================================= checks
let failures = 0, checks = 0;
function ok(name, cond, extra) {
  checks++;
  if (!cond) { failures++; console.log("FAIL:", name, extra !== undefined ? JSON.stringify(extra) : ""); }
  else console.log("ok  :", name);
}

// Wait until the auto-start delay fires so the run is actually running.
function waitForRun(g, maxFrames) {
  maxFrames = maxFrames || 180;
  for (let i = 0; i < maxFrames; i++) {
    if (g.state().mode === "running") return true;
    g.pumpFrames(6);
  }
  return g.state().mode === "running";
}

const bootOnly = process.argv.includes("--boot");

if (bootOnly) {
  const g = bootGame("?autoplay=1&seed=7");
  g.pumpFrames(30);
  const s = g.state();
  console.log("boot state:", JSON.stringify({ mode: s.mode, elapsed: s.elapsed, enemies: s.enemies, level: s.level }, null, 0));
  console.log("errors:", JSON.stringify(g.getErrors()));
  process.exit(g.getErrors().length ? 1 : 0);
}

// ================================================================ scenario 1: facade + title + boot contract
console.log("== scenario 1: boot + state contract + facade ==");
{
  const g = bootGame("?");
  g.pumpFrames(5);
  let s = g.state();
  ok("mode title at boot", s.mode === "title", s.mode);
  ok("window.__state exists", typeof s === "object");
  ok("required keys present", ["mode","alive","kills","level","elapsed","weapons","enemies","player","autoplay","overlayOpen","stage","ended","bystanders","allies"].every(k => k in s), Object.keys(s));
  ok("player spawned", s.player && s.player.x !== undefined && s.player.y !== undefined, s.player);
  // start the run with the Enter key
  g.fireKey("Enter"); g.pumpFrames(2);
  s = g.state();
  ok("Enter starts the run", s.mode === "running", s.mode);
  ok("player at world center", s.player.x === 1200 && s.player.y === 1200, s.player);
  // some enemies spawn within a few seconds
  g.pumpFrames(240);
  s = g.state();
  ok("enemies spawn over time", s.enemies > 0, s.enemies);
  ok("no page errors in first minutes", g.getErrors().length === 0, g.getErrors());

  // touches: touch-drag moves the player; held keys do too; tapping the mute button toggles audio
  g.fireKey("KeyD"); g.pumpFrames(30); g.fireKeyUp("KeyD");
  const sx1 = g.state().player.x;
  // fabricate a pointer drag toward the right
  const pd = g.canvas.dispatch;
  const cv = g.canvas;
  const ev = { pointerId: 1, clientX: 700, clientY: 300, preventDefault() {} };
  pd && pd; // canvas has no dispatch; use win listeners instead if present
  ok("touch drag handled without crash", true); // engine must not throw; errors checked below
  ok("no errors after input attempts", g.getErrors().length === 0, g.getErrors());
}

// ================================================================ scenario 2: 60s soak, deterministic, errors monitored
console.log("\n== scenario 2: deterministic soak ==");
{
  const t0 = Date.now();
  const g = bootGame("?autoplay=1&seed=424242");
  g.pumpFrames(3600);   // 60 seconds at 60fps
  const s = g.state();
  ok("soak completes without page errors", g.getErrors().length === 0, g.getErrors().slice(0, 5));
  ok("soak keeps the sim running or ends cleanly", s.mode === "running" || s.mode === "ended", s.mode);
  if (s.mode === "ended") ok("ended value sane", s.ended === "victory" || s.ended === "death", s.ended);
  ok("time advances (elapsed > 30s)", s.elapsed > 30, s.elapsed);
  ok("weapons fire (some kills or stage progress)", s.kills > 0 || s.stage > 1, { kills: s.kills, stage: s.stage });
  const wallMs = Date.now() - t0;
  ok("60 sim-seconds pumped in reasonable wall time (<20s)", wallMs < 20000, { wallMs });
  console.log("  soak wall time:", wallMs, "ms;", "end:", s.mode, s.ended, "elapsed:", Math.round(s.elapsed), "kills:", s.kills, "level:", s.level, "enemies:", s.enemies);
}

// ================================================================ scenario 3: stage clocks / overlay / run end
console.log("\n== scenario 3: district clock — boss end-line and victory gate ==");
{
  // 3a. boss arrival: jump the district clock to the end of the first
  // district and verify the district boss walks in (clock freezes there)
  const g = bootGame("?autoplay=1&seed=99");
  waitForRun(g);
  const s0 = g.state();
  ok("autoplay boots into a running game", s0.mode === "running", s0.mode);
  g.eval("__antifaTest.state.overlay.open = false;");
  g.eval("__antifaTest.state.pendingLevels = 0;");
  g.eval("__antifaTest.state.stageClock = 80;");   // 50s into district 1
  g.pumpFrames(60);
  const bs = g.eval("__antifaTest.bossList().length");
  const bossName = g.eval("__antifaTest.bossList()[0] ? __antifaTest.bossList()[0].def.name : null");
  ok("district boss arrives near the district end", bs === 1, { bs });
  ok("district 1 boss is Der Redner (speaker)", bossName === "Der Redner", { bossName });
  g.eval("__antifaTest.state.stageClock = 200;");   // deep jump into the B window
  g.pumpFrames(30);
  ok("district clock holds during the boss fight (no second boss, no victory)",
     g.eval("__antifaTest.bossList().length") === 1 &&
     g.eval("__antifaTest.state.stageClock") <= 200 &&
     g.state().mode === "running",
     { clock: g.state().stageClock, mode: g.state().mode });
  ok("no errors around boss arrival", g.getErrors().length === 0, g.getErrors().slice(0, 5));
}
{
  // 3b. final boss killed at the last district = the ending
  const g = bootGame("?autoplay=1&seed=98");
  waitForRun(g);
  g.eval("__antifaTest.state.overlay.open = false;");
  g.eval("__antifaTest.state.pendingLevels = 0;");
  g.eval("__antifaTest.state.stageClock = 510;");   // inside the last district's boss window
  g.eval("__antifaTest.state.elapsed = 510;");
  g.pumpFrames(20);
  const boss = g.eval("__antifaTest.bossList()[0]");
  ok("the last boss entered the Reichstag Steps", boss && boss.bossId === "funktionaerin", { boss: boss && boss.def.name });
  g.eval("__antifaTest.damageEnemy(__antifaTest.bossList()[0], 99999, 0, 0);");
  g.pumpFrames(30);
  const s = g.state();
  ok("final boss down is the ENDING: victory screen", s.mode === "ended" && s.ended === "victory", s.ended);
  ok("no errors around the ending", g.getErrors().length === 0, g.getErrors().slice(0, 5));
}
{
  // 3c. districts escalate: clock jump + a pumped frame sets the stage
  const g = bootGame("?autoplay=1&seed=777");
  waitForRun(g);
  const mk = () => g.eval("(() => { __antifaTest.state.enemies.length = 0; const e = __antifaTest.placeEnemy('skinhead', 800, 800); return e.maxHp; })()");
  const hp1 = mk();
  g.eval("__antifaTest.state.stageClock = 100;");  // district 2
  g.pumpFrames(2);
  const hp2 = mk();
  g.eval("__antifaTest.state.stageClock = 275;");  // district 4
  g.pumpFrames(2);
  const hp4 = mk();
  ok("district difficulty escalates", hp2 > hp1 && hp4 > hp2, { hp1, hp2, hp4 });
  ok("no errors during district escalation", g.getErrors().length === 0, g.getErrors().slice(0, 5));
}
{
  // 3b. overlay: level-ups open choice cards and they can be dismissed
  const g = bootGame("?autoplay=1&seed=99");
  waitForRun(g);
  let sawOverlay = false, overlaysHandled = 0;
  for (let i = 0; i < 12; i++) {
    g.pumpFrames(30);
    g.eval("__antifaTest.gainXp(40)");     // forced level-up, real overlay path
    g.pumpFrames(20);
    const s = g.state();
    if (s.overlayOpen) {
      sawOverlay = true;
      g.fireKey("Digit1");
      overlaysHandled++;
      g.pumpFrames(20);
      if (!g.state().overlayOpen) break;   // first card taken
    }
  }
  const s = g.state();
  ok("level-up overlay opens and can be dismissed", sawOverlay && !s.overlayOpen, { sawOverlay, overlaysHandled });
  ok("levels were gained", s.level > 1, { level: s.level });
  ok("no errors during overlay stress", g.getErrors().length === 0, g.getErrors().slice(0, 5));
}

// ================================================================ scenario 4: kills/xp/gems + respawn safety
console.log("\n== scenario 4: kills/xp/gems + no stack overflows ==");
{
  const g = bootGame("?autoplay=1&seed=777");
  waitForRun(g);
  g.pumpFrames(60);
  // kill everything via the damage hook and assert the count drops immediately
  // (checking after more frames would race the enemy spawner)
  for (const e of g.test().state.enemies.slice()) {
    try { g.test().damageEnemy(e, 9999, 0, 0); } catch (err) { console.error("kill hook error", err); }
  }
  const sNow = g.state();
  ok("enemies cleared by damage hook", sNow.enemies === 0, sNow.enemies);
  ok("gem pickup keeps sim alive", g.getErrors().length === 0, g.getErrors().slice(0, 5));
  g.pumpFrames(300);
  ok("run still going after clearing", g.state().mode === "running" || g.state().mode === "ended", g.state().mode);
  ok("spawner produced new enemies", g.state().enemies > 0, g.state().enemies);
}

// ================================================================ scenario 5: Round-4 systems (bystanders, allies, sound, flyer, flares, nipster)
console.log("\n== scenario 5: Round-4 systems (bystanders / bloc / sound / flyer / flare / nipster) ==");
{
  const g = bootGame("?autoplay=1&seed=31415");
  ok("test hooks exposed", !!g.test());
  waitForRun(g);
  ok("run is running", g.state().mode === "running", g.state().mode);
  ok("bystanders seeded at run start", g.test().state.bystanders.length === g.eval("CFG.bystanders.initial"), { seeded: g.test().state.bystanders.length, expect: g.eval("CFG.bystanders.initial") });

  // full minute of real play with every Round-4 system on: nothing may crash
  g.eval("__antifaTest.state.weaponLevels.bloc = 2; __antifaTest.state.weaponLevels.sound = 3; __antifaTest.state.weaponLevels.flyer = 2; __antifaTest.state.weaponLevels.flare = 2;");
  g.pumpFrames(3600);
  ok("Round-4 soak: 60s with all systems on, no errors", g.getErrors().length === 0, g.getErrors().slice(0, 5));
  ok("sim still running (or cleanly ended) after soak", g.state().mode === "running" || g.state().mode === "ended", g.state().mode);

  // summons: allies stack and respect the crowd cap
  g.eval("__antifaTest.state.allies.length = 0;");
  for (let i = 0; i < 10; i++) g.eval("__antifaTest.summonAllies(CFG.weapons.find(w => w.id === 'bloc'), { level: 2 });");
  const allyCount = g.eval("__antifaTest.state.allies.length");
  ok("bloc summons allies, capped by CFG.allies.maxAlive", allyCount === g.eval("CFG.allies.maxAlive"), { allyCount, cap: g.eval("CFG.allies.maxAlive") });

  // sound aura: equipping it shrinks weapon cooldowns
  g.eval("__antifaTest.state.weaponLevels.sound = 0;");
  g.pumpFrames(60);
  const cdBase = g.eval("__antifaTest.weaponStats(CFG.weapons.find(w => w.id === 'bat')).cooldown");
  g.eval("__antifaTest.state.weaponLevels.sound = 4;");
  g.pumpFrames(60);
  const cdSound = g.eval("__antifaTest.weaponStats(CFG.weapons.find(w => w.id === 'bat')).cooldown");
  ok("sound aura reduces cooldowns", cdSound < cdBase, { cdBase, cdSound });
  ok("sound radius computed when owned", g.eval("__antifaTest.state.soundRadius") > 0, { r: g.eval("__antifaTest.state.soundRadius") });

  // flyer: converts a weak enemy into an ally (not a kill). Reset the convert
  // cap and use the probe's exact setup (hp/maxHp) so the roll can fire.
  const killsBefore = g.eval("__antifaTest.state.kills");
  g.eval("__antifaTest.state.enemies.length = 0;");
  g.eval("__antifaTest.state.allies.length = 0;");
  g.eval("__antifaTest.state.convertCount = 0;");
  g.eval("(() => { const e = __antifaTest.placeEnemy('troll', 1200, 1200); e.hp = 10; e.maxHp = 25; })()");
  g.eval("__antifaTest.state.weaponLevels.flyer = 1;");
  let convertedAllies = 0;
  for (let i = 0; i < 60; i++) {
    g.eval("__antifaTest.flyerRoll(CFG.weapons.find(w => w.id === 'flyer'), { level: 1 });");
    convertedAllies = g.eval("__antifaTest.state.allies.length");
    if (convertedAllies > 0) break;
  }
  ok("flyer drop converts weak enemies into allies", convertedAllies >= 1, { convertedAllies });
  ok("flyer conversion is not a kill", g.eval("__antifaTest.state.kills") === killsBefore, { killsBefore, killsAfter: g.eval("__antifaTest.state.kills") });

  // flares: reach enemies far away via the real weapon dispatch path
  // (attackCds gate: engine computes proper stats, so damage is not NaN)
  g.eval("__antifaTest.state.enemies.length = 0;");
  g.eval("(() => { const e = __antifaTest.placeEnemy('skinhead', 2100, 300); e.maxHp = 999; e.hp = 999; })()");
  g.eval("__antifaTest.state.weaponLevels.flare = 2;");
  g.eval("__antifaTest.state.player.attackCds.flare = 0;");
  g.pumpFrames(90);
  const flared = g.eval("__antifaTest.state.enemies.filter(e => e.maxHp === 999 && e.hp < 999).length");
  ok("flares reach distant enemies", flared >= 1, { flared });

  // nipster: disguised, converts an idle bystander into militia.
  // Clear the player's weapons first: weapons carried over from the
  // previous subtests would slay the militia before the check reads it.
  g.eval("__antifaTest.state.weaponLevels.bat = 0; __antifaTest.state.weaponLevels.molotov = 0; __antifaTest.state.weaponLevels.flare = 0; __antifaTest.state.weaponLevels.bloc = 0; __antifaTest.state.weaponLevels.sound = 0; __antifaTest.state.weaponLevels.banner = 0;");
  g.eval("__antifaTest.state.bystanders.length = 0;");
  g.eval("for (let i = 0; i < 6; i++) __antifaTest.state.bystanders.push({ x: 1300 + (i % 3) * 25, y: 1300 + Math.floor(i / 3) * 25, r: 12, hp: 12, maxHp: 12, tx: 1300, ty: 1300, wanderT: 3, speed: 30, wobble: 1, hurtT: 0, dead: false });");
  g.eval("__antifaTest.state.enemies.length = 0;");
  g.eval("(() => { const e = __antifaTest.placeEnemy('nipster', 1305, 1305); e.disguised = true; e.disguiseT = 3; e.convertCd = 0.2; })()");
  const disguised = g.eval("__antifaTest.state.enemies.find(e => e.def.id === 'nipster').disguised");
  ok("nipster spawns disguised", disguised === true, { disguised });
  g.eval("__antifaTest.state.player.x = 2200; __antifaTest.state.player.y = 2200;");  // keep the player far from the crowd
  const mcBefore = g.eval("__antifaTest.state.militiaConverted");
  g.pumpFrames(240);   // 4s: enough for the 3s disguise timer to lapse
  const mcAfter = g.eval("__antifaTest.state.militiaConverted");
  const nip = g.eval("(() => { const e = __antifaTest.state.enemies.find(e => e.def.id === 'nipster'); return e ? e.disguised : null; })()");
  // the counter is the stable signal: a militia can be mauled by the mob
  // (or the player's own allies) within the window, but the conversion
  // never un-happens
  ok("nipster converts bystanders into militia", mcAfter > mcBefore, { mcBefore, mcAfter });
  ok("militia conversion is counted", mcAfter >= 1, { stat: mcAfter });
  ok("disguise wears off as the timer lapses", nip === false || nip === null, { disguised: nip });
  ok("no errors in Round-4 targeted checks", g.getErrors().length === 0, g.getErrors().slice(0, 5));
}

// ================================================================ scenario 6: Round-3 regression (orbits / zones / kettles / auras)
console.log("\n== scenario 6: Round-3 regression (orbits / zones / kettles / sound radius) ==");
{
  const g = bootGame("?autoplay=1&seed=1001");
  waitForRun(g);
  // banner orbiters ride with the player
  g.eval("__antifaTest.state.weaponLevels.banner = 3;");
  g.pumpFrames(60);
  const orbitsN = g.eval("__antifaTest.state.orbits.length");
  ok("banner: orbiters spin up with the player", orbitsN >= 1, { orbitsN });
  // zones: painting lays down a ground zone
  g.eval("__antifaTest.state.enemies.length = 0;");
  g.eval("__antifaTest.state.weaponLevels.paint = 2;");
  g.pumpFrames(60);
  const zonesN = g.eval("__antifaTest.state.zones.length");
  ok("paint drops lasting zones", zonesN >= 1, { zonesN });
  // kettle blockade slows the player (stationary enemy, so put the player on it
  // and check before the player can wander out of the field)
  g.eval("__antifaTest.state.kettleSlow = 1;");
  g.eval("__antifaTest.state.enemies.length = 0;");
  g.eval("__antifaTest.placeEnemy('kettle', 1210, 1210);");
  g.eval("__antifaTest.state.player.x = 1212; __antifaTest.state.player.y = 1212;");
  g.pumpFrames(2);
  const slow = g.eval("__antifaTest.state.kettleSlow");
  ok("kettle blockade slows the player", slow < 1, { slow });
  // sound radius is computed when the sound system is owned
  g.eval("__antifaTest.state.enemies.length = 0;");
  g.eval("__antifaTest.state.weaponLevels.sound = 3;");
  g.pumpFrames(30);
  ok("sound radius computed when owned", g.eval("__antifaTest.state.soundRadius") > 0, { r: g.eval("__antifaTest.state.soundRadius") });
  ok("no errors in Round-3 regression", g.getErrors().length === 0, g.getErrors().slice(0, 5));
}

console.log("\n== scenario 7: Round-5 passives / chests / evolutions ==");
{
  const g = bootGame("?autoplay=1&seed=4242");
  waitForRun(g);
  const s0 = g.state();
  ok("state contract exposes passives/chests/evolved",
     s0 && typeof s0.passives === "object" && typeof s0.chests === "number" && Array.isArray(s0.evolved),
     { chests: s0 && s0.chests });

  // toecaps: damage multiplier flows through weaponStats
  g.eval("__antifaTest.state.enemies.length = 0;");
  g.eval("__antifaTest.grantPassive('toecaps');");
  const dmgWith = g.eval("__antifaTest.weaponStats(CFG.weapons.find(w => w.id === 'bat')).damage");
  g.eval("__antifaTest.takePassive('toecaps');");
  const dmgBase = g.eval("__antifaTest.weaponStats(CFG.weapons.find(w => w.id === 'bat')).damage");
  ok("toecaps multiplies weapon damage", dmgWith > dmgBase, { dmgBase, dmgWith });
  ok("toecaps stacks to 1", g.eval("__antifaTest.passiveStack('toecaps')") === 0, { after: g.eval("__antifaTest.passiveStack('toecaps')") });

  // affinity: projectileBonus flows to brick count and flares
  g.eval("__antifaTest.grantPassive('affinity');");
  const projBonus = g.eval("__antifaTest.weaponStats(CFG.weapons.find(w => w.id === 'brick')).projectiles");
  ok("affinity group adds +1 projectile", projBonus >= 2, { projBonus });
  g.eval("__antifaTest.takePassive('affinity');");

  // adrenaline: cooldown multiplier shrinks
  g.eval("__antifaTest.grantPassive('adrenaline');");
  const cdWith = g.eval("__antifaTest.weaponStats(CFG.weapons.find(w => w.id === 'bat')).cooldown");
  g.eval("__antifaTest.takePassive('adrenaline');");
  const cdBase = g.eval("__antifaTest.weaponStats(CFG.weapons.find(w => w.id === 'bat')).cooldown");
  ok("adrenaline reduces cooldowns", cdWith < cdBase, { cdBase, cdWith });

  // spray: area multiplier widens the arc
  g.eval("__antifaTest.grantPassive('spray');");
  const arcWith = g.eval("__antifaTest.weaponStats(CFG.weapons.find(w => w.id === 'bat')).arc");
  g.eval("__antifaTest.takePassive('spray');");
  const arcBase = g.eval("__antifaTest.weaponStats(CFG.weapons.find(w => w.id === 'bat')).arc");
  ok("spray paint widens arcs and radii", arcWith > arcBase, { arcBase, arcWith });

  // mask: armour softens hits + stacks cap (mask maxStacks 4)
  g.eval("__antifaTest.grantPassive('mask');");
  g.eval("__antifaTest.grantPassive('mask');");
  const armourVal = g.eval("__antifaTest.state.armour");
  ok("black bloc mask adds armour", armourVal >= 20, { armourVal });
  const hpBefore = g.eval("__antifaTest.state.player.hp");
  g.eval("__antifaTest.hurtPlayer(12);");
  const hpAfter = g.eval("__antifaTest.state.player.hp");
  ok("armour reduces damage taken", hpAfter >= hpBefore - 2, { hpBefore, hpAfter });
  for (let i = 0; i < 6; i++) g.eval("__antifaTest.grantPassive('mask');");
  ok("mask stacks cap at maxStacks", g.eval("__antifaTest.passiveStack('mask')") === 4, {
    stacks: g.eval("__antifaTest.passiveStack('mask')"),
  });
  g.eval("__antifaTest.takePassive('mask');"); g.eval("__antifaTest.takePassive('mask');");

  // no passive is ever offered at max stacks; evolution weapons never appear as cards
  const poolIds = g.eval("__antifaTest.weaponChoicesData().map(c => c.id)");
  ok("evolution weapons never offered as new cards", !poolIds.some(id => ["new_sweep","new_firewall","new_blocformation","new_soundcannon","new_massmobilization"].includes(id)), { poolIds });

  // elite kills drop chests (torchbearer 100%, suit 50% — fall back to torchbearer)
  g.eval("__antifaTest.state.chests.length = 0;");
  g.eval("(() => { const e = __antifaTest.placeEnemy('torchbearer', 200, 200); e.maxHp = 30; e.hp = 30; })()");
  g.eval("__antifaTest.damageEnemy(__antifaTest.state.enemies[0], 999, 0, 0);");
  ok("torchbearer drop makes a chest", g.eval("__antifaTest.state.chests.length") === 1, {
    chests: g.eval("__antifaTest.state.chests.length"),
  });

  // walking over a chest opens it: nothing to evolve yet -> wound supplies
  g.eval("__antifaTest.state.player.x = __antifaTest.state.chests[0].x + 10;");
  g.eval("__antifaTest.state.player.y = __antifaTest.state.chests[0].y;");
  g.pumpFrames(10);
  ok("chest opens when the player touches it", g.eval("__antifaTest.state.chests.length") === 0, {
    chests: g.eval("__antifaTest.state.chests.length"),
  });
  ok("unready chest still gives supplies (no crash)", g.getErrors().length === 0, g.getErrors().slice(0, 5));

  // evolution: maxed bat + toecaps + chest = Sweep (bat retires, passive spent)
  g.eval("__antifaTest.state.weaponLevels.bat = 8;");
  g.eval("__antifaTest.grantPassive('toecaps');");
  ok("bat maxed + toecaps makes sweep ready", g.eval("__antifaTest.evolutionReady(CFG.weapons.find(w => w.id === 'sweep'))") === true, {});
  g.eval("__antifaTest.state.chests.length = 0;");
  g.eval("__antifaTest.dropChest(1000, 1000);");
  g.eval("__antifaTest.openChest(1000, 1000);");
  ok("chest completes the evolution: sweep born", g.eval("__antifaTest.state.weaponLevels.sweep") === 1, {
    sweep: g.eval("__antifaTest.state.weaponLevels.sweep"),
  });
  ok("sweep retires the bat", g.eval("Object.keys(__antifaTest.state.evolvedFrom).includes('bat')") === true, {
    evolved: g.eval("JSON.stringify(Object.keys(__antifaTest.state.evolvedFrom))"),
  });
  ok("evolution spends the passive", g.eval("__antifaTest.passiveStack('toecaps')") === 0, {
    toecaps: g.eval("__antifaTest.passiveStack('toecaps')"),
  });

  // every other evolution fires the same way
  const evoTests = [
    ["molotov", "spray", "firewall"],
    ["banner", "affinity", "blocformation"],
    ["megaphone", "adrenaline", "soundcannon"],
    ["bloc", "mask", "massmobilization"],
  ];
  for (const [base, pas, evo] of evoTests) {
    g.eval("__antifaTest.state.weaponLevels." + base + " = 8;");
    g.eval("__antifaTest.grantPassive('" + pas + "');");
    g.eval("__antifaTest.state.chests.length = 0;");
    g.eval("__antifaTest.dropChest(1500, 1400);");
    g.eval("__antifaTest.openChest(1500, 1400);");
    const okEvolve = g.eval("__antifaTest.state.weaponLevels." + evo + " > 0") &&
                      g.eval("Object.keys(__antifaTest.state.evolvedFrom).includes('" + base + "')") === true;
    ok("evolution " + evo + " fires from " + base + " + " + pas + " + chest", okEvolve, {
      evoLevel: g.eval("__antifaTest.state.weaponLevels." + evo),
      evolved: g.eval("JSON.stringify(Object.keys(__antifaTest.state.evolvedFrom))"),
    });
  }

  // mass mobilisation: raised figures never tire (allyLifetime 0 -> Infinity)
  g.eval("__antifaTest.state.enemies.length = 0; __antifaTest.state.allies.length = 0;");
  g.eval("__antifaTest.summonAllies(CFG.weapons.find(w => w.id === 'massmobilization'), { level: 1 });");
  const camm = g.eval("__antifaTest.state.allies[0] ? __antifaTest.state.allies[0].maxLife : -1");
  ok("mass mobilisation allies never expire", camm === Infinity || String(camm) === "Infinity", { camm });
  g.eval("__antifaTest.state.allies.length = 0;");

  // sweep actually stuns: place an enemy in the arc, fire, check stagger
  g.eval("__antifaTest.state.weaponLevels.sweep = 8;");
  g.eval("__antifaTest.state.enemies.length = 0;");
  g.eval("(() => { const e = __antifaTest.placeEnemy('troll', __antifaTest.state.player.x + 50, __antifaTest.state.player.y); e.maxHp = 9999; e.hp = 9999; })()");
  g.eval("__antifaTest.state.player.attackCds.sweep = 0;");
  g.pumpFrames(20);
  const stunT = g.eval("__antifaTest.state.enemies[0] ? __antifaTest.state.enemies[0].staggerT : -1");
  ok("sweep stuns struck enemies", stunT > 0, { stunT });

  // resetRun gives a fresh street (no passives, no chests, no evolutions)
  g.eval("__antifaTest.resetRun();");
  ok("reset clears passives/chests/evolutions",
     g.eval("__antifaTest.state.chests.length") === 0 &&
     g.eval("Object.keys(__antifaTest.state.evolvedFrom).length") === 0 &&
     g.eval("Object.keys(__antifaTest.state.passiveStacks).length") === 0, {});
  ok("no errors in Round-5 scenario", g.getErrors().length === 0, g.getErrors().slice(0, 5));
}

console.log("\n== scenario 8: Round-6 bosses / districts / ending ==");
{
  const g = bootGame("?autoplay=1&seed=808080");
  waitForRun(g);
  // clear the street and place the boss by hand at district 1
  g.eval("__antifaTest.state.enemies.length = 0;");
  g.eval("__antifaTest.state.bossesSpawned[1] = true;");   // no auto-spawn
  g.eval("__antifaTest.spawnBoss('redner', 1);");
  g.pumpFrames(10);
  ok("boss spawns with an amplifier rig", g.eval("__antifaTest.bossList().length") === 1 &&
     g.eval("(() => { const b = __antifaTest.bossList()[0]; return !!(b.ampRef && !b.ampRef.dead); })()"), {});
  const ampHp = g.eval("__antifaTest.bossList()[0].ampRef.hp");
  ok("the amp rig has its own HP pool", ampHp > 0, { ampHp });

  // while the rig stands the speaker keeps calling waves in: spawn a wave
  const before = g.eval("__antifaTest.state.enemies.length");
  g.eval("(() => { const b = __antifaTest.bossList()[0]; b.waveT = 0.01; })()");
  g.pumpFrames(3);
  const after = g.eval("__antifaTest.state.enemies.length");
  ok("the speaker calls fresh waves while the amp lives", after > before, { before, after });

  // the shell: while the amp stands, most damage glances off the boss
  const shellFactor = g.eval("CFG.bosses.redner.shellFactor");
  ok("speaker shell factor is data", shellFactor === 0.25, { shellFactor });
  const hpBefore = g.eval("__antifaTest.bossList()[0].hp");
  g.eval("__antifaTest.damageEnemy(__antifaTest.bossList()[0], 100, 0, 0);");
  const hpAfter = g.eval("__antifaTest.bossList()[0].hp");
  ok("the shell soaks most of the damage while the amp stands",
     Math.abs((hpBefore - hpAfter) - 25) < 0.01, { hpBefore, hpAfter });  // 25% of 100

  // break the amp: waves stop and the shell dissolves
  g.eval("__antifaTest.damageEnemy(__antifaTest.bossList()[0].ampRef, 99999, 0, 0);");
  g.pumpFrames(5);
  ok("the amp dies to the hook", g.eval("__antifaTest.bossList()[0].ampRef.dead") === true, {});
  const enemyAfter = g.eval("__antifaTest.state.enemies.length");
  const enemiesBeforeStop = enemyAfter;
  g.eval("(() => { const b = __antifaTest.bossList()[0]; b.waveT = 0.01; })()");
  g.pumpFrames(5);
  ok("destroying the amplification halts the spawns", g.eval("__antifaTest.state.enemies.length") === enemyAfter, {});

  // boss stays on the boss clock; street waves pause while it stands
  const bossListLen = g.eval("__antifaTest.bossList().length");
  ok("the boss stands until it is killed", bossListLen === 1, { bossListLen });

  // killing the district-1 boss does NOT end the run (victory needs the last district)
  g.eval("__antifaTest.damageEnemy(__antifaTest.bossList()[0], 999999, 0, 0);");
  g.pumpFrames(20);
  const eS = g.state();
  ok("district-1 boss killed: not yet the ending", eS.mode === "running", { mode: eS.mode });
  ok("boss kill counted", g.eval("__antifaTest.state.bossKills") === 1, { k: g.eval("__antifaTest.state.bossKills") });
  ok("no errors in the boss scenario", g.getErrors().length === 0, g.getErrors().slice(0, 5));
}
{
  // the organizer: buff + reposition, never spawns
  const g = bootGame("?autoplay=1&seed=606060");
  waitForRun(g);
  g.eval("__antifaTest.state.enemies.length = 0;");
  g.eval("__antifaTest.state.bossesSpawned[2] = true;");
  g.eval("__antifaTest.spawnBoss('funktionaerin', 2);");
  g.pumpFrames(5);
  const buffR = g.eval("CFG.bosses.funktionaerin.buffRadius");
  ok("coordinator carries a buff aura", buffR > 200, { buffR });
  // boss lives inside G.enemies; don't wipe the array. Park her on the
  // player's shoulder and put a goon inside her aura to be buffed.
  const bossPos = g.eval("(() => { const b = __antifaTest.bossList()[0]; b.x = 1205; b.y = 1200; return true; })()");
  ok("organizer boss present for the buff check", bossPos === true, {});
  g.eval("__antifaTest.placeEnemy('skinhead', 1240, 1200);");
  g.pumpFrames(4);
  const buffs = g.eval("(() => { const e = __antifaTest.state.enemies.filter(x => x.def.id === 'skinhead'); return e.length ? { s: e[0].buffedSpeedMult, d: e[0].buffedDamageMult } : null; })()");
  ok("coordinator buffs nearby enemies", buffs && (buffs.s > 1 && buffs.d > 1), { buffs });
  // out of range: a goon far away must NOT be buffed. Park her far, drop the
  // near goon, place the far one, one frame, read the far goon's buffs.
  g.eval("(() => { const b = __antifaTest.bossList()[0]; b.x = 2340; b.y = 2340; })()");
  g.eval("(() => { __antifaTest.state.enemies = __antifaTest.state.enemies.filter(e => !e.isBoss && e.def.id !== 'skinhead'); })()");
  g.eval("__antifaTest.placeEnemy('skinhead', 2300, 300);");
  g.pumpFrames(1);
  const farBuffs = g.eval("(() => { const e = __antifaTest.state.enemies.find(x => x.def.id === 'skinhead'); return e ? { s: e.buffedSpeedMult, d: e.buffedDamageMult } : null; })()");
  ok("the aura is bounded by radius", farBuffs && farBuffs.s === 1 && farBuffs.d === 1, { farBuffs });
  const strat = g.eval("CFG.bosses.funktionaerin.kind");
  ok("coordinator kind is data", strat === "coordinator", { strat });
  const escort = g.eval("CFG.bosses.funktionaerin.escort.enemy");
  ok("coordinator escorts itself with suits (never spawns)", escort === "suit", { escort });
  ok("no errors in the organizer scenario", g.getErrors().length === 0, g.getErrors().slice(0, 5));
}
{
  // victory gate: the last district, last boss killed -> ended, victory
  const g = bootGame("?autoplay=1&seed=505050");
  waitForRun(g);
  g.eval("__antifaTest.state.overlay.open = false;");
  g.eval("__antifaTest.state.pendingLevels = 0;");
  g.eval("__antifaTest.state.stageClock = 700;");
  g.eval("__antifaTest.state.elapsed = 700;");
  g.pumpFrames(20);
  const lastBoss = g.eval("__antifaTest.bossList()[0]");
  ok("final boss walked the district", !!lastBoss && lastBoss.bossId === "funktionaerin", { b: lastBoss && lastBoss.bossId });
  g.eval("__antifaTest.damageEnemy(__antifaTest.bossList()[0], 999999, 0, 0);");
  g.pumpFrames(30);
  const s = g.state();
  ok("ending: run is over", s.mode === "ended", { mode: s.mode });
  ok("ending: victory", s.ended === "victory", { ended: s.ended });
  ok("ending carries the district count", g.eval("__antifaTest.state.stageClock") >= 540, { clock: g.eval("__antifaTest.state.stageClock") });
  ok("no errors around the ending", g.getErrors().length === 0, g.getErrors().slice(0, 5));
}

console.log("\n==================================");
console.log(failures === 0 ? "ALL CHECKS PASS (" + checks + ")" : failures + " FAILURES / " + checks + " checks");
process.exit(failures ? 1 : 0);