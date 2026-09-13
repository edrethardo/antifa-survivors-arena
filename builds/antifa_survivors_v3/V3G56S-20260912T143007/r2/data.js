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
    })
  ]),
  enemies: Object.freeze([
    Object.freeze({ id: "skinhead_goon", name: "Skinhead goon", behavior: "chaser", hp: 30, speed: 58, damage: 9, radius: 14, contactCooldown: .72, xp: 1, factionColor: "#245c9e", unlockWave: 1, weight: 12 }),
    Object.freeze({ id: "torchbearer", name: "Torchbearer", behavior: "formation", hp: 58, speed: 37, damage: 14, radius: 16, contactCooldown: .92, xp: 3, factionColor: "#1f5a91", unlockWave: 2, weight: 3 }),
    Object.freeze({ id: "troll", name: "Troll", behavior: "swarm", hp: 14, speed: 92, damage: 5, radius: 9, contactCooldown: .55, xp: 1, factionColor: "#3179b8", unlockWave: 3, weight: 5, swarm: 3 })
  ]),
  upgrades: Object.freeze([
    Object.freeze({ id: "baseball_bat", kind: "weapon", target: "baseball_bat", name: "Baseball bat", description: "Wider, harder melee swings", autoplayWeight: 6 }),
    Object.freeze({ id: "brick", kind: "weapon", target: "brick", name: "Brick", description: "Reliable nearest-target throw", autoplayWeight: 10 }),
    Object.freeze({ id: "molotov", kind: "weapon", target: "molotov", name: "Molotov cocktail", description: "Lob a lasting burning pool", autoplayWeight: 9 }),
    Object.freeze({ id: "chain", kind: "weapon", target: "chain", name: "Chain", description: "Pierces out and back", autoplayWeight: 8 })
  ]),
  progression: Object.freeze({ baseXp: 5, perLevel: 4, maxWeapons: 4 })
});
