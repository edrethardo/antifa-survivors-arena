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
  {
    id: 'brick',
    name: 'Brick',
    family: 'magic_wand',
    desc: 'Auto-targets the nearest enemy, thrown projectile, reliable.',
    startingWeapon: false,
    maxLevel: 8,
    levels: [
      // damage, cooldown(ms), speed(px/s), pierce (extra enemies penetrated), radius
      { damage: 9,  cooldown: 950, speed: 380, pierce: 1, radius: 9 },
      { damage: 12, cooldown: 900, speed: 390, pierce: 1, radius: 9 },
      { damage: 15, cooldown: 850, speed: 400, pierce: 1, radius: 10 },
      { damage: 18, cooldown: 800, speed: 410, pierce: 2, radius: 10 },
      { damage: 22, cooldown: 740, speed: 420, pierce: 2, radius: 11 },
      { damage: 27, cooldown: 680, speed: 430, pierce: 2, radius: 11 },
      { damage: 33, cooldown: 620, speed: 450, pierce: 3, radius: 12 },
      { damage: 40, cooldown: 560, speed: 470, pierce: 3, radius: 12 },
    ],
  },
  {
    id: 'molotov',
    name: 'Molotov cocktail',
    family: 'fire_wand',
    desc: 'Thrown in an arc, shatters into a burning pool that damages over time.',
    startingWeapon: false,
    maxLevel: 8,
    levels: [
      // tick damage, cooldown(ms), pool radius, duration(ms), tick interval(ms)
      { tickDamage: 4,  cooldown: 2300, poolRadius: 48, duration: 3000, tickInterval: 400 },
      { tickDamage: 5,  cooldown: 2200, poolRadius: 52, duration: 3200, tickInterval: 380 },
      { tickDamage: 6,  cooldown: 2100, poolRadius: 56, duration: 3400, tickInterval: 360 },
      { tickDamage: 8,  cooldown: 1950, poolRadius: 62, duration: 3600, tickInterval: 340 },
      { tickDamage: 10, cooldown: 1800, poolRadius: 68, duration: 3800, tickInterval: 320 },
      { tickDamage: 12, cooldown: 1650, poolRadius: 74, duration: 4200, tickInterval: 300 },
      { tickDamage: 15, cooldown: 1500, poolRadius: 82, duration: 4600, tickInterval: 280 },
      { tickDamage: 19, cooldown: 1350, poolRadius: 92, duration: 5000, tickInterval: 260 },
    ],
    evolvesWith: 'spray_paint',
    evolvesInto: 'firewall',
  },
  {
    id: 'chain',
    name: 'Chain',
    family: 'cross',
    desc: 'Thrown out and returns, pierces everything on both legs.',
    startingWeapon: false,
    maxLevel: 8,
    levels: [
      // damage, cooldown(ms), max range(px), speed(px/s)
      { damage: 11, cooldown: 1700, range: 260, speed: 480 },
      { damage: 14, cooldown: 1620, range: 275, speed: 500 },
      { damage: 17, cooldown: 1540, range: 290, speed: 520 },
      { damage: 21, cooldown: 1460, range: 310, speed: 540 },
      { damage: 26, cooldown: 1380, range: 330, speed: 560 },
      { damage: 31, cooldown: 1280, range: 355, speed: 580 },
      { damage: 38, cooldown: 1160, range: 385, speed: 600 },
      { damage: 46, cooldown: 1020, range: 420, speed: 630 },
    ],
  },
];

const EVOLUTION_DATA = [
  {
    id: 'sweep',
    name: 'Sweep',
    requires: { weapon: 'bat', passive: 'steel_toecaps' },
    desc: 'Wide arc, stuns.',
  },
  {
    id: 'firewall',
    name: 'Firewall',
    requires: { weapon: 'molotov', passive: 'spray_paint' },
    desc: 'A burning line rather than a pool.',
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
  {
    id: 'torchbearer',
    name: 'Torchbearer',
    desc: 'Slow melee, marches in formation.',
    hp: 46,
    speed: 52,
    damage: 13,
    contactCooldown: 700,
    radius: 15,
    xp: 6,
    color: '#cc7722',
  },
  {
    id: 'troll',
    name: 'Troll',
    desc: 'Tiny, fast, spawns in swarms.',
    hp: 6,
    speed: 150,
    damage: 4,
    contactCooldown: 450,
    radius: 8,
    xp: 1,
    color: '#33aa44',
  },
];

function enemyDef(id) {
  return ENEMY_DATA.find(e => e.id === id);
}

// Wave density curve: enemies per wave, spawn interval shrinks over time.
function waveEnemyCount(waveIndex) {
  return 4 + Math.floor(waveIndex * 2.2);
}
function waveSpawnIntervalMs(waveIndex) {
  return Math.max(180, 900 - waveIndex * 60);
}

// Wave composition: list of spawn "jobs" that get flattened into a spawn
// queue. Individual jobs spawn one-by-one on the timer; formation/swarm jobs
// spawn their whole group at once.
function waveComposition(waveIndex) {
  const jobs = [];
  const skinheadCount = waveEnemyCount(waveIndex);
  for (let i = 0; i < skinheadCount; i++) {
    jobs.push({ enemyId: 'skinhead', count: 1, formation: null });
  }
  if (waveIndex >= 1) {
    jobs.push({ enemyId: 'troll', count: 5 + Math.floor(waveIndex * 1.5), formation: 'swarm' });
  }
  if (waveIndex >= 2) {
    jobs.push({ enemyId: 'torchbearer', count: 3 + Math.floor(waveIndex * 0.8), formation: 'line' });
  }
  // shuffle so groups interleave with the steady skinhead drip
  for (let i = jobs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [jobs[i], jobs[j]] = [jobs[j], jobs[i]];
  }
  return jobs;
}

// XP required to go from `level` to `level+1`.
function xpForLevel(level) {
  return 5 + level * 7;
}
