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
      might: 1,
      acquireDelay: 0    // seconds a new enemy mills about before it finds you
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
      },

      {
        id: 'banner',
        name: 'Banner',
        family: 'orbit',
        tagline: 'King Bible',
        desc: 'A banner on a pole circles you, sweeping fash off their feet.',
        colour: '#d0202a',
        icon: 'banner',
        base: {
          damage: 17,
          cooldown: 3.20,    // gap between rotations
          duration: 2.30,    // how long each rotation lasts
          amount: 1,         // banners in the ring
          area: 82,          // orbit radius
          speed: 2.6,        // radians / second
          rehit: 0.45,
          knockback: 300,
          reach: 22,         // hit radius of the banner head
          aim: 'facing'
        },
        levels: [
          { amount: 1, desc: '+1 banner' },
          { damage: 8, duration: 0.5, desc: '+8 damage, spins longer' },
          { area: 16, speed: 0.3, desc: '+16 orbit, spins faster' },
          { amount: 1, cooldown: -0.35, desc: '+1 banner, shorter gap' },
          { damage: 11, reach: 5, desc: '+11 damage, wider sweep' },
          { duration: 0.7, cooldown: -0.45, desc: 'spins longer, shorter gap' },
          { amount: 1, damage: 13, speed: 0.4, desc: '+1 banner, +13 damage, faster' }
        ]
      },

      {
        id: 'megaphone',
        name: 'Megaphone',
        family: 'aura',
        tagline: 'Garlic',
        desc: 'A wall of noise around you. Constant damage, and it shoves them back.',
        colour: '#ffd166',
        icon: 'megaphone',
        base: {
          damage: 26,        // damage per second inside the aura
          cooldown: 0.50,    // refresh rate -- the aura itself never stops
          area: 84,
          tick: 0.32,        // seconds between damage ticks
          repel: 120,        // outward shove, world units / second
          stagger: 0.35,     // seconds of the `stagger` status per tick
          applies: 'stagger',
          knockback: 0,
          amount: 1
        },
        levels: [
          { area: 12, desc: '+12 radius' },
          { damage: 9, desc: '+9 damage/second' },
          { area: 12, repel: 40, desc: '+12 radius, shoves harder' },
          { damage: 11, tick: -0.04, desc: '+11 damage/second, hits more often' },
          { area: 14, stagger: 0.1, desc: '+14 radius, longer stagger' },
          { damage: 13, repel: 50, desc: '+13 damage/second, shoves harder' },
          { area: 16, damage: 15, tick: -0.04, desc: '+16 radius, +15 damage/second' }
        ]
      },

      {
        id: 'paint',
        name: 'Paint bomb',
        family: 'zone_scatter',
        tagline: 'Santa Water',
        desc: 'Bursts of paint land around you. Whoever wades through is slowed and blinded.',
        colour: '#e24899',
        icon: 'paint',
        base: {
          damage: 9,         // impact
          dot: 6,            // damage per second in the splatter
          cooldown: 3.40,
          amount: 2,         // splatters per volley
          range: 190,        // how far out they scatter
          minRange: 40,
          area: 46,
          duration: 4.5,
          tick: 0.5,
          applies: 'paint',
          statusDur: 1.6,
          knockback: 0,
          zone: 'paint'      // which zone style renders
        },
        levels: [
          { amount: 1, desc: '+1 splatter' },
          { area: 8, duration: 0.6, desc: '+8 size, lasts longer' },
          { dot: 4, statusDur: 0.4, desc: '+4 burn, longer slow' },
          { amount: 1, cooldown: -0.35, desc: '+1 splatter, -0.35s cooldown' },
          { area: 9, range: 30, desc: '+9 size, wider scatter' },
          { dot: 5, damage: 6, duration: 0.8, desc: '+5 burn, lasts longer' },
          { amount: 1, area: 10, cooldown: -0.45, desc: '+1 splatter, +10 size, faster' }
        ]
      },

      {
        id: 'smoke',
        name: 'Smoke grenade',
        family: 'zone_scatter',
        tagline: 'defensive zone',
        desc: 'Cover. Anyone inside the cloud loses you completely.',
        colour: '#c6cbd4',
        icon: 'smoke',
        base: {
          damage: 0,
          dot: 0,
          cooldown: 6.00,
          amount: 1,
          range: 70,         // lands close -- it is cover for you, not a weapon
          minRange: 0,
          area: 96,
          duration: 4.2,
          tick: 0.35,
          applies: 'blind',
          statusDur: 1.1,    // refreshed every tick while they stand in it
          knockback: 0,
          zone: 'smoke',
          layer: 'over'      // the cloud hangs over the crowd, not under it
        },
        levels: [
          { duration: 0.8, desc: 'cloud lasts longer' },
          { area: 14, desc: '+14 cloud size' },
          { cooldown: -0.8, desc: '-0.8s cooldown' },
          { amount: 1, desc: '+1 canister' },
          { area: 16, duration: 0.8, desc: '+16 size, lasts longer' },
          { cooldown: -0.9, statusDur: 0.5, desc: '-0.9s cooldown, they stay lost longer' },
          { amount: 1, area: 18, duration: 1.0, desc: '+1 canister, +18 size, lasts longer' }
        ]
      },

      {
        id: 'bloc',
        name: 'Solidarity bloc',
        family: 'summon',
        offerWeight: 2.0,     // the allies are a whole system; offer them properly
        tagline: 'they fight beside you',
        desc: 'Calls up a bloc. They pick their own targets -- and the more of them are standing, the harder each one hits.',
        colour: '#e8413c',
        icon: 'bloc',
        base: {
          damage: 14,
          cooldown: 2.60,      // how often it tries to top the bloc back up
          amount: 2,           // how many it keeps standing
          area: 46,            // how far from you they muster
          duration: 14,        // each one lasts this long
          ally: 'bloc',
          allyHp: 34,
          allyScale: 0.22      // +22% damage each per extra comrade alive
        },
        levels: [
          { amount: 1, desc: '+1 comrade' },
          { damage: 5, desc: '+5 damage each' },
          { duration: 4, desc: 'they stay 4s longer' },
          { amount: 1, allyHp: 10, desc: '+1 comrade, tougher' },
          { damage: 6, allyScale: 0.05, desc: '+6 damage, the bloc counts for more' },
          { amount: 1, duration: 4, desc: '+1 comrade, they stay longer' },
          { damage: 8, allyHp: 14, allyScale: 0.06, desc: 'a full bloc: tougher, angrier' }
        ]
      },

      {
        id: 'soundsystem',
        name: 'Sound system',
        family: 'aura_buff',
        tagline: 'everyone moves faster',
        desc: 'A rig that carries. Everything you and yours do comes round quicker inside the sound.',
        colour: '#37c8b0',
        icon: 'soundsystem',
        base: {
          damage: 0,
          cooldown: 0.50,
          area: 128,
          applies: 'amplified',
          statusDur: 0.6       // refreshed while you stand in your own sound
        },
        levels: [
          { area: 18, desc: '+18 range' },
          { area: 18, desc: '+18 range' },
          { area: 20, desc: '+20 range' },
          { area: 20, desc: '+20 range' },
          { area: 24, desc: '+24 range' },
          { area: 24, desc: '+24 range' },
          { area: 30, desc: 'the whole street can hear it' }
        ]
      },

      {
        id: 'flyers',
        name: 'Flyer drop',
        family: 'convert',
        tagline: 'passive -- some of them listen',
        desc: 'Paper on every corner. Now and then one of the rank and file reads it, and walks over to your side.',
        colour: '#f4f0e2',
        icon: 'flyers',
        base: {
          damage: 0,
          cooldown: 3.20,
          amount: 1,           // attempts per tick
          range: 260,
          chance: 0.30,        // per attempt, against one eligible body
          duration: 16,        // how long the convert stays with you
          ally: 'convert',
          allyDamage: 9,
          allyHp: 26
        },
        levels: [
          { chance: 0.08, desc: '+8% chance' },
          { cooldown: -0.4, desc: '-0.4s between drops' },
          { chance: 0.08, range: 40, desc: '+8% chance, wider drop' },
          { amount: 1, desc: '+1 flyer per drop' },
          { chance: 0.09, allyDamage: 4, desc: '+9% chance, they hit harder' },
          { cooldown: -0.5, duration: 5, desc: 'faster drops, they stay longer' },
          { chance: 0.12, amount: 1, allyHp: 10, desc: 'the whole block is reading' }
        ]
      },

      {
        id: 'flare',
        name: 'Flare',
        family: 'strike',
        tagline: 'picks them out anywhere',
        desc: 'Burns wherever it lands. Range is the whole street -- it does not care what is between you.',
        colour: '#ff7a2f',
        icon: 'flare',
        base: {
          damage: 46,
          cooldown: 3.60,
          amount: 1,           // how many it picks per volley
          area: 44,            // blast radius where it lands
          delay: 0.42,         // warning marker before it comes down
          knockback: 130,
          applies: 'stagger',
          statusDur: 0.5
        },
        levels: [
          { amount: 1, desc: '+1 flare' },
          { damage: 12, desc: '+12 damage' },
          { cooldown: -0.5, desc: '-0.5s cooldown' },
          { amount: 1, area: 8, desc: '+1 flare, bigger blast' },
          { damage: 16, desc: '+16 damage' },
          { cooldown: -0.6, amount: 1, desc: '-0.6s cooldown, +1 flare' },
          { damage: 22, area: 10, desc: 'a sky full of them' }
        ]
      },

      /* ---------------------------------------------------------- round 5 */
      /* Evolutions. Same rows as any other weapon -- they simply are not in
         the offer pool (`hidden`), because the only way to hold one is to max
         its base weapon, hold its passive and open a chest. */

      {
        id: 'sweep',
        name: 'Sweep',
        family: 'melee_arc',
        tagline: 'Bat + Steel toecaps',
        desc: 'The whole street at once. Everything it catches goes down and stays down.',
        colour: '#f2f2f0',
        icon: 'sweep',
        hidden: true,
        evolved: true,
        base: {
          damage: 74,
          cooldown: 0.62,
          area: 168,
          arc: 3.30,           // very nearly all the way round
          aim: 'nearest',
          knockback: 420,
          amount: 2,
          duration: 0.26,
          pierce: 99,
          applies: 'stunned',
          statusDur: 0.80
        },
        levels: [
          { damage: 14, desc: '+14 damage' },
          { area: 14, statusDur: 0.1, desc: '+14 reach, longer stun' },
          { amount: 1, desc: '+1 sweep' },
          { damage: 18, cooldown: -0.05, desc: '+18 damage, faster' },
          { area: 16, knockback: 60, desc: '+16 reach, hits harder' },
          { damage: 22, statusDur: 0.15, desc: '+22 damage, longer stun' },
          { amount: 1, damage: 24, area: 16, desc: 'the whole junction' }
        ]
      },

      {
        id: 'firewall',
        name: 'Firewall',
        family: 'line_zone',
        tagline: 'Molotov + Spray paint',
        desc: 'Lays a burning line across the street. Nothing crosses it standing.',
        colour: '#ff7a2f',
        icon: 'firewall',
        hidden: true,
        evolved: true,
        base: {
          damage: 22,          // impact where each segment lands
          dot: 40,             // burn per second along the line
          cooldown: 3.40,
          amount: 1,           // lines per cast
          segments: 7,         // pools laid along it
          spacing: 46,         // gap between segments
          offset: 40,          // how far ahead of you it starts
          area: 44,            // radius of each segment
          duration: 4.2,
          tick: 0.35,
          knockback: 70,
          aim: 'nearest'
        },
        levels: [
          { dot: 8, desc: '+8 burn per second' },
          { segments: 2, desc: '+2 segments -- a longer line' },
          { area: 8, duration: 0.6, desc: 'wider line, burns longer' },
          { dot: 10, damage: 8, desc: '+10 burn, +8 impact' },
          { segments: 2, cooldown: -0.4, desc: '+2 segments, -0.4s cooldown' },
          { dot: 12, duration: 0.8, desc: '+12 burn, burns longer' },
          { amount: 1, dot: 14, segments: 2, desc: 'a second line, and hotter' }
        ]
      },

      {
        id: 'blocform',
        name: 'Bloc formation',
        family: 'orbit',
        tagline: 'Banner + Affinity group',
        desc: 'Not one banner -- a formation of them, turning around you without a gap.',
        colour: '#d0202a',
        icon: 'blocform',
        hidden: true,
        evolved: true,
        base: {
          damage: 58,
          cooldown: 1.90,
          duration: 4.60,      // it is turning nearly all the time
          amount: 5,
          area: 104,
          speed: 3.4,
          rehit: 0.38,
          knockback: 360,
          reach: 28,
          aim: 'facing'
        },
        levels: [
          { amount: 1, desc: '+1 banner' },
          { damage: 16, duration: 0.5, desc: '+16 damage, turns longer' },
          { area: 14, speed: 0.3, desc: '+14 orbit, turns faster' },
          { amount: 1, cooldown: -0.3, desc: '+1 banner, no gap at all' },
          { damage: 20, reach: 5, desc: '+20 damage, wider sweep' },
          { duration: 0.8, cooldown: -0.35, desc: 'turns longer, shorter gap' },
          { amount: 1, damage: 24, speed: 0.4, desc: 'a full formation' }
        ]
      },

      {
        id: 'soundcannon',
        name: 'Sound cannon',
        family: 'aura',
        tagline: 'Megaphone + Adrenaline',
        desc: 'A block of sound you stand in the middle of. Anything inside it stops.',
        colour: '#ffd166',
        icon: 'soundcannon',
        hidden: true,
        evolved: true,
        base: {
          damage: 104,         // per second inside
          cooldown: 0.50,
          area: 205,
          tick: 0.28,
          repel: 300,
          stagger: 0.55,       // seconds of the status per tick
          applies: 'stunned',  // not a stagger any more: it stops them dead
          knockback: 0,
          amount: 1
        },
        levels: [
          { area: 16, desc: '+16 radius' },
          { damage: 20, desc: '+20 damage/second' },
          { area: 16, repel: 50, desc: '+16 radius, shoves harder' },
          { damage: 24, tick: -0.03, desc: '+24 damage/second, hits more often' },
          { area: 18, stagger: 0.1, desc: '+18 radius, longer stun' },
          { damage: 28, repel: 60, desc: '+28 damage/second, shoves harder' },
          { area: 20, damage: 32, tick: -0.03, desc: 'the whole junction, flattened' }
        ]
      },

      {
        id: 'massmob',
        name: 'Mass mobilisation',
        family: 'summon',
        tagline: 'Solidarity bloc + Black bloc mask',
        desc: 'They stop drifting home. Once they are out, they are out for good.',
        colour: '#e8413c',
        icon: 'massmob',
        hidden: true,
        evolved: true,
        base: {
          damage: 38,
          cooldown: 2.20,
          amount: 6,
          area: 54,
          permanent: true,     // no expiry timer at all -- only a fight ends them
          ally: 'bloc',
          allyHp: 74,
          allyScale: 0.30
        },
        levels: [
          { amount: 1, desc: '+1 comrade' },
          { damage: 10, desc: '+10 damage each' },
          { allyHp: 16, desc: 'they take more of a beating' },
          { amount: 1, cooldown: -0.3, desc: '+1 comrade, they arrive quicker' },
          { damage: 12, allyScale: 0.05, desc: '+12 damage, the bloc counts for more' },
          { amount: 1, allyHp: 20, desc: '+1 comrade, tougher' },
          { amount: 1, damage: 16, allyScale: 0.06, desc: 'the whole neighbourhood turns out' }
        ]
      }
    ],

    /* -------------------------------------------------------------- statuses */
    /* Timed modifiers that ride on an enemy (or on the player). Systems read
       these fields generically -- movement multiplies by `speedMul`, ranged
       aiming adds `aimJitter`, a `blind` status makes an enemy lose the player.
       Anything that applies a status just names its id. */
    statuses: [
      {
        id: 'paint', name: 'Painted', target: 'enemy',
        speedMul: 0.55,      // legs full of paint
        aimJitter: 0.85,     // and it cannot see straight either
        tint: '#e24899'      // marker colour: footprint ring and status pip
      },
      {
        id: 'blind', name: 'Lost in smoke', target: 'enemy',
        speedMul: 0.85,
        blind: true,         // ranged types cannot line up a shot at all
        behavior: 'wander',  // and the archetype's AI is replaced while it holds
        tint: '#c6cbd4'
      },
      {
        id: 'stagger', name: 'Staggered', target: 'enemy',
        speedMul: 0.30,
        tint: '#ffd166'
      },
      {
        /* a real stun: it cannot move and it cannot land a hit */
        id: 'stunned', name: 'Stunned', target: 'enemy',
        speedMul: 0,
        noAttack: true,
        tint: '#f2f2f0'
      },
      {
        id: 'rally', name: 'Rallied', target: 'enemy', buff: true,
        speedMul: 1.12,
        damageMul: 1.18,
        tint: '#ffc44a'
      },
      {
        /* the sound system, on you and on everyone fighting alongside you */
        id: 'amplified', name: 'Amplified', target: 'friendly', buff: true,
        cooldownMul: 0.70,   // everything comes round quicker inside the sound
        tint: '#37c8b0'
      },
      {
        id: 'demoralised', name: 'Demoralised', target: 'player',
        speedMul: 0.92,
        damageMul: 0.88,
        tint: '#9aa0ac'
      },
      {
        /* Die Funktionaerin's standing buff: she does not shout anyone up,
           she just makes the line work properly. */
        id: 'coordinated', name: 'Coordinated', target: 'enemy', buff: true,
        speedMul: 1.16,
        damageMul: 1.25,
        tint: '#6fa8ff'
      },
      {
        /* and her orders: while this holds, the enemy stops chasing and takes
           up its slot in whatever formation she just called. Same mechanism
           the smoke uses -- a status row naming the behaviour that replaces
           the archetype's own. */
        id: 'ordered', name: 'Under orders', target: 'enemy', buff: true,
        speedMul: 1.30,
        behavior: 'formation',
        tint: '#9fd0ff'
      }
    ],

    /* -------------------------------------------------------------- passives */
    /* (introduced in a later round -- table kept here so the upgrade system
       already reads from it) */
    /* Passive items. Same shape as an upgrade row, but they are held ITEMS:
       they stack to `max`, they show in their own HUD row, and an evolution
       asks for one by id. `apply` runs once per level taken. */
    passives: [
      {
        id: 'toecaps', name: 'Steel toecaps', max: 5, weight: 1.3,
        desc: '+12% damage', colour: '#b9bec8',
        apply: function (g) { g.player.mods.damage += 0.12; }
      },
      {
        id: 'shoes', name: 'Running shoes', max: 5, weight: 1.2,
        desc: '+9% move speed', colour: '#e8e8ec',
        apply: function (g) { g.player.mods.moveSpeed += 0.09; }
      },
      {
        /* the armour is the obvious half; the other half is that a covered
           face takes longer to pick out of a crowd -- new arrivals mill
           about for a moment before they find you */
        id: 'mask', name: 'Black bloc mask', max: 5, weight: 1.2,
        desc: '+2 armour, they take longer to spot you', colour: '#0d0d10',
        apply: function (g) {
          g.player.armour += 2;
          g.player.mods.acquireDelay += 0.75;
        }
      },
      {
        id: 'affinity', name: 'Affinity group', max: 2, weight: 0.85,
        desc: '+1 projectile from every weapon', colour: '#e8413c',
        apply: function (g) { g.player.mods.amount += 1; }
      },
      {
        id: 'adrenaline', name: 'Adrenaline', max: 5, weight: 1.25,
        desc: '-8% cooldown', colour: '#37c8b0',
        apply: function (g) { g.player.mods.cooldown *= 0.92; }
      },
      {
        id: 'spray', name: 'Spray paint', max: 5, weight: 1.15,
        desc: '+12% area of effect', colour: '#e24899',
        apply: function (g) { g.player.mods.area += 0.12; }
      }
    ],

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
        convertible: true,  // rank and file: a flyer can reach them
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
        convertible: true,  // rank and file: a flyer can reach them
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
        convertible: true,  // rank and file: a flyer can reach them
        sprite: 'troll',
        swarm: { weave: 2.6, amp: 0.42 },
        palette: { jacket: '#4b3f72', trim: '#8fd14f', skin: '#c9a184', boots: '#141418' }
      },
      {
        /* The organiser. Never throws a punch -- hangs back at the edge of the
           fight and keeps everyone around it rallied. Kill it and the block
           in front of you gets noticeably slower. */
        id: 'suit',
        name: 'Suit',
        behavior: 'handler',
        hp: 140,
        speed: 56,
        damage: 0,             // no attack of its own
        radius: 14,
        mass: 2.6,
        xp: 7,
        contactCooldown: 1,
        knockbackResist: 0.7,
        threat: 1.6,
        sprite: 'suit',
        buff: { radius: 125, status: 'rally', dur: 1.1, tick: 0.5, standoff: 190 },
        palette: { jacket: '#2b56a8', trim: '#1c3c78', skin: '#d9a889', boots: '#101014', shirt: '#e8e8ec' }
      },
      {
        /* Stands off and throws leaflets. They do not hurt much, but being
           papered leaves you demoralised: slower and hitting softer. */
        id: 'prop',
        name: 'Propagandist',
        behavior: 'ranged',
        hp: 30,
        speed: 78,
        damage: 4,
        radius: 12,
        mass: 1,
        xp: 5,
        contactCooldown: 0.8,
        knockbackResist: 0.1,
        ranged: true,
        threat: 2.2,
        sprite: 'prop',
        attack: {
          /* it holds off, but inside the reach of a thrown brick or a paint
             bomb -- a ranged enemy that can never be answered just accrues */
          range: 235, standoff: 150, cooldown: 2.90,
          speed: 195, damage: 5, radius: 9, life: 2.0,
          applies: 'demoralised', statusDur: 2.6, spread: 0.12, amount: 1
        },
        palette: { jacket: '#31569c', trim: '#9fb8e0', skin: '#d9a889', boots: '#151517', paper: '#e9e6dc' }
      },
      {
        /* Not a fighter -- a wall. Kettles walk to a ring around you, link up
           and hold, and you cannot walk through them. Break a link to get out. */
        id: 'kettle',
        name: 'Kettle',
        behavior: 'blockade',
        hp: 120,
        speed: 108,
        damage: 5,
        radius: 15,
        mass: 8,
        xp: 6,
        contactCooldown: 1.1,
        knockbackResist: 0.92,
        solid: true,           // the player physically cannot pass
        threat: 1.2,
        sprite: 'kettle',
        blockade: { ring: 132, close: 5, hold: 0.5 },
        palette: { jacket: '#1e2a4a', trim: '#f0d43a', skin: '#d9a889', boots: '#0e0e12', shield: '#33436b' }
      },

      /* The one you do not see coming. It arrives dressed as a bystander and
         is drawn by the bystander sprite with a bystander palette -- not a
         lookalike, literally the same drawing code -- and cannot be targeted
         or hit while it is passing. It gives itself away the moment it acts:
         when it turns someone, or when you walk close enough to clock it. */
      {
        id: 'nipster',
        name: 'Nipster',
        behavior: 'infiltrator',
        hp: 46,
        speed: 62,             // strolling pace while it is still passing
        damage: 9,
        radius: 12,
        mass: 1,
        xp: 14,
        contactCooldown: 0.75,
        knockbackResist: 0.15,
        threat: 3.0,           // top of the autoplay priority once it is out
        sprite: 'nipster',
        disguise: 'bystander', // which sprite hides it
        spawnWith: 'bystander',// and where it is dropped in
        infiltrate: {
          revealRange: 62,     // walk this close and you clock them
          speedMul: 2.05,      // fast once it drops the act
          seek: 300,           // how far it will go for someone to turn
          cooldown: 5.0,       // seconds between conversions
          first: 3.0,          // grace before the first one
          into: 'goon'         // what an idle bystander becomes
        },
        palette: { jacket: '#23262c', trim: '#b8452f', skin: '#d9a889', boots: '#0d0d10', shirt: '#d8d4c8' }
      },

      /* ---------------------------------------------------------- bosses */
      /* A boss is an ordinary enemy row with `boss: true`. Same factory, same
         damage path, same knockback, same death -- what makes it a fight is
         the behaviour it names and the pattern data hanging off the row.
         `objective: true` says the district does not end while it is up. */

      {
        /* The amplification. Two of these stand with Der Redner; because they
           are a normal enemy row, every weapon in the game already hits them
           and no targeting code needed to learn what a boss part is. */
        id: 'amp',
        name: 'Amplification',
        behavior: 'attached',
        part: true,
        objective: true,
        hp: 300,
        speed: 190,            // fast enough to keep station on its host
        damage: 0,             // it is equipment, it does not swing at you
        radius: 13,
        mass: 14,
        xp: 25,
        contactCooldown: 1,
        knockbackResist: 1,
        noScale: true,         // district multiplier only, never the clock
        threat: 3.0,
        sprite: 'amp',
        palette: { box: '#20242e', cone: '#8f96a6', trim: '#2b56a8', horn: '#e8e8ec', led: '#f0d43a' }
      },

      {
        /* Der Redner: he does not come for you, he talks, and the street
           fills up while he does. The speech is carried by the amplification
           beside him -- take both stacks down and the reinforcements stop for
           good, at which point he stops speaking and starts walking. */
        id: 'redner',
        name: 'Der Redner',
        behavior: 'orator',
        boss: true,
        objective: true,
        /* Measured at 1500, 1800 and 2200. The fight is short (~10s) because
           solving it ends it: silence the stacks and he charges. Lengthening
           it does not make it grander, it buries a level-8 player under the
           wave he spawns while speaking -- 1800 and 2200 both killed the run
           before t=90. 1500 stays. */
        hp: 1500,
        speed: 42,
        damage: 16,
        radius: 21,
        mass: 30,
        xp: 220,
        contactCooldown: 1.0,
        knockbackResist: 0.93,
        noScale: true,
        threat: 4.0,
        sprite: 'redner',
        parts: { id: 'amp', count: 2, radius: 64, spin: 0.22 },
        orator: {
          speakFor: 7.0, restFor: 3.0,       // the rhythm of the speech
          spawnEvery: 1.45, batch: 2,        // what arrives while he holds forth
          spawnR: 92,
          hold: 150,                         // how close he lets you get to the podium
          pool: [{ id: 'goon', w: 4 }, { id: 'troll', w: 2, burst: 3 }, { id: 'torch', w: 2 }],
          bellowEvery: 3.4,                  // the shockwave off the stacks
          bellowDamage: 14, bellowRange: 250, bellowSpeed: 200,
          rageSpeedMul: 2.2,                 // silenced, he comes for you himself
          /* Rage used to multiply bellow damage by 1.45 AND cut its interval
             to 0.6 -- 20 damage every 2.0s inside 250 units, ~10dps of AoE
             you cannot walk out of, on top of the wave he had already left
             behind. Two runs died here at level 9 and 11. Split the stack:
             still well above the speaking phase's 4dps, no longer a wall. */
          rageDamageMul: 1.30,
          rageBellowMul: 0.78
        },
        relocate: { beyond: 760, delay: 3.5 },
        palette: { jacket: '#2b56a8', trim: '#1c3c78', skin: '#d9a889', boots: '#101014',
                   shirt: '#f2f2f0', tie: '#c0202a', hair: '#2a2118', wood: '#6d4d2c' }
      },

      {
        /* Die Funktionaerin: no microphone, no reinforcements. She holds the
           edge of the fight, keeps everyone around her coordinated, and every
           few seconds calls a formation -- the crowd already on the street
           stops chasing you and takes up position instead. */
        id: 'funk',
        name: 'Die Funktionaerin',
        behavior: 'coordinator',
        boss: true,
        objective: true,
        /* Measured twice at 1700: the fight ran 112s at ~18 effective dps while
           the player never dropped below 93hp. She coordinates from 235 units
           out and relocates when crowded, so most of that bar is spent out of
           weapon reach -- the length was unreachability, not danger. Lower hp
           keeps her pattern and drops the dead time. */
        hp: 1250,
        speed: 98,
        damage: 14,
        radius: 19,
        mass: 24,
        xp: 240,
        contactCooldown: 1.0,
        knockbackResist: 0.88,
        noScale: true,
        threat: 4.0,
        sprite: 'funk',
        coordinate: {
          standoff: 235,                     // she never closes on her own
          buffRadius: 250, buffStatus: 'coordinated', buffDur: 2.2, buffTick: 0.7,
          orderEvery: 7.0, orderDur: 5.0, orderStatus: 'ordered',
          orderCount: 22, orderRange: 470,
          /* the shapes she calls, in order. Each id maps to one generic slot
             function; the radius is how tight she wants it. */
          formations: [
            { id: 'ring',   radius: 132, call: 'KESSEL' },
            { id: 'pincer', radius: 152, call: 'ZANGE' },
            { id: 'line',   radius: 168, call: 'SPERRE' }
          ]
        },
        relocate: { beyond: 760, delay: 3.5 },
        palette: { jacket: '#2b56a8', trim: '#8fa8d8', skin: '#c98f68', boots: '#101014',
                   shirt: '#e8e8ec', hair: '#3a2b22', badge: '#f0d43a', board: '#d8d4c8' }
      }
    ],

    /* ------------------------------------------------------------ difficulty */
    /* enemy stats scale with elapsed run time */
    /* ------------------------------------------------------------------ feel */
    /* Hit feedback, all data. Damage numbers merge inside `dmgMerge` seconds
       per enemy, so a burning pool or a multi-hit swing reads as one rising
       figure instead of a wall of text; `dmgBig` is where a number earns the
       loud treatment. Shake is proportional to the hit that caused it. */
    feel: {
      damageNumbers: true,
      dmgMerge: 0.22,        // seconds of hits merged into one figure
      dmgMin: 1,             // below this nothing is shown
      dmgBig: 60,            // a hit this size gets the loud treatment
      dmgLife: 0.55,
      dmgBigLife: 0.85,
      dmgSize: 10,
      dmgBigSize: 15,
      dmgColour: '#f2f2f0',
      dmgBigColour: '#ffd84a',
      dmgRise: 34,           // extra rise speed for damage numbers
      floaterCap: 48,        // hard ceiling so a crowd cannot bury the screen
      hurtShakeBase: 2.0,    // shake floor for any hit taken
      hurtShakePerDamage: 0.24,
      hurtShakeMax: 12,
      pickupParticles: 3
    },

    difficulty: {
      hpPerMinute: 0.30,      // +34% base hp each minute
      speedPerMinute: 0.045,
      damagePerMinute: 0.13,
      xpPerMinute: 0.10,
      enemyCap: 260,
      /* while a boss is on the field the ordinary street spawn slows down --
         the fight should be the fight, not the fight plus a full wave */
      bossIntervalMul: 1.7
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
    /* ------------------------------------------------------------ bystanders */
    /* Neutral. They are not in the enemy list, so nothing you throw can touch
       them -- the street is full of people who did not come here to fight. */
    bystanders: {
      cap: 14,
      interval: 1.9,
      speed: 34,
      radius: 11,
      turn: 0.9,             // how fast the wander heading drifts
      pauseChance: 0.35,     // fraction of the time they just stand around
      variants: [
        { coat: '#6f6a63', trim: '#4a463f', skin: '#d9a889', hat: null },
        { coat: '#4d5a68', trim: '#39434e', skin: '#8d5f42', hat: '#2a3038' },
        { coat: '#7a5f52', trim: '#57433a', skin: '#e8c19b', hat: null },
        { coat: '#5d6350', trim: '#42473a', skin: '#c98f68', hat: '#8a8172' },
        { coat: '#8a7f8f', trim: '#5f5766', skin: '#d9a889', hat: null },
        { coat: '#566b5f', trim: '#3d4d44', skin: '#a06a48', hat: '#333a35' }
      ]
    },

    /* ---------------------------------------------------------------- allies */
    /* Same shape as an enemy row, read by the same kind of behaviour table.
       Allies pick their own targets and take hits like anyone else. */
    allies: [
      {
        id: 'bloc',
        name: 'Bloc',
        behavior: 'fighter',
        speed: 132,
        radius: 12,
        attackRange: 26,
        cooldown: 0.62,
        seek: 300,             // how far it will range for a target
        leash: 210,            // past this it comes back to you
        knockback: 150,
        sprite: 'bloc',
        palette: { jacket: '#191b21', trim: '#e8413c', skin: '#d9a889', boots: '#0b0b0e' }
      },
      {
        id: 'convert',
        name: 'Won over',
        behavior: 'fighter',
        speed: 116,
        radius: 12,
        attackRange: 24,
        cooldown: 0.78,
        seek: 260,
        leash: 240,
        knockback: 110,
        sprite: 'convert',
        palette: { jacket: '#3d4a6b', trim: '#f4f0e2', skin: '#d9a889', boots: '#12141a' }
      }
    ],

    /* ------------------------------------------------------------- elites */
    /* Any spawn may be promoted. An elite is the same enemy row with the
       numbers turned up -- and it is the only thing that drops a chest. */
    elites: {
      after: 35,             // none in the opening minute
      chance: 0.55,          // roll per promotion window
      every: 20,             // seconds between promotion windows
      maxLive: 2,
      hpMul: 7.5,
      damageMul: 1.25,
      speedMul: 0.86,
      xpMul: 6,
      scale: 1.5,            // drawn half again as big
      knockbackResist: 0.65,
      tint: '#f0d43a'
    },

    /* -------------------------------------------------------------- chests */
    chests: {
      radius: 30,            // walk this close to open it
      magnet: 120,           // it slides to you inside this
      pull: 240,
      heal: 30,              // consolation when there is nothing to evolve
      xp: 30,
      life: 120              // it waits this long before it is gone
    },

    /* ---------------------------------------------------------- evolutions */
    /* maxed weapon + held passive + an opened chest = the evolved weapon,
       which replaces the base one in the same slot. */
    evolutions: [
      { id: 'sweep',       from: 'bat',        passive: 'toecaps',    into: 'sweep' },
      { id: 'firewall',    from: 'molotov',    passive: 'spray',      into: 'firewall' },
      { id: 'blocform',    from: 'banner',     passive: 'affinity',   into: 'blocform' },
      { id: 'soundcannon', from: 'megaphone',  passive: 'adrenaline', into: 'soundcannon' },
      { id: 'massmob',     from: 'bloc',       passive: 'mask',       into: 'massmob' }
    ],

    /* ---------------------------------------------------------- districts */
    /* The run is a march through districts. Each stage is a row: its own wave
       table (`t` counted from the moment you arrive in it), its own multipliers
       on every enemy that spawns there, its own paving, and the boss (or
       bosses) waiting at the end of it. Clearing the last one ends the run.

       A pool entry may carry `burst`: that pick spawns a tight cluster of that
       many, which is how trolls arrive (swarms) without any special case in the
       spawner. `max` caps how many of that id may be alive at once -- the
       specialists stay a threat you deal with, not a wall that accumulates
       while you are busy elsewhere. */
    stages: [
      {
        id: 'hafen',
        name: 'HAFENSTRASSE',
        sub: 'THE OLD PORT',
        /* Measured: at 70 the first boss lands on a level-7 player with four
           weapons and most runs died there, whatever his hp was. The district
           needs the extra ramp more than the boss needs to arrive early. */
        bossAt: 95,
        boss: ['redner'],
        mul: { hp: 1.00, speed: 1.00, damage: 1.00, xp: 1.00 },
        ground: { bg: '#141418', road: '#1b1b21', grid: 'rgba(255,255,255,0.035)',
                  stripe: 'rgba(240,220,90,0.10)', slab: 'rgba(255,255,255,0.028)' },
        waves: [
          { t: 0,  interval: 1.50, batch: 2, pool: [{ id: 'goon', w: 1 }] },
          { t: 18, interval: 1.45, batch: 3, pool: [{ id: 'goon', w: 1 }] },
          { t: 34, interval: 1.40, batch: 3, pool: [{ id: 'goon', w: 4 }, { id: 'troll', w: 2, burst: 3 }] },
          { t: 50, interval: 1.30, batch: 3, pool: [{ id: 'goon', w: 4 }, { id: 'troll', w: 2, burst: 3 }, { id: 'torch', w: 1 }] },
          { t: 62, interval: 1.26, batch: 3, pool: [{ id: 'goon', w: 4 }, { id: 'troll', w: 2, burst: 4 }, { id: 'torch', w: 2 }] },
          /* The run-up to the podium: a ranged type appears so the extra
             pre-boss minute is levelling, not idling. */
          { t: 78, interval: 1.22, batch: 3, pool: [{ id: 'goon', w: 4 }, { id: 'troll', w: 2, burst: 4 },
                                                    { id: 'torch', w: 2 }, { id: 'prop', w: 1 }] }
        ]
      },
      {
        id: 'banken',
        name: 'BANKENVIERTEL',
        sub: 'GLASS AND SUITS',
        bossAt: 80,
        boss: ['funk'],
        mul: { hp: 1.20, speed: 1.04, damage: 1.12, xp: 1.20 },
        ground: { bg: '#12141a', road: '#191d26', grid: 'rgba(140,190,255,0.05)',
                  stripe: 'rgba(120,170,255,0.10)', slab: 'rgba(200,220,255,0.030)' },
        waves: [
          { t: 0,  interval: 1.34, batch: 3, pool: [{ id: 'goon', w: 4 }, { id: 'troll', w: 2, burst: 4 }, { id: 'torch', w: 2 }, { id: 'prop', w: 1, max: 3 }] },
          { t: 20, interval: 1.28, batch: 3, pool: [{ id: 'goon', w: 4 }, { id: 'troll', w: 2, burst: 4 }, { id: 'torch', w: 2 }, { id: 'prop', w: 2, max: 3 }, { id: 'suit', w: 1, max: 2 }, { id: 'nipster', w: 1, max: 1 }] },
          { t: 42, interval: 1.20, batch: 4, pool: [{ id: 'goon', w: 3 }, { id: 'troll', w: 2, burst: 4 }, { id: 'torch', w: 3 }, { id: 'prop', w: 2, max: 4 }, { id: 'suit', w: 1, max: 2 }, { id: 'kettle', w: 1, burst: 5, max: 6 }, { id: 'nipster', w: 1, max: 2 }] },
          { t: 64, interval: 1.12, batch: 4, pool: [{ id: 'goon', w: 3 }, { id: 'troll', w: 3, burst: 5 }, { id: 'torch', w: 3 }, { id: 'prop', w: 2, max: 4 }, { id: 'suit', w: 2, max: 3 }, { id: 'kettle', w: 1, burst: 5, max: 6 }, { id: 'nipster', w: 1, max: 2 }] }
        ]
      },
      {
        id: 'rathaus',
        name: 'RATHAUSPLATZ',
        sub: 'THE SQUARE ITSELF',
        bossAt: 85,
        boss: ['redner', 'funk'],   // the last district: both of them, together
        final: true,
        mul: { hp: 1.45, speed: 1.08, damage: 1.25, xp: 1.45 },
        ground: { bg: '#171319', road: '#211a22', grid: 'rgba(255,200,200,0.05)',
                  stripe: 'rgba(240,90,90,0.10)', slab: 'rgba(255,230,220,0.032)' },
        waves: [
          { t: 0,  interval: 1.08, batch: 4, pool: [{ id: 'goon', w: 3 }, { id: 'troll', w: 3, burst: 5 }, { id: 'torch', w: 4 }, { id: 'prop', w: 3, max: 5 }, { id: 'suit', w: 2, max: 3 }, { id: 'kettle', w: 2, burst: 6, max: 8 }, { id: 'nipster', w: 2, max: 3 }] },
          { t: 28, interval: 0.98, batch: 5, pool: [{ id: 'goon', w: 2 }, { id: 'troll', w: 3, burst: 6 }, { id: 'torch', w: 4 }, { id: 'prop', w: 3, max: 6 }, { id: 'suit', w: 2, max: 4 }, { id: 'kettle', w: 2, burst: 6, max: 8 }, { id: 'nipster', w: 2, max: 3 }] },
          { t: 58, interval: 0.88, batch: 6, pool: [{ id: 'goon', w: 2 }, { id: 'troll', w: 3, burst: 7 }, { id: 'torch', w: 5 }, { id: 'prop', w: 4, max: 7 }, { id: 'suit', w: 3, max: 4 }, { id: 'kettle', w: 2, burst: 7, max: 10 }, { id: 'nipster', w: 2, max: 4 }] }
        ]
      }
    ],

    /* what happens the moment a district's boss goes down */
    stageClear: { heal: 45, banner: 3.2, chest: true },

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
    /* -------------------------------------------------------- autoplay policy */
    /* Steering tunables for the unattended run. The sharp `danger` field only
       reacts at contact range, which is far too late to walk out of a closing
       ring -- these drive a second, longer-ranged push away from the mass of
       the crowd, and decide when the boss is no longer worth standing next to. */
    autoplay: {
      clusterRadius: 210,      // radius that counts toward the crowd centroid
      clusterWeight: 1.6,      // base push away from that centroid
      clusterLowHpBoost: 2.6,  // ... multiplied up as health drops
      crowdFull: 7,            // bodies inside 92u that count as fully boxed in
      rangedWeight: 2.4,       // ranged enemies pull the centroid harder
      objWeight: 2.6,
      objAbandonBelow: 0.42,   // stop closing on an objective below this hp frac
      bossStandoff: 128,       // fight a boss from here, not from inside it
      objLeashSlack: 54,       // how far past that band we will drift...
      objLeashWeight: 7.0      // ...and how hard we are hauled back inside it
    },

    autoplayWeights: {
      default: 1.0,
      byId: {
        bat: 3.2,
        brick: 3.4,
        molotov: 2.8,
        chain: 2.6,
        megaphone: 2.6,
        banner: 2.6,
        paint: 2.2,
        smoke: 2.4,
        bloc: 3.8,        // allies carry the midgame; an unattended run should get them
        soundsystem: 2.4,
        flyers: 2.0,
        flare: 2.8,
        toecaps: 2.6,
        shoes: 1.9,
        mask: 2.0,
        affinity: 2.7,
        adrenaline: 2.5,
        spray: 2.1,
        anger: 2.0,
        grit: 1.5,
        streetsense: 1.4,
        magnet: 0.8,
        firstaid: 0.5
      },
      /* first aid becomes attractive when hurt; handled in autoplay.js */
      lowHpBoost: { firstaid: 6.0, grit: 3.0, smoke: 4.0, megaphone: 3.5, bloc: 4.0, mask: 4.0 }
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
  CONFIG.allyById = {};
  CONFIG.allies.forEach(function (a) { CONFIG.allyById[a.id] = a; });
  CONFIG.statusById = {};
  CONFIG.statuses.forEach(function (st) { CONFIG.statusById[st.id] = st; });
  CONFIG.evolutionByWeapon = {};
  CONFIG.evolutions.forEach(function (e) { CONFIG.evolutionByWeapon[e.from] = e; });
  CONFIG.upgradeById = {};
  CONFIG.upgrades.forEach(function (u) { CONFIG.upgradeById[u.id] = u; });
  CONFIG.stageById = {};
  CONFIG.stages.forEach(function (st) { CONFIG.stageById[st.id] = st; });

  root.CONFIG = CONFIG;
})(window);
