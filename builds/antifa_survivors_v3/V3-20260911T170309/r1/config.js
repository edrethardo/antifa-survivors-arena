/* ==========================================================================
 * config.js  —  DECLARED DATA  (the "oracle")
 * --------------------------------------------------------------------------
 * Everything that defines gameplay lives here as plain JSON-ish objects so
 * later rounds add entries (weapons / enemies / passives / evolutions) without
 * touching the engine. The engine only knows the *families* (the code) and
 * reads the per-instance numbers from these tables.
 *
 * Mirror of a DungeonEngine `assets/config/` setup: declared values are the
 * source of truth that a checker can verify against.
 * ========================================================================== */

(function () {
  'use strict';

  /* ---------------------------------------------------------------------- *
   * WEAPONS
   * family = the VS function this weapon implements (a distinct code path in
   * the engine: 'whip' | 'magicWand' | 'santaWater' | 'fireWand' | 'cross' |
   * 'kingBible' | 'garlic' | 'lightningRing' | 'familiar' | ... ).
   * Round 1 ships only "baseball_bat" (the starting weapon). The rest of the
   * twelve are DECLARED here already so the data path is exercised from day
   * one; the engine only *enables* a weapon once a matching system exists and
   * it has been awarded.
   * ---------------------------------------------------------------------- */
  const WEAPONS = {
    baseball_bat: {
      name: 'Baseball bat',
      family: 'whip',                 // melee arc in the facing direction
      cooldown: 0.55,                 // seconds between swings
      damage: 18,                     // damage per hit (per enemy touched)
      range: 85,                      // arc reach, px
      arcDeg: 150,                    // angular width of the swing, degrees
      knockback: 150,                 // impulse applied to struck enemies, px/s
      pierce: 0,                      // (melee: hits everything inside the arc)
      amount: 1,
      // level scaling, applied as weapon level 1..8 is raised
      perLevel: { damage: 4, range: 4, cooldown: 0.03 } // per level gained
    },
    // --- the remaining eleven (declared for later rounds) ---
    brick:        { name: 'Brick',            family: 'magicWand',    cooldown: 0.7, damage: 14, speed: 340, amount: 1, perLevel: { damage: 3, speed: 20 } },
    molotov:      { name: 'Molotov cocktail', family: 'santaWater',   cooldown: 2.2, damage: 12, poolDps: 20, poolR: 60, amount: 1, perLevel: { damage: 3, poolR: 8 } },
    chain:        { name: 'Chain',            family: 'cross',        cooldown: 1.6, damage: 16, reach: 150, pierce: 99, amount: 1, perLevel: { damage: 4, reach: 12 } },
    banner:       { name: 'Banner',           family: 'kingBible',    orbitR: 64,  damage: 10, knockback: 90, amount: 1, perLevel: { damage: 3, orbitR: 6 } },
    megaphone:    { name: 'Megaphone',        family: 'garlic',       auraR: 96,   dps: 18, stagger: 0.15, amount: 1, perLevel: { dps: 4, auraR: 8 } },
    paint_bomb:   { name: 'Paint bomb',       family: 'santaWater',   cooldown: 1.9, damage: 0,  slow: 0.4, debuff: 0.4, zoneR: 46, amount: 1, perLevel: { zoneR: 6 } },
    smoke_grenade:{ name: 'Smoke grenade',    family: 'zone',         cooldown: 3.0, radius: 120, dur: 5, amount: 1, perLevel: { radius: 14 } },
    flare:        { name: 'Flare',            family: 'lightningRing', cooldown: 1.2, damage: 34, strikes: 3, perLevel: { damage: 8, strikes: 1 } },
    sound_system: { name: 'Sound system',     family: 'auraBuff',     radius: 150, cdr: 0.12, amount: 1, perLevel: { radius: 18 } },
    solidarity_bloc: { name: 'Solidarity bloc', family: 'familiar',  cooldown: 2.6, allies: 1, allyDps: 26, allyLife: 9, perLevel: { allies: 1, allyDps: 6 } },
    flyer_drop:   { name: 'Flyer drop',       family: 'proc',         procChance: 0.05, perLevel: { procChance: 0.02 } }
  };

  const WEAPON_ORDER = [
    'baseball_bat', 'brick', 'molotov', 'chain', 'banner', 'megaphone',
    'paint_bomb', 'smoke_grenade', 'flare', 'sound_system', 'solidarity_bloc', 'flyer_drop'
  ];
  const MAX_WEAPON_LEVEL = 8;

  /* ---------------------------------------------------------------------- *
   * ENEMIES — generic far-right *archetypes*, not likenesses (see spec §3).
   * faction colour is "party blue"; suits render blue-suited.
   *   type: 'melee' | 'ranged' | 'bystander' | 'blockade' | 'boss'
   * Round 1 ships only "skinhead". The rest are declared so later rounds are
   * purely additive.
   * ---------------------------------------------------------------------- */
  const ENEMIES = {
    skinhead: {
      name: 'Skinhead goon',
      type: 'melee',
      hp: 26,                 // baseline-mob hit points (the wave-density dial)
      speed: 96,              // px/s
      damage: 5,              // contact damage per hit (tuned so density, not per-hit, drives difficulty)
      size: 15,               // collision radius, px
      xp: 1,
      color: '#1d4ed8',        // party-blue bomber jacket
      charge: { speedMul: 1.9, dur: 0.6, cd: 3.2, dmg: 10 }, // fast brawler that charges
      // density dial: fraction of the wave that is this type (tuned per stage)
      weight: 1.0
    },
    torchbearer:   { name: 'Torchbearer',   type: 'melee',  hp: 22,  speed: 60,  damage: 6,  size: 15, xp: 1, color: '#1e3a8a', weight: 0.5, formation: true },
    suit:          { name: 'Suit',          type: 'melee',  hp: 90,  speed: 48,  damage: 0,  size: 18, xp: 3, color: '#1e40af', aura: { r: 90, speedBuff: 0.3 }, weight: 0.25 },
    troll:         { name: 'Troll',         type: 'melee',  hp: 9,   speed: 150, damage: 4,  size: 9,  xp: 1, color: '#2563eb', swarm: true, weight: 0.6 },
    propagandist:  { name: 'Propagandist',  type: 'ranged', hp: 30,  speed: 70,  damage: 8,  size: 14, xp: 2, color: '#3b82f6', fire: { cd: 2.4, projSpeed: 220, debuff: 0.35 }, weight: 0.4 },
    nipster:       { name: 'Nipster',       type: 'bystander', hp: 40, speed: 120, damage: 7, size: 13, xp: 2, color: '#0f172a', weight: 0.15, disguised: true },
    kettle:        { name: 'Kettle',        type: 'blockade', hp: 200, speed: 26, damage: 2, size: 30, xp: 6, color: '#334155', weight: 0.1 }
  };
  const ENEMY_ORDER = ['skinhead', 'torchbearer', 'suit', 'troll', 'propagandist', 'nipster', 'kettle'];

  /* Bosses (podium). Declared; activated in later rounds. */
  const BOSSES = {
    der_redner:   { name: 'Der Redner',      type: 'boss', hp: 1200, speed: 40, damage: 16, size: 40, xp: 40, color: '#1e3a8a', mechanic: 'spawnWaves' },
    die_funktionarin: { name: 'Die Funktionärin', type: 'boss', hp: 1400, speed: 44, damage: 14, size: 40, xp: 40, color: '#0f172a', mechanic: 'coordinate' }
  };

  /* ---------------------------------------------------------------------- *
   * PASSIVES — generic modifiers (VS: the other half of the build).
   * stat key -> additive/multiplicative contribution to a player stat.
   * ---------------------------------------------------------------------- */
  const PASSIVES = {
    steel_toecaps:  { name: 'Steel toecaps',  stat: 'damage',    value: 0.12, perStack: 0.06, desc: '+damage' },
    running_shoes:  { name: 'Running shoes',  stat: 'speed',     value: 0.10, perStack: 0.04, desc: '+move speed' },
    black_bloc_mask:{ name: 'Black bloc mask',stat: 'armour',   value: 0.25, perStack: 0.12, desc: '+armour, enemies acquire you more slowly' },
    affinity_group: { name: 'Affinity group', stat: 'amount',   value: 1,    perStack: 1,    desc: '+1 projectile amount' },
    adrenaline:     { name: 'Adrenaline',     stat: 'cooldown', value: 0.08, perStack: 0.03, desc: '-cooldown' },
    spray_paint:    { name: 'Spray paint',    stat: 'area',     value: 0.12, perStack: 0.06, desc: '+area size' }
  };
  const PASSIVE_ORDER = ['steel_toecaps', 'running_shoes', 'black_bloc_mask', 'affinity_group', 'adrenaline', 'spray_paint'];

  /* ---------------------------------------------------------------------- *
   * EVOLUTIONS — weapon(max) + passive + chest => new behaviour.
   * Activated in a later round; declared now so the data path exists.
   * ---------------------------------------------------------------------- */
  const EVOLUTIONS = {
    sweep:             { name: 'Sweep',            weapon: 'baseball_bat',   passive: 'steel_toecaps' },
    firewall:          { name: 'Firewall',         weapon: 'molotov',        passive: 'spray_paint' },
    bloc_formation:    { name: 'Bloc formation',   weapon: 'banner',         passive: 'affinity_group' },
    sound_cannon:      { name: 'Sound cannon',     weapon: 'megaphone',      passive: 'adrenaline' },
    mass_mobilisation: { name: 'Mass mobilisation',weapon: 'solidarity_bloc',passive: 'black_bloc_mask' }
  };
  const EVOLUTION_ORDER = ['sweep', 'firewall', 'bloc_formation', 'sound_cannon', 'mass_mobilisation'];

  /* ---------------------------------------------------------------------- *
   * PLAYER + PROGRESSION
   * ---------------------------------------------------------------------- */
  const PLAYER = {
    radius: 13,
    speed: 168,           // px/s
    hp: 150,
    invulnTime: 1.1       // post-hit i-frames, s
  };

  /* XP: cumulative points to reach level N (level 1 => 0). Level 2 needs 6,
   * then each level scales by 1.35. */
  const XP_BASE = 6;
  const XP_GROWTH = 1.35;

  /* Stages (districts). Each stage lasts `duration` seconds; clearing them
   * in order ends the run as "victory". */
  const STAGES = [
    { id: 1, name: 'Neukölln',       duration: 60 },
    { id: 2, name: 'Friedrichshain', duration: 75 },
    { id: 3, name: 'Schöneberg',     duration: 90 }
  ];

  /* ---------------------------------------------------------------------- *
   * SPAWNING
   * The whole difficulty curve rides on the skinhead count per second
   * (spec §3: "the wave-density dial the whole difficulty curve is tuned on").
   * ---------------------------------------------------------------------- */
  const SPAWN = {
    // per-second spawn rate, indexed by stage; grows within a stage too.
    basePerSec: [0.8, 1.2, 1.9],
    intraStageRamp: 0.03,      // extra per-sec per 10s of stage time
    maxAlive: 80,              // hard cap of concurrent hostiles
    spawnRadius: 0.62          // spawn ring radius as a fraction of half-screen
  };

  /* ---------------------------------------------------------------------- *
   * AUTOPLAY POLICY — a scripted policy (not anything learned).
   *   * kite away from the nearest cluster (vector = away from enemy centroid,
   *     weighted by proximity and by "ranged" enemies)
   *   * prioritise ranged enemies when choosing an evasion direction
   *   * pick level-up upgrades from a weight table
   * TUNED so it survives unattended long enough to be measured.
   * ---------------------------------------------------------------------- */
  const AUTOPLAY = {
    enabled: false,              // set true when ?autoplay=1
    enableAfterSec: 0.6,         // start driving shortly after the run begins
    evadeRangedBias: 3.0,        // weight given to ranged enemies in the evasion vector
    clusterRadius: 220,          // px within which an enemy counts toward the centroid
    upgradeWeights: {            // relative draw weights for the 3-upgrade chooser
      weapon: 5,
      passive: 4,
      weaponAlreadyOwned: 3,
      passiveAlreadyOwned: 2,
      heal: 2
    },
    healThreshold: 0.5           // if HP < this, the policy biases toward healing
  };

  /* Upgrade "types" the level-up offer can contain (drives the weight table). */
  const UPGRADE_TYPES = ['weapon', 'weaponLevel', 'passive', 'passiveLevel', 'heal'];

  window.GAME_CONFIG = {
    WEAPONS, WEAPON_ORDER, MAX_WEAPON_LEVEL,
    ENEMIES, ENEMY_ORDER, BOSSES,
    PASSIVES, PASSIVE_ORDER,
    EVOLUTIONS, EVOLUTION_ORDER,
    PLAYER, XP_BASE, XP_GROWTH,
    STAGES, SPAWN, AUTOPLAY, UPGRADE_TYPES
  };
})();
