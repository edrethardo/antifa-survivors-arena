/* ============================================================
   ANTIFA SURVIVORS -- game engine  (round 6: bosses + districts + ending)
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
  bricks: [],              // brick projectiles [{x,y,vx,vy,life,dmg,r,hits}]
  chains: [],              // chain boomerangs [{x,y,ang,dist,phase,...}]
  pools: [],               // molotov fire pools [{x,y,r,ttl,tickT,...}]
  orbits: [],              // banner orbiters [{weaponId, ang, lastHit}]
  zones: [],               // paint/smoke zones [{type,x,y,r,ttl,...}]
  pulses: [],              // aura pulse rings [{t,dur,r}]
  enemyProjectiles: [],    // propagandist shots [{x,y,vx,vy,...}]
  gems: [],                // dropped XP gems [{x,y,vx,vy,value,t}]
  bystanders: [],          // neutral civilians wandering the arena [{x,y,...}]
  allies: [],              // allied figures fighting for the bloc [{hp,atkCd,...}]
  flares: [],              // incoming flare strikes [{x,y,t,dur,dmg,r}]
  flyerT: 0,               // flyer-drop conversion roll timer
  convertCount: 0,         // live converts owned by Flyer drop
  bystanderRespawnT: 0,    // respawn pacing for the crowd
  militiaConverted: 0,     // bystanders the Nipsters turned into militia (stat)
  soundCdMul: 1,           // sound-system cooldown multiplier for the player (recomputed per frame)
  soundRadius: 0,          // sound-system aura radius this frame (0 = not owned)
  passiveStacks: {},       // round 5: passive id -> stacks held
  chests: [],              // round 5: supply crates waiting to be opened [{x,y,t,tt}]
  evolvedFrom: {},         // round 5: base weapon ids already evolved (retired)
  armour: 0,               // round 5: flat damage reduction per hit
  acquireMul: 1,           // round 5: <1 slows the crowd closing in (mask)
  projectileBonus: 0,       // round 5: flat bonus to projectile / strike amounts
  groups: {},              // per-wave-group spawn timers {id: seconds}
  banner: null,            // round 6: top-center announcement {text, t}
  stageClock: 0,           // round 6: district progress (freezes while a boss lives)
  bossesSpawned: {},       // round 6: districts that already sent their boss {stage: true}
  bossKills: 0,            // round 6: bosses felled this run

  spawnTimer: 1.0,
  overlay: { open: false, choices: [] },
  pendingLevels: 0,          // queued level-ups awaiting a choice
  stage: 1,

  cam: { x: 0, y: 0 },
  dmgMul: 1, cdMul: 1, speedMul: 1, areaMul: 1,
  kettleSlow: 1, playerSlowT: 0, playerSlowFactor: 1,
  weaponCdPenalty: 0, weaponCdPenaltyT: 0,

  hpFlash: 0,

  // round 7: game-feel state (all values/behaviors read from CFG.fx / CFG.sound)
  shake: { t: 0, amp: 0 },        // screen shake: remaining seconds / peak px
  shakeEnabled: true,            // master switch (toggle for tests)
  shakeX: 0, shakeY: 0,          // per-frame offset applied in drawWorld
  critFlash: 0,                 // 0..1 bright tint on a critical hit
  lowHpPulse: 0,                // 0..1 heartbeat intensity as the player nears death
  lastWarnT: 0,                 // low-HP thump throttle (seconds)
  musicState: null,             // current music-react target ("normal"|"boss"|"levelup"|"death"|"victory")
};

const STAGE_NAMES = [
  "Kreuzberg Streets", "The Ring", "Unter den Linden",
  "Tiergarten Gates", "The Chancellery Plaza", "Reichstag Steps",
];

function stageName(n) {
  const s = CFG.stages && CFG.stages[(n - 1) % CFG.stages.length];
  return s ? s.name : "The Streets";
}
function xpForLevel(l) { return CFG.xp.base + CFG.xp.growth * (l - 1); }
function weaponDef(id) { return CFG.weapons.find(w => w.id === id); }
function weaponLevel(id) { return G.weaponLevels[id] || 0; }
function weaponMaxLevel(w) { return (w && w.maxLevel) || CFG.maxLevel || 8; }
function ownedWeaponIds() { return CFG.weapons.filter(w => weaponLevel(w.id) > 0).map(w => w.id); }

// Per-level effective stats. Every weapon's levels are pure data deltas
// (config.js), no hardcoded level rules.
function weaponStats(w) {
  const L = Math.max(1, weaponLevel(w.id));
  const n = L - 1;
  const area = G.areaMul * passiveMul("areaMul");   // spray paint widens everything
  return {
    level: L,
    damage: (w.damage + (w.dmgPerLevel || 0) * n) * passiveMul("dmgMul"),
    cooldown: Math.max(0.15, (w.cooldown - (w.cdPerLevel || 0) * n) * G.cdMul) * (G.soundCdMul || 1) * passiveMul("cdMul"),
    range: (w.range + (w.rangePerLevel || 0) * n) * (w.kind === "melee-arc" ? area : 1),
    arc: w.arcDeg != null ? (w.arcDeg + (w.arcPerLevel || 0) * n) * area : 0,
    projectiles: w.projectiles != null ? w.projectiles + Math.floor(L / 4) + (G.projectileBonus || 0) : 0,
    poolRadius: (w.poolRadius != null ? w.poolRadius + (w.poolRadiusPerLevel || 0) * n : 0) * area,
    poolDamage: w.poolDamage != null ? w.poolDamage + (w.poolDamagePerLevel || 0) * n : 0,
    poolDuration: w.poolDuration != null ? w.poolDuration + (w.poolDurationPerLevel || 0) * n : 0,
    chainDistance: w.chainDistance != null ? w.chainDistance + (w.chainDistancePerLevel || 0) * n : 0,
    auraRadius: w.auraRadius != null ? (w.auraRadius + (w.auraRadiusPerLevel || 0) * n) * area : 0,
  };
}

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
  G.bricks.length = 0;
  G.chains.length = 0;
  G.pools.length = 0;
  G.orbits.length = 0;
  G.zones.length = 0;
  G.pulses.length = 0;
  G.enemyProjectiles.length = 0;
  G.gems.length = 0;
  G.bystanders.length = 0;
  G.allies.length = 0;
  G.flares.length = 0;
  G.convertCount = 0;
  G.militiaConverted = 0;
  G.bystanderRespawnT = 0;
  G.flyerT = 0;
  G.soundCdMul = 1;
  G.soundRadius = 0;
  seedBystanders();
  G.groups = {};
  for (const g of CFG.waves.groups) G.groups[g.id] = null;
  G.spawnTimer = 1.0;
  G.overlay = { open: false, choices: [] };
  G.pendingLevels = 0;
  G.stage = 1;
  G.stageClock = 0;
  G.bossesSpawned = {};
  G.bossKills = 0;
  G.banner = null;
  G.dmgMul = 1; G.cdMul = 1; G.speedMul = 1; G.areaMul = 1;
  G.kettleSlow = 1;
  G.playerSlowT = 0;        // movement-slow timer (kettle blockade / propagandist debuffs)
  G.playerSlowFactor = 1;   // the slow applied while playerSlowT > 0
  G.weaponCdPenaltyT = 0;   // propagandist debuff timer
  G.weaponCdPenalty = 0;    // fraction added to weapon cooldowns while debuffed
  G.hpFlash = 0;
  G.autoplayTimer = CFG.autoplay.restartDelay;
  G.passiveStacks = {};
  G.chests.length = 0;
  G.evolvedFrom = {};
  G.armour = 0; G.acquireMul = 1; G.projectileBonus = 0;
  G.weaponLevels = {};
  for (const w of CFG.weapons) G.weaponLevels[w.id] = w.startLevel || 0;
  // the starting weapon (startLevel) is the only one owned
  if (!CFG.weapons.some(w => (w.startLevel || 0) > 0)) {
    if (CFG.weapons[0]) G.weaponLevels[CFG.weapons[0].id] = 1;
  }
  G.player = {
    x: CFG.world.w / 2,
    y: CFG.world.h / 2,
    hp: p.maxHp,
    maxHp: p.maxHp,
    r: p.radius,
    invuln: 0,
    dir: { x: 1, y: 0 },
    attackCds: {},
  };
  for (const w of CFG.weapons) {
    if (weaponLevel(w.id) > 0) {
      G.player.attackCds[w.id] = w.startDelay != null ? w.startDelay : 0.5;
    } else {
      delete G.player.attackCds[w.id];
    }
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
// AUDIO  -- WebAudio; oscillators, noise drums, WaveShaper
// distortion, 170-200 bpm. Plays on the title screen and during
// the run; reacts to level-up and death; mutable (key M / touch).
// ============================================================
function makeDistortionCurve(amount) {
  const n = 256;
  const curve = new Float32Array(n);
  const k = amount * 100;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + k) * Math.PI * x * 20 * Math.PI) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

const AudioSys = {
  ctx: null, master: null, muted: false, _lastHit: 0,

  // music state
  _started: false,
  _schedTimer: null,
  _nextNoteTime: 0,
  _step: 0,
  _running: false,        // music scheduler active
  _musicBus: null,        // everything through WaveShaper -> lowpass
  _shaper: null,
  _lowpass: null,
  _filterTarget: 2600,

  unlock() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : CFG.sound.masterGain;
      this.master.connect(this.ctx.destination);
      this.buildMusicBus();
      if (this.ctx.state === "suspended" && this.ctx.resume) this.ctx.resume();
      this.startMusic();
    } catch (_) { this.ctx = null; }
  },

  buildMusicBus() {
    const S = CFG.sound;
    this._shaper = this.ctx.createWaveShaper();
    this._shaper.curve = makeDistortionCurve(S.distortion.amount || 0.85);
    if ("oversample" in this._shaper) this._shaper.oversample = "2x";
    this._lowpass = this.ctx.createBiquadFilter();
    this._lowpass.type = "lowpass";
    this._lowpass.frequency.value = S.distortion.lowpassHz || 4600;
    this._musicBus = this.ctx.createGain();
    this._musicBus.gain.value = 1;
    this._musicBus.connect(this._shaper);
    this._shaper.connect(this._lowpass);
    this._lowpass.connect(this.master);
  },

  startMusic() {
    if (!this.ctx || this._started || this.muted) return;
    this._started = true;
    this._running = true;
    this._step = 0;
    this._nextNoteTime = this.ctx.currentTime + 0.06;
    if (!this._schedTimer) {
      this._schedTimer = setInterval(() => this._tick(), 25);
    }
  },

  stopMusic() {
    this._running = false;
    if (this._schedTimer) { clearInterval(this._schedTimer); this._schedTimer = null; }
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : CFG.sound.masterGain;
    if (this.muted) this.stopMusic();
    else if (this.ctx) { this._started = false; this.startMusic(); }
  },

  _tick() {
    if (!this.ctx || !this._running || this.muted) return;
    const stepDur = 60 / CFG.sound.bpm / 4;      // 16th note at bpm
    const lookahead = 0.16;
    let guard = 0;
    while (this._nextNoteTime < this.ctx.currentTime + lookahead && guard++ < 64) {
      this._scheduleStep(this._step, this._nextNoteTime);
      this._step++;
      this._nextNoteTime += stepDur;
    }
  },

  _scheduleStep(step, t) {
    const S = CFG.sound;
    const bars = S.bars || 8;
    const bar = Math.floor(step / 16) % bars;     // current bar within the phrase
    const s = step % 16;                          // 16th step within the bar

    // --- bass: 8th-note down-pump on the phrase root ---
    if (s % 2 === 0) {
      const root = S.bass.pattern[bar % S.bass.pattern.length] || 55;
      const accent = (s === 0 || s === 8) ? 1.0 : 0.8;
      this._bassNote(root, t, 0.16, accent);
    }
    // fill: last two 16ths of every fourth bar walk up an octave
    if (bar % 4 === 3 && s >= 14) {
      const root = (S.bass.pattern[bar % S.bass.pattern.length] || 55) * 1.5;
      this._bassNote(root, t, 0.12, 1.0);
    }

    // --- drums ---
    const D = S.drums;
    if (D.kickSteps.includes(s)) this._kick(t);
    if (D.snareSteps.includes(s)) this._snare(t);
    if (D.hatEvery && s % D.hatEvery === 0) this._hat(t, s % 8 === 0 ? 0.16 : 0.11);
    if (bar === 0 && s === 0) this._splash(t);

    // --- guitar: 8th-note power stabs, quiet, through the same shaper ---
    if (s % 4 === 0 || s === 6 || s === 14) {
      const chord = this._chordForBar(bar);
      this._stab(chord[0] * 2, t);
      if (chord.length > 1) this._stab(chord[1] * 2, t);
    }
  },

  _chordForBar(bar) {
    // map the phrase into chord slices by data size
    let acc = 0;
    for (const c of CFG.sound.chords) {
      acc += c.size || 1;
      if (bar < acc) return c.voicing;
    }
    const last = CFG.sound.chords[CFG.sound.chords.length - 1];
    return last ? last.voicing : [220, 261.63];
  },

  _bassNote(freq, t, dur, gain) {
    if (!this.ctx || this.muted) return;
    const o = this.ctx.createOscillator();
    o.type = "square";
    o.frequency.setValueAtTime(freq, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5 * gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this._musicBus);
    o.start(t); o.stop(t + dur + 0.02);
  },

  _stab(freq, t) {
    if (!this.ctx || this.muted) return;
    const o = this.ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(freq, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.14, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.10);
    o.connect(g); g.connect(this._musicBus);
    o.start(t); o.stop(t + 0.12);
  },

  _kick(t) {
    const g = this.ctx.createGain();
    const o = this.ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.08);
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g); g.connect(this._musicBus);
    o.start(t); o.stop(t + 0.14);
  },

  _noiseHit(t, dur, peak, filterType, freq) {
    if (!this.ctx || this.muted) return;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType; f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this._musicBus);
    src.start(t);
  },

  _snare(t) { this._noiseHit(t, 0.14, 0.5, "bandpass", 1900); },
  _hat(t, peak) { this._noiseHit(t, 0.035, peak, "highpass", 7500); },
  _splash(t) { this._noiseHit(t, 0.5, 0.3, "highpass", 5000); },

  // --- SFX (clean, bypass the music distortion) ---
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

  // reactions to game events (boss hook kept for later rounds)
  react(kind) {
    if (!this.ctx || this.muted) return;
    if (kind === "levelup") {
      this.blip(523, 0.09, "square", 0.12);
      setTimeout(() => this.blip(659, 0.09, "square", 0.12), 90);
      setTimeout(() => this.blip(880, 0.14, "square", 0.12), 180);
    } else if (kind === "death") {
      this.blip(220, 0.5, "sawtooth", 0.18, 55);
      this.noise(0.4, 0.12, 300);
    } else if (kind === "boss") {
      this._splash(this.ctx.currentTime);
    }
  },

  // intensity rides enemy density: more enemies -> brighter filter
  setIntensity(enemyCount) {
    if (!this._lowpass) return;
    const target = clamp(2200 + enemyCount * 22, 2200, 5200);
    if (Math.abs(target - this._filterTarget) > 200) {
      this._filterTarget = target;
      try { this._lowpass.frequency.setTargetAtTime(target, this.ctx.currentTime, 0.5); }
      catch (_) { this._lowpass.frequency.value = target; }
    }
  },

  onVisible() {
    if (!this.ctx || this.muted) return;
    // resync after hidden-tab throttling so notes don't clump
    this._nextNoteTime = Math.max(this._nextNoteTime, this.ctx.currentTime + 0.05);
  },
};

// ============================================================
// WAVES & SPAWNING  (data: CFG.waves.groups -- each group owns a timer)
// ============================================================
function enemyDef(id) { return CFG.enemies.find(e => e.id === id) || CFG.enemies[0]; }
function waveDensity(t) { return clamp(t / 300, 0, 1); }

function makeEnemy(id, x, y) {
  const def = enemyDef(id);
  const stg = stageData(G.stage);
  const e = {
    def, x, y,
    hp: Math.round(def.hp * (stg.hpMul || 1)),
    maxHp: Math.round(def.hp * (stg.hpMul || 1)),
    r: def.radius,
    speed: def.speed * rand(0.9, 1.1) * (stg.speedMul || 1),
    kx: 0, ky: 0,
    attackCd: rand(0, 0.4),
    hitFlash: 0,
    wobble: Math.random() * TAU,
    dead: false,
    chargeCd: 0, chargeT: 0, chargeDir: null,
    // status
    staggerT: 0, staggerFactor: 1,   // repelled and reeling (megaphone)
    slowT: 0, slowFactor: 1,          // painted (slow movement)
    blindT: 0, blindChance: 0,         // swung wide (attacks may miss)
    smokeT: 0,                        // lost the player (no attacks, wanders)
    buffedSpeedMult: 1, buffedDamageMult: 1,  // suit aura
    dmgScale: stg.dmgMul || 1,        // district difficulty carries damage
    // disguised enemies (Nipster): hidden among the crowd until the mask slips
    disguised: false, disguiseT: 0, convertCd: 0, wanderTarget: null,
  };
  return e;
}

// Propagandist launch: a silo aimed at the player that debuffs on impact
function launchSilo(e, def, p) {
  const ang = Math.atan2(p.y - e.y, p.x - e.x);
  const sp = def.projSpeed || 240;
  G.enemyProjectiles.push({
    x: e.x, y: e.y,
    vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
    r: 6, life: 2.0, t: 0,
    dmg: def.damage || 8,
    slowFactor: def.slowFactor || 0.6,
    slowDuration: def.slowDuration || 2.2,
    cdPenalty: def.cdPenalty || 0.25,
    debuffDuration: def.debuffDuration || 2.5,
    dmgScale: e.dmgScale || 1,
  });
  AudioSys.blip(160, 0.06, "square", 0.05, 120);
}

function spawnRing(a, r, edgeMargin) {
  return rand(0.85, 1.15) * (Math.hypot(W, H) / 2 + (edgeMargin || 80)) * (r || 1);
}

function spawnBurstGroup(g) {
  const w = CFG.waves;
  const d = waveDensity(Math.max(0, G.elapsed - g.start));
  const n = Math.round(lerp(g.burstBase, g.burstMax, d));
  if (G.enemies.length >= w.maxAlive) return;
  const spreadR = Math.hypot(W, H) / 2 + (g.edgeMargin || 80);
  const baseAng = Math.random() * TAU;
  if (g.enemy === "torchbearer") {
    // a march formation: one line feeding the player from an edge
    const ax = clamp(G.player.x + Math.cos(baseAng) * spreadR, 40, CFG.world.w - 40);
    const ay = clamp(G.player.y + Math.sin(baseAng) * spreadR, 40, CFG.world.h - 40);
    const dirA = Math.atan2(G.player.y - ay, G.player.x - ax);
    const perpX = -Math.sin(dirA), perpY = Math.cos(dirA);
    const def = enemyDef(g.enemy);
    const spacing = (def && def.formationSpacing) || 52;
    for (let i = 0; i < n && G.enemies.length < w.maxAlive; i++) {
      const off = (i - (n - 1) / 2) * spacing;
      const e = makeEnemy(g.enemy, ax + perpX * off, ay + perpY * off);
      e.anchorX = ax; e.anchorY = ay;
      e.offX = perpX * off; e.offY = perpY * off;
      e.marchSpeed = e.speed;
      G.enemies.push(e);
    }
  } else if (g.enemy === "nipster") {
    // Nipsters slip into the existing crowd in plain clothes; with no crowd
    // around yet they arrive on a ring edge like everyone else.
    const def = enemyDef(g.enemy);
    for (let i = 0; i < n && G.enemies.length < w.maxAlive; i++) {
      let sx, sy;
      const b = pickBystander();
      if (b) {
        sx = b.x + rand(-26, 26); sy = b.y + rand(-26, 26);
      } else {
        const a = Math.random() * TAU;
        const rr = spreadR * rand(0.85, 1.15);
        sx = clamp(G.player.x + Math.cos(a) * rr, 40, CFG.world.w - 40);
        sy = clamp(G.player.y + Math.sin(a) * rr, 40, CFG.world.h - 40);
      }
      const e = makeEnemy(g.enemy, sx, sy);
      e.disguised = true;
      e.disguiseT = def.disguiseTime || 4;
      e.convertCd = rand(0.6, def.convertCooldown || 2.2);
      e.wanderTarget = null;
      G.enemies.push(e);
    }
  } else {
    // skinheads scatter on a ring; trolls pack into a tight swarm wedge
    for (let i = 0; i < n && G.enemies.length < w.maxAlive; i++) {
      const a = Math.random() * TAU;
      const r = g.enemy === "troll" ? spreadR * rand(0.35, 0.55) : spreadR * rand(0.85, 1.15);
      const e = makeEnemy(g.enemy,
        clamp(G.player.x + Math.cos(a) * r, 40, CFG.world.w - 40),
        clamp(G.player.y + Math.sin(a) * r, 40, CFG.world.h - 40));
      if (g.enemy === "troll") {
        e.anchorX = G.player.x + Math.cos(a) * r * 0.4;
        e.anchorY = G.player.y + Math.sin(a) * r * 0.4;
        e.offX = rand(-22, 22); e.offY = rand(-22, 22);
        e.marchSpeed = e.speed;
      }
      G.enemies.push(e);
    }
  }
}

// retained for the test hook / back-compat: a burst of the first group
function spawnBurst() {
  const g = CFG.waves.groups.find(x => x.enemy === "skinhead") || CFG.waves.groups[0];
  if (g) spawnBurstGroup(g);
}

function updateWaves(dt) {
  const w = CFG.waves;
  // Round 6: the district clock — a boss fight holds the street, so the
  // clock waits for the fight to finish (the boss is the last thing in
  // the district, and the district is the last thing in the run).
  if (!bossActive()) {
    const newStage = clamp(1 + Math.floor(G.stageClock / CFG.stageSeconds), 1, CFG.maxStage);
    if (newStage > G.stage) {
      G.banner = { text: "DISTRICT " + newStage + " — " + stageName(newStage), t: 2.6 };
      AudioSys.react("levelup");
    }
    G.stage = newStage;
  }
  // the boss arrives near the end of each district (data: CFG.bossSpawn);
  // the condition re-arms every frame inside the window, so a clock jump
  // into the window still summons the district's boss
  if (!bossActive() && !G.bossesSpawned[G.stage] &&
      G.stageClock >= (G.stage - 1) * CFG.stageSeconds + (CFG.bossSpawn.start || 50)) {
    const stgDef = (CFG.stages || [])[G.stage - 1];
    if (stgDef && stgDef.boss && spawnBoss(stgDef.boss, G.stage)) G.bossesSpawned[G.stage] = true;
  }
  // surviving the whole run ends it — but only when the street is clear
  if (!bossActive() && !G.overlay.open &&
      G.stageClock >= CFG.maxStage * CFG.stageSeconds) {
    endRun("victory");
  }
  // boss fight owns the fight: street waves hold while a boss stands
  const bossFight = bossActive();
  for (const g of w.groups) {
    if (bossFight) continue;
    if (G.elapsed < g.start) continue;
    if (G.groups[g.id] == null) G.groups[g.id] = g.baseInterval * 0.5;
    G.groups[g.id] -= dt;
    if (G.groups[g.id] <= 0) {
      spawnBurstGroup(g);
      const d = waveDensity(Math.max(0, G.elapsed - g.start));
      G.groups[g.id] = lerp(g.baseInterval, g.intervalFloor, d);
    }
  }
}

// ============================================================
// ROUND 6 — BOSS FIGHTS: one per district, at the end of the street.
// All behaviors are data (CFG.bosses + CFG.stages). While a boss
// stands the district clock holds (updateWaves). The Speaker calls
// waves in through an amplifier; break the rig and the calls stop.
// The Organizer doesn't spawn — she buffs and repositions the wave.
// The last boss down is the ending.
// ============================================================
function bossActive() {
  for (const e of G.enemies) if (e.isBoss && !e.dead) return e;
  return null;
}
function bossList() { return G.enemies.filter(e => e.isBoss && !e.dead); }
function stageData(n) { return (CFG.stages || [])[clamp((n || 1) - 1, 0, (CFG.stages || [{}]).length - 1)] || {}; }
const BOSS_SHOUTS = ["Rise!", "To the front!", "Louder!", "Seize the square!", "The people will!"];

function spawnBoss(bossId, stage) {
  const def = (CFG.bosses || {})[bossId];
  if (!def) return null;
  const stg = stage || G.stage;
  const st = stageData(stg);
  const boss = {
    def: Object.assign({}, def, { isBoss: true, bossType: def.kind }),
    x: 0, y: 0,
    hp: Math.round(def.hp * (st.hpMul || 1)),
    maxHp: Math.round(def.hp * (st.hpMul || 1)),
    r: def.radius || 26,
    speed: (def.speed || 60) * (st.speedMul || 1),
    kx: 0, ky: 0, attackCd: 99, hitFlash: 0, wobble: Math.random() * TAU,
    dead: false, chargeCd: 0, chargeT: 0, chargeDir: null,
    staggerT: 0, staggerFactor: 1, slowT: 0, slowFactor: 1,
    blindT: 0, blindChance: 0, smokeT: 0,
    buffedSpeedMult: 1, buffedDamageMult: 1,
    isBoss: true, bossId: def.id, bossStage: stg, ampRef: null,
    sayT: (def.phases || {}).sayEvery || 3.0,
    waveT: def.amp ? (def.amp.waveEvery || 3) : 0,
    regT: def.repositionEvery || 0,
  };
  // walk in from off-screen
  const a = Math.random() * TAU;
  const d = Math.hypot(W, H) / 2 + 160;
  boss.x = clamp(G.player.x + Math.cos(a) * d, 60, CFG.world.w - 60);
  boss.y = clamp(G.player.y + Math.sin(a) * d, 60, CFG.world.h - 60);
  // the Speaker's amplifier rig arrives with him (its own HP pool)
  if (def.amp) {
    const ampHp = Math.round(def.amp.hp * (st.hpMul || 1));
    const rig = makeRig(boss, ampHp);
    boss.ampRef = rig;
    G.enemies.push(rig);
  }
  // the Organizer arrives with a handler escort
  if (def.escort && def.escort.count) {
    for (let i = 0; i < def.escort.count; i++) {
      const aa = rand(0, TAU), rr = 60 + i * 18;
      const x = clamp(boss.x + Math.cos(aa) * rr, 40, CFG.world.w - 40);
      const y = clamp(boss.y + Math.sin(aa) * rr, 40, CFG.world.h - 40);
      const e = makeEnemy(def.escort.enemy, x, y);
      G.enemies.push(e);
    }
  }
  G.enemies.push(boss);
  banner("BOSS: " + def.name.toUpperCase());
  AudioSys.react("boss");
  return boss;
}

function makeRig(boss, ampHp) {
  return {
    def: {
      id: boss.bossId + "_rig", name: "Amplification rig", kind: "rig",
      radius: boss.def.amp.radius || 24,
      speed: 0, hp: ampHp, color: boss.def.amp.color || "#7a1f2b",
      skin: "#3a3f4a", boots: "#222",
      knockbackResist: 0.35, xp: 8, isRig: true,
    },
    x: boss.x + 22, y: boss.y + 10,
    hp: ampHp, maxHp: ampHp,
    r: boss.def.amp.radius || 24,
    speed: 0, kx: 0, ky: 0, attackCd: 99, hitFlash: 0,
    wobble: Math.random() * TAU, dead: false,
    chargeCd: 0, chargeT: 0, chargeDir: null,
    staggerT: 0, staggerFactor: 1, slowT: 0, slowFactor: 1,
    blindT: 0, blindChance: 0, smokeT: 0,
    buffedSpeedMult: 1, buffedDamageMult: 1,
  };
}

function banner(text) { G.banner = { text, t: 3.0 }; }

function updateBosses(dt) {
  if (G.banner) { G.banner.t -= dt; if (G.banner.t <= 0) G.banner = null; }
  for (const e of G.enemies) {
    if (!e.isBoss || e.dead) continue;
    const def = e.def;
    const amp = e.ampRef;
    const ampAlive = amp && !amp.dead && amp.hp > 0;
    // status timers tick down on the boss too (the main AI loop skips it)
    e.staggerT = Math.max(0, (e.staggerT || 0) - dt);
    e.slowT = Math.max(0, (e.slowT || 0) - dt);
    e.blindT = Math.max(0, (e.blindT || 0) - dt);
    // the rig rides beside the speaker
    if (amp && !amp.dead) {
      amp.x = e.x + 22; amp.y = e.y + 10;
      amp.hitFlash = Math.max(0, amp.hitFlash - dt);
    }
    if (def.kind === "speaker") {
      if (ampAlive) {
        // the voice calls the waves in while the rig stands
        e.waveT -= dt;
        if (e.waveT <= 0) { e.waveT = def.amp.waveEvery || 3; bossWave(e); }
      }
      e.sayT -= dt;
      if (e.sayT <= 0) {
        e.sayT = (def.phases || {}).sayEvery || 3;
        addFloat(e.x, e.y - 62, BOSS_SHOUTS[Math.floor(Math.random() * BOSS_SHOUTS.length)], "#8fb4ff");
        AudioSys.blip(320, 0.22, "sawtooth", 0.05, 420);
      }
    } else if (def.kind === "coordinator") {
      // she does not spawn anything: she sharpens and repositions the wave
      e.regT -= dt;
      if (e.regT <= 0) { e.regT = def.repositionEvery || 5; regroupWave(e); }
    }
    // the boss stalks the street slowly (status effects reshape the pace)
    const p = G.player;
    const dpx = p.x - e.x, dpy = p.y - e.y;
    const dd = Math.hypot(dpx, dpy) || 1;
    let mult = e.buffedSpeedMult || 1;
    if (e.slowT > 0) mult *= (e.slowFactor || 0.55);
    if (e.staggerT > 0) mult *= (e.staggerFactor || 0.5);
    if (dd > 130) {
      e.x += (dpx / dd) * e.speed * mult * dt;
      e.y += (dpy / dd) * e.speed * mult * dt;
    }
    e.x += e.kx * dt; e.y += e.ky * dt;
    e.kx *= Math.pow(0.002, dt); e.ky *= Math.pow(0.002, dt);
    e.x = clamp(e.x, 10, CFG.world.w - 10);
    e.y = clamp(e.y, 10, CFG.world.h - 10);
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    e.wobble += dt * 4;
  }
}

// the Speaker's wave: a fresh ring of goons answering the voice
function bossWave(b) {
  const mix = (b.def.amp && b.def.amp.waveMix) || [];
  let n = 0;
  for (const item of mix) {
    for (let i = 0; i < (item.n || 1); i++) {
      if (G.enemies.length >= CFG.waves.maxAlive) break;
      const a = Math.random() * TAU;
      const rr = Math.hypot(W, H) / 2 + 70;
      const x = clamp(G.player.x + Math.cos(a) * rr, 40, CFG.world.w - 40);
      const y = clamp(G.player.y + Math.sin(a) * rr, 40, CFG.world.h - 40);
      G.enemies.push(makeEnemy(item.enemy, x, y));
      n++;
    }
  }
  if (n) {
    addFloat(b.x, b.y - 48, "the voice swells…", "#8fb4ff");
    AudioSys.blip(300, 0.2, "square", 0.06, 240);
  }
}

// the Organizer's regroup: the wave folds into a tighter ring around her
function regroupWave(b) {
  const R = b.def.repositionRadius || 180;
  let moved = 0;
  for (const e of G.enemies) {
    if (e.dead || e.isBoss || e.isRig) continue;
    const dx = e.x - b.x, dy = e.y - b.y;
    const dd = Math.hypot(dx, dy) || 1;
    if (dd > R * 2) continue;
    const a = Math.atan2(dy, dx) + rand(-0.5, 0.5);
    const tx = b.x + Math.cos(a) * R, ty = b.y + Math.sin(a) * R;
    e.kx += (tx - e.x) * 4.5; e.ky += (ty - e.y) * 4.5;
    moved++;
  }
  if (moved) {
    addFloat(b.x, b.y - 48, "regroup!", "#8fb4ff");
    AudioSys.blip(380, 0.14, "square", 0.06, 300);
  }
}

// ============================================================
// COMBAT  (weapons dispatch by kind -- no hardcoded specials)
// ============================================================
function fireWeapons() {
  const p = G.player;
  for (const wpn of CFG.weapons) {
    const lvl = weaponLevel(wpn.id);
    if (lvl <= 0) continue;                       // owned only
    if (wpn.kind === "orbit") updateOrbiters(wpn);
    const cdKey = wpn.id;
    if (p.attackCds[cdKey] > 0) continue;
    const st = weaponStats(wpn);
    if (wpn.kind === "melee-arc") {
      p.attackCds[cdKey] = st.cooldown;
      fireMeleeArc(wpn, st);
    } else if (wpn.kind === "projectile" || wpn.kind === "thrown-arc" || wpn.kind === "line") {
      // ranged weapons need a target inside their own reach (bat's job is
      // close range; these never burn cooldown when nothing is in range)
      const target = nearestEnemy(st.range);
      if (!target) continue;
      p.attackCds[cdKey] = st.cooldown;
      if (wpn.kind === "projectile") fireBricks(wpn, st, target);
      else if (wpn.kind === "line") fireFirewallLine(wpn, st, target);
      else fireMolotov(wpn, st, target);
    } else if (wpn.kind === "boomerang") {
      const target = nearestEnemy(wpn.chainTargetRange || 520);
      if (!target) continue;
      p.attackCds[cdKey] = st.cooldown;
      fireChain(wpn, st, target);
    } else if (wpn.kind === "aura") {
      pulseAura(wpn, st);
      p.attackCds[cdKey] = st.cooldown;
    } else if (wpn.kind === "paint" || wpn.kind === "smoke") {
      // zone weapons: no target needed, it lands wherever the fight is
      p.attackCds[cdKey] = st.cooldown;
      if (wpn.kind === "paint") dropPaint(wpn, st);
      else dropSmoke(wpn, st);
    } else if (wpn.kind === "summon") {
      // Solidarity bloc: allies rally and fight on their own. The crowd cap
      // is data (CFG.allies.maxAlive); when the streets are full the weapon idles.
      if (G.allies.filter(a => !a.dead).length < (CFG.allies.maxAlive || 8)) {
        p.attackCds[cdKey] = st.cooldown;
        summonAllies(wpn, st);
      }
    } else if (wpn.kind === "strike") {
      // Flare: strikes random enemies anywhere on the street, near or far.
      // Cooldown only burns when a flare actually launches.
      if (fireFlares(wpn, st)) p.attackCds[cdKey] = st.cooldown;
    } else if (wpn.kind === "convert") {
      // Flyer drop: periodic roll to convert a broken enemy to the bloc.
      p.attackCds[cdKey] = st.cooldown;
      flyerRoll(wpn, st);
    }
  }
}

// Orbiters ride along with the player, independent of attack cooldowns.
function updateOrbiters(wpn) {
  const L = weaponLevel(wpn.id);
  const per = wpn.orbitCountPerLevels || 3;
  const bonus = G.projectileBonus || 0;        // affinity group thickens the ring
  const want = Math.min(14, Math.ceil(L / per) + bonus);
  const mine = G.orbits.filter(o => o.weaponId === wpn.id);
  let i = 0;
  while (mine.length > want) {
    const o = mine.pop();
    G.orbits.splice(G.orbits.indexOf(o), 1);
  }
  i = 0;
  while (mine.length < want) {
    const ang = (i / Math.max(1, want)) * TAU;
    const ob = { weaponId: wpn.id, ang, lastHit: new Map() };
    G.orbits.push(ob);
    mine.push(ob);
    i++;
  }
}

function orbitersTick(dt) {
  const p = G.player;
  for (const ob of G.orbits) {
    const wpn = weaponDef(ob.weaponId);
    if (!wpn) { ob.dead = true; continue; }
    const L = weaponLevel(wpn.id);
    if (L <= 0) continue;                       // weapon lost mid-run
    const radius = wpn.orbitRadius + (wpn.orbitRadiusPerLevel || 0) * (L - 1);
    const speed = wpn.orbitSpeed + (wpn.orbitSpeedPerLevel || 0) * (L - 1);
    ob.ang = (ob.ang + speed * dt) % TAU;
    ob.x = p.x + Math.cos(ob.ang) * radius;
    ob.y = p.y + Math.sin(ob.ang) * radius;
    const dmg = (wpn.damage + (wpn.dmgPerLevel || 0) * (L - 1)) * G.dmgMul;
    const hitR = wpn.bannerRadius || 12;
    const hitCd = wpn.bannerHitCd || 0.4;
    for (const e of G.enemies) {
      if (e.dead) continue;
      const last = ob.lastHit.get(e) || -1e9;
      if ((G.time - last) < hitCd) continue;
      if (dist2(e.x, e.y, ob.x, ob.y) < (e.r + hitR) * (e.r + hitR)) {
        const ang = Math.atan2(e.y - p.y, e.x - p.x);
        damageEnemy(e, dmg, wpn.knockback, ang);
        ob.lastHit.set(e, G.time);
      }
    }
    // drop hits on dead enemies
    if (ob.lastHit.size > 64) {
      for (const [e, t] of [...ob.lastHit]) if (e.dead || !e) ob.lastHit.delete(e);
    }
  }
  G.orbits = G.orbits.filter(o => !o.dead);
}

function pulseAura(wpn, st) {
  const p = G.player;
  const area = G.areaMul * passiveMul("areaMul");
  const r = ((wpn.auraRadius || 95) + ((wpn.auraRadiusPerLevel || 0) * (st.level - 1))) * area;
  const dmg = st.damage * G.dmgMul;
  G.pulses.push({ t: 0, dur: 0.3, r });
  AudioSys.blip(180, 0.08, "triangle", 0.06, 90);
  for (const e of G.enemies) {
    if (e.dead) continue;
    if (dist2(e.x, e.y, p.x, p.y) > r * r) continue;
    const ang = Math.atan2(e.y - p.y, e.x - p.x);
    damageEnemy(e, dmg, wpn.repelForce || 200, ang);
    e.staggerT = Math.max(e.staggerT || 0, wpn.staggerTime || 0.8);
    e.staggerFactor = wpn.staggerFactor || 0.5;
  }
}

function randomZoneSpot(wpn, maxZones) {
  const p = G.player;
  const r = wpn.dropRange || 220;
  const a = Math.random() * TAU;
  const d = rand(r * 0.35, r);
  return { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
}

function dropPaint(wpn, st) {
  const p = G.player;
  const mine = G.zones.filter(z => z.type === "paint");
  while (mine.length >= (wpn.maxZones || 6)) {
    const z = mine.shift();
    G.zones.splice(G.zones.indexOf(z), 1);
  }
  const L = st.level;
  const spot = randomZoneSpot(wpn);
  // flight time so the paint lands like a lobbed canister
  const r = (wpn.splatRadius + (wpn.splatRadiusPerLevel || 0) * (L - 1)) * (G.areaMul * passiveMul("areaMul"));
  G.zones.push({
    type: "paint",
    x: spot.x, y: spot.y, r,
    tt: 0,
    fuse: 0.35,
    ttl: wpn.splatDuration + (wpn.splatDurationPerLevel || 0) * (L - 1),
    damage: (wpn.damage + (wpn.dmgPerLevel || 0) * (L - 1)) * G.dmgMul,
    slowFactor: wpn.slowFactor || 0.55,
    slowTtl: wpn.slowTtl || 1.0,
    blindTtl: wpn.blindTtl || 1.2,
    blindChance: wpn.blindChance || 0.6,
  });
  AudioSys.blip(520, 0.07, "triangle", 0.07, 240);
}

function dropSmoke(wpn, st) {
  const p = G.player;
  const mine = G.zones.filter(z => z.type === "smoke");
  while (mine.length >= (wpn.maxZones || 3)) {
    const z = mine.shift();
    G.zones.splice(G.zones.indexOf(z), 1);
  }
  const L = st.level;
  const spot = randomZoneSpot(wpn);
  G.zones.push({
    type: "smoke",
    x: spot.x, y: spot.y,
    r: (wpn.radius + (wpn.radiusPerLevel || 0) * (L - 1)) * (G.areaMul * passiveMul("areaMul")),
    tt: 0,
    fuse: 0.3,
    ttl: wpn.duration + (wpn.durationPerLevel || 0) * (L - 1),
    blindTtl: wpn.blindTtl || 2.0,
    blindChance: 1.0,            // smoke always confuses
  });
  AudioSys.noise(0.2, 0.14, 700);
}

function updateZones(dt) {
  const p = G.player;
  for (const z of G.zones) {
    z.tt += dt;
    if (z.tt < z.fuse) continue;         // still in the air
    if (z.type === "paint") {
      if (z.tickT === undefined) z.tickT = 0;
      z.tickT -= dt;
      if (z.tickT <= 0) {
        z.tickT = 0.5;
        for (const e of G.enemies) {
          if (e.dead) continue;
          if (dist2(e.x, e.y, z.x, z.y) > z.r * z.r) continue;
          e.slowT = Math.max(e.slowT || 0, z.slowTtl);
          e.slowFactor = Math.min(e.slowFactor || 0.55, z.slowFactor);
          e.blindT = Math.max(e.blindT || 0, z.blindTtl);
          e.blindChance = Math.max(e.blindChance || 0, z.blindChance);
          if (Math.random() < 0.6) damageEnemy(e, z.damage, 0, 0);
        }
      }
    }
    // smoke: enemies inside lose the player (handled in enemy AI)
  }
  G.zones = G.zones.filter(z => z.tt < z.fuse + z.ttl);
}

function enemyProjectilesTick(dt) {
  const p = G.player;
  for (const b of G.enemyProjectiles) {
    b.t += dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < 0 || b.x > CFG.world.w || b.y < 0 || b.y > CFG.world.h || b.t > b.life) { b.dead = true; continue; }
    if (p && !p.invuln &&
        dist2(b.x, b.y, p.x, p.y) < (b.r + p.r) * (b.r + p.r)) {
      b.dead = true;
      hurtPlayer(b.dmg * (b.dmgScale || 1));
      // debuff: slowed movement + slower weapon cadence for a while
      G.playerSlowT = b.slowDuration;
      G.playerSlowFactor = b.slowFactor;
      G.weaponCdPenalty = Math.max(G.weaponCdPenalty, b.cdPenalty);
      G.weaponCdPenaltyT = b.debuffDuration;
    }
  }
  G.enemyProjectiles = G.enemyProjectiles.filter(b => !b.dead);
}

// ============================================================
// ROUND 4 — the crowd, the bloc, the disguise, the leaflets
// ============================================================

function pickBystander() {
  if (!G.bystanders.length) return null;
  return G.bystanders[Math.floor(Math.random() * G.bystanders.length)];
}

// Seed the neutral crowd at run start: a scattering of civilians, at least a
// screen away from the spawn point, for the Nipsters to hide among.
function seedBystanders() {
  const B = CFG.bystanders;
  if (!B) return;
  const w = CFG.world;
  const px = w.w / 2, py = w.h / 2;
  for (let i = 0; i < (B.initial || 14); i++) {
    let x = px, y = py, tries = 0;
    do {
      x = rand(120, w.w - 120);
      y = rand(120, w.h - 120);
      tries++;
    } while (dist2(x, y, px, py) < 500 * 500 && tries < 24);
    G.bystanders.push({
      x, y, r: B.radius || 12,
      hp: B.hp || 12, maxHp: B.hp || 12,
      tx: x, ty: y,                       // current wander target
      wanderT: rand(0, B.wanderInterval || 2.5),
      speed: (B.speed || 34) * rand(0.85, 1.15),
      wobble: Math.random() * TAU,
      hurtT: 0, dead: false,
    });
  }
}

function hurtBystander(b, dmg) {
  b.hurtT = 0.2;
  b.hp -= dmg;
  if (b.hp <= 0 && !b.dead) {
    b.dead = true;
    burst(b.x, b.y, (CFG.bystanders && CFG.bystanders.color) || "#8a8577");
  }
}

// Bystander behavior: mill about on a wander timer; bolt from incoming danger.
function updateBystanders(dt) {
  const B = CFG.bystanders;
  if (!B) return;
  const p = G.player;
  for (const b of G.bystanders) {
    if (b.dead) continue;
    b.hurtT = Math.max(0, (b.hurtT || 0) - dt);
    b.wobble += dt * 5;
    b.wanderT -= dt;
    if (b.wanderT <= 0) {
      b.wanderT = B.wanderInterval || 2.5;
      const a = Math.random() * TAU;
      const d = rand(30, 130);
      b.tx = clamp(b.x + Math.cos(a) * d, 20, CFG.world.w - 20);
      b.ty = clamp(b.y + Math.sin(a) * d, 20, CFG.world.h - 20);
    }
    const dpx = b.x - p.x, dpy = b.y - p.y;
    const dp = Math.hypot(dpx, dpy) || 1;
    if (dp < (B.fleeRadius || 190)) {
      // danger: scatter away from it
      b.x += (dpx / dp) * (B.fleeSpeed || 85) * dt;
      b.y += (dpy / dp) * (B.fleeSpeed || 85) * dt;
    } else {
      // mill about toward the wander target
      const dx = b.tx - b.x, dy = b.ty - b.y;
      const d = Math.hypot(dx, dy) || 1;
      b.x += (dx / d) * b.speed * dt;
      b.y += (dy / d) * b.speed * dt;
    }
    b.x = clamp(b.x, 10, CFG.world.w - 10);
    b.y = clamp(b.y, 10, CFG.world.h - 10);
  }
  G.bystanders = G.bystanders.filter(b => !b.dead);

  // the crowd replenishes itself from far-off corners of the city
  G.bystanderRespawnT -= dt;
  if (G.bystanders.length < (B.keepAlive || 8) && G.bystanderRespawnT <= 0) {
    G.bystanderRespawnT = B.respawnInterval || 6;
    const w = CFG.world;
    const ang = Math.random() * TAU;
    const r = B.respawnRadius || 900;
    const x = clamp(p.x + Math.cos(ang) * r, 40, w.w - 40);
    const y = clamp(p.y + Math.sin(ang) * r, 40, w.h - 40);
    G.bystanders.push({
      x, y, r: B.radius || 12,
      hp: B.hp || 12, maxHp: B.hp || 12,
      tx: x, ty: y,
      wanderT: rand(0, B.wanderInterval || 2.5),
      speed: (B.speed || 34) * rand(0.85, 1.15),
      wobble: Math.random() * TAU,
      hurtT: 0, dead: false,
    });
  }
}

// A Nipster in disguise quietly turns nearby idle bystanders into militia.
function tryConvertBystander(nip) {
  const B = CFG.bystanders;
  if (!B) return;
  let best = null, bestD = 1e12;
  for (const b of G.bystanders) {
    if (b.dead) continue;
    const d = Math.hypot(b.x - nip.x, b.y - nip.y);
    if (d < (nip.def.convertRadius || 110) && d < bestD) { bestD = d; best = b; }
  }
  if (!best) return;
  best.dead = true;
  G.militiaConverted++;
  G.enemies.push(makeEnemy("militia", best.x, best.y));
  burst(best.x, best.y, "#5f6f5f");
  AudioSys.blip(240, 0.12, "square", 0.05, 150);
}

// ---------------------------------------------------------- the ally bloc
function summonAllies(wpn, st) {
  const A = CFG.allies || {};
  const count = Math.max(1, Math.round(wpn.allyCount || 1) +
    Math.floor((st.level - 1) / Math.max(1, wpn.allyCountPerLevels || 3)));
  for (let i = 0; i < count; i++) {
    if (G.allies.filter(a => !a.dead).length >= (A.maxAlive || 8)) break;
    const a = rand(0, TAU), d = rand(45, 105);
    G.allies.push({
      x: G.player.x + Math.cos(a) * d,
      y: G.player.y + Math.sin(a) * d,
      r: 13,
      hp: wpn.allyHP || 45, maxHp: wpn.allyHP || 45,
      dmg: wpn.allyDamage || 7,
      speed: wpn.allySpeed || 95,
      range: wpn.allyRange || 120,
      attackCd: rand(0.3, 0.9),
      attackRadius: wpn.allyAttackRadius || 150,
      life: 0, maxLife: (wpn.allyLifetime == null || wpn.allyLifetime <= 0)
        ? Infinity : wpn.allyLifetime,   // 0 = raised figures never tire
      dead: false, wobble: Math.random() * TAU,
      hurtT: 0, swingT: 0, soundBoost: false, converted: false,
    });
  }
  AudioSys.blip(520, 0.09, "square", 0.06, 250);
}

function hurtAlly(a, dmg) {
  if (a.dead) return;
  a.hurtT = 0.2;
  a.hp -= dmg;
  if (a.hp <= 0) {
    a.dead = true;
    if (a.converted) G.convertCount = Math.max(0, G.convertCount - 1);
    burst(a.x, a.y, (CFG.allies && CFG.allies.color) || "#3f6f4f");
  }
}

function killAlly(a) {
  if (a.dead) return;
  a.dead = true;
  if (a.converted) G.convertCount = Math.max(0, G.convertCount - 1);
  burst(a.x, a.y, "#7CFC8A");   // fades back into the crowd
}

function updateAllies(dt) {
  const A = CFG.allies || {};
  const p = G.player;
  const blocW = weaponDef("bloc");
  // Sound system engagement data (recomputed every frame)
  const soundLvl = weaponLevel("sound");
  const soundR = soundLvl > 0
    ? (weaponDef("sound").radius + (weaponDef("sound").radiusPerLevel || 0) * (soundLvl - 1))
    : 0;
  const soundRed = soundLvl > 0
    ? Math.min(0.75, weaponDef("sound").allyCdReduction || 0)
    : 0;
  const aliveCount = G.allies.filter(a => !a.dead).length;
  // the more who stand, the harder they hit (data-driven scaling)
  const teamDmgMul = 1 + 0.12 * Math.max(0, aliveCount - 1);

  for (const a of G.allies) {
    if (a.dead) continue;
    a.life += dt;
    if (a.life > a.maxLife) { killAlly(a); continue; }
    a.wobble += dt * 6;
    a.hurtT = Math.max(0, a.hurtT - dt);
    a.swingT = Math.max(0, a.swingT - dt);

    // inside the sound aura? swing faster.
    const inSound = soundLvl > 0 && dist2(a.x, a.y, p.x, p.y) < soundR * soundR;
    a.soundBoost = inSound;
    const cdRate = inSound ? (1 + soundRed) : 1;

    let target = null, bestD = 1e12;
    for (const e of G.enemies) {
      if (e.dead || e.disguised) continue;        // disguised enemies cannot be targeted
      const d = Math.hypot(e.x - a.x, e.y - a.y);
      if (d < (a.attackRadius || 150) && d < bestD) { bestD = d; target = e; }
    }
    if (target) {
      // press to striking distance, then hit
      const dx = target.x - a.x, dy = target.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > (a.range || 120) + (target.r || 10)) {
        a.x += (dx / d) * a.speed * dt;
        a.y += (dy / d) * a.speed * dt;
      }
      a.attackCd -= dt * cdRate;
      if (a.attackCd <= 0) {
        a.attackCd = (blocW && blocW.allyAttackCooldown) || 1.3;
        a.swingT = 0.25;
        const ang = Math.atan2(target.y - a.y, target.x - a.x);
        damageEnemy(target, a.dmg * G.dmgMul * teamDmgMul, 150, ang);
      }
    } else {
      // nothing to fight: hold the ring around the player
      a.attackCd = Math.max(0, a.attackCd - dt * cdRate);
      const ang = Math.atan2(a.y - p.y, a.x - p.x) + dt * 0.35;
      const ring = (A.crowdRadius || 420) * 0.35;
      const tx = p.x + Math.cos(ang) * ring, ty = p.y + Math.sin(ang) * ring;
      const dx = tx - a.x, dy = ty - a.y;
      const d = Math.hypot(dx, dy) || 1;
      a.x += (dx / d) * a.speed * 0.5 * dt;
      a.y += (dy / d) * a.speed * 0.5 * dt;
    }
    a.x = clamp(a.x, 10, CFG.world.w - 10);
    a.y = clamp(a.y, 10, CFG.world.h - 10);
  }
  G.allies = G.allies.filter(a => !a.dead);
}

// ---------------------------------------------------------- sound aura (player side)
function updateSoundAura() {
  const L = weaponLevel("sound");
  if (L <= 0) { G.soundCdMul = 1; G.soundRadius = 0; return; }
  const w = weaponDef("sound");
  G.soundRadius = w.radius + (w.radiusPerLevel || 0) * (L - 1);
  G.soundCdMul = 1 - Math.min(0.7, w.cdReduction || 0);
}

// ---------------------------------------------------------- flyer conversions
function flyerRoll(wpn, st) {
  if (G.convertCount >= (wpn.maxConverts || 4)) return;
  const weakHP = (wpn.weakBelowHP || 25) + (wpn.weakBelowHPPerLevel || 0) * (st.level - 1);
  const chance = (wpn.chance || 0.1) + (wpn.chancePerLevel || 0) * (st.level - 1);
  for (const e of G.enemies) {
    if (e.dead || e.disguised || e.isBoss || e.isRig) continue;   // bosses and rigs are not converts
    if (e.hp > weakHP) continue;
    if (Math.random() > chance) continue;
    convertEnemyToAlly(e);
    break;
  }
}

function convertEnemyToAlly(e) {
  e.dead = true;                                  // gone from the mob...
  const A = CFG.allies || {};
  const blocW = weaponDef("bloc");
  G.allies.push({
    x: e.x, y: e.y, r: 13,
    hp: blocW ? blocW.allyHP : 40, maxHp: blocW ? blocW.allyHP : 40,
    dmg: blocW ? blocW.allyDamage : 5,
    speed: blocW ? blocW.allySpeed : 90,
    range: blocW ? blocW.allyRange : 110,
    attackCd: rand(0.2, 0.8),
    attackRadius: blocW ? blocW.allyAttackRadius : 140,
    life: 0, maxLife: 999,                        // converts stay while they stand
    dead: false, wobble: Math.random() * TAU,
    hurtT: 0, swingT: 0, soundBoost: false, converted: true,
  });
  G.convertCount++;
  dropXpGem(e.x, e.y, 1);
  burst(e.x, e.y, "#7CFC8A");
  addFloat(e.x, e.y - 24, "changed sides!", "#7CFC8A");
  AudioSys.blip(600, 0.1, "triangle", 0.06, 320);
}

// ---------------------------------------------------------- flares
function fireFlares(wpn, st) {
  const count = Math.max(1, Math.round(wpn.strikes || 1) +
    Math.floor((st.level - 1) / Math.max(1, wpn.strikesPerLevels || 2)) + (G.projectileBonus || 0));
  let fired = 0;
  for (let i = 0; i < count; i++) {
    const live = G.enemies.filter(e => !e.dead);
    if (!live.length) break;
    const t = live[Math.floor(Math.random() * live.length)];
    G.flares.push({
      x: t.x, y: t.y, t: 0, done: false,
      delay: 0.35 + i * 0.12,
      r: wpn.radius || 70,
      dmg: st.damage * G.dmgMul,
    });
    fired++;
  }
  if (fired) AudioSys.blip(700, 0.12, "square", 0.07, 1500);
  return fired > 0;
}

function updateFlares(dt) {
  for (const f of G.flares) {
    f.t += dt;
    if (!f.done && f.t >= f.delay) {
      f.done = true;
      burst(f.x, f.y, "#ffd23f");
      AudioSys.blip(300, 0.16, "triangle", 0.08, 90);
      for (const e of G.enemies) {
        if (e.dead || e.disguised) continue;
        if (dist2(e.x, e.y, f.x, f.y) > f.r * f.r) continue;
        const ang = Math.atan2(e.y - f.y, e.x - f.x);
        damageEnemy(e, f.dmg, 170, ang);
      }
      // the shockwave bruises anyone standing in the crowd nearby
      for (const b of G.bystanders) {
        if (b.dead) continue;
        if (dist2(b.x, b.y, f.x, f.y) > (f.r + 20) * (f.r + 20)) continue;
        hurtBystander(b, 4);
      }
    }
  }
  G.flares = G.flares.filter(f => f.t < f.delay + 0.3);
}


function nearestEnemy(maxR) {
  const p = G.player;
  let best = null, bestD = 1e12;
  if (!p) return null;
  for (const e of G.enemies) {
    if (e.dead) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < bestD) { bestD = d; best = e; }
  }
  if (!best || bestD > maxR) return null;
  return best;
}

function fireMeleeArc(wpn, st) {
  const p = G.player;
  const facing = heroAimAngle(wpn.range * G.areaMul, 90);
  const range = st.range;
  const halfArc = (st.arc / 2) * Math.PI / 180;
  const dmg = st.damage * G.dmgMul;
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
    if (wpn.stun) {
      // Sweep: everything it touches comes away reeling
      e.staggerT = Math.max(e.staggerT || 0, wpn.stun);
      e.staggerFactor = wpn.stunFactor || 0.5;
    }
  }
}

function fireBricks(wpn, st, target) {
  const p = G.player;
  const baseAng = Math.atan2(target.y - p.y, target.x - p.x);
  const count = Math.max(1, st.projectiles);
  const spread = ((wpn.spreadDeg || 0) * Math.PI / 180);
  const dmg = st.damage * G.dmgMul;
  for (let i = 0; i < count; i++) {
    const off = (i - (count - 1) / 2) * spread;
    const a = baseAng + off;
    G.bricks.push({
      x: p.x, y: p.y,
      vx: Math.cos(a) * wpn.projectileSpeed, vy: Math.sin(a) * wpn.projectileSpeed,
      life: wpn.projectileLife,
      r: wpn.projRadius || 7,
      dmg, pierceLeft: (wpn.pierce || 0) + 1,
      knock: wpn.knockback || 0,
      spin: rand(0, TAU),
    });
  }
  AudioSys.blip(300, 0.05, "square", 0.07, 180);
}

function fireMolotov(wpn, st, target) {
  const p = G.player;
  const dist = Math.hypot(target.x - p.x, target.y - p.y);
  const T = Math.max(0.25, dist / wpn.throwSpeed);
  const tx = target.x, ty = target.y;
  const h = clamp(dist * 0.45, 40, 130);           // arc height
  G.bricks.push({
    x: p.x, y: p.y,
    arc: { x0: p.x, y0: p.y, x1: tx, y1: ty, T, t: 0, h },
    life: T + 0.001,
    r: 5, molotov: true,
    poolRadius: st.poolRadius, poolDamage: st.poolDamage, poolDuration: st.poolDuration,
    poolTick: wpn.poolTick || 0.5,
    knock: 0,
  });
  AudioSys.blip(200, 0.12, "triangle", 0.08, 420);
}

// Firewall: the flask bursts into a line of burning pools (data: lineStep)
function fireFirewallLine(wpn, st, target) {
  const p = G.player;
  const dist = Math.hypot(target.x - p.x, target.y - p.y);
  const T = Math.max(0.25, dist / wpn.throwSpeed);
  const tx = target.x, ty = target.y;
  const h = clamp(dist * 0.45, 40, 130);           // same arc as a flask
  G.bricks.push({
    x: p.x, y: p.y,
    arc: { x0: p.x, y0: p.y, x1: tx, y1: ty, T, t: 0, h },
    life: T + 0.001,
    r: 5, molotov: true, line: true,
    poolStep: wpn.lineStep || 72,
    poolRadius: st.poolRadius, poolDamage: st.poolDamage, poolDuration: st.poolDuration,
    poolTick: wpn.poolTick || 0.5,
    knock: 0,
  });
  AudioSys.blip(160, 0.14, "triangle", 0.1, 120);
}

function fireChain(wpn, st, target) {
  const p = G.player;
  const baseAng = Math.atan2(target.y - p.y, target.x - p.x);
  const dist = Math.hypot(target.x - p.x, target.y - p.y);
  const total = Math.min(dist + 60, st.chainDistance);
  G.chains.push({
    x: p.x, y: p.y,
    ang: baseAng,
    dist: 0,
    total,
    speed: wpn.chainSpeed,
    phase: "out",
    radius: wpn.chainRadius || 10,
    dmg: st.damage * G.dmgMul,
    pierceLeft: wpn.chainPierce || 8,
    pierceMax: wpn.chainPierce || 8,
    hitCd: wpn.chainHitCooldown || 0.35,
    lastHit: new Map(),
    spin: 0,
  });
  AudioSys.blip(520, 0.09, "square", 0.08, 260);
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

// ============================================================
// ROUND 5 — PASSIVES & EVOLUTIONS
// Passives stack (capped by maxStacks); their effects are computed
// on demand so they never fight the upgrade pool's multipliers.
// Evolutions: base weapon maxed + passive held + an opened chest.
// ============================================================
function passiveStack(id) { return G.passiveStacks[id] || 0; }

function grantPassive(id) {
  const p = CFG.passives.find(x => x.id === id);
  if (!p || passiveStack(id) >= (p.maxStacks || 5)) return false;
  G.passiveStacks[id] = passiveStack(id) + 1;
  recomputePassiveFields();
  return true;
}

function takePassive(id) {
  if (!passiveStack(id)) return false;
  G.passiveStacks[id] = passiveStack(id) - 1;
  if (!G.passiveStacks[id]) delete G.passiveStacks[id];
  recomputePassiveFields();
  return true;
}

// combined multiplier for one passive field across all held stacks
function passiveMul(field) {
  let m = 1;
  for (const p of CFG.passives) {
    const n = passiveStack(p.id);
    if (!n) continue;
    for (const e of p.effects || []) {
      if (e.op === "mul" && e.field === field) m *= Math.pow(e.value, n);
    }
  }
  return m;
}

function recomputePassiveFields() {
  G.armour = 0; G.projectileBonus = 0; G.acquireMul = 1;
  for (const p of CFG.passives) {
    const n = passiveStack(p.id);
    if (!n) continue;
    for (const e of p.effects || []) {
      if (e.op === "add" && e.field === "armour") G.armour += e.value * n;
      else if (e.op === "add" && e.field === "projectileBonus") G.projectileBonus += e.value * n;
      else if (e.op === "mul" && e.field === "acquireMul") G.acquireMul *= Math.pow(e.value, n);
    }
  }
}

function dropChest(x, y) {
  G.chests.push({ x, y, t: 0, dead: false, ttl: (CFG.chests && CFG.chests.ttl) || 30 });
  addFloat(x, y - 18, "supply drop!", "#ffd23f");
  AudioSys.blip(760, 0.08, "triangle", 0.06, 1100);
  burst(x, y, "#c8a13a");
}

function evolutionReady(evo) {
  if (!evo || !evo.evolveFrom) return false;
  if (weaponLevel(evo.evolveFrom) < (evo.requiredLevel || 8)) return false;
  if (passiveStack(evo.requirePassive) < 1) return false;
  if (weaponLevel(evo.id) > 0 || G.evolvedFrom[evo.evolveFrom]) return false;
  return true;
}

function findEvolution() {
  for (const w of CFG.weapons) {
    if (!w.evolveFrom) continue;
    if (evolutionReady(w)) return w;
  }
  return null;
}

function applyEvolution(evo) {
  takePassive(evo.requirePassive);          // the passive is spent
  G.evolvedFrom[evo.evolveFrom] = true;     // the base weapon's slot is retired
  G.weaponLevels[evo.evolveFrom] = 0;       // the base weapon retires
  if (G.player) delete G.player.attackCds[evo.evolveFrom];
  G.orbits = G.orbits.filter(o => o.weaponId !== evo.evolveFrom);
  G.weaponLevels[evo.id] = 1;               // the evolved weapon takes the street
  if (G.player) G.player.attackCds[evo.id] = 0.3;
  if (G.player) addFloat(G.player.x, G.player.y - 40, evo.name + "!", "#ffd23f");
  AudioSys.react("levelup");
  AudioSys.blip(880, 0.16, "square", 0.1, 220);
}

function openChest(x, y) {
  const evo = findEvolution();
  if (evo) { applyEvolution(evo); return; }
  G.player.hp = Math.min(G.player.maxHp, G.player.hp + ((CFG.chests && CFG.chests.fallbackHeal) || 12));
  addFloat(x, y - 22, "supplies!", "#7CFC8A");
  AudioSys.blip(520, 0.1, "triangle", 0.06, 700);
}

function updateChests(dt) {
  const p = G.player;
  const r = (CFG.chests && CFG.chests.radius) || 26;
  for (const c of G.chests) {
    c.t += dt;
    const dx = p.x - c.x, dy = p.y - c.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < 96 && d > 1) {  // slight magnet: it rolls toward the runner
      c.x += (dx / d) * 22 * dt;
      c.y += (dy / d) * 22 * dt;
    }
    if (d < r + 8) { c.dead = true; openChest(c.x, c.y); }
    else if (c.t > c.ttl) { c.dead = true; }  // the street swallowed it
  }
  G.chests = G.chests.filter(c => !c.dead);
}

function damageEnemy(e, dmg, knock, fromAng) {
  // the Speaker's hard shell: while his rig stands, most damage glances off
  if (e.isBoss && e.ampRef && !e.ampRef.dead && e.ampRef.hp > 0) {
    dmg *= (e.def.shellFactor != null ? e.def.shellFactor : 0.25);
  }
  e.hp -= dmg;
  e.hitFlash = 0.12;
  const kb = 1 - (e.def.knockbackResist || 0);
  e.kx += Math.cos(fromAng) * knock * kb;
  e.ky += Math.sin(fromAng) * knock * kb;
  addFloat(e.x, e.y - e.r - 8, Math.round(dmg), "#ffd23f");
  if (e.hp <= 0) {
    e.dead = true;
    G.kills++;
    if (e.isBoss) {
      G.bossKills++;
      banner("THE VOICE IS BROKEN — " + e.def.name.toUpperCase());
      AudioSys.react("boss");
      if (e.ampRef && !e.ampRef.dead) {
        // the rig falls with its master: no more calls, no more shell
        e.ampRef.dead = true;
        burst(e.ampRef.x, e.ampRef.y, e.def.amp.color || "#7a1f2b");
      }
      // the final boss down is the ending
      if (e.bossStage >= CFG.maxStage) endRun("victory");
    }
    if (e.def.isRig) {
      banner("THE AMPLIFICATION IS SILENT");
      AudioSys.noise(0.3, 0.12, 900);
    }
    dropXpGem(e.x, e.y, e.def.xp || 1);
    if (e.def.dropChest) {
      const chance = (e.def.dropChestChance == null) ? 1 : e.def.dropChestChance;
      if (Math.random() < chance) dropChest(e.x, e.y);
    }
    AudioSys.kill();
    burst(e.x, e.y, e.def.color);
  } else {
    AudioSys.hitEnemy();
  }
}

// XP drops as gems the player picks up (genre standard).
function dropXpGem(x, y, value) {
  const a = Math.random() * TAU;
  G.gems.push({
    x, y,
    vx: Math.cos(a) * rand(20, 70), vy: Math.sin(a) * rand(20, 70),
    value: Math.max(1, Math.round(value)),
    t: 0,
    bob: Math.random() * TAU,
  });
}

function updateGems(dt) {
  const p = G.player;
  const pickup = CFG.player.pickupRadius || 46;
  for (const g of G.gems) {
    g.t += dt;
    const dx = p.x - g.x, dy = p.y - g.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < pickup * 2.4) {
      // magnet: fly toward the player
      const pull = 520 * (1 - d / (pickup * 2.4)) + 140;
      g.vx += (dx / d) * pull * dt * 4;
      g.vy += (dy / d) * pull * dt * 4;
    }
    g.x += g.vx * dt; g.y += g.vy * dt;
    g.vx *= Math.pow(0.02, dt); g.vy *= Math.pow(0.02, dt);
    g.bob += dt * 6;
    if (d < 22 || g.t > 40) {
      g.dead = true;
      gainXp(g.value);
      addFloat(p.x, p.y - 26, "+" + g.value, "#7CFC8A");
      burst(g.x, g.y, "#7CFC8A");
    }
  }
  G.gems = G.gems.filter(g => !g.dead);
}

function updateBricks(dt) {
  const p = G.player;
  for (const b of G.bricks) {
    if (b.arc) {
      // molotov flight: parabolic arc toward the landing point
      const a = b.arc;
      a.t += dt;
      const k = clamp(a.t / a.T, 0, 1);
      b.x = lerp(a.x0, a.x1, k);
      b.y = lerp(a.y0, a.y1, k);
      if (k >= 1) {
        b.dead = true;
        if (b.line) linePoolsFromBrick(b);
        else spawnPool(b);
      }
      continue;
    }
    b.x += b.vx * dt; b.y += b.vy * dt;
    b.life -= dt;
    b.spin += dt * 12;
    if (b.x < 0 || b.x > CFG.world.w || b.y < 0 || b.y > CFG.world.h) { b.dead = true; continue; }
    if (b.life <= 0) { b.dead = true; continue; }
    for (const e of G.enemies) {
      if (e.dead) continue;
      if (dist2(e.x, e.y, b.x, b.y) < (e.r + b.r) * (e.r + b.r)) {
        const ang = Math.atan2(b.y - e.y, b.x - e.x);
        damageEnemy(e, b.dmg, b.knock, Math.atan2(b.y - e.y, b.x - e.x));
        b.pierceLeft--;
        if (b.pierceLeft <= 0) { b.dead = true; break; }
      }
    }
  }
  G.bricks = G.bricks.filter(b => !b.dead);
}

function linePoolsFromBrick(b) {
  const arc = b.arc;
  const n = Math.max(2, Math.round((arc.x1 - arc.x0) / (b.poolStep || 72)) + 2);
  const distX = arc.x1 - arc.x0, distY = arc.y1 - arc.y0;
  const len = Math.hypot(distX, distY) || 1;
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1);
    G.pools.push({
      x: arc.x0 + distX * k, y: arc.y0 + distY * k,
      r: b.poolRadius, ttl: b.poolDuration, t: 0,
      tickT: 0, tickEvery: b.poolTick, dmg: b.poolDamage,
    });
  }
  AudioSys.noise(0.25, 0.12, 700);
  burst(b.x, b.y, "#ff8c42");
}

function spawnPool(b) {
  G.pools.push({
    x: b.x, y: b.y,
    r: b.poolRadius,
    ttl: b.poolDuration,
    t: 0,
    tickT: 0,
    tickEvery: b.poolTick,
    dmg: b.poolDamage,
  });
  AudioSys.noise(0.15, 0.1, 900);
  burst(b.x, b.y, "#ff8c42");
}

function updatePools(dt) {
  for (const pool of G.pools) {
    pool.t += dt;
    pool.tickT -= dt;
    if (pool.tickT <= 0) {
      pool.tickT = pool.tickEvery;
      for (const e of G.enemies) {
        if (e.dead) continue;
        if (dist2(e.x, e.y, pool.x, pool.y) < pool.r * pool.r) {
          const ang = Math.atan2(e.y - pool.y, e.x - pool.x);
          damageEnemy(e, pool.dmg, 20, ang);
        }
      }
    }
  }
  G.pools = G.pools.filter(p => p.t < p.ttl);
}

function updateChains(dt) {
  const p = G.player;
  for (const c of G.chains) {
    c.spin += dt * 14;
    if (c.phase === "out") {
      c.dist += c.speed * dt;
      if (c.dist >= c.total) { c.phase = "back"; c.pierceLeft = c.pierceMax; }
    } else {
      c.dist -= c.speed * dt;
      if (c.dist <= 0) { c.dead = true; continue; }
    }
    c.x = p.x + Math.cos(c.ang) * c.dist;
    c.y = p.y + Math.sin(c.ang) * c.dist;
    // pierce every enemy in reach, respecting per-enemy hit cooldown
    for (const e of G.enemies) {
      if (e.dead || c.pierceLeft <= 0) continue;
      const last = c.lastHit.get(e) || -1e9;
      if ((G.time - last) < c.hitCd) continue;
      if (dist2(e.x, e.y, c.x, c.y) < (e.r + c.radius) * (e.r + c.radius)) {
        const ang = Math.atan2(c.y - e.y, c.x - e.x);
        damageEnemy(e, c.dmg, 200, ang);
        c.lastHit.set(e, G.time);
        c.pierceLeft--;
      }
    }
  }
  G.chains = G.chains.filter(c => !c.dead);
}

function hurtPlayer(dmg) {
  const p = G.player;
  if (p.invuln > 0) return;
  p.hp -= Math.max(1, Math.round(dmg - (G.armour || 0)));
  p.invuln = CFG.player.invulnTime;
  G.hpFlash = 0.25;
  AudioSys.hurt();
  if (p.hp <= 0) {
    p.hp = 0;
    endRun("death");
    AudioSys.react("death");
  }
}

function gainXp(n) {
  G.xp += n;
  while (G.xp >= G.xpNeeded) {
    G.xp -= G.xpNeeded;
    G.level++;
    G.xpNeeded = xpForLevel(G.level);
    G.pendingLevels++;
  }
  if (G.pendingLevels > 0 && !G.overlay.open) openLevelUpOverlay();
}

function burst(x, y, color, count) {
  const n = (count != null) ? count : (((CFG.fx || {}).particles || {}).burstCount || 8);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, s = rand(40, 170);
    G.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.25, 0.5), t: 0, c: color });
  }
}

// round 7: screen-shake kick. amp = peak px, t = seconds it takes to die out.
// Heavy events call this (heavy hits, boss death, player hit, level-up).
function screenShake(amp, t) {
  const fx = (CFG && CFG.fx) || {};
  const sh = fx.shake || {};
  if (!sh.enabled || !G.shakeEnabled) return;
  const cap = sh.ampCap || 22;
  const a = Math.min(amp, cap);
  if (a > G.shake.amp) { G.shake.amp = a; G.shake.t = Math.max(0.12, t || 0.3); }
  else if (a > 0) { G.shake.t = Math.max(G.shake.t, t || 0.3); }
}

// round 7: low-HP heartbeat -- a soft two-tone thud that speeds up as HP drains.
function lowHpTick(dt) {
  const p = G.player;
  if (!p || G.mode !== "running") { return; }
  const frac = p.hp / (p.maxHp || 1);
  if (p.hp <= 0 || frac > 0.35) { G.lowHpPulse = 0; return; }
  G.lowHpPulse = 1 - (frac / 0.35);            // 0..1 as HP drains to 0
  G.lastWarnT -= dt;
  if (G.lastWarnT <= 0 && AudioSys.ctx && !AudioSys.muted) {
    G.lastWarnT = (0.3 + 0.9 * frac);          // faster the lower the HP
    AudioSys.blip(58, 0.09, "sine", 0.05, 44);
    AudioSys.blip(52, 0.07, "sine", 0.03, 40);
  }
}

// round 7: damage numbers. Criticals are brighter and bigger; bosses get a larger
// scale so their hits read clearly over the noise.
function addDamageFloat(x, y, dmg, e) {
  const dn = ((CFG.fx || {}).damageNumbers) || {};
  if (dn.enabled === false) return;
  const isBoss = !!(e && e.isBoss);
  const crit = Math.random() < (dn.critChance || 0);
  const scale = isBoss ? (dn.bossScale || 1.5) : (crit ? 1.25 : 1);
  let color = "#ffd23f";
  if (crit) color = dn.critColor || "#ffe14d";
  else if (isBoss) color = dn.bossColor || "#ff8f4d";
  addFloat(x, y, Math.round(dmg), color, Math.round(13 * scale) || 13);
  if (crit) G.critFlash = 1;
}
function addFloat(x, y, text, c, size) {
  // keep the float list bounded so a long run can't leak memory
  const cap = 26;
  if (G.floats.length >= cap) G.floats.shift();
  G.floats.push({ x, y, text, c, t: 0, size: size || 13, big: size != null && size > 13 });
}

function endRun(how) {
  G.overlay.open = false;
  G.mode = "ended";
  G.ended = how;
  G.alive = how === "victory";
  G.autoplayTimer = CFG.autoplay.restartDelay;
}

// ============================================================
// LEVEL-UP OVERLAY  (three choices: new weapon / +1 level / stat buff)
// ============================================================
function passiveChoicesData() {
  const out = [];
  for (const p of CFG.passives) {
    const n = passiveStack(p.id);
    if (n >= (p.maxStacks || 5)) continue;
    out.push({
      id: "passive_" + p.id, kind: "passive", passiveId: p.id,
      name: p.name,
      desc: p.desc + (n ? " (stack " + (n + 1) + ")" : ""),
    });
  }
  return out;
}

function weaponChoicesData() {
  const out = [];
  for (const w of CFG.weapons) {
    if (G.evolvedFrom[w.id]) continue;       // a retired base weapon stays retired
    const lvl = weaponLevel(w.id);
    if (lvl > 0) {
      if (lvl >= weaponMaxLevel(w)) continue;  // maxed: the story moves on via the chest
      out.push({
        id: "lvl_" + w.id, kind: "weaponLevel", weaponId: w.id,
        name: w.name + " Lv" + (lvl + 1),
        desc: "Level up: more damage and faster swings.",
      });
    } else if (w.evolveFrom) {
      continue;                              // evolutions never arrive as new cards
    } else {
      out.push({
        id: "new_" + w.id, kind: "newWeapon", weaponId: w.id,
        name: w.name,
        desc: "New weapon: " + (w.desc || ""),
      });
    }
  }
  return out;
}

function openLevelUpOverlay() {
  const weaponPool = weaponChoicesData();
  const statPool = CFG.upgrades.filter(u => !u.disabled);
  const passivePool = passiveChoicesData();
  const choices = [];
  const used = new Set();

  // genre standard: prefer weapon progress when possible, max 2 weapon cards
  if (weaponPool.length) {
    const c = weaponPool[Math.floor(Math.random() * weaponPool.length)];
    choices.push(c);
    used.add(c.id);
  }
  // fill with stats and passives (round 5: the supply bag holds more than guns)
  const fillPool = statPool.concat(passivePool);
  while (choices.length < 3 && fillPool.length) {
    const i = Math.floor(Math.random() * fillPool.length);
    const c = fillPool[i];
    if (!used.has(c.id)) { choices.push(c); used.add(c.id); }
    fillPool.splice(i, 1);
  }
  // top up with remaining weapon options if the stat pool ran dry
  if (choices.length < 3 && weaponPool.length) {
    for (const c of weaponPool) {
      if (choices.length >= 3) break;
      if (!used.has(c.id)) { choices.push(c); used.add(c.id); }
    }
  }
  if (!choices.length) return;
  G.overlay = { open: true, choices };
  AudioSys.levelUp();
  AudioSys.react("levelup");
}

function chooseUpgrade(i) {
  const c = G.overlay.choices[i];
  if (!c) return;
  if (c.kind === "passive") {
    grantPassive(c.passiveId);
  } else if (c.kind === "weaponLevel") {
    const w = weaponDef(c.weaponId);
    if (w && weaponLevel(c.weaponId) < weaponMaxLevel(w)) {
      G.weaponLevels[c.weaponId] = weaponLevel(c.weaponId) + 1;
      if (G.player && !G.player.attackCds[c.weaponId]) {
        G.player.attackCds[c.weaponId] = 0.3;
      }
    }
  } else if (c.kind === "newWeapon") {
    if (weaponLevel(c.weaponId) === 0) {
      G.weaponLevels[c.weaponId] = 1;
      if (G.player) G.player.attackCds[c.weaponId] = 0.3;
    }
  } else {
    applyUpgrade(c);
  }
  G.overlay = { open: false, choices: [] };
  if (G.pendingLevels > 1) {
    G.pendingLevels--;
    openLevelUpOverlay();
  } else {
    if (G.pendingLevels === 1) G.pendingLevels = 0;
    AudioSys.uiClick();
  }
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

  // attack cooldowns (generic per weapon; propagandist debuffs stretch them)
  const p = G.player;
  const cdPenalty = 1 + (G.weaponCdPenalty || 0);
  for (const wpn of CFG.weapons) {
    if (p.attackCds[wpn.id] !== undefined && p.attackCds[wpn.id] > 0) {
      p.attackCds[wpn.id] -= dt / cdPenalty;
    }
  }
  fireWeapons();

  // orbiting banners (no cooldown — they ride with the player)
  orbitersTick(dt);

  // zones (paint / smoke): apply curses, blink away enemies inside
  updateZones(dt);
  for (const z of G.zones) {
    if (z.type !== "smoke" || z.tt < z.fuse) continue;
    for (const e of G.enemies) {
      if (e.dead) continue;
      if (dist2(e.x, e.y, z.x, z.y) < z.r * z.r) {
        e.smokeT = Math.max(e.smokeT || 0, z.blindTtl);
      }
    }
  }

  // enemy projectiles (propagandist silos) and their timer
  enemyProjectilesTick(dt);
  if (G.playerSlowT > 0) {
    G.playerSlowT -= dt;
    if (G.playerSlowT <= 0) G.playerSlowFactor = 1;
  }
  if (G.weaponCdPenaltyT > 0) {
    G.weaponCdPenaltyT -= dt;
    if (G.weaponCdPenaltyT <= 0) G.weaponCdPenalty = 0;
  }
  for (const pulse of G.pulses) pulse.t += dt;
  G.pulses = G.pulses.filter(pz => pz.t < pz.dur);

  updateWaves(dt);

  // round 6: the bosses hold the square while they stand
  updateBosses(dt);

  // round 4: the crowd, the bloc, the sound wall, the flares
  updateSoundAura();
  updateBystanders(dt);
  updateAllies(dt);
  updateFlares(dt);

  // round 5: the supply crates the elites left on the pavement
  updateChests(dt);

  // round 6: the district clock — the street keeps moving toward the boss
  if (!bossActive()) G.stageClock += dt;

  // player movement (kettle blockade + propagandist debuffs slow the runner)
  const v = playerVector();
  let speed = CFG.player.speed * G.speedMul * passiveMul("speedMul") * (G.kettleSlow || 1);
  if (G.playerSlowT > 0) speed *= (G.playerSlowFactor || 1);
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
  // Suit buff: enemies near a living Suit get speed/damage buffs (data: def.buff*)
  for (const e of G.enemies) {
    e.buffedSpeedMult = 1; e.buffedDamageMult = 1;
  }
  for (const s of G.enemies) {
    if (s.dead || !s.def.buffRadius) continue;   // suit or the Organizer: anything with an aura
    for (const e of G.enemies) {
      if (e === s || e.dead) continue;
      if (dist2(s.x, s.y, e.x, e.y) < s.def.buffRadius * s.def.buffRadius) {
        e.buffedSpeedMult = s.def.buffSpeedMult || 1.2;
        e.buffedDamageMult = s.def.buffDamageMult || 1.2;
      }
    }
  }
  // kettle blockades: the player is slowed inside any blockade field
  let blockSlow = 1;
  for (const e of G.enemies) {
    if (e.dead || !e.def.stationary) continue;
    if (dist2(e.x, e.y, p.x, p.y) < e.def.blockRadius * e.def.blockRadius) {
      blockSlow = Math.min(blockSlow, e.def.slowFactor || 0.55);
    }
  }
  G.kettleSlow = blockSlow;

  for (const e of G.enemies) {
    if (e.dead) continue;
    if (e.isBoss) continue;       // bosses run their own fight script
    e.chargeCd = Math.max(0, (e.chargeCd || 0) - dt);
    e.staggerT = Math.max(0, (e.staggerT || 0) - dt);
    e.slowT = Math.max(0, (e.slowT || 0) - dt);
    e.blindT = Math.max(0, (e.blindT || 0) - dt);
    if (e.chargeT > 0) {
      e.chargeT -= dt;
      const cd = e.def.chargeT ? e.chargeDir : null;
      if (cd) e.chargeDir = cd;
    }
    const def = e.def;
    const dpx = p.x - e.x, dpy = p.y - e.y;
    const dd = Math.hypot(dpx, dpy) || 1;
    // disguised nipster: mingles with the crowd, converts idle bystanders,
    // and only drops the disguise when the player gets close or time runs out
    if (e.disguised && def.kind === "disguised") {
      e.disguiseT -= dt;
      if (dd < (def.revealRadius || 130) * (G.acquireMul || 1) || e.disguiseT <= 0) {
        e.disguised = false;
        e.speed = def.revealedSpeed || def.speed;   // fast once the mask is off
        burst(e.x, e.y, "#ffd23f");
        AudioSys.blip(200, 0.25, "sawtooth", 0.08, 520);
      } else {
        e.convertCd -= dt;
        if (e.convertCd <= 0) {
          e.convertCd = def.convertCooldown || 2.2;
          tryConvertBystander(e);
        }
        if (!e.wanderTarget || Math.random() < dt * 0.4) {
          e.wanderTarget = {
            x: clamp(e.x + rand(-70, 70), 20, CFG.world.w - 20),
            y: clamp(e.y + rand(-70, 70), 20, CFG.world.h - 20),
          };
        }
        const wdx = e.wanderTarget.x - e.x, wdy = e.wanderTarget.y - e.y;
        const wd = Math.hypot(wdx, wdy) || 1;
        e.x += (wdx / wd) * e.speed * dt;
        e.y += (wdy / wd) * e.speed * dt;
        e.wobble += dt * 4;
        e.hitFlash = Math.max(0, e.hitFlash - dt);
        continue;   // no attacks while the disguise holds
      }
    }

    let vx, vy;
    if (e.anchorX !== undefined) {
      // formation/swarm: the anchor creeps toward the player, member holds its slot
      const adx = p.x - e.anchorX, ady = p.y - e.anchorY;
      const ad = Math.hypot(adx, ady) || 1;
      const march = (e.marchSpeed || e.speed) * dt;
      if (ad > 6) {
        e.anchorX += (adx / ad) * march;
        e.anchorY += (ady / ad) * march;
      }
      const tx = e.anchorX + (e.offX || 0), ty = e.anchorY + (e.offY || 0);
      const tdx = tx - e.x, tdy = ty - e.y;
      const td = Math.hypot(tdx, tdy) || 1;
      vx = (tdx / td) * e.speed;
      vy = (tdy / td) * e.speed;
      // if the slot is already reached, just close in on the player a bit
      if (td < 6) {
        vx += (dpx / dd) * e.speed * 0.6;
        vy += (dpy / dd) * e.speed * 0.6;
      }
    } else if (def.chargeTrigger && dd < def.chargeTrigger * (G.acquireMul || 1) && dd > 90 && e.chargeCd <= 0 && e.chargeT <= 0) {
      e.chargeT = def.chargeTime;
      e.chargeCd = def.chargeCool;
      e.chargeDir = { x: dpx / dd, y: dpy / dd };
      vx = dpx / dd * e.speed * def.chargeMult;
      vy = dpy / dd * e.speed * def.chargeMult;
    } else {
      const mult = e.chargeT > 0 ? def.chargeMult : 1;
      vx = dpx / dd * e.speed * mult;
      vy = dpy / dd * e.speed * mult;
    }
    if (e.chargeT > 0) {
      vx = e.chargeDir.x * e.speed * def.chargeMult;
      vy = e.chargeDir.y * e.speed * def.chargeMult;
    }
    // stagger / paint-slow / suit-buff / smoke-wander: debuffs reshape speed
    let emult = e.buffedSpeedMult || 1;
    if (e.staggerT > 0) emult *= (e.staggerFactor || 0.5);
    if (e.slowT > 0) emult *= (e.slowFactor || 0.55);
    vx *= emult; vy *= emult;
    if (e.smokeT > 0) {
      // smoke: the enemy lost the player's scent — mill about instead of chasing
      const wa = e.wobble * 1.9;
      vx = Math.cos(wa) * e.speed * emult * 0.6;
      vy = Math.sin(wa) * e.speed * emult * 0.6;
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
    if (e.smokeT > 0) {
      // blinded by smoke: no attacks at all
    } else if (def.kind === "ranged") {
      // propagandist: lobs a debuff silo when the player is in throwing range
      if (e.attackCd <= 0 && dd < (def.attackRange || 340) * (G.acquireMul || 1)) {
        e.attackCd = def.attackCooldown || 1.2;
        launchSilo(e, def, p);
      }
    } else {
      const reachR = def.attackReach ? def.attackReach + pr * 0.5 : e.r + pr;
      if (e.attackCd <= 0 && dist2(e.x, e.y, p.x, p.y) < reachR * reachR) {
        e.attackCd = def.attackCooldown;
        let dmg = (def.damage || 0) * (e.buffedDamageMult || 1) * (e.dmgScale || 1);
        // painted/smoked enemies swing wide: some of their attacks miss
        if (dmg > 0 && e.blindT > 0 && Math.random() < (e.blindChance || 0)) dmg = 0;
        if (dmg > 0) {
          hurtPlayer(dmg);
          // brawls in the thick push the bloc around too
          for (const a of G.allies) {
            if (a.dead) continue;
            if (dist2(a.x, a.y, e.x, e.y) < 72 * 72) { hurtAlly(a, 3); break; }
          }
        }
      }
    }
  }

  // projectiles, pools, chains, gems
  updateBricks(dt);
  updateChains(dt);
  updatePools(dt);
  updateGems(dt);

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

  // music reacts to density (data hook)
  AudioSys.setIntensity(G.enemies.length);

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
  // round 7: screen shake + hit tints decay once per tick
  const fx = (CFG && CFG.fx) || {};
  const sh = fx.shake || {};
  if (G.shake && (G.shake.amp > 0 || G.shake.t > 0)) {
    G.shake.t = Math.max(0, G.shake.t - dt);
    // apply the configured decay rate as a simple exponential, then hard stop
    G.shake.amp *= Math.pow(0.5, dt / Math.max(0.02, sh.decay ? 1 / sh.decay : 0.12));
    if (G.shake.t <= 0) G.shake.amp = 0;
    G.shakeX = (Math.random() * 2 - 1) * G.shake.amp;
    G.shakeY = (Math.random() * 2 - 1) * G.shake.amp;
  } else {
    G.shakeX = 0; G.shakeY = 0;
  }
  if (G.critFlash > 0) G.critFlash = Math.max(0, G.critFlash - dt * 3);
  if (G.lowHpPulse > 0) G.lowHpPulse = Math.max(0, G.lowHpPulse - dt);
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
        const w = Object.assign({}, CFG.autoplay.upgradeWeightTable, CFG.autoplay.weaponWeights || {});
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
  AudioSys.unlock();   // first gesture: music starts now (title music was already going)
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

  // fire pools
  for (const pool of G.pools) {
    const s = worldToScreen(pool.x, pool.y);
    const flick = 0.75 + Math.sin(G.time * 20 + pool.x) * 0.15;
    const rr = pool.r * flick;
    ctx.fillStyle = "rgba(200,60,20,0.30)";
    ctx.beginPath(); ctx.arc(s.x, s.y, rr, 0, TAU); ctx.fill();
    ctx.fillStyle = "rgba(255,140,40,0.5)";
    ctx.beginPath(); ctx.arc(s.x, s.y, rr * 0.62, 0, TAU); ctx.fill();
    ctx.fillStyle = "rgba(255,220,80,0.65)";
    ctx.beginPath(); ctx.arc(s.x, s.y, rr * 0.22, 0, TAU); ctx.fill();
  }

  // zones: paint splatter and smoke screens
  for (const z of G.zones) {
    const s = worldToScreen(z.x, z.y);
    if (z.tt < z.fuse) {
      // still in the air: draw the canister falling
      const k = clamp(z.tt / z.fuse, 0, 1);
      ctx.fillStyle = z.type === "paint" ? "#d43b7a" : "#8ea4b8";
      ctx.beginPath();
      ctx.arc(s.x, s.y - 90 * (1 - k) + 6, 5, 0, TAU);
      ctx.fill();
      continue;
    }
    if (z.type === "paint") {
      const rr = z.r * (0.85 + 0.1 * Math.sin(G.time * 9 + z.x));
      ctx.fillStyle = "rgba(212,59,122,0.28)";
      ctx.beginPath(); ctx.arc(s.x, s.y, rr, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(255,107,168,0.30)";
      ctx.beginPath(); ctx.arc(s.x, s.y, rr * 0.6, 0, TAU); ctx.fill();
    } else {
      const rr = z.r * (0.9 + 0.08 * Math.sin(G.time * 4 + z.x));
      ctx.fillStyle = "rgba(160,175,190,0.22)";
      ctx.beginPath(); ctx.arc(s.x, s.y, rr, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(200,210,220,0.16)";
      ctx.beginPath(); ctx.arc(s.x, s.y - 8, rr * 0.7, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(220,228,235,0.12)";
      ctx.beginPath(); ctx.arc(s.x + rr * 0.4, s.y + 6, rr * 0.5, 0, TAU); ctx.fill();
    }
  }

  // aura pulse rings
  for (const pz of G.pulses) {
    const k = clamp(pz.t / pz.dur, 0, 1);
    const c = worldToScreen(p.x, p.y);
    ctx.strokeStyle = "rgba(124,252,138," + (0.55 * (1 - k)) + ")";
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(c.x, c.y, pz.r * k, 0, TAU); ctx.stroke();
  }

  // supply crates (round 5: elites' drop, opened on touch)
  for (const c of G.chests) {
    const s = worldToScreen(c.x, c.y);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath(); ctx.ellipse(s.x, s.y + 8, 14, 5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "#8a6a2f";
    ctx.fillRect(s.x - 12, s.y - 10, 24, 18);
    ctx.fillStyle = "#c8a13a";
    ctx.fillRect(s.x - 12, s.y - 10, 24, 6);
    ctx.strokeStyle = "#3a2f14"; ctx.lineWidth = 2;
    ctx.strokeRect(s.x - 12, s.y - 10, 24, 18);
    ctx.fillStyle = "#ffd23f";
    ctx.fillRect(s.x - 2, s.y - 10, 4, 18);
  }

  // orbiting banners
  for (const ob of G.orbits) {
    const wpn = weaponDef(ob.weaponId);
    if (!wpn) continue;
    const s = worldToScreen(ob.x, ob.y);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(ob.ang + Math.PI / 2);
    ctx.fillStyle = "#8f8f8f";
    ctx.fillRect(-2, 0, 4, 22);                    // pole
    ctx.fillStyle = "#c22b2b";
    ctx.beginPath();
    ctx.moveTo(0, 22);
    ctx.lineTo(-8, 40);
    ctx.lineTo(0, 36);
    ctx.lineTo(8, 40);
    ctx.closePath();
    ctx.fill();                                    // pennant
    ctx.restore();
  }

  // enemy projectiles (propagandist silos)
  for (const b of G.enemyProjectiles) {
    const s = worldToScreen(b.x, b.y);
    ctx.fillStyle = "#7a1f2b";
    ctx.beginPath(); ctx.arc(s.x, s.y, b.r, 0, TAU); ctx.fill();
    ctx.fillStyle = "#ffd23f";
    ctx.beginPath(); ctx.arc(s.x, s.y, b.r * 0.45, 0, TAU); ctx.fill();
  }

  // particles
  for (const pt of G.particles) {
    const s = worldToScreen(pt.x, pt.y);
    ctx.globalAlpha = clamp(1 - pt.t / pt.life, 0, 1);
    ctx.fillStyle = pt.c;
    ctx.fillRect(s.x - 2, s.y - 2, 4, 4);
    ctx.globalAlpha = 1;
  }

  // xp gems
  for (const g of G.gems) {
    const s = worldToScreen(g.x, g.y);
    const bob = Math.sin(g.bob) * 2;
    ctx.fillStyle = "#7CFC8A";
    ctx.beginPath();
    ctx.moveTo(s.x, s.y - 6 + bob);
    ctx.lineTo(s.x + 5, s.y + bob);
    ctx.lineTo(s.x, s.y + 6 + bob);
    ctx.lineTo(s.x - 5, s.y + bob);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillRect(s.x - 1, s.y - 2 + bob, 2, 2);
  }

  // bricks (and molotov bottles in flight)
  for (const b of G.bricks) {
    const s = worldToScreen(b.x, b.y);
    if (b.molotov) {
      const k = b.arc ? clamp(b.arc.t / b.arc.T, 0, 1) : 1;
      const lift = Math.sin(k * Math.PI) * (b.arc ? b.arc.h : 0);
      ctx.fillStyle = "#6b8f5a";
      ctx.fillRect(s.x - 3, s.y - 8 - lift, 6, 12);
      ctx.fillStyle = "#ffd23f";
      ctx.fillRect(s.x - 2, s.y - 12 - lift, 4, 4);
    } else {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(b.spin);
      ctx.fillStyle = "#8f5a4a";
      ctx.fillRect(-7, -4, 14, 8);
      ctx.strokeStyle = "#5c3a2e";
      ctx.lineWidth = 1;
      ctx.strokeRect(-7, -4, 14, 8);
      ctx.restore();
    }
  }

  // chains (out and back)
  for (const c of G.chains) {
    const ps = worldToScreen(p.x, p.y);
    const cs = worldToScreen(c.x, c.y);
    ctx.strokeStyle = "#9aa3ad";
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 4]);
    ctx.lineDashOffset = -c.spin * 8;
    ctx.beginPath(); ctx.moveTo(ps.x, ps.y); ctx.lineTo(cs.x, cs.y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#c9d1d9";
    ctx.beginPath(); ctx.arc(cs.x, cs.y, 5, 0, TAU); ctx.fill();
  }

  // swing arcs
  for (const s of G.swings) {
    const prog = clamp(s.t / s.dur, 0, 1);
    const c = worldToScreen(p.x, p.y);
    const sweep = s.halfArc * 2 * prog;
    const a0 = s.ang - s.halfArc;
    const a1 = a0 + Math.min(sweep + 0.12, s.halfArc * 2);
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

  // sound aura ring (the wall of noise everyone swings inside)
  if (G.soundRadius > 0) {
    const sc = worldToScreen(p.x, p.y);
    ctx.strokeStyle = "rgba(255,210,63,0.30)";
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 7]);
    ctx.lineDashOffset = -G.time * 30;
    ctx.beginPath(); ctx.arc(sc.x, sc.y, G.soundRadius, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(255,210,63,0.045)";
    ctx.beginPath(); ctx.arc(sc.x, sc.y, G.soundRadius, 0, TAU); ctx.fill();
  }

  // flares: the streak in fall, then the burst
  for (const f of G.flares) {
    const s = worldToScreen(f.x, f.y);
    if (!f.done) {
      const k = clamp(f.t / f.delay, 0, 1);
      ctx.strokeStyle = "rgba(255,214,63,0.85)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(s.x, s.y - 90 * (1 - k)); ctx.lineTo(s.x, s.y); ctx.stroke();
      ctx.fillStyle = "#fff7cf";
      ctx.beginPath(); ctx.arc(s.x, s.y, 3, 0, TAU); ctx.fill();
    } else if (f.t < f.delay + 0.3) {
      const k = clamp((f.t - f.delay) / 0.3, 0, 1);
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = "#ffd23f";
      ctx.beginPath(); ctx.arc(s.x, s.y, f.r * (0.35 + 0.65 * k), 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  for (const b of G.bystanders) drawBystander(b);
  for (const a of G.allies) drawAlly(a);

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

function drawBystander(b) {
  const s = worldToScreen(b.x, b.y);
  const wob = Math.sin(b.wobble) * 1.2;
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath(); ctx.ellipse(s.x, s.y + 9, 9, 4, 0, 0, TAU); ctx.fill();
  const B = CFG.bystanders || {};
  ctx.fillStyle = b.hurtT > 0 ? "#ffffff" : (B.color || "#8a8577");
  ctx.beginPath(); ctx.arc(s.x, s.y + wob * 0.2, 10, 0, TAU); ctx.fill();
  ctx.fillStyle = B.skin || "#c8a37c";
  ctx.beginPath(); ctx.arc(s.x, s.y - 7 + wob * 0.3, 5, 0, TAU); ctx.fill();
}

function drawAlly(a) {
  const s = worldToScreen(a.x, a.y);
  const wob = Math.sin(a.wobble) * 1.5;
  const A = CFG.allies || {};
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath(); ctx.ellipse(s.x, s.y + 11, 11, 5, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = "#222";                     // boots
  ctx.fillRect(s.x - 7, s.y + 6, 5, 6);
  ctx.fillRect(s.x + 2, s.y + 6, 5, 6);
  ctx.fillStyle = a.hurtT > 0 ? "#ffffff" : (A.color || "#3f6f4f");
  ctx.beginPath(); ctx.arc(s.x, s.y + wob * 0.3, 12, 0, TAU); ctx.fill();
  ctx.fillStyle = A.skin || "#d9a066";
  ctx.beginPath(); ctx.arc(s.x, s.y - 8 + wob * 0.4, 6, 0, TAU); ctx.fill();
  ctx.fillStyle = "#c22b2b";                  // red armband
  ctx.fillRect(s.x - 12, s.y + 0, 5, 4);
  if (a.swingT > 0) {                         // strike flash
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(s.x, s.y, 16, 0, TAU); ctx.stroke();
  }
  if (a.hp < a.maxHp) {
    ctx.fillStyle = "#40181f";
    ctx.fillRect(s.x - 11, s.y - 20, 22, 3);
    ctx.fillStyle = "#7CFC8A";
    ctx.fillRect(s.x - 11, s.y - 20, 22 * clamp(a.hp / a.maxHp, 0, 1), 3);
  }
}

function drawEnemy(e) {
  const s = worldToScreen(e.x, e.y);
  const wob = Math.sin(e.wobble) * 1.5;

  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath(); ctx.ellipse(s.x, s.y + 11, 12, 5, 0, 0, TAU); ctx.fill();

  ctx.fillStyle = e.def.boots;                           // boots
  ctx.fillRect(s.x - 8, s.y + 6, 6, 7);
  ctx.fillRect(s.x + 2, s.y + 6, 6, 7);

  const def = e.def;
  const bodyR = e.isBoss ? Math.max(15, def.radius || 22) : (def.id === "troll" ? 8 : 13);
  ctx.fillStyle = e.hitFlash > 0 ? "#ffffff" : def.color;
  ctx.beginPath(); ctx.arc(s.x, s.y + wob * 0.3, bodyR, 0, TAU); ctx.fill();

  ctx.fillStyle = def.skin;
  ctx.beginPath(); ctx.arc(s.x, s.y - 9 + wob * 0.4, def.id === "troll" ? 6 : 7, 0, TAU); ctx.fill();

  if (def.torch) {
    // torch: pole + flame on the march
    ctx.strokeStyle = "#7a5230";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(s.x + 10, s.y + 4); ctx.lineTo(s.x + 16, s.y - 14); ctx.stroke();
    const flick = 2 + Math.sin(G.time * 18 + e.wobble) * 1;
    ctx.fillStyle = "#ff8c42";
    ctx.beginPath(); ctx.arc(s.x + 16, s.y - 17, 5 + flick, 0, TAU); ctx.fill();
    ctx.fillStyle = "#ffd23f";
    ctx.beginPath(); ctx.arc(s.x + 16, s.y - 17, 2.5, 0, TAU); ctx.fill();
  }

  if (def.id === "suit") {
    // Suit: dark suit jacket + tie, buff aura ring
    ctx.strokeStyle = "rgba(140,160,200,0.25)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(s.x, s.y, def.buffRadius || 150, 0, TAU); ctx.stroke();
    ctx.fillStyle = "#0d0f14";                    // lapels
    ctx.beginPath();
    ctx.moveTo(s.x - 7, s.y - 2);
    ctx.lineTo(s.x, s.y + 8);
    ctx.lineTo(s.x + 7, s.y - 2);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#c22b2b";                    // tie
    ctx.fillRect(s.x - 1.5, s.y, 3, 8);
  } else if (def.id === "propagandist") {
    // Propagandist: bullhorn raised to the crowd
    ctx.strokeStyle = "#333";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(s.x + 8, s.y - 4);
    ctx.lineTo(s.x + 20, s.y - 12);
    ctx.lineTo(s.x + 22, s.y - 2);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = "#7a1f2b";
    ctx.beginPath();
    ctx.moveTo(s.x + 8, s.y - 4);
    ctx.lineTo(s.x + 20, s.y - 12);
    ctx.lineTo(s.x + 22, s.y - 2);
    ctx.closePath();
    ctx.fill();
  } else if (def.id === "kettle") {
    // Kettle: barricade of steel and tape
    ctx.fillStyle = "#6f6f6f";
    ctx.fillRect(s.x - 16, s.y - 2, 32, 10);
    ctx.fillStyle = "#c22b2b";
    ctx.fillRect(s.x - 16, s.y - 2, 32, 3);
    ctx.fillStyle = "#eee";
    for (let i = 0; i < 3; i++) ctx.fillRect(s.x - 12 + i * 10, s.y + 2, 5, 4);
  }

  if (def.isBoss) {
    // a podium under the boss, and the figure's trade-tools
    ctx.fillStyle = "#3d2716";
    ctx.fillRect(s.x - 18, s.y + 10, 36, 8);
    if (def.kind === "speaker") {
      // bullhorn raised to the street
      ctx.strokeStyle = "#222";
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(s.x + 8, s.y - 6); ctx.lineTo(s.x + 22, s.y - 15); ctx.stroke();
      ctx.fillStyle = "#333";
      ctx.beginPath();
      ctx.moveTo(s.x + 22, s.y - 15);
      ctx.lineTo(s.x + 32, s.y - 24);
      ctx.lineTo(s.x + 12, s.y - 26);
      ctx.closePath(); ctx.fill();
      // the amplifier rig rides beside him while it stands
      if (e.ampRef && !e.ampRef.dead) {
        ctx.fillStyle = "#333844";
        ctx.fillRect(s.x - 34, s.y + 0, 18, 15);
        ctx.fillStyle = "#111";
        ctx.beginPath(); ctx.arc(s.x - 25, s.y + 7, 5, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#556"; ctx.lineWidth = 1.5;
        ctx.strokeRect(s.x - 34, s.y + 0, 18, 15);
      }
    } else if (def.kind === "coordinator") {
      // clipboard and a stronger blue aura ring
      ctx.strokeStyle = "rgba(90,120,200,0.30)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x, s.y, def.buffRadius || 150, 0, TAU); ctx.stroke();
      ctx.fillStyle = "#c8b28a";
      ctx.fillRect(s.x + 10, s.y - 4, 9, 13);
    }
    // name plate over the head
    ctx.font = "bold 10px system-ui, sans-serif";
    ctx.fillStyle = "#ffd23f";
    ctx.textAlign = "center";
    ctx.fillText(def.name.toUpperCase(), s.x, s.y - 26);
  }

  if (def.isRig) {
    // the amplifier: steel cabinet, red trim, two driver cones
    ctx.fillStyle = "#333844";
    ctx.fillRect(s.x - 13, s.y - 12, 26, 22);
    ctx.fillStyle = def.color;
    ctx.fillRect(s.x - 13, s.y - 12, 26, 4);
    ctx.fillStyle = "#111";
    ctx.beginPath(); ctx.arc(s.x - 6, s.y - 1, 4.5, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(s.x + 6, s.y - 1, 4.5, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#556"; ctx.lineWidth = 1.5;
    ctx.strokeRect(s.x - 13, s.y - 12, 26, 22);
  }

  if (def.kind === "disguised" && e.disguised) {
    // plain clothes: indistinguishable from the crowd, but it fidgets
    // when the player is close — the tell that something is off
    const dpd = Math.hypot(G.player.x - e.x, G.player.y - e.y);
    if (dpd < 200) {
      const jx = Math.sin(G.time * 20 + e.wobble) * 1.4;
      ctx.fillStyle = def.skin;
      ctx.beginPath(); ctx.arc(s.x + jx, s.y - 9 + wob * 0.4, 7, 0, TAU); ctx.fill();
    }
  } else if (def.kind === "disguised") {
    // revealed: bandana over the head
    ctx.fillStyle = "#c22b2b";
    ctx.fillRect(s.x - 8, s.y - 16, 16, 4);
  }

  // status effects: stagger / slow / blind / smoke icons above the head
  if (e.staggerT > 0 || e.slowT > 0 || e.blindT > 0 || e.smokeT > 0) {
    const ty = s.y - 26;
    ctx.font = "10px system-ui, sans-serif";
    ctx.textAlign = "center";
    let icons = "";
    if (e.smokeT > 0) icons += "☁";
    if (e.slowT > 0) icons += "▼";
    if (e.staggerT > 0) icons += "✦";
    if (e.blindT > 0) icons += "✕";
    if (icons) {
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.fillText(icons, s.x, ty);
    }
  }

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

  // XP bar (level bar)
  const xw = W - 32;
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(13, by + bh + 10, xw + 6, 12);
  ctx.fillStyle = "#222a33";
  ctx.fillRect(16, by + bh + 13, xw, 6);
  ctx.fillStyle = "#7CFC8A";
  ctx.fillRect(16, by + bh + 13, xw * clamp(G.xp / G.xpNeeded, 0, 1), 6);
  ctx.fillStyle = "#aab";
  ctx.font = "10px system-ui, sans-serif";
  ctx.fillText("LV " + G.level, 18, by + bh + 40);

  // readout
  ctx.textAlign = "center";
  ctx.font = "bold 14px system-ui, sans-serif";
  ctx.fillStyle = "#fff";
  ctx.fillText("LV " + G.level + "   KILLS " + G.kills + "   " + Math.floor(G.elapsed) + "s",
    16 + xw / 2, by + bh + 40);
  ctx.font = "11px system-ui, sans-serif";
  ctx.fillStyle = "#aab";
  ctx.fillText("District " + G.stage + " — " + stageName(G.stage),
    16 + xw / 2, by + bh + 56);

  // round 6: boss plate — name, HP, and the amplifier below it
  const bb = bossActive();
  if (bb) {
    const fw = Math.min(460, W - 40), fx = (W - fw) / 2, fy = 64;
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(fx - 6, fy - 22, fw + 12, 58);
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.fillStyle = "#ffd23f";
    ctx.textAlign = "center";
    ctx.fillText(bb.def.name.toUpperCase() + " — " + (bb.def.title || ""), W / 2, fy - 6);
    ctx.fillStyle = "#40181f";
    ctx.fillRect(fx, fy, fw, 8);
    ctx.fillStyle = "#e33";
    ctx.fillRect(fx, fy, fw * clamp(bb.hp / bb.maxHp, 0, 1), 8);
    if (bb.ampRef && !bb.ampRef.dead && bb.ampRef.hp > 0) {
      ctx.fillStyle = "#22262e";
      ctx.fillRect(fx, fy + 12, fw, 5);
      ctx.fillStyle = "#7a1f2b";
      ctx.fillRect(fx, fy + 12, fw * clamp(bb.ampRef.hp / bb.ampRef.maxHp, 0, 1), 5);
      ctx.font = "9px system-ui, sans-serif";
      ctx.fillStyle = "#8892a0";
      ctx.fillText("AMPLIFICATION", W / 2, fy + 30);
    }
  }
  // round 6: announcement banner (districts, boss arrivals, breaks)
  if (G.banner) {
    ctx.globalAlpha = clamp(Math.min(1, G.banner.t), 0, 1);
    ctx.font = "bold 22px system-ui, sans-serif";
    ctx.fillStyle = "#ffd23f";
    ctx.textAlign = "center";
    ctx.fillText(G.banner.text, W / 2, 122);
    ctx.globalAlpha = 1;
  }

  // weapons list with levels
  ctx.textAlign = "left";
  ctx.font = "12px system-ui, sans-serif";
  ctx.fillStyle = "#8892a0";
  const owned = ownedWeaponIds();
  const parts = owned.map(id => {
    const w = weaponDef(id);
    return w.name + " Lv" + weaponLevel(id);
  });
  ctx.fillText("WEAPONS: " + (parts.join(", ") || "none"), 16, H - 16);
  const pIds = Object.keys(G.passiveStacks);
  if (pIds.length) {
    const pas = pIds.map(id => {
      const d = CFG.passives.find(x => x.id === id) || {};
      return (d.name || id) + " x" + G.passiveStacks[id];
    });
    ctx.fillStyle = "#7CFC8A";
    ctx.fillText("PASSIVES: " + pas.join(", "), 16, H - 32);
  }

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
    const isWeapon = u.kind === "weaponLevel" || u.kind === "newWeapon";
    ctx.fillStyle = "#1c2027";
    ctx.strokeStyle = u.kind === "passive" ? "#7CFC8A" : (isWeapon ? "#ffd23f" : "#c22b2b");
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
    ctx.fillText("THE MARCH IS BROKEN", W / 2, H / 2 - 118);
    ctx.font = "14px system-ui, sans-serif";
    ctx.fillStyle = "#dde";
    ctx.fillText("The amplifiers are silent. All six districts stand free.", W / 2, H / 2 - 92);
    const lines = [
      "Districts cleared   " + CFG.maxStage + " / " + CFG.maxStage,
      "Time survived       " + Math.floor(G.elapsed) + "s",
      "Enemies down        " + G.kills,
      "Bosses felled        " + G.bossKills,
      "Level reached       " + G.level,
      "Weapons in hand     " + ownedWeaponIds().length,
      "Passives held       " + Object.keys(G.passiveStacks).length,
    ];
    ctx.font = "13px system-ui, sans-serif";
    let ly = H / 2 - 58;
    for (const ln of lines) {
      ctx.fillStyle = "#c8cede";
      ctx.fillText(ln, W / 2, ly);
      ly += 20;
    }
  } else {
    ctx.fillStyle = "#e33";
    ctx.font = "bold 32px system-ui, sans-serif";
    ctx.fillText("YOU WENT DOWN SWINGING", W / 2, H / 2 - 40);
    ctx.font = "15px system-ui, sans-serif";
    ctx.fillStyle = "#dde";
    ctx.fillText("The bloc gets overrun in " + stageName(G.stage) + ". Kills: " + G.kills + ".", W / 2, H / 2 - 6);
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
  const names = [];
  const lvls = {};
  for (const w of CFG.weapons) {
    const L = weaponLevel(w.id);
    if (L > 0) { names.push(w.name); lvls[w.id] = L; }
  }
  window.__state = {
    mode: G.mode,
    alive: G.alive,
    kills: G.kills,
    level: G.level,
    elapsed: Math.round(G.elapsed * 100) / 100,
    weapons: names,
    enemies: enemiesOnScreen(),
    player: G.player
      ? { x: Math.round(G.player.x * 10) / 10, y: Math.round(G.player.y * 10) / 10 }
      : { x: 0, y: 0 },
    autoplay: G.autoplay,
    overlayOpen: G.overlay.open,
    overlayChoices: G.overlay.choices.map(u => u.id),
    audio: { playing: !!AudioSys.ctx && AudioSys.ctx.state === "running" && !AudioSys.muted && !!AudioSys._running,
             muted: AudioSys.muted },
    stage: G.stage,
    ended: G.ended,
    bystanders: G.bystanders.length,
    allies: G.allies.filter(a => !a.dead).length,
    flares: G.flares.length,
    militiaConverted: G.militiaConverted,
    soundRadius: G.soundRadius,
    chests: G.chests.length,
    passives: Object.assign({}, G.passiveStacks),
    evolved: Object.keys(G.evolvedFrom),
    stageClock: Math.round(G.stageClock * 10) / 10,
    boss: bossActive() ? bossActive().def.name : null,
    bossKills: G.bossKills,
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
  if (!window.__errs) window.__errs = [];
  window.__errs.push(String(e && e.message));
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
  if (!document.hidden) {
    lastT = performance.now(); // avoid a giant dt after being hidden
    AudioSys.onVisible();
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
if (params.get("autoplay") === "1") {
  AudioSys.unlock();   // start music as soon as the page (and browser) allow
}
G.mode = "title";
updateState();
startLoop();

window.__antifaUnlockAudio = () => AudioSys.unlock();  // debug/test hook
window.__antifaTest = {
  gainXp, hurtPlayer, spawnBurst, damageEnemy, weaponChoicesData,
  spawnBoss, bossActive, bossList, stageName, stageData,
  passiveChoicesData, passiveStack, evolutionReady, findEvolution,
  applyEvolution, openChest, grantPassive, takePassive, recomputePassiveFields,
  resetRun,
  summonAllies, flyerRoll, fireFlares, seedBystanders, updateChests, dropChest,
  state: G,
  AudioSys,
  weaponStats,
  placeEnemy: (id, x, y) => {
    const e = makeEnemy(id, x, y);
    G.enemies.push(e);
    return e;
  },
};  // test hook (drives engine's own paths)
window.__antifaDebug = () => ({   // read-only snapshot for automated tests
  mode: G.mode, elapsed: G.elapsed, kills: G.kills, level: G.level,
  enemies: G.enemies.length, aliveEnemies: G.enemies.filter(e => !e.dead).length,
  enemyIds: G.enemies.filter(e => !e.dead).map(e => e.def.id),
  player: { x: G.player && G.player.x, y: G.player && G.player.y, hp: G.player && G.player.hp },
  dmgMul: G.dmgMul, cdMul: G.cdMul, speedMul: G.speedMul, areaMul: G.areaMul,
  particles: G.particles.length, floats: G.floats.length,
  swings: G.swings.length, xp: G.xp, xpNeeded: G.xpNeeded,
  overlayOpen: G.overlay.open,
  weaponLevels: Object.assign({}, G.weaponLevels),
  bricks: G.bricks.length, chains: G.chains.length, pools: G.pools.length, gems: G.gems.length,
  orbits: G.orbits.length, zones: G.zones.length, pulses: G.pulses.length, enemyProjectiles: G.enemyProjectiles.length,
  kettleSlow: G.kettleSlow, playerSlowT: G.playerSlowT, weaponCdPenalty: G.weaponCdPenalty,
  bystanders: G.bystanders.length,
  allies: G.allies.filter(a => !a.dead).length,
  flares: G.flares.length,
  militiaConverted: G.militiaConverted,
  soundRadius: G.soundRadius,
  soundCdMul: G.soundCdMul,
  chests: G.chests.length,
  passives: Object.assign({}, G.passiveStacks),
  evolved: Object.keys(G.evolvedFrom),
  stageClock: Math.round(G.stageClock * 10) / 10,
  bossList: bossList().map(e => ({ name: e.def.name, hp: Math.round(e.hp), amp: e.ampRef && !e.ampRef.dead ? Math.round(e.ampRef.hp) : 0 })),
  bossKills: G.bossKills,
  audioCtx: AudioSys.ctx ? AudioSys.ctx.state : "none",
  muted: AudioSys.muted,
  musicRunning: !!AudioSys._running,
});
})();