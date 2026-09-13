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
    brick:        { name: 'Brick',            family: 'magicWand',    cooldown: 0.62, damage: 13, speed: 360, amount: 1, perLevel: { damage: 3, speed: 25 } },
    molotov:      { name: 'Molotov cocktail', family: 'santaWater',   cooldown: 2.0, throwSpeed: 300, throwRange: 150, poolDps: 22, poolR: 58, poolLife: 2.6, damage: 10, amount: 1, perLevel: { damage: 3, poolR: 7, poolLife: 0.2 } },
    chain:        { name: 'Chain',            family: 'cross',        cooldown: 1.7, outSpeed: 420, reach: 170, damage: 15, pierce: 99, amount: 1, perLevel: { damage: 4, reach: 14, outSpeed: 30 } },
    banner:       { name: 'Banner',           family: 'kingBible',    orbitR: 64,  damage: 10, knockback: 90, amount: 1, perLevel: { damage: 3, orbitR: 6 } },
    megaphone:    { name: 'Megaphone',        family: 'garlic',       auraR: 96,   dps: 18, stagger: 0.15, amount: 1, perLevel: { dps: 4, auraR: 8 } },
    paint_bomb:   { name: 'Paint bomb',       family: 'paint',        cooldown: 1.9, damage: 0,  slow: 0.4, debuff: 0.4, zoneR: 46, amount: 1, perLevel: { zoneR: 6 } },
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
      xp: 2,
      color: '#1d4ed8',        // party-blue bomber jacket
      charge: { speedMul: 1.9, dur: 0.6, cd: 3.2, dmg: 10 }, // fast brawler that charges
      stage: [1.0, 0.7, 0.5]   // per-stage weight in the wave mix (the density dial)
    },
    torchbearer: {
      name: 'Torchbearer', type: 'melee', hp: 24, speed: 56, damage: 6, size: 15, xp: 4,
      color: '#1e3a8a', stage: [0.35, 0.55, 0.7], formation: true, formationCount: 3
    },
    troll: {
      name: 'Troll', type: 'melee', hp: 10, speed: 175, damage: 3, size: 9, xp: 1,
      color: '#2563eb', stage: [0.2, 0.3, 0.25], swarm: true, swarmCount: 6
    },
    // suit / propagandist / kettle activate in Round 3 (kept declared; stage
    // weights gate which districts they join the mix in).
    suit:          { name: 'Suit',          type: 'melee',   hp: 90,  speed: 48,  damage: 0,  size: 18, xp: 3, color: '#1e40af', stage: [0, 0.5, 0.5], aura: { r: 90, speedBuff: 0.3 } },
    propagandist:  { name: 'Propagandist',  type: 'ranged',  hp: 30,  speed: 70,  damage: 8,  size: 14, xp: 2, color: '#3b82f6', stage: [0, 0.6, 0.7], fire: { cd: 2.4, projSpeed: 220, debuff: 0.35, dmg: 6 } },
    // Round 4 — NEUTRAL BYSTANDER: a non-hostile wanderer. Never attacks the
    // player; a kill is just a kill (no reward beyond the gem). It is the
    // population the Nipster hides among and can convert into enemies.
    bystander:    { name: 'Bystander',       type: 'bystander', hp: 14, speed: 52, damage: 0, size: 13, xp: 1, color: '#6b7280',
      wander: true,
      countPerStage: [3, 4, 5],  // how many idle bystanders occupy the arena per district
      respawnMs: 4000
    },
    // Round 4 — THE NIPSTER: spawns DISGUISED among the bystanders. It is
    // visually indistinguishable from a bystander until it REVEALS (after a
    // hidden delay). Once revealed it is fast, attacks the player, and — if
    // left alone (not engaged) — CONVERTS nearby idle bystanders into enemies.
    nipster:       { name: 'Nipster',       type: 'bystander', hp: 40, speed: 120, damage: 7, size: 13, xp: 2, color: '#6b7280',
      disguised: true,
      stage: [0, 1.0, 1.4],       // the Nipster's own spawn gate (districts 2-3)
      spawnCd: 22,                // seconds between disguised infiltrators being dropped in
      reveal: { delay: 6, speed: 2.2 },  // seconds hidden before it reveals; revealed speed multiplier
      convert: { idleAfter: 5, radius: 90, cd: 3.0 }  // convert idle bystanders if un-engaged this long, within this radius, on this cd
    },
    // Round 4 — ENFORCER: the HOSTILE form a converted bystander becomes.
    // It has stage [0,0,0] so it is NOT picked by the wave spawner — it is
    // created only when the Nipster converts a bystander.
    enforcer:      { name: 'Enforcer',       type: 'melee',   hp: 30, speed: 110, damage: 6, size: 13, xp: 3, color: '#7c2d12', stage: [0, 0, 0] },
    kettle:        { name: 'Kettle',        type: 'blockade', hp: 200, speed: 26, damage: 2, size: 30, xp: 6, color: '#334155', stage: [0, 0.4, 0.5], blockade: true, blocks: 2 }
  };
  // which enemies may spawn as a *hostile wave*, in unlock order (stage-gated by
  // `stage` weights). Round 2: torchbearer + troll. Round 3: suit + propagandist
  // + kettle. The NIPSTER and ENFORCER are NOT in this pool: the Nipster is a
  // disguised BYSTANDER (it lives in the bystander population until it reveals),
  // and the Enforcer is only ever created by conversion. The plain BYSTANDER is
  // also not a wave enemy — it is the ambient neutral population the engine
  // maintains on its own (countPerStage).
  const ENEMY_ACTIVE = ['skinhead', 'torchbearer', 'troll', 'suit', 'propagandist', 'kettle'];
  const ENEMY_ORDER = ['skinhead', 'torchbearer', 'suit', 'troll', 'propagandist', 'kettle'];
  // The ambient neutral population (NOT in ENEMY_ACTIVE): how many idle
  // bystanders occupy the arena per district. The Nipster hides among these.
  const BYSTANDER_PER_STAGE = [3, 4, 5];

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
    speed: 178,           // px/s (a touch fast to make kiting effective)
    hp: 210,
    invulnTime: 1.45      // post-hit i-frames, s
  };

  /* XP: cumulative points to reach level N (level 1 => 0). Level 2 needs 5,
   * then each level scales by 1.3. Enemy `xp` values (below) feed this. */
  const XP_BASE = 5;
  const XP_GROWTH = 1.3;

  /* Stages (districts). Each stage lasts `duration` seconds; clearing them
   * in order ends the run as "victory". `stage` is exposed in __state (1-based). */
  const STAGES = [
    { id: 1, name: 'Neukölln',       duration: 60 },
    { id: 2, name: 'Friedrichshain', duration: 75 },
    { id: 3, name: 'Schöneberg',     duration: 90 }
  ];

  /* ----------------------------------------------------------------------
   * SOUNDTRACK — procedural PUNK ROCK (spec, round 2).
   *   WebAudio only: oscillator bass, noise drums, distortion via a
   *   WaveShaperNode, 170-200 bpm. No audio files. Plays on the title and in
   *   the run; reacts to level-up / death; mutable with M + a touch button.
   * ---------------------------------------------------------------------- */
  const SOUNDTRACK = {
    bpm: 184,                 // within the 170-200 punk window
    barsPerLoop: 4,
    gain: 0.28,
    distortion: 40,           // WaveShaper drive
    // 8-step 8th-note grid per beat pair (two beats = 8 slots):
    kick:      [1,0,0,0,1,0,0,0],  // backbeat on 1 & 3
    snare:     [0,0,0,0,1,0,0,0],  // backbeat on 2 & 4
    hat:       [1,0,1,0,1,0,1,1],  // driving 8ths, ghost on last
    // bass riff (semitone offsets from a root) on the 8 slots, 0 = rest
    bassRoot:  31,             // ~A1/A2 region
    bassRiff:  [0, 0, 7, 0, 12, 0, 7, 0],
    // reactive one-shots
    levelUp:  { notes: [72, 76, 79, 84], step: 0.06 },  // ascending 4-note fanfare
    death:    { notes: [52, 47, 43], step: 0.18 },      // downward drop
    boss:     { notes: [36, 37, 36, 37], step: 0.12 }   // low alarm (later rounds)
  };

  /* ---------------------------------------------------------------------- *
   * SPAWNING
   * The whole difficulty curve rides on the skinhead count per second
   * (spec §3: "the wave-density dial the whole difficulty curve is tuned on").
   * ---------------------------------------------------------------------- */
  const SPAWN = {
    // per-second spawn rate, indexed by stage; grows within a stage too.
    // (this is the whole difficulty dial — formations & swarms multiply it,
    //  so the base stays low enough that a kiting policy can keep up)
    basePerSec: [0.5, 0.8, 1.2],
    intraStageRamp: 0.02,       // extra per-sec per 10s of stage time
    maxAlive: 60,               // hard cap of concurrent hostiles
    spawnRadius: 0.62           // spawn ring radius as a fraction of half-screen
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
    ENEMIES, ENEMY_ORDER, ENEMY_ACTIVE, BOSSES,
    BYSTANDER_PER_STAGE,
    PASSIVES, PASSIVE_ORDER,
    EVOLUTIONS, EVOLUTION_ORDER,
    PLAYER, XP_BASE, XP_GROWTH,
    STAGES, SPAWN, AUTOPLAY, UPGRADE_TYPES,
    SOUNDTRACK
  };
})();
