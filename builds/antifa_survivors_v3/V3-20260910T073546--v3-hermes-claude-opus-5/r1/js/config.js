/* Antifa Survivors - declared game data.
 *
 * Everything the systems consume lives here as plain objects. Adding a weapon,
 * an enemy or an upgrade means adding a row, never touching a system.
 *
 * Weapon rows:
 *   family    -> key into WEAPON_FAMILIES (js/weapons.js); the behaviour code
 *   base      -> level 1 stats
 *   levels    -> deltas applied at levels 2..8 (numeric keys add, strings set)
 * Enemy rows:
 *   sprite    -> key into SPRITES (js/sprites.js)
 *   ai        -> key into ENEMY_AI (js/game.js)
 */
(function (global) {
  'use strict';

  var CONFIG = {
    version: 1,

    player: {
      maxHp: 100,
      speed: 132,
      radius: 12,
      pickupRadius: 58,
      magnetSpeed: 420,
      invuln: 0.30,          // i-frames after a hit
      startWeapon: 'bat'
    },

    progression: {
      xpBase: 4,             // xp to reach level 2
      xpGrowth: 1.21,        // multiplied per level
      xpFlat: 3,             // plus this per level
      maxWeapons: 6,
      maxPassives: 6,
      upgradeChoices: 3,
      autoPickAfter: 12      // unattended safety: modal never stalls a run forever
    },

    /* ---------------------------------------------------------------- weapons */
    weapons: [
      {
        id: 'bat',
        name: 'Baseball bat',
        family: 'melee_arc',
        starting: true,
        icon: 'bat',
        desc: 'Swings a wide melee arc where you face. Knocks them back.',
        maxLevel: 8,
        base: {
          cooldown: 0.80,
          damage: 15,
          area: 1.0,
          arc: 1.85,          // radians of the swing
          range: 78,
          knockback: 235,
          amount: 1,          // swings per activation
          duration: 0.18
        },
        levels: [
          { damage: 7, desc: '+7 damage' },
          { area: 0.18, arc: 0.22, desc: '+18% area, wider arc' },
          { cooldown: -0.11, desc: '-0.11s cooldown' },
          { damage: 9, knockback: 60, desc: '+9 damage, +knockback' },
          { amount: 1, desc: '+1 swing' },
          { area: 0.2, arc: 0.25, desc: '+20% area, wider arc' },
          { damage: 14, cooldown: -0.09, desc: '+14 damage, -0.09s cooldown' }
        ]
      }
    ],

    /* --------------------------------------------------------------- passives */
    /* Declared now, granted from the round that introduces them. */
    passives: [],

    /* ---------------------------------------------------------------- enemies */
    enemies: [
      {
        id: 'goon',
        name: 'Skinhead goon',
        sprite: 'goon',
        ai: 'chase',
        hp: 22,
        speed: 63,
        damage: 9,
        radius: 11,
        mass: 1.0,
        xp: 1,
        attackCd: 0.65,
        knockbackResist: 0.0,
        color: '#2f6fb0'
      }
    ],

    /* ------------------------------------------------------------------ waves */
    /* Rows are read in order; the last row whose `t` has passed is active.
     * interval  -> seconds between spawn pulses
     * count     -> enemies per pulse
     * types     -> weighted table of enemy ids
     * cap       -> soft ceiling of live hostiles                             */
    waves: [
      { t: 0,   interval: 1.55, count: 2,  cap: 45,  types: [{ id: 'goon', weight: 1 }] },
      { t: 20,  interval: 1.30, count: 3,  cap: 60,  types: [{ id: 'goon', weight: 1 }] },
      { t: 45,  interval: 1.10, count: 4,  cap: 80,  types: [{ id: 'goon', weight: 1 }] },
      { t: 75,  interval: 0.95, count: 5,  cap: 100, types: [{ id: 'goon', weight: 1 }] },
      { t: 110, interval: 0.85, count: 6,  cap: 125, types: [{ id: 'goon', weight: 1 }] },
      { t: 150, interval: 0.75, count: 7,  cap: 150, types: [{ id: 'goon', weight: 1 }] },
      { t: 200, interval: 0.65, count: 8,  cap: 175, types: [{ id: 'goon', weight: 1 }] },
      { t: 260, interval: 0.55, count: 10, cap: 200, types: [{ id: 'goon', weight: 1 }] }
    ],

    /* enemy stat scaling over a run */
    scaling: {
      hpPerMinute: 0.40,      // +40% base hp per minute elapsed
      damagePerMinute: 0.12,
      speedPerMinute: 0.03,
      speedCap: 1.35
    },

    /* --------------------------------------------------------------- upgrades */
    /* Generic (non-weapon, non-passive) level-up rows. Weapon and passive rows
     * are generated from the tables above by the upgrade system.            */
    genericUpgrades: [
      {
        id: 'vitality', name: 'Solidarity kitchen', kind: 'stat', repeatable: true,
        desc: '+20 max HP, heal 20', weight: 0.9,
        apply: function (g) { g.player.maxHp += 20; g.player.hp = Math.min(g.player.maxHp, g.player.hp + 20); }
      },
      {
        id: 'firstaid', name: 'Street medic', kind: 'stat', repeatable: true,
        desc: 'Heal 45 HP', weight: 0.7,
        available: function (g) { return g.player.hp < g.player.maxHp * 0.75; },
        apply: function (g) { g.player.hp = Math.min(g.player.maxHp, g.player.hp + 45); }
      },
      {
        id: 'magnet', name: 'Wider net', kind: 'stat', repeatable: true,
        desc: '+25% pickup radius', weight: 0.5,
        apply: function (g) { g.player.pickupRadius *= 1.25; }
      }
    ],

    /* --------------------------------------------------------------- autoplay */
    autoplay: {
      startDelay: 0.55,        // seconds on the title screen before self-start
      decisionRate: 0.06,      // seconds between steering re-evaluations
      pickDelay: 0.45,         // seconds before it takes a level-up choice
      threatRadius: 190,
      dangerRadius: 46,
      engageRange: 70,         // keeps hostiles inside melee band instead of outrunning them
      engageWeight: 1.1,
      engageMaxCrowd: 5,       // stop pushing in once this many are close
      loiterSpeed: 0.42,       // throttle when nothing is dangerously close
      kiteWeight: 1.0,
      clusterWeight: 1.35,
      pickupWeight: 0.95,
      rangedPriority: 2.2,     // extra threat weight for ranged archetypes
      /* upgrade weight table, matched by id then by kind */
      weights: {
        byId: {},
        byKind: { weapon_new: 3.0, weapon_up: 2.2, passive_new: 2.6, passive_up: 1.8, stat: 1.0 }
      }
    },

    ui: {
      hudHeight: 54,
      colors: {
        red: '#e0202a',
        black: '#111114',
        blue: '#2f6fb0',
        bg: '#17171d',
        grid: '#20202a',
        text: '#f2f2f2',
        xp: '#e8d24a',
        hp: '#d8232f'
      }
    }
  };

  global.CONFIG = CONFIG;
})(window);
