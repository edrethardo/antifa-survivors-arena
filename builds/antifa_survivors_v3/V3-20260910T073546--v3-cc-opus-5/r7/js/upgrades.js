/* upgrades.js -- generic level-up offer generation.
 *
 * Cards are produced from data: every owned weapon below max level yields its
 * next-level row, every unowned weapon yields a "new weapon" card, every
 * non-maxed stat upgrade yields its row. No card is special-cased.
 */
(function (root) {
  'use strict';

  var CONFIG = root.CONFIG, Weapons = root.Weapons;

  var Upgrades = {

    /* every card that is legal right now */
    pool: function (g) {
      var out = [], i;

      for (i = 0; i < g.weapons.length; i++) {
        var inst = g.weapons[i];
        if (inst.level >= CONFIG.player.maxWeaponLevel) continue;
        var row = (inst.def.levels || [])[inst.level - 1];
        if (!row) continue;
        out.push({
          key: 'w:' + inst.id,
          kind: 'weapon',
          id: inst.id,
          name: inst.def.name,
          sub: 'Level ' + (inst.level + 1),
          desc: row.desc || 'Improved',
          icon: inst.id,
          colour: inst.def.colour,
          weight: 1.4
        });
      }

      /* weapons not yet owned (weapon slots open up as content lands) */
      if (g.weapons.length < g.weaponSlots) {
        for (i = 0; i < CONFIG.weapons.length; i++) {
          var wd = CONFIG.weapons[i];
          if (wd.hidden) continue;
          if (Weapons.find(g, wd.id)) continue;
          out.push({
            key: 'w:' + wd.id,
            kind: 'newweapon',
            id: wd.id,
            name: wd.name,
            sub: 'New weapon',
            desc: wd.desc,
            icon: wd.id,
            colour: wd.colour,
            /* `offerWeight` lets a weapon row say how often it wants to show
               up in a draw. The autoplay weight table can only choose between
               the three cards it is shown, so a weapon that anchors a whole
               feature says so here rather than relying on the roll. */
            weight: 1.6 * (wd.offerWeight || 1)
          });
        }
      }

      /* passive items: a new one only while a slot is free, a rank in one you
         already hold whenever it is below its cap */
      for (i = 0; i < CONFIG.passives.length; i++) {
        var pd = CONFIG.passives[i];
        var held = null;
        for (var j = 0; j < g.passives.length; j++) if (g.passives[j].id === pd.id) held = g.passives[j];
        if (held && held.level >= (pd.max || 1)) continue;
        if (!held && g.passives.length >= g.passiveSlots) continue;
        out.push({
          key: 'p:' + pd.id,
          kind: 'passive',
          id: pd.id,
          name: pd.name,
          sub: held ? ('Rank ' + (held.level + 1)) : 'New passive',
          desc: pd.desc,
          icon: pd.id,
          colour: pd.colour,
          weight: (pd.weight == null ? 1 : pd.weight) * (held ? 1 : 1.25)
        });
      }

      for (i = 0; i < CONFIG.upgrades.length; i++) {
        var u = CONFIG.upgrades[i];
        var have = g.upgradeCounts[u.id] || 0;
        if (have >= (u.max || 1)) continue;
        out.push({
          key: 'u:' + u.id,
          kind: 'stat',
          id: u.id,
          name: u.name,
          sub: u.repeatable ? '' : ('Rank ' + (have + 1)),
          desc: u.desc,
          icon: u.icon,
          weight: u.weight == null ? 1 : u.weight
        });
      }

      return out;
    },

    /* weighted sample without replacement */
    roll: function (g, n) {
      var pool = this.pool(g);
      var picks = [];
      while (picks.length < n && pool.length) {
        var total = 0, i;
        for (i = 0; i < pool.length; i++) total += pool[i].weight;
        var r = g.rng() * total, idx = pool.length - 1;
        for (i = 0; i < pool.length; i++) {
          r -= pool[i].weight;
          if (r <= 0) { idx = i; break; }
        }
        picks.push(pool[idx]);
        pool.splice(idx, 1);
      }
      /* nothing left to offer: fall back to a heal so a level-up is never a
         dead end */
      if (!picks.length) {
        picks.push({
          key: 'u:firstaid', kind: 'stat', id: 'firstaid', name: 'First aid',
          sub: '', desc: 'Restore 40 HP now', icon: 'cross', weight: 1
        });
      }
      return picks;
    },

    apply: function (g, card) {
      if (!card) return;
      if (card.kind === 'weapon') {
        var inst = Weapons.find(g, card.id);
        if (inst) inst.level = Math.min(CONFIG.player.maxWeaponLevel, inst.level + 1);
      } else if (card.kind === 'newweapon') {
        Weapons.add(g, card.id);
      } else if (card.kind === 'passive') {
        g.addPassive(card.id);
      } else if (card.kind === 'stat') {
        var u = CONFIG.upgradeById[card.id];
        if (u) {
          u.apply(g);
          g.upgradeCounts[u.id] = (g.upgradeCounts[u.id] || 0) + 1;
        }
      }
      g.takenUpgrades.push(card.name);
    }
  };

  root.Upgrades = Upgrades;
})(window);
