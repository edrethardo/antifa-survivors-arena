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
      baseDamage: 60, damagePerLevel: 15,          // 60 -> 165 over 8 levels
      baseReach: 58, reachDeltaPerLevel: 5,       // 58 -> 93
      arcDegrees: 80, arcDeltaPerLevel: 5,        // 80 -> 115 deg
      baseCooldown: 0.36, cooldownDeltaPerLevel: -0.03,
      knockback: 150,
      pickScore: 8,                                // autoplay: decent close DPS
    },
    // Brick: auto-targets the nearest enemy and hurls a brick that hits it.
    'brick': {
      key: 'brick', name: 'BRICK', family: 'brick', weight: 11,
      maxLevel: 8,
      baseDamage: 62, damagePerLevel: 20,          // 62 -> 202
      baseRange: 300, rangeDeltaPerLevel: 24,      // 300 -> 468 target range
      baseSpeed: 430, speedDeltaPerLevel: 34,      // 430 -> 672 projectile speed
      baseCooldown: 0.68, cooldownDeltaPerLevel: -0.045,
      knockback: 90,
      pickScore: 9,                                 // autoplay: strong single-target
    },
    // Molotov: lobbed in an arc, shatters into a burning pool that damages over time.
    'molotov': {
      key: 'molotov', name: 'MOLOTOV', family: 'molotov', weight: 11,
      maxLevel: 8,
      baseDamage: 14, damagePerLevel: 7,           // damage per pool tick, 14 -> 63
      ticks: 7,                                    // pool ticks per second
      baseRadius: 46, radiusDeltaPerLevel: 8,      // 46 -> 102 pool radius
      poolLife: 3.0, poolLifeDeltaPerLevel: 0.4,   // 3.0 -> 7.0 s
      baseRange: 230, rangeDeltaPerLevel: 16,      // 230 -> 358 lobe distance
      baseCooldown: 1.7, cooldownDeltaPerLevel: -0.07,
      pickScore: 10,                                // autoplay: best sustained AoE
    },
    // Chain: thrown straight out and pulled back in -- pierces on BOTH legs.
    'chain': {
      key: 'chain', name: 'CHAIN', family: 'chain', weight: 12,
      maxLevel: 8,
      baseDamage: 30, damagePerLevel: 13,          // per leg, 30 -> 121
      baseReach: 210, reachDeltaPerLevel: 22,      // 210 -> 364 throw distance
      baseCooldown: 0.9, cooldownDeltaPerLevel: -0.045,
      legGap: 0.3,                                 // seconds between the two legs
      knockback: 120,
      pickScore: 10,                                // autoplay: two-leg pierce clears crowds
    },
    // ---- ROUND 3: defensive & area weapons ----
    // Banner: a banner that ORBITS the player, sweeping and knocking back anything it touches.
    'banner': {
      key: 'banner', name: 'BANNER', family: 'banner', weight: 8,
      maxLevel: 8,
      baseDamage: 22, damagePerLevel: 7,           // per sweep, 22 -> 70
      orbitRadius: 52, orbitDeltaPerLevel: 6,      // 52 -> 94
      orbitSpeed: 3.0,                             // radians/sec (constant spin)
      orbitWidth: 26,                              // hit band around the orbit circle
      tick: 3.0,                                   // sweeps per second
      knockback: 190,                              // big shove on each sweep
      baseCooldown: 1.0,
      pickScore: 6,                                 // autoplay: defensive orbit
    },
    // Megaphone: a CONSTANT damaging aura around the player; repels and staggers inside.
    'megaphone': {
      key: 'megaphone', name: 'MEGAPHONE', family: 'megaphone', weight: 8,
      maxLevel: 8,
      baseDamage: 11, damagePerLevel: 5,           // per aura tick, 11 -> 46
      auraRadius: 88, auraDeltaPerLevel: 10,       // 88 -> 158
      tick: 4.0,                                   // ticks per second
      repel: 230,                                  // outward shove per tick
      stagger: 0.5,                                // brief slow on each tick
      baseCooldown: 1.0,
      pickScore: 5,                                 // autoplay: aura sustain
    },
    // Paint bomb: lobbed; splats into paint zones at RANDOM nearby points that slow enemies.
    'paint': {
      key: 'paint', name: 'PAINT BOMB', family: 'paint', weight: 8,
      maxLevel: 8,
      baseDamage: 3, damagePerLevel: 2,            // per zone tick, 3 -> 19
      splats: 3,                                   // zones per throw
      splatRadius: 44, splatDeltaPerLevel: 6,      // 44 -> 88
      zoneLife: 4.0, zoneLifeDeltaPerLevel: 0.5,   // 4.0 -> 9.0 s
      slow: 0.45, slowDeltaPerLevel: 0.03,         // 45% -> 69% slow
      slowDur: 1.6,                                // refresh interval inside a zone
      baseRange: 200, rangeDeltaPerLevel: 12,
      baseCooldown: 1.9, cooldownDeltaPerLevel: -0.08,
      pickScore: 4,                                 // autoplay: slow/control, low damage
    },
    // Smoke grenade: lobbed; leaves a defensive cloud that makes enemies lose targeting.
    'smoke': {
      key: 'smoke', name: 'SMOKE GRENADE', family: 'smoke', weight: 8,
      maxLevel: 8,
      radius: 66, radiusDeltaPerLevel: 8,          // 66 -> 122
      life: 4.5, lifeDeltaPerLevel: 0.7,           // 4.5 -> 10.5 s
      baseRange: 240, rangeDeltaPerLevel: 14,
      baseCooldown: 3.6, cooldownDeltaPerLevel: -0.18,
      pickScore: 1,                                 // autoplay: purely defensive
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
      key: 'troll', name: 'Troll', shape: 'troll', swarm: true, swarmCount: 3,
      hp: 12, speed: 150, damage: 2, radius: 9, xp: 2,
      color: '#3f6a42', accent: '#10140f', contactCD: 0.7, hitCD: 0.6,
    },
    // ---- ROUND 3: support / ranged / blockade enemies ----
    // Suit: tanky, no attack of its own, but buffs the damage & speed of nearby foes.
    // Keep the buff modest (1.2x) -- 1.35x compounded with the pool cap was fatal.
    suit: {
      key: 'suit', name: 'Suit', shape: 'suit', suit: true,
      hp: 160, speed: 46, damage: 0, radius: 19, xp: 18,
      color: '#262a34', accent: '#0e0f14', contactCD: 999, hitCD: 999,
      buff: { radius: 160, dmg: 1.2, speed: 1.15 },
    },
    // Propagandist: stays back and fires projectiles that DEBUFF the player's weapons.
    propagandist: {
      key: 'propagandist', name: 'Propagandist', shape: 'prop', ranged: true,
      hp: 32, speed: 66, damage: 3, radius: 15, xp: 12,
      color: '#5a2f5a', accent: '#141018', contactCD: 1.1, hitCD: 1.3,
      fireCD: 2.6, fireRange: 320, projSpeed: 300, projDmg: 5,
      debuffDmg: 0.25, debuffDur: 3.5,
    },
    // Kettle: a stationary blockade that does not chase; it physically blocks movement.
    kettle: {
      key: 'kettle', name: 'Kettle', shape: 'turret', kettle: true,
      hp: 70, speed: 0, damage: 8, radius: 20, xp: 10,
      color: '#7a7f8a', accent: '#1a1c20', contactCD: 0.9, hitCD: 1.2,
    },
  };

  // ===================== WAVES (procedural, rising) =====================
  // Waves are a breathing cycle: a burst at the start, then a steady trickle,
  // and the wave advances once the pool drains to advanceThreshold of the cap.
  // Rising comp + hpMul/speedMul ramp the difficulty as waves go.
  function waveComp(i) {
    const c = { skinhead: 10 };
    if (i >= 2) c.torchbearer = Math.min(5, Math.round(2 + i * 0.35));
    if (i >= 3) c.troll = Math.min(7, Math.round(2 + i * 0.45));
    // Round 3 additions join the rotation a few waves in, at modest weights.
    // Staggered late (suit 5 / prop 7 / kettle 8) so they never stack in one wave
    // while the pool is still climbing -- stacking them at wave 6 was fatal.
    if (i >= 5) c.suit = Math.min(3, 1 + Math.floor((i - 5) / 6));
    if (i >= 7) c.propagandist = Math.min(4, 1 + Math.floor((i - 7) / 5));
    if (i >= 8) c.kettle = Math.min(2, 1 + Math.floor((i - 8) / 6));
    return c;
  }
  const WAVES = [];
  for (let i = 1; i <= 40; i++) {
    WAVES.push({
      index: i,
      duration: 11,                                   // fixed wave length; difficulty ramps via comp/hp/speed
      burst: 1 + Math.floor(i / 3),
      interval: 0.7,                                 // steady trickle (round-2 value; 0.85 throttled XP)
      advanceThreshold: 0.2,                          // pool <= 20% of cap -> fast-forward next wave
      hpMul: 1 + (i - 1) * 0.05 + Math.sqrt(i - 1) * 0.09,
      speedMul: 1 + (i - 1) * 0.03,
      bossEvery: 0,
      comp: waveComp(i),
    });
  }

  // ===================== XP curve =====================
  // Steep curve so the bot reaches high levels fast (more weapon levels +
  // survivability picks per unit time). This outpaces the rising R3 pool.
  const XP_PER_LEVEL = [];
  for (let l = 1; l <= 40; l++) {
    XP_PER_LEVEL.push(10 + Math.floor(l * l * 1.1 + l * 4));
  }

  // ===================== NON-WEAPON UPGRADE CHOICES =====================
  // Offered alongside the weapon choices (new weapon / +1 to an owned weapon).
  // Round 5: six new passive items (toecaps/shoes/mask/group/adrenaline/spray)
  // join the offer table. They are also the halves of the R5 evolutions —
  // EVOLUTIONS below pairs each with a maxed weapon and a chest.
  const EXTRA_UPGRADES = [
    { key: 'medkit', kind: 'medkit', name: 'MEDKIT: HEAL 100', weight: 14 },
    { key: 'vitals', kind: 'vitals', name: 'VITALS: +40 MAX HP', weight: 10 },
    { key: 'armor', kind: 'armor', name: 'ARMOR: -20% CONTACT DMG', weight: 12 },
    { key: 'speed', kind: 'speed', name: 'SWIFT FEET: +18% SPEED', weight: 10 },
    // ---- ROUND 5 passives ----
    { key: 'toecaps',  kind: 'toecaps',   name: 'STEEL TOECAPS: +18% DMG',  weight: 8 },
    { key: 'shoes',    kind: 'shoes',     name: 'RUNNING SHOES: +15% SPEED', weight: 7 },
    { key: 'mask',     kind: 'mask',      name: 'BLACK BLOC MASK: +ARMOR, SLOWER ACQUIRE', weight: 10 },
    { key: 'group',    kind: 'group',     name: 'AFFINITY GROUP: +1 PROJECTILE', weight: 8 },
    { key: 'adrenaline', kind: 'adrenaline', name: 'ADRENALINE: -12% COOLDOWN', weight: 8 },
    { key: 'spray',    kind: 'spray',     name: 'SPRAY PAINT: +20% AREA',  weight: 7 },
  ];

  // ===================== EVOLUTIONS (Round 5) =====================
  // Each evolution is triggered by: (a) the listed weapon is at max level,
  // (b) the listed passive is held at least once, (c) a chest is picked up.
  // The weapon is then replaced with a much stronger behaviour (see game.js).
  const EVOLUTIONS = {
    'baseball-bat:toecaps':   { name: 'SWEEP',             weapon: 'baseball-bat',   passive: 'toecaps'   },
    'molotov:spray':          { name: 'FIREWALL',          weapon: 'molotov',        passive: 'spray'     },
    'banner:group':           { name: 'BLOC FORMATION',    weapon: 'banner',         passive: 'group'     },
    'megaphone:adrenaline':   { name: 'SOUND CANNON',      weapon: 'megaphone',      passive: 'adrenaline'},
    'solidarity-bloc:mask':   { name: 'MASS MOBILISATION', weapon: 'solidarity-bloc',passive: 'mask'      },
  };

  // ===================== ENEMY ELITES (Round 5) =====================
  // Elites spawn occasionally in place of a regular enemy; they are bigger,
  // tankier and drop a chest on death (chests unlock evolutions).
  const ELITE = {
    fromWave: 4,          // elites appear from wave 4 onward
    chance: 0.10,         // chance to upgrade a normal spawn into an elite
    hpMul: 4.0,           // extra HP multiplier applied on top of wave hpMul
    speedMul: 0.7,        // a bit slower (heavier)
    radiusMul: 1.7,       // visibly larger body
    damageMul: 1.8,       // heavier hits
    xpMul: 6,             // fat XP reward
    chestChance: 0.85,    // chance an elite drops a chest when killed
  };

  // ===================== SOLIDARITY BLOC (Round 5) =====================
  // Ally-summoning weapon (the base for the Mass Mobilisation evolution).
  // Each summon has a finite lifetime; the evolved version sets `permanent`
  // (allyLife 9999) so allies stop expiring.
  Object.assign(WEAPONS, {
    'solidarity-bloc': {
      key: 'solidarity-bloc', name: 'SOLIDARITY BLOC', family: 'solidarity', weight: 5,
      maxLevel: 8,
      perAllDmg: 9, perAllDmgDeltaPerLevel: 3,        // per living ally per tick
      tick: 2.5, tickDeltaPerLevel: 0.15,             // ticks per second per ally
      summonInterval: 3.2, summonIntervalDeltaPerLevel: -0.2, // new-ally cadence
      maxAllies: 5, maxAlliesDeltaPerLevel: 1,       // alive cap, 5 -> 13
      allyLife: 12, allyLifeDeltaPerLevel: 1.5,      // base lifetime of one ally (s)
      allyRange: 220, allyRangeDeltaPerLevel: 18,    // how far an ally fights
      allyRadius: 14,
      baseDamage: 0,                                  // damage is computed per-ally
      baseCooldown: 1.0,
      pickScore: 4,                                    // support, not a primary DPS
    },
  });

  // ===================== R5 EVOLVED WEAPONS =====================
  // The five evolutions. Each is a NEW weapon that replaces its source the
  // moment the player opens a chest while holding source(max) + the passive.
  // The game code keys off `family` to drive the evolved behaviour; stats use
  // the *DeltaPerLevel naming that lerpStat() in game.js reads for scaling.
  Object.assign(WEAPONS, {
    // SWEEP: a very wide, fast melee arc that STUNS everything it touches.
    'sweep': {
      key: 'sweep', name: 'SWEEP', family: 'sweep', weight: 0,
      maxLevel: 8,
      baseDamage: 40, baseDamageDeltaPerLevel: 12,
      baseReach: 150, baseReachDeltaPerLevel: 12,
      arcDegrees: 230, arcDegreesDeltaPerLevel: 8,   // nearly a full circle
      baseCooldown: 0.42, baseCooldownDeltaPerLevel: -0.02,
      knockback: 200,
      stun: 1.3, stunDeltaPerLevel: 0.05,             // seconds of stun per hit
      pickScore: 0,
    },
    // FIREWALL: a burning line that fires straight ahead, leaving a row of
    // long-lived fire zones that damage and slow.
    'firewall': {
      key: 'firewall', name: 'FIREWALL', family: 'firewall', weight: 0,
      maxLevel: 8,
      baseDamage: 16, baseDamageDeltaPerLevel: 7,
      baseRange: 260, baseRangeDeltaPerLevel: 22,     // how far the line reaches
      baseCooldown: 1.3, baseCooldownDeltaPerLevel: -0.06,
      fireRadius: 46, fireRadiusDeltaPerLevel: 4,     // radius of each fire segment
      fireLife: 2.6, fireLifeDeltaPerLevel: 0.2,      // how long the fire burns
      slow: 0.5,                                       // fire slows enemies
      pickScore: 0,
    },
    // BLOC FORMATION: several banners orbit the player at once, all sweeping.
    'bloc-formation': {
      key: 'bloc-formation', name: 'BLOC FORMATION', family: 'bloc-formation', weight: 0,
      maxLevel: 8,
      baseDamage: 18, baseDamageDeltaPerLevel: 6,
      orbitRadius: 64, orbitRadiusDeltaPerLevel: 6,
      orbitCount: 5,                                    // several orbiting banners
      orbitSpeed: 3.4,
      orbitWidth: 30,
      tick: 3.2,
      knockback: 150,
      pickScore: 0,
    },
    // SOUND CANNON: a much larger aura that HARD-staggers everything inside.
    'sound-cannon': {
      key: 'sound-cannon', name: 'SOUND CANNON', family: 'sound-cannon', weight: 0,
      maxLevel: 8,
      baseDamage: 26, baseDamageDeltaPerLevel: 10,
      auraRadius: 300, auraRadiusDeltaPerLevel: 14,    // huge aura
      tick: 3.0,
      repel: 320,
      stagger: 1.6, staggerDeltaPerLevel: 0.05,        // hard stagger per tick
      pickScore: 0,
    },
    // MASS MOBILISATION: the solidarity-bloc, but allies never expire.
    'mass-mob': {
      key: 'mass-mob', name: 'MASS MOBILISATION', family: 'solidarity', weight: 0,
      maxLevel: 8,
      perAllDmg: 13, perAllDmgDeltaPerLevel: 4,
      tick: 2.5, tickDeltaPerLevel: 0.15,
      summonInterval: 2.8, summonIntervalDeltaPerLevel: -0.2,
      maxAllies: 12, maxAlliesDeltaPerLevel: 1,
      allyLife: 9999,                                  // permanent: never expires
      allyRange: 240, allyRangeDeltaPerLevel: 18,
      allyRadius: 14,
      baseDamage: 0,
      baseCooldown: 1.0,
      permanent: true,                                  // consumed by updateSolidarity
      pickScore: 0,
    },
  });

  window.GAME_DATA = {
    WEAPONS,
    ENEMIES,
    WAVES,
    XP_PER_LEVEL,
    EXTRA_UPGRADES,
    MAX_WEAPON_LEVEL: 8,
    EVOLUTIONS,
    ELITE,
  };
})();
