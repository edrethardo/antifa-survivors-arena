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
];

const ENEMIES = [
  {
    id: 'skinhead',
    name: 'Skinhead goon',
    tags: ['baseline', 'melee'],
    hp: 18,
    speed: 96,
    contactDamage: 9,
    radius: 15,
    xp: 5,
    color: '#3a3a3a',
    jacketColor: '#2b2b2b',
    bootColor: '#161616',
  },
];

// Exposed globally -- no module system, plain script tags off index.html.
window.GAME_DATA = { WEAPONS, ENEMIES };
