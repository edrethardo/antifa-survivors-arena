/* Antifa Survivors -- declared data.
 * Everything that differs between weapons, enemies, passives, upgrades and waves lives here
 * as plain objects. game.js only contains generic systems that read these tables. */
'use strict';

var COLORS = {
  fire: '#ff7a1a',
  paint: '#e83e8c',
  smoke: '#9aa0a6',
  brick: '#b3472b',
  chest: '#8a5a2b',
  factionBlue: '#1f8fd8',      // the enemy faction's party blue
  factionBlueDark: '#12608f',
  factionBlueLight: '#6cc0f0',
  skin: '#e8b98a',
  black: '#111111',
  red: '#d7263d',
  white: '#f4f1ea',
  gold: '#f2c14e',
  asphalt: '#2a2a2e'
};

var PLAYER = {
  name: 'Black bloc',
  hp: 100,
  speed: 150,       // world units per second
  radius: 12,
  pickup: 85,       // XP magnet radius
  invuln: 0.35,     // seconds of invulnerability after taking a hit
  regen: 0.8,       // HP per second, slow but it keeps long runs alive
  regenPerLevel: 0.08,
  levelHeal: 0.1    // fraction of max HP restored on level-up
};

var XP_CURVE = { base: 6, perLevel: 4, cap: 100 };
var MAX_WEAPONS = 6;
var MAX_PASSIVES = 6;

/* Labels used to describe a level-up delta generically. A weapon may override via `labels`. */
var STAT_LABELS = {
  damage: 'damage', cooldown: 'cooldown', range: 'reach', arc: 'arc', knockback: 'knockback',
  amount: 'extra', duration: 'duration', radius: 'area', speed: 'speed', pierce: 'pierce'
};

/* ---------------------------------------------------------------- weapons
 * family: which generic system runs it (game.js FAMILIES). base: level-1 stats.
 * levels[i]: stat delta gained at level i+2. autoplayWeight: pick weight for the autoplay policy. */
var WEAPONS = [
  {
    id: 'bat',
    name: 'Baseball bat',
    family: 'arc',
    starting: true,
    desc: 'Swings a wide arc in the facing direction. Knocks goons back.',
    autoplayWeight: 14,
    maxLevel: 8,
    labels: { amount: 'swing' },
    base: { damage: 14, cooldown: 0.85, range: 78, arc: 1.9, knockback: 230, amount: 1, duration: 0.2 },
    levels: [
      { damage: 4 },                  // 2
      { amount: 1 },                  // 3: a second swing behind you
      { range: 12, arc: 0.3 },        // 4
      { damage: 6 },                  // 5
      { cooldown: -0.12 },            // 6
      { damage: 8, knockback: 80 },   // 7
      { amount: 1, damage: 10 }       // 8
    ]
  },
  {
    id: 'brick',
    name: 'Brick',
    family: 'projectile',
    desc: 'Auto-targets the nearest goon and throws. Reliable.',
    autoplayWeight: 12,
    maxLevel: 8,
    labels: { amount: 'brick', pierce: 'pierce' },
    base: { damage: 10, cooldown: 1.1, speed: 430, range: 520, radius: 7, amount: 1, pierce: 1, knockback: 90 },
    levels: [
      { amount: 1 },                  // 2
      { damage: 5 },                  // 3
      { pierce: 1 },                  // 4
      { amount: 1 },                  // 5
      { damage: 8 },                  // 6
      { cooldown: -0.2 },             // 7
      { amount: 1, damage: 10 }       // 8
    ]
  },
  {
    id: 'molotov',
    name: 'Molotov cocktail',
    family: 'lob',
    desc: 'Lobbed in an arc. Shatters into a burning pool that damages over time.',
    autoplayWeight: 11,
    maxLevel: 8,
    labels: { damage: 'damage/s', amount: 'bottle', radius: 'pool size', duration: 's burn' },
    base: { damage: 7, cooldown: 2.6, range: 280, radius: 52, duration: 3, amount: 1, tick: 0.25 },
    levels: [
      { damage: 3 },                  // 2
      { radius: 10 },                 // 3
      { amount: 1 },                  // 4
      { duration: 1 },                // 5
      { damage: 4 },                  // 6
      { radius: 12, amount: 1 },      // 7
      { damage: 6, duration: 1 }      // 8
    ]
  },
  {
    id: 'chain',
    name: 'Chain',
    family: 'boomerang',
    desc: 'Thrown out and pulled back. Pierces everything on both legs.',
    autoplayWeight: 11,
    maxLevel: 8,
    labels: { amount: 'chain', range: 'reach' },
    base: { damage: 9, cooldown: 1.7, range: 260, speed: 400, radius: 14, amount: 1, knockback: 70 },
    levels: [
      { damage: 4 },                  // 2
      { amount: 1 },                  // 3
      { range: 60 },                  // 4
      { damage: 6 },                  // 5
      { cooldown: -0.25 },            // 6
      { amount: 1 },                  // 7
      { damage: 10, range: 60 }       // 8
    ]
  },
  {
    id: 'banner',
    name: 'Banner',
    family: 'orbit',
    desc: 'Banners orbit you, sweeping goons back. Defensive.',
    autoplayWeight: 10,
    maxLevel: 8,
    labels: { amount: 'banner', radius: 'orbit', speed: 'spin', cooldown: 'rehit' },
    base: { damage: 8, cooldown: 0.5, radius: 72, speed: 2.6, amount: 1, knockback: 220, size: 18 },
    levels: [
      { amount: 1 },                  // 2
      { damage: 4 },                  // 3
      { speed: 0.6 },                 // 4
      { radius: 12 },                 // 5
      { amount: 1 },                  // 6
      { damage: 6, knockback: 80 },   // 7
      { amount: 1, damage: 8 }        // 8
    ]
  },
  {
    id: 'megaphone',
    name: 'Megaphone',
    family: 'aura',
    desc: 'A constant wall of noise around you. Repels and staggers.',
    autoplayWeight: 11,
    maxLevel: 8,
    labels: { damage: 'damage/tick', cooldown: 'tick', radius: 'aura', knockback: 'repel', stagger: 's stagger' },
    base: { damage: 5, cooldown: 0.5, radius: 78, knockback: 95, stagger: 0.15, amount: 1 },
    levels: [
      { radius: 8 },                  // 2
      { damage: 2 },                  // 3
      { radius: 8 },                  // 4
      { damage: 3 },                  // 5
      { cooldown: -0.1 },             // 6
      { radius: 12, knockback: 40 },  // 7
      { damage: 5, stagger: 0.15 }    // 8
    ]
  },
  {
    id: 'paint',
    name: 'Paint bomb',
    family: 'randomzone',
    desc: 'Splatters paint nearby. Goons inside are slowed and cannot aim.',
    autoplayWeight: 8,
    maxLevel: 8,
    labels: { damage: 'damage/s', amount: 'splat', radius: 'splat size', duration: 's', slow: 'slow' },
    zone: { kind: 'paint', inacc: true },
    base: { damage: 4, cooldown: 3, range: 200, radius: 46, duration: 4, amount: 1, slow: 0.5, tick: 0.25 },
    levels: [
      { amount: 1 },                  // 2
      { radius: 8 },                  // 3
      { duration: 1 },                // 4
      { damage: 2 },                  // 5
      { amount: 1 },                  // 6
      { radius: 10, slow: -0.1 },     // 7
      { amount: 1, duration: 1 }      // 8
    ]
  },
  {
    id: 'smoke',
    name: 'Smoke grenade',
    family: 'selfzone',
    desc: 'A cloud around you. Goons inside lose you and stop attacking.',
    autoplayWeight: 6,
    maxLevel: 8,
    labels: { amount: 'cloud', radius: 'cloud size', duration: 's' },
    zone: { kind: 'smoke', blind: true, hide: true },
    base: { damage: 0, cooldown: 6, radius: 80, duration: 3.5, amount: 1, tick: 0.25 },
    levels: [
      { radius: 10 },                 // 2
      { duration: 1 },                // 3
      { cooldown: -0.6 },             // 4
      { radius: 10 },                 // 5
      { duration: 1 },                // 6
      { cooldown: -0.8 },             // 7
      { radius: 15, duration: 1 }     // 8
    ]
  },
  {
    id: 'bloc',
    name: 'Solidarity bloc',
    family: 'summon',
    desc: 'Calls comrades who fight on their own. Stronger the more of them stand.',
    autoplayWeight: 12,
    maxLevel: 8,
    labels: { amount: 'comrade', duration: 's presence', hp: 'comrade HP', scale: '% per comrade' },
    percent: ['scale'],
    base: { damage: 9, cooldown: 3.5, amount: 2, duration: 14, hp: 45, speed: 135, scale: 0.15, attackCooldown: 0.7, radius: 12 },
    levels: [
      { amount: 1 },                  // 2
      { damage: 4 },                  // 3
      { duration: 4 },                // 4
      { amount: 1 },                  // 5
      { damage: 5 },                  // 6
      { hp: 25, duration: 4 },        // 7
      { amount: 1, damage: 6 }        // 8
    ]
  },
  {
    id: 'sound',
    name: 'Sound system',
    family: 'buffaura',
    desc: 'A rig on your back. You and every ally inside the bass fire faster.',
    autoplayWeight: 8,
    maxLevel: 8,
    labels: { radius: 'range', cdr: '% faster cooldowns' },
    percent: ['cdr'],
    base: { radius: 110, cdr: 0.10, amount: 1, cooldown: 1 },
    levels: [
      { radius: 15 },                 // 2
      { cdr: 0.04 },                  // 3
      { radius: 15 },                 // 4
      { cdr: 0.04 },                  // 5
      { radius: 20 },                 // 6
      { cdr: 0.05 },                  // 7
      { radius: 20, cdr: 0.05 }       // 8
    ]
  },
  {
    id: 'flyer',
    name: 'Flyer drop',
    family: 'proc',
    desc: 'Every hit on a weak goon has a small chance to win them over.',
    autoplayWeight: 7,
    maxLevel: 8,
    labels: { chance: '% chance', duration: 's loyalty' },
    percent: ['chance'],
    base: { chance: 0.03, duration: 15, amount: 1, cooldown: 1 },
    levels: [
      { chance: 0.01 },               // 2
      { duration: 5 },                // 3
      { chance: 0.01 },               // 4
      { duration: 5 },                // 5
      { chance: 0.015 },              // 6
      { duration: 5 },                // 7
      { chance: 0.02, duration: 10 }  // 8
    ]
  },
  {
    id: 'flare',
    name: 'Flare',
    family: 'strike',
    desc: 'Strikes random goons anywhere on screen.',
    autoplayWeight: 11,
    maxLevel: 8,
    labels: { amount: 'strike', radius: 'blast' },
    base: { damage: 18, cooldown: 1.8, amount: 1, radius: 34, knockback: 60 },
    levels: [
      { amount: 1 },                  // 2
      { damage: 8 },                  // 3
      { radius: 8 },                  // 4
      { amount: 1 },                  // 5
      { damage: 10 },                 // 6
      { cooldown: -0.3 },             // 7
      { amount: 1, damage: 12 }       // 8
    ]
  },
  /* ---- evolved weapons: never offered on level-up, only produced by an evolution */
  { id: 'sweep', name: 'Sweep', family: 'arc', evolvedOnly: true, maxLevel: 1, autoplayWeight: 0,
    desc: 'Evolved bat. A huge double arc that stuns everything it touches.',
    base: { damage: 44, cooldown: 0.9, range: 118, arc: 3.6, knockback: 300, amount: 2, duration: 0.25, stun: 1.0 }, levels: [] },
  { id: 'firewall', name: 'Firewall', family: 'lob', evolvedOnly: true, maxLevel: 1, autoplayWeight: 0,
    desc: 'Evolved molotov. Shatters into a burning line across the street.',
    base: { damage: 16, cooldown: 2.4, range: 300, radius: 34, duration: 5, amount: 1, tick: 0.25, line: 6, lineSpacing: 40 }, levels: [] },
  { id: 'blocform', name: 'Bloc formation', family: 'orbit', evolvedOnly: true, maxLevel: 1, autoplayWeight: 0,
    desc: 'Evolved banner. A wall of banners orbits you.',
    base: { damage: 22, cooldown: 0.4, radius: 95, speed: 3.2, amount: 6, knockback: 300, size: 20 }, levels: [] },
  { id: 'soundcannon', name: 'Sound cannon', family: 'aura', evolvedOnly: true, maxLevel: 1, autoplayWeight: 0,
    desc: 'Evolved megaphone. Nothing stays standing inside it.',
    base: { damage: 14, cooldown: 0.4, radius: 190, knockback: 220, stagger: 0.7, amount: 1 }, levels: [] },
  { id: 'massmob', name: 'Mass mobilisation', family: 'summon', evolvedOnly: true, maxLevel: 1, autoplayWeight: 0,
    desc: 'Evolved bloc. Comrades never go home.',
    base: { damage: 20, cooldown: 3, amount: 5, duration: 30, hp: 90, speed: 140, scale: 0.2, attackCooldown: 0.6, radius: 12, permanent: true }, levels: [] }
];

/* Allies (from Solidarity bloc and Flyer drop). */
var ALLIES = { scarves: ['#d7263d', '#ff5c8a', '#b23aee', '#ff8c42'], followDistance: 70, targetRange: 380 };

/* Neutral crowd. Nipsters spawn disguised inside it. */
var BYSTANDERS = {
  target: 10, spawnInterval: 1.2, speed: [22, 42], radius: 11,
  shirts: ['#6a994e', '#bc6c25', '#e9c46a', '#8e7dbe', '#f4a261', '#2a9d8f', '#cdb4db', '#b5838d', '#588157', '#ffb703', '#e76f51', '#a7c957'],
  hairs: ['#2b1d0e', '#6b4a2b', '#c9a15c', '#d9d9d9', '#a63a2e', '#111111'],
  beanieChance: 0.35, beardChance: 0.35, glassesChance: 0.25
};

/* ---------------------------------------------------------------- passives
 * stat: player stat modified. perLevel: added per level (mul stats start at 1; armor/amount/stealth start at 0). */
var PASSIVES = [
  { id: 'toecaps',    name: 'Steel toecaps',   desc: '+10% damage per level.',                              stat: 'damage',   perLevel: 0.10,  maxLevel: 5, autoplayWeight: 9 },
  { id: 'shoes',      name: 'Running shoes',   desc: '+8% move speed per level.',                           stat: 'speed',    perLevel: 0.08,  maxLevel: 5, autoplayWeight: 7 },
  { id: 'mask',       name: 'Black bloc mask', desc: '+1 armour per level. Goons take longer to notice you.', stat: 'armor',  perLevel: 1,     maxLevel: 5, autoplayWeight: 8, extra: { stat: 'stealth', perLevel: 0.6 } },
  { id: 'affinity',   name: 'Affinity group',  desc: '+1 projectile, swing, banner or comrade per level.',  stat: 'amount',   perLevel: 1,     maxLevel: 2, autoplayWeight: 9 },
  { id: 'adrenaline', name: 'Adrenaline',      desc: '-8% cooldowns per level.',                            stat: 'cooldown', perLevel: -0.08, maxLevel: 5, autoplayWeight: 9 },
  { id: 'spray',      name: 'Spray paint',     desc: '+10% area per level.',                                stat: 'area',     perLevel: 0.10,  maxLevel: 5, autoplayWeight: 8 }
];

/* ---------------------------------------------------------------- evolutions
 * A maxed weapon + the held passive + an opened chest turns the weapon into `into`. */
var EVOLUTIONS = [
  { weapon: 'bat',       passive: 'toecaps',    into: 'sweep' },
  { weapon: 'molotov',   passive: 'spray',      into: 'firewall' },
  { weapon: 'banner',    passive: 'affinity',   into: 'blocform' },
  { weapon: 'megaphone', passive: 'adrenaline', into: 'soundcannon' },
  { weapon: 'bloc',      passive: 'mask',       into: 'massmob' }
];

/* Elites: oversized versions of a wave enemy, on a timer; each drops a chest. */
var ELITES = { first: 60, interval: 50, hpMul: 6, dmgMul: 1.5, scale: 1.45, xpMul: 6 };
var CHEST = { heal: 30, gems: 5, gemValue: 3 };

/* ---------------------------------------------------------------- utility upgrades
 * Filler level-up cards so a choice of three is always available. */
var UTILITY_UPGRADES = [
  { id: 'heal',  name: 'First aid kit', desc: 'Restore 40 HP.', effect: { heal: 40 }, always: true, autoplayWeight: 2 },
  { id: 'maxhp', name: 'Thick skin',    desc: '+15 max HP.',    effect: { maxHp: 15 }, max: 5,      autoplayWeight: 3 }
];

/* ---------------------------------------------------------------- enemies
 * sprite: key into game.js SPRITES. ai.type drives the generic AI; optional ai.charge adds a dash. */
var ENEMIES = [
  {
    id: 'goon',
    name: 'Skinhead goon',
    sprite: 'goon',
    hp: 22, speed: 92, damage: 7, radius: 13, xp: 1, mass: 1,
    attackCooldown: 0.9,
    hostile: true,
    weak: true,           // Flyer drop can win these over
    ai: { type: 'chase', charge: { range: 230, cooldown: 3.2, speedMul: 3, duration: 0.4, windup: 0.35 } }
  },
  {
    id: 'torch',
    name: 'Torchbearer',
    sprite: 'torch',
    hp: 46, speed: 52, damage: 11, radius: 13, xp: 3, mass: 2.2,
    attackCooldown: 1.0,
    hostile: true,
    /* spawns as a block and marches on the player keeping its ranks */
    formation: { cols: 3, rows: 2, spacing: 30 },
    ai: { type: 'march' }
  },
  {
    id: 'troll',
    name: 'Troll',
    sprite: 'troll',
    hp: 7, speed: 138, damage: 3, radius: 7, xp: 1, mass: 0.4,
    attackCooldown: 0.8,
    hostile: true,
    weak: true,
    swarm: { count: 8, spread: 55 },
    ai: { type: 'chase', jitter: 60 }
  },
  {
    id: 'suit',
    name: 'Suit',
    sprite: 'suit',
    hp: 130, speed: 58, damage: 0, radius: 14, xp: 5, mass: 3,
    attackCooldown: 1,
    hostile: true,
    /* no attack: the respectable face. Nearby enemies fight harder while it stands. */
    buff: { radius: 130, speed: 1.25, damage: 1.3 },
    ai: { type: 'chase' }
  },
  {
    id: 'prop',
    name: 'Propagandist',
    sprite: 'prop',
    hp: 30, speed: 80, damage: 6, radius: 12, xp: 3, mass: 1,
    attackCooldown: 1,
    hostile: true,
    ranged: true,
    ai: { type: 'ranged', range: 240, fireCooldown: 3.0, projSpeed: 180, projDamage: 4, debuff: { id: 'disinfo', duration: 2.5 } }
  },
  {
    id: 'kettle',
    name: 'Kettle',
    sprite: 'kettle',
    hp: 70, speed: 16, damage: 5, radius: 14, xp: 2, mass: 8,
    attackCooldown: 1.2,
    hostile: true,
    solid: true,          // the player cannot walk through it
    despawnFar: true,     // a kettle you have left behind is gone
    /* spawns as a line across the player's path, then slowly closes in */
    line: { count: 7, spacing: 27, distance: 200 },
    ai: { type: 'blockade' }
  },
  {
    id: 'nipster',
    name: 'Nipster',
    sprite: 'nipster',
    hp: 28, speed: 170, damage: 7, radius: 11, xp: 4, mass: 1,
    attackCooldown: 0.8,
    hostile: true,
    /* spawns as a bystander, indistinguishable until it acts */
    disguised: true,
    reveal: { range: 70, delay: 0.4, convertRange: 36, convertTime: 2.5 },
    ai: { type: 'nipster', convertRange: 140, convertTime: 1.0 }
  },
  {
    id: 'recruit',
    name: 'Recruited bystander',
    sprite: 'recruit',
    hp: 18, speed: 105, damage: 6, radius: 11, xp: 1, mass: 0.8,
    attackCooldown: 0.9,
    hostile: true,
    weak: true,
    spawnOnly: true,      // never picked by the wave table; only made by a Nipster
    ai: { type: 'chase' }
  }
];

/* ---------------------------------------------------------------- bosses (spawnOnly; brought in by the stage table)
 * ai.type 'boss' holds a distance and runs each pattern on its own timer; the pattern code is generic and keyed by id. */
ENEMIES.push(
  {
    id: 'redner',
    name: 'Der Redner',
    sprite: 'redner',
    boss: true, spawnOnly: true,
    hp: 1500, speed: 26, damage: 14, radius: 22, xp: 40, mass: 20,
    attackCooldown: 1.2,
    hostile: true,
    /* the amplification: two loudspeakers on the truck. While one still works, the speech keeps spawning the crowd. */
    parts: [{ id: 'amp', ox: -46, oy: -4 }, { id: 'amp', ox: 46, oy: -4 }],
    ai: { type: 'boss', keep: 160, patterns: [
      { id: 'speech', every: 6, needsPart: true, count: 7, types: ['goon', 'goon', 'goon', 'troll', 'torch'] },
      { id: 'shock', every: 4.5, windup: 0.9, radius: 125, damage: 12, knockback: 340 },
      { id: 'rally', every: 11, radius: 230, duration: 3 }
    ] }
  },
  {
    id: 'amp',
    name: 'Loudspeaker',
    sprite: 'amp',
    spawnOnly: true, part: true,
    hp: 220, speed: 0, damage: 0, radius: 13, xp: 8, mass: 40,
    attackCooldown: 1,
    hostile: true,
    ai: { type: 'part' }
  },
  {
    id: 'funk',
    name: 'Die Funktionaerin',
    sprite: 'funk',
    boss: true, spawnOnly: true,
    hp: 1700, speed: 30, damage: 10, radius: 20, xp: 40, mass: 20,
    attackCooldown: 1.2,
    hostile: true,
    /* never raises her voice: she buffs, repositions and blockades instead of spawning */
    ai: { type: 'boss', keep: 220, patterns: [
      { id: 'coordinate', every: 5, duration: 4 },
      { id: 'encircle', every: 9, radius: 170 },
      { id: 'kettle', every: 16 }
    ] }
  }
);

/* ---------------------------------------------------------------- districts (stages)
 * The wave table keeps running on the global clock; each district multiplies it. A boss ends each district.
 * The run ends in victory when the final district's bosses are down. */
var STAGES = [
  { name: 'Altstadt',          duration: 95,  hpMul: 1.0,  spawnMul: 1.0, bosses: ['redner'],         ground: '#2a2a2e', accent: 'rgba(255,255,255,0.05)' },
  { name: 'Bahnhofsviertel',   duration: 105, hpMul: 1.3,  spawnMul: 1.25, bosses: ['funk'],           ground: '#25282f', accent: 'rgba(120,180,255,0.06)' },
  { name: 'Regierungsviertel', duration: 115, hpMul: 1.65, spawnMul: 1.5, bosses: ['redner', 'funk'], ground: '#2c2630', accent: 'rgba(255,200,120,0.06)', final: true }
];
var BOSS_HP_MUL = [1, 1.25, 1.55]; // per district

/* Debuffs that enemy projectiles can put on the player. */
var DEBUFFS = {
  disinfo: { name: 'DISINFO', speed: 0.85, cooldown: 1.25, color: '#c77dff' }
};

/* ---------------------------------------------------------------- waves
 * The active wave is the last entry whose t <= elapsed. Missing fields inherit from the previous wave.
 * interval: seconds between spawn ticks. burst: enemies per tick. max: alive cap. hpMul: enemy HP scale.
 * initial: enemies placed the moment the wave begins. */
var WAVES = [
  { t: 0,   interval: 0.9,  max: 20,  burst: 1, initial: 4, hpMul: 1.0, types: [{ id: 'goon', w: 1 }] },
  { t: 15,  interval: 0.85, max: 24,  burst: 1, initial: 0, hpMul: 1.0 },
  { t: 30,  interval: 0.75, max: 34,  burst: 1, initial: 0, hpMul: 1.1, types: [{ id: 'goon', w: 8 }, { id: 'troll', w: 1 }, { id: 'prop', w: 0.6 }, { id: 'nipster', w: 0.6 }] },
  { t: 60,  interval: 0.7,  max: 40,  burst: 2, hpMul: 1.2, types: [{ id: 'goon', w: 7 }, { id: 'troll', w: 1.2 }, { id: 'torch', w: 0.6 }, { id: 'prop', w: 0.8 }, { id: 'nipster', w: 0.7 }] },
  { t: 90,  interval: 0.6,  max: 50,  burst: 2, hpMul: 1.3, types: [{ id: 'goon', w: 7 }, { id: 'troll', w: 1.5 }, { id: 'torch', w: 1 }, { id: 'prop', w: 1.2 }, { id: 'suit', w: 0.8 }, { id: 'kettle', w: 0.35 }, { id: 'nipster', w: 0.8 }] },
  { t: 120, interval: 0.5,  max: 65,  burst: 2, hpMul: 1.45, types: [{ id: 'goon', w: 6 }, { id: 'troll', w: 2 }, { id: 'torch', w: 1.5 }, { id: 'prop', w: 1.5 }, { id: 'suit', w: 1 }, { id: 'kettle', w: 0.4 }, { id: 'nipster', w: 0.9 }] },
  { t: 180, interval: 0.4,  max: 90,  burst: 3, hpMul: 1.75, types: [{ id: 'goon', w: 6 }, { id: 'troll', w: 2.5 }, { id: 'torch', w: 2 }, { id: 'prop', w: 1.5 }, { id: 'suit', w: 1.2 }, { id: 'kettle', w: 0.45 }, { id: 'nipster', w: 1 }] },
  { t: 240, interval: 0.32, max: 120, burst: 3, hpMul: 2.2 },
  { t: 300, interval: 0.28, max: 140, burst: 3, hpMul: 2.5 },
  { t: 360, interval: 0.25, max: 155, burst: 4, hpMul: 2.8 },
  { t: 420, interval: 0.22, max: 170, burst: 4, hpMul: 3.1 },
  { t: 540, interval: 0.2,  max: 190, burst: 5, hpMul: 3.6 }
];
