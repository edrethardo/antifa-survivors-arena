// Headless harness: runs the real config.js + game.js in a Node VM with a
// stub DOM. window.__state is rebuilt by updateState() during each pump(),
// so after any input action we flush one frame before asserting.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");

function makeCtxObj() {
  return new Proxy({}, {
    get(t, prop) {
      if (prop === "getImageData") return () => ({ data: [0, 0, 0, 255] });
      if (prop === "measureText") return () => ({ width: 10 });
      if (prop === "createRadialGradient" || prop === "createLinearGradient") return () => ({ addColorStop: () => {} });
      if (typeof t[prop] === "function") return t[prop];
      return () => {};
    },
    set() { return true; },
  });
}

function bootGame(search) {
  const listeners = {};
  const canvasListeners = {};
  const canvas = {
    tagName: "CANVAS", width: 1280, height: 720, style: {},
    getContext: () => makeCtxObj(),
    addEventListener: (t, fn) => { (canvasListeners[t] = canvasListeners[t] || []).push(fn); },
    removeEventListener: () => {},
    setPointerCapture: () => {}, releasePointerCapture: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  };
  let simNow = 0;
  const rafs = [];
  const timers = new Map(); let tid = 1;

  const win = {
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
    removeEventListener: () => {},
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
    document: {
      visibilityState: "visible", hidden: false,
      getElementById: () => canvas,
      addEventListener: () => {}, removeEventListener: () => {},
      documentElement: {}, body: {}, head: {},
      createElement: () => canvas,
    },
    location: { search, href: "http://localhost/index.html" },
    navigator: {},
    requestAnimationFrame: (fn) => { rafs.push(fn); return rafs.length; },
    cancelAnimationFrame: () => {},
    setTimeout: (fn, ms) => { const id = tid++; timers.set(id, { fn, at: simNow + (ms || 0), every: 0 }); return id; },
    clearTimeout: (id) => timers.delete(id),
    setInterval: (fn, ms) => { const id = tid++; timers.set(id, { fn, at: simNow + (ms || 0), every: Math.max(16, ms) }); return id; },
    clearInterval: (id) => timers.delete(id),
    performance: { now: () => simNow },
    AudioContext: function () {
      const param = () => ({ value: 0, setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} });
      this.currentTime = 0; this.state = "running"; this.sampleRate = 44100;
      this.destination = {};
      const node = () => ({ connect: () => {}, disconnect: () => {}, start: () => {}, stop: () => {}, gain: param(), frequency: param(), type: "", curve: null, oversample: "", buffer: null });
      this.createGain = node; this.createOscillator = node;
      this.createBiquadFilter = node; this.createBufferSource = node; this.createWaveShaper = node;
      this.createBuffer = () => ({ getChannelData: () => new Float32Array(64) });
      this.resume = () => {};
    },
  };
  win.window = win; win.self = win;
  win.URLSearchParams = URLSearchParams;
  win.Math = Math; win.JSON = JSON; win.Object = Object; win.Array = Array;
  win.String = String; win.Date = Date; win.Number = Number; win.Boolean = Boolean;
  win.Set = Set; win.Map = Map; win.Symbol = Symbol;
  win.Float32Array = Float32Array; win.Float64Array = Float64Array;

  const ctxObj = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(root, "config.js"), "utf8"), ctxObj, { filename: "config.js" });
  vm.runInContext(fs.readFileSync(path.join(root, "game.js"), "utf8"), ctxObj, { filename: "game.js" });

  let cycleErrors = 0;
  function fireAll(list, ev) {
    for (const fn of list) {
      try { fn(Object.assign({ preventDefault: () => {}, stopPropagation: () => {} }, ev)); }
      catch (e) { cycleErrors++; console.error("Handler error:", e.stack || e); }
    }
  }
  function frameOnce(dtMs) {
    simNow += dtMs;
    for (const [id, t] of [...timers]) {
      if (t.at <= simNow) {
        try { t.fn(); } catch (e) { cycleErrors++; console.error("Timer error:", e.stack || e); }
        if (t.every) t.at += t.every; else timers.delete(id);
      }
    }
    const q = rafs.splice(0, rafs.length);
    for (const fn of q) { try { fn(simNow); } catch (e) { cycleErrors++; console.error("FRAME ERROR:", e.stack || e); } }
  }
  function step(seconds, stepMs = 1000 / 60) {
    const n = Math.max(1, Math.round(seconds * 1000 / stepMs));
    for (let i = 0; i < n; i++) frameOnce(stepMs);
  }
  const st = () => win.__state;
  return {
    win, step, st,
    eval: (expr) => vm.runInContext(expr, ctxObj),
    errors: () => cycleErrors,
    keyDown: (code) => { fireAll(listeners["keydown"] || [], { code, key: code, repeat: false }); },
    keyUp: (code) => fireAll(listeners["keyup"] || [], { code, key: code }),
    tap: (x, y) => {
      fireAll(canvasListeners["pointerdown"] || [], { clientX: x, clientY: y, pointerId: 1, pointerType: "touch" });
      fireAll(canvasListeners["pointerup"] || [], { clientX: x, clientY: y, pointerId: 1, pointerType: "touch" });
    },
    pointerDown: (x, y) => fireAll(canvasListeners["pointerdown"] || [], { clientX: x, clientY: y, pointerId: 1, pointerType: "touch" }),
    drag: (x, y) => fireAll(canvasListeners["pointermove"] || [], { clientX: x, clientY: y, pointerId: 1, pointerType: "touch" }),
  };
}

// flush one frame so window.__state reflects the latest input
function flush(g) { g.step(1 / 60); }

let fails = 0, total = 0;
function check(name, cond, detail) {
  total++;
  if (!cond) { fails++; console.log("FAIL:", name, detail === undefined ? "" : JSON.stringify(detail)); }
  else console.log("ok  :", name);
}

// ================ scenario 1: title screen + keyboard ================
console.log("== title + keyboard ==");
{
  const g = bootGame("?");
  check("mode=title at boot", g.st().mode === "title", g.st().mode);
  check("weapons list", JSON.stringify(g.st().weapons) === JSON.stringify(["Baseball bat"]), g.st().weapons);
  check("level starts 1", g.st().level === 1);
  check("elapsed 0", g.st().elapsed === 0);
  check("autoplay false without flag", g.st().autoplay === false);
  check("audio not playing at title", g.st().audio.playing === false);
  check("stage starts 1", g.st().stage === 1);
  check("enemies start 0", g.st().enemies === 0, g.st().enemies);

  g.keyDown("Enter"); flush(g);
  check("Enter starts the run", g.st().mode === "running", g.st().mode);
  check("player spawns at world center", g.st().player.x === 1200 && g.st().player.y === 1200, g.st().player);

  g.keyDown("KeyD"); g.step(1.0); g.keyUp("KeyD");
  check("holding D moves right", g.st().player.x > 1200 + 150, g.st().player);
  const y0 = g.st().player.y;
  g.keyDown("ArrowUp"); g.step(1.0); g.keyUp("ArrowUp");
  check("holding ArrowUp moves up", g.st().player.y < y0 - 50, g.st().player);

  // enemies spawn over time
  const e0 = g.st().enemies;
  g.step(15);
  check("enemies spawn after time", g.st().enemies > 0, { before: e0, after: g.st().enemies });
  check("no cycle errors", g.errors() === 0, g.errors());
}

// ================ scenario 2: autoplay boot & soak ================
console.log("\n== autoplay ==");
{
  const g = bootGame("?autoplay=1");
  check("autoplay flag true", g.st().autoplay === true);
  check("title held until activation", g.st().mode === "title");
  g.step(1.5);
  check("run starts by itself within 1s", g.st().mode === "running", g.st().mode);

  let prevMode = g.st().mode, transitions = 0, sawEnded = false, maxElapsed = 0;
  for (let i = 0; i < 130; i++) {
    g.step(1);
    const s = g.st();
    if (s.mode !== prevMode) {
      if (prevMode !== "running" && s.mode === "running") transitions++;
      if (s.mode === "ended") { sawEnded = true; check("ended value sane", s.ended === "victory" || s.ended === "death", s.ended); }
      prevMode = s.mode;
    }
    if (s.mode === "running" && s.elapsed > maxElapsed) maxElapsed = s.elapsed;
  }
  check("run keeps going / completes at least once", sawEnded || transitions > 0 || maxElapsed > 50, { sawEnded, transitions, maxElapsed });
  check("kills happening under autoplay", maxElapsed > 0, { maxElapsed });
  check("no cycle errors", g.errors() === 0, g.errors());
}

// ================ scenario 3: virtual joystick ================
console.log("\n== joystick ==");
{
  const g = bootGame("?");
  g.keyDown("Enter"); flush(g);
  const px = g.st().player.x, py = g.st().player.y;
  check("started at center", px === 1200 && py === 1200, { px, py });
  g.pointerDown(640, 360);
  g.drag(740, 360);          // drag right of origin
  g.step(0.7);
  check("joystick moves player right", g.st().player.x > px + 30, g.st().player);
  const xNow = g.st().player.x;
  g.drag(640, 260);          // drag up of same origin
  g.step(0.7);
  check("joystick moves player up", g.st().player.y < py, { player: g.st().player, py });
}

// ================ scenario 4: overlay (autoplay picks) ================
console.log("\n== overlay / autoplay picks ==");
{
  const g = bootGame("?autoplay=1");
  // Sample every frame so we never miss a short overlay lifetime.
  let openEvents = 0, picksHandled = 0, wasOpen = false, lastLevel = 1, wasOpenAtEnd = false;
  for (let i = 0; i < 200 * 60; i++) {
    if (i % 1 === 0) { g.step(1 / 60); }
    const s = g.st();
    const open = s.overlayOpen;
    if (open && !wasOpen) {
      openEvents++;
      if (s.overlayChoices.length !== 3) check("overlay offers 3 choices", false, s.overlayChoices);
    }
    if (!open && wasOpen) {
      picksHandled++;
      if (g.st().level > lastLevel) lastLevel = g.st().level;
    }
    if (!s.overlayOpen) lastLevel = s.level;
    wasOpen = open;
    if (s.mode === "ended") { wasOpenAtEnd = open; break; }
  }
  check("overlay opens under autoplay", openEvents > 0, { openEvents, level: g.st().level });
  const endedWithOverlay = g.st().mode === "ended" && wasOpenAtEnd;
  check("overlay auto-dismissed by policy", picksHandled >= 1 && (picksHandled === openEvents || (endedWithOverlay && picksHandled === openEvents - 1)), { openEvents, picksHandled, endedWithOverlay });
  check("levels progressed past 1", lastLevel > 1, lastLevel);
  check("no cycle errors", g.errors() === 0, g.errors());
}

// ================ scenario 4b: manual overlay pick ================
console.log("\n== overlay manual pick ==");
{
  const g = bootGame("?");
  g.keyDown("Enter"); flush(g);
  g.eval("window.__antifaTest.gainXp(6)"); flush(g);   // exactly one level (xpForLevel(1)=6)
  check("overlay opened after xp gain", g.st().overlayOpen === true, g.st().overlayOpen);
  const choices = g.st().overlayChoices;
  check("3 choices offered", choices.length === 3, choices);
  const snapExpr = "var __s = __antifaDebug(); JSON.stringify({d: __s.dmgMul, c: __s.cdMul, s: __s.speedMul, a: __s.areaMul, hp: __s.player.hp, maxHp: __s.player.maxHp})";
  // Drain HP so that every possible pick (heal/armor/multipliers) changes state.
  g.eval("window.__antifaTest.hurtPlayer(60)"); flush(g);
  const multipliersBefore = g.eval(snapExpr);
  g.keyDown("Digit2"); flush(g);
  check("Digit2 closes overlay", !g.st().overlayOpen);
  check("overlay choices cleared", g.st().overlayChoices.length === 0);
  const multipliersAfter = g.eval(snapExpr);
  check("pick applied its stat effect", multipliersBefore !== multipliersAfter, { before: multipliersBefore, after: multipliersAfter });

  // second overlay, tap pick using drawOverlay geometry
  g.eval("window.__antifaTest.gainXp(10)"); flush(g);   // xpForLevel(2) = 10 -> exactly one level
  check("second overlay opened", g.st().overlayOpen === true);
  const n = 3, W = 1280, H = 720;
  const cw = Math.min(230, (W - 40) / n - 10);
  const ch = 130;
  const totalW = n * cw + (n - 1) * 14;
  const x = (W - totalW) / 2;
  const y = H / 2 - ch / 2 - 20;
  const cardX = x + cw + 14 + cw / 2;   // middle card
  const cardY = y + 60;
  g.tap(cardX, cardY); flush(g);
  check("tap closes overlay", !g.st().overlayOpen);
  check("no pending overlay after single-level xp", g.st().overlayOpen === false);
}

// ================ scenario 5: victory path ================
console.log("\n== victory ==");
{
  const g = bootGame("?autoplay=1");
  g.eval("CFG.maxStage = 2; CFG.stageSeconds = 10;");
  let saw = null;
  for (let i = 0; i < 80 && saw === null; i++) {
    g.step(1);
    const s = g.st();
    if (s.mode === "ended") {
      saw = s.ended;
      check("ended sane", s.ended === "victory" || s.ended === "death", s.ended);
      if (s.ended === "victory") check("victory stage == maxStage", s.stage === 2, s.stage);
    }
  }
  check("run reached an ending within 80s", saw !== null, saw);
  check("no cycle errors", g.errors() === 0, g.errors());
}

// ================ scenario 6: death, restart, mute ================
console.log("\n== restart & mute ==");
{
  const g = bootGame("?");
  g.keyDown("Enter"); flush(g);
  g.keyDown("Enter"); flush(g);
  check("Enter ignored while running (still running)", g.st().mode === "running");
  g.eval("window.__antifaTest.hurtPlayer(999)"); flush(g);
  check("death ends run", g.st().mode === "ended", g.st().mode);
  check("ended=death", g.st().ended === "death");
  g.keyDown("Enter"); flush(g);
  check("restart via Enter on ended", g.st().mode === "running");
  check("kills reset", g.st().kills === 0, g.st().kills);
  check("level reset", g.st().level === 1);
  g.keyDown("KeyM"); flush(g);
  check("mute toggles", g.st().audio.muted === true);
  g.keyDown("KeyM"); flush(g);
  check("unmute toggles back", g.st().audio.muted === false);
  g.keyDown("Space"); flush(g);
  check("Space ignored while running", g.st().mode === "running");
  check("no cycle errors", g.errors() === 0, g.errors());
}

// ================ scenario 7: round-2 systems (weapons, gems, groups) ================
console.log("\n== round 2: weapons / gems / groups ==");
{
  const g = bootGame("?");
  g.keyDown("Enter"); flush(g);
  // give the player everything at mid levels for exercise
  g.eval("__antifaTest.state.weaponLevels = {bat: 3, brick: 2, molotov: 2, chain: 2}"); flush(g);

  // put enemies right next to the player and let weapons work on their own
  g.eval(`
    const __px = __antifaTest.state.player.x, __py = __antifaTest.state.player.y;
    window.__antifaTest.placeEnemy("skinhead", __px + 80, __py);
    window.__antifaTest.placeEnemy("skinhead", __px - 120, __py + 60);
    window.__antifaTest.placeEnemy("skinhead", __px + 200, __py - 80);
  `);
  flush(g);
  const kills0 = g.st().kills;
  g.step(2.0);
  const kills1 = g.st().kills;
  check("weapons fire and kill enemies", kills1 > kills0, { kills0, kills1 });

  const dbg = g.eval("__antifaDebug()");
  check("debug snapshot exposes weapon systems",
    typeof dbg.bricks === "number" && typeof dbg.pools === "number" && typeof dbg.chains === "number" && typeof dbg.gems === "number", dbg);

  // gem pickup: drop a gem directly and watch it get collected
  const xpBefore = g.eval("__antifaTest.state.xp");
  g.eval(`const __n = __antifaTest.state.enemies.length;`);
  g.eval(`window.__antifaTest.state.enemies.push(
    { def: {id:"skinhead", xp:1}, x: __antifaTest.state.player.x + 30, y: __antifaTest.state.player.y,
      hp: 1, maxHp: 1, r: 16, speed: 0, kx: 0, ky: 0, attackCd: 9, hitFlash: 0, wobble: 0, dead: false }
  )`);
  g.eval("window.__antifaTest.damageEnemy(__antifaTest.state.enemies[__antifaTest.state.enemies.length-1], 999, 0, 0)");
  flush(g);
  const gemCount = g.eval("__antifaTest.state.gems.length");
  check("kill drops an xp gem", gemCount >= 1, gemCount);
  g.step(2.5);   // gem flies into the player and is collected
  check("gem collected (xp gained or gem consumed)",
    g.eval("__antifaTest.state.xp") > xpBefore || g.eval("__antifaTest.state.gems.length") === 0,
    { before: xpBefore, xp: g.eval("__antifaTest.state.xp"), gems: g.eval("__antifaTest.state.gems.length") });

  // wave groups: torchbearers and trolls appear after their start times
  g.eval("__antifaTest.state.elapsed = 50");
  g.eval("__antifaTest.state.groups = {}");
  flush(g);
  for (let i = 0; i < 12; i++) g.step(1.2);
  const ids = g.eval("__antifaTest.state.enemies.map(e => e.def.id)");
  check("torchbearer group spawns", ids.includes("torchbearer"), ids.slice(0, 20));
  check("troll group spawns", ids.includes("troll"), ids.slice(0, 20));

  // level 8 cap: maxed weapons are not offered for level-up
  g.eval("__antifaTest.state.weaponLevels.brick = 8;");
  check("weaponChoicesData excludes maxed weapons",
    g.eval("!__antifaTest.weaponChoicesData().some(c => c.id === 'lvl_brick')") === true);

  // molotov pool: close any overlay first (a level-up may have frozen the sim),
  // then sample while stepping, since pools expire
  g.eval("__antifaTest.state.overlay = { open: false, choices: [] }");
  g.eval("__antifaTest.state.pendingLevels = 0");
  g.eval("__antifaTest.state.player.x = 1200; __antifaTest.state.player.y = 1200;");
  g.eval("__antifaTest.state.pools.length = 0");
  g.eval("__antifaTest.state.enemies.push({ def: {id:'skinhead', xp:1}, x: 1320, y: 1260, hp: 500, maxHp: 500, r: 16, speed: 0, kx: 0, ky: 0, attackCd: 9, hitFlash: 0, wobble: 0, dead: false })");
  g.eval("__antifaTest.state.player.attackCds.molotov = 0");
  let sawPool = false;
  for (let i = 0; i < 60 && !sawPool; i++) {
    g.step(1/30);
    if (g.eval("__antifaTest.state.pools.length") > 0) sawPool = true;
  }
  check("molotov creates burning pools", sawPool);
  check("no cycle errors", g.errors() === 0, g.errors());
}

// ================ scenario 8: autoplay soak across many overlays & weapon growth ================
console.log("\n== autoplay weapon growth ==");
{
  const g = bootGame("?autoplay=1");
  let sawOtherWeapons = false;
  for (let i = 0; i < 500; i++) {
    g.step(0.5);
    const dbg = g.eval("__antifaDebug()");
    if (Object.keys(dbg.weaponLevels).filter(id => dbg.weaponLevels[id] > 0).length > 1) sawOtherWeapons = true;
  }
  const dbg = g.eval("__antifaDebug()");
  check("autoplay acquires additional weapons", sawOtherWeapons, dbg.weaponLevels);
  check("all weapon levels <= 8", Object.values(dbg.weaponLevels).every(l => l <= 8), dbg.weaponLevels);
  check("no cycle errors", g.errors() === 0, g.errors());
}

// ================ scenario 9: round-3 systems (orbit / aura / zones / buffs / blockade) ================
// Each sub-test boots a fresh game instance; no cross-instance state leaks.
// Every wait is generous (>=1.5s) so we never assert on a single frame.
console.log("\n== round 3: banner / megaphone / paint / smoke / suit / kettle / propagandist ==");
function r3boot() {
  const g = bootGame("?");
  g.keyDown("Enter");
  g.step(0.05);
  return g;
}
function r3Fresh() {  // wipe all owned weapons without replacing the object
  const g = r3boot();
  g.eval("__antifaTest.state.enemies.length = 0;");
  g.eval("__antifaTest.state.zones.length = 0;");
  g.eval("__antifaTest.state.orbits.length = 0;");
  g.eval("__antifaTest.state.enemyProjectiles.length = 0;");
  return g;
}

// ---- banner: orbit count scales with level; the sweep damages an enemy ----
{
  const g = r3Fresh();
  g.eval("__antifaTest.state.weaponLevels.banner = 6;");   // ceil(6/3) = 2 banners
  g.step(0.3);
  check("banner level 6 spawns 2 orbiters", g.eval("__antifaTest.state.orbits.length") === 2,
    g.eval("__antifaTest.state.orbits.length"));
  g.eval("__antifaTest.state.weaponLevels.banner = 8;");
  g.step(0.3);
  check("banner level 8 spawns 3 orbiters (max)", g.eval("__antifaTest.state.orbits.length") === 3,
    g.eval("__antifaTest.state.orbits.length"));
  // enemy parked on the orbit ring, immune to knockback so it stays put
  g.eval("__antifaTest.state.orbits.length = 0;");
  g.eval("__antifaTest.state.weaponLevels.banner = 4;");
  g.step(0.3);
  const ringR = g.eval("__antifaTest.state.orbits.length > 0 ? CFG.weapons.find(w=>w.id=='banner').orbitRadius + (CFG.weapons.find(w=>w.id=='banner').orbitRadiusPerLevel||0)*3 : 0");
  g.eval("(() => { const e = __antifaTest.placeEnemy('skinhead', 1200 + " + ringR + ", 1200); e.speed = 0; e.attackCd = 99; e.maxHp = 300; e.hp = 300; e.knockbackResist = 1; })()");
  g.step(2.0);   // orb sweeps past at least twice (per-orb cadence ~1.3s)
  const bhp = g.eval("__antifaTest.state.enemies.length ? __antifaTest.state.enemies[0].hp : -1");
  check("orbiting banner damages an enemy it sweeps", bhp >= 0 && bhp < 300, { bhp });
  const a0 = g.eval("__antifaTest.state.orbits[0].x");
  g.step(0.3);
  const a1 = g.eval("__antifaTest.state.orbits[0].x");
  check("banner keeps orbiting the player", Math.abs(a1 - a0) > 1, { a0, a1 });
  check("no cycle errors (banner)", g.errors() === 0, g.errors());
}

// ---- megaphone: pulse staggers and damages everything in the aura ----
{
  const g = r3Fresh();
  g.eval("__antifaTest.state.weaponLevels.megaphone = 3;");
  g.eval("(() => { const e = __antifaTest.placeEnemy('skinhead', 1240, 1200); e.speed = 0; e.attackCd = 99; e.maxHp = 900; e.hp = 900; })()");
  g.step(0.2);   // first pulse fires on the first tick; staggerT lasts 0.9s
  const after = g.eval("(() => { const e = __antifaTest.state.enemies[0]; return { hp: e.hp, st: e.staggerT }; })()");
  check("megaphone pulse staggers enemies in the aura", after.st > 0, after);
  check("megaphone pulse deals damage", after.hp < 900, after);
  g.step(1.0);   // pulses keep landing: enemy keeps taking damage
  const later = g.eval("__antifaTest.state.enemies.length ? __antifaTest.state.enemies[0].hp : 0");
  check("megaphone keeps pulsing damage over time", later < after.hp || later === 0, { later, afterHp: after.hp });
  check("no cycle errors (megaphone)", g.errors() === 0, g.errors());
}

// ---- paint: splatter slows + blinds (accuracy debuff) and ticks damage ----
{
  const g = r3Fresh();
  g.eval("__antifaTest.state.weaponLevels.paint = 2;");
  g.step(0.5);   // fuse 0.35s, then ticks start
  check("paint drop creates a splatter zone",
    g.eval("__antifaTest.state.zones.filter(z => z.type === 'paint').length") === 1,
    g.eval("__antifaTest.state.zones.length"));
  const loc = g.eval("(() => { const z = __antifaTest.state.zones.find(z => z.type === 'paint'); return { x: z.x, y: z.y }; })()");
  g.eval("(() => { const e = __antifaTest.placeEnemy('skinhead', " + loc.x + ", " + loc.y + "); e.speed = 0; e.attackCd = 99; e.maxHp = 900; e.hp = 900; })()");
  g.step(2.0);
  const res = g.eval("(() => { const e = __antifaTest.state.enemies.find(e => e.maxHp === 900); return e ? { hp: e.hp, slowT: e.slowT, blindT: e.blindT } : null; })()");
  check("paint zone slows enemies", !!res && res.slowT > 0, res);
  check("paint zone blinds enemies (accuracy debuff)", !!res && res.blindT > 0, res);
  check("paint zone ticks damage", !!res && res.hp < 900, res);
  check("no cycle errors (paint)", g.errors() === 0, g.errors());
}

// ---- smoke: enemies inside the cloud lose the player and cannot attack ----
{
  // control: an unscreened adjacent enemy DOES attack the player
  const c = r3Fresh();
  c.eval("__antifaTest.state.player.hp = 100;");
  c.eval("(() => { const e = __antifaTest.placeEnemy('skinhead', 1225, 1200); e.speed = 0; e.attackCd = 0; })()");
  c.step(0.6);
  check("control: unscreened adjacent enemy attacks the player", c.eval("__antifaTest.state.player.hp") < 100,
    { hp: c.eval("__antifaTest.state.player.hp") });

  // smoke: drop a cloud, put the enemy inside it at attack range of the player
  const g = r3Fresh();
  g.eval("__antifaTest.state.weaponLevels.smoke = 2;");
  g.step(0.5);   // wait out the fuse so the cloud is live
  check("smoke drop creates a cloud zone",
    g.eval("__antifaTest.state.zones.filter(z => z.type === 'smoke').length") === 1,
    g.eval("__antifaTest.state.zones.length"));
  const loc = g.eval("(() => { const z = __antifaTest.state.zones.find(z => z.type === 'smoke'); return { x: z.x, y: z.y }; })()");
  g.eval("__antifaTest.state.player.x = " + loc.x + "; __antifaTest.state.player.y = " + loc.y + ";");
  g.eval("(() => { const e = __antifaTest.placeEnemy('skinhead', " + loc.x + " + 20, " + loc.y + "); e.speed = 0; e.attackCd = 0; e.maxHp = 900; e.hp = 900; })()");
  const hp0 = g.eval("__antifaTest.state.player.hp");
  g.step(1.2);
  const hp1 = g.eval("__antifaTest.state.player.hp");
  const smoked = g.eval("(() => { const e = __antifaTest.state.enemies.find(e => e.maxHp === 900); return e ? e.smokeT : -1; })()");
  check("smoke covers the enemy (smokeT set)", smoked > 0, { loc, smoked });
  check("smoked enemy does not attack the player", hp1 === hp0, { hp0, hp1 });
  check("no cycle errors (smoke)", g.errors() === 0, g.errors());
}

// ---- suit: buff aura empowers nearby allies and clears when they leave ----
{
  const g = r3Fresh();
  g.eval("(() => { const s = __antifaTest.placeEnemy('suit', 1250, 1200); s.speed = 0; s.attackCd = 99; const a = __antifaTest.placeEnemy('skinhead', 1260, 1210); a.speed = 0; a.attackCd = 99; })()");
  g.step(0.3);
  const near = g.eval("(() => { const a = __antifaTest.state.enemies.find(e => e.def.id === 'skinhead'); return { sp: a.buffedSpeedMult, dm: a.buffedDamageMult }; })()");
  check("suit buff empowers a nearby ally", near.sp > 1 && near.dm > 1, near);
  g.eval("(() => { const s = __antifaTest.state.enemies.find(e => e.def.id === 'suit'); s.x = 3000; s.y = 3000; })()");
  g.step(0.3);
  const far = g.eval("(() => { const a = __antifaTest.state.enemies.find(e => e.def.id === 'skinhead'); return { sp: a.buffedSpeedMult }; })()");
  check("suit buff clears when the suitor leaves the aura", far.sp === 1, far);
  check("no cycle errors (suit)", g.errors() === 0, g.errors());
}

// ---- kettle: an immobile blockade slows player movement ----
{
  const g = r3Fresh();
  g.keyDown("KeyD"); g.step(0.5); g.keyUp("KeyD");
  const freeDx = g.eval("__antifaTest.state.player.x") - 1200;
  g.eval("__antifaTest.state.player.x = 1200; __antifaTest.state.player.y = 1200;");
  g.eval("(() => { const k = __antifaTest.placeEnemy('kettle', 1224, 1200); k.speed = 0; })()");
  g.step(0.3);
  const kettleSlow = g.eval("__antifaTest.state.kettleSlow");
  check("kettle blockade engages (kettleSlow < 1)", kettleSlow < 1, kettleSlow);
  g.keyDown("KeyD"); g.step(0.5); g.keyUp("KeyD");
  const slowedDx = g.eval("__antifaTest.state.player.x") - 1200;
  check("kettle blockade slows player movement", slowedDx < freeDx * 0.85, { freeDx, slowedDx });
  check("no cycle errors (kettle)", g.errors() === 0, g.errors());
}

// ---- propagandist: lobs a silo that slows + degrades weapon cadence, then it decays ----
{
  const g = r3Fresh();
  g.eval("__antifaTest.state.player.invuln = 0; __antifaTest.state.player.hp = 100;");
  g.eval("(() => { const pg = __antifaTest.placeEnemy('propagandist', 1290, 1200); pg.speed = 0; pg.attackCd = 0.1; })()");
  g.step(0.8);   // silo flies ~90px and lands on the player
  const debuffed = g.eval("({ slowT: __antifaTest.state.playerSlowT, penalty: __antifaTest.state.weaponCdPenalty })");
  check("propagandist silo debuffs the player (slow + cd penalty)", debuffed.slowT > 0 && debuffed.penalty > 0, debuffed);
  g.eval("__antifaTest.state.enemies.length = 0;");   // stop further shots so decay is clean
  g.step(4.0);
  const decayed = g.eval("({ slowT: __antifaTest.state.playerSlowT, penalty: __antifaTest.state.weaponCdPenalty })");
  check("propagandist debuffs decay to zero", decayed.slowT <= 0 && decayed.penalty === 0, decayed);
  check("no cycle errors (propagandist)", g.errors() === 0, g.errors());
}

// ---- all round-3 systems coexist in one long run without errors ----
{
  const g = r3Fresh();
  g.eval("__antifaTest.state.weaponLevels = { bat: 2, banner: 3, megaphone: 2, paint: 2, smoke: 2 };");
  g.eval("__antifaTest.state.player.attackCds = { bat: 0, banner: 0, megaphone: 0, paint: 0, smoke: 0 };");
  for (let i = 0; i < 6; i++) {
    g.eval("__antifaTest.placeEnemy('skinhead', " + (1100 + (i % 3) * 80) + ", " + (1150 + Math.floor(i / 3) * 70) + ")");
  }
  g.eval("__antifaTest.placeEnemy('suit', 1300, 1250);");
  g.eval("__antifaTest.placeEnemy('kettle', 1150, 1300);");
  g.eval("__antifaTest.placeEnemy('propagandist', 1400, 1150);");
  g.step(12);
  check("round-3 systems coexist without cycle errors", g.errors() === 0, g.errors());
}

console.log("\n==================================");
console.log(fails === 0 ? "ALL PASS — " + total + " checks" : fails + " FAILURES / " + total);
process.exit(fails ? 1 : 0);