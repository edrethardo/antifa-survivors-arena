/*
 * Antifa Survivors — declared game data.
 *
 * Weapons, enemies and upgrades are DATA: plain objects consumed by the
 * generic systems in game.js (the DungeonEngine "assets/config" pattern).
 * Adding a weapon/enemy/passive/evolution later means editing this file,
 * not the systems. All values in world units (pixels) / seconds / hits.
 */
(function () {
  'use strict';

  const WEAPONS = {
    'baseball-bat': {
      key: 'baseball-bat',
      name: 'Baseball bat',
      family: 'whip',
      desc: 'A whirling arc that swings where you face. Knockback, short cooldown.',
      startLevel: 1,
      maxLevel: 8,
      startCooldown: 0.42,
      cooldownDelta: -0.045,
      baseDamage: 30,
      damagePerLevel: 9,
      arcDegrees: 118,
      arcDeltaPerLevel: 7,
      reachDeltaPerLevel: 5,
      knockback: 95,
      baseReach: 92,
    },
  };

  const PASSIVES = {};

  const EVOLUTIONS = [];

  const ENEMIES = {
    'skinhead': {
      key: 'skinhead',
      name: 'Skinhead goon',
      role: 'melee',
      speed: 118,
      hp: 30,
      damage: 7,
      radius: 15,
      xp: 4,
      color: '#e8e3d8',
      accent: '#15161a',
      // how often this type can land a hit (seconds between strikes)
      attackCd: 0.8,
      // Wave-density dial: baseline spawn budget this type is allowed per wave.
      weight: 6,
    },
  };

  const BOSSES = [];

  /*
   * Difficulty curve: one entry per wave. wave.duration is seconds of that
   * wave; spawnInterval shrinks each wave (rising density); hpMul/speedMul/
   * dmgMul scale the enemy stats.
   */
  const WAVES = [];
  const WAVE_BASE_INTERVAL = 1.15;
  const WAVE_INTERVAL_STEP = 0.075;
  const WAVE_MIN_INTERVAL = 0.22;
  const WAVE_BASE_DUR = 13;
  for (let i = 1; i <= 40; i++) {
    WAVES.push({
      index: i,
      duration: Math.min(WAVE_BASE_DUR + i * 0.5, 26),
      interval: Math.max(WAVE_INTERVAL_STEP, WAVE_BASE_INTERVAL - (i - 1) * WAVE_INTERVAL_STEP),
      // hp scaling: sqrt keeps late waves challenging without an exponential wall
      hpMul: 1 + (i - 1) * 0.05 + Math.sqrt(i - 1) * 0.09,
      speedMul: 1 + (i - 1) * 0.03,
      dmgMul: 1 + (i - 1) * 0.03,
      burst: 1 + Math.floor(i / 3), // extra spawns at wave start
    });
  }

  const XP_PER_LEVEL = [0, 8, 24, 48, 78, 118, 170, 235, 315, 410, 520, 650, 800, 970, 1160, 1380, 1630, 1900, 2200, 2550];

  const UPGRADE_POOL = [
    { key: 'heal', name: 'Medkit', desc: 'Patch up your wounds. +55 HP now.', weight: 10, heal: 55, repeatable: true },
    { key: 'bat-lv', name: 'Harder swings', desc: 'Your bat does more damage and swings wider. +1 level.', weight: 22, weapon: 'baseball-bat', repeatable: true },
    { key: 'bat-cd', name: 'Warmer arm', desc: 'Your bat swings more often. −cooldown.', weight: 20, weapon: 'baseball-bat', stat: 'cdMult', amount: 0.92, repeatable: true },
    { key: 'shoes', name: 'Running shoes', desc: 'Move faster.', weight: 12, stat: 'speedMult', amount: 1.08, repeatable: true },
    { key: 'cap', name: 'Steel toecaps', desc: 'Hits hit harder. +damage.', weight: 12, stat: 'dmgMult', amount: 1.10, repeatable: true },
  ];

  window.GAME_DATA = {
    WEAPONS,
    PASSIVES,
    EVOLUTIONS,
    ENEMIES,
    BOSSES,
    WAVES,
    XP_PER_LEVEL,
    UPGRADE_POOL,
  };
})();
