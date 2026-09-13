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
    base:     { damage: 16, cooldown: 0.85, range: 82, arc: 2.4, knockback: 200, amount: 1 },
    upgrades: [
      { damage: 8, range: 6 },
      { range: 12, arc: 0.3, cooldown: -0.08 },
      { damage: 8, cooldown: -0.1 },
      { amount: 1 },
      { damage: 8, knockback: 60 },
      { range: 14, arc: 0.3 },
      { damage: 12, cooldown: -0.15 },
    ],
  },
  {
    id: 'brick',
    name: 'Brick',
    family: 'projectile',
    desc: 'Throws a brick at the nearest enemy. Reliable, hits hard.',
    aiWeight: 9,
    color: '#b5573a',
    base:     { damage: 12, cooldown: 1.1, speed: 420, amount: 1, pierce: 0, radius: 7, knockback: 90 },
    upgrades: [
      { damage: 5 },
      { amount: 1 },
      { damage: 5, cooldown: -0.1 },
      { pierce: 1 },
      { amount: 1 },
      { damage: 8, speed: 60 },
      { amount: 1, cooldown: -0.15 },
    ],
  },
  {
    id: 'molotov',
    name: 'Molotov cocktail',
    family: 'lob_zone',
    desc: 'Lobbed in an arc. Shatters into a burning pool that damages over time.',
    aiWeight: 8,
    color: '#ff8c1a',
    zone: 'fire',
    base:     { damage: 7, cooldown: 2.6, amount: 1, radius: 46, duration: 3.0, tick: 0.35, range: 220 },
    upgrades: [
      { damage: 2 },
      { radius: 8 },
      { amount: 1 },
      { duration: 1.0, damage: 2 },
      { radius: 10 },
      { amount: 1, cooldown: -0.3 },
      { damage: 4, duration: 1.0 },
    ],
  },
  {
    id: 'chain',
    name: 'Chain',
    family: 'boomerang',
    desc: 'Thrown out and comes back. Pierces everything on both legs.',
    aiWeight: 8,
    color: '#9aa4b2',
    base:     { damage: 10, cooldown: 1.8, amount: 1, range: 240, speed: 380, radius: 12, knockback: 60 },
    upgrades: [
      { damage: 4 },
      { range: 40 },
      { amount: 1 },
      { damage: 5, cooldown: -0.2 },
      { range: 40, radius: 3 },
      { amount: 1 },
      { damage: 8, cooldown: -0.2 },
    ],
  },
  {
    id: 'banner',
    name: 'Banner',
    family: 'orbit',
    desc: 'Banners orbit you, sweeping enemies aside. Defensive.',
    aiWeight: 8,
    color: '#e0263a',
    base:     { damage: 9, amount: 1, orbitRadius: 72, speed: 2.8, radius: 16, knockback: 240, hitInterval: 0.45 },
    upgrades: [
      { damage: 4 },
      { amount: 1 },
      { orbitRadius: 12, speed: 0.3 },
      { damage: 5, knockback: 60 },
      { amount: 1 },
      { radius: 4, orbitRadius: 12 },
      { damage: 8, speed: 0.4 },
    ],
  },
  {
    id: 'megaphone',
    name: 'Megaphone',
    family: 'aura',
    desc: 'A constant wall of noise around you. Damages, repels and staggers.',
    aiWeight: 8,
    color: '#f5d90a',
    base:     { damage: 3, tick: 0.4, radius: 78, knockback: 55, stagger: 0.15 },
    upgrades: [
      { damage: 1 },
      { radius: 10 },
      { damage: 1, tick: -0.05 },
      { radius: 10, knockback: 15 },
      { damage: 2 },
      { radius: 12, stagger: 0.05 },
      { damage: 2, tick: -0.05 },
    ],
  },
  {
    id: 'paint',
    name: 'Paint bomb',
    family: 'drop_zone',
    desc: 'Splatter zones at random spots nearby. Enemies inside are slowed and can\'t aim.',
    aiWeight: 5,
    color: '#d63bd6',
    zone: 'paint',
    placement: 'random',
    base:     { damage: 2, cooldown: 3.2, amount: 1, radius: 46, duration: 4.0, tick: 0.5, range: 200, slow: 0.45 },
    upgrades: [
      { amount: 1 },
      { radius: 8 },
      { damage: 1, duration: 1 },
      { amount: 1 },
      { radius: 10, slow: 0.1 },
      { cooldown: -0.5 },
      { amount: 1, damage: 2 },
    ],
  },
  {
    id: 'smoke',
    name: 'Smoke grenade',
    family: 'drop_zone',
    desc: 'Drops a smoke screen around you. Enemies inside lose track of you.',
    aiWeight: 3,
    color: '#a8b0b8',
    zone: 'smoke',
    placement: 'self',
    base:     { damage: 0, cooldown: 7.0, amount: 1, radius: 80, duration: 4.0, tick: 0.5, range: 60 },
    upgrades: [
      { radius: 12 },
      { duration: 1 },
      { cooldown: -0.8 },
      { radius: 12 },
      { amount: 1 },
      { duration: 1.5 },
      { cooldown: -1, radius: 14 },
    ],
  },
  {
    id: 'flare',
    name: 'Flare',
    family: 'strike',
    desc: 'Flares rain down on random enemies anywhere on screen.',
    aiWeight: 8,
    color: '#ff3b6b',
    base:     { damage: 18, cooldown: 1.9, amount: 1, radius: 34 },
    upgrades: [
      { damage: 6 },
      { amount: 1 },
      { radius: 6, damage: 4 },
      { cooldown: -0.25 },
      { amount: 1 },
      { damage: 10, radius: 6 },
      { amount: 1, cooldown: -0.25 },
    ],
  },
  {
    id: 'soundsystem',
    name: 'Sound system',
    family: 'buff_aura',
    desc: 'A sound system on your back. You and allies inside its radius fire faster.',
    aiWeight: 6,
    color: '#22d3ee',
    base:     { radius: 130, haste: 0.15, damage: 0 },
    upgrades: [
      { haste: 0.05 },
      { radius: 20 },
      { haste: 0.05 },
      { radius: 20 },
      { haste: 0.05 },
      { radius: 25 },
      { haste: 0.1 },
    ],
  },
  {
    id: 'bloc',
    name: 'Solidarity bloc',
    family: 'summon',
    desc: 'Calls allied comrades who fight on their own. Each one alive makes the others hit harder.',
    aiWeight: 9,
    color: '#f43f5e',
    ally: 'comrade',
    base:     { damage: 8, cooldown: 6.0, amount: 1, maxAllies: 2, duration: 14, hp: 40, perAlly: 0.2 },
    upgrades: [
      { damage: 3 },
      { maxAllies: 1 },
      { duration: 4, hp: 15 },
      { amount: 1, maxAllies: 1 },
      { damage: 4, perAlly: 0.05 },
      { maxAllies: 1, cooldown: -1 },
      { damage: 6, duration: 6, maxAllies: 1 },
    ],
  },
  {
    id: 'flyer',
    name: 'Flyer drop',
    family: 'proc',
    desc: 'Hands out flyers. Now and then a weak enemy reads one and switches sides.',
    aiWeight: 6,
    color: '#fde68a',
    base:     { chance: 0.2, cooldown: 2.0, amount: 1, range: 240, maxHp: 40, duration: 18, damage: 0 },
    upgrades: [
      { chance: 0.04 },
      { range: 40 },
      { amount: 1 },
      { chance: 0.05, maxHp: 30 },
      { duration: 8 },
      { amount: 1, chance: 0.04 },
      { chance: 0.06, maxHp: 40 },
    ],
  },
];

// Allied figures summoned by weapons or converted by Flyer drop.
const ALLIES = {
  comrade: { name: 'Comrade', draw: 'comrade', radius: 12, speed: 150, attackCd: 0.75, knockback: 80, leash: 240 },
};

// ---------------------------------------------------------------------------
// Passives (added to the pool in a later round -- declared now so systems are
// generic from the start). `mods` are applied to player.mods.
// ---------------------------------------------------------------------------
const PASSIVES = [
  { id: 'toecaps',   name: 'Steel toecaps',   desc: '+12% damage per level.',                                   aiWeight: 9, color: '#9ca3af', maxLevel: 5, mods: { damage: 0.12 } },
  { id: 'shoes',     name: 'Running shoes',   desc: '+8% move speed per level.',                                aiWeight: 7, color: '#34d399', maxLevel: 5, mods: { speed: 0.08 } },
  { id: 'mask',      name: 'Black bloc mask', desc: '+1 armour per level. Enemies take longer to notice you.',  aiWeight: 8, color: '#111827', maxLevel: 5, mods: { armor: 1, stealth: 0.12 } },
  { id: 'affinity',  name: 'Affinity group',  desc: '+1 projectile / swing / banner.',                          aiWeight: 8, color: '#f472b6', maxLevel: 2, mods: { amount: 1 } },
  { id: 'adrenaline',name: 'Adrenaline',      desc: '-8% cooldown per level.',                                  aiWeight: 8, color: '#fb923c', maxLevel: 5, mods: { cooldown: -0.08 } },
  { id: 'spray',     name: 'Spray paint',     desc: '+10% area per level.',                                     aiWeight: 7, color: '#a855f7', maxLevel: 5, mods: { area: 0.10 } },
];

// ---------------------------------------------------------------------------
// Evolutions: weapon at max level + passive owned + chest pickup => evolved.
// `into` is a weapon def (not offered in level-ups: `evolved: true`).
// ---------------------------------------------------------------------------
const EVOLVED_WEAPONS = [
  {
    id: 'sweep', name: 'Sweep', family: 'melee_arc', evolved: true, color: '#fbbf24',
    desc: 'A huge sweeping arc that stuns everything it touches.',
    base: { damage: 60, cooldown: 0.75, range: 150, arc: 4.4, knockback: 320, amount: 1, stun: 0.9 }, upgrades: [],
  },
  {
    id: 'firewall', name: 'Firewall', family: 'lob_zone', evolved: true, color: '#ff5a1a', zone: 'fire', shape: 'line',
    desc: 'Lobs a bottle that bursts into a burning line across the enemy\'s path.',
    base: { damage: 16, cooldown: 2.0, amount: 2, radius: 24, length: 240, duration: 5.0, tick: 0.3, range: 260 }, upgrades: [],
  },
  {
    id: 'blocformation', name: 'Bloc formation', family: 'orbit', evolved: true, color: '#e0263a',
    desc: 'A whole bloc of banners circles you.',
    base: { damage: 30, amount: 6, orbitRadius: 110, speed: 3.6, radius: 20, knockback: 320, hitInterval: 0.4 }, upgrades: [],
  },
  {
    id: 'soundcannon', name: 'Sound cannon', family: 'aura', evolved: true, color: '#fde047',
    desc: 'A wall of sound. Much larger, hits harder, hard stagger.',
    base: { damage: 10, tick: 0.3, radius: 190, knockback: 120, stagger: 0.45 }, upgrades: [],
  },
  {
    id: 'massmob', name: 'Mass mobilisation', family: 'summon', evolved: true, color: '#f43f5e', ally: 'comrade', permanentAllies: true,
    desc: 'The bloc keeps growing. Allies no longer expire.',
    base: { damage: 22, cooldown: 4.0, amount: 2, maxAllies: 10, duration: 1e9, hp: 80, perAlly: 0.3 }, upgrades: [],
  },
];

const EVOLUTIONS = [
  { weapon: 'bat',       passive: 'toecaps',    into: 'sweep' },
  { weapon: 'molotov',   passive: 'spray',      into: 'firewall' },
  { weapon: 'banner',    passive: 'affinity',   into: 'blocformation' },
  { weapon: 'megaphone', passive: 'adrenaline', into: 'soundcannon' },
  { weapon: 'bloc',      passive: 'mask',       into: 'massmob' },
];

// Elites: a normal enemy spawned bigger and tougher that drops a chest.
const ELITES = {
  interval: 35,           // seconds between elite spawns (first one at `first`)
  first: 45,
  hpMul: 7,
  radiusMul: 1.5,
  damageMul: 1.3,
  xpMul: 5,
  types: { goon: 4, torch: 2, suit: 1, propagandist: 1 },
};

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
  {
    id: 'torch',
    name: 'Torchbearer',
    behavior: 'formation',
    draw: 'torch',
    hp: 60,
    speed: 46,
    damage: 10,
    radius: 14,
    xp: 3,
    mass: 2.2,
    ranged: false,
    formation: { spacing: 34 },   // marches shoulder to shoulder in a line
    pack: { min: 4, max: 7 },      // spawns as a line
    hostile: true,
  },
  {
    id: 'troll',
    name: 'Troll',
    behavior: 'chaser',
    draw: 'troll',
    hp: 8,
    speed: 150,
    damage: 4,
    radius: 8,
    xp: 1,
    mass: 0.5,
    ranged: false,
    wobble: 1,                     // jittery pathing
    pack: { min: 8, max: 14 },     // swarms
    hostile: true,
  },
  {
    id: 'suit',
    name: 'Suit',
    behavior: 'support',
    draw: 'suit',
    hp: 170,
    speed: 52,
    damage: 0,                     // no attack of its own
    radius: 15,
    xp: 6,
    mass: 3,
    ranged: false,
    keepDistance: 150,
    buff: { radius: 150, speed: 1.3, damage: 1.3 },
    hostile: true,
  },
  {
    id: 'propagandist',
    name: 'Propagandist',
    behavior: 'ranged',
    draw: 'propagandist',
    hp: 34,
    speed: 72,
    damage: 6,
    radius: 13,
    xp: 3,
    mass: 1,
    ranged: true,
    keepDistance: 240,
    shot: { cooldown: 2.4, speed: 230, radius: 6, debuff: 'propaganda', debuffDuration: 2.5 },
    hostile: true,
  },
  {
    id: 'kettle',
    name: 'Kettle',
    behavior: 'blockade',
    draw: 'kettle',
    hp: 95,
    speed: 22,
    damage: 3,
    radius: 17,
    xp: 2,
    mass: 8,
    ranged: false,
    solid: true,                   // the player cannot pass through
    blockade: { startRadius: 250, minRadius: 70, arc: 1.1 * Math.PI, closeSpeed: 9 },
    pack: { min: 6, max: 9 },
    hostile: true,
  },
  {
    id: 'nipster',
    name: 'Nipster',
    behavior: 'nipster',
    draw: 'civilian',              // identical to a bystander while hidden
    hp: 30,
    speed: 175,                    // fast once revealed
    damage: 8,
    radius: 12,
    xp: 5,
    mass: 1,
    ranged: false,
    disguised: true,               // spawns through the bystander spawner, hostile=false until revealed
    nipster: {
      recruitTime: 2.2,            // seconds beside a bystander before it turns them (and is revealed)
      revealDist: 55,              // player this close for revealTime => it drops the act
      revealTime: 0.9,
      maxHidden: 30,               // gives itself away eventually
      convertRadius: 70,           // once revealed: converts every bystander that comes this close
      convertInterval: 1.5,
      converts: 'convert',
    },
    hostile: false,
  },
  {
    id: 'convert',
    name: 'Radicalised bystander',
    behavior: 'chaser',
    draw: 'civilian',
    hp: 18,
    speed: 105,
    damage: 5,
    radius: 12,
    xp: 1,
    mass: 0.8,
    ranged: false,
    hostile: true,
  },
  // ---- bosses ------------------------------------------------------------
  {
    id: 'redner',
    name: 'Der Redner',
    behavior: 'boss_redner',
    draw: 'redner',
    boss: true,
    hp: 900,
    speed: 0,                      // stays at the podium
    damage: 14,
    radius: 26,
    xp: 60,
    mass: 100,
    ranged: true,
    solid: true,
    redner: {
      speakers: 2,                 // amplification stacks either side of the podium
      speakerOffset: 90,
      spawnInterval: 5.5,          // while amplified: the crowd answers the speech
      spawnGroup: { goon: 3, troll: 3 },
      spawnCap: 26,
      speechInterval: 3.2,         // radial sound-wave volley
      speechShots: 8,
      hoarseInterval: 5.0,         // after the amps are gone: weaker volley
      hoarseShots: 4,
      shotSpeed: 210,
      shotDamage: 9,
    },
    hostile: true,
  },
  {
    id: 'speaker',
    name: 'Amplification',
    behavior: 'static',
    draw: 'speaker',
    hp: 150,
    speed: 0,
    damage: 0,
    radius: 18,
    xp: 8,
    mass: 100,
    ranged: false,
    solid: true,
    hostile: true,
  },
  {
    id: 'funktionaerin',
    name: 'Die Funktionärin',
    behavior: 'boss_funk',
    draw: 'funktionaerin',
    boss: true,
    hp: 1100,
    speed: 64,
    damage: 10,
    radius: 22,
    xp: 60,
    mass: 100,
    ranged: false,
    funk: {
      keepDistance: 300,           // never engages herself
      orderInterval: 7.0,          // "reposition": the wave is re-deployed around the player
      orderRadius: 900,            // everyone this close obeys
      ringRadius: 210,
      buffInterval: 4.5,           // "coordinate": speed/damage buff pulse
      buffRadius: 520,
      buffDuration: 3.0,
      buffSpeed: 1.45,
      buffDamage: 1.4,
      entourage: { suit: 2, kettle: 0 },
    },
    hostile: true,
  },
];

// ---------------------------------------------------------------------------
// Districts (stages). Each runs for `duration` seconds of wave play, then its
// boss(es) take the stage; killing them advances. The last one ends the run.
// ---------------------------------------------------------------------------
const STAGES = [
  { name: 'Kiez',              duration: 100, hpMul: 1.0, densityMul: 1.0, bosses: ['redner'],                  floor: '#2a2a2e', line: 'rgba(255,255,255,0.045)', splat: 'rgba(200,30,40,0.35)' },
  { name: 'Innenstadt',        duration: 120, hpMul: 1.4, densityMul: 1.15, bosses: ['funktionaerin'],           floor: '#26282f', line: 'rgba(180,200,255,0.06)', splat: 'rgba(29,78,216,0.35)' },
  { name: 'Regierungsviertel', duration: 140, hpMul: 2.0, densityMul: 1.3, bosses: ['redner', 'funktionaerin'], floor: '#2e2a2a', line: 'rgba(255,220,180,0.05)', splat: 'rgba(200,30,40,0.45)', final: true },
];

// Neutral crowd. Bystanders wander, keep away from fights, and are the cover the Nipster hides in.
const BYSTANDERS = {
  cap: 10,
  interval: 2.2,
  speed: 40,
  radius: 12,
  despawnDist: 900,
  looks: [
    { top: '#6b7280', bottom: '#374151', hair: '#3b2a1a' },
    { top: '#a3b18a', bottom: '#2f3e46', hair: '#111' },
    { top: '#d9a066', bottom: '#3d405b', hair: '#5a3a1a' },
    { top: '#81b29a', bottom: '#2b2b2b', hair: '#c9a96e' },
    { top: '#f2cc8f', bottom: '#4a4e69', hair: '#222' },
    { top: '#9a8c98', bottom: '#22223b', hair: '#6d4c41' },
  ],
};

// Status effects inflicted on the player by enemy projectiles.
const PLAYER_DEBUFFS = {
  propaganda: { name: 'Propaganda', speed: 0.6, color: '#3b82f6' },
};

// Zone types (what a weapon's zone does to enemies standing in it).
const ZONE_TYPES = {
  fire:  { burn: true },
  paint: { slow: true, blind: true },
  smoke: { lost: true },
};

// ---------------------------------------------------------------------------
// Waves: the entry with the greatest `t` <= elapsed is active.
// interval = seconds between spawn ticks, group = enemies per tick,
// cap = max simultaneous enemies, hpMul scales enemy hp with time.
// `types` is a weighted table {id: weight}; pack types spawn the whole pack.
// `nipster` = chance that a bystander spawn is really a disguised Nipster.
// ---------------------------------------------------------------------------
const WAVES = [
  { t: 0,   interval: 1.6,  group: 1, cap: 12,  types: { goon: 1 },                                                  nipster: 0.0, hpMul: 1.0 },
  { t: 20,  interval: 1.2,  group: 2, cap: 24,  types: { goon: 8, troll: 0.6 },                                        nipster: 0.1, hpMul: 1.0 },
  { t: 45,  interval: 1.0,  group: 2, cap: 36,  types: { goon: 8, troll: 0.6, torch: 0.35, propagandist: 0.5 },           nipster: 0.2, hpMul: 1.15 },
  { t: 75,  interval: 0.95, group: 3, cap: 44,  types: { goon: 8, troll: 0.6, torch: 0.35, propagandist: 0.8, suit: 0.3 },  nipster: 0.25, hpMul: 1.3 },
  { t: 110, interval: 0.8,  group: 3, cap: 58,  types: { goon: 9, troll: 0.9, torch: 0.35, propagandist: 1, suit: 0.6, kettle: 0.25 }, nipster: 0.3, hpMul: 1.5 },
  { t: 150, interval: 0.6,  group: 4, cap: 84,  types: { goon: 9, troll: 0.9, torch: 0.35, propagandist: 1.5, suit: 0.7, kettle: 0.3 }, nipster: 0.3, hpMul: 1.75 },
  { t: 200, interval: 0.5,  group: 5, cap: 100, types: { goon: 10, troll: 0.9, torch: 0.6, propagandist: 2, suit: 0.8, kettle: 0.3 }, nipster: 0.35, hpMul: 2.0 },
  { t: 260, interval: 0.45, group: 6, cap: 120, types: { goon: 10, troll: 1.2, torch: 0.6, propagandist: 2, suit: 1, kettle: 0.35 },  nipster: 0.35, hpMul: 2.4 },
  { t: 330, interval: 0.4,  group: 7, cap: 140, types: { goon: 10, troll: 1.2, torch: 0.6, propagandist: 2, suit: 1, kettle: 0.4 },   nipster: 0.4, hpMul: 2.9 },
  { t: 420, interval: 0.35, group: 8, cap: 160, types: { goon: 10, troll: 1.2, torch: 0.8, propagandist: 3, suit: 1.2, kettle: 0.4 }, nipster: 0.4, hpMul: 3.5 },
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
  pickupRadius: 120,
};

// XP needed to go from level L to L+1.
function xpForLevel(level) { return 5 + (level - 1) * 3 + Math.floor(Math.max(0, level - 10) * 1.5); }

const WORLD = { w: 3200, h: 3200 };
