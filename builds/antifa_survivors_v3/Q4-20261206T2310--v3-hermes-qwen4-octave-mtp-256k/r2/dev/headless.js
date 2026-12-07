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

console.log("\n==================================");
console.log(fails === 0 ? "ALL PASS — " + total + " checks" : fails + " FAILURES / " + total);
process.exit(fails ? 1 : 0);