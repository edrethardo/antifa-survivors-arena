// Antifa Survivors — data definitions.
//
// Weapons, passives and enemies are declared here as plain-object arrays that drive
// the generic systems in game.js. The gameplay code reads these tables and contains
// no weapon/enemy-specific special cases, so future rounds add new entries here
// without touching the simulation.

/* ------------------------------------------------------------------ colours */
const COLORS = {
  bg: "#0d0d12",
  bgLine: "#15151d",
  player: "#f4f4f4",
  scarf: "#d81a3f",
  mask: "#1a1a1a",
  hood: "#2b2b33",
  // enemy faction: party blue
  suit: "#1f4fd8",
  suitDark: "#173597",
  goon: "#2f4bd0",
  skinhead: "#1f3bbf",
  troll: "#5a7bf0",
  torch: "#2646c8",
  propagandist: "#153a9e",
  nipster: "#3f57d6",
  kettle: "#0f2a7a",
  boss: "#0a1f6b",
  xp: "#46e08a",
  ally: "#f4f4f4",
};

/* ------------------------------------------------------------- weapon data
   Each weapon has a `type` that selects a generic behaviour in game.js
   (a handler registered in the WEAPON_HANDLERS registry). Handlers read these
   base values and scale them per level: damage via the shared `levelMult`,
   and size/cooldown via small per-level bumps (1 + k*(lv-1)). New weapons in
   later rounds are added here as plain rows + one handler — no simulation
   special-casing.
*/
const WEAPONS = {
  bat: {
    name: "Baseball Bat",
    type: "bat",
    desc: "Swing a bat in a wide arc, knocking enemies back.",
    dmg: 16,
    range: 78,
    cooldown: 0.72,
  },
  brick: {
    name: "Brick",
    type: "wand",
    desc: "Auto-throws bricks at the nearest enemy; reliable, pierces.",
    dmg: 12,
    speed: 560,
    range: 780, // travel distance before a brick disappears
    cooldown: 0.55,
    color: "#c9b79c",
  },
  molotov: {
    name: "Molotov",
    type: "molotov",
    desc: "Lobs a cocktail in an arc; it shatters into a burning pool.",
    dmg: 10, // splash on impact
    poolDmg: 16, // damage per second while an enemy stands in the pool
    splash: 70, // splash radius on impact
    poolRadius: 50,
    poolLife: 4.0, // seconds the pool burns
    speed: 430,
    arc: 230, // peak height of the lobe trajectory
    cooldown: 1.5,
    color: "#ff7a1a",
  },
  chain: {
    name: "Chain",
    type: "chain",
    desc: "Flecks out in a line, returns, and cuts everything on both legs.",
    dmg: 10,
    speed: 540,
    length: 360, // throw distance before it turns back
    cooldown: 1.3,
    color: "#dfe4ee",
  },
  // ---- round 3: defensive / area weapons ----------------------------------
  banner: {
    name: "Banner",
    type: "orbit",
    desc: "A banner orbits you, sweeping and knocking back everything it touches.",
    dmg: 9,
    orbitR: 72, // orbit radius around the player
    spin: 2.6, // rad/s of the orbit
    kb: 120, // knockback applied on a sweep
    cooldown: 0, // 0 = continuous (always orbiting while owned)
    color: "#d81a3f",
  },
  megaphone: {
    name: "Megaphone",
    type: "aura",
    desc: "A constant aura that burns, repels and staggers anything around you.",
    dps: 14, // damage per second inside the aura
    radius: 96,
    kb: 24, // repel strength (added to the knockback impulse each frame)
    stagger: 0.35, // seconds of stagger applied while inside
    cooldown: 0, // 0 = continuous
    color: "#ffd24a",
  },
  paint: {
    name: "Paint Bomb",
    type: "paint",
    desc: "Lobs splatter that drops zones slowing and blinding enemies.",
    dmg: 6, // initial splat damage
    splash: 60, // splash radius of the initial splat
    slow: 0.45, // enemies inside move 45% slower
    slowDur: 3.0,
    accDebuff: 0.5, // ranged enemies' accuracy loss inside
    accDur: 3.0,
    zoneR: 46,
    zoneLife: 4.0,
    dropRadius: 260, // how far the splatters land from you
    cooldown: 1.9,
    color: "#b06bff",
  },
  smoke: {
    name: "Smoke Grenade",
    type: "smoke",
    desc: "Drops a smokescreen; enemies inside lose their target.",
    disorient: 2.6, // seconds of lost targeting
    zoneR: 56,
    zoneLife: 5.0,
    dropRadius: 280,
    cooldown: 3.2,
    color: "#8f9bb0",
  },
  // ---- round 4: the ally-side weapons (the build path that feeds the bloc) ----
  flare: {
    name: "Flare",
    type: "flare",
    desc: "Strikes random enemies anywhere on screen with a teleported bolt.",
    dmg: 18,
    cooldown: 1.6,
    color: "#ffd24a",
  },
  sound: {
    name: "Sound System",
    type: "cdaura",
    desc: "A wall of speakers: a radius that cuts weapon cooldowns for you and any allies in it.",
    radius: 150,
    cdReduction: 0.14, // base CD reduction (grows with level; clamped at 45%)
    cooldown: 0, // 0 = continuous aura
    color: "#7fd4ff",
  },
  bloc: {
    name: "Solidarity Bloc",
    type: "summon",
    desc: "Summons allied figures that fight on their own; the more alive, the harder each one hits.",
    dmg: 11,
    cooldown: 2.4, // summon interval
    maxAllies: 3,
    allyLife: 7.0,
    color: "#f4f4f4",
  },
  flyer: {
    name: "Flyer Drop",
    type: "proc",
    desc: "Scatters flyers; a low chance to turn a weak enemy into an ally on your side.",
    cooldown: 3.0, // proc interval
    chance: 0.30,
    radius: 420, // considers enemies within this range of you
    color: "#ffd24a",
  },
};

/* ------------------------------------------------------------- passive data */
const PASSIVES = {
  toecaps: {
    name: "Steel Toecaps",
    type: "damage",
    desc: "Weapons deal more damage.",
    value: 0.14,
  },
  shoes: {
    name: "Running Shoes",
    type: "speed",
    desc: "Move faster.",
    value: 0.16,
  },
  mask: {
    name: "Black Bloc Mask",
    type: "armour",
    desc: "+1 armour; enemies acquire you more slowly.",
    value: 1,
  },
  affinity: {
    name: "Affinity Group",
    type: "ammo",
    desc: "+1 projectile amount on your weapons.",
    value: 1,
  },
  adrenaline: {
    name: "Adrenaline",
    type: "cd",
    desc: "Weapons recharge faster.",
    value: 0.08,
  },
  spray: {
    name: "Spray Paint",
    type: "area",
    desc: "Weapons hit a larger area.",
    value: 0.14,
  },
};

/* ------------------------------------------------------------- enemy data
   `tier` scales hp/damage with the stage (1-based).
*/
const ENEMIES = {
  goon: {
    name: "Skinhead Goon",
    type: "brawler",
    desc: "Fast brawler that charges you.",
    hp: 14,
    dmg: 7,
    speed: 74,
    radius: 13,
    xp: 2,
    color: COLORS.goon,
  },
  torch: {
    name: "Torchbearer",
    type: "marcher",
    desc: "Slow melee; marches in formation.",
    hp: 30,
    dmg: 9,
    speed: 34,
    radius: 14,
    xp: 4,
    color: COLORS.torch,
  },
  suit: {
    name: "Suit",
    type: "tank",
    desc: "Tanky; buffs nearby enemies. No attack of its own.",
    hp: 70,
    dmg: 0,
    speed: 30,
    radius: 16,
    xp: 8,
    color: COLORS.suit,
    buffRadius: 150, // aura that buffs allies inside it
    buffDmg: 0.45, // +45% damage to buffed allies
    buffSpeed: 0.2, // +20% move speed to buffed allies
  },
  troll: {
    name: "Troll",
    type: "swarm",
    desc: "Tiny and fast; spawns in swarms.",
    hp: 7,
    dmg: 4,
    speed: 96,
    radius: 9,
    xp: 2,
    color: COLORS.troll,
  },
  propagandist: {
    name: "Propagandist",
    type: "ranged",
    desc: "Ranged; debuffing shots that weaken you.",
    hp: 24,
    dmg: 8,
    speed: 52,
    radius: 13,
    xp: 6,
    color: COLORS.propagandist,
    fireInterval: 2.1, // seconds between shots
    shotSpeed: 240,
    shotDmg: 8,
    minBand: 150, // keeps this near-distance while strafing
    maxBand: 300,
    debuff: { type: "demoralize", dmg: 0.3, dur: 3.0 }, // -30% weapon damage for 3s
  },
  nipster: {
    name: "Nipster",
    type: "nipster",
    desc: "Disguised among the crowd until it acts; fast once it reveals, and it recruits idle bystanders.",
    hp: 12,
    dmg: 8,
    speed: 118, // fast once revealed
    radius: 11,
    xp: 6,
    color: COLORS.nipster,
    recruitRadius: 150, // will recruit an idle bystander within this range
    recruitTime: 3.4,   // seconds to finish a recruitment (paused briefly on a hit)
  },
  mook: {
    name: "Recruit",
    type: "brawler",
    desc: "A bystander turned hostile by the Nipster's recruitment.",
    hp: 12,
    dmg: 6,
    speed: 82,
    radius: 11,
    xp: 3,
    color: "#4d63d8", // a lighter party-blue: a turned civilian, not a native goon
  },
  kettle: {
    name: "Kettle",
    type: "blockade",
    desc: "Blockade that blocks your path and constrains movement.",
    hp: 60,
    dmg: 0,
    speed: 22,
    radius: 18,
    xp: 8,
    color: COLORS.kettle,
    holdRadius: 74, // distance at which it stops and holds the line
  },
  boss1: {
    name: "Der Redner",
    type: "boss", // boss (round 5 adds the podium AI); tanky, buffs the wave
    desc: "Demagogue at a podium; spawns waves while speaking.",
    hp: 900,
    dmg: 16,
    speed: 34,
    radius: 28,
    xp: 60,
    color: COLORS.boss,
    buffRadius: 220,
    buffDmg: 0.5,
    buffSpeed: 0.25,
  },
  boss2: {
    name: "Die Funktionärin",
    type: "boss",
    desc: "Functionary; buffs and repositions the wave.",
    hp: 1050,
    dmg: 18,
    speed: 36,
    radius: 28,
    xp: 70,
    color: COLORS.boss,
    buffRadius: 220,
    buffDmg: 0.5,
    buffSpeed: 0.3,
  },
};

/* ----------------------------------------------------------- evolution data
   (reserved for a later round; declared here so the shape is stable.)
*/
const EVOLUTIONS = {};

/* --------------------------------------------------------- upgrade pick data
   A pool of upgrade objects offered at each level-up. `apply` describes how the
   generic level-up system resolves it against the player.
*/
const UPGRADE_POOL = [];
(function buildPool() {
  for (const key of Object.keys(WEAPONS)) {
    UPGRADE_POOL.push({ id: "wpn:" + key, kind: "weapon", ref: key, name: WEAPONS[key].name });
  }
  for (const key of Object.keys(PASSIVES)) {
    UPGRADE_POOL.push({ id: "pas:" + key, kind: "passive", ref: key, name: PASSIVES[key].name });
  }
})();

/* ------------------------------------------------------------- world tuning */
const TUNING = {
  stageDuration: 90, // seconds per district before the next stage
  stages: 4,
  levelUp: [6, 14, 24, 36, 50, 66, 84, 104], // cumulative xp thresholds (index = level-2)
  wave: {
    baseInterval: 1.05, // seconds between spawn waves (shrinks each stage)
    basePerWave: 6, // enemies per wave (grows each stage)
    minInterval: 0.42,
  },
  player: {
    radius: 14,
    baseSpeed: 150,
  },
  // round 4: the neutral crowd and the disguised infiltrator
  bystander: {
    target: 14,      // maintain this many neutral bystanders wandering the arena
    speed: 26,
    radius: 11,
    color: "#8a90a0", // neutral grey — deliberately NOT the enemy's party blue
    fleeRadius: 80,   // a revealed nipster this close sends a bystander running
  },
  nipster: {
    firstAt: 18,     // seconds into the run before the first disguised nipster
    maxHidden: 3,    // cap on simultaneous DISGUISED (hidden) nipsters
    spawnEvery: 14,  // min seconds between new disguised-nipster spawns
    revealMin: 8,    // how long a disguised nipster lurks before it acts
    revealMax: 20,
    maxOnScreen: 3,  // cap on all (hidden+revealed) nipsters at once
    spawnInterval: 14, // seconds between spawn attempts
  },
};

// Shared level scaling: multiplier applied to a weapon's base stat at a given level.
function levelMult(lv) {
  // lv is 1-based. Returns roughly [1,1.4,1.9,2.5,3.2,4.0,5.0,6.2]
  return 1 + 0.42 * (lv - 1);
}

// Expose for other scripts (and for tests).
window.ANTIFA = {
  COLORS,
  WEAPONS,
  PASSIVES,
  ENEMIES,
  EVOLUTIONS,
  UPGRADE_POOL,
  TUNING,
  levelMult,
};
