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
      },

      {
        id: 'brick',
        name: 'Brick',
        family: 'projectile',
        tagline: 'Magic Wand',
        desc: 'Hurls a brick at the nearest fash. It picks its own target.',
        colour: '#a8493c',
        icon: 'brick',
        base: {
          damage: 19,
          cooldown: 1.10,
          amount: 1,         // bricks per throw
          speed: 340,        // world units / second
          area: 7,           // projectile radius
          pierce: 1,         // enemies hit before it breaks
          knockback: 150,
          duration: 1.5,     // seconds before it falls apart
          spread: 0.16,      // radians of scatter between multiple bricks
          aim: 'nearest',
          move: 'straight',
          sprite: 'brick'
        },
        levels: [
          { amount: 1, desc: '+1 brick' },
          { damage: 8, desc: '+8 damage' },
          { amount: 1, cooldown: -0.10, desc: '+1 brick, -0.10s cooldown' },
          { damage: 10, pierce: 1, desc: '+10 damage, +1 pierce' },
          { amount: 1, speed: 40, desc: '+1 brick, flies faster' },
          { damage: 13, cooldown: -0.12, desc: '+13 damage, -0.12s cooldown' },
          { amount: 1, pierce: 1, damage: 12, desc: '+1 brick, +1 pierce, +12 damage' }
        ]
      },

      {
        id: 'molotov',
        name: 'Molotov cocktail',
        family: 'lob',
        tagline: 'Fire Wand',
        desc: 'Thrown in an arc. Shatters into a pool of burning petrol.',
        colour: '#ff8a2b',
        icon: 'molotov',
        base: {
          damage: 12,        // impact
          dot: 13,           // damage per second inside the pool
          cooldown: 2.70,
          amount: 1,
          speed: 260,        // flight speed toward the landing point
          range: 240,        // how far it can be lobbed
          area: 54,          // pool radius
          duration: 3.4,     // pool lifetime
          tick: 0.40,        // seconds between burn ticks
          knockback: 60,
          spread: 0.55,
          aim: 'nearest',
          sprite: 'molotov'
        },
        levels: [
          { dot: 4, desc: '+4 burn per second' },
          { area: 10, duration: 0.4, desc: '+10 pool size, burns longer' },
          { amount: 1, desc: '+1 bottle' },
          { dot: 5, damage: 6, desc: '+5 burn, +6 impact' },
          { area: 10, cooldown: -0.30, desc: '+10 pool size, -0.30s cooldown' },
          { amount: 1, duration: 0.6, desc: '+1 bottle, burns longer' },
          { dot: 7, area: 12, cooldown: -0.30, desc: '+7 burn, bigger pool, faster' }
        ]
      },

      {
        id: 'chain',
        name: 'Chain',
        family: 'boomerang',
        tagline: 'Cross',
        desc: 'Whirls out and comes back, biting on the way out and the way home.',
        colour: '#b9bec8',
        icon: 'chain',
        base: {
          damage: 21,
          cooldown: 1.55,
          amount: 1,
          speed: 330,
          range: 200,        // how far out before it turns around
          area: 11,          // hit radius
          pierce: 99,        // passes through everything
          rehit: 0.42,       // seconds before the same target can be bitten again
          knockback: 110,
          duration: 3.0,     // safety expiry
          spread: 0.9,
          aim: 'nearest',
          sprite: 'chain'
        },
        levels: [
          { damage: 8, desc: '+8 damage' },
          { amount: 1, desc: '+1 chain' },
          { range: 45, speed: 30, desc: '+45 range, flies faster' },
          { damage: 10, rehit: -0.06, desc: '+10 damage, bites more often' },
          { amount: 1, cooldown: -0.15, desc: '+1 chain, -0.15s cooldown' },
          { damage: 12, area: 3, desc: '+12 damage, wider bite' },
          { amount: 1, range: 45, cooldown: -0.20, desc: '+1 chain, +45 range, faster' }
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
      },
      {
        /* Slow, heavy, and it keeps rank: torchbearers align their heading
           with the other torchbearers around them, so they arrive as a block
           rather than a trickle. */
        id: 'torch',
        name: 'Torchbearer',
        behavior: 'march',
        hp: 52,
        speed: 60,
        damage: 8,
        radius: 13,
        mass: 1.8,
        xp: 3,
        contactCooldown: 0.9,
        knockbackResist: 0.5,
        sprite: 'torch',
        march: { alignRadius: 88, align: 0.42 },
        palette: { jacket: '#39404e', trim: '#242a34', skin: '#d9a889', boots: '#151517', flame: '#ffae3b' }
      },
      {
        /* Tiny, fast, worthless alone -- spawns in bursts (see waves). */
        id: 'troll',
        name: 'Troll',
        behavior: 'swarm',
        hp: 9,
        speed: 158,
        damage: 3,
        radius: 7,
        mass: 0.35,
        xp: 1,
        contactCooldown: 0.65,
        knockbackResist: 0,
        sprite: 'troll',
        swarm: { weave: 2.6, amp: 0.42 },
        palette: { jacket: '#4b3f72', trim: '#8fd14f', skin: '#c9a184', boots: '#141418' }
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
      /* A pool entry may carry `burst`: that pick spawns a tight cluster of
         that many, which is how trolls arrive (swarms) without any special
         case in the spawner. */
      { t: 0,   interval: 1.50, batch: 2,  pool: [{ id: 'goon', w: 1 }] },
      { t: 25,  interval: 1.45, batch: 3,  pool: [{ id: 'goon', w: 1 }] },
      { t: 45,  interval: 1.40, batch: 3,  pool: [{ id: 'goon', w: 4 }, { id: 'troll', w: 2, burst: 3 }] },
      { t: 75,  interval: 1.30, batch: 3,  pool: [{ id: 'goon', w: 4 }, { id: 'troll', w: 2, burst: 3 }, { id: 'torch', w: 1 }] },
      { t: 110, interval: 1.20, batch: 4,  pool: [{ id: 'goon', w: 4 }, { id: 'troll', w: 2, burst: 4 }, { id: 'torch', w: 2 }] },
      { t: 150, interval: 1.10, batch: 4,  pool: [{ id: 'goon', w: 3 }, { id: 'troll', w: 2, burst: 4 }, { id: 'torch', w: 3 }] },
      { t: 200, interval: 1.00, batch: 5,  pool: [{ id: 'goon', w: 3 }, { id: 'troll', w: 3, burst: 5 }, { id: 'torch', w: 3 }] },
      { t: 260, interval: 0.90, batch: 6,  pool: [{ id: 'goon', w: 3 }, { id: 'troll', w: 3, burst: 5 }, { id: 'torch', w: 4 }] },
      { t: 330, interval: 0.80, batch: 7,  pool: [{ id: 'goon', w: 2 }, { id: 'troll', w: 3, burst: 6 }, { id: 'torch', w: 4 }] },
      { t: 400, interval: 0.70, batch: 8,  pool: [{ id: 'goon', w: 2 }, { id: 'troll', w: 3, burst: 7 }, { id: 'torch', w: 5 }] }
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
        brick: 3.0,
        molotov: 2.8,
        chain: 2.6,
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
