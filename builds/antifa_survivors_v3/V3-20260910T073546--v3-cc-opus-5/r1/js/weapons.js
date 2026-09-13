/* weapons.js -- generic weapon runtime.
 *
 * A weapon instance is {id, def, level, cd}. Every frame the runtime ticks the
 * cooldown and, when it expires, calls the ONE function registered for the
 * weapon's `family`. Families are the VS function families (whip, magic wand,
 * cross, bible, garlic, ...); the twelve weapons are data rows on top of them.
 */
(function (root) {
  'use strict';

  var U = root.U, CONFIG = root.CONFIG, Entities = root.Entities;

  /* ------------------------------------------------------- stat resolution */
  /* base stats + per-level deltas, then the player's global modifiers */
  function resolve(g, inst) {
    var st = {};
    var b = inst.def.base, k;
    for (k in b) st[k] = b[k];
    var lv = inst.def.levels || [];
    for (var i = 0; i < inst.level - 1 && i < lv.length; i++) {
      var row = lv[i];
      for (k in row) {
        if (k === 'desc' || k === 'name') continue;
        st[k] = (st[k] || 0) + row[k];
      }
    }
    var m = g.player.mods;
    st.damage = (st.damage || 0) * m.damage * m.might;
    st.cooldown = Math.max(0.08, (st.cooldown || 1) * m.cooldown);
    st.area = (st.area || 0) * m.area;
    if (st.speed) st.speed *= m.speed;
    if (st.duration) st.duration *= m.duration;
    st.amount = (st.amount || 1) + (m.amount || 0);
    return st;
  }

  /* ---------------------------------------------------------- hit helpers */

  /* every live enemy inside a cone at (ox,oy) facing `ang`, half-width arc/2 */
  function enemiesInCone(g, ox, oy, radius, ang, arc, out) {
    out.length = 0;
    var cand = g.enemyGrid.query(ox, oy, radius + 24, g._scratch);
    var half = arc * 0.5;
    for (var i = 0; i < cand.length; i++) {
      var e = cand[i];
      if (e.dead) continue;
      var dx = e.x - ox, dy = e.y - oy;
      var d = U.len(dx, dy);
      if (d > radius + e.radius) continue;
      if (d > e.radius * 0.9) {
        var a = Math.atan2(dy, dx);
        if (Math.abs(U.angDiff(a, ang)) > half) continue;
      }
      out.push(e);
    }
    return out;
  }

  /* nearest live enemy within `radius`, or null */
  function nearestEnemy(g, ox, oy, radius) {
    var cand = g.enemyGrid.query(ox, oy, radius, g._scratch);
    var best = null, bd = radius * radius;
    for (var i = 0; i < cand.length; i++) {
      var e = cand[i];
      if (e.dead) continue;
      var d2 = U.dist2(e.x, e.y, ox, oy);
      if (d2 < bd) { bd = d2; best = e; }
    }
    return best;
  }

  /* ------------------------------------------------------------ aiming */
  /* Weapons declare `aim` as data; every family routes through this table, so
     a new weapon picks a targeting rule without touching family code. */
  var AIM = {
    facing: function (g) {
      var f = g.player.facing;
      return Math.atan2(f.y, f.x);
    },
    /* toward the closest enemy in range -- falls back to facing when alone */
    nearest: function (g, st) {
      var p = g.player;
      var e = nearestEnemy(g, p.x, p.y, (st.area || 100) * 1.9 + 40);
      if (!e) return AIM.facing(g);
      return Math.atan2(e.y - p.y, e.x - p.x);
    },
    random: function (g) { return g.rng() * U.TAU; }
  };

  function aimAngle(g, st) {
    return (AIM[st.aim] || AIM.facing)(g, st);
  }

  /* ------------------------------------------------------------- families */

  var FAMILIES = {

    /* Whip family -- Baseball bat. A melee arc with knockback, aimed by the
       weapon's own `aim` rule. Extra `amount` covers the opposite side,
       VS-style, slightly staggered so the swings read as separate hits. */
    melee_arc: function (g, inst, st) {
      for (var i = 0; i < st.amount; i++) {
        (function (n) {
          g.after(n * 0.12, function () {
            if (g.mode !== 'running') return;
            var ang = aimAngle(g, st);
            /* odd swings cover the other side */
            if (n % 2 === 1) ang += Math.PI;
            swing(g, inst, st, ang);
          });
        })(i);
      }
    }
  };

  function swing(g, inst, st, ang) {
    var p = g.player;
    var ox = p.x, oy = p.y;
    var hits = enemiesInCone(g, ox, oy, st.area, ang, st.arc, []);
    for (var i = 0; i < hits.length; i++) {
      var e = hits[i];
      Entities.damageEnemy(g, e, st.damage, e.x - ox, e.y - oy, st.knockback);
    }
    g.effects.push({
      type: 'arc',
      x: ox, y: oy, ang: ang, arc: st.arc, r: st.area,
      life: st.duration, max: st.duration,
      colour: inst.def.colour || '#ffffff',
      hits: hits.length
    });
    g.shake = Math.min(6, g.shake + (hits.length ? 1.6 : 0.5));
    root.AudioSys.event(hits.length ? 'swing_hit' : 'swing');
  }

  /* ----------------------------------------------------------- inventory */

  function makeInstance(id) {
    var def = CONFIG.weaponById[id];
    if (!def) return null;
    return { id: id, def: def, name: def.name, level: 1, cd: 0.25 };
  }

  function add(g, id) {
    var inst = makeInstance(id);
    if (!inst) return null;
    g.weapons.push(inst);
    return inst;
  }

  function find(g, id) {
    for (var i = 0; i < g.weapons.length; i++) if (g.weapons[i].id === id) return g.weapons[i];
    return null;
  }

  function update(g, dt) {
    for (var i = 0; i < g.weapons.length; i++) {
      var inst = g.weapons[i];
      var st = resolve(g, inst);
      inst.cd -= dt;
      if (inst.cd <= 0) {
        inst.cd += st.cooldown;
        if (inst.cd < 0) inst.cd = st.cooldown;
        var fam = FAMILIES[inst.def.family];
        if (fam) fam(g, inst, st);
      }
    }
  }

  function updateEffects(g, dt) {
    for (var i = 0; i < g.effects.length; i++) {
      var f = g.effects[i];
      f.life -= dt;
      if (f.life <= 0) f.dead = true;
    }
    U.compact(g.effects);
  }

  root.Weapons = {
    FAMILIES: FAMILIES,
    resolve: resolve,
    enemiesInCone: enemiesInCone,
    nearestEnemy: nearestEnemy,
    AIM: AIM,
    aimAngle: aimAngle,
    nearestEnemy: nearestEnemy,
    AIM: AIM,
    aimAngle: aimAngle,
    makeInstance: makeInstance,
    add: add,
    find: find,
    update: update,
    updateEffects: updateEffects
  };
})(window);
