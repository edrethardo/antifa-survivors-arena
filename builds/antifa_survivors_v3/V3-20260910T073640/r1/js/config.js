/* ============================================================================
 * config.js — data-driven game declarations
 * Weapons, enemies, passives and upgrades are plain data that drives generic
 * systems. Rounds extend these arrays; code never special-cases individual
 * weapons or enemy types beyond their declared `family` mechanic.
 * ==========================================================================*/

const CONFIG = {
  // ---- world / difficulty -------------------------------------------------
  world: {
    // world is one screen: the camera is fixed, the play field is the canvas.
    // Density dial: every wave adds a percentage more enemies and they get a
    // bit tougher. All difficulty scales through here.
    waveBaseCount: 6,
    waveGrowth: 1.35,       // multiplier per wave for spawn count
    waveInterval: 14,       // seconds between waves
    hpGrowth: 1.12,         // enemy hp multiplier growth per wave
    speedGrowth: 1.05,
  },

  // ---- player --------------------------------------------------------------
  player: {
    radius: 13,
    speed: 165,           // px/s at 60fps scaling
    maxHp: 100,
    armor: 0,
    damageMul: 1,
    cooldownMul: 1,
    areaMul: 1,
    amountMul: 1,
    invulnAfterHit: 0.9,  // seconds of i-frames after being hit
    touchRadius: 26,
  },

  // ---- weapons: 12 total (round 1 activates only 'baseball_bat') -----------
  // Each weapon is data; the engine branches only on `family`, and every
  // family has ONE generic implementation. New weapons = new data row.
  weapons: {
    baseball_bat: {
      name: "Baseball bat",
      family: "whip",            // melee arc in facing direction
      unlockLevel: 1,           // 1 = starting weapon
      cooldown: 0.45,
      damage: 18,
      arc: 1.15,                // radians of arc width
      range: 55,
      knockback: 95,
      amount: 1,
    },
    brick: {
      name: "Brick",
      family: "wand",            // auto-target nearest, thrown projectile
      unlockLevel: 2,
      cooldown: 1.1,
      damage: 14,
      speed: 430,
      life: 1.4,
      amount: 1,
    },
    molotov: {
      name: "Molotov cocktail",
      family: "fire",            // arc throw -> burning pool over time
      unlockLevel: 3,
      cooldown: 2.6,
      damage: 10,
      burnDps: 9,
      burnTime: 3.2,
      poolRadius: 46,
      amount: 1,
    },
    chain: {
      name: "Chain",
      family: "boomerang",       // thrown out, returns, pierces both legs
      unlockLevel: 3,
      cooldown: 2.2,
      damage: 12,
      speed: 380,
      outTime: 0.7,
      amount: 1,
    },
    banner: {
      name: "Banner",
      family: "orbit",           // orbits player, sweeps + knockback
      unlockLevel: 2,
      cooldown: 0,               // persistent, no cooldown
      damage: 9,
      orbitRadius: 62,
      orbitSpeed: 2.6,
      amount: 1,
      size: 16,
    },
    megaphone: {
      name: "Megaphone",
      family: "aura",            // constant damaging aura, repels + staggers
      unlockLevel: 4,
      cooldown: 0.5,
      damage: 7,
      radius: 85,
      stagger: 0.12,
      amount: 1,
    },
    paint_bomb: {
      name: "Paint bomb",
      family: "zone",            // splatter at random nearby positions
      unlockLevel: 3,
      cooldown: 2.4,
      damage: 8,
      zoneRadius: 40,
      zoneTime: 2.2,
      slow: 0.45,
      amount: 1,
    },
    smoke_grenade: {
      name: "Smoke grenade",
      family: "smoke",           // enemies inside lose targeting
      unlockLevel: 4,
      cooldown: 5.5,
      radius: 65,
      duration: 3.5,
      amount: 1,
      damage: 0,
    },
    flare: {
      name: "Flare",
      family: "lightning",       // strikes random enemies anywhere on screen
      unlockLevel: 4,
      cooldown: 1.7,
      damage: 22,
      amount: 1,
    },
    sound_system: {
      name: "Sound system",
      family: "cooldown_aura",   // aura: cooldown reduction for player/allies
      unlockLevel: 5,
      cooldown: 0,
      radius: 120,
      cdr: 0.12,
      amount: 1,
    },
    solidarity_bloc: {
      name: "Solidarity bloc",
      family: "familiar",        // summons allies that fight independently
      unlockLevel: 5,
      cooldown: 6.0,
      summon: {
        hp: 40,
        damage: 8,
        attackCd: 0.8,
        speed: 200,
        lifetime: 22,
        count: 1,
      },
      amount: 1,
    },
    flyer_drop: {
      name: "Flyer drop",
      family: "proc",            // low chance to convert weak enemy to ally
      unlockLevel: 5,
      cooldown: 2.0,
      chance: 0.06,
      maxAllyHp: 45,
      amount: 1,
    },
  },

  // weapon upgrade tiers: damage/area/etc scale per level 1..8
  weaponLevelScale: {
    damage: 1.30,   // multiplier per level step
    area: 1.10,
  },

  // ---- passives: 6 (round 1: none owned yet, listed for the upgrade pool) --
  passives: {
    toecaps: {
      name: "Steel toecaps",
      effect: "damage",   // +damage
      power: 0.08,        // per stack
      maxStacks: 5,
    },
    running_shoes: {
      name: "Running shoes",
      effect: "speed",    // +move speed
      power: 0.09,
      maxStacks: 5,
    },
    mask: {
      name: "Black bloc mask",
      effect: "armor",    // +armour, enemies acquire slower
      power: 1,
      maxStacks: 5,
    },
    affinity: {
      name: "Affinity group",
      effect: "amount",   // +1 projectile amount
      power: 1,
      maxStacks: 3,
    },
    adrenaline: {
      name: "Adrenaline",
      effect: "cdr",      // -cooldown
      power: 0.07,
      maxStacks: 5,
    },
    spray_paint: {
      name: "Spray paint",
      effect: "area",     // +area size
      power: 0.10,
      maxStacks: 5,
    },
  },

  // ---- enemies: 6 types + 2 bosses (round 1: skinhead only) ---------------
  enemies: {
    torchbearer: {
      name: "Torchbearer",
      radius: 14,
      hp: 26,
      speed: 52,
      damage: 8,
      behavior: "march",
    },
    skinhead: {
      name: "Skinhead goon",
      radius: 13,
      hp: 30,
      speed: 86,
      damage: 10,
      behavior: "chase",    // fast brawler, charges; wave-density dial
    },
    suit: {
      name: "Suit",
      radius: 15,
      hp: 90,
      speed: 46,
      damage: 0,
      behavior: "buff",     // buffs nearby enemies, no attack
      buffRadius: 90,
      buffPower: 0.25,
    },
    troll: {
      name: "Troll",
      radius: 8,
      hp: 8,
      speed: 150,
      damage: 4,
      behavior: "swarm",
      spawnGroup: 5,
    },
    propagandist: {
      name: "Propagandist",
      radius: 12,
      hp: 22,
      speed: 58,
      damage: 6,
      behavior: "ranged",
      projSpeed: 220,
      projLife: 2.4,
      fireCd: 2.2,
      range: 320,
    },
    nipster: {
      name: "Nipster",
      radius: 11,
      hp: 20,
      speed: 118,
      damage: 7,
      behavior: "infiltrate", // disguised among bystanders until it acts
      revealDelay: 4.0,
      convertCooldown: 6.0,
    },
    kettle: {
      name: "Kettle",
      radius: 18,
      hp: 60,
      speed: 30,
      damage: 0,
      behavior: "blockade",
      blockRadius: 40,
    },
  },

  // ---- bosses ----------------------------------------------------------------
  bosses: {
    der_redner: {
      name: "Der Redner",
      radius: 26,
      hp: 900,
      speed: 34,
      damage: 14,
      behavior: "podium_spawner", // demagogue at a podium: spawns waves while speaking
      waveEvery: 4.0,
      waveCount: 4,
    },
    die_funktionarin: {
      name: "Die Funktionärin",
      radius: 24,
      hp: 1100,
      speed: 40,
      damage: 12,
      behavior: "podium_coordinator", // buffs + repositions the wave instead of spawning
      buffEvery: 3.0,
    },
  },

  // ---- progression -------------------------------------------------------------
  progression: {
    xpForKill: {
      skinhead: 3,
      troll: 2,
      propagandist: 5,
      torchbearer: 5,
      suit: 9,
      nipster: 6,
      kettle: 7,
    },
    xpCurve: (level) => 5 + level * 7,  // xp needed to go from `level` to next
    districts: [
      { name: "City centre", waves: 6 },
      { name: "East end",    waves: 6 },
      { name: "Old town",    waves: 8 },
    ],
  },

  // ---- evolutions: 5 -----------------------------------------------------------
  // max-level weapon + matching passive + chest pickup -> evolved replacement
  evolutions: {
    sweep: {
      name: "Sweep",
      weapon: "baseball_bat",
      passive: "toecaps",
      family: "whip",
      cooldown: 0.4,
      damage: 30,
      arc: 2.2,
      range: 75,
      knockback: 130,
      stun: 0.5,
    },
    firewall: {
      name: "Firewall",
      weapon: "molotov",
      passive: "spray_paint",
      family: "fire_line",
      cooldown: 2.2,
      damage: 14,
      burnDps: 16,
      burnTime: 3.0,
      length: 170,
    },
    bloc_formation: {
      name: "Bloc formation",
      weapon: "banner",
      passive: "affinity",
      family: "orbit",
      cooldown: 0,
      damage: 14,
      orbitRadius: 70,
      orbitSpeed: 3.0,
      amount: 4,
      size: 17,
    },
    sound_cannon: {
      name: "Sound cannon",
      weapon: "megaphone",
      passive: "adrenaline",
      family: "aura",
      cooldown: 0.4,
      damage: 12,
      radius: 150,
      stagger: 0.3,
    },
    mass_mobilisation: {
      name: "Mass mobilisation",
      weapon: "solidarity_bloc",
      passive: "mask",
      family: "familiar",
      cooldown: 6.0,
      summon: {
        hp: 60,
        damage: 12,
        attackCd: 0.7,
        speed: 220,
        lifetime: Infinity, // allies stop expiring
        count: 2,
      },
    },
  },
};

// convenience aliases
const W = CONFIG.weapons;
const E = CONFIG.enemies;
const P = CONFIG.passives;
