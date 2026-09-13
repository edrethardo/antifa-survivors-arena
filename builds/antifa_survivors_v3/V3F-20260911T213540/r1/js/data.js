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
   Each weapon has a `type` that selects a generic behaviour in game.js.
   Levels 1..8 are scaled from the base value by the shared LVL curve.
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
    desc: "Tanky; buffs nearby enemies.",
    hp: 70,
    dmg: 0,
    speed: 30,
    radius: 16,
    xp: 8,
    color: COLORS.suit,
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
    desc: "Fires debuffing shots.",
    hp: 24,
    dmg: 8,
    speed: 52,
    radius: 13,
    xp: 6,
    color: COLORS.propagandist,
  },
  nipster: {
    name: "Nipster",
    type: "bystander",
    desc: "Disguised among the crowd until it acts.",
    hp: 12,
    dmg: 8,
    speed: 100,
    radius: 11,
    xp: 5,
    color: COLORS.nipster,
  },
  kettle: {
    name: "Kettle",
    type: "blockade",
    desc: "Blocks the way, constraining movement.",
    hp: 60,
    dmg: 0,
    speed: 22,
    radius: 18,
    xp: 8,
    color: COLORS.kettle,
  },
  boss1: {
    name: "Der Redner",
    type: "boss",
    desc: "Demagogue at a podium; spawns waves while speaking.",
    hp: 900,
    dmg: 16,
    speed: 34,
    radius: 28,
    xp: 60,
    color: COLORS.boss,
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
