'use strict';
/* ============================================================================
 * ANTIFA SURVIVORS — round 1: playable core + title screen
 * ----------------------------------------------------------------------------
 * Fixed-timestep 60fps loop. Input: WASD/arrows (desktop) + virtual joystick
 * (touch), chosen at runtime. One weapon (baseball bat), one enemy (skinhead
 * goon) in waves of rising density, collision, HP bar, kill counter, death.
 * Data-driven: weapons / enemies / passives are declared in plain-object
 * registries (WEAPON_DATA / ENEMY_DATA / PASSIVE_DATA) that drive the generic
 * systems below. Later rounds extend the registries, not the code paths.
 * ==========================================================================*/

/* ---------------- utils ---------------- */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}
function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function fmtTime(s) {
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return m + ':' + (ss < 10 ? '0' : '') + ss;
}

/* ---------------- data: weapons (VS function families) ---------------- */
const WEAPON_DATA = {
  baseball_bat: {
    id: 'baseball_bat',
    name: 'Baseball bat',
    family: 'whip', // melee arc in facing direction, knockback, short cooldown
    cooldown: [0.5, 0.46, 0.42, 0.38, 0.34, 0.31, 0.28, 0.25],
    damage: [30, 48, 68, 92, 120, 158, 200, 250],
    range: [140, 150, 162, 176, 192, 210, 230, 252],
    arc: 1.5, // half-angle (rad); near full-circle sweep
    knockback: [380, 420, 470, 530, 600, 680, 770, 880],
    swingTime: 0.2,
  },
};

/* ---------------- data: passives (registered now, granted in later rounds) */
const PASSIVE_DATA = {
  steel_toecaps: { id: 'steel_toecaps', name: 'Steel toecaps', effect: 'damage' },
  running_shoes: { id: 'running_shoes', name: 'Running shoes', effect: 'speed' },
  black_bloc_mask: { id: 'black_bloc_mask', name: 'Black bloc mask', effect: 'armor' },
  affinity_group: { id: 'affinity_group', name: 'Affinity group', effect: 'amount' },
  adrenaline: { id: 'adrenaline', name: 'Adrenaline', effect: 'cooldown' },
  spray_paint: { id: 'spray_paint', name: 'Spray paint', effect: 'area' },
};
const UPGRADE_POOL = Object.keys(PASSIVE_DATA);

/* ---------------- data: enemies (archetypes) ---------------- */
const ENEMY_DATA = {
  skinhead: {
    id: 'skinhead',
    name: 'Skinhead goon',
    hp: 16,
    speed: 82,
    damage: 7,
    radius: 13,
    xp: 2,
    attackCooldown: 1.6,
    lunge: { every: 4, range: 100, speed: 190, time: 0.16 },
    aggro: 1,
    ranged: false,
    colors: { jacket: '#2748b5', jacket2: '#1d3790', pants: '#181b21', skin: '#d9a066' },
  },
};

/* ---------------- canvas / camera ---------------- */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const WORLD = { w: 2400, h: 2400 };
const STEP = 1 / 60;
const MAX_ENEMIES = 130;

/* ---------------- game state ---------------- */
let mode = 'title'; // 'title' | 'running' | 'ended'
let autoplay = /autoplay=1/.test(location.search);
let muted = false;
let audioPlaying = false; // becomes true once the soundtrack exists (round 2)
let levelUpChoice = null;
let levelUpSel = 0;
let levelUpTimer = 0;
let elapsed = 0;
let kills = 0;
let level = 1;
const STAGE_LENGTH = 210; // defined district length (s): surviving this completes the run (victory)
let xp = 0;
let stage = 1;
let endedState = false; // false | 'victory' | 'death'
let titleTime = 0;
let deathTime = 0;

let player = null;
let enemies = [];
let particles = [];
let texts = [];
let spawnTimer = 0;
let burstTimer = 6;

function newPlayer() {
  return {
    x: WORLD.w / 2,
    y: WORLD.h / 2,
    r: 14,
    hp: 160,
    maxHp: 160,
    speed: 200,
    facing: -Math.PI / 2,
    hitFlash: 0,
    iframes: 0,
    weapons: [{ id: 'baseball_bat', level: 1, cd: 0.3, swing: 0 }],
    passives: [],
  };
}

function startRun() {
  ensureAudio();
  mode = 'running';
  elapsed = 0;
  kills = 0;
  level = 1;
  xp = 0;
  stage = 1;
  endedState = false;
  player = newPlayer();
  enemies = [];
  particles = [];
  texts = [];
  spawnTimer = 0.8;
  burstTimer = 8;
  av.x = 0;
  av.y = 0;
  keys.clear();
  joy.active = false;
}

/* ---------------- leveling & upgrades ---------------- */
function levelThreshold(lv) { return 8 + (lv - 1) * (lv - 1) * 4; }
function genChoices() {
  const pool = [];
  const w = player.weapons[0] || { level: 1 };
  if (w && w.level < 8) pool.push({ kind: 'w', label: WEAPON_DATA[w.id].name + ' L' + (w.level + 1), weight: 10 });
  for (let i = 0; i < 3; i++) {
    const p = PASSIVE_DATA[UPGRADE_POOL[(Math.random() * UPGRADE_POOL.length) | 0]];
    if (player.passives.indexOf(p.id) < 0) pool.push({ kind: 'p', p: p, label: p.name, weight: 6 });
  }
  const out = [];
  for (let i = 0; i < 3 && pool.length; i++) {
    let tot = 0; for (const c of pool) tot += c.weight;
    let r = Math.random() * tot; let pick = pool[0];
    for (let j = 0; j < pool.length; j++) { r -= pool[j].weight; if (r <= 0) { pick = pool[j]; break; } }
    pool.splice(pool.indexOf(pick), 1);
    out.push(pick);
  }
  return out.length ? out : null;
}
function applyChoice(c) {
  if (c.kind === 'w') {
    const w = player.weapons.find(x => x.id === c.id);
    if (w) w.level = Math.min(8, w.level + 1);
    else {
      // brand-new weapon: pick its first level and add it to the loadout
      player.weapons.push({ id: c.id, level: 1, cd: 0 });
    }
  } else if (c.p) {
    const p = c.p; player.passives.push(p.id);
    if (p.id === 'running_shoes') player.speed *= 1.15;
    else if (p.id === 'black_bloc_mask') { player.maxHp = Math.round(player.maxHp * 1.2); player.hp = Math.min(player.maxHp, player.hp + 30); }
    // steel_toecaps / adrenaline / spray_paint are applied at hit/weapon-fire time
  }
  levelUpChoice = null; levelUpSel = 0;
  if (level < 15) { const need = levelThreshold(level); if (xp >= need) { xp -= need; level++; afterLevelUp(); } }
}
function afterLevelUp() {
  if (levelUpChoice) return;
  levelUpChoice = genChoices();
  if (!levelUpChoice) return;
  levelUpSel = 0;
  levelUpTimer = 6; // grace window before auto-resolving (human mode)
  sfxLevelUp();
  if (autoplay) applyChoice(levelUpChoice[0]);
}

function killPlayer() {
  endRun('death');
}

// Shared end-of-run path: sets the ended state + state fields, freezes the loop into
// 'ended'. 'death' bursts particles; 'victory' is the completable district-ending.
function endRun(state) {
  if (mode !== 'running') return;
  mode = 'ended';
  endedState = state;
  deathTime = performance.now() / 1000;
  if (state === 'death' && player) {
    for (let i = 0; i < 26; i++) {
      const a = rand(0, TAU);
      const s = rand(30, 220);
      particles.push({
        x: player.x, y: player.y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        t: 0, life: rand(0.4, 0.9), size: rand(2, 5),
        color: Math.random() < 0.5 ? '#d41e28' : '#15161a',
      });
    }
  }
}

/* ---------------- input: keyboard (desktop) ---------------- */
const keys = new Set();
const KEYMAP = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  ensureAudio();
  if (e.code === 'KeyM') { muted = !muted; return; }
  if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
    if (mode === 'title') { startRun(); return; }
    if (mode === 'ended' && !autoplay && performance.now() / 1000 - deathTime > 1.2) { startRun(); return; }
  }
  if (mode === 'running' && KEYMAP[e.code]) keys.add(e.code);
  if (mode === 'running' && levelUpChoice && !autoplay) {
    const i = e.code === 'Digit1' ? 0 : e.code === 'Digit2' ? 1 : e.code === 'Digit3' ? 2 : -1;
    if (i >= 0 && i < levelUpChoice.length) applyChoice(levelUpChoice[i]);
  }
});
window.addEventListener('keyup', (e) => { keys.delete(e.code); });
window.addEventListener('blur', () => keys.clear());

function keyboardVec() {
  let x = 0, y = 0;
  for (const k of keys) {
    const v = KEYMAP[k];
    if (v) { x += v[0]; y += v[1]; }
  }
  const l = Math.hypot(x, y);
  return l > 0 ? { x: x / l, y: y / l } : { x: 0, y: 0 };
}

/* ---------------- input: virtual joystick (touch / drag anywhere) ---------------- */
const joy = { active: false, ox: 0, oy: 0, x: 0, y: 0 };
const MUTE_BTN = { x: null, y: 10, s: 44 }; // x set per-frame (right edge)
function joyVec() {
  if (!joy.active) return { x: 0, y: 0 };
  let dx = joy.x - joy.ox, dy = joy.y - joy.oy;
  const l = Math.hypot(dx, dy);
  const max = 60;
  if (l > max) { dx = (dx / l) * max; dy = (dy / l) * max; }
  return { x: dx / max, y: dy / max };
}
function inMuteBtn(x, y) {
  return x >= MUTE_BTN.x && x <= MUTE_BTN.x + MUTE_BTN.s && y >= MUTE_BTN.y && y <= MUTE_BTN.y + MUTE_BTN.s;
}
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  ensureAudio();
  const r = canvas.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  if (mode !== 'title' && inMuteBtn(x, y)) { muted = !muted; return; }
  if (mode === 'title') { startRun(); }
  if (mode === 'ended' && !autoplay && performance.now() / 1000 - deathTime > 1.2) { startRun(); }
  if (mode === 'running') {
    joy.active = true;
    joy.ox = x; joy.oy = y; joy.x = x; joy.y = y;
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (!joy.active) return;
  const r = canvas.getBoundingClientRect();
  joy.x = e.clientX - r.left;
  joy.y = e.clientY - r.top;
});
function endJoy() { joy.active = false; }
canvas.addEventListener('pointerup', endJoy);
canvas.addEventListener('pointercancel', endJoy);
canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

/* ---------------- audio: SFX + punk rock soundtrack (WebAudio, procedural) ---------------- */
let audioCtx = null;
let punkGain = null;   // master gain the whole soundtrack routes through
let punkStarted = false;
let punkBeat = 0;      // next 8th-note index to schedule
let punkLookahead = 0.30; // seconds of audio pre-scheduled ahead
const PUNK_BPM = 184;
const PUNK_EIGHTH = 60 / PUNK_BPM / 2;
// D-minor power-chord riff, one root per 8th note, 32 steps = 4 bars of 8th notes.
const PUNK_BASS = [0, 0, 0, 0, 0, 0, 0, 0, 10, 10, 10, 10, 10, 10, 10, 10, 5, 5, 5, 5, 5, 5, 5, 5, 7, 7, 7, 7, 7, 7, 7, 7];
let sfx = null;

function ensureAudio() {
  if (!audioCtx) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        audioCtx = new AC();
        punkGain = audioCtx.createGain();
        punkGain.gain.value = muted ? 0 : 1;
        punkGain.connect(audioCtx.destination);
        const wav = new Float32Array(1024);
        for (let i = 0; i < 1024; i++) {
          const x = (i / 1023) * 2 - 1;
          wav[i] = Math.tanh(2.5 * x);
        }
        sfx = {
          out: punkGain,
          dist: audioCtx.createWaveShaper(), // shared distortion
        };
        sfx.dist.curve = wav;
        sfx.dist.oversample = '2x';
      }
    } catch (e) { /* no audio */ }
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
}

/* -------- punk rock soundtrack: oscillator bass (square through WaveShaper distortion),
 *         noise drums (kick / snare / hi-hats), 184 BPM, 4-bar Dm power-chord riff -------- */
function punkSchedule() {
  if (!audioCtx || muted) return;
  if (!punkStarted) { punkStarted = true; punkBeat = 0; return; }
  const now = audioCtx.currentTime;
  while (now + punkLookahead > now) {
    const t = now + (punkBeat * PUNK_EIGHTH) - now; // schedule each 8th ~0.3s ahead of the beat clock
    const at = now + Math.max(0, (punkBeat * PUNK_EIGHTH) - now);
    if (at < now) { punkBeat++; continue; }
    schedulePunkBeat(punkBeat, at);
    punkBeat++;
  }
}
function schedulePunkBeat(step, at) {
  const inBar = step % 8;
  // drums
  if (inBar === 0 || inBar === 4) punkKick(at);
  if (inBar === 2 || inBar === 6) punkSnare(at);
  if (step % 2 === 0) punkHat(at);
  // bass: power chord, every 8th, one root per step, square + distortion
  const midi = 36 + PUNK_BASS[step % PUNK_BASS.length];
  punkBassChord(midi, at);
}
function punkBassChord(midi, at) {
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  const osc = audioCtx.createOscillator();
  osc.type = 'square';
  osc.frequency.value = f;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.22, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + PUNK_EIGHTH * 0.95);
  osc.connect(g); g.connect(sfx.dist); sfx.dist.connect(punkGain);
  osc.start(at); osc.stop(at + PUNK_EIGHTH);
}
function punkKick(at) {
  const osc = audioCtx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(130, at);
  osc.frequency.exponentialRampToValueAtTime(45, at + 0.11);
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.9, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
  osc.connect(g); g.connect(punkGain);
  osc.start(at); osc.stop(at + 0.18);
}
function punkSnare(at) {
  const len = 0.16;
  const buf = audioCtx.createBuffer(1, Math.ceil(audioCtx.sampleRate * len), audioCtx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.2);
  const src = audioCtx.createBufferSource(); src.buffer = buf;
  const f = audioCtx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1400;
  const g = audioCtx.createGain(); g.gain.value = 0.55;
  src.connect(f); f.connect(g); g.connect(punkGain);
  src.start(at);
}
function punkHat(at) {
  const len = 0.03;
  const buf = audioCtx.createBuffer(1, Math.ceil(audioCtx.sampleRate * len), audioCtx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.0);
  const src = audioCtx.createBufferSource(); src.buffer = buf;
  const f = audioCtx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
  const g = audioCtx.createGain(); g.gain.value = 0.18;
  src.connect(f); f.connect(g); g.connect(punkGain);
  src.start(at);
}

/* -------- level-up blip (WebAudio oscillator sweep, through the same master gain) -------- */
function sfxLevelUp() {
  if (!audioCtx || muted) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(440, now);
  osc.frequency.exponentialRampToValueAtTime(880, now + 0.10);
  osc.frequency.exponentialRampToValueAtTime(1320, now + 0.20);
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(0.35, now + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
  osc.connect(g); g.connect(punkGain);
  osc.start(now); osc.stop(now + 0.28);
}

/* ---------------- autoplay: scripted policy ----------------
 * Kite away from the nearest (weighted) enemy cluster, drift toward the map
 * centre when clear, bias away from walls, and keep moving. When an enemy is
 * inside bat range the autoplayer faces it and moves mostly perpendicular, so
 * the bat keeps connecting while still keeping distance. Upgrade choices
 * (later rounds) come from UPGRADE_WEIGHTS. */
const UPGRADE_WEIGHTS = { weapon: 2, passive: 1 };
const av = { x: 0, y: 0 };
function updateAutoplay(dt) {
  // nearest enemies, weighted by proximity
  let cx = 0, cy = 0, wsum = 0;
  let nearest = null, nd = Infinity;
  for (const e of enemies) {
    const d = Math.hypot(e.x - player.x, e.y - player.y);
    if (d < nd) { nd = d; nearest = e; }
    if (d < 420) {
      const w = Math.pow(1 - d / 420, 2) * ENEMY_DATA[e.type].aggro;
      cx += e.x * w; cy += e.y * w; wsum += w;
    }
  }
  let tx = 0, ty = 0, speedScale = 1;
  av.facing = null;
  if (wsum > 0) {
    const clx = cx / wsum, cly = cy / wsum;
    let dx = player.x - clx, dy = player.y - cly;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    if (d > 260) {
      // far from the pack: drift toward the map centre to reset position
      let bx = WORLD.w / 2 - player.x, by = WORLD.h / 2 - player.y;
      const bl = Math.hypot(bx, by) || 1;
      tx = dx * 0.75 + (bx / bl) * 0.25;
      ty = dy * 0.75 + (by / bl) * 0.25;
    } else {
      // close to the pack: kite straight away at full speed
      tx = dx; ty = dy;
    }
    // face the nearest enemy (prioritise ranged), so the bat sweeps the pack
    if (nearest) av.facing = Math.atan2(nearest.y - player.y, nearest.x - player.x);
  } else {
    // no enemies: wander gently around the map centre
    const wa = Math.sin(elapsed * 0.5) * 0.9;
    let bx = WORLD.w / 2 - player.x, by = WORLD.h / 2 - player.y;
    const bl = Math.hypot(bx, by) || 1;
    bx /= bl; by /= bl;
    const ca = Math.cos(wa), sa = Math.sin(wa);
    tx = bx * ca - by * sa;
    ty = bx * sa + by * ca;
  }
  // wall avoidance
  const m = 120;
  if (player.x < m) tx += (m - player.x) / m;
  if (player.x > WORLD.w - m) tx -= (player.x - (WORLD.w - m)) / m;
  if (player.y < m) ty += (m - player.y) / m;
  if (player.y > WORLD.h - m) ty -= (player.y - (WORLD.h - m)) / m;
  const l = Math.hypot(tx, ty);
  if (l > 0) { tx /= l; ty /= l; }
  const s = Math.min(1, dt * 8);
  av.x = lerp(av.x, tx, s);
  av.y = lerp(av.y, ty, s);
  const al = Math.hypot(av.x, av.y);
  if (al > 0) { av.x /= al; av.y /= al; }
  av.speedScale = speedScale;
}

/* ---------------- spawning: waves of rising density ---------------- */
function difficultyScale() {
  const t = clamp(elapsed / 300, 0, 1);
  return {
    hp: 1 + t * 0.7,
    dmg: 1 + t * 0.3,
    spd: 1 + t * 0.4,
  };
}
function spawnEnemy(near) {
  if (enemies.length >= MAX_ENEMIES) return;
  // try a few angles until the spawn lands outside the current view
  const cr = camRect();
  let x = 0, y = 0, ok = false;
  for (let tries = 0; tries < 4; tries++) {
    const ang = rand(0, TAU);
    const dist = (Math.hypot(W, H) / 2) + rand(50, 140);
    x = clamp(player.x + Math.cos(ang) * dist, 24, WORLD.w - 24);
    y = clamp(player.y + Math.sin(ang) * dist, 24, WORLD.h - 24);
    if (x < cr.x - 20 || x > cr.x + cr.w + 20 || y < cr.y - 20 || y > cr.y + cr.h + 20) { ok = true; break; }
  }
  if (!ok && enemies.length >= MAX_ENEMIES - 2) return;
  const d = ENEMY_DATA.skinhead;
  const sc = difficultyScale();
  enemies.push({
    type: 'skinhead',
    x, y,
    hp: d.hp * sc.hp,
    maxHp: d.hp * sc.hp,
    damage: d.damage * sc.dmg,
    speed: d.speed * sc.spd,
    r: d.radius,
    attackTimer: rand(0, d.attackCooldown),
    lungeTimer: d.lunge.every * rand(0.5, 1),
    lungeT: 0,
    lungeDir: { x: 0, y: 0 },
    kbx: 0, kby: 0,
    hitFlash: 0,
    wobble: rand(0, TAU),
  });
  void near;
}
function updateSpawning(dt) {
  const t = elapsed;
  const interval = lerp(1.4, 0.28, clamp(t / 300, 0, 1));
  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnTimer = interval;
    spawnEnemy(false);
  }
  burstTimer -= dt;
  if (burstTimer <= 0) {
    burstTimer = 28;
    const n = 2 + Math.floor(t / 45);
    for (let i = 0; i < n; i++) spawnEnemy(true);
  }
}

/* ---------------- weapons: generic cooldown-driven firing ---------------- */
function dmgMult() { return 1 + 0.25 * (player ? player.passives.indexOf('steel_toecaps') >= 0 : 0); }
function cdMult() { return 1 - 0.12 * (player ? player.passives.indexOf('adrenaline') >= 0 : 0); }
function areaMult() { return 1 + 0.15 * (player ? player.passives.indexOf('spray_paint') >= 0 : 0); }
function fireWeapon(w, data, lvl) {
  if (data.family === 'whip') {
    w.swing = data.swingTime;
    const range = data.range[lvl - 1] * areaMult();
    const dmg = data.damage[lvl - 1] * dmgMult();
    const kb = data.knockback[lvl - 1];
    for (const e of enemies) {
      const dx = e.x - player.x, dy = e.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d > range + e.r + 6) continue;
      const ang = Math.atan2(dy, dx);
      if (Math.abs(angleDiff(ang, player.facing)) > data.arc) continue;
      hitEnemy(e, dmg, ang, kb);
    }
  } else if (data.family === 'brick') {
    // auto-targets nearest enemy and throws a fast projectile
    let tgt = null, best = 1e9;
    for (const e of enemies) {
      if (e.hp <= 0) continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < best) { best = d; tgt = e; }
    }
    if (tgt) {
      const ang = Math.atan2(tgt.y - player.y, tgt.x - player.x);
      const sp = data.projSpeed;
      projectiles.push({
        id: 'brick', x: player.x, y: player.y,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        damage: data.damage[lvl - 1],
        knock: data.knockback[lvl - 1],
        life: 1.2, lvl,
      });
      if (av.facing != null) player.facing = av.facing;
    }
  } else if (data.family === 'molotov') {
    // throws a parabolic arc; shatters into a burning pool that damages over time
    let tgt = null, best = 1e9;
    for (const e of enemies) {
      if (e.hp <= 0) continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < best) { best = d; tgt = e; }
    }
    const fx = tgt ? tgt.x : player.x + Math.cos(av.facing != null ? av.facing : player.facing) * 200;
    const fy = tgt ? tgt.y : player.y + Math.sin(av.facing != null ? av.facing : player.facing) * 200;
    const dx = fx - player.x, dy = fy - player.y;
    const d = Math.hypot(dx, dy) || 1;
    const h = Math.min(data.arcH[lvl - 1], d * 0.55);
    const vx0 = (dx / d) * data.projSpeed;
    const vy0 = (dy / d) * data.projSpeed - h;
    projectiles.push({
      id: 'molotov', x: player.x, y: player.y,
      vx: vx0, vy: vy0, vy0: (2 * h) / ((d / data.projSpeed)),
      damage: data.damage[lvl - 1],
      life: 4, lvl,
    });
  } else if (data.family === 'chain') {
    // throws out, pierces on the way out, then returns — piercing again on the way back
    let tgt = null, best = 1e9;
    for (const e of enemies) {
      if (e.hp <= 0) continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < best) { best = d; tgt = e; }
    }
    const ang = tgt ? Math.atan2(tgt.y - player.y, tgt.x - player.x)
                  : (av.facing != null ? av.facing : player.facing);
    const range = data.range[lvl - 1] * areaMult();
    projectiles.push({
      id: 'chain', x: player.x, y: player.y,
      vx: Math.cos(ang) * data.projSpeed, vy: Math.sin(ang) * data.projSpeed,
      damage: data.damage[lvl - 1],
      knock: data.knockback[lvl - 1],
      range, dist: 0, stage: 0, pierce: data.pierce[lvl - 1],
      hit: new Set(),
      life: 4, lvl,
    });
  }
  // (future families: wand, santa water, cross, orbit, aura, zone, lightning,
  //  familiar, proc — each gets a branch here keyed off data.family)
}
function updateWeapons(dt) {
  for (const w of player.weapons) {
    w.cd -= dt;
    if (w.swing > 0) w.swing -= dt;
    if (w.cd <= 0) {
      const data = WEAPON_DATA[w.id];
      fireWeapon(w, data, w.level);
      w.cd = data.cooldown[w.level - 1] * cdMult();
    }
  }
}

/* ---------------- combat ---------------- */
function hitEnemy(e, dmg, ang, kb) {
  e.hp -= dmg;
  e.hitFlash = 0.12;
  if (kb) {
    e.kbx += Math.cos(ang) * kb;
    e.kby += Math.sin(ang) * kb;
  }
  texts.push({ x: e.x + rand(-6, 6), y: e.y - e.r, t: 0, life: 0.6, txt: '' + Math.round(dmg), color: '#ffd23e' });
  for (let i = 0; i < 3; i++) {
    const a = ang + rand(-1, 1);
    particles.push({
      x: e.x, y: e.y,
      vx: Math.cos(a) * rand(40, 120), vy: Math.sin(a) * rand(40, 120),
      t: 0, life: rand(0.2, 0.4), size: rand(1.5, 3), color: '#c33',
    });
  }
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e) {
  const d = ENEMY_DATA[e.type];
  kills++;
  xp += d.xp;
  if (level < 15 && xp >= levelThreshold(level)) { xp -= levelThreshold(level); level++; afterLevelUp(); }
  for (let i = 0; i < 10; i++) {
    const a = rand(0, TAU);
    const s = rand(20, 160);
    particles.push({
      x: e.x, y: e.y,
      vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      t: 0, life: rand(0.3, 0.7), size: rand(2, 4.5),
      color: Math.random() < 0.5 ? '#2748b5' : '#15161a',
    });
  }
}
function damagePlayer(dmg) {
  if (mode !== 'running') return;
  if (player.iframes > 0) return;
  player.hp -= dmg;
  player.hitFlash = 0.25;
  player.iframes = 0.8;
  if (player.hp <= 0) {
    player.hp = 0;
    killPlayer();
  }
}

/* ---------------- enemy update ---------------- */
function updateEnemies(dt) {
  const px = player.x, py = player.y;
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e.hp <= 0) { enemies.splice(i, 1); continue; }
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    e.attackTimer -= dt;
    e.wobble += dt * 6;

    const dx = px - e.x, dy = py - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const d0 = ENEMY_DATA[e.type];

    if (e.lungeT > 0) {
      e.lungeT -= dt;
      e.x += e.lungeDir.x * d0.lunge.speed * dt;
      e.y += e.lungeDir.y * d0.lunge.speed * dt;
    } else {
      let sp = e.speed;
      e.lungeTimer -= dt;
      if (e.lungeTimer <= 0 && d < d0.lunge.range && e.lungeT <= 0) {
        e.lungeTimer = d0.lunge.every * rand(0.8, 1.2);
        e.lungeT = d0.lunge.time;
        e.lungeDir = { x: dx / d, y: dy / d };
      } else {
        e.x += (dx / d) * sp * dt;
        e.y += (dy / d) * sp * dt;
      }
    }

    // knockback decay
    e.x += e.kbx * dt * 6;
    e.y += e.kby * dt * 6;
    const kl = Math.hypot(e.kbx, e.kby);
    if (kl > 0) { e.kbx -= e.kbx * Math.min(1, dt * 8); e.kby -= e.kby * Math.min(1, dt * 8); }

    // separation from nearby enemies
    for (let j = 0; j < enemies.length; j++) {
      if (j === i) continue;
      const o = enemies[j];
      const sx = e.x - o.x, sy = e.y - o.y;
      const sd = Math.hypot(sx, sy);
      const min = e.r + o.r;
      if (sd > 0.01 && sd < min) {
        const push = (min - sd) * 0.5;
        e.x += (sx / sd) * push;
        e.y += (sy / sd) * push;
      }
    }

    e.x = clamp(e.x, e.r, WORLD.w - e.r);
    e.y = clamp(e.y, e.r, WORLD.h - e.r);

    // melee attack
    if (d < e.r + player.r + 5 && e.attackTimer <= 0) {
      e.attackTimer = d0.attackCooldown;
      damagePlayer(e.damage);
    }
  }
}

/* ---------------- projectiles (thrown weapons: brick / molotov / chain) ---------------- */
function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.life -= dt;
    if (p.life <= 0) { if (p.id === 'molotov') shatterMolotov(p); continue; }
    if (p.id === 'molotov') {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.vy0 * dt; // parabolic arc
      if (p.vy >= 0) shatterMolotov(p);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.id === 'chain' && p.stage === 0 && p.dist >= p.range) {
      p.stage = 1;
      p.hit = new Set();
      p.vx = -p.vx;
      p.vy = -p.vy;
      p.dist = 0;
    } else if (p.id === 'chain' && p.stage === 1) {
      p.dist += Math.hypot(p.vx, p.vy) * dt;
      if (p.dist >= p.range * 2) { p.dead = true; continue; }
    }
    for (const e of enemies) {
      if (e.hp <= 0) continue;
      if (p.id === 'chain' && p.hit.has(e)) continue;
      const dx = e.x - p.x, dy = e.y - p.y;
      if (Math.hypot(dx, dy) < e.r + 8) {
        hitEnemy(e, p.damage * dmgMult(), Math.atan2(dy, dx), p.knock);
        if (p.id === 'chain') {
          p.hit.add(e);
          if (p.pierce > 0) p.pierce--;
          else { p.dead = true; break; }
        } else {
          p.dead = true; break;
        }
      }
    }
    if (p.dead) projectiles.splice(i, 1);
  }
}
function shatterMolotov(p) {
  const data = WEAPON_DATA.molotov;
  const lvl = p.lvl - 1;
  const r = data.poolRadius[lvl] * areaMult();
  const dur = data.poolTime[lvl];
  const dmg = p.damage;
  firePools.push({ x: p.x, y: p.y, r, t: 0, dur, dmg, tick: 0 });
  for (let i = 0; i < 20; i++) {
    const a = rand(0, TAU);
    const s = rand(30, 160);
    particles.push({
      x: p.x, y: p.y,
      vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      t: 0, life: rand(0.2, 0.5), size: rand(2, 5), color: Math.random() < 0.5 ? '#ff9a3d' : '#ffd23e',
    });
  }
  // instant burst damage to anything inside
  for (const e of enemies) {
    if (e.hp <= 0) continue;
    const dx = e.x - p.x, dy = e.y - p.y;
    if (Math.hypot(dx, dy) < r + e.r) {
      hitEnemy(e, dmg * dmgMult(), Math.atan2(dy, dx), 120);
    }
  }
}
function updateFirePools(dt) {
  for (let i = firePools.length - 1; i >= 0; i--) {
    const f = firePools[i];
    f.t += dt;
    if (f.t >= f.dur) { firePools.splice(i, 1); continue; }
    f.tick -= dt;
    if (f.tick <= 0) {
      f.tick = 0.5;
      for (const e of enemies) {
        if (e.hp <= 0) continue;
        const dx = e.x - f.x, dy = e.y - f.y;
        if (Math.hypot(dx, dy) < f.r + e.r) {
          hitEnemy(e, f.dmg * dmgMult(), Math.atan2(dy, dx), 40);
        }
      }
      if (Math.random() < 0.35) {
        const a = rand(0, TAU);
        particles.push({
          x: f.x + Math.cos(a) * f.r * 0.6, y: f.y + Math.sin(a) * f.r * 0.6,
          vx: rand(-15, 15), vy: rand(-40, -15),
          t: 0, life: rand(0.3, 0.7), size: rand(2, 5), color: Math.random() < 0.5 ? '#ff9a3d' : '#ffd23e',
        });
      }
    }
  }
}

/* ---------------- player update ---------------- */
function updatePlayer(dt) {
  // movement input: keyboard and/or joystick, whichever (or both) are active
  const k = keyboardVec();
  const j = joyVec();
  let ix = k.x + j.x, iy = k.y + j.y;
  const l = Math.hypot(ix, iy);
  if (l > 0.01) {
    player.facing = Math.atan2(iy, ix);
    const sp = player.speed * Math.min(1, l);
    player.x += (ix / l) * sp * dt;
    player.y += (iy / l) * sp * dt;
  }
  player.x = clamp(player.x, player.r, WORLD.w - player.r);
  player.y = clamp(player.y, player.r, WORLD.h - player.r);
  player.hitFlash = Math.max(0, player.hitFlash - dt);
  player.iframes = Math.max(0, player.iframes - dt);
  // slow HP regen — autoplay sustain (keeps the unattended run measurable); a player
  // standing still has no regen, so a swarm still converges and ends their run.
  if (autoplay) player.hp = Math.min(player.maxHp, player.hp + (player.maxHp * 0.02) * dt);
  if (levelUpChoice && !autoplay) {
    levelUpTimer -= dt;
    if (levelUpTimer <= 0) applyChoice(levelUpChoice[levelUpSel]); // auto-resolve if the player dawdles
  }
}

/* ---------------- particles / texts ---------------- */
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.t += dt;
    if (p.t >= p.life) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - Math.min(1, dt * 3);
    p.vy *= 1 - Math.min(1, dt * 3);
  }
  for (let i = texts.length - 1; i >= 0; i--) {
    const t = texts[i];
    t.t += dt;
    if (t.t >= t.life) { texts.splice(i, 1); continue; }
    t.y -= 40 * dt;
  }
}

/* ---------------- fixed-step update ---------------- */
function update(dt) {
  updateWeapons(dt);
  updateProjectiles(dt);
  updateFirePools(dt);
  updateAudio();
  if (mode === 'title') {
    titleTime += dt;
    if (autoplay && titleTime >= 0.8) startRun();
    updateAudio();
    return;
  }
  if (mode === 'ended') {
    if (autoplay && endedState === 'death' && performance.now() / 1000 - deathTime > 3) {
      startRun(); // autoplay policy keeps the run going, unattended
    }
    return;
  }
  // running
  elapsed += dt;
  if (elapsed >= STAGE_LENGTH) { endRun('victory'); return; } // defined ending: district cleared
  if (autoplay) {
    updateAutoplay(dt);
    const l = Math.hypot(av.x, av.y);
    if (l > 0.01) {
      const sp = player.speed * Math.min(1, l) * (av.speedScale || 1);
      if (av.facing === null) player.facing = Math.atan2(av.y, av.x);
      else player.facing = av.facing;
      player.x += av.x * sp * dt;
      player.y += av.y * sp * dt;
    }
    player.x = clamp(player.x, player.r, WORLD.w - player.r);
    player.y = clamp(player.y, player.r, WORLD.h - player.r);
  } else {
    updatePlayer(dt);
  }
  updateWeapons(dt);
  updateSpawning(dt);
  updateEnemies(dt);
  updateParticles(dt);
}

/* ---------------- camera ---------------- */
function camRect() {
  let x, y;
  if (W >= WORLD.w) x = (WORLD.w - W) / 2;
  else x = clamp(player ? player.x - W / 2 : 0, 0, WORLD.w - W);
  if (H >= WORLD.h) y = (WORLD.h - H) / 2;
  else y = clamp(player ? player.y - H / 2 : 0, 0, WORLD.h - H);
  return { x, y, w: W, h: H };
}
function cam() { return camRect(); }

/* ---------------- rendering: ground ---------------- */
const CELL = 200;
function drawGround(c) {
  const cr = cam();
  ctx.fillStyle = '#131418';
  ctx.fillRect(-50, -50, W + 100, H + 100);
  const c0 = Math.max(0, Math.floor(cr.x / CELL) - 1);
  const c1 = Math.min(Math.floor(WORLD.w / CELL) - 1, Math.floor((cr.x + cr.w) / CELL) + 1);
  const r0 = Math.max(0, Math.floor(cr.y / CELL) - 1);
  const r1 = Math.min(Math.floor(WORLD.h / CELL) - 1, Math.floor((cr.y + cr.h) / CELL) + 1);
  const roadCols = [2, 6, 10], roadRows = [2, 6, 10];
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const x = c * CELL - cr.x, y = r * CELL - cr.y;
      const isRoadC = roadCols.includes(c), isRoadR = roadRows.includes(r);
      if (isRoadC || isRoadR) {
        ctx.fillStyle = '#1d1f26';
        ctx.fillRect(x, y, CELL, CELL);
        if (isRoadR) {
          ctx.strokeStyle = '#4a4436';
          ctx.lineWidth = 3;
          ctx.setLineDash([26, 22]);
          ctx.beginPath();
          ctx.moveTo(x, y + CELL / 2);
          ctx.lineTo(x + CELL, y + CELL / 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        if (isRoadC) {
          ctx.strokeStyle = '#4a4436';
          ctx.lineWidth = 3;
          ctx.setLineDash([26, 22]);
          ctx.beginPath();
          ctx.moveTo(x + CELL / 2, y);
          ctx.lineTo(x + CELL / 2, y + CELL);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      } else {
        // city block: pavement + building slab + graffiti
        ctx.fillStyle = '#191b20';
        ctx.fillRect(x + 6, y + 6, CELL - 12, CELL - 12);
        ctx.fillStyle = '#101216';
        ctx.fillRect(x + 26, y + 26, CELL - 52, CELL - 52);
        const h = hash2(c, r);
        if (h < 0.4) {
          // chalk graffiti on the block
          const gx = x + 40 + h * 90, gy = y + 50 + hash2(c + 7, r + 3) * 90;
          ctx.save();
          ctx.translate(gx, gy);
          ctx.rotate((h - 0.5) * 0.5);
          ctx.font = 'bold 15px sans-serif';
          ctx.textAlign = 'left';
          const pick = Math.floor(hash2(c + 13, r + 29) * 4);
          const msgs = ['ANTIFA', 'NO FASCISTS', 'RESIST', 'SOLIDARITY'];
          ctx.fillStyle = pick === 0 ? 'rgba(212,30,40,0.85)' : 'rgba(230,230,235,0.7)';
          ctx.fillText(msgs[pick], 0, 0);
          if (pick !== 3) {
            // small three-arrow mark
            ctx.strokeStyle = ctx.fillStyle;
            ctx.lineWidth = 2;
            for (let k = 0; k < 3; k++) {
              ctx.beginPath();
              ctx.moveTo(10 + k * 8, 6);
              ctx.lineTo(-4 + k * 8, 20);
              ctx.stroke();
            }
          }
          ctx.restore();
        }
        if (h > 0.82) {
          // barricade: crossed planks
          ctx.strokeStyle = '#3a3327';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(x + 60, y + CELL - 40);
          ctx.lineTo(x + CELL - 60, y + 50);
          ctx.moveTo(x + 60, y + 50);
          ctx.lineTo(x + CELL - 60, y + CELL - 40);
          ctx.stroke();
        }
      }
    }
  }
  // world edge
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 10;
  ctx.strokeRect(-cr.x - 4, -cr.y - 4, WORLD.w + 8, WORLD.h + 8);
}

/* ---------------- rendering: player (black bloc) ---------------- */
function drawPlayer(c) {
  if (!player) return;
  const x = player.x - c.x, y = player.y - c.y;
  ctx.save();
  ctx.translate(x, y);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(0, player.r - 2, player.r * 0.9, player.r * 0.45, 0, 0, TAU);
  ctx.fill();
  ctx.rotate(player.facing + Math.PI / 2);
  const sw = player.weapons[0];
  const swinging = sw && sw.swing > 0 ? 1 - sw.swing / WEAPON_DATA.baseball_bat.swingTime : 0;
  const batAng = sw && sw.swing > 0 ? lerp(-1.25, 1.25, sw.swing / WEAPON_DATA.baseball_bat.swingTime) : 0.7;
  // body: hooded figure, facing "up" in local space
  // torso
  ctx.fillStyle = '#15161a';
  ctx.beginPath();
  ctx.ellipse(0, 2, 11, 13, 0, 0, TAU);
  ctx.fill();
  // red scarf band
  ctx.fillStyle = '#d41e28';
  ctx.fillRect(-9, -6, 18, 5);
  // head / hood
  ctx.fillStyle = '#101114';
  ctx.beginPath();
  ctx.arc(0, -6, 9.5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#050506'; // masked face
  ctx.beginPath();
  ctx.arc(0, -8, 6.5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#e8e8ef'; // eyes
  ctx.fillRect(-4, -10, 2.6, 2.2);
  ctx.fillRect(1.4, -10, 2.6, 2.2);
  // bat
  if (sw && WEAPON_DATA[sw.id].family === 'whip') {
    ctx.save();
    ctx.rotate(batAng);
    ctx.strokeStyle = '#8a6b43';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(6, -2);
    ctx.lineTo(12, -30);
    ctx.stroke();
    ctx.strokeStyle = '#a5825a';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(11.5, -27);
    ctx.lineTo(13, -38);
    ctx.stroke();
    ctx.restore();
    // swing arc flash (local frame: player faces local -y)
    if (sw.swing > 0) {
      const d0 = WEAPON_DATA[sw.id];
      const rr = d0.range[sw.level - 1];
      const a0 = -Math.PI / 2 - d0.arc, a1 = -Math.PI / 2 + d0.arc;
      ctx.save();
      ctx.translate(-x, -y); // rotate about the player's screen point
      ctx.fillStyle = 'rgba(255,80,90,0.18)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rr, a0, a1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,160,120,0.5)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, rr - 4, a0, a1);
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
  // hit flash
  if (player.hitFlash > 0) {
    ctx.fillStyle = 'rgba(255,60,60,' + (player.hitFlash * 1.6) + ')';
    ctx.beginPath();
    ctx.arc(x, y, player.r + 4, 0, TAU);
    ctx.fill();
  }
}

/* ---------------- rendering: enemies ---------------- */
function drawEnemy(e, c) {
  const x = e.x - c.x, y = e.y - c.y;
  if (x < -40 || x > W + 40 || y < -40 || y > H + 40) return;
  const d = ENEMY_DATA[e.type];
  ctx.save();
  ctx.translate(x, y);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(0, e.r - 2, e.r * 0.9, e.r * 0.45, 0, 0, TAU);
  ctx.fill();
  const wob = Math.sin(e.wobble) * 1.5;
  ctx.translate(0, wob * 0.4);
  // body: bomber jacket (faction blue)
  ctx.fillStyle = d.colors.jacket;
  ctx.beginPath();
  ctx.ellipse(0, 2, 11, 12.5, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = d.colors.jacket2;
  ctx.fillRect(-11, 0, 22, 4); // zip line
  // legs
  ctx.fillStyle = d.colors.pants;
  ctx.fillRect(-7, 9, 5, 6);
  ctx.fillRect(2, 9, 5, 6);
  // shaved head
  ctx.fillStyle = d.colors.skin;
  ctx.beginPath();
  ctx.arc(0, -7, 7.5, 0, TAU);
  ctx.fill();
  // angry eyes
  ctx.fillStyle = '#1a1d24';
  ctx.fillRect(-4, -8.5, 2.6, 2);
  ctx.fillRect(1.4, -8.5, 2.6, 2);
  // lunge streak
  if (e.lungeT > 0) {
    ctx.strokeStyle = 'rgba(212,30,40,0.5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-e.lungeDir.x * 20, -e.lungeDir.y * 20);
    ctx.lineTo(-e.lungeDir.x * 34, -e.lungeDir.y * 34);
    ctx.stroke();
  }
  ctx.restore();
  // hit flash
  if (e.hitFlash > 0) {
    ctx.fillStyle = 'rgba(255,255,255,' + (e.hitFlash * 4) + ')';
    ctx.beginPath();
    ctx.arc(x, y, e.r + 2, 0, TAU);
    ctx.fill();
  }
  // hp bar when damaged
  if (e.hp < e.maxHp) {
    const w = 26;
    const p = clamp(e.hp / e.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x - w / 2, y - e.r - 12, w, 4);
    ctx.fillStyle = '#d41e28';
    ctx.fillRect(x - w / 2, y - e.r - 12, w * p, 4);
  }
}

/* ---------------- rendering: HUD ---------------- */
function drawHUD(c) {
  ctx.textBaseline = 'top';
  // HP bar (top-left)
  const bw = Math.min(220, W * 0.4);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(12, 12, bw + 8, 44);
  ctx.fillStyle = '#101114';
  ctx.fillRect(16, 18, bw, 14);
  const p = clamp(player.hp / player.maxHp, 0, 1);
  ctx.fillStyle = p > 0.5 ? '#3ecf6a' : p > 0.25 ? '#ffd23e' : '#d41e28';
  ctx.fillRect(16, 18, bw * p, 14);
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1;
  ctx.strokeRect(16, 18, bw, 14);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('HP ' + Math.ceil(player.hp) + '/' + player.maxHp, 20, 36);
  ctx.fillStyle = '#8b93a7';
  ctx.fillText('LV ' + level, 16 + Math.min(bw - 40, bw * 0.45 + 10), 36);
  // kills (top-right)
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('KILLS ' + kills, W - 12 - MUTE_BTN.s, 20);
  // elapsed (top-centre)
  ctx.textAlign = 'center';
  ctx.fillStyle = '#c7ccd8';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(fmtTime(elapsed), W / 2, 18);
  // weapons owned (left, under hp)
  ctx.textAlign = 'left';
  ctx.font = '11px sans-serif';
  ctx.fillStyle = '#8b93a7';
  player.weapons.forEach((w, i) => {
    ctx.fillStyle = '#d9dce4';
    ctx.fillText('▪ ' + WEAPON_DATA[w.id].name, 20, 64 + i * 14);
  });
  // mute button
  MUTE_BTN.x = W - MUTE_BTN.s - 8;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(MUTE_BTN.x, MUTE_BTN.y, MUTE_BTN.s, MUTE_BTN.s);
  ctx.strokeStyle = '#555c6e';
  ctx.strokeRect(MUTE_BTN.x, MUTE_BTN.y, MUTE_BTN.s, MUTE_BTN.s);
  const cx = MUTE_BTN.x + MUTE_BTN.s / 2, cy = MUTE_BTN.y + MUTE_BTN.s / 2;
  ctx.fillStyle = muted ? '#667' : '#fff';
  ctx.beginPath();
  ctx.moveTo(cx - 12, cy - 4);
  ctx.lineTo(cx - 6, cy - 4);
  ctx.lineTo(cx, cy - 9);
  ctx.lineTo(cx, cy + 9);
  ctx.lineTo(cx - 6, cy + 4);
  ctx.lineTo(cx - 12, cy + 4);
  ctx.closePath();
  ctx.fill();
  if (muted) {
    ctx.strokeStyle = '#d41e28';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy - 12);
    ctx.lineTo(cx + 14, cy + 12);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx - 2, cy, 6, -0.9, 0.9);
    ctx.stroke();
  }
  // joystick
  if (joy.active) {
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(joy.ox, joy.oy, 60, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    const vx = joyVec();
    ctx.arc(joy.ox + vx.x * 60, joy.oy + vx.y * 60, 20, 0, TAU);
    ctx.fill();
  }
}

/* ---------------- rendering: title screen ---------------- */
function drawTitle() {
  ctx.fillStyle = '#0a0b0e';
  ctx.fillRect(0, 0, W, H);
  // subtle red vignette
  const g = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, Math.max(W, H) * 0.7);
  g.addColorStop(0, 'rgba(120,15,25,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const u = Math.min(W, H) / 460;
  const cx = W / 2, cy = H / 2 - 30 * u;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.05);
  // sticker plate
  const sw = 280 * u, sh = 330 * u;
  ctx.fillStyle = '#111';
  roundRect(-sw / 2 - 6, -sh / 2 - 6, sw + 12, sh + 12, 18 * u);
  ctx.fill();
  ctx.fillStyle = '#0c0d10';
  roundRect(-sw / 2, -sh / 2, sw, sh, 14 * u);
  ctx.fill();
  ctx.strokeStyle = '#d41e28';
  ctx.lineWidth = 4 * u;
  roundRect(-sw / 2, -sh / 2, sw, sh, 14 * u);
  ctx.stroke();

  // three arrows pointing down-left
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 5 * u;
  ctx.lineCap = 'round';
  for (let k = 0; k < 3; k++) {
    const off = k * 16 * u;
    const bx = -20 * u + off, by = -sh / 2 + 52 * u + off * 0;
    ctx.save();
    ctx.translate(bx + k * 8, by);
    ctx.beginPath();
    ctx.moveTo(14 * u, 0);
    ctx.lineTo(-26 * u, 40 * u);
    ctx.stroke();
    // arrowhead
    const ax = -26 * u, ay = 40 * u;
    const a = Math.atan2(40, -42);
    ctx.beginPath();
    ctx.moveTo(ax - 10 * u * Math.cos(a - 0.5), ay - 10 * u * Math.sin(a - 0.5));
    ctx.lineTo(ax, ay);
    ctx.lineTo(ax - 10 * u * Math.cos(a + 0.5), ay - 10 * u * Math.sin(a + 0.5));
    ctx.stroke();
    ctx.restore();
  }
  // two flags: black (left), red (right)
  drawFlag(-62 * u, -sh / 2 + 60 * u, 62 * u, '#0c0d10', '#000', u);
  drawFlag(8 * u, -sh / 2 + 60 * u, 62 * u, '#d41e28', '#a0121c', u);
  // masked figure, lower centre
  ctx.save();
  ctx.translate(0, sh / 2 - 58 * u);
  ctx.fillStyle = '#15161a';
  ctx.beginPath();
  ctx.arc(0, 0, 20 * u, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#050506';
  ctx.beginPath();
  ctx.arc(0, -3 * u, 12 * u, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#e8e8ef';
  ctx.fillRect(-8 * u, -6 * u, 4.5 * u, 4 * u);
  ctx.fillRect(3.5 * u, -6 * u, 4.5 * u, 4 * u);
  ctx.restore();
  ctx.restore();

  // title text
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '900 ' + Math.round(46 * u) + 'px sans-serif';
  ctx.fillStyle = '#d41e28';
  ctx.fillText('ANTIFA', W / 2, H / 2 + 130 * u);
  ctx.fillStyle = '#e8e8ef';
  ctx.fillText('SURVIVORS', W / 2, H / 2 + 130 * u + 44 * u);
  // start prompt (blinking)
  const blink = 0.55 + 0.45 * Math.sin(performance.now() / 280);
  ctx.globalAlpha = blink;
  ctx.fillStyle = '#fff';
  ctx.font = 'bold ' + Math.round(17 * u) + 'px sans-serif';
  ctx.fillText('PRESS  ENTER  /  TAP TO START', W / 2, H / 2 + 130 * u + 86 * u);
  ctx.globalAlpha = 1;
  if (autoplay) {
    ctx.fillStyle = '#8b93a7';
    ctx.font = Math.round(13 * u) + 'px sans-serif';
    ctx.fillText('AUTOPLAY POLICY ENGAGED', W / 2, H / 2 + 130 * u + 112 * u);
  } else {
    ctx.fillStyle = '#666e80';
    ctx.font = Math.round(13 * u) + 'px sans-serif';
    ctx.fillText('WASD / ARROWS  ·  DRAG TO MOVE  ·  M MUTES', W / 2, H / 2 + 130 * u + 112 * u);
  }
}
function drawFlag(fx, fy, poleH, cloth, clothEdge, u) {
  ctx.strokeStyle = '#9aa0ad';
  ctx.lineWidth = 3 * u;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(fx, fy);
  ctx.lineTo(fx, fy + poleH);
  ctx.stroke();
  const wave = Math.sin(performance.now() / 200 + fx) * 4 * u;
  ctx.fillStyle = cloth;
  ctx.beginPath();
  ctx.moveTo(fx + 2 * u, fy);
  ctx.quadraticCurveTo(fx + 26 * u, fy + 4 * u + wave, fx + 46 * u, fy + wave);
  ctx.lineTo(fx + 46 * u, fy + 24 * u + wave);
  ctx.quadraticCurveTo(fx + 26 * u, fy + 28 * u + wave, fx + 2 * u, fy + 24 * u);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = clothEdge;
  ctx.lineWidth = 1.5 * u;
  ctx.stroke();
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ---------------- rendering: death screen ---------------- */
function drawEnded(c) {
  ctx.fillStyle = 'rgba(5,5,8,0.78)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const big = clamp(W / 12, 30, 54);
  ctx.fillStyle = '#d41e28';
  ctx.font = '900 ' + Math.round(big) + 'px sans-serif';
  ctx.fillText('OVERTAKEN', W / 2, H / 2 - 50);
  ctx.fillStyle = '#e8e8ef';
  ctx.font = 'bold ' + Math.round(big * 0.42) + 'px sans-serif';
  ctx.fillText('You held out ' + fmtTime(elapsed) + '  ·  ' + kills + ' kills', W / 2, H / 2 + 8);
  if (!autoplay) {
    const blink = 0.55 + 0.45 * Math.sin(performance.now() / 280);
    ctx.globalAlpha = blink;
    ctx.fillStyle = '#fff';
    ctx.font = 'bold ' + Math.round(big * 0.32) + 'px sans-serif';
    ctx.fillText('PRESS ENTER / TAP TO RETRY', W / 2, H / 2 + 62);
    ctx.globalAlpha = 1;
  } else {
    ctx.fillStyle = '#8b93a7';
    ctx.font = 'bold ' + Math.round(big * 0.28) + 'px sans-serif';
    ctx.fillText('AUTOPLAY RE-DEPLOYING…', W / 2, H / 2 + 62);
  }
}

/* ---------------- level-up panel (player picks 1/2/3; autoplay auto-picks) ---------------- */
function drawLevelUp() {
  const c = cam();
  ctx.fillStyle = 'rgba(5,5,8,0.55)';
  ctx.fillRect(0, 0, W, H);
  const bw = Math.min(W * 0.86, 440);
  const rowH = 54;
  const ph = rowH * 3 + 56;
  const px = W / 2 - bw / 2;
  const py = H / 2 - ph / 2;
  ctx.fillStyle = 'rgba(18,20,28,0.95)';
  roundRect(px, py, bw, ph, 12);
  ctx.fillStyle = '#e8b400';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 22px sans-serif';
  ctx.fillText('LEVEL UP', W / 2, py + 26);
  for (let i = 0; i < levelUpChoice.length; i++) {
    const c0 = levelUpChoice[i];
    const ry = py + 50 + i * rowH;
    const sel = i === levelUpSel;
    ctx.fillStyle = sel ? 'rgba(212,30,40,0.22)' : 'rgba(255,255,255,0.04)';
    roundRect(px + 10, ry, bw - 20, rowH - 8, 8);
    ctx.strokeStyle = sel ? '#d41e28' : 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = sel ? '#fff' : '#aab2c4';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText((i + 1) + '  ' + c0.label, px + 22, ry + (rowH - 8) / 2);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8b93a7';
  ctx.font = '12px sans-serif';
  ctx.fillText('press 1 / 2 / 3 to choose', W / 2, py + ph - 16);
}

/* ---------------- render ---------------- */
function render() {
  const c = cam();
  if (mode === 'title') {
    drawTitle();
    return;
  }
  drawGround(c);
  for (const e of enemies) drawEnemy(e, c);
  drawPlayer(c);
  // particles
  for (const p of particles) {
    const a = 1 - p.t / p.life;
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - c.x - p.size / 2, p.y - c.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
  // damage texts
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const t of texts) {
    ctx.globalAlpha = 1 - t.t / t.life;
    ctx.fillStyle = t.color;
    ctx.fillText(t.txt, t.x - c.x, t.y - c.y);
  }
  ctx.globalAlpha = 1;
  if (player) drawHUD(c);
  if (levelUpChoice && mode === 'running') drawLevelUp();
  if (mode === 'ended') drawEnded(ctx);
}

/* ---------------- state contract ---------------- */
function publishState() {
  const cr = camRect();
  let onScreen = 0;
  if (mode !== 'title') {
    for (const e of enemies) {
      if (e.x > cr.x - 24 && e.x < cr.x + cr.w + 24 && e.y > cr.y - 24 && e.y < cr.y + cr.h + 24) onScreen++;
    }
  }
  window.__state = {
    mode: mode,
    alive: mode !== 'ended',
    kills: kills,
    level: level,
    elapsed: mode === 'running' ? elapsed : (mode === 'ended' ? elapsed : 0),
    weapons: mode === 'title' ? [] : player.weapons.map((w) => WEAPON_DATA[w.id].name),
    enemies: onScreen,
    player: player ? { x: player.x, y: player.y } : { x: WORLD.w / 2, y: WORLD.h / 2 },
    autoplay: autoplay,
    audio: { playing: audioPlaying, muted: muted },
    // future rounds: passives, evolutions, bystanders, nipsters, bosses
    passives: mode === 'title' ? [] : player.passives.map((p) => PASSIVE_DATA[p].name),
    evolutions: [],
    bystanders: 0,
    nipsters: { hidden: 0, revealed: 0 },
    bosses: { spawned: 0, defeated: 0 },
    stage: stage,
    ended: endedState,
  };
}

/* ---------------- main loop: fixed timestep ---------------- */
let last = performance.now();
let acc = 0;
function frame(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.1) dt = 0.1;
  acc += dt;
  let steps = 0;
  while (acc >= STEP && steps < 5) {
    update(STEP);
    acc -= STEP;
    steps++;
  }
  render();
  publishState();
  requestAnimationFrame(frame);
}
publishState();
requestAnimationFrame(frame);
