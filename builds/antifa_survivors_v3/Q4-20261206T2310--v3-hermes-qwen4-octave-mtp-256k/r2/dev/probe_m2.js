
const fs = require("fs"), vm = require("vm");
function makeCtxObj() {
  return new Proxy({}, { get(t, p) {
    if (p === "getImageData") return () => ({ data: [0,0,0,255] });
    if (p === "measureText") return () => ({ width: 10 });
    if (typeof t[p] === "function") return t[p];
    return () => {}; }, set() { return true; } });
}
const win = {
  window: null,
  innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
  document: { visibilityState: "visible", hidden: false,
    getElementById: () => ({ tagName: "CANVAS", width: 1280, height: 720, style: {},
      getContext: () => makeCtxObj(), addEventListener: () => {}, removeEventListener: () => {},
      setPointerCapture: () => {}, releasePointerCapture: () => {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }) }),
    addEventListener: () => {}, removeEventListener: () => {},
    documentElement: {}, body: {}, head: {}, createElement: () => ({ tagName: "DIV" }) },
  location: { search: "" }, navigator: {},
  requestAnimationFrame: (fn) => 0, cancelAnimationFrame: () => {},
  setTimeout: (fn, ms) => 0, clearTimeout: () => {},
  setInterval: () => 0, clearInterval: () => {},
  performance: { now: () => Date.now() },
  AudioContext: undefined,
};
win.window = win; win.self = win;
win.URLSearchParams = URLSearchParams; win.Math = Math; win.Set = Set; win.Map = Map; win.Symbol = Symbol;
win.Float32Array = Float32Array; win.Float64Array = Float64Array;
const ctxObj = vm.createContext(win);
vm.runInContext(fs.readFileSync("config.js", "utf8"), ctxObj, { filename: "config.js" });
vm.runInContext(fs.readFileSync("game.js", "utf8"), ctxObj, { filename: "game.js" });
const T = win.__antifaTest;
T.state.mode = "running";
const G = T.state;
console.log("before: mode=", G.mode, "elapsed=", G.elapsed);
// place player + enemy
G.player.x = 1200; G.player.y = 1200;
G.enemies.push({ def: {id:"skinhead", xp:1}, x: 1320, y: 1260, hp: 500, maxHp: 500, r: 16, speed: 0, kx: 0, ky: 0, attackCd: 9, hitFlash: 0, wobble: 0, dead: false });
G.player.attackCds.molotov = 0;
// call fireMolotov directly via fireWeapons path: molotov cd is 0 so fireWeapons fires
console.log("weaponLevels molotov:", G.weaponLevels.molotov);
console.log("cds:", JSON.stringify(G.player.attackCds));
// step manually using pump? use the pump via pump directly:
G.mode = "title";
win.__antifaUnlockAudio();
// Use the real loop: start title and step through tick via pumping
const pump = win.eval2 => null;
// simpler: call tick via pump if exposed; else simulate by calling the internal functions
console.log("enemies before:", G.enemies.length);
// try calling fireWeapons if exported in some way
console.log("keys exposed:", Object.keys(T));
