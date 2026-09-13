/* ==========================================================================
 * engine.js  —  the generic, data-driven game core
 * --------------------------------------------------------------------------
 * The engine knows only *families* (code paths). All per-instance numbers
 * come from GAME_CONFIG (config.js). Adding a weapon/enemy/passive is a data
 * change, not a code change — later rounds are purely additive.
 *
 * Round 1 ships: fixed-timestep 60fps loop, dual input (keys + touch
 * joystick), the masked protagonist, ONE weapon (baseball_bat, 'whip' family),
 * ONE enemy (skinhead, chasing, charging), collision / damage / death,
 * player HP bar + kill counter, canvas title screen, ?autoplay=1 policy, and
 * the window.__state contract.
 * ========================================================================== */

(function () {
  'use strict';

  const C = window.GAME_CONFIG;
  if (!C) { console.error('GAME_CONFIG missing'); return; }

  /* ---------------------------- canvas / view --------------------------- */
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let DPR = 1, W = 360, H = 640;

  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    W = Math.max(320, rect.width | 0);
    H = Math.max(420, rect.height | 0);
    canvas.width = W * DPR;
    canvas.height = H * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));

  /* --------------------------- tiny helpers --------------------------- */
  const TAU = Math.PI * 2;
  const rand  = (a, b) => a + Math.random() * (b - a);
  const randi = (a, b) => Math.floor(rand(a, b + 1));
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; }

  /* ------------------------------ state ------------------------------- */
  let mode = 'title';                 // 'title' | 'running' | 'ended'
  let ended = false;                  // false | 'victory' | 'death'
  let autoplay = false;
  let titleTimer = 0;                 // time since title shown (drives autoplay auto-start)

  let player, playerStats, playerDamageMul, playerSpeedMul;
  let weapons = [];
  let passiveCounts = {};
  let enemies = [], gems = [], fx = [];
  let xp = 0, level = 1, nextXp = C.XP_BASE, kills = 0;
  let elapsed = 0, stage = 0, stageTime = 0;
  let spawnAcc = 0;
  let offer = null;                  // active level-up choice overlay
  let toast = { text: '', t: 0 };
  let audio = { playing: false, muted: false }; // round 2 plays the soundtrack

  /* ------------------------------ autoplay --------------------------- */
  function readAutoplay() {
    let q = '';
    try { q = new URLSearchParams(location.search).get('autoplay'); } catch (e) {}
    C.AUTOPLAY.enabled = (q === '1' || q === 'true');
  }
  readAutoplay();

  /* Scripted movement policy (not anything learned).
   *  - build a threat vector toward the weighted enemy cluster, where
   *    RANGED enemies and CHARGING enemies weigh far more (spec: "prioritise
   *    ranged enemies");
   *  - kite in the OPPOSITE direction (away from the cluster);
   *  - add wall-avoidance + centering so the player is never cornered;
   *  - if nothing is near, drift toward centre.
   * Returns a unit (x,y) move direction.
   */
  function autoplayMove() {
    const A = C.AUTOPLAY;
    let tx = 0, ty = 0, any = false;
    const psR = 46;                       // personal-space radius (maintain spacing)
    for (const e of enemies) {
      const dx = e.x - player.x, dy = e.y - player.y;
      const d = Math.hypot(dx, dy) || 1;
      let w = 1 / (1 + d * 0.02);          // closer = stronger pull
      if (e.cfg.type === 'ranged') w *= A.evadeRangedBias;
      if (e.charge > 0) w *= 2.5;          // a charging brawler is very dangerous
      if (d < psR) w *= 3;                 // personal-space: strong push when crowded
      if (d > A.clusterRadius) continue;   // (far enemies still count for spacing above)
      tx += (dx / d) * w;
      ty += (dy / d) * w;
      any = true;
    }
    // kite away from the threat centroid
    let x, y;
    if (any) {
      const tl = Math.hypot(tx, ty) || 1;
      x = -tx / tl; y = -ty / tl;
    } else {
      x = 0; y = 0;
    }
    // wall avoidance (strong) + CONSTANT centering so the player orbits the
    // middle of the screen instead of being shoved into a corner.
    const m = 46;
    let wx = 0, wy = 0;
    if (player.x < m) wx += 1; else if (player.x > W - m) wx -= 1;
    if (player.y < m) wy += 1; else if (player.y > H - m) wy -= 1;
    const ccx = W / 2 - player.x, ccy = H / 2 - player.y;
    const cl = Math.hypot(ccx, ccy) || 1;
    const cxu = ccx / cl, cyu = ccy / cl;
    // blend: kite (0.8) + center (0.6, always on) + wall (1.0)
    let fx = x * 0.8 + cxu * 0.6 + wx * 1.0;
    let fy = y * 0.8 + cyu * 0.6 + wy * 1.0;
    const l = Math.hypot(fx, fy);
    if (l < 0.01) { x = 1; y = 0; } else { x = fx / l; y = fy / l; }
    return { x, y };
  }

  /* ------------------------------ input ------------------------------- */
  const keys = {};
  let joy = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 };

  const KEYMAP = {
    KeyW: [0, -1], ArrowUp: [0, -1],
    KeyS: [0, 1],  ArrowDown: [0, 1],
    KeyA: [-1, 0], ArrowLeft: [-1, 0],
    KeyD: [1, 0],  ArrowRight: [1, 0]
  };

  function onKeyStart(code) {
    if (mode === 'title' && (code === 'Enter' || code === 'Space')) { startRun(false); return; }
    if (mode === 'ended' && (code === 'Enter' || code === 'Space')) { backToTitle(); return; }
    if (mode === 'running' && offer && (code === 'Digit1' || code === 'Digit2' || code === 'Digit3')) {
      pickOffer(code === 'Digit1' ? 0 : code === 'Digit2' ? 1 : 2);
    }
  }

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const c = e.code;
    if (KEYMAP[c] || c === 'Enter' || c === 'Space' || c === 'Digit1' || c === 'Digit2' || c === 'Digit3') e.preventDefault();
    if (c === 'KeyM') { audio.muted = !audio.muted; return; }
    onKeyStart(c);
    keys[c] = true;
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function pointerPos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (mode === 'title') { startRun(false); return; }
    if (mode === 'ended') { return; } // stays ended until a key restart (tap = ignored)
    const p = pointerPos(e);
    // tap an offer card?
    if (offer) { const i = hitOfferCard(p); if (i >= 0) { pickOffer(i); return; } }
    if (e.pointerType === 'touch') {
      joy.active = true; joy.id = e.pointerId; joy.ox = p.x; joy.oy = p.y; joy.dx = 0; joy.dy = 0;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (joy.active && e.pointerId === joy.id) {
      const p = pointerPos(e);
      let dx = p.x - joy.ox, dy = p.y - joy.oy;
      const d = Math.hypot(dx, dy), cap = 52;
      if (d > cap) { dx = dx / d * cap; dy = dy / d * cap; }
      joy.dx = dx; joy.dy = dy;
    }
  });
  function endJoy(e) { if (joy.active && e.pointerId === joy.id) { joy.active = false; joy.id = null; joy.dx = 0; joy.dy = 0; } }
  canvas.addEventListener('pointerup', endJoy);
  canvas.addEventListener('pointercancel', endJoy);
  canvas.addEventListener('pointerleave', endJoy);

  function hitOfferCard(p) {
    if (!offer || offer.choices.length < 1) return -1;
    const cards = offerCardRects();
    for (let i = 0; i < cards.length; i++) { const r = cards[i]; if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return i; }
    return -1;
  }

  /* ------------------------- run lifecycle --------------------------- */
  function backToTitle() {
    mode = 'title'; ended = false; titleTimer = 0;
    C.AUTOPLAY.enabled = C.AUTOPLAY.enabled; // keep flag
  }

  function startRun(isAutoplay) {
    autoplay = !!isAutoplay;
    C.AUTOPLAY.enabled = autoplay;
    mode = 'running'; ended = false;
    resetGame();
    resize();
  }

  function resetGame() {
    player = {
      x: W / 2, y: H / 2, vx: 0, vy: 0,
      hp: C.PLAYER.hp, maxHp: C.PLAYER.hp,
      radius: C.PLAYER.radius,
      facing: { x: 1, y: 0 },
      invuln: 0,
      speedBase: C.PLAYER.speed,
      invulnBase: C.PLAYER.invulnTime
    };
    playerDamageMul = 1;
    playerSpeedMul = 1;
    weapons = [makeWeapon('baseball_bat', 1)];  // starting weapon
    passiveCounts = {};
    recomputePlayerStats();
    enemies = []; gems = []; fx = [];
    xp = 0; level = 1; nextXp = C.XP_BASE; kills = 0;
    elapsed = 0; stage = 0; stageTime = 0; spawnAcc = 0;
    offer = null; toast = { text: '', t: 0 };
  }

  function makeWeapon(key, lvl) {
    return { key, level: lvl, cfg: C.WEAPONS[key], timer: 0 };
  }

  function recomputePlayerStats() {
    const s = { damage: 1, speed: 1, cooldown: 1, area: 1, amount: 1, armour: 0, acquire: 0 };
    for (const pk in passiveCounts) {
      const n = passiveCounts[pk] || 0; if (!n) continue;
      const pc = C.PASSIVES[pk];
      const frac = pc.value + (pc.perStack || 0) * (n - 1);
      if (pc.stat === 'damage') s.damage += frac;
      else if (pc.stat === 'speed') s.speed += frac;
      else if (pc.stat === 'cooldown') s.cooldown -= frac;
      else if (pc.stat === 'area') s.area += frac;
      else if (pc.stat === 'amount') s.amount += frac;
      else if (pc.stat === 'armour') s.armour += frac;
      else if (pc.stat === 'acquire') s.acquire += frac;
    }
    s.cooldown = Math.max(0.5, s.cooldown);
    s.damage *= playerDamageMul;
    s.speed *= playerSpeedMul;
    playerStats = s;
  }

  /* --------------------------- level-up offer ------------------------- */
  function nextXpFor(l) { return Math.floor(C.XP_BASE * Math.pow(C.XP_GROWTH, l - 1)); }

  function addXp(v, x, y) {
    if (x == null) { gems.push({ x: player.x + rand(-14, 14), y: player.y + rand(-14, 14), v, t: 0 }); return; }
    gems.push({ x, y, v, t: 0 });
  }

  function collectGems() {
    for (let i = gems.length - 1; i >= 0; i--) {
      const g = gems[i];
      g.t += 1 / 60;
      if (g.t > 14) { gems.splice(i, 1); continue; }
      if (dist2(g.x, g.y, player.x, player.y) < (player.radius + 12) * (player.radius + 12)) {
        xp += g.v;
        gems.splice(i, 1);
        while (xp >= nextXp) {
          xp -= nextXp;
          level++;
          nextXp = nextXpFor(level);
          onLevelUp();
        }
      }
    }
  }

  function onLevelUp() {
    offer = { t: 0, choices: buildOffer(3) };
    toast = { text: 'LEVEL ' + level, t: 1.6 };
  }

  function buildOffer(n) {
    const pool = [];
    const bat = weapons.find(w => w.key === 'baseball_bat');
    if (bat && bat.level < C.MAX_WEAPON_LEVEL)
      pool.push({ id: 'bat', label: 'Baseball bat  Lv ' + (bat.level + 1), type: 'weaponLevel', key: 'baseball_bat',
        weight: 4, apply() { bat.level++; recomputePlayerStats(); } });
    pool.push({ id: 'dmg', label: '+15% Damage',  type: 'dmg',  weight: 3, apply() { playerDamageMul *= 1.15; recomputePlayerStats(); } });
    pool.push({ id: 'spd', label: '+10% Speed',   type: 'spd',  weight: 2, apply() { playerSpeedMul *= 1.10; recomputePlayerStats(); } });
    pool.push({ id: 'heal', label: 'Heal 50 HP',   type: 'heal', weight: player.hp / player.maxHp < 0.5 ? 3 : 1,
      apply() { player.hp = Math.min(player.maxHp, player.hp + 50); } });
    shuffle(pool);
    return pool.slice(0, n);
  }

  function offerCardRects() {
    const n = offer.choices.length;
    const gap = 12, pad = 14;
    const cw = (W - pad * 2 - gap * (n - 1)) / n;
    const ch = 64;
    const y = H - ch - 18;
    const out = [];
    for (let i = 0; i < n; i++) out.push({ x: pad + i * (cw + gap), y, w: cw, h: ch });
    return out;
  }

  function pickOffer(i) {
    if (!offer) return;
    const c = offer.choices[i];
    if (c) c.apply();
    offer = null;
    toast = { text: c ? c.label : '', t: 1.2 };
  }

  function updateOffer(dt) {
    if (!offer) return;
    offer.t += dt;
    if (autoplay && C.AUTOPLAY.enabled && offer.t > 0.5) {
      // weighted pick (autoplay policy: pick from the weight table)
      let best = 0, bw = -1;
      offer.choices.forEach((c, idx) => { const w = c.weight * rand(0.8, 1.2); if (w > bw) { bw = w; best = idx; } });
      pickOffer(best);
    } else if (offer.t > 4) {
      pickOffer(0); // timeout: default to first
    }
  }

  /* ------------------------------ spawning --------------------------- */
  function spawnPerSec() {
    const base = C.SPAWN.basePerSec[Math.min(stage, C.SPAWN.basePerSec.length - 1)];
    return base + C.SPAWN.intraStageRamp * (stageTime / 10);
  }

  function spawnPoint() {
    const m = 40;
    const side = randi(0, 3);
    if (side === 0) return { x: rand(0, W), y: -m };
    if (side === 1) return { x: W + m, y: rand(0, H) };
    if (side === 2) return { x: rand(0, W), y: H + m };
    return { x: -m, y: rand(0, H) };
  }

  function spawnEnemy() {
    // Round 1: only the skinhead mob is active. Later rounds unlock the rest
    // by weight; the data path is already here.
    const key = 'skinhead';
    const e = C.ENEMIES[key];
    const p = spawnPoint();
    const hp = e.hp + Math.floor(stage * 6) + Math.floor(elapsed * 0.35); // scaling over time
    const en = {
      key, cfg: e, x: p.x, y: p.y, vx: 0, vy: 0,
      hp, maxHp: hp,
      size: e.size,
      charge: 0, chargeCd: e.charge ? e.charge.cd : 999, chargeDir: { x: 0, y: 0 },
      dead: false
    };
    enemies.push(en);
  }

  function updateSpawning(dt) {
    if (enemies.length >= C.SPAWN.maxAlive) return;
    spawnAcc += spawnPerSec() * dt;
    let guard = 0;
    while (spawnAcc >= 1 && enemies.length < C.SPAWN.maxAlive && guard++ < 8) {
      spawnAcc -= 1;
      spawnEnemy();
    }
  }

  /* ------------------------------ weapons --------------------------- */
  function weaponCooldown(w) {
    const c = w.cfg;
    const base = (c.cooldown != null ? c.cooldown : 1) + ((c.perLevel && c.perLevel.cooldown) ? c.perLevel.cooldown * (w.level - 1) : 0);
    return Math.max(0.1, base * playerStats.cooldown);
  }

  function updateWeapons(dt) {
    for (const w of weapons) {
      w.timer -= dt;
      if (w.timer <= 0) { fireWeapon(w); w.timer = weaponCooldown(w); }
    }
  }

  function fireWeapon(w) {
    switch (w.cfg.family) {
      case 'whip': fireWhip(w); break;
      // Later rounds: 'magicWand','santaWater','cross','kingBible','garlic',
      // 'lightningRing','familiar','proc','auraBuff','zone'
      default: break;
    }
  }

  /* 'whip' family — melee arc in the facing direction, knockback, short cd.
   * The swing auto-aims at the nearest in-reach enemy (genre standard for an
   * auto-firing melee weapon); if nothing is near it swings in the movement
   * direction. This keeps kiting and killing compatible for the autoplay. */
  function fireWhip(w) {
    const c = w.cfg;
    const lvl = w.level;
    const range = (c.range + (c.perLevel && c.perLevel.range ? c.perLevel.range * (lvl - 1) : 0)) * playerStats.area;
    const arc = (c.arcDeg * Math.PI / 180);
    const dmg = (c.damage + (c.perLevel && c.perLevel.damage ? c.perLevel.damage * (lvl - 1) : 0)) * playerStats.damage;
    const kb = c.knockback || 0;
    // find the nearest in-reach enemy to aim at
    let aimX = player.facing.x, aimY = player.facing.y;
    let bestD = range + 20;
    for (const e of enemies) {
      if (e.dead) continue;
      const dx = e.x - player.x, dy = e.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d < bestD) { bestD = d; aimX = dx / (d || 1); aimY = dy / (d || 1); }
    }
    const base = Math.atan2(aimY, aimX);
    for (const e of enemies) {
      if (e.dead) continue;
      const dx = e.x - player.x, dy = e.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d > range + e.size) continue;
      const a = Math.atan2(dy, dx);
      if (Math.abs(angDiff(a, base)) <= arc / 2 + (e.size / (d || 1))) {
        damageEnemy(e, dmg);
        const nx = dx / (d || 1), ny = dy / (d || 1);
        e.vx += nx * kb; e.vy += ny * kb;
      }
    }
    fx.push({ type: 'arc', x: player.x, y: player.y, base, arc, range, t: 0, life: 0.16 });
  }

  /* ------------------------------ damage ---------------------------- */
  function damageEnemy(e, dmg) {
    if (e.dead) return;
    e.hp -= dmg;
    if (e.hp <= 0) {
      e.dead = true;
      kills++;
      addXp(e.cfg.xp, e.x, e.y);
      fx.push({ type: 'puff', x: e.x, y: e.y, t: 0, life: 0.3, r: e.size });
    }
  }

  function hurtPlayer(e) {
    if (player.invuln > 0) return;
    const baseDmg = (e.cfg.charge && e.charge > 0) ? (e.cfg.charge.dmg || e.cfg.damage) : e.cfg.damage;
    const dmg = Math.max(1, baseDmg - Math.floor(playerStats.armour));
    player.hp -= dmg;
    player.invuln = player.invulnBase;
    // knock the player back a little
    const dx = player.x - e.x, dy = player.y - e.y, d = Math.hypot(dx, dy) || 1;
    player.x += dx / d * 10; player.y += dy / d * 10;
    fx.push({ type: 'hit', x: player.x, y: player.y, t: 0, life: 0.25 });
    if (player.hp <= 0) { player.hp = 0; die(); }
  }

  function die() {
    mode = 'ended'; ended = 'death';
    fx.push({ type: 'death', x: player.x, y: player.y, t: 0, life: 1.2 });
  }

  function victory() {
    mode = 'ended'; ended = 'victory';
  }

  /* ------------------------------- update --------------------------- */
  const STEP = 1 / 60;
  let last = performance.now(), acc = 0;

  function update(dt) {
    // global timers that tick regardless of mode
    if (toast.t > 0) toast.t -= dt;

    if (mode === 'title') {
      titleTimer += dt;
      // ?autoplay=1: auto-start a run shortly after the title appears
      if (C.AUTOPLAY.enabled && titleTimer > C.AUTOPLAY.enableAfterSec) {
        startRun(true);
      }
      return;
    }

    if (mode === 'ended') {
      // let the death flash finish, then freeze
      updateFx(dt);
      return;
    }

    // ---- running ----
    elapsed += dt;
    stageTime += dt;

    // stage progression (districts as stages)
    const st = C.STAGES[stage];
    if (st && stageTime >= st.duration) {
      if (stage < C.STAGES.length - 1) {
        stage++; stageTime = 0;
        toast = { text: 'DISTRICT ' + (stage + 1) + '  —  ' + C.STAGES[stage].name.toUpperCase(), t: 2.4 };
      } else {
        victory(); return;
      }
    }

    // player movement (keys OR joystick, chosen at runtime; autoplay overrides)
    let mx = 0, my = 0;
    for (const k in KEYMAP) if (keys[k]) { mx += KEYMAP[k][0]; my += KEYMAP[k][1]; }
    if (joy.active && (joy.dx || joy.dy)) {
      const jl = Math.hypot(joy.dx, joy.dy);
      if (jl > 6) { mx = joy.dx / 52; my = joy.dy / 52; }
    }
    if (autoplay && C.AUTOPLAY.enabled && offer === null) {
      // the scripted policy drives movement (not anything learned)
      const m = autoplayMove();
      mx = m.x; my = m.y;
    }
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    player.x += mx * C.PLAYER.speed * playerStats.speed * dt;
    player.y += my * C.PLAYER.speed * playerStats.speed * dt;
    player.x = clamp(player.x, player.radius, W - player.radius);
    player.y = clamp(player.y, player.radius, H - player.radius);
    if (ml > 0.05) { player.facing.x = mx; player.facing.y = my; }
    if (player.invuln > 0) player.invuln -= dt;

    updateSpawning(dt);
    updateEnemies(dt);
    updateWeapons(dt);
    collectGems();
    updateFx(dt);
    updateOffer(dt);

    // clean up dead enemies (keep the alive set for collision + the contract)
    if (enemies.some(e => e.dead)) enemies = enemies.filter(e => !e.dead);
  }

  function updateEnemies(dt) {
    for (const e of enemies) {
      if (e.dead) continue;
      const c = e.cfg;
      const dx = player.x - e.x, dy = player.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      let dirx = dx / d, diry = dy / d;

      // charge behaviour (skinhead "fast brawler that charges")
      let spMul = 1;
      if (c.charge) {
        if (e.charge > 0) { spMul = c.charge.speedMul; dirx = e.chargeDir.x; diry = e.chargeDir.y; e.charge -= dt; }
        else {
          e.chargeCd -= dt;
          if (e.chargeCd <= 0 && d < 320 && d > 40) {
            e.charge = c.charge.dur;
            e.chargeDir = { x: dx / d, y: dy / d };
            e.chargeCd = c.charge.cd;
          }
        }
      }

      const sp = c.speed * spMul;
      e.x += (dirx * sp + e.vx) * dt;
      e.y += (diry * sp + e.vy) * dt;
      // decay knockback
      e.vx *= Math.max(0, 1 - 6 * dt);
      e.vy *= Math.max(0, 1 - 6 * dt);

      // contact damage
      if (d < player.radius + e.size) hurtPlayer(e);
    }
  }

  function updateFx(dt) {
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.t += dt;
      if (f.t >= f.life) fx.splice(i, 1);
    }
  }

  /* ------------------------------ render ---------------------------- */
  function render() {
    ctx.clearRect(0, 0, W, H);
    if (mode === 'title') { renderTitle(); return; }
    renderWorld();
    renderPlayer();
    renderFx();
    renderHud();
    if (offer) renderOffer();
    if (mode === 'ended') renderEnded();
  }

  function stageTint() {
    const t = ['1a1420', '141a20', '1a2016'][stage] || '1a1420';
    return '#' + t;
  }

  function renderWorld() {
    ctx.fillStyle = stageTint();
    ctx.fillRect(0, 0, W, H);
    // faint grid so movement reads
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    const g = 46;
    for (let x = 0; x < W; x += g) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += g) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    // district border
    ctx.strokeStyle = 'rgba(220,40,40,0.25)';
    ctx.lineWidth = 3;
    ctx.strokeRect(3, 3, W - 6, H - 6);

    // gems
    for (const g2 of gems) {
      ctx.fillStyle = '#39d98a';
      ctx.beginPath(); ctx.arc(g2.x, g2.y, 3.2, 0, TAU); ctx.fill();
    }

    // enemies
    for (const e of enemies) renderEnemy(e);
  }

  function renderEnemy(e) {
    const c = e.cfg;
    const x = e.x, y = e.y, s = e.size;
    // boots
    ctx.fillStyle = '#111';
    ctx.fillRect(x - s * 0.5, y + s * 0.4, s * 0.34, s * 0.5);
    ctx.fillRect(x + s * 0.16, y + s * 0.4, s * 0.34, s * 0.5);
    // bomber jacket (party blue)
    ctx.fillStyle = c.color;
    roundRect(x - s * 0.62, y - s * 0.15, s * 1.24, s * 1.0, 4); ctx.fill();
    // head (skin) + short hair (dark cap)
    ctx.fillStyle = '#d8a878';
    ctx.beginPath(); ctx.arc(x, y - s * 0.5, s * 0.42, 0, TAU); ctx.fill();
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(x, y - s * 0.56, s * 0.42, Math.PI, TAU); ctx.fill();
    // charge telegraph
    if (e.charge > 0) { ctx.strokeStyle = 'rgba(255,60,60,0.8)'; ctx.lineWidth = 2; circle(x, y, s + 4); ctx.stroke(); }
    // HP bar (when damaged)
    if (e.hp < e.maxHp) {
      const w = s * 2, h = 3;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(x - w / 2, y - s * 0.5 - 8, w, h);
      ctx.fillStyle = '#e33';
      ctx.fillRect(x - w / 2, y - s * 0.5 - 8, w * clamp(e.hp / e.maxHp, 0, 1), h);
    }
  }

  function renderPlayer() {
    const p = player;
    const flash = p.invuln > 0 && Math.floor((p.invuln * 20) | 0) % 2 === 0;
    const x = p.x, y = p.y;
    // scarf
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(x - 9, y + 2, 18, 6);
    // hoodie body
    ctx.fillStyle = flash ? 'rgba(255,255,255,0.5)' : '#111';
    roundRect(x - 10, y - 6, 20, 18, 5); ctx.fill();
    // hood
    ctx.fillStyle = '#151515';
    ctx.beginPath(); ctx.arc(x, y - 2, 9, 0, TAU); ctx.fill();
    // mask (balaclava) with eye slits
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(x, y - 2, 7, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff';
    const ex = p.facing.x * 2, ey = p.facing.y * 2;
    ctx.fillRect(x - 4 + ex, y - 3 + ey, 3, 2);
    ctx.fillRect(x + 1 + ex, y - 3 + ey, 3, 2);
    // facing nub
    ctx.fillStyle = '#39d98a';
    ctx.beginPath(); ctx.arc(x + p.facing.x * 11, y + p.facing.y * 11, 2, 0, TAU); ctx.fill();
  }

  function renderFx() {
    for (const f of fx) {
      const k = f.t / f.life;
      if (f.type === 'arc') {
        ctx.save();
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = 'rgba(255,255,255,0.30)';
        ctx.beginPath();
        ctx.moveTo(f.x, f.y);
        ctx.arc(f.x, f.y, f.range, f.base - f.arc / 2, f.base + f.arc / 2);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.range, f.base - f.arc / 2, f.base + f.arc / 2);
        ctx.stroke();
        ctx.restore();
      } else if (f.type === 'puff') {
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = 'rgba(120,120,140,0.5)';
        circle(f.x, f.y, f.r * (0.6 + k)); ctx.fill();
        ctx.globalAlpha = 1;
      } else if (f.type === 'hit') {
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = '#f33'; ctx.lineWidth = 3;
        circle(f.x, f.y, 6 + k * 16); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.type === 'death') {
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = '#f00'; circle(f.x, f.y, 10 + k * 40); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  function renderHud() {
    // player HP bar (top-left)
    const bw = 150, bh = 12, bx = 12, by = 12;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
    ctx.fillStyle = '#333'; ctx.fillRect(bx, by, bw, bh);
    const hpk = clamp(player.hp / player.maxHp, 0, 1);
    ctx.fillStyle = hpk > 0.4 ? '#39d98a' : '#e33';
    ctx.fillRect(bx, by, bw * hpk, bh);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 9px system-ui'; ctx.textBaseline = 'middle';
    ctx.fillText(Math.ceil(player.hp) + ' / ' + player.maxHp, bx + 3, by + bh / 2 + 1);

    // kills (top-right)
    ctx.textAlign = 'right'; ctx.font = 'bold 15px system-ui';
    ctx.fillStyle = '#fff';
    ctx.fillText('KILLS  ' + kills, W - 12, 20);
    // level + xp (under kills)
    ctx.font = 'bold 11px system-ui'; ctx.fillStyle = '#9ad';
    ctx.fillText('LV ' + level, W - 12, 36);
    const xpw = 120;
    ctx.fillStyle = '#333'; ctx.fillRect(W - 12 - xpw, 42, xpw, 4);
    ctx.fillStyle = '#39d98a'; ctx.fillRect(W - 12 - xpw, 42, xpw * clamp(xp / nextXp, 0, 1), 4);
    ctx.textAlign = 'left';

    // stage (top-center)
    const st = C.STAGES[stage];
    ctx.textAlign = 'center'; ctx.font = 'bold 12px system-ui';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('DISTRICT ' + (stage + 1) + '/' + C.STAGES.length + '  ' + st.name, W / 2, 18);
    const rem = Math.max(0, st.duration - stageTime);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '10px system-ui';
    ctx.fillText(Math.ceil(rem) + 's', W / 2, 30);
    ctx.textAlign = 'left';

    // weapon pips
    ctx.font = '10px system-ui'; ctx.fillStyle = 'rgba(255,255,255,0.7)';
    let wx = 12, wy = H - 14;
    for (const w of weapons) {
      const label = w.cfg.name + ' ' + w.level;
      const tw = ctx.measureText(label).width;
      ctx.fillText(label, wx, wy);
      wx += tw + 14;
    }

    // autoplay tag
    if (autoplay) {
      ctx.fillStyle = '#f5a'; ctx.font = 'bold 10px system-ui';
      ctx.fillText('AUTOPLAY', 12, 44);
    }

    // toast
    if (toast.t > 0) {
      ctx.globalAlpha = clamp(toast.t, 0, 1);
      ctx.textAlign = 'center'; ctx.font = 'bold 20px system-ui';
      ctx.fillStyle = '#fff';
      ctx.fillText(toast.text, W / 2, H * 0.32);
      ctx.globalAlpha = 1; ctx.textAlign = 'left';
    }

    // joystick (touch)
    if (joy.active) {
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2;
      circle(joy.ox, joy.oy, 52); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      circle(joy.ox + joy.dx, joy.oy + joy.dy, 16); ctx.fill();
    }
  }

  function renderOffer() {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.font = 'bold 16px system-ui'; ctx.fillStyle = '#fff';
    ctx.fillText('CHOOSE AN UPGRADE  (1 / 2 / 3)', W / 2, H - 108);
    ctx.textAlign = 'left';
    const cards = offerCardRects();
    const n = offer.choices.length;
    for (let i = 0; i < n; i++) {
      const r = cards[i], c = offer.choices[i];
      ctx.fillStyle = 'rgba(20,20,30,0.9)';
      roundRect(r.x, r.y, r.w, r.h, 8); ctx.fill();
      ctx.strokeStyle = '#39d98a'; ctx.lineWidth = 2;
      roundRect(r.x, r.y, r.w, r.h, 8); ctx.stroke();
      ctx.fillStyle = '#9ad'; ctx.font = 'bold 11px system-ui';
      ctx.fillText('[' + (i + 1) + ']', r.x + 8, r.y + 14);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui';
      wrapText(c.label, r.x + 8, r.y + 32, r.w - 16, 13, 2);
    }
  }

  function renderEnded() {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.font = 'bold 30px system-ui';
    ctx.fillStyle = ended === 'victory' ? '#39d98a' : '#f33';
    ctx.fillText(ended === 'victory' ? 'VICTORY' : 'DEAD', W / 2, H * 0.4);
    ctx.font = '14px system-ui'; ctx.fillStyle = '#fff';
    ctx.fillText('Kills ' + kills + '   Level ' + level, W / 2, H * 0.4 + 28);
    ctx.font = '12px system-ui'; ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText('Press ENTER / SPACE to return to title', W / 2, H * 0.4 + 52);
    ctx.textAlign = 'left';
  }

  /* ------------------------- title screen --------------------------- */
  function renderTitle() {
    ctx.fillStyle = '#0b0b0e';
    ctx.fillRect(0, 0, W, H);
    // subtle vignette
    const grd = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, Math.max(W, H) * 0.7);
    grd.addColorStop(0, 'rgba(40,30,45,0.5)'); grd.addColorStop(1, 'rgba(0,0,0,0.9)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);

    const cx = W / 2, cy = H * 0.42;

    // sticker (die-cut) holding the antifascist 3-arrow emblem
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.05);
    const sw = 150, sh = 150;
    ctx.fillStyle = '#fff';
    roundRect(-sw / 2 - 8, -sh / 2 - 8, sw + 16, sh + 16, 16); ctx.fill();
    ctx.fillStyle = '#111';
    roundRect(-sw / 2, -sh / 2, sw, sh, 12); ctx.fill();
    drawThreeArrows(ctx, 0, 0, 22, '#e11');
    ctx.restore();

    // title text
    ctx.textAlign = 'center';
    ctx.font = 'bold ' + Math.min(52, W * 0.14) + 'px system-ui';
    ctx.fillStyle = '#fff';
    ctx.fillText('ANTIFA', cx, cy - 118);
    ctx.font = 'bold ' + Math.min(26, W * 0.08) + 'px system-ui';
    ctx.fillStyle = '#e11';
    ctx.fillText('S U R V I V O R S', cx, cy - 92);
    ctx.textAlign = 'left';

    // two flags (black + red)
    drawFlags(ctx, cx, cy + 60);

    // prompt
    const blink = 0.5 + 0.5 * Math.sin(performance.now() / 300);
    ctx.textAlign = 'center';
    ctx.font = 'bold 14px system-ui';
    ctx.fillStyle = 'rgba(255,255,255,' + (0.4 + 0.6 * blink).toFixed(2) + ')';
    ctx.fillText(C.AUTOPLAY.enabled ? 'AUTOPLAY — STARTING…' : 'PRESS  ENTER  /  TAP  TO  START', cx, H * 0.82);
    ctx.textAlign = 'left';
  }

  function drawThreeArrows(ctx, cx, cy, size, color) {
    const n = 3, len = size * 1.7, gap = size * 0.62;
    const dirAng = 3 * Math.PI / 4;                 // down-left
    const dir = { x: Math.cos(dirAng), y: Math.sin(dirAng) };
    const perp = { x: -dir.y, y: dir.x };
    ctx.strokeStyle = color; ctx.lineWidth = size * 0.28; ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const off = (i - 1) * gap;
      const sx = cx + perp.x * off - dir.x * len / 2;
      const sy = cy + perp.y * off - dir.y * len / 2;
      const ex = cx + perp.x * off + dir.x * len / 2;
      const ey = cy + perp.y * off + dir.y * len / 2;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
      // arrowhead at the down-left end
      const ah = size * 0.5;
      const a1 = dirAng + Math.PI - 0.5, a2 = dirAng + Math.PI + 0.5;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex + Math.cos(a1) * ah, ey + Math.sin(a1) * ah);
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex + Math.cos(a2) * ah, ey + Math.sin(a2) * ah);
      ctx.stroke();
    }
  }

  function drawFlags(ctx, cx, cy) {
    const fw = 70, fh = 46, poleH = 90;
    // left: black flag with white 3-arrows
    drawFlag(ctx, cx - 70, cy, fw, fh, poleH, '#000', 'emblem');
    // right: red flag with white star
    drawFlag(ctx, cx + 70, cy, fw, fh, poleH, '#c01414', 'star');
  }

  function drawFlag(ctx, x, y, w, h, poleH, color, emblem) {
    // pole
    ctx.strokeStyle = '#666'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, y - h / 2); ctx.lineTo(x, y + poleH); ctx.stroke();
    // cloth
    ctx.fillStyle = color;
    ctx.fillRect(x, y - h / 2, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1;
    ctx.strokeRect(x, y - h / 2, w, h);
    // emblem
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y - h / 2, w, h); ctx.clip();
    if (emblem === 'emblem') drawThreeArrows(ctx, x + w / 2, y, 9, '#fff');
    else if (emblem === 'star') drawStar(ctx, x + w / 2, y, 14, 6, '#fff');
    ctx.restore();
  }

  function drawStar(ctx, cx, cy, r, spikes, color) {
    ctx.fillStyle = color; ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const rad = i % 2 ? r * 0.45 : r;
      const a = (i / (spikes * 2)) * TAU - Math.PI / 2;
      const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
  }

  /* ------------------------------ draw utils ------------------------ */
  function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function wrapText(text, x, y, maxW, lh, maxLines) {
    const words = text.split(' ');
    let line = '', lines = 0;
    for (let i = 0; i < words.length; i++) {
      const test = line + words[i] + ' ';
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, y); lines++;
        if (lines >= maxLines) { ctx.fillText(words[i] + '…', x, y + (lines) * lh); return; }
        line = words[i] + ' ';
      } else line = test;
    }
    ctx.fillText(line, x, y);
  }

  /* ------------------------------ state contract -------------------- */
  function publishState() {
    const s = {
      mode: mode,
      alive: (mode === 'running') ? player.hp > 0 : false,
      kills: kills,
      level: level,
      elapsed: mode === 'running' ? elapsed : (ended ? elapsed : 0),
      weapons: weapons.map(w => w.cfg.name),
      enemies: enemies.length,
      player: { x: player.x, y: player.y },
      autoplay: C.AUTOPLAY.enabled,
      audio: { playing: audio.playing, muted: audio.muted },
      ended: ended                    // false | 'victory' | 'death'
      // passives / evolutions / bystanders / nipsters / bosses / stage:
      // added in the rounds that introduce them.
    };
    window.__state = Object.freeze(s);
  }

  /* ------------------------------- main loop ------------------------ */
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.1) dt = 0.1;          // clamp huge gaps (tab switch)
    acc += dt;
    while (acc >= STEP) { update(STEP); acc -= STEP; }
    render();
    publishState();
  }

  /* ------------------------------- boot ---------------------------- */
  resize();
  // build a throwaway player so the very first title render has no nulls
  player = { x: W / 2, y: H / 2, hp: 1, maxHp: 1, radius: C.PLAYER.radius, facing: { x: 1, y: 0 }, invuln: 0 };
  playerStats = { damage: 1, speed: 1, cooldown: 1, area: 1, amount: 1, armour: 0, acquire: 0 };
  weapons = [makeWeapon('baseball_bat', 1)];
  last = performance.now();
  requestAnimationFrame(frame);

  // Expose a tiny debug hook (harmless; the checker reads __state).
  window.__game = {
    startRun, backToTitle,
    get state() { return window.__state; }
  };
})();
