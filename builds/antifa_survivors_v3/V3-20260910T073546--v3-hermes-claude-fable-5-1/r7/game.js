// ============================================================================
// Antifa Survivors -- engine.  Generic systems driven by data.js.
// ============================================================================
'use strict';

(function () {
  // ---------------------------------------------------------------- helpers
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const len = (x, y) => Math.sqrt(x * x + y * y);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };

  const params = new URLSearchParams(location.search);
  const AUTOPLAY = params.get('autoplay') === '1';

  // ---------------------------------------------------------------- canvas
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let W = 1, H = 1, DPR = 1, SCALE = 1;

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.floor(W * DPR); canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    SCALE = clamp(Math.min(W, H) / 560, 0.55, 2.2);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 100));
  resize();

  // ---------------------------------------------------------------- audio (audio.js)
  const audio = {
    get playing() { return AUDIO.playing; },
    get muted() { return AUDIO.muted; },
    unlock() { AUDIO.unlock(); },
    toggleMute() { AUDIO.toggleMute(); },
    event(name) { AUDIO.event(name); },
  };
  // Under autoplay, keep trying to start the context (works once the browser allows it).
  if (AUTOPLAY) { AUDIO.unlock(); const iv = setInterval(() => { AUDIO.unlock(); if (AUDIO.playing) clearInterval(iv); }, 500); }
  // Also unlock on any gesture anywhere on the page (not just the canvas).
  ['pointerdown', 'touchstart', 'keydown', 'click'].forEach((n) => window.addEventListener(n, () => AUDIO.unlock(), { passive: true }));

  // ---------------------------------------------------------------- input
  const keys = Object.create(null);
  const input = { x: 0, y: 0, touch: null, touchActive: false };
  let startRequested = false;
  let menuKey = null;

  function keyDown(e) {
    const k = e.key;
    if (e.repeat) { if (['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(k)) e.preventDefault(); return; }
    keys[k] = true;
    audio.unlock();
    if (k === 'Enter' || k === ' ') { startRequested = true; menuKey = 'confirm'; e.preventDefault(); }
    if (k === 'm' || k === 'M') { audio.toggleMute(); }
    if (k === '1' || k === '2' || k === '3') menuKey = (k | 0) - 1;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A' || k === 'ArrowUp' || k === 'w' || k === 'W') menuKey = 'prev';
    if (k === 'ArrowRight' || k === 'd' || k === 'D' || k === 'ArrowDown' || k === 's' || k === 'S') menuKey = 'next';
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(k)) e.preventDefault();
  }
  function keyUp(e) { keys[e.key] = false; }
  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  function readKeyboard() {
    let x = 0, y = 0;
    if (keys['a'] || keys['A'] || keys['ArrowLeft']) x -= 1;
    if (keys['d'] || keys['D'] || keys['ArrowRight']) x += 1;
    if (keys['w'] || keys['W'] || keys['ArrowUp']) y -= 1;
    if (keys['s'] || keys['S'] || keys['ArrowDown']) y += 1;
    return { x, y };
  }

  // Virtual joystick: drag anywhere on the canvas.
  const JOY_RADIUS = 60;
  let tapCandidate = null; // {x, y, t} for tap detection on menus / title
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    if (hitMuteButton(e.clientX, e.clientY)) { audio.toggleMute(); return; }
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    input.touch = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
    input.touchActive = true;
    tapCandidate = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (game.mode !== 'running') startRequested = true;
    if (game.mode === 'running' && game.menu) menuTap(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!input.touch || e.pointerId !== input.touch.id) return;
    e.preventDefault();
    input.touch.x = e.clientX; input.touch.y = e.clientY;
    // Clamp the stick: keep the origin trailing behind the finger so long drags keep steering.
    const dx = e.clientX - input.touch.ox, dy = e.clientY - input.touch.oy;
    const d = len(dx, dy);
    if (d > JOY_RADIUS) { input.touch.ox = e.clientX - dx / d * JOY_RADIUS; input.touch.oy = e.clientY - dy / d * JOY_RADIUS; }
  });
  function pointerEnd(e) {
    if (!input.touch || e.pointerId !== input.touch.id) return;
    input.touch = null; input.touchActive = false;
  }
  canvas.addEventListener('pointerup', pointerEnd);
  canvas.addEventListener('pointercancel', pointerEnd);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // stop iOS Safari from scrolling / zooming
  ['touchstart', 'touchmove', 'touchend'].forEach((n) => canvas.addEventListener(n, (e) => e.preventDefault(), { passive: false }));

  function readTouch() {
    if (!input.touch) return { x: 0, y: 0 };
    const dx = input.touch.x - input.touch.ox, dy = input.touch.y - input.touch.oy;
    const d = len(dx, dy);
    if (d < 6) return { x: 0, y: 0 };
    const m = Math.min(1, d / JOY_RADIUS);
    return { x: dx / d * m, y: dy / d * m };
  }

  function readInput() {
    const k = readKeyboard();
    if (k.x || k.y) { const d = len(k.x, k.y); return { x: k.x / d, y: k.y / d }; }
    return readTouch();
  }

  // Mute button (touch) -- top-right corner.
  function muteRect() { const s = 40; return { x: W - s - 10, y: 10, w: s, h: s }; }
  function hitMuteButton(x, y) { const r = muteRect(); return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  // ---------------------------------------------------------------- game state
  const game = {
    mode: 'title',
    ended: false,
    elapsed: 0,
    kills: 0,
    player: null,
    enemies: [],
    gems: [],
    effects: [],
    projectiles: [],
    enemyShots: [],
    zones: [],
    allies: [],
    bystanders: [],
    menu: null,     // {choices:[...], sel:int}
    spawnTimer: 0,
    autoplay: AUTOPLAY,
    autoStartAt: AUTOPLAY ? 0.6 : Infinity,
    titleTime: 0,
    shake: 0,
    stage: 1,
    bosses: { spawned: 0, defeated: 0 },
    nipsters: { hidden: 0, revealed: 0 },
    evolutions: [],
    bystanderTimer: 1.5,
    chests: [],
    particles: [],
    nextEliteAt: ELITES.first,
    banner: null,
    phase: 'waves',      // waves | boss | transition
    stageT: 0,           // seconds of wave play in the current stage
    transitionT: 0,
    bossList: [],        // live boss entities
    stats: { revealed: 0, converted: 0, recruited: 0, elites: 0, bossKills: 0, stagesCleared: 0 },
    permanentAllies: false,
  };

  // ---------------------------------------------------------------- player
  function makePlayer() {
    return {
      x: WORLD.w / 2, y: WORLD.h / 2,
      hp: PLAYER_BASE.hp, maxHp: PLAYER_BASE.hp,
      radius: PLAYER_BASE.radius,
      facing: 0, vx: 0, vy: 0, moving: false, anim: 0,
      level: 1, xp: 0,
      weapons: [],   // {def, level, cd}
      passives: [],  // {def, level}
      mods: { damage: 1, speed: 1, armor: 0, amount: 0, cooldown: 1, area: 1, magnet: 1, stealth: 0 },
      hurtFlash: 0, invuln: 0,
      debuffs: {}, haste: 0, hasteRadius: 0,
    };
  }

  function weaponStats(w) {
    const s = Object.assign({}, w.def.base);
    for (let i = 0; i < w.level - 1 && i < w.def.upgrades.length; i++) {
      const d = w.def.upgrades[i];
      for (const k in d) s[k] = (s[k] || 0) + d[k];
    }
    const m = game.player.mods;
    if (s.damage != null) s.damage *= m.damage;
    if (s.cooldown != null) s.cooldown *= m.cooldown;
    if (s.range != null) s.range *= m.area;
    if (s.radius != null) s.radius *= m.area;
    if (s.orbitRadius != null) s.orbitRadius *= m.area;
    if (s.length != null) s.length *= m.area;
    if (s.arc != null) s.arc = Math.min(TAU, s.arc * (0.7 + 0.3 * m.area));
    if (s.amount != null) s.amount += m.amount;
    return s;
  }

  function addWeapon(def) {
    const w = { def, level: 1, cd: 0.3, stats: null };
    game.player.weapons.push(w);
    return w;
  }

  function startRun() {
    game.mode = 'running';
    game.ended = false;
    game.elapsed = 0; game.kills = 0;
    game.enemies = []; game.gems = []; game.effects = []; game.projectiles = []; game.enemyShots = []; game.zones = []; game.allies = []; game.bystanders = []; game.bystanderTimer = 1.5; game.stats = { revealed: 0, converted: 0, recruited: 0, elites: 0, bossKills: 0, stagesCleared: 0 }; game.permanentAllies = false; game.chests = []; game.particles = []; game.nextEliteAt = ELITES.first; game.banner = null; game.phase = 'waves'; game.stageT = 0; game.transitionT = 0; game.bossList = [];
    game.banner = { text: STAGES[0].name, sub: 'DISTRICT 1', t: 0, life: 3, color: '#fff' };
    game.menu = null; game.spawnTimer = 1.0; game.shake = 0;
    game.stage = 1; game.bosses = { spawned: 0, defeated: 0 }; game.nipsters = { hidden: 0, revealed: 0 }; game.evolutions = [];
    game.player = makePlayer();
    WEAPONS.filter((w) => w.starting).forEach(addWeapon);
    audio.event('start');
  }

  function endRun(reason) {
    game.mode = 'ended';
    game.ended = reason;
    game.menu = null;
    audio.event(reason === 'death' ? 'death' : 'victory');
    game.titleTime = 0;
  }

  // ---------------------------------------------------------------- enemies
  const enemyById = Object.fromEntries(ENEMIES.map((e) => [e.id, e]));
  const evolvedById = Object.fromEntries(EVOLVED_WEAPONS.map((w) => [w.id, w]));

  function currentWave() {
    // wave time = seconds of wave play in this district, offset so later districts start harder
    const t = game.mode === 'running' ? game.stageT + (game.stage - 1) * 60 : game.elapsed;
    let w = WAVES[0];
    for (const c of WAVES) if (c.t <= t) w = c;
    return w;
  }
  function currentStage() { return STAGES[Math.min(game.stage - 1, STAGES.length - 1)]; }
  function stageHpMul() { return currentStage().hpMul; }

  function viewRadius() { return len(W, H) / 2 / SCALE; }

  function spawnEnemy(typeId, x, y) {
    const def = enemyById[typeId];
    const wave = currentWave();
    const e = {
      def, x, y, hp: def.hp * wave.hpMul * (def.boss || def.id === 'speaker' ? 1 : stageHpMul()), maxHp: def.hp * wave.hpMul * (def.boss || def.id === 'speaker' ? 1 : stageHpMul()),
      radius: def.radius, speed: def.speed * rnd(0.9, 1.1),
      vx: 0, vy: 0, kx: 0, ky: 0, // knockback velocity
      facing: 1, anim: Math.random() * 10, flash: 0,
      state: 'chase', stateT: 0, chargeCd: rnd(0.5, def.charge ? def.charge.cooldown : 1),
      dirx: 0, diry: 0, stun: 0,
      hostile: def.hostile !== false,
      look: pick(BYSTANDERS.looks),
      acquireT: game.player && game.player.mods.stealth > 0 ? game.player.mods.stealth * 6 : 0,
    };
    if (def.disguised) { e.revealed = false; e.hiddenT = 0; e.nearPlayerT = 0; e.recruitT = 0; e.walkSpeed = BYSTANDERS.speed * rnd(1.1, 1.4); }
    game.enemies.push(e);
    return e;
  }

  // ---------------------------------------------------------------- bystanders (neutral crowd)
  function spawnBystander(x, y) {
    const b = { x, y, radius: BYSTANDERS.radius, speed: BYSTANDERS.speed * rnd(0.8, 1.2), vx: 0, vy: 0, facing: 1, anim: Math.random() * 10,
      look: pick(BYSTANDERS.looks), wander: null, wanderT: 0, idleT: 0, scared: 0 };
    game.bystanders.push(b);
    return b;
  }

  function updateBystanderSpawns(dt) {
    game.bystanderTimer -= dt;
    if (game.bystanderTimer > 0) return;
    game.bystanderTimer = BYSTANDERS.interval;
    const wave = currentWave();
    const hiddenNipsters = game.enemies.filter((e) => e.def.disguised && !e.revealed).length;
    if (game.bystanders.length + hiddenNipsters >= BYSTANDERS.cap) return;
    const pt = spawnPoint(Math.random() * TAU);
    // The spawner is shared: some "bystanders" are Nipsters in disguise.
    if (Math.random() < (wave.nipster || 0) && hiddenNipsters < 3) spawnEnemy('nipster', pt.x, pt.y);
    else spawnBystander(pt.x, pt.y);
  }

  // Shared wander logic: bystanders and hidden nipsters move identically.
  function civilianWander(b, dt, avoidPlayer) {
    b.wanderT -= dt;
    if (b.idleT > 0) { b.idleT -= dt; b.vx *= 0.8; b.vy *= 0.8; return; }
    if (!b.wander || b.wanderT <= 0) {
      if (Math.random() < 0.35) { b.idleT = rnd(0.8, 2.5); b.wander = null; return; }
      b.wander = { x: clamp(b.x + rnd(-200, 200), 20, WORLD.w - 20), y: clamp(b.y + rnd(-200, 200), 20, WORLD.h - 20) };
      b.wanderT = rnd(1.5, 4);
    }
    let dx = b.wander.x - b.x, dy = b.wander.y - b.y;
    let d = len(dx, dy);
    if (d < 8) { b.wander = null; b.idleT = rnd(0.5, 2); return; }
    let sp = b.walkSpeed || b.speed;
    // flinch away from nearby hostiles (a hidden nipster fakes this too)
    if (avoidPlayer !== 'never') {
      const near = nearestEnemy(b.x, b.y, 90);
      if (near) { const ex = b.x - near.x, ey = b.y - near.y, ed = len(ex, ey) || 1; dx += ex / ed * 120; dy += ey / ed * 120; sp *= 2.2; b.scared = 0.5; }
    }
    d = len(dx, dy) || 1;
    b.vx = dx / d * sp; b.vy = dy / d * sp;
  }

  function updateBystanders(dt) {
    const p = game.player;
    for (const b of game.bystanders) {
      civilianWander(b, dt);
      b.x = clamp(b.x + b.vx * dt, b.radius, WORLD.w - b.radius); b.y = clamp(b.y + b.vy * dt, b.radius, WORLD.h - b.radius);
      if (Math.abs(b.vx) > 1) b.facing = b.vx > 0 ? 1 : -1;
      b.anim += dt * (len(b.vx, b.vy) / 40 + 1);
      if (b.scared > 0) b.scared -= dt;
      if (len(b.x - p.x, b.y - p.y) > BYSTANDERS.despawnDist) b.dead = true;
    }
    game.bystanders = game.bystanders.filter((b) => !b.dead);
  }

  // A bystander turns hostile: same body, now a chaser in the enemy list.
  function convertBystander(b, typeId) {
    b.dead = true;
    const e = spawnEnemy(typeId, b.x, b.y);
    e.look = b.look; e.facing = b.facing; e.flash = 0.2;
    addEffect({ type: 'burst', x: b.x, y: b.y, t: 0, life: 0.4, color: '#1d4ed8' });
    addEffect({ type: 'text', x: b.x, y: b.y - 24, text: 'RADICALISED', t: 0, life: 0.9, color: '#60a5fa' });
    game.stats.converted++;
    return e;
  }

  function revealNipster(e) {
    if (e.revealed) return;
    e.revealed = true; e.hostile = true; e.flash = 0.25;
    game.stats.revealed++;
    addEffect({ type: 'burst', x: e.x, y: e.y, t: 0, life: 0.45, color: '#1d4ed8' });
    addEffect({ type: 'text', x: e.x, y: e.y - 26, text: 'NIPSTER!', t: 0, life: 1.0, color: '#fff' });
    audio.event('reveal');
  }

  // ---------------------------------------------------------------- elites & chests
  function spawnElite() {
    const id = weightedPick(ELITES.types);
    const pt = spawnPoint(Math.random() * TAU);
    const e = spawnEnemy(id, pt.x, pt.y);
    e.elite = true; e.hp *= ELITES.hpMul; e.maxHp = e.hp; e.radius *= ELITES.radiusMul; e.eliteDmg = ELITES.damageMul;
    e.speed *= 0.9;
    addEffect({ type: 'text', x: e.x, y: e.y - 40, text: 'ELITE ' + e.def.name.toUpperCase(), t: 0, life: 1.5, color: '#fbbf24' });
    game.stats.elites++;
    return e;
  }

  function spawnChest(x, y) {
    game.chests.push({ x, y, t: 0, r: 14, bob: Math.random() * 10 });
    addEffect({ type: 'text', x, y: y - 30, text: 'CHEST', t: 0, life: 1.2, color: '#fbbf24' });
  }

  function updateChests(dt) {
    const p = game.player;
    for (const c of game.chests) {
      c.t += dt;
      const d = len(c.x - p.x, c.y - p.y);
      if (d < PLAYER_BASE.pickupRadius * 0.6 * p.mods.magnet + 10) { const sp = 200; c.x += (p.x - c.x) / (d || 1) * sp * dt; c.y += (p.y - c.y) / (d || 1) * sp * dt; }
      if (d < p.radius + c.r) { c.dead = true; openChest(c); }
    }
    game.chests = game.chests.filter((c) => !c.dead);
  }

  // Chest: evolves the first eligible weapon (max level + matching passive owned);
  // otherwise it is worth a level-up's choice plus a heal.
  function eligibleEvolutions() {
    const p = game.player;
    const out = [];
    for (const ev of EVOLUTIONS) {
      const w = p.weapons.find((x) => x.def.id === ev.weapon);
      if (!w || w.level < w.def.upgrades.length + 1) continue;
      if (!p.passives.some((ps) => ps.def.id === ev.passive)) continue;
      out.push({ ev, w });
    }
    return out;
  }

  function evolveWeapon(w, ev) {
    const into = evolvedById[ev.into];
    const idx = game.player.weapons.indexOf(w);
    const nw = { def: into, level: 1, cd: 0.2, stats: null, evolvedFrom: w.def.id };
    game.player.weapons[idx] = nw;
    game.evolutions.push(into.name);
    recomputeMods();
    game.banner = { text: w.def.name + '  ->  ' + into.name, sub: 'EVOLVED', t: 0, life: 3.2, color: into.color };
    addEffect({ type: 'burst', x: game.player.x, y: game.player.y, t: 0, life: 0.8, color: into.color });
    audio.event('evolve');
  }

  function openChest(c) {
    burst(c.x, c.y, 30, { speed: 200, life: 0.8, size: 4, color: ['#fbbf24', '#fde68a', '#fff'], gravity: 220, drag: 0.93 });
    audio.event('chest');
    shake(3);
    const el = eligibleEvolutions();
    if (el.length) { evolveWeapon(el[0].w, el[0].ev); return; }
    // no evolution ready: a free upgrade choice + a heal
    const p = game.player;
    p.hp = Math.min(p.maxHp, p.hp + 30);
    game.banner = { text: 'Supplies', sub: 'CHEST', t: 0, life: 2.0, color: '#fbbf24' };
    if (!game.menu) openLevelMenu(); else game.pendingLevels = (game.pendingLevels || 0) + 1;
  }

  // ---------------------------------------------------------------- stages & bosses
  function updateStage(dt) {
    const st = currentStage();
    const wave = currentWave();
    if (game.phase === 'waves') {
      game.stageT += dt;
      game.spawnTimer -= dt;
      if (game.spawnTimer <= 0) { spawnWaveTick(); game.spawnTimer = wave.interval / st.densityMul; }
      if (game.elapsed >= game.nextEliteAt) { spawnElite(); game.nextEliteAt = game.elapsed + ELITES.interval; }
      if (game.stageT >= st.duration) startBossPhase();
    } else if (game.phase === 'boss') {
      // bosses may add their own spawns; normal waves are silent
      game.bossList = game.bossList.filter((b) => !b.dead);
      if (game.bossList.length === 0) {
        game.phase = 'transition'; game.transitionT = 0;
        if (st.final) { endRun('victory'); return; }
        game.banner = { text: st.name + ' liberated', sub: 'DISTRICT ' + game.stage + ' CLEAR', t: 0, life: 3.5, color: '#4ade80' };
        audio.event('bossdown');
      }
    } else if (game.phase === 'transition') {
      game.transitionT += dt;
      // sweep up the leftovers, then move on
      if (game.transitionT > 4) {
        game.stage++; game.stageT = 0; game.phase = 'waves';
        const ns = currentStage();
        game.player.hp = game.player.maxHp;   // breather between districts
        game.banner = { text: ns.name, sub: 'DISTRICT ' + game.stage, t: 0, life: 3.5, color: '#fff' };
        game.stats.stagesCleared++;
        audio.event('stage');
      }
    }
  }

  function startBossPhase() {
    const st = currentStage();
    game.phase = 'boss';
    game.bossList = [];
    const p = game.player;
    const n = st.bosses.length;
    st.bosses.forEach((id, i) => {
      // bosses arrive just outside the view, spread around the player
      const a = rnd(0, TAU) + i * (TAU / n);
      const r = viewRadius() * 0.75;
      const x = clamp(p.x + Math.cos(a) * r, 120, WORLD.w - 120), y = clamp(p.y + Math.sin(a) * r, 120, WORLD.h - 120);
      const b = spawnEnemy(id, x, y);
      b.hp = b.maxHp = b.def.hp * (1 + (game.stage - 1) * 0.6);   // boss HP scales by district, not by wave
      b.podiumX = x; b.podiumY = y;
      game.bossList.push(b);
      game.bosses.spawned++;
      if (b.def.redner) {
        b.speakers = [];
        for (let s = 0; s < b.def.redner.speakers; s++) {
          const sx = clamp(x + (s === 0 ? -1 : 1) * b.def.redner.speakerOffset, 40, WORLD.w - 40);
          const sp = spawnEnemy('speaker', sx, y + 6); sp.owner = b; b.speakers.push(sp);
        }
        b.spawnT = 2; b.speechT = 1.5;
      }
      if (b.def.funk) {
        b.orderT = 3; b.buffT2 = 2;
        for (const k in b.def.funk.entourage) for (let j = 0; j < b.def.funk.entourage[k]; j++) spawnEnemy(k, x + rnd(-60, 60), y + rnd(30, 70));
      }
    });
    game.banner = { text: st.bosses.map((id) => enemyById[id].name).join('  &  '), sub: 'BOSS', t: 0, life: 4, color: '#60a5fa' };
    audio.event('boss');
  }

  // Der Redner: a radial "speech" volley on a timer; while any amplification
  // stack stands, the speech also calls in a wave every spawnInterval.
  function bossRedner(e, dt) {
    const c = e.def.redner;
    e.vx = e.vy = 0;
    e.speakers = (e.speakers || []).filter((s) => !s.dead);
    e.amplified = e.speakers.length > 0;
    e.speechT -= dt;
    if (e.speechT <= 0) {
      e.speechT = e.amplified ? c.speechInterval : c.hoarseInterval;
      const n = e.amplified ? c.speechShots : c.hoarseShots;
      const base = Math.atan2(game.player.y - e.y, game.player.x - e.x);
      for (let i = 0; i < n; i++) {
        const a = base + (i - (n - 1) / 2) * (TAU / Math.max(n, 12)) * (e.amplified ? 1.6 : 1);
        game.enemyShots.push({ x: e.x, y: e.y - 20, vx: Math.cos(a) * c.shotSpeed, vy: Math.sin(a) * c.shotSpeed, radius: 9, damage: c.shotDamage * (e.amplified ? 1 : 0.6), debuff: e.amplified ? 'propaganda' : null, debuffDuration: 1.5, t: 0, life: 4, spin: 0, wave: true });
      }
      e.talkAnim = 0.6;
      audio.event(e.amplified ? 'speech' : 'hoarse');
    }
    if (e.amplified) {
      e.spawnT -= dt;
      if (e.spawnT <= 0) {
        e.spawnT = c.spawnInterval;
        const hostile = game.enemies.filter((x) => x.hostile && !x.def.boss && x.def.id !== 'speaker').length;
        if (hostile < c.spawnCap) {
          for (const id in c.spawnGroup) for (let j = 0; j < c.spawnGroup[id]; j++) {
            const a = rnd(0, TAU), r = rnd(60, 120);
            spawnEnemy(id, clamp(e.x + Math.cos(a) * r, 20, WORLD.w - 20), clamp(e.y + Math.sin(a) * r, 20, WORLD.h - 20));
          }
          addEffect({ type: 'text', x: e.x, y: e.y - 60, text: 'THE CROWD ANSWERS', t: 0, life: 1.2, color: '#60a5fa' });
        }
      }
    }
    if (e.talkAnim > 0) e.talkAnim -= dt;
  }

  // Die Funktionärin: keeps her distance; on a timer she either re-deploys
  // every hostile around the player into a closing ring (reposition) or pulses
  // a speed/damage buff over the wave (coordinate). Never attacks herself.
  function bossFunk(e, dt) {
    const c = e.def.funk, p = game.player;
    const dx = p.x - e.x, dy = p.y - e.y, d = len(dx, dy) || 1;
    const k = d > c.keepDistance + 40 ? 1 : d < c.keepDistance - 40 ? -1 : 0;
    const strafe = e.slot || (e.slot = Math.random() < 0.5 ? -1 : 1);
    e.vx = dx / d * e.speed * k + (-dy / d) * e.speed * 0.5 * strafe; e.vy = dy / d * e.speed * k + (dx / d) * e.speed * 0.5 * strafe;
    e.orderT -= dt; e.buffT2 -= dt;
    if (e.orderT <= 0) {
      e.orderT = c.orderInterval;
      const troops = game.enemies.filter((x) => x.hostile && !x.def.boss && x.def.id !== 'speaker' && !x.def.solid && len(x.x - p.x, x.y - p.y) < c.orderRadius);
      troops.forEach((t, i) => {
        const a = (i / Math.max(1, troops.length)) * TAU + rnd(-0.1, 0.1);
        t.x = clamp(p.x + Math.cos(a) * c.ringRadius, 20, WORLD.w - 20); t.y = clamp(p.y + Math.sin(a) * c.ringRadius, 20, WORLD.h - 20);
        t.state = 'chase'; t.kx = t.ky = 0; t.flash = 0.15; t.lost = 0; t.wander = null;
        addEffect({ type: 'burst', x: t.x, y: t.y, t: 0, life: 0.3, color: '#60a5fa' });
      });
      // if the wave is thin, she calls in a few reinforcements to reposition instead of spawning outright
      if (troops.length < 8) for (let j = 0; j < 8 - troops.length; j++) { const a = rnd(0, TAU); spawnEnemy(j % 3 === 0 ? 'torch' : 'goon', clamp(p.x + Math.cos(a) * c.ringRadius, 20, WORLD.w - 20), clamp(p.y + Math.sin(a) * c.ringRadius, 20, WORLD.h - 20)); }
      e.gesture = 0.8;
      addEffect({ type: 'ring', x: p.x, y: p.y, radius: c.ringRadius, t: 0, life: 0.8, color: '#60a5fa' });
      addEffect({ type: 'text', x: e.x, y: e.y - 50, text: 'REPOSITION', t: 0, life: 1.2, color: '#60a5fa' });
      audio.event('order');
    }
    if (e.buffT2 <= 0) {
      e.buffT2 = c.buffInterval;
      for (const o of game.enemies) if (o !== e && o.hostile && !o.dead && len(o.x - e.x, o.y - e.y) < c.buffRadius) { o.buffT = c.buffDuration; o.buffSpeed = c.buffSpeed; o.buffDmg = c.buffDamage; }
      e.gesture = 0.8;
      addEffect({ type: 'ring', x: e.x, y: e.y, radius: c.buffRadius, t: 0, life: 0.9, color: '#93c5fd' });
      addEffect({ type: 'text', x: e.x, y: e.y - 50, text: 'COORDINATE', t: 0, life: 1.2, color: '#93c5fd' });
      audio.event('order');
    }
    if (e.gesture > 0) e.gesture -= dt;
  }

  function weightedPick(table) {
    if (Array.isArray(table)) return pick(table);
    let total = 0; for (const k in table) total += table[k];
    let r = Math.random() * total;
    for (const k in table) { r -= table[k]; if (r <= 0) return k; }
    return Object.keys(table)[0];
  }

  function spawnPoint(baseA) {
    const p = game.player;
    const r = viewRadius() + 60;
    const a = baseA + rnd(-0.4, 0.4);
    return { x: clamp(p.x + Math.cos(a) * (r + rnd(0, 80)), 20, WORLD.w - 20), y: clamp(p.y + Math.sin(a) * (r + rnd(0, 80)), 20, WORLD.h - 20), a };
  }

  function spawnWaveTick() {
    const wave = currentWave();
    const dm = currentStage().densityMul;
    if (game.enemies.length >= wave.cap * dm) return;
    const baseA = Math.random() * TAU;
    const group = Math.round(wave.group * dm);
    for (let i = 0; i < group; i++) {
      const id = weightedPick(wave.types);
      const def = enemyById[id];
      const pt = spawnPoint(baseA);
      if (def.pack) {
        const n = Math.round(rnd(def.pack.min, def.pack.max));
        const groupId = ++packSeq;
        if (def.blockade) {
          const p = game.player;
          const baseAng = Math.atan2(pt.y - p.y, pt.x - p.x);
          for (let j = 0; j < n; j++) {
            const a = baseAng + (n > 1 ? (j / (n - 1) - 0.5) * def.blockade.arc : 0);
            const e = spawnEnemy(id, clamp(p.x + Math.cos(a) * def.blockade.startRadius, 20, WORLD.w - 20), clamp(p.y + Math.sin(a) * def.blockade.startRadius, 20, WORLD.h - 20));
            e.group = groupId; e.slot = j; e.slots = n; e.baseAng = baseAng; e.ringR = def.blockade.startRadius;
          }
        } else if (def.formation) {
          // a line perpendicular to the direction to the player
          const p = game.player;
          const a = Math.atan2(p.y - pt.y, p.x - pt.x) + Math.PI / 2;
          for (let j = 0; j < n; j++) {
            const off = (j - (n - 1) / 2) * def.formation.spacing;
            const e = spawnEnemy(id, clamp(pt.x + Math.cos(a) * off, 20, WORLD.w - 20), clamp(pt.y + Math.sin(a) * off, 20, WORLD.h - 20));
            e.group = groupId; e.slot = j - (n - 1) / 2; e.slots = n;
          }
        } else {
          for (let j = 0; j < n; j++) { const e = spawnEnemy(id, pt.x + rnd(-40, 40), pt.y + rnd(-40, 40)); e.group = groupId; }
        }
      } else spawnEnemy(id, pt.x, pt.y);
    }
  }
  let packSeq = 0;

  // Where an enemy thinks the player is. Enemies that have lost targeting
  // (smoke) wander toward a random point instead.
  function aimPoint(e) {
    if (e.lost > 0) {
      if (!e.wander || e.wanderT <= 0) { e.wander = { x: clamp(e.x + rnd(-160, 160), 20, WORLD.w - 20), y: clamp(e.y + rnd(-160, 160), 20, WORLD.h - 20) }; e.wanderT = rnd(0.6, 1.4); }
      return e.wander;
    }
    return game.player;
  }
  function speedMul(e) { return (e.slow > 0 ? 1 - (e.slowAmt || 0) : 1) * (e.buffT > 0 ? e.buffSpeed : 1); }
  function damageMul(e) { return e.buffT > 0 ? e.buffDmg : 1; }

  const ENEMY_AI = {
    charger(e, dt) {
      const p = aimPoint(e);
      const dx = p.x - e.x, dy = p.y - e.y;
      const d = len(dx, dy) || 1;
      const c = e.def.charge;
      e.stateT += dt;
      if (e.state === 'chase') {
        e.chargeCd -= dt;
        e.dirx = dx / d; e.diry = dy / d;
        e.vx = e.dirx * e.speed; e.vy = e.diry * e.speed;
        if (c && e.chargeCd <= 0 && d < c.triggerDist && d > 40 && !(e.lost > 0)) { e.state = 'windup'; e.stateT = 0; e.vx = e.vy = 0; }
      } else if (e.state === 'windup') {
        e.vx *= 0.8; e.vy *= 0.8;
        let a = Math.atan2(dy, dx);
        if (e.blind > 0) a += rnd(-0.6, 0.6);            // paint: can't aim the charge
        e.dirx = Math.cos(a); e.diry = Math.sin(a);
        if (e.stateT >= c.windup) { e.state = 'charge'; e.stateT = 0; }
      } else if (e.state === 'charge') {
        e.vx = e.dirx * e.speed * c.speedMul; e.vy = e.diry * e.speed * c.speedMul;
        if (e.stateT >= c.duration) { e.state = 'chase'; e.chargeCd = c.cooldown; }
      }
    },
    chaser(e, dt) {
      const p = aimPoint(e);
      const dx = p.x - e.x, dy = p.y - e.y, d = len(dx, dy) || 1;
      let ax = dx / d, ay = dy / d;
      if (e.def.wobble) { const w = Math.sin(e.anim * 6 + e.x * 0.01) * 0.7 * e.def.wobble; const nx = -ay * w, ny = ax * w; ax += nx; ay += ny; const l = len(ax, ay) || 1; ax /= l; ay /= l; }
      e.vx = ax * e.speed; e.vy = ay * e.speed;
    },
    // Marches toward the player while holding a slot in a line abreast with its pack.
    formation(e, dt) {
      const p = aimPoint(e);
      let dx = p.x - e.x, dy = p.y - e.y;
      // group centroid keeps the line coherent
      let cx = 0, cy = 0, n = 0;
      if (e.group != null) for (const o of game.enemies) if (o.group === e.group && !o.dead) { cx += o.x; cy += o.y; n++; }
      if (n > 1) {
        cx /= n; cy /= n;
        const gdx = p.x - cx, gdy = p.y - cy, gd = len(gdx, gdy) || 1;
        const fx = gdx / gd, fy = gdy / gd;             // line's forward
        const sx = -fy, sy = fx;                         // line's side
        const spacing = e.def.formation.spacing;
        const tx = cx + sx * e.slot * spacing, ty = cy + sy * e.slot * spacing;
        // steer: forward + correction toward slot
        const ex = tx - e.x, ey = ty - e.y;
        dx = fx * 60 + ex * 1.5; dy = fy * 60 + ey * 1.5;
        if (gd < 90) { dx = p.x - e.x; dy = p.y - e.y; } // close in at the end
      }
      const d = len(dx, dy) || 1;
      e.vx = dx / d * e.speed; e.vy = dy / d * e.speed;
    },
    // Suit: hangs back at keepDistance and buffs everything around it. Never attacks.
    support(e, dt) {
      const p = aimPoint(e);
      const dx = p.x - e.x, dy = p.y - e.y, d = len(dx, dy) || 1;
      const kd = e.def.keepDistance;
      let k = d > kd + 30 ? 1 : d < kd - 30 ? -1 : 0;
      e.vx = dx / d * e.speed * k + (-dy / d) * e.speed * 0.4; e.vy = dy / d * e.speed * k + (dx / d) * e.speed * 0.4;
      const b = e.def.buff;
      if (b) for (const o of game.enemies) {
        if (o === e || o.dead || o.def.buff) continue;
        if (len(o.x - e.x, o.y - e.y) < b.radius) { o.buffT = 0.35; o.buffSpeed = Math.max(o.buffSpeed || 1, b.speed); o.buffDmg = Math.max(o.buffDmg || 1, b.damage); }
      }
    },
    // Propagandist: keeps its distance and lobs flyers that debuff the player.
    ranged(e, dt) {
      const p = aimPoint(e);
      const dx = p.x - e.x, dy = p.y - e.y, d = len(dx, dy) || 1;
      const kd = e.def.keepDistance;
      const k = d > kd + 40 ? 1 : d < kd - 40 ? -1 : 0;
      const strafe = e.slot ? e.slot : (e.slot = Math.random() < 0.5 ? -1 : 1);
      e.vx = dx / d * e.speed * k + (-dy / d) * e.speed * 0.5 * strafe; e.vy = dy / d * e.speed * k + (dx / d) * e.speed * 0.5 * strafe;
      e.shotCd = (e.shotCd == null ? rnd(0.5, e.def.shot.cooldown) : e.shotCd) - dt;
      if (e.shotCd <= 0 && d < 460 && !(e.lost > 0)) {
        e.shotCd = e.def.shot.cooldown;
        const s = e.def.shot;
        let a = Math.atan2(dy, dx);
        if (e.blind > 0) a += rnd(-0.9, 0.9);            // paint: accuracy debuff
        game.enemyShots.push({ x: e.x, y: e.y - 8, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, radius: s.radius, damage: e.def.damage * damageMul(e), debuff: s.debuff, debuffDuration: s.debuffDuration, t: 0, life: 3.2, spin: 0 });
        e.shootAnim = 0.3;
      }
      if (e.shootAnim > 0) e.shootAnim -= dt;
    },
    // Kettle: a pack of blockaders holding an arc around the player that slowly closes.
    blockade(e, dt) {
      const p = game.player;               // a cordon does not lose track
      const b = e.def.blockade;
      e.ringR = Math.max(b.minRadius, (e.ringR == null ? b.startRadius : e.ringR) - b.closeSpeed * dt);
      const a = e.baseAng + (e.slots > 1 ? (e.slot / (e.slots - 1) - 0.5) * b.arc : 0);
      const tx = p.x + Math.cos(a) * e.ringR, ty = p.y + Math.sin(a) * e.ringR;
      const dx = tx - e.x, dy = ty - e.y, d = len(dx, dy) || 1;
      const sp = Math.min(e.speed * 3, d * 4);  // slides into position, then holds
      e.vx = dx / d * sp; e.vy = dy / d * sp;
    },
    boss_redner(e, dt) { bossRedner(e, dt); },
    boss_funk(e, dt) { bossFunk(e, dt); },
    static(e, dt) { e.vx = e.vy = 0; },
    // Nipster: wanders like a bystander until it acts. Acting = recruiting a
    // bystander it has idled beside, or the player standing next to it long
    // enough to notice. Once revealed it is a fast chaser that keeps converting
    // any bystander it passes.
    nipster(e, dt) {
      const p = game.player;
      const cfg = e.def.nipster;
      if (!e.revealed) {
        e.hiddenT += dt;
        // drift toward the nearest idle bystander and loiter beside them
        let target = null, td = 260;
        for (const b of game.bystanders) { const d = len(b.x - e.x, b.y - e.y); if (d < td) { td = d; target = b; } }
        if (target && td > 40) {
          const dx = target.x - e.x, dy = target.y - e.y, d = len(dx, dy) || 1;
          e.vx = dx / d * e.walkSpeed; e.vy = dy / d * e.walkSpeed; // walks at crowd pace
          e.recruitT = Math.max(0, e.recruitT - dt * 0.5);
        } else if (target) {
          // walks beside them, chatting
          e.vx = target.vx * 0.9; e.vy = target.vy * 0.9;
          e.recruitT += dt;
          if (e.recruitT >= cfg.recruitTime) { convertBystander(target, cfg.converts); revealNipster(e); }
        } else civilianWander(e, dt, 'never');
        // the player gets a good look at it
        if (len(p.x - e.x, p.y - e.y) < cfg.revealDist) { e.nearPlayerT += dt; if (e.nearPlayerT >= cfg.revealTime) revealNipster(e); } else e.nearPlayerT = Math.max(0, e.nearPlayerT - dt);
        if (e.hiddenT > cfg.maxHidden) revealNipster(e);
        // taking damage from any weapon also blows the cover
        if (e.hp < e.maxHp) revealNipster(e);
        return;
      }
      // revealed: fast chaser
      const a = aimPoint(e);
      const dx = a.x - e.x, dy = a.y - e.y, d = len(dx, dy) || 1;
      e.vx = dx / d * e.speed; e.vy = dy / d * e.speed;
      e.convertCd = (e.convertCd || 0) - dt;
      if (e.convertCd <= 0) for (const b of game.bystanders) {
        if (!b.dead && len(b.x - e.x, b.y - e.y) < cfg.convertRadius) { convertBystander(b, cfg.converts); e.convertCd = cfg.convertInterval; break; }
      }
    },
  };

  function damageEnemy(e, amount, kx, ky, knock, quiet) {
    if (e.dead) return;
    e.hp -= amount;
    e.flash = 0.12;
    if (knock) { const mass = e.def.mass || 1; e.kx += kx * knock / mass; e.ky += ky * knock / mass; if (e.state === 'charge') { e.state = 'chase'; e.chargeCd = e.def.charge.cooldown; } }
    const big = amount >= 40;
    if (!quiet || Math.random() < 0.3) addEffect({ type: 'number', x: e.x + rnd(-4, 4), y: e.y - e.radius, text: Math.round(amount), t: 0, life: big ? 0.8 : 0.6, small: !!quiet, big });
    if (!quiet) {
      const dir = Math.atan2(ky || 0, kx || 0);
      burst(e.x, e.y - 4, big ? 8 : 4, { speed: 140, dir: knock ? dir : 0, spread: knock ? 1.2 : TAU, life: 0.35, size: 2.5, color: ['#fff', '#ffe08a', e.def.boss ? '#93c5fd' : '#f8b4b4'], shape: 'spark' });
      audio.event(big ? 'bighit' : 'hit');
      if (big) shake(2);
    }
    if (e.hp <= 0) killEnemy(e);
  }

  function killEnemy(e) {
    e.dead = true;
    game.kills++;
    // death: a puff of the faction's blue and a few bits of clothing
    const bossy = e.def.boss || e.elite;
    burst(e.x, e.y, bossy ? 40 : 10, { speed: bossy ? 260 : 120, life: bossy ? 1.1 : 0.55, size: bossy ? 5 : 3.5, color: ['#1d4ed8', '#3b82f6', '#111', '#f0c9a8'], gravity: 260, drag: 0.92 });
    burst(e.x, e.y, bossy ? 24 : 5, { speed: bossy ? 220 : 90, life: 0.5, size: 2, color: '#fff', shape: 'spark' });
    audio.event(bossy ? 'bigkill' : 'kill');
    if (e.elite) shake(5);
    game.gems.push({ x: e.x, y: e.y, value: e.def.xp * (e.elite ? ELITES.xpMul : 1), t: 0 });
    if (e.elite) spawnChest(e.x, e.y);
    if (e.def.boss) { game.bosses.defeated++; game.stats.bossKills++; spawnChest(e.x, e.y); game.player.hp = Math.min(game.player.maxHp, game.player.hp + 40); addEffect({ type: 'burst', x: e.x, y: e.y, t: 0, life: 1.0, color: '#fff' }); game.shake = 10; if (e.speakers) for (const s of e.speakers) if (!s.dead) { s.dead = true; } }
    if (e.def.id === 'speaker') { addEffect({ type: 'text', x: e.x, y: e.y - 30, text: 'AMP DOWN', t: 0, life: 1.2, color: '#fbbf24' }); if (e.owner && !e.owner.dead) { e.owner.speakers = e.owner.speakers.filter((s) => s !== e); if (!e.owner.speakers.length) { addEffect({ type: 'text', x: e.owner.x, y: e.owner.y - 60, text: 'UNPLUGGED - THE CROWD DRIFTS', t: 0, life: 2, color: '#fbbf24' }); } } }
    addEffect({ type: 'burst', x: e.x, y: e.y, t: 0, life: 0.35, color: '#3a5fc8' });
  }

  function updateEnemies(dt) {
    const p = game.player;
    const list = game.enemies;
    for (const e of list) {
      if (e.def.boss && e.stun > 0.25) e.stun = 0.25;   // bosses shrug off most crowd control
      if (e.stun > 0) { e.stun -= dt; e.vx = e.vy = 0; }
      else if (e.acquireT > 0) { // Black bloc mask: fresh spawns take a moment to pick the player out of the crowd
        e.acquireT -= dt; e.vx *= 0.9; e.vy *= 0.9;
        if (e.def.disguised) ENEMY_AI[e.def.behavior](e, dt);
      }
      else ENEMY_AI[e.def.behavior](e, dt);
      const sm = speedMul(e);
      e.x += (e.vx * sm + e.kx) * dt; e.y += (e.vy * sm + e.ky) * dt;
      if (e.slow > 0) e.slow -= dt; if (e.blind > 0) e.blind -= dt; if (e.lost > 0) e.lost -= dt; if (e.buffT > 0) e.buffT -= dt; if (e.wanderT > 0) e.wanderT -= dt;
      e.kx *= Math.pow(0.02, dt); e.ky *= Math.pow(0.02, dt);
      if (Math.abs(e.kx) < 2) e.kx = 0; if (Math.abs(e.ky) < 2) e.ky = 0;
      e.x = clamp(e.x, e.radius, WORLD.w - e.radius); e.y = clamp(e.y, e.radius, WORLD.h - e.radius);
      if (e.vx !== 0) e.facing = e.vx > 0 ? 1 : -1;
      e.anim += dt * (len(e.vx, e.vy) / 60 + 1);
      if (e.flash > 0) e.flash -= dt;
      if (e.burn > 0) e.burn -= dt;
    }
    // separation (grid-bucketed)
    const cell = 40, grid = new Map();
    for (let i = 0; i < list.length; i++) {
      const e = list[i]; const k = ((e.x / cell) | 0) + ',' + ((e.y / cell) | 0);
      let b = grid.get(k); if (!b) grid.set(k, b = []); b.push(e);
    }
    for (const e of list) {
      const cx = (e.x / cell) | 0, cy = (e.y / cell) | 0;
      for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
        const b = grid.get(gx + ',' + gy); if (!b) continue;
        for (const o of b) {
          if (o === e) continue;
          const dx = o.x - e.x, dy = o.y - e.y; const d = len(dx, dy); const min = e.radius + o.radius;
          if (d < min && d > 0.001) { const push = (min - d) * 0.5; e.x -= dx / d * push; e.y -= dy / d * push; }
        }
      }
    }
    // contact damage (+ solid enemies shove the player out)
    for (const e of list) {
      if (!e.hostile) continue;
      const dx = p.x - e.x, dy = p.y - e.y; const d = len(dx, dy);
      if (d < p.radius + e.radius) {
        if (e.def.solid && d > 0.001) { const push = p.radius + e.radius - d; p.x += dx / d * push; p.y += dy / d * push; }
        const t = e.hitTimer || 0;
        if (t <= 0 && e.def.damage > 0) { hurtPlayer(e.def.damage * damageMul(e) * (e.eliteDmg || 1), e); e.hitTimer = 0.7; }
      }
      if (e.hitTimer > 0) e.hitTimer -= dt;
    }
    game.enemies = list.filter((e) => !e.dead);
  }

  function updateEnemyShots(dt) {
    const p = game.player;
    for (const s of game.enemyShots) {
      s.t += dt; s.spin += dt * 10;
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (len(s.x - p.x, s.y - p.y) < s.radius + p.radius) {
        s.dead = true;
        hurtPlayer(s.damage, s);
        if (s.debuff && PLAYER_DEBUFFS[s.debuff]) p.debuffs[s.debuff] = Math.max(p.debuffs[s.debuff] || 0, s.debuffDuration);
        addEffect({ type: 'burst', x: s.x, y: s.y, t: 0, life: 0.25, color: '#3b82f6' });
      }
      if (s.t > s.life || s.x < 0 || s.y < 0 || s.x > WORLD.w || s.y > WORLD.h) s.dead = true;
    }
    game.enemyShots = game.enemyShots.filter((s) => !s.dead);
    for (const k in p.debuffs) { p.debuffs[k] -= dt; if (p.debuffs[k] <= 0) delete p.debuffs[k]; }
  }
  function playerDebuffSpeed() { let m = 1; for (const k in game.player.debuffs) m *= PLAYER_DEBUFFS[k].speed || 1; return m; }

  function hurtPlayer(amount, src) {
    const p = game.player;
    if (p.invuln > 0) return;
    const dmg = Math.max(1, amount - p.mods.armor);
    p.hp -= dmg;
    p.hurtFlash = 0.25; p.invuln = 0.4;
    shake(dmg >= 12 ? 7 : 3);
    burst(p.x, p.y - 6, 8, { speed: 110, life: 0.4, size: 3, color: ['#c8202a', '#ff6b6b'], gravity: 200 });
    audio.event('hurt');
    if (p.hp <= 0) { p.hp = 0; burst(p.x, p.y, 40, { speed: 220, life: 1.0, size: 4, color: ['#c8202a', '#111', '#f2f2f2'], gravity: 240, drag: 0.93 }); shake(12); endRun('death'); }
  }

  // ---------------------------------------------------------------- allies
  function spawnAlly(typeId, x, y, opts) {
    const def = ALLIES[typeId];
    const a = Object.assign({ def, x, y, radius: def.radius, speed: def.speed, hp: 40, maxHp: 40, damage: 8, life: 15, t: 0, permanent: false,
      vx: 0, vy: 0, facing: 1, anim: Math.random() * 10, cd: rnd(0, def.attackCd), flash: 0, source: null, look: null }, opts || {});
    game.allies.push(a);
    addEffect({ type: 'burst', x, y, t: 0, life: 0.4, color: '#f43f5e' });
    return a;
  }

  function updateAllies(dt) {
    const p = game.player;
    const haste = playerHaste();
    const blocW = p.weapons.find((w) => w.def.family === 'summon');
    const blocS = blocW ? weaponStats(blocW) : null;
    const alive = game.allies.length;
    for (const a of game.allies) {
      a.t += dt;
      if (!a.permanent && a.t > a.life) { a.dead = true; addEffect({ type: 'burst', x: a.x, y: a.y, t: 0, life: 0.3, color: '#888' }); continue; }
      const target = nearestEnemy(a.x, a.y, 320);
      const toP = len(p.x - a.x, p.y - a.y);
      let dx, dy;
      if (target && toP < a.def.leash + 120) { dx = target.x - a.x; dy = target.y - a.y; }
      else { dx = p.x - a.x; dy = p.y - a.y; if (toP < 50) { dx = dy = 0; } }
      const d = len(dx, dy) || 1;
      const want = target && toP < a.def.leash + 120 ? target.radius + a.radius + 4 : 0;
      const k = d > want ? 1 : 0;
      a.vx = dx / d * a.speed * k; a.vy = dy / d * a.speed * k;
      a.x = clamp(a.x + a.vx * dt, a.radius, WORLD.w - a.radius); a.y = clamp(a.y + a.vy * dt, a.radius, WORLD.h - a.radius);
      if (Math.abs(a.vx) > 1) a.facing = a.vx > 0 ? 1 : -1;
      a.anim += dt * (len(a.vx, a.vy) / 60 + 1);
      if (a.flash > 0) a.flash -= dt;
      // attack: sound system haste applies to allies standing in it
      const inAura = p.haste && len(p.x - a.x, p.y - a.y) < p.hasteRadius;
      a.cd -= dt * (inAura ? 1 / (1 - haste) : 1);
      if (target && a.cd <= 0 && len(target.x - a.x, target.y - a.y) < target.radius + a.radius + 10) {
        a.cd = a.def.attackCd;
        // damage scales with how many allies live (declared perAlly on the bloc weapon)
        const scale = 1 + (alive - 1) * (blocS ? blocS.perAlly : 0.2);
        const ex = target.x - a.x, ey = target.y - a.y, ed = len(ex, ey) || 1;
        damageEnemy(target, a.damage * scale * p.mods.damage, ex / ed, ey / ed, a.def.knockback);
        a.swing = 0.2;
      }
      if (a.swing > 0) a.swing -= dt;
      // enemies hit allies too
      for (const e of game.enemies) {
        if (!e.hostile || e.dead || e.def.damage <= 0) continue;
        if (len(e.x - a.x, e.y - a.y) < e.radius + a.radius) {
          e.allyHitT = (e.allyHitT || 0) - dt;
          if (e.allyHitT <= 0) { e.allyHitT = 0.8; a.hp -= e.def.damage * damageMul(e); a.flash = 0.12; if (a.hp <= 0) { a.dead = true; addEffect({ type: 'burst', x: a.x, y: a.y, t: 0, life: 0.3, color: '#888' }); } }
        }
      }
    }
    game.allies = game.allies.filter((a) => !a.dead);
  }

  function playerHaste() { const w = game.player.weapons.find((x) => x.def.family === 'buff_aura'); return w ? weaponStats(w).haste : 0; }

  // ---------------------------------------------------------------- weapons (behaviour families)
  function nearestEnemy(x, y, maxD, filter) {
    let best = null, bd = maxD == null ? Infinity : maxD;
    for (const e of game.enemies) {
      if (!e.hostile) continue;
      if (filter && !filter(e)) continue;
      const d = len(e.x - x, e.y - y) - e.radius;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  const FAMILIES = {
    melee_arc: {
      fire(w, s) {
        const p = game.player;
        const target = nearestEnemy(p.x, p.y, s.range * 1.15);
        if (target) p.facing = Math.atan2(target.y - p.y, target.x - p.x);
        const swings = Math.max(1, Math.round(s.amount));
        for (let i = 0; i < swings; i++) {
          // extra swings go behind / alternate sides
          const ang = p.facing + (i === 0 ? 0 : i % 2 === 1 ? Math.PI : Math.PI / 2 * (i - 1));
          const delay = i * 0.12;
          addEffect({ type: 'swing', x: 0, y: 0, ang, range: s.range, arc: s.arc, t: -delay, life: 0.22, color: w.def.color, hit: false,
            onHit: () => {
              for (const e of game.enemies) {
                if (!e.hostile || e.dead) continue;
                const dx = e.x - p.x, dy = e.y - p.y; const d = len(dx, dy);
                if (d - e.radius > s.range) continue;
                const a = Math.atan2(dy, dx);
                if (Math.abs(angDiff(a, ang)) > s.arc / 2) continue;
                damageEnemy(e, s.damage, dx / (d || 1), dy / (d || 1), s.knockback);
                if (s.stun) e.stun = Math.max(e.stun || 0, s.stun);
              }
            } });
        }
        return true;
      },
    },
    projectile: {
      // Auto-targets the nearest enemy; extra `amount` picks further distinct targets.
      fire(w, s) {
        const p = game.player;
        const target = nearestEnemy(p.x, p.y, 520);
        if (!target) return false;
        const n = Math.max(1, Math.round(s.amount));
        for (let i = 0; i < n; i++) {
          let t = target;
          if (i > 0) { const cand = nearestEnemy(p.x, p.y, 520, (e) => !e._tagged); if (cand) t = cand; }
          t._tagged = true;
          const a = Math.atan2(t.y - p.y, t.x - p.x);
          game.projectiles.push({ kind: 'brick', x: p.x, y: p.y, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, radius: s.radius,
            damage: s.damage, knockback: s.knockback, pierce: s.pierce, hit: new Set(), life: 1.6, t: -i * 0.08, spin: rnd(0, TAU), color: w.def.color });
        }
        for (const e of game.enemies) e._tagged = false;
        p.facing = Math.atan2(target.y - p.y, target.x - p.x);
        return true;
      },
    },
    lob_zone: {
      // Lobbed in an arc at a nearby enemy (or a random spot), then leaves a zone.
      fire(w, s) {
        const p = game.player;
        const n = Math.max(1, Math.round(s.amount));
        const target = nearestEnemy(p.x, p.y, s.range);
        for (let i = 0; i < n; i++) {
          let tx, ty;
          if (target && i === 0) { tx = target.x + target.vx * 0.5; ty = target.y + target.vy * 0.5; }
          else { const c = nearestEnemy(p.x, p.y, s.range, (e) => e !== target && !e._tagged); if (c) { c._tagged = true; tx = c.x; ty = c.y; } else { const a = rnd(0, TAU), r = rnd(60, s.range); tx = p.x + Math.cos(a) * r; ty = p.y + Math.sin(a) * r; } }
          const dist = len(tx - p.x, ty - p.y);
          const flight = clamp(dist / 300, 0.45, 0.9);
          game.projectiles.push({ kind: 'lob', x: p.x, y: p.y, sx: p.x, sy: p.y, tx, ty, t: -i * 0.15, life: flight, flight, damage: s.damage, radius: s.radius,
            duration: s.duration, tick: s.tick, zone: w.def.zone, color: w.def.color, spin: 0, h: 0,
            shape: w.def.shape, length: s.length, lineAng: Math.atan2(ty - p.y, tx - p.x) + Math.PI / 2 });
        }
        for (const e of game.enemies) e._tagged = false;
        return true;
      },
    },
    boomerang: {
      // Thrown out to `range` and returns to the player; pierces on both legs.
      fire(w, s) {
        const p = game.player;
        const target = nearestEnemy(p.x, p.y, s.range + 80);
        const n = Math.max(1, Math.round(s.amount));
        const base = target ? Math.atan2(target.y - p.y, target.x - p.x) : p.facing;
        for (let i = 0; i < n; i++) {
          const a = base + (n > 1 ? (i - (n - 1) / 2) * 0.5 : 0);
          game.projectiles.push({ kind: 'boomerang', x: p.x, y: p.y, ax: Math.cos(a), ay: Math.sin(a), speed: s.speed, range: s.range, dist: 0, leg: 0,
            radius: s.radius, damage: s.damage, knockback: s.knockback, hit: new Set(), t: -i * 0.1, life: 10, spin: 0, color: w.def.color });
        }
        return true;
      },
    },
  };

  FAMILIES.orbit = {
    // Banners orbit the player; each hits an enemy at most every hitInterval.
    update(w, s, dt) {
      const p = game.player;
      w.angle = (w.angle || 0) + s.speed * dt;
      w.hitAt = w.hitAt || new Map();
      const n = Math.max(1, Math.round(s.amount));
      w.positions = [];
      for (let i = 0; i < n; i++) {
        const a = w.angle + i * (TAU / n);
        const x = p.x + Math.cos(a) * s.orbitRadius, y = p.y + Math.sin(a) * s.orbitRadius;
        w.positions.push({ x, y, a });
        hitEnemiesCircle(x, y, s.radius, (e, dx, dy) => {
          const last = w.hitAt.get(e) || -9;
          if (game.elapsed - last < s.hitInterval) return;
          w.hitAt.set(e, game.elapsed);
          const d = len(dx, dy) || 1;
          damageEnemy(e, s.damage, dx / d, dy / d, s.knockback);
          if (s.stun) e.stun = Math.max(e.stun || 0, s.stun);
        });
      }
      if (w.hitAt.size > 400) w.hitAt.clear();
    },
  };
  FAMILIES.aura = {
    // Megaphone: constant damaging aura; repels and staggers.
    update(w, s, dt) {
      const p = game.player;
      w.tickT = (w.tickT || 0) - dt;
      w.radius = s.radius;
      // continuous repel
      hitEnemiesCircle(p.x, p.y, s.radius, (e, dx, dy) => {
        const d = len(dx, dy) || 1;
        const mass = e.def.mass || 1;
        e.x += dx / d * s.knockback * dt / mass; e.y += dy / d * s.knockback * dt / mass;
      });
      if (w.tickT <= 0) {
        w.tickT = s.tick;
        let any = false;
        hitEnemiesCircle(p.x, p.y, s.radius, (e) => { any = true; damageEnemy(e, s.damage, 0, 0, 0, true); if (s.stagger) e.stun = Math.max(e.stun || 0, s.stagger); });
        if (any) audio.event('fire:' + w.def.id);
      }
    },
  };
  FAMILIES.strike = {
    // Flare: strikes `amount` random hostile enemies anywhere on screen.
    fire(w, s) {
      const p = game.player;
      const vr = viewRadius();
      const cands = game.enemies.filter((e) => e.hostile && !e.dead && len(e.x - p.x, e.y - p.y) < vr);
      if (!cands.length) return false;
      const n = Math.max(1, Math.round(s.amount));
      for (let i = 0; i < n && cands.length; i++) {
        const t = cands.splice((Math.random() * cands.length) | 0, 1)[0];
        const x = t.x, y = t.y;
        addEffect({ type: 'flare', x, y, radius: s.radius, t: -i * 0.12, life: 0.55, color: w.def.color, hit: false,
          onHit: () => hitEnemiesCircle(x, y, s.radius, (e, dx, dy) => { const d = len(dx, dy) || 1; damageEnemy(e, s.damage, dx / d, dy / d, 40); if (e.def.disguised) revealNipster(e); }) });
      }
      return true;
    },
  };
  FAMILIES.buff_aura = {
    // Sound system: cooldown reduction for the player and allies inside the radius.
    update(w, s, dt) { const p = game.player; p.haste = s.haste; p.hasteRadius = s.radius; w.radius = s.radius; },
  };
  FAMILIES.summon = {
    // Solidarity bloc: summons comrades up to maxAllies (allies from this weapon only).
    fire(w, s) {
      const p = game.player;
      const mine = game.allies.filter((a) => a.source === w.def.id).length;
      if (mine >= s.maxAllies) return false;
      const n = Math.min(Math.max(1, Math.round(s.amount)), s.maxAllies - mine);
      for (let i = 0; i < n; i++) {
        const a = rnd(0, TAU);
        spawnAlly(w.def.ally, p.x + Math.cos(a) * 40, p.y + Math.sin(a) * 40, { source: w.def.id, hp: s.hp, maxHp: s.hp, damage: s.damage, life: s.duration, permanent: !!(game.permanentAllies || w.def.permanentAllies) });
      }
      return true;
    },
  };
  FAMILIES.proc = {
    // Flyer drop: each cooldown, roll `chance` on up to `amount` weak enemies in range to convert them to allies.
    fire(w, s) {
      const p = game.player;
      const cands = game.enemies.filter((e) => e.hostile && !e.dead && !e.def.boss && !e.def.solid && e.maxHp <= s.maxHp && len(e.x - p.x, e.y - p.y) < s.range);
      let did = false;
      for (let i = 0; i < Math.max(1, Math.round(s.amount)) && cands.length; i++) {
        const e = cands.splice((Math.random() * cands.length) | 0, 1)[0];
        addEffect({ type: 'flyer', x: p.x, y: p.y, tx: e.x, ty: e.y, t: 0, life: 0.5, color: w.def.color });
        if (Math.random() < s.chance) {
          e.dead = true; // leaves the enemy list without counting as a kill
          const a = spawnAlly('comrade', e.x, e.y, { source: 'flyer', hp: Math.max(20, e.maxHp), maxHp: Math.max(20, e.maxHp), damage: Math.max(4, e.def.damage), life: s.duration, permanent: !!game.permanentAllies, look: e.look, convertedFrom: e.def.id });
          addEffect({ type: 'text', x: e.x, y: e.y - 24, text: 'SWITCHED SIDES', t: 0, life: 1.0, color: w.def.color });
          game.stats.recruited++;
          did = true;
        }
      }
      return did || cands.length >= 0; // always consumes the cooldown
    },
  };
  FAMILIES.drop_zone = {
    // Drops zones directly: at random nearby spots (paint) or on the player (smoke).
    fire(w, s) {
      const p = game.player;
      const n = Math.max(1, Math.round(s.amount));
      for (let i = 0; i < n; i++) {
        let x = p.x, y = p.y;
        if (w.def.placement === 'random') { const a = rnd(0, TAU), r = rnd(30, s.range); x = clamp(p.x + Math.cos(a) * r, 20, WORLD.w - 20); y = clamp(p.y + Math.sin(a) * r, 20, WORLD.h - 20); }
        else if (i > 0) { const a = rnd(0, TAU); x = p.x + Math.cos(a) * s.radius * 0.8; y = p.y + Math.sin(a) * s.radius * 0.8; }
        spawnZone(w.def.zone, x, y, s.radius, s.duration, s.damage, s.tick, w.def.color, { slow: s.slow });
        addEffect({ type: 'burst', x, y, t: 0, life: 0.3, color: w.def.color });
      }
      return true;
    },
  };

  // Capsule test: segment of `length` centred on (x,y) along `ang`, thickness r.
  function hitEnemiesLine(x, y, ang, length, r, fn) {
    const ux = Math.cos(ang), uy = Math.sin(ang), half = length / 2;
    for (const e of game.enemies) {
      if (e.dead || !e.hostile) continue;
      const dx = e.x - x, dy = e.y - y;
      const t = clamp(dx * ux + dy * uy, -half, half);
      const px = x + ux * t, py = y + uy * t;
      const ex = e.x - px, ey = e.y - py;
      if (len(ex, ey) < r + e.radius) fn(e, ex, ey);
    }
  }

  function hitEnemiesCircle(x, y, r, fn) {
    for (const e of game.enemies) {
      if (e.dead) continue;
      const dx = e.x - x, dy = e.y - y;
      if (len(dx, dy) >= r + e.radius) continue;
      if (!e.hostile) { if (e.def.disguised && !e.revealed) { e.exposeT = (e.exposeT || 0) + 1; if (e.exposeT > 8) revealNipster(e); } continue; } // caught in the crossfire: cover blown
      fn(e, dx, dy);
    }
  }

  function updateProjectiles(dt) {
    const p = game.player;
    for (const pr of game.projectiles) {
      pr.t += dt;
      if (pr.t < 0) { if (pr.kind !== 'lob') { pr.x = p.x; pr.y = p.y; } continue; } // staggered launch
      if (pr.kind === 'brick') {
        pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.spin += dt * 12;
        hitEnemiesCircle(pr.x, pr.y, pr.radius, (e, dx, dy) => {
          if (pr.hit.has(e) || pr.dead) return;
          pr.hit.add(e);
          const d = len(dx, dy) || 1;
          damageEnemy(e, pr.damage, dx / d, dy / d, pr.knockback);
          if (pr.hit.size > pr.pierce) pr.dead = true;
        });
        if (pr.t > pr.life || pr.x < 0 || pr.y < 0 || pr.x > WORLD.w || pr.y > WORLD.h) pr.dead = true;
      } else if (pr.kind === 'lob') {
        const k = clamp(pr.t / pr.flight, 0, 1);
        pr.x = pr.sx + (pr.tx - pr.sx) * k; pr.y = pr.sy + (pr.ty - pr.sy) * k;
        pr.h = Math.sin(k * Math.PI) * 70; pr.spin += dt * 8;
        if (k >= 1) {
          pr.dead = true;
          spawnZone(pr.zone, pr.tx, pr.ty, pr.radius, pr.duration, pr.damage, pr.tick, pr.color, pr.shape === 'line' ? { shape: 'line', length: pr.length, ang: pr.lineAng } : null);
          addEffect({ type: 'burst', x: pr.tx, y: pr.ty, t: 0, life: 0.3, color: pr.color });
        }
      } else if (pr.kind === 'boomerang') {
        const step = pr.speed * dt; pr.spin += dt * 14;
        if (pr.leg === 0) {
          pr.x += pr.ax * step; pr.y += pr.ay * step; pr.dist += step;
          if (pr.dist >= pr.range) { pr.leg = 1; pr.hit.clear(); }
        } else {
          const dx = p.x - pr.x, dy = p.y - pr.y; const d = len(dx, dy) || 1;
          if (d < 18 + step) { pr.dead = true; continue; }
          pr.x += dx / d * step * 1.15; pr.y += dy / d * step * 1.15;
        }
        hitEnemiesCircle(pr.x, pr.y, pr.radius, (e, dx, dy) => {
          if (pr.hit.has(e)) return;
          pr.hit.add(e);
          const d = len(dx, dy) || 1;
          damageEnemy(e, pr.damage, dx / d, dy / d, pr.knockback);
        });
        if (pr.t > pr.life) pr.dead = true;
      }
    }
    game.projectiles = game.projectiles.filter((x) => !x.dead);
  }

  // ---------------------------------------------------------------- zones (burning pools, splatter, smoke ...)
  function spawnZone(type, x, y, radius, duration, damage, tick, color, extra) {
    game.zones.push(Object.assign({ type, x, y, radius, duration, t: 0, damage, tick: tick || 0.5, tickT: 0, color, seed: Math.random() * 100 }, extra || {}));
  }
  function updateZones(dt) {
    for (const z of game.zones) {
      z.t += dt; z.tickT -= dt;
      const zt = ZONE_TYPES[z.type] || {};
      const hitZone = z.shape === 'line' ? (fn) => hitEnemiesLine(z.x, z.y, z.ang, z.length, z.radius, fn) : (fn) => hitEnemiesCircle(z.x, z.y, z.radius, fn);
      // status effects are applied continuously; damage on the tick
      hitZone((e) => {
        if (zt.slow) { e.slow = 0.2; e.slowAmt = Math.max(e.slowAmt || 0, z.slow || 0.4); }
        if (zt.blind) e.blind = 0.3;
        if (zt.lost) e.lost = 0.5;
        if (zt.burn) e.burn = 0.4;
      });
      if (z.tickT <= 0) {
        z.tickT = z.tick;
        if (z.damage) hitZone((e) => damageEnemy(e, z.damage, 0, 0, 0, true));
      }
      if (z.t >= z.duration) z.dead = true;
    }
    game.zones = game.zones.filter((z) => !z.dead);
  }

  function updateWeapons(dt) {
    const p = game.player;
    for (const w of p.weapons) {
      const fam = FAMILIES[w.def.family];
      if (fam && fam.update) { fam.update(w, weaponStats(w), dt); continue; } // continuous weapons (orbit, aura)
      w.cd -= dt * (p.haste ? 1 / (1 - p.haste) : 1);   // sound system haste
      if (w.cd > 0) continue;
      const s = weaponStats(w); w.stats = s;
      if (fam && fam.fire(w, s)) { w.cd = s.cooldown; audio.event('fire:' + w.def.id); }
      else w.cd = 0.1;
    }
  }

  // ---------------------------------------------------------------- particles
  const MAX_PARTICLES = 900;
  function burst(x, y, n, opts) {
    const o = Object.assign({ speed: 120, spread: TAU, dir: 0, life: 0.5, size: 3, color: '#fff', gravity: 0, drag: 0.9, shape: 'square' }, opts || {});
    if (game.particles.length > MAX_PARTICLES) n = Math.max(1, n >> 2);
    for (let i = 0; i < n; i++) {
      const a = o.dir + (Math.random() - 0.5) * o.spread;
      const sp = o.speed * rnd(0.35, 1);
      game.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, life: o.life * rnd(0.6, 1.2), size: o.size * rnd(0.6, 1.3),
        color: Array.isArray(o.color) ? pick(o.color) : o.color, gravity: o.gravity, drag: o.drag, shape: o.shape, rot: rnd(0, TAU), spin: rnd(-8, 8) });
    }
  }
  function updateParticles(dt) {
    const ps = game.particles;
    for (const q of ps) {
      q.t += dt;
      q.vy += q.gravity * dt;
      const dr = Math.pow(q.drag, dt * 60);
      q.vx *= dr; q.vy *= dr;
      q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.spin * dt;
    }
    game.particles = ps.filter((q) => q.t < q.life);
  }
  function drawParticles() {
    for (const q of game.particles) {
      const k = q.t / q.life;
      ctx.globalAlpha = 1 - k * k;
      ctx.fillStyle = q.color;
      if (q.shape === 'circle') { ctx.beginPath(); ctx.arc(q.x, q.y, q.size * (1 - k * 0.5), 0, TAU); ctx.fill(); }
      else if (q.shape === 'spark') { ctx.strokeStyle = q.color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * 0.04, q.y - q.vy * 0.04); ctx.stroke(); }
      else { ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot); const s = q.size * (1 - k * 0.4); ctx.fillRect(-s / 2, -s / 2, s, s); ctx.restore(); }
    }
    ctx.globalAlpha = 1;
  }
  function shake(amount) { game.shake = Math.min(14, game.shake + amount); }

  // ---------------------------------------------------------------- effects
  function addEffect(fx) { game.effects.push(fx); }
  function updateEffects(dt) {
    const p = game.player;
    for (const f of game.effects) {
      f.t += dt;
      if ((f.type === 'swing' || f.type === 'flare') && !f.hit && f.t >= 0) { f.hit = true; f.onHit(); }
      if (f.type === 'swing') { f.x = p.x; f.y = p.y; }
    }
    game.effects = game.effects.filter((f) => f.t < f.life);
  }

  // ---------------------------------------------------------------- xp / level-up
  function updateGems(dt) {
    const p = game.player;
    const pr = PLAYER_BASE.pickupRadius * p.mods.magnet;
    for (const g of game.gems) {
      g.t += dt;
      const dx = p.x - g.x, dy = p.y - g.y; const d = len(dx, dy);
      if (d < pr) { const sp = 260 + (pr - d) * 6; g.x += dx / d * sp * dt; g.y += dy / d * sp * dt; }
      if (d < p.radius + 6) { g.dead = true; gainXp(g.value); audio.event('xp'); burst(g.x, g.y, 3, { speed: 60, life: 0.3, size: 2.5, color: ['#ffd0d0', '#e03040'], shape: 'circle' }); }
    }
    game.gems = game.gems.filter((g) => !g.dead);
  }

  function gainXp(v) {
    const p = game.player;
    p.xp += v;
    while (p.xp >= xpForLevel(p.level)) {
      p.xp -= xpForLevel(p.level);
      p.level++;
      if (!game.menu) openLevelMenu(); else game.pendingLevels = (game.pendingLevels || 0) + 1;
    }
  }

  function buildUpgradePool() {
    const p = game.player;
    const pool = [];
    for (const w of p.weapons) {
      if (w.level < w.def.upgrades.length + 1) {
        const d = w.def.upgrades[w.level - 1];
        pool.push({ kind: 'weapon', def: w.def, id: w.def.id, name: w.def.name, sub: 'Level ' + (w.level + 1) + ' / ' + (w.def.upgrades.length + 1), desc: describeDelta(d), aiWeight: w.def.aiWeight + w.level, color: w.def.color, apply() { w.level++; } });
      }
    }
    for (const def of WEAPONS) {
      if (p.weapons.some((w) => w.def === def || w.evolvedFrom === def.id)) continue;
      if (p.weapons.length >= 6) continue;
      pool.push({ kind: 'weapon', def, id: def.id, name: def.name, sub: 'New weapon', desc: def.desc, aiWeight: def.aiWeight, color: def.color, apply() { addWeapon(def); } });
    }
    for (const def of PASSIVES) {
      const own = p.passives.find((x) => x.def === def);
      const maxL = def.maxLevel || 5;
      if (own && own.level >= maxL) continue;
      if (!own && p.passives.length >= 6) continue;
      pool.push({ kind: 'passive', def, id: def.id, name: def.name, sub: own ? 'Level ' + (own.level + 1) : 'New passive', desc: def.desc, aiWeight: def.aiWeight, color: def.color,
        apply() { if (own) own.level++; else p.passives.push({ def, level: 1 }); recomputeMods(); } });
    }
    for (const def of MISC_UPGRADES) {
      pool.push({ kind: 'misc', id: def.id, name: def.name, sub: '', desc: def.desc, aiWeight: def.aiWeight, color: '#8fd18f',
        apply() { const a = def.apply; if (a.maxHp) p.maxHp += a.maxHp; if (a.heal) p.hp = Math.min(p.maxHp, p.hp + a.heal); } });
    }
    return pool;
  }

  function describeDelta(d) {
    const names = { damage: 'damage', cooldown: 'cooldown', range: 'range', arc: 'arc width', knockback: 'knockback', amount: 'amount', radius: 'area', duration: 'duration', speed: 'speed', pierce: 'pierce', tick: 'tick' };
    return Object.keys(d).map((k) => (d[k] > 0 ? '+' : '') + (k === 'arc' ? Math.round(d[k] * 57) + '°' : d[k]) + ' ' + (names[k] || k)).join(', ');
  }

  function recomputeMods() {
    const p = game.player;
    p.mods = { damage: 1, speed: 1, armor: 0, amount: 0, cooldown: 1, area: 1, magnet: 1, stealth: 0 };
    for (const ps of p.passives) {
      const m = ps.def.mods || {};
      for (const k in m) {
        if (k === 'armor' || k === 'amount' || k === 'stealth') p.mods[k] += m[k] * ps.level; else p.mods[k] *= 1 + m[k] * ps.level;
      }
    }
    p.mods.cooldown = Math.max(0.3, p.mods.cooldown);
    game.permanentAllies = p.weapons.some((w) => w.def.permanentAllies);
    if (game.permanentAllies) for (const a of game.allies) a.permanent = true;
  }

  function openLevelMenu() {
    const pool = buildUpgradePool();
    const choices = [];
    const p = game.player;
    // Offer weights (genre standard): owned items come up far more often than
    // new ones, and new ones get rarer as the slots fill.
    const offerW = (c) => {
      let w = c.aiWeight || 1;
      if (c.kind === 'weapon') { const owned = p.weapons.some((x) => x.def === c.def); w *= owned ? 3 : Math.max(0.25, 1 - Math.max(0, p.weapons.length - 2) * 0.2); }
      else if (c.kind === 'passive') { const owned = p.passives.some((x) => x.def === c.def); w *= owned ? 2.5 : Math.max(0.3, 1 - p.passives.length * 0.15); }
      else w *= 0.5;
      return w;
    };
    // weighted sample without replacement
    const bag = pool.slice();
    while (choices.length < 3 && bag.length) {
      let total = 0; for (const c of bag) total += offerW(c);
      let r = Math.random() * total, idx = 0;
      for (; idx < bag.length; idx++) { r -= offerW(bag[idx]); if (r <= 0) break; }
      choices.push(bag.splice(Math.min(idx, bag.length - 1), 1)[0]);
    }
    game.menu = { choices, sel: 0, t: 0 };
    burst(p.x, p.y, 24, { speed: 180, life: 0.7, size: 3.5, color: ['#e8c830', '#fff', '#c8202a'], shape: 'circle', drag: 0.94 });
    audio.event('levelup');
  }

  function chooseUpgrade(i) {
    const m = game.menu; if (!m) return;
    const c = m.choices[i]; if (!c) return;
    c.apply();
    game.menu = null;
    if (game.pendingLevels > 0) { game.pendingLevels--; openLevelMenu(); }
  }

  function menuRects() {
    const n = game.menu.choices.length;
    const portrait = H > W;
    const cw = portrait ? Math.min(W - 40, 360) : Math.min(260, (W - 80) / 3);
    const ch = portrait ? 96 : 150;
    const rects = [];
    for (let i = 0; i < n; i++) {
      if (portrait) rects.push({ x: (W - cw) / 2, y: H / 2 - (n * (ch + 14)) / 2 + i * (ch + 14), w: cw, h: ch });
      else rects.push({ x: W / 2 - (n * (cw + 16)) / 2 + i * (cw + 16), y: H / 2 - ch / 2, w: cw, h: ch });
    }
    return rects;
  }

  function menuTap(x, y) {
    const rects = menuRects();
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) { if (game.menu.t > 0.25) chooseUpgrade(i); return; }
    }
  }

  function updateMenu(dt) {
    const m = game.menu;
    m.t += dt;
    if (game.autoplay) {
      if (m.t > 0.6) { // weight table, with a survival bias when hurt and a build bias
        const p = game.player, hpFrac = p.hp / p.maxHp;
        const dmgWeapons = p.weapons.filter((w) => (w.def.base.damage || 0) > 0 && w.def.family !== 'summon' && w.def.family !== 'proc').length;
        const wt = m.choices.map((c) => {
          let w = c.aiWeight || 1;
          if (c.kind === 'misc') w *= hpFrac < 0.3 ? 8 : hpFrac < 0.5 ? 3 : hpFrac < 0.7 ? 0.6 : 0.08;
          if (c.kind === 'passive' && c.def && (c.def.id === 'mask' || c.def.id === 'shoes') && hpFrac < 0.5) w *= 2;
          if (c.kind === 'weapon' && c.def) {
            const utility = !(c.def.base.damage > 0) || c.def.family === 'summon' || c.def.family === 'proc';
            const owned = p.weapons.some((x) => x.def === c.def);
            if (!owned && !utility && dmgWeapons < 3) w *= 4;    // build damage first
            if (c.def.family === 'strike' && !owned && p.level < 6) w *= 0.4; // flare is a late pick
            if (owned) { w *= dmgWeapons < 2 && utility ? 0.3 : 2.2; const rec = EVOLUTIONS.find((ev) => ev.weapon === c.def.id && p.passives.some((ps) => ps.def.id === ev.passive)); if (rec) w *= 1.8; } // deepen the build, race toward an evolution
            else if (p.weapons.length >= 5) w *= 0.3;
            else if (utility && dmgWeapons < 3) w *= 0.15;        // no support before there is something to support
            else if (p.weapons.length >= 4 && !utility) w *= 0.7; // late slots: keep one for utility
          }
          if (c.kind === 'passive' && c.def) {
            // prefer the passive that completes an owned weapon's evolution recipe
            const pairs = EVOLUTIONS.some((ev) => ev.passive === c.def.id && p.weapons.some((w) => w.def.id === ev.weapon));
            if (pairs) w *= 2.2;
            if (p.passives.some((ps) => ps.def === c.def)) w *= 1.3;
            if (p.passives.length === 0 && p.weapons.length >= 3) w *= 1.5;
            if (dmgWeapons < 2) w *= 0.2;                         // early game: get a second damage source first
          }
          return w;
        });
        let total = 0; for (const w of wt) total += w;
        let r = Math.random() * total, i = 0;
        for (; i < wt.length; i++) { r -= wt[i]; if (r <= 0) break; }
        chooseUpgrade(Math.min(i, m.choices.length - 1));
      }
      menuKey = null;
      return;
    }
    if (menuKey === 'prev') m.sel = (m.sel + m.choices.length - 1) % m.choices.length;
    else if (menuKey === 'next') m.sel = (m.sel + 1) % m.choices.length;
    else if (menuKey === 'confirm' && m.t > 0.25) chooseUpgrade(m.sel);
    else if (typeof menuKey === 'number' && m.t > 0.25) chooseUpgrade(Math.min(menuKey, m.choices.length - 1));
    menuKey = null;
  }

  // ---------------------------------------------------------------- autoplay policy (scripted)
  // Scripted: kite away from the nearest cluster, but hold the nearest enemy
  // at melee range so the auto-firing weapons actually connect; ranged
  // enemies are prioritised (approached to get them in range / fled harder).
  let aiOrbit = 1; // orbit direction, flipped now and then so we don't corner ourselves
  let aiOrbitT = 0;
  function autoplayInput() {
    const p = game.player;
    let fx = 0, fy = 0;
    const NEAR = 110, CLUSTER = 200;
    let pressure = 0, nearCount = 0;
    let cx = 0, cy = 0, cw = 0; // cluster centroid
    let nearest = null, nd = Infinity, ranged = null, rd = Infinity;
    for (const e of game.enemies) {
      if (!e.hostile) continue;
      const dx = e.x - p.x, dy = e.y - p.y; const d = len(dx, dy) || 1;
      if (d < nd) { nd = d; nearest = e; }
      if (e.def.ranged && d < rd) { rd = d; ranged = e; }
      if (d < CLUSTER) { const w = (1 - d / CLUSTER) * (e.def.mass > 1.5 ? 1.8 : 1); cx += e.x * w; cy += e.y * w; cw += w; } // tanky lines weigh more
      if (d < NEAR) { nearCount++; pressure += (1 - d / NEAR) * (e.state === 'charge' ? 2 : e.def.disguised ? 1.6 : 1); }
    }
    aiOrbitT -= STEP; if (aiOrbitT <= 0) { aiOrbit = Math.random() < 0.5 ? -1 : 1; aiOrbitT = rnd(2, 5); }
    const hpFrac = p.hp / p.maxHp;
    const melee = p.weapons.find((w) => w.def.family === 'melee_arc');
    const bat = melee ? weaponStats(melee).range : 90;
    const tooMany = nearCount >= 4 + (hpFrac > 0.5 ? 2 : 0) || pressure > 2.2 || hpFrac < 0.25;
    if (tooMany && cw > 0) {
      // kite away from the cluster centroid, with a tangential component --
      // but throttle so the nearest chaser stays inside bat range (we are
      // faster than them; outrunning everything forever kills nothing).
      cx /= cw; cy /= cw;
      const dx = p.x - cx, dy = p.y - cy; const d = len(dx, dy) || 1;
      let mag = nd < bat * 0.55 ? 1 : nd < bat * 0.95 ? 0.55 : 0.15;
      if (hpFrac < 0.5 || pressure > 3.5) mag = 1;           // hurt or swamped: just run
      fx += dx / d * mag; fy += dy / d * mag;
      fx += -dy / d * 0.6 * aiOrbit; fy += dx / d * 0.6 * aiOrbit;
    } else if (nearest) {
      // priority target: ranged enemy if one is around, else the nearest
      const t = ranged && rd < 420 && nearCount <= 1 ? ranged : nearest;
      const dx = t.x - p.x, dy = t.y - p.y; const d = len(dx, dy) || 1;
      const want = bat * 0.7;
      const err = (d - want) / 60; // >0 approach, <0 back off
      const k = clamp(err, -1, 1);
      fx += dx / d * k; fy += dy / d * k;
      // strafe around it so charges miss
      fx += -dy / d * 0.5 * aiOrbit; fy += dx / d * 0.5 * aiOrbit;
      // sidestep active charges
      for (const e of game.enemies) if ((e.state === 'charge' || e.state === 'windup') && len(e.x - p.x, e.y - p.y) < 200) { const s = e.state === 'charge' ? 1.2 : 0.6; fx += -e.diry * s * aiOrbit; fy += e.dirx * s * aiOrbit; }
    }
    // sidestep charges even while kiting
    if (tooMany) for (const e of game.enemies) if (e.state === 'charge' && len(e.x - p.x, e.y - p.y) < 200) { fx += -e.diry * 0.8 * aiOrbit; fy += e.dirx * 0.8 * aiOrbit; }
    // gems: attractive when things are calm, still tempting when not
    {
      // steer toward the densest nearby gem cluster (weighted centroid), not just the nearest
      let gx = 0, gy = 0, gw = 0; const R = tooMany ? 220 : 360;
      for (const g of game.gems) { const d = len(g.x - p.x, g.y - p.y); if (d < R) { const w = (1 - d / R) * g.value; gx += g.x * w; gy += g.y * w; gw += w; } }
      if (gw > 0) { gx /= gw; gy /= gw; const d = len(gx - p.x, gy - p.y) || 1; const wgt = tooMany ? Math.min(0.7, 0.35 + gw * 0.05) : Math.min(1.4, 0.6 + gw * 0.1); fx += (gx - p.x) / d * wgt; fy += (gy - p.y) / d * wgt; }
      else if (!tooMany && game.gems.length > 6 && nearCount === 0) {
        // nothing close: head back for the loot we left behind
        let best = null, bd = Infinity;
        for (const g of game.gems) { const d = len(g.x - p.x, g.y - p.y); if (d < bd) { bd = d; best = g; } }
        if (best) { const d = bd || 1; fx += (best.x - p.x) / d * 0.8; fy += (best.y - p.y) / d * 0.8; }
      }
    }
    // boss phase: press the objective. Speakers first while a Redner is amplified.
    if (game.phase === 'boss') {
      let obj = null, od = Infinity;
      for (const e of game.enemies) {
        if (e.dead || !e.hostile) continue;
        let pri = null;
        if (e.def.id === 'speaker') pri = 0; else if (e.def.boss) pri = e.def.redner && e.amplified ? 2 : 1;
        if (pri == null) continue;
        const d = len(e.x - p.x, e.y - p.y) + pri * 1000;
        if (d < od) { od = d; obj = e; }
      }
      if (obj) {
        const dx = obj.x - p.x, dy = obj.y - p.y, d = len(dx, dy) || 1;
        const want = obj.def.id === 'speaker' ? bat * 0.6 : obj.def.funk ? bat * 0.7 : 120;   // stay out of the podium volleys' densest part
        const k = clamp((d - want) / 80, -1, 1) * (tooMany ? (hpFrac > 0.35 ? 0.5 : 0.2) : 0.9);
        fx += dx / d * k; fy += dy / d * k;
      }
    }
    // chests are always worth it
    for (const c of game.chests) { const dx = c.x - p.x, dy = c.y - p.y, d = len(dx, dy) || 1; if (d < 500) { fx += dx / d * 1.0; fy += dy / d * 1.0; } }
    // dodge incoming enemy shots (sidestep perpendicular to their travel)
    for (const s of game.enemyShots) {
      const dx = p.x - s.x, dy = p.y - s.y; const d = len(dx, dy);
      if (d > 170) continue;
      const sv = len(s.vx, s.vy) || 1; const ux = s.vx / sv, uy = s.vy / sv;
      const along = dx * ux + dy * uy; if (along < 0) continue;   // moving away from us
      const side = dx * -uy + dy * ux;                              // signed perpendicular offset
      const wgt = 1.2 * (1 - d / 170);
      fx += -uy * (side >= 0 ? 1 : -1) * wgt; fy += ux * (side >= 0 ? 1 : -1) * wgt;
    }
    // kettles: slip out through the open side of the cordon before it closes
    {
      let kx = 0, ky = 0, kn = 0;
      for (const e of game.enemies) if (e.def.solid) { kx += e.x; ky += e.y; kn++; }
      if (kn >= 3) { kx /= kn; ky /= kn; const dx = p.x - kx, dy = p.y - ky; const d = len(dx, dy) || 1; if (d < 300) { fx += dx / d * 0.9; fy += dy / d * 0.9; } }
    }
    // arena edges: a soft pull to the centre everywhere, hard push near the walls,
    // and when cornered slide along the wall toward the arena centre
    {
      const cx = WORLD.w / 2 - p.x, cy = WORLD.h / 2 - p.y, cd = len(cx, cy) || 1;
      const far = clamp((cd - 600) / 900, 0, 1);            // 0 in the middle, 1 near the edges
      fx += cx / cd * far * 0.8; fy += cy / cd * far * 0.8;
      const M = 420;
      let wall = 0;
      if (p.x < M) { const k = (M - p.x) / M; fx += k * 3; wall = Math.max(wall, k); }
      if (p.x > WORLD.w - M) { const k = (p.x - (WORLD.w - M)) / M; fx -= k * 3; wall = Math.max(wall, k); }
      if (p.y < M) { const k = (M - p.y) / M; fy += k * 3; wall = Math.max(wall, k); }
      if (p.y > WORLD.h - M) { const k = (p.y - (WORLD.h - M)) / M; fy -= k * 3; wall = Math.max(wall, k); }
      if (wall > 0.2) { fx += cx / cd * wall * 2; fy += cy / cd * wall * 2; }
    }
    // Final pass: sample 8 headings around the intended one and pick the one
    // whose 60 px look-ahead is least crowded, so we don't kite into a wall of goons.
    let d = len(fx, fy);
    if (d < 0.05) return { x: 0, y: 0 };
    let bx = fx / d, by = fy / d, bestScore = Infinity;
    const base = Math.atan2(fy, fx);
    for (let i = -3; i <= 3; i++) {
      const a = base + i * 0.35;
      const lx = p.x + Math.cos(a) * 70, ly = p.y + Math.sin(a) * 70;
      let score = Math.abs(i) * 0.6;
      for (const e of game.enemies) { if (!e.hostile) continue; const dd = len(e.x - lx, e.y - ly); if (dd < 90) score += (90 - dd) / 90 * (e.def.solid ? 3 : 1); }
      for (const z of game.zones) if (z.type === 'fire' && len(z.x - lx, z.y - ly) < z.radius + 10) score += 0; // our own fire is harmless
      if (lx < 60 || ly < 60 || lx > WORLD.w - 60 || ly > WORLD.h - 60) score += 5;
      if (score < bestScore) { bestScore = score; bx = Math.cos(a); by = Math.sin(a); }
    }
    const mag = Math.min(1, d);
    return { x: bx * mag, y: by * mag };
  }

  // ---------------------------------------------------------------- update
  const STEP = 1 / 60;
  let acc = 0, last = performance.now();

  function update(dt) {
    if (game.mode === 'title') {
      game.titleTime += dt;
      if (game.autoplay && game.titleTime >= game.autoStartAt) startRequested = true;
      if (startRequested) { startRequested = false; startRun(); }
      return;
    }
    if (game.mode === 'ended') {
      game.titleTime += dt; game.banner = null;
      for (const e of game.enemies) { e.anim += dt; }
      updateEffects(dt); updateParticles(dt);
      if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 24);
      if (startRequested) { startRequested = false; if (game.titleTime > 1.0) startRun(); }
      return;
    }
    // running
    startRequested = false;
    if (game.menu) { updateMenu(dt); return; }
    game.elapsed += dt;
    const p = game.player;
    const inp = game.autoplay ? autoplayInput() : readInput();
    const sp = PLAYER_BASE.speed * p.mods.speed * playerDebuffSpeed();
    p.vx = inp.x * sp; p.vy = inp.y * sp;
    p.moving = !!(inp.x || inp.y);
    if (p.moving) { p.facing = Math.atan2(inp.y, inp.x); p.anim += dt * 10; }
    p.x = clamp(p.x + p.vx * dt, p.radius, WORLD.w - p.radius);
    p.y = clamp(p.y + p.vy * dt, p.radius, WORLD.h - p.radius);
    if (p.hurtFlash > 0) p.hurtFlash -= dt;
    if (p.invuln > 0) p.invuln -= dt;

    updateStage(dt);
    updateChests(dt);

    updateWeapons(dt);
    updateProjectiles(dt);
    updateZones(dt);
    updateEnemies(dt);
    if (game.mode !== 'running') return;
    updateEnemyShots(dt);
    if (game.mode !== 'running') return;
    updateBystanderSpawns(dt);
    updateBystanders(dt);
    updateAllies(dt);
    updateGems(dt);
    updateEffects(dt);
    updateParticles(dt);
    if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 24);
    if (game.banner) { game.banner.t += dt; if (game.banner.t > game.banner.life) game.banner = null; }
  }

  // ---------------------------------------------------------------- rendering
  function camera() {
    const p = game.player;
    const vw = W / SCALE, vh = H / SCALE;
    let cx = clamp(p.x, vw / 2, WORLD.w - vw / 2), cy = clamp(p.y, vh / 2, WORLD.h - vh / 2);
    if (vw > WORLD.w) cx = WORLD.w / 2; if (vh > WORLD.h) cy = WORLD.h / 2;
    return { x: cx, y: cy, vw, vh };
  }

  function drawFloor(cam) {
    const st = currentStage();
    ctx.fillStyle = st.floor;
    ctx.fillRect(0, 0, W, H);
    const left = cam.x - cam.vw / 2, top = cam.y - cam.vh / 2;
    // asphalt grid / paving
    const g = 80;
    ctx.strokeStyle = st.line; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = Math.floor(left / g) * g; x < left + cam.vw + g; x += g) { const sx = (x - left) * SCALE; ctx.moveTo(sx, 0); ctx.lineTo(sx, H); }
    for (let y = Math.floor(top / g) * g; y < top + cam.vh + g; y += g) { const sy = (y - top) * SCALE; ctx.moveTo(0, sy); ctx.lineTo(W, sy); }
    ctx.stroke();
    // deterministic street details (paint splats, manhole covers)
    for (let x = Math.floor(left / 320) * 320; x < left + cam.vw + 320; x += 320) {
      for (let y = Math.floor(top / 320) * 320; y < top + cam.vh + 320; y += 320) {
        const h = ((x * 73856093) ^ (y * 19349663)) >>> 0; const r = (h % 1000) / 1000;
        const px = x + (h % 200), py = y + ((h >> 5) % 200);
        const sx = (px - left) * SCALE, sy = (py - top) * SCALE;
        if (r < 0.35) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(sx, sy, 14 * SCALE, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.stroke(); }
        else if (r < 0.6) { ctx.fillStyle = r < 0.47 ? st.splat : 'rgba(10,10,10,0.5)'; ctx.beginPath(); ctx.ellipse(sx, sy, 22 * SCALE, 12 * SCALE, r * 3, 0, TAU); ctx.fill(); }
        else if (r < 0.75) { ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx - 30 * SCALE, sy); ctx.lineTo(sx + 30 * SCALE, sy); ctx.stroke(); }
      }
    }
    // arena walls
    ctx.strokeStyle = '#c8202a'; ctx.lineWidth = 4;
    ctx.strokeRect((0 - left) * SCALE, (0 - top) * SCALE, WORLD.w * SCALE, WORLD.h * SCALE);
  }

  // Sprite: black-bloc protagonist
  function drawPlayer(p) {
    const s = SCALE;
    ctx.save();
    ctx.translate(p.x, p.y);
    const bob = p.moving ? Math.sin(p.anim) * 1.5 : 0;
    const flip = Math.cos(p.facing) < 0 ? -1 : 1;
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 12, 11, 4, 0, 0, TAU); ctx.fill();
    ctx.scale(flip, 1);
    // legs
    ctx.fillStyle = '#111';
    const lk = p.moving ? Math.sin(p.anim) * 4 : 0;
    ctx.fillRect(-6, 4, 5, 9 + lk); ctx.fillRect(1, 4, 5, 9 - lk);
    ctx.fillStyle = '#222'; ctx.fillRect(-7, 11 + lk, 7, 3); ctx.fillRect(0, 11 - lk, 7, 3);
    // hoodie body
    ctx.fillStyle = p.hurtFlash > 0 ? '#7a1f1f' : '#0e0e10';
    ctx.beginPath(); ctx.roundRect(-9, -8 + bob, 18, 15, 4); ctx.fill();
    // hood + head
    ctx.beginPath(); ctx.arc(0, -13 + bob, 8.5, 0, TAU); ctx.fill();
    // scarf (red) over lower face
    ctx.fillStyle = '#c8202a';
    ctx.beginPath(); ctx.roundRect(-7, -13 + bob, 14, 6, 2); ctx.fill();
    ctx.fillRect(4, -10 + bob, 5, 3);
    // eyes
    ctx.fillStyle = '#f2f2f2';
    ctx.fillRect(1, -16 + bob, 3.5, 1.8); ctx.fillRect(-4.5, -16 + bob, 3.5, 1.8);
    // arm holding bat
    ctx.fillStyle = '#0e0e10'; ctx.fillRect(6, -6 + bob, 6, 4);
    ctx.restore();
    // bat idle (in facing direction)
    ctx.save(); ctx.translate(p.x, p.y - 4); ctx.rotate(p.facing);
    ctx.strokeStyle = '#c9a36b'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(6, 2); ctx.lineTo(20, -4); ctx.stroke();
    ctx.restore();
  }

  const SPRITES = {
    goon(e) {
      const bob = Math.sin(e.anim * 1.4) * 1.5;
      const flip = e.facing;
      ctx.save(); ctx.translate(e.x, e.y);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 12, 10, 4, 0, 0, TAU); ctx.fill();
      ctx.scale(flip, 1);
      if (e.state === 'windup') { ctx.translate(Math.sin(e.anim * 40) * 1.5, 0); }
      const lk = Math.sin(e.anim * 1.4) * 4;
      // boots + jeans
      ctx.fillStyle = '#3b4a8a'; ctx.fillRect(-6, 4, 5, 8 + lk); ctx.fillRect(1, 4, 5, 8 - lk);
      ctx.fillStyle = '#111'; ctx.fillRect(-7, 10 + lk, 7, 4); ctx.fillRect(0, 10 - lk, 7, 4);
      ctx.fillStyle = '#e0e0e0'; ctx.fillRect(-6, 11 + lk, 5, 1); ctx.fillRect(1, 11 - lk, 5, 1);
      // bomber jacket -- party blue
      ctx.fillStyle = e.flash > 0 ? '#ffffff' : (e.state === 'charge' ? '#2f6bff' : '#1d4ed8');
      ctx.beginPath(); ctx.roundRect(-9, -7 + bob, 18, 14, 4); ctx.fill();
      ctx.fillStyle = e.flash > 0 ? '#fff' : '#e8a020'; ctx.fillRect(-9, -1 + bob, 3, 8); // orange lining flash
      // bald head
      ctx.fillStyle = e.flash > 0 ? '#fff' : '#f0c9a8';
      ctx.beginPath(); ctx.arc(0, -13 + bob, 7, 0, TAU); ctx.fill();
      // angry brow
      ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-4, -16 + bob); ctx.lineTo(-1, -14.5 + bob); ctx.moveTo(4, -16 + bob); ctx.lineTo(1, -14.5 + bob); ctx.stroke();
      ctx.fillStyle = '#222'; ctx.fillRect(-3.5, -14 + bob, 2, 1.5); ctx.fillRect(1.5, -14 + bob, 2, 1.5);
      ctx.restore();
      // hp bar when damaged
      if (e.hp < e.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - 10, e.y - 26, 20, 3);
        ctx.fillStyle = '#e03030'; ctx.fillRect(e.x - 10, e.y - 26, 20 * clamp(e.hp / e.maxHp, 0, 1), 3);
      }
    },
    torch(e) {
      const bob = Math.sin(e.anim * 1.1) * 1.2;
      ctx.save(); ctx.translate(e.x, e.y);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 13, 11, 4, 0, 0, TAU); ctx.fill();
      ctx.scale(e.facing, 1);
      const lk = Math.sin(e.anim * 1.1) * 3;
      // boots + dark trousers
      ctx.fillStyle = '#1b1b24'; ctx.fillRect(-6, 4, 5, 9 + lk); ctx.fillRect(1, 4, 5, 9 - lk);
      ctx.fillStyle = '#000'; ctx.fillRect(-7, 11 + lk, 7, 3); ctx.fillRect(0, 11 - lk, 7, 3);
      // long blue coat
      ctx.fillStyle = e.flash > 0 ? '#fff' : (e.burn > 0 ? '#ff7a3a' : '#1e3a8a');
      ctx.beginPath(); ctx.roundRect(-10, -8 + bob, 20, 17, 3); ctx.fill();
      ctx.fillStyle = e.flash > 0 ? '#fff' : '#f0c9a8'; ctx.beginPath(); ctx.arc(0, -14 + bob, 7, 0, TAU); ctx.fill();
      // flat cap
      ctx.fillStyle = e.flash > 0 ? '#fff' : '#0f172a'; ctx.beginPath(); ctx.ellipse(0, -18 + bob, 8, 3.5, 0, Math.PI, TAU); ctx.fill(); ctx.fillRect(-2, -18 + bob, 11, 2);
      ctx.fillStyle = '#222'; ctx.fillRect(-3.5, -14 + bob, 2, 1.5); ctx.fillRect(1.5, -14 + bob, 2, 1.5);
      // torch held up
      ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(9, -4 + bob); ctx.lineTo(13, -22 + bob); ctx.stroke();
      const fl = 1 + Math.sin(e.anim * 9) * 0.25;
      ctx.fillStyle = '#ff9a1a'; ctx.beginPath(); ctx.ellipse(13.5, -26 + bob, 4 * fl, 6 * fl, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffe680'; ctx.beginPath(); ctx.ellipse(13.5, -25 + bob, 2 * fl, 3.5 * fl, 0, 0, TAU); ctx.fill();
      ctx.restore();
      // torch light
      ctx.save(); ctx.globalAlpha = 0.08; ctx.fillStyle = '#ffb040'; ctx.beginPath(); ctx.arc(e.x + e.facing * 13, e.y - 26, 26, 0, TAU); ctx.fill(); ctx.restore();
      if (e.hp < e.maxHp) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - 11, e.y - 32, 22, 3); ctx.fillStyle = '#e03030'; ctx.fillRect(e.x - 11, e.y - 32, 22 * clamp(e.hp / e.maxHp, 0, 1), 3); }
    },
    troll(e) {
      const bob = Math.abs(Math.sin(e.anim * 2.2)) * 3;
      ctx.save(); ctx.translate(e.x, e.y - bob);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 8 + bob, 6, 2.5, 0, 0, TAU); ctx.fill();
      ctx.scale(e.facing, 1);
      // hunched little body, hoodie in party blue, phone glow
      ctx.fillStyle = e.flash > 0 ? '#fff' : (e.burn > 0 ? '#ff7a3a' : '#2b5cd6');
      ctx.beginPath(); ctx.roundRect(-6, -4, 12, 11, 3); ctx.fill();
      ctx.fillStyle = e.flash > 0 ? '#fff' : '#e8c8a8'; ctx.beginPath(); ctx.arc(1, -7, 5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#111'; ctx.fillRect(1, -8, 1.6, 1.6); ctx.fillRect(4, -8, 1.6, 1.6);
      ctx.fillStyle = '#7fe0ff'; ctx.fillRect(3, -2, 5, 3);   // phone screen
      ctx.fillStyle = '#111'; ctx.fillRect(-5, 6, 4, 3); ctx.fillRect(1, 6, 4, 3);
      ctx.restore();
    },
    suit(e) {
      const bob = Math.sin(e.anim * 1.0) * 1;
      ctx.save(); ctx.translate(e.x, e.y);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 14, 12, 4.5, 0, 0, TAU); ctx.fill();
      ctx.scale(e.facing, 1);
      const lk = Math.sin(e.anim * 1.0) * 3;
      ctx.fillStyle = '#1e3a8a'; ctx.fillRect(-7, 5, 6, 9 + lk); ctx.fillRect(1, 5, 6, 9 - lk);
      ctx.fillStyle = '#222'; ctx.fillRect(-8, 12 + lk, 8, 3); ctx.fillRect(0, 12 - lk, 8, 3);
      // blue suit jacket, white shirt, tie
      ctx.fillStyle = e.flash > 0 ? '#fff' : (e.burn > 0 ? '#ff7a3a' : '#1d4ed8');
      ctx.beginPath(); ctx.roundRect(-11, -9 + bob, 22, 16, 3); ctx.fill();
      ctx.fillStyle = '#f5f5f5'; ctx.beginPath(); ctx.moveTo(-3, -9 + bob); ctx.lineTo(3, -9 + bob); ctx.lineTo(0, 2 + bob); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c8202a'; ctx.fillRect(-1, -8 + bob, 2, 8);
      ctx.fillStyle = e.flash > 0 ? '#fff' : '#f0c9a8'; ctx.beginPath(); ctx.arc(0, -15 + bob, 7, 0, TAU); ctx.fill();
      ctx.fillStyle = '#5a4632'; ctx.beginPath(); ctx.arc(0, -17 + bob, 7, Math.PI, TAU); ctx.fill(); // side-parted hair
      ctx.fillStyle = '#222'; ctx.fillRect(-3.5, -15 + bob, 2, 1.5); ctx.fillRect(1.5, -15 + bob, 2, 1.5);
      // smug smile
      ctx.strokeStyle = '#7a4a3a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, -12 + bob, 3, 0.2, Math.PI - 0.2); ctx.stroke();
      ctx.restore();
      // buff aura ring
      if (e.def.buff) { ctx.save(); ctx.globalAlpha = 0.18 + Math.sin(e.anim * 3) * 0.05; ctx.strokeStyle = '#60a5fa'; ctx.lineWidth = 2; ctx.setLineDash([6, 8]); ctx.beginPath(); ctx.arc(e.x, e.y, e.def.buff.radius, e.anim * 0.3, e.anim * 0.3 + TAU); ctx.stroke(); ctx.restore(); }
      if (e.hp < e.maxHp) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - 12, e.y - 30, 24, 3); ctx.fillStyle = '#e03030'; ctx.fillRect(e.x - 12, e.y - 30, 24 * clamp(e.hp / e.maxHp, 0, 1), 3); }
    },
    propagandist(e) {
      const bob = Math.sin(e.anim * 1.3) * 1.2;
      ctx.save(); ctx.translate(e.x, e.y);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 12, 10, 4, 0, 0, TAU); ctx.fill();
      ctx.scale(e.facing, 1);
      const lk = Math.sin(e.anim * 1.3) * 3;
      ctx.fillStyle = '#2a2a33'; ctx.fillRect(-6, 4, 5, 8 + lk); ctx.fillRect(1, 4, 5, 8 - lk);
      ctx.fillStyle = '#111'; ctx.fillRect(-7, 10 + lk, 7, 3); ctx.fillRect(0, 10 - lk, 7, 3);
      // blue blazer, shoulder bag
      ctx.fillStyle = e.flash > 0 ? '#fff' : (e.burn > 0 ? '#ff7a3a' : '#2563eb');
      ctx.beginPath(); ctx.roundRect(-9, -8 + bob, 18, 14, 3); ctx.fill();
      ctx.strokeStyle = '#7c5a2a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-6, -8 + bob); ctx.lineTo(6, 4 + bob); ctx.stroke();
      ctx.fillStyle = '#7c5a2a'; ctx.fillRect(3, 2 + bob, 8, 6);
      ctx.fillStyle = e.flash > 0 ? '#fff' : '#f0c9a8'; ctx.beginPath(); ctx.arc(0, -14 + bob, 7, 0, TAU); ctx.fill();
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(0, -16 + bob, 7, Math.PI * 1.05, TAU * 0.97); ctx.fill();
      // glasses
      ctx.strokeStyle = '#111'; ctx.lineWidth = 1; ctx.strokeRect(-5, -15.5 + bob, 4, 3); ctx.strokeRect(1, -15.5 + bob, 4, 3);
      // flyers in hand (throwing anim)
      const th = e.shootAnim > 0 ? -6 : 0;
      ctx.fillStyle = '#fff'; ctx.fillRect(8, -6 + bob + th, 6, 8); ctx.fillStyle = '#1d4ed8'; ctx.fillRect(9, -4 + bob + th, 4, 1); ctx.fillRect(9, -2 + bob + th, 4, 1);
      ctx.restore();
      if (e.hp < e.maxHp) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - 10, e.y - 27, 20, 3); ctx.fillStyle = '#e03030'; ctx.fillRect(e.x - 10, e.y - 27, 20 * clamp(e.hp / e.maxHp, 0, 1), 3); }
    },
    kettle(e) {
      ctx.save(); ctx.translate(e.x, e.y);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 14, 15, 5, 0, 0, TAU); ctx.fill();
      // riot shield in front, facing the player
      const p = game.player; const a = Math.atan2(p.y - e.y, p.x - e.x);
      ctx.scale(Math.cos(a) < 0 ? -1 : 1, 1);
      ctx.fillStyle = '#1b1b24'; ctx.fillRect(-7, 3, 6, 10); ctx.fillRect(1, 3, 6, 10);
      ctx.fillStyle = e.flash > 0 ? '#fff' : (e.burn > 0 ? '#ff7a3a' : '#172554');
      ctx.beginPath(); ctx.roundRect(-10, -10, 20, 16, 3); ctx.fill();
      ctx.fillStyle = e.flash > 0 ? '#fff' : '#0f172a'; ctx.beginPath(); ctx.arc(0, -15, 7.5, 0, TAU); ctx.fill(); // helmet
      ctx.fillStyle = '#93c5fd'; ctx.fillRect(-5, -16, 10, 4);                                                 // visor
      // shield
      ctx.fillStyle = 'rgba(160,200,255,0.55)'; ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(6, -18, 10, 30, 4); ctx.fill(); ctx.stroke();
      ctx.restore();
      if (e.hp < e.maxHp) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - 12, e.y - 30, 24, 3); ctx.fillStyle = '#e03030'; ctx.fillRect(e.x - 12, e.y - 30, 24 * clamp(e.hp / e.maxHp, 0, 1), 3); }
    },
  };

  SPRITES.speaker = function (e) {
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 18, 18, 6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#111'; ctx.beginPath(); ctx.roundRect(-16, -22, 32, 40, 3); ctx.fill();
    ctx.strokeStyle = '#1d4ed8'; ctx.lineWidth = 2; ctx.strokeRect(-16, -22, 32, 40);
    const pulse = e.owner && !e.owner.dead && e.owner.talkAnim > 0 ? 1 + Math.sin(game.elapsed * 40) * 0.15 : 1;
    ctx.fillStyle = '#374151'; ctx.beginPath(); ctx.arc(0, -8, 9 * pulse, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(0, 8, 6 * pulse, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1d4ed8'; ctx.beginPath(); ctx.arc(0, -8, 3, 0, TAU); ctx.fill();
    if (pulse > 1) { ctx.strokeStyle = 'rgba(96,165,250,0.6)'; ctx.lineWidth = 2; for (let i = 1; i <= 2; i++) { ctx.beginPath(); ctx.arc(0, -8, 12 + i * 8 + (game.elapsed * 60) % 8, -0.6, 0.6); ctx.stroke(); } }
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - 16, e.y - 32, 32, 4); ctx.fillStyle = '#fbbf24'; ctx.fillRect(e.x - 16, e.y - 32, 32 * clamp(e.hp / e.maxHp, 0, 1), 4);
  };

  // Der Redner: demagogue behind a podium, arm raised, party-blue suit.
  SPRITES.redner = function (e) {
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 26, 34, 9, 0, 0, TAU); ctx.fill();
    // stage / podium
    ctx.fillStyle = '#3f3f46'; ctx.fillRect(-34, 10, 68, 16);
    ctx.fillStyle = '#1e3a8a'; ctx.beginPath(); ctx.roundRect(-16, -12, 32, 30, 3); ctx.fill();
    ctx.fillStyle = '#1d4ed8'; ctx.fillRect(-16, -12, 32, 4);
    // figure behind the podium (upper body visible)
    const t = e.talkAnim > 0 ? Math.sin(game.elapsed * 30) * 3 : 0;
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#1d4ed8'; ctx.beginPath(); ctx.roundRect(-14, -34, 28, 24, 4); ctx.fill();
    ctx.fillStyle = '#f5f5f5'; ctx.beginPath(); ctx.moveTo(-4, -34); ctx.lineTo(4, -34); ctx.lineTo(0, -20); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c8202a'; ctx.fillRect(-1.5, -33, 3, 10);
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#f0c9a8'; ctx.beginPath(); ctx.arc(0, -44 + t * 0.3, 10, 0, TAU); ctx.fill();
    ctx.fillStyle = '#4b5563'; ctx.beginPath(); ctx.arc(0, -47 + t * 0.3, 10, Math.PI, TAU); ctx.fill();
    ctx.fillStyle = '#222'; ctx.fillRect(-5, -45, 3, 2); ctx.fillRect(2, -45, 3, 2);
    // open shouting mouth
    ctx.fillStyle = '#7a2a2a'; ctx.beginPath(); ctx.ellipse(0, -39, 3, e.talkAnim > 0 ? 3 + Math.abs(t) : 1.2, 0, 0, TAU); ctx.fill();
    // raised arm, pointing
    ctx.strokeStyle = e.flash > 0 ? '#fff' : '#1d4ed8'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(12, -28); ctx.lineTo(28, -50 + t); ctx.stroke();
    ctx.fillStyle = '#f0c9a8'; ctx.beginPath(); ctx.arc(29, -52 + t, 4, 0, TAU); ctx.fill();
    // microphone
    ctx.fillStyle = '#111'; ctx.fillRect(-2, -30, 4, 18); ctx.beginPath(); ctx.arc(0, -32, 4, 0, TAU); ctx.fill();
    // sound waves when speaking
    if (e.talkAnim > 0) { ctx.strokeStyle = e.amplified ? 'rgba(96,165,250,0.7)' : 'rgba(160,160,160,0.5)'; ctx.lineWidth = 2; for (let i = 1; i <= 3; i++) { const r = 20 + i * 14 + (game.elapsed * 80) % 14; ctx.beginPath(); ctx.arc(0, -40, r, -0.7, 0.7); ctx.stroke(); ctx.beginPath(); ctx.arc(0, -40, r, Math.PI - 0.7, Math.PI + 0.7); ctx.stroke(); } }
    ctx.restore();
  };

  // Die Funktionärin: older woman in a blue trouser suit, clipboard and phone, never raises her voice.
  SPRITES.funktionaerin = function (e) {
    const bob = Math.sin(e.anim * 1.0) * 1;
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 22, 18, 6, 0, 0, TAU); ctx.fill();
    ctx.scale(e.facing, 1);
    const lk = Math.sin(e.anim * 1.0) * 3;
    ctx.fillStyle = '#1e3a8a'; ctx.fillRect(-9, 8, 7, 12 + lk); ctx.fillRect(2, 8, 7, 12 - lk);
    ctx.fillStyle = '#111'; ctx.fillRect(-10, 18 + lk, 9, 4); ctx.fillRect(1, 18 - lk, 9, 4);
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#1d4ed8'; ctx.beginPath(); ctx.roundRect(-15, -16 + bob, 30, 26, 4); ctx.fill();
    ctx.fillStyle = '#f5f5f5'; ctx.fillRect(-4, -16 + bob, 8, 12);
    ctx.fillStyle = '#93c5fd'; ctx.beginPath(); ctx.arc(-9, -8 + bob, 2.5, 0, TAU); ctx.fill(); // party pin
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#efd0b8'; ctx.beginPath(); ctx.arc(0, -26 + bob, 10, 0, TAU); ctx.fill();
    // short grey bob haircut
    ctx.fillStyle = '#c0c0c8'; ctx.beginPath(); ctx.arc(0, -29 + bob, 10.5, Math.PI * 0.95, TAU * 1.02); ctx.fill(); ctx.fillRect(-10.5, -29 + bob, 4, 10); ctx.fillRect(6.5, -29 + bob, 4, 10);
    ctx.strokeStyle = '#111'; ctx.lineWidth = 1.2; ctx.strokeRect(-7, -28 + bob, 5.5, 4); ctx.strokeRect(1.5, -28 + bob, 5.5, 4);
    ctx.fillStyle = '#222'; ctx.fillRect(-5.5, -27 + bob, 2, 1.5); ctx.fillRect(3, -27 + bob, 2, 1.5);
    ctx.strokeStyle = '#7a4a3a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-3, -21 + bob); ctx.lineTo(3, -21 + bob); ctx.stroke(); // flat mouth
    // clipboard / phone in the gesturing hand
    const g = e.gesture > 0 ? -8 : 0;
    ctx.fillStyle = '#e5e7eb'; ctx.fillRect(12, -10 + bob + g, 8, 11); ctx.fillStyle = '#1d4ed8'; ctx.fillRect(13, -8 + bob + g, 6, 1.5); ctx.fillRect(13, -5 + bob + g, 6, 1.5); ctx.fillRect(13, -2 + bob + g, 4, 1.5);
    ctx.restore();
  };

  // Shared civilian body: bystanders, hidden nipsters, converts and flyer-recruits all use it.
  function drawCivilian(e, look, mood) {
    const bob = Math.sin(e.anim * 1.2) * 1.2;
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 12, 9, 3.5, 0, 0, TAU); ctx.fill();
    ctx.scale(e.facing, 1);
    const lk = Math.sin(e.anim * 1.2) * 3;
    ctx.fillStyle = look.bottom; ctx.fillRect(-6, 4, 5, 8 + lk); ctx.fillRect(1, 4, 5, 8 - lk);
    ctx.fillStyle = '#222'; ctx.fillRect(-7, 10 + lk, 7, 3); ctx.fillRect(0, 10 - lk, 7, 3);
    ctx.fillStyle = e.flash > 0 ? '#fff' : (mood === 'hostile' ? '#1d4ed8' : mood === 'ally' ? '#c8202a' : look.top);
    ctx.beginPath(); ctx.roundRect(-8, -7 + bob, 16, 13, 3); ctx.fill();
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#f0c9a8'; ctx.beginPath(); ctx.arc(0, -13 + bob, 6.5, 0, TAU); ctx.fill();
    ctx.fillStyle = look.hair; ctx.beginPath(); ctx.arc(0, -15 + bob, 6.5, Math.PI, TAU); ctx.fill();
    ctx.fillStyle = '#222'; ctx.fillRect(-3, -13 + bob, 1.8, 1.5); ctx.fillRect(1.5, -13 + bob, 1.8, 1.5);
    if (mood === 'hostile') { ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-4, -16 + bob); ctx.lineTo(-1, -14.5 + bob); ctx.moveTo(4, -16 + bob); ctx.lineTo(1, -14.5 + bob); ctx.stroke(); }
    if (mood === 'ally') { ctx.fillStyle = '#c8202a'; ctx.fillRect(-6, -11 + bob, 12, 4); } // red scarf
    if (mood === 'scared') { ctx.fillStyle = '#fff'; ctx.fillRect(-2, -10 + bob, 4, 2); }
    ctx.restore();
  }

  SPRITES.civilian = function (e) {
    const hostile = e.hostile;
    drawCivilian(e, e.look, hostile ? 'hostile' : 'neutral');
    if (hostile && e.hp < e.maxHp) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - 10, e.y - 26, 20, 3); ctx.fillStyle = '#e03030'; ctx.fillRect(e.x - 10, e.y - 26, 20 * clamp(e.hp / e.maxHp, 0, 1), 3); }
  };

  function drawBystanders() { for (const b of game.bystanders) drawCivilian(b, b.look, b.scared > 0 ? 'scared' : 'neutral'); }

  function drawAllies1(a) {
    {
      if (a.look) drawCivilian(a, a.look, 'ally');
      else {
        // comrade: black bloc like the player, smaller, red armband
        const bob = Math.sin(a.anim * 1.4) * 1.2;
        ctx.save(); ctx.translate(a.x, a.y);
        ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 11, 9, 3.5, 0, 0, TAU); ctx.fill();
        ctx.scale(a.facing, 1);
        const lk = Math.sin(a.anim * 1.4) * 3;
        ctx.fillStyle = '#111'; ctx.fillRect(-5, 4, 4, 8 + lk); ctx.fillRect(1, 4, 4, 8 - lk);
        ctx.fillStyle = a.flash > 0 ? '#fff' : '#141416'; ctx.beginPath(); ctx.roundRect(-8, -7 + bob, 16, 13, 3); ctx.fill();
        ctx.beginPath(); ctx.arc(0, -12 + bob, 7, 0, TAU); ctx.fill();
        ctx.fillStyle = '#c8202a'; ctx.fillRect(-6, -12 + bob, 12, 5); ctx.fillRect(5, -4 + bob, 4, 4);
        ctx.fillStyle = '#f2f2f2'; ctx.fillRect(1, -15 + bob, 3, 1.6); ctx.fillRect(-4, -15 + bob, 3, 1.6);
        if (a.swing > 0) { ctx.strokeStyle = '#c9a36b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(6, -2 + bob); ctx.lineTo(18, -10 + bob); ctx.stroke(); }
        ctx.restore();
      }
      if (a.hp < a.maxHp) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(a.x - 10, a.y - 26, 20, 3); ctx.fillStyle = '#f43f5e'; ctx.fillRect(a.x - 10, a.y - 26, 20 * clamp(a.hp / a.maxHp, 0, 1), 3); }
      if (!a.permanent) { ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(a.x - 10, a.y - 22, 20 * clamp(1 - a.t / a.life, 0, 1), 1.5); }
    }
  }

  function drawZones() {
    for (const z of game.zones) {
      const k = z.t / z.duration;
      const fade = k > 0.75 ? (1 - k) / 0.25 : 1;
      if (z.type === 'fire' && z.shape === 'line') {
        ctx.save(); ctx.translate(z.x, z.y); ctx.rotate(z.ang);
        ctx.globalAlpha = 0.55 * fade; ctx.fillStyle = '#c8401a';
        ctx.beginPath(); ctx.roundRect(-z.length / 2, -z.radius, z.length, z.radius * 2, z.radius); ctx.fill();
        ctx.globalAlpha = 0.8 * fade;
        const n = Math.max(4, (z.length / 18) | 0);
        for (let i = 0; i < n; i++) {
          const fx = -z.length / 2 + (i + 0.5) * (z.length / n);
          const h = 12 + 16 * Math.abs(Math.sin(game.elapsed * 9 + i * 2.1 + z.seed));
          ctx.fillStyle = i % 3 === 0 ? '#ffe066' : '#ff8c1a';
          ctx.beginPath(); ctx.moveTo(fx - 6, 4); ctx.quadraticCurveTo(fx, 4 - h, fx + 6, 4); ctx.closePath(); ctx.fill();
        }
        ctx.restore();
      } else if (z.type === 'fire') {
        ctx.save(); ctx.globalAlpha = 0.55 * fade;
        ctx.fillStyle = '#c8401a'; ctx.beginPath(); ctx.arc(z.x, z.y, z.radius, 0, TAU); ctx.fill();
        ctx.globalAlpha = 0.75 * fade;
        // flame tongues
        for (let i = 0; i < 9; i++) {
          const a = z.seed + i * (TAU / 9) + Math.sin(game.elapsed * 5 + i) * 0.2;
          const r = z.radius * (0.35 + 0.5 * Math.abs(Math.sin(game.elapsed * 7 + i * 1.7 + z.seed)));
          const fx = z.x + Math.cos(a) * r * 0.6, fy = z.y + Math.sin(a) * r * 0.6;
          const h = 10 + 14 * Math.abs(Math.sin(game.elapsed * 9 + i * 2.3));
          ctx.fillStyle = i % 3 === 0 ? '#ffe066' : '#ff8c1a';
          ctx.beginPath(); ctx.moveTo(fx - 5, fy); ctx.quadraticCurveTo(fx, fy - h, fx + 5, fy); ctx.closePath(); ctx.fill();
        }
        ctx.restore();
      } else if (z.type === 'paint') {
        ctx.save(); ctx.globalAlpha = 0.6 * fade; ctx.fillStyle = z.color;
        // splatter: main blob + satellite blobs
        ctx.beginPath(); ctx.arc(z.x, z.y, z.radius * 0.8, 0, TAU); ctx.fill();
        for (let i = 0; i < 8; i++) { const a = z.seed + i * 0.8; const r = z.radius * (0.7 + 0.3 * Math.sin(z.seed * 3 + i * 2.1)); ctx.beginPath(); ctx.arc(z.x + Math.cos(a) * r * 0.75, z.y + Math.sin(a) * r * 0.75, z.radius * (0.18 + 0.12 * Math.abs(Math.sin(i * 1.3 + z.seed))), 0, TAU); ctx.fill(); }
        ctx.globalAlpha = 0.25 * fade; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(z.x - z.radius * 0.25, z.y - z.radius * 0.25, z.radius * 0.2, 0, TAU); ctx.fill();
        ctx.restore();
      } else if (z.type === 'smoke') {
        ctx.save(); ctx.globalAlpha = 0.55 * fade;
        for (let i = 0; i < 7; i++) {
          const a = z.seed + i * 0.9 + game.elapsed * 0.4, r = z.radius * 0.45;
          const pr = z.radius * (0.5 + 0.12 * Math.sin(game.elapsed * 2 + i));
          ctx.fillStyle = i % 2 ? '#c5cbd3' : '#9aa3ad';
          ctx.beginPath(); ctx.arc(z.x + Math.cos(a) * r, z.y + Math.sin(a) * r, pr, 0, TAU); ctx.fill();
        }
        ctx.restore();
      } else {
        ctx.save(); ctx.globalAlpha = 0.4 * fade; ctx.fillStyle = z.color || '#fff';
        ctx.beginPath(); ctx.arc(z.x, z.y, z.radius, 0, TAU); ctx.fill(); ctx.restore();
      }
    }
  }

  function drawContinuousWeapons() {
    const p = game.player;
    for (const w of p.weapons) {
      if (w.def.family === 'aura' && w.radius) {
        ctx.save(); const pulse = 0.5 + 0.5 * Math.sin(game.elapsed * 12);
        ctx.globalAlpha = 0.10 + pulse * 0.06; ctx.fillStyle = w.def.color; ctx.beginPath(); ctx.arc(p.x, p.y, w.radius, 0, TAU); ctx.fill();
        ctx.globalAlpha = 0.35; ctx.strokeStyle = w.def.color; ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) { const r = w.radius * ((game.elapsed * 0.8 + i / 3) % 1); ctx.globalAlpha = 0.35 * (1 - r / w.radius); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke(); }
        ctx.restore();
        // megaphone in hand
        ctx.save(); ctx.translate(p.x, p.y - 6); ctx.rotate(p.facing); ctx.fillStyle = w.def.color; ctx.beginPath(); ctx.moveTo(8, -3); ctx.lineTo(20, -8); ctx.lineTo(20, 8); ctx.lineTo(8, 3); ctx.closePath(); ctx.fill(); ctx.restore();
      } else if (w.def.family === 'buff_aura' && w.radius) {
        ctx.save(); ctx.globalAlpha = 0.07 + 0.03 * Math.sin(game.elapsed * 6); ctx.fillStyle = w.def.color; ctx.beginPath(); ctx.arc(p.x, p.y, w.radius, 0, TAU); ctx.fill();
        ctx.globalAlpha = 0.3; ctx.strokeStyle = w.def.color; ctx.lineWidth = 2; ctx.setLineDash([10, 10]); ctx.lineDashOffset = -game.elapsed * 40; ctx.beginPath(); ctx.arc(p.x, p.y, w.radius, 0, TAU); ctx.stroke();
        ctx.restore();
        // speaker box on the back
        ctx.save(); ctx.translate(p.x, p.y - 8); ctx.fillStyle = '#111'; ctx.fillRect(-13, -6, 8, 12); ctx.fillStyle = w.def.color; ctx.beginPath(); ctx.arc(-9, -2, 2.2, 0, TAU); ctx.arc(-9, 3, 1.6, 0, TAU); ctx.fill(); ctx.restore();
      } else if (w.def.family === 'orbit' && w.positions) {
        for (const b of w.positions) {
          ctx.save(); ctx.translate(b.x, b.y);
          // pole + waving banner cloth
          ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(0, -22); ctx.stroke();
          const wave = Math.sin(game.elapsed * 10 + b.a) * 3;
          ctx.fillStyle = w.def.color; ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(18, -18 + wave); ctx.lineTo(18, -4 + wave); ctx.lineTo(0, -6); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#111'; ctx.fillRect(2, -20, 14, 5);
          ctx.restore();
        }
      }
    }
  }

  function drawProjectiles() {
    for (const s of game.enemyShots) {
      if (s.wave) { ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(Math.atan2(s.vy, s.vx)); ctx.strokeStyle = 'rgba(96,165,250,0.85)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(-6, 0, 9, -0.9, 0.9); ctx.stroke(); ctx.beginPath(); ctx.arc(-10, 0, 14, -0.7, 0.7); ctx.stroke(); ctx.restore(); continue; }
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.spin);
      ctx.fillStyle = '#fff'; ctx.fillRect(-5, -6, 10, 12);
      ctx.fillStyle = '#1d4ed8'; ctx.fillRect(-3, -4, 6, 2); ctx.fillRect(-3, 0, 6, 1); ctx.fillRect(-3, 3, 4, 1);
      ctx.restore();
    }
    for (const pr of game.projectiles) {
      if (pr.t < 0) continue;
      ctx.save();
      if (pr.kind === 'brick') {
        ctx.translate(pr.x, pr.y); ctx.rotate(pr.spin);
        ctx.fillStyle = '#b5573a'; ctx.fillRect(-7, -4, 14, 8);
        ctx.strokeStyle = '#7a3520'; ctx.lineWidth = 1; ctx.strokeRect(-7, -4, 14, 8); ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0, 4); ctx.stroke();
      } else if (pr.kind === 'lob') {
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(pr.x, pr.y, 5, 2.5, 0, 0, TAU); ctx.fill();
        ctx.translate(pr.x, pr.y - pr.h); ctx.rotate(pr.spin);
        ctx.fillStyle = '#3f8f4f'; ctx.fillRect(-3, -7, 6, 14);   // bottle
        ctx.fillStyle = '#eee'; ctx.fillRect(-2, -10, 4, 4);       // rag
        ctx.fillStyle = '#ffb020'; ctx.beginPath(); ctx.arc(0, -12, 3 + Math.sin(pr.spin * 4), 0, TAU); ctx.fill();
      } else if (pr.kind === 'boomerang') {
        ctx.translate(pr.x, pr.y); ctx.rotate(pr.spin);
        ctx.strokeStyle = '#9aa4b2'; ctx.lineWidth = 3; ctx.lineCap = 'round';
        // links along a line
        for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.ellipse(i * 6, 0, 4, 2.5, i % 2 ? Math.PI / 2 : 0, 0, TAU); ctx.stroke(); }
        ctx.fillStyle = '#c0c8d0'; ctx.beginPath(); ctx.arc(14, 0, 4, 0, TAU); ctx.fill(); // padlock end
      }
      ctx.restore();
    }
  }

  function drawEffects() {
    for (const f of game.effects) {
      if (f.t < 0) continue;
      const k = f.t / f.life;
      if (f.type === 'swing') {
        ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.ang);
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = 'rgba(255,240,200,0.35)';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, f.range, -f.arc / 2, f.arc / 2); ctx.closePath(); ctx.fill();
        // bat
        const a = -f.arc / 2 + f.arc * Math.min(1, k * 1.6);
        ctx.rotate(a);
        ctx.strokeStyle = f.color; ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(f.range * 0.75, 0); ctx.stroke();
        ctx.restore();
      } else if (f.type === 'burst') {
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = f.color; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(f.x, f.y, 6 + k * 22, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.type === 'flare') {
        // falling flare then a burst
        if (k < 0.35) { const kk = k / 0.35; const fy = f.y - 260 * (1 - kk); ctx.strokeStyle = f.color; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(f.x, fy - 30); ctx.lineTo(f.x, fy); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(f.x, fy, 4, 0, TAU); ctx.fill(); }
        else { const kk = (k - 0.35) / 0.65; ctx.globalAlpha = 1 - kk; ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(f.x, f.y, f.radius * (0.6 + 0.4 * kk), 0, TAU); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(f.x, f.y, f.radius * 0.35 * (1 - kk), 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
      } else if (f.type === 'ring') {
        ctx.globalAlpha = 1 - k; ctx.strokeStyle = f.color; ctx.lineWidth = 3; ctx.setLineDash([12, 10]);
        ctx.beginPath(); ctx.arc(f.x, f.y, f.radius * (0.9 + 0.1 * k), 0, TAU); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      } else if (f.type === 'flyer') {
        const x = f.x + (f.tx - f.x) * k, y = f.y + (f.ty - f.y) * k - Math.sin(k * Math.PI) * 30;
        ctx.save(); ctx.translate(x, y); ctx.rotate(k * 6); ctx.fillStyle = '#fff'; ctx.fillRect(-4, -5, 8, 10); ctx.fillStyle = '#c8202a'; ctx.fillRect(-2, -3, 4, 1.5); ctx.fillRect(-2, 0, 4, 1); ctx.restore();
      } else if (f.type === 'text') {
        ctx.globalAlpha = 1 - k; ctx.fillStyle = f.color || '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(f.text, f.x, f.y - k * 14); ctx.globalAlpha = 1;
      } else if (f.type === 'number') {
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = f.big ? '#ffd23f' : f.small ? '#ffb060' : '#fff'; ctx.font = (f.big ? 'bold 15px' : f.small ? 'bold 9px' : 'bold 11px') + ' sans-serif'; ctx.textAlign = 'center';
        if (f.big) { ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.strokeText(f.text, f.x, f.y - k * 24 - (k < 0.15 ? (0.15 - k) * 40 : 0)); }
        ctx.fillText(f.text, f.x, f.y - k * (f.big ? 24 : 18) - (f.big && k < 0.15 ? (0.15 - k) * 40 : 0));
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawWorld() {
    const cam = camera();
    drawFloor(cam);
    ctx.save();
    const shx = game.shake ? rnd(-game.shake, game.shake) : 0, shy = game.shake ? rnd(-game.shake, game.shake) : 0;
    ctx.translate(W / 2 + shx, H / 2 + shy); ctx.scale(SCALE, SCALE); ctx.translate(-cam.x, -cam.y);
    // gems
    for (const g of game.gems) {
      ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.t * 3);
      ctx.fillStyle = '#e03040'; ctx.fillRect(-4, -4, 8, 8);
      ctx.fillStyle = '#ffd0d0'; ctx.fillRect(-2, -2, 3, 3);
      ctx.restore();
    }
    drawZones();
    for (const c of game.chests) {
      const bob = Math.sin(game.elapsed * 4 + c.bob) * 2;
      ctx.save(); ctx.translate(c.x, c.y + bob);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 12 - bob, 14, 5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#7c4a1e'; ctx.beginPath(); ctx.roundRect(-14, -8, 28, 18, 3); ctx.fill();
      ctx.fillStyle = '#5a3412'; ctx.fillRect(-14, -2, 28, 3);
      ctx.fillStyle = '#fbbf24'; ctx.fillRect(-3, -4, 6, 7); ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2; ctx.strokeRect(-14, -8, 28, 18);
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(game.elapsed * 6); ctx.strokeStyle = '#fde68a'; ctx.beginPath(); ctx.arc(0, 0, 22, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    // entities sorted by y
    const ents = [];
    for (const e of game.enemies) ents.push({ y: e.y, kind: 0, e });
    for (const b of game.bystanders) ents.push({ y: b.y, kind: 1, e: b });
    for (const a of game.allies) ents.push({ y: a.y, kind: 2, e: a });
    ents.sort((a, b) => a.y - b.y);
    let drewPlayer = false;
    for (const it of ents) {
      if (!drewPlayer && it.y > game.player.y) { drawPlayer(game.player); drewPlayer = true; }
      if (it.kind === 0) {
        const e = it.e;
        if (e.elite) { ctx.save(); ctx.translate(e.x, e.y); ctx.scale(ELITES.radiusMul, ELITES.radiusMul); ctx.translate(-e.x, -e.y); SPRITES[e.def.draw](e); ctx.restore();
          ctx.save(); ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2; ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.arc(e.x, e.y + 14, e.radius + 4, 0, TAU); ctx.stroke(); ctx.restore(); }
        else SPRITES[e.def.draw](e);
      }
      else if (it.kind === 1) drawCivilian(it.e, it.e.look, it.e.scared > 0 ? 'scared' : 'neutral');
      else drawAllies1(it.e);
    }
    if (!drewPlayer) drawPlayer(game.player);
    drawContinuousWeapons();
    drawProjectiles();
    drawParticles();
    drawEffects();
    ctx.restore();
  }

  function drawHUD() {
    const p = game.player;
    const pad = 12;
    // HP bar
    const bw = Math.min(260, W * 0.42 - pad), bh = 16;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(pad, pad, bw, bh);
    ctx.fillStyle = '#c8202a'; ctx.fillRect(pad + 2, pad + 2, (bw - 4) * clamp(p.hp / p.maxHp, 0, 1), bh - 4);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('HP ' + Math.ceil(p.hp) + '/' + p.maxHp, pad + 6, pad + bh / 2);
    // XP bar
    const xy = pad + bh + 4;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(pad, xy, bw, 8);
    ctx.fillStyle = '#e8c830'; ctx.fillRect(pad + 1, xy + 1, (bw - 2) * clamp(p.xp / xpForLevel(p.level), 0, 1), 6);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif';
    ctx.fillText('LV ' + p.level, pad + bw + 8, xy + 2);
    // kills + timer
    ctx.textAlign = 'center'; ctx.font = 'bold 18px sans-serif';
    const m = Math.floor(game.elapsed / 60), s = Math.floor(game.elapsed % 60);
    ctx.fillStyle = '#fff'; ctx.fillText(m + ':' + (s < 10 ? '0' : '') + s, W / 2, pad + 10);
    ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = '#ffd0d0';
    ctx.fillText('KILLS ' + game.kills, W / 2, pad + 32);
    // district + progress to the boss
    {
      const st = currentStage();
      ctx.font = 'bold 10px sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.textAlign = 'center';
      ctx.fillText('DISTRICT ' + game.stage + ' / ' + STAGES.length + '  ' + st.name.toUpperCase(), W / 2, H - pad - 14);
      const pw = Math.min(220, W * 0.5), px0 = W / 2 - pw / 2, py0 = H - pad - 8;
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(px0, py0, pw, 5);
      ctx.fillStyle = game.phase === 'waves' ? '#60a5fa' : '#f87171'; ctx.fillRect(px0, py0, pw * (game.phase === 'waves' ? clamp(game.stageT / st.duration, 0, 1) : 1), 5);
    }
    // boss health bars
    if (game.phase === 'boss' && game.bossList.length) {
      let by = pad + 56;
      for (const b of game.bossList) {
        if (b.dead) continue;
        const bw2 = Math.min(360, W - 2 * pad - 20);
        ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(W / 2 - bw2 / 2, by, bw2, 14);
        ctx.fillStyle = '#1d4ed8'; ctx.fillRect(W / 2 - bw2 / 2 + 2, by + 2, (bw2 - 4) * clamp(b.hp / b.maxHp, 0, 1), 10);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(b.def.name.toUpperCase() + (b.def.redner ? (b.amplified ? '  [AMPLIFIED]' : '  [UNPLUGGED]') : ''), W / 2, by + 7);
        by += 18;
      }
      ctx.textBaseline = 'alphabetic';
    }
    if (game.allies.length) { ctx.font = 'bold 11px sans-serif'; ctx.fillStyle = '#f9a8b8'; ctx.fillText('ALLIES ' + game.allies.length, W / 2, pad + 47); }
    // weapons row
    let wx = pad, wy = xy + 16;
    for (const w of p.weapons) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(wx, wy, 26, 26);
      ctx.strokeStyle = w.def.color; ctx.lineWidth = 2; ctx.strokeRect(wx + 1, wy + 1, 24, 24);
      drawWeaponIcon(w.def, wx + 13, wy + 13);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(w.level, wx + 24, wy + 24);
      wx += 30;
    }
    // passives row
    let px = pad, py = wy + 30;
    for (const ps of p.passives) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(px, py, 26, 26);
      ctx.strokeStyle = ps.def.color; ctx.lineWidth = 2; ctx.strokeRect(px + 1, py + 1, 24, 24);
      drawPassiveIcon(ps.def, px + 13, py + 13);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(ps.level, px + 24, py + 24);
      px += 30;
    }
    if (game.banner) {
      const b = game.banner, k = b.t / b.life, a = k < 0.1 ? k / 0.1 : k > 0.8 ? (1 - k) / 0.2 : 1;
      ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(W / 2 - 160, H * 0.22 - 26, 320, 52);
      ctx.fillStyle = b.color; ctx.font = 'bold 12px sans-serif'; ctx.fillText(b.sub, W / 2, H * 0.22 - 12);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 18px sans-serif'; ctx.fillText(b.text, W / 2, H * 0.22 + 10);
      ctx.restore();
    }
    let dbx = wx + 4;
    for (const k in p.debuffs) { const d = PLAYER_DEBUFFS[k]; ctx.fillStyle = d.color; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(d.name.toUpperCase() + ' ' + p.debuffs[k].toFixed(1) + 's', dbx, wy + 13); dbx += 90; }
    ctx.textBaseline = 'alphabetic';
    drawMuteButton();
    if (game.autoplay) { ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = '11px sans-serif'; ctx.textAlign = 'right'; ctx.fillText('AUTOPLAY', W - pad, H - pad); }
    // joystick
    if (input.touch && !game.autoplay) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(input.touch.ox, input.touch.oy, JOY_RADIUS, 0, TAU); ctx.stroke();
      const v = readTouch();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.arc(input.touch.ox + v.x * JOY_RADIUS, input.touch.oy + v.y * JOY_RADIUS, 22, 0, TAU); ctx.fill();
    }
  }

  function drawWeaponIcon(def, cx, cy) {
    ctx.save(); ctx.translate(cx, cy); ctx.strokeStyle = def.color; ctx.fillStyle = def.color; ctx.lineWidth = 3; ctx.lineCap = 'round';
    switch (def.family) {
      case 'melee_arc': ctx.rotate(-0.8); ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(7, 0); ctx.stroke(); break;
      case 'projectile': ctx.rotate(0.4); ctx.fillRect(-6, -3.5, 12, 7); break;
      case 'lob_zone': ctx.beginPath(); ctx.arc(0, 2, 7, 0, TAU); ctx.fill(); ctx.fillStyle = '#ffe066'; ctx.beginPath(); ctx.arc(0, 1, 3, 0, TAU); ctx.fill(); break;
      case 'boomerang': ctx.lineWidth = 2; for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.ellipse(i * 5, 0, 3.5, 2.2, i % 2 ? Math.PI / 2 : 0, 0, TAU); ctx.stroke(); } break;
      case 'orbit': ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-6, 8); ctx.lineTo(-6, -8); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-6, -8); ctx.lineTo(8, -5); ctx.lineTo(8, 3); ctx.lineTo(-6, 0); ctx.closePath(); ctx.fill(); break;
      case 'aura': ctx.beginPath(); ctx.moveTo(-7, -3); ctx.lineTo(3, -7); ctx.lineTo(3, 7); ctx.lineTo(-7, 3); ctx.closePath(); ctx.fill(); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(3, 0, 7, -0.9, 0.9); ctx.stroke(); break;
      case 'drop_zone': for (let i = 0; i < 5; i++) { const a = i * 1.3; ctx.beginPath(); ctx.arc(Math.cos(a) * 4, Math.sin(a) * 4, 3.5, 0, TAU); ctx.fill(); } break;
      case 'strike': ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(3, -2); ctx.lineTo(9, 0); ctx.lineTo(3, 2); ctx.lineTo(0, 9); ctx.lineTo(-3, 2); ctx.lineTo(-9, 0); ctx.lineTo(-3, -2); ctx.closePath(); ctx.fill(); break;
      case 'buff_aura': ctx.fillRect(-6, -8, 12, 16); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(0, -3, 3, 0, TAU); ctx.arc(0, 4, 2, 0, TAU); ctx.fill(); break;
      case 'summon': ctx.beginPath(); ctx.arc(-5, -3, 4, 0, TAU); ctx.arc(5, -3, 4, 0, TAU); ctx.fill(); ctx.fillRect(-9, 1, 8, 8); ctx.fillRect(1, 1, 8, 8); break;
      case 'proc': ctx.fillStyle = '#fff'; ctx.fillRect(-5, -7, 10, 14); ctx.fillStyle = def.color; ctx.fillRect(-3, -4, 6, 2); ctx.fillRect(-3, 0, 6, 1); ctx.fillRect(-3, 3, 4, 1); break;
      default: ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }

  function drawPassiveIcon(def, cx, cy) {
    ctx.save(); ctx.translate(cx, cy); ctx.fillStyle = def.color; ctx.strokeStyle = def.color; ctx.lineWidth = 2;
    switch (def.id) {
      case 'toecaps': ctx.fillStyle = '#222'; ctx.beginPath(); ctx.roundRect(-8, -2, 16, 8, 2); ctx.fill(); ctx.fillStyle = def.color; ctx.beginPath(); ctx.arc(6, 2, 4, 0, TAU); ctx.fill(); break;
      case 'shoes': ctx.beginPath(); ctx.moveTo(-8, 4); ctx.lineTo(-2, -6); ctx.lineTo(4, -2); ctx.lineTo(9, 4); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(-8, 4, 17, 2); break;
      case 'mask': ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.fill(); ctx.fillStyle = '#c8202a'; ctx.fillRect(-7, 0, 14, 5); ctx.fillStyle = '#fff'; ctx.fillRect(-5, -3, 3, 1.5); ctx.fillRect(2, -3, 3, 1.5); break;
      case 'affinity': ctx.beginPath(); ctx.arc(-5, -2, 3.5, 0, TAU); ctx.arc(5, -2, 3.5, 0, TAU); ctx.arc(0, 4, 3.5, 0, TAU); ctx.fill(); break;
      case 'adrenaline': ctx.beginPath(); ctx.moveTo(2, -9); ctx.lineTo(-6, 1); ctx.lineTo(0, 1); ctx.lineTo(-2, 9); ctx.lineTo(6, -1); ctx.lineTo(0, -1); ctx.closePath(); ctx.fill(); break;
      case 'spray': ctx.fillRect(-4, -3, 8, 12); ctx.fillStyle = '#fff'; ctx.fillRect(-2, -8, 4, 4); ctx.fillStyle = def.color; ctx.beginPath(); ctx.arc(6, -7, 2, 0, TAU); ctx.fill(); break;
      default: ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function drawMuteButton() {
    const r = muteRect();
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
    // speaker glyph
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(cx - 10, cy - 4); ctx.lineTo(cx - 5, cy - 4); ctx.lineTo(cx + 1, cy - 9); ctx.lineTo(cx + 1, cy + 9); ctx.lineTo(cx - 5, cy + 4); ctx.lineTo(cx - 10, cy + 4); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    if (audio.muted) { ctx.beginPath(); ctx.moveTo(cx + 4, cy - 5); ctx.lineTo(cx + 12, cy + 5); ctx.moveTo(cx + 12, cy - 5); ctx.lineTo(cx + 4, cy + 5); ctx.stroke(); }
    else { ctx.beginPath(); ctx.arc(cx + 2, cy, 7, -0.9, 0.9); ctx.stroke(); ctx.beginPath(); ctx.arc(cx + 2, cy, 11, -0.9, 0.9); ctx.stroke(); }
  }

  function drawMenu() {
    const m = game.menu;
    ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(0, 0, W, H);
    const rects = menuRects();
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = 'bold 22px sans-serif';
    ctx.fillText('LEVEL UP!  Choose one', W / 2, rects[0].y - 24);
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i], c = m.choices[i];
      const sel = i === m.sel && !game.autoplay;
      ctx.fillStyle = sel ? '#3a3a44' : '#1c1c22';
      ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 10); ctx.fill();
      ctx.strokeStyle = sel ? '#fff' : c.color || '#888'; ctx.lineWidth = sel ? 3 : 2; ctx.stroke();
      ctx.fillStyle = c.color || '#fff'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText((i + 1) + '. ' + c.name, r.x + 14, r.y + 26);
      if (c.def && c.def.family) drawWeaponIcon(c.def, r.x + r.w - 22, r.y + 22);
      else if (c.def && c.def.mods) drawPassiveIcon(c.def, r.x + r.w - 22, r.y + 22);
      ctx.fillStyle = '#bbb'; ctx.font = '12px sans-serif';
      if (c.sub) ctx.fillText(c.sub, r.x + 14, r.y + 44);
      ctx.fillStyle = '#eee'; ctx.font = '13px sans-serif';
      wrapText(c.desc, r.x + 14, r.y + 64, r.w - 28, 16);
    }
    ctx.fillStyle = '#aaa'; ctx.font = '12px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('1 / 2 / 3, arrows + Enter, or tap', W / 2, rects[rects.length - 1].y + rects[rects.length - 1].h + 24);
  }

  function wrapCount(text, maxW) {
    const words = (text || '').split(' '); let line = '', n = 1;
    for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { line = w; n++; } else line = t; }
    return n;
  }
  function wrapText(text, x, y, maxW, lh) {
    const words = (text || '').split(' '); let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, x, y); line = w; y += lh; } else line = t;
    }
    if (line) ctx.fillText(line, x, y);
  }

  // ---- title screen: antifascist sticker -- black & red flags, three arrows down-left
  function drawFlag(x, y, color, lean) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(lean);
    ctx.strokeStyle = '#111'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -120); ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -120);
    ctx.quadraticCurveTo(35, -135, 70, -112);
    ctx.quadraticCurveTo(45, -95, 72, -70);
    ctx.quadraticCurveTo(35, -80, 0, -60);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#f4f1e8'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.restore();
  }

  function drawThreeArrows(x, y, size, t) {
    ctx.save(); ctx.translate(x, y);
    ctx.rotate(Math.PI * 0.75); // pointing down-left
    ctx.strokeStyle = '#111'; ctx.lineWidth = size * 0.14; ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
    for (let i = -1; i <= 1; i++) {
      const off = i * size * 0.3;
      const pulse = Math.sin(t * 4 + i) * size * 0.03;
      ctx.beginPath();
      ctx.moveTo(-size * 0.55 + pulse, off); ctx.lineTo(size * 0.5 + pulse, off);
      ctx.moveTo(size * 0.2 + pulse, off - size * 0.28); ctx.lineTo(size * 0.5 + pulse, off); ctx.lineTo(size * 0.2 + pulse, off + size * 0.28);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTitle() {
    const t = game.titleTime;
    ctx.fillStyle = '#141416'; ctx.fillRect(0, 0, W, H);
    // background stripes, slowly scrolling
    ctx.save(); ctx.globalAlpha = 0.08; ctx.strokeStyle = '#c8202a'; ctx.lineWidth = 18;
    const off = (t * 20) % 60;
    for (let i = -H; i < W + H; i += 60) { ctx.beginPath(); ctx.moveTo(i + off, 0); ctx.lineTo(i + off - H, H); ctx.stroke(); }
    ctx.restore();
    // a marching bloc silhouette along the bottom, on a lit strip of street
    ctx.save();
    const rowY = H - 34;
    const sg = ctx.createLinearGradient(0, rowY - 90, 0, H); sg.addColorStop(0, 'rgba(200,32,42,0)'); sg.addColorStop(1, 'rgba(200,32,42,0.35)');
    ctx.fillStyle = sg; ctx.fillRect(0, rowY - 90, W, 90 + 34);
    ctx.fillStyle = '#3a3a40'; ctx.fillRect(0, rowY + 8, W, H - rowY - 8);
    ctx.globalAlpha = 0.95;
    for (let i = 0; i < Math.ceil(W / 36) + 2; i++) {
      const x = ((i * 36 + t * 28) % (W + 72)) - 36;
      const bob = Math.sin(t * 8 + i) * 2;
      ctx.fillStyle = '#1a1a1e';
      ctx.beginPath(); ctx.roundRect(x - 8, rowY - 14 + bob, 16, 22, 4); ctx.fill();
      ctx.beginPath(); ctx.arc(x, rowY - 20 + bob, 8, 0, TAU); ctx.fill();
      ctx.fillStyle = '#c8202a'; ctx.fillRect(x - 6, rowY - 20 + bob, 12, 5);
      ctx.fillStyle = '#f2f2f2'; ctx.fillRect(x - 5, rowY - 24 + bob, 3, 1.5); ctx.fillRect(x + 2, rowY - 24 + bob, 3, 1.5);
      if (i % 4 === 0) { ctx.strokeStyle = '#2a2a2e'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x + 8, rowY - 10 + bob); ctx.lineTo(x + 12, rowY - 60 + bob); ctx.stroke(); ctx.fillStyle = i % 8 === 0 ? '#c8202a' : '#1a1a1e'; ctx.fillRect(x + 12, rowY - 60 + bob, 22, 14); ctx.strokeStyle = '#f4f1e8'; ctx.lineWidth = 1; ctx.strokeRect(x + 12, rowY - 60 + bob, 22, 14); }
    }
    ctx.restore();
    // vignette
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

    const portrait = H > W;
    const R = Math.min(W, H) * (portrait ? 0.3 : 0.26);
    const cx = W / 2, cy = portrait ? H * 0.36 : H * 0.42;
    const k = R / 150;
    // sticker
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.08 + Math.sin(t * 0.8) * 0.02);
    ctx.fillStyle = '#f4f1e8'; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
    ctx.lineWidth = 8 * k; ctx.strokeStyle = '#111'; ctx.stroke();
    ctx.lineWidth = 3 * k; ctx.strokeStyle = '#c8202a'; ctx.beginPath(); ctx.arc(0, 0, R - 12 * k, 0, TAU); ctx.stroke();
    // inner red half / black half disc
    ctx.beginPath(); ctx.arc(0, 0, R - 20 * k, 0, TAU); ctx.clip();
    ctx.fillStyle = '#c8202a'; ctx.fillRect(-R, -R, 2 * R, R * 0.95);
    ctx.fillStyle = '#111'; ctx.fillRect(-R, -R * 0.05, 2 * R, R * 1.1);
    // flags: crossed poles, cloth up in the red band
    ctx.save(); ctx.scale(k, k);
    drawFlag(-14, 85, '#0a0a0a', -0.5);
    drawFlag(14, 85, '#c8202a', 0.5);
    ctx.restore();
    // three arrows in white circle, lower half
    ctx.fillStyle = '#f4f1e8'; ctx.beginPath(); ctx.arc(0, 62 * k, 48 * k, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#111'; ctx.lineWidth = 4 * k; ctx.stroke();
    drawThreeArrows(0, 62 * k, 64 * k, t);
    ctx.restore();

    // title
    const fs = Math.min(W * 0.11, 64);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'italic bold ' + fs + 'px Impact, "Arial Black", sans-serif';
    const ty = cy + R + fs * 0.95 - Math.max(0, 1 - t * 2) * 40;
    ctx.save(); ctx.globalAlpha = Math.min(1, t * 2);
    ctx.fillStyle = '#111'; ctx.fillText('ANTIFA', cx + 4, ty + 4);
    ctx.fillStyle = '#c8202a'; ctx.fillText('ANTIFA', cx, ty);
    ctx.fillStyle = '#111'; ctx.fillText('SURVIVORS', cx + 4, ty + fs * 1.05 + 4);
    ctx.fillStyle = '#f4f1e8'; ctx.fillText('SURVIVORS', cx, ty + fs * 1.05);
    ctx.restore();
    // prompt
    const blink = Math.sin(t * 5) > -0.2;
    ctx.font = 'bold ' + Math.min(W * 0.045, 20) + 'px sans-serif';
    ctx.fillStyle = blink ? '#fff' : 'rgba(255,255,255,0.4)';
    ctx.fillText(game.autoplay ? 'AUTOPLAY starting...' : 'Press ENTER / SPACE or TAP to start', cx, ty + fs * 2.1);
    ctx.font = Math.min(W * 0.035, 14) + 'px sans-serif'; ctx.fillStyle = '#aaa';
    ctx.fillText('WASD / arrows to move  -  drag anywhere on touch  -  M mutes', cx, ty + fs * 2.1 + 26);
    ctx.fillText('The bat swings on its own. Keep moving.', cx, ty + fs * 2.1 + 46);
    ctx.textBaseline = 'alphabetic';
    drawMuteButton();
  }

  function drawEnded() {
    const tt = game.titleTime;
    const victory0 = game.ended === 'victory';
    // flash then settle
    ctx.fillStyle = victory0 ? 'rgba(244,241,232,' + Math.max(0, 0.7 - tt * 1.4) + ')' : 'rgba(200,32,42,' + Math.max(0, 0.6 - tt * 1.2) + ')'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(0,0,0,' + Math.min(0.72, tt * 1.2) + ')'; ctx.fillRect(0, 0, W, H);
    if (tt < 0.6) return;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const fs = Math.min(W * 0.12, 60);
    ctx.font = 'italic bold ' + Math.min(fs, W * 0.1) + 'px Impact, "Arial Black", sans-serif';
    const victory = game.ended === 'victory';
    ctx.fillStyle = victory ? '#f4f1e8' : '#c8202a';
    ctx.fillText(victory ? 'THEY SHALL NOT PASS' : 'OVERWHELMED', W / 2, H * 0.36 - fs * 0.2);
    const m = Math.floor(game.elapsed / 60), s = Math.floor(game.elapsed % 60);
    const st = game.stats, p = game.player;
    const lines = [
      ['Time', m + ':' + (s < 10 ? '0' : '') + s], ['Kills', game.kills], ['Level', p.level],
      ['Districts cleared', victory ? STAGES.length : st.stagesCleared + ' / ' + STAGES.length], ['Bosses defeated', game.bosses.defeated + ' / ' + game.bosses.spawned],
      ['Weapons', p.weapons.map((w) => w.def.name).join(', ') || '-'], ['Passives', p.passives.map((x) => x.def.name + ' ' + x.level).join(', ') || '-'],
      ['Evolutions', game.evolutions.join(', ') || '-'], ['Nipsters exposed', st.revealed], ['Bystanders lost', st.converted], ['Comrades recruited', st.recruited],
    ];
    let y = H * 0.36 + fs * 0.75;
    const narrow = W < 520;
    const lx = narrow ? 16 : W / 2 - 8, vx = narrow ? 16 : W / 2 + 8, vw = narrow ? W - 32 : W / 2 - 24;
    ctx.font = (narrow ? 12 : 13) + 'px sans-serif';
    ctx.fillStyle = 'rgba(12,12,16,0.92)'; ctx.beginPath(); ctx.roundRect(narrow ? 8 : W * 0.15, y - 16, narrow ? W - 16 : W * 0.7, lines.length * (narrow ? 30 : 18) + 40, 8); ctx.fill();
    ctx.strokeStyle = victory ? '#f4f1e8' : '#c8202a'; ctx.lineWidth = 2; ctx.stroke();
    for (const [k, v] of lines) {
      const sv = String(v);
      if (narrow) {
        ctx.textAlign = 'left'; ctx.fillStyle = '#aaa'; ctx.fillText(k, lx, y);
        ctx.fillStyle = '#fff'; const n = wrapCount(sv, vw); wrapText(sv, vx, y + 13, vw, 13); y += 16 + n * 13;
      } else {
        ctx.textAlign = 'right'; ctx.fillStyle = '#aaa'; ctx.fillText(k, lx, y);
        ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; const n = wrapCount(sv, vw); wrapText(sv, vx, y, vw, 15); y += 3 + n * 15;
      }
    }
    ctx.textAlign = 'center';
    ctx.font = 'italic 14px sans-serif'; ctx.fillStyle = victory ? '#f4f1e8' : '#f8b4b4';
    ctx.fillText(victory ? 'Kein Fussbreit. The districts are ours again.' : 'They took ' + currentStage().name + '. Regroup and try again.', W / 2, y + 8); y += 22;
    ctx.font = 'bold 16px sans-serif'; ctx.fillStyle = Math.sin(game.titleTime * 5) > -0.2 ? '#fff' : '#888';
    ctx.fillText('ENTER / SPACE / TAP to go again', W / 2, y + 16);
    ctx.textBaseline = 'alphabetic';
  }

  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (game.mode === 'title') { drawTitle(); return; }
    drawWorld();
    if (game.mode === 'running') drawHUD();
    if (game.mode === 'running' && game.menu) drawMenu();
    if (game.mode === 'ended') { drawEnded(); drawMuteButton(); }
  }

  // ---------------------------------------------------------------- state contract
  function publishState() {
    const p = game.player;
    let hostile = 0, nipHidden = 0, nipRevealed = 0;
    if (game.mode !== 'title') for (const e of game.enemies) { if (e.hostile) hostile++; if (e.def.disguised) { if (e.revealed) nipRevealed++; else nipHidden++; } }
    window.__state = {
      mode: game.mode,
      alive: game.mode === 'running' || (game.mode === 'ended' && game.ended === 'victory'),
      kills: game.kills,
      level: p ? p.level : 1,
      elapsed: game.elapsed,
      weapons: p ? p.weapons.map((w) => w.def.name) : [],
      enemies: hostile,
      player: p ? { x: p.x, y: p.y } : { x: 0, y: 0 },
      autoplay: game.autoplay,
      audio: { playing: audio.playing, muted: audio.muted },
      passives: p ? p.passives.map((x) => x.def.name) : [],
      evolutions: game.evolutions.slice(),
      bystanders: game.bystanders.length,
      nipsters: { hidden: nipHidden, revealed: nipRevealed },
      allies: game.allies.length,
      bosses: { spawned: game.bosses.spawned, defeated: game.bosses.defeated },
      stage: game.stage,
      ended: game.ended,
      hp: p ? p.hp : 0,
      maxHp: p ? p.maxHp : 0,
    };
  }

  // ---------------------------------------------------------------- main loop (fixed timestep, 60 Hz)
  function frame(now) {
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.25) dt = 0.25;
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 8) { update(STEP); acc -= STEP; steps++; }
    if (steps === 8) acc = 0;
    render();
    publishState();
    requestAnimationFrame(frame);
  }
  publishState();
  requestAnimationFrame(frame);

  // debug / checker convenience
  window.__game = game;
  game.__spawn = spawnEnemy;
  game.__spawnBystander = spawnBystander;
  game.__zone = spawnZone;
  game.__openMenu = openLevelMenu;
  game.__recompute = recomputeMods;
  game.__stats = weaponStats;
  game.__spawnElite = spawnElite;
  game.__kill = killEnemy;
})();
