// ============================================================================
// Antifa Survivors -- game data (data-driven config, mirrors a JSON config).
// Weapons, enemies, passives, evolutions all declared here as plain objects.
// Later rounds add more entries; systems that consume this stay generic.
// ============================================================================

const WEAPON_DATA = [
  {
    id: 'bat',
    name: 'Baseball bat',
    family: 'whip',
    desc: 'Melee arc in the facing direction, knockback, short cooldown.',
    startingWeapon: true,
    maxLevel: 8,
    levels: [
      // level 1..8 stats. arc = degrees, range = px, cooldown = ms, damage, knockback
      { damage: 10, cooldown: 700, range: 70, arc: 100, knockback: 260 },
      { damage: 13, cooldown: 660, range: 74, arc: 105, knockback: 270 },
      { damage: 16, cooldown: 620, range: 78, arc: 110, knockback: 280 },
      { damage: 20, cooldown: 580, range: 82, arc: 115, knockback: 290 },
      { damage: 24, cooldown: 540, range: 86, arc: 120, knockback: 300 },
      { damage: 29, cooldown: 500, range: 90, arc: 130, knockback: 310 },
      { damage: 35, cooldown: 460, range: 95, arc: 140, knockback: 320 },
      { damage: 42, cooldown: 420, range: 100, arc: 150, knockback: 340 },
    ],
    evolvesWith: 'steel_toecaps',
    evolvesInto: 'sweep',
  },
];

const EVOLUTION_DATA = [
  {
    id: 'sweep',
    name: 'Sweep',
    requires: { weapon: 'bat', passive: 'steel_toecaps' },
    desc: 'Wide arc, stuns.',
  },
];

const PASSIVE_DATA = [
  { id: 'steel_toecaps', name: 'Steel toecaps', desc: '+damage', stat: 'damageMult', perLevel: 0.15, maxLevel: 5 },
  { id: 'running_shoes', name: 'Running shoes', desc: '+move speed', stat: 'speedMult', perLevel: 0.10, maxLevel: 5 },
  { id: 'black_bloc_mask', name: 'Black bloc mask', desc: '+armour, slower aggro', stat: 'armour', perLevel: 1, maxLevel: 5 },
  { id: 'affinity_group', name: 'Affinity group', desc: '+1 projectile', stat: 'amount', perLevel: 1, maxLevel: 3 },
  { id: 'adrenaline', name: 'Adrenaline', desc: '-cooldown', stat: 'cooldownMult', perLevel: -0.10, maxLevel: 5 },
  { id: 'spray_paint', name: 'Spray paint', desc: '+area size', stat: 'areaMult', perLevel: 0.12, maxLevel: 5 },
];

const ENEMY_DATA = [
  {
    id: 'skinhead',
    name: 'Skinhead goon',
    desc: 'Baseline mob, fast brawler that charges.',
    hp: 18,
    speed: 95,
    damage: 8,
    contactCooldown: 600,
    radius: 14,
    xp: 3,
    color: '#3355cc',
  },
];

// Wave density curve: enemies per wave, spawn interval shrinks over time.
function waveEnemyCount(waveIndex) {
  return 4 + Math.floor(waveIndex * 2.2);
}
function waveSpawnIntervalMs(waveIndex) {
  return Math.max(180, 900 - waveIndex * 60);
}
