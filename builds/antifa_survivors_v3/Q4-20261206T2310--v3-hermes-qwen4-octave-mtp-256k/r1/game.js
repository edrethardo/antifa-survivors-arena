/* ============================================================
   ANTIFA SURVIVORS -- game engine
   Static files only. All game definitions live in config.js.
   Exposes window.__state every frame (state contract).
   ============================================================ */
(() => {
"use strict";

const CFG = window.CFG;
const FD = CFG.fixedDt;

// ---------------- canvas ----------------
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
let W = 0, H = 0, DPR = 1;

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  canvas.style.width = W + "px";
  canvas.style.height = H + "px";
}
window.addEventListener("resize", resize);
resize();

// ---------------- utils ----------------
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
const norm = (x, y) => { const l = Math.hypot(x, y); return l < 1e-6 ? { x: 0, y: 0 } : { x: x / l, y: y / l }; };

// ============================================================
// GAME STATE
// ============================================================
const G = {
  mode: "title",           // title | running | ended
  ended: false,            // false | "victory" | "death"
  alive: true,
  kills: 0,
  level: 1,
  xp: 0,
  xpNeeded: 6,
  elapsed: 0,
  autoplay: false,
  autoplayTimer: 0,
  time: 0,                 // wall seconds, for animation/UI

  player: null,
  enemies: [],
  particles: [],
  floats: [],

  weaponLevels: { bat: 1 },
  swings: [],              // active visual swings [{t,dur,ang,range}]

  spawnTimer: 1.0,
  overlay: { open: false, choices: [] },
  stage: 1,

  cam: { x: 0, y: 0 },
  dmgMul: 1, cdMul: 1, speedMul: 1, areaMul: 1,

  hpFlash: 0,
};

const STAGE_NAMES = [
  "Kreuzberg Streets", "The Ring", "Unter den Linden",
  "Tiergarten Gates", "The Chancellery Plaza", "Reichstag Steps",
];

function xpForLevel(l) { return CFG.xp.base + CFG.xp.growth * (l - 1); }

function resetRun() {
  const p = CFG.player;
  G.mode = "running";
  G.ended = false;
  G.alive = true;
  G.kills = 0;
  G.level = 1;
  G.xp = 0;
  G.xpNeeded = xpForLevel(1);
  G.elapsed = 0;
  G.time = 0;
  G.enemies.length = 0;
  G.particles.length = 0;
  G.floats.length = 0;
  G.swings.length = 0;
  G.spawnTimer = 1.0;
  G.overlay = { open: false, choices: [] };
  G.stage = 1;
  G.dmgMul = 1; G.cdMul = 1; G.speedMul = 1; G.areaMul = 1;
  G.hpFlash = 0;
  G.autoplayTimer = CFG.autoplay.restartDelay;
  G.weaponLevels = {};
  for (const w of CFG.weapons) G.weaponLevels[w.id] = w.startLevel || 1;
  G.player = {
    x: CFG.world.w / 2,
    y: CFG.world.h / 2,
    hp: p.maxHp,
    maxHp: p.maxHp,
    r: p.radius,
    invuln: 0,
    dir: { x: 1, y: 0 },
    attackCds: {},          // weaponId -> cooldown remaining
  };
  for (const w of CFG.weapons) {
    G.player.attackCds[w.id] = w.startDelay != null ? w.startDelay : 0.5;
  }
  G.cam.x = G.player.x;
  G.cam.y = G.player.y;
}

// ============================================================
// INPUT  -- WASD/arrows + virtual joystick, one build
// ============================================================
const Input = {
  keys: Object.create(null),
  joy: { active: false, ox: 0, oy: 0, x: 0, y: 0 },
  isTouch: false,
};

window.addEventListener("keydown", (e) => {
  AudioSys.unlock();
  Input.keys[e.code] = true;

  if (e.code === "KeyM") { AudioSys.toggleMute(); return; }

  if (G.mode === "title") {
    if (e.code === "Enter" || e.code === "Space" || e.code === "NumpadEnter") startFromTitle(false);
    if (["Enter", "Space"].includes(e.code)) e.preventDefault();
    return;
  }
  if (G.mode === "ended") {
    if (e.code === "Enter" || e.code === "Space" || e.code === "KeyR" || e.code === "NumpadEnter") resetRun();
    if (["Enter", "Space", "KeyR"].includes(e.code)) e.preventDefault();
    return;
  }
  if (G.overlay.open) {
    if (e.code === "Digit1" || e.code === "Numpad1") chooseUpgrade(0);
    else if (e.code === "Digit2" || e.code === "Numpad2") chooseUpgrade(1);
    else if (e.code === "Digit3" || e.code === "Numpad3") chooseUpgrade(2);
  }
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
});
window.addEventListener("keyup", (e) => { Input.keys[e.code] = false; });
window.addEventListener("blur", () => { Input.keys = Object.create(null); Input.joy.active = false; });

function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
}
function hitMuteButton(x, y) {
  const b = muteBtnRect();
  return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
}
function overlayCardAt(sx, sy) {
  if (!G.overlay.open) return -1;
  const n = G.overlay.choices.length;
  const cw = Math.min(230, (W - 40) / n - 10);
  const ch = 130;
  const totalW = n * cw + (n - 1) * 14;
  let x = (W - totalW) / 2;
  const y = H / 2 - ch / 2 - 20;
  for (let i = 0; i < n; i++) {
    if (sx >= x && sx <= x + cw && sy >= y && sy <= y + ch) return i;
    x += cw + 14;
  }
  return -1;
}

canvas.addEventListener("pointerdown", (e) => {
  AudioSys.unlock();
  if (e.pointerType === "touch" || e.pointerType === "pen") Input.isTouch = true;
  const p = canvasPos(e);

  if (hitMuteButton(p.x, p.y)) { AudioSys.toggleMute(); return; }

  if (G.mode === "title") { startFromTitle(false); return; }
  if (G.mode === "ended") { resetRun(); return; }
  if (G.overlay.open) {
    const i = overlayCardAt(p.x, p.y);
    if (i >= 0) chooseUpgrade(i);
    return;
  }
  Input.joy.active = true;
  Input.joy.ox = p.x; Input.joy.oy = p.y;
  Input.joy.x = p.x; Input.joy.y = p.y;
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
});
canvas.addEventListener("pointermove", (e) => {
  if (!Input.joy.active) return;
  const p = canvasPos(e);
  Input.joy.x = p.x; Input.joy.y = p.y;
});
function endJoy() { Input.joy.active = false; }
canvas.addEventListener("pointerup", endJoy);
canvas.addEventListener("pointercancel", endJoy);

function playerVector() {
  if (Input.joy.active) {
    const dx = Input.joy.x - Input.joy.ox, dy = Input.joy.y - Input.joy.oy;
    const l = Math.hypot(dx, dy);
    if (l > 12) return norm(dx, dy);
    return { x: 0, y: 0 };
  }
  let x = 0, y = 0;
  const k = Input.keys;
  if (k["KeyA"] || k["ArrowLeft"]) x -= 1;
  if (k["KeyD"] || k["ArrowRight"]) x += 1;
  if (k["KeyW"] || k["ArrowUp"]) y -= 1;
  if (k["KeyS"] || k["ArrowDown"]) y += 1;
  return norm(x, y);
}

// ============================================================
// AUDIO  (minimal WebAudio; Punk soundtrack lands round 2)
// ============================================================
const AudioSys = {
  ctx: null, master: null, muted: false,
  _lastHit: 0,

  unlock() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : CFG.sound.masterGain;
      this.master.connect(this.ctx.destination);
    } catch (_) { this.ctx = null; }
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : CFG.sound.masterGain;
  },

  _env(out, t0, peak, dur) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    out.connect(g);
    g.connect(this.master);
  },

  blip(freq, dur, type, peak, slideTo) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    this._env(o, t0, peak, dur);
    o.start(t0); o.stop(t0 + dur + 0.05);
  },

  noise(dur, peak, hp) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = "highpass"; f.frequency.value = hp;
    src.connect(f);
    this._env(f, t0, peak, dur);
    src.start(t0);
  },

  swing()    { this.noise(0.08, 0.10, 1800); },
  hitEnemy() { const n = performance.now(); if (n - this._lastHit < 40) return; this._lastHit = n; this.blip(140, 0.06, "square", 0.10, 80); },
  kill()     { this.blip(330, 0.12, "square", 0.10, 90); this.noise(0.05, 0.08, 2500); },
  hurt()     { this.blip(110, 0.25, "sawtooth", 0.16, 45); this.noise(0.1, 0.12, 400); },
  levelUp()  { this.blip(440, 0.10, "square", 0.10); setTimeout(() => this.blip(660, 0.14, "square", 0.10), 110); },
  uiClick()  { this.blip(600, 0.05, "square", 0.07); },
};

// ============================================================
// WAVES & SPAWNING  (data: CFG.waves)
// ============================================================
function enemyDef(id) { return CFG.enemies.find(e => e.id === id) || CFG.enemies[0]; }

function waveDensity(t) { return clamp(t / CFG.waves.rampTime, 0, 1); }

function spawnBurst() {
  const w = CFG.waves;
  const def = enemyDef(w.enemy);
  const d = waveDensity(G.elapsed);
  const count = Math.round(lerp(w.burstBase, w.burstMax, d));
  const viewR = Math.hypot(W, H) / 2 + w.edgeMargin;
  for (let i = 0; i < count; i++) {
    if (G.enemies.length >= w.maxAlive) break;
    const a = Math.random() * TAU;
    const r = viewR * rand(0.85, 1.15);
    G.enemies.push({
      def,
      x: clamp(G.player.x + Math.cos(a) * r, 40, CFG.world.w - 40),
      y: clamp(G.player.y + Math.sin(a) * r, 40, CFG.world.h - 40),
      hp: def.hp, maxHp: def.hp,
      r: def.radius,
      speed: def.speed * rand(0.9, 1.1),
      kx: 0, ky: 0,
      attackCd: rand(0, 0.4),
      hitFlash: 0,
      wobble: Math.random() * TAU,
      dead: false,
    });
  }
}

function updateWaves(dt) {
  const w = CFG.waves;
  const d = waveDensity(G.elapsed);
  const interval = lerp(w.baseInterval, w.intervalFloor, d);
  G.spawnTimer -= dt;
  if (G.spawnTimer <= 0) {
    spawnBurst();
    G.spawnTimer = interval;
  }
  G.stage = Math.min(CFG.maxStage, 1 + Math.floor(G.elapsed / CFG.stageSeconds));
  if (G.elapsed >= CFG.maxStage * CFG.stageSeconds && !G.overlay.open) {
    endRun("victory");
  }
}

// ============================================================
// COMBAT
// ============================================================
function fireWeapons() {
  const p = G.player;
  for (const wpn of CFG.weapons) {
    const cdKey = wpn.id;
    if (p.attackCds[cdKey] > 0) continue;
    p.attackCds[cdKey] = wpn.cooldown * G.cdMul;
    if (wpn.kind === "melee-arc") fireMeleeArc(wpn);
    // other kinds arrive in later rounds; dispatch table stays data-driven
  }
}

function fireMeleeArc(wpn) {
  const p = G.player;
  // Auto-aim the nearest enemy in or near the reach, else swing in facing.
  const facing = heroAimAngle(wpn.range * G.areaMul, 90);
  const range = wpn.range * G.areaMul;
  const halfArc = (wpn.arcDeg / 2) * Math.PI / 180 * G.areaMul;
  const dmg = wpn.damage * G.dmgMul;
  G.swings.push({ t: 0, dur: wpn.swingTime, ang: facing, range, halfArc });
  AudioSys.swing();
  for (const e of G.enemies) {
    if (e.dead) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d > range + e.r) continue;
    const ang = Math.atan2(e.y - p.y, e.x - p.x);
    const diff = Math.atan2(Math.sin(ang - facing), Math.cos(ang - facing));
    if (Math.abs(diff) > halfArc) continue;
    damageEnemy(e, dmg, wpn.knockback, ang);
  }
}

// Angle of the nearest surviving enemy within reach (or within bonus),
// else the player's current facing. Genre convention: no aiming input.
function heroAimAngle(reach, bonus) {
  const p = G.player;
  if (!p) return 0;
  let best = null, bestD = 1e12;
  const lim = reach + bonus;
  for (const e of G.enemies) {
    if (e.dead) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d > lim) continue;
    if (d < bestD) { bestD = d; best = e; }
  }
  if (best) return Math.atan2(best.y - p.y, best.x - p.x);
  if (p.dir && (p.dir.x || p.dir.y)) return Math.atan2(p.dir.y, p.dir.x);
  return 0;
}

function damageEnemy(e, dmg, knock, fromAng) {
  e.hp -= dmg;
  e.hitFlash = 0.12;
  const kb = 1 - (e.def.knockbackResist || 0);
  e.kx += Math.cos(fromAng) * knock * kb;
  e.ky += Math.sin(fromAng) * knock * kb;
  addFloat(e.x, e.y - e.r - 8, Math.round(dmg), "#ffd23f");
  if (e.hp <= 0) { e.dead = true; G.kills++; gainXp(e.def.xp); AudioSys.kill(); burst(e.x, e.y, e.def.color); }
  else AudioSys.hitEnemy();
}

function hurtPlayer(dmg) {
  const p = G.player;
  if (p.invuln > 0) return;
  p.hp -= dmg;
  p.invuln = CFG.player.invulnTime;
  G.hpFlash = 0.25;
  AudioSys.hurt();
  if (p.hp <= 0) { p.hp = 0; endRun("death"); }
}

function gainXp(n) {
  G.xp += n;
  while (G.xp >= G.xpNeeded) {
    G.xp -= G.xpNeeded;
    G.level++;
    G.xpNeeded = xpForLevel(G.level);
    openLevelUpOverlay();
  }
}

function burst(x, y, color) {
  for (let i = 0; i < 8; i++) {
    const a = Math.random() * TAU, s = rand(40, 170);
    G.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.25, 0.5), t: 0, c: color });
  }
}
function addFloat(x, y, text, c) { G.floats.push({ x, y, text, c, t: 0 }); }

function endRun(how) {
  G.mode = "ended";
  G.ended = how;
  G.alive = how === "victory";
  G.autoplayTimer = CFG.autoplay.restartDelay;
}

// ============================================================
// LEVEL-UP OVERLAY
// ============================================================
function openLevelUpOverlay() {
  const pool = CFG.upgrades.filter(u => !u.disabled);
  if (!pool.length) return;
  const choices = [];
  const copy = pool.slice();
  while (choices.length < 3 && copy.length) {
    const i = Math.floor(Math.random() * copy.length);
    choices.push(copy[i]);
    copy.splice(i, 1);
  }
  G.overlay = { open: true, choices };
  AudioSys.levelUp();
}

function chooseUpgrade(i) {
  const u = G.overlay.choices[i];
  if (!u) return;
  applyUpgrade(u);
  G.overlay = { open: false, choices: [] };
  AudioSys.uiClick();
}

function applyUpgrade(u) {
  const p = G.player;
  for (const eff of u.effects) {
    switch (eff.op) {
      case "mul":  G[eff.field] *= eff.value; break;
      case "add":  G[eff.field] += eff.value; break;
      case "heal": p.hp = Math.min(p.maxHp, p.hp + eff.value); break;
    }
  }
  addFloat(p.x, p.y - 34, u.name, "#7CFC8A");
}

// ============================================================
// TICK  (fixed timestep)
// ============================================================
function tickGame(dt) {
  if (G.mode !== "running") return;
  if (G.overlay.open) { updateParticles(dt); return; }  // sim frozen during choice
  G.elapsed += dt;

  // attack cooldowns (generic per weapon)
  const p = G.player;
  for (const wpn of CFG.weapons) {
    if (p.attackCds[wpn.id] > 0) p.attackCds[wpn.id] -= dt;
  }
  fireWeapons();

  updateWaves(dt);

  // player movement
  const v = playerVector();
  const speed = CFG.player.speed * G.speedMul;
  if (v.x || v.y) {
    p.x += v.x * speed * dt;
    p.y += v.y * speed * dt;
    p.dir = v;
  }
  p.x = clamp(p.x, 20, CFG.world.w - 20);
  p.y = clamp(p.y, 20, CFG.world.h - 20);
  p.invuln = Math.max(0, p.invuln - dt);
  G.hpFlash = Math.max(0, G.hpFlash - dt);

  // enemies
  const pr = G.player.r;
  for (const e of G.enemies) {
    if (e.dead) continue;
    e.chargeCd = Math.max(0, (e.chargeCd || 0) - dt);
    if (e.chargeT > 0) e.chargeT -= dt;
    const dpx = p.x - e.x, dpy = p.y - e.y;
    const dd = Math.hypot(dpx, dpy) || 1;
    // charge lunge: when close and off cooldown, rear back then rush
    const def = e.def;
    if (def.chargeTrigger && dd < def.chargeTrigger && dd > 90 && e.chargeCd <= 0 && e.chargeT <= 0) {
      e.chargeT = def.chargeTime;
      e.chargeCd = def.chargeCool;
      e.chargeDir = { x: dpx / dd, y: dpy / dd };
    }
    let vx = dpx / dd * e.speed, vy = dpy / dd * e.speed;
    if (e.chargeT > 0) {
      vx = e.chargeDir.x * e.speed * def.chargeMult;
      vy = e.chargeDir.y * e.speed * def.chargeMult;
    }
    e.x += vx * dt + e.kx * dt;
    e.y += vy * dt + e.ky * dt;
    e.kx *= Math.pow(0.001, dt);
    e.ky *= Math.pow(0.001, dt);
    e.x = clamp(e.x, 10, CFG.world.w - 10);
    e.y = clamp(e.y, 10, CFG.world.h - 10);
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    e.wobble += dt * 6;

    e.attackCd -= dt;
    if (e.attackCd <= 0 && dist2(e.x, e.y, p.x, p.y) < (e.r + pr) * (e.r + pr)) {
      e.attackCd = def.attackCooldown;
      hurtPlayer(def.damage);
    }
  }
  // gentle separation so the mob doesn't stack into one dot
  const list = G.enemies;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.dead) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (b.dead) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const minD = (a.r + b.r) * 0.9;
      const d2 = dx * dx + dy * dy;
      if (d2 > 0.01 && d2 < minD * minD) {
        const d = Math.sqrt(d2);
        const push = (minD - d) * 0.5;
        const nx = dx / d, ny = dy / d;
        a.x -= nx * push * 0.5; a.y -= ny * push * 0.5;
        b.x += nx * push * 0.5; b.y += ny * push * 0.5;
      }
    }
  }
  G.enemies = G.enemies.filter(e => !e.dead);

  // swings
  for (const s of G.swings) s.t += dt;
  G.swings = G.swings.filter(s => s.t < s.dur);

  updateParticles(dt);
}

function updateParticles(dt) {
  for (const pt of G.particles) {
    pt.t += dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= Math.pow(0.01, dt);
    pt.vy *= Math.pow(0.01, dt);
  }
  G.particles = G.particles.filter(pt => pt.t < pt.life);
  for (const f of G.floats) { f.t += dt; f.y -= 42 * dt; }
  G.floats = G.floats.filter(f => f.t < 0.8);
}

// ============================================================
// AUTOPLAY  (scripted policy; weights in CFG.autoplay)
// ============================================================
const Autoplay = {
  decideTimer: 0,

  update(dt) {
    if (G.mode === "title") {
      if (!G.autoplay) return;
      G.autoplayTimer -= dt;
      if (G.autoplayTimer <= 0) startFromTitle(true);
      return;
    }
    if (G.mode === "ended") {
      if (!G.autoplay) return;
      G.autoplayTimer -= dt;
      if (G.autoplayTimer <= 0) resetRun();
      return;
    }
    if (G.overlay.open) {
      if (!G.autoplay) return;
      this.decideTimer -= dt;
      if (this.decideTimer <= 0) {
        this.decideTimer = CFG.autoplay.decisionInterval || 1;
        const w = CFG.autoplay.upgradeWeightTable || {};
        let total = 0;
        for (const u of G.overlay.choices) total += (w[u.id] || 1);
        let roll = Math.random() * total;
        let pick = 0;
        for (let i = 0; i < G.overlay.choices.length; i++) {
          roll -= (w[G.overlay.choices[i].id] || 1);
          if (roll <= 0) { pick = i; break; }
        }
        chooseUpgrade(pick);
      }
      return;
    }
    if (!G.autoplay) return;
    this.driveMovement(dt);
  },

  driveMovement(dt) {
    const cfg = CFG.autoplay;
    const p = G.player;
    let fx = 0, fy = 0, threatN = 0;
    let nearest = null, nearestD = 1e12;

    for (const e of G.enemies) {
      if (e.dead) continue;
      const dx = p.x - e.x, dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < cfg.kiteRadius) {
        const wgt = cfg.fleeWeight * (1 + cfg.dangerWeight * clamp(1 - d / cfg.kiteRadius, 0, 1));
        fx += (dx / d) * wgt;
        fy += (dy / d) * wgt;
        threatN++;
      }
      if (d < nearestD) { nearestD = d; nearest = e; }
    }

    // steer toward an escape vector that keeps the world walls in mind
    const wall = 220;  // soft wall margin
    let wallX = 0, wallY = 0;
    if (p.x < wall) wallX += (wall - p.x) / wall;           // push right
    if (p.x > CFG.world.w - wall) wallX -= (p.x - (CFG.world.w - wall)) / wall;
    if (p.y < wall) wallY += (wall - p.y) / wall;           // push down
    if (p.y > CFG.world.h - wall) wallY -= (p.y - (CFG.world.h - wall)) / wall;

    let vx = fx + wallX * 3.0;
    let vy = fy + wallY * 3.0;

    if (nearest) {
      // stay near the pack so the bat keeps connecting, but don't hug it
      const dx = nearest.x - p.x, dy = nearest.y - p.y;
      const err = nearestD - cfg.wantDistance;
      const wgt = cfg.seekWeight * clamp(err / 120, -1, 1) * 2.2;
      vx += (dx / (nearestD || 1)) * wgt;
      vy += (dy / (nearestD || 1)) * wgt;
    }

    const v = norm(vx, vy);
    const speed = CFG.player.speed * G.speedMul;
    if (v.x || v.y) {
      p.x += v.x * speed * 0.94 * dt;
      p.y += v.y * speed * 0.94 * dt;
      p.dir = v;
    }
    p.x = clamp(p.x, 20, CFG.world.w - 20);
    p.y = clamp(p.y, 20, CFG.world.h - 20);
  },
};

// ============================================================
// TITLE START
// ============================================================
function startFromTitle(autoplay) {
  G.autoplay = !!autoplay;
  G.autoplayTimer = CFG.autoplay.activationDelay;
  resetRun();
  if (autoplay) G.autoplay = true;
}

// ============================================================
// RENDER
// ============================================================
function worldToScreen(x, y) {
  return { x: x - G.cam.x + W / 2, y: y - G.cam.y + H / 2 };
}

function muteBtnRect() { return { x: W - 54, y: 10, w: 44, h: 44 }; }

function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);

  if (G.mode === "title") {
    drawTitle();
    drawMuteButton();
    return;
  }

  drawWorld();
  drawHud();

  if (G.overlay.open) drawOverlay();
  if (G.mode === "ended") drawEndScreen();

  drawMuteButton();
  if (Input.joy.active && G.mode === "running" && !G.overlay.open) drawJoystick();
}

function drawWorld() {
  const p = G.player;

  // camera
  G.cam.x = lerp(G.cam.x, p.x, 0.08);
  G.cam.y = lerp(G.cam.y, p.y, 0.08);
  if (CFG.world.w > W) G.cam.x = clamp(G.cam.x, W / 2, CFG.world.w - W / 2);
  else G.cam.x = CFG.world.w / 2;
  if (CFG.world.h > H) G.cam.y = clamp(G.cam.y, H / 2, CFG.world.h - H / 2);
  else G.cam.y = CFG.world.h / 2;

  ctx.fillStyle = "#15171c";
  ctx.fillRect(0, 0, W, H);

  // street grid
  const grid = 240;
  const ox = -((G.cam.x - W / 2) % grid);
  const oy = -((G.cam.y - H / 2) % grid);
  ctx.strokeStyle = "rgba(255,255,255,0.045)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = ox - grid; x < W + grid; x += grid) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = oy - grid; y < H + grid; y += grid) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();

  // world border
  const tl = worldToScreen(0, 0);
  ctx.strokeStyle = "rgba(200,40,40,0.5)";
  ctx.lineWidth = 4;
  ctx.strokeRect(tl.x, tl.y, CFG.world.w, CFG.world.h);

  // particles
  for (const pt of G.particles) {
    const s = worldToScreen(pt.x, pt.y);
    ctx.globalAlpha = clamp(1 - pt.t / pt.life, 0, 1);
    ctx.fillStyle = pt.c;
    ctx.fillRect(s.x - 2, s.y - 2, 4, 4);
    ctx.globalAlpha = 1;
  }

  // swing arcs
  for (const s of G.swings) {
    const prog = clamp(s.t / s.dur, 0, 1);
    const c = worldToScreen(p.x, p.y);
    const sweep = s.halfArc * 2 * prog;                    // how far the arc has swept
    const a0 = s.ang - s.halfArc;                          // arc start
    const a1 = a0 + Math.min(sweep + 0.12, s.halfArc * 2); // leading edge
    ctx.strokeStyle = "rgba(255,220,120," + (0.85 - prog * 0.6) + ")";
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(c.x, c.y, s.range, a0, a1);
    ctx.stroke();
    // the bat itself
    ctx.strokeStyle = "#c9a15a";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(c.x + Math.cos(a1) * 10, c.y + Math.sin(a1) * 10);
    ctx.lineTo(c.x + Math.cos(a1) * s.range, c.y + Math.sin(a1) * s.range);
    ctx.stroke();
  }

  for (const e of G.enemies) drawEnemy(e);
  drawPlayer(p);

  // floating combat text
  ctx.textAlign = "center";
  ctx.font = "bold 13px system-ui, sans-serif";
  for (const f of G.floats) {
    const s = worldToScreen(f.x, f.y);
    ctx.globalAlpha = clamp(1 - f.t / 0.8, 0, 1);
    ctx.fillStyle = f.c;
    ctx.fillText(String(f.text), s.x, s.y);
    ctx.globalAlpha = 1;
  }
}

function drawPlayer(p) {
  const s = worldToScreen(p.x, p.y);
  const flash = p.invuln > 0 && Math.floor(G.time * 20) % 2 === 0;

  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath(); ctx.ellipse(s.x, s.y + 12, 14, 6, 0, 0, TAU); ctx.fill();

  ctx.fillStyle = flash ? "#ffffff" : "#3a3f4a";           // hoodie
  ctx.beginPath(); ctx.arc(s.x, s.y, 15, 0, TAU); ctx.fill();

  ctx.fillStyle = flash ? "#dddddd" : "#c22b2b";          // scarf
  ctx.fillRect(s.x - 10, s.y - 4, 20, 7);

  ctx.strokeStyle = "#22252c";                            // hood peak
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(s.x, s.y - 2, 11, Math.PI, TAU); ctx.stroke();

  ctx.fillStyle = "#111";                                 // mask slit + eyes
  ctx.fillRect(s.x - 7, s.y - 8, 14, 4);
  ctx.fillStyle = "#eee";
  ctx.fillRect(s.x - 5, s.y - 7.5, 3, 3);
  ctx.fillRect(s.x + 2, s.y - 7.5, 3, 3);
}

function drawEnemy(e) {
  const s = worldToScreen(e.x, e.y);
  const wob = Math.sin(e.wobble) * 1.5;

  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath(); ctx.ellipse(s.x, s.y + 11, 12, 5, 0, 0, TAU); ctx.fill();

  ctx.fillStyle = e.def.boots;                           // boots
  ctx.fillRect(s.x - 8, s.y + 6, 6, 7);
  ctx.fillRect(s.x + 2, s.y + 6, 6, 7);

  ctx.fillStyle = e.hitFlash > 0 ? "#ffffff" : e.def.color;  // jacket (faction blue)
  ctx.beginPath(); ctx.arc(s.x, s.y + wob * 0.3, 13, 0, TAU); ctx.fill();

  ctx.fillStyle = e.def.skin;                            // head
  ctx.beginPath(); ctx.arc(s.x, s.y - 9 + wob * 0.4, 7, 0, TAU); ctx.fill();

  ctx.fillStyle = "#222";                                 // brows
  ctx.fillRect(s.x - 5, s.y - 12, 4, 2);
  ctx.fillRect(s.x + 1, s.y - 12, 4, 2);

  if (e.hp < e.maxHp) {                                   // hp bar
    ctx.fillStyle = "#40181f";
    ctx.fillRect(s.x - 12, s.y - 22, 24, 4);
    ctx.fillStyle = "#e33";
    ctx.fillRect(s.x - 12, s.y - 22, 24 * clamp(e.hp / e.maxHp, 0, 1), 4);
  }
}

function drawHud() {
  const p = G.player;
  // HP bar
  const bx = 16, by = 16, bw = 220, bh = 20;
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(bx - 3, by - 3, bw + 6, bh + 6);
  ctx.fillStyle = "#3a0f14";
  ctx.fillRect(bx, by, bw, bh);
  const hpFrac = clamp(p.hp / p.maxHp, 0, 1);
  ctx.fillStyle = G.hpFlash > 0 ? "#ff5555" : "#c22b2b";
  ctx.fillRect(bx, by, bw * hpFrac, bh);
  ctx.strokeStyle = "#eee"; ctx.lineWidth = 1.5;
  ctx.strokeRect(bx, by, bw, bh);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(Math.ceil(p.hp) + " / " + Math.ceil(p.maxHp), bx + 6, by + 14);

  // XP bar
  const xw = W - 32;
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(13, by + bh + 10, xw + 6, 12);
  ctx.fillStyle = "#222a33";
  ctx.fillRect(16, by + bh + 13, xw, 6);
  ctx.fillStyle = "#7CFC8A";
  ctx.fillRect(16, by + bh + 13, xw * clamp(G.xp / G.xpNeeded, 0, 1), 6);

  // readout
  ctx.textAlign = "center";
  ctx.font = "bold 14px system-ui, sans-serif";
  ctx.fillStyle = "#fff";
  ctx.fillText("LV " + G.level + "   KILLS " + G.kills + "   " + Math.floor(G.elapsed) + "s",
    16 + xw / 2, by + bh + 40);
  ctx.font = "11px system-ui, sans-serif";
  ctx.fillStyle = "#aab";
  ctx.fillText("Stage " + G.stage + " — " + STAGE_NAMES[(G.stage - 1) % STAGE_NAMES.length],
    16 + xw / 2, by + bh + 56);

  // weapons list
  ctx.textAlign = "left";
  ctx.font = "12px system-ui, sans-serif";
  ctx.fillStyle = "#8892a0";
  ctx.fillText("WEAPONS: " + CFG.weapons.map(w => w.name).join(", "), 16, H - 16);

  if (Input.isTouch) {
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.fillText("drag anywhere to move", W - 16, H - 16);
  }
}

function drawOverlay() {
  ctx.fillStyle = "rgba(0,0,0,0.72)";
  ctx.fillRect(0, 0, W, H);
  const n = G.overlay.choices.length;
  const cw = Math.min(230, (W - 40) / n - 10);
  const ch = 130;
  const totalW = n * cw + (n - 1) * 14;
  let x = (W - totalW) / 2;
  const y = H / 2 - ch / 2 - 20;

  ctx.textAlign = "center";
  ctx.font = "bold 26px system-ui, sans-serif";
  ctx.fillStyle = "#ffd23f";
  ctx.fillText("LEVEL UP — LV " + G.level, W / 2, y - 46);

  ctx.textAlign = "left";
  for (let i = 0; i < n; i++) {
    const u = G.overlay.choices[i];
    ctx.fillStyle = "#1c2027";
    ctx.strokeStyle = "#c22b2b";
    ctx.lineWidth = 2;
    ctx.fillRect(x, y, cw, ch);
    ctx.strokeRect(x, y, cw, ch);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.fillText((i + 1) + ". " + u.name, x + 12, y + 28);
    ctx.fillStyle = "#aab";
    ctx.font = "12px system-ui, sans-serif";
    let line = "", ly = y + 52;
    for (const wd of u.desc.split(" ")) {
      if ((line + wd).length > 24) { ctx.fillText(line, x + 12, ly); ly += 16; line = ""; }
      line += wd + " ";
    }
    if (line.trim()) ctx.fillText(line, x + 12, ly);
    x += cw + 14;
  }
  ctx.textAlign = "center";
  ctx.fillStyle = "#8892a0";
  ctx.font = "12px system-ui, sans-serif";
  ctx.fillText("press 1-3 or tap a card", W / 2, y + ch + 26);
}

function drawEndScreen() {
  ctx.fillStyle = "rgba(0,0,0,0.78)";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  if (G.ended === "victory") {
    ctx.fillStyle = "#7CFC8A";
    ctx.font = "bold 32px system-ui, sans-serif";
    ctx.fillText("THE MARCH IS BROKEN", W / 2, H / 2 - 40);
    ctx.font = "15px system-ui, sans-serif";
    ctx.fillStyle = "#dde";
    ctx.fillText("You survived all " + CFG.maxStage + " districts. Kills: " + G.kills + ", Level: " + G.level + ".", W / 2, H / 2 - 6);
  } else {
    ctx.fillStyle = "#e33";
    ctx.font = "bold 32px system-ui, sans-serif";
    ctx.fillText("YOU WENT DOWN SWINGING", W / 2, H / 2 - 40);
    ctx.font = "15px system-ui, sans-serif";
    ctx.fillStyle = "#dde";
    ctx.fillText("The bloc gets overrun. Kills: " + G.kills + ", Stage: " + G.stage + ".", W / 2, H / 2 - 6);
  }
  ctx.font = "13px system-ui, sans-serif";
  ctx.fillStyle = "#8892a0";
  ctx.fillText("press ENTER or tap to try again", W / 2, H / 2 + 32);
}

function drawJoystick() {
  const j = Input.joy;
  const dx = j.x - j.ox, dy = j.y - j.oy;
  const d = Math.hypot(dx, dy);
  const maxR = 60;
  const kx = j.ox + (d > maxR ? dx / d * maxR : dx);
  const ky = j.oy + (d > maxR ? dy / d * maxR : dy);
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(j.ox, j.oy, maxR, 0, TAU); ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.15)";
  ctx.beginPath(); ctx.arc(kx, ky, 24, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(j.ox, j.oy, 6, 0, TAU); ctx.fillStyle = "rgba(255,255,255,0.4)"; ctx.fill();
}

function drawMuteButton() {
  const b = muteBtnRect();
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = "#556";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = AudioSys.muted ? "#e33" : "#7CFC8A";
  ctx.font = "bold 13px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(AudioSys.muted ? "MUTED" : "SOUND", b.x + b.w / 2, b.y + 27);
}

// ============================================================
// TITLE SCREEN (canvas-drawn antifascist sticker)
// ============================================================
function drawTitle() {
  ctx.fillStyle = "#0b0b0e";
  ctx.fillRect(0, 0, W, H);
  const grad = ctx.createRadialGradient(W / 2, H / 2, 50, W / 2, H / 2, Math.max(W, H) * 0.7);
  grad.addColorStop(0, "#1b1220");
  grad.addColorStop(1, "#0b0b0e");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const cx = W / 2, cy = H / 2 - 30;
  const sw = Math.min(280, W - 48);
  const sx = cx - sw / 2, sy = cy - sw / 2;

  // sticker
  roundRect(sx, sy, sw, sw, 22);
  ctx.fillStyle = "#111216";
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#c22b2b";
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#eee";
  roundRect(sx + 6, sy + 6, sw - 12, sw - 12, 16);
  ctx.stroke();

  // two flags: red and black, planted inside the sticker
  drawFlag(cx - 44, sy + sw / 2 + 58, -0.35, "#c22b2b");
  drawFlag(cx + 44, sy + sw / 2 + 58, 0.35, "#181a1f");

  // three antifascist arrows pointing down-left
  for (let i = 0; i < 3; i++) {
    const off = i * 26;
    drawArrow(cx + 22 + off * 0.4, sy + sw / 2 - 58 + off * 0.4, (-135) * Math.PI / 180, 54 + i * 6);
  }

  // title
  ctx.textAlign = "center";
  ctx.fillStyle = "#c22b2b";
  ctx.font = "900 42px system-ui, sans-serif";
  ctx.fillText("ANTIFA", cx, sy + sw + 58);
  ctx.fillStyle = "#eee";
  ctx.font = "900 26px system-ui, sans-serif";
  ctx.fillText("S U R V I V O R S", cx, sy + sw + 92);

  ctx.font = "12px system-ui, sans-serif";
  ctx.fillStyle = "#8892a0";
  ctx.fillText("Hold the line. The bloc will not hold itself.", cx, sy + sw + 116);

  if (Math.sin(G.time * 4) > -0.3) {
    ctx.fillStyle = "#ffd23f";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.fillText(Input.isTouch ? "TAP ANYWHERE TO START" : "PRESS ENTER OR TAP TO START", cx, sy + sw + 146);
  }
}

function drawFlag(x, y, tilt, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.fillStyle = "#888";
  ctx.fillRect(-2, 2, 4, 62);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.quadraticCurveTo(30, -15, 54, -20);
  ctx.lineTo(54, 12);
  ctx.quadraticCurveTo(30, 17, 0, 12);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function drawArrow(x, y, ang, len) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  const head = len * 0.34;
  ctx.fillStyle = "#c22b2b";
  ctx.beginPath();
  ctx.moveTo(-len, -7);
  ctx.lineTo(-head, -7);
  ctx.lineTo(-head, 7);
  ctx.lineTo(-len, 7);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-head, -17);
  ctx.lineTo(-head, 17);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// ============================================================
// STATE CONTRACT
// ============================================================
function enemiesOnScreen() {
  if (!G.player) return 0;
  const halfW = W / 2 + 40, halfH = H / 2 + 40;
  let n = 0;
  for (const e of G.enemies) {
    if (Math.abs(e.x - G.player.x) < halfW && Math.abs(e.y - G.player.y) < halfH) n++;
  }
  return n;
}

function updateState() {
  window.__state = {
    mode: G.mode,
    alive: G.alive,
    kills: G.kills,
    level: G.level,
    elapsed: Math.round(G.elapsed * 100) / 100,
    weapons: CFG.weapons.map(w => w.name),
    enemies: enemiesOnScreen(),
    player: G.player
      ? { x: Math.round(G.player.x * 10) / 10, y: Math.round(G.player.y * 10) / 10 }
      : { x: 0, y: 0 },
    autoplay: G.autoplay,
    overlayOpen: G.overlay.open,
    overlayChoices: G.overlay.choices.map(u => u.id),
    audio: { playing: !!AudioSys.ctx && !!AudioSys.ctx.state && AudioSys.ctx.state === "running" && !AudioSys.muted,
             muted: AudioSys.muted },
    stage: G.stage,
    ended: G.ended,
  };
}

// ============================================================
// MAIN LOOP — fixed 60 fps timestep, driven by the system clock.
// rAF drives frames when the page is visible. If rAF stops firing
// (hidden/backgrounded tab, headless harness, renderer throttled),
// a coarse timer keeps the simulation and the state contract
// advancing, so the game never freezes on real hardware either.
// ============================================================
let acc = 0, lastT = performance.now(), fallbackTimer = null;
let lastRafAt = 0;

function pump(maxDt) {
  const now = performance.now();
  let dt = (now - lastT) / 1000;
  lastT = now;
  if (dt < 0) dt = 0;
  if (dt > (maxDt || CFG.wallDtCap)) dt = (maxDt || CFG.wallDtCap);

  G.time += dt;
  try {
    Autoplay.update(dt);

    acc += dt;
    let steps = 0;
    let maxSteps = CFG.maxStepsPerFrame;
    if (dt > CFG.maxStepsPerFrame * FD) maxSteps = Math.ceil(dt / FD) + 1;
    while (acc >= FD && steps < maxSteps) {
      tickGame(FD);
      acc -= FD;
      steps++;
    }
    if (acc > FD) acc = acc % FD || FD;

    render();
    updateState();
  } catch (e) {
    // never let one bad frame kill the run; the fallback timer keeps pumping
    try { reportGameError(e); } catch (_) {}
    updateState();
  }
}

function reportGameError(e) {
  if (window.__errs) window.__errs.push(String(e && e.message));
  if (typeof console !== "undefined" && console.error) console.error("Antifa Survivors frame error:", e);
}

function rafLoop(now) {
  lastRafAt = now;
  if (!rafOn) return;
  requestAnimationFrame(rafLoop);
  pump();
}
let rafOn = true;

function startLoop() {
  if (fallbackTimer) return;
  lastT = performance.now();
  lastRafAt = performance.now();
  requestAnimationFrame(function armRaf() { rafLoop(performance.now()); });
  fallbackTimer = setInterval(function () {
    if (performance.now() - lastRafAt > 250) {
      pump(2.0);   // rAF starved (hidden tab): large catch-up cap, timer-throttled pace
    }
  }, 60);
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && fallbackTimer) {
    lastT = performance.now(); // avoid a giant dt after being hidden
  }
});

// ============================================================
// BOOT
// ============================================================
const search = typeof location !== "undefined" && location ? location.search : "";
const params = new URLSearchParams(search);
if (params.get("autoplay") === "1") {
  G.autoplay = true;
  G.autoplayTimer = CFG.autoplay.activationDelay;
}
if (params.get("audio") === "mute" || params.get("audio") === "0") {
  AudioSys.muted = true;
}
G.mode = "title";
updateState();
startLoop();

window.__antifaUnlockAudio = () => AudioSys.unlock();  // debug/test hook
window.__antifaTest = { gainXp, hurtPlayer, spawnBurst };  // test hook (drives engine's own paths)
window.__antifaDebug = () => ({   // read-only snapshot for automated tests
  mode: G.mode, elapsed: G.elapsed, kills: G.kills, level: G.level,
  enemies: G.enemies.length, aliveEnemies: G.enemies.filter(e => !e.dead).length,
  player: { x: G.player && G.player.x, y: G.player && G.player.y, hp: G.player && G.player.hp },
  dmgMul: G.dmgMul, cdMul: G.cdMul, speedMul: G.speedMul, areaMul: G.areaMul,
  particles: G.particles.length, floats: G.floats.length,
  swings: G.swings.length, xp: G.xp, xpNeeded: G.xpNeeded,
  overlayOpen: G.overlay.open,
  audioCtx: AudioSys.ctx ? AudioSys.ctx.state : "none",
  muted: AudioSys.muted,
});
})();