/*
 * Antifa Survivors -- all game content, defined as plain data.
 *
 * Round 2: four weapons (baseball bat, brick, molotov, chain) with real
 * 1-8 per-level scaling, and three enemy types (skinhead, torchbearer, troll)
 * plus per-wave composition and swarm data. Weapons live as objects keyed by
 * `key`; each carries a `family` that game.js maps to a behaviour. Enemies
 * carry stats + a `shape` for rendering + behaviour flags (march/swarm).
 * The upgrade offer (new weapon / +1 to an owned weapon) is derived from this
 * WEAPONS table in game.js, so adding a weapon here is all it takes.
 *
 * Nothing here is a special case in the engine: families, enemy stats, waves
 * and the XP curve are all data the generic systems consume.
 */
(function () {
  'use strict';

  // ===================== WEAPONS =====================
  // family key -> behaviour in game.js (whip / brick / molotov / chain).
  // `weight` = how often it is offered as an upgrade choice (bigger = commoner).
  // maxLevel is 8 for every weapon; per-level fields give real scaling.
  const WEAPONS = {
    'baseball-bat': {
      key: 'baseball-bat', name: 'BASEBALL BAT', family: 'whip', weight: 12,
      maxLevel: 8,
      baseDamage: 30, damagePerLevel: 9,          // 30 -> 102 over 8 levels
      baseReach: 58, reachDeltaPerLevel: 5,       // 58 -> 93
      arcDegrees: 80, arcDeltaPerLevel: 5,        // 80 -> 115 deg
      baseCooldown: 0.42, cooldownDeltaPerLevel: -0.035,
      knockback: 150,
    },
    // Brick: auto-targets the nearest enemy and hurls a brick that hits it.
    'brick': {
      key: 'brick', name: 'BRICK', family: 'brick', weight: 11,
      maxLevel: 8,
      baseDamage: 44, damagePerLevel: 13,          // 44 -> 135
      baseRange: 300, rangeDeltaPerLevel: 24,      // 300 -> 468 target range
      baseSpeed: 430, speedDeltaPerLevel: 34,      // 430 -> 672 projectile speed
      baseCooldown: 0.82, cooldownDeltaPerLevel: -0.05,
      knockback: 90,
    },
    // Molotov: lobbed in an arc, shatters into a burning pool that damages over time.
    'molotov': {
      key: 'molotov', name: 'MOLOTOV', family: 'molotov', weight: 11,
      maxLevel: 8,
      baseDamage: 9, damagePerLevel: 4,            // damage per pool tick, 9 -> 37
      ticks: 7,                                    // pool ticks per second
      baseRadius: 46, radiusDeltaPerLevel: 8,      // 46 -> 102 pool radius
      poolLife: 3.0, poolLifeDeltaPerLevel: 0.4,   // 3.0 -> 7.0 s
      baseRange: 230, rangeDeltaPerLevel: 16,      // 230 -> 358 lobe distance
      baseCooldown: 1.7, cooldownDeltaPerLevel: -0.07,
    },
    // Chain: thrown straight out and pulled back in -- pierces on BOTH legs.
    'chain': {
      key: 'chain', name: 'CHAIN', family: 'chain', weight: 12,
      maxLevel: 8,
      baseDamage: 20, damagePerLevel: 8,           // per leg, 20 -> 76
      baseReach: 210, reachDeltaPerLevel: 22,      // 210 -> 364 throw distance
      baseCooldown: 1.05, cooldownDeltaPerLevel: -0.05,
      legGap: 0.3,                                 // seconds between the two legs
      knockback: 120,
    },
  };

  // ===================== ENEMIES =====================
  // shape -> visual in game.js; march/swarm are behaviour flags consumed by the
  // spawner and the enemy updater.
  const ENEMIES = {
    skinhead: {
      key: 'skinhead', name: 'Skinhead', shape: 'bomber',
      hp: 34, speed: 118, damage: 7, radius: 15, xp: 4,
      color: '#6b6f78', accent: '#14151a', contactCD: 0.85, hitCD: 1.0,
    },
    // Torchbearer: slow, sturdy, marches in a line carrying a lit torch.
    torchbearer: {
      key: 'torchbearer', name: 'Torchbearer', shape: 'torch', march: true,
      hp: 78, speed: 60, damage: 16, radius: 17, xp: 9,
      color: '#7a4a12', accent: '#14151a', contactCD: 1.1, hitCD: 1.3,
    },
    // Troll: tiny, fast, arrives in swarms (spawned in clusters).
  // Speed is capped just below the player's 190 so kiting can escape them;
  // the swarm behavior + short waves keep the pressure on.
    troll: {
      key: 'troll', name: 'Troll', shape: 'troll', swarm: true, swarmCount: 4,
      hp: 15, speed: 178, damage: 5, radius: 9, xp: 2,
      color: '#3f6a42', accent: '#10140f', contactCD: 0.8, hitCD: 0.8,
    },
  };

  // ===================== WAVES (procedural, rising) =====================
  // 40 waves of rising density; each wave lists the enemy types present and
  // their relative spawn weight (`comp`). Torchbearers join from wave 2, trolls
  // (in swarms) from wave 3.
  function waveComp(i) {
    const c = { skinhead: 10 };
    if (i >= 2) c.torchbearer = Math.min(6, Math.round(2 + i * 0.4));
    if (i >= 3) c.troll = Math.min(8, Math.round(2 + i * 0.5));
    return c;
  }
  const WAVES = [];
  for (let i = 1; i <= 40; i++) {
    WAVES.push({
      index: i,
      duration: Math.min(8 + i * 0.4, 14),
      burst: 1 + Math.floor(i / 3),
      interval: Math.max(0.65, 1.4 - i * 0.02),
      hpMul: 1 + (i - 1) * 0.05 + Math.sqrt(i - 1) * 0.09,
      speedMul: 1 + (i - 1) * 0.03,
      bossEvery: 0,
      comp: waveComp(i),
    });
  }

  // ===================== XP curve =====================
  // Flat early (quick first few level-ups -> frequent weapon picks), then
  // rising so later levels are harder-won. One entry per level threshold.
  const XP_PER_LEVEL = [];
  for (let l = 1; l <= 40; l++) {
    XP_PER_LEVEL.push(20 + Math.floor(l * l * 2.2 + l * 8));
  }

  // ===================== NON-WEAPON UPGRADE CHOICES =====================
  // Offered alongside the weapon choices (new weapon / +1 owned weapon).
  const EXTRA_UPGRADES = [
    { key: 'medkit', kind: 'medkit', name: 'MEDKIT +70 HP', weight: 7 },
    { key: 'vitals', kind: 'vitals', name: 'VITALS: +40 MAX HP', weight: 6 },
  ];

  window.GAME_DATA = {
    WEAPONS,
    ENEMIES,
    WAVES,
    XP_PER_LEVEL,
    EXTRA_UPGRADES,
    MAX_WEAPON_LEVEL: 8,
  };
})();
