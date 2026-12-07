/* ============================================================
 * Antifa Survivors -- game engine (round 1)
 * Fixed timestep 60fps. Data-driven: reads everything from
 * window.GAME (js/config.js). Exposes window.__state.
 * ============================================================ */
(function () {
'use strict';

var CFG = window.GAME;

/* ------------------------------------------------ canvas setup */
var canvas = document.getElementById('game');
var ctx = canvas.getContext('2d');
var DPR = Math.min(window.devicePixelRatio || 1, 2);
var VW = 0, VH = 0;

function resize() {
  VW = window.innerWidth; VH = window.innerHeight;
  canvas.width = Math.round(VW * DPR);
  canvas.height = Math.round(VH * DPR);
  canvas.style.width = VW + 'px';
  canvas.style.height = VH + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);
resize();

/* ------------------------------------------------ query */
function qs(name) {
  var m = new RegExp('[?&]' + name + '=([^&]*)').exec(window.location.search);
  return m ? decodeURIComponent(m[1]) : null;
}
var autoplayParam = qs('autoplay');

/* ------------------------------------------------ state contract */
var S = {
  mode: 'title',
  alive: true,
  kills: 0,
  level: 1,
  elapsed: 0,
  weapons: [],
  enemies: 0,
  player: { x: 0, y: 0 },
  autoplay: false,
  passives: [],
  evolutions: [],
  bystanders: 0,
  allies: 0,
  nipsters: { hidden: 0, revealed: 0 },
  bosses: { spawned: 0, defeated: 0 },
  stage: 1,
  ended: false,
  audio: { playing: false, muted: false }
};
window.__state = S;

/* ------------------------------------------------ run data */
var player = null;
var enemies = [];
var particles = [];
var projectiles = [];   // friendly projectiles: flying bricks, molotov bottles
var pools = [];         // burning molotov pools
var chains = [];        // chain weapons in flight (out and back)
var gems = [];          // XP drops waiting to be collected
var banners = [];       // orbiting banners (persistent while weapon owned)
var zones = [];         // area zones: paint splatter, smoke
var enemyProjectiles = []; // hostile shots (propagandist)
var bystanders = [];  // neutral crowd wandering the arena
var allies = [];      // allied figures fighting for the player
var flareFlashes = []; // flare strike visuals
var time = 0;
var camX = 0, camY = 0;
var shake = 0;
var xpNeed = 0, xpGot = 0;
var killCount = 0;
var levelupChoices = null;
var swingFX = 0, swingAngle = 0;
var damageFlash = 0;
var toastText = '', toastTime = 0;
var bossSpawnedFlags = [];
var waveTimers = [];
var enemyUid = 0;
var bystanderUid = 0;
var allyUid = 0;
var bystanderTopUp = 0;
var notifyQueue = [];
/* round 5: elite spawner clock + chest arrays */
var chests = [];          // elite-dropped chests waiting to be opened
var eliteTimer = 0;       // seconds until next elite spawn attempt
var eliteIdx = 0;         // index into the elites.interval schedule
var eliteSpawned = 0;     // elites spawned this run (hard cap)
var chestId = 0;
var chestBinMax = 24;            // hard cap on live chest objects

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

function resetRun() {
  player = {
    x: CFG.world.w / 2, y: CFG.world.h / 2,
    vx: 0, vy: 0,
    r: CFG.world.playerRadius,
    hp: CFG.world.playerHP,
    maxhp: CFG.world.playerHP,
    speed: CFG.world.playerSpeed,
    facing: 0,
    iframe: 0,
    level: 1,
    debuffT: 0,          // propagandist projectile debuff timer
    debuffDmgMul: 1,     // player damage output multiplier while debuffed
    debuffSlowMul: 1,    // player movement multiplier while debuffed
    weapons: { bat: { id: 'bat', level: 1, timer: 0, cooldown: 1 } },
    passives: {},
    stats: { damage: 1, speed: 1, area: 1, cooldown: 1, armor: 0, projectiles: 0 }
  };
  recomputeStats();
  enemies = [];
  particles = [];
  projectiles = [];
  pools = [];
  chains = [];
  gems = [];
  banners = [];
  zones = [];
  enemyProjectiles = [];
  bystanders = [];
  allies = [];
  flareFlashes = [];
  enemyUid = 0;
  allyUid = 0;
  bystanderUid = 0;
  bystanderTopUp = 0;
  spawnBystanders();
  time = 0;
  killCount = 0;
  xpGot = 0;
  xpNeed = CFG.xp.base;
  levelupChoices = null;
  swingFX = 0;
  damageFlash = 0;
  toastText = '';
  toastTime = 0;
  bossSpawnedFlags = CFG.waves.bossAt.map(function () { return false; });
  waveTimers = CFG.waves.schedule.map(function () { return 0; });
  S.mode = 'running';
  S.alive = true;
  S.ended = false;
  S.kills = 0;
  S.level = 1;
  S.elapsed = 0;
  S.stage = 1;
  S.evolutions = [];
  S.bosses = { spawned: 0, defeated: 0 };
  S.passives = [];
  S.bystanders = 0;
  S.allies = 0;
  S.nipsters = { hidden: 0, revealed: 0 };
  S.conversions = { bystanders: 0, flyers: 0, alliesLost: 0 };
  /* round 5: elite + chest + evolution resets */
  chests = [];
  eliteTimer = 0;
  eliteIdx = 0;
  eliteSpawned = 0;
  chestId = 0;
  S.chestsSpawned = 0;
  S.chestsOpened = 0;
  S.elitesAlive = 0;
  if (audioCtx && !musicTimer) { startMusic(); }
  S.audio.playing = !!audioCtx;
}

/* ------------------------------------------------ audio: punk rock
 * Oscillator bass + noise drums, distorted through a WaveShaperNode.
 * 170-200 bpm. Plays on the title screen and during the run.
 */
var audioStarted = false;
var audioCtx = null;
var masterGain = null, shaperNode = null;
var musicTimer = null, musicStep = 0, noiseBuf = null;
var musicBPM = 178, musicMood = 'run';

function makeDistortionCurve(amount) {
  var n = 256, curve = new Float32Array(n);
  for (var i = 0; i < n; i++) {
    var x = i * 2 / n - 1;
    curve[i] = (3 + amount) * x * 20 * Math.PI / 180 / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

function tryStartAudio() {
  if (audioCtx) { if (audioCtx.state === 'suspended') audioCtx.resume(); return; }
  if (!window.AudioContext && !window.webkitAudioContext) return;
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
    startMusic();
    S.audio.playing = true;
  } catch (e) { audioCtx = null; }
}

function startMusic() {
  if (!audioCtx) return;
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  masterGain = audioCtx.createGain();
  masterGain.gain.value = S.audio.muted ? 0 : 0.20;
  if (!noiseBuf) {
    noiseBuf = audioCtx.createBuffer(1, Math.floor(audioCtx.sampleRate * 0.3), audioCtx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (!shaperNode) {
    shaperNode = audioCtx.createWaveShaper();
    shaperNode.curve = makeDistortionCurve(220);
    shaperNode.oversample = '2x';
    masterGain.connect(shaperNode);
    shaperNode.connect(audioCtx.destination);
  } else {
    masterGain.connect(shaperNode);
  }
  restartMusicTimer();
}

function restartMusicTimer() {
  if (!audioCtx || !masterGain) return;
  if (musicTimer) clearInterval(musicTimer);
  var stepMs = (60 / musicBPM / 4) * 1000; // four 16ths per beat
  musicStep = 0;
  musicTimer = setInterval(function () {
    if (S.audio.muted) return;
    playStep();
  }, stepMs);
}

function updateMusicMood() {
  musicBPM = (musicMood === 'boss') ? 196 : 178;
  restartMusicTimer();
}

/* bass line: 16 steps, E minor riff */
var bassLine = [0, 0, 7, 0, 5, 0, 3, 2, 0, 0, 7, 5, 3, 2, 0, 0];
function playStep() {
  if (!audioCtx || !masterGain) return;
  var t = audioCtx.currentTime;
  var s = musicStep % 16;
  var rootHz = 82.41; // E2

  /* oscillator bass: sawtooth through the same distortion */
  var o = audioCtx.createOscillator();
  o.type = 'sawtooth';
  var g = audioCtx.createGain();
  var semi = bassLine[s];
  o.frequency.value = rootHz * Math.pow(2, semi / 12);
  var d = 0.14;
  g.gain.setValueAtTime(0.42, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.connect(g); g.connect(masterGain);
  o.start(t); o.stop(t + d + 0.02);

  /* noise drums */
  /* kick on beats (every 4th sixteenth) */
  if (s % 4 === 0) {
    var ko = audioCtx.createOscillator(); ko.type = 'sine';
    var kg = audioCtx.createGain();
    ko.frequency.setValueAtTime(160, t);
    ko.frequency.exponentialRampToValueAtTime(45, t + 0.1);
    kg.gain.setValueAtTime(0.7, t);
    kg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    ko.connect(kg); kg.connect(masterGain);
    ko.start(t); ko.stop(t + 0.14);
  }
  /* snare on beats 2 and 4 (bandpassed noise) */
  if (s % 8 === 4) {
    var n2 = audioCtx.createBufferSource(); n2.buffer = noiseBuf;
    var ng2 = audioCtx.createGain();
    var bp = audioCtx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 1.2;
    ng2.gain.setValueAtTime(0.35, t);
    ng2.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    n2.connect(bp); bp.connect(ng2); ng2.connect(masterGain);
    n2.start(t); n2.stop(t + 0.15);
  }
  /* hats on every odd sixteenth */
  if (s % 2 === 1) {
    var n = audioCtx.createBufferSource(); n.buffer = noiseBuf;
    var ng = audioCtx.createGain();
    var hp = audioCtx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 7000;
    ng.gain.setValueAtTime(0.10, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    n.connect(hp); hp.connect(ng); ng.connect(masterGain);
    n.start(t); n.stop(t + 0.05);
  }
  musicStep++;
  if (musicStep % 64 === 0) bassLine.reverse();
}

function sfx(type) {
  if (!audioCtx || !masterGain) return;
  var t = audioCtx.currentTime;
  if (type === 'hit') {
    var o = audioCtx.createOscillator(); o.type = 'triangle';
    var g = audioCtx.createGain();
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(60, t + 0.08);
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(g); g.connect(masterGain);
    o.start(t); o.stop(t + 0.1);
  } else if (type === 'kill') {
    var n = audioCtx.createBufferSource(); n.buffer = noiseBuf;
    var g2 = audioCtx.createGain();
    g2.gain.setValueAtTime(0.22, t);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    n.connect(g2); g2.connect(masterGain);
    n.start(t); n.stop(t + 0.2);
  } else if (type === 'hurt') {
    var o2 = audioCtx.createOscillator(); o2.type = 'sawtooth';
    var g3 = audioCtx.createGain();
    o2.frequency.setValueAtTime(140, t);
    o2.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    g3.gain.setValueAtTime(0.4, t);
    g3.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    o2.connect(g3); g3.connect(masterGain);
    o2.start(t); o2.stop(t + 0.28);
  } else if (type === 'levelup') {
    var o3 = audioCtx.createOscillator(); o3.type = 'square';
    var g4 = audioCtx.createGain();
    o3.frequency.setValueAtTime(400, t);
    o3.frequency.setValueAtTime(600, t + 0.1);
    o3.frequency.setValueAtTime(800, t + 0.2);
    g4.gain.setValueAtTime(0.25, t);
    g4.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    o3.connect(g4); g4.connect(masterGain);
    o3.start(t); o3.stop(t + 0.42);
  } else if (type === 'throw') {
    var o4 = audioCtx.createOscillator(); o4.type = 'sine';
    var g5 = audioCtx.createGain();
    o4.frequency.setValueAtTime(180, t);
    o4.frequency.exponentialRampToValueAtTime(340, t + 0.08);
    g5.gain.setValueAtTime(0.18, t);
    g5.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o4.connect(g5); g5.connect(masterGain);
    o4.start(t); o4.stop(t + 0.13);
  } else if (type === 'shatter') {
    // noise burst + descending glass tone
    var n2 = audioCtx.createBufferSource(); n2.buffer = noiseBuf;
    var g6 = audioCtx.createGain();
    g6.gain.setValueAtTime(0.3, t);
    g6.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    n2.connect(g6); g6.connect(masterGain);
    n2.start(t); n2.stop(t + 0.24);
    var o5 = audioCtx.createOscillator(); o5.type = 'triangle';
    var g7 = audioCtx.createGain();
    o5.frequency.setValueAtTime(900, t);
    o5.frequency.exponentialRampToValueAtTime(120, t + 0.2);
    g7.gain.setValueAtTime(0.2, t);
    g7.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
    o5.connect(g7); g7.connect(masterGain);
    o5.start(t); o5.stop(t + 0.22);
  }
}

function toggleMute() {
  if (!audioCtx) { tryStartAudio(); if (!audioCtx) return; }
  S.audio.muted = !S.audio.muted;
  if (masterGain) masterGain.gain.value = S.audio.muted ? 0 : 0.22;
}

/* ------------------------------------------------ input */
var keys = {};
var joy = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0, dx: 0, dy: 0, mag: 0 };

function tryInteraction() {
  if (!audioStarted) { audioStarted = true; tryStartAudio(); }
}

window.addEventListener('keydown', function (e) {
  if (e.repeat) return;
  var k = e.key.toLowerCase();
  keys[k] = true;
  if (k === ' ' || k.indexOf('arrow') === 0) e.preventDefault();
  tryInteraction();
  if (S.mode === 'title') { startRun(); return; }
  if (S.mode === 'levelup') {
    if (k === '1' || k === '2' || k === '3') chooseUpgrade(parseInt(k, 10) - 1);
    else if (k === 'enter' || k === ' ') chooseUpgrade(0);
    return;
  }
  if (S.mode === 'ended') {
    if (k === 'enter' || k === ' ') startRun();
    return;
  }
  if (k === 'm') toggleMute();
});
window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });

function canvasPos(e) {
  var r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

canvas.addEventListener('pointerdown', function (e) {
  tryInteraction();
  var p = canvasPos(e);
  if (S.mode === 'title') { startRun(); return; }
  if (S.mode === 'ended') { startRun(); return; }
  if (S.mode === 'levelup') {
    for (var i = 0; i < 3; i++) {
      var b = levelupCardRect(i);
      if (p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h) { chooseUpgrade(i); return; }
    }
    return;
  }
  if (S.mode === 'running') {
    var btn = soundButtonRect();
    if (p.x > btn.x && p.x < btn.x + btn.w && p.y > btn.y && p.y < btn.y + btn.h) { toggleMute(); return; }
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      joy.active = true; joy.id = e.pointerId;
      joy.ox = p.x; joy.oy = p.y; joy.x = p.x; joy.y = p.y;
    }
  }
});
canvas.addEventListener('pointermove', function (e) {
  if (!joy.active || e.pointerId !== joy.id) return;
  var p = canvasPos(e);
  joy.x = p.x; joy.y = p.y;
});
function endPointer(e) {
  if (joy.id === e.pointerId) { joy.active = false; joy.id = null; joy.dx = 0; joy.dy = 0; joy.mag = 0; }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('touchstart', function (e) { e.preventDefault(); }, { passive: false });
canvas.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });

function soundButtonRect() {
  var w = Math.min(120, Math.max(88, VW * 0.14)), h = 38;
  return { x: VW - w - 12, y: 12, w: w, h: h };
}

function startRun() {
  S.autoplay = (autoplayParam === '1');
  resetRun();
  if (S.autoplay && !audioStarted) { audioStarted = true; tryStartAudio(); }
}

/* ------------------------------------------------ autoplay policy */
var apTimer = 0;
function autoplayThink(dt) {
  if (S.mode !== 'running') { joy.dx = 0; joy.dy = 0; joy.mag = 0; return; }
  var p = player;
  var near = [];
  for (var i = 0; i < enemies.length; i++) {
    var e = enemies[i];
    if (e.disguised) continue;
    var dx = e.x - p.x, dy = e.y - p.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 700) near.push({ e: e, dist: dist, dx: dx, dy: dy });
  }
  near.sort(function (a, b) { return a.dist - b.dist; });

  var vx = 0, vy = 0;
  var nearest = near.length ? near[0] : null;

  /* crowd pressure: count enemies in the close neighborhood */
  var crowd = 0;
  for (var ci = 0; ci < near.length; ci++) {
    if (near[ci].dist < 110) crowd++;
  }

  if (!nearest) {
    // nothing near: wander gently
    vx = Math.cos(time * 0.7) * 30;
    vy = Math.sin(time * 0.5) * 30;
  } else if (crowd >= 4 || nearest.dist < 48) {
    /* crowded or point-blank: sample 16 escape directions, run toward the
     * open one. Threat score = enemy density weighted by proximity. */
    var msafe = 160;
    var bestScore = 1e18, bx = 0, by = 0;
    for (var si = 0; si < 16; si++) {
      var sa = si * Math.PI / 8;
      var sx = Math.cos(sa), sy = Math.sin(sa);
      var score = 0;
      for (var qi = 0; qi < near.length; qi++) {
        var ne = near[qi];
        var ndx = ne.dx, ndy = ne.dy, nd = ne.dist;
        // project enemy onto ray direction (aligned enemies hurt more)
        var proj = (ndx * sx + ndy * sy) / Math.max(nd, 1);
        if (proj > 0) score += proj * proj * (300 / Math.max(nd, 30));
      }
      // walls are deadly too: penalize directions pointing at edges
      if (p.x + sx * 150 < msafe) score += 500;
      if (p.x + sx * 150 > CFG.world.w - msafe) score += 500;
      if (p.y + sy * 150 < msafe) score += 500;
      if (p.y + sy * 150 > CFG.world.h - msafe) score += 500;
      if (score < bestScore) { bestScore = score; bx = sx; by = sy; }
    }
    vx = bx * 240;
    vy = by * 240;
  } else {
    // engagement band: stay near weapon reach so the bat connects
    var band = 80;
    var want = nearest.dist - band;
    if (Math.abs(want) > 25) {
      vx += nearest.dx / nearest.dist * want * 1.5;
      vy += nearest.dy / nearest.dist * want * 1.5;
    }
    // prioritise ranged creeping threats
    for (var k = 0; k < near.length; k++) {
      if (CFG.autoplay.preferable.indexOf(near[k].e.id) >= 0 && near[k].dist < 260) {
        vx += near[k].dx * 0.25;
        vy += near[k].dy * 0.25;
      }
    }
  }

  var margin2 = 160;
  // walls: always avoid
  var margin = margin2;
  if (p.x < margin) vx += 140;
  if (p.x > CFG.world.w - margin) vx -= 140;
  if (p.y < margin) vy += 140;
  if (p.y > CFG.world.h - margin) vy -= 140;
  if (p.x < 30 || p.x > CFG.world.w - 30) vx += (p.x < 30 ? 220 : -220);
  if (p.y < 30 || p.y > CFG.world.h - 30) vy += (p.y < 30 ? 220 : -220);

  var mag = Math.sqrt(vx * vx + vy * vy);
  if (mag > 0.01) {
    joy.dx = vx / mag;
    joy.dy = vy / mag;
    joy.mag = 1;
  } else {
    joy.dx = 0; joy.dy = 0; joy.mag = 0;
  }
}

/* ------------------------------------------------ level-up */
function weaponLevelDiffers(u) {
  // generic availability check driven by data rows
  if (!u || u.type !== 'weapon') return true;
  var w = CFG.weapons[u.weapon];
  if (!w) return false;
  if (u.stat === 'new') return !player.weapons[u.weapon];
  if (u.stat === 'level') {
    var owned = player.weapons[u.weapon];
    return !!owned && owned.level < (w.maxLevel || 8);
  }
  return true;
}

function rollUpgrades() {
  var pool = [];
  var ids = Object.keys(CFG.upgrades);
  for (var i = 0; i < ids.length; i++) {
    var u = CFG.upgrades[ids[i]];
    var ok = true;
    if (u.type === 'weapon') {
      ok = weaponLevelDiffers(u);
    }
    if (u.type === 'passive') {
      if ((player.passives[u.passive] || 0) >= 5) ok = false;
    }
    if (u.id === 'hpUp' && player.hp > player.maxhp - 10) ok = false;
    if (ok) pool.push(u);
  }
  var picks = [];
  var used = {};
  var guard = 0;
  while (picks.length < 3 && pool.length && guard++ < 30) {
    var tot = 0;
    for (var j = 0; j < pool.length; j++) {
      if (!used[pool[j].id]) tot += CFG.upgrades[pool[j].id].weight;
    }
    if (tot <= 0) break;
    var r = Math.random() * tot;
    for (var m = 0; m < pool.length; m++) {
      if (used[pool[m].id]) continue;
      r -= CFG.upgrades[pool[m].id].weight;
      if (r <= 0) { picks.push(pool[m]); used[pool[m].id] = 1; break; }
    }
  }
  return picks;
}

function chooseUpgrade(i) {
  if (!levelupChoices || !levelupChoices[i]) { if (!levelupChoices) S.mode = 'running'; return; }
  applyUpgrade(levelupChoices[i]);
  levelupChoices = null;
  if (player.hp <= 0) { endRun('death'); return; }
  S.mode = 'running';
}

function giveWeapon(wid) {
  var def = CFG.weapons[wid];
  if (!def) return;
  var owned = player.weapons[wid];
  if (!owned) {
    player.weapons[wid] = { id: wid, level: 1, timer: 0.6, cooldown: def.cooldown };
    notify(def.name + ' acquired!');
  } else {
    owned.level = Math.min(owned.level + 1, def.maxLevel || 8);
  }
}

function applyUpgrade(u) {
  if (u.type === 'weapon') {
    if (u.stat === 'new') {
      giveWeapon(u.weapon);
    } else {
      var w = player.weapons[u.weapon];
      var def = CFG.weapons[u.weapon];
      if (!w || !def) return;
      w.level = Math.min(w.level + 1, def.maxLevel || 8);
      notify(def.name + ' → LV ' + w.level);
    }
  } else if (u.type === 'passive') {
    player.passives[u.passive] = (player.passives[u.passive] || 0) + 1;
    if (S.passives.indexOf(u.name) < 0) S.passives.push(u.name);
  } else if (u.type === 'heal') {
    player.hp = Math.min(player.maxhp, player.hp + u.amount);
  } else if (u.type === 'stat') {
    if (u.stat === 'speed') player.stats.speed += 0.12;
  }
  recomputeStats();
}

/* per-weapon effective values, scaled by level 1..8 (data scaling) */
function weaponDamage(def, level) {
  var sc = def.scaling || {};
  return def.damage * Math.pow(1 + (sc.damage || 0), level - 1);
}
function weaponAreaMul(def, level) {
  var sc = def.scaling || {};
  /* round 5: spray paint (st.area) widens every weapon's area on top of
 * the per-level scaling */
  return Math.pow(1 + (sc.area || 0), level - 1) * (player && player.stats ? player.stats.area : 1);
}
function weaponDurMul(def, level) {
  var sc = def.scaling || {};
  return Math.pow(1 + (sc.duration || 0), level - 1);
}
function weaponCooldown(def, level) {
  var sc = def.scaling || {};
  var cd = def.cooldown * Math.pow(1 - (sc.cooldown || 0), level - 1);
  /* round 5: adrenaline (st.cooldown) speeds every weapon up on top of the
   * sound-system aura reduction */
  if (player && player.stats) {
    if (player.stats.cooldown && player.stats.cooldown < 1) cd *= player.stats.cooldown;
    if (player.stats.cdr) cd *= Math.max(0.55, 1 - player.stats.cdr);
  }
  return Math.max(0.1, cd);
}
/* count for a countPerLevels array at a given level (data-driven count growth) */
function countPerLevelsArr(def, level) {
  if (!def || !def.countPerLevels || !def.countPerLevels.length) return 1;
  var n = 1;
  var cpl = def.countPerLevels;
  for (var i = 0; i < cpl.length; i++) if (level >= cpl[i]) n++;
  return n;
}

function recomputeStats() {
  var st = player.stats;
  st.damage = 1; st.speed = 1; st.area = 1; st.cooldown = 1;
  st.armor = 0; st.projectiles = 0;
  if (player.passives.toecaps) st.damage += 0.15 * player.passives.toecaps;
  if (player.passives.shoes) st.speed += 0.12 * player.passives.shoes;
  if (player.passives.mask) st.armor = 1 * player.passives.mask;
  if (player.passives.adrenaline) st.cooldown -= 0.12 * player.passives.adrenaline;
  if (player.passives.affinity) st.projectiles += player.passives.affinity;
  if (player.passives.spraypaint) st.area += 0.20 * player.passives.spraypaint;
  st.slowAcquire = 1;
  if (player.passives.mask && CFG.passives.mask && CFG.passives.mask.effect.slowAcquire) {
    st.slowAcquire = Math.max(0.25, 1 - CFG.passives.mask.effect.slowAcquire * player.passives.mask);
  }
  if (st.cooldown < 0.35) st.cooldown = 0.35;
  /* sound system aura: cooldown reduction for the player (the player is
   * the source of the aura) and allies standing inside it. */
  st.cdr = 0;
  if (player.weapons.sound) {
    var sv = CFG.weapons.sound, slv = player.weapons.sound.level;
    st.cdr = Math.min(0.45, sv.cdr + sv.perLevel * (slv - 1));
  }
  for (var wid in player.weapons) {
    var wdef = CFG.weapons[wid];
    if (!wdef) continue;
    var lv = player.weapons[wid].level;
    player.weapons[wid].cooldown = wdef.cooldown * Math.pow(1 - (wdef.scaling.cooldown || 0), lv - 1) * st.cooldown;
    if (!isFinite(player.weapons[wid].cooldown) || player.weapons[wid].cooldown <= 0) {
      player.weapons[wid].cooldown = 0.15;
    }
  }
}

function gainXP(n) {
  xpGot += n;
  while (xpGot >= xpNeed && S.mode === 'running' && isFinite(xpNeed)) {
    xpGot -= xpNeed;
    player.level++;
    xpNeed = Math.round(CFG.xp.base + (player.level - 1) * CFG.xp.perLevel * Math.pow(CFG.xp.growth || 1.06, player.level - 1));
    if (!isFinite(xpNeed) || xpNeed <= 0) { xpNeed = CFG.xp.base * player.level; break; }
    S.level = player.level;
    var picks = rollUpgrades();
    if (!picks.length) continue;
    levelupChoices = picks;
    S.mode = 'levelup';
    sfx('levelup');
    notify('LEVEL UP  (LV ' + player.level + ')');
    return;
  }
}

function notify(t) { toastText = t; toastTime = 2.0; }

function endRun(reason) {
  S.mode = 'ended';
  S.alive = false;
  S.ended = reason || 'death';
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  S.audio.playing = false;
}

/* ------------------------------------------------ spawning */
function spawnEnemy(typeId, x, y, elite) {
  var def = CFG.enemies[typeId];
  if (!def) return null;
  if (enemies.length >= CFG.waves.maxEnemies) return null;
  var e = {
    uid: ++enemyUid,
    id: typeId,
    def: def,
    x: x, y: y,
    hp: def.hp,
    maxhp: def.hp,
    r: def.radius,
    vx: 0, vy: 0,
    hitFlash: 0,
    chargeTimer: 1.5 + Math.random() * 2,
    charging: 0,
    wanderA: Math.random() * Math.PI * 2,
    stagger: 0,
    shootTimer: 1 + Math.random() * 2,
    spawnTimer: 5,
    disguised: false,
    revealed: false,
    revealTimer: 0
  };
  if (def.behavior && def.behavior.indexOf('disguise') >= 0) {
    e.disguised = true;
    e.revealTimer = 12 + Math.random() * 10;
  }
  /* round 5: elites — bigger, tougher, drop a chest */
  if (elite) {
    var el = CFG.elites;
    e.isElite = true;
    e.hp = Math.round(def.hp * (el.hpMul || 2.4));
    e.maxhp = e.hp;
    e.r = Math.round(def.radius * (el.radiusMul || 1.25));
  }
  if (def.behavior && def.behavior.indexOf('blockade') >= 0 && def.blockade) {
    /* kettle: drop a blockade field that constrains player movement */
    zones.push({
      kind: 'kettle',
      x: e.x, y: e.y,
      r: def.blockade.radius,
      dur: 1e9,          /* lives as long as the kettle does; synced below */
      t: 0,
      ownerId: e.uid
    });
  }
  enemies.push(e);
  return e;
}

/* ------------------------------------------------ round 5: elites, chests,
 * evolutions.
 * Elites: every elites.interval seconds an elite spawns (cap elites.maxPerRun).
 * Chests: elites drop a chest on death; touching one opens it and checks the
 * evolution table: maxed base weapon + held matching passive -> evolved weapon. */
var ELITE_TYPES = ['skinhead', 'troll', 'torchbearer', 'suit', 'propagandist', 'kettle'];

function eliteSpawnTick(dt) {
  var el = CFG.elites;
  if (!el || el.dropsChest === false) return;
  if (!isFinite(eliteTimer)) eliteTimer = 0;
  eliteTimer -= dt;
  if (eliteTimer > 0) return;
  var iv = el.interval || 22;
  if (!isFinite(iv) || iv <= 0) iv = 22;
  eliteTimer += iv;
  eliteIdx++;
  var firstAt = el.firstAt != null ? el.firstAt : 40;
  if (eliteIdx === 1 && time < firstAt) { eliteTimer = firstAt - time; return; }
  if (eliteSpawned >= (el.maxPerRun || 8)) return;
  /* pick the weirdest enemy type alive, else a fixed rotation */
  var t = ELITE_TYPES[eliteIdx % ELITE_TYPES.length];
  if (!CFG.enemies[t]) t = ELITE_TYPES[0];
  var ang = Math.random() * Math.PI * 2;
  var dist = 420 + Math.random() * 200;
  var ex = clamp(player.x + Math.cos(ang) * dist, 20, CFG.world.w - 20);
  var ey = clamp(player.y + Math.sin(ang) * dist, 20, CFG.world.h - 20);
  var e = spawnEnemy(t, ex, ey, true);
  if (e) {
    eliteSpawned++;
    notify('AN ELITE ' + e.def.name.toUpperCase() + ' APPROACHES');
    sfx('breach');
  }
}

function spawnChest(x, y) {
  if (chests.length >= chestBinMax) return;
  chests.push({ id: ++chestId, x: x, y: y, open: false, t: 0 });
  S.chestsSpawned++;
}

/* can this evolution fire now? maxed base weapon + matching passive held */
function evolutionReady(evKey) {
  var ev = CFG.evolutions[evKey];
  if (!ev) return false;
  var w = player.weapons[ev.base];
  if (!w) return false;
  var def = CFG.weapons[ev.base];
  if (!def || w.level < (def.maxLevel || 8)) return false;
  if ((player.passives[ev.passive] || 0) < 1) return false;
  if (player.weapons[ev.weapon]) return false;
  return true;
}

function performEvolution(evKey) {
  var ev = CFG.evolutions[evKey];
  if (!ev) return;
  giveWeapon(ev.weapon);
  /* swap out the base weapon the evolution replaces */
  if (ev.base === 'banner') { banners = []; }
  if (player.weapons[ev.base]) {
    delete player.weapons[ev.base];
  }
  recomputeStats();
  S.evolutions.push(evKey);
  notify('EVOLUTION: ' + (CFG.weapons[ev.weapon].name || ev.weapon).toUpperCase() + '!');
  sfx('levelup');
  burst(player.x, player.y, '#7fff8a', 26, 12);
  shake = 3;
}

function checkEvolutions() {
  var evs = CFG.evolutions || {};
  var fired = 0;
  for (var key in evs) {
    if (evolutionReady(key)) {
      performEvolution(key);
      fired++;
    }
  }
  return fired;
}

function updateChests(dt) {
  if (!chests.length) return;
  for (var i = chests.length - 1; i >= 0; i--) {
    var c = chests[i];
    c.t += dt;
    if (c.open) continue;
    var dx = player.x - c.x, dy = player.y - c.y;
    if (dx * dx + dy * dy < 30 * 30) {
      c.open = true;
      S.chestsOpened++;
      sfx('pickup');
      burst(c.x, c.y, '#ffd75e', 22, 10);
      /* opening a chest resolves every available evolution */
      checkEvolutions();
      if (!chests[i].open) { /* never — safety */ }
    }
  }
}

/* keep kettle blockade zones in sync with their owner: when a kettle dies
 * its field vanishes with it. */
function syncKettleZones() {
  if (!zones.length) return;
  for (var i = zones.length - 1; i >= 0; i--) {
    var z = zones[i];
    if (z.kind !== 'kettle') continue;
    var alive = false;
    for (var k = 0; k < enemies.length; k++) {
      if (enemies[k].uid === z.ownerId) { alive = true; break; }
    }
    if (!alive) zones.splice(i, 1);
  }
}

function spawnWave(def) {
  if (enemies.length >= CFG.waves.maxEnemies) return;
  var types = def.types;
  // pack spawning: a single def.n=wave becomes a staggered cluster when
  // the row is flagged swarm (trolls) or formation (torchbearers)
  var packs = def.swarm ? 3 : 1;
  var per = Math.max(1, Math.ceil(def.n / packs));
  for (var pk = 0; pk < packs; pk++) {
    var baseA = Math.random() * Math.PI * 2;
    for (var i = 0; i < per; i++) {
      var t = types[Math.floor(Math.random() * types.length)];
      var a = baseA + (Math.random() - 0.5) * (def.formation ? 0.9 : 1.4);
      var d = 480 + Math.random() * 220;
      var x = player.x + Math.cos(a) * d;
      var y = player.y + Math.sin(a) * d;
      x = Math.max(24, Math.min(CFG.world.w - 24, x));
      y = Math.max(24, Math.min(CFG.world.h - 24, y));
      spawnEnemy(t, x, y);
    }
  }
}

function spawnBosses() {
  for (var i = 0; i < CFG.waves.bossAt.length; i++) {
    if (!bossSpawnedFlags[i] && time >= CFG.waves.bossAt[i]) {
      bossSpawnedFlags[i] = true;
      var t = (i % 2 === 0) ? 'redner' : 'fonctionnaire';
      var a = Math.random() * Math.PI * 2;
      var x = Math.max(40, Math.min(CFG.world.w - 40, player.x + Math.cos(a) * 520));
      var y = Math.max(40, Math.min(CFG.world.h - 40, player.y + Math.sin(a) * 520));
      if (spawnEnemy(t, x, y)) {
        S.bosses.spawned++;
        notify('A BOSS APPROACHES');
        musicMood = 'boss';
        updateMusicMood();
      }
    }
  }
}

/* ------------------------------------------------ particles */
function burst(x, y, color, n, speed) {
  for (var i = 0; i < n; i++) {
    var a = Math.random() * Math.PI * 2;
    var s = speed * (0.4 + Math.random());
    particles.push({
      x: x, y: y,
      vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      life: 0.3 + Math.random() * 0.35,
      t: 0, color: color, size: 2 + Math.random() * 3
    });
  }
}

/* ------------------------------------------------ enemy AI helpers */
function hasB(e, b) {
  if (!e.def.behavior) return false;
  for (var i = 0; i < e.def.behavior.length; i++) {
    if (e.def.behavior[i] === b) return true;
  }
  return false;
}

function moveEnemy(e, ux, uy, sp, dt) {
  e.x = Math.max(6, Math.min(CFG.world.w - 6, e.x + ux * sp * dt));
  e.y = Math.max(6, Math.min(CFG.world.h - 6, e.y + uy * sp * dt));
}

function enemyShoot(e, ux, uy) {
  /* Propagandist and other ranged enemies fire projectiles; classic
   * behavior (flying damage ball, like the round-1 rushers) is the
   * default. Debuff shots carry the enemy's projectile config so the
   * hit applies a debuff instead of raw damage. */
  var pc = e.def.projectile;
  if (pc) {
    enemyProjectiles.push({
      x: e.x, y: e.y,
      vx: ux * pc.speed, vy: uy * pc.speed,
      r: pc.r || 7,
      life: 2.6,
      spin: Math.random() * 6,
      debuffDef: pc
    });
    burst(e.x, e.y, e.def.color, 4, 50);
    sfx('throw');
    return;
  }
  var dx = player.x - e.x, dy = player.y - e.y;
  if (Math.sqrt(dx * dx + dy * dy) < 300) {
    var d = Math.max(1, 6 - player.stats.armor);
    player.hp -= d;
    player.iframe = 0.25;
    damageFlash = 0.3;
    sfx('hurt');
    if (player.hp <= 0) { player.hp = 0; endRun('death'); }
  }
  burst(e.x + ux * 10, e.y + uy * 10, '#8f7fd0', 5, 60);
}

function doHitEnemy(e, dmg, knock) {
  /* player damage output is halved while debuffed by a propagandist shot */
  e.hp -= dmg * (player.debuffDmgMul || 1);
  e.hitFlash = 0.12;
  var dx = e.x - player.x, dy = e.y - player.y;
  var dist = Math.sqrt(dx * dx + dy * dy) || 1;
  e.x += (dx / dist) * knock * 0.08;
  e.y += (dy / dist) * knock * 0.08;
  burst(e.x, e.y, '#ffffff', 3, 50);
  if (e.hp <= 0) {
    var idx = enemies.indexOf(e);
    if (idx >= 0) enemies.splice(idx, 1);
    killCount++;
    S.kills = killCount;
    sfx('kill');
    burst(e.x, e.y, e.def.color, 10, 90);
    dropGem(e.x, e.y, e.def.xp);
    /* flyer drop: a weak enemy killed may flip to the ally side */
    if (player.weapons.flyer) tryFlyerConvert(e);
    if (e.def.boss) {
      S.bosses.defeated++;
      musicMood = 'run';
      updateMusicMood();
      notify('Boss defeated!');
      burst(e.x, e.y, '#ffd24a', 24, 140);
    }
    /* round 5: elites drop a chest */
    if (e.isElite) {
      spawnChest(e.x, e.y);
      notify('THE ELITE DROPS A CHEST');
    }
  }
}

/* XP drops: enemies let a gem on death; walking over it grants XP */
function dropGem(x, y, value) {
  gems.push({
    x: x + (Math.random() - 0.5) * 10,
    y: y + (Math.random() - 0.5) * 10,
    value: Math.max(1, value),
    r: 4 + Math.min(5, value * 0.4),
    t: 0
  });
}

function updateGems(dt) {
  for (var i = gems.length - 1; i >= 0; i--) {
    var g = gems[i];
    g.t += dt;
    var dx = player.x - g.x, dy = player.y - g.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d < 70) {
      // magnet toward the player
      var pull = 260 * dt / Math.max(d, 8);
      g.x += dx * pull;
      g.y += dy * pull;
    }
    if (d < player.r + 4) {
      gems.splice(i, 1);
      gainXP(g.value);
      burst(g.x, g.y, CFG.palette.xp, 4, 60);
    }
  }
}

/* ------------------------------------------------ bystanders (neutral crowd)
 * Neutral wanderers. No targeting, no XP, no contact damage. A revealed
 * nipster converts them into enemies when left alone (see the 'spread'
 * behavior). The crowd slowly repopulates so the arena stays alive. */
function pushBystander(x, y) {
  if (bystanders.length >= CFG.bystanders.max) return null;
  if (x === undefined) {
    x = 60 + Math.random() * (CFG.world.w - 120);
    y = 60 + Math.random() * (CFG.world.h - 120);
  }
  var b = {
    uid: ++bystanderUid,
    x: x, y: y,
    r: CFG.bystanders.r,
    wanderA: Math.random() * Math.PI * 2,
    wanderT: 0
  };
  bystanders.push(b);
  return b;
}

function spawnBystanders() {
  var n = CFG.bystanders.count || 0;
  for (var i = 0; i < n; i++) pushBystander();
}

function updateBystanders(dt) {
  if (!bystanders.length) return;
  var wspd = CFG.bystanders.wanderSpeed;
  for (var i = 0; i < bystanders.length; i++) {
    var b = bystanders[i];
    b.wanderT -= dt;
    if (b.wanderT <= 0) {
      b.wanderT = 0.8 + Math.random() * 2.2;
      b.wanderA = Math.random() * Math.PI * 2;
    }
    b.x += Math.cos(b.wanderA) * wspd * dt;
    b.y += Math.sin(b.wanderA) * wspd * dt;
    if (b.x < 20 || b.x > CFG.world.w - 20) { b.wanderA = Math.PI - b.wanderA; b.x = Math.max(20, Math.min(CFG.world.w - 20, b.x)); }
    if (b.y < 20 || b.y > CFG.world.h - 20) { b.wanderA = -b.wanderA; b.y = Math.max(20, Math.min(CFG.world.h - 20, b.y)); }
  }
  /* crowd repopulation: keep the arena populated while the run runs */
  if (bystanders.length < (CFG.bystanders.count || 0)) {
    bystanderTopUp -= dt;
    if (bystanderTopUp <= 0) {
      bystanderTopUp = 2.5;
      pushBystander();
    }
  }
}

/* a revealed nipster sprang at an idle bystander: it turns hostile */
function convertBystander(b, nipdef) {
  var idx = bystanders.indexOf(b);
  if (idx < 0) return false;
  var newType = (nipdef && nipdef.spreadConvert) || 'skinhead';
  var e = spawnEnemy(newType, b.x, b.y);
  if (!e) return false; // horde is full: the bystander stays put
  bystanders.splice(idx, 1);
  if (S.conversions) S.conversions.bystanders++;
  burst(b.x, b.y, nipdef ? nipdef.color : '#8a3a68', 8, 80);
  sfx('throw');
  return true;
}

/* ------------------------------------------------ allies (solidarity bloc)
 * Allied figures summoned by the solidarity weapon. They fight on their
 * own: seek the nearest revealed enemy, strike it on a cooldown, and take
 * contact damage in return. Total output scales with the number of living
 * allies; the sound system speeds them up when they stand in its aura. */
function pushAlly(x, y, def) {
  var d = def || CFG.weapons.solidarity;
  if (allies.length >= 12) return null;
  var a = {
    uid: ++allyUid,
    wid: d.id,
    x: x !== undefined ? x : player.x + (Math.random() - 0.5) * 50,
    y: y !== undefined ? y : player.y + (Math.random() - 0.5) * 50,
    r: 12,
    hp: d.allyHp || 40,
    maxhp: d.allyHp || 40,
    atkCd: 0.3 + Math.random() * 0.6,
    life: d.allyLife || 30,
    wanderA: Math.random() * Math.PI * 2
  };
  allies.push(a);
  return a;
}

function syncAllies(def, level) {
  var want = countPerLevelsArr(def, level);
  while (allies.length > want) allies.pop(); // over-budget: trim the roster
  var guard = 0;
  while (allies.length < want && guard++ < 8) pushAlly(undefined, undefined, def);
}

function allyStrike(e, dmg, knock) {
  /* ally damage ignores player debuffs (the bloc fights its own fight) */
  e.hp -= dmg;
  e.hitFlash = 0.12;
  var dx = e.x - player.x, dy = e.y - player.y;
  var d = Math.sqrt(dx * dx + dy * dy) || 1;
  e.x += dx / d * knock * 0.06;
  e.y += dy / d * knock * 0.06;
  burst(e.x, e.y, '#f2efe8', 2, 40);
  if (e.hp <= 0) {
    var idx = enemies.indexOf(e);
    if (idx >= 0) enemies.splice(idx, 1);
    killCount++;
    S.kills = killCount;
    sfx('kill');
    burst(e.x, e.y, e.def.color, 10, 90);
    dropGem(e.x, e.y, e.def.xp);
  }
}

function updateAllies(dt) {
  if (!allies.length) return;
  var wid = allies[0].wid;
  var def = CFG.weapons[wid];
  if (!def) { allies.length = 0; return; }
  var level = (player.weapons[wid] && player.weapons[wid].level) || 1;
  var living = allies.length;
  /* damage scales with how many allies are alive */
  var dmg = weaponDamage(def, level) * (1 + (def.allyDamagePer || 0) * Math.max(0, living - 1));
  /* sound system aura: allies standing inside its radius attack faster */
  var snd = player.weapons.sound ? CFG.weapons.sound : null;
  var srad = 0;
  if (snd) srad = snd.radius * weaponAreaMul(snd, player.weapons.sound.level);
  for (var i = allies.length - 1; i >= 0; i--) {
    var a = allies[i];
    var cdrMul = 1;
    if (snd) {
      var sdx = a.x - player.x, sdy = a.y - player.y;
      if (sdx * sdx + sdy * sdy < srad * srad) {
        cdrMul = Math.max(0.5, 1 - (player.stats.cdr || 0));
      }
    }
    a.life -= dt;
    if (a.life <= 0) {
      /* Mass mobilisation (evolved solidarity): allies stop expiring */
      if (player.weapons.massMobs) {
        a.life = def.allyLife || 30;   /* refresh so the row isn't spliced */
        a.everlasting = true;
        continue;
      }
      /* fallen back: the bloc regroups from the player's side */
      burst(a.x, a.y, '#8d8f98', 4, 50);
      allies.splice(i, 1);
      continue;
    }
    /* nearest revealed enemy */
    var tgt = null, td = 260 * 260;
    for (var j = 0; j < enemies.length; j++) {
      var e2 = enemies[j];
      if (e2.disguised) continue;
      var edx = e2.x - a.x, edy = e2.y - a.y;
      var ed2 = edx * edx + edy * edy;
      if (ed2 < td) { td = ed2; tgt = e2; }
    }
    if (tgt) {
      var tdx = tgt.x - a.x, tdy = tgt.y - a.y;
      var tdist = Math.sqrt(td) || 1;
      if (tdist > def.allyRange + tgt.r) {
        a.x += tdx / tdist * def.allySpeed * dt;
        a.y += tdy / tdist * def.allySpeed * dt;
      }
      a.atkCd -= dt * cdrMul;
      if (a.atkCd <= 0 && tdist < def.allyRange + tgt.r + 6) {
        a.atkCd = def.allyAtkCd;
        allyStrike(tgt, dmg, def.allyKnock || 40);
        sfx('hit');
      }
    } else {
      /* idle: mill near the player */
      a.wanderA += (Math.random() - 0.5) * dt * 2;
      var pdx = player.x - a.x, pdy = player.y - a.y;
      var pdist = Math.sqrt(pdx * pdx + pdy * pdy);
      if (pdist > 120) {
        a.x += pdx / pdist * def.allySpeed * 0.7 * dt;
        a.y += pdy / pdist * def.allySpeed * 0.7 * dt;
      } else if (pdist > 40) {
        a.wanderA = Math.atan2(pdy, pdx) + Math.sin(time * 2 + a.uid) * 0.8;
        a.x += Math.cos(a.wanderA) * def.allySpeed * 0.4 * dt;
        a.y += Math.sin(a.wanderA) * def.allySpeed * 0.4 * dt;
      }
    }
    /* enemies hurt allies that crowd them */
    for (var k = 0; k < enemies.length; k++) {
      var ve = enemies[k];
      if (ve.disguised) continue;
      var vdx = ve.x - a.x, vdy = ve.y - a.y;
      if (vdx * vdx + vdy * vdy < (ve.r + a.r + 2) * (ve.r + a.r + 2)) {
        a.hp -= ve.def.damage * 0.6 * dt;
        if (a.hp <= 0) {
          burst(a.x, a.y, '#8d8f98', 6, 60);
          if (S.conversions) S.conversions.alliesLost++;
          allies.splice(i, 1);
          break;
        }
      }
    }
    a.x = Math.max(8, Math.min(CFG.world.w - 8, a.x));
    a.y = Math.max(8, Math.min(CFG.world.h - 8, a.y));
  }
}

/* ------------------------------------------------ flyers (passive conversion) */
function flyerChance(level) {
  var d = CFG.weapons.flyer;
  if (!d) return 0;
  return (d.chance || 0) + ((d.scaling && d.scaling.chance) || 0) * (level - 1);
}

function tryFlyerConvert(e) {
  var pw = player.weapons.flyer;
  if (!pw) return false;
  var d = CFG.weapons.flyer;
  if (!d || e.maxhp > (d.weakHp || 24)) return false;
  if (Math.random() >= flyerChance(pw.level)) return false;
  var a = pushAlly(e.x, e.y, d);
  if (!a) return false;
  if (S.conversions) S.conversions.flyers++;
  burst(e.x, e.y, '#3fc7e8', 8, 80);
  sfx('levelup');
  notify('Flyer flip! An enemy joins the bloc');
  return true;
}

/* ------------------------------------------------ flares (screen strikes) */
function fireFlare(def, level) {
  var n = countPerLevelsArr(def, level);
  var range = def.range || 720;
  var fired = false;
  for (var i = 0; i < n; i++) {
    var cand = [];
    for (var j = 0; j < enemies.length; j++) {
      var e = enemies[j];
      if (e.disguised) continue;
      var dx = e.x - player.x, dy = e.y - player.y;
      if (dx * dx + dy * dy < range * range) cand.push(e);
    }
    if (!cand.length) break;
    var t = cand[Math.floor(Math.random() * cand.length)];
    flareFlashes.push({ x: t.x, y: t.y, t: 0, life: 0.5 });
    doHitEnemy(t, weaponDamage(def, level) * player.stats.damage, def.knock || 30);
    fired = true;
    if (S.mode !== 'running') return;
  }
  if (fired) sfx('shatter');
}

function updateFlareFlashes(dt) {
  for (var i = flareFlashes.length - 1; i >= 0; i--) {
    var f = flareFlashes[i];
    f.t += dt;
    if (f.t >= f.life) flareFlashes.splice(i, 1);
  }
}

/* ------------------------------------------------ combat: weapons */
function nearestEnemy(maxD) {
  var best = null, bd = maxD * maxD;
  for (var i = 0; i < enemies.length; i++) {
    var e = enemies[i];
    if (e.disguised) continue;
    var dx = e.x - player.x, dy = e.y - player.y;
    var d2 = dx * dx + dy * dy;
    if (d2 < bd) { bd = d2; best = e; }
  }
  return best;
}

/* round 5 helpers — Mass mobilisation (evolved solidarity) is handled by
 * syncAllies marking allies `everlasting`; no separate roster is needed. */

function updateWeapons(dt) {
  var st = player.stats;
  for (var wid in player.weapons) {
    var w = player.weapons[wid];
    var def = CFG.weapons[wid];
    if (!def) continue;
    var level = w.level;
    w.cooldown = weaponCooldown(def, level);
    w.timer -= dt;
    if (w.timer > 0) continue;
    w.timer = w.cooldown;
    if (def.kind === 'arc') {
      swingFX = def.swingTime;
      swingAngle = player.facing;
      var hits = 0;
      var reach = def.reach * weaponAreaMul(def, level);
      var dmg = weaponDamage(def, level) * st.damage;
      for (var i = enemies.length - 1; i >= 0; i--) {
        var e = enemies[i];
        if (e.disguised) continue;
        var dx = e.x - player.x, dy = e.y - player.y;
        var d2 = Math.sqrt(dx * dx + dy * dy);
        if (d2 > reach + e.r) continue;
        var ang = Math.atan2(dy, dx);
        if (angDiff(ang, player.facing) > def.arc / 2) continue;
        hits++;
        /* round 5: Sweep (evolved bat) stuns everything it hits */
        if (def.stun) e.stagger = Math.max(e.stagger, def.stun);
        doHitEnemy(e, dmg, def.knock);
        if (S.mode !== 'running') return; // died mid-swing
      }
      if (hits > 0) sfx('hit');
    } else if (def.kind === 'throw') {
      /* brick: auto-targets nearest enemy, thrown projectile */
      var count = 1;
      var cpl = def.countPerLevels || [];
      for (var c = 0; c < cpl.length; c++) if (level >= cpl[c]) count++;
      count += st.projectiles;
      for (var n = 0; n < count; n++) {
        var off = (n - (count - 1) / 2) * 0.16;
        var ta = nearestEnemy(620);
        var a2 = (ta ? Math.atan2(ta.y - player.y, ta.x - player.x) : player.facing) + off;
        var sp = def.projSpeed;
        projectiles.push({
          wid: wid,
          x: player.x, y: player.y,
          vx: Math.cos(a2) * sp, vy: Math.sin(a2) * sp,
          r: def.projR || 5,
          life: 2.2,
          dmg: weaponDamage(def, level) * st.damage,
          knock: def.knock || 60,
          spin: Math.random() * 6
        });
      }
      sfx('throw');
    } else if (def.kind === 'pool') {
      /* molotov: thrown bottle, shatters into a burning pool */
      var target = nearestEnemy(560);
      var a3 = target ? Math.atan2(target.y - player.y, target.x - player.x) : player.facing;
      projectiles.push({
        wid: wid,
        x: player.x, y: player.y,
        vx: Math.cos(a3) * def.projSpeed, vy: Math.sin(a3) * def.projSpeed,
        r: 6, height: 26, z: 0, vz: 80,
        life: 1.4,
        isBottle: true,
        dmg: 0,
        knock: 0
      });
      sfx('throw');
    } else if (def.kind === 'chain') {
      /* chain: thrown out and returns, pierces everything on both legs */
      var a4 = player.facing;
      var reach4 = def.reach * weaponAreaMul(def, level);
      chains.push({
        wid: wid,
        x: player.x, y: player.y,
        ang: a4,
        dist: 0, max: reach4,
        dir: 1,
        returning: false,
        dmg: weaponDamage(def, level) * st.damage,
        knock: def.knock || 40,
        hitIds: {},
        spin: 0
      });
    } else if (def.kind === 'orbit') {
      /* banner: persistent orbiting banners around the player. Presence of
       * the weapon spins them up; damage + knockback happen on overlap in
       * updateBanners. Keep the banner set in sync with the owned level. */
      syncBanners(def, level);
    } else if (def.kind === 'aura') {
      /* megaphone: constant damaging aura pulse, repels and staggers */
      auraPulse(def, level);
    } else if (def.kind === 'drop') {
      /* paint bomb: drops splatter zones at random nearby positions */
      dropSplatters(def, level);
    } else if (def.kind === 'smoke') {
      /* smoke grenade: defensive zone, enemies inside lose targeting */
      dropSmoke(def, level);
    } else if (def.kind === 'ally') {
      /* solidarity bloc: manage the roster of allied fighters */
      syncAllies(def, level);
    } else if (def.kind === 'strike') {
      /* flare: volleys strike random enemies anywhere on screen */
      fireFlare(def, level);
    } else if (def.kind === 'cdrAura') {
      /* sound system: passive aura; the cooldown timer is only a heartbeat */
    } else if (def.kind === 'passive') {
      /* flyer drop: conversion happens when a weak enemy dies */
    }
  }
}

/* banner orbit: keep the banner set in sync with owned level, then spin.
 * Banners sweep outward: they damage and knock back any enemy they touch,
 * on a per-enemy cooldown so repeated sweeps don't melt the horde. */
var bannerAngle = 0;
var bannerHitCd = {};  // uid -> seconds remaining before it can be hit again

function bannerCount(def, level) {
  return countPerLevelsArr(def, level);
}

function syncBanners(def, level) {
  var want = bannerCount(def, level);
  // all banners belong to one weapon instance; rebuild if count changed
  if (banners.length !== want) {
    banners.length = 0;
    for (var i = 0; i < want; i++) {
      banners.push({ wid: def.id, idx: i });
    }
  }
}

function updateBanners(dt) {
  if (!banners.length) return;
  var wid = banners[0].wid;
  var def = CFG.weapons[wid];
  if (!def) { banners.length = 0; return; }
  var level = (player.weapons[wid] && player.weapons[wid].level) || 1;
  var r = def.orbitR * weaponAreaMul(def, level);
  bannerAngle += def.orbitSpeed * dt;
  // per-enemy hit cooldowns tick down
  for (var u in bannerHitCd) {
    bannerHitCd[u] -= dt;
    if (bannerHitCd[u] <= 0) delete bannerHitCd[u];
  }
  var n = banners.length;
  for (var i = 0; i < n; i++) {
    var a = bannerAngle + (i / n) * Math.PI * 2;
    var bx = player.x + Math.cos(a) * r;
    var by = player.y + Math.sin(a) * r;
    var b = banners[i];
    b.x = bx; b.y = by; b.a = a;
    for (var j = enemies.length - 1; j >= 0; j--) {
      var e = enemies[j];
      if (e.disguised) continue;
      var dx = e.x - bx, dy = e.y - by;
      var d2 = dx * dx + dy * dy;
      if (d2 < 30 * 30 && !bannerHitCd[e.uid]) {
        bannerHitCd[e.uid] = 0.5;
        doHitEnemy(e, weaponDamage(def, level) * player.stats.damage, def.knock || 200);
        if (S.mode !== 'running') return;
      }
    }
  }
}

/* megaphone pulse: damage, repel and stagger inside radius */
function auraPulse(def, level) {
  var r = def.radius * weaponAreaMul(def, level);
  var dmg = weaponDamage(def, level) * player.stats.damage;
  for (var i = enemies.length - 1; i >= 0; i--) {
    var e = enemies[i];
    if (e.disguised) continue;
    var dx = e.x - player.x, dy = e.y - player.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d <= r) {
      e.stagger = Math.max(e.stagger, def.staggerTime || 0.5);
      doHitEnemy(e, dmg, def.repel || 200);
      if (S.mode !== 'running') return;
    }
  }
  sfx('hit');
}

/* paint bomb: spawn splatter zones at random nearby positions */
function dropSplatters(def, level) {
  var n = countPerLevelsArr(def, level);
  var r = def.dropR * weaponAreaMul(def, level);
  var dur = def.dropDur * weaponDurMul(def, level);
  for (var i = 0; i < n; i++) {
    var a = Math.random() * Math.PI * 2;
    var d = 50 + Math.random() * 90;
    zones.push({
      kind: 'paint',
      x: player.x + Math.cos(a) * d,
      y: player.y + Math.sin(a) * d,
      r: r, dur: dur, t: 0,
      slow: def.slow, accMul: def.accDebuff || 0.5,
      dmg: weaponDamage(def, level) * player.stats.damage,
      tick: 0.8, tickT: 0
    });
  }
  sfx('throw');
}

/* smoke grenade: drop a smoke zone that blunts enemy targeting */
function dropSmoke(def, level) {
  var r = def.zoneR * weaponAreaMul(def, level);
  var dur = def.zoneDur * weaponDurMul(def, level);
  var a = Math.random() * Math.PI * 2;
  var d = 20 + Math.random() * 40;
  zones.push({
    kind: 'smoke',
    x: player.x + Math.cos(a) * d,
    y: player.y + Math.sin(a) * d,
    r: r, dur: dur, t: 0
  });
  sfx('shatter');
}

/* enemy projectiles: propagandist shots apply a debuff on hit.
 * They travel straight, are dodged like everything else, and expire after
 * life seconds or on leaving the world. */
function updateEnemyProjectiles(dt) {
  if (S.mode !== 'running') { enemyProjectiles.length = 0; return; }
  for (var i = enemyProjectiles.length - 1; i >= 0; i--) {
    var p = enemyProjectiles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.spin += dt * 8;
    if (p.life <= 0 || p.x < -60 || p.x > CFG.world.w + 60 || p.y < -60 || p.y > CFG.world.h + 60) {
      enemyProjectiles.splice(i, 1);
      continue;
    }
    var dx = player.x - p.x, dy = player.y - p.y;
    if (dx * dx + dy * dy < (p.r + player.r) * (p.r + player.r)) {
      applyPlayerDebuff(p);
      enemyProjectiles.splice(i, 1);
    }
  }
}

/* propagandist hit: damage-output and movement debuff for a few seconds */
function applyPlayerDebuff(p) {
  var def = p.debuffDef || {};
  player.debuffT = def.debuffTime || 3.2;
  player.debuffDmgMul = def.damageMul || 0.5;
  player.debuffSlowMul = def.slowMul || 0.55;
  damageFlash = 0.2;
  sfx('hurt');
  burst(player.x, player.y, '#5b4a86', 8, 70);
}

/* count enemies inside a zone (for slow/acc/smoke effects) */
function countInsideZone(z, range) {
  var n = 0;
  for (var i = 0; i < enemies.length; i++) {
    var e = enemies[i];
    if (e.disguised) continue;
    var dx = e.x - z.x, dy = e.y - z.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d < range) n++;
  }
  return n;
}

/* slow multiplier for an enemy: paint splatter slows, kettle blockade slows
 * everyone in the field (both stack multiplicatively). */
function enemySlowMul(e) {
  if (!e || e.disguised) return 1;
  var m = 1;
  for (var i = 0; i < zones.length; i++) {
    var z = zones[i];
    if (z.kind === 'paint') {
      var pdx = e.x - z.x, pdy = e.y - z.y;
      if (pdx * pdx + pdy * pdy < z.r * z.r) m *= z.slow;
    } else if (z.kind === 'kettle') {
      var kdx = e.x - z.x, kdy = e.y - z.y;
      if (kdx * kdx + kdy * kdy < z.r * z.r) m *= 0.6;
    }
  }
  return m;
}

/* suit aura: nearby Suits make other enemies faster and harder hitting */
function enemyBuffMul(e) {
  if (!e) return { speed: 1, dmg: 1 };
  if (e.disguised) return { speed: 1, dmg: 1 };
  var boostSpeed = 1, boostDmg = 1;
  for (var i = 0; i < enemies.length; i++) {
    var s = enemies[i];
    if (!hasB(s, 'auraBuff')) continue;
    var dx = e.x - s.x, dy = e.y - s.y;
    if (dx * dx + dy * dy < s.def.buff.radius * s.def.buff.radius) {
      boostSpeed += s.def.buff.speed || 0;
      boostDmg += s.def.buff.damage || 0;
    }
  }
  return { speed: boostSpeed, dmg: boostDmg };
}

/* paint bomb accuracy debuff: enemies inside splatter zones hit softer */
function enemyDebuffMul(e) {
  if (!e || e.disguised) return 1;
  var m = 1;
  for (var i = 0; i < zones.length; i++) {
    var z = zones[i];
    if (z.kind !== 'paint') continue;
    var dx = e.x - z.x, dy = e.y - z.y;
    if (dx * dx + dy * dy < z.r * z.r) m *= (z.accMul || 0.5);
  }
  return m;
}

/* player movement modifier: debuff (propagandist hit) + kettle blockades */
function playerSpeedMul() {
  var m = player.debuffSlowMul || 1;
  for (var i = 0; i < zones.length; i++) {
    var z = zones[i];
    if (z.kind !== 'kettle') continue;
    var dx = player.x - z.x, dy = player.y - z.y;
    if (dx * dx + dy * dy < z.r * z.r) m *= 0.55;
  }
  return m;
}

/* zone lifecycle: paint splatters tick damage + debuff, smoke negates
 * targeting, kettle fields stay on while their owner lives. */
function updateZones(dt) {
  if (S.mode !== 'running') { zones.length = 0; return; }
  for (var i = zones.length - 1; i >= 0; i--) {
    var z = zones[i];
    z.t += dt;

    if (z.kind === 'paint') {
      z.tickT -= dt;
      if (z.tickT <= 0) {
        z.tickT = z.tick;
        for (var k = enemies.length - 1; k >= 0; k--) {
          var e = enemies[k];
          if (e.disguised) continue;
          var pdx = e.x - z.x, pdy = e.y - z.y;
          if (pdx * pdx + pdy * pdy < (z.r + e.r) * (z.r + e.r)) {
            doHitEnemy(e, z.dmg, 0);
            if (S.mode !== 'running') { zones.length = 0; return; }
          }
        }
      }
    } else if (z.kind === 'smoke') {
      /* smoke suppresses targeting: flag every enemy inside so ranged AI
       * stops and melee loses the player as a target */
      var inSmokeR = z.r;
      for (var s = 0; s < enemies.length; s++) {
        var se = enemies[s];
        if (se.disguised) continue;
        var sdx = se.x - z.x, sdy = se.y - z.y;
        se.smoked = (sdx * sdx + sdy * sdy < inSmokeR * inSmokeR);
      }
    } else if (z.kind === 'kettle') {
      /* blockade field: lives while its owner lives; synced by syncKettleZones */
    }
    if (z.t >= z.dur) zones.splice(i, 1);
  }
  /* enemies that walked out of a smoke zone lose the flag */
  for (var s2 = 0; s2 < enemies.length; s2++) {
    var e2 = enemies[s2];
    if (!e2.smoked) continue;
    var inside = false;
    for (var z2 = 0; z2 < zones.length; z2++) {
      var zz = zones[z2];
      if (zz.kind !== 'smoke') continue;
      var ddx = e2.x - zz.x, ddy = e2.y - zz.y;
      if (ddx * ddx + ddy * ddy < zz.r * zz.r) { inside = true; break; }
    }
    if (!inside) e2.smoked = false;
  }
}

function updateProjectiles(dt) {
  if (S.mode !== 'running') { projectiles.length = 0; return; }
  for (var i = projectiles.length - 1; i >= 0; i--) {
    var p = projectiles[i];
    p.life -= dt;
    if (p.isBottle) {
      /* arcing bottle: simple ballistic rise/fall, shatters on land */
      p.z += p.vz * dt;
      p.vz -= 220 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.z <= 0 && p.life < 1.2) {
        shatterBottle(p);
        projectiles.splice(i, 1);
      }
      if (p.life <= 0) {
        shatterBottle(p);
        projectiles.splice(i, 1);
      }
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.spin += dt * 12;
    if (p.x < -40 || p.x > CFG.world.w + 40 || p.y < -40 || p.y > CFG.world.h + 40 || p.life <= 0) {
      projectiles.splice(i, 1);
      continue;
    }
    var hitSomething = false;
    for (var j = enemies.length - 1; j >= 0; j--) {
      var e = enemies[j];
      if (e.disguised) continue;
      var dx = e.x - p.x, dy = e.y - p.y;
      if (dx * dx + dy * dy < (p.r + e.r) * (p.r + e.r)) {
        doHitEnemy(e, p.dmg, p.knock);
        hitSomething = true;
        if (S.mode !== 'running') { projectiles.length = 0; return; }
        break;
      }
    }
    if (hitSomething) projectiles.splice(i, 1);
  }

  /* burning pools tick damage inside their radius */
  for (var pi2 = pools.length - 1; pi2 >= 0; pi2--) {
    var pool = pools[pi2];
    pool.t += dt;
    pool.tickT -= dt;
    if (pool.t >= pool.dur) { pools.splice(pi2, 1); continue; }
    if (pool.tickT > 0) continue;
    pool.tickT = pool.tick;
    var pr = pool.r;
    for (var k = enemies.length - 1; k >= 0; k--) {
      var ke = enemies[k];
      if (ke.disguised) continue;
      var KX = ke.x - pool.x, KY = ke.y - pool.y;
      if (KX * KX + KY * KY < (pr + ke.r) * (pr + ke.r)) {
        doHitEnemy(ke, pool.dmg, 0);
        if (S.mode !== 'running') { return; }
      }
    }
  }

  /* chains: travel out to max reach, then come back; pirce on both legs */
  for (var ci2 = chains.length - 1; ci2 >= 0; ci2--) {
    var ch = chains[ci2];
    var cdef = CFG.weapons[ch.wid];
    if (!cdef) { chains.splice(ci2, 1); continue; }
    var step = cdef.speed * dt * ch.dir;
    ch.dist += step;
    ch.spin += dt * 20;
    if (ch.dist >= ch.max) { ch.dist = ch.max; ch.returning = true; ch.dir = -1; ch.hitIds = {}; }
    var cx = player.x + Math.cos(ch.ang) * ch.dist;
    var cy = player.y + Math.sin(ch.ang) * ch.dist;
    ch.x = cx; ch.y = cy;
    var chainR = 14;
    for (var m = enemies.length - 1; m >= 0; m--) {
      var ce = enemies[m];
      if (ce.disguised) continue;
      var cdx = ce.x - cx, cdy = ce.y - cy;
      var cd2 = cdx * cdx + cdy * cdy;
      if (cd2 < (chainR + ce.r) * (chainR + ce.r) && !ch.hitIds[ce.uid]) {
        ch.hitIds[ce.uid] = true;
        doHitEnemy(ce, ch.dmg, ch.knock);
        if (S.mode !== 'running') { chains.length = 0; return; }
      }
    }
    if (ch.dist <= 0) { chains.splice(ci2, 1); continue; }
  }
}

function shatterBottle(p) {
  var def = CFG.weapons[p.wid];
  if (!def) return;
  var lv = (player.weapons[p.wid] && player.weapons[p.wid].level) || 1;
  var areaMul = weaponAreaMul(def, lv);
  /* round 5: Firewall (evolved molotov) shatters into a line of pools */
  var nLines = def.lineCount || 1;
  var step = (def.lineStep || 0) * areaMul;
  var spreadA = 0, vxN = 0, vyN = 0;
  if (nLines > 1) {
    var psp = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
    if (psp > 0.001) { vxN = p.vx / psp; vyN = p.vy / psp; }
    spreadA = Math.atan2(p.vy, p.vx);
  }
  for (var li = 0; li < nLines; li++) {
    var off = (li - (nLines - 1) / 2) * step;
    var px = p.x, py = p.y;
    if (nLines > 1) {
      px += Math.cos(spreadA + Math.PI / 2) * off * 0;   /* staggered line: */
      py += Math.sin(spreadA + Math.PI / 2) * off * 0;   /* offset along the flight */
      px += vxN * off + Math.cos(spreadA + Math.PI / 2) * (li % 2 ? 6 : -6) * 0;
    }
    pools.push({
      x: px, y: py,
      r: def.poolR * areaMul,
      dur: def.poolDur * weaponDurMul(def, lv),
      tick: def.poolTick,
      tickT: 0.1,
      t: 0,
      dmg: weaponDamage(def, lv) * player.stats.damage
    });
  }
  burst(p.x, p.y, '#ffb347', 14, 120);
  sfx('shatter');
}

function angDiff(a, b) {
  var d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/* ------------------------------------------------ main update */
var apPickTimer = 0;
var levelupWait = 0;
function tick(dt) {
  /* idle auto-pick: if the player sits at the levelup screen, pick for them
   * rather than freezing the run forever. */
  if (S.mode === 'levelup') {
    levelupWait += dt;
    if (levelupWait > 8) { levelupWait = 0; chooseUpgrade(0); }
  } else {
    levelupWait = 0;
  }
  if (S.mode === 'levelup' && S.autoplay) {
    apPickTimer -= dt;
    if (apPickTimer <= 0) {
      apPickTimer = 0.4;
      var pick = 0;
      var bestW = -1;
      if (levelupChoices) {
        for (var i = 0; i < levelupChoices.length; i++) {
          var u = levelupChoices[i];
          var w = 0.2;
          if (u.type === 'weapon') {
            if (u.stat === 'new') w = CFG.autoplay.pickWeights.newWeapon || 1.0;
            else if (u.stat === 'level') w = CFG.autoplay.pickWeights.weaponLevel || 1.0;
            else w = 0.5;
          } else if (u.type === 'passive') {
            if (u.passive === 'toecaps') w = CFG.autoplay.pickWeights.damage;
            else if (u.passive === 'shoes') w = CFG.autoplay.pickWeights.speed;
            else if (u.passive === 'mask') w = CFG.autoplay.pickWeights.area;
            else if (u.passive === 'affinity') w = CFG.autoplay.pickWeights.projectile;
            else if (u.passive === 'adrenaline') w = CFG.autoplay.pickWeights.cdr;
            else w = CFG.autoplay.pickWeights.area;
          } else if (u.type === 'heal') {
            w = (player.hp < player.maxhp * 0.5) ? 2.0 : 0.3;
          }
          if (w > bestW) { bestW = w; pick = i; }
        }
      }
      if (levelupChoices && levelupChoices.length) chooseUpgrade(pick);
      else { levelupChoices = null; S.mode = 'running'; }
    }
  }
  if (S.mode !== 'running') return;
  time += dt;
  S.elapsed = time;

  if (S.autoplay) autoplayThink(dt);

  /* movement */
  var mx = 0, my = 0;
  if (keys['w'] || keys['arrowup']) my -= 1;
  if (keys['s'] || keys['arrowdown']) my += 1;
  if (keys['a'] || keys['arrowleft']) mx -= 1;
  if (keys['d'] || keys['arrowright']) mx += 1;
  var kmag = Math.sqrt(mx * mx + my * my);
  if (kmag > 0) {
    mx /= kmag; my /= kmag;
  } else if (joy.active) {
    var jdx = joy.x - joy.ox, jdy = joy.y - joy.oy;
    var jd = Math.sqrt(jdx * jdx + jdy * jdy);
    if (jd > 6) {
      mx = jdx / jd; my = jdy / jd;
      joy.mag = Math.min(1, jd / 44);
    }
  } else if (S.autoplay && joy.mag > 0) {
    mx = joy.dx; my = joy.dy;
  }
  var speed = player.speed * player.stats.speed * playerSpeedMul();
  /* propagandist debuff halves movement */
  player.vx = mx * speed;
  player.vy = my * speed;
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.x = Math.max(player.r, Math.min(CFG.world.w - player.r, player.x));
  player.y = Math.max(player.r, Math.min(CFG.world.h - player.r, player.y));
  /* facing: auto-target nearest hostile (genre standard: weapons auto-aim).
   * While moving it snaps toward the nearest enemy; movement direction is
   * remembered only when nothing is near. */
  var fx0 = 0, fy0 = 0, fd0 = 1e9;
  for (var fi = 0; fi < enemies.length; fi++) {
    var fe = enemies[fi];
    if (fe.disguised) continue;
    var fdx = fe.x - player.x, fdy = fe.y - player.y;
    var fdd = Math.sqrt(fdx * fdx + fdy * fdy);
    if (fdd < fd0) { fd0 = fdd; fx0 = fdx; fy0 = fdy; }
  }
  if (fx0 || fy0) player.facing = Math.atan2(fy0, fx0);
  else if (mx !== 0 || my !== 0) player.facing = Math.atan2(my, mx);
  if (player.iframe > 0) player.iframe -= dt;
  if (shake > 0) shake -= dt * 60;
  if (toastTime > 0) toastTime -= dt;
  if (swingFX > 0) swingFX -= dt;
  if (damageFlash > 0) damageFlash -= dt;

  /* weapons */
  updateWeapons(dt);
  if (S.mode !== 'running') return; // died mid-combat
  updateProjectiles(dt);
  if (S.mode !== 'running') return;
  updateBanners(dt);
  if (S.mode !== 'running') return;
  updateZones(dt);
  if (S.mode !== 'running') return;
  updateEnemyProjectiles(dt);
  if (S.mode !== 'running') return;
  if (player.debuffT > 0) {
    player.debuffT -= dt;
    if (player.debuffT <= 0) { player.debuffT = 0; player.debuffDmgMul = 1; player.debuffSlowMul = 1; }
  }
  updateGems(dt);

  /* round 5: elite spawner clock + chest pickup/evolution */
  eliteSpawnTick(dt);
  updateChests(dt);

  /* allies, crowd and flare visuals */
  updateBystanders(dt);
  updateAllies(dt);
  updateFlareFlashes(dt);

  /* enemies — round 5: acquisition radius; the Black bloc mask slows it */
  var aggroR = (CFG.world.acquireRadius || 750) * (player.stats.slowAcquire || 1);
  for (var i = enemies.length - 1; i >= 0; i--) {
    var e = enemies[i];
    var dx = player.x - e.x, dy = player.y - e.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var ux = dist > 0.001 ? dx / dist : 0, uy = dist > 0.001 ? dy / dist : 0;

    /* round 5: Black bloc mask — beyond the acquisition radius the horde
     * does not lock onto the player; it drifts toward them slowly instead
     * of charging. buffM computed before the drift check (var hoisting
     * would leave it undefined on the first frame). */
    var buffM = enemyBuffMul(e);
    if (dist > aggroR) {
      var driftSp = e.def.speed * 0.22 * enemySlowMul(e) * buffM.speed;
      moveEnemy(e, ux, uy, driftSp, dt);
      continue;
    }

    if (e.stagger > 0) e.stagger -= dt;
    if (e.hitFlash > 0) e.hitFlash -= dt;
    /* round 5: knocked-back enemies outside their acquisition radius do not
     * close in again immediately — drop their lock so the mask's slow
     * acquisition keeps the horde spread out. */
    if (dist > aggroR) e.lockT = 0;
    var sp = e.def.speed * (e.stagger > 0 ? 0.2 : 1) * enemySlowMul(e) * buffM.speed;
    if (e.revealed) {
      /* fast once revealed; the first moments are the hardest rush */
      if (e.def.revealSpeedMul) sp *= e.def.revealSpeedMul;
      if (e.revealBurstT > 0) {
        sp *= (e.def.revealBurst || 1.1);
        e.revealBurstT -= dt;
      }
    }

    if (e.disguised) {
      /* stays hidden among the crowd, its timer running */
      e.revealTimer -= dt;
      if (e.revealTimer <= 0) {
        e.disguised = false;
        e.revealed = true;
        e.revealT = 0;
        e.revealBurstT = 0.8;
        e.spreadTimer = 1.2 * (e.def.spreadCd || 3);
        burst(e.x, e.y, e.def.color, 8, 90);
        notify('Nipster revealed!');
      } else {
        // wanders harmlessly among the crowd
        e.x += Math.cos(e.wanderA) * e.def.wanderSpeed * dt;
        e.y += Math.sin(e.wanderA) * e.def.wanderSpeed * dt;
        if (Math.random() < 0.006) e.wanderA = Math.random() * Math.PI * 2;
        continue;
      }
    }

    if (e.revealed && hasB(e, 'spread')) {
      /* the nipster springs at idle bystanders and converts them if left
       * alone; while it springs it moves toward its target instead of
       * chasing the player */
      e.spreadTimer -= dt;
      if (e.spreadTarget && (e.spreadTarget.dead || bystanders.indexOf(e.spreadTarget) < 0)) {
        e.spreadTarget = null;
        e.spreadTimer = 0.8;
      }
      if (e.spreadTimer <= 0 && !e.spreadTarget) {
        /* pick the nearest idle bystander inside the spread radius */
        var bestB = null, bbd = (e.def.spreadRadius || 240) * (e.def.spreadRadius || 240);
        for (var bi = 0; bi < bystanders.length; bi++) {
          var b2 = bystanders[bi];
          var bdx = b2.x - e.x, bdy = b2.y - e.y;
          var bd2 = bdx * bdx + bdy * bdy;
          if (bd2 < bbd) { bbd = bd2; bestB = b2; }
        }
        if (bestB) {
          e.spreadTarget = bestB;
          e.spreadTimer = e.def.spreadCd || 3;
        }
      }
      if (e.spreadTarget) {
        var stx = e.spreadTarget.x - e.x, sty = e.spreadTarget.y - e.y;
        var stD = Math.sqrt(stx * stx + sty * sty) || 1;
        /* run at the victim at the configured spring speed */
        var winSp = (e.def.spreadMove || 90) * enemySlowMul(e) * buffM.speed;
        if (stD > 10) {
          e.x += stx / stD * winSp * dt;
          e.y += sty / stD * winSp * dt;
        }
        if (stD < e.r + e.spreadTarget.r + 4) {
          convertBystander(e.spreadTarget, e.def);
          e.spreadTarget = null;
          e.spreadTimer = e.def.spreadCd || 3;
        } else if (e.spreadTimer <= 0) {
          /* can't catch its victim in time: give up and spring later */
          e.spreadTarget = null;
        }
      }
      /* joining the chase while conversion is on cooldown */
      if (!e.spreadTarget && dist > 20) {
        var rsp = e.def.speed * (e.def.revealSpeedMul || 1) * enemySlowMul(e) * buffM.speed;
        moveEnemy(e, ux, uy, rsp, dt);
      }
    } else if (hasB(e, 'ranged')) {
      /* propagandist: keeps distance, fires debuff projectiles. Enemies inside
       * a smoke zone lose targeting: no shots, wander instead. */
      var inSmoke = e.smoked;
      if (inSmoke) {
        e.wanderA += (Math.random() - 0.5) * dt * 2;
        e.x += Math.cos(e.wanderA) * sp * 0.3 * dt;
        e.y += Math.sin(e.wanderA) * sp * 0.3 * dt;
      } else {
        if (dist > 260) moveEnemy(e, ux, uy, sp * 0.65, dt);
        else if (dist < 180) moveEnemy(e, -ux, -uy, sp * 0.85, dt);
        e.shootTimer -= dt;
        if (e.shootTimer <= 0 && dist < 420) {
          e.shootTimer = 2.4;
          enemyShoot(e, ux, uy);
        }
      }
    } else if (hasB(e, 'auraBuff')) {
      /* suit: tanky, buffs nearby enemies, no attack of its own.
       * Walks with the crowd until you come close, then glares. */
      if (dist > 220) moveEnemy(e, ux, uy, sp, dt);
      else { e.wanderA += (Math.random() - 0.5) * dt; }
    } else if (hasB(e, 'march')) {
      /* torchbearer: slow melee, marches in formation toward the player */
      var marchA = Math.atan2(dy, dx);
      var weave = Math.sin(time * 2 + e.uid) * 0.25;
      var msp = sp * (dist < 46 ? 1.15 : 0.9);
      moveEnemy(e, Math.cos(marchA + weave), Math.sin(marchA + weave), msp, dt);
    } else if (hasB(e, 'charge')) {
      moveEnemy(e, ux, uy, sp, dt);
      e.chargeTimer -= dt;
      if (e.chargeTimer <= 0) { e.charging = 1.2; e.chargeTimer = 3 + Math.random() * 2.5; }
      if (e.charging > 0) {
        e.charging -= dt;
        moveEnemy(e, ux, uy, sp * 1.5, dt);
      }
    } else if (hasB(e, 'podium')) {
      moveEnemy(e, ux, uy, sp, dt);
      e.spawnTimer -= dt;
      if (e.spawnTimer <= 0) {
        e.spawnTimer = 6;
        for (var b = 0; b < 3; b++) {
          var a = Math.random() * Math.PI * 2;
          spawnEnemy('skinhead', e.x + Math.cos(a) * 60, e.y + Math.sin(a) * 60);
        }
      }
    } else {
      moveEnemy(e, ux, uy, sp, dt);
    }

    /* separation */
    for (var j = i - 1; j >= 0; j--) {
      var o = enemies[j];
      var ddx = o.x - e.x, ddy = o.y - e.y;
      var md = e.r + o.r;
      var dd = Math.sqrt(ddx * ddx + ddy * ddy);
      if (dd < md && dd > 0.01) {
        var push = (md - dd) * 0.4;
        e.x -= ddx / dd * push; e.y -= ddy / dd * push;
        o.x += ddx / dd * push; o.y += ddy / dd * push;
      }
    }

    /* contact damage: suit buffs and paint accuracy debuff apply here */
    if (!e.disguised && dist < e.r + player.r && player.iframe <= 0) {
      var dmg = Math.max(1, e.def.damage * buffM.dmg * enemyDebuffMul(e) - player.stats.armor);
      player.hp -= dmg;
      player.iframe = CFG.world.iframeTime;
      damageFlash = 0.35;
      shake = 4;
      sfx('hurt');
      burst(player.x, player.y, CFG.palette.hp, 6, 70);
      e.x -= ux * CFG.world.hitWander;
      e.y -= uy * CFG.world.hitWander;
      if (player.hp <= 0) {
        player.hp = 0;
        endRun('death');
        return;
      }
    }
  }

  /* waves */
  for (var wi = 0; wi < CFG.waves.schedule.length; wi++) {
    var wd = CFG.waves.schedule[wi];
    if (time >= wd.at) {
      waveTimers[wi] = (waveTimers[wi] || 0) - dt;
      if (waveTimers[wi] <= 0) {
        waveTimers[wi] = wd.every;
        spawnWave(wd);
      }
    }
  }
  spawnBosses();
  syncKettleZones();

  S.enemies = enemies.length;

  /* particles */
  for (var pi = particles.length - 1; pi >= 0; pi--) {
    var pt = particles[pi];
    pt.t += dt;
    if (pt.t >= pt.life) { particles.splice(pi, 1); continue; }
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= 0.92; pt.vy *= 0.92;
  }

  S.player = { x: player.x, y: player.y, hp: player.hp, maxhp: player.maxhp };
  if (time > 600) endRun('victory');
}

/* ------------------------------------------------ drawing */
function worldX(x) { return x - camX; }
function worldY(y) { return y - camY; }

function drawTitle() {
  var c = ctx;
  c.fillStyle = CFG.palette.bg;
  c.fillRect(0, 0, VW, VH);

  c.strokeStyle = CFG.palette.groundLine;
  c.lineWidth = 1;
  var g = 64;
  var off = (time * 6) % g;
  for (var x = off; x < VW; x += g) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, VH); c.stroke(); }
  for (var y = off; y < VH; y += g) { c.beginPath(); c.moveTo(0, y); c.lineTo(VW, y); c.stroke(); }

  var cx = VW / 2, cy = VH * 0.40;

  // two flags, black and red
  drawFlag(cx - 74, cy - 58, -0.14, CFG.palette.white);
  drawFlag(cx + 30, cy - 58, 0.12, CFG.palette.red);

  // three arrows pointing down-left
  for (var i = 0; i < 3; i++) {
    drawArrowDownLeft(cx - 34 + i * 32, cy + 42 + i * 30, 44 + i * 8, i === 0 ? CFG.palette.red : CFG.palette.white);
  }

  c.textAlign = 'center';
  c.fillStyle = CFG.palette.white;
  c.font = '700 ' + Math.min(52, VW * 0.11) + 'px system-ui, sans-serif';
  c.fillText('ANTIFA', cx, cy + 186);
  c.fillStyle = CFG.palette.red;
  c.font = '700 ' + Math.min(34, VW * 0.065) + 'px system-ui, sans-serif';
  c.fillText('SURVIVORS', cx, cy + 224);

  var pulse = 0.55 + 0.45 * Math.sin(time * 4);
  c.globalAlpha = pulse;
  c.fillStyle = CFG.palette.white;
  c.font = '400 15px system-ui, sans-serif';
  c.fillText('PRESS ENTER / SPACE  —  OR TAP ANYWHERE', cx, cy + 272);
  c.globalAlpha = 1;

  c.fillStyle = 'rgba(242,239,232,0.45)';
  c.font = '300 12px system-ui, sans-serif';
  c.fillText('WASD / arrows to move — the bat swings itself', cx, cy + 300);
  c.textAlign = 'left';
}

function drawFlag(x, y, tilt, col) {
  var c = ctx;
  c.save();
  c.translate(x, y);
  c.rotate(tilt);
  c.strokeStyle = '#8a8378';
  c.lineWidth = 3;
  c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 95); c.stroke();
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(0, 4);
  c.quadraticCurveTo(30, -6, 62, 6);
  c.lineTo(62, 40);
  c.quadraticCurveTo(30, 30, 0, 44);
  c.closePath();
  c.fill();
  c.restore();
}

function drawArrowDownLeft(x, y, len, col) {
  var c = ctx;
  c.save();
  c.translate(x, y);
  c.rotate(Math.PI * 0.75);
  c.strokeStyle = col;
  c.lineWidth = 8;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-len / 2, 0); c.lineTo(len / 2, 0);
  c.stroke();
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(len / 2, 0);
  c.lineTo(len / 2 - 16, -10);
  c.lineTo(len / 2 - 10, 0);
  c.lineTo(len / 2 - 16, 10);
  c.closePath();
  c.fill();
  c.restore();
}

function drawDecoFlag(x, y) {
  var c = ctx;
  c.save();
  c.translate(x, y);
  c.fillStyle = CFG.palette.allyBlack;
  c.fillRect(-4, 0, 8, 70);
  c.fillStyle = CFG.palette.allyFlag;
  c.beginPath();
  c.moveTo(4, 2); c.lineTo(58, 10); c.lineTo(58, 40); c.lineTo(4, 44);
  c.closePath(); c.fill();
  c.restore();
}

function drawEnemy(e) {
  var c = ctx;
  var x = worldX(e.x), y = worldY(e.y);
  if (x < -60 || x > VW + 60 || y < -60 || y > VH + 60) return;
  /* disguised nipsters wear the crowd colors: indistinguishable until they act */
  var col = e.hitFlash > 0 ? '#ffffff' : (e.disguised ? CFG.bystanders.color : e.def.color);
  var r = e.r;

  /* round 5: elites carry a gold ring so they stand out in the horde */
  if (e.isElite) {
    c.strokeStyle = '#ffd24a';
    c.lineWidth = 3;
    c.beginPath(); c.arc(x, y, r + 4, 0, Math.PI * 2); c.stroke();
    c.globalAlpha = 0.3 + Math.sin(time * 6 + e.uid) * 0.15;
    c.strokeStyle = '#ff7a1e';
    c.lineWidth = 2;
    c.beginPath(); c.arc(x, y, r + 9, 0, Math.PI * 2); c.stroke();
    c.globalAlpha = 1;
  }

  c.fillStyle = col;
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  c.fillStyle = CFG.palette.enemyDark;
  c.fillRect(x - r * 0.8, y + r * 0.5, r * 0.5, r * 0.7);
  c.fillRect(x + r * 0.3, y + r * 0.5, r * 0.5, r * 0.7);
  c.fillStyle = e.disguised ? CFG.bystanders.skin : (e.def.skin || CFG.palette.enemySkin);
  c.beginPath(); c.arc(x, y - r * 0.8, r * 0.55, 0, Math.PI * 2); c.fill();
  if (!e.disguised) {
    c.strokeStyle = 'rgba(0,0,0,0.3)';
    c.lineWidth = 2;
    c.beginPath(); c.arc(x, y - r * 0.85, r * 0.4, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
  }
  if (e.revealBurstT > 0) {
    /* the moment of reveal: a magenta flash ring */
    var rr = 1 - e.revealBurstT / 0.8;
    c.strokeStyle = 'rgba(200,40,60,' + (0.8 * (1 - rr)) + ')';
    c.lineWidth = 3;
    c.beginPath(); c.arc(x, y, r + rr * 26, 0, Math.PI * 2); c.stroke();
  }

  if (e.id === 'torchbearer') {
    /* torch: stick + flame */
    c.strokeStyle = '#8b5e34';
    c.lineWidth = 3;
    c.beginPath(); c.moveTo(x + r * 0.8, y - r * 0.2); c.lineTo(x + r * 1.5, y - r * 1.4); c.stroke();
    var flick = Math.sin(time * 18 + e.uid) * 1.5;
    c.fillStyle = '#ff9a1f';
    c.beginPath(); c.arc(x + r * 1.5, y - r * 1.6 + flick, 5, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ffd24a';
    c.beginPath(); c.arc(x + r * 1.5, y - r * 1.7 + flick, 2.5, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,154,31,0.15)';
    c.beginPath(); c.arc(x + r * 1.2, y - r, r * 2.2, 0, Math.PI * 2); c.fill();
  } else if (e.id === 'troll') {
    /* tusks + hunched back crest */
    c.strokeStyle = '#e8e6df';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x - r * 0.3, y - r * 0.5); c.lineTo(x - r * 0.45, y - r * 1.0);
    c.moveTo(x + r * 0.3, y - r * 0.5); c.lineTo(x + r * 0.45, y - r * 1.0);
    c.stroke();
    c.fillStyle = '#3f7f1f';
    c.beginPath();
    c.moveTo(x - r * 0.7, y - r * 0.6);
    c.lineTo(x, y - r * 1.6);
    c.lineTo(x + r * 0.7, y - r * 0.6);
    c.closePath(); c.fill();
  } else if (e.id === 'suit') {
    /* tanky suit: dark suit jacket + tie, buff aura ring */
    c.fillStyle = '#232733';
    c.beginPath();
    c.moveTo(x - r * 0.9, y - r * 0.3);
    c.lineTo(x - r * 0.7, y + r * 0.9);
    c.lineTo(x + r * 0.7, y + r * 0.9);
    c.lineTo(x + r * 0.9, y - r * 0.3);
    c.closePath(); c.fill();
    c.fillStyle = '#e8e6df';
    c.beginPath(); c.moveTo(x, y - r * 0.2); c.lineTo(x - r * 0.25, y + r * 0.3); c.lineTo(x + r * 0.25, y + r * 0.3); c.closePath(); c.fill();
    c.fillStyle = '#b32633';
    c.fillRect(x - 1.5, y + r * 0.1, 3, r * 0.7);
    /* buff aura pulse */
    var br = e.def.buff.radius;
    var balpha = 0.10 + Math.sin(time * 2 + e.uid) * 0.05;
    c.strokeStyle = 'rgba(90,140,220,' + balpha + ')';
    c.lineWidth = 2;
    c.beginPath(); c.arc(x, y, br, 0, Math.PI * 2); c.stroke();
  } else if (e.id === 'propagandist') {
    /* megaphone raised + held sign */
    c.fillStyle = '#2b2140';
    c.fillRect(x - r * 0.9, y + r * 0.1, r * 1.8, r * 0.6);
    c.fillStyle = '#8f7fd0';
    c.beginPath();
    c.moveTo(x + r * 0.3, y - r * 0.8);
    c.lineTo(x + r * 1.3, y - r * 1.3);
    c.lineTo(x + r * 1.3, y - r * 0.3);
    c.closePath(); c.fill();
    /* sign held up */
    c.fillStyle = '#e8e6df';
    c.fillRect(x - r * 1.4, y - r * 1.5, r * 1.1, r * 0.8);
    c.fillStyle = '#b32633';
    c.fillRect(x - r * 1.3, y - r * 1.4, r * 0.9, r * 0.2);
    c.fillRect(x - r * 1.3, y - r * 1.1, r * 0.7, r * 0.2);
  } else if (e.id === 'kettle') {
    /* blockade kettle: metal pot with hot steam */
    c.fillStyle = '#6b7280';
    c.beginPath();
    c.moveTo(x - r * 0.9, y - r * 0.2);
    c.lineTo(x - r * 0.7, y + r * 0.8);
    c.lineTo(x + r * 0.7, y + r * 0.8);
    c.lineTo(x + r * 0.9, y - r * 0.2);
    c.closePath(); c.fill();
    c.fillStyle = '#8b93a1';
    c.fillRect(x - r * 1.0, y - r * 0.35, r * 2.0, r * 0.2);
    /* steam */
    for (var st = 0; st < 3; st++) {
      var sty = y - r * 0.7 - ((time * 25 + st * 8 + e.uid) % 14);
      var stx = x + Math.sin(time * 3 + st) * r * 0.3;
      c.fillStyle = 'rgba(220,225,230,0.25)';
      c.beginPath(); c.arc(stx, sty, r * 0.22, 0, Math.PI * 2); c.fill();
    }
  }

  /* smoke-effect indicator: fogged enemies get a grey wash */
  if (e.smoked) {
    c.fillStyle = 'rgba(200,200,210,0.28)';
    c.beginPath(); c.arc(x, y, r * 1.2, 0, Math.PI * 2); c.fill();
  }

  if (e.hp < e.maxhp) {
    var w = r * 2.2;
    c.fillStyle = 'rgba(0,0,0,0.5)';
    c.fillRect(x - w / 2, y - r - 12, w, 4);
    c.fillStyle = CFG.palette.hp;
    c.fillRect(x - w / 2, y - r - 12, w * (e.hp / e.maxhp), 4);
  }
}

function drawPlayer() {
  var c = ctx;
  var x = worldX(player.x), y = worldY(player.y);

  if (player.iframe > 0 && Math.floor(player.iframe * 12) % 2 === 0) c.globalAlpha = 0.45;

  c.fillStyle = 'rgba(0,0,0,0.4)';
  c.beginPath(); c.ellipse(x, y + 12, 12, 5, 0, 0, Math.PI * 2); c.fill();

  c.fillStyle = '#15171c';
  c.fillRect(x - 8, y + 2, 6, 12);
  c.fillRect(x + 2, y + 2, 6, 12);

  c.fillStyle = CFG.palette.playerHood;
  c.beginPath();
  c.moveTo(x - 11, y + 6);
  c.quadraticCurveTo(x - 13, y - 12, x, y - 13);
  c.quadraticCurveTo(x + 13, y - 12, x + 11, y + 6);
  c.closePath();
  c.fill();

  c.fillStyle = CFG.palette.playerScarf;
  c.fillRect(x - 10, y - 12, 20, 5);
  c.beginPath();
  c.moveTo(x + 6, y - 8); c.lineTo(x + 14, y + 6); c.lineTo(x + 8, y + 7); c.closePath();
  c.fill();

  c.fillStyle = CFG.palette.playerMask;
  c.beginPath(); c.arc(x, y - 20, 9, 0, Math.PI * 2); c.fill();
  c.fillStyle = CFG.palette.red;
  c.fillRect(x - 9, y - 25, 18, 4);
  c.fillStyle = '#e8e6df';
  c.fillRect(x - 5, y - 20, 3, 2);
  c.fillRect(x + 2, y - 20, 3, 2);

  c.globalAlpha = 1;

  if (swingFX > 0) {
    var def = CFG.weapons.bat;
    var prog = 1 - Math.max(0, swingFX) / def.swingTime;
    var spread = def.arc * player.stats.area;
    var a0 = swingAngle - spread / 2, a1 = swingAngle + spread / 2;
    var cur = a0 + (a1 - a0) * prog;
    c.save();
    c.strokeStyle = 'rgba(242,239,232,0.5)';
    c.lineWidth = 5;
    c.beginPath();
    c.arc(x, y, def.reach * player.stats.area, a0, cur);
    c.stroke();
    c.strokeStyle = '#b98a4e';
    c.lineWidth = 7;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x + Math.cos(cur) * 14, y + Math.sin(cur) * 14);
    c.lineTo(x + Math.cos(cur) * def.reach * player.stats.area, y + Math.sin(cur) * def.reach * player.stats.area);
    c.stroke();
    c.restore();
  }
}

function levelupCardRect(i) {
  var cw = Math.min(210, (VW - 60) / 3), ch = 150;
  var total = cw * 3 + 40;
  return { x: VW / 2 - total / 2 + i * (cw + 20), y: VH / 2 - ch / 2, w: cw, h: ch };
}

function drawLevelup() {
  var c = ctx;
  c.fillStyle = 'rgba(5,5,8,0.75)';
  c.fillRect(0, 0, VW, VH);
  c.textAlign = 'center';
  c.fillStyle = CFG.palette.red;
  c.font = '700 30px system-ui, sans-serif';
  c.fillText('LEVEL UP — PICK ONE', VW / 2, VH / 2 - 130);

  for (var i = 0; i < 3; i++) {
    var u = levelupChoices && levelupChoices[i];
    if (!u) continue;
    var r = levelupCardRect(i);
    c.fillStyle = '#12141a';
    c.fillRect(r.x, r.y, r.w, r.h);
    c.strokeStyle = CFG.palette.white;
    c.lineWidth = 2;
    c.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    c.fillStyle = CFG.palette.white;
    c.font = '700 15px system-ui, sans-serif';
    var lines = wrap(u.name, r.w - 20);
    for (var li = 0; li < lines.length; li++) c.fillText(lines[li], r.x + r.w / 2, r.y + 40 + li * 20);
    c.fillStyle = 'rgba(242,239,232,0.55)';
    c.font = '400 12px system-ui, sans-serif';
    c.fillText(describeUpgrade(u), r.x + r.w / 2, r.y + r.h - 40);
    c.fillStyle = CFG.palette.xp;
    c.font = '700 13px system-ui, sans-serif';
    c.fillText('[' + (i + 1) + ']', r.x + r.w / 2, r.y + r.h - 14);
  }
  c.textAlign = 'left';
}

function wrap(t, max) {
  var words = String(t).split(' ');
  var lines = [], cur = '';
  for (var i = 0; i < words.length; i++) {
    var next = cur ? cur + ' ' + words[i] : words[i];
    if (next.length * 8 > max && cur) { lines.push(cur); cur = words[i]; }
    else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

function describeUpgrade(u) {
  if (u.type === 'weapon') {
    if (u.stat === 'new') {
      var nd = CFG.weapons[u.weapon];
      if (nd && NEW_WEAPON_BLURBS[nd.kind]) return NEW_WEAPON_BLURBS[nd.kind];
      return 'New weapon';
    }
    if (u.stat === 'level') {
      var lv = player.weapons[u.weapon] ? player.weapons[u.weapon].level : 1;
      return u.name + ' → LV ' + (lv + 1);
    }
    return 'Weapon upgrade';
  }
  if (u.type === 'passive') {
    var map = {
      toecaps: '+15% damage', shoes: '+12% move speed',
      mask: '+1 armor, slower targeting', affinity: '+1 projectile',
      adrenaline: '-12% cooldowns', spraypaint: '+20% area size'
    };
    return map[u.passive] || 'Passive bonus';
  }
  if (u.type === 'heal') return 'Heal ' + u.amount + ' HP';
  return 'Small stats boost';
}

/* one-line pitch per weapon kind, used in the level-up menu */
var NEW_WEAPON_BLURBS = {
  arc:  'crack wide: the bat hits every enemy in the swing',
  throw: 'lob bricks at the worst-toned scumbags',
  pool: 'molotov: burning ground where you stand',
  chain: 'lightning chains between every thug nearby',
  orbit: 'banners orbit you, striking whatever brushes past',
  aura:  'megaphone pulse: shockwave that repels and rattles',
  drop:  'paint bombs: splatter slows and softens the crowd',
  smoke: 'smoke screens blind their aiming',
  ally:  'solidarity: allies fight beside you',
  cdrAura: 'sound system: everything fires faster nearby',
  passive: 'flyer drops: weak enemies may flip sides when killed',
  strike: 'flare: a mark falls on whoever you least expect'
};

function drawEnded() {
  var c = ctx;
  c.fillStyle = 'rgba(5,5,8,0.8)';
  c.fillRect(0, 0, VW, VH);
  c.textAlign = 'center';
  c.font = '700 34px system-ui, sans-serif';
  if (S.ended === 'victory') {
    c.fillStyle = CFG.palette.xp;
    c.fillText('THE STREET IS HELD', VW / 2, VH / 2 - 60);
  } else {
    c.fillStyle = CFG.palette.red;
    c.fillText('THE FRONT FELL', VW / 2, VH / 2 - 60);
  }
  c.fillStyle = CFG.palette.white;
  c.font = '600 16px system-ui, sans-serif';
  c.fillText('kills ' + killCount + '   level ' + player.level + '   time ' + Math.floor(time) + 's', VW / 2, VH / 2 - 10);
  c.fillStyle = 'rgba(242,239,232,0.7)';
  c.font = '400 14px system-ui, sans-serif';
  c.fillText('tap or press enter — rise again', VW / 2, VH / 2 + 30);
  c.textAlign = 'left';
}

function drawHUD() {
  var c = ctx;

  var bw = Math.min(320, (VW - 24) * 0.55), bh = 16, bx = 12, by = 12;
  c.fillStyle = CFG.palette.hpBg;
  c.fillRect(bx, by, bw, bh);
  var frac = Math.max(0, player.hp / player.maxhp);
  c.fillStyle = frac > 0.3 ? CFG.palette.hp : '#ff5348';
  c.fillRect(bx, by, bw * frac, bh);
  c.strokeStyle = 'rgba(242,239,232,0.5)';
  c.lineWidth = 1;
  c.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
  c.fillStyle = CFG.palette.white;
  c.font = '600 11px system-ui, sans-serif';
  c.textAlign = 'left';
  c.fillText('HP ' + Math.ceil(player.hp) + ' / ' + player.maxhp, bx + 4, by + 12);

  var xx = bx + bw + 16, xw = Math.max(80, VW - xx - 140);
  c.fillStyle = 'rgba(255,255,255,0.08)';
  c.fillRect(xx, by + 2, xw, 12);
  c.fillStyle = CFG.palette.xp;
  c.fillRect(xx, by + 2, xw * Math.min(1, xpGot / xpNeed), 12);

  c.fillStyle = CFG.palette.white;
  c.font = '600 13px system-ui, sans-serif';
  c.fillText('LV ' + player.level, xx + 2, by + 28);
  var t = time;
  var mm = Math.floor(t / 60), ss = Math.floor(t % 60);
  c.fillText((mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss, xx + 50, by + 28);
  c.fillText('kills ' + killCount, xx + 120, by + 28);

  var b = soundButtonRect();
  c.fillStyle = 'rgba(255,255,255,0.08)';
  c.fillRect(b.x, b.y, b.w, b.h);
  c.strokeStyle = 'rgba(242,239,232,0.4)';
  c.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
  c.fillStyle = S.audio.muted ? 'rgba(242,239,232,0.25)' : CFG.palette.white;
  c.font = '600 12px system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText(S.audio.muted ? 'SOUND OFF' : 'SOUND ON', b.x + b.w / 2, b.y + 24);
  c.textAlign = 'left';

  if (joy.active) {
    c.strokeStyle = 'rgba(242,239,232,0.35)';
    c.lineWidth = 2;
    c.beginPath(); c.arc(joy.ox, joy.oy, 44, 0, Math.PI * 2); c.stroke();
    var ddx = joy.x - joy.ox, ddy = joy.y - joy.oy;
    var dm = Math.sqrt(ddx * ddx + ddy * ddy);
    if (dm > 44) { ddx = ddx / dm * 44; ddy = ddy / dm * 44; }
    c.fillStyle = 'rgba(242,239,232,0.6)';
    c.beginPath(); c.arc(joy.ox + ddx, joy.oy + ddy, 18, 0, Math.PI * 2); c.fill();
  }

  if (toastTime > 0) {
    c.globalAlpha = Math.min(1, toastTime);
    c.fillStyle = CFG.palette.red;
    c.font = '700 26px system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText(toastText, VW / 2, VH * 0.25);
    c.globalAlpha = 1;
    c.textAlign = 'left';
  }

  if (S.mode === 'levelup') drawLevelup();
  if (S.mode === 'ended') drawEnded();
}

function drawWorld() {
  var c = ctx;
  c.fillStyle = CFG.palette.bg;
  c.fillRect(0, 0, VW, VH);

  camX = player.x - VW / 2;
  camY = player.y - VH / 2;
  if (camX < 0) camX = 0;
  if (camX > CFG.world.w - VW) camX = Math.max(0, CFG.world.w - VW);
  if (camY < 0) camY = 0;
  if (camY > CFG.world.h - VH) camY = Math.max(0, CFG.world.h - VH);
  if (shake > 0) {
    camX += (Math.random() - 0.5) * shake;
    camY += (Math.random() - 0.5) * shake;
  }

  c.fillStyle = CFG.palette.ground;
  c.fillRect(0, 0, VW, VH);
  c.strokeStyle = CFG.palette.groundLine;
  c.lineWidth = 1;
  var g = 80;
  var ox = ((-camX % g) + g) % g, oy = ((-camY % g) + g) % g;
  for (var x = ox; x < VW; x += g) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, VH); c.stroke(); }
  for (var y = oy; y < VH; y += g) { c.beginPath(); c.moveTo(0, y); c.lineTo(VW, y); c.stroke(); }

  c.strokeStyle = 'rgba(200,40,60,0.35)';
  c.lineWidth = 3;
  c.strokeRect(-camX, -camY, CFG.world.w, CFG.world.h);

  c.globalAlpha = 0.25;
  drawDecoFlag(worldX(60), worldY(60));
  drawDecoFlag(worldX(CFG.world.w - 120), worldY(CFG.world.h - 110));
  c.globalAlpha = 1;

  /* round 3: zones underfoot */
  for (var zi = 0; zi < zones.length; zi++) {
    var z = zones[zi];
    var zx = worldX(z.x), zy = worldY(z.y);
    if (z.kind === 'paint') {
      var alpha = 0.32 + Math.sin(z.t * 3) * 0.06;
      c.fillStyle = 'rgba(193,18,31,' + alpha + ')';
      c.beginPath(); c.arc(zx, zy, z.r, 0, Math.PI * 2); c.fill();
      /* splatter blobs around the edge */
      c.fillStyle = 'rgba(216,39,51,' + (alpha * 0.8) + ')';
      for (var sb = 0; sb < 5; sb++) {
        var sa = (sb / 5) * Math.PI * 2 + z.x;
        c.beginPath();
        c.arc(zx + Math.cos(sa) * z.r * 0.75, zy + Math.sin(sa) * z.r * 0.75, z.r * 0.22, 0, Math.PI * 2);
        c.fill();
      }
    } else if (z.kind === 'smoke') {
      var sa2 = 0.30 + Math.sin(z.t * 2.5) * 0.08;
      var gr = c.createRadialGradient(zx, zy, z.r * 0.2, zx, zy, z.r);
      gr.addColorStop(0, 'rgba(220,220,230,' + sa2 + ')');
      gr.addColorStop(1, 'rgba(160,160,180,0)');
      c.fillStyle = gr;
      c.beginPath(); c.arc(zx, zy, z.r, 0, Math.PI * 2); c.fill();
      /* drifting puffs */
      for (var pf = 0; pf < 7; pf++) {
        var pa = (pf / 7) * Math.PI * 2 + z.x * 0.1 + z.t * 0.8;
        var pr2 = z.r * (0.28 + 0.12 * Math.sin(z.t * 2 + pf));
        c.fillStyle = 'rgba(205,205,215,0.20)';
        c.beginPath();
        c.arc(zx + Math.cos(pa) * z.r * 0.55, zy + Math.sin(pa) * z.r * 0.55, pr2, 0, Math.PI * 2);
        c.fill();
      }
    } else if (z.kind === 'kettle') {
      /* blockade field: picket fence ring */
      c.strokeStyle = 'rgba(151,145,133,0.55)';
      c.lineWidth = 2;
      c.setLineDash([6, 5]);
      c.beginPath(); c.arc(zx, zy, z.r, 0, Math.PI * 2); c.stroke();
      c.setLineDash([]);
      c.fillStyle = 'rgba(151,145,133,0.10)';
      c.beginPath(); c.arc(zx, zy, z.r, 0, Math.PI * 2); c.fill();
    }
  }

  /* neutral crowd: indistinguishable from the canopy below */
  for (var bd = 0; bd < bystanders.length; bd++) {
    var bo = bystanders[bd];
    c.fillStyle = CFG.bystanders.color;
    c.beginPath(); c.arc(worldX(bo.x), worldY(bo.y), bo.r, 0, Math.PI * 2); c.fill();
    c.fillStyle = CFG.bystanders.skin;
    c.beginPath(); c.arc(worldX(bo.x), worldY(bo.y) - bo.r * 0.8, bo.r * 0.55, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.18)';
    c.fillRect(worldX(bo.x) - bo.r * 0.8, worldY(bo.y) + bo.r * 0.5, bo.r * 0.5, bo.r * 0.7);
  }

  /* megaphone aura ring (visual only, around player) */
  if (player.weapons.megaphone && player.weapons.megaphone.timer > 0) {
    var ra = 0.10 + 0.15 * (player.weapons.megaphone.timer / Math.max(0.2, weaponCooldown(CFG.weapons.megaphone, player.weapons.megaphone.level)));
    c.strokeStyle = 'rgba(245,179,66,' + ra + ')';
    c.lineWidth = 3;
    var pr3 = weaponDamage(CFG.weapons.megaphone, player.weapons.megaphone.level) * weaponAreaMul(CFG.weapons.megaphone, player.weapons.megaphone.level);
    c.beginPath(); c.arc(worldX(player.x), worldY(player.y), CFG.weapons.megaphone.radius * weaponAreaMul(CFG.weapons.megaphone, player.weapons.megaphone.level), 0, Math.PI * 2); c.stroke();
  }

  /* orbiting banners (drawn above enemies) */
  if (banners.length && banners[0]) {
    var bwid = banners[0].wid;
    var bdef = CFG.weapons[bwid];
    if (bdef) {
      for (var bi = 0; bi < banners.length; bi++) {
        var bn = banners[bi];
        var bpx = worldX(bn.x), bpy = worldY(bn.y);
        c.save();
        c.translate(bpx, bpy);
        c.rotate(Math.sin(bn.a + bannerAngle) * 0.15);
        /* pole */
        c.fillStyle = '#3c2b22';
        c.fillRect(-2, -22, 4, 30);
        /* flag */
        c.fillStyle = bdef.id === 'banner' ? '#7a1f2b' : '#b32633';
        c.beginPath();
        c.moveTo(2, -22);
        c.lineTo(26 + Math.sin(bannerAngle * 3) * 3, -18);
        c.lineTo(22 + Math.sin(bannerAngle * 3 + 1) * 2, -6);
        c.lineTo(2, -2);
        c.closePath();
        c.fill();
        c.restore();
      }
    }
  }

  /* allied bloc: fighters in crowd-grey with a solidarity band */
  for (var ai2 = 0; ai2 < allies.length; ai2++) {
    var al = allies[ai2];
    var alph = worldX(al.x), alph2 = worldY(al.y);
    if (alph < -40 || alph > VW + 40 || alph2 < -40 || alph2 > VH + 40) continue;
    c.fillStyle = 'rgba(141,143,152,0.35)';
    c.beginPath(); c.arc(alph, alph2, al.r + 5, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#8d8f98';
    c.beginPath(); c.arc(alph, alph2, al.r, 0, Math.PI * 2); c.fill();
    c.fillStyle = CFG.bystanders.skin;
    c.beginPath(); c.arc(alph, alph2 - al.r * 0.8, al.r * 0.55, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#b32633';
    c.fillRect(alph - al.r * 0.9, alph2 - 2, al.r * 1.8, 4);
    /* hp sliver: how much longer the ally holds */
    var hpf = Math.max(0, al.hp / al.maxhp);
    c.fillStyle = 'rgba(0,0,0,0.5)';
    c.fillRect(alph - 9, alph2 - al.r - 8, 18, 3);
    c.fillStyle = hpf > 0.4 ? '#8fce5f' : '#d8342c';
    c.fillRect(alph - 9, alph2 - al.r - 8, 18 * hpf, 3);
  }

  /* sound system aura: speaker ring pulsing around the player */
  if (player.weapons.sound) {
    var sndL = player.weapons.sound.level;
    var sndR = CFG.weapons.sound.radius * weaponAreaMul(CFG.weapons.sound, sndL);
    var pulse = 0.5 + 0.5 * Math.sin(time * 4);
    c.strokeStyle = 'rgba(63,199,232,' + (0.20 + 0.14 * pulse) + ')';
    c.lineWidth = 2;
    c.beginPath(); c.arc(worldX(player.x), worldY(player.y), sndR, 0, Math.PI * 2); c.stroke();
    var pulse2 = (time * 1.2) % 1;
    c.strokeStyle = 'rgba(63,199,232,' + (0.25 * (1 - pulse2)) + ')';
    c.beginPath(); c.arc(worldX(player.x), worldY(player.y), sndR * pulse2, 0, Math.PI * 2); c.stroke();
  }

  for (var eI = 0; eI < enemies.length; eI++) drawEnemy(enemies[eI]);

  /* XP gems */
  for (var gi = 0; gi < gems.length; gi++) {
    var gm = gems[gi];
    var bob = Math.sin(gm.t * 5 + gi) * 2;
    var ga = 0.75 + Math.sin(gm.t * 6) * 0.25;
    c.globalAlpha = ga;
    c.fillStyle = CFG.palette.xp;
    c.beginPath();
    c.moveTo(worldX(gm.x), worldY(gm.y) - gm.r + bob);
    c.lineTo(worldX(gm.x) + gm.r * 0.8, worldY(gm.y) + bob);
    c.lineTo(worldX(gm.x), worldY(gm.y) + gm.r + bob);
    c.lineTo(worldX(gm.x) - gm.r * 0.8, worldY(gm.y) + bob);
    c.closePath();
    c.fill();
    c.globalAlpha = 0.25 * ga;
    c.beginPath();
    c.arc(worldX(gm.x), worldY(gm.y) + bob, gm.r * 2, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
  }

  /* round 5: chests on the ground — little supply crates that pulse */
  for (var _ci = 0; _ci < chests.length; _ci++) {
    var ch = chests[_ci];
    var chA = 0.8 + Math.sin(time * 6 + _ci) * 0.2;
    c.globalAlpha = chA;
    /* crate body */
    c.fillStyle = '#8a5a2e';
    c.fillRect(worldX(ch.x) - 9, worldY(ch.y) - 7, 18, 14);
    /* lid + straps */
    c.fillStyle = '#a87038';
    c.fillRect(worldX(ch.x) - 11, worldY(ch.y) - 11, 22, 5);
    c.fillStyle = '#ffd24a';
    c.fillRect(worldX(ch.x) - 2, worldY(ch.y) - 7, 3, 14);
    /* glow ring */
    c.globalAlpha = 0.2 * chA;
    c.strokeStyle = '#ffd24a';
    c.lineWidth = 2;
    c.beginPath(); c.arc(worldX(ch.x), worldY(ch.y), 20 + Math.sin(time * 3 + _ci) * 2, 0, Math.PI * 2); c.stroke();
    c.globalAlpha = 1;
  }

  /* burning molotov pools */
  for (var pi3 = 0; pi3 < pools.length; pi3++) {
    var pl = pools[pi3];
    var plf = pl.t / pl.dur;
    var prr = pl.r * (0.85 + Math.sin(pl.t * 10) * 0.08);
    c.globalAlpha = 0.35 * (0.5 + 0.5 * (1 - plf));
    c.fillStyle = '#ff7a1e';
    c.beginPath(); c.arc(worldX(pl.x), worldY(pl.y), prr, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 0.5 * (1 - plf * 0.6);
    c.fillStyle = '#ffd24a';
    c.beginPath(); c.arc(worldX(pl.x), worldY(pl.y), prr * 0.5, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 1;
  }

  /* friendly projectiles: bricks (spinning), bottles (ballistic) */
  for (var pj = 0; pj < projectiles.length; pj++) {
    var pr3 = projectiles[pj];
    if (pr3.isBottle) {
      var podY = worldY(pr3.y) - pr3.z;
      c.fillStyle = '#79d16b';
      c.beginPath(); c.ellipse(worldX(pr3.x), podY, 5, 8, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ffd24a';
      c.fillRect(worldX(pr3.x) - 1, podY - 13, 2, 5);
    } else {
      c.save();
      c.translate(worldX(pr3.x), worldY(pr3.y));
      c.rotate(pr3.spin);
      c.fillStyle = '#b34a34';
      c.fillRect(-5, -3, 10, 6);
      c.strokeStyle = 'rgba(0,0,0,0.35)';
      c.lineWidth = 1;
      c.beginPath(); c.moveTo(-2, -3); c.lineTo(-2, 3); c.moveTo(2, -3); c.lineTo(2, 3); c.stroke();
      c.restore();
    }
  }

  /* chains drawn as link lines from player to chain tip */
  for (var ci3 = 0; ci3 < chains.length; ci3++) {
    var ch3 = chains[ci3];
    c.strokeStyle = '#c8c8d2';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(worldX(player.x), worldY(player.y));
    c.lineTo(worldX(ch3.x), worldY(ch3.y));
    c.stroke();
    c.fillStyle = '#e8e8ee';
    c.beginPath(); c.arc(worldX(ch3.x), worldY(ch3.y), 6, 0, Math.PI * 2); c.fill();
  }

  /* enemy debuff projectiles: spinning purple canisters */
  for (var ep = 0; ep < enemyProjectiles.length; ep++) {
    var epj = enemyProjectiles[ep];
    c.save();
    c.translate(worldX(epj.x), worldY(epj.y));
    c.rotate(epj.spin);
    c.fillStyle = '#5b4a86';
    c.beginPath(); c.arc(0, 0, epj.r, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#9b8ac6';
    c.fillRect(-epj.r * 0.3, -epj.r * 0.9, epj.r * 0.6, epj.r * 0.4);
    c.fillStyle = '#b32633';
    c.fillRect(-epj.r, -1, epj.r * 2, 2);
    c.restore();
  }

  /* flare strikes: bright flashes where the flares landed */
  for (var ff = 0; ff < flareFlashes.length; ff++) {
    var fl = flareFlashes[ff];
    var ffp = fl.t / fl.life;
    var ffa = 1 - ffp;
    var fxr = 10 + ffp * 60;
    c.globalAlpha = ffa * 0.9;
    c.fillStyle = '#fff3b0';
    c.beginPath(); c.arc(worldX(fl.x), worldY(fl.y), Math.max(2, fxr * 0.5), 0, Math.PI * 2); c.fill();
    c.globalAlpha = ffa * 0.5;
    c.strokeStyle = '#ffd24a';
    c.lineWidth = 3;
    c.beginPath(); c.arc(worldX(fl.x), worldY(fl.y), fxr, 0, Math.PI * 2); c.stroke();
    c.globalAlpha = 1;
  }

  drawPlayer();

  for (var pI = 0; pI < particles.length; pI++) {
    var pt = particles[pI];
    var a = 1 - pt.t / pt.life;
    c.globalAlpha = a;
    c.fillStyle = pt.color;
    c.beginPath();
    c.arc(worldX(pt.x), worldY(pt.y), pt.size * (0.5 + a * 0.6), 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
  }

  if (damageFlash > 0) {
    c.fillStyle = 'rgba(216,52,44,' + (damageFlash * 0.35) + ')';
    c.fillRect(0, 0, VW, VH);
  }

  drawHUD();
}

/* ------------------------------------------------ main loop (fixed 60fps)
 * Primary driver is requestAnimationFrame. If the page goes hidden and rAF
 * stalls, a watchdog keeps the simulation at real time: hidden tabs are
 * allowed a bigger per-tick catch-up and a longer wall-clock clamp.
 */
var acc = 0, last = 0, lastRafTs = 0;
var DT = 1 / 60;
var STEP_MAX = 5;       // foreground clamp per frame
var STEP_MAX_HIDDEN = 80;
var CLAMP_HIDDEN = 1200;

function doSteps(nowMs) {
  if (!last) { last = nowMs; }
  var clamp = document.hidden ? CLAMP_HIDDEN : 250;
  var dtms = Math.min(clamp, nowMs - last);
  last = nowMs;
  if (nowMs > lastRafTs) lastRafTs = nowMs;
  if (S.mode === 'title') time += dtms / 1000;
  acc += dtms / 1000;
  var cap = document.hidden ? STEP_MAX_HIDDEN : STEP_MAX;
  var steps = 0;
  while (acc >= DT && steps < cap) {
    tick(DT);
    acc -= DT;
    steps++;
  }
  if (acc > DT * 2) acc = 0; // drop impossible backlog
}

function publishState() {
  S.kills = killCount;
  S.enemies = enemies.length;
  if (player) {
    S.player = { x: player.x, y: player.y, hp: player.hp, maxhp: player.maxhp,
                 debuffed: player.debuffT > 0, debuffT: player.debuffT || 0 };
    var wnames = [];
    var winfo = {};
    for (var wid in player.weapons) {
      if (CFG.weapons[wid]) {
        wnames.push(CFG.weapons[wid].name);
        winfo[wid] = { level: player.weapons[wid].level, maxLevel: CFG.weapons[wid].maxLevel || 8 };
      }
    }
    S.weapons = wnames;
    S.weaponInfo = winfo;
    S.gems = gems.length;
    S.pools = pools.length;
    S.projectiles = projectiles.length;
    S.chains = chains.length;
    S.banners = banners.length;
    S.zones = zones.length;
    S.enemyProjectiles = enemyProjectiles.length;
    S.chests = chests.length;
    S.chestsSpawned = S.chestsSpawned || 0;
    S.chestsOpened = S.chestsOpened || 0;
    S.evolutions = S.evolutions || [];
    var _elitesAlive = 0;
    for (var _eA = 0; _eA < enemies.length; _eA++) if (enemies[_eA].isElite) _elitesAlive++;
    S.elitesAlive = _elitesAlive;
    S.elitesSpawned = eliteSpawned;
    S.xp = { got: Math.round(xpGot), need: xpNeed };
    var counts = {};
    var smoked = 0, disguised = 0;
    for (var ei = 0; ei < enemies.length; ei++) {
      var eid = enemies[ei].id;
      counts[eid] = (counts[eid] || 0) + 1;
      if (enemies[ei].smoked) smoked++;
      if (enemies[ei].disguised) disguised++;
    }
    S.enemyCounts = counts;
    S.enemiesSmoked = smoked;
    S.enemiesDisguised = disguised;
    /* round 4 contract: neutral crowd, allied fighters, disguised nipsters */
    S.bystanders = bystanders.length;
    S.allies = allies.length;
    var nipHidden = 0, nipRevealed = 0;
    for (var ni = 0; ni < enemies.length; ni++) {
      if (enemies[ni].id !== 'nipster') continue;
      if (enemies[ni].disguised) nipHidden++;
      else nipRevealed++;
    }
    S.nipsters.hidden = nipHidden;
    S.nipsters.revealed = nipRevealed;
  }
  if (S.mode === 'title') S.elapsed = 0;
}

function render() {
  if (S.mode === 'title') drawTitle();
  else drawWorld();
}

function rafFrame(ts) {
  requestAnimationFrame(rafFrame);
  doSteps(ts);
  render();
  publishState();
}

/* watchdog: covers background tabs where rAF is throttled to ~1 Hz */
var lastWatchdog = 0;
setInterval(function () {
  var now = performance.now();
  if (now - lastRafTs <= 250) return; // rAF is healthy
  var steps = Math.min(STEP_MAX_HIDDEN, Math.max(1, Math.floor((now - lastRafTs) / 1000)));
  for (var i = 0; i < steps; i++) tick(DT);
  last = now;
  lastRafTs = now;
  lastWatchdog = now;
  publishState();
}, 400);

function init() {
  if (autoplayParam === '1') {
    S.autoplay = true;
    setTimeout(function () {
      if (S.mode === 'title') startRun();
    }, 800);
  }
  requestAnimationFrame(rafFrame);
}
init();

/* ------------------------------------------------ test hooks
 * Minimal harness handle so automated runs can inspect and manipulate the
 * live engine state (spawn/kill/schedule). Getters keep the references live
 * because resetRun() reassigns player and every run-array. */
window.game = window.game || {};
window.__game = {
  get state() { return S; },
  get enemies() { return enemies; },
  get bystanders() { return bystanders; },
  get allies() { return allies; },
  get player() { return player; },
  get cfg() { return CFG; },
  get chests() { return chests; },
  giveWeapon: function (w) { giveWeapon(w); recomputeStats(); },
  spawnEnemy: spawnEnemy,
  killEnemy: function (e) { if (e) doHitEnemy(e, 1e9, 0); },
  placePlayer: function (x, y) { player.x = x; player.y = y; },
  setHp: function (v) { player.hp = Math.max(0, Math.min(player.maxhp, v)); },
  tick: function (dt) { return tick(dt); },
  recomputeStats: function () { recomputeStats(); }
};

})();