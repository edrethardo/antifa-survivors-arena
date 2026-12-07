// ============================================================
// ANTIFA SURVIVORS -- game data
// Plain data only. The engine in game.js reads these arrays;
// no code lives here. Later rounds add entries, not special cases.
// ============================================================
window.CFG = {
  version: "0.9.0",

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
    // ---- evolves (round 5): never offered on level-up (they carry an
    // evolveFrom marker); born from an opened chest + maxed base weapon +
    // the held passive. The engine replaces the base weapon with them.
    {
      id: "sweep",
      name: "Sweep",
      kind: "melee-arc",
      evolveFrom: "bat",
      requirePassive: "toecaps",
      requiredLevel: 8,
      startLevel: 0, maxLevel: 8,
      cooldown: 1.0, damage: 10, dmgPerLevel: 3, cdPerLevel: 0.03,
      arcDeg: 150,            // a wide sweep vs the bat's narrow arc
      arcPerLevel: 2,
      range: 102, rangePerLevel: 3,
      knockback: 380, swingTime: 0.2,
      stun: 1.0,              // struck enemies reeled this long
      stunFactor: 0.35,
      desc: "A sweeping strike: wide arc, hard knocks, everything it touches reeling.",
    },
    {
      id: "firewall",
      name: "Firewall",
      kind: "line",
      evolveFrom: "molotov",
      requirePassive: "spray",
      requiredLevel: 8,
      startLevel: 0, maxLevel: 8,
      cooldown: 2.6, damage: 5, dmgPerLevel: 2, cdPerLevel: 0.1,
      lineStep: 72,            // spacing of the burning pools the flask leaves
      poolRadius: 40, poolRadiusPerLevel: 4,
      poolTick: 0.5, poolDamage: 4, poolDamagePerLevel: 1,
      poolDuration: 2.4, poolDurationPerLevel: 0.3,
      throwSpeed: 340, range: 420, knockback: 30,
      desc: "The flask bursts into a line of fire between you and the target.",
    },
    {
      id: "blocformation",
      name: "Bloc formation",
      kind: "orbit",
      evolveFrom: "banner",
      requirePassive: "affinity",
      requiredLevel: 8,
      startLevel: 0, maxLevel: 8,
      damage: 5, dmgPerLevel: 2,
      orbitRadius: 88, orbitRadiusPerLevel: 4,
      orbitSpeed: 2.6, orbitSpeedPerLevel: 0.12,
      orbitCountMax: 7,        // a whole formation sweeps the street
      orbitCountPerLevels: 2,
      bannerRadius: 16, bannerHitCd: 0.4, knockback: 300,
      desc: "The whole bloc marches in formation: many banners, one ring.",
    },
    {
      id: "soundcannon",
      name: "Sound cannon",
      kind: "aura",
      evolveFrom: "megaphone",
      requirePassive: "adrenaline",
      requiredLevel: 8,
      startLevel: 0, maxLevel: 8,
      cooldown: 0.8, cdPerLevel: 0.04,
      damage: 3, dmgPerLevel: 1.5,
      auraRadius: 172, auraRadiusPerLevel: 9,
      repelForce: 300, staggerTime: 1.6, staggerFactor: 0.32,
      desc: "A wall of sound that shakes the block: bigger pulses, heavier stagger.",
    },
    {
      id: "massmobilization",
      name: "Mass mobilisation",
      kind: "summon",
      evolveFrom: "bloc",
      requirePassive: "mask",
      requiredLevel: 8,
      startLevel: 0, maxLevel: 8,
      cooldown: 4.5, cdPerLevel: 0.25,
      allyCount: 2, allyCountPerLevels: 4,
      allyHP: 55, allyDamage: 6, allySpeed: 100,
      allyRange: 130, allyAttackRadius: 170, allyAttackCooldown: 1.1,
      allyLifetime: 0,        // 0 = raised figures never tire
      desc: "The whole street answers the call: everyone you mobilise stands until the crowd does.",
    },
  ],

  // ---- passives (round 5): obtained from level-ups; each holds a list of
  // generic field effects the engine applies generically, so no special
  // cases live in game.js. Stacks are capped by maxStacks.
  passives: [
    {
      id: "toecaps",
      name: "Steel toecaps",
      desc: "+10% weapon damage per stack (armour of the swing)",
      effects: [{ field: "dmgMul", op: "mul", value: 1.10 }],
      maxStacks: 5,
    },
    {
      id: "shoes",
      name: "Running shoes",
      desc: "+10% move speed per stack (own the pavement)",
      effects: [{ field: "speedMul", op: "mul", value: 1.10 }],
      maxStacks: 5,
    },
    {
      id: "mask",
      name: "Black bloc mask",
      desc: "-10 damage taken per hit and enemies acquire you 15% slower per stack",
      effects: [
        { field: "armour", op: "add", value: 10 },
        { field: "acquireMul", op: "mul", value: 0.85 },
      ],
      maxStacks: 4,
    },
    {
      id: "affinity",
      name: "Affinity group",
      desc: "+1 projectile / strike amount per stack (the line thickens)",
      effects: [{ field: "projectileBonus", op: "add", value: 1 }],
      maxStacks: 3,
    },
    {
      id: "adrenaline",
      name: "Adrenaline",
      desc: "Weapons fire 10% faster per stack (no shake in the hands)",
      effects: [{ field: "cdMul", op: "mul", value: 0.90 }],
      maxStacks: 5,
    },
    {
      id: "spray",
      name: "Spray paint",
      desc: "+12% area size — auras, splatter, blast radii — per stack",
      effects: [{ field: "areaMul", op: "mul", value: 1.12 }],
      maxStacks: 5,
    },
  ],

  // ---- elite enemies drop chests (round 5) ----
  // Any enemy def with dropChest = true drops a supply crate when it dies
  // (a chance roll on kill); the crate must be walked over to be opened,
  // and opening it is what completes an evolution: maxed base weapon +
  // the held passive + the opened chest. Data only.
  chests: {
    radius: 26,               // pickup radius when the player walks over it
    ttl: 30,                 // seconds before the crate is lost to the street
    fallbackHeal: 12,        // what an opened crate gives when nothing evolves
  },

  // ---- elite chassis (round 5): enemies carrying elite=true drop supply
  // crates on death (see each enemy def's dropChest fields). The
  // evolution triggers themselves live with the weapons they produce.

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
      elite: true,            // tougher marchers drop supply crates (round 5)
      dropChest: true,
      dropChestChance: 1.0,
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
      color: "#2b4d8f",        // blue suit (party blue handler)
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
      elite: true,            // tanky handler: half the time drops a crate
      dropChest: true,
      dropChestChance: 0.5,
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

  // ---- game feel (round 7): screen shake, particles, damage numbers ----
  // Every value is data; the engine reads these to tune the presentation.
  fx: {
    shake: {
      enabled: true,          // master switch
      hit: 3,                 // px of shake when an enemy is struck
      kill: 3,                // px of shake when an enemy dies
      heavyHit: 7,            // px of shake on a heavy hit (explosions/crits)
      bossDeath: 14,          // px of shake when a boss falls
      playerHit: 9,           // px of shake when the player takes a hit
      levelUp: 5,             // px of shake on a level-up
      decay: 7.0,             // how fast the shake dies out (per second)
    },
    hitFlash: 0.09,           // seconds an enemy flashes white when struck
    damageNumbers: {
      enabled: true,          // pop damage numbers off struck enemies
      bossColor: "#ff8f4d",    // bigger numbers on bosses
      bossScale: 1.5,
      critChance: 0.10,        // chance a hit reads as a critical (brighter, bigger)
      critColor: "#ffe14d",
    },
    particles: {
      hit: 4,                 // sparks on a normal hit
      kill: 10,               // burst when an enemy dies
      bossDeath: 34,          // burst when a boss falls
      pickup: 8,              // burst when a gem is collected
      playerHit: 8,           // burst when the player takes a hit
      confetti: 26,           // victory burst when the last boss falls
    },
  },

  // ---- waves (data-driven burst groups; each owns its own timer) ----
  waves: {
    groups: [
      { id: "skinhead",   enemy: "skinhead",   start: 0,  baseInterval: 2.2, intervalFloor: 0.40, rampTime: 130, burstBase: 2, burstMax: 7,  edgeMargin: 80 },
      { id: "torchbearer",enemy: "torchbearer",start: 30, baseInterval: 5.2, intervalFloor: 2.2,  rampTime: 130, burstBase: 4, burstMax: 11, edgeMargin: 90 },
      { id: "troll",      enemy: "troll",      start: 45, baseInterval: 8,   intervalFloor: 2.8,  rampTime: 150, burstBase: 8, burstMax: 22, edgeMargin: 60 },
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
  // Every district is one stageSeconds slice of the run. Difficulty scales via
  // hpMul/dmgMul/speedMul applied to every enemy spawned inside it. The last
  // district ends the run when its boss dies ('victory').
  stageSeconds: 90,            // seconds per district
  maxStage: 6,                 // number of districts; boss at the end of each
  stages: [
    { name: "Kreuzberg Streets",    hpMul: 1.00, dmgMul: 1.00, speedMul: 1.00, boss: "redner" },
    { name: "The Ring",             hpMul: 1.25, dmgMul: 1.15, speedMul: 1.06, boss: "funktionaerin" },
    { name: "Unter den Linden",     hpMul: 1.55, dmgMul: 1.30, speedMul: 1.12, boss: "redner" },
    { name: "Tiergarten Gates",     hpMul: 1.90, dmgMul: 1.45, speedMul: 1.18, boss: "funktionaerin" },
    { name: "The Chancellery Plaza", hpMul: 2.30, dmgMul: 1.60, speedMul: 1.24, boss: "redner" },
    { name: "Reichstag Steps",      hpMul: 2.75, dmgMul: 1.80, speedMul: 1.30, boss: "funktionaerin" },
  ],

  // ---- bosses (round 6): one at the end of each district ----
  // Data-driven fight definitions. Each boss alternates phases; the engine
  // drives every behavior by these numbers. While a boss lives, the
  // district clock freezes (the street waits for the fight to finish).
  bossSpawn: { start: 50, interval: 22, maxActive: 1 },  // appears mid-last-screen
  bosses: {
    redner: {
      id: "redner",
      name: "Der Redner",
      title: "the Demagogue",
      kind: "speaker",          // spawns waves (through the amp) while speaking
      radius: 34,
      speed: 70,
      hp: 900, hpPerStage: 260,
      damage: 0,                // does not strike directly; his voice does
      xp: 40,
      color: "#2b4d8f",         // party blue jacket
      skin: "#d9a066",
      boots: "#0d0f14",
      knockbackResist: 0.5,
      // amplification rig: standalone subsystem with its own HP. While it
      // stands, the speaker keeps calling waves. Break it and the calls stop.
      amp: {
        radius: 26,
        hp: 420, hpPerStage: 120,
        color: "#7a1f2b",       // steel-and-red speaker stack
        waveEvery: 3.0,          // seconds between waves while the amp lives
        waveMix: [ { enemy: "skinhead", n: 3 }, { enemy: "troll", n: 2 } ],  // what the voice calls in
      },
      // while the amp stands the boss also shakes off area damage (hard shell)
      shellFactor: 0.25,        // only 25% of non-amp damage gets through
      phases: { sayEvery: 2.8, repositionEvery: 6.0 },
    },
    funktionaerin: {
      id: "funktionaerin",
      name: "Die Funktionaerin",
      title: "the Organizer",
      kind: "coordinator",      // buffs and repositions the wave instead of spawning it
      radius: 30,
      speed: 85,
      hp: 700, hpPerStage: 200,
      damage: 0,
      xp: 40,
      color: "#3b57a0",         // party-blue suit
      skin: "#d9a066",
      boots: "#000",
      knockbackResist: 0.5,
      shellFactor: 0.35,
      // coordination: she sharpens everything near her (stronger than a suit)
      buffRadius: 260,
      buffSpeedMult: 1.35,
      buffDamageMult: 1.4,
      // and she pulls the mob into tighter formations around the player
      repositionEvery: 5.0,
      repositionRadius: 180,    // enemies inside regroup toward her ring
      // her escort: a handler pair arrives with her every other visit
      escort: { enemy: "suit", count: 2 },
      phases: { regroupEvery: 5.0, rallyRange: 320 },
    },
  },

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
    kiteRadius: 300,           // distance inside which enemies are feared
    wantDistance: 80,          // keep this far from the nearest enemy
    fleeWeight: 1.35,          // push away from the nearest cluster (stronger: kite, don't tank)
    seekWeight: 0.22,          // mild attraction keeps enemies in weapon range
    dangerWeight: 2.4,         // extra push when very close to an enemy
    clusterWeight: 1.2,        // extra fear per enemy inside the cluster radius (kite away from groups)
    clusterRadius: 130,        // enemies this close to the player count as one cluster
    rangedPriority: true,      // prefer to put ranged enemies first (silos out of the air)
    rangedBonusQty: 1.5,        // extra flee push against ranged enemies
    healerBonus: 1.35,          // buff units (_S suits / Organizer) are extra dangerous: heavy flee push
    wallMargin: 240,           // soft wall margin so kiting doesn't pin the player
    wallPush: 3.4,             // wall-avoidance push strength
    attackCooldown: 0.0,       // autoplay just steers; weapons fire on their own timers
    stuckTime: 0.6,            // seconds under a safe threshold before a re-route
    stuckNudge: 30,            // random jitter magnitude when stuck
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

  // ---- audio reactions (round 7): the soundtrack reacts to game state ----
  // sfx: WebAudio-only procedural cues (no samples), mixed over the music bus.
  sfx: {
    masterGain: 0.9,           // SFX bus relative to master
    hit:      { freq: 150, type: "square", dur: 0.06, peak: 0.10, slideTo: 90 },
    kill:     { freq: 300, type: "square", dur: 0.11, peak: 0.09, slideTo: 80 },
    hurt:     { freq: 110, type: "sawtooth", dur: 0.24, peak: 0.16, slideTo: 45 },
    levelUp:  { notes: [523, 659, 880], gain: 0.13, step: 0.085 },
    chest:    { notes: [392, 523, 784], gain: 0.12, step: 0.07 },
    bossSpawn: { freq: 70, type: "sawtooth", dur: 0.9, peak: 0.20, slideTo: 32 },
    bossDeath: { notes: [196, 262, 330, 392], gain: 0.16, step: 0.10 },
    death:    { freq: 220, type: "sawtooth", dur: 0.5, peak: 0.20, slideTo: 55 },
  },
  // music-react: state-driven filter / intensity shaping
  musicReact: {
    boss:      { lowpassHz: 3400, detune: 0.9, kickGain: 1.15 },   // heavier during a boss fight
    levelUp:   { lowpassHz: 5400, gain: 1.12 },                    // brighter sting on a level-up
    death:     { lowpassHz: 900, gain: 0.4 },                      // the music drops when you fall
    baseLowpassHz: 2200,
    enemyPerHz: 18,              // brightness per live enemy (density)
    maxLowpassHz: 5200,
    bossFight: true,             // react lower/heavier while a boss stands
  },
};