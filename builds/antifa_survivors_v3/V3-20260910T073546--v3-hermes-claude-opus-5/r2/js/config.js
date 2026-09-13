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
      autoPickAfter: 7       // unattended safety: modal never stalls a run forever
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
      },
      {
        id: 'brick',
        name: 'Brick',
        family: 'seek_projectile',
        icon: 'brick',
        desc: 'Throws a brick at the nearest fash. Auto-targets.',
        maxLevel: 8,
        base: {
          cooldown: 1.15,
          damage: 18,
          area: 1.0,
          speed: 320,
          amount: 1,
          pierce: 0,
          homing: 2.2,
          seekRange: 520,
          ttl: 2.0,
          knockback: 90
        },
        levels: [
          { amount: 1, desc: '+1 brick' },
          { damage: 8, desc: '+8 damage' },
          { cooldown: -0.16, desc: '-0.16s cooldown' },
          { amount: 1, desc: '+1 brick' },
          { pierce: 1, damage: 6, desc: 'pierces 1 more, +6 damage' },
          { cooldown: -0.15, speed: 60, desc: '-0.15s cooldown, faster throw' },
          { amount: 1, damage: 12, desc: '+1 brick, +12 damage' }
        ]
      },
      {
        id: 'molotov',
        name: 'Molotov cocktail',
        family: 'lob_pool',
        icon: 'molotov',
        desc: 'Lobbed, shatters into a burning pool. Damage over time.',
        maxLevel: 8,
        base: {
          cooldown: 3.0,
          damage: 0,
          impactDamage: 10,
          tickDamage: 7,
          tickRate: 0.28,
          duration: 3.6,
          poolRadius: 46,
          throwRange: 210,
          speed: 300,
          seekRange: 460,
          area: 1.0,
          amount: 1
        },
        levels: [
          { tickDamage: 3, desc: '+3 burn damage' },
          { amount: 1, desc: '+1 bottle' },
          { area: 0.2, poolRadius: 6, desc: '+20% pool size' },
          { duration: 1.2, desc: '+1.2s burn duration' },
          { cooldown: -0.55, desc: '-0.55s cooldown' },
          { amount: 1, tickDamage: 3, desc: '+1 bottle, +3 burn damage' },
          { area: 0.25, tickDamage: 5, duration: 1.0, desc: '+25% size, +5 burn, longer' }
        ]
      },
      {
        id: 'chain',
        name: 'Chain',
        family: 'boomerang',
        icon: 'chain',
        desc: 'Thrown out and back. Pierces everything on both legs.',
        maxLevel: 8,
        base: {
          cooldown: 2.1,
          damage: 20,
          area: 1.0,
          speed: 430,
          returnSpeed: 380,
          reachTime: 0.42,
          duration: 3.0,
          amount: 1,
          knockback: 110,
          seekRange: 520
        },
        levels: [
          { damage: 8, desc: '+8 damage' },
          { amount: 1, desc: '+1 chain' },
          { cooldown: -0.3, desc: '-0.3s cooldown' },
          { reachTime: 0.14, speed: 50, desc: 'flies further' },
          { amount: 1, damage: 8, desc: '+1 chain, +8 damage' },
          { cooldown: -0.28, returnSpeed: 70, desc: '-0.28s cooldown, snaps back' },
          { amount: 1, damage: 14, area: 0.2, desc: '+1 chain, +14 damage, bigger' }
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
      },
      {
        id: 'torchbearer',
        name: 'Torchbearer',
        sprite: 'torchbearer',
        ai: 'formation',
        hp: 46,
        speed: 38,
        damage: 13,
        radius: 13,
        mass: 1.6,
        xp: 2,
        attackCd: 0.9,
        knockbackResist: 0.45,
        color: '#2a4f7c'
      },
      {
        id: 'troll',
        name: 'Troll',
        sprite: 'troll',
        ai: 'swarm',
        hp: 8,
        speed: 96,
        damage: 4,
        radius: 7,
        mass: 0.4,
        xp: 1,
        attackCd: 0.45,
        knockbackResist: 0.0,
        swarm: 6,            // spawn multiplier: trolls arrive in packs
        color: '#3b6ea8'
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
      { t: 18,  interval: 1.35, count: 3,  cap: 60,  types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 1 }] },
      { t: 38,  interval: 1.20, count: 3,  cap: 70,  types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 2 }, { id: 'torchbearer', weight: 1 }] },
      { t: 62,  interval: 1.05, count: 4,  cap: 85,  types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 2 }, { id: 'torchbearer', weight: 2 }] },
      { t: 92,  interval: 0.92, count: 5,  cap: 105, types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 3 }, { id: 'torchbearer', weight: 2 }] },
      { t: 128, interval: 0.82, count: 6,  cap: 125, types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 3 }, { id: 'torchbearer', weight: 3 }] },
      { t: 168, interval: 0.72, count: 7,  cap: 150, types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 3 }, { id: 'torchbearer', weight: 3 }] },
      { t: 215, interval: 0.62, count: 8,  cap: 175, types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 4 }, { id: 'torchbearer', weight: 3 }] },
      { t: 270, interval: 0.54, count: 10, cap: 200, types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 4 }, { id: 'torchbearer', weight: 4 }] }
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
        byId: {
          /* Ranged and zone coverage matter more to a kiting policy than a
           * second melee option, so they are weighted above the generic kind. */
          w_brick: 3.4,
          w_molotov: 3.0,
          w_chain: 2.8,
          w_bat: 1.6,
          vitality: 1.3,
          firstaid: 1.1,
          magnet: 0.8
        },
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
