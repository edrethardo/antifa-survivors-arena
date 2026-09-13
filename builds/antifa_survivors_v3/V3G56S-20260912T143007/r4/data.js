"use strict";

// All content and scaling are declared here; game.js supplies generic systems.
window.GAME_DATA = Object.freeze({
  weapons: Object.freeze([
    Object.freeze({
      id: "baseball_bat", name: "Baseball bat", family: "meleeArc", maxLevel: 8, icon: "BAT",
      levels: Object.freeze([
        { damage: 30, cooldown: .64, area: 92, arc: 1.72, knockback: 24, amount: 1 },
        { damage: 36, cooldown: .60, area: 98, arc: 1.80, knockback: 25, amount: 1 },
        { damage: 43, cooldown: .56, area: 104, arc: 1.90, knockback: 26, amount: 1 },
        { damage: 50, cooldown: .52, area: 110, arc: 2.00, knockback: 27, amount: 1 },
        { damage: 58, cooldown: .48, area: 118, arc: 2.10, knockback: 28, amount: 1 },
        { damage: 67, cooldown: .45, area: 126, arc: 2.20, knockback: 29, amount: 1 },
        { damage: 77, cooldown: .42, area: 134, arc: 2.30, knockback: 30, amount: 1 },
        { damage: 90, cooldown: .38, area: 145, arc: 2.42, knockback: 32, amount: 1 }
      ])
    }),
    Object.freeze({
      id: "brick", name: "Brick", family: "targetProjectile", maxLevel: 8, icon: "BRICK",
      levels: Object.freeze([
        { damage: 20, cooldown: 1.05, speed: 330, size: 7, lifetime: 1.65, amount: 1 },
        { damage: 25, cooldown: .98, speed: 345, size: 7, lifetime: 1.70, amount: 1 },
        { damage: 30, cooldown: .92, speed: 360, size: 8, lifetime: 1.75, amount: 1 },
        { damage: 36, cooldown: .86, speed: 375, size: 8, lifetime: 1.80, amount: 2 },
        { damage: 43, cooldown: .80, speed: 390, size: 9, lifetime: 1.85, amount: 2 },
        { damage: 51, cooldown: .74, speed: 405, size: 9, lifetime: 1.90, amount: 2 },
        { damage: 60, cooldown: .68, speed: 420, size: 10, lifetime: 1.95, amount: 3 },
        { damage: 72, cooldown: .58, speed: 445, size: 11, lifetime: 2.00, amount: 3 }
      ])
    }),
    Object.freeze({
      id: "molotov", name: "Molotov cocktail", family: "lobPool", maxLevel: 8, icon: "FIRE",
      levels: Object.freeze([
        { damage: 7, cooldown: 2.55, range: 210, flight: .68, area: 54, duration: 3.2, tick: .38, amount: 1 },
        { damage: 9, cooldown: 2.40, range: 225, flight: .66, area: 58, duration: 3.4, tick: .36, amount: 1 },
        { damage: 11, cooldown: 2.25, range: 240, flight: .64, area: 62, duration: 3.7, tick: .34, amount: 1 },
        { damage: 13, cooldown: 2.10, range: 255, flight: .62, area: 67, duration: 4.0, tick: .32, amount: 2 },
        { damage: 16, cooldown: 1.95, range: 270, flight: .60, area: 72, duration: 4.3, tick: .30, amount: 2 },
        { damage: 19, cooldown: 1.80, range: 285, flight: .58, area: 78, duration: 4.6, tick: .28, amount: 2 },
        { damage: 23, cooldown: 1.65, range: 305, flight: .56, area: 84, duration: 4.9, tick: .26, amount: 2 },
        { damage: 28, cooldown: 1.48, range: 330, flight: .52, area: 92, duration: 5.3, tick: .23, amount: 3 }
      ])
    }),
    Object.freeze({
      id: "chain", name: "Chain", family: "boomerang", maxLevel: 8, icon: "CHAIN",
      levels: Object.freeze([
        { damage: 18, cooldown: 1.65, speed: 255, range: 245, size: 9, amount: 1 },
        { damage: 23, cooldown: 1.55, speed: 270, range: 260, size: 9, amount: 1 },
        { damage: 28, cooldown: 1.45, speed: 285, range: 275, size: 10, amount: 1 },
        { damage: 34, cooldown: 1.35, speed: 300, range: 290, size: 10, amount: 2 },
        { damage: 41, cooldown: 1.25, speed: 315, range: 305, size: 11, amount: 2 },
        { damage: 49, cooldown: 1.15, speed: 330, range: 320, size: 11, amount: 2 },
        { damage: 58, cooldown: 1.05, speed: 350, range: 340, size: 12, amount: 2 },
        { damage: 70, cooldown: .90, speed: 375, range: 365, size: 13, amount: 3 }
      ])
    }),
    Object.freeze({
      id: "banner", name: "Banner", family: "orbit", maxLevel: 8, icon: "FLAG",
      levels: Object.freeze([
        { damage: 8, cooldown: .12, radius: 65, size: 15, speed: 1.8, knockback: 18, amount: 1, hitRate: .42 },
        { damage: 10, cooldown: .12, radius: 69, size: 16, speed: 1.9, knockback: 19, amount: 1, hitRate: .39 },
        { damage: 12, cooldown: .11, radius: 73, size: 17, speed: 2.0, knockback: 20, amount: 2, hitRate: .37 },
        { damage: 15, cooldown: .11, radius: 77, size: 18, speed: 2.1, knockback: 22, amount: 2, hitRate: .34 },
        { damage: 18, cooldown: .10, radius: 82, size: 19, speed: 2.2, knockback: 24, amount: 2, hitRate: .31 },
        { damage: 22, cooldown: .10, radius: 87, size: 20, speed: 2.3, knockback: 26, amount: 3, hitRate: .29 },
        { damage: 27, cooldown: .09, radius: 93, size: 21, speed: 2.45, knockback: 28, amount: 3, hitRate: .26 },
        { damage: 34, cooldown: .08, radius: 100, size: 23, speed: 2.65, knockback: 32, amount: 4, hitRate: .22 }
      ])
    }),
    Object.freeze({
      id: "megaphone", name: "Megaphone", family: "damageAura", maxLevel: 8, icon: "VOICE",
      levels: Object.freeze([
        { damage: 3, cooldown: .52, area: 58, knockback: 12, stagger: .12, amount: 1 },
        { damage: 4, cooldown: .48, area: 62, knockback: 13, stagger: .14, amount: 1 },
        { damage: 5, cooldown: .44, area: 67, knockback: 14, stagger: .16, amount: 1 },
        { damage: 7, cooldown: .40, area: 72, knockback: 15, stagger: .18, amount: 1 },
        { damage: 9, cooldown: .36, area: 78, knockback: 17, stagger: .20, amount: 1 },
        { damage: 12, cooldown: .32, area: 84, knockback: 19, stagger: .22, amount: 1 },
        { damage: 15, cooldown: .28, area: 91, knockback: 21, stagger: .25, amount: 1 },
        { damage: 20, cooldown: .23, area: 100, knockback: 25, stagger: .30, amount: 1 }
      ])
    }),
    Object.freeze({
      id: "paint_bomb", name: "Paint bomb", family: "randomZone", maxLevel: 8, icon: "PAINT",
      levels: Object.freeze([
        { damage: 2, cooldown: 2.8, range: 180, area: 48, duration: 3.2, tick: .55, slow: .68, accuracy: .28, amount: 1 },
        { damage: 3, cooldown: 2.6, range: 190, area: 52, duration: 3.5, tick: .52, slow: .65, accuracy: .32, amount: 1 },
        { damage: 4, cooldown: 2.4, range: 200, area: 56, duration: 3.8, tick: .49, slow: .62, accuracy: .36, amount: 1 },
        { damage: 5, cooldown: 2.2, range: 215, area: 61, duration: 4.1, tick: .46, slow: .59, accuracy: .40, amount: 2 },
        { damage: 7, cooldown: 2.0, range: 230, area: 66, duration: 4.4, tick: .43, slow: .56, accuracy: .44, amount: 2 },
        { damage: 9, cooldown: 1.8, range: 245, area: 72, duration: 4.7, tick: .40, slow: .53, accuracy: .48, amount: 2 },
        { damage: 12, cooldown: 1.6, range: 260, area: 79, duration: 5.0, tick: .37, slow: .50, accuracy: .53, amount: 2 },
        { damage: 16, cooldown: 1.35, range: 280, area: 88, duration: 5.5, tick: .33, slow: .46, accuracy: .60, amount: 3 }
      ])
    }),
    Object.freeze({
      id: "smoke_grenade", name: "Smoke grenade", family: "defensiveZone", maxLevel: 8, icon: "SMOKE",
      levels: Object.freeze([
        { damage: 0, cooldown: 5.8, range: 32, area: 62, duration: 3.4, amount: 1 },
        { damage: 0, cooldown: 5.4, range: 34, area: 67, duration: 3.8, amount: 1 },
        { damage: 0, cooldown: 5.0, range: 36, area: 72, duration: 4.2, amount: 1 },
        { damage: 0, cooldown: 4.6, range: 38, area: 78, duration: 4.6, amount: 1 },
        { damage: 0, cooldown: 4.2, range: 40, area: 84, duration: 5.0, amount: 1 },
        { damage: 0, cooldown: 3.8, range: 42, area: 91, duration: 5.5, amount: 2 },
        { damage: 0, cooldown: 3.4, range: 45, area: 99, duration: 6.0, amount: 2 },
        { damage: 0, cooldown: 2.9, range: 48, area: 108, duration: 6.8, amount: 2 }
      ])
    }),
    Object.freeze({
      id: "solidarity_bloc", name: "Solidarity bloc", family: "summonAlly", maxLevel: 8, icon: "BLOC",
      levels: Object.freeze([
        { damage: 8, cooldown: 5.2, speed: 92, lifetime: 11, maxAlive: 2, amount: 1, attackRate: .75 },
        { damage: 10, cooldown: 4.8, speed: 96, lifetime: 12, maxAlive: 3, amount: 1, attackRate: .70 },
        { damage: 12, cooldown: 4.4, speed: 100, lifetime: 13, maxAlive: 3, amount: 2, attackRate: .66 },
        { damage: 15, cooldown: 4.0, speed: 104, lifetime: 14, maxAlive: 4, amount: 2, attackRate: .62 },
        { damage: 18, cooldown: 3.6, speed: 108, lifetime: 15, maxAlive: 5, amount: 2, attackRate: .58 },
        { damage: 22, cooldown: 3.2, speed: 112, lifetime: 17, maxAlive: 6, amount: 2, attackRate: .54 },
        { damage: 27, cooldown: 2.8, speed: 117, lifetime: 19, maxAlive: 7, amount: 3, attackRate: .50 },
        { damage: 34, cooldown: 2.3, speed: 124, lifetime: 22, maxAlive: 9, amount: 3, attackRate: .44 }
      ])
    }),
    Object.freeze({
      id: "sound_system", name: "Sound system", family: "cooldownAura", maxLevel: 8, icon: "SOUND",
      levels: Object.freeze([
        { damage: 0, cooldown: .8, area: 88, cooldownReduction: .08, amount: 1 },
        { damage: 0, cooldown: .8, area: 98, cooldownReduction: .11, amount: 1 },
        { damage: 0, cooldown: .8, area: 108, cooldownReduction: .14, amount: 1 },
        { damage: 0, cooldown: .8, area: 119, cooldownReduction: .17, amount: 1 },
        { damage: 0, cooldown: .8, area: 130, cooldownReduction: .20, amount: 1 },
        { damage: 0, cooldown: .8, area: 142, cooldownReduction: .23, amount: 1 },
        { damage: 0, cooldown: .8, area: 155, cooldownReduction: .26, amount: 1 },
        { damage: 0, cooldown: .8, area: 170, cooldownReduction: .30, amount: 1 }
      ])
    }),
    Object.freeze({
      id: "flyer_drop", name: "Flyer drop", family: "convertProc", maxLevel: 8, icon: "FLYER",
      levels: Object.freeze([
        { damage: 6, cooldown: 1.5, chance: .07, weakHp: 22, allyLifetime: 10, amount: 1 },
        { damage: 7, cooldown: 1.4, chance: .09, weakHp: 25, allyLifetime: 11, amount: 1 },
        { damage: 8, cooldown: 1.3, chance: .11, weakHp: 28, allyLifetime: 12, amount: 1 },
        { damage: 10, cooldown: 1.2, chance: .13, weakHp: 32, allyLifetime: 13, amount: 1 },
        { damage: 12, cooldown: 1.1, chance: .16, weakHp: 36, allyLifetime: 14, amount: 1 },
        { damage: 15, cooldown: 1.0, chance: .19, weakHp: 41, allyLifetime: 15, amount: 1 },
        { damage: 18, cooldown: .9, chance: .22, weakHp: 47, allyLifetime: 17, amount: 1 },
        { damage: 22, cooldown: .75, chance: .26, weakHp: 55, allyLifetime: 20, amount: 1 }
      ])
    }),
    Object.freeze({
      id: "flare", name: "Flare", family: "randomStrike", maxLevel: 8, icon: "FLARE",
      levels: Object.freeze([
        { damage: 34, cooldown: 3.2, amount: 1, stun: .12 },
        { damage: 42, cooldown: 3.0, amount: 1, stun: .14 },
        { damage: 51, cooldown: 2.8, amount: 2, stun: .16 },
        { damage: 61, cooldown: 2.6, amount: 2, stun: .18 },
        { damage: 73, cooldown: 2.4, amount: 2, stun: .20 },
        { damage: 87, cooldown: 2.2, amount: 3, stun: .22 },
        { damage: 103, cooldown: 2.0, amount: 3, stun: .25 },
        { damage: 125, cooldown: 1.7, amount: 4, stun: .30 }
      ])
    })
  ]),
  enemies: Object.freeze([
    Object.freeze({ id: "skinhead_goon", name: "Skinhead goon", behavior: "chaser", hp: 30, speed: 58, damage: 9, radius: 14, contactCooldown: .72, xp: 1, factionColor: "#245c9e", unlockWave: 1, weight: 12 }),
    Object.freeze({ id: "torchbearer", name: "Torchbearer", behavior: "formation", hp: 58, speed: 37, damage: 14, radius: 16, contactCooldown: .92, xp: 3, factionColor: "#1f5a91", unlockWave: 2, weight: 3 }),
    Object.freeze({ id: "troll", name: "Troll", behavior: "swarm", hp: 14, speed: 92, damage: 5, radius: 9, contactCooldown: .55, xp: 1, factionColor: "#3179b8", unlockWave: 3, weight: 5, swarm: 3 }),
    Object.freeze({ id: "suit", name: "Suit", behavior: "buffer", hp: 145, speed: 31, damage: 0, radius: 18, contactCooldown: 1.0, xp: 6, factionColor: "#174979", unlockWave: 4, weight: 2, buffRadius: 135, speedBuff: 1.24, damageBuff: 1.30 }),
    Object.freeze({ id: "propagandist", name: "Propagandist", behavior: "ranged", hp: 48, speed: 43, damage: 7, radius: 14, contactCooldown: 1.0, xp: 4, factionColor: "#286aa3", unlockWave: 4, weight: 3, range: 270, preferredRange: 215, shotCooldown: 2.0, projectileSpeed: 175, debuffDuration: 3.2 }),
    Object.freeze({ id: "kettle", name: "Kettle", behavior: "blockade", hp: 230, speed: 0, damage: 0, radius: 29, contactCooldown: 1.0, xp: 8, factionColor: "#163f69", unlockWave: 5, weight: 1, knockbackResist: 1 }),
    Object.freeze({ id: "nipster", name: "Nipster", behavior: "infiltrator", hp: 52, speed: 22, revealedSpeed: 112, damage: 11, radius: 12, contactCooldown: .58, xp: 7, factionColor: "#245c9e", unlockWave: 4, weight: 2, revealDelayMin: 4, revealDelayMax: 8, convertCooldown: 3.5, convertRange: 170 })
  ]),
  upgrades: Object.freeze([
    Object.freeze({ id: "baseball_bat", kind: "weapon", target: "baseball_bat", name: "Baseball bat", description: "Wider, harder melee swings", autoplayWeight: 6 }),
    Object.freeze({ id: "brick", kind: "weapon", target: "brick", name: "Brick", description: "Reliable nearest-target throw", autoplayWeight: 10 }),
    Object.freeze({ id: "molotov", kind: "weapon", target: "molotov", name: "Molotov cocktail", description: "Lob a lasting burning pool", autoplayWeight: 9 }),
    Object.freeze({ id: "chain", kind: "weapon", target: "chain", name: "Chain", description: "Pierces out and back", autoplayWeight: 8 }),
    Object.freeze({ id: "banner", kind: "weapon", target: "banner", name: "Banner", description: "Orbiting defensive sweep", autoplayWeight: 10 }),
    Object.freeze({ id: "megaphone", kind: "weapon", target: "megaphone", name: "Megaphone", description: "Damaging repel aura", autoplayWeight: 11 }),
    Object.freeze({ id: "paint_bomb", kind: "weapon", target: "paint_bomb", name: "Paint bomb", description: "Slowing inaccurate splatter", autoplayWeight: 7 }),
    Object.freeze({ id: "smoke_grenade", kind: "weapon", target: "smoke_grenade", name: "Smoke grenade", description: "Break enemy targeting", autoplayWeight: 9 }),
    Object.freeze({ id: "solidarity_bloc", kind: "weapon", target: "solidarity_bloc", name: "Solidarity bloc", description: "Summon independent allies", autoplayWeight: 13 }),
    Object.freeze({ id: "sound_system", kind: "weapon", target: "sound_system", name: "Sound system", description: "Cooldown aura for the bloc", autoplayWeight: 12 }),
    Object.freeze({ id: "flyer_drop", kind: "weapon", target: "flyer_drop", name: "Flyer drop", description: "Recruit weakened enemies", autoplayWeight: 8 }),
    Object.freeze({ id: "flare", kind: "weapon", target: "flare", name: "Flare", description: "Strike random enemies anywhere", autoplayWeight: 10 })
  ]),
  progression: Object.freeze({ baseXp: 5, perLevel: 4, maxWeapons: 6 })
});
