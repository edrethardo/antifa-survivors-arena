// ---------------------------------------------------------------------------
// Antifa Survivors -- core engine (Round 1)
// Fixed-timestep loop, WASD/arrow + virtual-joystick input, one weapon
// (Baseball bat), one enemy (Skinhead goon) spawning in rising-density waves,
// collision/damage/death, HUD, title screen, and a scripted autoplay policy.
// ---------------------------------------------------------------------------

(function () {
  'use strict';

  if (!CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      if (typeof r === 'number') r = { tl: r, tr: r, br: r, bl: r };
      this.beginPath();
      this.moveTo(x + r.tl, y);
      this.lineTo(x + w - r.tr, y);
      this.arcTo(x + w, y, x + w, y + r.tr, r.tr);
      this.lineTo(x + w, y + h - r.br);
      this.arcTo(x + w, y + h, x + w - r.br, y + h, r.br);
      this.lineTo(x + r.bl, y + h);
      this.arcTo(x, y + h, x, y + h - r.bl, r.bl);
      this.lineTo(x, y + r.tl);
      this.arcTo(x, y, x + r.tl, y, r.tl);
      this.closePath();
      return this;
    };
  }

  const WEAPONS = window.GAME_DATA.WEAPONS;
  const ENEMIES = window.GAME_DATA.ENEMIES;
  const PASSIVES = window.GAME_DATA.PASSIVES;
  const FALLBACK_UPGRADES = window.GAME_DATA.FALLBACK_UPGRADES;
  const DISTRICTS = window.GAME_DATA.DISTRICTS;
  const WEAPON_BY_ID = {};
  WEAPONS.forEach(w => { WEAPON_BY_ID[w.id] = w; });
  const PASSIVE_BY_ID = {};
  PASSIVES.forEach(p => { PASSIVE_BY_ID[p.id] = p; });
  const ENEMY_BY_ID = {};
  ENEMIES.forEach(e => { ENEMY_BY_ID[e.id] = e; });
  const SPAWNABLE_ENEMIES = ENEMIES.filter(e => !e.swarmOnly && !e.disguiseOnly && !e.boss && !e.propOnly);
  const ENEMY_WEIGHT_TOTAL = SPAWNABLE_ENEMIES.reduce((s, e) => s + e.weight, 0);
  const TROLL_DEF = ENEMIES.find(e => e.id === 'troll');
  const NIPSTER_DEF = ENEMIES.find(e => e.id === 'nipster');
  const SKINHEAD_DEF = ENEMIES.find(e => e.id === 'skinhead');
  const AMPLIFIER_DEF = ENEMIES.find(e => e.id === 'amplifier');
  const MAX_ALLIES = 14;
  const SOLIDARITY_BONUS_PER_ALLY = 0.12;
  const MAX_BYSTANDERS = 8;
  // Concurrent enemy soft cap: the interval/pack-size formulas below still
  // ramp indefinitely, and with no cap the alive count snowballs past what
  // a single early-game weapon (or the autoplay flee logic) can keep up
  // with -- runs were dying to a wall of adds around 50-80s, long before
  // even the first district boss. Ambient/troll spawns pause once crowded;
  // elites still trickle through since they're a single unit, not a pile-on.
  const MAX_CONCURRENT_ENEMIES = 32;

  const params = new URLSearchParams(location.search);
  const autoplayParam = params.get('autoplay') === '1';

  // ---- canvas / dpr setup --------------------------------------------------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let dpr = Math.max(1, window.devicePixelRatio || 1);
  let cssW = 0, cssH = 0;

  function resize() {
    cssW = window.innerWidth;
    cssH = window.innerHeight;
    dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  resize();

  // ---- input ----------------------------------------------------------------
  const keys = Object.create(null);
  const MOVE_KEYS = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
  ]);

  const joystick = { active: false, id: null, ox: 0, oy: 0, cx: 0, cy: 0, maxR: 55 };

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    ensureAudioResumed();
    if (e.code === 'KeyM') {
      if (window.GAME_AUDIO) window.GAME_AUDIO.toggleMute();
    }
    if ((e.code === 'Enter' || e.code === 'Space') && game.mode === 'title') {
      startRun();
    }
    if ((e.code === 'Enter' || e.code === 'Space') && game.mode === 'ended' && !game.autoplay) {
      game.mode = 'title';
      titleT = 0;
    }
    if (game.mode === 'running' && game.paused && !game.autoplay) {
      const idx = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code];
      if (idx !== undefined) resolveLevelUpChoice(idx);
    }
    if (MOVE_KEYS.has(e.code)) e.preventDefault();
  }, { passive: false });

  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function canvasPoint(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    ensureAudioResumed();
    const p = canvasPoint(e);
    if (hitMuteButton(p)) {
      if (window.GAME_AUDIO) window.GAME_AUDIO.toggleMute();
      return;
    }
    if (game.mode === 'title') { startRun(); return; }
    if (game.mode === 'ended') { if (!game.autoplay) { game.mode = 'title'; titleT = 0; } return; }
    if (game.mode === 'running' && game.paused) {
      if (!game.autoplay) {
        const idx = hitLevelUpCard(p);
        if (idx >= 0) resolveLevelUpChoice(idx);
      }
      return;
    }
    if (game.mode === 'running' && !game.autoplay) {
      joystick.active = true;
      joystick.id = e.pointerId;
      joystick.ox = p.x; joystick.oy = p.y;
      joystick.cx = p.x; joystick.cy = p.y;
    }
  }, { passive: false });

  canvas.addEventListener('pointermove', (e) => {
    if (joystick.active && e.pointerId === joystick.id) {
      e.preventDefault();
      const p = canvasPoint(e);
      joystick.cx = p.x; joystick.cy = p.y;
    }
  }, { passive: false });

  function releasePointer(e) {
    if (joystick.active && e.pointerId === joystick.id) joystick.active = false;
  }
  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', releasePointer);
  canvas.addEventListener('pointerleave', releasePointer);

  function keyboardVector() {
    let x = 0, y = 0;
    if (keys.KeyA || keys.ArrowLeft) x -= 1;
    if (keys.KeyD || keys.ArrowRight) x += 1;
    if (keys.KeyW || keys.ArrowUp) y -= 1;
    if (keys.KeyS || keys.ArrowDown) y += 1;
    if (x !== 0 || y !== 0) {
      const len = Math.hypot(x, y);
      x /= len; y /= len;
    }
    return { x, y };
  }

  function joystickVector() {
    const dx = joystick.cx - joystick.ox;
    const dy = joystick.cy - joystick.oy;
    const len = Math.hypot(dx, dy);
    if (len < 4) return { x: 0, y: 0 };
    const clamped = Math.min(len, joystick.maxR);
    return { x: (dx / len) * (clamped / joystick.maxR), y: (dy / len) * (clamped / joystick.maxR) };
  }

  function playerInputVector() {
    if (joystick.active) return joystickVector();
    return keyboardVector();
  }

  // ---- game state -------------------------------------------------------
  const game = {
    mode: 'title',           // title | running | ended
    autoplay: autoplayParam,
    kills: 0,
    level: 1,
    elapsed: 0,
    endedReason: false,      // false | 'death' | 'victory'
    titleAutoStartTimer: 1.0,
    paused: false,           // true while a level-up choice screen is showing
    levelUpOptions: [],
    pendingLevelUps: 0,
    levelUpAutoTimer: 0,
    stageIndex: 0,           // index into DISTRICTS
    stageTimer: 0,           // seconds spent in the current district
    bossSpawned: false,      // whether this district's boss has appeared
    shakeMag: 0,             // current screen-shake magnitude, decays like knockback
    sfxHitBudget: 0,         // per-tick cap on hit-sfx voices so multi-hits don't spam audio
    sfxKillBudget: 0,
  };

  let player = null;
  let enemies = [];
  let effects = [];
  let particles = [];
  let damageNumbers = [];
  let orbs = [];
  let projectiles = [];
  let enemyProjectiles = [];
  let throwables = [];
  let zones = [];
  let bystanders = [];
  let allies = [];
  let chests = [];
  let spawner = { timer: 1.2, trollTimer: 6, eliteTimer: 20 };
  let bystanderSpawner = { timer: 3 };
  let titleT = 0;

  function xpToNext(level) {
    return Math.round(14 + level * 9 + level * level * 1.4);
  }

  function makePlayer() {
    return {
      x: 0, y: 0, vx: 0, vy: 0,
      hp: 100, maxHp: 100,
      speed: 190,
      radius: 16,
      facing: 0,
      invuln: 0,
      xp: 0,
      debuffT: 0,
      debuffMult: 1,
      weapons: [{ id: 'bat', level: 1, cooldown: 0.4 }],
      passives: [],
    };
  }

  function resetRun() {
    player = makePlayer();
    enemies = [];
    effects = [];
    particles = [];
    damageNumbers = [];
    orbs = [];
    projectiles = [];
    enemyProjectiles = [];
    throwables = [];
    zones = [];
    bystanders = [];
    allies = [];
    chests = [];
    spawner = { timer: 1.2, trollTimer: 6, eliteTimer: 20 };
    bystanderSpawner = { timer: 3 };
    game.soundSystem = null;
    game.passiveDamageMult = 1;
    game.passiveSpeedMult = 1;
    game.passiveArmour = 0;
    game.passiveAcquireDelay = 0;
    game.passiveAmountBonus = 0;
    game.passiveCdMult = 1;
    game.passiveAreaMult = 1;
    game.kills = 0;
    game.level = 1;
    game.elapsed = 0;
    game.endedReason = false;
    game.paused = false;
    game.levelUpOptions = [];
    game.pendingLevelUps = 0;
    game.stageIndex = 0;
    game.stageTimer = 0;
    game.bossSpawned = false;
    game.shakeMag = 0;
    game.autoplayFleeing = false;
    game.mode = 'running';
    if (window.GAME_AUDIO) { window.GAME_AUDIO.restore(); window.GAME_AUDIO.setBossIntensity(false); }
  }

  function startRun() {
    resetRun();
    ensureAudioResumed();
  }

  function ensureAudioResumed() {
    if (!window.GAME_AUDIO) return;
    window.GAME_AUDIO.init();
    window.GAME_AUDIO.resume();
  }

  // ---- passives -------------------------------------------------------------
  // Passive stat blocks are read generically here into a handful of shared
  // game.passiveX multipliers (mirroring the game.soundSystem pattern) so
  // individual weapon functions never need to know a passive exists by name.
  function getPassiveLevel(id) {
    const p = player.passives.find(x => x.id === id);
    return p ? p.level : 0;
  }

  function passiveLvl(id) {
    const p = player.passives.find(x => x.id === id);
    return p ? PASSIVE_BY_ID[id].levels[p.level - 1] : null;
  }

  function computePassiveMults() {
    const steel = passiveLvl('steeltoecaps');
    const shoes = passiveLvl('runningshoes');
    const mask = passiveLvl('blackblocmask');
    const affinity = passiveLvl('affinitygroup');
    const adren = passiveLvl('adrenaline');
    const spray = passiveLvl('spraypaint');
    game.passiveDamageMult = 1 + (steel ? steel.damageMult : 0);
    game.passiveSpeedMult = 1 + (shoes ? shoes.speedMult : 0);
    game.passiveArmour = mask ? mask.armour : 0;
    game.passiveAcquireDelay = mask ? mask.acquireDelay : 0;
    game.passiveAmountBonus = affinity ? Math.round(affinity.amount) : 0;
    game.passiveCdMult = 1 + (adren ? adren.cdMult : 0);
    game.passiveAreaMult = 1 + (spray ? spray.areaMult : 0);
  }

  // ---- districts & bosses ---------------------------------------------------
  // Districts are read generically from DISTRICTS (data.js): each names a
  // boss to spawn once its timer elapses and hp/dmg/spawn multipliers that
  // feed into the existing enemy-creation and spawn-timer code below. No
  // engine code needs to know how many districts there are.
  function currentDistrict() {
    return DISTRICTS[game.stageIndex] || DISTRICTS[DISTRICTS.length - 1];
  }

  function activeBoss() {
    return enemies.find(en => en.def.boss);
  }

  // ---- spawning -----------------------------------------------------------
  function pickWeightedEnemy() {
    let r = Math.random() * ENEMY_WEIGHT_TOTAL;
    for (const def of SPAWNABLE_ENEMIES) {
      r -= def.weight;
      if (r <= 0) return def;
    }
    return SPAWNABLE_ENEMIES[SPAWNABLE_ENEMIES.length - 1];
  }

  function spawnPointOutsideView() {
    const angle = Math.random() * Math.PI * 2;
    const viewR = Math.max(cssW, cssH) / 2;
    const dist = viewR + 140 + Math.random() * 120;
    return {
      angle,
      x: player.x + Math.cos(angle) * dist,
      y: player.y + Math.sin(angle) * dist,
    };
  }

  // Non-boss, non-prop enemies scale hp/contact-and-projectile-damage with
  // the current district generically -- district difficulty never needs its
  // own switch statement, it just feeds these two multipliers.
  function makeEnemyObj(def, x, y, extra) {
    const dist = (def.boss || def.propOnly) ? null : currentDistrict();
    const hpMult = dist ? dist.hpMult : 1;
    const dmgMult = dist ? dist.dmgMult : 1;
    return Object.assign({
      def, x, y,
      hp: def.hp * hpMult, maxHp: def.hp * hpMult,
      districtDmgMult: dmgMult,
      kbX: 0, kbY: 0,
      contactCd: 0,
      allyContactCd: 0,
      staggerT: 0,
      paintSlowMult: 1,
      paintAccuracyDebuff: 0,
      blinded: false,
      acquireT: game.passiveAcquireDelay || 0,
      fireCooldown: def.ranged ? def.fireCooldownBase * (0.3 + Math.random() * 0.7) : 0,
    }, extra || {});
  }

  function spawnEnemy(def, x, y) {
    enemies.push(makeEnemyObj(def, x, y));
  }

  // Elites are a boosted clone of a normal enemy def (never a new entry in
  // ENEMIES) -- tougher, worth more xp, and guaranteed to drop a chest.
  function spawnElite() {
    const def = pickWeightedEnemy();
    const eliteDef = Object.assign({}, def, {
      contactDamage: def.contactDamage * 1.6,
      xp: def.xp * 3,
      radius: def.radius * 1.25,
      formation: false,
    });
    const p = spawnPointOutsideView();
    const dist = currentDistrict();
    const eliteHp = def.hp * 3.4 * (dist ? dist.hpMult : 1);
    enemies.push(makeEnemyObj(eliteDef, p.x, p.y, {
      isElite: true,
      hp: eliteHp,
      maxHp: eliteHp,
    }));
  }

  // Bosses are a normal ENEMIES entry (boss: true) spawned once per district
  // when its timer elapses. Der Redner additionally gets a destructible
  // amplifier prop; Die Funktionaerin needs nothing extra to buff/reposition
  // the wave since that reads from the boss object itself each tick.
  function spawnBoss(dist) {
    const def = ENEMY_BY_ID[dist.bossId];
    const p = spawnPointOutsideView();
    const hp = def.hp * dist.hpMult;
    const boss = makeEnemyObj(def, p.x, p.y, {
      boss: true,
      hp, maxHp: hp,
      districtDmgMult: dist.dmgMult,
      speakTimer: def.speakInterval || 5,
      regroupTimer: def.regroupInterval || 6,
      ampDestroyed: false,
    });
    enemies.push(boss);
    if (def.bossBehavior === 'orator') spawnAmplifier(boss);
    effects.push({ type: 'bossintro', x: boss.x, y: boss.y, t: 0, duration: 1.6 });
    triggerShake(10);
    if (window.GAME_AUDIO) { window.GAME_AUDIO.stinger(); window.GAME_AUDIO.setBossIntensity(true); }
  }

  function spawnAmplifier(boss) {
    const amp = makeEnemyObj(AMPLIFIER_DEF, boss.x + 46, boss.y, {
      parentBoss: boss,
      ampOffsetX: 46,
      ampOffsetY: 0,
    });
    enemies.push(amp);
  }

  // Advances to the next district when a boss dies, healing the player as a
  // checkpoint; past the last district it's a real ending, not another wave.
  function advanceDistrict() {
    game.stageIndex += 1;
    game.stageTimer = 0;
    game.bossSpawned = false;
    if (window.GAME_AUDIO) window.GAME_AUDIO.setBossIntensity(false);
    if (game.stageIndex >= DISTRICTS.length) {
      game.mode = 'ended';
      game.endedReason = 'victory';
      game.titleAutoStartTimer = 2.5;
      if (window.GAME_AUDIO) window.GAME_AUDIO.victoryCue();
    } else {
      player.hp = Math.min(player.maxHp, player.hp + player.maxHp * 0.3);
      effects.push({ type: 'district', x: player.x, y: player.y, t: 0, duration: 1.4 });
    }
  }

  function updateDistrict(dt) {
    if (game.bossSpawned) return;
    const dist = currentDistrict();
    if (!dist) return;
    game.stageTimer += dt;
    if (game.stageTimer >= dist.bossSpawnElapsed) {
      spawnBoss(dist);
      game.bossSpawned = true;
    }
  }

  // Der Redner: while his amplifier survives, periodically calls in a wave.
  // Destroying the amplifier (handled generically in damageEnemy) halts it.
  function updateOratorBoss(boss, dt) {
    if (boss.ampDestroyed) return;
    boss.speakTimer -= dt;
    if (boss.speakTimer <= 0) {
      boss.speakTimer = boss.def.speakInterval;
      // same concurrent-enemy soft cap as the ambient spawner -- otherwise a
      // long boss fight (e.g. autoplay struggling to land hits) piles up
      // wave after wave with nothing thinning them back out.
      if (enemies.length < MAX_CONCURRENT_ENEMIES) {
        const def = pickWeightedEnemy();
        spawnFormationGroup(def, boss.def.speakWaveSize || 3);
        effects.push({ type: 'speak', x: boss.x, y: boss.y, t: 0, duration: 0.6 });
      }
    }
  }

  // Die Funktionaerin: never spawns anything herself -- her buffRadius is
  // already picked up for free by updateEnemies' generic "suits" buff-aura
  // pass. The only bespoke behavior here is periodically regrouping nearby
  // enemies into a ring around the player instead of summoning new ones.
  function updateCoordinatorBoss(boss, dt) {
    boss.regroupTimer -= dt;
    if (boss.regroupTimer <= 0) {
      boss.regroupTimer = boss.def.regroupInterval;
      const ring = boss.def.regroupRingRadius;
      const targets = enemies.filter(en => en !== boss && !en.def.boss &&
        Math.hypot(en.x - boss.x, en.y - boss.y) < boss.def.regroupRadius);
      const n = targets.length;
      targets.forEach((en, i) => {
        const a = (i / Math.max(1, n)) * Math.PI * 2;
        en.x = player.x + Math.cos(a) * ring;
        en.y = player.y + Math.sin(a) * ring;
      });
      if (n) effects.push({ type: 'regroup', x: boss.x, y: boss.y, t: 0, duration: 0.6 });
    }
  }

  const BOSS_UPDATE = {
    orator: updateOratorBoss,
    coordinator: updateCoordinatorBoss,
  };

  function updateBosses(dt) {
    for (const en of enemies) {
      if (!en.def.boss) continue;
      const fn = BOSS_UPDATE[en.def.bossBehavior];
      if (fn) fn(en, dt);
    }
  }

  // Torchbearers "march in formation": a batch spawned together keeps a
  // fixed lateral offset from each other and advances abreast toward the
  // player, rather than each unit independently beelining for a single point.
  function spawnFormationGroup(def, n) {
    const origin = spawnPointOutsideView();
    const perpAngle = origin.angle + Math.PI / 2;
    for (let i = 0; i < n; i++) {
      const offset = (i - (n - 1) / 2) * 30;
      const x = origin.x + Math.cos(perpAngle) * offset;
      const y = origin.y + Math.sin(perpAngle) * offset;
      enemies.push(makeEnemyObj(def, x, y, { formationOffset: offset, formationPerp: perpAngle }));
    }
  }

  function spawnSwarm(def, n) {
    const origin = spawnPointOutsideView();
    for (let i = 0; i < n; i++) {
      const jx = (Math.random() - 0.5) * 60;
      const jy = (Math.random() - 0.5) * 60;
      spawnEnemy(def, origin.x + jx, origin.y + jy);
    }
  }

  // While a district boss is up, the ambient spawner stands down entirely:
  // Der Redner supplies his own waves (via updateOratorBoss), and Die
  // Funktionaerin works with whatever wave is already out there.
  function updateSpawner(dt) {
    if (activeBoss()) return;
    const dist = currentDistrict();
    const spawnMult = dist ? dist.spawnIntervalMult : 1;
    const crowded = enemies.length >= MAX_CONCURRENT_ENEMIES;

    spawner.timer -= dt;
    if (spawner.timer <= 0) {
      // gentler ramp + higher floor than the original curve, and the pack
      // size grows more slowly and caps out -- the original formula hit its
      // spawn-rate floor by ~76s while pack size kept climbing unbounded,
      // burying the player in adds well before the first district boss and
      // starving autoplay (and manual play) of any breathing room.
      const interval = Math.max(0.4, (1.7 - game.elapsed * 0.012) * spawnMult);
      spawner.timer = interval;
      if (!crowded) {
        const count = Math.min(5, 1 + Math.floor(game.elapsed / 42));
        for (let i = 0; i < count; i++) {
          const def = pickWeightedEnemy();
          if (def.formation) {
            spawnFormationGroup(def, 3 + Math.floor(Math.random() * 3));
          } else {
            const p = spawnPointOutsideView();
            spawnEnemy(def, p.x, p.y);
          }
        }
      }
    }

    spawner.trollTimer -= dt;
    if (spawner.trollTimer <= 0) {
      spawner.trollTimer = Math.max(5, 9 - game.elapsed * 0.024) * spawnMult;
      if (!crowded) spawnSwarm(TROLL_DEF, 4 + Math.floor(Math.random() * 4));
    }

    spawner.eliteTimer -= dt;
    if (spawner.eliteTimer <= 0) {
      spawner.eliteTimer = Math.max(17, 28 - game.elapsed * 0.035) * spawnMult;
      // elites always trickle through even while crowded -- a single tough
      // unit, not a pile-on, so it doesn't fight the cap's purpose.
      spawnElite();
    }
  }

  // ---- bystanders & the disguised Nipster ----------------------------------
  // A disguised Nipster is just a bystander object with isNipster:true --
  // drawBystander() never reads that flag, so it renders identically to a
  // real bystander until updateBystanders() reveals it into `enemies`.
  function updateBystanderSpawner(dt) {
    bystanderSpawner.timer -= dt;
    if (bystanderSpawner.timer <= 0) {
      bystanderSpawner.timer = 5 + Math.random() * 4;
      if (bystanders.length >= MAX_BYSTANDERS) return;
      const p = spawnPointOutsideView();
      const noNipsterActive = !bystanders.some(b => b.isNipster);
      const isNipster = noNipsterActive && Math.random() < 0.35;
      const base = {
        x: p.x, y: p.y, life: 26 + Math.random() * 10,
        wanderAngle: Math.random() * Math.PI * 2,
        wanderChangeT: 1 + Math.random() * 2,
      };
      if (isNipster) {
        bystanders.push(Object.assign(base, {
          isNipster: true,
          def: NIPSTER_DEF,
          dwellT: NIPSTER_DEF.disguiseDwellMin + Math.random() * (NIPSTER_DEF.disguiseDwellMax - NIPSTER_DEF.disguiseDwellMin),
          convertT: NIPSTER_DEF.convertInterval,
        }));
      } else {
        bystanders.push(Object.assign(base, { isNipster: false }));
      }
    }
  }

  function revealNipster(b) {
    b.dead = true;
    enemies.push(makeEnemyObj(b.def, b.x, b.y));
    effects.push({ type: 'reveal', x: b.x, y: b.y, t: 0, duration: 0.5 });
  }

  function tryConvertNearbyBystander(nip) {
    const pool = bystanders.filter(b => b !== nip && !b.isNipster &&
      Math.hypot(b.x - nip.x, b.y - nip.y) < nip.def.convertRadius);
    if (!pool.length) return;
    const victim = pool[Math.floor(Math.random() * pool.length)];
    victim.dead = true;
    enemies.push(makeEnemyObj(SKINHEAD_DEF, victim.x, victim.y));
    effects.push({ type: 'convert', x: victim.x, y: victim.y, t: 0, duration: 0.4 });
  }

  function updateBystanders(dt) {
    for (const b of bystanders) {
      b.wanderChangeT -= dt;
      if (b.wanderChangeT <= 0) {
        b.wanderChangeT = 1 + Math.random() * 2;
        b.wanderAngle += (Math.random() - 0.5) * 2;
      }
      const spd = 50;
      b.x += Math.cos(b.wanderAngle) * spd * dt;
      b.y += Math.sin(b.wanderAngle) * spd * dt;
      b.life -= dt;

      if (b.isNipster) {
        b.dwellT -= dt;
        const distToPlayer = Math.hypot(player.x - b.x, player.y - b.y);
        if (b.dwellT <= 0 || distToPlayer < 34) {
          revealNipster(b);
          continue;
        }
        b.convertT -= dt;
        if (b.convertT <= 0) {
          b.convertT = b.def.convertInterval;
          tryConvertNearbyBystander(b);
        }
      }
    }
    bystanders = bystanders.filter(b => !b.dead && b.life > 0);
  }

  // ---- weapons --------------------------------------------------------------
  function nearestEnemy(x, y, maxDist) {
    let best = null, bestD = maxDist * maxDist;
    for (const en of enemies) {
      const dx = en.x - x, dy = en.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD) { bestD = d2; best = en; }
    }
    return best;
  }

  function angleDiff(a, b) {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function updateFacing(inputVec) {
    const target = nearestEnemy(player.x, player.y, 320);
    if (target) {
      player.facing = Math.atan2(target.y - player.y, target.x - player.x);
    } else if (inputVec.x !== 0 || inputVec.y !== 0) {
      player.facing = Math.atan2(inputVec.y, inputVec.x);
    }
    // else: no threat and no movement -- keep the last facing.
  }

  function fireBat(inst, lvl) {
    const facing = player.facing;
    const halfArc = (lvl.arcDeg * Math.PI / 180) / 2;
    const dmg = lvl.damage * (game.passiveDamageMult || 1);
    for (const en of enemies) {
      const dx = en.x - player.x, dy = en.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > lvl.range + en.def.radius) continue;
      const ang = Math.atan2(dy, dx);
      if (Math.abs(angleDiff(ang, facing)) > halfArc) continue;
      damageEnemy(en, dmg);
      const kAng = dist > 0.001 ? Math.atan2(dy, dx) : facing;
      en.kbX += Math.cos(kAng) * lvl.knockback;
      en.kbY += Math.sin(kAng) * lvl.knockback;
      if (lvl.stunDuration) en.staggerT = Math.max(en.staggerT, lvl.stunDuration);
    }

    effects.push({
      type: 'swing',
      x: player.x, y: player.y,
      facing, arcDeg: lvl.arcDeg, range: lvl.range,
      t: 0, duration: 0.16,
    });
  }

  // Magic-Wand family: auto-targets nearest enemy, straight-line projectile.
  function fireBrick(inst, lvl) {
    const target = nearestEnemy(player.x, player.y, 520);
    if (!target) return;
    const amount = 1 + Math.floor(lvl.amount) + (game.passiveAmountBonus || 0);
    const pierce = Math.max(1, Math.round(lvl.pierce));
    const baseAngle = Math.atan2(target.y - player.y, target.x - player.x);
    const spread = 0.16;
    const dmg = lvl.damage * (game.passiveDamageMult || 1);
    for (let i = 0; i < amount; i++) {
      const a = baseAngle + (i - (amount - 1) / 2) * spread;
      projectiles.push({
        kind: 'brick',
        x: player.x, y: player.y,
        vx: Math.cos(a) * lvl.speed, vy: Math.sin(a) * lvl.speed,
        damage: dmg, pierceLeft: pierce,
        hitSet: new Set(), traveled: 0, maxRange: 560,
      });
    }
  }

  // Fire-Wand family: arcs to a target point, then leaves a burning pool.
  // Evolved Firewall reuses this same function (lvl.segments > 1) and lays
  // a whole line of pools toward the nearest enemy instead of a single one.
  function fireMolotov(inst, lvl) {
    const target = nearestEnemy(player.x, player.y, lvl.throwRange);
    const segments = Math.max(1, Math.round(lvl.segments || 1));
    const dmg = lvl.damage * (game.passiveDamageMult || 1);
    const poolRadius = lvl.poolRadius * (game.passiveAreaMult || 1);
    const lineAngle = target ? Math.atan2(target.y - player.y, target.x - player.x) : player.facing;
    for (let i = 0; i < segments; i++) {
      let tx, ty;
      if (segments > 1) {
        const dist = 60 + i * lvl.spacing;
        tx = player.x + Math.cos(lineAngle) * dist + (Math.random() - 0.5) * 14;
        ty = player.y + Math.sin(lineAngle) * dist + (Math.random() - 0.5) * 14;
      } else if (target) {
        tx = target.x + (Math.random() - 0.5) * 30;
        ty = target.y + (Math.random() - 0.5) * 30;
      } else {
        const a = Math.random() * Math.PI * 2;
        const r = 80 + Math.random() * lvl.throwRange;
        tx = player.x + Math.cos(a) * r;
        ty = player.y + Math.sin(a) * r;
      }
      throwables.push({
        x0: player.x, y0: player.y, x1: tx, y1: ty,
        t: 0, duration: 0.5,
        damage: dmg, poolRadius,
        poolDuration: lvl.poolDuration, tickInterval: lvl.tickInterval,
      });
    }
  }

  // Cross family: thrown out, pierces, then returns to the player and
  // pierces again -- a fresh hit-set per leg so both legs can connect.
  function fireChain(inst, lvl) {
    const target = nearestEnemy(player.x, player.y, 520);
    const angle = target ? Math.atan2(target.y - player.y, target.x - player.x) : player.facing;
    projectiles.push({
      kind: 'chain',
      x: player.x, y: player.y, angle,
      phase: 'out', speed: lvl.speed, maxRange: lvl.maxRange,
      traveled: 0, damage: lvl.damage * (game.passiveDamageMult || 1), hitSet: new Set(),
    });
  }

  // Zone-drop family: paint bomb -- splatters a debuff puddle near the
  // player at a random nearby spot rather than aiming at anything.
  function firePaintBomb(inst, lvl) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 50 + Math.random() * lvl.dropRange;
    zones.push({
      type: 'paint',
      x: player.x + Math.cos(angle) * dist,
      y: player.y + Math.sin(angle) * dist,
      radius: lvl.radius * (game.passiveAreaMult || 1),
      damagePerTick: lvl.damage * (game.passiveDamageMult || 1),
      tickInterval: lvl.tickInterval,
      tickTimer: 0,
      life: lvl.duration,
      slowMult: Math.max(0.25, lvl.slowMult),
      accuracyDebuff: Math.min(0.9, lvl.accuracyDebuff),
    });
  }

  // Zone-defensive family: smoke grenade -- drops right on the player,
  // giving cover; enemies caught inside lose track of them.
  function fireSmoke(inst, lvl) {
    zones.push({
      type: 'smoke',
      x: player.x, y: player.y,
      radius: lvl.radius * (game.passiveAreaMult || 1),
      life: lvl.duration,
    });
  }

  // Ally-side weapons: allies live in their own array and fight enemies on
  // their own each tick (see updateAllies) -- these fire functions only
  // spawn/convert them, mirroring how molotov/paintbomb spawn zones.
  function makeAllyObj(source, x, y, lvl) {
    return {
      source, x, y,
      hp: lvl.allyHp, maxHp: lvl.allyHp,
      speed: lvl.allySpeed,
      radius: 13,
      damage: lvl.damage,
      attackInterval: lvl.attackInterval,
      attackCd: 0,
      aggroRadius: lvl.aggroRadius,
      meleeRange: 30,
      contactCd: 0,
      life: 0,
      maxLife: lvl.lifespan, // undefined unless the weapon def sets one -- see updateAllies
    };
  }

  function fireSolidarityBloc(inst, lvl) {
    if (allies.length >= MAX_ALLIES) return;
    const cap = Math.max(1, Math.round(lvl.maxAllies));
    const activeCount = allies.filter(a => a.source === 'solidarity').length;
    if (activeCount >= cap) return;
    const angle = Math.random() * Math.PI * 2;
    const dist = 40 + Math.random() * 30;
    allies.push(makeAllyObj('solidarity', player.x + Math.cos(angle) * dist, player.y + Math.sin(angle) * dist, lvl));
    effects.push({ type: 'convert', x: player.x, y: player.y, t: 0, duration: 0.3 });
  }

  // Flyer drop: passive chance to flip a weak nearby enemy (by base max HP)
  // into an ally instead of killing it -- no kill/XP orb, it simply defects.
  function fireFlyerDrop(inst, lvl) {
    if (allies.length >= MAX_ALLIES) return;
    const pool = enemies.filter(en => en.def.hp <= lvl.maxConvertHp &&
      Math.hypot(en.x - player.x, en.y - player.y) <= lvl.range);
    if (!pool.length) return;
    if (Math.random() > Math.min(0.9, lvl.chance)) return;
    const target = pool[Math.floor(Math.random() * pool.length)];
    target.dead = true;
    allies.push(makeAllyObj('flyer', target.x, target.y, lvl));
    effects.push({ type: 'convert', x: target.x, y: target.y, t: 0, duration: 0.4 });
  }

  function fireFlare(inst, lvl) {
    if (!enemies.length) return;
    const strikes = Math.min(enemies.length, Math.max(1, Math.round(lvl.strikes) + (game.passiveAmountBonus || 0)));
    const pool = enemies.slice();
    const dmg = lvl.damage * (game.passiveDamageMult || 1);
    for (let i = 0; i < strikes; i++) {
      const idx = Math.floor(Math.random() * pool.length);
      const target = pool.splice(idx, 1)[0];
      damageEnemy(target, dmg);
      effects.push({ type: 'flare', x: target.x, y: target.y, t: 0, duration: 0.35 });
    }
  }

  const WEAPON_FIRE = {
    bat: fireBat, brick: fireBrick, molotov: fireMolotov, chain: fireChain,
    paintbomb: firePaintBomb, smoke: fireSmoke,
    solidaritybloc: fireSolidarityBloc, flyerdrop: fireFlyerDrop, flare: fireFlare,
    // Evolutions: sweep/firewall/massmobilisation reuse their base weapon's
    // fire function unchanged -- the extra behavior comes entirely from the
    // evolved def's stat block (stunDuration / segments / lifespan).
    sweep: fireBat, firewall: fireMolotov, massmobilisation: fireSolidarityBloc,
  };

  function updateWeapons(dt) {
    const cdMult = (game.soundSystem ? game.soundSystem.mult : 1) * (game.passiveCdMult || 1);
    for (const inst of player.weapons) {
      const def = WEAPON_BY_ID[inst.id];
      if (def.sustained) continue;
      inst.cooldown -= dt * cdMult;
      if (inst.cooldown <= 0) {
        const lvl = def.levels[inst.level - 1];
        const fireFn = WEAPON_FIRE[inst.id];
        if (fireFn) fireFn(inst, lvl);
        inst.cooldown += lvl.cooldown;
      }
    }
  }

  // Orbit family: banner(s) continuously sweep around the player. Hits are
  // gated per-enemy (not per-instance) so multiple banners still can't
  // machine-gun the same target every frame.
  function updateBanner(inst, lvl, dt) {
    inst.orbitAngle = (inst.orbitAngle || 0) + lvl.angularSpeed * dt;
    const count = Math.max(1, Math.floor(lvl.count) + (game.passiveAmountBonus || 0));
    const dmg = lvl.damage * (game.passiveDamageMult || 1);
    inst.orbitPositions = [];
    for (let i = 0; i < count; i++) {
      const a = inst.orbitAngle + (i / count) * Math.PI * 2;
      const bx = player.x + Math.cos(a) * lvl.radius;
      const by = player.y + Math.sin(a) * lvl.radius;
      inst.orbitPositions.push({ x: bx, y: by });
      for (const en of enemies) {
        if (en.bannerHitCd > 0) continue;
        const d = Math.hypot(en.x - bx, en.y - by);
        if (d < en.def.radius + 12) {
          damageEnemy(en, dmg);
          const kAng = Math.atan2(en.y - player.y, en.x - player.x);
          en.kbX += Math.cos(kAng) * lvl.knockback;
          en.kbY += Math.sin(kAng) * lvl.knockback;
          en.bannerHitCd = lvl.hitCooldown;
        }
      }
    }
  }

  // Aura family: megaphone -- constant pulsing damage/knockback/stagger
  // zone centered on the player, ticking on its own interval.
  function updateMegaphone(inst, lvl, dt) {
    inst.auraTimer = (inst.auraTimer || 0) - dt * (game.passiveCdMult || 1);
    if (inst.auraTimer > 0) return;
    inst.auraTimer += lvl.tickInterval;
    const radius = lvl.radius * (game.passiveAreaMult || 1);
    const dmg = lvl.damage * (game.passiveDamageMult || 1);
    for (const en of enemies) {
      const dx = en.x - player.x, dy = en.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d > radius + en.def.radius) continue;
      damageEnemy(en, dmg);
      const ang = d > 0.001 ? Math.atan2(dy, dx) : Math.random() * Math.PI * 2;
      en.kbX += Math.cos(ang) * lvl.knockback;
      en.kbY += Math.sin(ang) * lvl.knockback;
      en.staggerT = Math.max(en.staggerT, lvl.staggerDuration);
    }
  }

  // Aura-buff family: sound system -- doesn't damage anything, just parks
  // its radius/multiplier on `game.soundSystem` for updateWeapons/updateAllies
  // to read when speeding up cooldown recovery for the player and nearby allies.
  function updateSoundSystem(inst, lvl) {
    game.soundSystem = { radius: lvl.radius, mult: lvl.cdBoostMult };
  }

  function updateSustainedWeapons(dt) {
    game.soundSystem = null;
    for (const inst of player.weapons) {
      const def = WEAPON_BY_ID[inst.id];
      if (!def.sustained) continue;
      const lvl = def.levels[inst.level - 1];
      if (def.family === 'orbit') updateBanner(inst, lvl, dt);
      else if (def.family === 'aura') updateMegaphone(inst, lvl, dt);
      else if (def.family === 'aura-buff') updateSoundSystem(inst, lvl);
    }
  }

  // ---- projectiles / throwables / zones --------------------------------------
  function updateProjectiles(dt) {
    for (const p of projectiles) {
      if (p.kind === 'brick') {
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.traveled += Math.hypot(p.vx, p.vy) * dt;
        for (const en of enemies) {
          if (p.hitSet.has(en)) continue;
          const d = Math.hypot(en.x - p.x, en.y - p.y);
          if (d < en.def.radius + 7) {
            damageEnemy(en, p.damage);
            p.hitSet.add(en);
            p.pierceLeft--;
            if (p.pierceLeft <= 0) { p.dead = true; break; }
          }
        }
        if (p.traveled > p.maxRange) p.dead = true;
      } else if (p.kind === 'chain') {
        const dx = Math.cos(p.angle), dy = Math.sin(p.angle);
        if (p.phase === 'out') {
          p.x += dx * p.speed * dt; p.y += dy * p.speed * dt;
          p.traveled += p.speed * dt;
          if (p.traveled >= p.maxRange) { p.phase = 'return'; p.hitSet = new Set(); }
        } else {
          const ddx = player.x - p.x, ddy = player.y - p.y;
          const dd = Math.hypot(ddx, ddy) || 1;
          p.x += (ddx / dd) * p.speed * dt;
          p.y += (ddy / dd) * p.speed * dt;
          if (dd < 22) p.dead = true;
        }
        for (const en of enemies) {
          if (p.hitSet.has(en)) continue;
          const d = Math.hypot(en.x - p.x, en.y - p.y);
          if (d < en.def.radius + 11) {
            damageEnemy(en, p.damage);
            p.hitSet.add(en);
          }
        }
      }
    }
    projectiles = projectiles.filter(p => !p.dead);
  }

  function updateThrowables(dt) {
    for (const t of throwables) {
      t.t += dt;
      if (t.t >= t.duration) {
        zones.push({
          type: 'fire', x: t.x1, y: t.y1, radius: t.poolRadius,
          damagePerTick: t.damage, tickInterval: t.tickInterval,
          tickTimer: 0, life: t.poolDuration,
        });
        effects.push({ type: 'explode', x: t.x1, y: t.y1, t: 0, duration: 0.25 });
        t.dead = true;
      }
    }
    throwables = throwables.filter(t => !t.dead);
  }

  function updateZones(dt) {
    for (const z of zones) {
      z.life -= dt;
      if (z.type === 'smoke') continue; // utility only, no direct damage
      z.tickTimer -= dt;
      if (z.tickTimer <= 0) {
        z.tickTimer += z.tickInterval;
        for (const en of enemies) {
          const d = Math.hypot(en.x - z.x, en.y - z.y);
          if (d < z.radius + en.def.radius * 0.5) damageEnemy(en, z.damagePerTick);
        }
      }
    }
    zones = zones.filter(z => z.life > 0);
  }

  // ---- damage / death -------------------------------------------------------
  function damageEnemy(en, dmg) {
    if (en.dead) return;
    en.hp -= dmg;
    effects.push({ type: 'hit', x: en.x, y: en.y, t: 0, duration: 0.12 });
    spawnParticles(en.x, en.y, '#fff2a8', 3, { speed: 70, life: 0.22, size: 2 });
    pushDamageNumber(en.x, en.y - en.def.radius, dmg, { big: dmg >= 22, color: dmg >= 22 ? '#ffd54a' : '#fff' });
    if (dmg >= 18) triggerShake(Math.min(9, dmg * 0.3));
    if (window.GAME_AUDIO && game.sfxHitBudget > 0) {
      game.sfxHitBudget--;
      window.GAME_AUDIO.hitTick(Math.min(1, dmg / 30), false);
    }
    if (en.hp <= 0) {
      en.dead = true;
      game.kills += 1;
      effects.push({ type: 'death', x: en.x, y: en.y, t: 0, duration: 0.3 });
      spawnParticles(en.x, en.y, en.def.jacketColor || '#c31f2b', en.def.boss ? 26 : (en.isElite ? 14 : 7), {
        speed: en.def.boss ? 170 : 110, life: en.def.boss ? 0.7 : 0.45, size: 3.5,
      });
      if (en.def.boss) triggerShake(24);
      else if (en.isElite) triggerShake(10);
      if (window.GAME_AUDIO && game.sfxKillBudget > 0) {
        game.sfxKillBudget--;
        window.GAME_AUDIO.killPop(!!en.def.boss);
      }
      orbs.push({ x: en.x, y: en.y, value: en.def.xp, vx: 0, vy: 0 });
      if (en.isElite) spawnChest(en.x, en.y);
      if (en.def.propType === 'amplifier' && en.parentBoss) {
        en.parentBoss.ampDestroyed = true;
        effects.push({ type: 'ampdown', x: en.x, y: en.y, t: 0, duration: 0.6 });
        triggerShake(8);
      }
      if (en.def.boss) advanceDistrict();
    }
  }

  function damagePlayer(amount) {
    const dealt = Math.max(1, amount - (game.passiveArmour || 0));
    player.hp -= dealt;
    player.invuln = 0.6;
    effects.push({ type: 'playerhit', t: 0, duration: 0.25 });
    spawnParticles(player.x, player.y, '#e23b3b', 6, { speed: 120, life: 0.32, size: 3 });
    pushDamageNumber(player.x, player.y - player.radius - 6, dealt, { color: '#ff6b6b', big: dealt >= 16 });
    triggerShake(Math.min(16, dealt * 0.9));
    if (window.GAME_AUDIO && game.sfxHitBudget > 0) {
      game.sfxHitBudget--;
      window.GAME_AUDIO.hitTick(Math.min(1, dealt / 20), true);
    }
    if (player.hp <= 0) {
      player.hp = 0;
      game.mode = 'ended';
      game.endedReason = 'death';
      game.titleAutoStartTimer = 2.5;
      triggerShake(26);
      if (window.GAME_AUDIO) {
        window.GAME_AUDIO.duck();
        window.GAME_AUDIO.gameOverCue();
        window.GAME_AUDIO.setBossIntensity(false);
      }
    }
  }

  // ---- XP orbs --------------------------------------------------------------
  function updateOrbs(dt) {
    const magnetR = 110;
    for (const o of orbs) {
      const dx = player.x - o.x, dy = player.y - o.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < magnetR) {
        const pull = 520;
        o.vx = (dx / d) * pull;
        o.vy = (dy / d) * pull;
      } else {
        o.vx *= 0.9; o.vy *= 0.9;
      }
      o.x += o.vx * dt; o.y += o.vy * dt;
      if (d < player.radius + 9) {
        o.collected = true;
        player.xp += o.value;
        spawnParticles(o.x, o.y, '#4fd8e8', 3, { speed: 60, life: 0.22, size: 2 });
      }
    }
    orbs = orbs.filter(o => !o.collected);
  }

  // ---- chests & evolutions ---------------------------------------------------
  function spawnChest(x, y) {
    chests.push({ x, y, radius: 20, bob: Math.random() * Math.PI * 2 });
  }

  // Each evolved weapon def names the base weapon (evolutionOf) and the
  // passive it needs (requiresPassive). Opening a chest is the trigger: any
  // ready evolution fires immediately, in place, on the base weapon's
  // existing instance -- no new engine special-casing per evolution.
  function tryEvolutions() {
    for (const w of WEAPONS) {
      if (!w.evolved) continue;
      if (player.weapons.some(inst => inst.id === w.id)) continue;
      const base = player.weapons.find(inst => inst.id === w.evolutionOf);
      if (!base || base.level < 8) continue;
      if (getPassiveLevel(w.requiresPassive) < 1) continue;
      base.id = w.id;
      base.level = 1;
      base.cooldown = 0;
      effects.push({ type: 'evolve', x: player.x, y: player.y, t: 0, duration: 0.8 });
      if (window.GAME_AUDIO) window.GAME_AUDIO.stinger();
    }
  }

  function openChest(c) {
    player.hp = Math.min(player.maxHp, player.hp + 15);
    orbs.push({ x: c.x - 8, y: c.y, value: 20, vx: 0, vy: 0 });
    orbs.push({ x: c.x + 8, y: c.y, value: 20, vx: 0, vy: 0 });
    effects.push({ type: 'chestopen', x: c.x, y: c.y, t: 0, duration: 0.5 });
    spawnParticles(c.x, c.y, '#ffd54a', 12, { speed: 140, life: 0.5, size: 3 });
    triggerShake(6);
    tryEvolutions();
  }

  function updateChests(dt) {
    for (const c of chests) {
      c.bob += dt * 2;
      const d = Math.hypot(player.x - c.x, player.y - c.y);
      if (d < player.radius + c.radius) {
        c.dead = true;
        openChest(c);
      }
    }
    chests = chests.filter(c => !c.dead);
  }

  // ---- leveling & upgrade choices --------------------------------------------
  function buildLevelUpOptions() {
    const pool = [];
    for (const w of WEAPONS) {
      if (w.evolved) continue;
      const evolvedOwned = player.weapons.some(inst => {
        const d = WEAPON_BY_ID[inst.id];
        return d && d.evolutionOf === w.id;
      });
      if (evolvedOwned) continue;
      const owned = player.weapons.find(inst => inst.id === w.id);
      if (!owned) {
        pool.push({ type: 'newWeapon', weaponId: w.id, label: `NEW: ${w.name}`, sub: w.desc });
      } else if (owned.level < 8) {
        const nextLvl = w.levels[owned.level];
        let sub;
        if (w.family === 'aura-buff') {
          sub = `cd x${(nextLvl.cdBoostMult || 1).toFixed(2)}  rng ${Math.round(nextLvl.radius || 0)}`;
        } else if (w.family === 'convert') {
          sub = `chance ${Math.round((nextLvl.chance || 0) * 100)}%  rng ${Math.round(nextLvl.range || 0)}`;
        } else if (w.family === 'summon') {
          sub = `allies ${Math.round(nextLvl.maxAllies || 0)}  dmg ${Math.round(nextLvl.damage || 0)}`;
        } else if (w.sustained) {
          sub = `dmg ${Math.round(nextLvl.damage || 0)}  rng ${Math.round(nextLvl.radius || 0)}`;
        } else {
          sub = `dmg ${Math.round(nextLvl.damage || 0)}  cd ${(nextLvl.cooldown || 0).toFixed(2)}s`;
        }
        pool.push({
          type: 'upgrade', weaponId: w.id,
          label: `${w.name} -> Lv ${owned.level + 1}`,
          sub,
        });
      }
    }
    for (const ps of PASSIVES) {
      const owned = player.passives.find(inst => inst.id === ps.id);
      const maxLvl = ps.levels.length;
      if (!owned) {
        pool.push({ type: 'newPassive', passiveId: ps.id, label: `NEW: ${ps.name}`, sub: ps.desc });
      } else if (owned.level < maxLvl) {
        pool.push({
          type: 'upgradePassive', passiveId: ps.id,
          label: `${ps.name} -> Lv ${owned.level + 1}`,
          sub: ps.desc,
        });
      }
    }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const chosen = pool.slice(0, 3);
    let fi = 0;
    while (chosen.length < 3) {
      const fb = FALLBACK_UPGRADES[fi % FALLBACK_UPGRADES.length];
      chosen.push({ type: 'fallback', id: fb.id, label: fb.name, sub: fb.desc });
      fi++;
    }
    return chosen;
  }

  function applyLevelUpChoice(choice) {
    if (choice.type === 'newWeapon') {
      player.weapons.push({ id: choice.weaponId, level: 1, cooldown: 0.3 });
    } else if (choice.type === 'upgrade') {
      const inst = player.weapons.find(w => w.id === choice.weaponId);
      if (inst) inst.level = Math.min(8, inst.level + 1);
    } else if (choice.type === 'newPassive') {
      player.passives.push({ id: choice.passiveId, level: 1 });
    } else if (choice.type === 'upgradePassive') {
      const inst = player.passives.find(p => p.id === choice.passiveId);
      if (inst) inst.level = Math.min(PASSIVE_BY_ID[choice.passiveId].levels.length, inst.level + 1);
    } else if (choice.type === 'fallback' && choice.id === 'vitality') {
      player.maxHp += 20;
      player.hp = player.maxHp;
    }
  }

  function triggerNextLevelUp() {
    if (game.pendingLevelUps <= 0) { game.paused = false; return; }
    game.pendingLevelUps--;
    game.paused = true;
    game.levelUpOptions = buildLevelUpOptions();
    game.levelUpAutoTimer = 0.5 + Math.random() * 0.4;
  }

  function resolveLevelUpChoice(idx) {
    if (!game.paused) return;
    const choice = game.levelUpOptions[idx];
    if (choice) applyLevelUpChoice(choice);
    game.levelUpOptions = [];
    triggerNextLevelUp();
  }

  // Base weight per choice type, then situational multipliers layered on
  // top -- a real weight table rather than a flat type/type/type ranking, so
  // autoplay reacts to what the run actually needs (more firepower early,
  // survivability when it's hurting) instead of picking blind.
  const AUTOPLAY_TYPE_WEIGHT = { newWeapon: 3, newPassive: 3, upgrade: 2, upgradePassive: 2, fallback: 1 };
  // Weapons/passives that work well with no aim input (auto-targeting,
  // area, or purely defensive) get a bonus, since the autoplay policy can't
  // place a throw or time a dodge the way a human aiming the joystick can.
  const AUTOPLAY_ID_BONUS = {
    brick: 1.4, chain: 1.3, megaphone: 1.5, banner: 1.2, soundsystem: 1.2,
    solidaritybloc: 1.3,
    runningshoes: 1.3, steeltoecaps: 1.2, blackblocmask: 1.3, adrenaline: 1.2,
  };
  function autoplayPickLevelUpIndex() {
    const weaponCount = player.weapons.length;
    const lowHp = player.hp / player.maxHp < 0.5;
    const weights = game.levelUpOptions.map(c => {
      let w = AUTOPLAY_TYPE_WEIGHT[c.type] || 1;
      const id = c.weaponId || c.passiveId || c.id;
      if (id && AUTOPLAY_ID_BONUS[id]) w *= AUTOPLAY_ID_BONUS[id];
      if (c.type === 'newWeapon' && weaponCount < 2) w *= 1.6; // rush a second weapon early
      if (lowHp && (c.type === 'newPassive' || c.type === 'upgradePassive' || (c.type === 'fallback' && c.id === 'vitality'))) {
        w *= 1.8;
      }
      return w;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r <= 0) return i;
    }
    return 0;
  }

  function checkLevelUp() {
    let leveled = false;
    while (player.xp >= xpToNext(game.level)) {
      player.xp -= xpToNext(game.level);
      game.level++;
      game.pendingLevelUps++;
      leveled = true;
    }
    if (leveled && !game.paused) {
      if (window.GAME_AUDIO) window.GAME_AUDIO.levelUp();
      triggerShake(4);
      triggerNextLevelUp();
    }
  }

  // ---- autoplay policy --------------------------------------------------
  // Melee weapon means full-time retreat would outrun the arc and never
  // score a hit, so the policy only kites away from the nearest cluster
  // when it's actually dangerous (surrounded, or low HP); otherwise it
  // strafes around the nearest threat to stay inside swing range and let
  // the auto-fire weapon do the work.
  function autoplayVector() {
    const DANGER_RADIUS = 95;
    // Ranged attackers threaten from well outside melee danger range, so
    // they widen both the danger-cluster catchment and the engage-target
    // search -- otherwise autoplay only ever reacts once they're already
    // adjacent, by which point their projectiles have been free hits.
    const RANGED_DANGER_RADIUS = 260;
    const RANGED_ENGAGE_RADIUS = 420;
    let nearD = Infinity, nearX = 0, nearY = 0;
    let nearRangedD = Infinity, nearRangedX = 0, nearRangedY = 0;
    let sumX = 0, sumY = 0, dangerCount = 0;
    for (const en of enemies) {
      const dx = en.x - player.x, dy = en.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d < nearD) { nearD = d; nearX = en.x; nearY = en.y; }
      if (en.def.ranged && d < nearRangedD) { nearRangedD = d; nearRangedX = en.x; nearRangedY = en.y; }
      const dangerR = en.def.ranged ? RANGED_DANGER_RADIUS : DANGER_RADIUS;
      if (d < dangerR) { sumX += en.x; sumY += en.y; dangerCount++; }
    }
    if (enemies.length === 0) {
      const t = game.elapsed * 0.35;
      return { x: Math.cos(t), y: Math.sin(t) * 0.6 };
    }
    // raised from 3 -- with a healthy-sized wave now hovering near the
    // concurrent-enemy cap, 3 nearby adds is the normal state, not an
    // emergency; treating it as one meant autoplay fled permanently and
    // never landed a hit. Only a genuine pile-on breaks off the fight now.
    const surrounded = dangerCount >= 6;
    // hysteresis, not a single instantaneous threshold -- without it, hp
    // hovering right around the cutoff (chip damage vs. passive regen
    // roughly balanced) made autoplay flicker in and out of "flee" every
    // tick, so it neither retreated far enough to actually heal nor
    // committed to the fight. Once low, stay committed to disengaging until
    // meaningfully healed back up.
    if (game.autoplayFleeing === undefined) game.autoplayFleeing = false;
    const hpFrac = player.hp / player.maxHp;
    if (hpFrac < 0.3) game.autoplayFleeing = true;
    else if (hpFrac > 0.6) game.autoplayFleeing = false;
    const lowHp = game.autoplayFleeing;
    const boss = enemies.find(en => en.def.boss);
    // mid-fight, only break off to flee once genuinely low on hp -- tolerating
    // a few weak adds is necessary to ever close the distance on a boss that
    // kites, otherwise autoplay orbits the trash forever and the fight (and
    // the ending) can never conclude.
    if (boss ? lowHp : (surrounded || lowHp)) {
      const cx = dangerCount > 0 ? sumX / dangerCount : nearX;
      const cy = dangerCount > 0 ? sumY / dangerCount : nearY;
      const dx = player.x - cx, dy = player.y - cy;
      const len = Math.hypot(dx, dy) || 1;
      return { x: dx / len, y: dy / len };
    }
    // podium bosses keep their distance and kite instead of chasing, so a
    // pure strafe policy would orbit them forever without ever closing in --
    // chase one down continuously (player outruns the boss's speed).
    if (boss) {
      const dx = boss.x - player.x, dy = boss.y - player.y;
      const d = Math.hypot(dx, dy) || 1;
      return { x: dx / d, y: dy / d };
    }
    // strafe around the nearest ranged threat in range (if any) rather than
    // whatever melee trash happens to be closest -- closing on a shooter
    // shuts down its fire lane, melee adds get cleaned up by the auto-fire
    // weapons regardless of which direction the player is strafing.
    const targetX = nearRangedD < RANGED_ENGAGE_RADIUS ? nearRangedX : nearX;
    const targetY = nearRangedD < RANGED_ENGAGE_RADIUS ? nearRangedY : nearY;
    const dx = targetX - player.x, dy = targetY - player.y;
    const d = Math.hypot(dx, dy) || 1;
    const toX = dx / d, toY = dy / d;
    const perpSide = Math.sin(game.elapsed * 0.6) >= 0 ? 1 : -1;
    const perpX = -toY * perpSide, perpY = toX * perpSide;
    // pure tangential strafing drifts the player away over time whenever
    // player speed exceeds the target's chase speed (it does, substantially,
    // for most enemies) -- blend in a pull toward the target that grows with
    // distance past melee range, so autoplay actually closes in and re-enters
    // weapon range instead of orbiting further and further out.
    const ENGAGE_RANGE = 70;
    const inwardMix = d <= ENGAGE_RANGE ? 0.12 : Math.min(0.85, 0.3 + (d - ENGAGE_RANGE) / 260);
    const vx = toX * inwardMix + perpX * (1 - inwardMix);
    const vy = toY * inwardMix + perpY * (1 - inwardMix);
    const len = Math.hypot(vx, vy) || 1;
    return { x: vx / len, y: vy / len };
  }

  // ---- update -------------------------------------------------------------
  // Continuous zone debuffs (paint slow/accuracy, smoke blind) are
  // recomputed fresh every frame from current zone overlap -- not gated by
  // a tick timer like zone damage -- so they only apply while an enemy is
  // actually standing in the puddle/cloud.
  function applyZoneEffectsToEnemies() {
    for (const en of enemies) {
      en.paintSlowMult = 1;
      en.paintAccuracyDebuff = 0;
      en.blinded = false;
    }
    for (const z of zones) {
      if (z.type === 'paint') {
        for (const en of enemies) {
          const d = Math.hypot(en.x - z.x, en.y - z.y);
          if (d < z.radius + en.def.radius * 0.5) {
            en.paintSlowMult = Math.min(en.paintSlowMult, z.slowMult);
            en.paintAccuracyDebuff = Math.max(en.paintAccuracyDebuff, z.accuracyDebuff);
          }
        }
      } else if (z.type === 'smoke') {
        for (const en of enemies) {
          const d = Math.hypot(en.x - z.x, en.y - z.y);
          if (d < z.radius + en.def.radius * 0.5) en.blinded = true;
        }
      }
    }
  }

  function updateEnemies(dt) {
    applyZoneEffectsToEnemies();
    const suits = enemies.filter(en => en.def.buffRadius);

    for (const en of enemies) {
      if (en.acquireT > 0) {
        en.acquireT -= dt;
        continue;
      }
      let dx, dy;
      if (en.blinded) {
        const wanderAngle = en.x * 0.013 + en.y * 0.017 + game.elapsed * 0.4;
        dx = Math.cos(wanderAngle); dy = Math.sin(wanderAngle);
      } else if (en.def.propType === 'amplifier' && en.parentBoss && !en.parentBoss.dead) {
        const tx = en.parentBoss.x + en.ampOffsetX;
        const ty = en.parentBoss.y + en.ampOffsetY;
        dx = tx - en.x; dy = ty - en.y;
      } else if (en.def.formation) {
        const tx = player.x + Math.cos(en.formationPerp) * en.formationOffset;
        const ty = player.y + Math.sin(en.formationPerp) * en.formationOffset;
        dx = tx - en.x; dy = ty - en.y;
      } else if (en.def.ranged) {
        const ddx = player.x - en.x, ddy = player.y - en.y;
        const d = Math.hypot(ddx, ddy) || 1;
        if (d < en.def.keepDistance * 0.85) { dx = -ddx; dy = -ddy; }
        else if (d > en.def.keepDistance * 1.15) { dx = ddx; dy = ddy; }
        else {
          const ang = Math.atan2(ddy, ddx);
          const side = Math.sin(en.x * 0.01 + en.y * 0.01 + game.elapsed * 0.5) >= 0 ? 1 : -1;
          const strafeAng = ang + (Math.PI / 2) * side;
          dx = Math.cos(strafeAng); dy = Math.sin(strafeAng);
        }
      } else {
        dx = player.x - en.x; dy = player.y - en.y;
      }
      const dist = Math.hypot(dx, dy) || 1;

      let buffSpeedMult = 1, buffDamageMult = 1;
      for (const suit of suits) {
        if (suit === en) continue;
        const bd = Math.hypot(suit.x - en.x, suit.y - en.y);
        if (bd < suit.def.buffRadius) {
          buffSpeedMult = Math.max(buffSpeedMult, suit.def.buffSpeedMult);
          buffDamageMult = Math.max(buffDamageMult, suit.def.buffDamageMult);
        }
      }

      let spd = en.def.speed * buffSpeedMult * en.paintSlowMult;
      if (en.staggerT > 0) spd *= 0.12;
      let mx = (dx / dist) * spd;
      let my = (dy / dist) * spd;
      // knockback impulse decays
      en.kbX *= Math.pow(0.001, dt);
      en.kbY *= Math.pow(0.001, dt);
      en.x += (mx + en.kbX) * dt;
      en.y += (my + en.kbY) * dt;

      en.contactCd -= dt;
      if (en.staggerT > 0) en.staggerT -= dt;
      if (en.bannerHitCd > 0) en.bannerHitCd -= dt;

      const rr = en.def.radius + player.radius;
      const playerDist = Math.hypot(player.x - en.x, player.y - en.y);
      if (playerDist < rr && player.invuln <= 0 && en.contactCd <= 0 && !en.blinded) {
        damagePlayer(en.def.contactDamage * buffDamageMult * (en.districtDmgMult || 1));
        en.contactCd = 0.5;
      }

      if (en.def.ranged && !en.blinded) {
        en.fireCooldown -= dt;
        if (en.fireCooldown <= 0 && playerDist <= en.def.fireRange) {
          en.fireCooldown = en.def.fireCooldownBase * (0.85 + Math.random() * 0.3);
          let angle = Math.atan2(player.y - en.y, player.x - en.x);
          if (en.paintAccuracyDebuff > 0) angle += (Math.random() - 0.5) * en.paintAccuracyDebuff * 1.4;
          enemyProjectiles.push({
            x: en.x, y: en.y,
            vx: Math.cos(angle) * en.def.projectileSpeed, vy: Math.sin(angle) * en.def.projectileSpeed,
            damage: en.def.projectileDamage * buffDamageMult * (en.districtDmgMult || 1),
            debuffDuration: en.def.debuffDuration, debuffSlowMult: en.def.debuffSlowMult,
            traveled: 0, maxRange: en.def.fireRange + 200,
          });
        }
      }
    }
    enemies = enemies.filter(en => !en.dead);
  }

  // Kettles are solid blockades: resolve player overlap by shoving the
  // player back out rather than merely dealing contact damage, so they
  // physically constrain movement/kiting the way a police kettle would.
  function resolveSolidCollisions() {
    for (const en of enemies) {
      if (!en.def.solid) continue;
      const dx = player.x - en.x, dy = player.y - en.y;
      const d = Math.hypot(dx, dy) || 1;
      const minD = en.def.radius + player.radius;
      if (d < minD) {
        const push = minD - d;
        player.x += (dx / d) * push;
        player.y += (dy / d) * push;
      }
    }
  }

  // Allies chase the nearest enemy within their aggro radius and melee it on
  // a cooldown; with nobody to fight they drift back toward the player.
  // Solidarity bonus: more allies alive scales everyone's damage up together.
  function updateAllies(dt) {
    const dmgMult = 1 + Math.max(0, allies.length - 1) * SOLIDARITY_BONUS_PER_ALLY;
    for (const a of allies) {
      if (a.maxLife) {
        a.life += dt;
        if (a.life >= a.maxLife) {
          a.dead = true;
          effects.push({ type: 'death', x: a.x, y: a.y, t: 0, duration: 0.3 });
          continue;
        }
      }
      const inSound = game.soundSystem && Math.hypot(a.x - player.x, a.y - player.y) <= game.soundSystem.radius;
      const cdMult = inSound ? game.soundSystem.mult : 1;
      a.attackCd -= dt * cdMult;

      let target = null, bestD2 = a.aggroRadius * a.aggroRadius;
      for (const en of enemies) {
        const dx = en.x - a.x, dy = en.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) { bestD2 = d2; target = en; }
      }

      if (target) {
        const d = Math.sqrt(bestD2) || 1;
        if (d > a.meleeRange) {
          a.x += (target.x - a.x) / d * a.speed * dt;
          a.y += (target.y - a.y) / d * a.speed * dt;
        } else if (a.attackCd <= 0) {
          damageEnemy(target, a.damage * dmgMult);
          a.attackCd = a.attackInterval;
        }
      } else {
        const dx = player.x - a.x, dy = player.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 70) {
          a.x += (dx / d) * a.speed * dt;
          a.y += (dy / d) * a.speed * dt;
        }
      }
    }
    allies = allies.filter(a => !a.dead);
  }

  function resolveAllyEnemyContact(dt) {
    for (const en of enemies) if (en.allyContactCd > 0) en.allyContactCd -= dt;
    for (const en of enemies) {
      if (en.blinded) continue;
      for (const a of allies) {
        if (en.allyContactCd > 0) break;
        const rr = en.def.radius + a.radius;
        const d = Math.hypot(en.x - a.x, en.y - a.y);
        if (d < rr) {
          a.hp -= en.def.contactDamage;
          en.allyContactCd = 0.5;
          effects.push({ type: 'hit', x: a.x, y: a.y, t: 0, duration: 0.12 });
          if (a.hp <= 0 && !a.dead) {
            a.dead = true;
            effects.push({ type: 'death', x: a.x, y: a.y, t: 0, duration: 0.3 });
          }
        }
      }
    }
  }

  function updateEnemyProjectiles(dt) {
    for (const p of enemyProjectiles) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.traveled += Math.hypot(p.vx, p.vy) * dt;
      const d = Math.hypot(player.x - p.x, player.y - p.y);
      if (d < player.radius + 7 && player.invuln <= 0) {
        damagePlayer(p.damage);
        player.debuffT = p.debuffDuration;
        player.debuffMult = p.debuffSlowMult;
        p.dead = true;
      }
      if (p.traveled > p.maxRange) p.dead = true;
    }
    enemyProjectiles = enemyProjectiles.filter(p => !p.dead);
  }

  function updateEffects(dt) {
    for (const fx of effects) fx.t += dt;
    effects = effects.filter(fx => fx.t < fx.duration);
  }

  // ---- juice: screen shake, particle bursts, floating damage numbers --------
  // Shake decays exponentially like enemy knockback (kbX/kbY) rather than a
  // fixed timer, so overlapping triggers (e.g. a boss death right after a
  // heavy hit) blend instead of resetting/cutting each other off.
  function triggerShake(mag) {
    game.shakeMag = Math.min(28, Math.max(game.shakeMag, mag));
  }

  function spawnParticles(x, y, color, count, opts) {
    opts = opts || {};
    const speed = opts.speed || 90;
    const life = opts.life || 0.4;
    const size = opts.size || 3;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.9);
      particles.push({
        x, y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        t: 0, life: life * (0.6 + Math.random() * 0.6),
        color, size: size * (0.6 + Math.random() * 0.8),
      });
    }
  }

  function updateParticles(dt) {
    for (const pt of particles) {
      pt.t += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.02, dt);
      pt.vy *= Math.pow(0.02, dt);
    }
    particles = particles.filter(pt => pt.t < pt.life);
  }

  function pushDamageNumber(x, y, amount, opts) {
    opts = opts || {};
    damageNumbers.push({
      x, y, text: String(Math.max(1, Math.round(amount))),
      t: 0, duration: 0.65,
      vy: -46, color: opts.color || '#fff', big: !!opts.big,
      jitterX: (Math.random() - 0.5) * 14,
    });
  }

  function updateDamageNumbers(dt) {
    for (const d of damageNumbers) {
      d.t += dt;
      d.y += d.vy * dt;
      d.vy *= Math.pow(0.2, dt);
    }
    damageNumbers = damageNumbers.filter(d => d.t < d.duration);
  }

  function tick(dt) {
    if (!window.GAME_AUDIO || !window.GAME_AUDIO.isPlaying()) ensureAudioResumed();

    if (game.mode === 'title') {
      titleT += dt;
      if (game.autoplay) {
        game.titleAutoStartTimer -= dt;
        if (game.titleAutoStartTimer <= 0) startRun();
      }
      syncState();
      return;
    }

    if (game.mode === 'ended') {
      if (game.autoplay) {
        game.titleAutoStartTimer -= dt;
        if (game.titleAutoStartTimer <= 0) {
          game.titleAutoStartTimer = 2.5;
          startRun();
        }
      }
      syncState();
      return;
    }

    // running
    if (game.paused) {
      if (game.autoplay) {
        game.levelUpAutoTimer -= dt;
        if (game.levelUpAutoTimer <= 0) {
          resolveLevelUpChoice(autoplayPickLevelUpIndex());
        }
      }
      syncState();
      return;
    }

    game.elapsed += dt;
    game.sfxHitBudget = 6;
    game.sfxKillBudget = 4;
    game.shakeMag *= Math.pow(0.001, dt);
    if (game.shakeMag < 0.05) game.shakeMag = 0;
    computePassiveMults();

    const inputVec = game.autoplay ? autoplayVector() : playerInputVector();
    let effSpeed = player.speed * (game.passiveSpeedMult || 1);
    if (player.debuffT > 0) {
      player.debuffT -= dt;
      effSpeed *= player.debuffMult;
    }
    player.vx = inputVec.x * effSpeed;
    player.vy = inputVec.y * effSpeed;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    updateFacing(inputVec);
    if (player.invuln > 0) player.invuln -= dt;
    // slow passive regen -- without it, a player (or autoplay) that drops low
    // early has no way back except the rare "Field medic" fallback pickup,
    // which itself requires leveling up, which requires landing kills, which
    // low HP makes autoplay unwilling to risk: a dead-end feedback loop where
    // the run neither dies nor progresses. A small trickle breaks the loop.
    if (player.hp > 0 && player.hp < player.maxHp) {
      player.hp = Math.min(player.maxHp, player.hp + 1.6 * dt);
    }

    updateDistrict(dt);
    updateSpawner(dt);
    updateBystanderSpawner(dt);
    updateBystanders(dt);
    updateSustainedWeapons(dt);
    updateWeapons(dt);
    updateEnemies(dt);
    updateBosses(dt);
    resolveSolidCollisions();
    updateAllies(dt);
    resolveAllyEnemyContact(dt);
    updateProjectiles(dt);
    updateEnemyProjectiles(dt);
    updateThrowables(dt);
    updateZones(dt);
    updateOrbs(dt);
    updateChests(dt);
    updateEffects(dt);
    updateParticles(dt);
    updateDamageNumbers(dt);
    checkLevelUp();

    syncState();
  }

  // ---- state contract -------------------------------------------------------
  function syncState() {
    window.__state = {
      mode: game.mode,
      alive: player ? player.hp > 0 : false,
      kills: game.kills,
      level: game.level,
      elapsed: Number(game.elapsed.toFixed(2)),
      weapons: player ? player.weapons.map(w => WEAPON_BY_ID[w.id].name) : [],
      passives: player ? player.passives.map(p => PASSIVE_BY_ID[p.id].name) : [],
      evolutions: player ? player.weapons.filter(w => WEAPON_BY_ID[w.id].evolved).map(w => WEAPON_BY_ID[w.id].name) : [],
      enemies: enemies.length,
      bystanders: bystanders.filter(b => !b.isNipster).length,
      nipsters: bystanders.filter(b => b.isNipster).length,
      allies: allies.length,
      chests: chests.length,
      bosses: enemies.filter(en => en.def.boss).map(b => ({
        id: b.def.id, name: b.def.name,
        hp: Math.max(0, Math.round(b.hp)), maxHp: Math.round(b.maxHp),
      })),
      stage: { index: game.stageIndex, name: (DISTRICTS[game.stageIndex] || {}).name || null, total: DISTRICTS.length },
      player: { x: player ? player.x : 0, y: player ? player.y : 0 },
      autoplay: game.autoplay,
      audio: window.GAME_AUDIO
        ? { playing: window.GAME_AUDIO.isPlaying(), muted: window.GAME_AUDIO.isMuted() }
        : { playing: false, muted: false },
      ended: game.mode === 'ended' ? game.endedReason : false,
    };
  }
  syncState();

  // ---- rendering: world -----------------------------------------------------
  function worldToScreen(x, y) {
    return { x: x - player.x + cssW / 2, y: y - player.y + cssH / 2 };
  }

  function drawGrid() {
    const spacing = 64;
    const offX = ((-player.x % spacing) + spacing) % spacing;
    const offY = ((-player.y % spacing) + spacing) % spacing;
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offX; x < cssW; x += spacing) {
      ctx.moveTo(x, 0); ctx.lineTo(x, cssH);
    }
    for (let y = offY; y < cssH; y += spacing) {
      ctx.moveTo(0, y); ctx.lineTo(cssW, y);
    }
    ctx.stroke();
  }

  function drawPlayer() {
    const s = worldToScreen(player.x, player.y);
    const flash = player.invuln > 0 && Math.floor(game.elapsed * 20) % 2 === 0;
    ctx.save();
    ctx.translate(s.x, s.y);
    const facing = player.facing;

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, player.radius + 6, player.radius * 0.9, player.radius * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();

    // body (hoodie)
    ctx.fillStyle = flash ? '#888' : '#1c1c1c';
    ctx.beginPath();
    ctx.roundRect(-11, -6, 22, 26, 6);
    ctx.fill();

    // scarf
    ctx.fillStyle = '#c31f2b';
    ctx.beginPath();
    ctx.ellipse(0, -2, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // head + mask
    ctx.fillStyle = '#1c1c1c';
    ctx.beginPath();
    ctx.arc(0, -16, 10, 0, Math.PI * 2);
    ctx.fill();
    // eyes slit
    ctx.fillStyle = '#e8e8e8';
    const ex = Math.cos(facing) * 3;
    const ey = -16 + Math.sin(facing) * 1.5;
    ctx.beginPath();
    ctx.roundRect(ex - 5, ey - 1.5, 10, 3, 1.5);
    ctx.fill();

    // facing indicator (bat)
    ctx.save();
    ctx.rotate(facing);
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(8, 4);
    ctx.lineTo(24, 8);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  // Small party-blue armband worn by the enemy faction's rank and file --
  // read as a shared branding touch layered on top of each type's own art.
  function drawPartyArmband(x, y) {
    ctx.fillStyle = '#2f5fe0';
    ctx.fillRect(x - 4, y - 2.5, 8, 5);
  }

  function drawEnemyBody(en) {
    const r = en.def.radius;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(0, r + 4, r * 0.8, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();

    if (en.def.id === 'troll') {
      // tiny hunched swarm creature
      ctx.fillStyle = en.def.jacketColor;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.1, r * 0.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8c9c9';
      ctx.beginPath();
      ctx.arc(0, -r * 0.7, r * 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a0a0a';
      ctx.fillRect(-r * 0.35, -r * 0.8, 2.5, 2.5);
      ctx.fillRect(r * 0.15, -r * 0.8, 2.5, 2.5);
      return;
    }

    if (en.def.id === 'torchbearer') {
      // robed marcher carrying a torch
      ctx.fillStyle = en.def.jacketColor;
      ctx.beginPath();
      ctx.moveTo(-11, 16);
      ctx.lineTo(-9, -8);
      ctx.lineTo(9, -8);
      ctx.lineTo(11, 16);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = en.def.bootColor;
      ctx.fillRect(-9, 12, 7, 6);
      ctx.fillRect(2, 12, 7, 6);
      drawPartyArmband(-9, 0);
      ctx.fillStyle = '#c98f6b';
      ctx.beginPath();
      ctx.arc(0, -15, 8, 0, Math.PI * 2);
      ctx.fill();
      // torch pole + flame
      ctx.strokeStyle = '#6b4a2a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(13, 6);
      ctx.lineTo(13, -22);
      ctx.stroke();
      const flick = Math.sin(titleT * 12 + en.x) * 2;
      ctx.fillStyle = '#ff9c2b';
      ctx.beginPath();
      ctx.moveTo(13, -22);
      ctx.quadraticCurveTo(13 + 6 + flick, -30, 13, -38);
      ctx.quadraticCurveTo(13 - 6 - flick, -30, 13, -22);
      ctx.fill();
      ctx.fillStyle = '#ffe08a';
      ctx.beginPath();
      ctx.arc(13, -28, 3, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (en.def.id === 'suit') {
      // broad tanky figure in a suit & tie, radiating a buff aura ring
      const pulse = 0.5 + 0.5 * Math.sin(titleT * 3 + en.x * 0.01);
      ctx.strokeStyle = `rgba(120,160,255,${0.12 + pulse * 0.08})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, en.def.buffRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = en.def.jacketColor;
      ctx.beginPath();
      ctx.roundRect(-14, -8, 28, 28, 5);
      ctx.fill();
      ctx.fillStyle = en.def.bootColor;
      ctx.fillRect(-12, 18, 10, 6);
      ctx.fillRect(2, 18, 10, 6);
      ctx.fillStyle = '#c98f6b';
      ctx.beginPath();
      ctx.arc(0, -17, 10, 0, Math.PI * 2);
      ctx.fill();
      // tie
      ctx.fillStyle = '#c31f2b';
      ctx.beginPath();
      ctx.moveTo(-3, -6); ctx.lineTo(3, -6); ctx.lineTo(2, 16); ctx.lineTo(0, 20); ctx.lineTo(-2, 16);
      ctx.closePath();
      ctx.fill();
      return;
    }

    if (en.def.id === 'propagandist') {
      // slim ranged figure clutching leaflets, standoffish stance
      ctx.fillStyle = en.def.jacketColor;
      ctx.beginPath();
      ctx.roundRect(-8, -6, 16, 22, 4);
      ctx.fill();
      ctx.fillStyle = en.def.bootColor;
      ctx.fillRect(-7, 14, 6, 6);
      ctx.fillRect(1, 14, 6, 6);
      drawPartyArmband(-7, -1);
      ctx.fillStyle = '#c98f6b';
      ctx.beginPath();
      ctx.arc(0, -14, 7, 0, Math.PI * 2);
      ctx.fill();
      // leaflet in hand
      ctx.fillStyle = '#e8ded0';
      ctx.save();
      ctx.translate(9, -2);
      ctx.rotate(0.3);
      ctx.fillRect(-4, -5, 8, 6);
      ctx.restore();
      return;
    }

    if (en.def.id === 'kettle') {
      // heavy barricade-like blockade figure, riot shield up front
      ctx.fillStyle = en.def.jacketColor;
      ctx.beginPath();
      ctx.roundRect(-16, -10, 32, 34, 5);
      ctx.fill();
      ctx.fillStyle = en.def.bootColor;
      ctx.fillRect(-13, 22, 11, 7);
      ctx.fillRect(2, 22, 11, 7);
      ctx.fillStyle = '#8a8f96';
      ctx.beginPath();
      ctx.roundRect(-6, -22, 12, 20, 3);
      ctx.fill();
      ctx.strokeStyle = '#4a4f56';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-6, -22, 12, 20);
      drawPartyArmband(-16, 0);
      ctx.fillStyle = '#c98f6b';
      ctx.beginPath();
      ctx.arc(0, -20, 8, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (en.def.id === 'nipster') {
      // revealed fast aggressor -- sharp, angular, bared grin
      ctx.fillStyle = en.def.jacketColor;
      ctx.beginPath();
      ctx.roundRect(-9, -6, 18, 20, 4);
      ctx.fill();
      ctx.fillStyle = en.def.bootColor;
      ctx.fillRect(-8, 12, 6, 6);
      ctx.fillRect(2, 12, 6, 6);
      drawPartyArmband(-9, -1);
      ctx.fillStyle = '#c98f6b';
      ctx.beginPath();
      ctx.arc(0, -14, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a0a0a';
      ctx.fillRect(-4, -12, 8, 2);
      return;
    }

    if (en.def.id === 'derredner') {
      // demagogue at a podium, arm raised mid-speech, blue party suit
      ctx.fillStyle = '#6b4a2a';
      ctx.fillRect(-22, 2, 14, 22);
      ctx.strokeStyle = '#3a2a18';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-22, 2, 14, 22);
      ctx.fillStyle = en.def.jacketColor;
      ctx.beginPath();
      ctx.roundRect(-16, -10, 32, 30, 6);
      ctx.fill();
      ctx.fillStyle = en.def.bootColor;
      ctx.fillRect(-13, 20, 10, 6);
      ctx.fillRect(3, 20, 10, 6);
      ctx.fillStyle = '#c31f2b';
      ctx.beginPath();
      ctx.moveTo(-3, -8); ctx.lineTo(3, -8); ctx.lineTo(2, 18); ctx.lineTo(0, 22); ctx.lineTo(-2, 18);
      ctx.closePath();
      ctx.fill();
      // raised arm
      ctx.save();
      ctx.translate(14, -4);
      ctx.rotate(-0.9);
      ctx.fillStyle = en.def.jacketColor;
      ctx.fillRect(-4, -18, 8, 20);
      ctx.restore();
      ctx.fillStyle = '#c98f6b';
      ctx.beginPath();
      ctx.arc(0, -20, 11, 0, Math.PI * 2);
      ctx.fill();
      // shout burst
      const shoutPulse = 0.5 + 0.5 * Math.sin(titleT * 6 + en.x * 0.01);
      ctx.strokeStyle = `rgba(143,176,255,${0.15 + shoutPulse * 0.15})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, -34, 8 + i * 7 + shoutPulse * 3, -0.8, 0.8);
        ctx.stroke();
      }
      return;
    }

    if (en.def.id === 'diefunktionaerin') {
      // sharp coordinator figure, wide buff aura, pointing to reposition
      const pulse = 0.5 + 0.5 * Math.sin(titleT * 3 + en.x * 0.01);
      ctx.strokeStyle = `rgba(90,140,255,${0.14 + pulse * 0.1})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, en.def.buffRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = en.def.jacketColor;
      ctx.beginPath();
      ctx.moveTo(-14, 20);
      ctx.lineTo(-11, -10);
      ctx.lineTo(11, -10);
      ctx.lineTo(14, 20);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = en.def.bootColor;
      ctx.fillRect(-12, 18, 10, 6);
      ctx.fillRect(2, 18, 10, 6);
      ctx.fillStyle = '#c98f6b';
      ctx.beginPath();
      ctx.arc(0, -18, 10, 0, Math.PI * 2);
      ctx.fill();
      // pointing arm
      ctx.save();
      ctx.translate(11, -2);
      ctx.rotate(-0.3);
      ctx.fillStyle = en.def.jacketColor;
      ctx.fillRect(0, -4, 20, 7);
      ctx.restore();
      // clipboard
      ctx.fillStyle = '#e8ded0';
      ctx.fillRect(-19, -4, 8, 11);
      ctx.strokeStyle = '#8a8060';
      ctx.lineWidth = 1;
      ctx.strokeRect(-19, -4, 8, 11);
      return;
    }

    if (en.def.id === 'amplifier') {
      // PA speaker stack -- Der Redner's destructible amplification
      ctx.fillStyle = en.def.jacketColor;
      ctx.beginPath();
      ctx.roundRect(-12, -22, 24, 20, 3);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-14, -2, 28, 24, 3);
      ctx.fill();
      ctx.strokeStyle = '#3f6bd6';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-12, -22, 24, 20);
      ctx.strokeRect(-14, -2, 28, 24);
      ctx.fillStyle = '#8fb0ff';
      ctx.beginPath();
      ctx.arc(0, -12, 5, 0, Math.PI * 2);
      ctx.arc(0, 10, 6, 0, Math.PI * 2);
      ctx.fill();
      const blink = Math.sin(titleT * 8 + en.x) > 0;
      ctx.fillStyle = blink ? '#4fe8a0' : '#1a3a1a';
      ctx.beginPath();
      ctx.arc(-9, -19, 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    // default: skinhead goon -- bomber jacket & boots
    ctx.fillStyle = en.def.jacketColor;
    ctx.beginPath();
    ctx.roundRect(-10, -6, 20, 20, 4);
    ctx.fill();
    ctx.fillStyle = en.def.bootColor;
    ctx.fillRect(-9, 12, 7, 6);
    ctx.fillRect(2, 12, 7, 6);
    drawPartyArmband(-9, -1);
    ctx.fillStyle = '#c98f6b';
    ctx.beginPath();
    ctx.arc(0, -14, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawEnemy(en) {
    const s = worldToScreen(en.x, en.y);
    ctx.save();
    ctx.translate(s.x, s.y);
    if (en.isElite) {
      ctx.strokeStyle = '#ffd54a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, en.def.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawEnemyBody(en);
    ctx.restore();

    // hp bar
    if (en.hp < en.maxHp) {
      const w = 24;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(s.x - w / 2, s.y - en.def.radius - 14, w, 4);
      ctx.fillStyle = '#e23b3b';
      ctx.fillRect(s.x - w / 2, s.y - en.def.radius - 14, w * Math.max(0, en.hp / en.maxHp), 4);
    }
  }

  function drawEffects() {
    for (const fx of effects) {
      const p = fx.t / fx.duration;
      if (fx.type === 'swing') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(fx.facing);
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = '#e8e8e8';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        const halfArc = (fx.arcDeg * Math.PI / 180) / 2;
        ctx.beginPath();
        ctx.arc(0, 0, fx.range * (0.4 + 0.6 * p), -halfArc, halfArc);
        ctx.stroke();
        ctx.restore();
        ctx.globalAlpha = 1;
      } else if (fx.type === 'hit') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(s.x, s.y, 6 + p * 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (fx.type === 'death') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = '#c31f2b';
        ctx.lineWidth = 3;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const r = 4 + p * 18;
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r);
          ctx.stroke();
        }
        ctx.restore();
      } else if (fx.type === 'playerhit') {
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.35;
        ctx.fillStyle = '#c31f2b';
        ctx.fillRect(0, 0, cssW, cssH);
        ctx.restore();
      } else if (fx.type === 'reveal') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = '#ff2b2b';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 10 + p * 40, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (fx.type === 'convert') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.fillStyle = '#8a3a8a';
        ctx.beginPath();
        ctx.arc(s.x, s.y, 5 + p * 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (fx.type === 'flare') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.fillStyle = '#fff2a8';
        ctx.beginPath();
        ctx.arc(s.x, s.y, 14 * (1 - p), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ff9c2b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 20 + p * 20, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (fx.type === 'chestopen') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = '#ffd54a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 10 + p * 50, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (fx.type === 'evolve') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.8;
        ctx.strokeStyle = '#4fe8a0';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 20 + p * 90, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (fx.type === 'bossintro') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.9;
        ctx.strokeStyle = '#3f6bd6';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 30 + p * 160, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (fx.type === 'speak') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = '#8fb0ff';
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(s.x, s.y - 30, 14 + p * 22 + i * 8, -0.7, 0.7);
          ctx.stroke();
        }
        ctx.restore();
      } else if (fx.type === 'regroup') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = '#3f6bd6';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(s.x, s.y, 20 + p * 180, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else if (fx.type === 'ampdown') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = '#ffd54a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 8 + p * 40, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (fx.type === 'district') {
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.4;
        ctx.fillStyle = '#3f6bd6';
        ctx.fillRect(0, 0, cssW, cssH);
        ctx.restore();
      } else if (fx.type === 'explode') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.fillStyle = '#ff9c2b';
        ctx.beginPath();
        ctx.arc(s.x, s.y, 6 + p * 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffd54a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 10 + p * 42, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawParticles() {
    for (const pt of particles) {
      const p = pt.t / pt.life;
      const s = worldToScreen(pt.x, pt.y);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(0.5, pt.size * (1 - p * 0.5)), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawDamageNumbers() {
    for (const d of damageNumbers) {
      const p = d.t / d.duration;
      const s = worldToScreen(d.x + d.jitterX, d.y);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p);
      ctx.textAlign = 'center';
      ctx.font = `bold ${d.big ? 18 : 13}px sans-serif`;
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.lineWidth = 3;
      ctx.strokeText(d.text, s.x, s.y);
      ctx.fillStyle = d.color;
      ctx.fillText(d.text, s.x, s.y);
      ctx.restore();
    }
  }

  function drawOrbs() {
    for (const o of orbs) {
      const s = worldToScreen(o.x, o.y);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(titleT * 3);
      ctx.fillStyle = '#4fd8e8';
      ctx.beginPath();
      ctx.moveTo(0, -6); ctx.lineTo(5, 0); ctx.lineTo(0, 6); ctx.lineTo(-5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawChests() {
    for (const c of chests) {
      const s = worldToScreen(c.x, c.y);
      const bob = Math.sin(c.bob) * 3;
      ctx.save();
      ctx.translate(s.x, s.y + bob);
      ctx.fillStyle = '#4a3218';
      ctx.beginPath();
      ctx.roundRect(-15, -14, 30, 10, 3);
      ctx.fill();
      ctx.fillStyle = '#6b4a2a';
      ctx.beginPath();
      ctx.roundRect(-14, -6, 28, 18, 3);
      ctx.fill();
      ctx.strokeStyle = '#ffd54a';
      ctx.lineWidth = 2;
      ctx.strokeRect(-14, -6, 28, 18);
      ctx.fillStyle = '#ffd54a';
      ctx.fillRect(-3, -8, 6, 10);
      ctx.restore();
    }
  }

  // Deliberately never reads b.isNipster -- a disguised Nipster must render
  // pixel-identical to a real bystander until updateBystanders() reveals it.
  function drawBystander(b) {
    const s = worldToScreen(b.x, b.y);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 15, 9, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    const variant = Math.sin(b.x * 0.05 + b.y * 0.05) > 0;
    ctx.fillStyle = variant ? '#5a6b7a' : '#7a6b5a';
    ctx.beginPath();
    ctx.roundRect(-8, -4, 16, 20, 5);
    ctx.fill();
    ctx.fillStyle = '#c98f6b';
    ctx.beginPath();
    ctx.arc(0, -12, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBystanders() {
    for (const b of bystanders) drawBystander(b);
  }

  function drawAlly(a) {
    const s = worldToScreen(a.x, a.y);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 14, 10, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1c1c1c';
    ctx.beginPath();
    ctx.roundRect(-9, -5, 18, 20, 5);
    ctx.fill();
    ctx.fillStyle = '#c31f2b';
    ctx.beginPath();
    ctx.ellipse(0, -1, 7, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c98f6b';
    ctx.beginPath();
    ctx.arc(0, -13, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (a.hp < a.maxHp) {
      const w = 20;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(s.x - w / 2, s.y - 24, w, 4);
      ctx.fillStyle = '#3fc25b';
      ctx.fillRect(s.x - w / 2, s.y - 24, w * Math.max(0, a.hp / a.maxHp), 4);
    }
  }

  function drawAllies() {
    for (const a of allies) drawAlly(a);
  }

  function drawZones() {
    for (const z of zones) {
      const s = worldToScreen(z.x, z.y);
      const flicker = 0.75 + 0.25 * Math.sin(titleT * 10 + z.x);
      ctx.save();
      if (z.type === 'paint') {
        ctx.globalAlpha = 0.5 * Math.min(1, z.life);
        ctx.fillStyle = '#c23fd6';
        ctx.beginPath();
        ctx.arc(s.x, s.y, z.radius * flicker, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.65 * Math.min(1, z.life);
        ctx.fillStyle = '#8a1f9e';
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + z.x * 0.01;
          ctx.beginPath();
          ctx.arc(s.x + Math.cos(a) * z.radius * 0.5, s.y + Math.sin(a) * z.radius * 0.5, z.radius * 0.18, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (z.type === 'smoke') {
        ctx.globalAlpha = 0.4 * Math.min(1, z.life);
        ctx.fillStyle = '#9aa0a6';
        for (let i = 0; i < 4; i++) {
          const a = titleT * 0.6 + i * 1.6;
          const ox = Math.cos(a) * z.radius * 0.25;
          const oy = Math.sin(a) * z.radius * 0.25;
          ctx.beginPath();
          ctx.arc(s.x + ox, s.y + oy, z.radius * (0.55 + 0.1 * Math.sin(a * 2)), 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.globalAlpha = 0.45 * Math.min(1, z.life);
        ctx.fillStyle = '#ff6a1f';
        ctx.beginPath();
        ctx.arc(s.x, s.y, z.radius * flicker, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.6 * Math.min(1, z.life);
        ctx.fillStyle = '#ffcf4a';
        ctx.beginPath();
        ctx.arc(s.x, s.y, z.radius * 0.45 * flicker, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawBanners() {
    const inst = player.weapons.find(w => WEAPON_BY_ID[w.id].family === 'orbit');
    if (!inst || !inst.orbitPositions) return;
    for (const pos of inst.orbitPositions) {
      const s = worldToScreen(pos.x, pos.y);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(Math.atan2(pos.y - player.y, pos.x - player.x) + Math.PI / 2);
      ctx.fillStyle = '#c31f2b';
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(8, -6);
      ctx.lineTo(6, 10);
      ctx.lineTo(-6, 10);
      ctx.lineTo(-8, -6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawMegaphoneAura() {
    const inst = player.weapons.find(w => WEAPON_BY_ID[w.id].family === 'aura');
    if (!inst) return;
    const def = WEAPON_BY_ID[inst.id];
    const lvl = def.levels[inst.level - 1];
    const s = worldToScreen(player.x, player.y);
    const pulse = 1 - Math.min(1, Math.max(0, (inst.auraTimer || 0) / lvl.tickInterval));
    const radius = lvl.radius * (game.passiveAreaMult || 1);
    ctx.save();
    ctx.globalAlpha = 0.12 + pulse * 0.16;
    ctx.strokeStyle = '#4fd8e8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(s.x, s.y, radius * (0.85 + pulse * 0.15), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawEnemyProjectiles() {
    for (const p of enemyProjectiles) {
      const s = worldToScreen(p.x, p.y);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(Math.atan2(p.vy, p.vx));
      ctx.fillStyle = '#e8ded0';
      ctx.fillRect(-5, -3, 10, 6);
      ctx.strokeStyle = '#4a3a18';
      ctx.lineWidth = 1;
      ctx.strokeRect(-5, -3, 10, 6);
      ctx.restore();
    }
  }

  function drawThrowables() {
    for (const t of throwables) {
      const p = t.t / t.duration;
      const x = t.x0 + (t.x1 - t.x0) * p;
      const y = t.y0 + (t.y1 - t.y0) * p - Math.sin(p * Math.PI) * 90;
      const s = worldToScreen(x, y);
      ctx.save();
      ctx.fillStyle = '#5c8a3a';
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, 5, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff9c2b';
      ctx.beginPath();
      ctx.arc(s.x, s.y - 7, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawProjectiles() {
    for (const p of projectiles) {
      const s = worldToScreen(p.x, p.y);
      if (p.kind === 'brick') {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.fillStyle = '#a5502b';
        ctx.fillRect(-6, -4, 12, 8);
        ctx.strokeStyle = '#5c2c14';
        ctx.lineWidth = 1;
        ctx.strokeRect(-6, -4, 12, 8);
        ctx.restore();
      } else if (p.kind === 'chain') {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(titleT * 8);
        ctx.strokeStyle = '#c7c7c7';
        ctx.lineWidth = 3;
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.ellipse(i * 6, 0, 5, 3, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  function drawHUD() {
    // HP bar
    const barW = Math.min(280, cssW - 32);
    const barX = 16, barY = 16;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(barX - 3, barY - 3, barW + 6, 22);
    ctx.fillStyle = '#3a0d0d';
    ctx.fillRect(barX, barY, barW, 16);
    const hpFrac = Math.max(0, player.hp / player.maxHp);
    ctx.fillStyle = hpFrac > 0.3 ? '#3fc25b' : '#e23b3b';
    ctx.fillRect(barX, barY, barW * hpFrac, 16);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.strokeRect(barX, barY, barW, 16);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.ceil(player.hp)} / ${player.maxHp}`, barX + barW / 2, barY + 12);

    // XP / level bar
    const xpBarY = barY + 22;
    const need = xpToNext(game.level);
    const xpFrac = Math.max(0, Math.min(1, player.xp / need));
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(barX - 3, xpBarY - 3, barW + 6, 12);
    ctx.fillStyle = '#1a2a3a';
    ctx.fillRect(barX, xpBarY, barW, 6);
    ctx.fillStyle = '#4fd8e8';
    ctx.fillRect(barX, xpBarY, barW * xpFrac, 6);
    ctx.textAlign = 'left';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(`Lv ${game.level}`, barX, xpBarY + 24);

    // kills / timer
    ctx.textAlign = 'left';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(`Kills: ${game.kills}`, barX + 60, xpBarY + 24);
    const t = game.elapsed;
    const mm = Math.floor(t / 60).toString().padStart(2, '0');
    const ss = Math.floor(t % 60).toString().padStart(2, '0');
    ctx.textAlign = 'right';
    ctx.fillText(`${mm}:${ss}`, cssW - 16, barY + 12);
    ctx.textAlign = 'left';

    if (game.autoplay) {
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font = '11px sans-serif';
      ctx.fillText('AUTOPLAY', barX, xpBarY + 44);
    }

    // joystick visual
    if (joystick.active) {
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(joystick.ox, joystick.oy, joystick.maxR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      const dx = joystick.cx - joystick.ox, dy = joystick.cy - joystick.oy;
      const len = Math.min(Math.hypot(dx, dy), joystick.maxR);
      const ang = Math.atan2(dy, dx);
      ctx.arc(joystick.ox + Math.cos(ang) * len, joystick.oy + Math.sin(ang) * len, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // District/boss HUD: a big fixed bar for whichever boss is currently up,
  // plus a small district readout beneath it -- reads straight off
  // game.stageIndex/DISTRICTS and whatever enemy currently has def.boss.
  function drawBossBar() {
    const dist = currentDistrict();
    if (dist) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillText(`District ${game.stageIndex + 1}/${DISTRICTS.length}: ${dist.name}`, cssW / 2, 94);
      ctx.restore();
    }
    const boss = activeBoss();
    if (!boss) return;
    const w = Math.min(420, cssW - 60);
    const x = cssW / 2 - w / 2, y = 102;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 4, y - 4, w + 8, 26);
    ctx.fillStyle = '#1a1a2a';
    ctx.fillRect(x, y, w, 18);
    const frac = Math.max(0, boss.hp / boss.maxHp);
    ctx.fillStyle = '#3f6bd6';
    ctx.fillRect(x, y, w * frac, 18);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, 18);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(boss.def.name, cssW / 2, y + 13);
    if (boss.def.bossBehavior === 'orator' && !boss.ampDestroyed) {
      ctx.font = '11px sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillText('destroy the amplifier to stop the spawns', cssW / 2, y + 38);
    }
    ctx.restore();
  }

  function drawEndScreen() {
    // titleAutoStartTimer counts down from 2.5 the instant the run ends, so
    // it doubles as a free "time since ended" clock for a short intro
    // animation without needing another timer on `game`.
    const sinceEnd = Math.max(0, 2.5 - game.titleAutoStartTimer);
    const introP = Math.min(1, sinceEnd / 0.5);
    const rise = (1 - introP) * 22;

    ctx.save();
    ctx.fillStyle = `rgba(0,0,0,${0.65 * introP})`;
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.textAlign = 'center';
    ctx.globalAlpha = introP;
    if (game.endedReason === 'victory') {
      ctx.fillStyle = '#4fd8e8';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText('VICTORY', cssW / 2, cssH / 2 - 66 + rise);
      ctx.fillStyle = '#fff';
      ctx.font = '16px sans-serif';
      ctx.fillText('Every district cleared. Both bosses down.', cssW / 2, cssH / 2 - 32 + rise);
      const mm = Math.floor(game.elapsed / 60).toString().padStart(2, '0');
      const ss = Math.floor(game.elapsed % 60).toString().padStart(2, '0');
      const evoCount = player.weapons.filter(w => WEAPON_BY_ID[w.id].evolved).length;
      ctx.font = '17px sans-serif';
      ctx.fillText(`Kills: ${game.kills}     Time: ${mm}:${ss}`, cssW / 2, cssH / 2 + rise);
      ctx.fillText(`Level ${game.level}     Weapons: ${player.weapons.length}     Passives: ${player.passives.length}     Evolutions: ${evoCount}`, cssW / 2, cssH / 2 + 28 + rise);
      if (!game.autoplay) {
        ctx.font = '14px sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillText('press start or tap to continue', cssW / 2, cssH / 2 + 64 + rise);
      }
    } else {
      ctx.fillStyle = '#e23b3b';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText('YOU FELL', cssW / 2, cssH / 2 - 30 + rise);
      const dist = DISTRICTS[game.stageIndex] || DISTRICTS[DISTRICTS.length - 1];
      ctx.fillStyle = '#fff';
      ctx.font = '15px sans-serif';
      ctx.fillText(`Reached: District ${game.stageIndex + 1} — ${dist ? dist.name : '?'}`, cssW / 2, cssH / 2);
      ctx.font = '18px sans-serif';
      ctx.fillText(`Kills: ${game.kills}   Level ${game.level}   Time: ${game.elapsed.toFixed(1)}s`, cssW / 2, cssH / 2 + 26);
      if (!game.autoplay) {
        ctx.font = '14px sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillText('press start or tap to continue', cssW / 2, cssH / 2 + 56);
      }
    }
    ctx.restore();
  }

  // ---- mute button ------------------------------------------------------
  function muteButtonRect() {
    return { x: cssW - 44, y: 12, w: 32, h: 32 };
  }

  function hitMuteButton(p) {
    const r = muteButtonRect();
    return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  }

  function drawMuteButton() {
    const r = muteButtonRect();
    const muted = window.GAME_AUDIO && window.GAME_AUDIO.isMuted();
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.arc(cx, cy, r.w / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // speaker glyph
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(cx - 9, cy - 4);
    ctx.lineTo(cx - 4, cy - 4);
    ctx.lineTo(cx + 3, cy - 10);
    ctx.lineTo(cx + 3, cy + 10);
    ctx.lineTo(cx - 4, cy + 4);
    ctx.lineTo(cx - 9, cy + 4);
    ctx.closePath();
    ctx.fill();
    if (muted) {
      ctx.strokeStyle = '#e23b3b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy - 10);
      ctx.lineTo(cx + 10, cy + 10);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx + 4, cy, 8, -0.6, 0.6);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---- level-up overlay ----------------------------------------------------
  function levelUpCardRects() {
    const n = game.levelUpOptions.length;
    const cardW = Math.min(260, cssW - 40);
    const cardH = 84;
    const gap = 14;
    const totalH = n * cardH + (n - 1) * gap;
    const startY = cssH / 2 - totalH / 2;
    const x = cssW / 2 - cardW / 2;
    const rects = [];
    for (let i = 0; i < n; i++) {
      rects.push({ x, y: startY + i * (cardH + gap), w: cardW, h: cardH });
    }
    return rects;
  }

  function hitLevelUpCard(p) {
    const rects = levelUpCardRects();
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return i;
    }
    return -1;
  }

  function drawLevelUpOverlay() {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px sans-serif';
    const rects = levelUpCardRects();
    ctx.fillText(`LEVEL ${game.level}`, cssW / 2, rects[0].y - 26);

    const opts = game.levelUpOptions;
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      const opt = opts[i];
      ctx.fillStyle = (opt.type === 'newWeapon' || opt.type === 'newPassive') ? '#2b3a1f'
        : (opt.type === 'upgrade' || opt.type === 'upgradePassive') ? '#1f2a3a'
        : '#3a1f1f';
      ctx.beginPath();
      ctx.roundRect(r.x, r.y, r.w, r.h, 8);
      ctx.fill();
      ctx.strokeStyle = '#c31f2b';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText(`${i + 1}. ${opt.label}`, r.x + r.w / 2, r.y + 30);
      ctx.font = '12px sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillText(opt.sub || '', r.x + r.w / 2, r.y + 54);
    }

    ctx.font = '13px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText(
      game.autoplay ? 'AUTOPLAY CHOOSING...' : 'press 1/2/3 or tap a card',
      cssW / 2, rects[rects.length - 1].y + rects[rects.length - 1].h + 28
    );
    ctx.restore();
  }

  // ---- rendering: title screen ----------------------------------------------
  function jaggedCircle(cx, cy, r, seed, jag) {
    ctx.beginPath();
    const N = 28;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const rr = r + Math.sin(a * 7 + seed) * jag + Math.sin(a * 3 + seed * 2) * jag * 0.5;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawArrow(cx, cy, len, width, angle) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(-len / 2, -width / 2);
    ctx.lineTo(len * 0.15, -width / 2);
    ctx.lineTo(len * 0.15, -width * 1.4);
    ctx.lineTo(len / 2, 0);
    ctx.lineTo(len * 0.15, width * 1.4);
    ctx.lineTo(len * 0.15, width / 2);
    ctx.lineTo(-len / 2, width / 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawFlag(x, y, h, color, phase) {
    ctx.save();
    ctx.translate(x, y);
    // pole
    ctx.strokeStyle = '#5a5a5a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -h);
    ctx.stroke();
    // cloth
    ctx.fillStyle = color;
    ctx.beginPath();
    const w = h * 0.65, ch = h * 0.42;
    ctx.moveTo(0, -h);
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const wave = Math.sin(t * Math.PI * 2 + phase) * 4;
      ctx.lineTo(t * w, -h + ch * 0.15 + wave);
    }
    for (let i = 10; i >= 0; i--) {
      const t = i / 10;
      const wave = Math.sin(t * Math.PI * 2 + phase + 1) * 4;
      ctx.lineTo(t * w, -h + ch + wave);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawTitle() {
    // subtle radial vignette instead of a flat fill -- gives the badge and
    // flags something to sit in front of without adding any new art assets
    const grad = ctx.createRadialGradient(
      cssW / 2, cssH * 0.4, 0,
      cssW / 2, cssH * 0.4, Math.max(cssW, cssH) * 0.75
    );
    grad.addColorStop(0, '#161616');
    grad.addColorStop(1, '#050505');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cssW, cssH);

    const cx = cssW / 2;
    const cy = cssH * 0.42;
    const R = Math.min(cssW, cssH) * 0.30;

    // two waving flags behind the badge
    drawFlag(cx - R * 1.15, cy + R * 0.85, R * 1.5, '#111111', titleT * 2);
    drawFlag(cx + R * 1.15, cy + R * 0.85, R * 1.5, '#c31f2b', titleT * 2 + 0.7);

    // slow drifting embers for a bit of ambient life behind the badge
    ctx.save();
    for (let i = 0; i < 16; i++) {
      const seed = i * 37.13;
      const ex = ((seed * 53 + titleT * 18) % (cssW + 40)) - 20;
      const ey = cssH - ((seed * 29 + titleT * 26) % (cssH + 40));
      const flick = 0.25 + 0.35 * Math.abs(Math.sin(titleT * 3 + seed));
      ctx.globalAlpha = flick;
      ctx.fillStyle = i % 3 === 0 ? '#c31f2b' : '#f4f0e6';
      ctx.beginPath();
      ctx.arc(ex, ey, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // sticker badge
    ctx.save();
    jaggedCircle(cx, cy, R, 1.3, 3.5);
    ctx.fillStyle = '#c31f2b';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#f4f0e6';
    ctx.stroke();
    ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.fillRect(cx - R, cy - R, R * 2, R * 0.5);
    ctx.restore();

    // three arrows pointing down-left inside the badge
    const arrowAngle = (Math.PI * 3) / 4; // down-left
    ctx.fillStyle = '#f4f0e6';
    const spread = R * 0.34;
    for (let i = -1; i <= 1; i++) {
      const perp = arrowAngle - Math.PI / 2;
      const ox = Math.cos(perp) * i * spread * 0.6;
      const oy = Math.sin(perp) * i * spread * 0.6;
      drawArrow(cx + ox, cy + oy, R * 1.05, R * 0.11, arrowAngle);
    }

    // title text
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f4f0e6';
    ctx.font = `bold ${Math.round(R * 0.38)}px sans-serif`;
    ctx.save();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    const titleY = cy + R + Math.round(R * 0.55);
    ctx.strokeText('ANTIFA', cx, titleY);
    ctx.fillText('ANTIFA', cx, titleY);
    ctx.strokeText('SURVIVORS', cx, titleY + R * 0.4);
    ctx.fillText('SURVIVORS', cx, titleY + R * 0.4);
    ctx.restore();

    // tagline
    ctx.fillStyle = 'rgba(244,240,230,0.75)';
    ctx.font = '13px sans-serif';
    ctx.fillText('two districts. two bosses. no ground given.', cx, titleY + R * 0.4 + 22);

    // prompt
    const pulse = 0.55 + 0.45 * Math.sin(titleT * 4);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#fff';
    ctx.font = '16px sans-serif';
    ctx.fillText(
      game.autoplay ? 'AUTOPLAY STARTING…' : 'press ENTER / SPACE or tap to start',
      cx, cssH - 40
    );
    ctx.globalAlpha = 1;

    drawMuteButton();
  }

  // ---- main loop --------------------------------------------------------
  const STEP = 1 / 60;
  let acc = 0;
  let last = performance.now();

  function render() {
    if (game.mode === 'title') {
      drawTitle();
      return;
    }
    ctx.fillStyle = '#141414';
    ctx.fillRect(0, 0, cssW, cssH);

    // screen shake only rattles the world layer -- HUD/overlays stay put so
    // health/xp/boss bars and end-screen text remain readable during a hit.
    ctx.save();
    if (game.shakeMag > 0.05) {
      ctx.translate((Math.random() - 0.5) * game.shakeMag, (Math.random() - 0.5) * game.shakeMag);
    }
    drawGrid();
    drawZones();
    drawBystanders();
    for (const en of enemies) drawEnemy(en);
    drawAllies();
    drawOrbs();
    drawChests();
    drawThrowables();
    drawProjectiles();
    drawEnemyProjectiles();
    drawMegaphoneAura();
    drawPlayer();
    drawBanners();
    drawEffects();
    drawParticles();
    drawDamageNumbers();
    ctx.restore();

    drawHUD();
    drawBossBar();
    drawMuteButton();
    if (game.paused) drawLevelUpOverlay();
    if (game.mode === 'ended') drawEndScreen();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 8) {
      tick(STEP);
      acc -= STEP;
      steps++;
    }
    render();
  }
  requestAnimationFrame(frame);
})();
