// ============================================================================
// Antifa Survivors -- declared game data.
// Everything the generic systems consume lives here as plain objects/arrays.
// Weapons, enemies, passives, evolutions, waves and upgrade weights are DATA.
// ============================================================================
'use strict';

// ---------------------------------------------------------------------------
// Weapons.  `family` selects a behaviour implementation in game.js.
// `base` are the level-1 stats; `upgrades[i]` is the delta applied when the
// weapon goes from level i+1 to i+2 (so 7 entries => max level 8).
// ---------------------------------------------------------------------------
const WEAPONS = [
  {
    id: 'bat',
    name: 'Baseball bat',
    family: 'melee_arc',
    desc: 'Swings in a wide arc in the facing direction. Knocks enemies back.',
    starting: true,
    aiWeight: 10,
    color: '#c9a36b',
    base:     { damage: 14, cooldown: 0.95, range: 78, arc: 2.3, knockback: 190, amount: 1 },
    upgrades: [
      { damage: 6 },
      { range: 12, arc: 0.25 },
      { damage: 6, cooldown: -0.1 },
      { amount: 1 },
      { damage: 8, knockback: 60 },
      { range: 14, arc: 0.3 },
      { damage: 12, cooldown: -0.15 },
    ],
  },
];

// ---------------------------------------------------------------------------
// Passives (added to the pool in a later round -- declared now so systems are
// generic from the start). `mods` are applied to player.mods.
// ---------------------------------------------------------------------------
const PASSIVES = [];

// ---------------------------------------------------------------------------
// Evolutions: weapon at max level + passive owned + chest pickup => evolved.
// ---------------------------------------------------------------------------
const EVOLUTIONS = [];

// ---------------------------------------------------------------------------
// Enemies. `behavior` selects an AI routine in game.js; `draw` a sprite fn.
// ---------------------------------------------------------------------------
const ENEMIES = [
  {
    id: 'goon',
    name: 'Skinhead goon',
    behavior: 'charger',
    draw: 'goon',
    hp: 24,
    speed: 88,
    damage: 7,
    radius: 13,
    xp: 1,
    mass: 1,
    ranged: false,
    charge: { triggerDist: 210, windup: 0.45, speedMul: 3.2, duration: 0.32, cooldown: 3.2 },
    hostile: true,
  },
];

// ---------------------------------------------------------------------------
// Waves: the entry with the greatest `t` <= elapsed is active.
// interval = seconds between spawn ticks, group = enemies per tick,
// cap = max simultaneous enemies, hpMul scales enemy hp with time.
// ---------------------------------------------------------------------------
const WAVES = [
  { t: 0,   interval: 1.6,  group: 1, cap: 12,  types: ['goon'], hpMul: 1.0 },
  { t: 20,  interval: 1.2,  group: 2, cap: 22,  types: ['goon'], hpMul: 1.0 },
  { t: 45,  interval: 1.0,  group: 2, cap: 34,  types: ['goon'], hpMul: 1.15 },
  { t: 75,  interval: 0.85, group: 3, cap: 48,  types: ['goon'], hpMul: 1.3 },
  { t: 110, interval: 0.7,  group: 3, cap: 64,  types: ['goon'], hpMul: 1.5 },
  { t: 150, interval: 0.6,  group: 4, cap: 80,  types: ['goon'], hpMul: 1.75 },
  { t: 200, interval: 0.5,  group: 5, cap: 100, types: ['goon'], hpMul: 2.0 },
  { t: 260, interval: 0.45, group: 6, cap: 120, types: ['goon'], hpMul: 2.4 },
  { t: 330, interval: 0.4,  group: 7, cap: 140, types: ['goon'], hpMul: 2.9 },
  { t: 420, interval: 0.35, group: 8, cap: 160, types: ['goon'], hpMul: 3.5 },
];

// ---------------------------------------------------------------------------
// Generic (non-weapon, non-passive) upgrades that pad the level-up pool.
// ---------------------------------------------------------------------------
const MISC_UPGRADES = [
  { id: 'heal',  name: 'Patch up',   desc: 'Restore 40 HP.',      aiWeight: 3, apply: { heal: 40 } },
  { id: 'maxhp', name: 'Toughen up', desc: 'Max HP +20, heal 20.', aiWeight: 4, apply: { maxHp: 20, heal: 20 } },
];

const PLAYER_BASE = {
  hp: 100,
  speed: 165,
  radius: 13,
  pickupRadius: 70,
};

// XP needed to go from level L to L+1.
function xpForLevel(level) { return 5 + (level - 1) * 4; }

const WORLD = { w: 3200, h: 3200 };
