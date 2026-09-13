/* Antifa Survivors -- declared data.
 * Everything that differs between weapons, enemies, passives, upgrades and waves lives here
 * as plain objects. game.js only contains generic systems that read these tables. */
'use strict';

var COLORS = {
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
  invuln: 0.3       // seconds of invulnerability after taking a hit
};

var XP_CURVE = { base: 6, perLevel: 5, cap: 120 };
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
  }
];

/* ---------------------------------------------------------------- passives
 * stat: player stat modified. perLevel: added per level (mul stats start at 1). */
var PASSIVES = [];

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
    ai: { type: 'chase', charge: { range: 230, cooldown: 3.2, speedMul: 3, duration: 0.4, windup: 0.35 } }
  }
];

/* ---------------------------------------------------------------- waves
 * The active wave is the last entry whose t <= elapsed. Missing fields inherit from the previous wave.
 * interval: seconds between spawn ticks. burst: enemies per tick. max: alive cap. hpMul: enemy HP scale.
 * initial: enemies placed the moment the wave begins. */
var WAVES = [
  { t: 0,   interval: 1.0,  max: 18,  burst: 1, initial: 4, hpMul: 1.0, types: [{ id: 'goon', w: 1 }] },
  { t: 30,  interval: 0.75, max: 30,  burst: 1, hpMul: 1.1 },
  { t: 60,  interval: 0.55, max: 45,  burst: 2, hpMul: 1.3 },
  { t: 120, interval: 0.4,  max: 70,  burst: 2, hpMul: 1.6 },
  { t: 180, interval: 0.3,  max: 95,  burst: 3, hpMul: 2.0 },
  { t: 300, interval: 0.25, max: 130, burst: 3, hpMul: 2.6 },
  { t: 420, interval: 0.2,  max: 160, burst: 4, hpMul: 3.4 }
];
