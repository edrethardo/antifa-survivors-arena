// ============================================================
// ANTIFA SURVIVORS -- game data
// Plain data only. The engine in game.js reads these arrays;
// no code lives here. Later rounds add entries, not special cases.
// ============================================================
window.CFG = {
  version: "0.6.0",

  // ---- fixed timestep ----
  fixedDt: 1 / 60,
  maxStepsPerFrame: 5,
  wallDtCap: 0.25,          // clamp per-pump delta (spiral-of-death guard)

  // ---- world ----
  world: { w: 2400, h: 2400 },

  // ---- player base stats ----
  player: {
    radius: 16,
    speed: 220,          // px/sec base move speed
    maxHp: 100,
    invulnTime: 0.7,     // i-frames after taking a hit
    pickupRadius: 46,     // proximity at which dropped XP gems fly to the player
  },

  // ---- weapons ----
  // All weapons auto-fire on cooldown; the engine dispatches by kind.
  // Families: melee-arc (bat), projectile/wand (brick), thrown-arc/pool
  // (molotov), boomerang (chain). Levels 1..maxLevel; per-level deltas
  // below scale damage / cooldown / reach. `projectiles` grows by
  // floor(level/4) for projectile weapons (data-driven, documented here).
  weapons: [
    {
      id: "bat",
      name: "Baseball bat",
      kind: "melee-arc",       // VS family: whip -> melee arc in facing direction
      startLevel: 1,           // the starting weapon
      maxLevel: 8,
      cooldown: 0.85,          // seconds between swings
      damage: 12,
      dmgPerLevel: 3,
      cdPerLevel: 0.03,        // cooldown shortened per level
      arcDeg: 70,              // full angular width of the swing cone
      arcPerLevel: 4,          // extra arc degrees per level
      range: 88,               // reach of the arc from player center
      rangePerLevel: 3,        // extra reach per level
      knockback: 330,          // impulse applied to hit enemies (px/sec)
      swingTime: 0.18,         // visual swing duration
      desc: "Auto-swings a melee arc in the facing direction with knockback.",
    },
    {
      id: "brick",
      name: "Brick",
      kind: "projectile",      // VS family: magic wand -> auto-targets nearest
      maxLevel: 8,
      cooldown: 1.15,
      damage: 9,
      dmgPerLevel: 2,
      cdPerLevel: 0.04,
      projectiles: 1,          // per throw; +1 every 4 levels (see header)
      projectileSpeed: 470,
      projectileLife: 0.9,     // seconds before the brick crumbles
      range: 640,              // targeting radius from the player
      pierce: 0,               // hits the target and stops
      spreadDeg: 12,           // fanned spread when multiple bricks fly
      knockback: 90,
      projRadius: 7,
      desc: "Hurls a heavy brick at the nearest enemy. Reliable single-target damage.",
    },
    {
      id: "molotov",
      name: "Molotov cocktail",
      kind: "thrown-arc",      // VS family: santa water / fire wand -> lobs a flask
      maxLevel: 8,
      cooldown: 2.8,
      damage: 6,               // impact damage on the enemy struck
      dmgPerLevel: 2,
      cdPerLevel: 0.12,
      poolRadius: 46,          // radius of the burning pool it shatters into
      poolRadiusPerLevel: 5,
      poolTick: 0.5,           // seconds between pool damage ticks
      poolDamage: 3,           // damage per tick per enemy inside the pool
      poolDamagePerLevel: 1,
      poolDuration: 4.0,       // seconds the pool burns
      poolDurationPerLevel: 0.4,
      throwSpeed: 300,         // px/sec of the flight
      range: 360,              // targeting radius
      knockback: 40,
      desc: "Lobs a flask that shatters into a burning pool. Damage over time.",
    },
    {
      id: "chain",
      name: "Chain",
      kind: "boomerang",       // VS family: cross -> thrown out and returns
      maxLevel: 8,
      cooldown: 2.4,
      damage: 14,
      dmgPerLevel: 4,
      cdPerLevel: 0.08,
      chainSpeed: 380,
      chainTargetRange: 520,  // how far a living enemy it can be thrown at
      chainDistance: 300,      // travel distance before it turns back
      chainDistancePerLevel: 12,
      chainPierce: 8,          // enemies pierced per leg of the throw
      chainHitCooldown: 0.35,  // per enemy re-hit interval while passing through
      knockback: 200,
      chainRadius: 12,         // collision radius of the chain head
      projRadius: 8,
      desc: "Hurls a whirling chain out and back, piercing everything on both legs.",
    },
    {
      id: "banner",
      name: "Battle banner",
      kind: "orbit",           // a banner orbits the player, sweeping the mob
      maxLevel: 8,
      damage: 10,
      dmgPerLevel: 4,
      orbitRadius: 78,         // orbit distance from the player
      orbitRadiusPerLevel: 5,
      orbitSpeed: 2.4,         // rad/sec around the player
      orbitSpeedPerLevel: 0.12,
      orbitCountMax: 3,        // banners in orbit at once...
      orbitCountPerLevels: 3,  // ...+1 per this many levels
      bannerRadius: 14,        // collision radius of the banner head
      bannerHitCd: 0.45,       // per-enemy re-hit interval
      knockback: 280,
      desc: "A banner circles the player; anything it sweeps gets knocked back.",
    },
    {
      id: "megaphone",
      name: "Megaphone",
      kind: "aura",            // constant damaging ring around the player
      maxLevel: 8,
      cooldown: 0.9,           // seconds between aura pulses
      cdPerLevel: 0.05,
      damage: 2,               // damage per pulse to everything inside
      dmgPerLevel: 1,
      auraRadius: 95,          // pulse radius from the player
      auraRadiusPerLevel: 7,
      repelForce: 240,         // impulse pushing enemies out of the ring
      staggerTime: 0.9,        // enemies stunned/slowed this long per pulse
      staggerFactor: 0.45,     // their speed multiplier while staggered
      desc: "A wall of noise: pulses damage, repels and staggers everything near.",
    },
    {
      id: "paint",
      name: "Paint bomb",
      kind: "paint",           // drops splatter zones that sap enemies
      maxLevel: 8,
      cooldown: 3.4,           // seconds between drops
      cdPerLevel: 0.14,
      damage: 3,               // splat damage on enemies in the blast
      dmgPerLevel: 1,
      splatRadius: 52,
      splatRadiusPerLevel: 5,
      splatDuration: 4.0,      // seconds the splatter lingers
      splatDurationPerLevel: 0.45,
      slowFactor: 0.55,        // speed multiplier for enemies inside paint
      slowTtl: 1.0,            // seconds the slow lingers after leaving
      blindTtl: 1.4,           // seconds the accuracy debuff lingers
      blindChance: 0.7,        // attack miss chance while blinded
      dropRange: 260,          // max distance from player to drop spot
      maxZones: 7,             // concurrent splatter zones
      desc: "Lobs paint bombs that burst into splatter: slowed, and their attacks go wide.",
    },
    {
      id: "smoke",
      name: "Smoke grenade",
      kind: "smoke",           // defensive cloud: enemies lose targeting
      maxLevel: 8,
      cooldown: 6.0,
      cdPerLevel: 0.25,
      radius: 84,              // smoke cloud radius
      radiusPerLevel: 8,
      duration: 5.0,           // seconds the cloud hangs
      durationPerLevel: 0.5,
      blindTtl: 2.2,           // seconds the cloud blinds enemies
      dropRange: 240,
      maxZones: 4,
      desc: "Drops a smoke screen: enemies inside lose the player and cannot attack.",
    },
    {
      id: "bloc",
      name: "Solidarity bloc",
      kind: "summon",         // summons allied figures that fight on their own
      maxLevel: 8,
      cooldown: 5.0,
      cdPerLevel: 0.3,
      allyCount: 1,           // allies summoned per level (plus every 3 levels)
      allyCountPerLevels: 3,
      allyHP: 45,             // ally durability
      allyDamage: 7,          // ally strike damage
      allySpeed: 95,
      allyRange: 120,         // reach of an ally's strike
      allyAttackCooldown: 1.3,
      allyAttackRadius: 150,  // allies engage enemies inside this radius
      allyLifetime: 30,       // allies fade if not killed (seconds)
      desc: "Allies rally to the bloc and fight their own fights. The more who stand, the harder the blows.",
    },
    {
      id: "sound",
      name: "Sound system",
      kind: "buffAura",       // radius aura: cooldown reduction to player + allies inside
      maxLevel: 8,
      cooldown: 2.0,          // pulse interval (the buff itself is constant)
      cdPerLevel: 0,
      radius: 130,
      radiusPerLevel: 10,
      cdReduction: 0.22,      // fraction shaved off weapon cooldowns in aura
      allyCdReduction: 0.30,  // extra cooldown relief for allied figures
      desc: "A wall of sound: everyone inside swings faster. Allies tangled in the noise hit harder and more often.",
    },
    {
      id: "flyer",
      name: "Flyer drop",
      kind: "convert",        // passive: low chance to convert a weak enemy into an ally
      maxLevel: 8,
      cooldown: 1.2,          // roll interval for a conversion attempt
      cdPerLevel: 0,
      chance: 0.10,           // conversion chance per second per eligible enemy
      chancePerLevel: 0.02,
      weakBelowHP: 25,        // enemies at/below this HP may be converted
      weakBelowHPPerLevel: 3,
      maxConverts: 4,         // concurrent converts from flyers
      desc: "Hand out the leaflets: a broken enemy may change sides and strike at the fascists.",
    },
    {
      id: "flare",
      name: "Flare",
      kind: "strike",         // strikes random enemies anywhere on screen, far away
      maxLevel: 8,
      cooldown: 2.8,
      cdPerLevel: 0.14,
      strikes: 1,             // flares per volley (one more every 2 levels)
      strikesPerLevels: 2,
      damage: 22,
      dmgPerLevel: 4,
      radius: 70,             // blast radius per flare
      desc: "A signal flare lights a distant enemy. The blast lands anywhere on the street.",
    },
  ],

  // ---- passives (array exists from round 1; populated in later rounds) ----
  passives: [],

  // ---- enemies ----
  enemies: [
    {
      id: "skinhead",
      name: "Skinhead goon",
      radius: 16,
      speed: 95,               // px/sec chase speed (base; charges below)
      chargeTrigger: 320,      // inside this distance the goon rears back...
      chargeMult: 2.4,         // ...and lunges at this speed multiple
      chargeTime: 0.55,        // lunge duration
      chargeCool: 2.6,         // time between lunges
      hp: 24,
      damage: 8,               // contact damage per hit
      attackCooldown: 0.9,
      xp: 1,
      color: "#2b4d8f",        // faction blue jacket
      skin: "#d9a066",
      boots: "#111",
      knockbackResist: 0,
    },
    {
      id: "torchbearer",
      name: "Torchbearer",
      kind: "marcher",         // slow melee, marches toward the player in formation
      radius: 20,
      speed: 72,               // slow banker; no charge, steady march
      formationSpacing: 52,    // px between marchers in the line
      hp: 70,
      damage: 12,
      attackCooldown: 1.4,
      xp: 3,
      color: "#3a3f4a",
      skin: "#d9a066",
      boots: "#111",
      torch: true,             // carries a lit torch (drawn with a flame)
      knockbackResist: 0.25,
    },
    {
      id: "troll",
      name: "Troll",
      kind: "swarmer",         // tiny, fast, arrives in swarms
      radius: 10,
      speed: 150,
      hp: 8,
      damage: 4,
      attackCooldown: 0.7,
      xp: 1,
      swarmAngleWidth: 50,     // degrees of the arc a swarm packs into
      color: "#6b4f2f",
      skin: "#8fae5f",
      boots: "#222",
      knockbackResist: 0,
    },
    {
      id: "suit",
      name: "Suit",
      kind: "buffer",          // tanky handler: buffs nearby enemies, never attacks
      radius: 22,
      speed: 48,              // slow walker, shadows the player
      hp: 170,
      damage: 0,              // no attack of its own
      attackCooldown: 99,
      buffRadius: 150,        // enemies inside this radius get empowered
      buffSpeedMult: 1.22,
      buffDamageMult: 1.25,
      xp: 6,
      color: "#14161c",        // dark suit
      skin: "#d9a066",
      boots: "#000",
      knockbackResist: 0.55,   // heavy figure, hard to shove
    },
    {
      id: "propagandist",
      name: "Propagandist",
      kind: "ranged",         // keeps distance and lobs debuff projectiles
      radius: 15,
      speed: 70,
      hp: 40,
      damage: 10,              // impact damage of the silo projectile
      attackCooldown: 2.2,
      attackRange: 340,        // starts firing inside this distance
      projSpeed: 250,
      slowFactor: 0.6,         // enemy-projectile debuff: player speed multiplier
      slowDuration: 2.5,
      cdPenalty: 0.3,          // fraction added to weapon cooldowns while debuffed
      debuffDuration: 3.0,
      xp: 4,
      color: "#7a1f2b",
      skin: "#d9a066",
      boots: "#111",
      knockbackResist: 0.15,
    },
    {
      id: "kettle",
      name: "Kettle",
      kind: "blocker",        // immobile blockade: constrains player movement
      radius: 24,
      speed: 0,               // never moves; a barricade the mob hides behind
      hp: 120,
      damage: 0,
      attackCooldown: 99,
      blockRadius: 78,        // players inside are slowed by this much
      slowFactor: 0.55,       // movement multiplier while inside the blockade
      xp: 5,
      color: "#8f8f8f",       // steel grey with red armband
      skin: "#d9a066",
      boots: "#551111",
      knockbackResist: 0.35,
      stationary: true,
    },
    {
      id: "militia",
      name: "Militia",
      kind: "swarmer",         // a turned bystander: hostile, fast, cheap
      radius: 11,
      speed: 85,
      hp: 18,
      damage: 6,
      attackCooldown: 0.8,
      xp: 1,
      spawnXp: 1,               // counts as a kill when it dies
      color: "#5f6f5f",
      skin: "#c8a37c",
      boots: "#222",
      knockbackResist: 0,
    },
    {
      id: "nipster",
      name: "Nipster",
      kind: "disguised",      // wears disguise among the crowd; strikes fast when revealed
      radius: 14,
      speed: 60,              // slow while disguised
      revealedSpeed: 210,      // fast once the mask comes off
      disguiseTime: 4.0,       // seconds of camouflage (resets if player stays far)
      revealRadius: 130,       // inside this distance to the player the mask slips
      convertCooldown: 2.2,    // time between conversions of idle bystanders
      convertRadius: 110,      // bystanders inside are turned while it hides
      hp: 36,
      damage: 14,              // damage once revealed (bigger than a goon's)
      attackCooldown: 0.8,
      chargeTrigger: 260,      // on reveal it lunges like a skinhead
      chargeMult: 2.0,
      chargeTime: 0.7,
      chargeCool: 2.2,
      xp: 4,
      color: "#8f6b3f",        // plain brown coat — indistinguishable at a glance
      skin: "#d9a066",
      boots: "#222",
      knockbackResist: 0.1,
      disguisedAttackDisabled: true,  // attacks are off while the disguise holds
    },
  ],

  // ---- neutral bystanders: wander the arena; do not attack, can be converted ----
  bystanders: {
    initial: 14,              // count seeded at run start
    keepAlive: 8,             // minimum population kept by respawning
    respawnInterval: 6.0,     // seconds between respawn attempts
    respawnRadius: 900,        // far enough from the player to feel like new arrivals
    speed: 34,                // slow mill-about pace
    radius: 12,
    hp: 12,                  // bystanders are fragile if the mob pushes through them
    fleeRadius: 190,          // scatter when danger (or a Nipster) gets close
    fleeSpeed: 85,
    wanderInterval: 2.5,      // re-pick a wander target this often
    bruiseChance: 0.35,       // when collateral damage hits one, this much gets through
    color: "#8a8577",
    skin: "#c8a37c",
  },

  // ---- allied figures (from Solidarity bloc; also converts) ----
  allies: {
    maxAlive: 8,
    crowdRadius: 420,         // allies patrol around the player within this ring
    attackCdReductionPerSound: 0.30,  // sound-system buff while in the aura
    strikeRadius: 64,         // how close an ally presses an enemy
    knockback: 140,
    xpOnDeath: 2,
    color: "#3f6f4f",         // green jacket with a red armband
    skin: "#d9a066",
  },

  // ---- waves (data-driven burst groups; each owns its own timer) ----
  waves: {
    groups: [
      { id: "skinhead",   enemy: "skinhead",   start: 0,  baseInterval: 2.2, intervalFloor: 0.55, rampTime: 180, burstBase: 2, burstMax: 6,  edgeMargin: 80 },
      { id: "torchbearer",enemy: "torchbearer",start: 30, baseInterval: 5.5, intervalFloor: 2.6,  rampTime: 150, burstBase: 4, burstMax: 10, edgeMargin: 90 },
      { id: "troll",      enemy: "troll",      start: 45, baseInterval: 9,   intervalFloor: 3.5,  rampTime: 200, burstBase: 8, burstMax: 20, edgeMargin: 60 },
      { id: "suit",       enemy: "suit",       start: 70, baseInterval: 13,  intervalFloor: 7,    rampTime: 200, burstBase: 1, burstMax: 3,  edgeMargin: 95 },
      { id: "propagandist", enemy: "propagandist", start: 90, baseInterval: 11, intervalFloor: 5.5, rampTime: 180, burstBase: 1, burstMax: 4, edgeMargin: 85 },
      { id: "kettle",     enemy: "kettle",     start: 110, baseInterval: 12, intervalFloor: 6,    rampTime: 190, burstBase: 1, burstMax: 2,  edgeMargin: 100 },
    ],
    maxAlive: 240,             // hard cap on simultaneous enemies (perf)
  },

  // ---- xp / leveling ----
  xp: { base: 6, growth: 4 },   // xp needed for level n = base + growth*(n-1)
  maxLevel: 8,                // weapons level 1..8; per-level deltas above

  // ---- stages (districts) and victory ----
  stageSeconds: 90,            // 1 district per 90s of survival
  maxStage: 6,                 // surviving past this wins the run

  // ---- upgrade pool (generic stat effects; later rounds add passives etc.) ----
  // Each upgrade has an effects list the engine applies generically.
  upgrades: [
    { id: "dmg",   name: "Sharpened steel", desc: "+15% weapon damage",      weight: 10, effects: [{ field: "dmgMul",  op: "mul", value: 1.15 }] },
    { id: "cd",    name: "Rapid swings",    desc: "-12% weapon cooldown",    weight: 10, effects: [{ field: "cdMul",    op: "mul", value: 0.88 }] },
    { id: "spd",   name: "Fresh soles",     desc: "+8% move speed",          weight: 8,  effects: [{ field: "speedMul", op: "mul", value: 1.08 }] },
    { id: "area",  name: "Wide arc",        desc: "+12% weapon range & arc", weight: 7,  effects: [{ field: "areaMul",  op: "mul", value: 1.12 }] },
    { id: "armor", name: "Thick jacket",    desc: "+15 max HP, heal 15",     weight: 7,  effects: [{ field: "maxHp",   op: "add",  value: 15 }, { field: "hp", op: "heal", value: 15 }] },
    { id: "heal",  name: "Field dressing",  desc: "Heal 40 HP now",          weight: 5,  effects: [{ field: "hp",      op: "heal", value: 40 }] },
  ],

  // ---- autoplay policy (scripted, data-driven; grows in later rounds) ----
  autoplay: {
    activationDelay: 1.0,      // seconds after title before starting a run
    decisionInterval: 0.3,     // recompute move target this often
    kiteRadius: 260,           // distance inside which enemies are feared
    wantDistance: 70,          // keep this far from the nearest enemy
    fleeWeight: 1.0,           // push away from the nearest cluster
    seekWeight: 0.25,          // mild attraction keeps enemies in weapon range
    dangerWeight: 2.0,         // extra push when very close to an enemy
    restartDelay: 2.5,         // auto-restart a finished run (keeps it measurable)
    upgradeWeightTable: { dmg: 10, cd: 10, spd: 8, area: 7, armor: 7, heal: 5 },
    // weapon pick weights (ids are "new_<id>" / "lvl_<id>" overlay choices)
    weaponWeights: { new_brick: 14, new_molotov: 12, new_chain: 12, new_banner: 10, new_megaphone: 10, new_paint: 8, new_smoke: 8,
                     lvl_bat: 13, lvl_brick: 13, lvl_molotov: 12, lvl_chain: 12, lvl_banner: 12, lvl_megaphone: 12, lvl_paint: 10, lvl_smoke: 10 },
  },

  // ---- audio ----
  // Punk soundtrack: oscillator bass, noise drums, WaveShaperNode distortion.
  // Chord engine: A1 pedal with two alternating voicings; 4-bar shuffle.
  sound: {
    masterGain: 0.22,
    bpm: 184,
    distortion: { amount: 0.85, lowpassHz: 4600, highpassHz: 75 },
    bass: { gain: 0.55, pattern: [55, 55, 65.41, 49, 55, 73.42, 65.41, 49] },  // per-bar root
    chords: [
      { size: 1,                rootHz: 220.0, voicing: [220.0, 261.63, 329.63] },  // Am
      { size: 1,                rootHz: 220.0, voicing: [220.0, 293.66, 349.23] },  // Am7-ish
      { size: 2,                rootHz: 261.63, voicing: [261.63, 329.63, 392.0] },  // C
      { size: 2,                rootHz: 196.0,  voicing: [196.0, 246.94, 293.66] },  // G
    ],
    drums: { kickSteps: [0, 4, 8, 12], snareSteps: [4, 12], hatEvery: 2 },
  },
};