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
  // ---- round 5: EVOLVED weapons (each a replacement weapon with new behaviour) ----
  sweep: {
    name: "Sweep",
    type: "sweep",
    desc: "A heavier, wider bat swing that STUNS every enemy it catches.",
    dmg: 26,
    range: 96, // wider reach than the base bat
    arc: 2.0, // radians half-width of the arc (~230 deg — a big sweep)
    kb: 190,
    stun: 0.9, // seconds of stun applied on a hit
    cooldown: 0.72,
    color: "#d81a3f",
  },
  firewall: {
    name: "Firewall",
    type: "firewall",
    desc: "Projects a burning wall of fire in a line ahead of you; it damages and repels for its life.",
    dmg: 14, // per-second damage to anything inside the line
    length: 190, // how long the line extends ahead of you
    width: 46, // thickness of the burning line
    life: 3.4, // seconds the wall burns
    kb: 20, // continuous repel impulse per frame while the wall is up
    cooldown: 2.2,
    color: "#ff7a1a",
  },
  blocformation: {
    name: "Bloc Formation",
    type: "orbitmulti",
    desc: "Several banners orbit you at once, sweeping and knocking back everything they touch.",
    dmg: 12,
    orbitR: 86,
    spin: 2.2,
    banners: 5, // several orbiting at once (more than the single Banner)
    kb: 150,
    cooldown: 0, // 0 = continuous
    color: "#d81a3f",
  },
  soundcannon: {
    name: "Sound Cannon",
    type: "bigaura",
    desc: "A much larger aura that burns, repels and HARD-STAGGERS anything caught in it.",
    dps: 20,
    radius: 150, // far larger than the base megaphone
    kb: 60,
    stagger: 1.1, // hard stagger: near-full control loss while inside
    cooldown: 0, // 0 = continuous
    color: "#ffd24a",
  },
  mobilisation: {
    name: "Mass Mobilisation",
    type: "mobilise", // own handler: summons that never expire
    desc: "Solidarity bloc, evolved: your allies never expire, so the bloc keeps growing.",
    dmg: 13,
    cooldown: 2.0,
    maxAllies: 4,
    allyLife: 999999, // evolution: allies never expire
    infinite: true, // the lifetime rule the evolution changes
    color: "#f4f4f4",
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
  // round 5: elite — a tanky special enemy that drops a chest on death
  elite: {
    name: "Elite",
    type: "elite",
    desc: "A tanky elite; drops a chest on death.",
    hp: 130,
    dmg: 12,
    speed: 30,
    radius: 24,
    xp: 40,
    color: COLORS.suitDark,
  },
  // --- round 6: the two PODIUM BOSSES. Both are `type: "boss"` (shared HP-bar
  //     + autoplay weight) but carry a distinct `role` so game.js can give each
  //     its own fight pattern. `scaled` (in T.bosses) multiplies hp/dmg per
  //     appearance so the later districts get harder versions of the same boss.
  boss1: {
    name: "Der Redner",
    type: "boss",
    role: "redner", // game.js branches the boss AI on this
    desc: "Demagogue at a podium; spawns waves while speaking.",
    hp: 900,
    dmg: 16,
    speed: 30,
    radius: 30,
    xp: 60,
    color: COLORS.boss,
    // FIGHT PATTERN: while the AMPLIFICATION (a speaker-stack sub-target beside
    // him) is intact he "speaks" on a timer and summons waves of minions.
    // Breaking the amplifier stops the summons — the boss himself becomes the
    // exposed main target.
    speakInterval: 3.2,      // seconds between summon spells
    minionCount: 7,          // minions per spell
    minionKeys: ["goon", "goon", "torch", "troll"],
    amplifierHp: 340,        // the speaker-stack sub-target's HP
    amplifierRadius: 34,
    amplifierOffset: { x: 0, y: -52 }, // the stack stands behind/above the podium
  },
  boss2: {
    name: "Die Funktionärin",
    type: "boss",
    role: "funktion",
    desc: "Functionary; buffs and repositions the wave.",
    hp: 1050,
    dmg: 18,
    speed: 34,
    radius: 30,
    xp: 70,
    color: COLORS.boss,
    // FIGHT PATTERN: she does NOT summon. She COORDINATES the wave — a
    // continuous buff aura (armor + speed + HP-regen for nearby enemies) plus a
    // periodic "reposition" that flings a cluster of minions straight at you.
    buffRadius: 260,
    buffDmg: 0.5,
    buffSpeed: 0.3,
    buffArmor: 1,            // extra armor to buffed nearby enemies
    regen: 14,               // hp/s regenerated by buffed enemies
    repositionInterval: 4.0, // seconds between reposition "pincer" bursts
    repositionCount: 4,      // minions flung per burst
    repositionPower: 280,    // kick impulse on the flung minions
  },
};

/* ----------------------------------------------------------- evolution data
   (round 5) Each evolution is a recipe: a MAXED base weapon + a held passive,
   fulfilled when a chest is opened (or when the level-up path maxes the base
   while the passive is held). The `evolved` key selects a NEW behaviour in
   game.js's WEAPON_HANDLERS — an evolution is a replacement weapon, not a stat
   bump, so each has its own type/handler and genuinely new mechanics:
     Sweep            bat      + toecaps   -> wider melee arc that STUNS
     Firewall         molotov  + spray     -> a burning LINE (not a pool)
     Bloc Formation   banner   + affinity  -> several banners orbiting at once
     Sound Cannon     megaphone+ adrenaline-> a much larger aura, hard stagger
     Mass Mobilisationbloc     + mask      -> allies stop expiring
   `from` / `passive` are the preconditions; `color` is the icon accent; `evolved`
   is the key into WEAPONS for the replacement weapon.
*/
const EVOLUTIONS = {
  sweep: {
    name: "Sweep",
    from: "bat",
    passive: "toecaps",
    evolved: "sweep",
    color: "#d81a3f",
    desc: "Baseball Bat + Steel Toecaps: a wider, heavier swing that STUNS what it hits.",
  },
  fireWall: {
    name: "Firewall",
    from: "molotov",
    passive: "spray",
    evolved: "firewall",
    color: "#ff7a1a",
    desc: "Molotov + Spray Paint: a wall of fire that burns in a LINE before you.",
  },
  blocFormation: {
    name: "Bloc Formation",
    from: "orbit",
    passive: "affinity",
    evolved: "blocformation",
    color: "#d81a3f",
    desc: "Banner + Affinity Group: several banners orbit you at once.",
  },
  soundCannon: {
    name: "Sound Cannon",
    from: "aura",
    passive: "adrenaline",
    evolved: "soundcannon",
    color: "#ffd24a",
    desc: "Megaphone + Adrenaline: a much larger aura that HARD-STAGGERS everything in it.",
  },
  massMobilisation: {
    name: "Mass Mobilisation",
    from: "summon",
    passive: "mask",
    evolved: "mobilisation",
    color: "#f4f4f4",
    desc: "Solidarity Bloc + Black Bloc Mask: your allies never expire.",
  },
};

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
  stageDuration: 30, // seconds per district before the next (round 6: a run
                     // spans 4 districts = ~2 min of waves, then a final
                     // district whose boss fight decides the ending)
  stages: 4,
  // round 7: the player character is no longer capped at level 8. `levelUp[i]`
  // is the XP needed to go from level i+1 to level i+2 (index = level-1). The
  // curve starts fast (breadth early) and steepens (a steadier drip as the run
  // runs out), so an unattended run keeps leveling and evolving across the
  // WHOLE run instead of going idle after level 8. `maxLevel` is the cap.
  levelUp: [
    8, 12, 17, 24, 32, 41, 51, 62, 74, 88,      // level 1 -> 10 (early, fast)
    103, 119, 136, 155, 175, 196, 218, 241,     // 10 -> 18
    265, 291, 318, 346, 375, 406, 438, 472,     // 18 -> 26
  ],
  maxLevel: 25, // player-level cap (round 7); weapons still cap at 8
  // round 7: how "good" each weapon is, 1..10. The autoplay upgrade scorer
  // uses this so an unattended run deepens its strong weapons (sound/bloc —
  // the build-centre, and the defensive aura/banners) before it widens into
  // the whole arsenal. Also lets the level-up pool rank weapons for display.
  weaponValue: {
    bat: 5, brick: 6, molotov: 6, chain: 5, banner: 7, megaphone: 7,
    paint: 4, smoke: 5, flare: 5, sound: 9, bloc: 9, flyer: 6,
  },
  wave: {
    baseInterval: 1.05, // seconds between spawn waves (shrinks each stage)
    basePerWave: 6, // enemies per wave (grows each stage)
    minInterval: 0.42,
  },
  player: {
    radius: 14,
    baseSpeed: 150,
  },
  // round 5: elite enemies (drop chests) and the completable ending
  elite: {
    firstAt: 30,    // seconds in before the first elite walks in
    interval: 26,    // seconds between elite spawns after the first
    hp: 130,         // a chunky elite (stage-scaled at spawn)
    dmg: 12,
    speed: 30,
    radius: 24,
    xp: 40,
    color: "#1230a8",
    chestColor: "#f2b52e", // the gold chest the elite drops
    chestDrops: 1,   // chests dropped on death
    chestLife: 22,   // seconds a chest persists before it fades
    chestXp: 60,     // xp a chest grants when opened
  },
  // round 6: districts-as-stages. The run has 4 districts; districts 1-3 are
  // wave phases that EN with a boss (defeating it opens the next district), and
  // district 4 is the FINAL district that opens with the final boss — defeating
  // it ends the run with a victory. `scaled` multiplies hp/dmg per appearance
  // so the later, harder districts face a beefier version of the same boss.
  bosses: [
    { stage: 1, key: "boss1", final: false, scaled: 0.8 },
    { stage: 2, key: "boss2", final: false, scaled: 1.0 },
    { stage: 3, key: "boss1", final: false, scaled: 1.25 },
    { stage: 4, key: "boss2", final: true,  scaled: 1.0 },
  ],
  ending: {
    finalStage: 4,   // district index of the final (victory) boss
    bossKey: "boss2", // the final-boss archetype ("Die Funktionärin")
    bossXp: 400,      // xp from the final boss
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
