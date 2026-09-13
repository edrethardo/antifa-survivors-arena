/*
 * Antifa Survivors — core engine (round 1: playable core + title screen).
 *
 * - Fixed-timestep loop at 60 fps (accumulator, render every rAF).
 * - Input chosen at runtime: WASD / arrows on desktop, virtual joystick
 *   (drag anywhere) on touch — both in one build, both always active.
 * - Title screen: canvas-drawn antifascist sticker (three down-left arrows,
 *   black + red flags). Starts a run on Enter/Space AND on touch/tap.
 * - One weapon: Baseball bat (melee arc, knockback, short cooldown).
 * - One enemy: Skinhead goon, rising-density waves, chase behaviour.
 * - State contract on window.__state, refreshed every frame.
 */
(function () {
  'use strict';

  const D = window.GAME_DATA;
  const Audio = window.Audio;

  // ------------------------------------------------------------- constants
  const STEP = 1 / 60;
  const WORLD_W = 1000;   // logical world; camera shows a window of it
  const WORLD_H = 1400;
  const VIEW_W = 360;     // logical view units; view height follows canvas
  const PLAYER_R = 14;
  const PLAYER_SPEED = 190;
  const PLAYER_MAXHP = 200;
  const PLAYER_IFRAMES = 1.0;
  const AUTOSTART_DELAY = 0.9; // ?autoplay=1: start within 1 s

  // autoplay policy flag — parsed up front (title state reads it at init)
  const params = new URLSearchParams(location.search);
  const autoplayWanted = params.get('autoplay') === '1';
  let autoplayTimer = 0;

  // ---------------------------------------------------------------- canvas
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let dpr = 1;
  let viewH = 640;          // logical view height
  let viewScale = 1;        // logical -> css px

  function resize() {
    dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = window.innerWidth, h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    viewH = (h * VIEW_W) / w; // keep aspect: viewH logical units visible
    viewScale = w / VIEW_W;
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  resize();

  // ------------------------------------------------------------------ util
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function approach(cur, target, maxDelta) {
    if (cur < target) return Math.min(cur + maxDelta, target);
    return Math.max(cur - maxDelta, target);
  }

  // ------------------------------------------------------------------ state
  const S = {
    mode: 'title',         // 'title' | 'running' | 'ended'
    autoplay: autoplayWanted, // ?autoplay=1 already commits the title to the policy
    elapsed: 0,
    kills: 0,
    level: 1,
    xp: 0,
    stage: 1,
    alive: true,
    ended: false,
    wave: { index: 1, timer: 0, spawnClock: 0, burstLeft: 0 },
    shake: 0,
    levelFlash: 0,
    // weapons keyed by def key -> { level, cooldown }
    weapons: {},
    passives: {},
    evolutions: [],
    stats: { dmgMult: 1, cdMult: 1, speedMult: 1 },
    enemies: [],
    effects: [],
    pickups: [],
  };

  const player = {
    x: WORLD_W / 2, y: WORLD_H / 2,
    hp: PLAYER_MAXHP, maxhp: PLAYER_MAXHP,
    facing: -Math.PI / 2,
    iframes: 0,
    deadTimer: 0,
  };

  // ----------------------------------------------------------------- input
  const keys = { up: false, down: false, left: false, right: false };
  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
  };
  let touchActive = false;
  const joy = { baseX: 0, baseY: 0, x: 0, y: 0, id: -1 };
  let pendingAction = false; // queued from a tap on title (start)

  function keyDir() {
    let x = 0, y = 0;
    if (keys.up) y -= 1;
    if (keys.down) y += 1;
    if (keys.left) x -= 1;
    if (keys.right) x += 1;
    return { x, y };
  }

  function joyDir() {
    if (joy.id < 0) return null;
    const dx = joy.x - joy.baseX, dy = joy.y - joy.baseY;
    const d = Math.hypot(dx, dy);
    if (d < 12) return null;
    const k = Math.min(1, d / 46);
    return { x: (dx / d) * k, y: (dy / d) * k };
  }

  function inputDir() {
    if (S.mode !== 'running') return null;
    // human input (keyboard / joystick) always overrides the policy
    let dir = keyDir();
    if (!dir.x && !dir.y) {
      const j = joyDir();
      if (j) dir = j;
    }
    if (S.autoplay && !dir.x && !dir.y) {
      const a = autoplayDir();
      if (a) dir = a;
    }
    const d = Math.hypot(dir.x, dir.y);
    if (d > 1) { dir.x /= d; dir.y /= d; }
    return dir;
  }

  window.addEventListener('keydown', (e) => {
    if (KEYMAP[e.code]) {
      keys[KEYMAP[e.code]] = true;
      e.preventDefault();
      onFirstGesture();
    }
    if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      onFirstGesture();
      if (S.mode === 'title') startRun(S.autoplay);
      else if (S.mode === 'ended') startRun(autoplayWanted);
    }
    if (e.code === 'KeyM') {
      onFirstGesture();
      handleMuteKey();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = false; e.preventDefault(); }
  });
  window.addEventListener('blur', () => {
    keys.up = keys.down = keys.left = keys.right = false;
    if (joy.id >= 0) joy.id = -1;
  });

  function cssPos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left), y: (e.clientY - r.top) };
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    onFirstGesture();
    const p = cssPos(e);
    if (S.mode === 'title') { pendingAction = true; return; }
    if (S.mode === 'ended') { startRun(autoplayWanted); return; }
    if (S.mode === 'running') {
      touchActive = true;
      joy.id = e.pointerId;
      joy.baseX = p.x; joy.baseY = p.y;
      joy.x = p.x; joy.y = p.y;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (joy.id === e.pointerId) {
      const p = cssPos(e);
      joy.x = p.x; joy.y = p.y;
    }
  });
  function endPointer(e) {
    if (joy.id === e.pointerId) { joy.id = -1; touchActive = false; }
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  function onFirstGesture() {
    if (!Audio.started) Audio.start();
  }

  function handleMuteKey() {
    Audio.toggleMute();
    S.effects.push({ kind: 'muteflag' }); // no-op visual; state reflects it
  }

  // ------------------------------------------------------------------- run
  function resetRun() {
    S.elapsed = 0;
    S.kills = 0;
    S.level = 1;
    S.xp = 0;
    S.stage = 1;
    S.alive = true;
    S.ended = false;
    S.enemies.length = 0;
    S.effects.length = 0;
    S.pickups.length = 0;
    S.wave = { index: 1, timer: 0, spawnClock: 0, burstLeft: D.WAVES[0].burst };
    S.weapons = {};
    S.passives = {};
    S.evolutions = [];
    // upgrade-applied stat multipliers, accumulated by pickUpgrade()
    S.stats = { dmgMult: 1, cdMult: 1, speedMult: 1 };
    S.shake = 0;
    S.levelFlash = 0;
    player.x = WORLD_W / 2;
    player.y = WORLD_H / 2;
    player.hp = PLAYER_MAXHP;
    player.maxhp = PLAYER_MAXHP;
    player.facing = -Math.PI / 2;
    player.iframes = 0;
    player.deadTimer = 0;
    addWeapon('baseball-bat');
  }

  function addWeapon(key) {
    const def = D.WEAPONS[key];
    if (!def) return;
    if (S.weapons[key]) return;
    S.weapons[key] = { level: def.startLevel || 1, cooldown: 0.3 };
  }

  function startRun(autoplay) {
    S.autoplay = !!autoplay;
    resetRun();
    S.mode = 'running';
    Audio.playMusic();
    Audio.sfx('start');
    if (autoplay) Audio.setIntensity(1);
  }

  function die() {
    if (S.mode === 'ended') return;
    S.alive = false;
    S.ended = 'death';
    S.mode = 'ended';
    Audio.sfx('death');
    S.shake = 14;
  }

  function victory() {
    S.alive = false;
    S.ended = 'victory';
    S.mode = 'ended';
  }

  // ---------------------------------------------------------------- weapons
  // Generic dispatch: each weapon def has a family; families own behaviour.
  const FAMILIES = {
    whip: {
      // Melee arc, VS-style: it swings toward the nearest in-range enemy
      // (turning the player to meet it); with nothing in range it swings
      // in the facing direction. Hits everything inside the arc, knockback.
      fire(w, def, p, targets) {
        const range = def.baseReach + (w.level - 1) * def.reachDeltaPerLevel;
        const halfArc = (def.arcDegrees + (w.level - 1) * def.arcDeltaPerLevel) * Math.PI / 360;
        const dmg = (def.baseDamage + (w.level - 1) * def.damagePerLevel) * (S.stats ? S.stats.dmgMult : 1);

        // aim: nearest live enemy within reach, else keep current facing
        let aim = p.facing, best = null, bd = Infinity;
        for (const e of targets) {
          if (e.hp <= 0) continue;
          const d2 = dist2(e.x, e.y, p.x, p.y);
          if (d2 > range * range) continue;
          if (d2 < bd) { bd = d2; best = e; }
        }
        if (best) {
          aim = Math.atan2(best.y - p.y, best.x - p.x);
          p.facing = aim; // player turns to face the swing
        }

        let hitAny = false;
        for (const e of targets) {
          if (e.hp <= 0) continue;
          const d2 = dist2(e.x, e.y, p.x, p.y);
          if (d2 > (range + e.r) * (range + e.r)) continue;
          const ang = Math.atan2(e.y - p.y, e.x - p.x);
          let da = Math.abs(ang - aim);
          if (da > Math.PI) da = 2 * Math.PI - da;
          if (da <= halfArc) {
            hitEnemy(e, dmg, p.x, p.y, def.knockback);
            hitAny = true;
          }
        }
        S.effects.push({
          kind: 'arc', t: 0, life: 0.16, x: p.x, y: p.y,
          ang: aim, arc: halfArc, range: range,
          color: 'rgba(255,255,255,0.85)',
        });
        if (hitAny) Audio.sfx('hit'); else Audio.sfx('swing');
        return range;
      },
    },
  };

  function weaponStats(key) {
    const def = D.WEAPONS[key];
    const w = S.weapons[key];
    const st = S.stats || { dmgMult: 1, cdMult: 1 };
    return {
      def, w,
      damage: (def.baseDamage + (w.level - 1) * def.damagePerLevel) * st.dmgMult,
      cooldown: Math.max(0.05, (def.startCooldown + (w.level - 1) * def.cooldownDelta) * st.cdMult),
    };
  }

  function updateWeapons(dt, targets) {
    for (const key in S.weapons) {
      const w = S.weapons[key];
      w.cooldown -= dt;
      if (w.cooldown <= 0) {
        const def = D.WEAPONS[key];
        const fam = FAMILIES[def.family];
        if (fam) fam.fire(w, def, player, targets);
        w.cooldown = weaponStats(key).cooldown;
      }
    }
  }

  // ---------------------------------------------------------------- enemies
  function spawnEnemy(typeKey) {
    const t = D.ENEMIES[typeKey];
    if (!t) return;
    const wv = D.WAVES[Math.min(S.wave.index - 1, D.WAVES.length - 1)];
    // Spawn ring around the player, just outside the view.
    const ang = rand(0, Math.PI * 2);
    const dist = (Math.max(VIEW_W, viewH) / 2) + rand(60, 160);
    let x = player.x + Math.cos(ang) * dist;
    let y = player.y + Math.sin(ang) * dist;
    x = clamp(x, 30, WORLD_W - 30);
    y = clamp(y, 30, WORLD_H - 30);
    S.enemies.push({
      key: typeKey, x, y,
      r: t.radius,
      hp: Math.round(t.hp * wv.hpMul),
      maxhp: Math.round(t.hp * wv.hpMul),
      speed: t.speed * wv.speedMul,
      damage: t.damage * wv.dmgMul,
      xp: t.xp,
      flash: 0,
      kbX: 0, kbY: 0,
      hitCooldown: 0,
      attackCd: t.attackCd || 0.8, // declared per-type strike rate
    });
  }

  const SPAWN_FLOOR_BASE = 5;   // minimum live field so the screen never empties
  const SPAWN_FLOOR_STEP = 0.5; // floor grows with wave index (rising density)
  const MAX_ENEMIES = 90;       // hard cap: keeps a multi-minute run bounded
  function updateWave(dt) {
    const w = S.wave;
    const def = D.WAVES[Math.min(w.index - 1, D.WAVES.length - 1)];
    // advance the wave on a finite timer (rising cadence per wave index);
    // once the last defined wave is reached it holds that difficulty
    w.timer += dt;
    if (w.timer >= def.duration && w.index < D.WAVES.length) {
      w.index++;
      w.timer = 0;
      w.spawnClock = 0;
      const nd = D.WAVES[w.index - 1];
      w.burstLeft = nd.burst;
    }
    const nDef = D.WAVES[Math.min(w.index - 1, D.WAVES.length - 1)];
    if (w.burstLeft > 0) {
      w.burstLeft--;
      if (S.enemies.length < MAX_ENEMIES) spawnEnemy('skinhead');
    } else {
      w.spawnClock += dt;
      if (w.spawnClock >= nDef.interval) {
        w.spawnClock -= nDef.interval;
        const extra = Math.floor(w.index / 4); // small extra spawns at high waves
        for (let i = 0; i <= extra; i++) {
          if (S.enemies.length < MAX_ENEMIES) spawnEnemy('skinhead');
        }
      }
    }
    // Spawn floor + cap: hold a living field of `floor` (growing with the wave)
    // but never more than MAX_ENEMIES. Refills at most one per frame so the
    // field thins and regrows organically instead of popping in clumps.
    const floor = Math.min(MAX_ENEMIES, SPAWN_FLOOR_BASE + Math.floor(w.index * SPAWN_FLOOR_STEP));
    if (S.enemies.length < floor && S.enemies.length < MAX_ENEMIES) {
      spawnEnemy('skinhead');
    }
  }

  function updateEnemies(dt) {
    for (let i = 0; i < S.enemies.length; i++) {
      const e = S.enemies[i];
      if (e.hp <= 0) continue; // dead this frame; compacted at end of pass
      e.hitCooldown = Math.max(0, e.hitCooldown - dt);
      e.flash = Math.max(0, e.flash - dt);

      // chase player
      const dx = player.x - e.x, dy = player.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const sp = e.speed;
      e.x += (dx / d) * sp * dt;
      e.y += (dy / d) * sp * dt;
      // knockback decay
      e.x += e.kbX * dt;
      e.y += e.kbY * dt;
      e.kbX *= Math.pow(0.0025, dt);
      e.kbY *= Math.pow(0.0025, dt);
      e.x = clamp(e.x, e.r, WORLD_W - e.r);
      e.y = clamp(e.y, e.r, WORLD_H - e.r);

      // melee hit on player (each type strikes at its declared rate)
      const pd = dist2(e.x, e.y, player.x, player.y);
      const rr = (e.r + PLAYER_R);
      if (pd < rr * rr && e.hitCooldown <= 0 && player.iframes <= 0 && S.alive) {
        player.hp -= e.damage;
        player.iframes = PLAYER_IFRAMES;
        e.hitCooldown = e.attackCd;
        S.shake = Math.max(S.shake, 7);
        Audio.sfx('hurt');
        if (player.hp <= 0) { player.hp = 0; die(); }
      }
    }
    // compact + kill bookkeeping (single pass, after all movement/hits)
    for (let i = S.enemies.length - 1; i >= 0; i--) {
      if (S.enemies[i].hp <= 0) onEnemyKilled(i);
    }
  }

  function onEnemyKilled(idx) {
    const e = S.enemies[idx];
    S.enemies.splice(idx, 1);
    S.kills++;
    gainXP(e.xp, e.x, e.y);
    S.effects.push({ kind: 'puff', t: 0, life: 0.4, x: e.x, y: e.y, r: e.r });
    Audio.sfx('hit');
  }

  function hitEnemy(e, dmg, fromX, fromY, kb) {
    e.hp -= dmg;
    e.flash = 0.12;
    const d = Math.hypot(e.x - fromX, e.y - fromY) || 1;
    e.kbX += ((e.x - fromX) / d) * kb;
    e.kbY += ((e.y - fromY) / d) * kb;
    if (e.hp <= 0) e.hp = -1; // death is booked in the compact pass
  }

  // ------------------------------------------------------------------- xp
  function gainXP(amount, x, y) {
    S.pickups.push({ kind: 'xp', x: x + rand(-6, 6), y: y + rand(-6, 6), v: amount, t: 0, life: 12 });
  }

  function updatePickups(dt) {
    for (let i = S.pickups.length - 1; i >= 0; i--) {
      const p = S.pickups[i];
      p.t += dt;
      p.life -= dt;
      if (p.life <= 0) { S.pickups.splice(i, 1); continue; }
      // magnet: pull toward player within 90
      const d2 = dist2(p.x, p.y, player.x, player.y);
      const mr = 90;
      if (d2 < mr * mr) {
        const d = Math.sqrt(d2) || 1;
        const pull = 320;
        p.x += ((player.x - p.x) / d) * pull * dt;
        p.y += ((player.y - p.y) / d) * pull * dt;
      }
      if (d2 < (PLAYER_R + 8) * (PLAYER_R + 8)) {
        S.xp += p.v;
        S.pickups.splice(i, 1);
        Audio.sfx('pickup');
      }
    }
    // level-ups
    while (S.level < D.XP_PER_LEVEL.length - 1 && S.xp >= D.XP_PER_LEVEL[S.level]) {
      S.xp -= D.XP_PER_LEVEL[S.level];
      S.level++;
      S.levelFlash = 1.2;
      Audio.sfx('levelup');
      onLevelUp();
    }
  }

  function pickUpgrade() {
    // Weighted pick from the data-driven pool (the "pick upgrades from a
    // weight table" part of the autoplay policy). Generic: each entry declares
    // its own effect; the engine just applies whatever is declared.
    const pool = D.UPGRADE_POOL;
    let total = 0;
    for (const u of pool) total += u.weight;
    let r = Math.random() * total;
    let chosen = pool[pool.length - 1];
    for (const u of pool) {
      if (r < u.weight) { chosen = u; break; }
      r -= u.weight;
    }
    if (chosen.heal) {
      player.hp = Math.min(player.maxhp, player.hp + chosen.heal);
      S.effects.push({ kind: 'heal', t: 0, life: 0.5, x: player.x, y: player.y });
    }
    if (chosen.weapon) {
      const w = S.weapons[chosen.weapon];
      const def = D.WEAPONS[chosen.weapon];
      if (w && def && w.level < (def.maxLevel || 8)) w.level++;
    }
    if (chosen.stat) S.stats[chosen.stat] *= (chosen.amount || 1);
    return chosen;
  }

  function onLevelUp() {
    // Level up: a small heal (sustain) + one weighted upgrade from the pool.
    // Round 1 wires the pick; the on-screen 3-choice menu lands in a later
    // round, but the effect (stats applied) is identical and data-driven.
    player.hp = Math.min(player.maxhp, player.hp + 25);
    const chosen = pickUpgrade();
    S.lastUpgrade = chosen; // surfaced on the HUD so the pick is visible
    S.effects.push({ kind: 'ring', t: 0, life: 0.6, x: player.x, y: player.y, r: 10, maxr: 90, color: 'rgba(255,60,60,0.9)' });
  }

  // ---------------------------------------------------------------- autoplay
  // Scripted policy (not learned): kite away from the nearest cluster by
  // ORBITING it (radial-away + tangential) rather than straight-fleeing to a
  // wall, steer clear of world edges, and only close in ("farm") when the
  // crowd is thin and the HP bar is healthy. (Ranged-enemy prioritisation and
  // the upgrade weight table join it in the rounds that add those systems.)
  let autoTurn = 1; // 1 = kite, -1 = farm, 0 = hold
  let autoTimer = 0;

  function autoplayDir() {
    if (S.enemies.length === 0) return null;
    // centroid of the 6 nearest enemies
    const sorted = S.enemies.slice().sort((a, b) =>
      dist2(a.x, a.y, player.x, player.y) - dist2(b.x, b.y, player.x, player.y));
    const n = Math.min(6, sorted.length);
    let cx = 0, cy = 0, nearest = Infinity;
    for (let i = 0; i < n; i++) {
      cx += sorted[i].x; cy += sorted[i].y;
      const d = Math.sqrt(dist2(sorted[i].x, sorted[i].y, player.x, player.y));
      if (d < nearest) nearest = d;
    }
    cx /= n; cy /= n;
    const dx = player.x - cx, dy = player.y - cy;
    const d = Math.hypot(dx, dy) || 1;
    const hpFrac = player.hp / player.maxhp;

    // decide: kite (default), farm (close in when thin + healthy), hold
    let mode;
    if (d < 240 && n >= 3) mode = 1;                    // too close, crowd: kite
    else if (hpFrac < 0.55 && n >= 2) mode = 1;         // hurt: always kite
    else if (n === 1 && d < 360 && hpFrac > 0.4) mode = -1;  // lone + safe: farm
    else if (n === 2 && d < 300 && hpFrac > 0.65) mode = -1;
    else if (d > 380 && n >= 2) mode = -1;              // far from a crowd: close in
    else mode = 0;                                       // hold position a beat

    autoTimer -= STEP;
    if (autoTimer <= 0 || mode !== autoTurn) {
      autoTurn = mode;
      autoTimer = 0.5 + Math.random() * 0.8;
    }

    if (autoTurn === 0) return null;

    // radial: away from the cluster when kiting, toward when farming
    const sign = autoTurn === 1 ? 1 : -1;
    let rx = (dx / d) * sign, ry = (dy / d) * sign;
    // tangential: orbit the cluster (stable direction per half-plane)
    const ang = Math.atan2(dy, dx);
    const perp = (ang > 0 && ang < Math.PI) ? 1 : -1;
    const tx = Math.cos(ang + (Math.PI / 2) * perp);
    const ty = Math.sin(ang + (Math.PI / 2) * perp);

    const kRad = autoTurn === 1 ? 1.0 : 0.7;
    const kTan = autoTurn === 1 ? 0.5 : 0.3;
    let vx = rx * kRad + tx * kTan;
    let vy = ry * kRad + ty * kTan;
    // steer off world edges (stronger when kiting)
    const M = 150;
    if (autoTurn === 1) {
      if (player.x < M) vx += 1.0;
      if (player.x > WORLD_W - M) vx -= 1.0;
      if (player.y < M) vy += 1.0;
      if (player.y > WORLD_H - M) vy -= 1.0;
    }
    const vlen = Math.hypot(vx, vy) || 1;
    return { x: vx / vlen, y: vy / vlen };
  }

  // ------------------------------------------------------------------ effects
  function updateEffects(dt) {
    for (let i = S.effects.length - 1; i >= 0; i--) {
      const f = S.effects[i];
      f.t += dt;
      if (f.t >= f.life) S.effects.splice(i, 1);
    }
  }

  // ------------------------------------------------------------------- loop
  let last = performance.now();
  let acc = 0;

  function update(dt) {
    S.shake = Math.max(0, S.shake - dt * 30);
    S.levelFlash = Math.max(0, S.levelFlash - dt);

    if (S.mode === 'title') {
      if (autoplayWanted) {
        // start the AudioContext as soon as the browser allows (no gesture
        // under ?autoplay=1; retried on every input event regardless)
        if (!Audio.started) Audio.start();
        autoplayTimer += dt;
        if (autoplayTimer >= AUTOSTART_DELAY) startRun(true);
      } else if (pendingAction) {
        pendingAction = false;
        startRun(false);
      }
      return;
    }
    if (S.mode === 'ended') {
      if (S.ended === 'death') {
        player.deadTimer += dt;
      }
      return;
    }

    // running
    S.elapsed += dt;
    player.iframes = Math.max(0, player.iframes - dt);

    const dir = inputDir();
    const pspd = PLAYER_SPEED * (S.stats ? S.stats.speedMult : 1);
    if (dir) {
      player.x += dir.x * pspd * dt;
      player.y += dir.y * pspd * dt;
      player.x = clamp(player.x, PLAYER_R, WORLD_W - PLAYER_R);
      player.y = clamp(player.y, PLAYER_R, WORLD_H - PLAYER_R);
      const sp = Math.hypot(dir.x, dir.y);
      if (sp > 0.1) player.facing = Math.atan2(dir.y, dir.x);
    }

    updateWave(dt);
    updateEnemies(dt);
    updateWeapons(dt, S.enemies);
    updatePickups(dt);
    updateEffects(dt);
  }

  function tick(now) {
    let frame = (now - last) / 1000;
    if (frame > 0.25) frame = 0.25; // tab-switch clamp
    last = now;
    acc += frame;
    while (acc >= STEP) {
      update(STEP);
      acc -= STEP;
    }
    render();
    publishState();
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // ---------------------------------------------------------------- camera
  let camX = 0, camY = 0;
  function updateCamera() {
    camX = clamp(player.x - VIEW_W / 2, 0, Math.max(0, WORLD_W - VIEW_W));
    camY = clamp(player.y - viewH / 2, 0, Math.max(0, WORLD_H - viewH));
    if (WORLD_W <= VIEW_W) camX = (WORLD_W - VIEW_W) / 2;
    if (WORLD_H <= viewH) camY = (WORLD_H - viewH) / 2;
  }

  // ------------------------------------------------------------------ render
  function render() {
    const w = window.innerWidth, h = window.innerHeight;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);

    if (S.mode === 'title') {
      renderTitle(w, h);
      ctx.restore();
      return;
    }

    updateCamera();
    // shake
    const sh = S.shake;
    const sx = sh ? rand(-sh, sh) * 0.4 : 0;
    const sy = sh ? rand(-sh, sh) * 0.4 : 0;
    ctx.save();
    // world -> screen: scale viewScale, translate by -cam
    ctx.translate(w / 2, h / 2);
    ctx.scale(viewScale, viewScale);
    ctx.translate(-camX - VIEW_W / 2 + sx, -camY - viewH / 2 + sy);

    drawWorld();
    drawPickups();
    drawEffects();
    drawEnemies();
    drawPlayer();
    drawJoystick();
    ctx.restore();
    // HUD
    drawHUD(w, h);
    if (S.mode === 'ended') drawEnded(w, h);
    ctx.restore();
  }

  // ---- title screen ------------------------------------------------------
  function drawArrow3(g, cx, cy, size, color) {
    // three arrows pointing down-left
    g.save();
    g.translate(cx, cy);
    g.rotate(Math.PI * 0.75); // point down-left
    for (let i = -1; i <= 1; i++) {
      const off = i * size * 0.62;
      g.save();
      g.translate(off, 0);
      g.fillStyle = color;
      // shaft
      const w = size * 0.28;
      g.fillRect(-w / 2, -size * 0.5, w, size * 1.15);
      // head
      g.beginPath();
      g.moveTo(0, size * 0.85);
      g.lineTo(-w * 1.1, size * 0.45);
      g.lineTo(w * 1.1, size * 0.45);
      g.closePath();
      g.fill();
      g.restore();
    }
    g.restore();
  }

  function drawFlag(g, x, y, w, h, poleColor, clothColor, angle) {
    g.save();
    g.translate(x, y);
    g.rotate(angle || 0);
    // pole
    g.strokeStyle = poleColor;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, h);
    g.stroke();
    // wavy cloth
    g.fillStyle = clothColor;
    g.beginPath();
    g.moveTo(0, 0);
    const waves = 3;
    const ww = w / waves;
    for (let i = 0; i < waves; i++) {
      const x0 = i * ww;
      g.quadraticCurveTo(x0 + ww * 0.5, 6, x0 + ww, 0);
    }
    for (let i = 0; i < waves; i++) {
      const x0 = (waves - 1 - i) * ww;
      g.lineTo(x0 + ww, h * 0.72);
      g.quadraticCurveTo(x0 + ww * 0.5, h * 0.72 - 6, x0, h * 0.72);
    }
    g.closePath();
    g.fill();
    g.restore();
  }

  function renderTitle(w, h) {
    const t = performance.now() / 1000;
    const cx = w / 2, cy = h / 2;

    // background: black-bloc dark with subtle red vignette
    ctx.fillStyle = '#0a0a0c';
    ctx.fillRect(0, 0, w, h);
    const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * 0.7);
    grad.addColorStop(0, 'rgba(120,10,20,0.25)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // ---- the sticker -------------------------------------------------
    const sw = Math.min(w * 0.72, 320);
    const sh = sw * 1.1;
    const sx = cx - sw / 2, sy = cy - sh / 2 - 10;
    ctx.save();
    // sticker backing (slightly rotated for that die-cut look)
    ctx.translate(cx, cy - 10);
    ctx.rotate(-0.04);
    ctx.translate(-cx, -(cy - 10));
    // black rounded sticker with red border
    ctx.fillStyle = '#0d0d10';
    ctx.strokeStyle = '#d21f2e';
    ctx.lineWidth = 6;
    roundRect(sx, sy, sw, sh, 18);
    ctx.fill();
    ctx.stroke();

    // three down-left arrows (top of sticker)
    drawArrow3(ctx, cx, sy + sh * 0.26, sw * 0.13, '#ffffff');
    // two flags: black & red (bottom)
    drawFlag(ctx, cx - sw * 0.22, sy + sh * 0.42, sw * 0.30, sh * 0.34, '#e8e8e8', '#111116', -0.06);
    drawFlag(ctx, cx + sw * 0.10, sy + sh * 0.44, sw * 0.30, sh * 0.32, '#e8e8e8', '#d21f2e', 0.08);
    // title text
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 ' + Math.round(sw * 0.115) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ANTIFA', cx, sy + sh * 0.66);
    ctx.fillStyle = '#d21f2e';
    ctx.font = '900 ' + Math.round(sw * 0.095) + 'px system-ui, sans-serif';
    ctx.fillText('SURVIVORS', cx, sy + sh * 0.80);
    ctx.restore();

    // start prompt (pulsing)
    const a = 0.55 + 0.45 * Math.sin(t * 4);
    ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(autoplayWanted ? 'STARTING…' : 'TAP / ENTER / SPACE  TO START', cx, cy + sh / 2 + 34);
    if (autoplayWanted) {
      // progress toward auto-start
      const p = clamp(autoplayTimer / AUTOSTART_DELAY, 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(cx - 60, cy + sh / 2 + 52, 120, 5);
      ctx.fillStyle = '#d21f2e';
      ctx.fillRect(cx - 60, cy + sh / 2 + 52, 120 * p, 5);
    }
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

  // ---- world -------------------------------------------------------------
  function drawWorld() {
    // asphalt
    ctx.fillStyle = '#14151a';
    ctx.fillRect(camX - 4, camY - 4, VIEW_W + 8, viewH + 8);
    // grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    const g = 40;
    const x0 = Math.floor(camX / g) * g;
    const y0 = Math.floor(camY / g) * g;
    ctx.beginPath();
    for (let x = x0; x < camX + VIEW_W + g; x += g) {
      ctx.moveTo(x, camY); ctx.lineTo(x, camY + viewH);
    }
    for (let y = y0; y < camY + viewH + g; y += g) {
      ctx.moveTo(camX, y); ctx.lineTo(camX + VIEW_W, y);
    }
    ctx.stroke();
    // world bounds
    ctx.strokeStyle = 'rgba(210,31,46,0.5)';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, WORLD_W, WORLD_H);
  }

  function drawPickups() {
    for (const p of S.pickups) {
      const blink = p.life < 3 && Math.sin(p.t * 12) > 0 ? 0.3 : 1;
      ctx.fillStyle = 'rgba(90,220,255,' + blink + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawEffects() {
    for (const f of S.effects) {
      const k = f.t / f.life;
      if (f.kind === 'arc') {
        ctx.save();
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.range * (0.6 + 0.4 * k), f.ang - f.arc, f.ang + f.arc);
        ctx.stroke();
        ctx.restore();
      } else if (f.kind === 'puff') {
        ctx.save();
        ctx.globalAlpha = 0.5 * (1 - k);
        ctx.fillStyle = '#ccc';
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * (1 + k * 2), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (f.kind === 'ring') {
        ctx.save();
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r + (f.maxr - f.r) * k, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (f.kind === 'heal') {
        ctx.save();
        ctx.globalAlpha = 0.85 * (1 - k);
        ctx.strokeStyle = '#7CFC00';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(f.x, f.y - 12 - k * 16, 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // ---- enemies -----------------------------------------------------------
  function drawEnemies() {
    for (const e of S.enemies) {
      const t = D.ENEMIES[e.key];
      const flash = e.flash > 0;
      // body: bomber jacket (baseline mob look)
      ctx.fillStyle = flash ? '#ffffff' : (t.color || '#888');
      ctx.strokeStyle = flash ? '#fff' : (t.accent || '#111');
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // collar / jacket detail (a small dark band = bomber collar)
      ctx.fillStyle = flash ? '#fff' : (t.accent || '#111');
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      // hp bar if damaged
      if (e.hp < e.maxhp) {
        const bw = e.r * 2;
        const bx = e.x - bw / 2, by = e.y - e.r - 10;
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(bx, by, bw, 4);
        ctx.fillStyle = '#ff3b3b';
        ctx.fillRect(bx, by, bw * (e.hp / e.maxhp), 4);
      }
    }
  }

  // ---- player ------------------------------------------------------------
  function drawPlayer() {
    if (!S.alive && S.ended === 'death') return;
    const p = player;
    const blink = p.iframes > 0 && Math.sin(performance.now() / 30) > 0;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.facing + Math.PI / 2); // draw facing "up"

    if (blink) ctx.globalAlpha = 0.5;

    // hoodie body
    ctx.fillStyle = '#1b1b20';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // scarf (red) around the neck
    ctx.fillStyle = '#d21f2e';
    ctx.beginPath();
    ctx.arc(0, -3, PLAYER_R * 0.62, 0, Math.PI * 2);
    ctx.fill();
    // mask (face) — a light mask over the lower face
    ctx.fillStyle = '#e8e8e8';
    ctx.beginPath();
    ctx.arc(0, -6, PLAYER_R * 0.42, 0, Math.PI * 2);
    ctx.fill();
    // mask band
    ctx.fillStyle = '#2a2a30';
    ctx.fillRect(-PLAYER_R * 0.42, -4, PLAYER_R * 0.84, 4);
    // eyes (two dots on the mask)
    ctx.fillStyle = '#101014';
    ctx.beginPath();
    ctx.arc(-4, -7, 1.6, 0, Math.PI * 2);
    ctx.arc(4, -7, 1.6, 0, Math.PI * 2);
    ctx.fill();

    // weapon: baseball bat, swung in the facing direction
    const w = S.weapons['baseball-bat'];
    if (w) {
      const def = D.WEAPONS['baseball-bat'];
      const cd = weaponStats('baseball-bat').cooldown;
      const swingK = clamp(1 - w.cooldown / cd, 0, 1); // 0 just reset -> 1 fired
      const swingAng = Math.sin(swingK * Math.PI) * 0.9; // -90deg..+90deg relative
      ctx.save();
      ctx.rotate(swingAng);
      ctx.strokeStyle = '#7a5230';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      const blen = 46 + (w.level - 1) * 3;
      ctx.beginPath();
      ctx.moveTo(0, -PLAYER_R * 0.4);
      ctx.lineTo(0, -PLAYER_R - blen);
      ctx.stroke();
      // bat barrel (thicker tip)
      ctx.strokeStyle = '#8f6239';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(0, -PLAYER_R - blen * 0.45);
      ctx.lineTo(0, -PLAYER_R - blen);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  // ---- joystick overlay (touch) ----------------------------------------
  function drawJoystick() {
    if (joy.id < 0 || !touchActive) return;
    // convert css px -> logical world coords (in the current world transform)
    // base is where the user started touching (css), tip is current (css)
    const r = canvas.getBoundingClientRect();
    const bx = (joy.baseX - r.left) / viewScale;
    const by = (joy.baseY - r.top) / viewScale;
    const tx = (joy.x - r.left) / viewScale;
    const ty = (joy.y - r.top) / viewScale;
    // draw in screen space would be cleaner, but we're in world space here;
    // approximate by drawing a ring at the touch origin relative to camera.
    // Since world transform maps world->screen via cam, place it at the
    // logical point that corresponds to baseX/baseY.
    const wx = camX + VIEW_W / 2 + bx;
    const wy = camY + viewH / 2 + by;
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(wx, wy, 40, 0, Math.PI * 2);
    ctx.stroke();
    const dx = tx - bx, dy = ty - by;
    const d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, d / 46) * 40;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.arc(wx + (dx / d) * k, wy + (dy / d) * k, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ---- HUD ---------------------------------------------------------------
  function drawHUD(w, h) {
    // player HP bar (top)
    const bw = Math.min(w * 0.6, 260);
    const bx = 14, by = 14 + (window.top !== window ? 0 : 0);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(bx - 3, by - 3, bw + 6, 22);
    ctx.fillStyle = '#3a0d12';
    ctx.fillRect(bx, by, bw, 16);
    ctx.fillStyle = '#ff3b3b';
    ctx.fillRect(bx, by, bw * clamp(player.hp / player.maxhp, 0, 1), 16);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bw, 16);
    // hp text
    ctx.fillStyle = '#fff';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(Math.ceil(player.hp) + ' / ' + player.maxhp, bx + 6, by + 8);

    // kill counter
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fff';
    ctx.fillText('KILLS ' + S.kills, w - 14, by + 8);

    // level / xp bar
    const lx = 14, ly = by + 26, lw = Math.min(w * 0.6, 260);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(lx, ly, lw, 8);
    const prev = D.XP_PER_LEVEL[Math.max(0, S.level - 1)];
    const next = D.XP_PER_LEVEL[S.level];
    const frac = next > prev ? clamp((S.xp - prev) / (next - prev), 0, 1) : 0;
    ctx.fillStyle = '#59d8ff';
    ctx.fillRect(lx, ly, lw * frac, 8);
    ctx.fillStyle = '#fff';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LV ' + S.level, lx, ly + 14);

    // wave
    ctx.textAlign = 'center';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('WAVE ' + S.wave.index + '   ' + Math.floor(S.elapsed) + 's', w / 2, by + 8);
    if (S.levelFlash > 0) {
      ctx.fillStyle = 'rgba(255,220,120,' + clamp(S.levelFlash, 0, 1) + ')';
      ctx.font = '900 22px system-ui, sans-serif';
      ctx.fillText('LEVEL UP!', w / 2, h * 0.3);
    }
    // autoplay tag
    if (S.autoplay) {
      ctx.fillStyle = 'rgba(255,90,90,0.8)';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('AUTOPLAY', w - 14, ly + 14);
    }
  }

  // ---- ended screen -------------------------------------------------------
  function drawEnded(w, h) {
    const a = S.ended === 'death' ? clamp(player.deadTimer / 0.6, 0, 1) : 0.8;
    ctx.fillStyle = 'rgba(0,0,0,' + (a * 0.7) + ')';
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = S.ended === 'victory' ? '#5f5' : '#ff3b3b';
    ctx.font = '900 ' + Math.round(w * 0.09) + 'px system-ui, sans-serif';
    ctx.fillText(S.ended === 'victory' ? 'VICTORY' : 'YOU DIED', cx, cy - 30);
    ctx.fillStyle = '#fff';
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillText('Kills ' + S.kills + '   Level ' + S.level + '   ' + Math.floor(S.elapsed) + 's', cx, cy + 6);
    const p = 0.5 + 0.5 * Math.sin(performance.now() / 300);
    ctx.fillStyle = 'rgba(255,255,255,' + p + ')';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText('TAP / ENTER / SPACE  TO RESTART', cx, cy + 40);
  }

  // ------------------------------------------------------------------- debug
  function nearestEnemyInfo() {
    let best = null, bd = Infinity;
    for (const e of S.enemies) {
      const d2 = dist2(e.x, e.y, player.x, player.y);
      if (d2 < bd) { bd = d2; best = e; }
    }
    return best;
  }

  // ---------------------------------------------------------------- state
  function publishState() {
    window.__state = {
      mode: S.mode,
      alive: S.alive,
      kills: S.kills,
      level: S.level,
      elapsed: S.elapsed,
      weapons: Object.keys(S.weapons),
      enemies: S.enemies.length,
      player: { x: player.x, y: player.y },
      autoplay: S.autoplay,
      audio: {
        playing: !!(Audio.musicOn && !Audio.isMuted()),
        muted: !!Audio.isMuted(),
      },
      // round 1: no passives/evolutions yet (empty arrays are honest)
      passives: [],
      evolutions: [],
      stage: S.stage,
      wave: S.wave ? S.wave.index : 1,   // current wave (1-based), advances with rising density
      ended: S.ended,
    };
  }
})();
