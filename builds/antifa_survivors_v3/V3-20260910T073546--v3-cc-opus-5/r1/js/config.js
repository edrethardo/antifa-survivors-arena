/* config.js -- ALL declared game data lives here.
 *
 * Everything the simulation does is driven by these plain-object tables:
 * weapons, passives, enemies, waves, upgrades. Adding content means adding a
 * row here, never a branch in the systems code. Each weapon row names a
 * `family` which maps to one generic behaviour implementation in weapons.js;
 * each enemy row names a `behavior` which maps to one in entities.js.
 */
(function (root) {
  'use strict';

  var CONFIG = {

    version: 1,

    /* ---------------------------------------------------------------- player */
    player: {
      name: 'Black bloc',
      maxHp: 100,
      speed: 132,            // world units / second
      radius: 11,
      pickupRadius: 112,     // xp magnet
      regen: 0,              // hp / second (upgradeable)
      armour: 0,             // flat damage reduction
      iframes: 0.52,         // seconds of invulnerability after being hit
      startWeapons: ['bat'],
      maxWeaponLevel: 8
    },

    /* Global multipliers the player accumulates. Weapon stats are resolved as
       base + per-level bonuses, then scaled by these. Passives (later round)
       write into exactly the same fields. */
    modDefaults: {
      damage: 1,
      cooldown: 1,
      area: 1,
      speed: 1,          // projectile speed
      duration: 1,
      amount: 0,         // additive extra projectiles/swings
      moveSpeed: 1,
      might: 1
    },

    /* --------------------------------------------------------------- weapons */
    /* base stats are level 1. `levels[i]` is what you gain going to level i+2,
       expressed as additive deltas on the base stat block. */
    weapons: [
      {
        id: 'bat',
        name: 'Baseball bat',
        family: 'melee_arc',
        tagline: 'Whip',
        desc: 'Swings a wide melee arc at whoever is closest. Knocks them back.',
        colour: '#d8cfc0',
        base: {
          damage: 24,
          cooldown: 0.68,
          area: 104,         // reach of the arc
          arc: 2.30,         // radians of the cone
          aim: 'nearest',    // Weapons.AIM rule: swing at the closest target
          knockback: 260,
          amount: 1,         // number of swings per activation
          duration: 0.2,     // how long the swing visual/hitbox lives
          pierce: 99
        },
        levels: [
          { amount: 1, cooldown: -0.04, desc: '+1 swing, covers your other side' },
          { damage: 7, desc: '+7 damage' },
          { damage: 7, area: 8, desc: '+7 damage, +8 area' },
          { cooldown: -0.09, desc: '-0.09s cooldown' },
          { damage: 8, knockback: 60, desc: '+8 damage, +knockback' },
          { amount: 1, area: 10, desc: '+1 swing, +10 area' },
          { damage: 10, cooldown: -0.06, arc: 0.25, desc: '+10 damage, wider arc' }
        ]
      }
    ],

    /* -------------------------------------------------------------- passives */
    /* (introduced in a later round -- table kept here so the upgrade system
       already reads from it) */
    passives: [],

    /* --------------------------------------------------------------- enemies */
    enemies: [
      {
        id: 'goon',
        name: 'Skinhead goon',
        behavior: 'chase',
        hp: 20,
        speed: 90,
        damage: 6,
        radius: 12,
        mass: 1,
        xp: 1,
        contactCooldown: 0.7,
        knockbackResist: 0,
        sprite: 'goon',
        palette: { jacket: '#2b56a8', trim: '#e8e8ec', skin: '#d9a889', boots: '#151517' }
      }
    ],

    /* ------------------------------------------------------------ difficulty */
    /* enemy stats scale with elapsed run time */
    difficulty: {
      hpPerMinute: 0.34,      // +34% base hp each minute
      speedPerMinute: 0.045,
      damagePerMinute: 0.16,
      xpPerMinute: 0.10,
      enemyCap: 260
    },

    /* -------------------------------------------------------------- spawning */
    /* Wave-shooter staple: bias some batches into the arc the player is
       running toward, so fleeing in a straight line meets resistance instead
       of building an untouchable conga line behind you. */
    spawnBias: {
      forwardChance: 0.62,   // fraction of batches aimed ahead of the player
      forwardArc: 1.7,       // radians of jitter around the heading
      minSpeed: 12           // below this the player counts as stationary
    },

    /* The wave table: the row with the greatest `t` <= elapsed is active.
       `pool` is a weighted list of enemy ids. Rising density is just rising
       batch size and falling interval. */
    waves: [
      { t: 0,   interval: 1.50, batch: 2,  pool: [{ id: 'goon', w: 1 }] },
      { t: 25,  interval: 1.45, batch: 3,  pool: [{ id: 'goon', w: 1 }] },
      { t: 55,  interval: 1.35, batch: 3,  pool: [{ id: 'goon', w: 1 }] },
      { t: 90,  interval: 1.25, batch: 4,  pool: [{ id: 'goon', w: 1 }] },
      { t: 130, interval: 1.15, batch: 4,  pool: [{ id: 'goon', w: 1 }] },
      { t: 175, interval: 1.05, batch: 5,  pool: [{ id: 'goon', w: 1 }] },
      { t: 225, interval: 0.95, batch: 6,  pool: [{ id: 'goon', w: 1 }] },
      { t: 280, interval: 0.85, batch: 7,  pool: [{ id: 'goon', w: 1 }] },
      { t: 340, interval: 0.75, batch: 8,  pool: [{ id: 'goon', w: 1 }] },
      { t: 400, interval: 0.68, batch: 10, pool: [{ id: 'goon', w: 1 }] }
    ],

    /* ------------------------------------------------------------- levelling */
    xp: {
      /* xp required to go from level n to n+1 */
      curve: function (level) { return Math.floor(5 + level * 4 + level * level * 0.6); },
      choices: 3,
      /* A gem this old homes in from any distance. Without it a player who
         keeps running in one direction never levels, because the drops are
         always behind them. */
      vacuumAfter: 7.0
    },

    /* -------------------------------------------------------------- upgrades */
    /* Non-weapon upgrades. `apply(game)` mutates player state. `weight` feeds
       both the offer roll and the autoplay preference table. `max` caps stacks. */
    upgrades: [
      {
        id: 'grit', name: 'Grit', kind: 'stat', max: 5, weight: 1.0,
        desc: '+20 max HP, heal 20',
        icon: 'heart',
        apply: function (g) { g.player.maxHp += 20; g.player.hp = Math.min(g.player.maxHp, g.player.hp + 20); }
      },
      {
        id: 'firstaid', name: 'First aid', kind: 'stat', max: 99, weight: 0.7,
        desc: 'Restore 40 HP now',
        icon: 'cross',
        repeatable: true,
        apply: function (g) { g.player.hp = Math.min(g.player.maxHp, g.player.hp + 40); }
      },
      {
        id: 'streetsense', name: 'Street sense', kind: 'stat', max: 4, weight: 0.9,
        desc: '+8% move speed',
        icon: 'boot',
        apply: function (g) { g.player.mods.moveSpeed += 0.08; }
      },
      {
        id: 'anger', name: 'Anger', kind: 'stat', max: 5, weight: 1.0,
        desc: '+10% damage',
        icon: 'fist',
        apply: function (g) { g.player.mods.damage += 0.10; }
      },
      {
        id: 'magnet', name: 'Wider net', kind: 'stat', max: 3, weight: 0.6,
        desc: '+30% pickup radius',
        icon: 'magnet',
        apply: function (g) { g.player.pickupRadius *= 1.3; }
      }
    ],

    /* -------------------------------------------------- autoplay weight table */
    /* The scripted policy scores each offered card. Higher = preferred.
       Unknown ids fall back to `default`. */
    autoplayWeights: {
      default: 1.0,
      byId: {
        bat: 3.2,
        anger: 2.0,
        grit: 1.5,
        streetsense: 1.4,
        magnet: 0.8,
        firstaid: 0.5
      },
      /* first aid becomes attractive when hurt; handled in autoplay.js */
      lowHpBoost: { firstaid: 6.0, grit: 3.0 }
    },

    /* ----------------------------------------------------------------- theme */
    theme: {
      bg: '#141418',
      road: '#1b1b21',
      line: '#2a2a33',
      red: '#d0202a',
      black: '#0d0d10',
      white: '#f2f2f0',
      xp: '#39c0d8',
      hp: '#d0202a',
      enemyBlue: '#2b56a8'
    }
  };

  /* --- derived lookup tables ------------------------------------------- */
  CONFIG.weaponById = {};
  CONFIG.weapons.forEach(function (w) { CONFIG.weaponById[w.id] = w; });
  CONFIG.enemyById = {};
  CONFIG.enemies.forEach(function (e) { CONFIG.enemyById[e.id] = e; });
  CONFIG.passiveById = {};
  CONFIG.passives.forEach(function (p) { CONFIG.passiveById[p.id] = p; });
  CONFIG.upgradeById = {};
  CONFIG.upgrades.forEach(function (u) { CONFIG.upgradeById[u.id] = u; });

  root.CONFIG = CONFIG;
})(window);
