
const fs = require("fs"), vm = require("vm");
function makeCtxObj() {
  return new Proxy({}, { get(t, p) {
    if (p === "getImageData") return () => ({ data: [0,0,0,255] });
    if (p === "measureText") return () => ({ width: 10 });
    if (typeof t[p] === "function") return t[p];
    return () => {}; }, set() { return true; } });
}
function bootGame(search) {
  const listeners = {}; const canvasListeners = {};
  const canvas = { tagName: "CANVAS", width: 1280, height: 720, style: {},
    getContext: () => makeCtxObj(),
    addEventListener: (t, fn) => { (canvasListeners[t] = canvasListeners[t] || []).push(fn); },
    removeEventListener: () => {}, setPointerCapture: () => {}, releasePointerCapture: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }) };
  let simNow = 0; const rafs = []; const timers = new Map(); let tid = 1;
  const win = {
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
    removeEventListener: () => {},
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
    document: { visibilityState: "visible", hidden: false, getElementById: () => canvas,
      addEventListener: () => {}, removeEventListener: () => {}, documentElement: {}, body: {}, head: {},
      createElement: () => canvas },
    location: { search, href: "http://x/" }, navigator: {},
    requestAnimationFrame: (fn) => { rafs.push(fn); return rafs.length; }, cancelAnimationFrame: () => {},
    setTimeout: (fn, ms) => { const id = tid++; timers.set(id, { fn, at: simNow + (ms || 0), every: 0 }); return id; },
    clearTimeout: (id) => timers.delete(id),
    setInterval: (fn, ms) => { const id = tid++; timers.set(id, { fn, at: simNow + (ms || 0), every: Math.max(16, ms) }); return id; },
    clearInterval: (id) => timers.delete(id),
    performance: { now: () => simNow },
    AudioContext: undefined,
  };
  win.window = win; win.self = win; win.URLSearchParams = URLSearchParams;
  win.Math = Math; win.JSON = JSON; win.Object = Object; win.Array = Array;
  win.String = String; win.Date = Date; win.Number = Number; win.Boolean = Boolean;
  win.Set = Set; win.Map = Map; win.Symbol = Symbol;
  win.Float32Array = Float32Array; win.Float64Array = Float64Array;
  const ctxObj = vm.createContext(win);
  vm.runInContext(fs.readFileSync(__dirname + "/../config.js", "utf8"), ctxObj, { filename: "config.js" });
  vm.runInContext(fs.readFileSync(__dirname + "/../game.js", "utf8"), ctxObj, { filename: "game.js" });
  function frameOnce(dtMs) {
    simNow += dtMs;
    for (const [id, t] of [...timers]) { if (t.at <= simNow) { try { t.fn(); } catch (e) {} if (t.every) t.at += t.every; else timers.delete(id); } }
    const q = rafs.splice(0, rafs.length);
    for (const fn of q) { try { fn(simNow); } catch (e) { console.log("FRAME:", e.message); } }
  }
  return { win,
    step(sec) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) frameOnce(1000 / 60); },
    eval: (expr) => vm.runInContext(expr, ctxObj),
  };
}
const g = bootGame("?");
g.win.__antifaTest.state.player.x = 1200;
g.win.__antifaTest.state.player.y = 1200;
g.win.__antifaTest.state.enemies.push({ def: {id:"skinhead", xp:1}, x: 1320, y: 1260, hp: 500, maxHp: 500, r: 16, speed: 0, kx: 0, ky: 0, attackCd: 9, hitFlash: 0, wobble: 0, dead: false });
g.eval("__antifaTest.state.player.attackCds.molotov = 0");
console.log("mode:", g.win.__state.mode, "weaponLevels:", g.eval("JSON.stringify(__antifaTest.state.weaponLevels)"), "mortar def:", g.eval("JSON.stringify(CFG.weapons.map(w => ({id: w.id, kind: w.kind})))"));
// force cadence like the harness did
g.eval("__antifaTest.state.weaponLevels.molotov = 2");
g.eval("__antifaTest.state.player.attackCds.molotov = 0");
for (let i = 0; i < 15; i++) {
  g.step(1/30);
  const b = g.eval("JSON.stringify(__antifaTest.state.bricks.map(b => ({k: b.molotov ? 'molotov' : 'brick', x: b.x, y: b.y, life: b.life.toFixed(2)})))");
  const pools = g.eval("__antifaTest.state.pools.length");
  const cds = g.eval("JSON.stringify(__antifaTest.state.player.attackCds)");
  console.log(i, "bricks:", b, "pools:", pools, "cds:", cds);
  if (pools > 0) break;
}
