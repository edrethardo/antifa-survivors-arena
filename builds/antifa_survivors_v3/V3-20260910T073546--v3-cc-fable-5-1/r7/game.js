/* Antifa Survivors -- generic systems. All content comes from data.js. */
'use strict';
(function () {
  // ------------------------------------------------------------------ basics
  var STEP = 1 / 60;
  var LEVELUP_AUTOPICK = 12; // seconds before the highlighted level-up card is taken automatically
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var W = 1, H = 1, DPR = 1, ZOOM = 1, SAFE_TOP = 0, SAFE_BOTTOM = 0;
  var params = new URLSearchParams(window.location.search);
  var AUTOPLAY = params.get('autoplay') === '1';

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function len(x, y) { return Math.sqrt(x * x + y * y); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = (Math.random() * (i + 1)) | 0; var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function weightedPick(items, wf) {
    var tot = 0, i;
    for (i = 0; i < items.length; i++) tot += Math.max(0, wf(items[i]));
    var r = Math.random() * tot;
    for (i = 0; i < items.length; i++) { r -= Math.max(0, wf(items[i])); if (r <= 0) return items[i]; }
    return items[items.length - 1];
  }
  function fmtTime(t) { t = Math.floor(t); var m = Math.floor(t / 60), s = t % 60; return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s; }
  function angDiff(a, b) { var d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  function text(str, x, y, size, color, align, weight, base) {
    ctx.font = (weight || 'bold') + ' ' + size + 'px "Helvetica Neue", Arial, sans-serif';
    ctx.textAlign = align || 'left'; ctx.textBaseline = base || 'middle';
    ctx.fillStyle = color; ctx.fillText(str, x, y);
  }
  function outlinedText(str, x, y, size, fill, stroke, lw, align) {
    ctx.font = 'bold ' + size + 'px Impact, "Arial Black", "Helvetica Neue", Arial, sans-serif';
    ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.strokeText(str, x, y);
    ctx.fillStyle = fill; ctx.fillText(str, x, y);
  }

  function resize() {
    W = window.innerWidth || document.documentElement.clientWidth || 360;
    H = window.innerHeight || document.documentElement.clientHeight || 640;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ZOOM = clamp(Math.min(W, H) / 560, 0.7, 1.2);
    try {
      var cs = getComputedStyle(document.documentElement);
      SAFE_TOP = parseFloat(cs.getPropertyValue('--sat')) || 0;
      SAFE_BOTTOM = parseFloat(cs.getPropertyValue('--sab')) || 0;
    } catch (e) { SAFE_TOP = 0; SAFE_BOTTOM = 0; }
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });
  resize();

  // ------------------------------------------------------------------ data lookups
  var WEAPON_BY_ID = {}, ENEMY_BY_ID = {}, PASSIVE_BY_ID = {};
  WEAPONS.forEach(function (w) { WEAPON_BY_ID[w.id] = w; });
  ENEMIES.forEach(function (e) { ENEMY_BY_ID[e.id] = e; });
  PASSIVES.forEach(function (p) { PASSIVE_BY_ID[p.id] = p; });
  // waves inherit missing fields from the previous wave
  (function () {
    for (var i = 1; i < WAVES.length; i++) for (var k in WAVES[i - 1]) if (WAVES[i][k] === undefined) WAVES[i][k] = WAVES[i - 1][k];
  })();
  function xpFor(level) { return Math.min(XP_CURVE.cap, XP_CURVE.base + (level - 1) * XP_CURVE.perLevel); }

  // ------------------------------------------------------------------ input
  var keys = {};
  var joy = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0, dx: 0, dy: 0 };
  var JOY_R = 56;
  var mode = 'title';            // 'title' | 'running' | 'ended'
  var ended = false;             // false | 'death' | 'victory'
  var titleT = 0, endedT = 0, blinkT = 0;
  var audio = { playing: false, muted: false };
  var autoplay = AUTOPLAY;
  var G = null;                  // the current run
  var nextId = 1;

  function normKey(k) { return k.length === 1 ? k.toLowerCase() : k; }
  window.addEventListener('keydown', function (e) {
    var k = normKey(e.key);
    keys[k] = true;
    if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight' || k === ' ') e.preventDefault();
    if (!e.repeat) onKeyPress(k);
  });
  window.addEventListener('keyup', function (e) { keys[normKey(e.key)] = false; });
  window.addEventListener('blur', function () { keys = {}; });

  function toCanvas(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  if (window.PointerEvent) {
    canvas.addEventListener('pointerdown', function (e) { e.preventDefault(); var p = toCanvas(e); onPress(p.x, p.y, e.pointerId); });
    canvas.addEventListener('pointermove', function (e) { if (joy.active && e.pointerId === joy.id) { var p = toCanvas(e); onDrag(p.x, p.y); } });
    var up = function (e) { if (joy.active && e.pointerId === joy.id) onRelease(); };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); window.addEventListener('pointerup', up);
  } else {
    canvas.addEventListener('touchstart', function (e) { var t = e.changedTouches[0]; var p = toCanvas(t); onPress(p.x, p.y, t.identifier); }, { passive: false });
    canvas.addEventListener('touchmove', function (e) { for (var i = 0; i < e.changedTouches.length; i++) { var t = e.changedTouches[i]; if (joy.active && t.identifier === joy.id) { var p = toCanvas(t); onDrag(p.x, p.y); } } }, { passive: false });
    var tend = function (e) { for (var i = 0; i < e.changedTouches.length; i++) if (joy.active && e.changedTouches[i].identifier === joy.id) onRelease(); };
    canvas.addEventListener('touchend', tend); canvas.addEventListener('touchcancel', tend);
    canvas.addEventListener('mousedown', function (e) { var p = toCanvas(e); onPress(p.x, p.y, 'mouse'); });
    canvas.addEventListener('mousemove', function (e) { if (joy.active && joy.id === 'mouse') { var p = toCanvas(e); onDrag(p.x, p.y); } });
    window.addEventListener('mouseup', function () { if (joy.active && joy.id === 'mouse') onRelease(); });
  }
  // stop iOS Safari from scrolling / zooming on the canvas
  ['touchstart', 'touchmove', 'touchend'].forEach(function (t) { canvas.addEventListener(t, function (e) { e.preventDefault(); }, { passive: false }); });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });

  function userGesture() { Music.unlock(); }

  function onPress(x, y, id) {
    userGesture();
    if (hitMuteButton(x, y)) { toggleMute(); return; }
    if (mode === 'title') { startRun(); return; }
    if (mode === 'ended') { if (endedT > 0.8) toTitle(); return; }
    if (G && G.levelUp) {
      var rects = G.levelUp.rects || [];
      for (var i = 0; i < rects.length; i++) { var r = rects[i]; if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) { chooseUpgrade(G.levelUp.choices[i]); return; } }
      return;
    }
    joy.active = true; joy.id = id; joy.ox = x; joy.oy = y; joy.x = x; joy.y = y; joy.dx = 0; joy.dy = 0;
  }
  function onDrag(x, y) {
    joy.x = x; joy.y = y;
    var dx = x - joy.ox, dy = y - joy.oy, m = len(dx, dy);
    if (m > JOY_R) { // the stick follows the finger so long drags keep working
      joy.ox = x - dx / m * JOY_R; joy.oy = y - dy / m * JOY_R; dx = x - joy.ox; dy = y - joy.oy; m = JOY_R;
    }
    joy.dx = dx / JOY_R; joy.dy = dy / JOY_R;
  }
  function onRelease() { joy.active = false; joy.dx = 0; joy.dy = 0; }

  function onKeyPress(k) {
    userGesture();
    if (k === 'm') { toggleMute(); return; }
    var confirm = (k === 'Enter' || k === ' ');
    if (mode === 'title') { if (confirm) startRun(); return; }
    if (mode === 'ended') { if (confirm && endedT > 0.8) toTitle(); return; }
    if (G && G.levelUp) {
      var lu = G.levelUp, n = lu.choices.length;
      if (k === '1' || k === '2' || k === '3') { var i = parseInt(k, 10) - 1; if (i < n) chooseUpgrade(lu.choices[i]); return; }
      if (k === 'ArrowUp' || k === 'w' || k === 'ArrowLeft' || k === 'a') lu.cursor = (lu.cursor + n - 1) % n;
      if (k === 'ArrowDown' || k === 's' || k === 'ArrowRight' || k === 'd') lu.cursor = (lu.cursor + 1) % n;
      if (confirm) chooseUpgrade(lu.choices[lu.cursor]);
    }
  }
  function toggleMute() { audio.muted = !audio.muted; Music.setMuted(audio.muted); }
  function muteRect() { var s = 34; return { x: W - s - 10, y: SAFE_TOP + 40, w: s, h: s }; }
  function hitMuteButton(x, y) { var r = muteRect(); return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  function readMove() {
    var x = 0, y = 0;
    if (keys['a'] || keys['ArrowLeft']) x -= 1;
    if (keys['d'] || keys['ArrowRight']) x += 1;
    if (keys['w'] || keys['ArrowUp']) y -= 1;
    if (keys['s'] || keys['ArrowDown']) y += 1;
    if (joy.active) { var m = len(joy.dx, joy.dy); if (m > 0.12) { x = joy.dx; y = joy.dy; } }
    var m2 = len(x, y); if (m2 > 1) { x /= m2; y /= m2; }
    return { x: x, y: y };
  }

  // ------------------------------------------------------------------ run setup
  function newPlayer() {
    return {
      x: 0, y: 0, hp: PLAYER.hp, maxHp: PLAYER.hp, radius: PLAYER.radius,
      facing: { x: 1, y: 0 }, moving: false, anim: 0, hurtT: 0, invuln: 0,
      level: 1, xp: 0, xpNext: xpFor(1), debuffs: {},
      weapons: [], passives: [], utility: {},
      stats: { damage: 1, speed: 1, armor: 0, amount: 0, cooldown: 1, area: 1, pickup: 1, stealth: 0 }
    };
  }
  function startRun() {
    G = {
      t: 0, kills: 0, player: newPlayer(), enemies: [], swings: [], projectiles: [], eprojectiles: [], zones: [], groups: [], gems: [], hiddenT: 0, bystanders: [], allies: [], strikes: [], bystanderT: 0, chests: [], evolutions: [], nextEliteT: ELITES.first, banner: null, stageT: 0, bossActive: false, bossesSpawned: 0, bossesDefeated: 0, rings: [], particles: [], texts: [],
      spawnT: 0, levelUp: null, pendingLevelUps: 0, cam: { x: 0, y: 0 }, shake: 0,
      autoSide: 1, autoSideT: 0, autoFleeT: 0, wanderAng: rand(0, Math.PI * 2),
      stage: 1
    };
    WEAPONS.forEach(function (w) { if (w.starting) addWeapon(w); });
    // ?loadout=brick,banner:3 -- testing hook: start with extra weapons (id or id:level)
    (params.get('loadout') || '').split(',').forEach(function (tok) {
      if (!tok) return; var parts = tok.split(':'), def = WEAPON_BY_ID[parts[0]], pdef = PASSIVE_BY_ID[parts[0]], lv = parseInt(parts[1] || '1', 10);
      if (def) for (var k = 0; k < lv; k++) addWeapon(def);
      if (pdef) for (var k2 = 0; k2 < lv; k2++) addPassive(pdef);
    });
    G.t = Math.max(0, parseFloat(params.get('t')) || 0); // testing hook: start the clock at a later wave
    G.stage = clamp(parseInt(params.get('stage') || '1', 10) || 1, 1, STAGES.length); // testing hook: start in a later district
    G.stageT = Math.max(0, parseFloat(params.get('st')) || 0);   // testing hook: seconds already spent in the district
    G.banner = { text: 'DISTRICT ' + G.stage, sub: STAGES[G.stage - 1].name, t: 3 };
    mode = 'running'; ended = false; endedT = 0;
    G.waveIdx = -1; enterWave();
    Music.setMode('run');
    onRelease();
  }
  function toTitle() { mode = 'title'; titleT = 0; ended = false; onRelease(); Music.setMode('title'); }
  function victory() { mode = 'ended'; ended = 'victory'; endedT = 0; G.levelUp = null; G.banner = null; onRelease(); Music.stinger('victory'); Music.setMode('title'); Music.setDanger(0); saveBest(); }
  function curStage() { return STAGES[G.stage - 1]; }
  function die() { mode = 'ended'; ended = 'death'; endedT = 0; G.player.hp = 0; G.levelUp = null; onRelease(); Music.death(); Music.setDanger(0); G.shake = 14; burst(G.player.x, G.player.y - 8, COLORS.red, 30, 220, 4, 80); saveBest(); }
  // best run, kept locally (no network)
  var best = null;
  try { best = JSON.parse(localStorage.getItem('antifa_survivors_best') || 'null'); } catch (e) { best = null; }
  function saveBest() {
    if (!G) return;
    var rec = { time: G.t, kills: G.kills, level: G.player.level, stage: G.stage, victory: ended === 'victory' };
    var better = !best || (rec.victory && !best.victory) || (rec.victory === !!best.victory && rec.time > best.time);
    if (better) { best = rec; try { localStorage.setItem('antifa_survivors_best', JSON.stringify(rec)); } catch (e) {} }
  }

  // ------------------------------------------------------------------ weapons / passives / upgrades
  function computeWeaponStats(w, p) {
    var s = {}, k;
    for (k in w.def.base) s[k] = w.def.base[k];
    for (var i = 0; i < w.level - 1 && i < w.def.levels.length; i++) { var d = w.def.levels[i]; for (k in d) s[k] = (s[k] || 0) + d[k]; }
    var st = p.stats;
    if (s.damage != null) s.damage *= st.damage;
    if (s.cooldown != null) s.cooldown = Math.max(0.08, s.cooldown * st.cooldown);
    if (s.range != null) s.range *= st.area;
    if (s.radius != null) s.radius *= st.area;
    if (s.amount != null) s.amount += st.amount;
    return s;
  }
  function recomputeStats() {
    var p = G.player, st = { damage: 1, speed: 1, armor: 0, amount: 0, cooldown: 1, area: 1, pickup: 1, stealth: 0 };
    p.passives.forEach(function (ps) {
      st[ps.def.stat] = (st[ps.def.stat] || 0) + ps.def.perLevel * ps.level;
      if (ps.def.extra) st[ps.def.extra.stat] = (st[ps.def.extra.stat] || 0) + ps.def.extra.perLevel * ps.level;
    });
    st.cooldown = Math.max(0.3, st.cooldown);
    p.stats = st;
    p.weapons.forEach(function (w) { w.stats = computeWeaponStats(w, p); });
  }
  function addWeapon(def) {
    var p = G.player, w = findWeapon(def.id);
    if (w) { if (w.level < def.maxLevel) w.level++; }
    else { w = { def: def, level: 1, cd: 0.2, stats: null }; p.weapons.push(w); }
    recomputeStats();
    return w;
  }
  function findWeapon(id) { for (var i = 0; i < G.player.weapons.length; i++) if (G.player.weapons[i].def.id === id) return G.player.weapons[i]; return null; }
  function findPassive(id) { for (var i = 0; i < G.player.passives.length; i++) if (G.player.passives[i].def.id === id) return G.player.passives[i]; return null; }
  function addPassive(def) {
    var ps = findPassive(def.id);
    if (ps) { if (ps.level < (def.maxLevel || 5)) ps.level++; }
    else G.player.passives.push({ def: def, level: 1 });
    recomputeStats();
  }
  function describeDelta(def, d) {
    var parts = [];
    for (var k in d) {
      var v = d[k], label = (def.labels && def.labels[k]) || STAT_LABELS[k] || k;
      if (def.percent && def.percent.indexOf(k) >= 0) parts.push('+' + Math.round(v * 100) + label);
      else if (k === 'amount') parts.push('+' + v + ' ' + label);
      else if (k === 'cooldown') parts.push((v < 0 ? '-' : '+') + Math.abs(v).toFixed(2) + 's ' + label);
      else if (k === 'arc') parts.push('wider ' + label);
      else if (k === 'slow') parts.push('stronger ' + label);
      else if (k === 'stagger') parts.push('+' + v + label);
      else parts.push('+' + v + ' ' + label);
    }
    return parts.join(', ');
  }
  function buildChoices() {
    var p = G.player, pool = [];
    p.weapons.forEach(function (w) {
      if (w.level < w.def.maxLevel) pool.push({ kind: 'weapon', def: w.def, name: w.def.name, sub: 'Level ' + (w.level + 1), desc: describeDelta(w.def, w.def.levels[w.level - 1]), weight: w.def.autoplayWeight || 5 });
    });
    if (p.weapons.length < MAX_WEAPONS) WEAPONS.forEach(function (def) {
      if (!findWeapon(def.id) && !def.evolvedOnly) pool.push({ kind: 'weapon', def: def, name: def.name, sub: 'New weapon', desc: def.desc, weight: def.autoplayWeight || 5 });
    });
    p.passives.forEach(function (ps) {
      if (ps.level < (ps.def.maxLevel || 5)) pool.push({ kind: 'passive', def: ps.def, name: ps.def.name, sub: 'Level ' + (ps.level + 1), desc: ps.def.desc, weight: ps.def.autoplayWeight || 5 });
    });
    if (p.passives.length < MAX_PASSIVES) PASSIVES.forEach(function (def) {
      if (!findPassive(def.id)) pool.push({ kind: 'passive', def: def, name: def.name, sub: 'New passive', desc: def.desc, weight: def.autoplayWeight || 5 });
    });
    shuffle(pool);
    var choices = pool.slice(0, 3);
    var util = UTILITY_UPGRADES.filter(function (u) { return u.always || !u.max || (p.utility[u.id] || 0) < u.max; });
    shuffle(util);
    while (choices.length < 3 && util.length) { var u = util.shift(); choices.push({ kind: 'utility', def: u, name: u.name, sub: 'Supplies', desc: u.desc, weight: u.autoplayWeight || 2 }); }
    return choices;
  }
  function openLevelUp() { G.levelUp = { choices: buildChoices(), t: 0, cursor: 0, rects: [] }; Music.levelUp(); }
  function chooseUpgrade(c) {
    if (!G || !G.levelUp || !c) return;
    var p = G.player;
    if (c.kind === 'weapon') addWeapon(c.def);
    else if (c.kind === 'passive') addPassive(c.def);
    else if (c.kind === 'utility') {
      var ef = c.def.effect;
      p.utility[c.def.id] = (p.utility[c.def.id] || 0) + 1;
      if (ef.maxHp) { p.maxHp += ef.maxHp; p.hp += ef.maxHp; }
      if (ef.heal) p.hp = Math.min(p.maxHp, p.hp + ef.heal);
    }
    G.levelUp = null;
    if (G.pendingLevelUps > 0) { G.pendingLevelUps--; openLevelUp(); }
  }
  // an evolution needs the weapon at max level, the paired passive in the inventory, and a chest
  function availableEvolution() {
    for (var i = 0; i < EVOLUTIONS.length; i++) {
      var ev = EVOLUTIONS[i], w = findWeapon(ev.weapon);
      if (w && w.level >= w.def.maxLevel && findPassive(ev.passive) && WEAPON_BY_ID[ev.into] && !findWeapon(ev.into)) return ev;
    }
    return null;
  }
  function evolveWeapon(ev) {
    var w = findWeapon(ev.weapon), into = WEAPON_BY_ID[ev.into];
    w.def = into; w.level = 1; w.state = null; w.cd = 0.3;
    G.evolutions.push(into.name);
    recomputeStats();
    G.banner = { text: 'EVOLVED', sub: into.name, t: 3 };
    Music.stinger('evolve');
    var p = G.player; for (var k = 0; k < 24; k++) G.particles.push({ x: p.x, y: p.y, vx: rand(-200, 200), vy: rand(-220, -40), life: rand(0.5, 0.9), color: k % 2 ? COLORS.gold : COLORS.red, size: rand(3, 5) });
  }
  function openChest(c) {
    var p = G.player, ev = availableEvolution();
    if (ev) evolveWeapon(ev);
    else {
      p.hp = Math.min(p.maxHp, p.hp + CHEST.heal);
      for (var k = 0; k < CHEST.gems; k++) G.gems.push({ x: c.x + rand(-30, 30), y: c.y + rand(-30, 30), v: CHEST.gemValue, mag: false, t: rand(0, 6) });
      G.banner = { text: 'SUPPLIES', sub: '+' + CHEST.heal + ' HP', t: 2 };
      Music.sfx('chest'); burst(c.x, c.y, COLORS.gold, 14, 160, 3, 80);
    }
  }
  function updateChests(dt) {
    var p = G.player;
    for (var i = G.chests.length - 1; i >= 0; i--) {
      var c = G.chests[i]; c.t += dt;
      if (len(c.x - p.x, c.y - p.y) < p.radius + 16) { G.chests.splice(i, 1); openChest(c); }
    }
    if (G.banner) { G.banner.t -= dt; if (G.banner.t <= 0) G.banner = null; }
  }
  function gainXp(v) {
    var p = G.player; p.xp += v;
    while (p.xp >= p.xpNext) {
      p.xp -= p.xpNext; p.level++; p.xpNext = xpFor(p.level);
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * PLAYER.levelHeal);
      if (G.levelUp) G.pendingLevelUps++; else openLevelUp();
    }
  }

  // targeting helper: nearest hostile within range, ranged enemies preferred
  function nearestEnemy(x, y, range, preferRanged) {
    var best = null, bd = 1e12, es = G.enemies;
    for (var i = 0; i < es.length; i++) {
      var e = es[i]; if (!e.hostile) continue;
      var d = len(e.x - x, e.y - y) - e.radius;
      if (range != null && d > range) continue;
      var score = d - (preferRanged && e.def.ranged ? 40 : 0);
      if (score < bd) { bd = score; best = e; }
    }
    return best;
  }

  // weapon families: each is a different piece of code driven by weapon stats
  var ARC_OFFSETS = [0, Math.PI, Math.PI / 2, -Math.PI / 2, Math.PI / 4, -Math.PI / 4, 3 * Math.PI / 4, -3 * Math.PI / 4];
  var FAMILIES = {
    arc: {
      fire: function (w, s, p) {
        var tgt = nearestEnemy(p.x, p.y, s.range * 1.3, true);
        var base = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : Math.atan2(p.facing.y, p.facing.x);
        for (var i = 0; i < s.amount; i++) {
          G.swings.push({ wid: w.def.id, angle: base + ARC_OFFSETS[i % ARC_OFFSETS.length], arc: s.arc, range: s.range,
            delay: i * 0.13, life: s.duration, t: 0, damage: s.damage, knockback: s.knockback, stun: s.stun || 0, hit: {} });
        }
      }
    }
  };

  // projectile: straight throw at the nearest enemy, limited pierce
  FAMILIES.projectile = {
    fire: function (w, s, p) {
      var tgt = nearestEnemy(p.x, p.y, s.range, true); if (!tgt) return false;
      var base = Math.atan2(tgt.y - p.y, tgt.x - p.x);
      for (var i = 0; i < s.amount; i++) {
        var a = base + (i - (s.amount - 1) / 2) * 0.14;
        G.projectiles.push({ kind: 'brick', wid: w.def.id, x: p.x, y: p.y - 6, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, damage: s.damage,
          radius: s.radius, pierce: s.pierce, knockback: s.knockback, life: s.range / s.speed + 0.15, hit: {}, rot: rand(0, 6), spin: rand(9, 14), delay: i * 0.08 });
      }
      return true;
    }
  };
  // lob: arcs to a target point and leaves a damaging zone
  FAMILIES.lob = {
    fire: function (w, s, p) {
      var cands = [], es = G.enemies, i, e;
      for (i = 0; i < es.length; i++) { e = es[i]; if (e.hostile && !e.dead && len(e.x - p.x, e.y - p.y) < s.range) cands.push(e); }
      for (var n = 0; n < s.amount; n++) {
        var tx, ty;
        if (cands.length) { // aim at the candidate with the most company inside the pool
          var best = null, bc = -1;
          for (i = 0; i < Math.min(cands.length, 14); i++) {
            var c = cands[(Math.random() * cands.length) | 0], cnt = 0;
            for (var j = 0; j < es.length; j++) if (len(es[j].x - c.x, es[j].y - c.y) < s.radius) cnt++;
            if (cnt > bc) { bc = cnt; best = c; }
          }
          tx = best.x + rand(-10, 10); ty = best.y + rand(-10, 10);
        } else { var a = rand(0, Math.PI * 2), r = rand(60, s.range * 0.6); tx = p.x + Math.cos(a) * r; ty = p.y + Math.sin(a) * r; }
        var T = clamp(len(tx - p.x, ty - p.y) / 320, 0.45, 0.9);
        G.projectiles.push({ kind: 'lob', wid: w.def.id, x: p.x, y: p.y, sx: p.x, sy: p.y, tx: tx, ty: ty, t: -n * 0.15, T: T, h: 70,
          line: s.line || 0, lineSpacing: s.lineSpacing || 40,
          zone: { kind: 'fire', radius: s.radius, duration: s.duration, dps: s.damage, tick: s.tick || 0.25 } });
      }
      return true;
    }
  };
  // boomerang: flies out, then returns to the player; hits everything on both legs
  FAMILIES.boomerang = {
    fire: function (w, s, p) {
      var tgt = nearestEnemy(p.x, p.y, s.range * 1.3, true);
      var base = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : Math.atan2(p.facing.y, p.facing.x);
      for (var i = 0; i < s.amount; i++) {
        var a = base + (i - (s.amount - 1) / 2) * 0.6;
        G.projectiles.push({ kind: 'chain', wid: w.def.id, x: p.x, y: p.y, angle: a, speed: s.speed, range: s.range, dist: 0, phase: 'out',
          damage: s.damage, radius: s.radius, knockback: s.knockback, hit: {}, delay: i * 0.1, life: 10 });
      }
      return true;
    }
  };

  // orbit: banners circle the player; each enemy can be hit again after `cooldown`
  FAMILIES.orbit = {
    fire: function () { return true; },
    update: function (w, s, p, dt) {
      var st = w.state || (w.state = { angle: 0, hitCd: {} });
      st.angle += s.speed * dt;
      for (var k in st.hitCd) { st.hitCd[k] -= dt; if (st.hitCd[k] <= 0) delete st.hitCd[k]; }
      var es = G.enemies;
      for (var i = 0; i < s.amount; i++) {
        var a = st.angle + i * Math.PI * 2 / s.amount, bx = p.x + Math.cos(a) * s.radius, by = p.y + Math.sin(a) * s.radius;
        for (var j = 0; j < es.length; j++) {
          var e = es[j]; if (e.dead || !e.hostile || st.hitCd[e.id]) continue;
          var dx = e.x - bx, dy = e.y - by, d = len(dx, dy);
          if (d > e.radius + s.size) continue;
          st.hitCd[e.id] = s.cooldown;
          var ox = e.x - p.x, oy = e.y - p.y, om = len(ox, oy) || 1;
          damageEnemy(e, s.damage, ox / om * s.knockback, oy / om * s.knockback);
        }
      }
    }
  };
  // aura: everything inside takes damage every tick, is pushed outward and staggered
  FAMILIES.aura = {
    fire: function () { return true; },
    update: function (w, s, p, dt) {
      var st = w.state || (w.state = { tickT: 0, pulse: 0 });
      st.tickT -= dt; st.pulse += dt;
      var tickNow = st.tickT <= 0; if (tickNow) st.tickT += s.cooldown;
      var es = G.enemies;
      for (var j = 0; j < es.length; j++) {
        var e = es[j]; if (e.dead || !e.hostile) continue;
        var dx = e.x - p.x, dy = e.y - p.y, d = len(dx, dy) || 1;
        if (d > s.radius + e.radius) continue;
        var f = s.knockback * (1 - d / (s.radius + e.radius) * 0.5) / e.mass;
        e.vx += dx / d * f * dt * 6; e.vy += dy / d * f * dt * 6;
        if (tickNow) { e.staggerT = Math.max(e.staggerT || 0, s.stagger); damageEnemy(e, s.damage, 0, 0, Math.random() > 0.4); }
      }
    }
  };
  // randomzone: splatter zones at random spots near the player
  FAMILIES.randomzone = {
    fire: function (w, s, p) {
      for (var i = 0; i < s.amount; i++) {
        var a = rand(0, Math.PI * 2), r = rand(30, s.range);
        var z = spawnZone(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, { kind: w.def.zone.kind, radius: s.radius, duration: s.duration, dps: s.damage, tick: s.tick });
        z.slow = s.slow; z.inacc = !!w.def.zone.inacc;
      }
      return true;
    }
  };
  // selfzone: a cloud dropped on the player (extra amount = extra clouds close by)
  FAMILIES.selfzone = {
    fire: function (w, s, p) {
      for (var i = 0; i < s.amount; i++) {
        var ox = 0, oy = 0; if (i > 0) { var a = rand(0, Math.PI * 2); ox = Math.cos(a) * s.radius * 1.1; oy = Math.sin(a) * s.radius * 1.1; }
        var z = spawnZone(p.x + ox, p.y + oy, { kind: w.def.zone.kind, radius: s.radius, duration: s.duration, dps: s.damage, tick: s.tick });
        z.blind = !!w.def.zone.blind; z.hide = !!w.def.zone.hide;
      }
      return true;
    }
  };

  // ------------------------------------------------------------------ allies
  function allyCount() { var n = 0; for (var i = 0; i < G.allies.length; i++) if (G.allies[i].hp > 0) n++; return n; }
  function summonAlly(w, s, p) {
    var a = rand(0, Math.PI * 2), r = rand(30, 60);
    G.allies.push({ id: nextId++, wid: w.def.id, x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, hp: s.hp, maxHp: s.hp, life: s.duration, permanent: false,
      damage: s.damage, speed: s.speed, radius: s.radius, attackCooldown: s.attackCooldown, cd: rand(0, 0.5), cdMul: 1, sprite: 'comrade',
      scarf: ALLIES.scarves[(Math.random() * ALLIES.scarves.length) | 0], facing: 1, anim: rand(0, 6), moving: false, flash: 0 });
    for (var i = 0; i < 6; i++) G.particles.push({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, vx: rand(-60, 60), vy: rand(-90, -20), life: 0.5, color: COLORS.red, size: 3 });
  }
  // an enemy won over by a flyer keeps its body and stats, gains a red armband and fights for us
  function convertToAlly(e, w) {
    if (e.dead) return; e.dead = true; e.converted = true;
    var s = w.stats;
    G.allies.push({ id: nextId++, wid: w.def.id, x: e.x, y: e.y, hp: e.maxHp, maxHp: e.maxHp, life: s.duration, permanent: false,
      damage: Math.max(4, e.def.damage), speed: e.def.speed * 1.1, radius: e.radius, attackCooldown: e.def.attackCooldown, cd: 0, cdMul: 1,
      sprite: e.def.sprite, def: e.def, look: e.look, facing: e.facing, anim: e.anim, moving: false, flash: 0 });
    addText(e.x, e.y - 30, 'joined!', COLORS.gold, 13); Music.sfx('convert');
    for (var i = 0; i < 8; i++) G.particles.push({ x: e.x, y: e.y, vx: rand(-80, 80), vy: rand(-120, -20), life: 0.6, color: i % 2 ? COLORS.red : '#fff', size: 3 });
  }
  function blocDamageMul() {
    var w = findWeapon('bloc'); if (!w) return 1;
    return 1 + w.stats.scale * Math.max(0, allyCount() - 1);
  }
  function updateAllies(dt) {
    var p = G.player, as = G.allies, es = G.enemies, i, j, a, dx, dy, d;
    var dmgMul = blocDamageMul(), perm = false;
    for (i = 0; i < p.weapons.length; i++) if (p.weapons[i].stats.permanent) perm = true;
    for (i = as.length - 1; i >= 0; i--) {
      a = as[i]; a.permanent = perm;
      if (!a.permanent) a.life -= dt;
      a.cd -= dt * a.cdMul; a.flash -= dt;
      if (a.hp <= 0 || a.life <= 0) {
        for (j = 0; j < 5; j++) G.particles.push({ x: a.x, y: a.y, vx: rand(-60, 60), vy: rand(-80, 0), life: 0.4, color: '#888', size: 3 });
        as.splice(i, 1); continue;
      }
      // own targeting: nearest hostile in range, else fall back to the player
      var tgt = null, td = ALLIES.targetRange;
      for (j = 0; j < es.length; j++) { var e = es[j]; if (e.dead || !e.hostile) continue; d = len(e.x - a.x, e.y - a.y); if (d < td) { td = d; tgt = e; } }
      var mx = 0, my = 0, spd = a.speed;
      if (tgt) {
        dx = tgt.x - a.x; dy = tgt.y - a.y; d = td || 1;
        if (d > tgt.radius + a.radius + 1) { mx = dx / d; my = dy / d; } else { spd = 0; if (a.cd <= 0) { a.cd = a.attackCooldown; damageEnemy(tgt, a.damage * dmgMul, dx / d * 90, dy / d * 90); a.punch = 0.15; } }
      } else {
        dx = p.x - a.x; dy = p.y - a.y; d = len(dx, dy) || 1;
        if (d > ALLIES.followDistance) { mx = dx / d; my = dy / d; spd = a.speed; } else spd = 0;
      }
      a.moving = spd > 0; if (a.moving) { a.x += mx * spd * dt; a.y += my * spd * dt; a.anim += dt * 10; if (Math.abs(mx) > 0.05) a.facing = mx < 0 ? -1 : 1; }
      // enemies shove and hurt allies they run into
      for (j = 0; j < es.length; j++) {
        var en = es[j]; if (en.dead || !en.hostile || en.def.damage <= 0) continue;
        en.allyCd = (en.allyCd || 0);
        dx = a.x - en.x; dy = a.y - en.y; d = len(dx, dy) || 0.01; var min = a.radius + en.radius;
        if (d < min) { a.x += dx / d * (min - d) * 0.5; a.y += dy / d * (min - d) * 0.5; if (en.allyCd <= 0) { a.hp -= en.dmg * 0.6; a.flash = 0.1; en.allyCd = en.def.attackCooldown; } }
      }
      // keep allies from stacking on each other or the player
      for (j = 0; j < as.length; j++) { var o = as[j]; if (o === a) continue; dx = a.x - o.x; dy = a.y - o.y; d = len(dx, dy) || 0.01; if (d < 20) { a.x += dx / d * (20 - d) * 0.5; a.y += dy / d * (20 - d) * 0.5; } }
      dx = a.x - p.x; dy = a.y - p.y; d = len(dx, dy) || 0.01; if (d < 22) { a.x += dx / d * (22 - d); a.y += dy / d * (22 - d); }
      if (len(a.x - p.x, a.y - p.y) > viewRadius() * 1.6) { a.x = p.x + rand(-40, 40); a.y = p.y + rand(-40, 40); }
    }
    // decrement enemy-vs-ally cooldowns
    for (j = 0; j < es.length; j++) if (es[j].allyCd > 0) es[j].allyCd -= dt;
  }

  // ------------------------------------------------------------------ bystanders and the nipster
  function newLook() {
    return { shirt: BYSTANDERS.shirts[(Math.random() * BYSTANDERS.shirts.length) | 0], hair: BYSTANDERS.hairs[(Math.random() * BYSTANDERS.hairs.length) | 0],
      beanie: Math.random() < BYSTANDERS.beanieChance, beard: Math.random() < BYSTANDERS.beardChance, glasses: Math.random() < BYSTANDERS.glassesChance, pants: Math.random() < 0.5 ? '#2b3a55' : '#3a3a3a' };
  }
  function spawnBystander(hidden, def, hpMul) {
    var pos = ringPos(rand(-60, 30));
    var b = { id: nextId++, x: pos.x, y: pos.y, look: newLook(), state: 'walk', stateT: rand(2, 4), ang: 0, speed: rand(BYSTANDERS.speed[0], BYSTANDERS.speed[1]),
      radius: BYSTANDERS.radius, anim: rand(0, 6), facing: 1, approach: 0, hidden: !!hidden, def: def || null, hpMul: hpMul || 1, nearT: 0, convertT: 0, target: null };
    var p = G.player; b.ang = Math.atan2(p.y - b.y, p.x - b.x) + rand(-0.5, 0.5);
    G.bystanders.push(b);
    return b;
  }
  function revealNipster(b, reason) {
    var i = G.bystanders.indexOf(b); if (i >= 0) G.bystanders.splice(i, 1);
    var e = spawnEnemy(b.def.id, b.hpMul, b.x, b.y); e.look = b.look; e.facing = b.facing; e.anim = b.anim; e.revealT = 0.6;
    addText(b.x, b.y - 30, reason === 'hit' ? 'Nipster!' : 'NIPSTER!', COLORS.factionBlueLight, 13); Music.sfx('reveal');
    for (var k = 0; k < 8; k++) G.particles.push({ x: b.x, y: b.y, vx: rand(-90, 90), vy: rand(-120, -10), life: 0.5, color: k % 2 ? COLORS.factionBlue : '#fff', size: 3 });
    return e;
  }
  function convertBystander(b, by) {
    var i = G.bystanders.indexOf(b); if (i >= 0) G.bystanders.splice(i, 1);
    var e = spawnEnemy('recruit', currentWave().hpMul, b.x, b.y); e.look = b.look; e.facing = b.facing;
    addText(b.x, b.y - 30, 'recruited', COLORS.factionBlue);
    for (var k = 0; k < 6; k++) G.particles.push({ x: b.x, y: b.y, vx: rand(-60, 60), vy: rand(-90, -10), life: 0.5, color: COLORS.factionBlue, size: 3 });
    return e;
  }
  function nearestBystander(x, y, range, exclude, idleOnly) {
    var best = null, bd = range;
    for (var i = 0; i < G.bystanders.length; i++) { var b = G.bystanders[i]; if (b === exclude || b.hidden) continue; if (idleOnly && b.state !== 'idle') continue; var d = len(b.x - x, b.y - y); if (d < bd) { bd = d; best = b; } }
    return best;
  }
  function updateBystanders(dt) {
    var p = G.player, bs = G.bystanders, i, b, dx, dy, d;
    G.bystanderT -= dt;
    if (G.bystanderT <= 0 && bs.length < BYSTANDERS.target) { G.bystanderT = BYSTANDERS.spawnInterval; spawnBystander(false); }
    for (i = bs.length - 1; i >= 0; i--) {
      b = bs[i]; if (!b) continue; // a recruit + reveal in one step can remove two entries
      dx = p.x - b.x; dy = p.y - b.y; d = len(dx, dy) || 1;
      if (d > viewRadius() * 1.7) { // wandered off: replace (a hidden nipster is moved back to the edge instead)
        if (b.hidden) { var pos = ringPos(0); b.x = pos.x; b.y = pos.y; b.ang = Math.atan2(p.y - b.y, p.x - b.x); } else { bs.splice(i, 1); }
        continue;
      }
      b.stateT -= dt;
      if (b.hidden) {
        var rv = b.def.reveal;
        // acts when the player is close for a moment...
        if (d < rv.range) { b.nearT += dt; if (b.nearT >= rv.delay) { revealNipster(b, 'attack'); continue; } } else b.nearT = Math.max(0, b.nearT - dt);
        // ...or when it has stood next to an idle bystander long enough to recruit them
        if (!b.target || G.bystanders.indexOf(b.target) < 0) b.target = nearestBystander(b.x, b.y, 320, b, false);
        if (b.target) {
          var tdx = b.target.x - b.x, tdy = b.target.y - b.y, td = len(tdx, tdy);
          if (td < rv.convertRange) { // stands with them; idle listeners are won over faster
            b.state = 'idle'; b.stateT = 1; b.convertT += dt * (b.target.state === 'idle' ? 1 : 0.5);
            if (b.convertT >= rv.convertTime) { convertBystander(b.target, b); b.target = null; b.convertT = 0; revealNipster(b, 'convert'); continue; }
          } else { b.state = 'walk'; b.ang = Math.atan2(tdy, tdx); b.speed = Math.max(b.speed, 40); b.convertT = Math.max(0, b.convertT - dt * 0.3); }
        } else if (b.stateT <= 0) { b.state = b.state === 'walk' ? 'idle' : 'walk'; b.stateT = rand(1, 3); if (b.state === 'walk') b.ang = Math.random() < 0.4 ? Math.atan2(dy, dx) + rand(-0.6, 0.6) : rand(0, Math.PI * 2); }
      } else if (b.stateT <= 0) {
        b.state = b.state === 'walk' ? 'idle' : 'walk'; b.stateT = b.state === 'walk' ? rand(2, 4) : rand(1.5, 3.5);
        if (b.state === 'walk') b.ang = d > viewRadius() * 0.9 ? Math.atan2(dy, dx) + rand(-0.8, 0.8) : rand(0, Math.PI * 2);
      }
      // step away from goons and fire
      var flee = null; for (var j = 0; j < G.enemies.length; j++) { var e = G.enemies[j]; if (!e.dead && e.hostile && len(e.x - b.x, e.y - b.y) < 55) { flee = e; break; } }
      var vx = 0, vy = 0;
      if (flee && !b.hidden) { var fx = b.x - flee.x, fy = b.y - flee.y, fm = len(fx, fy) || 1; vx = fx / fm * b.speed * 1.6; vy = fy / fm * b.speed * 1.6; b.state = 'walk'; b.stateT = 0.5; b.ang = Math.atan2(fy, fx); }
      else if (b.state === 'walk') { vx = Math.cos(b.ang) * b.speed; vy = Math.sin(b.ang) * b.speed; }
      b.x += vx * dt; b.y += vy * dt;
      if (vx || vy) { b.anim += dt * 7; if (Math.abs(vx) > 1) b.facing = vx < 0 ? -1 : 1; }
      // the autoplay policy watches for bystanders that keep closing in on the player
      var toward = (vx * dx + vy * dy) / (d * (len(vx, vy) || 1));
      if ((vx || vy) && toward > 0.7 && d < 220) b.approach += dt; else b.approach = Math.max(0, b.approach - dt * 0.5);
      // bystanders never overlap the player
      var min = b.radius + p.radius; if (d < min) { b.x -= dx / d * (min - d); b.y -= dy / d * (min - d); }
    }
  }
  // a weapon that lands on a disguised nipster makes it flinch and blows its cover
  function hiddenNipsterWeaponCheck() {
    var p = G.player, bs = G.bystanders, i, j, b, dx, dy, d;
    for (i = bs.length - 1; i >= 0; i--) {
      b = bs[i]; if (!b.hidden) continue;
      var hit = false; dx = b.x - p.x; dy = b.y - p.y; d = len(dx, dy) || 0.001;
      for (j = 0; j < G.swings.length && !hit; j++) { var sw = G.swings[j]; if (sw.t >= sw.delay && d - b.radius <= sw.range && Math.abs(angDiff(Math.atan2(dy, dx), sw.angle)) <= sw.arc / 2) hit = true; }
      for (j = 0; j < p.weapons.length && !hit; j++) {
        var w = p.weapons[j];
        if (w.def.family === 'aura' && d < w.stats.radius + b.radius) hit = true;
        if (w.def.family === 'orbit' && w.state) for (var k = 0; k < w.stats.amount && !hit; k++) { var oa = w.state.angle + k * Math.PI * 2 / w.stats.amount; if (len(b.x - (p.x + Math.cos(oa) * w.stats.radius), b.y - (p.y + Math.sin(oa) * w.stats.radius)) < b.radius + w.stats.size) hit = true; }
      }
      for (j = 0; j < G.zones.length && !hit; j++) { var z = G.zones[j]; if (z.dps > 0 && len(b.x - z.x, b.y - z.y) < z.radius) hit = true; }
      for (j = 0; j < G.projectiles.length && !hit; j++) { var q = G.projectiles[j]; if (q.kind !== 'lob' && q.delay <= 0 && len(b.x - q.x, b.y - q.y) < b.radius + q.radius) hit = true; }
      for (j = 0; j < G.strikes.length && !hit; j++) { var st = G.strikes[j]; if (st.t < 0.05 && len(b.x - st.x, b.y - st.y) < st.radius + b.radius) hit = true; }
      if (hit) revealNipster(b, 'hit');
    }
  }

  // summon: keeps up to `amount` comrades in the field
  FAMILIES.summon = {
    fire: function (w, s, p) {
      var mine = 0; for (var i = 0; i < G.allies.length; i++) if (G.allies[i].wid === w.def.id) mine++;
      if (mine >= s.amount) return false;
      summonAlly(w, s, p); return true;
    }
  };
  // buffaura: cooldown reduction for the player and any ally inside the radius
  FAMILIES.buffaura = {
    fire: function () { return true; },
    update: function (w, s, p, dt) {
      var st = w.state || (w.state = { pulse: 0 }); st.pulse += dt;
      for (var i = 0; i < G.allies.length; i++) { var a = G.allies[i]; a.cdMul = len(a.x - p.x, a.y - p.y) < s.radius ? 1 + s.cdr : 1; }
    }
  };
  // proc: passive, consulted from damageEnemy
  FAMILIES.proc = { fire: function () { return true; }, update: function () {} };
  // strike: hits random enemies anywhere on screen
  FAMILIES.strike = {
    fire: function (w, s, p) {
      var vw = W / ZOOM / 2, vh = H / ZOOM / 2, cands = [], es = G.enemies, i;
      for (i = 0; i < es.length; i++) { var e = es[i]; if (!e.dead && e.hostile && Math.abs(e.x - G.cam.x) < vw && Math.abs(e.y - G.cam.y) < vh) cands.push(e); }
      if (!cands.length) return false;
      shuffle(cands);
      for (i = 0; i < s.amount && i < cands.length; i++) {
        var t = cands[i]; G.strikes.push({ x: t.x, y: t.y, t: -i * 0.12, radius: s.radius }); Music.sfx('flare'); burst(t.x, t.y, COLORS.red, 6, 150, 3, 60);
        for (var j = 0; j < es.length; j++) { var o = es[j]; if (o.dead || !o.hostile) continue; var dx = o.x - t.x, dy = o.y - t.y, d = len(dx, dy); if (d > s.radius + o.radius) continue; d = d || 1; damageEnemy(o, s.damage, dx / d * s.knockback, dy / d * s.knockback); }
      }
      return true;
    }
  };
  function updateStrikes(dt) { for (var i = G.strikes.length - 1; i >= 0; i--) { var st = G.strikes[i]; st.t += dt; if (st.t > 0.45) G.strikes.splice(i, 1); } }

  function updateEnemyProjectiles(dt) {
    var p = G.player, ps = G.eprojectiles;
    for (var i = ps.length - 1; i >= 0; i--) {
      var q = ps[i]; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += 9 * dt; q.life -= dt;
      var dead = q.life <= 0;
      if (!dead && mode === 'running' && len(q.x - p.x, q.y - p.y) < p.radius + 6) {
        dead = true;
        if (p.invuln <= 0) { hitPlayer(q.damage, 'a Propagandist leaflet'); if (q.debuff && DEBUFFS[q.debuff.id]) { p.debuffs[q.debuff.id] = q.debuff.duration; addText(p.x, p.y - 34, DEBUFFS[q.debuff.id].name, DEBUFFS[q.debuff.id].color); } }
      }
      if (dead) ps.splice(i, 1);
    }
  }
  function playerMods() { // multipliers from active debuffs
    var m = { speed: 1, cooldown: 1 }, db = G.player.debuffs;
    for (var k in db) if (db[k] > 0 && DEBUFFS[k]) { m.speed *= DEBUFFS[k].speed || 1; m.cooldown *= DEBUFFS[k].cooldown || 1; }
    return m;
  }

  function updateProjectiles(dt) {
    var p = G.player, es = G.enemies, ps = G.projectiles;
    for (var i = ps.length - 1; i >= 0; i--) {
      var q = ps[i], dead = false, collide = true, j, e, dx, dy, d;
      if (q.delay > 0) { q.delay -= dt; continue; }
      if (q.kind === 'brick') {
        q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.spin * dt; q.life -= dt; if (q.life <= 0) dead = true;
      } else if (q.kind === 'lob') {
        collide = false; q.t += dt;
        if (q.t >= 0) { var f = clamp(q.t / q.T, 0, 1); q.x = q.sx + (q.tx - q.sx) * f; q.y = q.sy + (q.ty - q.sy) * f; q.z = q.h * 4 * f * (1 - f); }
        if (q.t >= q.T) {
          dead = true;
          if (q.line > 1) { // firewall: a row of pools across the throw direction
            var la = Math.atan2(q.ty - q.sy, q.tx - q.sx) + Math.PI / 2;
            for (var li = 0; li < q.line; li++) { var lo = (li - (q.line - 1) / 2) * q.lineSpacing; spawnZone(q.tx + Math.cos(la) * lo, q.ty + Math.sin(la) * lo, q.zone); }
          } else spawnZone(q.tx, q.ty, q.zone);
        }
      } else if (q.kind === 'chain') {
        if (q.phase === 'out') {
          var st = q.speed * dt; q.x += Math.cos(q.angle) * st; q.y += Math.sin(q.angle) * st; q.dist += st;
          if (q.dist >= q.range) { q.phase = 'back'; q.hit = {}; }
        } else {
          dx = p.x - q.x; dy = p.y - q.y; d = len(dx, dy) || 1;
          var sb = q.speed * 1.15 * dt; if (d <= sb + 10) dead = true; else { q.x += dx / d * sb; q.y += dy / d * sb; }
        }
        q.life -= dt; if (q.life <= 0) dead = true;
      }
      if (collide && !dead) {
        for (j = 0; j < es.length; j++) {
          e = es[j]; if (e.dead || !e.hostile || q.hit[e.id]) continue;
          dx = e.x - q.x; dy = e.y - q.y; d = len(dx, dy);
          if (d > e.radius + q.radius) continue;
          q.hit[e.id] = true; d = d || 1;
          var kx, ky;
          if (q.kind === 'chain') { var ka = q.phase === 'out' ? q.angle : Math.atan2(p.y - q.y, p.x - q.x); kx = Math.cos(ka) * q.knockback; ky = Math.sin(ka) * q.knockback; }
          else { var vm = len(q.vx, q.vy) || 1; kx = q.vx / vm * q.knockback; ky = q.vy / vm * q.knockback; }
          damageEnemy(e, q.damage, kx, ky);
          if (q.kind === 'brick') { q.pierce--; if (q.pierce < 0) { dead = true; break; } }
        }
      }
      if (!dead && q.kind !== 'lob' && len(q.x - p.x, q.y - p.y) > viewRadius() * 1.6) dead = true;
      if (dead) ps.splice(i, 1);
    }
  }
  function spawnZone(x, y, z) {
    var zone = { kind: z.kind, x: x, y: y, radius: z.radius, life: z.duration, maxLife: z.duration, dps: z.dps || 0, tick: z.tick || 0.25, tickT: 0, seed: rand(0, 100) };
    G.zones.push(zone);
    var col = z.kind === 'paint' ? COLORS.paint : (z.kind === 'smoke' ? COLORS.smoke : COLORS.fire);
    for (var i = 0; i < 8; i++) G.particles.push({ x: x, y: y, vx: rand(-120, 120), vy: rand(-160, -20), life: rand(0.3, 0.6), color: i % 2 ? col : (z.kind === 'fire' ? COLORS.gold : col), size: rand(2, 4) });
    return zone;
  }
  function updateZones(dt) {
    var zs = G.zones, es = G.enemies;
    for (var i = zs.length - 1; i >= 0; i--) {
      var z = zs[i]; z.life -= dt; z.tickT -= dt;
      if (z.life <= 0) { zs.splice(i, 1); continue; }
      if (z.tickT > 0) continue;
      z.tickT += z.tick; var quiet = Math.random() > 0.3, hold = z.tick + 0.12;
      if (z.hide && len(G.player.x - z.x, G.player.y - z.y) < z.radius) G.hiddenT = hold;
      for (var j = 0; j < es.length; j++) {
        var e = es[j]; if (e.dead || !e.hostile) continue;
        if (len(e.x - z.x, e.y - z.y) > z.radius + e.radius * 0.5) continue;
        if (z.dps) { if (z.kind === 'fire') e.burnT = 0.3; damageEnemy(e, z.dps * z.tick, 0, 0, quiet); }
        if (z.slow) { e.slowT = hold; e.slowMul = z.slow; }
        if (z.inacc) e.inaccT = hold;
        if (z.blind) e.blindT = hold;
      }
    }
  }

  function updateWeapons(dt) {
    var p = G.player, mods = playerMods(), cdr = 0;
    for (var i = 0; i < p.weapons.length; i++) if (p.weapons[i].def.family === 'buffaura') cdr += p.weapons[i].stats.cdr;
    p.cdr = cdr;
    for (i = 0; i < p.weapons.length; i++) {
      var w = p.weapons[i], fam = FAMILIES[w.def.family];
      if (fam && fam.update) { fam.update(w, w.stats, p, dt); continue; }
      w.cd -= dt * (1 + cdr) / mods.cooldown;
      if (w.cd <= 0) {
        var ok = fam ? fam.fire(w, w.stats, p) : false;
        if (ok === false) w.cd = 0.2; else { w.cd += w.stats.cooldown; if (w.cd < 0) w.cd = 0; }
      }
    }
    // swings
    var es = G.enemies;
    for (var si = G.swings.length - 1; si >= 0; si--) {
      var s = G.swings[si]; s.t += dt;
      if (s.t < s.delay) continue;
      if (s.t >= s.delay + s.life) { G.swings.splice(si, 1); continue; }
      for (var j = 0; j < es.length; j++) {
        var e = es[j]; if (s.hit[e.id] || e.dead || !e.hostile) continue;
        var dx = e.x - p.x, dy = e.y - p.y, d = len(dx, dy) || 0.001;
        if (d - e.radius > s.range) continue;
        var a = Math.atan2(dy, dx);
        if (Math.abs(angDiff(a, s.angle)) <= s.arc / 2 + Math.min(0.6, e.radius / d)) {
          s.hit[e.id] = true;
          if (s.stun) e.staggerT = Math.max(e.staggerT || 0, s.stun);
          burst(e.x, e.y - 6, COLORS.gold, 3, 120, 2);
          damageEnemy(e, s.damage, dx / d * s.knockback, dy / d * s.knockback);
        }
      }
    }
  }

  // ------------------------------------------------------------------ enemies
  function viewRadius() { return len(W / ZOOM, H / ZOOM) / 2; }
  function currentWave() { var w = WAVES[0]; for (var i = 0; i < WAVES.length; i++) if (G.t >= WAVES[i].t) w = WAVES[i]; return w; }
  function enterWave() { // fires once per wave: places the wave's opening group
    var idx = 0; for (var i = 0; i < WAVES.length; i++) if (G.t >= WAVES[i].t) idx = i;
    if (idx === G.waveIdx) return;
    G.waveIdx = idx; var wv = WAVES[idx], n = wv.initial || 0;
    for (var j = 0; j < n; j++) spawnUnit(weightedPick(wv.types, function (t) { return t.w; }).id, wv.hpMul);
  }
  function hostileCount() { var n = 0; for (var i = 0; i < G.enemies.length; i++) if (G.enemies[i].hostile) n++; return n; }
  function ringPos(extra) {
    var p = G.player, r = viewRadius() + 40 + (extra || 0), a = rand(0, Math.PI * 2);
    return { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r };
  }
  function spawnEnemy(id, hpMul, x, y) {
    var def = ENEMY_BY_ID[id]; if (!def) return null;
    if (x == null) { var pos = ringPos(rand(0, 60)); x = pos.x; y = pos.y; }
    var e = { id: nextId++, def: def, x: x, y: y, hp: def.hp * hpMul, maxHp: def.hp * hpMul, speed: def.speed * rand(0.9, 1.1), dmg: def.damage, xpMul: 1, acquireT: G.player.stats.stealth || 0,
      radius: def.radius, mass: def.mass || 1, vx: 0, vy: 0, hitCd: rand(0, 0.3), state: 'chase', stateT: 0, cx: 0, cy: 0,
      chargeCd: rand(1, 3), flash: 0, anim: rand(0, 10), facing: 1, hostile: def.hostile !== false, dead: false };
    G.enemies.push(e);
    return e;
  }
  // one spawn "slot": a single enemy, a swarm, or a marching formation, depending on the type's data
  function spawnUnit(id, hpMul) {
    var def = ENEMY_BY_ID[id]; if (!def) return 0;
    if (def.disguised) { spawnBystander(true, def, hpMul); return 1; }
    if (def.formation) {
      var f = def.formation, pos = ringPos(rand(20, 80)), grp = { id: nextId++, x: pos.x, y: pos.y, members: [], speed: def.speed };
      G.groups.push(grp);
      for (var r = 0; r < f.rows; r++) for (var c = 0; c < f.cols; c++) {
        var e = spawnEnemy(id, hpMul, pos.x + (c - (f.cols - 1) / 2) * f.spacing, pos.y + r * f.spacing);
        e.group = grp; e.fx = (c - (f.cols - 1) / 2) * f.spacing; e.fy = r * f.spacing; grp.members.push(e);
      }
      return f.rows * f.cols;
    }
    if (def.line) { // a blockade across the player's path
      var L = def.line, pl = G.player, a = pl.moving ? Math.atan2(pl.facing.y, pl.facing.x) : rand(0, Math.PI * 2);
      var cx = pl.x + Math.cos(a) * L.distance, cy = pl.y + Math.sin(a) * L.distance, px = -Math.sin(a), py = Math.cos(a);
      for (var k = 0; k < L.count; k++) { var off = (k - (L.count - 1) / 2) * L.spacing; spawnEnemy(id, hpMul, cx + px * off, cy + py * off); }
      return L.count;
    }
    if (def.swarm) {
      var sp = ringPos(rand(0, 40));
      for (var i = 0; i < def.swarm.count; i++) spawnEnemy(id, hpMul, sp.x + rand(-def.swarm.spread, def.swarm.spread), sp.y + rand(-def.swarm.spread, def.swarm.spread));
      return def.swarm.count;
    }
    spawnEnemy(id, hpMul); return 1;
  }
  // ------------------------------------------------------------------ districts and bosses
  function spawnBoss(id) {
    var def = ENEMY_BY_ID[id], pos = ringPos(-120), e = spawnEnemy(id, BOSS_HP_MUL[Math.min(G.stage - 1, BOSS_HP_MUL.length - 1)], pos.x, pos.y);
    e.boss = true; e.acquireT = 0; e.patT = def.ai.patterns.map(function (pt) { return pt.every * rand(0.4, 0.8); }); e.talkT = 0;
    (def.parts || []).forEach(function (pt) {
      var part = spawnEnemy(pt.id, BOSS_HP_MUL[Math.min(G.stage - 1, BOSS_HP_MUL.length - 1)], e.x + pt.ox, e.y + pt.oy);
      part.parent = e; part.ox = pt.ox; part.oy = pt.oy; part.acquireT = 0;
    });
    G.bossesSpawned++;
    return e;
  }
  function bossesAlive() { var n = 0; for (var i = 0; i < G.enemies.length; i++) if (G.enemies[i].boss && !G.enemies[i].dead) n++; return n; }
  function hasParts(b) { for (var i = 0; i < G.enemies.length; i++) { var e = G.enemies[i]; if (e.parent === b && !e.dead) return true; } return false; }
  function updateStage(dt) {
    var st = curStage();
    if (!G.bossActive) {
      G.stageT += dt;
      if (G.stageT >= st.duration) {
        G.bossActive = true;
        st.bosses.forEach(function (id) { spawnBoss(id); });
        G.banner = { text: st.bosses.length > 1 ? 'THE LEADERSHIP' : ENEMY_BY_ID[st.bosses[0]].name, sub: 'takes the podium', t: 3.5 };
        Music.setMode('boss'); Music.stinger('boss');
      }
    } else if (bossesAlive() === 0) {
      if (st.final) { victory(); return; }
      G.stage++; G.stageT = 0; G.bossActive = false;
      G.banner = { text: 'DISTRICT ' + G.stage, sub: curStage().name, t: 3.5 };
      Music.setMode('run');
    }
  }
  // boss patterns: generic code keyed by id, numbers come from the boss's data
  var BOSS_PATTERNS = {
    speech: function (b, pt) { // the demagogue's crowd: spawns only while the amplification stands
      if (pt.needsPart && !hasParts(b)) return;
      b.talkT = 1.5; var hp = currentWave().hpMul * curStage().hpMul;
      for (var i = 0; i < pt.count; i++) { var a = rand(0, Math.PI * 2), r = rand(50, 90), e = spawnEnemy(pt.types[(Math.random() * pt.types.length) | 0], hp, b.x + Math.cos(a) * r, b.y + Math.sin(a) * r); if (e) e.acquireT = 0; }
      G.rings.push({ x: b.x, y: b.y, r0: 20, r1: 110, t: 0, dur: 0.6, color: '255,255,255' });
    },
    shock: function (b, pt) { b.state = 'windup'; b.stateT = pt.windup; b.pending = pt; },
    rally: function (b, pt) {
      for (var i = 0; i < G.enemies.length; i++) { var e = G.enemies[i]; if (e !== b && !e.dead && e.hostile && len(e.x - b.x, e.y - b.y) < pt.radius) e.buffT = pt.duration; }
      G.rings.push({ x: b.x, y: b.y, r0: 20, r1: pt.radius, t: 0, dur: 0.7, color: '31,143,216' }); b.talkT = 0.8;
    },
    coordinate: function (b, pt) { // everyone on screen fights harder
      var vw = W / ZOOM / 2 + 40, vh = H / ZOOM / 2 + 40;
      for (var i = 0; i < G.enemies.length; i++) { var e = G.enemies[i]; if (e !== b && !e.dead && e.hostile && Math.abs(e.x - G.cam.x) < vw && Math.abs(e.y - G.cam.y) < vh) e.buffT = pt.duration; }
      G.rings.push({ x: b.x, y: b.y, r0: 10, r1: Math.max(vw, vh), t: 0, dur: 0.9, color: '31,143,216' }); b.talkT = 0.6;
    },
    encircle: function (b, pt) { // repositions the wave into a ring around the player
      var p = G.player, vw = W / ZOOM / 2 + 40, vh = H / ZOOM / 2 + 40, list = [];
      for (var i = 0; i < G.enemies.length; i++) { var e = G.enemies[i]; if (!e.boss && !e.parent && !e.def.solid && !e.dead && e.hostile && !e.group && Math.abs(e.x - G.cam.x) < vw && Math.abs(e.y - G.cam.y) < vh) list.push(e); }
      for (i = 0; i < list.length; i++) {
        var a = i * Math.PI * 2 / list.length + rand(-0.1, 0.1), en = list[i];
        for (var k = 0; k < 3; k++) G.particles.push({ x: en.x, y: en.y, vx: rand(-40, 40), vy: rand(-60, 0), life: 0.4, color: COLORS.factionBlueLight, size: 3 });
        en.x = p.x + Math.cos(a) * pt.radius; en.y = p.y + Math.sin(a) * pt.radius; en.vx = 0; en.vy = 0; en.acquireT = 0;
        for (k = 0; k < 3; k++) G.particles.push({ x: en.x, y: en.y, vx: rand(-40, 40), vy: rand(-60, 0), life: 0.4, color: COLORS.factionBlueLight, size: 3 });
      }
      G.rings.push({ x: p.x, y: p.y, r0: pt.radius + 30, r1: pt.radius, t: 0, dur: 0.5, color: '31,143,216' }); b.talkT = 0.6;
    },
    kettle: function (b) { spawnUnit('kettle', currentWave().hpMul * curStage().hpMul); b.talkT = 0.6; }
  };
  function bossShock(b, pt) {
    var p = G.player, dx = p.x - b.x, dy = p.y - b.y, d = len(dx, dy) || 1;
    G.rings.push({ x: b.x, y: b.y, r0: 10, r1: pt.radius, t: 0, dur: 0.35, color: '255,220,120' });
    G.shake = 8;
    Music.sfx('shock');
    if (d < pt.radius + p.radius) { hitPlayer(pt.damage, b.def.name); p.x += dx / d * 40; p.y += dy / d * 40; }
    for (var i = 0; i < G.allies.length; i++) { var a = G.allies[i]; var adx = a.x - b.x, ady = a.y - b.y, ad = len(adx, ady) || 1; if (ad < pt.radius) { a.hp -= pt.damage; a.x += adx / ad * 50; a.y += ady / ad * 50; } }
  }
  function updateRings(dt) { for (var i = G.rings.length - 1; i >= 0; i--) { var r = G.rings[i]; r.t += dt; if (r.t >= r.dur) G.rings.splice(i, 1); } }

  function spawnElite() {
    var wv = currentWave(), cands = wv.types.filter(function (t) { var d = ENEMY_BY_ID[t.id]; return d && !d.formation && !d.swarm && !d.line && !d.disguised && !d.solid; });
    if (!cands.length) return;
    var id = weightedPick(cands, function (t) { return t.w; }).id, e = spawnEnemy(id, wv.hpMul * ELITES.hpMul);
    e.elite = true; e.radius *= ELITES.scale; e.dmg = e.def.damage * ELITES.dmgMul; e.xpMul = ELITES.xpMul; e.mass *= 3; e.speed *= 0.85;
    G.banner = { text: 'ELITE', sub: e.def.name, t: 2 };
  }
  function spawnTick(dt) {
    enterWave();
    var wv = currentWave();
    if (G.t >= G.nextEliteT) { G.nextEliteT += ELITES.interval; spawnElite(); }
    G.spawnT -= dt;
    if (G.spawnT > 0) return;
    var st = curStage(), redner = false;
    for (var k = 0; k < G.enemies.length; k++) if (G.enemies[k].boss && !G.enemies[k].dead && G.enemies[k].def.parts) redner = true;
    G.spawnT += wv.interval / st.spawnMul * (redner ? 2.2 : 1);
    var alive = hostileCount();
    for (var i = 0; i < wv.burst && alive < wv.max; i++) alive += spawnUnit(weightedPick(wv.types, function (t) { return t.w; }).id, wv.hpMul * st.hpMul);
  }
  function updateGroups(dt, p) {
    for (var i = G.groups.length - 1; i >= 0; i--) {
      var g = G.groups[i], live = 0, j;
      for (j = 0; j < g.members.length; j++) if (!g.members[j].dead) live++;
      if (!live) { G.groups.splice(i, 1); continue; }
      var dx = p.x - g.x, dy = p.y - g.y, d = len(dx, dy) || 1;
      if (d > 30) { g.x += dx / d * g.speed * dt; g.y += dy / d * g.speed * dt; }
      g.ang = Math.atan2(dy, dx);
      if (d > viewRadius() * 2.2) { // the whole block is relocated together
        var pos = ringPos(20), ox = pos.x - g.x, oy = pos.y - g.y; g.x = pos.x; g.y = pos.y;
        for (j = 0; j < g.members.length; j++) { g.members[j].x += ox; g.members[j].y += oy; }
      }
    }
  }
  function updateEnemy(e, dt, p) {
    var dx = p.x - e.x, dy = p.y - e.y, d = len(dx, dy) || 1, nx = dx / d, ny = dy / d;
    var ai = e.def.ai || {}, spd = e.speed, mx = nx, my = ny;
    e.burnT = (e.burnT || 0) - dt; e.slowT = (e.slowT || 0) - dt; e.inaccT = (e.inaccT || 0) - dt; e.blindT = (e.blindT || 0) - dt;
    e.staggerT = (e.staggerT || 0) - dt; e.buffT = (e.buffT || 0) - dt;
    var blind = e.blindT > 0, hidden = G.hiddenT > 0;
    if (e.acquireT > 0 && !blind && ai.type !== 'march' && ai.type !== 'blockade') { // hasn't noticed the player yet
      e.acquireT -= dt; if (d < 60) e.acquireT = 0;
      e.wanderA = (e.wanderA === undefined ? Math.atan2(dy, dx) : e.wanderA) + rand(-2, 2) * dt;
      blind = true; e.blindT = 0;
    }
    if (e.def.buff) { // the Suit: everyone near it fights harder
      var br = e.def.buff.radius, es2 = G.enemies;
      for (var bi = 0; bi < es2.length; bi++) { var o = es2[bi]; if (o !== e && !o.dead && o.hostile && len(o.x - e.x, o.y - e.y) < br) o.buffT = 0.2; }
    }
    if (blind) { // lost targeting: wander
      e.wanderA = (e.wanderA === undefined ? rand(0, Math.PI * 2) : e.wanderA) + rand(-3, 3) * dt;
      mx = Math.cos(e.wanderA); my = Math.sin(e.wanderA); spd = e.speed * 0.6;
    } else if (ai.type === 'ranged') {
      // keep distance, strafe, and fire propaganda at the player
      var keep = ai.range;
      if (d > keep) { mx = nx; my = ny; } else if (d < keep * 0.65) { mx = -nx; my = -ny; } else { var sd2 = (e.id % 2) ? 1 : -1; mx = -ny * sd2; my = nx * sd2; spd = e.speed * 0.6; }
      e.fireCd = (e.fireCd === undefined ? rand(1, ai.fireCooldown) : e.fireCd) - dt;
      if (e.fireCd <= 0 && d < keep * 1.35 && !hidden) {
        e.fireCd = ai.fireCooldown;
        var spread = e.inaccT > 0 ? rand(-0.7, 0.7) : rand(-0.06, 0.06), fa = Math.atan2(dy, dx) + spread;
        G.eprojectiles.push({ x: e.x, y: e.y - 8, vx: Math.cos(fa) * ai.projSpeed, vy: Math.sin(fa) * ai.projSpeed, life: 3, damage: ai.projDamage, debuff: ai.debuff, rot: 0 });
        e.shoutT = 0.25;
      }
    } else if (ai.type === 'blockade') {
      mx = nx; my = ny; // closes in slowly; solid, so it constrains the player
    } else if (ai.type === 'part') {
      // rides on the boss; dies with it
      if (!e.parent || e.parent.dead) { e.dead = true; return; }
      e.x = e.parent.x + e.ox; e.y = e.parent.y + e.oy; spd = 0; e.vx = 0; e.vy = 0;
    } else if (ai.type === 'boss') {
      e.talkT = (e.talkT || 0) - dt;
      if (e.state === 'windup') {
        e.stateT -= dt; spd = 0;
        if (e.stateT <= 0) { e.state = 'chase'; if (e.pending) { bossShock(e, e.pending); e.pending = null; } }
      } else {
        if (d > ai.keep + 50) { mx = nx; my = ny; } else if (d < ai.keep - 70) { mx = -nx; my = -ny; spd = e.speed * 0.7; } else spd = 0;
        for (var pi = 0; pi < ai.patterns.length; pi++) { e.patT[pi] -= dt; if (e.patT[pi] <= 0) { e.patT[pi] = ai.patterns[pi].every; BOSS_PATTERNS[ai.patterns[pi].id](e, ai.patterns[pi]); } }
      }
      e.slowT = 0; e.blindT = 0; blind = false;
    } else if (ai.type === 'nipster') {
      // revealed: fast; recruits bystanders it passes when the player is far, otherwise charges the player
      e.revealT = (e.revealT || 0) - dt;
      var cb = (d > 200) ? nearestBystander(e.x, e.y, ai.convertRange, null, false) : null;
      if (cb) {
        var cdx = cb.x - e.x, cdy = cb.y - e.y, cdd = len(cdx, cdy) || 1;
        if (cdd > 26) { mx = cdx / cdd; my = cdy / cdd; e.convertT = 0; }
        else { spd = 0; e.convertT = (e.convertT || 0) + dt; if (e.convertT >= ai.convertTime) { convertBystander(cb, e); e.convertT = 0; } }
      } else e.convertT = 0;
    } else if (ai.type === 'march' && e.group) {
      // hold rank: steer to the slot in the formation, which faces the player as a block
      var g = e.group, fa = g.ang || 0, fxw = Math.cos(fa), fyw = Math.sin(fa), lx = -fyw, ly = fxw;
      var txp = g.x + lx * e.fx - fxw * e.fy, typ = g.y + ly * e.fx - fyw * e.fy;
      var sdx = txp - e.x, sdy = typ - e.y, sd = len(sdx, sdy);
      if (sd > 2) { mx = sdx / sd; my = sdy / sd; spd = Math.min(e.speed * 2.2, sd / dt); } else { spd = 0; }
      if (d < e.radius + p.radius + 4) { spd = 0; }
      e.facing = fxw < 0 ? -1 : 1;
    } else if (ai.jitter) {
      e.jit = (e.jit || 0) + dt * 12; var jw = Math.sin(e.jit + e.id) * ai.jitter / 100;
      mx = nx - ny * jw; my = ny + nx * jw; var jm = len(mx, my) || 1; mx /= jm; my /= jm;
    }
    if (ai.type === 'boss' || ai.type === 'part') {
      // handled above
    } else if (e.state === 'windup') {
      e.stateT -= dt; spd = 0;
      if (e.stateT <= 0) { e.state = 'charge'; e.stateT = ai.charge.duration; e.cx = nx; e.cy = ny; }
    } else if (e.state === 'charge') {
      e.stateT -= dt; spd = e.speed * ai.charge.speedMul; mx = e.cx; my = e.cy;
      if (e.stateT <= 0) { e.state = 'chase'; e.chargeCd = ai.charge.cooldown * rand(0.8, 1.2); }
    } else if (ai.charge && !e.elite) {
      e.chargeCd -= dt;
      if (e.chargeCd <= 0 && d < ai.charge.range && d > 40) { e.state = 'windup'; e.stateT = ai.charge.windup; }
    }
    if (e.slowT > 0) spd *= (e.slowMul || 0.5);
    if (e.buffT > 0 && e.def.ai && e.def.ai.type !== 'blockade') spd *= 1.25;
    if (e.staggerT > 0 && !e.def.boss) spd = 0;
    e.x += mx * spd * dt + e.vx * dt; e.y += my * spd * dt + e.vy * dt;
    var damp = Math.exp(-7 * dt); e.vx *= damp; e.vy *= damp;
    if (ai.type !== 'march' && Math.abs(mx) > 0.05) e.facing = mx < 0 ? -1 : 1;
    e.anim += dt * (spd > 0 ? (ai.type === 'march' ? 6 : 9) : 0);
    e.hitCd -= dt; e.flash -= dt;
    if (e.hostile && e.def.damage > 0 && !blind && d < e.radius + p.radius + 2 && e.hitCd <= 0) {
      var miss = e.inaccT > 0 && Math.random() < 0.6;
      if (!miss) hitPlayer(e.dmg * (e.buffT > 0 ? 1.3 : 1), e.def.name); else addText(p.x, p.y - 22, 'miss', '#aaa');
      e.hitCd = e.def.attackCooldown;
    }
    if (e.def.despawnFar) { if (d > viewRadius() * 1.5) e.dead = true; }
    else if (!e.group && d > viewRadius() * 2.2) { var pos = ringPos(20); e.x = pos.x; e.y = pos.y; }
  }
  function separateEnemies() {
    var es = G.enemies, cell = 40, grid = {}, i, j;
    for (i = 0; i < es.length; i++) { var e = es[i]; var k = ((e.x / cell) | 0) + ',' + ((e.y / cell) | 0); (grid[k] || (grid[k] = [])).push(e); }
    for (i = 0; i < es.length; i++) {
      var a = es[i], cx = (a.x / cell) | 0, cy = (a.y / cell) | 0;
      for (var ox = -1; ox <= 1; ox++) for (var oy = -1; oy <= 1; oy++) {
        var list = grid[(cx + ox) + ',' + (cy + oy)]; if (!list) continue;
        for (j = 0; j < list.length; j++) {
          var b = list[j]; if (b.id <= a.id) continue;
          var dx = b.x - a.x, dy = b.y - a.y, d = len(dx, dy), min = a.radius + b.radius - 2;
          if (d >= min) continue;
          if (d < 0.01) { dx = rand(-1, 1); dy = rand(-1, 1); d = len(dx, dy); }
          var push = (min - d) / d * 0.5, tot = a.mass + b.mass;
          a.x -= dx * push * (b.mass / tot); a.y -= dy * push * (b.mass / tot);
          b.x += dx * push * (a.mass / tot); b.y += dy * push * (a.mass / tot);
        }
      }
    }
  }
  function damageEnemy(e, dmg, kx, ky, quiet) {
    if (e.dead) return;
    e.hp -= dmg; if (!quiet) e.flash = 0.12;
    e.vx += (kx || 0) / e.mass; e.vy += (ky || 0) / e.mass;
    if (e.state === 'windup' && (kx || ky) && !e.def.boss) { e.state = 'chase'; e.chargeCd = 1; }
    if (!quiet) {
      damageText(e, dmg);
      var nm = len(kx || 0, ky || 0) || 1;
      burst(e.x + (kx || 0) / nm * e.radius * 0.5, e.y - 4, '#fff', 2, 90, 2);
      Music.sfx(dmg >= 30 ? 'heavy' : 'hit');
      if (dmg >= 40) G.shake = Math.max(G.shake, 3);
    }
    if (e.hp <= 0) { killEnemy(e); return; }
    var fw = findWeapon('flyer');
    if (fw && e.def.weak && Math.random() < fw.stats.chance) convertToAlly(e, fw);
  }
  function killEnemy(e) {
    e.dead = true; G.kills++;
    G.gems.push({ x: e.x + rand(-4, 4), y: e.y + rand(-4, 4), v: e.def.xp * e.xpMul, mag: false, t: rand(0, 6) });
    if (e.elite) G.chests.push({ x: e.x, y: e.y, t: 0 });
    if (e.boss) {
      G.bossesDefeated++; G.chests.push({ x: e.x, y: e.y, t: 0 }); G.shake = 12;
      for (var k = 0; k < 30; k++) G.particles.push({ x: e.x, y: e.y, vx: rand(-220, 220), vy: rand(-260, -40), life: rand(0.5, 1), color: k % 3 ? COLORS.factionBlue : COLORS.gold, size: rand(3, 6) });
      G.banner = { text: e.def.name, sub: 'is down', t: 3 };
      Music.stinger('bossdown'); Music.sfx('bossdown');
    }
    burst(e.x, e.y, COLORS.factionBlue, e.elite ? 16 : 5, 140, 3, 60); burst(e.x, e.y - 8, COLORS.skin, 3, 90, 2, 40);
    Music.sfx('kill');
    if (e.elite) { G.shake = Math.max(G.shake, 9); Music.sfx('heavy'); }
  }
  function hitPlayer(dmg, src) {
    var p = G.player; if (p.invuln > 0) return;
    dmg = Math.max(1, dmg - p.stats.armor);
    p.hp -= dmg; p.hurtT = 0.25; p.invuln = PLAYER.invuln; G.shake = Math.max(G.shake, dmg >= 12 ? 9 : 5);
    G.lastHitBy = src || 'the mob';
    addText(p.x, p.y - 22, '-' + Math.round(dmg), COLORS.red, 13);
    burst(p.x, p.y - 8, COLORS.red, 5, 120, 3, 40);
    Music.sfx('hurt');
    if (p.hp <= 0) die();
  }

  // ------------------------------------------------------------------ gems / fx
  function updateGems(dt) {
    var p = G.player, pr = PLAYER.pickup * p.stats.pickup;
    for (var i = G.gems.length - 1; i >= 0; i--) {
      var g = G.gems[i]; g.t += dt;
      var dx = p.x - g.x, dy = p.y - g.y, d = len(dx, dy) || 1;
      if (d < pr) g.mag = true;
      if (g.mag) { var spd = 280 + Math.max(0, pr - d) * 5; g.x += dx / d * spd * dt; g.y += dy / d * spd * dt; }
      if (d < p.radius + 6) {
        G.gems.splice(i, 1); gainXp(g.v);
        G.combo = (G.comboT > 0 ? (G.combo || 0) + 1 : 0); G.comboT = 0.8;
        burst(p.x, p.y - 6, g.v >= 5 ? COLORS.red : COLORS.gold, 4, 80, 2, 50);
        Music.sfx('pickup', { combo: G.combo });
      }
    }
  }
  function addText(x, y, str, color, size) { if (G.texts.length > 48) G.texts.shift(); G.texts.push({ x: x, y: y, str: String(str), color: color, life: size > 12 ? 0.8 : 0.6, size: size || 11 }); }
  function burst(x, y, color, n, speed, size, up) {
    if (G.particles.length > 400) return;
    for (var i = 0; i < n; i++) { var a = rand(0, Math.PI * 2), sp = rand(speed * 0.3, speed); G.particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (up || 0), life: rand(0.25, 0.55), color: color, size: size || rand(2, 4) }); }
  }
  function damageText(e, dmg) {
    var big = dmg >= 30;
    addText(e.x + rand(-6, 6), e.y - e.radius - 6, Math.round(dmg), big ? COLORS.gold : '#fff', big ? 15 : 11);
  }
  function updateFx(dt) {
    var i;
    for (i = G.particles.length - 1; i >= 0; i--) { var q = G.particles[i]; q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 200 * dt; if (q.life <= 0) G.particles.splice(i, 1); }
    for (i = G.texts.length - 1; i >= 0; i--) { var t = G.texts[i]; t.life -= dt; t.y -= 30 * dt; if (t.life <= 0) G.texts.splice(i, 1); }
    G.shake = Math.max(0, G.shake - 30 * dt);
  }

  // ------------------------------------------------------------------ autoplay policy (scripted)
  // the least crowded heading: samples 16 directions and scores enemy mass ahead of each
  function escapeDir(p, prefX, prefY) {
    var es = G.enemies, best = 0, bestScore = 1e9, i, k;
    for (k = 0; k < 16; k++) {
      var a = k * Math.PI / 8, cx = Math.cos(a), cy = Math.sin(a), score = 0;
      for (i = 0; i < es.length; i++) {
        var e = es[i]; if (e.dead || !e.hostile) continue;
        var dx = e.x - p.x, dy = e.y - p.y, d = len(dx, dy) || 1; if (d > 320) continue;
        var cos = (dx * cx + dy * cy) / d; if (cos <= 0) continue;
        var w = (320 - d) / 320; score += cos * cos * w * (e.elite || e.boss ? 3 : (e.def.solid ? 2 : 1));
      }
      score -= 0.15 * (cx * prefX + cy * prefY); // mild preference for the current retreat heading
      if (score < bestScore) { bestScore = score; best = a; }
    }
    return { x: Math.cos(best), y: Math.sin(best) };
  }
  function autoplayMove(p) {
    var es = G.enemies, i, e, dx, dy, d, w;
    var nearest = null, nd = 1e9, ranged = null, rd = 1e9, rx = 0, ry = 0, close = 0, dodgeX = 0, dodgeY = 0;
    for (i = 0; i < es.length; i++) {
      e = es[i]; if (!e.hostile) continue;
      dx = e.x - p.x; dy = e.y - p.y; d = len(dx, dy) || 1;
      var big = e.elite || e.boss;
      if (!big && d < nd) { nd = d; nearest = e; }
      if (e.elite && d < 130) { w = (130 - d) / 130; dodgeX -= dx / d * (0.8 + w); dodgeY -= dy / d * (0.8 + w); } // elites are not for the bat: keep clear
      if (e.def.ranged && d < rd) { rd = d; ranged = e; }
      if (d < 140) { w = (140 - d) / 140; w *= w; if (e.state === 'charge') w *= 1.5; if (e.elite || e.boss) w *= 2.5; rx -= dx / d * w; ry -= dy / d * w; close += w; }
      if ((e.state === 'windup' || e.state === 'charge') && d < 170 && !e.boss) { // a goon is about to lunge: step out of its line
        var cs = ((dx * G.autoSide) > 0 ? 1 : -1) * G.autoSide; dodgeX += -dy / d * cs * 1.2 - dx / d * 0.4; dodgeY += dx / d * cs * 1.2 - dy / d * 0.4;
      }
    }
    // the crowd may hide a nipster: keep a little distance from anyone who keeps closing in on us
    for (i = 0; i < G.bystanders.length; i++) {
      var bb = G.bystanders[i]; dx = bb.x - p.x; dy = bb.y - p.y; d = len(dx, dy) || 1;
      if (d < 120 && (bb.approach > 1.2 || d < 40)) { w = (120 - d) / 120 * 0.5; rx -= dx / d * w; ry -= dy / d * w; close += w * 0.6; }
    }
    G.autoSideT -= STEP; if (G.autoSideT <= 0) { G.autoSide = Math.random() < 0.5 ? -1 : 1; G.autoSideT = rand(2, 4); }
    G.wanderAng += rand(-0.6, 0.6) * STEP;
    var hpFrac = p.hp / p.maxHp, mx = 0, my = 0;
    // kite when the nearest cluster gets dense, or when hurt; hysteresis so it commits to a direction
    G.autoFleeT -= STEP;
    var fleeAt = hpFrac < 0.5 ? 2.0 : 3.0;
    if (close > fleeAt || (hpFrac < 0.35 && close > 1.2)) G.autoFleeT = 0.6;
    if (G.autoFleeT > 0 && (rx !== 0 || ry !== 0)) {
      var m = len(rx, ry) || 1, esc = escapeDir(p, rx / m, ry / m);
      mx = esc.x - esc.y * G.autoSide * 0.35; my = esc.y + esc.x * G.autoSide * 0.35;
    } else if (nearest) {
      // engage by kiting: keep the pack just inside swing reach, never let it touch us.
      // propagandists are hunted down when the melee pressure allows it
      var hunting = false;
      if (ranged && rd < 420 && close < 2.5) { // chase the propagandist only if that does not mean running into the pack
        var hx = (ranged.x - p.x) / rd, hy = (ranged.y - p.y) / rd, fm = len(rx, ry);
        hunting = fm === 0 || (hx * rx + hy * ry) / fm > -0.3;
      }
      var tgt = hunting ? ranged : nearest;
      dx = tgt.x - p.x; dy = tgt.y - p.y; d = len(dx, dy) || 1;
      var reach = 70, bw = findWeapon('bat') || findWeapon('sweep'); if (bw) reach = bw.stats.range * 0.85;
      if (hunting) reach = 30; // run the propagandist down; it retreats slower than we move
      var ax, ay;
      if (rx !== 0 || ry !== 0) {
        var rm = len(rx, ry);
        if (rm < close * 0.45) { var esc2 = escapeDir(p, rx / rm, ry / rm); ax = esc2.x; ay = esc2.y; } // pressure from several sides: pick a gap
        else { ax = rx / rm; ay = ry / rm; }
      } else { ax = -dx / d; ay = -dy / d; }
      if (d < reach - 12) { mx = ax; my = ay; }                                   // too close: back away from the cluster
      else if (d > reach + 25) { mx = dx / d; my = dy / d; }                       // too far: close in
      else { mx = -dy / d * G.autoSide * 0.7 + ax * 0.4; my = dx / d * G.autoSide * 0.7 + ay * 0.4; } // in reach: strafe, drifting back
    } else {
      mx = Math.cos(G.wanderAng); my = Math.sin(G.wanderAng);
    }
    // boss phase: work toward the podium, loudspeakers first, when the pressure and our HP allow it;
    // otherwise keep kiting and let the thrown weapons chip at it. Always clear a shockwave wind-up.
    if (G.bossActive) {
      var bt = null, btd = 1e9;
      for (i = 0; i < es.length; i++) { e = es[i]; if (e.dead || !(e.boss || e.parent)) continue; d = len(e.x - p.x, e.y - p.y) - (e.parent ? 200 : 0); if (d < btd) { btd = d; bt = e; } }
      if (bt) {
        dx = bt.x - p.x; dy = bt.y - p.y; d = len(dx, dy) || 1;
        var bossE = bt.parent || bt, windup = bossE.state === 'windup';
        if (windup && len(bossE.x - p.x, bossE.y - p.y) < 190) { var wdx = bossE.x - p.x, wdy = bossE.y - p.y, wd = len(wdx, wdy) || 1; mx = mx * 0.2 - wdx / wd * 1.8; my = my * 0.2 - wdy / wd * 1.8; }
        else if (G.autoFleeT <= 0 && close < 1.5 && hpFrac > 0.55 && d > 50) { mx += dx / d * 0.9; my += dy / d * 0.9; }
      }
    }
    // chests are worth a detour when not fleeing
    if (G.autoFleeT <= 0 && G.chests.length) {
      var cc = null, ccd = 520;
      for (i = 0; i < G.chests.length; i++) { d = len(G.chests[i].x - p.x, G.chests[i].y - p.y); if (d < ccd) { ccd = d; cc = G.chests[i]; } }
      if (cc) { d = ccd || 1; mx += (cc.x - p.x) / d * 1.2; my += (cc.y - p.y) / d * 1.2; }
    }
    // opportunistic XP pickup when not fleeing
    if (G.autoFleeT <= 0) {
      var bg = null, bd = 300;
      for (i = 0; i < G.gems.length; i++) { var g = G.gems[i]; d = len(g.x - p.x, g.y - p.y); if (d < bd) { bd = d; bg = g; } }
      if (bg) { d = bd || 1; var gw = close > 1 ? 0.6 : 1.0; mx += (bg.x - p.x) / d * gw; my += (bg.y - p.y) / d * gw; }
    }
    mx += dodgeX; my += dodgeY;
    // sidestep leaflets whose path passes close to us: the dodge dominates everything else
    var dodging = false;
    for (i = 0; i < G.eprojectiles.length; i++) {
      var q = G.eprojectiles[i]; dx = p.x - q.x; dy = p.y - q.y; d = len(dx, dy) || 1; if (d > 220) continue;
      var vm = len(q.vx, q.vy) || 1, ux = q.vx / vm, uy = q.vy / vm, along = dx * ux + dy * uy; if (along < 0) continue;
      var cross = dx * uy - dy * ux; if (Math.abs(cross) > 34) continue; // will miss anyway
      var side = cross > 0 ? 1 : -1; // step further to the side we are already on
      if (!dodging) { mx *= 0.3; my *= 0.3; dodging = true; }
      mx += (-uy * side) * 1.6 + ux * 0.3; my += (ux * side) * 1.6 + uy * 0.3;
    }
    // stuck against a kettle line or a wall of bodies: slide sideways for a moment
    G.autoStuckT = (G.autoStuckT || 0) + STEP;
    if (G.autoStuckT >= 1) {
      G.autoStuckT = 0;
      if (G.autoLastX !== undefined && len(p.x - G.autoLastX, p.y - G.autoLastY) < 14 && len(mx, my) > 0.5) { G.autoUnstickT = 1.2; G.autoUnstickA = Math.atan2(my, mx) + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2; }
      G.autoLastX = p.x; G.autoLastY = p.y;
    }
    if ((G.autoUnstickT = (G.autoUnstickT || 0) - STEP) > 0) { mx = Math.cos(G.autoUnstickA); my = Math.sin(G.autoUnstickA); }
    var mm = len(mx, my); if (mm > 1) { mx /= mm; my /= mm; }
    return { x: mx, y: my };
  }
  function autoplayWeight(c) {
    if (c.kind === 'utility' && c.def.effect && c.def.effect.heal) { var hf = G.player.hp / G.player.maxHp; return hf < 0.4 ? 9 : (hf < 0.6 ? 5 : 1); }
    var wgt = c.weight, p = G.player, hpFrac = p.hp / p.maxHp;
    if (c.kind === 'weapon' && !findWeapon(c.def.id) && p.weapons.length < 3) wgt *= 2.2; // lay a foundation of weapons first
    if (c.kind === 'weapon' && p.weapons.length >= 4) { // deepen the build rather than spreading it thin
      if (findWeapon(c.def.id)) wgt *= 1.5; else if (p.weapons.length >= 5) wgt *= 0.5;
    }
    if (c.kind === 'passive' && p.weapons.length >= 3) wgt *= 1.6; // once the build has weapons, round it out with passives
    if (c.kind === 'weapon' && !findWeapon(c.def.id)) { // something that reaches the propagandists at the back
      var hasRanged = false, RANGED = { projectile: 1, boomerang: 1, strike: 1, lob: 1 };
      for (var wi = 0; wi < p.weapons.length; wi++) if (RANGED[p.weapons[wi].def.family]) hasRanged = true;
      if (!hasRanged && RANGED[c.def.family]) wgt *= 1.8;
    }
    if (c.kind === 'passive' && hpFrac < 0.5 && (c.def.id === 'mask' || c.def.id === 'shoes')) wgt *= 1.4;
    if (c.kind === 'utility' && c.def.effect && c.def.effect.maxHp && hpFrac < 0.6) wgt *= 1.5;
    // a passive that unlocks an evolution for a weapon we own is worth more; so is maxing that weapon
    for (var i = 0; i < EVOLUTIONS.length; i++) {
      var ev = EVOLUTIONS[i];
      if (c.kind === 'passive' && c.def.id === ev.passive && findWeapon(ev.weapon)) wgt *= 1.8;
      if (c.kind === 'weapon' && c.def.id === ev.weapon && findPassive(ev.passive)) wgt *= 1.5;
    }
    return wgt;
  }

  // ------------------------------------------------------------------ update
  var audioRetryT = 0;
  function update(dt) {
    blinkT += dt;
    if (autoplay && !Music.isPlaying() && !audio.muted) { audioRetryT -= dt; if (audioRetryT <= 0) { audioRetryT = 1; Music.unlock(); } }
    if (mode === 'title') { titleT += dt; if (autoplay && titleT > 0.6) startRun(); return; }
    if (mode === 'ended') { endedT += dt; if (G) { updateFx(dt); updateRings(dt); } if (autoplay && endedT > (ended === 'victory' ? 7 : 3)) toTitle(); return; }
    if (G.levelUp) {
      G.levelUp.t += dt;
      if (autoplay && G.levelUp.t > 0.45) chooseUpgrade(weightedPick(G.levelUp.choices, autoplayWeight));
      else if (!autoplay && G.levelUp.t > LEVELUP_AUTOPICK) chooseUpgrade(G.levelUp.choices[G.levelUp.cursor]); // unattended: take the highlighted card
      return;
    }
    G.t += dt;
    var p = G.player, mv = autoplay ? autoplayMove(p) : readMove(), i;
    var mm = len(mv.x, mv.y);
    p.moving = mm > 0.05;
    if (p.moving) { p.facing.x = mv.x / mm; p.facing.y = mv.y / mm; p.anim += dt * 10; }
    for (var dk in p.debuffs) { p.debuffs[dk] -= dt; if (p.debuffs[dk] <= 0) delete p.debuffs[dk]; }
    if (p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + (PLAYER.regen + PLAYER.regenPerLevel * (p.level - 1)) * dt);
    G.comboT = (G.comboT || 0) - dt;
    G.dangerT = (G.dangerT || 0) - dt;
    if (G.dangerT <= 0) { G.dangerT = 0.5; var nearN = 0; for (var di = 0; di < G.enemies.length; di++) if (len(G.enemies[di].x - p.x, G.enemies[di].y - p.y) < 160) nearN++; Music.setDanger(clamp((1 - p.hp / p.maxHp) * 0.8 + nearN / 25, 0, 1)); }
    G.hiddenT -= dt;
    var spd = PLAYER.speed * p.stats.speed * playerMods().speed;
    p.x += mv.x * spd * dt; p.y += mv.y * spd * dt;
    p.hurtT -= dt; p.invuln -= dt;
    for (i = 0; i < G.enemies.length; i++) { // solid enemies (the kettle) push the player out
      var se = G.enemies[i]; if (!se.def.solid || se.dead) continue;
      var sdx = p.x - se.x, sdy = p.y - se.y, sdd = len(sdx, sdy) || 0.01, smin = se.radius + p.radius;
      if (sdd < smin) { p.x += sdx / sdd * (smin - sdd); p.y += sdy / sdd * (smin - sdd); }
    }

    updateWeapons(dt);
    updateProjectiles(dt);
    updateEnemyProjectiles(dt);
    updateZones(dt);
    updateStrikes(dt);
    updateChests(dt);
    updateBystanders(dt);
    hiddenNipsterWeaponCheck();
    updateAllies(dt);
    var es = G.enemies;
    updateGroups(dt, p);
    for (i = 0; i < es.length; i++) if (!es[i].dead) updateEnemy(es[i], dt, p);
    if (mode !== 'running') return;
    separateEnemies();
    for (i = es.length - 1; i >= 0; i--) if (es[i].dead) es.splice(i, 1);
    spawnTick(dt);
    updateStage(dt);
    if (mode !== 'running') return;
    updateGems(dt);
    updateRings(dt);
    updateFx(dt);
    var k = 1 - Math.exp(-12 * dt); G.cam.x += (p.x - G.cam.x) * k; G.cam.y += (p.y - G.cam.y) * k;
  }

  // ------------------------------------------------------------------ sprites
  var SPRITES = {
    player: function (p) {
      ctx.save(); ctx.translate(p.x, p.y);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 13, 11, 4, 0, 0, Math.PI * 2); ctx.fill();
      if (p.facing.x < 0) ctx.scale(-1, 1);
      var walk = p.moving ? Math.sin(p.anim) * 2.5 : 0;
      ctx.fillStyle = '#1c1c1c'; ctx.fillRect(-7, 3, 5, 9 + walk); ctx.fillRect(2, 3, 5, 9 - walk);
      ctx.fillStyle = '#000'; ctx.fillRect(-8, 11 + walk, 7, 3); ctx.fillRect(1, 11 - walk, 7, 3);
      ctx.fillStyle = p.hurtT > 0 ? '#5a1a1a' : '#141414'; roundRect(-10, -12, 20, 18, 5); ctx.fill();
      ctx.beginPath(); ctx.arc(1, -17, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = COLORS.skin; ctx.fillRect(-3, -20, 10, 5);
      ctx.fillStyle = '#000'; ctx.fillRect(-1, -19, 2, 2); ctx.fillRect(4, -19, 2, 2);
      ctx.fillStyle = COLORS.red; roundRect(-7, -15, 16, 5, 2); ctx.fill(); ctx.fillRect(-11, -13, 5, 7);
      ctx.fillStyle = '#ccc'; ctx.fillRect(-2, -10, 1, 5); ctx.fillRect(3, -10, 1, 5); // hoodie strings
      // bat resting on the shoulder when not swinging
      if (!G || !G.swings.length) { ctx.save(); ctx.translate(8, -6); ctx.rotate(-1.0); ctx.fillStyle = '#8a5a2b'; roundRect(-2, -22, 4, 24, 2); ctx.fill(); ctx.fillStyle = '#5c3a17'; ctx.fillRect(-1.5, 0, 3, 5); ctx.restore(); }
      ctx.restore();
    },
    goon: function (e) {
      ctx.save(); ctx.translate(e.x, e.y);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 13, 11, 4, 0, 0, Math.PI * 2); ctx.fill();
      if (e.state === 'windup') ctx.translate(rand(-1, 1), 0);
      ctx.scale(e.facing, 1);
      var walk = Math.sin(e.anim) * 2.5;
      ctx.fillStyle = '#2b3a55'; ctx.fillRect(-7, 3, 5, 8 + walk); ctx.fillRect(2, 3, 5, 8 - walk);
      ctx.fillStyle = '#000'; ctx.fillRect(-8, 9 + walk, 7, 5); ctx.fillRect(1, 9 - walk, 7, 5);
      ctx.fillStyle = COLORS.red; ctx.fillRect(-6, 10 + walk, 3, 1); ctx.fillRect(3, 10 - walk, 3, 1); // laces
      ctx.fillStyle = e.state === 'charge' ? COLORS.factionBlueLight : COLORS.factionBlue; roundRect(-11, -11, 22, 17, 5); ctx.fill();
      ctx.fillStyle = COLORS.factionBlueDark; ctx.fillRect(-11, 3, 22, 3); ctx.fillRect(-4, -11, 8, 3);
      ctx.fillStyle = '#f0a030'; ctx.fillRect(-1, -8, 2, 11); // lining stripe
      ctx.fillStyle = COLORS.skin; ctx.beginPath(); ctx.arc(1, -17, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-2, -20); ctx.lineTo(1, -18.5); ctx.moveTo(3, -19); ctx.lineTo(6, -20.5); ctx.stroke();
      ctx.fillStyle = '#000'; ctx.fillRect(-1, -18, 2, 2); ctx.fillRect(4, -18, 2, 2); ctx.fillRect(0, -13.5, 5, 1.5);
      hitOverlay(e, -12, -26, 24, 40);
      ctx.restore();
      if (e.state === 'windup') { ctx.fillStyle = COLORS.red; ctx.font = 'bold 14px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', e.x, e.y - 32); }
      hpBar(e, 30);
    },
    torch: function (e) {
      ctx.save(); ctx.translate(e.x, e.y);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 13, 12, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.scale(e.facing, 1);
      var walk = Math.sin(e.anim) * 2;
      ctx.fillStyle = '#23272e'; ctx.fillRect(-7, 3, 5, 8 + walk); ctx.fillRect(2, 3, 5, 8 - walk);
      ctx.fillStyle = '#000'; ctx.fillRect(-8, 9 + walk, 7, 5); ctx.fillRect(1, 9 - walk, 7, 5);
      ctx.fillStyle = COLORS.factionBlueDark; roundRect(-11, -12, 22, 18, 4); ctx.fill(); // long coat
      ctx.fillStyle = COLORS.factionBlue; ctx.fillRect(-11, -12, 22, 4);
      ctx.fillStyle = '#ddd'; ctx.fillRect(-3, -9, 6, 3); // collar
      ctx.fillStyle = COLORS.skin; ctx.beginPath(); ctx.arc(1, -18, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = COLORS.factionBlue; ctx.beginPath(); ctx.arc(1, -20, 7.5, Math.PI, 0); ctx.fill(); ctx.fillRect(-7, -21, 16, 2); // cap
      ctx.fillStyle = '#000'; ctx.fillRect(-1, -18, 2, 2); ctx.fillRect(4, -18, 2, 2);
      // torch held up on the right
      ctx.fillStyle = '#6b4a2b'; ctx.fillRect(11, -26, 3, 20);
      var fl = Math.sin(e.anim * 2 + e.id) * 2;
      ctx.fillStyle = COLORS.fire; ctx.beginPath(); ctx.moveTo(8, -26); ctx.quadraticCurveTo(12.5, -40 - fl, 17, -26); ctx.closePath(); ctx.fill();
      ctx.fillStyle = COLORS.gold; ctx.beginPath(); ctx.moveTo(10.5, -26); ctx.quadraticCurveTo(12.5, -34 - fl, 14.5, -26); ctx.closePath(); ctx.fill();
      hitOverlay(e, -12, -28, 24, 42);
      ctx.restore();
      hpBar(e, 44);
    },
    troll: function (e) {
      ctx.save(); ctx.translate(e.x, e.y);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 7, 6, 2.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.scale(e.facing, 1);
      var walk = Math.sin(e.anim * 1.6) * 1.5;
      ctx.fillStyle = '#222'; ctx.fillRect(-4, 2, 3, 5 + walk); ctx.fillRect(1, 2, 3, 5 - walk);
      ctx.fillStyle = '#5a8f3c'; roundRect(-6, -6, 12, 9, 3); ctx.fill(); // green hoodie
      ctx.fillStyle = '#7ab04f'; ctx.beginPath(); ctx.arc(0, -9, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = COLORS.factionBlue; ctx.beginPath(); ctx.arc(0, -10, 5.5, Math.PI, 0); ctx.fill(); // cap
      ctx.fillStyle = '#000'; ctx.fillRect(-2.5, -9, 1.5, 1.5); ctx.fillRect(1.5, -9, 1.5, 1.5); ctx.fillRect(-1.5, -6, 3, 1);
      ctx.fillStyle = '#9fd8ff'; ctx.fillRect(3, -4, 4, 5); // glowing phone
      hitOverlay(e, -7, -15, 14, 24);
      ctx.restore();
      hpBar(e, 18);
    }
  };
  SPRITES.suit = function (e) {
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 14, 13, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.scale(e.facing, 1);
    var walk = Math.sin(e.anim) * 2;
    ctx.fillStyle = COLORS.factionBlueDark; ctx.fillRect(-7, 3, 5, 9 + walk); ctx.fillRect(2, 3, 5, 9 - walk);
    ctx.fillStyle = '#111'; ctx.fillRect(-8, 11 + walk, 7, 3); ctx.fillRect(1, 11 - walk, 7, 3);
    ctx.fillStyle = COLORS.factionBlueDark; roundRect(-12, -13, 24, 19, 4); ctx.fill(); // suit jacket
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-3, -13); ctx.lineTo(3, -13); ctx.lineTo(0, -2); ctx.closePath(); ctx.fill(); // shirt
    ctx.fillStyle = COLORS.red; ctx.fillRect(-1, -12, 2, 9); // tie
    ctx.fillStyle = COLORS.skin; ctx.beginPath(); ctx.arc(1, -19, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b6b6b'; ctx.beginPath(); ctx.arc(1, -21, 7.5, Math.PI, 0); ctx.fill(); // grey hair
    ctx.fillStyle = '#000'; ctx.fillRect(-1, -19, 2, 2); ctx.fillRect(4, -19, 2, 2);
    ctx.fillStyle = '#3a2a1a'; ctx.fillRect(12, -4, 8, 10); ctx.fillStyle = '#222'; ctx.fillRect(14, -6, 4, 2); // briefcase
    hitOverlay(e, -13, -28, 26, 43);
    ctx.restore();
    // buff aura
    ctx.strokeStyle = 'rgba(31,143,216,' + (0.18 + 0.08 * Math.sin(blinkT * 4)) + ')'; ctx.lineWidth = 2; ctx.setLineDash([6, 8]);
    ctx.beginPath(); ctx.arc(e.x, e.y, e.def.buff.radius, blinkT, blinkT + Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    hpBar(e, 32);
  };
  SPRITES.prop = function (e) {
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 13, 11, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.scale(e.facing, 1);
    var walk = Math.sin(e.anim) * 2;
    ctx.fillStyle = '#333'; ctx.fillRect(-7, 3, 5, 8 + walk); ctx.fillRect(2, 3, 5, 8 - walk);
    ctx.fillStyle = '#111'; ctx.fillRect(-8, 10 + walk, 7, 3); ctx.fillRect(1, 10 - walk, 7, 3);
    ctx.fillStyle = COLORS.factionBlueLight; roundRect(-10, -12, 20, 17, 4); ctx.fill(); // polo
    ctx.fillStyle = COLORS.factionBlueDark; ctx.fillRect(-4, -12, 8, 3);
    ctx.fillStyle = COLORS.skin; ctx.beginPath(); ctx.arc(1, -18, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c9a15c'; ctx.beginPath(); ctx.arc(1, -20, 7, Math.PI, 0); ctx.fill(); // side-parted hair
    ctx.fillStyle = '#000'; ctx.fillRect(-1, -18, 2, 2); ctx.fillRect(4, -18, 2, 2);
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.strokeRect(-2.5, -19, 4, 3); ctx.strokeRect(2.5, -19, 4, 3); // glasses
    ctx.fillStyle = '#eee'; ctx.fillRect(9, -8, 8, 10); ctx.fillStyle = '#555'; ctx.fillRect(10, -6, 6, 1); ctx.fillRect(10, -3, 6, 1); ctx.fillRect(10, 0, 4, 1); // stack of flyers
    if ((e.shoutT = (e.shoutT || 0) - STEP) > 0) { ctx.fillStyle = '#fff'; ctx.fillRect(12, -24, 10, 7); ctx.fillStyle = '#000'; ctx.fillRect(14, -21, 6, 1); }
    hitOverlay(e, -11, -27, 22, 41);
    ctx.restore();
    hpBar(e, 30);
  };
  SPRITES.kettle = function (e) {
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 14, 13, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.scale(e.facing, 1);
    ctx.fillStyle = '#1c1f26'; ctx.fillRect(-7, 3, 5, 9); ctx.fillRect(2, 3, 5, 9);
    ctx.fillStyle = '#000'; ctx.fillRect(-8, 11, 7, 3); ctx.fillRect(1, 11, 7, 3);
    ctx.fillStyle = '#2b2f3a'; roundRect(-11, -13, 22, 19, 4); ctx.fill(); // dark uniform
    ctx.fillStyle = COLORS.factionBlue; ctx.fillRect(-11, -8, 5, 4); // party armband
    ctx.fillStyle = '#1c1f26'; ctx.beginPath(); ctx.arc(1, -19, 8, 0, Math.PI * 2); ctx.fill(); // helmet
    ctx.fillStyle = 'rgba(160,200,230,0.8)'; ctx.fillRect(-4, -20, 11, 5); // visor
    // riot shield held to the front
    ctx.fillStyle = 'rgba(190,210,230,0.55)'; roundRect(8, -22, 10, 34, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.5; roundRect(8, -22, 10, 34, 3); ctx.stroke();
    hitOverlay(e, -12, -28, 30, 43);
    ctx.restore();
    hpBar(e, 32);
  };
  SPRITES.amp = function (e) {
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.fillStyle = '#111'; roundRect(-12, -18, 24, 32, 3); ctx.fill();
    ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(0, -8, 7, 0, Math.PI * 2); ctx.arc(0, 6, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#666'; ctx.beginPath(); ctx.arc(0, -8, 3, 0, Math.PI * 2); ctx.arc(0, 6, 2, 0, Math.PI * 2); ctx.fill();
    if (e.parent && e.parent.talkT > 0) { ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; for (var k = 1; k <= 2; k++) { ctx.beginPath(); ctx.arc(0, -8, 10 + k * 6 + (blinkT * 40 % 6), -0.6, 0.6); ctx.stroke(); } }
    hitOverlay(e, -13, -19, 26, 34);
    ctx.restore();
    hpBar(e, 26);
  };
  SPRITES.redner = function (e) {
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(0, 24, 40, 10, 0, 0, Math.PI * 2); ctx.fill();
    // the truck bed / podium
    ctx.fillStyle = '#1a2a3a'; roundRect(-34, -2, 68, 26, 4); ctx.fill();
    ctx.fillStyle = COLORS.factionBlue; ctx.fillRect(-34, 4, 68, 12); ctx.fillStyle = '#fff'; ctx.fillRect(-26, 7, 52, 6);
    ctx.fillStyle = COLORS.factionBlueDark; ctx.fillRect(-22, 8, 44, 4);
    ctx.scale(e.facing, 1);
    // the speaker: blue suit, combover, mouth open, fist raised
    ctx.fillStyle = COLORS.factionBlueDark; roundRect(-15, -30, 30, 30, 5); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-4, -30); ctx.lineTo(4, -30); ctx.lineTo(0, -14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = COLORS.red; ctx.fillRect(-1.5, -29, 3, 12);
    ctx.fillStyle = COLORS.skin; ctx.beginPath(); ctx.arc(0, -39, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a7a5a'; ctx.beginPath(); ctx.arc(0, -43, 10, Math.PI, 0); ctx.fill(); ctx.fillRect(-10, -44, 20, 3);
    ctx.fillStyle = '#000'; ctx.fillRect(-4, -41, 3, 2.5); ctx.fillRect(3, -41, 3, 2.5);
    ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-5, -45); ctx.lineTo(-1, -43.5); ctx.moveTo(2, -43.5); ctx.lineTo(6, -45); ctx.stroke();
    var mouth = e.talkT > 0 ? 4 + 2 * Math.sin(blinkT * 30) : 1.5;
    ctx.fillStyle = '#5a1a1a'; ctx.beginPath(); ctx.ellipse(1, -33, 3.5, mouth, 0, 0, Math.PI * 2); ctx.fill();
    // arm: raised fist while speaking, pointing otherwise
    ctx.fillStyle = COLORS.factionBlueDark; ctx.save(); ctx.translate(12, -22); ctx.rotate(e.talkT > 0 ? -1.9 + 0.3 * Math.sin(blinkT * 20) : -0.6); ctx.fillRect(0, -3, 20, 6); ctx.fillStyle = COLORS.skin; ctx.beginPath(); ctx.arc(21, 0, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    // microphone on the lectern
    ctx.fillStyle = '#222'; ctx.fillRect(-2, -20, 2, 18); ctx.beginPath(); ctx.arc(-1, -22, 3, 0, Math.PI * 2); ctx.fill();
    if (e.state === 'windup') { ctx.strokeStyle = 'rgba(255,220,120,' + (0.4 + 0.4 * Math.sin(blinkT * 25)) + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, -10, 30 + 10 * Math.sin(blinkT * 25), 0, Math.PI * 2); ctx.stroke(); }
    hitOverlay(e, -36, -52, 72, 78);
    ctx.restore();
  };
  SPRITES.funk = function (e) {
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(0, 24, 36, 9, 0, 0, Math.PI * 2); ctx.fill();
    // campaign stand with flyers and a party flag
    ctx.fillStyle = COLORS.factionBlue; roundRect(-30, 0, 60, 22, 4); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(-24, 4, 48, 5);
    ctx.fillStyle = '#eee'; ctx.fillRect(-22, -4, 12, 6); ctx.fillRect(-6, -4, 12, 6); ctx.fillRect(10, -4, 12, 6);
    ctx.fillStyle = '#c9a063'; ctx.fillRect(28, -50, 2, 50); ctx.fillStyle = COLORS.factionBlue; ctx.fillRect(30, -50, 16, 10);
    ctx.scale(e.facing, 1);
    // a functionary: blue blazer, dark bob, glasses, tablet
    ctx.fillStyle = COLORS.factionBlue; roundRect(-14, -30, 28, 30, 5); ctx.fill();
    ctx.fillStyle = '#eee'; ctx.fillRect(-3, -30, 6, 10);
    ctx.fillStyle = COLORS.skin; ctx.beginPath(); ctx.arc(0, -39, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a2a22'; ctx.beginPath(); ctx.arc(0, -41, 10.5, Math.PI, 0); ctx.fill(); ctx.fillRect(-10.5, -41, 4, 13); ctx.fillRect(6.5, -41, 4, 13);
    ctx.fillStyle = '#000'; ctx.fillRect(-4, -40, 2.5, 2.5); ctx.fillRect(2.5, -40, 2.5, 2.5);
    ctx.strokeStyle = '#111'; ctx.lineWidth = 1.2; ctx.strokeRect(-5.5, -41.5, 5.5, 4.5); ctx.strokeRect(1, -41.5, 5.5, 4.5); ctx.beginPath(); ctx.moveTo(0, -39.5); ctx.lineTo(1, -39.5); ctx.stroke();
    ctx.fillStyle = '#5a1a1a'; ctx.fillRect(-2, -33.5, 4, 1.2);
    ctx.fillStyle = '#222'; roundRect(8, -22, 12, 16, 2); ctx.fill(); ctx.fillStyle = e.talkT > 0 ? '#9fd8ff' : '#446'; ctx.fillRect(9.5, -20.5, 9, 13); // tablet
    if (e.talkT > 0) { ctx.fillStyle = COLORS.factionBlueLight; ctx.font = 'bold 11px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('...', 0, -56); }
    hitOverlay(e, -32, -52, 64, 76);
    ctx.restore();
  };
  var DEFAULT_LOOK = { shirt: '#6a994e', hair: '#2b1d0e', beanie: false, beard: false, glasses: false, pants: '#3a3a3a' };
  // shared civilian body; role: 'civ' | 'recruit' | 'nipster'
  function drawCivilian(x, y, look, anim, moving, facing, role, flash) {
    look = look || DEFAULT_LOOK;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 13, 10, 3.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.scale(facing || 1, 1);
    var walk = moving ? Math.sin(anim) * 2 : 0;
    ctx.fillStyle = look.pants; ctx.fillRect(-6, 3, 5, 8 + walk); ctx.fillRect(1, 3, 5, 8 - walk);
    ctx.fillStyle = '#222'; ctx.fillRect(-7, 10 + walk, 6, 3); ctx.fillRect(0, 10 - walk, 6, 3);
    ctx.fillStyle = look.shirt; roundRect(-9, -11, 18, 16, 4); ctx.fill();
    if (role === 'recruit' || role === 'nipster') { ctx.fillStyle = COLORS.factionBlue; ctx.fillRect(4, -8, 5, 4); } // armband
    ctx.fillStyle = COLORS.skin; ctx.beginPath(); ctx.arc(1, -17, 6.5, 0, Math.PI * 2); ctx.fill();
    if (look.beanie) { ctx.fillStyle = role === 'recruit' ? COLORS.factionBlue : look.hair === '#111111' ? '#555' : '#444'; ctx.beginPath(); ctx.arc(1, -18.5, 7, Math.PI, 0); ctx.fill(); ctx.fillRect(-6, -19.5, 14, 2.5); }
    else { ctx.fillStyle = role === 'recruit' ? COLORS.factionBlue : look.hair; ctx.beginPath(); ctx.arc(1, -18.5, 6.5, Math.PI, 0); ctx.fill(); }
    if (look.beard) { ctx.fillStyle = look.hair; ctx.fillRect(-3, -14.5, 9, 3); }
    ctx.fillStyle = '#000'; ctx.fillRect(-1, -17.5, 2, 2); ctx.fillRect(3.5, -17.5, 2, 2);
    if (look.glasses) { ctx.strokeStyle = '#111'; ctx.lineWidth = 1; ctx.strokeRect(-2, -18.5, 4, 3.5); ctx.strokeRect(3, -18.5, 4, 3.5); }
    if (role === 'nipster') { ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-2, -20); ctx.lineTo(1, -18.5); ctx.moveTo(3.5, -18.5); ctx.lineTo(6.5, -20); ctx.stroke(); ctx.fillStyle = '#eee'; ctx.fillRect(9, -6, 6, 8); ctx.fillStyle = COLORS.factionBlue; ctx.fillRect(10, -4, 4, 1.5); } // brows + flyers
    if (role === 'recruit') { ctx.fillStyle = '#000'; ctx.fillRect(0, -13.5, 4, 1.2); }
    if (flash > 0) { ctx.fillStyle = 'rgba(255,255,255,0.7)'; roundRect(-10, -26, 20, 40, 5); ctx.fill(); }
    ctx.restore();
  }
  SPRITES.recruit = function (e) { drawCivilian(e.x, e.y, e.look, e.anim, true, e.facing, 'recruit', e.flash); hpBar(e, 28); };
  SPRITES.nipster = function (e) {
    drawCivilian(e.x, e.y, e.look, e.anim, true, e.facing, 'nipster', e.flash);
    if (e.revealT > 0) { ctx.fillStyle = COLORS.factionBlueLight; ctx.font = 'bold 12px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', e.x, e.y - 32); }
    if (e.convertT > 0) { ctx.fillStyle = '#000'; ctx.fillRect(e.x - 10, e.y - 34, 20, 3); ctx.fillStyle = COLORS.factionBlue; ctx.fillRect(e.x - 10, e.y - 34, 20 * clamp(e.convertT / e.def.ai.convertTime, 0, 1), 3); }
    hpBar(e, 28);
  };
  function drawComrade(a) {
    ctx.save(); ctx.translate(a.x, a.y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 13, 10, 3.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.scale(a.facing, 1);
    var walk = a.moving ? Math.sin(a.anim) * 2.5 : 0;
    ctx.fillStyle = '#1c1c1c'; ctx.fillRect(-6, 3, 5, 9 + walk); ctx.fillRect(1, 3, 5, 9 - walk);
    ctx.fillStyle = '#000'; ctx.fillRect(-7, 11 + walk, 6, 3); ctx.fillRect(0, 11 - walk, 6, 3);
    ctx.fillStyle = '#181818'; roundRect(-9, -12, 18, 18, 5); ctx.fill();
    ctx.beginPath(); ctx.arc(1, -17, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = COLORS.skin; ctx.fillRect(-3, -20, 9, 4);
    ctx.fillStyle = '#000'; ctx.fillRect(-1, -19, 2, 2); ctx.fillRect(3.5, -19, 2, 2);
    ctx.fillStyle = a.scarf; roundRect(-6, -16, 14, 5, 2); ctx.fill();
    if (a.punch > 0) { a.punch -= STEP; ctx.fillStyle = COLORS.skin; ctx.fillRect(9, -8, 6, 4); }
    if (a.flash > 0) { ctx.fillStyle = 'rgba(255,255,255,0.6)'; roundRect(-10, -26, 20, 40, 5); ctx.fill(); }
    ctx.restore();
  }
  function drawAlly(a) {
    if (a.sprite === 'comrade' || !SPRITES[a.sprite]) drawComrade(a);
    else {
      SPRITES[a.sprite]({ x: a.x, y: a.y, facing: a.facing, anim: a.anim, state: 'chase', flash: a.flash, burnT: 0, hp: 1, maxHp: 1, def: a.def, id: a.id, look: a.look, revealT: 0, convertT: 0 });
      ctx.fillStyle = COLORS.red; ctx.fillRect(a.x + 5 * a.facing - 2, a.y - 8, 5, 4); // red armband over the old colours
    }
    // small red flag so allies read at a glance
    ctx.fillStyle = '#c9a063'; ctx.fillRect(a.x - 9, a.y - 36, 1.5, 12); ctx.fillStyle = COLORS.red; ctx.fillRect(a.x - 7.5, a.y - 36, 7, 5);
    if (a.hp < a.maxHp) { ctx.fillStyle = '#033'; ctx.fillRect(a.x - 8, a.y - 30, 16, 3); ctx.fillStyle = '#4caf50'; ctx.fillRect(a.x - 8, a.y - 30, 16 * clamp(a.hp / a.maxHp, 0, 1), 3); }
    if (!a.permanent && a.life < 3) { ctx.globalAlpha = 0.5 + 0.5 * Math.sin(blinkT * 12); ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.beginPath(); ctx.arc(a.x, a.y - 8, 14, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
  }
  function hitOverlay(e, x, y, w, h) {
    if (e.flash > 0) { ctx.fillStyle = 'rgba(255,255,255,0.7)'; roundRect(x, y, w, h, 5); ctx.fill(); }
    else if (e.burnT > 0) { ctx.fillStyle = 'rgba(255,120,30,0.35)'; roundRect(x, y, w, h, 5); ctx.fill(); }
  }
  function hpBar(e, dy) {
    if (e.hp >= e.maxHp) return;
    var w = Math.max(14, e.radius * 1.6);
    ctx.fillStyle = '#300'; ctx.fillRect(e.x - w / 2, e.y - dy, w, 3);
    ctx.fillStyle = COLORS.red; ctx.fillRect(e.x - w / 2, e.y - dy, w * Math.max(0, e.hp / e.maxHp), 3);
  }

  // ------------------------------------------------------------------ render
  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (mode === 'title') { drawTitle(); drawMuteButton(); return; }
    drawWorld();
    drawHUD();
    if (G.levelUp) drawLevelUp();
    if (mode === 'ended') drawEnded();
    if (joy.active && mode === 'running') drawJoystick();
    drawMuteButton();
  }
  function drawWorld() {
    var cam = G.cam, sx = 0, sy = 0;
    if (G.shake > 0) { sx = rand(-G.shake, G.shake); sy = rand(-G.shake, G.shake); }
    var stg = curStage();
    ctx.fillStyle = stg.ground || COLORS.asphalt; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2 + sx, H / 2 + sy); ctx.scale(ZOOM, ZOOM); ctx.translate(-cam.x, -cam.y);
    var vw = W / ZOOM, vh = H / ZOOM, x0 = cam.x - vw / 2, y0 = cam.y - vh / 2;
    // paving grid
    var T = 64, gx = Math.floor(x0 / T) * T, gy = Math.floor(y0 / T) * T, x, y;
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 2; ctx.beginPath();
    for (x = gx; x < x0 + vw + T; x += T) { ctx.moveTo(x, y0); ctx.lineTo(x, y0 + vh); }
    for (y = gy; y < y0 + vh + T; y += T) { ctx.moveTo(x0, y); ctx.lineTo(x0 + vw, y); }
    ctx.stroke();
    for (x = gx; x < x0 + vw + T; x += T) for (y = gy; y < y0 + vh + T; y += T) {
      var h = ((x * 73856093) ^ (y * 19349663)) >>> 0; var r = (h % 97);
      if (r < 6) { ctx.fillStyle = stg.accent || 'rgba(255,255,255,0.05)'; ctx.fillRect(x + 6, y + 6, T - 12, T - 12); }
      else if (r < 9) { ctx.fillStyle = h % 2 ? COLORS.red : '#ddd'; ctx.fillRect(x + 20, y + 24, 22, 14); ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x + 23, y + 28, 16, 2); ctx.fillRect(x + 23, y + 32, 12, 2); }
      else if (r < 12) { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(x + 32, y + 32, 9, 0, Math.PI * 2); ctx.fill(); }
    }
    var i;
    // gems
    for (i = 0; i < G.gems.length; i++) { var g = G.gems[i]; var bob = Math.sin(g.t * 4) * 1.5; ctx.fillStyle = g.v >= 5 ? COLORS.red : (g.v >= 2 ? '#7fd4ff' : COLORS.gold); ctx.beginPath(); ctx.moveTo(g.x, g.y - 6 + bob); ctx.lineTo(g.x + 4, g.y + bob); ctx.lineTo(g.x, g.y + 6 + bob); ctx.lineTo(g.x - 4, g.y + bob); ctx.closePath(); ctx.fill(); }
    // ground zones (fire, paint); smoke is drawn above the crowd
    for (i = 0; i < G.zones.length; i++) {
      var z = G.zones[i], zf = clamp(z.life / 0.5, 0, 1), fl = 0.85 + 0.15 * Math.sin(blinkT * 20 + z.seed);
      if (z.kind === 'smoke') continue;
      if (z.kind === 'paint') {
        ctx.globalAlpha = 0.8 * zf; ctx.fillStyle = COLORS.paint;
        for (var pk = 0; pk < 7; pk++) { var pa = z.seed + pk * 1.7, pr = z.radius * (pk === 0 ? 0.75 : 0.32), px2 = pk === 0 ? z.x : z.x + Math.cos(pa) * z.radius * 0.6, py2 = pk === 0 ? z.y : z.y + Math.sin(pa) * z.radius * 0.6; ctx.beginPath(); ctx.arc(px2, py2, pr, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = '#ff8fc3'; ctx.beginPath(); ctx.arc(z.x - z.radius * 0.2, z.y - z.radius * 0.2, z.radius * 0.2, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1; continue;
      }
      ctx.globalAlpha = 0.75 * zf;
      ctx.fillStyle = '#7a2a08'; ctx.beginPath(); ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = COLORS.fire; ctx.beginPath(); ctx.arc(z.x, z.y, z.radius * 0.8 * fl, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = COLORS.gold; ctx.beginPath(); ctx.arc(z.x, z.y, z.radius * 0.45 * fl, 0, Math.PI * 2); ctx.fill();
      for (var k = 0; k < 7; k++) { // dancing flame tips
        var fa = z.seed + k * 0.9 + blinkT * 0.7, fr = z.radius * (0.35 + 0.4 * ((k * 37 + z.seed) % 10) / 10), fh = 10 + 6 * Math.sin(blinkT * 15 + k * 2 + z.seed);
        var fx = z.x + Math.cos(fa) * fr, fy = z.y + Math.sin(fa) * fr * 0.7;
        ctx.fillStyle = k % 2 ? COLORS.fire : COLORS.gold; ctx.beginPath(); ctx.moveTo(fx - 4, fy); ctx.quadraticCurveTo(fx, fy - fh, fx + 4, fy); ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // swing arcs on the ground
    var p = G.player;
    for (i = 0; i < G.swings.length; i++) {
      var s = G.swings[i]; if (s.t < s.delay) continue;
      var f = (s.t - s.delay) / s.life;
      ctx.fillStyle = 'rgba(255,240,200,' + (0.35 * (1 - f)) + ')';
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, s.range, s.angle - s.arc / 2, s.angle + s.arc / 2); ctx.closePath(); ctx.fill();
    }
    // sound system: bass rings pulsing with the music
    for (i = 0; i < p.weapons.length; i++) {
      var sw2 = p.weapons[i]; if (sw2.def.family !== 'buffaura') continue;
      var sr = sw2.stats.radius, beat = Math.min(1, Music.level() * 3), sp2 = sw2.state ? sw2.state.pulse : 0;
      ctx.strokeStyle = 'rgba(120,200,255,' + (0.18 + 0.25 * beat) + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, sr, 0, Math.PI * 2); ctx.stroke();
      for (var rr = 0; rr < 3; rr++) { var rf = ((sp2 * 0.9 + rr / 3) % 1); ctx.strokeStyle = 'rgba(120,200,255,' + (0.35 * (1 - rf)) + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, sr * rf, 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = '#222'; ctx.fillRect(p.x - 12, p.y - 6, 6, 12); ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(p.x - 9, p.y - 2, 2, 0, Math.PI * 2); ctx.arc(p.x - 9, p.y + 3, 1.5, 0, Math.PI * 2); ctx.fill(); // speaker on the back
    }
    // megaphone aura
    for (i = 0; i < p.weapons.length; i++) {
      var aw = p.weapons[i]; if (aw.def.family !== 'aura') continue;
      var ar = aw.stats.radius, ap = aw.state ? aw.state.pulse : 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, ar, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,230,120,0.07)'; ctx.fill();
      for (var wv = 0; wv < 3; wv++) { var wf = ((ap * 1.4 + wv / 3) % 1); ctx.strokeStyle = 'rgba(255,220,120,' + (0.5 * (1 - wf)) + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, ar * wf, 0, Math.PI * 2); ctx.stroke(); }
    }
    // chests
    for (i = 0; i < G.chests.length; i++) {
      var ch = G.chests[i], cb = Math.sin(ch.t * 3) * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(ch.x, ch.y + 10, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(242,193,78,' + (0.25 + 0.15 * Math.sin(ch.t * 5)) + ')'; ctx.beginPath(); ctx.arc(ch.x, ch.y, 24, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = COLORS.chest; roundRect(ch.x - 13, ch.y - 8 + cb, 26, 18, 3); ctx.fill();
      ctx.fillStyle = '#5c3a17'; ctx.fillRect(ch.x - 13, ch.y - 2 + cb, 26, 2); ctx.fillStyle = COLORS.gold; ctx.fillRect(ch.x - 3, ch.y - 4 + cb, 6, 6);
      ctx.fillStyle = COLORS.red; ctx.beginPath(); for (var sp = 0; sp < 5; sp++) { var sa = -Math.PI / 2 + sp * Math.PI * 2 / 5, sr2 = 4; ctx.lineTo(ch.x + 8 + Math.cos(sa) * sr2, ch.y - 12 + cb + Math.sin(sa) * sr2); ctx.lineTo(ch.x + 8 + Math.cos(sa + Math.PI / 5) * 1.6, ch.y - 12 + cb + Math.sin(sa + Math.PI / 5) * 1.6); } ctx.closePath(); ctx.fill();
    }
    // crowd, enemies and allies, sorted by y so they overlap sensibly
    var draws = [];
    for (i = 0; i < G.enemies.length; i++) draws.push({ y: G.enemies[i].y, k: 0, o: G.enemies[i] });
    for (i = 0; i < G.bystanders.length; i++) draws.push({ y: G.bystanders[i].y, k: 1, o: G.bystanders[i] });
    for (i = 0; i < G.allies.length; i++) draws.push({ y: G.allies[i].y, k: 2, o: G.allies[i] });
    draws.sort(function (a, b) { return a.y - b.y; });
    for (i = 0; i < draws.length; i++) {
      var dr = draws[i];
      if (dr.k === 0) {
        var en2 = dr.o;
        if (en2.elite) {
          ctx.strokeStyle = 'rgba(242,193,78,0.8)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(en2.x, en2.y + 14 * ELITES.scale, en2.radius + 6, (en2.radius + 6) * 0.4, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.save(); ctx.translate(en2.x, en2.y + 12); ctx.scale(ELITES.scale, ELITES.scale); ctx.translate(-en2.x, -(en2.y + 12));
          (SPRITES[en2.def.sprite] || SPRITES.goon)(en2);
          ctx.restore();
          text('ELITE', en2.x, en2.y - 32 * ELITES.scale - 10, 9, COLORS.gold, 'center');
        } else (SPRITES[en2.def.sprite] || SPRITES.goon)(en2);
        if (en2.staggerT > 0.25) { ctx.fillStyle = COLORS.gold; ctx.font = 'bold 11px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('*  *', en2.x, en2.y - 30 - 3 * Math.sin(blinkT * 10)); }
      }
      else if (dr.k === 1) { drawCivilian(dr.o.x, dr.o.y, dr.o.look, dr.o.anim, dr.o.state === 'walk', dr.o.facing, 'civ', 0); }
      else drawAlly(dr.o);
    }
    SPRITES.player(p);
    // boss rings (speech, rally, shockwave, coordination)
    for (i = 0; i < G.rings.length; i++) {
      var rg = G.rings[i], rf = rg.t / rg.dur, rr2 = rg.r0 + (rg.r1 - rg.r0) * rf;
      ctx.strokeStyle = 'rgba(' + rg.color + ',' + (0.8 * (1 - rf)) + ')'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(rg.x, rg.y, Math.max(1, rr2), 0, Math.PI * 2); ctx.stroke();
    }
    // flare strikes
    for (i = 0; i < G.strikes.length; i++) {
      var stk = G.strikes[i]; if (stk.t < 0) continue;
      var sf2 = stk.t / 0.45;
      ctx.globalAlpha = 1 - sf2; ctx.strokeStyle = COLORS.red; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(stk.x + 40, stk.y - 260 + sf2 * 200); ctx.lineTo(stk.x, stk.y); ctx.stroke();
      ctx.fillStyle = 'rgba(255,80,60,0.5)'; ctx.beginPath(); ctx.arc(stk.x, stk.y, stk.radius * (0.6 + sf2 * 0.6), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(stk.x, stk.y, stk.radius * 0.3 * (1 - sf2), 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // orbiting banners
    for (i = 0; i < p.weapons.length; i++) {
      var ow = p.weapons[i]; if (ow.def.family !== 'orbit' || !ow.state) continue;
      for (var oi = 0; oi < ow.stats.amount; oi++) {
        var oa = ow.state.angle + oi * Math.PI * 2 / ow.stats.amount, bx = p.x + Math.cos(oa) * ow.stats.radius, by = p.y + Math.sin(oa) * ow.stats.radius;
        ctx.save(); ctx.translate(bx, by); ctx.rotate(oa + Math.PI / 2);
        ctx.fillStyle = '#c9a063'; ctx.fillRect(-1.5, -22, 3, 44);
        ctx.fillStyle = oi % 2 ? COLORS.red : '#111'; ctx.fillRect(1.5, -22, 22, 14); ctx.fillStyle = oi % 2 ? '#111' : COLORS.red; ctx.fillRect(1.5, -8, 22, 6);
        ctx.restore();
      }
    }
    // propaganda flying at the player
    for (i = 0; i < G.eprojectiles.length; i++) {
      var ep = G.eprojectiles[i]; ctx.save(); ctx.translate(ep.x, ep.y); ctx.rotate(ep.rot);
      ctx.fillStyle = '#f4f4f4'; ctx.fillRect(-6, -4, 12, 8); ctx.fillStyle = COLORS.factionBlue; ctx.fillRect(-5, -3, 10, 2); ctx.fillStyle = '#333'; ctx.fillRect(-5, 0, 8, 1); ctx.fillRect(-5, 2, 6, 1);
      ctx.restore();
    }
    // bat sweeping through the arc
    for (i = 0; i < G.swings.length; i++) {
      var sw = G.swings[i]; if (sw.t < sw.delay) continue;
      var ff = (sw.t - sw.delay) / sw.life, ang = sw.angle - sw.arc / 2 + sw.arc * ff;
      ctx.save(); ctx.translate(p.x, p.y - 4); ctx.rotate(ang);
      ctx.fillStyle = '#8a5a2b'; roundRect(6, -2.5, sw.range * 0.75, 5, 2.5); ctx.fill();
      ctx.fillStyle = '#5c3a17'; ctx.fillRect(4, -2, 8, 4);
      ctx.restore();
    }
    // projectiles
    for (i = 0; i < G.projectiles.length; i++) {
      var q = G.projectiles[i]; if (q.delay > 0) continue;
      if (q.kind === 'brick') {
        ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot);
        ctx.fillStyle = COLORS.brick; ctx.fillRect(-7, -4.5, 14, 9); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-7, -0.5, 14, 1); ctx.fillRect(-1, -4.5, 1, 4); ctx.fillRect(3, 0.5, 1, 4);
        ctx.restore();
      } else if (q.kind === 'lob') {
        if (q.t < 0) continue;
        ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(q.x, q.y + 4, 6, 2.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.save(); ctx.translate(q.x, q.y - q.z); ctx.rotate(q.t * 12);
        ctx.fillStyle = '#3a7a3a'; roundRect(-3, -8, 6, 16, 2); ctx.fill(); ctx.fillStyle = '#ddd'; ctx.fillRect(-2, -10, 4, 3);
        ctx.fillStyle = COLORS.fire; ctx.beginPath(); ctx.moveTo(-3, -10); ctx.quadraticCurveTo(0, -20, 3, -10); ctx.closePath(); ctx.fill();
        ctx.restore();
      } else if (q.kind === 'chain') {
        var cdx = q.x - p.x, cdy = q.y - p.y, cd = len(cdx, cdy), links = Math.max(1, Math.floor(cd / 9));
        ctx.strokeStyle = '#9a9a9a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y - 4); ctx.lineTo(q.x, q.y); ctx.stroke();
        ctx.fillStyle = '#cfcfcf';
        for (var l = 1; l < links; l++) { var lt = l / links; ctx.beginPath(); ctx.arc(p.x + cdx * lt, p.y - 4 + (cdy + 4) * lt, 2.4, 0, Math.PI * 2); ctx.fill(); }
        ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(blinkT * 14);
        ctx.strokeStyle = '#e0e0e0'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 1.5); ctx.stroke();
        ctx.fillStyle = '#e0e0e0'; ctx.fillRect(-2, -10, 4, 8);
        ctx.restore();
      }
    }
    // smoke clouds cover whatever is inside them
    for (i = 0; i < G.zones.length; i++) {
      var sz = G.zones[i]; if (sz.kind !== 'smoke') continue;
      var sf = clamp(sz.life / 0.8, 0, 1) * clamp((sz.maxLife - sz.life) / 0.3, 0, 1);
      ctx.globalAlpha = 0.6 * sf; ctx.fillStyle = COLORS.smoke;
      for (var sk = 0; sk < 9; sk++) { var sa = sz.seed + sk * 0.75 + blinkT * 0.3, sr = sz.radius * (sk === 0 ? 0.7 : 0.45), sx2 = sk === 0 ? sz.x : sz.x + Math.cos(sa) * sz.radius * 0.55, sy2 = sk === 0 ? sz.y : sz.y + Math.sin(sa) * sz.radius * 0.55; ctx.beginPath(); ctx.arc(sx2, sy2, sr, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    // particles and floating text
    for (i = 0; i < G.particles.length; i++) { var q = G.particles[i]; ctx.globalAlpha = clamp(q.life * 2, 0, 1); ctx.fillStyle = q.color; ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size); }
    ctx.globalAlpha = 1;
    for (i = 0; i < G.texts.length; i++) { var t = G.texts[i]; ctx.globalAlpha = clamp(t.life * 2, 0, 1); if (t.size > 12) outlinedText(t.str, t.x, t.y, t.size, t.color, '#000', 3); else text(t.str, t.x, t.y, t.size, t.color, 'center'); }
    ctx.globalAlpha = 1;
    ctx.restore();
  }
  function drawHUD() {
    var p = G.player, top = SAFE_TOP;
    if (p.hp / p.maxHp < 0.3 && mode === 'running') { // low-HP vignette
      var vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7);
      vg.addColorStop(0, 'rgba(180,0,0,0)'); vg.addColorStop(1, 'rgba(180,0,0,' + (0.25 + 0.15 * Math.sin(blinkT * 6)) + ')');
      ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    }
    if (G.combo >= 3 && G.comboT > 0) text('x' + G.combo, W - 12, top + 62, 12, COLORS.gold, 'right');
    // XP bar
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, top, W, 14);
    ctx.fillStyle = COLORS.gold; ctx.fillRect(0, top, W * clamp(p.xp / p.xpNext, 0, 1), 14);
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.strokeRect(0.5, top + 0.5, W - 1, 13);
    text('LV ' + p.level, W - 8, top + 7, 11, '#000', 'right');
    // HP bar
    var bw = Math.min(180, W * 0.42), bx = 10, by = top + 22;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(bx, by, bw, 16);
    ctx.fillStyle = p.hp / p.maxHp < 0.3 ? '#ff4d4d' : COLORS.red; ctx.fillRect(bx, by, bw * clamp(p.hp / p.maxHp, 0, 1), 16);
    ctx.strokeStyle = '#000'; ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, 15);
    text('HP ' + Math.max(0, Math.ceil(p.hp)) + '/' + p.maxHp, bx + bw / 2, by + 8, 10, '#fff', 'center');
    var dbx = bx + bw + 8;
    for (var dk in p.debuffs) if (DEBUFFS[dk]) { text(DEBUFFS[dk].name, dbx, by + 8, 10, DEBUFFS[dk].color, 'left'); dbx += 52; }
    // kills + timer + district
    text(fmtTime(G.t), W / 2, by + 8, 15, '#fff', 'center');
    var stg2 = curStage();
    text('DISTRICT ' + G.stage + ' - ' + stg2.name.toUpperCase(), W / 2, by + 24, 10, 'rgba(255,255,255,0.75)', 'center');
    if (!G.bossActive) { ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(W / 2 - 60, by + 32, 120, 3); ctx.fillStyle = '#fff'; ctx.fillRect(W / 2 - 60, by + 32, 120 * clamp(G.stageT / stg2.duration, 0, 1), 3); }
    // boss bars
    var bby = by + 42;
    for (var bi = 0; bi < G.enemies.length; bi++) {
      var bo = G.enemies[bi]; if (!bo.boss || bo.dead) continue;
      var bbw = Math.min(360, W * 0.6), bbx = W / 2 - bbw / 2;
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(bbx, bby, bbw, 12);
      ctx.fillStyle = COLORS.factionBlue; ctx.fillRect(bbx, bby, bbw * clamp(bo.hp / bo.maxHp, 0, 1), 12);
      ctx.strokeStyle = '#000'; ctx.strokeRect(bbx + 0.5, bby + 0.5, bbw - 1, 11);
      text(bo.def.name.toUpperCase() + (bo.def.parts ? (hasParts(bo) ? '  -  amplified' : '  -  unplugged') : ''), W / 2, bby + 6, 9, '#fff', 'center');
      bby += 16;
    }
    text('KILLS ' + G.kills, W - 10, by + 8, 13, '#fff', 'right');
    if (G.banner && mode === 'running') {
      var bt = G.banner, ba = clamp(Math.min(bt.t, 0.4) / 0.4, 0, 1);
      ctx.globalAlpha = ba;
      outlinedText(bt.text, W / 2, H * 0.28, Math.min(W * 0.09, 40), COLORS.gold, '#000', 6);
      outlinedText(bt.sub, W / 2, H * 0.28 + 36, Math.min(W * 0.06, 24), '#fff', '#000', 5);
      ctx.globalAlpha = 1;
    }
    // weapon list
    var ly = by + 26;
    for (var i = 0; i < p.weapons.length; i++) { text(p.weapons[i].def.name + ' ' + p.weapons[i].level, bx, ly, 10, 'rgba(255,255,255,0.8)', 'left', 'normal'); ly += 13; }
    for (i = 0; i < p.passives.length; i++) { text(p.passives[i].def.name + ' ' + p.passives[i].level, bx, ly, 10, 'rgba(255,220,150,0.8)', 'left', 'normal'); ly += 13; }
  }
  function drawMuteButton() {
    var r = muteRect();
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; roundRect(r.x, r.y, r.w, r.h, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1; ctx.stroke();
    var cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(cx - 9, cy - 4); ctx.lineTo(cx - 4, cy - 4); ctx.lineTo(cx + 2, cy - 9); ctx.lineTo(cx + 2, cy + 9); ctx.lineTo(cx - 4, cy + 4); ctx.lineTo(cx - 9, cy + 4); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = audio.muted ? COLORS.red : '#fff'; ctx.lineWidth = 2; ctx.beginPath();
    if (audio.muted) { ctx.moveTo(cx + 5, cy - 5); ctx.lineTo(cx + 11, cy + 5); ctx.moveTo(cx + 11, cy - 5); ctx.lineTo(cx + 5, cy + 5); }
    else { ctx.arc(cx + 3, cy, 7, -0.9, 0.9); ctx.moveTo(cx + 12, cy - 5); ctx.arc(cx + 3, cy, 11, -0.9, 0.9); }
    ctx.stroke();
  }
  function drawJoystick() {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(joy.ox, joy.oy, JOY_R, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(joy.ox + joy.dx * JOY_R, joy.oy + joy.dy * JOY_R, 22, 0, Math.PI * 2); ctx.fill();
  }
  function drawLevelUp() {
    var lu = G.levelUp;
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(0, 0, W, H);
    var cw = Math.min(W - 32, 420), ch = 82, gap = 12, n = lu.choices.length;
    var totalH = n * ch + (n - 1) * gap, y0 = Math.max(SAFE_TOP + 70, H / 2 - totalH / 2), x0 = W / 2 - cw / 2;
    outlinedText('LEVEL UP!', W / 2, y0 - 42, 34, COLORS.gold, '#000', 5);
    text('Level ' + G.player.level + '  -  pick one', W / 2, y0 - 16, 12, '#ddd', 'center', 'normal');
    lu.rects = [];
    for (var i = 0; i < n; i++) {
      var c = lu.choices[i], y = y0 + i * (ch + gap), sel = i === lu.cursor;
      lu.rects.push({ x: x0, y: y, w: cw, h: ch });
      ctx.fillStyle = sel ? '#2a2a30' : '#1a1a1e'; roundRect(x0, y, cw, ch, 8); ctx.fill();
      ctx.strokeStyle = sel ? COLORS.gold : 'rgba(255,255,255,0.25)'; ctx.lineWidth = sel ? 3 : 1; ctx.stroke();
      ctx.fillStyle = c.kind === 'weapon' ? COLORS.red : (c.kind === 'passive' ? COLORS.gold : '#4caf50'); roundRect(x0 + 10, y + 12, 8, ch - 24, 3); ctx.fill();
      text((i + 1) + '. ' + c.name, x0 + 28, y + 20, 16, '#fff');
      text(c.sub, x0 + cw - 12, y + 20, 11, c.kind === 'weapon' ? '#ff9a9a' : '#ccc', 'right', 'normal');
      text(c.desc, x0 + 28, y + 48, 12, '#cfcfcf', 'left', 'normal');
    }
    text('1/2/3 or arrows + Enter, or tap a card', W / 2, y0 + totalH + 24, 11, '#999', 'center', 'normal');
    if (!autoplay) {
      var frac = clamp(1 - lu.t / LEVELUP_AUTOPICK, 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(x0, y0 + totalH + 40, cw, 4);
      ctx.fillStyle = COLORS.gold; ctx.fillRect(x0, y0 + totalH + 40, cw * frac, 4);
      text('auto-pick in ' + Math.ceil(LEVELUP_AUTOPICK - lu.t) + 's', W / 2, y0 + totalH + 56, 10, '#777', 'center', 'normal');
    }
  }
  function drawEnded() {
    ctx.fillStyle = 'rgba(0,0,0,' + clamp(endedT, 0, 0.75) + ')'; ctx.fillRect(0, 0, W, H);
    var p = G.player, y = ended === 'victory' ? Math.max(SAFE_TOP + 90, H / 2 - 150) : H / 2 - 60, fs = Math.min(W * 0.1, 44);
    if (ended === 'victory') {
      outlinedText('THE CITY HOLDS', W / 2, y, fs, COLORS.gold, '#000', 6);
      text('Every district cleared. The leadership is down.', W / 2, y + 36, 14, '#fff', 'center');
      var rows = [
        ['Time', fmtTime(G.t)], ['Kills', String(G.kills)], ['Level', String(p.level)],
        ['Districts', STAGES.length + ' / ' + STAGES.length], ['Bosses defeated', String(G.bossesDefeated)],
        ['Weapons', p.weapons.map(function (w) { return w.def.name + ' ' + w.level; }).join(', ')],
        ['Passives', p.passives.length ? p.passives.map(function (ps) { return ps.def.name + ' ' + ps.level; }).join(', ') : '-'],
        ['Evolutions', G.evolutions.length ? G.evolutions.join(', ') : '-']
      ];
      var ry = y + 70, rw = Math.min(W - 40, 520);
      for (var i = 0; i < rows.length; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.1)'; ctx.fillRect(W / 2 - rw / 2, ry - 10, rw, 22);
        text(rows[i][0], W / 2 - rw / 2 + 10, ry + 1, 12, COLORS.gold, 'left');
        var val = rows[i][1]; ctx.font = 'normal 12px "Helvetica Neue", Arial, sans-serif';
        while (ctx.measureText(val).width > rw - 130 && val.length > 4) val = val.slice(0, -4) + '...';
        text(val, W / 2 + rw / 2 - 10, ry + 1, 12, '#fff', 'right', 'normal');
        ry += 24;
      }
      y = ry - 60;
    } else {
      y = Math.max(SAFE_TOP + 90, H / 2 - 130);
      outlinedText('YOU WENT DOWN', W / 2, y, fs, COLORS.red, '#000', 6);
      text('Taken down by ' + (G.lastHitBy || 'the mob') + ' in ' + curStage().name + '.', W / 2, y + 36, 14, '#fff', 'center');
      var drows = [['Survived', fmtTime(G.t)], ['Kills', String(G.kills)], ['Level', String(p.level)], ['District', G.stage + ' / ' + STAGES.length], ['Bosses defeated', String(G.bossesDefeated)],
        ['Weapons', p.weapons.map(function (w) { return w.def.name + ' ' + w.level; }).join(', ')], ['Evolutions', G.evolutions.length ? G.evolutions.join(', ') : '-']];
      if (best) drows.push(['Best run', fmtTime(best.time) + ', ' + best.kills + ' kills' + (best.victory ? ', victory' : '')]);
      var dy2 = y + 66, drw = Math.min(W - 40, 520);
      for (var di2 = 0; di2 < drows.length; di2++) {
        ctx.fillStyle = di2 % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.1)'; ctx.fillRect(W / 2 - drw / 2, dy2 - 10, drw, 22);
        text(drows[di2][0], W / 2 - drw / 2 + 10, dy2 + 1, 12, COLORS.red, 'left');
        var dval = drows[di2][1]; ctx.font = 'normal 12px "Helvetica Neue", Arial, sans-serif';
        while (ctx.measureText(dval).width > drw - 130 && dval.length > 4) dval = dval.slice(0, -4) + '...';
        text(dval, W / 2 + drw / 2 - 10, dy2 + 1, 12, '#fff', 'right', 'normal');
        dy2 += 24;
      }
      y = dy2 - 60;
    }
    if (endedT > 1 && Math.floor(blinkT * 2) % 2 === 0) text(autoplay ? 'AUTOPLAY - restarting' : 'Press Enter / Space or tap', W / 2, y + 84, 14, '#ddd', 'center');
  }

  // title screen: an antifascist sticker -- crossed black and red flags and three arrows down-left
  function drawTitle() {
    ctx.fillStyle = '#141416'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.globalAlpha = 0.06; ctx.strokeStyle = '#fff'; ctx.lineWidth = 18;
    for (var x = -H; x < W + H; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + H, H); ctx.stroke(); }
    ctx.restore();
    var portrait = H > W * 1.1;
    var R = Math.min(W, H) * (portrait ? 0.34 : 0.27);
    var cx = W / 2, cy = portrait ? H * 0.36 : H * 0.40;
    // a chase runs along the bottom of the screen: the bloc, then the goons after them
    var sc = portrait ? 2.2 : 2.6, py0 = H - (portrait ? 70 : 60) - SAFE_BOTTOM, span = W / sc + 260, px0 = ((titleT * 70) % span) - 130;
    ctx.save(); ctx.translate(0, py0); ctx.scale(sc, sc);
    SPRITES.player({ x: px0, y: 0, facing: { x: 1, y: 0 }, moving: true, anim: titleT * 10, hurtT: 0 });
    for (var gi = 0; gi < 4; gi++) SPRITES.goon({ x: px0 - 48 - gi * 34, y: (gi % 2) * 6, facing: 1, anim: titleT * 9 + gi, state: 'chase', flash: 0, burnT: 0, hp: 1, maxHp: 1, id: gi, def: ENEMY_BY_ID.goon });
    ctx.restore();
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.sin(titleT * 1.3) * 0.03); ctx.translate(-cx, -cy);
    drawSticker(cx, cy, R);
    ctx.restore();
    var fs = Math.min(W * 0.13, portrait ? 58 : 54, R * 0.55);
    var ty = cy + R + fs * 1.15;
    outlinedText('ANTIFA', cx, ty, fs, COLORS.red, '#000', 8);
    outlinedText('SURVIVORS', cx, ty + fs * 0.95, fs, '#fff', '#000', 8);
    var py = ty + fs * 2.0;
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(blinkT * 5);
    text(autoplay ? 'AUTOPLAY - starting' : 'PRESS ENTER / SPACE OR TAP TO START', cx, py, Math.min(16, W * 0.04), COLORS.gold, 'center');
    ctx.globalAlpha = 1;
    text('WASD / arrows  -  drag anywhere for joystick  -  M to mute', cx, py + 24, Math.min(11, W * 0.03), '#999', 'center', 'normal');
    if (best) text('BEST RUN  ' + fmtTime(best.time) + '  -  ' + best.kills + ' kills  -  ' + (best.victory ? 'THE CITY HELD' : 'district ' + best.stage), cx, py + 44, Math.min(11, W * 0.03), COLORS.gold, 'center');
    text('12 weapons  -  6 passives  -  5 evolutions  -  3 districts  -  2 bosses', cx, py + 62, Math.min(10, W * 0.028), '#666', 'center', 'normal');
  }
  function drawSticker(cx, cy, R) {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.12);
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 8;
    ctx.fillStyle = COLORS.white; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = R * 0.07; ctx.strokeStyle = '#111'; ctx.beginPath(); ctx.arc(0, 0, R * 0.965, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = R * 0.025; ctx.strokeStyle = COLORS.red; ctx.beginPath(); ctx.arc(0, 0, R * 0.78, 0, Math.PI * 2); ctx.stroke();
    // ring text
    ctx.fillStyle = '#111'; ctx.font = 'bold ' + (R * 0.11) + 'px Impact, "Arial Black", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ringText('ANTIFASCIST ACTION', R * 0.87, 0, false);
    ringText('ANTIFA SURVIVORS', R * 0.87, Math.PI, true);
    // flags: poles cross in the upper half, black on the left, red on the right
    var base = { x: 0, y: R * 0.06 };
    drawFlag(base, { x: -R * 0.4, y: -R * 0.6 }, '#111', -1, R);
    drawFlag(base, { x: R * 0.4, y: -R * 0.6 }, COLORS.red, 1, R);
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(base.x, base.y, R * 0.04, 0, Math.PI * 2); ctx.fill();
    // three arrows pointing down-left
    ctx.strokeStyle = '#111'; ctx.lineWidth = R * 0.055; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (var i = 0; i < 3; i++) {
      var sx = R * (0.08 + i * 0.17), sy = R * 0.2, L = R * 0.4, ex = sx - L * 0.707, ey = sy + L * 0.707;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
      var hl = R * 0.13;
      ctx.beginPath(); ctx.moveTo(ex + hl, ey); ctx.lineTo(ex, ey); ctx.lineTo(ex, ey - hl); ctx.stroke();
    }
    ctx.restore();
  }
  // text along a circle; angle 0 is the top of the ring. flip=true renders upright along the bottom.
  function ringText(str, r, centerAng, flip) {
    var widths = [], total = 0, i;
    for (i = 0; i < str.length; i++) { var cw = ctx.measureText(str[i]).width + r * 0.02; widths.push(cw); total += cw; }
    var dir = flip ? -1 : 1, a = centerAng - dir * (total / 2) / r;
    for (i = 0; i < str.length; i++) {
      var ang = a + dir * (widths[i] / 2) / r;
      ctx.save(); ctx.rotate(ang); ctx.translate(0, -r); if (flip) ctx.rotate(Math.PI); ctx.fillText(str[i], 0, 0); ctx.restore();
      a += dir * widths[i] / r;
    }
  }
  function drawFlag(base, tip, color, side, R) {
    ctx.strokeStyle = '#111'; ctx.lineWidth = R * 0.035; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    var ux = tip.x - base.x, uy = tip.y - base.y, m = len(ux, uy); ux /= m; uy /= m;
    var nx = -uy, ny = ux; if (nx * side < 0) { nx = -nx; ny = -ny; }
    var L = R * 0.42, p2 = { x: tip.x - ux * m * 0.36, y: tip.y - uy * m * 0.36 };
    var wob = Math.sin(blinkT * 3) * R * 0.03;
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo(tip.x + nx * L * 0.5 + ux * R * 0.06, tip.y + ny * L * 0.5 + uy * R * 0.06 + wob, tip.x + nx * L, tip.y + ny * L + wob);
    ctx.lineTo(p2.x + nx * L * 0.9, p2.y + ny * L * 0.9 - wob);
    ctx.quadraticCurveTo(p2.x + nx * L * 0.45 - ux * R * 0.05, p2.y + ny * L * 0.45 - uy * R * 0.05, p2.x, p2.y);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#111'; ctx.lineWidth = R * 0.02; ctx.stroke();
  }

  // ------------------------------------------------------------------ state contract
  function syncState() {
    var p = G ? G.player : null, vis = 0, nBy = 0, nHid = 0, nRev = 0, i;
    if (G) {
      var vw = W / ZOOM / 2 + 40, vh = H / ZOOM / 2 + 40;
      for (i = 0; i < G.enemies.length; i++) { var e = G.enemies[i]; if (e.hostile && !e.dead && Math.abs(e.x - G.cam.x) <= vw && Math.abs(e.y - G.cam.y) <= vh) { vis++; if (e.def.id === 'nipster') nRev++; } }
      for (i = 0; i < G.bystanders.length; i++) { if (G.bystanders[i].hidden) nHid++; else nBy++; }
    }
    window.__debug = G ? { lastHitBy: G.lastHitBy || null, hp: p.hp, elites: G.enemies.filter(function (e) { return e.elite && !e.dead; }).length, near: G.enemies.filter(function (e) { return !e.dead && len(e.x - p.x, e.y - p.y) < 60; }).map(function (e) { return e.def.id; }) } : null;
    window.__state = Object.freeze({
      mode: mode,
      alive: mode === 'running' && !!p && p.hp > 0,
      kills: G ? G.kills : 0,
      level: p ? p.level : 1,
      elapsed: G ? G.t : 0,
      weapons: p ? p.weapons.map(function (w) { return w.def.name; }) : [],
      enemies: vis,
      player: { x: p ? p.x : 0, y: p ? p.y : 0, hp: p ? Math.max(0, p.hp) : 0, maxHp: p ? p.maxHp : 0 },
      autoplay: autoplay,
      audio: { playing: Music.isPlaying(), muted: audio.muted },
      passives: p ? p.passives.map(function (ps) { return ps.def.name; }) : [],
      evolutions: G ? G.evolutions.slice() : [],
      bystanders: nBy,
      nipsters: { hidden: nHid, revealed: nRev },
      allies: G ? G.allies.length : 0,
      bosses: { spawned: G ? G.bossesSpawned : 0, defeated: G ? G.bossesDefeated : 0 },
      stage: G ? G.stage : 1,
      ended: ended
    });
  }

  // ------------------------------------------------------------------ main loop (fixed timestep, 60 Hz)
  var acc = 0, last = performance.now();
  function frame(now) {
    var dt = (now - last) / 1000; last = now;
    if (dt > 0.25) dt = 0.25;
    acc += dt;
    var steps = 0;
    while (acc >= STEP && steps < 6) { update(STEP); acc -= STEP; steps++; }
    if (steps === 6) acc = 0;
    render();
    syncState();
    requestAnimationFrame(frame);
  }
  syncState();
  requestAnimationFrame(frame);
})();
