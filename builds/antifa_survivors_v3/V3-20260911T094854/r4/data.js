// Antifa Survivors — declared game data (data-driven core).
// Every weapon / enemy / passive / evolution is a plain object so generic
// systems (not special-cases) can read them. Later rounds add more of each.
// This doubles as the correctness oracle: damage, scaling, and drop rules are
// checkable against these declared values.

window.ASF_DATA = (function () {

  // --------------------------------------------------------------------
  // Weapons — VS function families. All auto-fire on a cooldown, level 1-8.
  // Only a subset is wired up in round 1; the full set is declared here so
  // the data layer is stable across rounds.
  // --------------------------------------------------------------------
  const WEAPONS = {
    bat: {
      id: "bat",
      name: "Baseball bat",
      family: "whip",
      desc: "Melee arc in the facing direction. Knockback, short cooldown.",
      level: 1,
      damage: 26,
      cooldown: 0.5,       // seconds between swings
      arcHalf: 1.05,       // radians half-width of the swing arc
      radius: 62,          // reach of the arc
      knockback: 240,      // impulse applied to hit enemies
      pierce: Infinity,
      // per-level scaling (multipliers applied at level N)
      scale: { damage: 1.0, cooldown: 0.94, radius: 1.03 },
      // starting weapon
      starting: true,
      // evolution: bat + steel_toecaps => Sweep
      evolves: { weapon: "bat", passive: "steel_toecaps", into: "sweep" }
    },
    brick: {
      id: "brick",
      name: "Brick",
      family: "magic_wand",
      desc: "Auto-targets the nearest enemy; thrown projectile, reliable.",
      level: 1, damage: 16, cooldown: 0.9, speed: 360, pierce: 1,
      count: 1,
      scale: { damage: 1.0, cooldown: 0.93, count: 1.0 },
      evolves: null
    },
    molotov: {
      id: "molotov",
      name: "Molotov cocktail",
      family: "santa_water",
      desc: "Thrown in an arc, shatters into a burning pool.",
      level: 1, damage: 10, cooldown: 1.8, speed: 300,
      poolRadius: 66, poolDuration: 3.0, poolDps: 12,
      scale: { damage: 1.0, cooldown: 0.93, poolRadius: 1.04 },
      evolves: { weapon: "molotov", passive: "spray_paint", into: "firewall" }
    },
    chain: {
      id: "chain",
      name: "Chain",
      family: "cross",
      desc: "Thrown out and returns; pierces everything on both legs.",
      level: 1, damage: 18, cooldown: 1.4, speed: 420, pierce: 99,
      scale: { damage: 1.0, cooldown: 0.93 },
      evolves: null
    },
    banner: {
      id: "banner",
      name: "Banner",
      family: "king_bible",
      desc: "Orbits the player, sweeps and knocks back — defensive.",
      level: 1, damage: 14, cooldown: 0.0, orbitRadius: 54, orbitCount: 1,
      scale: { damage: 1.0, orbitRadius: 1.04 },
      evolves: { weapon: "banner", passive: "affinity_group", into: "bloc" }
    },
    megaphone: {
      id: "megaphone",
      name: "Megaphone",
      family: "garlic",
      desc: "Constant damaging aura around the player; repels and staggers.",
      level: 1, damage: 8, cooldown: 0.5, auraRadius: 96,
      scale: { damage: 1.0, auraRadius: 1.05 },
      evolves: { weapon: "megaphone", passive: "adrenaline", into: "sound_cannon" }
    },
    paintbomb: {
      id: "paintbomb",
      name: "Paint bomb",
      family: "santa_water",
      desc: "Drops splatter zones at random nearby positions; slow + accuracy debuff.",
      level: 1, damage: 6, cooldown: 2.4, count: 1, zoneRadius: 54, zoneDuration: 2.5,
      scale: { damage: 1.0, cooldown: 0.93, count: 1.0 },
      evolves: null
    },
    smoke: {
      id: "smoke",
      name: "Smoke grenade",
      family: "zone",
      desc: "Defensive zone; enemies inside lose targeting.",
      level: 1, cooldown: 4.0, radius: 78, duration: 4.0,
      scale: { cooldown: 0.93, radius: 1.03 },
      evolves: null
    },
    flare: {
      id: "flare",
      name: "Flare",
      family: "lightning_ring",
      desc: "Strikes random enemies anywhere on screen.",
      level: 1, damage: 30, cooldown: 2.0, count: 1,
      scale: { damage: 1.0, cooldown: 0.93, count: 1.0 },
      evolves: null
    },
    sound: {
      id: "sound",
      name: "Sound system",
      family: "aura_buff",
      desc: "Radius aura: cooldown reduction for the player and allies in it.",
      level: 1, cooldown: 0.0, radius: 120, cdr: 0.12,
      scale: { radius: 1.04 },
      evolves: null
    },
    bloc: {
      id: "bloc",
      name: "Solidarity bloc",
      family: "familiar",
      desc: "Summons allied figures that fight on their own; damage scales with count.",
      level: 1, cooldown: 2.6, count: 1, allyDamage: 12, allyLifetime: 12,
      scale: { damage: 1.0, cooldown: 0.93, count: 1.0 },
      evolves: { weapon: "bloc", passive: "black_bloc_mask", into: "mobilisation" }
    },
    flyer: {
      id: "flyer",
      name: "Flyer drop",
      family: "proc",
      desc: "Low chance to convert a weak enemy into an ally.",
      level: 1, cooldown: 1.5, chance: 0.05,
      scale: { chance: 1.0 },
      evolves: null
    }
  };

  // --------------------------------------------------------------------
  // Passives — six genre-standard modifiers.
  // --------------------------------------------------------------------
  const PASSIVES = {
    steel_toecaps:  { id: "steel_toecaps",  name: "Steel toecaps",   desc: "+damage.",          stat: "damage",   value: 0.12 },
    running_shoes:  { id: "running_shoes",  name: "Running shoes",  desc: "+move speed.",      stat: "speed",    value: 0.08 },
    black_bloc_mask:{ id: "black_bloc_mask",name: "Black bloc mask",desc: "+armour, acquire slower.", stat: "armour", value: 1.0, acquire: 0.85 },
    affinity_group: { id: "affinity_group", name: "Affinity group", desc: "+1 projectile amount.", stat: "amount",   value: 1 },
    adrenaline:     { id: "adrenaline",     name: "Adrenaline",     desc: "−cooldown.",         stat: "cooldown", value: 0.05 },
    spray_paint:    { id: "spray_paint",    name: "Spray paint",    desc: "+area size.",        stat: "area",     value: 0.10 }
  };

  // --------------------------------------------------------------------
  // Evolutions — max the weapon, hold the passive, collect a chest.
  // --------------------------------------------------------------------
  const EVOLUTIONS = {
    sweep:         { id: "sweep",         name: "Sweep",             from: "bat",      intoPassive: "steel_toecaps",  desc: "Wide arc, stuns." },
    firewall:      { id: "firewall",      name: "Firewall",          from: "molotov",  intoPassive: "spray_paint",    desc: "A burning line rather than a pool." },
    bloc:          { id: "bloc_form",     name: "Bloc formation",    from: "banner",   intoPassive: "affinity_group", desc: "Several banners orbiting at once." },
    sound_cannon:  { id: "sound_cannon",  name: "Sound cannon",      from: "megaphone",intoPassive: "adrenaline",     desc: "Much larger aura, hard stagger." },
    mobilisation:  { id: "mobilisation",  name: "Mass mobilisation", from: "bloc",     intoPassive: "black_bloc_mask",desc: "Allies stop expiring." }
  };

  // --------------------------------------------------------------------
  // Enemies — generic far-right archetypes (not portraits).
  // Faction colour: party blue.
  // --------------------------------------------------------------------
  const ENEMIES = {
    skinhead: {
      id: "skinhead",
      name: "Skinhead goon",
      mechanic: "chase",
      desc: "Baseline mob — bomber jacket and boots, fast brawler that charges. Wave-density dial.",
      hp: 18,
      speed: 94,
      damage: 4,
      contactCd: 0.85,
      radius: 13,
      colour: "#2456c9",     // party blue
      xp: 2,
      weight: 100
    },
    torchbearer: {
      id: "torchbearer",
      name: "Torchbearer",
      mechanic: "march",
      desc: "Slow melee, marches in formation.",
      hp: 44, speed: 60, damage: 12, contactCd: 0.9, radius: 14,
      colour: "#1d3fbf", xp: 2, weight: 40
    },
    troll: {
      id: "troll",
      name: "Troll",
      mechanic: "swarm",
      desc: "Tiny, fast, spawns in swarms.",
      hp: 12, speed: 132, damage: 5, contactCd: 0.5, radius: 8,
      colour: "#2f6ae0", xp: 1, weight: 55
    },
    suit: {
      id: "suit",
      name: "Suit",
      mechanic: "buff",
      desc: "Tanky, buffs nearby enemies, no attack of its own.",
      hp: 120, speed: 54, damage: 0, contactCd: 0, radius: 15,
      colour: "#16368c", xp: 5, weight: 18
    },
    trollRanged: {
      id: "propagandist",
      name: "Propagandist",
      mechanic: "ranged",
      desc: "Ranged; projectiles apply a debuff.",
      hp: 34, speed: 72, damage: 10, contactCd: 1.2, radius: 13,
      colour: "#1b43ad", xp: 4, weight: 22,
      fireRate: 1.6, projSpeed: 220, range: 300
    },
    kettle: {
      id: "kettle",
      name: "Kettle",
      mechanic: "blockade",
      desc: "Blockade that constrains player movement.",
      hp: 220, speed: 24, damage: 6, contactCd: 0.8, radius: 18,
      colour: "#12307a", xp: 6, weight: 10
    },
    nipster: {
      id: "nipster",
      name: "Nipster",
      mechanic: "disguised",
      desc: "Spawns disguised among the neutral crowd; indistinguishable until it acts; converts bystanders into enemies.",
      hp: 26, speed: 118, damage: 8, contactCd: 0.6, radius: 11,
      colour: "#2456c9", xp: 3, weight: 8,
      revealAfter: 6, convertRadius: 120
    }
  };

  // Bosses — two podium bosses, deliberately differing (not a matched duo).
  const BOSSES = {
    redner: {
      id: "redner",
      name: "Der Redner",
      mechanic: "podium_spawn",
      desc: "Demagogue at a podium; spawns waves while speaking. Destroy the amplifier to halt spawns.",
      hp: 1400, speed: 34, damage: 16, contactCd: 1.0, radius: 30,
      colour: "#123a99", xp: 60,
      spawnEvery: 2.6, spawnType: "skinhead", spawnCount: 6
    },
    funktionarin: {
      id: "funktionarin",
      name: "Die Funktionärin",
      mechanic: "podium_coord",
      desc: "Second podium boss; a party-functionary who coordinates — buffs and repositions the wave.",
      hp: 1600, speed: 40, damage: 12, contactCd: 1.0, radius: 30,
      colour: "#0f2f88", xp: 80,
      coordEvery: 3.0, buffRadius: 220
    }
  };

  // --------------------------------------------------------------------
  // Player
  // --------------------------------------------------------------------
  const PLAYER = {
    radius: 15,
    baseSpeed: 165,
    maxHp: 130,
    armour: 0,
    facing: 0
  };

  // --------------------------------------------------------------------
  // Wave / difficulty curve
  // --------------------------------------------------------------------
  const WAVES = {
    baseInterval: 4.2,    // seconds per wave, shrinking
    intervalMin: 2.8,
    intervalDecay: 0.945,
    // density of each wave grows with index
    baseCount: 4,
    growth: 0.45,
    maxPerWave: 14,       // caps a single wave's size
    maxAlive: 18,         // caps concurrent enemies in the arena
    // per-enemy HP scales with wave index (capped)
    hpMul: (w) => 1 + Math.min(1.6, 0.025 * w),
    // a new district (stage) every N waves; final stage triggers the end
    wavesPerStage: 5,
    TOTAL_WAVES: 22       // clearing wave TOTAL_WAVES => victory (run is completable)
  };

  // --------------------------------------------------------------------
  // XP / levels
  // --------------------------------------------------------------------
  const XP = {
    level: 1,
    xpForLevel: (lv) => 3 + (lv - 1) * 3   // cumulative-ish curve (data-driven)
  };

  // --------------------------------------------------------------------
  // Autoplay upgrade weights (used when picking among the three offers)
  // --------------------------------------------------------------------
  // PUNK ROCK SOUNDTRACK — driven generically by WebAudio: oscillator
  // bass, noise drums, WaveShaper distortion, 170-200 bpm. The engine
  // (game.js) synthesises it; the data here only declares the music.
  const PUNK = {
    bpm: 180,            // 170-200 spec band
    wave: "square",      // power-chord bass through a WaveShaper
    gain: 0.5,
    bass:  [82.41, 82.41, 110.0, 98.0, 82.41, 110.0, 123.47, 98.0],
    kick:  [1,0,0,0, 1,0,0,0],
    snare: [0,0,1,0, 0,0,1,0],
    hat:   [1,1,1,1, 1,1,1,1]
  };

  const AUTOPLAY = {
    weights: {
      bat: 3, brick: 3, molotov: 2, chain: 2, banner: 2, megaphone: 2,
      paintbomb: 1, smoke: 1, flare: 2, sound: 2, bloc: 4, flyer: 1,
      steel_toecaps: 1, running_shoes: 3, black_bloc_mask: 1,
      affinity_group: 2, adrenaline: 2, spray_paint: 1
    }
  };

  // Districts are a plain array so later rounds can extend the run.
  const STAGES = [
    { id: 1, name: "Rathaus square" },
    { id: 2, name: "Market street" },
    { id: 3, name: "Stadium grounds" },
    { id: 4, name: "Party HQ" }
  ];

  return {
    WEAPONS, PASSIVES, EVOLUTIONS, ENEMIES, BOSSES,
    PLAYER, WAVES, XP, AUTOPLAY, STAGES, PUNK,
    version: 1
  };
})();
