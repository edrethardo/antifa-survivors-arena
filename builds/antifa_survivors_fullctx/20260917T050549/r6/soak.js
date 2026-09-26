const fs = require("fs"), path = require("path"), vm = require("vm");
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const src = (html.match(/<script>([\s\S]*?)<\/script>/) || [])[1];
let rafCb = null, simNow = 0;
function ctx2d() {
  const noop = () => {};
  return new Proxy({ canvas: null }, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k === "symbol") return undefined;
      if (k === "createLinearGradient" || k === "createRadialGradient" || k === "createConicGradient") return () => ({ addColorStop() {} });
      if (k === "measureText") return () => ({ width: 10 });
      if (k === "createPattern") return () => ({});
      return noop;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
function makeEl() { return { style: {}, textContent: "", innerHTML: "", className: "", classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, appendChild(c) { return c; } }; }
const win = { innerWidth: 430, innerHeight: 932, devicePixelRatio: 2, addEventListener: () => {}, removeEventListener: () => {}, requestAnimationFrame: (cb) => { rafCb = cb; return 1; }, location: { search: "?autoplay=1", href: "http://local/?autoplay=1" } };
win.performance = { now: () => simNow };
const canvas = { addEventListener: () => {}, style: {}, width: 0, height: 0, clientWidth: 430, clientHeight: 932, getBoundingClientRect: () => ({ left: 0, top: 0, width: 430, height: 932 }) };
canvas.getContext = () => (canvas.__ctx ||= ctx2d());
const doc = { getElementById: (id) => id === "game-canvas" ? canvas : makeEl(), addEventListener: () => {}, createElement: () => makeEl(), body: { appendChild() {} }, visibilityState: "visible" };
const sandbox = { window: win, document: doc, console, Math, JSON, Object, Array, Number, String, Boolean, Symbol, Promise, Set, Map, URLSearchParams, setTimeout, clearTimeout, performance: win.performance, location: win.location, addEventListener: win.addEventListener.bind(win), requestAnimationFrame: win.requestAnimationFrame };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInNewContext(src, sandbox, { filename: "soak.js" });

const DURATION_S = 240, FPS = 60;
let frames = 0, maxKills = 0, maxLevel = 1, allWeapons = new Set(), died = false;
let torchSeen = 0, trollSeen = 0;
for (let f = 0; f < FPS * DURATION_S; f++) {
  simNow += 1000 / 60;
  if (rafCb) { const cb = rafCb; rafCb = null; cb(simNow); }
  frames++;
  const st = win.__state; if (!st) continue;
  if (st.kills > maxKills) maxKills = st.kills;
  if (st.level > maxLevel) maxLevel = st.level;
  st.weapons.forEach(w => allWeapons.add(w));
  if (!st.alive) { died = true; break; }
  // introspect live enemy types via a probe: count by sampling is not exposed, so rely on code
}
const final = win.__state;
console.log("=== SOAK " + DURATION_S + "s ===");
console.log("frames:", frames, " died:", died, " final elapsed:", final && +final.elapsed.toFixed(1));
console.log("max kills:", maxKills, " max level:", maxLevel);
console.log("weapons ever owned:", [...allWeapons].join(", "));
const four = ["Baseball bat", "Brick", "Molotov cocktail", "Chain"].every(w => allWeapons.has(w));
console.log("all 4 weapons acquired:", four);
console.log("level-ups >= 3:", maxLevel >= 4);
process.exit((final && (four || died) && maxLevel >= 4) ? 0 : 1);