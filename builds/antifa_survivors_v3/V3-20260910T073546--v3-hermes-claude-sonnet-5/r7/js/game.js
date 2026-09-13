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
    bystanders: [], // neutral wandering crowd -- Nipster camouflage
    allies: [],     // Solidarity bloc / Flyer drop summoned/converted fighters
    nipsters: [],   // disguised-until-revealed enemies living among bystanders
    chests: [],     // dropped by elites; opening one is an evolution precondition
    waveIndex: 0,
    spawnQueue: [], // flattened list of {enemyId} spawn jobs for current wave
    spawnTimer: 0,
    time: 0,
    ended: false,
    levelUpChoices: [],
    stageIndex: 0,        // 0-based index into STAGE_DATA
    wavesClearedInStage: 0,
    boss: null,            // active boss instance, or null
    bossAmplifier: null,   // Der Redner's destructible sub-target, or null
    bossesSpawned: 0,
    bossesDefeated: 0,
    bossPending: false,    // waiting for current wave to clear before boss spawns
    damageNumbers: [],     // floating combat text
    hitParticles: [],      // small debris/spark bursts on hit/death/pickup
    shakeT: 0,              // remaining ms of active screen shake
    shakeMag: 0,            // current shake magnitude (px)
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
    auraCooldownBonus: 0, // Sound system: fraction of cooldown shaved off
  };

  const passiveLevels = {}; // id -> level
  const evolutions = []; // ids of unlocked evolutions (full evolution trigger system lands later; referenced here so Solidarity bloc's Mass mobilisation check is future-proof)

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
    paintbomb: 1.6, smokegrenade: 1.5, solidarity: 2.7, soundsystem: 1.9,
    flyerdrop: 1.4, flare: 2.4,
    steel_toecaps: 2, running_shoes: 2, black_bloc_mask: 1.8,
    affinity_group: 2, adrenaline: 2.2, spray_paint: 1.8,
  };

  function autoplayInput() {
    const bossActive = world.boss && !world.boss.dead;
    // If nothing hostile is nearby but a chest is visible and safe to reach,
    // go collect it -- chests are the evolution trigger item and autoplay
    // needs to actually pick them up to demonstrate the evolution system.
    if (world.enemies.length === 0 && !bossActive && !world.nipsters.some(n => n.revealed && !n.dead)) {
      if (world.chests.length > 0) {
        let nearestChest = null, ncd = Infinity;
        for (const c of world.chests) {
          const d = Math.hypot(c.x - player.x, c.y - player.y);
          if (d < ncd) { ncd = d; nearestChest = c; }
        }
        if (nearestChest) {
          const dx = nearestChest.x - player.x, dy = nearestChest.y - player.y;
          const len = Math.hypot(dx, dy) || 1;
          return { x: dx / len, y: dy / len };
        }
      }
      return { x: 0, y: 0 };
    }

    // Weapon "sweet spot": close enough that the bat/aoe weapons keep
    // tagging enemies, far enough that the player isn't eating contact
    // damage every tick. Kite within a band instead of fleeing forever --
    // a pure-flee policy would out-run every mob and never score a kill.
    const PANIC_DIST = 55;   // inside this: always retreat
    const ENGAGE_DIST = 130; // outside this: close the distance to fight
    const nearRadius = 260;

    // Treat revealed nipsters exactly like any other hostile for kiting
    // purposes -- the autoplay policy cannot see them while hidden (nor
    // should it; it has no more information than the player does). Once a
    // boss is on the field, prioritise it over the small stuff -- amplifier
    // and rank-and-file get engaged incidentally by AoE, but the fight is
    // won by damaging the boss.
    const threats = world.enemies.concat(world.nipsters.filter(n => n.revealed && !n.dead));
    if (bossActive && world.boss.introT <= 0) threats.push(world.boss);

    // find nearest enemy (prioritise ranged when that archetype exists)
    let nearest = null, nearestD = Infinity;
    let cx = 0, cy = 0, n = 0;
    for (const e of threats) {
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      const weight = e.ranged ? 1.6 : (e === world.boss ? 2.2 : 1);
      if (d < nearRadius) { cx += e.x * weight; cy += e.y * weight; n += weight; }
      let priority = e.ranged ? d - 400 : d; // ranged enemies feel "closer" so they're prioritised
      if (e === world.boss) priority -= 600; // strongly prioritise the boss once it's live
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
    // Emergency override: badly hurt and surrounded -- flee hard regardless
    // of the normal engage band, extending the panic radius so the policy
    // disengages before it dies instead of trading blows it can't afford.
    const emergency = player.hp > 0 && player.hp / player.maxHp < 0.25;
    const panicDist = emergency ? PANIC_DIST * 2.4 : PANIC_DIST;
    if (realD < panicDist) {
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
    const bat = weapons.find(x => x.id === 'bat');
    const batMaxed = bat && bat.level >= weaponDef('bat').maxLevel;
    const hasSteelToecaps = (passiveLevels.steel_toecaps || 0) > 0;
    world.levelUpChoices.forEach((c, i) => {
      let w = (UPGRADE_WEIGHTS[c.id] || 1) * (Math.random() * 0.3 + 0.85);
      // Strongly bias toward completing the bat+steel_toecaps evolution
      // combo -- it's the cheapest path (starting weapon, single passive)
      // and demonstrates the evolution system reliably within a bounded
      // autoplay session instead of leaving it to chance across 12 weapons.
      if (!evolutions.includes('sweep')) {
        if (c.kind === 'weapon_level' && c.id === 'bat') w *= hasSteelToecaps ? 4 : 2.2;
        if (c.kind === 'passive' && c.id === 'steel_toecaps') w *= batMaxed ? 4 : 2.2;
      }
      if (w > bestW) { bestW = w; best = i; }
    });
    return best;
  }

  // ------------------------------------------------------------ spawning
  function worldToScreen(x, y) {
    return { x: x - player.x + W / 2, y: y - player.y + H / 2 };
  }

  // -------------------------------------------------------------- juice
  // Screen shake, hit sparks, floating damage numbers, pickup pops. Purely
  // cosmetic -- never gates gameplay, just makes hits/deaths/pickups read.
  function triggerShake(mag, ms) {
    if (mag > world.shakeMag) world.shakeMag = mag;
    world.shakeT = Math.max(world.shakeT, ms);
  }

  function spawnHitParticles(x, y, color, count, speed) {
    // cap total particle count so a 30-enemy AoE tick doesn't spiral into a
    // frame-rate problem -- oldest particles get dropped first.
    if (world.hitParticles.length > 260) world.hitParticles.splice(0, world.hitParticles.length - 260);
    for (let i = 0; i < (count || 6); i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = (speed || 90) * (0.5 + Math.random() * 0.8);
      world.hitParticles.push({
        x, y, vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd,
        life: 260 + Math.random() * 160, maxLife: 420, color: color || '#ddd',
        size: 2 + Math.random() * 2.5,
      });
    }
  }

  function spawnDamageNumber(x, y, amount, opts) {
    if (world.damageNumbers.length > 60) world.damageNumbers.splice(0, world.damageNumbers.length - 60);
    opts = opts || {};
    world.damageNumbers.push({
      x, y: y - 10, value: Math.round(amount),
      life: 650, maxLife: 650,
      vy: -38, jitterX: (Math.random() - 0.5) * 18,
      crit: !!opts.crit, color: opts.color || (opts.crit ? '#ffe066' : '#fff'),
    });
  }

  function updateJuice(dtMs) {
    if (world.shakeT > 0) {
      world.shakeT -= dtMs;
      world.shakeMag *= 0.9; // decay even while active so a big hit doesn't ring forever
      if (world.shakeT <= 0) { world.shakeT = 0; world.shakeMag = 0; }
    }
    for (const p of world.hitParticles) {
      p.life -= dtMs;
      p.x += p.vx * (dtMs / 1000);
      p.y += p.vy * (dtMs / 1000);
      p.vx *= 0.92; p.vy *= 0.92;
    }
    world.hitParticles = world.hitParticles.filter(p => p.life > 0);
    for (const d of world.damageNumbers) {
      d.life -= dtMs;
      d.y += d.vy * (dtMs / 1000);
      d.vy *= 0.95;
    }
    world.damageNumbers = world.damageNumbers.filter(d => d.life > 0);
  }

  function spawnPositionRing(offset) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.max(W, H) / 2 + 60 + (offset || 0) + Math.random() * 80;
    return { x: player.x + Math.cos(angle) * dist, y: player.y + Math.sin(angle) * dist, angle };
  }

  function makeEnemy(defId, x, y, forceElite) {
    const def = enemyDef(defId);
    const isElite = forceElite || (!def.blockade && Math.random() < eliteChanceForWave(world.waveIndex));
    return {
      defId: def.id,
      x, y,
      hp: isElite ? def.hp * ELITE_CONFIG.hpMult : def.hp,
      maxHp: isElite ? def.hp * ELITE_CONFIG.hpMult : def.hp,
      speed: def.speed,
      damage: isElite ? def.damage * ELITE_CONFIG.damageMult : def.damage,
      radius: isElite ? def.radius + ELITE_CONFIG.radiusBonus : def.radius,
      xp: isElite ? def.xp * ELITE_CONFIG.xpMult : def.xp,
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
      elite: isElite,
    };
  }

  // ---------------------------------------------------------- bystanders
  function makeBystander(x, y) {
    return {
      x, y,
      hp: BYSTANDER_CONFIG.hp,
      maxHp: BYSTANDER_CONFIG.hp,
      radius: BYSTANDER_CONFIG.radius,
      wanderAngle: Math.random() * Math.PI * 2,
      wanderTimer: Math.random() * BYSTANDER_CONFIG.wanderChangeIntervalMs,
      dead: false,
    };
  }

  function spawnBystanderNearPlayer() {
    const angle = Math.random() * Math.PI * 2;
    const dist = 60 + Math.random() * Math.max(W, H) * 0.5;
    world.bystanders.push(makeBystander(player.x + Math.cos(angle) * dist, player.y + Math.sin(angle) * dist));
  }

  function updateBystanders(dtMs) {
    // Maintain a target population -- top up when the crowd thins out from
    // conversion (Nipster) or incidental AoE splash.
    const target = bystanderTargetCount(world.waveIndex);
    while (world.bystanders.length < target) spawnBystanderNearPlayer();

    for (const b of world.bystanders) {
      b.wanderTimer -= dtMs;
      if (b.wanderTimer <= 0) {
        b.wanderAngle = Math.random() * Math.PI * 2;
        b.wanderTimer = BYSTANDER_CONFIG.wanderChangeIntervalMs * (0.6 + Math.random() * 0.8);
      }
      b.x += Math.cos(b.wanderAngle) * BYSTANDER_CONFIG.speed * (dtMs / 1000);
      b.y += Math.sin(b.wanderAngle) * BYSTANDER_CONFIG.speed * (dtMs / 1000);
      // despawn stragglers that wander too far from the player to matter
      const d = Math.hypot(b.x - player.x, b.y - player.y);
      if (d > Math.max(W, H) * 1.2) b.dead = true;
    }
    world.bystanders = world.bystanders.filter(b => !b.dead);
  }

  // ------------------------------------------------------------- nipsters
  function makeNipster(x, y) {
    const def = enemyDef('nipster');
    return {
      x, y,
      hp: def.hp,
      maxHp: def.hp,
      radius: def.radius,
      damage: def.damage,
      contactCooldown: 0,
      contactCooldownMax: def.contactCooldown,
      revealed: false,
      revealTimer: def.revealTimerMax * (0.5 + Math.random() * 0.5),
      wanderAngle: Math.random() * Math.PI * 2,
      wanderTimer: BYSTANDER_CONFIG.wanderChangeIntervalMs,
      knockbackX: 0, knockbackY: 0,
      hitFlash: 0,
      stunT: 0,
      dead: false,
    };
  }

  function updateNipsters(dtMs) {
    const def = enemyDef('nipster');
    for (const n of world.nipsters) {
      if (n.dead) continue;
      if (n.hitFlash > 0) n.hitFlash -= dtMs;
      const dx = player.x - n.x, dy = player.y - n.y;
      const dist = Math.hypot(dx, dy) || 1;

      if (!n.revealed) {
        // Hidden phase: wanders exactly like a bystander so it reads as one.
        n.revealTimer -= dtMs;
        if (dist < def.revealRadius || n.revealTimer <= 0) {
          n.revealed = true;
          n.revealFlashT = 400; // brief visual "unmasking" beat
          AudioSys.blip(500, 0.1, 'sawtooth');
        } else {
          n.wanderTimer -= dtMs;
          if (n.wanderTimer <= 0) {
            n.wanderAngle = Math.random() * Math.PI * 2;
            n.wanderTimer = BYSTANDER_CONFIG.wanderChangeIntervalMs;
          }
          n.x += Math.cos(n.wanderAngle) * def.disguisedSpeed * (dtMs / 1000);
          n.y += Math.sin(n.wanderAngle) * def.disguisedSpeed * (dtMs / 1000);

          // Left alone long enough near a bystander: converts them into a
          // hostile skinhead-equivalent. This is Flyer drop's mirror image --
          // recruitment running the other direction.
          for (const b of world.bystanders) {
            if (b.dead) continue;
            const bd = Math.hypot(b.x - n.x, b.y - n.y);
            if (bd < def.convertRadius && Math.random() < def.convertChance * (dtMs / 16.7)) {
              b.dead = true;
              world.enemies.push(makeEnemy('skinhead', b.x, b.y));
              world.nipsterConversions = (world.nipsterConversions || 0) + 1;
            }
          }
        }
        continue;
      }

      // Revealed phase: fast, hostile, chases exactly like a normal melee enemy.
      if (n.revealFlashT > 0) n.revealFlashT -= dtMs;
      if (n.stunT > 0) n.stunT -= dtMs;
      let mx = 0, my = 0;
      if (n.stunT <= 0) {
        mx = (dx / dist) * def.speed * (dtMs / 1000);
        my = (dy / dist) * def.speed * (dtMs / 1000);
      }
      if (Math.abs(n.knockbackX) > 1 || Math.abs(n.knockbackY) > 1) {
        mx += n.knockbackX * (dtMs / 1000);
        my += n.knockbackY * (dtMs / 1000);
        n.knockbackX *= 0.85; n.knockbackY *= 0.85;
      }
      n.x += mx; n.y += my;
      if (n.contactCooldown > 0) n.contactCooldown -= dtMs;
      const pd = Math.hypot(n.x - player.x, n.y - player.y);
      if (pd < n.radius + player.radius && n.contactCooldown <= 0) {
        n.contactCooldown = n.contactCooldownMax;
        if (player.invuln <= 0) {
          player.hp -= n.damage * (1 - Math.min(0.5, player.armour * 0.05));
          player.invuln = 400;
          triggerShake(3, 90);
          AudioSys.blip(60, 0.12, 'square');
          if (player.hp <= 0) { player.hp = 0; endRun(); }
        }
      }
    }
    world.bystanders = world.bystanders.filter(b => !b.dead);
    world.nipsters = world.nipsters.filter(n => !n.dead);
  }

  function damageNipster(n, dmg) {
    n.hp -= dmg;
    n.hitFlash = 100;
    spawnDamageNumber(n.x, n.y, dmg);
    spawnHitParticles(n.x, n.y, '#cc99cc', 4, 80);
    if (!n.revealed) {
      // Any damage instantly unmasks it -- getting hit is itself an act.
      n.revealed = true;
      n.revealFlashT = 400;
    }
    if (n.hp <= 0 && !n.dead) {
      n.dead = true;
      world.kills++;
      spawnXpOrb(n.x, n.y, enemyDef('nipster').xp);
      spawnHitParticles(n.x, n.y, '#cc99cc', 12, 140);
      AudioSys.blip(90, 0.08, 'sawtooth');
    }
  }

  // ----------------------------------------------------------------- allies
  function spawnAlly(x, y, opts) {
    world.allies.push({
      x, y,
      hp: opts.hp, maxHp: opts.hp,
      speed: opts.speed,
      damage: opts.damage,
      radius: 13,
      life: opts.lifetime, // Infinity once Mass mobilisation is active
      attackCooldown: 0,
      source: opts.source, // 'solidarity' | 'flyer'
      dead: false,
    });
  }

  function updateAllies(dtMs) {
    const hasMassMobilisation = evolutions.includes('mass_mobilisation');
    for (const a of world.allies) {
      if (a.dead) continue;
      if (!hasMassMobilisation && a.life !== Infinity) {
        a.life -= dtMs;
        if (a.life <= 0) { a.dead = true; continue; }
      }
      // Target nearest enemy (allies also engage nipsters once revealed).
      let target = nearestEnemy(a.x, a.y);
      let nd = target ? Math.hypot(target.x - a.x, target.y - a.y) : Infinity;
      for (const n of world.nipsters) {
        if (n.dead || !n.revealed) continue;
        const d = Math.hypot(n.x - a.x, n.y - a.y);
        if (d < nd) { nd = d; target = n; }
      }
      if (target) {
        const dx = target.x - a.x, dy = target.y - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        const engageRange = a.radius + (target.radius || 14) + 6;
        if (dist > engageRange) {
          a.x += (dx / dist) * a.speed * (dtMs / 1000);
          a.y += (dy / dist) * a.speed * (dtMs / 1000);
        } else {
          a.attackCooldown -= dtMs;
          if (a.attackCooldown <= 0) {
            a.attackCooldown = 500;
            // Damage scales with how many allies are currently alive --
            // the whole point of a "bloc" over a lone fighter.
            const liveCount = world.allies.filter(al => !al.dead).length;
            const scaledDmg = a.damage * (1 + (liveCount - 1) * 0.25) * player.damageMult;
            if (typeof target.dead === 'boolean' && world.nipsters.includes(target)) {
              damageNipster(target, scaledDmg);
            } else {
              damageEnemy(target, scaledDmg);
            }
          }
        }
      } else {
        // no target: drift back toward the player so they don't get stranded
        const dx = player.x - a.x, dy = player.y - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist > 80) {
          a.x += (dx / dist) * a.speed * (dtMs / 1000);
          a.y += (dy / dist) * a.speed * (dtMs / 1000);
        }
      }
    }
    world.allies = world.allies.filter(a => !a.dead);
  }

  // -------------------------------------------------------- Sound system aura
  function updateSoundSystemAura() {
    const w = weapons.find(w => w.id === 'soundsystem');
    if (!w) { player.auraCooldownBonus = 0; return; }
    const stats = weaponLevelStats('soundsystem', w.level);
    const radius = stats.radius * player.areaMult;
    w.auraRadius = radius;
    const d = Math.hypot(player.x - player.x, player.y - player.y); // player is always the center
    player.auraCooldownBonus = stats.cooldownReduction; // player always benefits, they're the source
    // allies inside the radius also get faster attacks via a per-ally flag
    for (const a of world.allies) {
      const ad = Math.hypot(a.x - player.x, a.y - player.y);
      a.soundBoosted = ad < radius;
    }
  }

  // -------------------------------------------------------------- Flyer drop
  function tryFlyerDropConvert(defeatedEnemy, defId) {
    const w = weapons.find(w => w.id === 'flyerdrop');
    if (!w) return;
    const stats = weaponLevelStats('flyerdrop', w.level);
    const def = enemyDef(defId);
    if (!def || def.hp > stats.maxHpEligible) return;
    if (Math.random() > stats.chance) return;
    spawnAlly(defeatedEnemy.x, defeatedEnemy.y, {
      hp: def.hp * 1.4, speed: def.speed || 120,
      damage: stats.allyDamage, lifetime: stats.lifetime, source: 'flyer',
    });
    AudioSys.blip(700, 0.12, 'triangle');
  }

  // ------------------------------------------------------------------ bosses
  function spawnBoss(bossId) {
    const def = bossDef(bossId);
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.max(W, H) / 2 + 100;
    const x = player.x + Math.cos(angle) * dist;
    const y = player.y + Math.sin(angle) * dist;
    world.boss = {
      defId: bossId,
      x, y,
      hp: def.hp, maxHp: def.hp,
      speed: def.speed, damage: def.damage,
      radius: def.radius,
      contactCooldown: 0, contactCooldownMax: def.contactCooldown,
      knockbackX: 0, knockbackY: 0,
      hitFlash: 0, stunT: 0,
      spawnTimer: def.spawnIntervalMs || 0,       // Der Redner
      buffTimer: def.buffAura ? def.buffAura.intervalMs : 0, // Die Funktionärin
      buffActiveT: 0,
      repositionTimer: def.repositionCooldownMs || 0,
      dead: false,
      introT: 1200, // brief podium "arrives" beat before it starts acting
    };
    if (def.amplifier) {
      world.bossAmplifier = {
        hp: def.amplifier.hp, maxHp: def.amplifier.hp,
        radius: def.amplifier.radius,
        offsetDist: def.amplifier.offsetDist,
        hitFlash: 0,
        dead: false,
      };
    } else {
      world.bossAmplifier = null;
    }
    world.bossesSpawned++;
    world.bossPending = false;
    AudioSys.onBossSpawn();
  }

  function updateBoss(dtMs) {
    if (world.bossPending) {
      world.bossSpawnTimer -= dtMs;
      if (world.bossSpawnTimer <= 0) {
        const stage = STAGE_DATA[world.stageIndex];
        spawnBoss(stage.bossId);
      }
      return;
    }
    if (!world.boss) return;
    const boss = world.boss;
    const def = bossDef(boss.defId);

    if (boss.introT > 0) {
      boss.introT -= dtMs;
      return; // boss stands still while it "arrives" at the podium
    }

    if (boss.stunT > 0) boss.stunT -= dtMs;
    if (boss.hitFlash > 0) boss.hitFlash -= dtMs;
    if (boss.contactCooldown > 0) boss.contactCooldown -= dtMs;

    // amplifier stays glued near the boss (its podium rig)
    if (world.bossAmplifier && !world.bossAmplifier.dead) {
      const amp = world.bossAmplifier;
      amp.x = boss.x + def.amplifier.offsetDist;
      amp.y = boss.y - 10;
      if (amp.hitFlash > 0) amp.hitFlash -= dtMs;
    }

    // Der Redner: periodically calls in a reinforcement wave WHILE the
    // amplifier still stands. Destroying the amplifier permanently halts
    // this -- a real mechanic gate, not just flavour.
    if (def.spawnWaveEnemyIds) {
      const amplifierAlive = world.bossAmplifier && !world.bossAmplifier.dead;
      if (amplifierAlive) {
        boss.spawnTimer -= dtMs;
        if (boss.spawnTimer <= 0) {
          boss.spawnTimer = def.spawnIntervalMs;
          for (let i = 0; i < def.spawnWaveCount; i++) {
            const enemyId = def.spawnWaveEnemyIds[i % def.spawnWaveEnemyIds.length];
            const a = Math.random() * Math.PI * 2;
            const d = 60 + Math.random() * 60;
            world.enemies.push(makeEnemy(enemyId, boss.x + Math.cos(a) * d, boss.y + Math.sin(a) * d));
          }
          AudioSys.blip(200, 0.2, 'sawtooth');
        }
      }
    }

    // Die Funktionärin: buffs the existing wave in a radius around herself
    // periodically, and yanks the wave toward the player on a separate
    // cooldown so kiting doesn't trivially win the fight.
    if (def.buffAura) {
      if (boss.buffActiveT > 0) {
        boss.buffActiveT -= dtMs;
        for (const e of world.enemies) {
          if (e.dead) continue;
          const d = Math.hypot(e.x - boss.x, e.y - boss.y);
          if (d < def.buffAura.radius) {
            e._funktionaerinBuffed = true;
          }
        }
      } else {
        for (const e of world.enemies) e._funktionaerinBuffed = false;
      }
      boss.buffTimer -= dtMs;
      if (boss.buffTimer <= 0) {
        boss.buffTimer = def.buffAura.intervalMs;
        boss.buffActiveT = def.buffAura.durationMs;
        AudioSys.blip(500, 0.15, 'triangle');
      }
    }
    if (def.repositionCooldownMs) {
      boss.repositionTimer -= dtMs;
      if (boss.repositionTimer <= 0) {
        boss.repositionTimer = def.repositionCooldownMs;
        // pull the whole live wave toward the player's current position
        for (const e of world.enemies) {
          if (e.dead) continue;
          const dx = player.x - e.x, dy = player.y - e.y;
          const d = Math.hypot(dx, dy) || 1;
          e.knockbackX += (dx / d) * def.repositionPullStrength;
          e.knockbackY += (dy / d) * def.repositionPullStrength;
        }
        AudioSys.blip(150, 0.25, 'sawtooth');
        world.particles.push({ type: 'flare', x: boss.x, y: boss.y, t: 300, maxT: 300 });
      }
    }

    // movement + contact damage, same shape as a regular enemy
    const dx = player.x - boss.x, dy = player.y - boss.y;
    const dist = Math.hypot(dx, dy) || 1;
    let mx = 0, my = 0;
    if (boss.stunT <= 0) {
      mx = (dx / dist) * boss.speed * (dtMs / 1000);
      my = (dy / dist) * boss.speed * (dtMs / 1000);
    }
    if (Math.abs(boss.knockbackX) > 1 || Math.abs(boss.knockbackY) > 1) {
      mx += boss.knockbackX * (dtMs / 1000) * 0.3; // bosses resist knockback partially
      my += boss.knockbackY * (dtMs / 1000) * 0.3;
      boss.knockbackX *= 0.85; boss.knockbackY *= 0.85;
    }
    boss.x += mx; boss.y += my;

    const pd = Math.hypot(boss.x - player.x, boss.y - player.y);
    if (pd < boss.radius + player.radius && boss.contactCooldown <= 0) {
      boss.contactCooldown = boss.contactCooldownMax;
      if (player.invuln <= 0) {
        player.hp -= boss.damage * (1 - Math.min(0.5, player.armour * 0.05));
        player.invuln = 400;
        triggerShake(6, 150);
        AudioSys.blip(60, 0.15, 'square');
        if (player.hp <= 0) { player.hp = 0; endRun(); }
      }
    }
  }

  function damageBoss(dmg) {
    const boss = world.boss;
    if (!boss || boss.dead) return;
    boss.hp -= dmg;
    boss.hitFlash = 100;
    spawnDamageNumber(boss.x, boss.y, dmg, { crit: dmg > 30 });
    spawnHitParticles(boss.x, boss.y, bossDef(boss.defId).color, 4, 70);
    triggerShake(3, 90);
    if (boss.hp <= 0) {
      boss.dead = true;
      world.bossesDefeated++;
      world.kills++;
      spawnXpOrb(boss.x, boss.y, bossDef(boss.defId).xp);
      spawnHitParticles(boss.x, boss.y, bossDef(boss.defId).color, 40, 220);
      triggerShake(18, 500);
      AudioSys.onBossDefeat();
      world.boss = null;
      world.bossAmplifier = null;
      advanceStage();
    }
  }

  function damageAmplifier(dmg) {
    const amp = world.bossAmplifier;
    if (!amp || amp.dead) return;
    amp.hp -= dmg;
    amp.hitFlash = 100;
    spawnDamageNumber(amp.x, amp.y, dmg);
    if (amp.hp <= 0) {
      amp.dead = true;
      spawnHitParticles(amp.x, amp.y, '#4ad0ff', 20, 160);
      triggerShake(8, 250);
      AudioSys.blip(400, 0.3, 'sawtooth');
    }
  }

  function advanceStage() {
    world.stageIndex++;
    if (world.stageIndex >= STAGE_DATA.length) {
      // final boss down -- the run is completable, and this is completing it.
      world.mode = STATE_ENDED;
      world.alive = true;
      world.ended = 'victory';
      AudioSys.onBossDefeat();
      return;
    }
    world.wavesClearedInStage = 0;
    // waveIndex deliberately NOT reset here -- it drives the wave-density
    // curve (waveEnemyCount / waveSpawnIntervalMs / eliteChanceForWave) and
    // must keep climbing across districts, otherwise clearing a boss would
    // undo the whole difficulty ramp and district 2 would feel easier than
    // the end of district 1.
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
    } else if (job.formation === 'disguised') {
      // Nipster: spawns hidden IN the visible bystander crowd (near the
      // player's current viewport), not off-screen like a normal threat --
      // its whole gimmick is being close enough to look like a civilian.
      for (let i = 0; i < job.count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 80 + Math.random() * Math.min(W, H) * 0.4;
        const x = player.x + Math.cos(angle) * dist;
        const y = player.y + Math.sin(angle) * dist;
        world.nipsters.push(makeNipster(x, y));
      }
    } else {
      const p = spawnPositionRing(0);
      world.enemies.push(makeEnemy(job.enemyId, p.x, p.y));
    }
  }

  function updateSpawning(dt) {
    // Boss fights suspend normal wave spawning entirely -- no wave-density
    // mob spam while a boss is active, the fight is the encounter.
    if (world.boss || world.bossPending) return;

    if (world.spawnQueue.length === 0 && world.enemies.length === 0) {
      const stage = STAGE_DATA[world.stageIndex];
      if (world.wavesClearedInStage >= stage.wavesPerStage) {
        // Wave quota for this district cleared -- summon the district boss
        // instead of another wave. Give the player a beat to breathe first.
        world.bossPending = true;
        world.bossSpawnTimer = 900;
        return;
      }
      world.wavesClearedInStage++;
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
        spawnHitParticles(orb.x, orb.y, '#e8d84a', 3, 50);
        AudioSys.blip(700, 0.04, 'sine');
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

    // Guarantee an evolution-relevant option surfaces once its weapon/passive
    // pair is in progress toward maxed, so completing an evolution isn't
    // gated on random luck across a 15+ item pool. Genre standard: VS itself
    // biases chest/level offers toward evolution-eligible items.
    for (const evo of EVOLUTION_DATA) {
      if (evolutions.includes(evo.id)) continue;
      const w = weapons.find(w => w.id === evo.requires.weapon);
      if (!w) continue;
      const def = weaponDef(w.id);
      const passiveLvl = passiveLevels[evo.requires.passive] || 0;
      let forced = null;
      if (w.level < def.maxLevel) {
        forced = { kind: 'weapon_level', id: w.id, label: `${def.name} -> Lv${w.level + 1}`, desc: def.desc };
      } else if (passiveLvl === 0) {
        const pdef = PASSIVE_DATA.find(p => p.id === evo.requires.passive);
        forced = { kind: 'passive', id: pdef.id, label: `${pdef.name} (Lv1)`, desc: pdef.desc };
      }
      if (forced && !picks.some(p => p.kind === forced.kind && p.id === forced.id)) {
        picks[picks.length - 1] = forced;
        break; // only force one slot per level-up to keep real variety
      }
    }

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
      // Banner (orbit), Megaphone (aura), Sound system (aura) and Flyer drop
      // (passive proc on kill) are continuous/passive effects, not discrete
      // cooldown-fired projectiles -- driven every frame or hooked into the
      // kill event instead of the fire/cooldown cycle below.
      if (w.id === 'banner' || w.id === 'megaphone' || w.id === 'soundsystem' || w.id === 'flyerdrop') continue;
      if (w.cooldownRemaining > 0) w.cooldownRemaining -= dtMs;
      if (w.swingT > 0) w.swingT -= dtMs;
      if (w.cooldownRemaining <= 0) {
        fireWeapon(w);
        const stats = weaponLevelStats(w.id, w.level);
        w.cooldownRemaining = stats.cooldown * player.cooldownMult * (1 - player.auraCooldownBonus);
      }
    }
    updateProjectiles(dtMs);
    updatePools(dtMs);
    updateOrbitWeapon(dtMs);
    updateAuraWeapon(dtMs);
    updateEnemyProjectiles(dtMs);
    updateSoundSystemAura();
  }

  function nearestEnemy(fromX, fromY, excludeSet) {
    let best = null, bestD = Infinity;
    for (const e of world.enemies) {
      if (excludeSet && excludeSet.has(e)) continue;
      const d = Math.hypot(e.x - fromX, e.y - fromY);
      if (d < bestD) { bestD = d; best = e; }
    }
    for (const n of world.nipsters) {
      if (n.dead || !n.revealed) continue; // hidden nipsters aren't valid targets
      if (excludeSet && excludeSet.has(n)) continue;
      const d = Math.hypot(n.x - fromX, n.y - fromY);
      if (d < bestD) { bestD = d; best = n; }
    }
    if (world.boss && !world.boss.dead && world.boss.introT <= 0) {
      const d = Math.hypot(world.boss.x - fromX, world.boss.y - fromY);
      if (d < bestD) { bestD = d; best = world.boss; }
    }
    if (world.bossAmplifier && !world.bossAmplifier.dead) {
      const amp = world.bossAmplifier;
      const d = Math.hypot(amp.x - fromX, amp.y - fromY);
      if (d < bestD) { bestD = d; best = amp; }
    }
    return best;
  }

  // All hostile, hittable targets right now: live enemies plus any revealed
  // (unmasked) nipsters, the active boss, and its amplifier sub-target if
  // present. Hidden nipsters are deliberately excluded -- weapons cannot
  // auto-target something the player hasn't identified as hostile yet.
  function allHostileTargets() {
    const list = world.enemies.filter(e => !e.dead);
    for (const n of world.nipsters) {
      if (!n.dead && n.revealed) list.push(n);
    }
    if (world.boss && !world.boss.dead && world.boss.introT <= 0) list.push(world.boss);
    if (world.bossAmplifier && !world.bossAmplifier.dead) list.push(world.bossAmplifier);
    return list;
  }
  function applyDamageToTarget(target, dmg) {
    if (target === world.boss) damageBoss(dmg);
    else if (target === world.bossAmplifier) damageAmplifier(dmg);
    else if (world.nipsters.includes(target)) damageNipster(target, dmg);
    else damageEnemy(target, dmg);
  }

  function fireWeapon(w) {
    const stats = weaponLevelStats(w.id, w.level);
    if (w.id === 'bat') {
      w.swingT = 180;
      const evolved = evolutions.includes('sweep');
      const evoMod = evolved ? EVOLUTION_DATA.find(e => e.id === 'sweep').modifiers : null;
      const range = stats.range * player.areaMult;
      const arcRad = ((evolved ? evoMod.arcOverride : stats.arc) * Math.PI) / 180;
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
      const dmg = stats.damage * player.damageMult * (evolved ? evoMod.damageMult : 1);
      let hitAny = false;
      for (const e of allHostileTargets()) {
        const dx = e.x - player.x, dy = e.y - player.y;
        const dist = Math.hypot(dx, dy);
        if (dist > range + e.radius) continue;
        const angleToE = Math.atan2(dy, dx);
        let diff = angleToE - facingAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) <= arcRad / 2) {
          applyDamageToTarget(e, dmg);
          const kb = stats.knockback;
          const len = dist || 1;
          e.knockbackX = (e.knockbackX || 0) + (dx / len) * kb;
          e.knockbackY = (e.knockbackY || 0) + (dy / len) * kb;
          if (evolved) e.stunT = Math.max(e.stunT || 0, evoMod.stunMs);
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
        destX, destY, t: 0, flightTime: 500, stats, throwAngle: angle,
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
    } else if (w.id === 'solidarity') {
      const liveCount = world.allies.filter(a => a.source === 'solidarity' && !a.dead).length;
      if (liveCount < stats.maxAllies) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 40 + Math.random() * 30;
        spawnAlly(player.x + Math.cos(angle) * dist, player.y + Math.sin(angle) * dist, {
          hp: stats.allyHp, speed: stats.allySpeed, damage: stats.allyDamage,
          lifetime: stats.lifetime, source: 'solidarity',
        });
        AudioSys.blip(400, 0.15, 'triangle');
      }
    } else if (w.id === 'flare') {
      // Strikes random enemies anywhere on screen -- not limited to nearby
      // range, unlike every other weapon; picks from the full live roster
      // (including an active boss/amplifier).
      const pool = allHostileTargets();
      const dmg = stats.damage * player.damageMult;
      for (let i = 0; i < stats.strikeCount && pool.length > 0; i++) {
        const idx = Math.floor(Math.random() * pool.length);
        const target = pool.splice(idx, 1)[0];
        applyDamageToTarget(target, dmg);
        world.particles.push({ type: 'flare', x: target.x, y: target.y, t: 260, maxT: 260 });
      }
      AudioSys.blip(900, 0.1, 'square');
    }
  }

  function updateProjectiles(dtMs) {
    for (const p of world.projectiles) {
      if (p.type === 'brick') {
        p.x += p.vx * (dtMs / 1000);
        p.y += p.vy * (dtMs / 1000);
        p.life -= dtMs;
        for (const e of allHostileTargets()) {
          if (p.hitSet.has(e)) continue;
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (d < e.radius + p.radius) {
            applyDamageToTarget(e, p.damage);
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
          spawnBurningPool(p.destX, p.destY, p.stats, p.throwAngle);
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
        p.t = (p.t || 0) + dtMs;
        for (const e of allHostileTargets()) {
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (d < e.radius + 12) {
            const lastHit = (p.hitCooldowns.get(e)) || -9999;
            if (p.t - lastHit > 250) {
              applyDamageToTarget(e, p.damage);
              p.hitCooldowns.set(e, p.t);
              AudioSys.blip(180, 0.04, 'square');
            }
          }
        }
      }
    }
    world.projectiles = world.projectiles.filter(p => !p.dead);
  }

  function spawnBurningPool(x, y, stats, throwAngle) {
    const evolved = evolutions.includes('firewall');
    if (!evolved) {
      world.pools.push({
        type: 'burn',
        x, y, radius: stats.poolRadius * player.areaMult,
        tickDamage: stats.tickDamage * player.damageMult,
        tickInterval: stats.tickInterval, tickTimer: 0,
        life: stats.duration,
      });
      return;
    }
    // Firewall: a burning LINE rather than a single pool -- lay several
    // scorch segments along the throw direction, all sharing the same
    // lifetime/tick rules as the base pool but with a damage bump.
    const mod = EVOLUTION_DATA.find(e => e.id === 'firewall').modifiers;
    const angle = throwAngle || 0;
    const perpAngle = angle + Math.PI / 2;
    for (let i = 0; i < mod.lineSegments; i++) {
      const off = (i - (mod.lineSegments - 1) / 2) * mod.segmentSpacing;
      world.pools.push({
        type: 'burn',
        x: x + Math.cos(perpAngle) * off,
        y: y + Math.sin(perpAngle) * off,
        radius: stats.poolRadius * player.areaMult * 0.8,
        tickDamage: stats.tickDamage * player.damageMult * mod.damageMult,
        tickInterval: stats.tickInterval, tickTimer: 0,
        life: stats.duration,
      });
    }
  }

  // -------------------------------------------------------- orbit (Banner)
  function updateOrbitWeapon(dtMs) {
    const w = weapons.find(w => w.id === 'banner');
    if (!w) return;
    const stats = weaponLevelStats('banner', w.level);
    const evolved = evolutions.includes('bloc_formation');
    const mod = evolved ? EVOLUTION_DATA.find(e => e.id === 'bloc_formation').modifiers : null;
    const orbitSpeed = stats.orbitSpeed * (evolved ? mod.orbitSpeedMult : 1);
    player.orbitAngle += orbitSpeed * (dtMs / 1000);
    if (!w.hitCooldowns) w.hitCooldowns = new Map();
    const t = (w._t = (w._t || 0) + dtMs);
    const count = evolved ? mod.countOverride : stats.count;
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
    const evolved = evolutions.includes('sound_cannon');
    const mod = evolved ? EVOLUTION_DATA.find(e => e.id === 'sound_cannon').modifiers : null;
    w._tickTimer = (w._tickTimer || 0) - dtMs;
    w._staggerTimer = (w._staggerTimer || 0) - dtMs;
    const radius = stats.radius * player.areaMult * (evolved ? mod.radiusMult : 1);
    w.auraRadius = radius; // for rendering / state
    const doTick = w._tickTimer <= 0;
    const staggerInterval = stats.staggerInterval * (evolved ? mod.staggerIntervalMult : 1);
    const doStagger = w._staggerTimer <= 0;
    if (doTick) w._tickTimer = stats.tickInterval;
    if (doStagger) w._staggerTimer = staggerInterval;
    if (!doTick && !doStagger) return;
    const dmg = stats.tickDamage * player.damageMult * (evolved ? mod.tickDamageMult : 1);
    const staggerForce = stats.staggerForce * (evolved ? mod.staggerForceMult : 1);
    for (const e of world.enemies) {
      if (e.dead) continue;
      const dx = e.x - player.x, dy = e.y - player.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < radius + e.radius) {
        if (doTick) damageEnemy(e, dmg);
        if (doStagger) {
          e.stunT = Math.max(e.stunT, evolved ? 500 : 180);
          e.knockbackX += (dx / d) * staggerForce;
          e.knockbackY += (dy / d) * staggerForce;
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
          triggerShake(2, 70);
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
    const enemyColor = enemyDef(e.defId) ? enemyDef(e.defId).color : '#ccc';
    spawnDamageNumber(e.x, e.y, dmg, { crit: e.elite });
    spawnHitParticles(e.x, e.y, enemyColor, e.elite ? 6 : 3, 75);
    if (dmg >= 24) triggerShake(Math.min(6, dmg / 8), 100); // heavy hits nudge the camera
    if (e.hp <= 0 && !e.dead) {
      e.dead = true;
      world.kills++;
      spawnXpOrb(e.x, e.y, e.xp);
      spawnHitParticles(e.x, e.y, enemyColor, e.elite ? 22 : 9, 130);
      AudioSys.blip(90, 0.08, 'sawtooth');
      tryFlyerDropConvert(e, e.defId);
      if (e.elite) {
        spawnChest(e.x, e.y);
        triggerShake(6, 180);
        AudioSys.blip(300, 0.2, 'triangle');
      }
    }
  }

  // ------------------------------------------------------------------ chests
  function spawnChest(x, y) {
    world.chests.push({ x, y, t: 0, dead: false });
  }

  function updateChests(dtMs) {
    for (const c of world.chests) {
      c.t += dtMs;
      const d = Math.hypot(c.x - player.x, c.y - player.y);
      if (d < player.radius + 16) {
        c.dead = true;
        spawnHitParticles(c.x, c.y, '#ffe066', 16, 130);
        triggerShake(4, 150);
        openChest();
      }
    }
    world.chests = world.chests.filter(c => !c.dead);
  }

  // Evolution trigger: a maxed weapon + its paired passive held + a chest
  // opened. Checked on every chest pickup against every not-yet-unlocked
  // evolution in EVOLUTION_DATA -- data-driven, not hardcoded per weapon.
  function openChest() {
    AudioSys.blip(500, 0.2, 'sine');
    world.chestsOpened = (world.chestsOpened || 0) + 1;
    let unlockedAny = false;
    for (const evo of EVOLUTION_DATA) {
      if (evolutions.includes(evo.id)) continue;
      const w = weapons.find(w => w.id === evo.requires.weapon);
      if (!w) continue;
      const def = weaponDef(w.id);
      if (w.level < def.maxLevel) continue;
      const passiveLevel = passiveLevels[evo.requires.passive] || 0;
      if (passiveLevel <= 0) continue;
      // preconditions met -- evolve.
      evolutions.push(evo.id);
      unlockedAny = true;
      AudioSys.onLevelUp(); // reuse the level-up stinger for the evolve moment
      world.evolveFlashT = 1400;
      world.evolveFlashName = evo.name;
    }
    if (!unlockedAny) {
      // Nothing to evolve yet -- still give a small heal/XP nudge so opening
      // a chest is never wasted, genre standard for "no valid evolution" chests.
      gainXp(Math.max(3, Math.floor(world.xpNeeded * 0.15)));
    }
  }

  // -------------------------------------------------------------- update
  const FIXED_DT = 1000 / 60;
  let accumulator = 0;
  let lastTime = performance.now();
  let clockMs = 0; // always-ticking clock (unlike world.time, which freezes on the title screen)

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
    world.bystanders = [];
    world.allies = [];
    world.nipsters = [];
    world.nipsterConversions = 0;
    world.chests = [];
    world.chestsOpened = 0;
    world.evolveFlashT = 0;
    world.evolveFlashName = '';
    world.waveIndex = 0;
    world.spawnQueue = waveComposition(0);
    world.spawnTimer = 300;
    world.ended = false;
    world.autoplay = autoplay;
    world.levelUpChoices = [];
    world.stageIndex = 0;
    world.wavesClearedInStage = 0;
    world.boss = null;
    world.bossAmplifier = null;
    world.bossesSpawned = 0;
    world.bossesDefeated = 0;
    world.bossPending = false;
    world.bossSpawnTimer = 0;
    world.damageNumbers = [];
    world.hitParticles = [];
    world.shakeT = 0;
    world.shakeMag = 0;
    player.x = 0; player.y = 0;
    player.hp = player.maxHp;
    player.invuln = 0;
    player.damageMult = 1; player.speedMult = 1; player.armour = 0;
    player.amount = 0; player.cooldownMult = 1; player.areaMult = 1;
    player.slowT = 0; player.slowMult = 1; player.orbitAngle = 0;
    player.auraCooldownBonus = 0;
    for (const k in passiveLevels) delete passiveLevels[k];
    evolutions.length = 0;
    weapons.length = 0;
    addWeapon('bat');
    for (let i = 0; i < bystanderTargetCount(0); i++) spawnBystanderNearPlayer();
    AudioSys.start();
  }

  function resetToTitle() {
    world.mode = STATE_TITLE;
  }

  function endRun() {
    world.mode = STATE_ENDED;
    world.alive = false;
    world.ended = 'death';
    triggerShake(12, 400);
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
    updateBystanders(dtMs);
    updateNipsters(dtMs);
    updateAllies(dtMs);
    updateChests(dtMs);
    updateBoss(dtMs);
    updateJuice(dtMs);

    // enemies -- pass 1: compute buff auras from Suit enemies (buffs nearby
    // enemies' speed/damage; Suits themselves never attack) and from Die
    // Funktionärin's periodic coordination pulse if her fight is active.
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
    if (world.boss && !world.boss.dead) {
      const bdef = bossDef(world.boss.defId);
      if (bdef.buffAura) {
        for (const e of world.enemies) {
          if (e.dead || !e._funktionaerinBuffed) continue;
          e._speedBuff = Math.max(e._speedBuff, bdef.buffAura.speedMult);
          e._damageMult = Math.max(e._damageMult, bdef.buffAura.damageMult);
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
          triggerShake(2, 80);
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

    if (world.evolveFlashT > 0) world.evolveFlashT -= dtMs;
  }

  // -------------------------------------------------------------- render
  function drawTitle() {
    // Base backdrop with a soft radial vignette -- reads more like a poster/
    // sticker than a flat fill.
    const grd = ctx.createRadialGradient(W / 2, H * 0.4, 40, W / 2, H * 0.4, Math.max(W, H) * 0.7);
    grd.addColorStop(0, '#1c1c1c');
    grd.addColorStop(1, '#0a0a0a');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W, H);

    const cx = W / 2, cy = H * 0.38;

    // Faint rotating halftone-dot ring behind the flags -- pure canvas
    // primitives, gives the sticker some texture without any image asset.
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#c81818';
    const dotSpin = clockMs / 4000;
    for (let i = 0; i < 24; i++) {
      const a = dotSpin + (i / 24) * Math.PI * 2;
      const r = 180 + 8 * Math.sin(clockMs / 500 + i);
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.6, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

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

    // Sticker-style ring around the whole lockup, like a die-cut sticker edge.
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 60, 260, 260, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#bbbbbb';
    ctx.font = '20px Arial, sans-serif';
    const blink = Math.floor(clockMs / 500) % 2 === 0;
    if (blink) {
      ctx.save();
      ctx.shadowColor = '#c81818';
      ctx.shadowBlur = 12;
      ctx.fillText('PRESS ENTER / SPACE OR TAP TO START', cx, H - 70);
      ctx.restore();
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

    // Sound system aura ring -- cooldown-reduction buff radius
    const soundsystem = weapons.find(w => w.id === 'soundsystem');
    if (soundsystem && soundsystem.auraRadius) {
      ctx.save();
      ctx.globalAlpha = 0.18 + 0.08 * Math.sin(world.time / 200);
      ctx.strokeStyle = '#44ddff';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, soundsystem.auraRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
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

  function drawHitParticles() {
    for (const p of world.hitParticles) {
      const sp = worldToScreen(p.x, p.y);
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawDamageNumbers() {
    ctx.textAlign = 'center';
    for (const d of world.damageNumbers) {
      const sp = worldToScreen(d.x + d.jitterX, d.y);
      const alpha = Math.max(0, d.life / d.maxLife);
      ctx.globalAlpha = alpha;
      ctx.font = d.crit ? 'bold 17px Arial, sans-serif' : 'bold 13px Arial, sans-serif';
      ctx.fillStyle = d.color;
      ctx.fillText(String(d.value), sp.x, sp.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawFlareStrikes() {
    for (const p of world.particles) {
      if (p.type !== 'flare') continue;
      const sp = worldToScreen(p.x, p.y);
      const alpha = p.t / p.maxT;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#ffe066';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - 200);
      ctx.lineTo(sp.x - 8, sp.y - 30);
      ctx.lineTo(sp.x + 6, sp.y - 20);
      ctx.lineTo(sp.x, sp.y);
      ctx.stroke();
      ctx.fillStyle = '#fff8d0';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 14 * alpha, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawBoss() {
    if (world.bossPending) {
      // "boss incoming" banner while waiting for the current wave to clear
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(200,40,40,0.85)';
      ctx.font = 'bold 22px Arial, sans-serif';
      const blink = Math.floor(world.time / 300) % 2 === 0;
      if (blink) ctx.fillText('DISTRICT BOSS INCOMING', W / 2, 60);
      ctx.restore();
    }
    if (world.bossAmplifier && !world.bossAmplifier.dead) {
      const amp = world.bossAmplifier;
      const sp = worldToScreen(amp.x, amp.y);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.fillStyle = amp.hitFlash > 0 ? '#fff' : '#0e2560';
      ctx.fillRect(-amp.radius, -amp.radius * 1.4, amp.radius * 2, amp.radius * 1.4);
      ctx.strokeStyle = '#3a5fd0';
      ctx.lineWidth = 2;
      ctx.strokeRect(-amp.radius, -amp.radius * 1.4, amp.radius * 2, amp.radius * 1.4);
      // little speaker cones
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(-amp.radius * 0.4, -amp.radius * 0.7, 4, 0, Math.PI * 2);
      ctx.arc(amp.radius * 0.4, -amp.radius * 0.7, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // amplifier hp bar
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(sp.x - 20, sp.y - amp.radius * 1.4 - 12, 40, 5);
      ctx.fillStyle = '#4ad0ff';
      ctx.fillRect(sp.x - 20, sp.y - amp.radius * 1.4 - 12, 40 * Math.max(0, amp.hp / amp.maxHp), 5);
    }
    if (!world.boss || world.boss.dead) return;
    const boss = world.boss;
    const def = bossDef(boss.defId);
    const sp = worldToScreen(boss.x, boss.y);
    ctx.save();
    ctx.translate(sp.x, sp.y);
    if (boss.introT > 0) ctx.globalAlpha = 1 - boss.introT / 1200;

    // podium -- both bosses stand at one, visually distinct from mob enemies
    ctx.fillStyle = '#3a2a1a';
    ctx.fillRect(-boss.radius * 0.7, boss.radius * 0.5, boss.radius * 1.4, boss.radius * 0.6);

    ctx.fillStyle = boss.hitFlash > 0 ? '#ffffff' : def.color;
    ctx.beginPath();
    ctx.arc(0, 0, boss.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Der Redner -- raised arm / megaphone gesture; Die Funktionärin -- clipboard/coordination icon
    if (boss.defId === 'der_redner') {
      ctx.fillStyle = '#eee';
      ctx.beginPath();
      ctx.moveTo(boss.radius * 0.3, -boss.radius * 0.6);
      ctx.lineTo(boss.radius * 1.1, -boss.radius * 1.1);
      ctx.lineTo(boss.radius * 1.1, -boss.radius * 0.3);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = '#eee';
      ctx.fillRect(-boss.radius * 0.35, -boss.radius * 0.5, boss.radius * 0.5, boss.radius * 0.65);
      ctx.strokeStyle = '#333';
      ctx.lineWidth = 1;
      ctx.strokeRect(-boss.radius * 0.35, -boss.radius * 0.5, boss.radius * 0.5, boss.radius * 0.65);
    }

    if (boss.buffActiveT > 0) {
      ctx.globalAlpha = 0.35 + 0.15 * Math.sin(world.time / 150);
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, def.buffAura.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // boss name + hp bar
    const barW = 220;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.fillText(def.name, W / 2, 28);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(W / 2 - barW / 2, 34, barW, 12);
    ctx.fillStyle = '#e33';
    ctx.fillRect(W / 2 - barW / 2, 34, barW * Math.max(0, boss.hp / boss.maxHp), 12);
    ctx.strokeStyle = '#000';
    ctx.strokeRect(W / 2 - barW / 2, 34, barW, 12);
    ctx.restore();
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
      if (e.elite) {
        // gold ring marks an elite -- guaranteed chest drop on death
        ctx.strokeStyle = '#ffd23f';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 5, 0, Math.PI * 2);
        ctx.stroke();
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

  function drawChests() {
    for (const c of world.chests) {
      const sp = worldToScreen(c.x, c.y);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      const bob = Math.sin((c.t + world.time) / 300) * 2;
      ctx.translate(0, bob);
      ctx.fillStyle = '#b8860b';
      ctx.fillRect(-11, -8, 22, 16);
      ctx.fillStyle = '#7a5a08';
      ctx.fillRect(-11, -8, 22, 5);
      ctx.strokeStyle = '#ffe066';
      ctx.lineWidth = 2;
      ctx.strokeRect(-11, -8, 22, 16);
      ctx.fillStyle = '#ffe066';
      ctx.fillRect(-2, -3, 4, 5);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 0.5 + 0.3 * Math.sin(world.time / 200);
      ctx.strokeStyle = '#ffe066';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y + bob, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawBystanders() {
    for (const b of world.bystanders) {
      const sp = worldToScreen(b.x, b.y);
      if (sp.x < -40 || sp.x > W + 40 || sp.y < -40 || sp.y > H + 40) continue;
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.fillStyle = BYSTANDER_CONFIG.color;
      ctx.beginPath();
      ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.arc(0, -b.radius * 0.4, b.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawNipsters() {
    for (const n of world.nipsters) {
      if (n.dead) continue;
      const sp = worldToScreen(n.x, n.y);
      if (sp.x < -40 || sp.x > W + 40 || sp.y < -40 || sp.y > H + 40) continue;
      const def = enemyDef('nipster');
      ctx.save();
      ctx.translate(sp.x, sp.y);
      if (!n.revealed) {
        // Deliberately renders IDENTICAL to a bystander -- that's the whole
        // mechanic. No tell, no color hint. Only game logic (revealTimer /
        // proximity) knows this one is different.
        ctx.fillStyle = BYSTANDER_CONFIG.color;
        ctx.beginPath();
        ctx.arc(0, 0, def.radius - 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath();
        ctx.arc(0, -(def.radius - 1) * 0.4, (def.radius - 1) * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = n.hitFlash > 0 ? '#ffffff' : def.color;
        ctx.beginPath();
        ctx.arc(0, 0, n.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#111';
        ctx.fillRect(-n.radius * 0.6, n.radius - 4, n.radius * 0.4, 6);
        ctx.fillRect(n.radius * 0.15, n.radius - 4, n.radius * 0.4, 6);
        if (n.revealFlashT > 0) {
          ctx.globalAlpha = n.revealFlashT / 400;
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, n.radius + 8, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
      if (n.revealed && n.hp < n.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(sp.x - 14, sp.y - n.radius - 10, 28, 4);
        ctx.fillStyle = '#e33';
        ctx.fillRect(sp.x - 14, sp.y - n.radius - 10, 28 * Math.max(0, n.hp / n.maxHp), 4);
      }
    }
  }

  function drawAllies() {
    for (const a of world.allies) {
      if (a.dead) continue;
      const sp = worldToScreen(a.x, a.y);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.fillStyle = '#2a7de0';
      ctx.beginPath();
      ctx.arc(0, 4, a.radius * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(0, -6, a.radius * 0.55, 0, Math.PI * 2);
      ctx.fill();
      if (a.soundBoosted) {
        ctx.strokeStyle = 'rgba(255,200,80,0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, a.radius + 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      if (a.hp < a.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(sp.x - 12, sp.y - a.radius - 10, 24, 3);
        ctx.fillStyle = '#5fd35f';
        ctx.fillRect(sp.x - 12, sp.y - a.radius - 10, 24 * Math.max(0, a.hp / a.maxHp), 3);
      }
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
    const stageName = STAGE_DATA[world.stageIndex] ? STAGE_DATA[world.stageIndex].name : 'Final District';
    ctx.fillText(`${stageName} -- Wave: ${world.waveIndex + 1}`, 20, 96);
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

  function drawEvolveBanner() {
    if (!world.evolveFlashT || world.evolveFlashT <= 0) return;
    const alpha = Math.min(1, world.evolveFlashT / 1400);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe066';
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillText('EVOLVED!', W / 2, H * 0.28);
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(world.evolveFlashName, W / 2, H * 0.28 + 30);
    ctx.restore();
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
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    if (world.ended === 'victory') {
      ctx.fillStyle = '#ffe066';
      ctx.font = 'bold 40px Arial, sans-serif';
      ctx.fillText('THE DISTRICTS ARE CLEAR', W / 2, H / 2 - 60);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 20px Arial, sans-serif';
      ctx.fillText('VICTORY', W / 2, H / 2 - 24);
    } else {
      ctx.fillStyle = '#e33';
      ctx.font = 'bold 44px Arial, sans-serif';
      ctx.fillText('DOWN BUT NOT OUT', W / 2, H / 2 - 40);
    }
    ctx.fillStyle = '#fff';
    ctx.font = '18px Arial, sans-serif';
    ctx.fillText(`Kills: ${world.kills}   Level: ${world.level}   Time: ${Math.floor(world.elapsed)}s`, W / 2, H / 2 + 10);
    ctx.fillText(`Districts cleared: ${world.stageIndex}/${STAGE_DATA.length}   Bosses defeated: ${world.bossesDefeated}`, W / 2, H / 2 + 36);
    ctx.font = '16px Arial, sans-serif';
    ctx.fillStyle = '#bbb';
    ctx.fillText('Tap or press Enter/Space to return to title', W / 2, H / 2 + 72);
  }

  function render() {
    if (world.mode === STATE_TITLE) {
      drawTitle();
      return;
    }
    // Screen shake: offset only the world-space layers (ground through the
    // player), never the HUD/level-up/end overlays which must stay legible
    // and anchored to fixed screen coordinates.
    let shakeX = 0, shakeY = 0;
    if (world.shakeMag > 0.15) {
      shakeX = (Math.random() - 0.5) * 2 * world.shakeMag;
      shakeY = (Math.random() - 0.5) * 2 * world.shakeMag;
    }
    ctx.save();
    ctx.translate(shakeX, shakeY);
    drawGround();
    drawPools();
    drawXpOrbs();
    drawChests();
    drawBystanders();
    drawNipsters();
    drawAllies();
    drawEnemies();
    drawProjectiles();
    drawFlareStrikes();
    drawBoss();
    drawPlayer();
    drawHitParticles();
    drawDamageNumbers();
    ctx.restore();
    drawHud();
    drawEvolveBanner();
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
      enemies: world.enemies.length + world.nipsters.filter(n => !n.dead && n.revealed).length + (world.boss && !world.boss.dead ? 1 : 0),
      player: { x: player.x, y: player.y },
      autoplay: !!world.autoplay,
      audio: { playing: AudioSys.isPlaying(), muted: AudioSys.isMuted() },
      passives: Object.keys(passiveLevels).map(id => PASSIVE_DATA.find(p => p.id === id).name),
      evolutions: evolutions.map(id => EVOLUTION_DATA.find(e => e.id === id).name),
      bystanders: world.bystanders.length,
      nipsters: {
        hidden: world.nipsters.filter(n => !n.dead && !n.revealed).length,
        revealed: world.nipsters.filter(n => !n.dead && n.revealed).length,
      },
      bosses: { spawned: world.bossesSpawned, defeated: world.bossesDefeated },
      stage: world.stageIndex + 1,
      ended: world.ended,
    };
  }

  // -------------------------------------------------------------- main loop
  function frame(now) {
    let dt = now - lastTime;
    lastTime = now;
    if (dt > 250) dt = 250;
    clockMs += dt;
    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      update(FIXED_DT);
      accumulator -= FIXED_DT;
    }
    updateMusicIntensity();
    render();
    publishState();
    requestAnimationFrame(frame);
  }

  // Drives the soundtrack's reactive intensity dial from live game state:
  // calm on the title screen, normal during a run, hyped with a boss up or
  // a dense enemy cluster, tense (still driving, slightly restrained) when
  // the player is low on HP -- makes the loop actually respond to play
  // instead of looping the same energy for the whole run.
  function updateMusicIntensity() {
    if (world.mode === STATE_TITLE) { AudioSys.setContextIntensity(0.4); return; }
    if (world.mode !== STATE_RUNNING && world.mode !== STATE_LEVELUP) return;
    const bossActive = world.boss && !world.boss.dead;
    const density = world.enemies.length;
    let level = 1;
    if (bossActive) level = 2.1;
    else if (density > 18) level = 1.6;
    else if (density > 8) level = 1.25;
    if (player.hp > 0 && player.hp / player.maxHp < 0.3) level = Math.max(level, 1.4);
    AudioSys.setContextIntensity(level);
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
