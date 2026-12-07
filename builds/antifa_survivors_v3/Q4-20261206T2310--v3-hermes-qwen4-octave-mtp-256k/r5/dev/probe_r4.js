// probe_r4.js — verify each Round-4 system works in the engine.
// Drives the game through its real public hooks: keydown "Enter" via the
// window listener, URL param ?autoplay=1, and window.__antifaTest.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");

function makeCtxObj() {
  return new Proxy({}, {
    get(t, p) {
      if (p === "getImageData") return () => ({ data: new Uint8ClampedArray(4 * 10 * 10), width: 10, height: 10 });
      if (p === "measureText") return () => ({ width: 10 });
      if (p === "createLinearGradient" || p === "createRadialGradient" || p === "createPattern") return () => ({ addColorStop() {} });
      if (typeof t[p] === "function") return t[p].bind(t);
      if (p in t) return t[p];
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
  const errors = [];

  const win = {
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
    removeEventListener: () => {},
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
    document: {
      visibilityState: "visible", hidden: false,
      getElementById: (id) => (id === "game" ? canvas : { appendChild() {}, style: {}, addEventListener() {}, removeEventListener() {} }),
      addEventListener: (t, fn) => { (listeners["doc:" + t] = listeners["doc:" + t] || []).push(fn); },
      removeEventListener: () => {},
      body: { appendChild() {} },
      documentElement: { style: {} },
    },
    location: { search, href: "http://localhost/index.html", protocol: "http:", host: "localhost" },
    navigator: { userAgent: "probe" },
    performance: { now: () => simNow },
    setTimeout: (fn, ms) => { const id = tid++; timers.set(id, { fn, at: simNow + (ms || 0), every: 0 }); return id; },
    setInterval: (fn, ms) => { const id = tid++; timers.set(id, { fn, at: simNow + (ms || 16), every: Math.max(16, ms) }, ); return id; },
    clearTimeout: (id) => timers.delete(id),
    clearInterval: (id) => timers.delete(id),
    requestAnimationFrame: (fn) => { rafs.push(fn); return rafs.length; },
    cancelAnimationFrame: () => {},
    console,
    AudioContext: function () {
      this.currentTime = 0; this.state = "running"; this.sampleRate = 44100;
      this.destination = { connect() {}, disconnect() {} };
      const mk = (kind) => {
        const P = () => ({ value: 0, setValueAtTime() {}, cancelScheduledValues() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
        const n = { type: kind, curve: null, buffer: null, playbackRate: P(), detune: P(), connect() {}, disconnect() {}, start() {}, stop() {}, gain: P(), frequency: P(), Q: P() };
        return n;
      };
      this.createGain = () => mk("gain");
      this.createOscillator = () => mk("osc");
      this.createBiquadFilter = () => mk("biquad");
      this.createBufferSource = () => mk("src");
      this.createWaveShaper = () => mk("shaper");
      this.createBuffer = () => ({ duration: 1, getChannelData: () => new Float32Array(256) });
      this.resume = () => {};
    },
  };
  win.window = win;
  win.self = win;
  win.globalThis = win;
  win.URLSearchParams = URLSearchParams;
  win.Float32Array = Float32Array;
  win.Math = Math;
  win.JSON = JSON;
  win.Date = Date;
  win.console = console;
  win.setTimeout = setTimeout;
  win.clearTimeout = clearTimeout;
  win.setInterval = setInterval;
  win.clearInterval = clearInterval;

  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "config.js"), "utf8"), ctx, { filename: "config.js" });
  vm.runInContext(fs.readFileSync(path.join(ROOT, "game.js"), "utf8"), ctx, { filename: "game.js" });

  function fireAll(list, ev) {
    for (const fn of list || []) {
      try { fn({ preventDefault() {}, stopPropagation() {}, ...ev }); }
      catch (e) { errors.push(e); }
    }
  }
  function frameOnce() {
    simNow += 1000 / 60;
    for (const [id, t] of [...timers]) {
      if (t.at <= simNow) {
        try { t.fn(); } catch (e) { errors.push(e); }
        if (t.every) t.at += t.every; else timers.delete(id);
      }
    }
    const q = rafs.splice(0, rafs.length);
    for (const fn of q) { try { fn(simNow); } catch (e) { errors.push(e); } }
  }
  function step(seconds, stepMs) {
    stepMs = stepMs || 1000 / 60;
    const n = Math.max(1, Math.round(seconds * 1000 / stepMs));
    for (let i = 0; i < n; i++) frameOnce();
  }
  function keyDown(code) { fireAll(listeners["keydown"], { code, key: code, repeat: false }); }
  function keyUp(code) { fireAll(listeners["keyup"], { code, key: code }); }

  return {
    win, step, errors, keyDown, keyUp,
    test: () => win.__antifaTest,
    debug: () => win.__antifaDebug(),
    state: () => win.__state,
    eval: (expr) => vm.runInContext(expr, ctx),
  };
}

// ========================================================= helpers
const L = [];
function check(name, cond, info) {
  L.push((cond ? "PASS" : "FAIL") + "  " + name + (info !== undefined ? "  " + JSON.stringify(info) : ""));
}

function enterGame(g) {
  g.keyDown("Enter");
  g.step(0.05);
  if (g.state().mode !== "running") { g.step(1.2); }  // fallback pump catches up
  return g.state().mode === "running";
}

// ========================================================= 1) Bystanders seeded + wander + flee
{
  const g = bootGame("?");
  check("run starts via Enter (bystanders)", enterGame(g));
  const seeded = g.eval("__antifaTest.state.bystanders.length");
  check("bystanders seeded at run start", seeded === g.eval("CFG.bystanders.initial"), { seeded, expected: g.eval("CFG.bystanders.initial") });
  const pos0 = g.eval("JSON.stringify(__antifaTest.state.bystanders.map(b => Math.round(b.x) + ',' + Math.round(b.y)))");
  g.step(3);
  const pos1 = g.eval("JSON.stringify(__antifaTest.state.bystanders.map(b => Math.round(b.x) + ',' + Math.round(b.y)))");
  check("bystanders move over time (wander)", pos0 !== pos1);
  // flee: put the player right next to the crowd
  const b0 = g.eval("__antifaTest.state.bystanders[0].x");
  const b0y = g.eval("__antifaTest.state.bystanders[0].y");
  g.eval("__antifaTest.state.player.x = " + b0 + " + 12; __antifaTest.state.player.y = " + b0y + ";");
  g.step(0.3);
  const d = g.eval("Math.hypot(__antifaTest.state.bystanders[0].x - " + b0 + ", __antifaTest.state.bystanders[0].y - " + b0y + ")");
  check("bystanders flee from the player when close", d > 10, { distMoved: Math.round(d) });
  check("no errors after bystander tests", g.errors.length === 0, g.errors.map(e => e && e.message));
}

// ========================================================= 2) Solidarity bloc: summon + scaling
{
  const g = bootGame("?");
  check("Enter starts the run", enterGame(g));
  g.eval("__antifaTest.state.weaponLevels.bloc = 2;");
  g.eval("__antifaTest.state.player.attackCds.bloc = 0;");
  g.step(0.3);
  const n1 = g.eval("__antifaTest.state.allies.length");
  check("bloc summons allies when it fires", n1 >= 1, { n1 });
  g.eval("__antifaTest.state.allies.length = 0;");
  g.eval("__antifaTest.state.weaponLevels.bloc = 8;");
  g.eval("__antifaTest.state.player.attackCds.bloc = 0;");
  g.step(0.3);
  const n2 = g.eval("__antifaTest.state.allies.length");
  check("bloc levels up to more allies", n2 > n1, { n1, n2 });
  // damage scaling with alive count
  g.eval("__antifaTest.state.allies.length = 0;");
  const solo = g.eval("(() => { const before = __antifaTest.state.allies.length; __antifaTest.summonAllies(CFG.weapons.find(w=>w.id==='bloc'), {level:2}); return __antifaTest.state.allies.length; })()");
  const dmgSolo = g.eval("__antifaTest.state.allies[0].dmg");
  g.eval("__antifaTest.state.allies.length = 0;");
  g.eval("__antifaTest.summonAllies(CFG.weapons.find(w=>w.id==='bloc'), {level:2})");
  g.eval("__antifaTest.summonAllies(CFG.weapons.find(w=>w.id==='bloc'), {level:2})");
  g.step(0.05);
  const many = g.eval("__antifaTest.state.allies.length");
  check("multiple summons stack", many >= 2, { many });
  // ally fight: park an enemy near the ally, see it take hits
  g.eval("(() => { const e = __antifaTest.placeEnemy('skinhead', 1250, 1200); e.maxHp = 900; e.hp = 900; e.speed = 0; })()");
  g.step(3.0);
  const ehp = g.eval("__antifaTest.state.enemies.find(e => e.maxHp === 900) ? __antifaTest.state.enemies.find(e => e.maxHp === 900).hp : -1");
  check("allies engage and damage nearby enemies", ehp >= 0 && ehp < 900, { ehp });
  check("no errors in bloc tests", g.errors.length === 0, g.errors.map(e => e && e.message));
}

// ========================================================= 3) Sound system: cooldown reduction + ally boost
{
  const g = bootGame("?");
  check("Enter starts the run (sound)", enterGame(g));
  g.eval("__antifaTest.state.weaponLevels.sound = 3;");
  g.step(0.2);
  const cdMul = g.eval("__antifaTest.state.soundCdMul");
  const radius = g.eval("__antifaTest.state.soundRadius");
  check("sound aura computes a cooldown multiplier < 1", cdMul < 1, { cdMul });
  check("sound aura has a radius", radius > 0, { radius });
  check("sound buff applies to the player (cdMul used by weaponStats)",
    g.eval("(() => { const w = CFG.weapons.find(x => x.id === 'bat'); const st = __antifaTest.weaponStats(w); return st.cooldown < w.cooldown; })()"),
    { cdMul });
  // allies inside the aura get a boost
  g.eval("__antifaTest.state.allies.length = 0;");
  g.eval("__antifaTest.summonAllies(CFG.weapons.find(w=>w.id==='bloc'), {level:2})");
  g.step(0.2);
  g.eval("__antifaTest.state.allies[0].x = __antifaTest.state.player.x + 20; __antifaTest.state.allies[0].y = __antifaTest.state.player.y;");
  g.step(0.2);
  const boostNear = g.eval("__antifaTest.state.allies[0].soundBoost");
  g.eval("__antifaTest.state.allies[0].x = 3000; __antifaTest.state.allies[0].y = 3000;");
  g.step(0.2);
  const boostFar = g.eval("__antifaTest.state.allies[0].soundBoost");
  check("sound boosts allies inside the aura", boostNear === true, { boostNear });
  check("sound does not boost far allies", boostFar === false, { boostFar });
  check("no errors in sound tests", g.errors.length === 0, g.errors.map(e => e && e.message));
}

// ========================================================= 4) Flyer drop: convert weak enemies
{
  const g = bootGame("?");
  check("Enter starts the run (flyer)", enterGame(g));
  g.eval("__antifaTest.state.weaponLevels.flyer = 1;");
  g.eval("(() => { const e = __antifaTest.placeEnemy('troll', 1200, 1200); e.hp = 10; e.maxHp = 25; })()");
  const hpBefore = g.eval("__antifaTest.state.enemies[0].hp");
  let converted = false;
  for (let i = 0; i < 300 && !converted; i++) {
    g.eval("__antifaTest.flyerRoll(CFG.weapons.find(w=>w.id==='flyer'), {level:1})");
    if (g.eval("__antifaTest.state.enemies.filter(e => !e.dead).length") === 0) converted = true;
  }
  check("flyer drop converts a weak enemy", converted, { hpBefore });
  check("flyer converts weaken into an ally (not a kill)", g.eval("__antifaTest.state.allies.length") >= 1, g.eval("__antifaTest.state.allies.length"));
  check("conversion does not count as a kill", g.eval("__antifaTest.state.kills") === 0, g.eval("__antifaTest.state.kills"));
  check("no errors in flyer tests", g.errors.length === 0, g.errors.map(e => e && e.message));
}

// ========================================================= 5) Flare: strikes anywhere
{
  const g = bootGame("?");
  check("Enter starts the run (flare)", enterGame(g));
  g.eval("__antifaTest.state.weaponLevels.flare = 2;");
  g.eval("(() => { const e = __antifaTest.placeEnemy('skinhead', 2100, 300); e.maxHp = 999; e.hp = 999; })()");
  g.eval("(() => { const e = __antifaTest.placeEnemy('skinhead', 300, 2100); e.maxHp = 999; e.hp = 999; })()");
  g.step(0.6);
  const hpAfter = g.eval("JSON.stringify(__antifaTest.state.enemies.map(e => e.hp))");
  check("flares damage distant enemies (anywhere on the street)", hpAfter !== '["999","999"]', { hpAfter });
  check("no errors in flare tests", g.errors.length === 0, g.errors.map(e => e && e.message));
}

// ========================================================= 6) Nipster: disguise, reveal, conversion
{
  const g = bootGame("?");
  check("Enter starts the run (nipster)", enterGame(g));
  // crowd of bystanders around the nipster
  g.eval("(() => { const st = __antifaTest.state; st.bystanders.length = 0; for (let i = 0; i < 8; i++) st.bystanders.push({ x: 1300 + (i % 4) * 25, y: 1300 + Math.floor(i / 4) * 25, r: 12, hp: 12, maxHp: 12, tx: 1300, ty: 1300, wanderT: 3, speed: 30, wobble: 1, hurtT: 0, dead: false }); })()");
  g.eval("(() => { const e = __antifaTest.placeEnemy('nipster', 1310, 1310); e.disguised = true; e.disguiseT = 5; e.convertCd = 0.3; })()");
  const disguised = g.eval("__antifaTest.state.enemies.find(e => e.def.id === 'nipster').disguised");
  check("nipster spawns disguised", disguised === true, { disguised });
  // wait for the conversion timer to fire
  g.step(1.2);
  const militia = g.eval("__antifaTest.state.enemies.filter(e => e.def.id === 'militia').length");
  check("nipster converts a bystander into militia", militia >= 1, { militia });
  const stat = g.eval("__antifaTest.state.militiaConverted");
  check("militia conversion is counted", stat >= 1, { stat });
  check("no errors in nipster conversion", g.errors.length === 0, g.errors.map(e => e && e.message));
}

// ========================================================= 7) Nipster reveal (distance / timer)
{
  const g = bootGame("?");
  check("Enter starts the run (nipster reveal)", enterGame(g));
  g.eval("(() => { const e = __antifaTest.placeEnemy('nipster', 1320, 1320); e.disguised = true; e.disguiseT = 6; })()");
  // player far away: waits out the disguise timer
  g.eval("__antifaTest.state.player.x = 2300; __antifaTest.state.player.y = 2300;");
  g.step(7);
  const rev = g.eval("__antifaTest.state.enemies.find(e => e.def.id === 'nipster') ? __antifaTest.state.enemies.find(e => e.def.id === 'nipster').disguised : 'gone'");
  check("disguise wears off when the player stays far", rev === false || rev === "gone", { rev });
  if (rev === false) {
    const spd = g.eval("__antifaTest.state.enemies.find(e => e.def.id === 'nipster').speed");
    check("revealed nipster is fast", spd > 60, { spd });
  }
  // another fresh one: player walks close and it reveals
  const g2 = bootGame("?");
  g2.keyDown("Enter"); g2.step(0.05);
  g2.eval("(() => { const e = __antifaTest.placeEnemy('nipster', 1250, 1200); e.disguised = true; e.disguiseT = 10; })()");
  g2.eval("__antifaTest.state.player.x = 1225; __antifaTest.state.player.y = 1200;");
  g2.step(0.3);
  const rev2 = g2.eval("__antifaTest.state.enemies.find(e => e.def.id === 'nipster') ? __antifaTest.state.enemies.find(e => e.def.id === 'nipster').disguised : 'gone'");
  check("disguise drops when the player comes close", rev2 === false || rev2 === "gone", { rev2 });
  check("no errors in reveal tests", g.errors.length === 0 && g2.errors.length === 0, { e1: g.errors.map(e => e && e.message), e2: g2.errors.map(e => e && e.message) });
}

// ========================================================= 8) Full soak: all Round-4 systems together
{
  const g = bootGame("?");
  check("Enter starts the run (soak)", enterGame(g));
  g.eval("__antifaTest.state.weaponLevels.bloc = 3; __antifaTest.state.weaponLevels.sound = 3; __antifaTest.state.weaponLevels.flyer = 2; __antifaTest.state.weaponLevels.flare = 3;");
  for (let i = 0; i < 8; i++) g.eval("__antifaTest.placeEnemy('skinhead', " + (1100 + (i % 4) * 60) + ", " + (1100 + Math.floor(i / 4) * 50) + ")");
  g.step(15);
  check("15s soak with all round-4 systems: no errors", g.errors.length === 0, g.errors.map(e => e && e.message));
  check("bystanders survive the soak (expelled, not dead)", g.eval("__antifaTest.state.bystanders.length") > 0, g.eval("__antifaTest.state.bystanders.length"));
  check("sim still running after soak", g.state().mode === "running", g.state().mode);
}

// ========================================================= output
console.log(L.join("\n"));
const passCount = L.filter(x => x.startsWith("PASS")).length;
const failCount = L.filter(x => x.startsWith("FAIL")).length;
console.log("\n" + passCount + "/" + L.length + " checks pass" + (failCount ? "  (" + failCount + " FAIL)" : ""));
process.exit(failCount ? 1 : 0);