/* ============================================================
 * Antifa Survivors -- DATA CONFIG
 * Everything the systems need is declared here as plain data.
 * The engine reads these tables; nothing is hardcoded per weapon,
 * enemy, passive or upgrade. Rounds 2..7 add rows, not code.
 * ============================================================ */
(function () {
  'use strict';

  var DATA = {};

  /* ---------------- palette (canvas primitives) ---------------- */
  DATA.palette = {
    bg:          '#07070a',
    ground:      '#0d0f14',
    groundLine:  '#171b24',
    playerHood:  '#181a20',
    playerMask:  '#0b0b0e',
    playerScarf: '#c8283c',
    playerSkin:  '#c9a37e',
    allyFlag:    '#c8283c',
    allyBlack:   '#141418',
    enemyBlue:   '#28428e',   // party blue -- the enemy faction color
    enemyBlue2:  '#3557b5',
    enemySkin:   '#d8b48f',
    enemyDark:   '#191c24',
    hp:          '#d8342c',
    hpBg:        '#241014',
    xp:          '#3fc7e8',
    white:       '#f2efe8',
    red:         '#c8283c'
  };

  /* ---------------- world ---------------- */
  DATA.world = {
    w: 3200, h: 3200,
    playerRadius: 14,
    playerHP: 130,
    playerSpeed: 175,          // px/s
    iframeTime: 0.7,           // post-hit invulnerability
    hitWander: 55,             // contact damage push
    acquireRadius: 750         // enemies beyond this wander until they spot you
  };

  /* ---------------- XP curve ---------------- */
  DATA.xp = {
    base: 8,
    perLevel: 6
  };

  /* ---------------- weapons ----------------
   * kind drives the generic system that runs them:
   *  'arc'   : sweeping melee arc in facing direction, hits once per swing
   *  'orbit' : projectiles orbiting the player (R2+)
   *  'aura'  : persistent radius (R2+)
   *  'throw' : projectile with travel (R2+)
   * Data only -- the dispatcher reads `kind`.
   */
  DATA.weapons = {
    bat: {
      id: 'bat',
      name: 'Baseball bat',
      kind: 'arc',
      damage: 12,
      cooldown: 0.62,          // seconds between swings
      arc: Math.PI * 0.62,     // swing sweep angle
      reach: 68,               // px from player centre
      knock: 190,              // knockback impulse
      swingTime: 0.16,         // animation + hit window
      maxLevel: 8,
      scaling: { damage: 0.18, cooldown: 0.035, reach: 0.03 },
      priority: 1
    },
    brick: {
      id: 'brick',
      name: 'Brick',
      kind: 'throw',           // auto-targets nearest, thrown projectile
      damage: 14,
      cooldown: 1.2,
      projSpeed: 360,
      projR: 5,
      knock: 90,
      maxLevel: 8,
      scaling: { damage: 0.22, cooldown: 0.05 },
      countPerLevels: [3, 6],  // +1 brick per throw at these levels
      priority: 2
    },
    molotov: {
      id: 'molotov',
      name: 'Molotov Cocktail',
      kind: 'pool',            // thrown, shatters into a burning pool
      damage: 7,               // per tick
      cooldown: 2.9,
      projSpeed: 330,
      poolR: 46,               // burning pool radius (scaled by area)
      poolDur: 3.2,            // seconds the fire lasts
      poolTick: 0.5,           // damage interval inside the pool
      maxLevel: 8,
      scaling: { damage: 0.2, area: 0.1, duration: 0.12 },
      priority: 3
    },
    chain: {
      id: 'chain',
      name: 'Chain',
      kind: 'chain',           // thrown out, returns, pierces both legs
      damage: 8,
      cooldown: 1.7,
      speed: 400,
      reach: 124,
      knock: 60,
      maxLevel: 8,
      scaling: { damage: 0.2, reach: 0.045, cooldown: 0.04 },
      priority: 4
    },
    banner: {
      id: 'banner',
      name: 'Banner',
      kind: 'orbit',           // persistent banners orbiting the player
      damage: 11,
      cooldown: 1.0,           // nominal; orbits are continuous
      orbitR: 56,              // orbit radius (scaled by area)
      orbitSpeed: 2.4,         // rad/s
      countPerLevels: [3, 5],  // +1 banner at these levels
      knock: 260,
      maxLevel: 8,
      scaling: { damage: 0.2, area: 0.07, cooldown: 0.03 },
      priority: 5
    },
    megaphone: {
      id: 'megaphone',
      name: 'Megaphone',
      kind: 'aura',            // constant damaging aura, repels + staggers
      damage: 6,               // per pulse
      cooldown: 0.85,          // pulse interval
      radius: 68,              // pulse radius (scaled by area)
      repel: 240,              // outward push
      staggerTime: 0.55,       // how long hit enemies are staggered
      maxLevel: 8,
      scaling: { damage: 0.16, area: 0.08, cooldown: 0.035 },
      priority: 6
    },
    paintbomb: {
      id: 'paintbomb',
      name: 'Paint bomb',
      kind: 'drop',            // drops splatter zones nearby
      damage: 5,
      cooldown: 3.0,
      drops: 2,                // splatters per cast (grows with levels)
      countPerLevels: [4, 7],  // +1 splatter per cast at these levels
      dropR: 36,               // splatter radius (scaled by area)
      dropDur: 5.0,            // splatter lifetime
      slow: 0.55,              // enemy speed multiplier inside a splatter
      accDebuff: 0.5,          // enemy damage-out multiplier inside a splatter
      maxLevel: 8,
      scaling: { damage: 0.2, area: 0.1, duration: 0.12, cooldown: 0.045 },
      priority: 7
    },
    smoke: {
      id: 'smoke',
      name: 'Smoke grenade',
      kind: 'smoke',           // defensive zone; enemies inside lose targeting
      damage: 0,
      cooldown: 4.2,
      zoneR: 62,               // smoke radius (scaled by area)
      zoneDur: 4.2,
      maxLevel: 8,
      scaling: { area: 0.09, duration: 0.14, cooldown: 0.05 },
      priority: 8
    },
    solidarity: {
      id: 'solidarity',
      name: 'Solidarity bloc',
      kind: 'ally',           // summons allied figures that fight on their own
      damage: 9,              // per ally strike; total output scales with living allies
      cooldown: 0.5,          // sync pulse only: manages the ally roster, never fires
      allyCount: 2,           // base roster size; +1 per countPerLevels threshold
      countPerLevels: [3, 5],
      allySpeed: 78,
      allyRange: 26,
      allyAtkCd: 0.85,
      allyLife: 30,           // seconds an ally holds the line before falling back
      allyKnock: 60,
      allyHp: 40,             // hit points each allied figure holds
      allyDamagePer: 0.12,    // +12% strike damage per living ally above the first
      maxLevel: 8,
      scaling: { damage: 0.18 },
      priority: 9
    },
    sound: {
      id: 'sound',
      name: 'Sound system',
      kind: 'cdrAura',        // radius aura: cooldown reduction for player + allies inside
      cooldown: 3.0,          // pulse tick only; the aura itself is passive
      radius: 150,            // aura radius (scaled by area)
      cdr: 0.12,              // base cooldown speed bonus
      perLevel: 0.025,        // +2.5% per level
      maxLevel: 8,
      scaling: { area: 0.07 },
      priority: 10
    },
    flyer: {
      id: 'flyer',
      name: 'Flyer drop',
      kind: 'passive',        // low chance to convert a weak enemy into an ally
      cooldown: 2.0,          // pulse tick only; conversion happens on enemy death
      chance: 0.20,           // conversion chance when a weak enemy dies
      weakHp: 24,             // enemies at or below this max HP can flip
      maxLevel: 8,
      scaling: { chance: 0.02 }, // +2 points of conversion chance per level
      priority: 11
    },
    flare: {
      id: 'flare',
      name: 'Flare',
      kind: 'strike',         // strikes random enemies anywhere on the screen
      damage: 34,
      cooldown: 2.4,
      strikes: 2,             // base strikes per volley; +1 per countPerLevels threshold
      countPerLevels: [3, 5],
      range: 720,             // pick from enemies this far from the player
      knock: 40,
      maxLevel: 8,
      scaling: { damage: 0.22, cooldown: 0.05 },
      priority: 12
    },
    /* ---------------- evolutions (round 5) ----------------
     * Spawned only by opening a chest with a maxed base weapon + held
     * passive. `evolution: true` keeps them out of the level-up pool. */
    sweep: {
      id: 'sweep', name: 'Sweep', kind: 'arc',
      damage: 20,
      cooldown: 0.58,
      arc: Math.PI * 1.05,     // much wider sweep
      reach: 82,
      knock: 230,
      swingTime: 0.16,
      stun: 0.8,               // hit enemies are staggered this long
      maxLevel: 8,
      scaling: { damage: 0.18, cooldown: 0.035, reach: 0.03 },
      evolution: true,
      priority: 1
    },
    firewall: {
      id: 'firewall', name: 'Firewall', kind: 'pool',
      damage: 9,
      cooldown: 2.7,
      projSpeed: 340,
      poolR: 48,
      poolDur: 3.4,
      poolTick: 0.5,
      lineCount: 4,            // shatters into a line of pools
      lineStep: 54,
      maxLevel: 8,
      scaling: { damage: 0.2, area: 0.1, duration: 0.12 },
      evolution: true,
      priority: 3
    },
    bloc: {
      id: 'bloc', name: 'Bloc formation', kind: 'orbit',
      damage: 14,
      cooldown: 1.0,
      orbitR: 62,
      orbitSpeed: 2.7,
      countPerLevels: [3, 5, 7],
      knock: 280,
      maxLevel: 8,
      scaling: { damage: 0.2, area: 0.07, cooldown: 0.03 },
      evolution: true,
      priority: 5
    },
    soundCannon: {
      id: 'soundCannon', name: 'Sound cannon', kind: 'aura',
      damage: 11,
      cooldown: 0.8,
      radius: 170,             // far larger pulse radius
      repel: 330,
      staggerTime: 1.2,        // hard stagger
      maxLevel: 8,
      scaling: { damage: 0.17, area: 0.09, cooldown: 0.035 },
      evolution: true,
      priority: 6
    },
    massMobs: {
      id: 'massMobs', name: 'Mass mobilisation', kind: 'ally',
      damage: 10,
      cooldown: 0.5,
      allyCount: 2,
      countPerLevels: [3, 5],
      allySpeed: 82,
      allyRange: 26,
      allyAtkCd: 0.8,
      allyLife: 100000,        // allies stop expiring
      allyKnock: 70,
      allyHp: 40,
      allyDamagePer: 0.12,
      maxLevel: 8,
      scaling: { damage: 0.18 },
      evolution: true,
      priority: 9
    }
  };

  /* ---------------- enemies ----------------
   * kind drives AI; `behaviors` are opt-in modifiers the generic
   * enemy system honours: 'charge' (dash at player), 'auraBuff',
   * 'ranged', 'swarm' (spawn in packs), 'disguise' (nipster),
   * 'podium' (boss), 'spread' (converts bystanders).
   */
  DATA.enemies = {
    skinhead: {
      id: 'skinhead',
      name: 'Skinhead goon',
      hp: 22,
      speed: 78,
      damage: 7,
      radius: 13,
      xp: 4,
      behavior: ['charge'],
      color: DATA.palette.enemyBlue,
      skin: DATA.palette.enemySkin,
      cost: 1
    },
    troll: {
      id: 'troll',
      name: 'Troll',
      hp: 10,
      speed: 104,
      damage: 4,
      radius: 9,
      xp: 2,
      behavior: ['swarm'],
      color: '#4a7a3a',
      cost: 1
    },
    suit: {
      id: 'suit',
      name: 'Suit',
      hp: 70,
      speed: 46,
      damage: 5,
      radius: 16,
      xp: 9,
      behavior: ['auraBuff'],
      buff: { radius: 130, speed: 0.25, damage: 0.15 }, // buff to nearby enemies
      color: DATA.palette.enemyBlue,
      cost: 3
    },
    propagandist: {
      id: 'propagandist',
      name: 'Propagandist',
      hp: 26,
      speed: 52,
      damage: 9,
      radius: 12,
      xp: 8,
      behavior: ['ranged'],
      projectile: {        // ranged shot applies a debuff on hit
        speed: 220, r: 7,
        debuffTime: 3.2,   // seconds the debuff lasts
        damageMul: 0.5,    // player deals this much damage while debuffed
        slowMul: 0.55      // player moves this fast while debuffed
      },
      color: '#5b4a86',
      cost: 3
    },
    torchbearer: {
      id: 'torchbearer',
      name: 'Torchbearer',
      hp: 34,
      speed: 40,
      damage: 11,
      radius: 15,
      xp: 8,
      behavior: ['march'],     // slow melee, marches in formation
      color: '#7a3020',
      skin: '#5a3028',
      formation: true,         // spawns flank to flank
      cost: 2
    },
    nipster: {
      id: 'nipster',
      name: 'Nipster',
      hp: 18,
      speed: 92,
      damage: 6,
      radius: 11,
      xp: 6,
      behavior: ['disguise', 'spread'],
      color: '#8a3a68',
      spreadConvert: 'skinhead', // converted bystanders become this enemy
      wanderSpeed: 20,    // disguised crowd-like wandering
      spreadRadius: 240,       // converts bystanders inside this radius
      spreadCd: 3.0,           // seconds between conversion attempts...
      spreadMove: 90,          // spring closer to a bystander it wants to convert
      spreadMoveTime: 4.0,     // duration of the springs
      revealSpeedMul: 1.9,     // fast once revealed
      revealBurst: 1.1,        // brief burst on the moment of reveal
      cost: 2
    },
    kettle: {
      id: 'kettle',
      name: 'Kettle',
      hp: 120,
      speed: 24,
      damage: 12,
      radius: 20,
      xp: 14,
      behavior: ['blockade'],
      blockade: {            // constrains player movement nearby
        radius: 96,
        slowMul: 0.4         // player speed multiplier inside the blockade
      },
      color: '#33405e',
      cost: 4
    },
    redner: {
      id: 'redner',
      name: 'Der Redner',
      hp: 900,
      speed: 30,
      damage: 22,
      radius: 26,
      xp: 120,
      behavior: ['podium', 'spawnWave'],
      color: '#8e1f2e',
      boss: true,
      cost: 0
    },
    fonctionnaire: {
      id: 'fonctionnaire',
      name: 'Die Funktionairin',
      hp: 1100,
      speed: 27,
      damage: 20,
      radius: 26,
      xp: 140,
      behavior: ['podium', 'coordinate'],
      color: '#5d2a68',
      boss: true,
      cost: 0
    }
  };

  /* ---------------- bystanders (neutral crowd) ----------------
   * Wander the arena harmlessly. A revealed nipster converts idle
   * bystanders near it into enemies (see the `spread` behavior).
   * They are never targeted by anything and grant no XP unless
   * converted; contact damage skips them. */
  DATA.bystanders = {
    max: 22,
    count: 10,               // initial crowd size when a run starts
    r: 11,
    wanderSpeed: 24,
    color: '#8d8f98',
    skin: '#b8906f'
  };

  /* ---------------- passives ---------------- */
  DATA.passives = {
    toecaps: { id: 'toecaps', name: 'Steel toecaps',  effect: { damage: 0.15 } },
    shoes:   { id: 'shoes',   name: 'Running shoes', effect: { speed: 0.12 } },
    mask:    { id: 'mask',    name: 'Black bloc mask', effect: { armor: 1, slowAcquire: 0.15 } },
    affinity:{ id: 'affinity',name: 'Affinity group', effect: { projectiles: 1 } },
    adrenaline:{ id: 'adrenaline', name: 'Adrenaline', effect: { cooldown: 0.12 } },
    spraypaint: { id: 'spraypaint', name: 'Spray paint', effect: { area: 0.2 } }
  };

  /* ---------------- elites & chests (round 5) ----------------
   * Every few bosses of a wave drops an elite: a tough, larger enemy
   * that always drops a chest. Chests, when opened, look for a maxed
   * weapon + held passive pair and grant the matching evolution.
   * Data-driven: the engine reads `spawnEvery`, `everyWins`, `hpMul`,
   * `radiusMul` and `dropsChest` generically. */
  DATA.elites = {
    interval: 22,        // seconds between elite spawns
    firstAt: 40,         // first elite appears at this time
    hpMul: 2.4,          // elite enemies have this much more HP
    radiusMul: 1.25,     // ...and are visibly bigger
    maxPerRun: 8,
    dropsChest: true
  };

  /* ---------------- evolutions (round 5) ----------------
   * Each entry: base weapon id (must be maxed), the held passive that
   * unlocks it, and the evolved replacement weapon. The engine's
   * checkEvolution() reads this table — nothing about an individual
   * pair is hardcoded. `evolution: true` marks a weapon as
   * non-levelable (spawned only by an evolution). */
  DATA.evolutions = {
    sweep: {
      base: 'bat', passive: 'toecaps', weapon: 'sweep',
      name: 'Sweep'
    },
    firewall: {
      base: 'molotov', passive: 'spraypaint', weapon: 'firewall',
      name: 'Firewall'
    },
    bloc: {
      base: 'banner', passive: 'affinity', weapon: 'bloc',
      name: 'Bloc formation'
    },
    soundCannon: {
      base: 'megaphone', passive: 'adrenaline', weapon: 'soundCannon',
      name: 'Sound cannon'
    },
    massMobs: {
      base: 'solidarity', passive: 'mask', weapon: 'massMobs',
      name: 'Mass mobilisation'
    }
  };

  /* ---------------- upgrades offered on level-up ----------------
   * Generated as data: one "new weapon" row per unowned weapon,
   * one "+1 level" row per owned weapon (levels 1-8), plus passives. */
  DATA.upgrades = {};
  (function () {
    var wids = Object.keys(DATA.weapons);
    for (var i = 0; i < wids.length; i++) {
      var wid = wids[i];
      var w = DATA.weapons[wid];
      if (w.evolution) continue;   // evolutions come from chests, never from level-ups
      DATA.upgrades[wid + '_new'] = {
        id: wid + '_new', name: w.name, type: 'weapon', weapon: wid,
        stat: 'new', amount: 1, weight: 10
      };
      DATA.upgrades[wid + '_lv'] = {
        id: wid + '_lv', name: w.name + ' +1', type: 'weapon', weapon: wid,
        stat: 'level', amount: 1, weight: 8
      };
    }
    var pids = Object.keys(DATA.passives);
    for (var j = 0; j < pids.length; j++) {
      var p = DATA.passives[pids[j]];
      DATA.upgrades['p_' + p.id] = {
        id: 'p_' + p.id, name: p.name, type: 'passive', passive: p.id,
        weight: 7
      };
    }
    DATA.upgrades.hpUp = { id: 'hpUp', name: 'Solidarity medic', type: 'heal', amount: 30, weight: 6 };
    DATA.upgrades.speedUp = { id: 'speedUp', name: 'Second wind', type: 'stat', stat: 'speed', amount: 12, weight: 5 };
  })();

  /* ---------------- waves ---------------- */
  DATA.waves = {
    // interval between enemy spawn groups; n = enemies per group
    schedule: [
      { at: 0,    every: 2.6, n: 3,  types: ['skinhead'] },
      { at: 30,   every: 2.3, n: 5,  types: ['skinhead'] },
      { at: 70,   every: 2.0, n: 7,  types: ['skinhead', 'troll'] },
      { at: 120,  every: 1.8, n: 9,  types: ['skinhead', 'troll', 'suit'] },
      { at: 190,  every: 1.6, n: 11, types: ['skinhead', 'troll', 'suit', 'propagandist'] },
      { at: 280,  every: 1.4, n: 13, types: ['skinhead', 'troll', 'suit', 'propagandist', 'torchbearer'] },
      { at: 400,  every: 1.2, n: 15, types: ['skinhead', 'troll', 'suit', 'propagandist', 'torchbearer', 'nipster'] },
      { at: 540,  every: 1.0, n: 17, types: ['skinhead', 'troll', 'suit', 'propagandist', 'torchbearer', 'nipster', 'kettle'] },
      { at: 30,   every: 12,  n: 3,  types: ['torchbearer'],  formation: true },
      { at: 150,  every: 14,  n: 4,  types: ['troll'],        swarm: true }
    ],
    bossAt: [320, 900],        // boss spawn times
    maxEnemies: 140
  };

  /* ---------------- autoplay weights ---------------- */
  DATA.autoplay = {
    // pick upgrade by weight when presented a choice
    pickWeights: { hp: 1.0, damage: 1.4, cdr: 1.0, area: 0.5, speed: 0.8, projectile: 0.9 },
    kiteRadius: 220,     // distance to keep from nearest threat
    panicRadius: 90,      // sprint away when closer than this
    engageRange: 340,     // stop fleeing when target is farther
    preferable: ['propagandist', 'torchbearer', 'troll', 'nipster'] // priority targets to fight through
  };

  DATA.window = window;
  window.GAME = DATA;
})();