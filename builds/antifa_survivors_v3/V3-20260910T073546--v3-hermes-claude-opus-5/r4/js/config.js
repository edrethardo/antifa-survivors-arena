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
      pickupRadius: 74,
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
      },
      {
        id: 'banner',
        name: 'Banner',
        family: 'orbit',
        icon: 'banner',
        desc: 'Orbits you, sweeping and knocking them back. Defensive.',
        maxLevel: 8,
        base: {
          cooldown: 4.2,
          damage: 16,
          area: 1.0,
          amount: 1,
          orbitRadius: 62,
          orbitSpeed: 2.5,
          size: 20,
          duration: 3.0,
          knockback: 210,
          hitCooldown: 0.45,
          style: 'banner',
          permanent: false
        },
        levels: [
          { amount: 1, desc: '+1 banner' },
          { damage: 7, desc: '+7 damage' },
          { duration: 1.0, cooldown: -0.5, desc: 'stays up longer' },
          { amount: 1, orbitRadius: 8, desc: '+1 banner, wider orbit' },
          { damage: 9, knockback: 60, desc: '+9 damage, +knockback' },
          { orbitSpeed: 0.8, area: 0.15, desc: 'faster sweep, bigger' },
          { amount: 1, damage: 12, duration: 1.2, desc: '+1 banner, +12 damage, longer' }
        ]
      },
      {
        id: 'megaphone',
        name: 'Megaphone',
        family: 'aura',
        icon: 'megaphone',
        desc: 'A constant shout around you. Damages, repels and staggers.',
        maxLevel: 8,
        base: {
          cooldown: 0.5,          // unused by the aura family, kept for uniformity
          damage: 0,
          area: 1.0,
          auraRadius: 72,
          tickDamage: 6,
          tickRate: 0.5,
          push: 95,
          stagger: 0.10,
          style: 'megaphone'
        },
        levels: [
          { auraRadius: 12, desc: '+radius' },
          { tickDamage: 3, desc: '+3 damage per pulse' },
          { tickRate: -0.08, desc: 'pulses faster' },
          { auraRadius: 14, push: 35, desc: '+radius, +repel' },
          { tickDamage: 4, stagger: 0.05, desc: '+4 damage, longer stagger' },
          { tickRate: -0.07, area: 0.12, desc: 'pulses faster, bigger' },
          { tickDamage: 6, auraRadius: 18, push: 45, desc: '+6 damage, much bigger' }
        ]
      },
      {
        id: 'paint',
        name: 'Paint bomb',
        family: 'scatter_zone',
        icon: 'paint',
        desc: 'Splatters nearby ground. Slows them and ruins their aim.',
        maxLevel: 8,
        base: {
          cooldown: 3.4,
          damage: 0,
          area: 1.0,
          amount: 2,
          zoneRadius: 40,
          scatterRange: 165,
          minDist: 28,
          tickDamage: 4,
          tickRate: 0.35,
          duration: 4.5,
          slow: 0.42,
          accuracy: 0.45,
          style: 'paint',
          color: '#d8232f',
          sfx: 'splat'
        },
        levels: [
          { amount: 1, desc: '+1 splatter' },
          { area: 0.2, zoneRadius: 5, desc: '+20% splatter size' },
          { duration: 1.5, desc: '+1.5s duration' },
          { slow: 0.10, accuracy: 0.15, desc: 'stronger slow and blur' },
          { amount: 1, tickDamage: 3, desc: '+1 splatter, +3 damage' },
          { cooldown: -0.7, desc: '-0.7s cooldown' },
          { amount: 1, area: 0.25, duration: 1.5, desc: '+1 splatter, bigger, longer' }
        ]
      },
      {
        id: 'smoke',
        name: 'Smoke grenade',
        family: 'scatter_zone',
        icon: 'smoke',
        desc: 'Cover. Anything inside it loses track of you completely.',
        maxLevel: 8,
        base: {
          cooldown: 6.5,
          damage: 0,
          area: 1.0,
          amount: 1,
          zoneRadius: 78,
          scatterRange: 90,
          minDist: 0,
          tickDamage: 0,
          tickRate: 0.5,
          duration: 5.0,
          slow: 0.18,
          blind: 1,
          style: 'smoke',
          sfx: 'hiss'
        },
        levels: [
          { zoneRadius: 12, area: 0.1, desc: '+bigger cloud' },
          { duration: 1.5, desc: '+1.5s duration' },
          { cooldown: -0.9, desc: '-0.9s cooldown' },
          { amount: 1, desc: '+1 canister' },
          { zoneRadius: 14, slow: 0.12, desc: 'bigger, and it clings' },
          { duration: 2.0, cooldown: -0.8, desc: 'longer, more often' },
          { amount: 1, zoneRadius: 16, area: 0.2, desc: '+1 canister, much bigger' }
        ]
      },
      {
        id: 'flare',
        name: 'Flare',
        family: 'strike',
        icon: 'flare',
        desc: 'Burning flares fall on enemies anywhere on screen.',
        maxLevel: 8,
        base: {
          cooldown: 2.8,
          damage: 26,
          area: 1.0,
          amount: 2,            // strikes per activation
          blastRadius: 30,
          delay: 0.28,          // telegraph before it lands
          knockback: 70,
          stun: 0.12
        },
        levels: [
          { amount: 1, desc: '+1 flare' },
          { damage: 10, desc: '+10 damage' },
          { cooldown: -0.45, desc: '-0.45s cooldown' },
          { amount: 1, blastRadius: 5, desc: '+1 flare, bigger blast' },
          { damage: 14, stun: 0.06, desc: '+14 damage, longer stun' },
          { amount: 1, cooldown: -0.35, desc: '+1 flare, -0.35s cooldown' },
          { amount: 2, damage: 18, area: 0.2, desc: '+2 flares, +18 damage' }
        ]
      },
      {
        id: 'bloc',
        name: 'Solidarity bloc',
        family: 'summon',
        icon: 'bloc',
        desc: 'Comrades fight alongside you. They hit harder in numbers.',
        maxLevel: 8,
        base: {
          cooldown: 7.0,
          damage: 14,            // per ally hit, before the solidarity bonus
          area: 1.0,
          amount: 1,             // allies summoned per call
          maxAllies: 2,          // ceiling from this weapon
          allyId: 'bloc_ally',
          lifetime: 16,
          /* damage scales with how many allies are alive: the whole point of
           * the weapon. total = damage * (1 + solidarity * (n - 1)) */
          solidarity: 0.22,
          permanentAllies: false
        },
        levels: [
          { maxAllies: 1, amount: 1, desc: '+1 comrade' },
          { damage: 6, desc: '+6 damage' },
          { lifetime: 5, cooldown: -1.0, desc: 'they stay longer' },
          { maxAllies: 1, solidarity: 0.05, desc: '+1 comrade, stronger together' },
          { damage: 8, desc: '+8 damage' },
          { maxAllies: 1, cooldown: -1.2, desc: '+1 comrade, called sooner' },
          { maxAllies: 1, damage: 10, solidarity: 0.06, lifetime: 6, desc: '+1 comrade, +10 damage' }
        ]
      },
      {
        id: 'soundsystem',
        name: 'Sound system',
        family: 'buff_aura',
        icon: 'soundsystem',
        desc: 'A radius of noise. You and every ally inside it act faster.',
        maxLevel: 8,
        base: {
          cooldown: 0.5,         // unused: continuous
          damage: 0,
          area: 1.0,
          auraRadius: 110,
          rate: 0.22,            // +22% action rate inside
          allyDamage: 0.12,      // and allies hit harder
          style: 'soundsystem'
        },
        levels: [
          { rate: 0.06, desc: '+6% faster' },
          { auraRadius: 20, desc: '+radius' },
          { rate: 0.06, allyDamage: 0.05, desc: '+6% faster, allies hit harder' },
          { auraRadius: 22, desc: '+radius' },
          { rate: 0.07, desc: '+7% faster' },
          { auraRadius: 24, allyDamage: 0.06, desc: '+radius, allies hit harder' },
          { rate: 0.09, auraRadius: 26, allyDamage: 0.07, desc: 'much bigger, much faster' }
        ]
      },
      {
        id: 'flyer',
        name: 'Flyer drop',
        family: 'convert_proc',
        icon: 'flyer',
        desc: 'Leaflets. Now and then one of them actually reads it.',
        maxLevel: 8,
        base: {
          cooldown: 5.5,
          damage: 0,
          area: 1.0,
          amount: 3,             // leaflets thrown per drop
          chance: 0.30,          // per leaflet, chance to convert
          range: 210,
          maxHpToConvert: 60,    // only weak enemies can be turned
          allyLifetime: 14,
          allyId: 'convert'
        },
        levels: [
          { chance: 0.08, desc: '+8% conversion chance' },
          { amount: 1, desc: '+1 leaflet' },
          { cooldown: -0.9, desc: '-0.9s cooldown' },
          { maxHpToConvert: 45, range: 30, desc: 'convinces tougher targets' },
          { amount: 1, chance: 0.07, desc: '+1 leaflet, +7% chance' },
          { allyLifetime: 6, cooldown: -0.8, desc: 'converts stay longer' },
          { amount: 2, chance: 0.10, maxHpToConvert: 60, desc: '+2 leaflets, +10% chance' }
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
        swarm: 5,            // spawn multiplier: trolls arrive in packs
        color: '#3b6ea8'
      },
      {
        id: 'suit',
        name: 'Suit',
        sprite: 'suit',
        ai: 'buffer',
        hp: 130,
        speed: 46,
        damage: 0,           // no attack of its own
        radius: 13,
        mass: 1.4,
        xp: 6,
        attackCd: 1.0,
        knockbackResist: 0.35,
        standoff: 215,
        buffRadius: 155,
        buffDamage: 1.40,    // nearby enemies hit harder
        buffSpeed: 1.22,     // and move faster
        buffArmour: 0.28,    // and take less damage
        color: '#28518c'
      },
      {
        id: 'propagandist',
        name: 'Propagandist',
        sprite: 'propagandist',
        ai: 'ranged',
        hp: 40,
        speed: 55,
        damage: 8,
        radius: 12,
        mass: 0.9,
        xp: 4,
        attackCd: 1.2,
        knockbackResist: 0.1,
        standoff: 240,
        fireRange: 360,
        fireRate: 2.4,
        spread: 0.07,
        projectileSpeed: 205,
        projectileRadius: 6,
        projectileTtl: 3.0,
        projectileStyle: 'flyer',
        /* the debuff its leaflets apply to the player */
        debuff: { duration: 4.0, slow: 0.24, damageTaken: 0.22, label: 'SMEARED' },
        color: '#3d74b8'
      },
      {
        id: 'kettle',
        name: 'Kettle',
        sprite: 'kettle',
        ai: 'blockade',
        hp: 210,
        speed: 30,
        damage: 6,
        radius: 20,
        mass: 6.0,
        xp: 5,
        attackCd: 1.2,
        knockbackResist: 0.95,
        solid: true,         // the player collides with it instead of overlapping
        color: '#2c313c'
      },
      {
        id: 'nipster',
        name: 'Nipster',
        sprite: 'nipster',
        ai: 'nipster',
        hp: 34,
        speed: 118,          // fast, once it drops the act
        damage: 11,
        radius: 10,
        mass: 0.7,
        xp: 5,
        attackCd: 0.5,
        knockbackResist: 0.05,
        /* --- disguise ---------------------------------------------------
         * It does not spawn into the enemy list at all. It spawns into the
         * neutral crowd wearing the bystander sprite, and only becomes a
         * hostile when it acts. See CONFIG.bystanders.nipsterShare.        */
        disguised: true,
        revealRadius: 74,        // reveals when the player comes this close
        revealDelay: [7, 16],    // or on its own, after this long
        convertRadius: 58,       // it recruits bystanders inside this
        convertTime: 3.4,        // seconds of uninterrupted work per convert
        convertsInto: 'goon',
        color: '#3b6ea8'
      }
    ],

    /* --------------------------------------------------------- bystanders
     * The neutral crowd. Not hostile, not the player's. They exist so the
     * Nipster has somewhere to hide and something to recruit, which is the
     * whole point of both entities.
     */
    bystanders: {
      target: 16,              // how many wander the arena at once
      spawnRate: 1.6,          // seconds between top-ups
      speed: 34,
      radius: 10,
      hp: 26,
      wanderChange: [1.4, 4.0],
      fleeRadius: 92,          // they scatter from violence near them
      fleeSpeed: 78,
      /* fraction of newly placed neutrals that are actually disguised
       * nipsters, ramping in over the run                                  */
      nipsterShare: 0.0,
      nipsterShareByTime: [
        { t: 0,   share: 0.0 },
        { t: 45,  share: 0.14 },
        { t: 100, share: 0.22 },
        { t: 170, share: 0.30 },
        { t: 240, share: 0.36 }
      ],
      maxHiddenNipsters: 6,
      nipsterSeedRate: 3.5,    // how often the crowd is re-checked for seeding
      xp: 0
    },

    /* -------------------------------------------------------------- allies
     * Fight on their own: independent targeting, lifetime and collision.
     */
    allies: [
      {
        id: 'bloc_ally',
        name: 'Comrade',
        sprite: 'ally_bloc',
        hp: 60,
        speed: 122,
        radius: 11,
        attackCd: 0.85,
        range: 46,             // melee reach
        knockback: 150,
        seekRange: 320,
        leash: 260,            // will not stray further than this from you
        color: '#e0202a'
      },
      {
        id: 'convert',
        name: 'Convert',
        sprite: 'ally_convert',
        hp: 34,
        speed: 108,
        radius: 10,
        attackCd: 1.0,
        range: 40,
        knockback: 90,
        seekRange: 280,
        leash: 300,
        color: '#e8a13a'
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
      { t: 18,  interval: 1.35, count: 3,  cap: 60,  types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 0.4 }] },
      { t: 38,  interval: 1.20, count: 3,  cap: 70,  types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 0.8 }, { id: 'torchbearer', weight: 1 }] },
      { t: 58,  interval: 1.10, count: 4,  cap: 80,  types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 0.8 }, { id: 'torchbearer', weight: 2 }, { id: 'propagandist', weight: 1 }] },
      { t: 80,  interval: 1.00, count: 4,  cap: 92,  types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 0.8 }, { id: 'torchbearer', weight: 2 }, { id: 'propagandist', weight: 1.5 }, { id: 'suit', weight: 0.7 }] },
      { t: 105, interval: 0.92, count: 5,  cap: 108, types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 1.2 }, { id: 'torchbearer', weight: 2 }, { id: 'propagandist', weight: 1.5 }, { id: 'suit', weight: 0.8 }, { id: 'kettle', weight: 0.5 }, { id: 'nipster', weight: 1.0 }] },
      { t: 135, interval: 0.82, count: 6,  cap: 125, types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 1.2 }, { id: 'torchbearer', weight: 3 }, { id: 'propagandist', weight: 1.8 }, { id: 'suit', weight: 0.9 }, { id: 'kettle', weight: 0.6 }] },
      { t: 172, interval: 0.72, count: 7,  cap: 150, types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 1.2 }, { id: 'torchbearer', weight: 3 }, { id: 'propagandist', weight: 2 }, { id: 'suit', weight: 1 }, { id: 'kettle', weight: 0.7 }] },
      { t: 215, interval: 0.62, count: 8,  cap: 175, types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 1.6 }, { id: 'torchbearer', weight: 3 }, { id: 'propagandist', weight: 2 }, { id: 'suit', weight: 1.1 }, { id: 'kettle', weight: 0.8 }] },
      { t: 270, interval: 0.54, count: 10, cap: 200, types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 1.6 }, { id: 'torchbearer', weight: 4 }, { id: 'propagandist', weight: 2.2 }, { id: 'suit', weight: 1.2 }, { id: 'kettle', weight: 0.9 }] }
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
      pickupWeight: 1.25,
      rangedPriority: 2.2,     // extra threat weight for ranged archetypes
      bufferPriority: 1.7,     // Suits make everything near them worse
      huntRange: 320,          // how far it will walk to kill a support enemy
      dodgeRadius: 130,        // sidestep hostile projectiles inside this
      dodgeWeight: 2.4,
      /* The crowd is ambiguous by design: any neutral may be a hidden nipster.
       * The policy does not read the disguise flag - it just keeps a little
       * distance from every neutral, the way a human hedges. */
      crowdCaution: 0.55,
      crowdRadius: 95,
      /* upgrade weight table, matched by id then by kind */
      weights: {
        byId: {
          /* Ranged and zone coverage matter more to a kiting policy than a
           * second melee option, so they are weighted above the generic kind. */
          w_brick: 3.4,
          w_molotov: 3.0,
          w_chain: 2.8,
          w_megaphone: 3.2,    // constant aura suits a policy that stays mobile
          w_bloc: 3.6,         // allies both deal damage and soak it: best value
          w_soundsystem: 2.9,  // multiplies everything else the build already has
          w_flare: 3.0,        // reaches things a kiting policy never approaches
          w_flyer: 2.0,
          w_banner: 2.6,
          w_paint: 2.4,
          w_smoke: 1.9,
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
      lowFxAbove: 90,        // drop additive glows above this many hostiles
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
