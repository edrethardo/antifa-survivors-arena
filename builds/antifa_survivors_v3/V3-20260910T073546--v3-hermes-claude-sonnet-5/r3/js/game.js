// ============================================================================
// Antifa Survivors -- core game loop.
// Fixed-timestep (60Hz) update, canvas-drawn everything (no images/audio files).
// Round 2: XP/leveling, level-up choice screen, 3 more weapons, 2 more
// enemies, full punk soundtrack integration.
// ============================================================================

(function () {
  'use strict';

  // ---------------------------------------------------------------- canvas
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, DPR = 1;

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // ------------------------------------------------------------- query params
  const params = new URLSearchParams(location.search);
  const AUTOPLAY = params.get('autoplay') === '1';

  // -------------------------------------------------------------- game state
  const STATE_TITLE = 'title';
  const STATE_RUNNING = 'running';
  const STATE_LEVELUP = 'levelup';
  const STATE_ENDED = 'ended';

  const world = {
    mode: STATE_TITLE,
    alive: true,
    kills: 0,
    level: 1,
    xp: 0,
    xpNeeded: xpForLevel(1),
    elapsed: 0,
    enemies: [],
    xpOrbs: [],
    projectiles: [],
    enemyProjectiles: [],
    pools: [], // burning pools etc
    particles: [],
    waveIndex: 0,
    spawnQueue: [], // flattened list of {enemyId} spawn jobs for current wave
    spawnTimer: 0,
    time: 0,
    ended: false,
    levelUpChoices: [],
  };

  const player = {
    x: 0, y: 0,
    radius: 16,
    speed: 170,
    hp: 100,
    maxHp: 100,
    facing: { x: 1, y: 0 },
    invuln: 0,
    damageMult: 1,
    speedMult: 1,
    armour: 0,
    amount: 0,
    cooldownMult: 1,
    areaMult: 1,
    slowT: 0,       // remaining ms of propagandist slow debuff
    slowMult: 1,    // current speed multiplier from slow debuff
    orbitAngle: 0,  // banner orbit phase
  };

  const passiveLevels = {}; // id -> level

  const weapons = []; // active weapon instances: { id, level, cooldownRemaining }

  function addWeapon(id) {
    if (weapons.find(w => w.id === id)) return;
    weapons.push({ id, level: 1, cooldownRemaining: 300, swingT: 0, chainState: null });
  }
  function levelUpWeapon(id) {
    const w = weapons.find(w => w.id === id);
    const def = weaponDef(id);
    if (w && w.level < def.maxLevel) w.level++;
  }

  function weaponDef(id) {
    return WEAPON_DATA.find(w => w.id === id);
  }

  function weaponLevelStats(id, level) {
    const def = weaponDef(id);
    const idx = Math.min(level, def.levels.length) - 1;
    return def.levels[idx];
  }

  // ---------------------------------------------------------------- input
  const keys = {};
  let joystick = { active: false, startX: 0, startY: 0, dx: 0, dy: 0, id: null };

  window.addEventListener('keydown', (e) => {
    keys[e.key.toLowerCase()] = true;
    if (world.mode === STATE_TITLE && (e.key === ' ' || e.key === 'Enter')) {
      startRun(false);
    }
    if (world.mode === STATE_LEVELUP && ['1', '2', '3'].includes(e.key)) {
      chooseUpgrade(parseInt(e.key, 10) - 1);
    }
    if (e.key.toLowerCase() === 'm') {
      AudioSys.toggleMute();
    }
    if (e.key === ' ') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
  });
  window.addEventListener('keydown', (e) => {
    if (world.mode === STATE_ENDED && (e.key === ' ' || e.key === 'Enter')) {
      resetToTitle();
    }
  });

  function pointerPos(e) {
    const t = e.touches ? e.touches[0] : e;
    const rect = canvas.getBoundingClientRect();
    return { x: t.clientX - rect.left, y: t.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    AudioSys.start();
    if (world.mode === STATE_TITLE) {
      startRun(false);
      return;
    }
    if (world.mode === STATE_ENDED) {
      resetToTitle();
      return;
    }
    const p = pointerPos(e);
    if (world.mode === STATE_LEVELUP) {
      const idx = levelUpChoiceHit(p.x, p.y);
      if (idx >= 0) chooseUpgrade(idx);
      return;
    }
    // check mute button hit region (top-right corner)
    if (p.x > W - 54 && p.y < 54) {
      AudioSys.toggleMute();
      return;
    }
    joystick.active = true;
    joystick.id = e.pointerId;
    joystick.startX = p.x;
    joystick.startY = p.y;
    joystick.dx = 0;
    joystick.dy = 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!joystick.active || e.pointerId !== joystick.id) return;
    const p = pointerPos(e);
    let dx = p.x - joystick.startX;
    let dy = p.y - joystick.startY;
    const maxR = 60;
    const len = Math.hypot(dx, dy);
    if (len > maxR) { dx = dx / len * maxR; dy = dy / len * maxR; }
    joystick.dx = dx;
    joystick.dy = dy;
  });
  function endJoystick(e) {
    if (e.pointerId !== joystick.id) return;
    joystick.active = false;
    joystick.dx = 0;
    joystick.dy = 0;
  }
  canvas.addEventListener('pointerup', endJoystick);
  canvas.addEventListener('pointercancel', endJoystick);
  canvas.addEventListener('touchstart', (e) => { e.preventDefault(); }, { passive: false });
  canvas.addEventListener('touchmove', (e) => { e.preventDefault(); }, { passive: false });

  function readInput() {
    if (world.mode === STATE_RUNNING && world.autoplay) {
      return autoplayInput();
    }
    let x = 0, y = 0;
    if (keys['a'] || keys['arrowleft']) x -= 1;
    if (keys['d'] || keys['arrowright']) x += 1;
    if (keys['w'] || keys['arrowup']) y -= 1;
    if (keys['s'] || keys['arrowdown']) y += 1;
    if (joystick.active) {
      const len = Math.hypot(joystick.dx, joystick.dy);
      if (len > 8) {
        x = joystick.dx / 60;
        y = joystick.dy / 60;
      }
    }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  }

  // -------------------------------------------------------------- autoplay
  const UPGRADE_WEIGHTS = {
    bat: 3, brick: 3, molotov: 2.5, chain: 2.5, banner: 2.3, megaphone: 2.6,
    paintbomb: 1.6, smokegrenade: 1.5,
    steel_toecaps: 2, running_shoes: 2, black_bloc_mask: 1.8,
    affinity_group: 2, adrenaline: 2.2, spray_paint: 1.8,
  };

  function autoplayInput() {
    if (world.enemies.length === 0) return { x: 0, y: 0 };

    // Weapon "sweet spot": close enough that the bat/aoe weapons keep
    // tagging enemies, far enough that the player isn't eating contact
    // damage every tick. Kite within a band instead of fleeing forever --
    // a pure-flee policy would out-run every mob and never score a kill.
    const PANIC_DIST = 55;   // inside this: always retreat
    const ENGAGE_DIST = 130; // outside this: close the distance to fight
    const nearRadius = 260;

    // find nearest enemy (prioritise ranged when that archetype exists)
    let nearest = null, nearestD = Infinity;
    let cx = 0, cy = 0, n = 0;
    for (const e of world.enemies) {
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      const weight = e.ranged ? 1.6 : 1;
      if (d < nearRadius) { cx += e.x * weight; cy += e.y * weight; n += weight; }
      const priority = e.ranged ? d - 400 : d; // ranged enemies feel "closer" so they're prioritised
      if (priority < nearestD) { nearestD = priority; nearest = e; }
    }
    if (!nearest) {
      const dx = 0 - player.x, dy = 0 - player.y;
      const len = Math.hypot(dx, dy) || 1;
      return { x: dx / len * 0.3, y: dy / len * 0.3 };
    }
    const realD = Math.hypot(nearest.x - player.x, nearest.y - player.y);
    cx = n > 0 ? cx / n : nearest.x;
    cy = n > 0 ? cy / n : nearest.y;

    let dx, dy;
    if (realD < PANIC_DIST) {
      // retreat straight away from the cluster
      dx = player.x - cx; dy = player.y - cy;
    } else if (realD > ENGAGE_DIST) {
      // close in on the nearest target to bring weapons into range
      dx = nearest.x - player.x; dy = nearest.y - player.y;
    } else {
      // sweet spot: strafe perpendicular to the cluster so weapons keep
      // tagging enemies without taking contact damage head-on.
      const toCx = cx - player.x, toCy = cy - player.y;
      const len = Math.hypot(toCx, toCy) || 1;
      const dir = Math.sin(world.time / 900) > 0 ? 1 : -1;
      dx = -toCy / len * dir; dy = toCx / len * dir;
    }
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }

  function autoplayChooseUpgrade() {
    let best = 0, bestW = -1;
    world.levelUpChoices.forEach((c, i) => {
      const w = (UPGRADE_WEIGHTS[c.id] || 1) * (Math.random() * 0.3 + 0.85);
      if (w > bestW) { bestW = w; best = i; }
    });
    return best;
  }

  // ------------------------------------------------------------ spawning
  function worldToScreen(x, y) {
    return { x: x - player.x + W / 2, y: y - player.y + H / 2 };
  }

  function spawnPositionRing(offset) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.max(W, H) / 2 + 60 + (offset || 0) + Math.random() * 80;
    return { x: player.x + Math.cos(angle) * dist, y: player.y + Math.sin(angle) * dist, angle };
  }

  function makeEnemy(defId, x, y) {
    const def = enemyDef(defId);
    return {
      defId: def.id,
      x, y,
      hp: def.hp,
      maxHp: def.hp,
      speed: def.speed,
      damage: def.damage,
      radius: def.radius,
      xp: def.xp,
      contactCooldown: 0,
      contactCooldownMax: def.contactCooldown,
      knockbackX: 0,
      knockbackY: 0,
      hitFlash: 0,
      burnT: 0,
      burnTick: 0,
      burnDmg: 0,
      stunT: 0,
      ranged: !!def.ranged,
      fireTimer: def.fireCooldown ? def.fireCooldown * Math.random() : 0,
      wanderAngle: Math.random() * Math.PI * 2,
      _damageMult: 1,
    };
  }

  function spawnFromQueue() {
    if (world.spawnQueue.length === 0) return;
    const job = world.spawnQueue.shift();
    if (job.formation === 'swarm') {
      const base = spawnPositionRing(0);
      for (let i = 0; i < job.count; i++) {
        const jitterA = base.angle + (Math.random() - 0.5) * 0.8;
        const jitterD = 40 + Math.random() * 100;
        const x = player.x + Math.cos(jitterA) * (Math.max(W, H) / 2 + jitterD);
        const y = player.y + Math.sin(jitterA) * (Math.max(W, H) / 2 + jitterD);
        world.enemies.push(makeEnemy(job.enemyId, x, y));
      }
    } else if (job.formation === 'line') {
      const base = spawnPositionRing(0);
      const perpX = -Math.sin(base.angle), perpY = Math.cos(base.angle);
      for (let i = 0; i < job.count; i++) {
        const off = (i - (job.count - 1) / 2) * 34;
        world.enemies.push(makeEnemy(job.enemyId, base.x + perpX * off, base.y + perpY * off));
      }
    } else {
      const p = spawnPositionRing(0);
      world.enemies.push(makeEnemy(job.enemyId, p.x, p.y));
    }
  }

  function updateSpawning(dt) {
    if (world.spawnQueue.length === 0 && world.enemies.length === 0) {
      world.waveIndex++;
      world.spawnQueue = waveComposition(world.waveIndex);
      world.spawnTimer = 400;
      return;
    }
    world.spawnTimer -= dt;
    if (world.spawnTimer <= 0 && world.spawnQueue.length > 0) {
      spawnFromQueue();
      world.spawnTimer = waveSpawnIntervalMs(world.waveIndex);
    }
  }

  // -------------------------------------------------------------- xp / level
  function spawnXpOrb(x, y, value) {
    world.xpOrbs.push({ x, y, value, t: 0 });
  }

  function updateXpOrbs(dtMs) {
    for (const orb of world.xpOrbs) {
      orb.t += dtMs;
      const dx = player.x - orb.x, dy = player.y - orb.y;
      const dist = Math.hypot(dx, dy) || 1;
      const magnetRadius = 90;
      if (dist < magnetRadius) {
        const pull = 500 * (dtMs / 1000);
        orb.x += (dx / dist) * pull;
        orb.y += (dy / dist) * pull;
      }
      if (dist < player.radius + 6) {
        orb.collected = true;
        gainXp(orb.value);
      }
    }
    world.xpOrbs = world.xpOrbs.filter(o => !o.collected);
  }

  function gainXp(v) {
    world.xp += v;
    while (world.xp >= world.xpNeeded) {
      world.xp -= world.xpNeeded;
      world.level++;
      world.xpNeeded = xpForLevel(world.level);
      triggerLevelUp();
    }
  }

  function triggerLevelUp() {
    world.levelUpChoices = buildUpgradeChoices();
    world.mode = STATE_LEVELUP;
    AudioSys.onLevelUp();
    if (world.autoplay) {
      // resolve immediately with the weighted policy so autoplay doesn't stall
      setTimeout(() => {
        if (world.mode === STATE_LEVELUP) chooseUpgrade(autoplayChooseUpgrade());
      }, 120);
    }
  }

  function buildUpgradeChoices() {
    const pool = [];
    // owned weapons not maxed -> level up option
    for (const w of weapons) {
      const def = weaponDef(w.id);
      if (w.level < def.maxLevel) {
        pool.push({ kind: 'weapon_level', id: w.id, label: `${def.name} -> Lv${w.level + 1}`, desc: def.desc });
      }
    }
    // new weapons not yet owned
    for (const def of WEAPON_DATA) {
      if (!weapons.find(w => w.id === def.id) && weapons.length < 6) {
        pool.push({ kind: 'new_weapon', id: def.id, label: `NEW: ${def.name}`, desc: def.desc });
      }
    }
    // passives
    for (const p of PASSIVE_DATA) {
      const lvl = passiveLevels[p.id] || 0;
      if (lvl < p.maxLevel) {
        pool.push({ kind: 'passive', id: p.id, label: `${p.name} (Lv${lvl + 1})`, desc: p.desc });
      }
    }
    // shuffle and take 3
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const picks = pool.slice(0, 3);
    while (picks.length < 3 && picks.length > 0) picks.push(picks[0]); // pad if pool tiny
    return picks;
  }

  function chooseUpgrade(idx) {
    const choice = world.levelUpChoices[idx];
    if (!choice) return;
    if (choice.kind === 'new_weapon') {
      addWeapon(choice.id);
    } else if (choice.kind === 'weapon_level') {
      levelUpWeapon(choice.id);
    } else if (choice.kind === 'passive') {
      applyPassive(choice.id);
    }
    world.levelUpChoices = [];
    world.mode = STATE_RUNNING;
  }

  function applyPassive(id) {
    const p = PASSIVE_DATA.find(x => x.id === id);
    passiveLevels[id] = (passiveLevels[id] || 0) + 1;
    if (p.stat === 'damageMult') player.damageMult += p.perLevel;
    else if (p.stat === 'speedMult') player.speedMult += p.perLevel;
    else if (p.stat === 'armour') player.armour += p.perLevel;
    else if (p.stat === 'amount') player.amount += p.perLevel;
    else if (p.stat === 'cooldownMult') player.cooldownMult = Math.max(0.35, player.cooldownMult + p.perLevel);
    else if (p.stat === 'areaMult') player.areaMult += p.perLevel;
  }

  // level-up choice hit-test for touch (mirrors drawLevelUp layout)
  let levelUpBoxes = [];
  function levelUpChoiceHit(x, y) {
    for (let i = 0; i < levelUpBoxes.length; i++) {
      const b = levelUpBoxes[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return i;
    }
    return -1;
  }

  // -------------------------------------------------------------- weapons
  function updateWeapons(dtMs) {
    for (const w of weapons) {
      // Banner (orbit) and Megaphone (aura) are continuous effects, not
      // discrete cooldown-fired projectiles -- they're driven every frame
      // by their own update functions below and skip the fire/cooldown cycle.
      if (w.id === 'banner' || w.id === 'megaphone') continue;
      if (w.cooldownRemaining > 0) w.cooldownRemaining -= dtMs;
      if (w.swingT > 0) w.swingT -= dtMs;
      if (w.cooldownRemaining <= 0) {
        fireWeapon(w);
        const stats = weaponLevelStats(w.id, w.level);
        w.cooldownRemaining = stats.cooldown * player.cooldownMult;
      }
    }
    updateProjectiles(dtMs);
    updatePools(dtMs);
    updateOrbitWeapon(dtMs);
    updateAuraWeapon(dtMs);
    updateEnemyProjectiles(dtMs);
  }

  function nearestEnemy(fromX, fromY, excludeSet) {
    let best = null, bestD = Infinity;
    for (const e of world.enemies) {
      if (excludeSet && excludeSet.has(e)) continue;
      const d = Math.hypot(e.x - fromX, e.y - fromY);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  function fireWeapon(w) {
    const stats = weaponLevelStats(w.id, w.level);
    if (w.id === 'bat') {
      w.swingT = 180;
      const range = stats.range * player.areaMult;
      const arcRad = (stats.arc * Math.PI) / 180;
      // Auto-fire aims at the nearest enemy within range when one exists
      // (genre standard: no manual aiming), falling back to movement
      // facing when nothing is close so the swing still reads as directional.
      const nearTarget = nearestEnemy(player.x, player.y);
      let facingAngle = Math.atan2(player.facing.y, player.facing.x);
      if (nearTarget) {
        const nd = Math.hypot(nearTarget.x - player.x, nearTarget.y - player.y);
        if (nd <= range + nearTarget.radius + 20) {
          facingAngle = Math.atan2(nearTarget.y - player.y, nearTarget.x - player.x);
        }
      }
      const dmg = stats.damage * player.damageMult;
      let hitAny = false;
      for (const e of world.enemies) {
        const dx = e.x - player.x, dy = e.y - player.y;
        const dist = Math.hypot(dx, dy);
        if (dist > range + e.radius) continue;
        const angleToE = Math.atan2(dy, dx);
        let diff = angleToE - facingAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) <= arcRad / 2) {
          damageEnemy(e, dmg);
          const kb = stats.knockback;
          const len = dist || 1;
          e.knockbackX += (dx / len) * kb;
          e.knockbackY += (dy / len) * kb;
          hitAny = true;
        }
      }
      if (hitAny) AudioSys.blip(120, 0.06, 'square');
      world.particles.push({
        type: 'swing', x: player.x, y: player.y, angle: facingAngle,
        arc: arcRad, range, t: 160, maxT: 160,
      });
    } else if (w.id === 'brick') {
      const shots = 1 + player.amount;
      for (let i = 0; i < shots; i++) {
        const target = nearestEnemy(player.x, player.y);
        let angle;
        if (target) {
          angle = Math.atan2(target.y - player.y, target.x - player.x) + (i * 0.15 - (shots - 1) * 0.075);
        } else {
          angle = Math.atan2(player.facing.y, player.facing.x) + (i * 0.15);
        }
        world.projectiles.push({
          type: 'brick', x: player.x, y: player.y,
          vx: Math.cos(angle) * stats.speed, vy: Math.sin(angle) * stats.speed,
          damage: stats.damage * player.damageMult, pierce: stats.pierce,
          radius: stats.radius * player.areaMult, life: 2000, hitSet: new Set(),
        });
      }
    } else if (w.id === 'molotov') {
      const target = nearestEnemy(player.x, player.y) ||
        { x: player.x + player.facing.x * 150, y: player.y + player.facing.y * 150 };
      const dx = target.x - player.x, dy = target.y - player.y;
      const dist = Math.hypot(dx, dy) || 1;
      const throwDist = Math.min(260, Math.max(90, dist));
      const angle = Math.atan2(dy, dx);
      const destX = player.x + Math.cos(angle) * throwDist;
      const destY = player.y + Math.sin(angle) * throwDist;
      world.projectiles.push({
        type: 'molotov', x: player.x, y: player.y, startX: player.x, startY: player.y,
        destX, destY, t: 0, flightTime: 500, stats,
      });
      AudioSys.blip(200, 0.1, 'triangle');
    } else if (w.id === 'chain') {
      if (!w.chainActive) {
        w.chainActive = true;
        const angle = Math.atan2(player.facing.y, player.facing.x);
        world.projectiles.push({
          type: 'chain', x: player.x, y: player.y, angle,
          speed: stats.speed, range: stats.range * player.areaMult,
          traveled: 0, returning: false, damage: stats.damage * player.damageMult,
          weaponRef: w,
        });
      }
    } else if (w.id === 'paintbomb') {
      for (let i = 0; i < stats.count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 60 + Math.random() * 160;
        const x = player.x + Math.cos(angle) * dist;
        const y = player.y + Math.sin(angle) * dist;
        world.pools.push({
          type: 'paint',
          x, y, radius: stats.radius * player.areaMult,
          life: stats.duration, slowMult: stats.slowMult,
        });
      }
      AudioSys.blip(160, 0.1, 'triangle');
    } else if (w.id === 'smokegrenade') {
      const angle = Math.atan2(player.facing.y, player.facing.x);
      const dist = 70;
      world.pools.push({
        type: 'smoke',
        x: player.x + Math.cos(angle) * dist,
        y: player.y + Math.sin(angle) * dist,
        radius: stats.radius * player.areaMult,
        life: stats.duration,
      });
      AudioSys.blip(90, 0.15, 'sine');
    }
  }

  function updateProjectiles(dtMs) {
    for (const p of world.projectiles) {
      if (p.type === 'brick') {
        p.x += p.vx * (dtMs / 1000);
        p.y += p.vy * (dtMs / 1000);
        p.life -= dtMs;
        for (const e of world.enemies) {
          if (e.dead || p.hitSet.has(e)) continue;
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (d < e.radius + p.radius) {
            damageEnemy(e, p.damage);
            p.hitSet.add(e);
            p.pierce--;
            AudioSys.blip(150, 0.05, 'square');
            if (p.pierce < 0) { p.dead = true; break; }
          }
        }
        if (p.life <= 0) p.dead = true;
      } else if (p.type === 'molotov') {
        p.t += dtMs;
        const frac = Math.min(1, p.t / p.flightTime);
        p.x = p.startX + (p.destX - p.startX) * frac;
        p.y = p.startY + (p.destY - p.startY) * frac - Math.sin(frac * Math.PI) * 60; // arc height
        if (frac >= 1) {
          p.dead = true;
          spawnBurningPool(p.destX, p.destY, p.stats);
          AudioSys.blip(70, 0.15, 'sawtooth');
        }
      } else if (p.type === 'chain') {
        const dtS = dtMs / 1000;
        if (!p.returning) {
          p.x += Math.cos(p.angle) * p.speed * dtS;
          p.y += Math.sin(p.angle) * p.speed * dtS;
          p.traveled += p.speed * dtS;
          if (p.traveled >= p.range) p.returning = true;
        } else {
          const dx = player.x - p.x, dy = player.y - p.y;
          const d = Math.hypot(dx, dy) || 1;
          p.x += (dx / d) * p.speed * dtS;
          p.y += (dy / d) * p.speed * dtS;
          if (d < 20) {
            p.dead = true;
            if (p.weaponRef) p.weaponRef.chainActive = false;
          }
        }
        if (!p.hitCooldowns) p.hitCooldowns = new Map();
        for (const e of world.enemies) {
          if (e.dead) continue;
          const last = p.hitCooldowns.get(e) || 0;
          if (p.t === undefined) p.t = 0;
        }
        p.t = (p.t || 0) + dtMs;
        for (const e of world.enemies) {
          if (e.dead) continue;
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (d < e.radius + 12) {
            const lastHit = (p.hitCooldowns.get(e)) || -9999;
            if (p.t - lastHit > 250) {
              damageEnemy(e, p.damage);
              p.hitCooldowns.set(e, p.t);
              AudioSys.blip(180, 0.04, 'square');
            }
          }
        }
      }
    }
    world.projectiles = world.projectiles.filter(p => !p.dead);
  }

  function spawnBurningPool(x, y, stats) {
    world.pools.push({
      type: 'burn',
      x, y, radius: stats.poolRadius * player.areaMult,
      tickDamage: stats.tickDamage * player.damageMult,
      tickInterval: stats.tickInterval, tickTimer: 0,
      life: stats.duration,
    });
  }

  // -------------------------------------------------------- orbit (Banner)
  function updateOrbitWeapon(dtMs) {
    const w = weapons.find(w => w.id === 'banner');
    if (!w) return;
    const stats = weaponLevelStats('banner', w.level);
    player.orbitAngle += stats.orbitSpeed * (dtMs / 1000);
    if (!w.hitCooldowns) w.hitCooldowns = new Map();
    const t = (w._t = (w._t || 0) + dtMs);
    const count = stats.count;
    const radius = stats.orbitRadius * player.areaMult;
    const dmg = stats.damage * player.damageMult;
    w.orbitPositions = [];
    for (let i = 0; i < count; i++) {
      const angle = player.orbitAngle + (i * Math.PI * 2) / count;
      const bx = player.x + Math.cos(angle) * radius;
      const by = player.y + Math.sin(angle) * radius;
      w.orbitPositions.push({ x: bx, y: by });
      for (const e of world.enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - bx, e.y - by);
        if (d < e.radius + 14) {
          const key = e;
          const last = w.hitCooldowns.get(key) || -9999;
          if (t - last > stats.cooldown) {
            damageEnemy(e, dmg);
            w.hitCooldowns.set(key, t);
            const kb = stats.knockback;
            const kdx = e.x - bx, kdy = e.y - by;
            const klen = Math.hypot(kdx, kdy) || 1;
            e.knockbackX += (kdx / klen) * kb;
            e.knockbackY += (kdy / klen) * kb;
          }
        }
      }
    }
  }

  // -------------------------------------------------------- aura (Megaphone)
  function updateAuraWeapon(dtMs) {
    const w = weapons.find(w => w.id === 'megaphone');
    if (!w) return;
    const stats = weaponLevelStats('megaphone', w.level);
    w._tickTimer = (w._tickTimer || 0) - dtMs;
    w._staggerTimer = (w._staggerTimer || 0) - dtMs;
    const radius = stats.radius * player.areaMult;
    w.auraRadius = radius; // for rendering / state
    const doTick = w._tickTimer <= 0;
    const doStagger = w._staggerTimer <= 0;
    if (doTick) w._tickTimer = stats.tickInterval;
    if (doStagger) w._staggerTimer = stats.staggerInterval;
    if (!doTick && !doStagger) return;
    const dmg = stats.tickDamage * player.damageMult;
    for (const e of world.enemies) {
      if (e.dead) continue;
      const dx = e.x - player.x, dy = e.y - player.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < radius + e.radius) {
        if (doTick) damageEnemy(e, dmg);
        if (doStagger) {
          e.stunT = Math.max(e.stunT, 180);
          e.knockbackX += (dx / d) * stats.staggerForce;
          e.knockbackY += (dy / d) * stats.staggerForce;
        }
      }
    }
  }

  // ------------------------------------------------------- enemy projectiles
  function updateEnemyProjectiles(dtMs) {
    for (const p of world.enemyProjectiles) {
      p.x += p.vx * (dtMs / 1000);
      p.y += p.vy * (dtMs / 1000);
      p.life -= dtMs;
      const d = Math.hypot(p.x - player.x, p.y - player.y);
      if (d < player.radius + 6) {
        p.dead = true;
        if (player.invuln <= 0) {
          player.hp -= p.damage * (1 - Math.min(0.5, player.armour * 0.05));
          player.invuln = 400;
          AudioSys.blip(60, 0.1, 'sawtooth');
          if (p.debuff && p.debuff.type === 'slow') {
            player.slowT = p.debuff.duration;
            player.slowMult = p.debuff.mult;
          }
          if (player.hp <= 0) {
            player.hp = 0;
            endRun();
          }
        }
      }
      if (p.life <= 0) p.dead = true;
    }
    world.enemyProjectiles = world.enemyProjectiles.filter(p => !p.dead);
  }

  function updatePools(dtMs) {
    for (const pool of world.pools) {
      pool.life -= dtMs;
      if (pool.type === 'burn' || !pool.type) {
        pool.tickTimer -= dtMs;
        if (pool.tickTimer <= 0) {
          pool.tickTimer = pool.tickInterval;
          for (const e of world.enemies) {
            if (e.dead) continue;
            const d = Math.hypot(e.x - pool.x, e.y - pool.y);
            if (d < pool.radius + e.radius) {
              damageEnemy(e, pool.tickDamage);
            }
          }
        }
      } else if (pool.type === 'paint') {
        // Slow + accuracy debuff zone: applied continuously while an enemy
        // stands in it (no per-tick damage -- Paint bomb is a control tool).
        for (const e of world.enemies) {
          if (e.dead) continue;
          const d = Math.hypot(e.x - pool.x, e.y - pool.y);
          if (d < pool.radius + e.radius) {
            e.paintSlowed = true;
            e.paintSlowMult = pool.slowMult;
          }
        }
      } else if (pool.type === 'smoke') {
        // Defensive zone: enemies inside lose targeting on the player (they
        // wander instead of chasing) for as long as they remain inside.
        for (const e of world.enemies) {
          if (e.dead) continue;
          const d = Math.hypot(e.x - pool.x, e.y - pool.y);
          if (d < pool.radius + e.radius) {
            e.smoked = true;
          }
        }
      }
      if (pool.life <= 0) pool.dead = true;
    }
    world.pools = world.pools.filter(p => !p.dead);
  }

  function damageEnemy(e, dmg) {
    e.hp -= dmg;
    e.hitFlash = 100;
    if (e.hp <= 0 && !e.dead) {
      e.dead = true;
      world.kills++;
      spawnXpOrb(e.x, e.y, e.xp);
      AudioSys.blip(90, 0.08, 'sawtooth');
    }
  }

  // -------------------------------------------------------------- update
  const FIXED_DT = 1000 / 60;
  let accumulator = 0;
  let lastTime = performance.now();

  function startRun(autoplay) {
    world.mode = STATE_RUNNING;
    world.alive = true;
    world.kills = 0;
    world.level = 1;
    world.xp = 0;
    world.xpNeeded = xpForLevel(1);
    world.elapsed = 0;
    world.enemies = [];
    world.xpOrbs = [];
    world.projectiles = [];
    world.enemyProjectiles = [];
    world.pools = [];
    world.particles = [];
    world.waveIndex = 0;
    world.spawnQueue = waveComposition(0);
    world.spawnTimer = 300;
    world.ended = false;
    world.autoplay = autoplay;
    world.levelUpChoices = [];
    player.x = 0; player.y = 0;
    player.hp = player.maxHp;
    player.invuln = 0;
    player.damageMult = 1; player.speedMult = 1; player.armour = 0;
    player.amount = 0; player.cooldownMult = 1; player.areaMult = 1;
    player.slowT = 0; player.slowMult = 1; player.orbitAngle = 0;
    for (const k in passiveLevels) delete passiveLevels[k];
    weapons.length = 0;
    addWeapon('bat');
    AudioSys.start();
  }

  function resetToTitle() {
    world.mode = STATE_TITLE;
  }

  function endRun() {
    world.mode = STATE_ENDED;
    world.alive = false;
    world.ended = 'death';
    AudioSys.onDeath();
  }

  function update(dtMs) {
    if (world.mode === STATE_LEVELUP) {
      // paused world, but keep audio/time frozen too (genre standard)
      return;
    }
    if (world.mode !== STATE_RUNNING) return;
    world.elapsed += dtMs / 1000;
    world.time += dtMs;

    const input = readInput();
    if (Math.abs(input.x) > 0.01 || Math.abs(input.y) > 0.01) {
      player.facing.x = input.x;
      player.facing.y = input.y;
    }
    const spd = player.speed * player.speedMult * player.slowMult * (dtMs / 1000);
    player.x += input.x * spd;
    player.y += input.y * spd;

    if (player.slowT > 0) {
      player.slowT -= dtMs;
      if (player.slowT <= 0) player.slowMult = 1;
    }

    if (player.invuln > 0) player.invuln -= dtMs;

    updateSpawning(dtMs);
    for (const e of world.enemies) {
      e.paintSlowed = false;
      e.smoked = false;
    }
    updateWeapons(dtMs);
    updateXpOrbs(dtMs);

    // enemies -- pass 1: compute buff auras from Suit enemies (buffs nearby
    // enemies' speed/damage; Suits themselves never attack).
    for (const e of world.enemies) {
      e._damageMult = 1;
      e._speedBuff = 1;
    }
    for (const suit of world.enemies) {
      if (suit.dead || suit.defId !== 'suit') continue;
      const def = enemyDef('suit');
      for (const e of world.enemies) {
        if (e === suit || e.dead) continue;
        const d = Math.hypot(e.x - suit.x, e.y - suit.y);
        if (d < def.buffAura.radius) {
          e._speedBuff = Math.max(e._speedBuff, def.buffAura.speedMult);
          e._damageMult = Math.max(e._damageMult, def.buffAura.damageMult);
        }
      }
    }

    // enemies -- pass 2: movement, ranged attacks, blockades, collision.
    for (const e of world.enemies) {
      if (e.dead) continue;
      if (e.stunT > 0) { e.stunT -= dtMs; }
      const def = enemyDef(e.defId);

      const dx = player.x - e.x, dy = player.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      let mx = 0, my = 0;

      const isBlockade = !!def.blockade;
      const speedMult = (e._speedBuff || 1);

      if (e.smoked) {
        // Lost targeting: wander aimlessly instead of chasing the player.
        e.wanderAngle += (Math.random() - 0.5) * 1.2 * (dtMs / 1000);
        if (e.stunT <= 0 && !isBlockade) {
          mx = Math.cos(e.wanderAngle) * e.speed * 0.5 * speedMult * (dtMs / 1000);
          my = Math.sin(e.wanderAngle) * e.speed * 0.5 * speedMult * (dtMs / 1000);
        }
      } else if (isBlockade) {
        // Kettle: stationary blockade, never chases -- it constrains the
        // player purely through its collision radius (handled below).
      } else if (def.ranged) {
        // Propagandist: keep at range, fire projectiles instead of closing
        // all the way in like a melee enemy.
        e.fireTimer -= dtMs;
        if (dist > def.range * 0.6 && e.stunT <= 0) {
          mx = (dx / dist) * e.speed * speedMult * (dtMs / 1000);
          my = (dy / dist) * e.speed * speedMult * (dtMs / 1000);
        } else if (dist < def.range * 0.4 && e.stunT <= 0) {
          // too close -- back off to keep firing
          mx = -(dx / dist) * e.speed * speedMult * (dtMs / 1000);
          my = -(dy / dist) * e.speed * speedMult * (dtMs / 1000);
        }
        if (e.fireTimer <= 0 && dist < def.range) {
          e.fireTimer = def.fireCooldown;
          const angle = Math.atan2(dy, dx);
          world.enemyProjectiles.push({
            x: e.x, y: e.y,
            vx: Math.cos(angle) * def.projectileSpeed,
            vy: Math.sin(angle) * def.projectileSpeed,
            damage: e.damage * (e._damageMult || 1),
            life: 2500, debuff: def.debuff,
          });
          AudioSys.blip(300, 0.06, 'triangle');
        }
      } else {
        if (e.stunT <= 0) {
          const slowFactor = e.paintSlowed ? (e.paintSlowMult || 1) : 1;
          mx = (dx / dist) * e.speed * speedMult * slowFactor * (dtMs / 1000);
          my = (dy / dist) * e.speed * speedMult * slowFactor * (dtMs / 1000);
        }
      }

      if (Math.abs(e.knockbackX) > 1 || Math.abs(e.knockbackY) > 1) {
        mx += e.knockbackX * (dtMs / 1000);
        my += e.knockbackY * (dtMs / 1000);
        e.knockbackX *= 0.85;
        e.knockbackY *= 0.85;
      }
      e.x += mx;
      e.y += my;
      if (e.hitFlash > 0) e.hitFlash -= dtMs;
      if (e.contactCooldown > 0) e.contactCooldown -= dtMs;

      // collision with player (Kettle blocks movement + chips damage;
      // other melee enemies deal contact damage on cooldown same as before)
      const pd = Math.hypot(e.x - player.x, e.y - player.y);
      const minDist = e.radius + player.radius;
      if (isBlockade && pd < minDist) {
        // push the player back out so the kettle physically constrains movement
        const pushX = (player.x - e.x) / (pd || 1);
        const pushY = (player.y - e.y) / (pd || 1);
        player.x = e.x + pushX * minDist;
        player.y = e.y + pushY * minDist;
      }
      if (pd < minDist && e.contactCooldown <= 0 && e.damage > 0) {
        e.contactCooldown = e.contactCooldownMax;
        if (player.invuln <= 0) {
          const dmg = e.damage * (e._damageMult || 1);
          player.hp -= dmg * (1 - Math.min(0.5, player.armour * 0.05));
          player.invuln = 400;
          AudioSys.blip(60, 0.12, 'square');
          if (player.hp <= 0) {
            player.hp = 0;
            endRun();
          }
        }
      }
    }
    world.enemies = world.enemies.filter(e => !e.dead);

    // particles (visual swing arcs) decay
    for (const p of world.particles) p.t -= dtMs;
    world.particles = world.particles.filter(p => p.t > 0);
  }

  // -------------------------------------------------------------- render
  function drawTitle() {
    ctx.fillStyle = '#141414';
    ctx.fillRect(0, 0, W, H);

    const cx = W / 2, cy = H * 0.38;

    drawFlag(cx - 70, cy, -18, '#c81818');
    drawFlag(cx + 70, cy, 18, '#111111');
    drawArrows(cx, cy + 40, 46);

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8e8e8';
    ctx.font = 'bold 54px Arial Black, Arial, sans-serif';
    ctx.translate(cx, cy + 150);
    ctx.rotate(-0.02);
    ctx.fillStyle = '#c81818';
    ctx.fillText('ANTIFA', 4, 4);
    ctx.fillStyle = '#f2f2f2';
    ctx.fillText('ANTIFA', 0, 0);
    ctx.font = 'bold 34px Arial, sans-serif';
    ctx.fillText('S U R V I V O R S', 0, 44);
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#bbbbbb';
    ctx.font = '20px Arial, sans-serif';
    const blink = Math.floor(world.time / 500) % 2 === 0;
    if (blink) {
      ctx.fillText('PRESS ENTER / SPACE OR TAP TO START', cx, H - 70);
    }
    ctx.font = '14px Arial, sans-serif';
    ctx.fillStyle = '#777';
    ctx.fillText('WASD / Arrows to move  --  Touch: drag anywhere  --  M: mute', cx, H - 40);

    drawMuteButton();
  }

  function drawFlag(x, y, angleDeg, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((angleDeg * Math.PI) / 180);
    ctx.strokeStyle = '#3a2a1a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, -90);
    ctx.lineTo(0, 90);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -85);
    ctx.lineTo(85, -70);
    ctx.lineTo(60, -40);
    ctx.lineTo(85, -10);
    ctx.lineTo(0, -5);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function drawArrows(x, y, size) {
    ctx.save();
    ctx.translate(x, y);
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.translate(i * size * 0.55 - size * 0.55, 0);
      ctx.rotate((225 * Math.PI) / 180);
      ctx.fillStyle = '#111111';
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.35);
      ctx.lineTo(size * 0.22, 0);
      ctx.lineTo(size * 0.08, 0);
      ctx.lineTo(size * 0.08, size * 0.35);
      ctx.lineTo(-size * 0.08, size * 0.35);
      ctx.lineTo(-size * 0.08, 0);
      ctx.lineTo(-size * 0.22, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawPlayer() {
    const sp = worldToScreen(player.x, player.y);
    ctx.save();
    ctx.translate(sp.x, sp.y);

    if (player.invuln > 0 && Math.floor(world.time / 60) % 2 === 0) {
      ctx.globalAlpha = 0.5;
    }

    const facingAngle = Math.atan2(player.facing.y, player.facing.x);

    ctx.fillStyle = '#1c1c1c';
    ctx.beginPath();
    ctx.ellipse(0, 4, 15, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#c81818';
    ctx.beginPath();
    ctx.ellipse(0, -4, 12, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#111111';
    ctx.beginPath();
    ctx.arc(0, -12, 11, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ddd';
    const ex = Math.cos(facingAngle) * 4, ey = -12 + Math.sin(facingAngle) * 2;
    ctx.beginPath();
    ctx.arc(ex, ey, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Megaphone aura ring
    const megaphone = weapons.find(w => w.id === 'megaphone');
    if (megaphone && megaphone.auraRadius) {
      ctx.save();
      ctx.globalAlpha = 0.25 + 0.1 * Math.sin(world.time / 150);
      ctx.strokeStyle = '#ff8844';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, megaphone.auraRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Banner orbit sprites
    const banner = weapons.find(w => w.id === 'banner');
    if (banner && banner.orbitPositions) {
      for (const pos of banner.orbitPositions) {
        const bp = worldToScreen(pos.x, pos.y);
        ctx.save();
        ctx.translate(bp.x, bp.y);
        ctx.fillStyle = '#c81818';
        ctx.fillRect(-3, -14, 6, 22);
        ctx.fillStyle = '#111';
        ctx.fillRect(-3, -14, 6, 4);
        ctx.restore();
      }
    }

    for (const p of world.particles) {
      if (p.type !== 'swing') continue;
      const ps = worldToScreen(p.x, p.y);
      const alpha = p.t / p.maxT;
      ctx.save();
      ctx.globalAlpha = alpha * 0.5;
      ctx.fillStyle = '#a06a2c';
      ctx.beginPath();
      ctx.moveTo(ps.x, ps.y);
      ctx.arc(ps.x, ps.y, p.range, p.angle - p.arc / 2, p.angle + p.arc / 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawEnemies() {
    for (const e of world.enemies) {
      const sp = worldToScreen(e.x, e.y);
      if (sp.x < -60 || sp.x > W + 60 || sp.y < -60 || sp.y > H + 60) continue;
      const def = enemyDef(e.defId);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : def.color;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.fillRect(-e.radius * 0.6, e.radius - 4, e.radius * 0.4, 6);
      ctx.fillRect(e.radius * 0.15, e.radius - 4, e.radius * 0.4, 6);
      if (e.defId === 'torchbearer') {
        // small torch flame above head
        ctx.fillStyle = '#ffb347';
        ctx.beginPath();
        ctx.arc(0, -e.radius - 6, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.defId === 'suit') {
        // necktie -- the buffing suit
        ctx.fillStyle = '#c81818';
        ctx.fillRect(-3, -4, 6, e.radius + 2);
      } else if (e.defId === 'propagandist') {
        // small megaphone icon
        ctx.fillStyle = '#eee';
        ctx.beginPath();
        ctx.moveTo(-2, -e.radius - 2);
        ctx.lineTo(8, -e.radius - 8);
        ctx.lineTo(8, -e.radius + 4);
        ctx.closePath();
        ctx.fill();
      } else if (e.defId === 'kettle') {
        // barrier hatch marks
        ctx.strokeStyle = '#dde';
        ctx.lineWidth = 2;
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * e.radius * 0.5, Math.sin(a) * e.radius * 0.5);
          ctx.lineTo(Math.cos(a) * e.radius * 0.9, Math.sin(a) * e.radius * 0.9);
          ctx.stroke();
        }
      }
      if (e.smoked) {
        ctx.fillStyle = 'rgba(200,200,200,0.5)';
        ctx.beginPath();
        ctx.arc(0, -e.radius - 14, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      if (e.hp < e.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(sp.x - 14, sp.y - e.radius - 10, 28, 4);
        ctx.fillStyle = '#e33';
        ctx.fillRect(sp.x - 14, sp.y - e.radius - 10, 28 * Math.max(0, e.hp / e.maxHp), 4);
      }
    }
  }

  function drawXpOrbs() {
    for (const orb of world.xpOrbs) {
      const sp = worldToScreen(orb.x, orb.y);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.fillStyle = '#e8d84a';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8a7a10';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawProjectiles() {
    for (const p of world.projectiles) {
      const sp = worldToScreen(p.x, p.y);
      if (p.type === 'brick') {
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.fillStyle = '#a06a2c';
        ctx.fillRect(-p.radius, -p.radius * 0.7, p.radius * 2, p.radius * 1.4);
        ctx.restore();
      } else if (p.type === 'molotov') {
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.fillStyle = '#2f6e3a';
        ctx.beginPath();
        ctx.ellipse(0, 0, 6, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f5cc42';
        ctx.fillRect(-1.5, -12, 3, 6);
        ctx.restore();
      } else if (p.type === 'chain') {
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.strokeStyle = '#999';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
    for (const p of world.enemyProjectiles) {
      const sp = worldToScreen(p.x, p.y);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.fillStyle = '#c85fd8';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawPools() {
    for (const pool of world.pools) {
      const sp = worldToScreen(pool.x, pool.y);
      const type = pool.type || 'burn';
      ctx.save();
      if (type === 'burn') {
        const flicker = 0.5 + Math.sin(world.time / 80 + pool.x) * 0.15;
        ctx.globalAlpha = 0.55 * Math.min(1, pool.life / 400);
        const grad = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, pool.radius);
        grad.addColorStop(0, `rgba(255,180,40,${flicker})`);
        grad.addColorStop(1, 'rgba(180,40,10,0.05)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, pool.radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (type === 'paint') {
        ctx.globalAlpha = 0.5 * Math.min(1, pool.life / 400);
        ctx.fillStyle = '#c81870';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, pool.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (type === 'smoke') {
        ctx.globalAlpha = 0.45 * Math.min(1, pool.life / 500);
        const grad = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, pool.radius);
        grad.addColorStop(0, 'rgba(160,160,170,0.8)');
        grad.addColorStop(1, 'rgba(160,160,170,0.05)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, pool.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawGround() {
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    const grid = 64;
    const offX = ((-player.x) % grid + grid) % grid;
    const offY = ((-player.y) % grid + grid) % grid;
    for (let x = offX; x < W; x += grid) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = offY; y < H; y += grid) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
  }

  function drawHud() {
    const barW = Math.min(300, W - 40);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(20, 20, barW, 16);
    ctx.fillStyle = '#c81818';
    ctx.fillRect(20, 20, barW * Math.max(0, player.hp / player.maxHp), 16);
    ctx.strokeStyle = '#000';
    ctx.strokeRect(20, 20, barW, 16);
    ctx.fillStyle = '#fff';
    ctx.font = '12px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`HP ${Math.ceil(player.hp)}/${player.maxHp}`, 26, 33);

    // XP bar
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(20, 40, barW, 10);
    ctx.fillStyle = '#e8d84a';
    ctx.fillRect(20, 40, barW * Math.max(0, world.xp / world.xpNeeded), 10);
    ctx.strokeStyle = '#000';
    ctx.strokeRect(20, 40, barW, 10);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText(`Lv ${world.level}`, 26 + barW + 8, 51);

    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillText(`Kills: ${world.kills}`, 20, 76);
    ctx.fillText(`Wave: ${world.waveIndex + 1}`, 20, 96);
    const mins = Math.floor(world.elapsed / 60);
    const secs = Math.floor(world.elapsed % 60);
    ctx.fillText(`Time: ${mins}:${secs.toString().padStart(2, '0')}`, 20, 116);

    if (world.autoplay) {
      ctx.fillStyle = '#8f8';
      ctx.fillText('AUTOPLAY', 20, 136);
    }

    drawMuteButton();

    if (joystick.active) {
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(joystick.startX, joystick.startY, 60, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(joystick.startX + joystick.dx, joystick.startY + joystick.dy, 24, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.restore();
    }
  }

  function drawMuteButton() {
    ctx.save();
    ctx.translate(W - 34, 34);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.strokeRect(-8, -4, 6, 8);
    ctx.beginPath();
    ctx.moveTo(-2, -4); ctx.lineTo(6, -10); ctx.lineTo(6, 10); ctx.lineTo(-2, 4);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.fill();
    if (AudioSys.isMuted()) {
      ctx.strokeStyle = '#f55';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-14, -14); ctx.lineTo(14, 14);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLevelUp() {
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8d84a';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText('LEVEL UP!', W / 2, H * 0.2);
    ctx.font = '15px Arial, sans-serif';
    ctx.fillStyle = '#ccc';
    ctx.fillText('Choose one', W / 2, H * 0.2 + 28);

    levelUpBoxes = [];
    const n = world.levelUpChoices.length;
    const boxW = Math.min(280, W - 60);
    const boxH = 90;
    const gap = 16;
    const totalH = n * boxH + (n - 1) * gap;
    let startY = H / 2 - totalH / 2;
    for (let i = 0; i < n; i++) {
      const bx = W / 2 - boxW / 2;
      const by = startY + i * (boxH + gap);
      levelUpBoxes.push({ x: bx, y: by, w: boxW, h: boxH });
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeStyle = '#e8d84a';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, boxW, boxH);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 17px Arial, sans-serif';
      ctx.fillText(`${i + 1}. ${world.levelUpChoices[i].label}`, W / 2, by + 34);
      ctx.font = '13px Arial, sans-serif';
      ctx.fillStyle = '#bbb';
      ctx.fillText(world.levelUpChoices[i].desc, W / 2, by + 58);
    }
    ctx.font = '13px Arial, sans-serif';
    ctx.fillStyle = '#888';
    ctx.fillText('Press 1/2/3 or tap a card', W / 2, startY + totalH + 30);
  }

  function drawEndScreen() {
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e33';
    ctx.font = 'bold 44px Arial, sans-serif';
    ctx.fillText('DOWN BUT NOT OUT', W / 2, H / 2 - 20);
    ctx.fillStyle = '#fff';
    ctx.font = '20px Arial, sans-serif';
    ctx.fillText(`Kills: ${world.kills}   Level: ${world.level}   Time: ${Math.floor(world.elapsed)}s`, W / 2, H / 2 + 20);
    ctx.font = '16px Arial, sans-serif';
    ctx.fillStyle = '#bbb';
    ctx.fillText('Tap or press Enter/Space to return to title', W / 2, H / 2 + 55);
  }

  function render() {
    if (world.mode === STATE_TITLE) {
      drawTitle();
      return;
    }
    drawGround();
    drawPools();
    drawXpOrbs();
    drawEnemies();
    drawProjectiles();
    drawPlayer();
    drawHud();
    if (world.mode === STATE_LEVELUP) {
      drawLevelUp();
    }
    if (world.mode === STATE_ENDED) {
      drawEndScreen();
    }
  }

  // ---------------------------------------------------------- state contract
  function publishState() {
    window.__state = {
      mode: world.mode === STATE_LEVELUP ? 'running' : world.mode,
      alive: world.alive,
      kills: world.kills,
      level: world.level,
      elapsed: world.elapsed,
      weapons: weapons.map(w => weaponDef(w.id).name),
      enemies: world.enemies.length,
      player: { x: player.x, y: player.y },
      autoplay: !!world.autoplay,
      audio: { playing: AudioSys.isPlaying(), muted: AudioSys.isMuted() },
      passives: Object.keys(passiveLevels).map(id => PASSIVE_DATA.find(p => p.id === id).name),
      evolutions: [],
      ended: world.ended,
    };
  }

  // -------------------------------------------------------------- main loop
  function frame(now) {
    let dt = now - lastTime;
    lastTime = now;
    if (dt > 250) dt = 250;
    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      update(FIXED_DT);
      accumulator -= FIXED_DT;
    }
    render();
    publishState();
    requestAnimationFrame(frame);
  }

  if (AUTOPLAY) {
    setTimeout(() => {
      if (world.mode === STATE_TITLE) {
        AudioSys.start();
        startRun(true);
      }
    }, 500);
  }

  publishState();
  requestAnimationFrame(frame);
})();
