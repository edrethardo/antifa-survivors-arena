// ---------------------------------------------------------------------------
// Antifa Survivors -- declarative game data.
// Weapons, enemies, passives, evolutions and upgrades all live here as plain
// data so the generic systems in game.js never special-case an individual
// item. Later rounds append to these arrays; they do not add new switch
// statements to the engine.
// ---------------------------------------------------------------------------

// Helper: build N levels by scaling a base stat block with per-level growth.
function scaleLevels(base, growth, count) {
  const levels = [];
  for (let i = 0; i < count; i++) {
    const lvl = { level: i + 1 };
    for (const key in base) {
      const g = growth[key] || 0;
      lvl[key] = base[key] + g * i;
    }
    levels.push(lvl);
  }
  return levels;
}

const WEAPONS = [
  {
    id: 'bat',
    name: 'Baseball bat',
    family: 'whip',
    startingWeapon: true,
    desc: 'Melee arc in the facing direction, knockback, short cooldown.',
    levels: scaleLevels(
      { damage: 12, cooldown: 0.85, range: 78, arcDeg: 110, knockback: 260 },
      { damage: 4, cooldown: -0.05, range: 4, arcDeg: 4, knockback: 15 },
      8
    ),
  },
  {
    id: 'brick',
    name: 'Brick',
    family: 'magic-wand',
    desc: 'Auto-targets the nearest enemy, thrown projectile, reliable.',
    levels: scaleLevels(
      { damage: 9, cooldown: 1.05, speed: 360, pierce: 1, amount: 0 },
      { damage: 3, cooldown: -0.06, speed: 8, pierce: 0.35, amount: 0.32 },
      8
    ),
  },
  {
    id: 'molotov',
    name: 'Molotov cocktail',
    family: 'fire-wand',
    desc: 'Thrown in an arc, shatters into a burning pool that damages over time.',
    levels: scaleLevels(
      { damage: 5, cooldown: 2.1, throwRange: 250, poolRadius: 52, poolDuration: 3.2, tickInterval: 0.5 },
      { damage: 2, cooldown: -0.09, throwRange: 8, poolRadius: 4, poolDuration: 0.28, tickInterval: -0.015 },
      8
    ),
  },
  {
    id: 'chain',
    name: 'Chain',
    family: 'cross',
    desc: 'Thrown out and returns, pierces everything on both legs.',
    levels: scaleLevels(
      { damage: 10, cooldown: 1.5, speed: 430, maxRange: 290 },
      { damage: 3.2, cooldown: -0.055, speed: 12, maxRange: 12 },
      8
    ),
  },
];

const ENEMIES = [
  {
    id: 'skinhead',
    name: 'Skinhead goon',
    tags: ['baseline', 'melee'],
    weight: 5,
    hp: 18,
    speed: 96,
    contactDamage: 9,
    radius: 15,
    xp: 5,
    jacketColor: '#2b2b2b',
    bootColor: '#161616',
  },
  {
    id: 'torchbearer',
    name: 'Torchbearer',
    tags: ['melee', 'formation'],
    weight: 2,
    formation: true,
    hp: 34,
    speed: 52,
    contactDamage: 13,
    radius: 16,
    xp: 9,
    jacketColor: '#3a2a1a',
    bootColor: '#1a1208',
  },
  {
    id: 'troll',
    name: 'Troll',
    tags: ['swarm', 'melee'],
    weight: 0,
    swarmOnly: true,
    hp: 6,
    speed: 148,
    contactDamage: 4,
    radius: 8,
    xp: 2,
    jacketColor: '#4a1f5c',
    bootColor: '#20101f',
  },
];

// Filler options offered on a level-up when not enough new weapons or
// upgradeable weapons remain in the pool. Kept as data so the level-up
// system never special-cases them beyond looking up `apply`.
const FALLBACK_UPGRADES = [
  { id: 'vitality', name: 'Field medic', desc: '+20 max HP, full heal' },
];

// Exposed globally -- no module system, plain script tags off index.html.
window.GAME_DATA = { WEAPONS, ENEMIES, FALLBACK_UPGRADES };
