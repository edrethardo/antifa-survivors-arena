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
  {
    id: 'banner',
    name: 'Banner',
    family: 'orbit',
    sustained: true,
    desc: 'Orbits the player in a wide sweep, damaging and knocking back anything it clips.',
    levels: scaleLevels(
      { damage: 7, count: 1, radius: 88, angularSpeed: 2.2, knockback: 210, hitCooldown: 0.45 },
      { damage: 2.3, count: 0.29, radius: 5, angularSpeed: 0.09, knockback: 14, hitCooldown: -0.018 },
      8
    ),
  },
  {
    id: 'megaphone',
    name: 'Megaphone',
    family: 'aura',
    sustained: true,
    desc: 'Constant damaging aura around you that repels and staggers enemies.',
    levels: scaleLevels(
      { damage: 4, radius: 95, tickInterval: 0.55, knockback: 120, staggerDuration: 0.3 },
      { damage: 1.5, radius: 6, tickInterval: -0.02, knockback: 9, staggerDuration: 0.018 },
      8
    ),
  },
  {
    id: 'paintbomb',
    name: 'Paint bomb',
    family: 'zone-drop',
    desc: 'Splatters paint at random nearby spots -- slows enemies and throws off their aim.',
    levels: scaleLevels(
      { damage: 3, cooldown: 2.6, radius: 68, dropRange: 240, duration: 3.4, tickInterval: 0.5, slowMult: 0.58, accuracyDebuff: 0.5 },
      { damage: 1.1, cooldown: -0.08, radius: 5, dropRange: 8, duration: 0.28, tickInterval: -0.014, slowMult: -0.028, accuracyDebuff: 0.035 },
      8
    ),
  },
  {
    id: 'smoke',
    name: 'Smoke grenade',
    family: 'zone-defensive',
    desc: 'Drops a defensive smoke cloud -- enemies inside lose track of you.',
    levels: scaleLevels(
      { cooldown: 5.4, radius: 105, duration: 2.8 },
      { cooldown: -0.14, radius: 7, duration: 0.32 },
      8
    ),
  },
  {
    id: 'solidaritybloc',
    name: 'Solidarity bloc',
    family: 'summon',
    desc: 'Summons allied fighters who hold ground on their own -- stronger the more of them there are.',
    levels: scaleLevels(
      { damage: 6, cooldown: 3.2, maxAllies: 2, allyHp: 30, allySpeed: 130, aggroRadius: 260, attackInterval: 0.9, lifespan: 16 },
      { damage: 1.6, cooldown: -0.12, maxAllies: 0.4, allyHp: 6, allySpeed: 4, aggroRadius: 10, attackInterval: -0.03, lifespan: 2 },
      8
    ),
  },
  {
    id: 'soundsystem',
    name: 'Sound system',
    family: 'aura-buff',
    sustained: true,
    desc: 'Blasts a radius of solidarity -- you and nearby allies recover cooldowns faster.',
    levels: scaleLevels(
      { radius: 140, cdBoostMult: 1.25 },
      { radius: 8, cdBoostMult: 0.045 },
      8
    ),
  },
  {
    id: 'flyerdrop',
    name: 'Flyer drop',
    family: 'convert',
    desc: 'Passively hands out flyers -- small chance to flip a weak enemy to your side.',
    levels: scaleLevels(
      { cooldown: 4.5, chance: 0.18, maxConvertHp: 20, range: 260, damage: 4, allyHp: 18, allySpeed: 120, aggroRadius: 220, attackInterval: 1.0 },
      { cooldown: -0.12, chance: 0.02, maxConvertHp: 3, range: 10, damage: 1, allyHp: 3, allySpeed: 3, aggroRadius: 8, attackInterval: -0.02 },
      8
    ),
  },
  {
    id: 'flare',
    name: 'Flare',
    family: 'flare',
    desc: 'Calls down a flare strike on random enemies anywhere on screen.',
    levels: scaleLevels(
      { damage: 14, cooldown: 3.6, strikes: 1 },
      { damage: 4, cooldown: -0.1, strikes: 0.28 },
      8
    ),
  },

  // ---- evolutions -----------------------------------------------------
  // Each is only ever obtained via tryEvolutions() in game.js: the base
  // weapon (evolutionOf) must be maxed, the matching passive (requiresPassive)
  // must be held, and a chest must be opened. They never appear in the
  // normal level-up pool (game.js skips any weapon with `evolved: true`).
  {
    id: 'sweep',
    name: 'Sweep',
    family: 'whip',
    evolved: true,
    evolutionOf: 'bat',
    requiresPassive: 'steeltoecaps',
    desc: 'EVOLVED Baseball bat -- a wide stunning arc that flattens everything in front of you.',
    levels: scaleLevels(
      { damage: 34, cooldown: 0.55, range: 108, arcDeg: 260, knockback: 340, stunDuration: 1.1 },
      {},
      1
    ),
  },
  {
    id: 'firewall',
    name: 'Firewall',
    family: 'fire-wand',
    evolved: true,
    evolutionOf: 'molotov',
    requiresPassive: 'spraypaint',
    desc: 'EVOLVED Molotov cocktail -- hurls a whole burning line toward the nearest threat.',
    levels: scaleLevels(
      { damage: 12, cooldown: 1.3, throwRange: 320, poolRadius: 60, poolDuration: 4.5, tickInterval: 0.4, segments: 5, spacing: 70 },
      {},
      1
    ),
  },
  {
    id: 'blocformation',
    name: 'Bloc formation',
    family: 'orbit',
    sustained: true,
    evolved: true,
    evolutionOf: 'banner',
    requiresPassive: 'affinitygroup',
    desc: 'EVOLVED Banner -- a whole bloc of banners orbiting in formation.',
    levels: scaleLevels(
      { damage: 16, count: 6, radius: 100, angularSpeed: 2.6, knockback: 260, hitCooldown: 0.35 },
      {},
      1
    ),
  },
  {
    id: 'soundcannon',
    name: 'Sound cannon',
    family: 'aura',
    sustained: true,
    evolved: true,
    evolutionOf: 'megaphone',
    requiresPassive: 'adrenaline',
    desc: 'EVOLVED Megaphone -- a huge blast radius that hard-staggers everything caught in it.',
    levels: scaleLevels(
      { damage: 11, radius: 230, tickInterval: 0.4, knockback: 260, staggerDuration: 1.3 },
      {},
      1
    ),
  },
  {
    id: 'massmobilisation',
    name: 'Mass mobilisation',
    family: 'summon',
    evolved: true,
    evolutionOf: 'solidaritybloc',
    requiresPassive: 'blackblocmask',
    desc: 'EVOLVED Solidarity bloc -- the bloc holds the line permanently, allies never fall back.',
    levels: scaleLevels(
      { damage: 13, cooldown: 2.2, maxAllies: 6, allyHp: 60, allySpeed: 150, aggroRadius: 300, attackInterval: 0.7, lifespan: 999999 },
      {},
      1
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
  {
    id: 'suit',
    name: 'Suit',
    tags: ['tanky', 'buffer'],
    weight: 1.3,
    hp: 75,
    speed: 58,
    contactDamage: 0,
    radius: 18,
    xp: 15,
    buffRadius: 170,
    buffSpeedMult: 1.3,
    buffDamageMult: 1.3,
    jacketColor: '#1d3fae',
    bootColor: '#0a0a0a',
  },
  {
    id: 'propagandist',
    name: 'Propagandist',
    tags: ['ranged', 'debuff'],
    weight: 1.6,
    hp: 20,
    speed: 72,
    contactDamage: 5,
    radius: 14,
    xp: 11,
    ranged: true,
    keepDistance: 260,
    fireRange: 420,
    fireCooldownBase: 1.85,
    projectileSpeed: 250,
    projectileDamage: 7,
    debuffDuration: 2.2,
    debuffSlowMult: 0.55,
    jacketColor: '#4a3a18',
    bootColor: '#1a1208',
  },
  {
    id: 'kettle',
    name: 'Kettle',
    tags: ['blockade', 'solid'],
    weight: 1.0,
    hp: 90,
    speed: 16,
    contactDamage: 3,
    radius: 30,
    xp: 17,
    solid: true,
    jacketColor: '#242424',
    bootColor: '#0d0d0d',
  },
  {
    id: 'nipster',
    name: 'Nipster',
    tags: ['disguised', 'fast'],
    weight: 0,
    disguiseOnly: true,
    hp: 24,
    speed: 205,
    contactDamage: 12,
    radius: 14,
    xp: 14,
    disguiseDwellMin: 4.5,
    disguiseDwellMax: 8.5,
    convertInterval: 2.6,
    convertRadius: 95,
    jacketColor: '#5c1a1a',
    bootColor: '#1a0a0a',
  },

  // ---- bosses -----------------------------------------------------------
  // Bosses are ordinary ENEMIES entries with `boss: true` plus a
  // `bossBehavior` field that game.js dispatches generically (mirroring the
  // weapon `family` dispatch pattern) -- no id-special-casing beyond the
  // custom art in drawEnemyBody, same as every other enemy already gets.
  {
    id: 'derredner',
    name: 'Der Redner',
    tags: ['boss', 'ranged'],
    weight: 0,
    boss: true,
    bossBehavior: 'orator',
    hp: 900,
    speed: 60,
    contactDamage: 14,
    radius: 30,
    xp: 500,
    ranged: true,
    keepDistance: 320,
    fireRange: 520,
    fireCooldownBase: 2.4,
    projectileSpeed: 230,
    projectileDamage: 9,
    debuffDuration: 1.4,
    debuffSlowMult: 0.6,
    speakInterval: 5.5,
    speakWaveSize: 3,
    jacketColor: '#1d3fae',
    bootColor: '#0a0a2a',
  },
  {
    id: 'diefunktionaerin',
    name: 'Die Funktionärin',
    tags: ['boss', 'buffer'],
    weight: 0,
    boss: true,
    bossBehavior: 'coordinator',
    hp: 1300,
    speed: 75,
    contactDamage: 15,
    radius: 28,
    xp: 650,
    buffRadius: 260,
    buffSpeedMult: 1.45,
    buffDamageMult: 1.4,
    regroupInterval: 7,
    regroupRadius: 500,
    regroupRingRadius: 210,
    jacketColor: '#123a8a',
    bootColor: '#0a0a2a',
  },
  {
    id: 'amplifier',
    name: 'Amplifier',
    tags: ['prop'],
    weight: 0,
    propOnly: true,
    propType: 'amplifier',
    hp: 70,
    speed: 90,
    contactDamage: 0,
    radius: 16,
    xp: 20,
    jacketColor: '#232323',
    bootColor: '#111111',
  },
];

// Districts are stages of escalating difficulty; each ends with a boss
// fight. game.js reads these generically (hp/dmg/spawn multipliers, a
// bossId to look up in ENEMIES) -- adding a third district later is just
// another array entry, no new engine code.
const DISTRICTS = [
  {
    id: 'downtown',
    name: 'Downtown',
    bossId: 'derredner',
    // gives the player a full extra level-up cycle or two before the first
    // boss shows up, instead of arriving under-levelled from the original
    // 70s mark -- the whole ambient spawn curve got gentler this round, so
    // the fight itself should open when the loadout can actually take it.
    bossSpawnElapsed: 95,
    hpMult: 1,
    dmgMult: 1,
    spawnIntervalMult: 1,
  },
  {
    id: 'cityhall',
    name: 'City Hall',
    bossId: 'diefunktionaerin',
    bossSpawnElapsed: 100,
    hpMult: 1.45,
    dmgMult: 1.3,
    spawnIntervalMult: 0.85,
  },
];

// Passive items, obtainable from level-ups alongside weapons. Each level's
// stat block is read generically by game.js (computePassiveMults) -- adding
// a passive here never requires a new switch statement in the engine.
const PASSIVES = [
  {
    id: 'steeltoecaps',
    name: 'Steel toecaps',
    desc: '+10% weapon damage per level.',
    levels: scaleLevels({ damageMult: 0.10 }, { damageMult: 0.10 }, 5),
  },
  {
    id: 'runningshoes',
    name: 'Running shoes',
    desc: '+7% move speed per level.',
    levels: scaleLevels({ speedMult: 0.07 }, { speedMult: 0.07 }, 5),
  },
  {
    id: 'blackblocmask',
    name: 'Black bloc mask',
    desc: '+armour, and enemies take longer to notice you.',
    levels: scaleLevels({ armour: 2, acquireDelay: 0.35 }, { armour: 2, acquireDelay: 0.35 }, 5),
  },
  {
    id: 'affinitygroup',
    name: 'Affinity group',
    desc: '+1 projectile / orbiter / strike per level.',
    levels: scaleLevels({ amount: 1 }, { amount: 1 }, 5),
  },
  {
    id: 'adrenaline',
    name: 'Adrenaline',
    desc: '-9% cooldowns per level.',
    levels: scaleLevels({ cdMult: 0.09 }, { cdMult: 0.09 }, 5),
  },
  {
    id: 'spraypaint',
    name: 'Spray paint',
    desc: '+9% area size per level.',
    levels: scaleLevels({ areaMult: 0.09 }, { areaMult: 0.09 }, 5),
  },
];

// Filler options offered on a level-up when not enough new weapons or
// upgradeable weapons remain in the pool. Kept as data so the level-up
// system never special-cases them beyond looking up `apply`.
const FALLBACK_UPGRADES = [
  { id: 'vitality', name: 'Field medic', desc: '+20 max HP, full heal' },
];

// Exposed globally -- no module system, plain script tags off index.html.
window.GAME_DATA = { WEAPONS, ENEMIES, PASSIVES, FALLBACK_UPGRADES, DISTRICTS };
