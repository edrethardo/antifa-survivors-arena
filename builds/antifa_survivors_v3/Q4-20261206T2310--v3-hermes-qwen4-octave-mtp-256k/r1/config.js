// ============================================================
// ANTIFA SURVIVORS -- game data
// Plain data only. The engine in game.js reads these arrays;
// no code lives here. Later rounds add entries, not special cases.
// ============================================================
window.CFG = {
  version: "0.2.0",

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
  },

  // ---- weapons ----
  // All weapons auto-fire on cooldown; the engine dispatches by kind.
  // kind: "melee-arc" (round 1). Later families follow the same shape.
  weapons: [
    {
      id: "bat",
      name: "Baseball bat",
      kind: "melee-arc",       // VS family: whip -> melee arc in facing direction
      startLevel: 1,           // the starting weapon
      cooldown: 0.85,          // seconds between swings
      damage: 12,
      dmgPerLevel: 3,
      arcDeg: 70,              // full angular width of the swing cone
      range: 88,               // reach of the arc from player center
      knockback: 330,          // impulse applied to hit enemies (px/sec)
      swingTime: 0.18,         // visual swing duration
      projectile: false,
      desc: "Auto-swings a melee arc in the facing direction with knockback.",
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
  ],

  // ---- waves ----
  waves: {
    enemy: "skinhead",
    baseInterval: 2.2,         // seconds between spawn bursts at t=0
    intervalFloor: 0.55,       // interval at max density
    rampTime: 180,             // seconds to go from base to floor
    burstBase: 2,              // enemies spawned per burst at t=0
    burstMax: 6,               // per burst at max density
    maxAlive: 240,             // hard cap on simultaneous enemies (perf)
    edgeMargin: 80,            // extra spawn distance outside the camera view
  },

  // ---- xp / leveling ----
  xp: { base: 6, growth: 4 },   // xp needed for level n = base + growth*(n-1)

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
  },

  // ---- sound ----
  sound: { masterGain: 0.30, bpm: 184 },
};