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
    hitWander: 55              // contact damage push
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
      // weights used by autoplay target selection
      priority: 1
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
      color: '#5b4a86',
      cost: 3
    },
    torchbearer: {
      id: 'torchbearer',
      name: 'Torchbearer',
      hp: 34,
      speed: 44,
      damage: 10,
      radius: 14,
      xp: 7,
      behavior: ['march'],
      color: '#7a3020',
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
      behavior: ['disguise'],
      color: '#8a3a68',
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

  /* ---------------- passives ---------------- */
  DATA.passives = {
    toecaps: { id: 'toecaps', name: 'Steel toecaps',  effect: { damage: 0.15 } },
    shoes:   { id: 'shoes',   name: 'Running shoes', effect: { speed: 0.12 } },
    mask:    { id: 'mask',    name: 'Black bloc mask', effect: { armor: 1, slowAcquire: 0.15 } },
    affinity:{ id: 'affinity',name: 'Affinity group', effect: { projectiles: 1 } },
    adrenaline:{ id: 'adrenaline', name: 'Adrenaline', effect: { cooldown: 0.12 } },
    spraypaint: { id: 'spraypaint', name: 'Spray paint', effect: { area: 0.2 } }
  };

  /* ---------------- upgrades offered on level-up ---------------- */
  DATA.upgrades = {
    bat_dmg:  { id: 'bat_dmg',  name: 'Sharpened bat',     type: 'weapon', weapon: 'bat', stat: 'damage',  amount: 3,  weight: 10 },
    bat_cdr:  { id: 'bat_cdr',  name: 'Loose grip',        type: 'weapon', weapon: 'bat', stat: 'cooldown', amount: 0.05, weight: 8 },
    bat_reach:{ id: 'bat_reach',name: 'Long swing',        type: 'weapon', weapon: 'bat', stat: 'reach',   amount: 6,  weight: 8 },
    p_toecaps:{ id: 'p_toecaps',name: 'Steel toecaps',     type: 'passive', passive: 'toecaps',  weight: 9 },
    p_shoes:  { id: 'p_shoes',  name: 'Running shoes',     type: 'passive', passive: 'shoes',    weight: 9 },
    p_mask:   { id: 'p_mask',   name: 'Black bloc mask',   type: 'passive', passive: 'mask',     weight: 7 },
    p_affinity:{id: 'p_affinity',name: 'Affinity group',   type: 'passive', passive: 'affinity', weight: 7 },
    p_adren:  { id: 'p_adren',  name: 'Adrenaline',        type: 'passive', passive: 'adrenaline', weight: 8 },
    p_spray:  { id: 'p_spray',  name: 'Spray paint',       type: 'passive', passive: 'spraypaint', weight: 6 },
    hpUp:     { id: 'hpUp',     name: 'Solidarity medic',  type: 'heal', amount: 30, weight: 6 },
    speedUp:  { id: 'speedUp',  name: 'Second wind',       type: 'stat', stat: 'speed', amount: 12, weight: 5 }
  };

  /* ---------------- waves ---------------- */
  DATA.waves = {
    // interval between enemy spawn groups; n = enemies per group
    schedule: [
      { at: 0,    every: 2.6, n: 3, types: ['skinhead'] },
      { at: 30,   every: 2.3, n: 5, types: ['skinhead'] },
      { at: 70,   every: 2.0, n: 7, types: ['skinhead', 'troll'] },
      { at: 120,  every: 1.8, n: 9, types: ['skinhead', 'troll', 'suit'] },
      { at: 190,  every: 1.6, n: 11, types: ['skinhead', 'troll', 'suit', 'propagandist'] },
      { at: 280,  every: 1.4, n: 13, types: ['skinhead', 'troll', 'suit', 'propagandist', 'torchbearer'] },
      { at: 400,  every: 1.2, n: 15, types: ['skinhead', 'troll', 'suit', 'propagandist', 'torchbearer', 'nipster'] },
      { at: 540,  every: 1.0, n: 17, types: ['skinhead', 'troll', 'suit', 'propagandist', 'torchbearer', 'nipster', 'kettle'] }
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
    preferable: ['propagandist', 'torchbearer', 'troll'] // ranged-ish priority
  };

  DATA.window = window;
  window.GAME = DATA;
})();