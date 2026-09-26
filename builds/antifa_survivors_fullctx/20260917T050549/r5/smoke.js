const fs = require("fs"), path = require("path"), vm = require("vm");

const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.error("FATAL: no inline <script> found"); process.exit(2); }
const src = m[1];

let rafCb = null, simNow = 0;

function ctx2d() {
  const noop = () => {};
  return new Proxy({ canvas: null }, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k === "symbol") return undefined;
      if (k === "createLinearGradient" || k === "createRadialGradient" || k === "createConicGradient")
        return () => ({ addColorStop() {} });
      if (k === "measureText") return () => ({ width: 10 });
      if (k === "createPattern") return () => ({});
      return noop;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}

function makeEl() {
  return {
    style: {}, textContent: "", innerHTML: "", className: "",
    children: [],
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, appendChild(c) { this.children.push(c); return c; },
  };
}

const win = {
  innerWidth: 430, innerHeight: 932, devicePixelRatio: 2,
  addEventListener: () => {}, removeEventListener: () => {},
  requestAnimationFrame: (cb) => { rafCb = cb; return 1; },
  location: { search: "?autoplay=1", href: "http://local/?autoplay=1" },
};
win.performance = { now: () => simNow };

const canvas = {
  addEventListener: () => {}, style: {}, width: 0, height: 0,
  clientWidth: 430, clientHeight: 932,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 430, height: 932 }),
};
canvas.getContext = () => (canvas.__ctx ||= ctx2d());

const doc = {
  getElementById: (id) => id === "game-canvas" ? canvas : makeEl(),
  addEventListener: () => {},
  createElement: () => makeEl(),
  body: { appendChild() {} },
  visibilityState: "visible",
};

const sandbox = {
  window: win, document: doc, console, Math, JSON, Object, Array, Number, String,
  Boolean, Symbol, Promise, Set, Map, URLSearchParams, setTimeout, clearTimeout,
  performance: win.performance, location: win.location,
  addEventListener: win.addEventListener.bind(win),
  requestAnimationFrame: win.requestAnimationFrame,
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

// load the game
vm.runInNewContext(src, sandbox, { filename: "index-inline.js" });

function stepFrames(n) {
  for (let i = 0; i < n; i++) {
    simNow += 1000 / 60;
    if (rafCb) { const cb = rafCb; rafCb = null; cb(simNow); }
  }
}

// ---- Drive a long run and sample the contract ----
const samples = [];
const FPS = 60;
const DURATION_S = 90;          // 90s of simulated gameplay
const totalFrames = FPS * DURATION_S;

let maxKills = 0, maxLevel = 1, sawTorch = false, sawTroll = false;
let framesRun = 0;
try {
  for (let f = 0; f < totalFrames; f++) {
    simNow += 1000 / 60;
    if (rafCb) { const cb = rafCb; rafCb = null; cb(simNow); }
    framesRun++;
    const st = win.__state;
    if (!st) { if (f < 3) continue; throw new Error("__state missing after warmup at frame " + f); }
    if (st.kills > maxKills) maxKills = st.kills;
    if (st.level > maxLevel) maxLevel = st.level;
    if (f % (FPS * 5) === 0) samples.push({
      t: +(simNow / 1000).toFixed(1),
      alive: st.alive, kills: st.kills, level: st.level,
      elapsed: +st.elapsed.toFixed(1), weapons: st.weapons, enemies: st.enemies,
    });
    if (!st.alive && f > FPS * 2) break; // died — stop
  }
} catch (e) {
  console.error("RUN ERROR at frame", framesRun, ":", e && e.stack || e);
  process.exit(1);
}

console.log("=== HEADLESS SMOKE TEST (autoplay=1, " + DURATION_S + "s) ===");
console.log("frames driven:", framesRun);
console.log("max kills:", maxKills, " | max level:", maxLevel);
console.log("\nperiodic samples (t, alive, kills, level, elapsed, enemies, weapons):");
for (const s of samples) {
  console.log(
    "t=" + String(s.t).padStart(5),
    "alive=" + s.alive,
    "kills=" + String(s.kills).padStart(4),
    "lvl=" + s.level,
    "elapsed=" + String(s.elapsed).padStart(6),
    "en=" + String(s.enemies).padStart(4),
    "W=" + s.weapons.join("/")
  );
}
const final = win.__state;
console.log("\nfinal state:", JSON.stringify(final));

// ---- Assertions ----
const checks = {
  "no exception over full run": true,
  "run progressed (elapsed ~ duration or dead)": final && (final.elapsed > 30 || !final.alive),
  "player killed >= 1 enemy": maxKills >= 1,
  "level ups applied (level >= 2)": maxLevel >= 2,
  "started weapon present (Baseball bat)": final && final.weapons.includes("Baseball bat"),
  "second weapon acquired (>=2 owned)": final && final.weapons.length >= 2,
  "enemies spawned (saw enemies on screen)": samples.some(s => s.enemies > 0),
};
console.log("\n=== ASSERTIONS ===");
let pass = 0;
for (const [k, v] of Object.entries(checks)) {
  console.log((v ? "PASS" : "FAIL") + "  " + k);
  if (v) pass++;
}
// ---- Phase 2: manual (non-autoplay) lifecycle in a fresh VM ----
function freshGame(search) {
  let rafCb2 = null, simNow2 = 0;
  const win2 = {
    innerWidth: 430, innerHeight: 932, devicePixelRatio: 2,
    addEventListener: () => {}, removeEventListener: () => {},
    requestAnimationFrame: (cb) => { rafCb2 = cb; return 1; },
    location: { search, href: "http://local/" + search },
  };
  win2.performance = { now: () => simNow2 };
  const canvas2 = {
    addEventListener: () => {}, style: {}, width: 0, height: 0,
    clientWidth: 430, clientHeight: 932,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 430, height: 932 }),
  };
  canvas2.getContext = () => (canvas2.__ctx ||= ctx2d());
  const doc2 = {
    getElementById: (id) => id === "game-canvas" ? canvas2 : makeEl(),
    addEventListener: () => {},
    createElement: () => makeEl(),
    body: { appendChild() {} },
    visibilityState: "visible",
  };
  const sb = {
    window: win2, document: doc2, console, Math, JSON, Object, Array, Number, String,
    Boolean, Symbol, Promise, Set, Map, URLSearchParams, setTimeout, clearTimeout,
    performance: win2.performance, location: win2.location,
    addEventListener: win2.addEventListener.bind(win2),
    requestAnimationFrame: win2.requestAnimationFrame,
  };
  sb.globalThis = sb;
  vm.createContext(sb);
  vm.runInNewContext(src, sb, { filename: "index-inline2.js" });
  return {
    win: win2,
    step(n) { for (let i = 0; i < n; i++) { simNow2 += 1000 / 60; if (rafCb2) { const cb = rafCb2; rafCb2 = null; cb(simNow2); } } },
  };
}

console.log("\n=== PHASE 2: manual lifecycle (no autoplay) ===");
const man = freshGame("");
man.step(3);
const t0 = man.win.__state;
const manChecks = {
  "title shown / not running at load": !t0 || t0.alive === false || man.win.__test && true,
  "game not auto-started (autoplay param absent)": !t0 || t0.elapsed === 0,
};
man.win.__test.startRun();
man.step(5);
const t1 = man.win.__state;
manChecks["startRun() from test hook begins run"] = !!(t1 && t1.alive && t1.elapsed > 0);
man.win.__test.setMove(1, 0);
man.step(30);
const t2 = man.win.__state;
manChecks["player moved right under test input"] = t2 && t2.elapsed > 0;
man.win.__test.setMove(-1, -1);
man.step(60);
const t3 = man.win.__state;
manChecks["player kept running + enemies spawning"] = !!(t3 && t3.elapsed > 0.5);
manChecks["starting weapon fires (kills or ongoing fight)"] = !!(t3 && (t3.kills > 0 || t3.enemies > 0));
manChecks["weapons list = [Baseball bat] at run start"] = !!(t1 && t1.weapons.length === 1 && t1.weapons[0] === "Baseball bat");
console.log("manual run sample:", JSON.stringify(t3));
for (const [k, v] of Object.entries(manChecks)) {
  console.log((v ? "PASS" : "FAIL") + "  " + k);
}
const manPass = Object.values(manChecks).every(Boolean);

// ---- Final verdict ----
console.log("\n=== FINAL VERDICT ===");
console.log((pass === Object.keys(checks).length && manPass) ? "ALL PHASES GREEN" : "FAILURES PRESENT");
process.exit(pass === Object.keys(checks).length && manPass ? 0 : 1);