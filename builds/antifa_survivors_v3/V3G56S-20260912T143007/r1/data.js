"use strict";

// Declared gameplay data. Generic systems in game.js consume these rows.
window.GAME_DATA = Object.freeze({
  weapons: Object.freeze([
    Object.freeze({
      id: "baseball_bat", name: "Baseball bat", family: "meleeArc", maxLevel: 8,
      levels: Object.freeze([
        { damage: 30, cooldown: 0.64, area: 92, arc: 1.72, knockback: 24 },
        { damage: 36, cooldown: 0.60, area: 98, arc: 1.80, knockback: 25 },
        { damage: 43, cooldown: 0.56, area: 104, arc: 1.90, knockback: 26 },
        { damage: 50, cooldown: 0.52, area: 110, arc: 2.00, knockback: 27 },
        { damage: 58, cooldown: 0.48, area: 118, arc: 2.10, knockback: 28 },
        { damage: 67, cooldown: 0.45, area: 126, arc: 2.20, knockback: 29 },
        { damage: 77, cooldown: 0.42, area: 134, arc: 2.30, knockback: 30 },
        { damage: 90, cooldown: 0.38, area: 145, arc: 2.42, knockback: 32 }
      ])
    })
  ]),
  enemies: Object.freeze([
    Object.freeze({
      id: "skinhead_goon", name: "Skinhead goon", behavior: "chaser",
      hp: 30, speed: 58, damage: 9, radius: 14, contactCooldown: 0.72,
      factionColor: "#245c9e", weight: 10
    })
  ]),
  upgrades: Object.freeze([
    Object.freeze({ id: "bat_level", kind: "weaponLevel", target: "baseball_bat", weight: 10 })
  ])
});
