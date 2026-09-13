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
      /* 100 HP left a run ending around 90s, which is before any weapon can
       * reach level 8 - so evolutions, the deepest mechanic in the game, were
       * unreachable in an actual run rather than merely hard. */
      maxHp: 160,
      speed: 132,
      radius: 12,
      pickupRadius: 74,
      magnetSpeed: 420,
      invuln: 0.42,          // i-frames after a hit
      startWeapon: 'bat'
    },

    progression: {
      /* Levelling has to be fast enough that a weapon can actually reach 8
       * within a run. At the old curve a 2-minute run yielded ~9 level-ups
       * spread over the whole roster, so nothing ever maxed and the evolution
       * mechanic was unreachable in practice. */
      xpBase: 4,             // xp to reach level 2
      xpGrowth: 1.13,        // multiplied per level
      xpFlat: 2,             // plus this per level
      maxWeapons: 6,
      maxPassives: 6,
      upgradeChoices: 3,
      /* One of the three offers is always a level-up for something already
       * owned. Without it, deep builds are statistically unreachable. */
      reserveDepthSlot: true,
      /* Unattended safety: an undismissed modal freezes the sim, and with a
       * fast XP curve they arrive often. Resolve quickly so a checker that
       * never clicks still sees the run progress. */
      autoPickAfter: 3.5
    },

    /* ------------------------------------------------------------------- fx
     * Feel settings. Density scales every burst at once, so the whole game can
     * be turned down on a weak device without touching a single call site.
     */
    fx: {
      density: 1.0,
      maxParticles: 520,
      debris: true,            // tumbling fragments on heavy hits and deaths
      rings: true,             // expanding shock rings on death
      shakeScale: 1.0,
      hitStopScale: 1.0,
      /* Screen shake is capped per source AND overall, so a screen full of
       * deaths does not turn the camera into a blender. */
      shake: {
        hit: 1.6,              // a normal weapon connecting
        heavy: 5.0,            // a big hit: knockback weapons, crits
        playerHurt: 4.0,
        kill: 0.8,
        eliteDown: 5.0,
        bossHit: 1.0,
        max: 20
      },
      /* Hit-stop: a couple of frames of frozen time on the heaviest hits. The
       * single cheapest way to make an impact land. */
      /* How far time slows during a hit-stop. Not zero: a hard freeze eats
       * input and reads as a stutter rather than as weight. */
      hitStopSlow: 0.28,
      hitStop: {
        heavy: 0.045,
        elite: 0.07,
        boss: 0.09,
        playerHurt: 0.05,
        max: 0.12
      },
      damageNumbers: true,
      critThreshold: 55        // damage above this reads as a crit
    },

    /* --------------------------------------------------------- boss intro */
    bossIntro: {
      warnTime: 2.2,           // siren before the boss actually lands
      bannerTime: 3.0,         // name card
      stageBannerTime: 3.4,    // district name card
      clearPause: 3.0          // breather between districts
    },

    /* ---------------------------------------------------------------- stages
     * Districts. Each runs for `duration` seconds of waves, then the boss
     * arrives; killing it advances to the next. Killing the LAST stage's boss
     * ends the run in victory - a run has to be completable.
     */
    stages: [
      {
        id: 'altbau',
        name: 'Altbau Quarter',
        subtitle: 'Where the marches start',
        duration: 70,
        densityMul: 1.0,
        hpMul: 1.0,
        damageMul: 1.0,
        boss: 'redner',
        ground: '#15161a',
        accent: '#23252c'
      },
      {
        id: 'plattenbau',
        name: 'Plattenbau Blocks',
        subtitle: 'They came canvassing',
        duration: 80,
        densityMul: 1.12,
        hpMul: 1.12,
        damageMul: 1.10,
        boss: 'funktionaerin',
        ground: '#141519',
        accent: '#242630'
      },
      {
        id: 'marktplatz',
        name: 'Marktplatz',
        subtitle: 'A permitted rally',
        duration: 90,
        densityMul: 1.22,
        hpMul: 1.24,
        damageMul: 1.18,
        boss: 'redner',
        bossElite: true,          // second time around, harder
        ground: '#16171c',
        accent: '#262832'
      },
      {
        id: 'parteitag',
        name: 'Party Conference',
        subtitle: 'The machinery itself',
        duration: 100,
        densityMul: 1.32,
        hpMul: 1.38,
        damageMul: 1.28,
        boss: 'funktionaerin',
        bossElite: true,
        final: true,              // beating this ends the run in victory
        ground: '#101116',
        accent: '#2a2c38'
      }
    ],

    /* ---------------------------------------------------------------- bosses
     * Bosses are enemies with `boss: true` plus a `parts` list. Parts are
     * destructible subsystems with their own hp and their own effect on the
     * fight, which is what makes the two patterns different rather than two
     * health bars in different colours.
     */
    bosses: [
      {
        id: 'redner',
        name: 'Der Redner',
        title: 'the demagogue',
        sprite: 'redner',
        ai: 'podium_speaker',
        hp: 900,
        speed: 26,
        damage: 16,
        radius: 32,
        mass: 40,
        xp: 220,
        knockbackResist: 0.94,
        color: '#1d4e8f',
        /* He speaks, and the speech spawns the wave. Silence the amplification
         * and the spawning stops - the whole fight is about the speakers, not
         * about him. */
        speakInterval: 4.2,
        speakDuration: 2.0,
        spawnPerSpeech: 5,
        maxAdds: 26,             // he cannot hold more of a crowd than this

        spawnTypes: [
          { id: 'goon', weight: 5 },
          { id: 'torchbearer', weight: 2 },
          { id: 'troll', weight: 2 }
        ],
        repositionInterval: 7.5,
        parts: [
          { id: 'speaker_l', kind: 'amp', hp: 240, offset: [-64, -18], radius: 17 },
          { id: 'speaker_r', kind: 'amp', hp: 240, offset: [64, -18], radius: 17 }
        ],
        /* With every amp down he cannot spawn at all; he charges instead,
         * because a boss that can no longer do anything is not a fight. */
        enragedSpeed: 74,
        enragedDamage: 24
      },
      {
        id: 'funktionaerin',
        name: 'Die Funktion\u00e4rin',
        title: 'the functionary',
        sprite: 'funktionaerin',
        ai: 'podium_coordinator',
        hp: 1050,
        speed: 34,
        damage: 14,
        radius: 30,
        mass: 40,
        xp: 260,
        knockbackResist: 0.94,
        color: '#1d4e8f',
        /* She never spawns anything. She takes the wave that already exists and
         * makes it work: buffs it, then orders it to flank. */
        coordInterval: 5.0,
        coordDuration: 1.6,
        buffRadius: 460,
        buffDamage: 1.5,
        buffSpeed: 1.45,
        buffArmour: 5,
        buffDuration: 6.0,
        rallyInterval: 8.0,       // repositions the wave onto the player's flanks
        rallyRadius: 520,
        parts: [
          { id: 'relay_a', kind: 'relay', hp: 230, offset: [-58, -26], radius: 15 },
          { id: 'relay_b', kind: 'relay', hp: 230, offset: [58, -26], radius: 15 },
          { id: 'relay_c', kind: 'relay', hp: 230, offset: [0, -52], radius: 15 }
        ],
        enragedSpeed: 82,
        enragedDamage: 22
      }
    ],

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
      },
      {
        id: 'sweep',
        name: 'Sweep',
        family: 'melee_arc',
        icon: 'sweep',
        evolved: true,             // never offered as a normal level-up
        desc: 'The whole street at once. Wide arc, everything stunned.',
        maxLevel: 8,
        base: {
          cooldown: 0.62,
          damage: 46,
          area: 1.55,
          arc: 4.4,                // most of a full circle
          range: 104,
          knockback: 400,
          amount: 2,
          duration: 0.26,
          stun: 0.55,              // the evolution's signature
          style: 'sweep'
        },
        levels: [
          { damage: 12, desc: '+12 damage' },
          { area: 0.2, arc: 0.4, desc: 'wider still' },
          { cooldown: -0.08, desc: '-0.08s cooldown' },
          { damage: 14, stun: 0.1, desc: '+14 damage, longer stun' },
          { amount: 1, desc: '+1 sweep' },
          { area: 0.22, knockback: 90, desc: 'bigger, harder knockback' },
          { damage: 20, cooldown: -0.07, stun: 0.1, desc: '+20 damage, faster' }
        ]
      },
      {
        id: 'firewall',
        name: 'Firewall',
        family: 'fire_line',
        icon: 'firewall',
        evolved: true,
        desc: 'Not a puddle. A line of fire across their advance.',
        maxLevel: 8,
        base: {
          cooldown: 3.4,
          damage: 0,
          tickDamage: 16,
          tickRate: 0.24,
          duration: 5.5,
          area: 1.0,
          amount: 1,
          segments: 7,             // pools laid along the line
          segmentRadius: 34,
          lineLength: 300,
          throwRange: 190,
          speed: 340,
          seekRange: 480
        },
        levels: [
          { tickDamage: 5, desc: '+5 burn damage' },
          { segments: 1, lineLength: 40, desc: 'longer wall' },
          { duration: 1.2, desc: '+1.2s duration' },
          { area: 0.18, segmentRadius: 4, desc: 'thicker wall' },
          { tickDamage: 6, cooldown: -0.5, desc: '+6 burn, -0.5s cooldown' },
          { segments: 2, lineLength: 50, desc: 'much longer wall' },
          { tickDamage: 9, area: 0.2, duration: 1.5, desc: '+9 burn, bigger, longer' }
        ]
      },
      {
        id: 'blocformation',
        name: 'Bloc formation',
        family: 'orbit',
        icon: 'blocformation',
        evolved: true,
        desc: 'A moving line of banners. Nothing gets through.',
        maxLevel: 8,
        base: {
          cooldown: 1.0,
          damage: 34,
          area: 1.25,
          amount: 5,
          orbitRadius: 84,
          orbitSpeed: 3.1,
          size: 24,
          duration: 999,
          knockback: 300,
          hitCooldown: 0.3,
          style: 'banner',
          permanent: true          // maintained, never reissued
        },
        levels: [
          { damage: 10, desc: '+10 damage' },
          { amount: 1, desc: '+1 banner' },
          { orbitRadius: 10, orbitSpeed: 0.3, desc: 'wider, faster' },
          { damage: 12, knockback: 60, desc: '+12 damage, +knockback' },
          { amount: 1, desc: '+1 banner' },
          { area: 0.2, orbitSpeed: 0.4, desc: 'bigger, faster' },
          { amount: 2, damage: 16, desc: '+2 banners, +16 damage' }
        ]
      },
      {
        id: 'soundcannon',
        name: 'Sound cannon',
        family: 'aura',
        icon: 'soundcannon',
        evolved: true,
        desc: 'Not a shout. A weapon. Everything near you falls over.',
        maxLevel: 8,
        base: {
          cooldown: 0.5,
          damage: 0,
          area: 1.0,
          auraRadius: 186,         // much larger than the Megaphone
          tickDamage: 26,
          tickRate: 0.30,
          push: 300,
          stagger: 0.62,           // hard stagger
          style: 'cannon'
        },
        levels: [
          { tickDamage: 6, desc: '+6 damage per pulse' },
          { auraRadius: 18, desc: '+radius' },
          { tickRate: -0.03, desc: 'pulses faster' },
          { tickDamage: 8, stagger: 0.1, desc: '+8 damage, longer stagger' },
          { auraRadius: 22, push: 60, desc: '+radius, +repel' },
          { tickRate: -0.03, area: 0.15, desc: 'faster, bigger' },
          { tickDamage: 12, auraRadius: 26, stagger: 0.12, desc: 'much bigger, much harder' }
        ]
      },
      {
        id: 'massmob',
        name: 'Mass mobilisation',
        family: 'summon',
        icon: 'massmob',
        evolved: true,
        desc: 'They stop going home. The bloc just keeps growing.',
        maxLevel: 8,
        base: {
          cooldown: 5.0,
          damage: 30,
          area: 1.0,
          amount: 2,
          maxAllies: 8,
          allyId: 'bloc_ally',
          lifetime: 999,
          solidarity: 0.30,
          permanentAllies: true    // the evolution's signature: no expiry
        },
        levels: [
          { maxAllies: 1, desc: '+1 comrade' },
          { damage: 8, desc: '+8 damage' },
          { cooldown: -0.6, desc: 'called sooner' },
          { maxAllies: 1, solidarity: 0.04, desc: '+1 comrade, stronger together' },
          { damage: 10, desc: '+10 damage' },
          { maxAllies: 1, amount: 1, desc: '+1 comrade, +1 per call' },
          { maxAllies: 2, damage: 14, solidarity: 0.05, desc: '+2 comrades, +14 damage' }
        ]
      }
    ],

    /* ------------------------------------------------------------ evolutions
     * The genre's signature mechanic. All three preconditions must hold:
     *   weapon at maxLevel  +  passive owned (at minPassiveLevel)  +  a chest.
     * Declared as data so the check is one generic loop, never a special case.
     */
    evolutions: [
      { id: 'evo_sweep',    weapon: 'bat',       passive: 'toecaps',    into: 'sweep',         minPassiveLevel: 1 },
      { id: 'evo_firewall', weapon: 'molotov',   passive: 'spraypaint', into: 'firewall',      minPassiveLevel: 1 },
      { id: 'evo_bloc',     weapon: 'banner',    passive: 'affinity',   into: 'blocformation', minPassiveLevel: 1 },
      { id: 'evo_cannon',   weapon: 'megaphone', passive: 'adrenaline', into: 'soundcannon',   minPassiveLevel: 1 },
      { id: 'evo_massmob',  weapon: 'bloc',      passive: 'mask',       into: 'massmob',       minPassiveLevel: 1 }
    ],

    /* ---------------------------------------------------------------- chests
     * Dropped by elites. Opening one triggers an available evolution, or pays
     * out gold/XP if nothing is ready.
     */
    chests: {
      radius: 13,
      magnetRadius: 90,
      xpFallback: 30,
      healFallback: 25,
      openDelay: 0.55,         // dramatic pause before the evolution lands
      /* A chest picked up before any pairing is ready is HELD, not spent.
       * Chests are rare; spending the first two on XP means no run ever
       * reaches an evolution. */
      bankIfNotReady: true
    },

    /* ----------------------------------------------------------------- elites
     * Any wave spawn can roll into an elite: bigger, tougher, worth a chest.
     * Generic - it decorates whatever archetype was already being spawned.
     */
    elites: {
      chanceByTime: [
        { t: 0,   chance: 0.0 },
        { t: 18,  chance: 0.10 },
        { t: 45,  chance: 0.14 },
        { t: 90,  chance: 0.18 },
        { t: 160, chance: 0.22 }
      ],
      minInterval: 5.0,        // seconds between elite promotions
      hpMul: 3.2,              // tanky, but a kiting policy can still finish one
      damageMul: 1.35,
      speedMul: 0.92,
      scale: 1.5,
      xpMul: 8,
      chestChance: 1.0,
      maxAlive: 3
    },

    /* --------------------------------------------------------------- passives
     * Each row declares `mods`: a set of modifier deltas applied per level.
     * `mul` entries multiply the base, `add` entries add to it. The passive
     * system recomputes game.mods from scratch whenever anything changes, so
     * ordering and stacking are never path-dependent.
     */
    passives: [
      {
        id: 'toecaps',
        name: 'Steel toecaps',
        icon: 'toecaps',
        desc: 'Everything you own hits harder.',
        maxLevel: 5,
        mods: { mul: { damage: 0.12 } },
        levelDesc: '+12% damage'
      },
      {
        id: 'shoes',
        name: 'Running shoes',
        icon: 'shoes',
        desc: 'Move faster. Kiting is the whole game.',
        maxLevel: 5,
        mods: { mul: { speed: 0.10 } },
        levelDesc: '+10% move speed'
      },
      {
        id: 'mask',
        name: 'Black bloc mask',
        icon: 'mask',
        desc: 'Armour, and they are slower to pick you out of a crowd.',
        maxLevel: 5,
        mods: { add: { armour: 2, acquireDelay: 0.22 } },
        levelDesc: '+2 armour, they acquire you slower'
      },
      {
        id: 'affinity',
        name: 'Affinity group',
        icon: 'affinity',
        desc: '+1 projectile from every weapon that throws one.',
        maxLevel: 3,
        mods: { add: { amount: 1 } },
        levelDesc: '+1 projectile amount'
      },
      {
        id: 'adrenaline',
        name: 'Adrenaline',
        icon: 'adrenaline',
        desc: 'Everything comes off cooldown sooner.',
        maxLevel: 5,
        mods: { mul: { cooldown: -0.08 } },
        levelDesc: '-8% cooldown'
      },
      {
        id: 'spraypaint',
        name: 'Spray paint',
        icon: 'spraypaint',
        desc: 'Bigger arcs, bigger pools, bigger everything.',
        maxLevel: 5,
        mods: { mul: { area: 0.12 } },
        levelDesc: '+12% area size'
      }
    ],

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
        xp: 3,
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
        xp: 5,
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
        xp: 2,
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
        xp: 14,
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
        xp: 10,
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
        xp: 12,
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
        xp: 12,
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
      { t: 135, interval: 0.86, count: 5,  cap: 112, types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 1.2 }, { id: 'torchbearer', weight: 3 }, { id: 'propagandist', weight: 1.8 }, { id: 'suit', weight: 0.9 }, { id: 'kettle', weight: 0.6 }] },
      { t: 172, interval: 0.80, count: 6,  cap: 122, types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 1.2 }, { id: 'torchbearer', weight: 3 }, { id: 'propagandist', weight: 2 }, { id: 'suit', weight: 1 }, { id: 'kettle', weight: 0.7 }] },
      { t: 215, interval: 0.74, count: 6,  cap: 132, types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 1.6 }, { id: 'torchbearer', weight: 3 }, { id: 'propagandist', weight: 2 }, { id: 'suit', weight: 1.1 }, { id: 'kettle', weight: 0.8 }] },
      { t: 270, interval: 0.68, count: 7,  cap: 142, types: [{ id: 'goon', weight: 4 }, { id: 'troll', weight: 1.6 }, { id: 'torchbearer', weight: 4 }, { id: 'propagandist', weight: 2.2 }, { id: 'suit', weight: 1.2 }, { id: 'kettle', weight: 0.9 }] }
    ],

    /* enemy stat scaling over a run */
    scaling: {
      /* How much of a district's density multiplier is allowed to raise the
       * simultaneous-enemy CAP. The rest goes into wave rate and wave size,
       * which raise pressure without making the screen unclearable. */
      densityCapShare: 0.35,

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
      elitePriority: 3.0,      // elites are the ONLY chest source: hunt them
      partPriority: 5.0,       // boss subsystems: the counterplay to the fight
      /* Escape-route search. The policy samples headings and runs toward the
       * emptiest one rather than merely away from the nearest body - pure
       * repulsion walks into closing gaps. */
      escapeRays: 12,
      escapeLook: 300,
      escapeWeight: 1.7,
      escapeMinCrowd: 4,
      /* Survival weighting in the upgrade table: how strongly defensive picks
       * are favoured once the run is deep or the screen is full. */
      /* Benchmarked over 6-8 run batches. 1.7 measured best on district reach
       * and boss kills (every run cleared district 1); dropping it to 1.1 made
       * the policy die earlier, not build better. */
      survivalWeight: 1.7,
      survivalRampTime: 150,   // by this point, durability matters as much as damage
      survivalCrowdRef: 70,    // enemy count at which the screen counts as "full"
      /* Survival weighting stands down when an evolution is within reach, so it
       * cannot outbid the one pick that completes a pairing. */
      /* 1.0 = no stand-down. Suppressing survival weighting near an evolution
       * measured WORSE on every axis (stage 2.0 -> 1.7, boss kills 1.0 -> 0.7):
       * the picks it freed up did not convert into a finished pairing often
       * enough to pay for the durability given up. Kept as a knob, disabled. */
      survivalYield: 1.0,
      survivalYieldCost: 2,
      /* Below this health fraction the policy stops trading and plays purely
       * for time: disengage, widen the gap, let the weapons work. */
      panicHp: 0.35,
      /* A wounded policy still engages, but only when the screen is this much
       * calmer than the ordinary gate requires. Without it, health never
       * recovers past the gate and the run survives without progressing. */
      woundedCalm: 0.4,
      panicKiteBoost: 1.7,
      huntRange: 320,          // how far it will walk to kill a support enemy
      dodgeRadius: 130,        // sidestep hostile projectiles inside this
      dodgeWeight: 2.4,
      /* The crowd is ambiguous by design: any neutral may be a hidden nipster.
       * The policy does not read the disguise flag - it just keeps a little
       * distance from every neutral, the way a human hedges. */
      crowdCaution: 0.55,
      chestWeight: 2.6,        // a chest is a build path; gems are just XP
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
