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
var notifyQueue = [];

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
    weapons: { bat: { id: 'bat', level: 1, timer: 0, cooldown: 1 } },
    passives: {},
    stats: { damage: 1, speed: 1, area: 1, cooldown: 1, armor: 0, projectiles: 0 }
  };
  recomputeStats();
  enemies = [];
  particles = [];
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
  S.nipsters = { hidden: 0, revealed: 0 };
  if (audioCtx && !musicTimer) { startMusic(); }
  S.audio.playing = !!audioCtx;
}

/* ------------------------------------------------ audio */
var audioStarted = false;
var audioCtx = null;
var masterGain = null, musicTimer = null, musicStep = 0, noiseBuf = null;
var musicBPM = 182, musicMood = 'run';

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
  masterGain.gain.value = S.audio.muted ? 0 : 0.22;
  masterGain.connect(audioCtx.destination);
  if (!noiseBuf) {
    noiseBuf = audioCtx.createBuffer(1, Math.floor(audioCtx.sampleRate * 0.3), audioCtx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  var stepMs = (60 / musicBPM / 2) * 1000;
  musicStep = 0;
  musicTimer = setInterval(function () {
    if (S.audio.muted) return;
    playStep();
  }, stepMs);
}

function updateMusicMood() {
  musicBPM = (musicMood === 'boss') ? 198 : 182;
  if (musicTimer && audioCtx) {
    clearInterval(musicTimer);
    var stepMs = (60 / musicBPM / 2) * 1000;
    musicStep = 0;
    musicTimer = setInterval(function () {
      if (S.audio.muted) return;
      playStep();
    }, stepMs);
  }
}

var bassLine = [0, 0, 3, 0, 5, 0, 3, 2, 0, 0, 3, 5, 7, 5, 3, 2];
function playStep() {
  if (!audioCtx || !masterGain) return;
  var t = audioCtx.currentTime;
  var s = musicStep % 8;
  var rootHz = 82.4; // E2

  var o = audioCtx.createOscillator();
  o.type = 'square';
  var g = audioCtx.createGain();
  var semi = bassLine[musicStep % bassLine.length];
  o.frequency.value = rootHz * Math.pow(2, semi / 12);
  var d = 0.16;
  g.gain.setValueAtTime(0.35, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.connect(g); g.connect(masterGain);
  o.start(t); o.stop(t + d);

  if (s % 2 === 1) {
    var n = audioCtx.createBufferSource();
    n.buffer = noiseBuf;
    var ng = audioCtx.createGain();
    var hp = audioCtx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 6000;
    ng.gain.setValueAtTime(0.12, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    n.connect(hp); hp.connect(ng); ng.connect(masterGain);
    n.start(t); n.stop(t + 0.06);
  }
  if (s === 2 || s === 6) {
    var n2 = audioCtx.createBufferSource();
    n2.buffer = noiseBuf;
    var ng2 = audioCtx.createGain();
    var bp = audioCtx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1800;
    ng2.gain.setValueAtTime(0.28, t);
    ng2.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    n2.connect(bp); bp.connect(ng2); ng2.connect(masterGain);
    n2.start(t); n2.stop(t + 0.14);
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
function rollUpgrades() {
  var pool = [];
  var ids = Object.keys(CFG.upgrades);
  for (var i = 0; i < ids.length; i++) {
    var u = CFG.upgrades[ids[i]];
    var ok = true;
    if (u.type === 'weapon') {
      if (!player.weapons[u.weapon] || player.weapons[u.weapon].level >= 8) ok = false;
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

function applyUpgrade(u) {
  if (u.type === 'weapon') {
    var w = player.weapons[u.weapon];
    if (!w) return;
    w.level = Math.min(w.level + 1, 8);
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

function recomputeStats() {
  var st = player.stats;
  st.damage = 1; st.speed = 1; st.area = 1; st.cooldown = 1;
  st.armor = 0; st.projectiles = 0;
  if (player.passives.toecaps) st.damage += 0.15 * player.passives.toecaps;
  if (player.passives.shoes) st.speed += 0.12 * player.passives.shoes;
  if (player.passives.mask) st.armor = 1 * player.passives.mask;
  if (player.passives.adrenaline) st.cooldown -= 0.12 * player.passives.adrenaline;
  if (player.passives.affinity) st.projectiles += player.passives.affinity;
  if (st.cooldown < 0.45) st.cooldown = 0.45;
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
function spawnEnemy(typeId, x, y) {
  var def = CFG.enemies[typeId];
  if (!def) return null;
  if (enemies.length >= CFG.waves.maxEnemies) return null;
  var e = {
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
  enemies.push(e);
  return e;
}

function spawnWave(def) {
  if (enemies.length >= CFG.waves.maxEnemies) return;
  var types = def.types;
  for (var i = 0; i < def.n; i++) {
    var t = types[Math.floor(Math.random() * types.length)];
    var a = Math.random() * Math.PI * 2;
    var d = 480 + Math.random() * 220;
    var x = player.x + Math.cos(a) * d;
    var y = player.y + Math.sin(a) * d;
    x = Math.max(24, Math.min(CFG.world.w - 24, x));
    y = Math.max(24, Math.min(CFG.world.h - 24, y));
    if (t === 'troll') {
      for (var q = 0; q < 2; q++) {
        spawnEnemy('troll', x + (Math.random() - 0.5) * 40, y + (Math.random() - 0.5) * 40);
      }
    } else {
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
  e.hp -= dmg;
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
    gainXP(e.def.xp);
    if (e.def.boss) {
      S.bosses.defeated++;
      musicMood = 'run';
      updateMusicMood();
      notify('Boss defeated!');
      burst(e.x, e.y, '#ffd24a', 24, 140);
    }
  }
}

/* ------------------------------------------------ combat: weapons */
function updateWeapons(dt) {
  for (var wid in player.weapons) {
    var w = player.weapons[wid];
    var def = CFG.weapons[wid];
    if (!def) continue;
    w.timer -= dt;
    if (w.timer > 0) continue;
    w.timer = w.cooldown;
    if (def.kind === 'arc') {
      swingFX = def.swingTime;
      swingAngle = player.facing;
      var hits = 0;
      for (var i = enemies.length - 1; i >= 0; i--) {
        var e = enemies[i];
        if (e.disguised) continue;
        var dx = e.x - player.x, dy = e.y - player.y;
        var d2 = Math.sqrt(dx * dx + dy * dy);
        if (d2 > def.reach + e.r) continue;
        var ang = Math.atan2(dy, dx);
        if (angDiff(ang, player.facing) > def.arc / 2) continue;
        hits++;
        doHitEnemy(e, def.damage * player.stats.damage, def.knock);
        if (S.mode !== 'running') return; // died mid-swing
      }
      if (hits > 0) sfx('hit');
    }
  }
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
            if (u.stat === 'damage') w = CFG.autoplay.pickWeights.damage;
            else if (u.stat === 'cooldown') w = CFG.autoplay.pickWeights.cdr;
            else if (u.stat === 'reach') w = CFG.autoplay.pickWeights.area;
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
  var speed = player.speed * player.stats.speed;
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

  /* enemies */
  for (var i = enemies.length - 1; i >= 0; i--) {
    var e = enemies[i];
    var dx = player.x - e.x, dy = player.y - e.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var ux = dist > 0.001 ? dx / dist : 0, uy = dist > 0.001 ? dy / dist : 0;

    if (e.stagger > 0) e.stagger -= dt;
    if (e.hitFlash > 0) e.hitFlash -= dt;
    var sp = e.def.speed * (e.stagger > 0 ? 0.2 : 1);

    if (e.disguised) {
      e.revealTimer -= dt;
      if (e.revealTimer <= 0) {
        e.disguised = false;
        e.revealed = true;
        burst(e.x, e.y, e.def.color, 8, 90);
        notify('Nipster revealed!');
      } else {
        // wanders harmlessly among the crowd
        e.x += Math.cos(e.wanderA) * 20 * dt;
        e.y += Math.sin(e.wanderA) * 20 * dt;
        if (Math.random() < 0.006) e.wanderA = Math.random() * Math.PI * 2;
        continue;
      }
    }

    if (hasB(e, 'ranged')) {
      if (dist > 260) moveEnemy(e, ux, uy, sp, dt);
      else if (dist < 180) moveEnemy(e, -ux, -uy, sp, dt);
      e.shootTimer -= dt;
      if (e.shootTimer <= 0 && dist < 420) {
        e.shootTimer = 2.4;
        enemyShoot(e, ux, uy);
      }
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

    /* contact damage */
    if (!e.disguised && dist < e.r + player.r && player.iframe <= 0) {
      var dmg = Math.max(1, e.def.damage - player.stats.armor);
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
  var col = e.hitFlash > 0 ? '#ffffff' : (e.disguised ? '#7d7f88' : e.def.color);
  var r = e.r;

  c.fillStyle = col;
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  c.fillStyle = CFG.palette.enemyDark;
  c.fillRect(x - r * 0.8, y + r * 0.5, r * 0.5, r * 0.7);
  c.fillRect(x + r * 0.3, y + r * 0.5, r * 0.5, r * 0.7);
  c.fillStyle = e.disguised ? '#8b8d94' : (e.def.skin || CFG.palette.enemySkin);
  c.beginPath(); c.arc(x, y - r * 0.8, r * 0.55, 0, Math.PI * 2); c.fill();
  if (!e.disguised) {
    c.strokeStyle = 'rgba(0,0,0,0.3)';
    c.lineWidth = 2;
    c.beginPath(); c.arc(x, y - r * 0.85, r * 0.4, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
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
    if (u.stat === 'damage') return 'More bat damage';
    if (u.stat === 'cooldown') return 'Swings faster';
    return 'Longer reach';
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

  for (var eI = 0; eI < enemies.length; eI++) drawEnemy(enemies[eI]);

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
    S.player = { x: player.x, y: player.y, hp: player.hp, maxhp: player.maxhp };
    var wnames = [];
    for (var wid in player.weapons) {
      if (CFG.weapons[wid]) wnames.push(CFG.weapons[wid].name);
    }
    S.weapons = wnames;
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

})();