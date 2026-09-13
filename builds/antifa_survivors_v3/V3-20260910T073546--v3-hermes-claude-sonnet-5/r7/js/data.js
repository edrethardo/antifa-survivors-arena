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
  {
    id: 'banner',
    name: 'Banner',
    family: 'king_bible',
    desc: 'Orbits the player, sweeps and knocks back -- defensive.',
    startingWeapon: false,
    maxLevel: 8,
    levels: [
      // damage(per tick), cooldown between damage ticks per banner(ms),
      // orbitRadius(px), count (number of orbiting banners), knockback, orbitSpeed(rad/s)
      { damage: 6,  cooldown: 500, orbitRadius: 70,  count: 1, knockback: 150, orbitSpeed: 2.2 },
      { damage: 8,  cooldown: 480, orbitRadius: 74,  count: 1, knockback: 160, orbitSpeed: 2.3 },
      { damage: 10, cooldown: 460, orbitRadius: 78,  count: 1, knockback: 170, orbitSpeed: 2.4 },
      { damage: 13, cooldown: 440, orbitRadius: 82,  count: 2, knockback: 180, orbitSpeed: 2.5 },
      { damage: 16, cooldown: 420, orbitRadius: 84,  count: 2, knockback: 190, orbitSpeed: 2.6 },
      { damage: 19, cooldown: 400, orbitRadius: 86,  count: 2, knockback: 200, orbitSpeed: 2.7 },
      { damage: 23, cooldown: 380, orbitRadius: 90,  count: 3, knockback: 215, orbitSpeed: 2.8 },
      { damage: 28, cooldown: 360, orbitRadius: 92,  count: 3, knockback: 230, orbitSpeed: 3.0 },
    ],
    evolvesWith: 'affinity_group',
    evolvesInto: 'bloc_formation',
  },
  {
    id: 'megaphone',
    name: 'Megaphone',
    family: 'garlic',
    desc: 'Constant damaging aura around the player, repels and staggers.',
    startingWeapon: false,
    maxLevel: 8,
    levels: [
      // tick damage, tickInterval(ms), radius, staggerForce, staggerInterval(ms)
      { tickDamage: 3, tickInterval: 500, radius: 60, staggerForce: 90,  staggerInterval: 900 },
      { tickDamage: 4, tickInterval: 480, radius: 64, staggerForce: 95,  staggerInterval: 880 },
      { tickDamage: 5, tickInterval: 460, radius: 68, staggerForce: 100, staggerInterval: 860 },
      { tickDamage: 6, tickInterval: 440, radius: 72, staggerForce: 108, staggerInterval: 840 },
      { tickDamage: 8, tickInterval: 420, radius: 76, staggerForce: 116, staggerInterval: 820 },
      { tickDamage: 10, tickInterval: 400, radius: 80, staggerForce: 124, staggerInterval: 800 },
      { tickDamage: 13, tickInterval: 380, radius: 86, staggerForce: 135, staggerInterval: 760 },
      { tickDamage: 16, tickInterval: 360, radius: 92, staggerForce: 150, staggerInterval: 720 },
    ],
    evolvesWith: 'adrenaline',
    evolvesInto: 'sound_cannon',
  },
  {
    id: 'paintbomb',
    name: 'Paint bomb',
    family: 'santa_water',
    desc: 'Drops splatter zones at random nearby positions -- slow + accuracy debuff.',
    startingWeapon: false,
    maxLevel: 8,
    levels: [
      // cooldown(ms), radius, duration(ms), slowMult (0-1, lower=slower), count of splats per cast
      { cooldown: 2600, radius: 50, duration: 4000, slowMult: 0.6, count: 1 },
      { cooldown: 2500, radius: 54, duration: 4200, slowMult: 0.58, count: 1 },
      { cooldown: 2400, radius: 58, duration: 4400, slowMult: 0.55, count: 1 },
      { cooldown: 2250, radius: 62, duration: 4600, slowMult: 0.52, count: 2 },
      { cooldown: 2100, radius: 66, duration: 4800, slowMult: 0.5,  count: 2 },
      { cooldown: 1950, radius: 70, duration: 5000, slowMult: 0.46, count: 2 },
      { cooldown: 1800, radius: 76, duration: 5200, slowMult: 0.42, count: 3 },
      { cooldown: 1650, radius: 82, duration: 5500, slowMult: 0.38, count: 3 },
    ],
  },
  {
    id: 'smokegrenade',
    name: 'Smoke grenade',
    family: 'defensive_zone',
    desc: 'Defensive zone; enemies inside lose targeting.',
    startingWeapon: false,
    maxLevel: 8,
    levels: [
      // cooldown(ms), radius, duration(ms)
      { cooldown: 6000, radius: 90,  duration: 3500 },
      { cooldown: 5700, radius: 96,  duration: 3700 },
      { cooldown: 5400, radius: 102, duration: 3900 },
      { cooldown: 5100, radius: 108, duration: 4100 },
      { cooldown: 4800, radius: 114, duration: 4400 },
      { cooldown: 4500, radius: 120, duration: 4700 },
      { cooldown: 4200, radius: 128, duration: 5000 },
      { cooldown: 3900, radius: 136, duration: 5400 },
    ],
  },
  {
    id: 'solidarity',
    name: 'Solidarity bloc',
    family: 'familiar',
    desc: 'Summons allied figures that fight on their own; damage scales with how many are alive.',
    startingWeapon: false,
    maxLevel: 8,
    levels: [
      // maxAllies alive at once, allyDamage (base, scales up with live count),
      // allyHp, allySpeed, lifetime(ms) [Infinity once evolved], cooldown(ms) between summons
      { maxAllies: 1, allyDamage: 7,  allyHp: 30, allySpeed: 130, lifetime: 12000, cooldown: 8000 },
      { maxAllies: 1, allyDamage: 9,  allyHp: 34, allySpeed: 132, lifetime: 13000, cooldown: 7600 },
      { maxAllies: 2, allyDamage: 11, allyHp: 38, allySpeed: 134, lifetime: 14000, cooldown: 7200 },
      { maxAllies: 2, allyDamage: 13, allyHp: 42, allySpeed: 136, lifetime: 15000, cooldown: 6800 },
      { maxAllies: 3, allyDamage: 16, allyHp: 46, allySpeed: 138, lifetime: 16000, cooldown: 6400 },
      { maxAllies: 3, allyDamage: 19, allyHp: 50, allySpeed: 140, lifetime: 17000, cooldown: 6000 },
      { maxAllies: 4, allyDamage: 23, allyHp: 55, allySpeed: 144, lifetime: 18000, cooldown: 5600 },
      { maxAllies: 5, allyDamage: 28, allyHp: 60, allySpeed: 148, lifetime: 20000, cooldown: 5200 },
    ],
    evolvesWith: 'black_bloc_mask',
    evolvesInto: 'mass_mobilisation',
  },
  {
    id: 'soundsystem',
    name: 'Sound system',
    family: 'aura_buff',
    desc: 'Radius aura: cooldown reduction for the player and any allies in it.',
    startingWeapon: false,
    maxLevel: 8,
    levels: [
      // radius, cooldownReduction (fraction subtracted from cooldownMult while inside)
      { radius: 110, cooldownReduction: 0.15 },
      { radius: 118, cooldownReduction: 0.18 },
      { radius: 126, cooldownReduction: 0.21 },
      { radius: 134, cooldownReduction: 0.24 },
      { radius: 142, cooldownReduction: 0.27 },
      { radius: 150, cooldownReduction: 0.30 },
      { radius: 160, cooldownReduction: 0.34 },
      { radius: 172, cooldownReduction: 0.38 },
    ],
  },
  {
    id: 'flyerdrop',
    name: 'Flyer drop',
    family: 'proc_passive',
    desc: 'Low chance to convert a weak enemy into an ally.',
    startingWeapon: false,
    maxLevel: 8,
    levels: [
      // convert chance per kill (0-1), max hp of enemy eligible for conversion,
      // lifetime(ms) of the converted ally, allyDamage
      { chance: 0.04, maxHpEligible: 20, lifetime: 10000, allyDamage: 6 },
      { chance: 0.05, maxHpEligible: 22, lifetime: 10500, allyDamage: 7 },
      { chance: 0.06, maxHpEligible: 24, lifetime: 11000, allyDamage: 8 },
      { chance: 0.07, maxHpEligible: 26, lifetime: 11500, allyDamage: 9 },
      { chance: 0.08, maxHpEligible: 28, lifetime: 12000, allyDamage: 10 },
      { chance: 0.10, maxHpEligible: 30, lifetime: 12500, allyDamage: 12 },
      { chance: 0.12, maxHpEligible: 34, lifetime: 13000, allyDamage: 14 },
      { chance: 0.15, maxHpEligible: 40, lifetime: 14000, allyDamage: 17 },
    ],
  },
  {
    id: 'flare',
    name: 'Flare',
    family: 'lightning_ring',
    desc: 'Strikes random enemies anywhere on screen.',
    startingWeapon: false,
    maxLevel: 8,
    levels: [
      // damage, cooldown(ms), strikeCount (enemies hit per cast)
      { damage: 16, cooldown: 1600, strikeCount: 1 },
      { damage: 20, cooldown: 1500, strikeCount: 1 },
      { damage: 25, cooldown: 1400, strikeCount: 2 },
      { damage: 31, cooldown: 1300, strikeCount: 2 },
      { damage: 38, cooldown: 1200, strikeCount: 3 },
      { damage: 46, cooldown: 1100, strikeCount: 3 },
      { damage: 56, cooldown: 1000, strikeCount: 4 },
      { damage: 68, cooldown: 900,  strikeCount: 5 },
    ],
  },
];

const EVOLUTION_DATA = [
  {
    id: 'sweep',
    name: 'Sweep',
    requires: { weapon: 'bat', passive: 'steel_toecaps' },
    desc: 'Wide arc, stuns.',
    modifiers: { arcOverride: 300, stunMs: 700, damageMult: 1.25 },
  },
  {
    id: 'firewall',
    name: 'Firewall',
    requires: { weapon: 'molotov', passive: 'spray_paint' },
    desc: 'A burning line rather than a pool.',
    modifiers: { lineSegments: 4, segmentSpacing: 36, damageMult: 1.2 },
  },
  {
    id: 'bloc_formation',
    name: 'Bloc formation',
    requires: { weapon: 'banner', passive: 'affinity_group' },
    desc: 'Several banners orbiting at once.',
    modifiers: { countOverride: 6, orbitSpeedMult: 1.15 },
  },
  {
    id: 'sound_cannon',
    name: 'Sound cannon',
    requires: { weapon: 'megaphone', passive: 'adrenaline' },
    desc: 'Much larger aura, hard stagger.',
    modifiers: { radiusMult: 2.3, staggerForceMult: 2.8, staggerIntervalMult: 0.5, tickDamageMult: 1.4 },
  },
  {
    id: 'mass_mobilisation',
    name: 'Mass mobilisation',
    requires: { weapon: 'solidarity', passive: 'black_bloc_mask' },
    desc: 'Allies stop expiring.',
    modifiers: { infiniteLifetime: true },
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
  {
    id: 'suit',
    name: 'Suit',
    desc: 'Tanky, buffs nearby enemies, no attack of its own.',
    hp: 90,
    speed: 45,
    damage: 0,
    contactCooldown: 99999,
    radius: 17,
    xp: 8,
    color: '#1a3fa0', // party blue -- the suited, respectable face of the faction
    buffAura: { radius: 140, speedMult: 1.35, damageMult: 1.3 },
  },
  {
    id: 'propagandist',
    name: 'Propagandist',
    desc: 'Ranged, projectiles apply a debuff.',
    hp: 20,
    speed: 60,
    damage: 6,
    contactCooldown: 700,
    radius: 13,
    xp: 5,
    color: '#7733aa',
    ranged: true,
    range: 320,
    fireCooldown: 1800,
    projectileSpeed: 220,
    debuff: { type: 'slow', mult: 0.6, duration: 2200 },
  },
  {
    id: 'kettle',
    name: 'Kettle',
    desc: 'Blockade that constrains player movement.',
    hp: 130,
    speed: 0,
    damage: 5,
    contactCooldown: 500,
    radius: 26,
    xp: 4,
    color: '#556677',
    blockade: true,
  },
  {
    id: 'nipster',
    name: 'Nipster',
    desc: 'Spawns disguised among bystanders, indistinguishable until it acts. Fast once revealed; converts idle bystanders left alone.',
    hp: 24,
    speed: 155, // once revealed -- fast
    disguisedSpeed: 62, // while hidden, wanders like a bystander
    damage: 9,
    contactCooldown: 550,
    radius: 13,
    xp: 5,
    color: '#cc99cc', // pastel subcultural aesthetic -- the camouflage
    revealRadius: 130,   // reveals (acts) once player is this close, or on a timer
    revealTimerMax: 9000, // will self-reveal at latest after this long
    convertRadius: 100,   // radius within which it can convert idle bystanders
    convertChance: 0.006, // per-frame-equivalent chance (scaled by dt) to convert a nearby bystander
  },
  {
    id: 'amplifier',
    name: 'Amplifier rig',
    desc: "Der Redner's podium PA stack -- a destructible sub-target, not a combatant.",
    hp: 220,
    speed: 0,
    damage: 0,
    contactCooldown: 99999,
    radius: 20,
    xp: 15,
    color: '#0e2560', // party blue -- dark, structural, matches the podium
  },
];

// ---------------------------------------------------------------- bystanders
// Neutral, non-hostile wandering crowd. Not enemies: they don't attack or
// take contact damage from the player's presence, but they can be hit by
// AoE weapons (which just wastes a hit) and can be converted into hostile
// Nipster-goons by an unrevealed Nipster if left near it too long.
const BYSTANDER_CONFIG = {
  hp: 10,
  speed: 40,
  radius: 12,
  color: '#c9b896', // muted neutral civilian tone, deliberately unlike any faction color
  wanderChangeIntervalMs: 2200,
};

function enemyDef(id) {
  return ENEMY_DATA.find(e => e.id === id);
}

// Wave density curve: enemies per wave, spawn interval shrinks over time.
// Both are capped so a very long run degrades gracefully (harder, not
// unplayable/laggy) instead of the density curve running away unbounded.
function waveEnemyCount(waveIndex) {
  return Math.min(46, 4 + Math.floor(waveIndex * 2.2));
}
function waveSpawnIntervalMs(waveIndex) {
  return Math.max(140, 900 - waveIndex * 55);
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
  if (waveIndex >= 3) {
    jobs.push({ enemyId: 'suit', count: 1 + Math.floor(waveIndex * 0.3), formation: null });
  }
  if (waveIndex >= 4) {
    jobs.push({ enemyId: 'propagandist', count: 2 + Math.floor(waveIndex * 0.5), formation: null });
  }
  if (waveIndex >= 5) {
    jobs.push({ enemyId: 'kettle', count: 1 + Math.floor(waveIndex * 0.25), formation: null });
  }
  if (waveIndex >= 2) {
    jobs.push({ enemyId: 'nipster', count: 1 + Math.floor(waveIndex * 0.4), formation: 'disguised' });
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

// Target number of neutral bystanders wandering the arena at once.
function bystanderTargetCount(waveIndex) {
  return Math.min(14, 5 + Math.floor(waveIndex * 0.8));
}

// ---------------------------------------------------------------- elites/chests
// Any regular (non-blockade, non-disguised) enemy has a small chance to spawn
// as an "elite": tougher, marked, and guaranteed to drop a chest on death.
// Chests are the evolution trigger item -- a maxed weapon + its paired
// passive + opening a chest is what unlocks an evolution.
const ELITE_CONFIG = {
  baseChance: 0.05,
  chancePerWave: 0.01,
  maxChance: 0.22,
  hpMult: 3.2,
  xpMult: 3,
  radiusBonus: 5,
  damageMult: 1.3,
};

function eliteChanceForWave(waveIndex) {
  return Math.min(ELITE_CONFIG.maxChance, ELITE_CONFIG.baseChance + waveIndex * ELITE_CONFIG.chancePerWave);
}

// ---------------------------------------------------------------- districts / stages
// Districts are stages: waves of rising density within a district, capped by
// a boss fight. Clearing the boss advances to the next district. The final
// district's boss ends the run in victory. `wavesPerStage` controls how many
// wave-clears happen before the boss is triggered.
const STAGE_DATA = [
  { id: 1, name: 'Alt-Stadt District', wavesPerStage: 4, bossId: 'der_redner' },
  { id: 2, name: 'Bahnhofsviertel District', wavesPerStage: 5, bossId: 'die_funktionaerin' },
];

// Party-blue faction color used consistently across suited/coordinated
// enemy archetypes and both bosses -- the visual identity of the antagonist
// organisation the whole roster belongs to.
const PARTY_BLUE = '#1a3fa0';
const PARTY_BLUE_LIGHT = '#3a5fd0';
const PARTY_BLUE_DARK = '#0e2560';

const BOSS_DATA = [
  {
    id: 'der_redner',
    name: 'Der Redner',
    desc: 'A demagogue at a podium; spawns waves while speaking. Destroying the amplification halts the spawns.',
    hp: 900,
    speed: 30,
    damage: 18,
    contactCooldown: 700,
    radius: 34,
    xp: 120,
    color: PARTY_BLUE,
    // The podium's amplifier is a separate destructible sub-target. While it
    // stands, the boss periodically calls in reinforcement waves; destroy it
    // to shut the spawns off for the rest of the fight (does not affect the
    // boss's own HP -- it's a mechanic gate, not a damage shortcut).
    amplifier: { hp: 220, radius: 20, offsetDist: 46 },
    spawnIntervalMs: 5200,
    spawnWaveEnemyIds: ['skinhead', 'torchbearer'],
    spawnWaveCount: 4,
  },
  {
    id: 'die_funktionaerin',
    name: 'Die Funktionärin',
    desc: 'A party-functionary archetype who coordinates rather than shouts -- buffs and repositions the wave instead of spawning it.',
    hp: 1200,
    speed: 55,
    damage: 16,
    contactCooldown: 700,
    radius: 32,
    xp: 180,
    color: PARTY_BLUE_LIGHT,
    // No spawns of her own -- she buffs whatever's already on the field and
    // periodically repositions the existing wave toward the player, denying
    // the kite-forever strategy that beats a pure spawner boss.
    buffAura: { radius: 260, damageMult: 1.4, speedMult: 1.3, intervalMs: 6000, durationMs: 4000 },
    repositionCooldownMs: 7000,
    repositionPullStrength: 380,
  },
];

function bossDef(id) {
  return BOSS_DATA.find(b => b.id === id);
}
