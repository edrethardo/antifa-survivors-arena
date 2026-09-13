/* entities.js -- entity factories, enemy AI behaviours, damage resolution.
 *
 * Enemy AI is a dispatch table keyed by the `behavior` string in the enemy
 * config row. Adding an archetype = adding a row + (maybe) one function here.
 */
(function (root) {
  'use strict';

  var U = root.U, CONFIG = root.CONFIG;

  /* ------------------------------------------------------------- factories */

  function makePlayer(g) {
    var pc = CONFIG.player;
    var mods = {};
    for (var k in CONFIG.modDefaults) mods[k] = CONFIG.modDefaults[k];
    return {
      x: 0, y: 0, vx: 0, vy: 0,
      hp: pc.maxHp, maxHp: pc.maxHp,
      speed: pc.speed,
      radius: pc.radius,
      pickupRadius: pc.pickupRadius,
      regen: pc.regen,
      armour: pc.armour,
      iframes: 0,
      facing: { x: 1, y: 0 },
      facingAngle: 0,
      moving: false,
      walkPhase: 0,
      hurtFlash: 0,
      mods: mods,
      dead: false
    };
  }

  var _uid = 1;

  function makeEnemy(defId, x, y, elapsed) {
    var def = CONFIG.enemyById[defId];
    if (!def) return null;
    var d = CONFIG.difficulty;
    var mins = elapsed / 60;
    var hp = def.hp * (1 + d.hpPerMinute * mins);
    return {
      kind: 'enemy',
      uid: _uid++,            // unique per spawn: lets an effect remember who it already bit
      id: def.id,
      def: def,
      x: x, y: y,
      vx: 0, vy: 0,
      kx: 0, ky: 0,           // knockback velocity, decays
      hp: hp, maxHp: hp,
      speed: def.speed * (1 + d.speedPerMinute * mins),
      damage: def.damage * (1 + d.damagePerMinute * mins),
      radius: def.radius,
      mass: def.mass || 1,
      xp: Math.max(1, Math.round(def.xp * (1 + d.xpPerMinute * mins))),
      atkCd: 0,
      stun: 0,
      flash: 0,
      phase: Math.random() * U.TAU,
      hostile: true,
      dead: false
    };
  }

  function makeGem(x, y, value) {
    return { kind: 'gem', x: x, y: y, vx: 0, vy: 0, value: value, t: 0, magnet: false, dead: false };
  }

  function makeParticle(x, y, vx, vy, life, colour, size) {
    return { x: x, y: y, vx: vx, vy: vy, life: life, max: life, colour: colour, size: size, dead: false };
  }

  function makeFloater(x, y, text, colour) {
    return { x: x, y: y, text: text, colour: colour, life: 0.8, dead: false };
  }

  /* ------------------------------------------------------- enemy behaviours */

  var _beh = [];

  var ENEMY_BEHAVIORS = {
    /* baseline: walk straight at the player */
    chase: function (e, dt, g) {
      var dx = g.player.x - e.x, dy = g.player.y - e.y;
      var d = U.len(dx, dy) || 1;
      e.vx = dx / d * e.speed;
      e.vy = dy / d * e.speed;
    },

    /* Torchbearer: walks at the player, but steers toward the average heading
       of the torchbearers around it, so a scattered spawn closes into a line
       and the group advances as a block. Params come from the enemy row
       (`march: {alignRadius, align}`). */
    march: function (e, dt, g) {
      var dx = g.player.x - e.x, dy = g.player.y - e.y;
      var d = U.len(dx, dy) || 1;
      var tx = dx / d, ty = dy / d;

      var cfg = e.def.march || {};
      var r = cfg.alignRadius || 80, w = cfg.align || 0.4;
      var near = g.enemyGrid.query(e.x, e.y, r, _beh);
      var ax = 0, ay = 0, n = 0;
      for (var i = 0; i < near.length; i++) {
        var o = near[i];
        if (o === e || o.dead || o.id !== e.id) continue;
        var ov = U.len(o.vx, o.vy);
        if (ov < 1) continue;
        ax += o.vx / ov; ay += o.vy / ov; n++;
      }
      if (n) {
        ax /= n; ay /= n;
        tx += ax * w; ty += ay * w;
        var tl = U.len(tx, ty) || 1;
        tx /= tl; ty /= tl;
      }
      e.vx = tx * e.speed;
      e.vy = ty * e.speed;
    },

    /* Troll: charges, but weaves side to side so a swarm reads as a scatter of
       darting bodies rather than a solid arrow. */
    swarm: function (e, dt, g) {
      var dx = g.player.x - e.x, dy = g.player.y - e.y;
      var d = U.len(dx, dy) || 1;
      var tx = dx / d, ty = dy / d;
      var cfg = e.def.swarm || {};
      e.phase += (cfg.weave || 2.4) * dt;
      var wob = Math.sin(e.phase) * (cfg.amp || 0.4);
      /* push sideways along the perpendicular */
      var px = -ty, py = tx;
      tx += px * wob; ty += py * wob;
      var tl = U.len(tx, ty) || 1;
      e.vx = tx / tl * e.speed;
      e.vy = ty / tl * e.speed;
    }
  };

  /* ------------------------------------------------------------- simulation */

  function updateEnemies(g, dt) {
    var list = g.enemies, i, e;
    var grid = g.enemyGrid;
    grid.clear();
    for (i = 0; i < list.length; i++) grid.insert(list[i]);

    var near = [];
    for (i = 0; i < list.length; i++) {
      e = list[i];
      if (e.dead) continue;

      if (e.flash > 0) e.flash -= dt;
      if (e.atkCd > 0) e.atkCd -= dt;

      if (e.stun > 0) {
        e.stun -= dt;
        e.vx = 0; e.vy = 0;
      } else {
        var beh = ENEMY_BEHAVIORS[e.def.behavior] || ENEMY_BEHAVIORS.chase;
        beh(e, dt, g);
      }

      /* knockback impulse decays fast */
      var damp = Math.exp(-9 * dt);
      e.kx *= damp; e.ky *= damp;
      if (Math.abs(e.kx) < 1) e.kx = 0;
      if (Math.abs(e.ky) < 1) e.ky = 0;

      e.x += (e.vx + e.kx) * dt;
      e.y += (e.vy + e.ky) * dt;

      /* soft separation so the mob spreads into a crowd instead of a column */
      grid.query(e.x, e.y, e.radius * 2.2, near);
      var px = 0, py = 0, n = 0;
      for (var j = 0; j < near.length; j++) {
        var o = near[j];
        if (o === e || o.dead) continue;
        var ddx = e.x - o.x, ddy = e.y - o.y;
        var dd = U.len(ddx, ddy);
        var want = e.radius + o.radius;
        if (dd > 0.0001 && dd < want) {
          var push = (want - dd) / want;
          px += ddx / dd * push; py += ddy / dd * push; n++;
        } else if (dd <= 0.0001) {
          px += Math.cos(e.phase) * 0.5; py += Math.sin(e.phase) * 0.5; n++;
        }
      }
      if (n) {
        e.x += px * 26 * dt;
        e.y += py * 26 * dt;
      }

      /* contact damage */
      var pdx = g.player.x - e.x, pdy = g.player.y - e.y;
      var pd = U.len(pdx, pdy);
      if (pd < e.radius + g.player.radius && e.atkCd <= 0 && e.stun <= 0) {
        e.atkCd = e.def.contactCooldown;
        damagePlayer(g, e.damage, e);
      }

      /* despawn stragglers far outside the view so the cap isn't wasted */
      if (U.dist2(e.x, e.y, g.player.x, g.player.y) > g.despawnR2) {
        e.dead = true;
        g.enemiesDespawned++;
      }
    }
  }

  function damageEnemy(g, e, amount, kbx, kby, kb) {
    if (e.dead) return false;
    e.hp -= amount;
    e.flash = 0.09;
    if (kb && (kbx || kby)) {
      var d = U.len(kbx, kby) || 1;
      var resist = 1 - (e.def.knockbackResist || 0);
      e.kx += kbx / d * kb * resist / e.mass;
      e.ky += kby / d * kb * resist / e.mass;
    }
    if (e.hp <= 0) {
      killEnemy(g, e);
      return true;
    }
    g.spawnHitSpark(e.x, e.y, kbx, kby);
    return false;
  }

  function killEnemy(g, e) {
    if (e.dead) return;
    e.dead = true;
    g.kills++;
    g.gems.push(makeGem(e.x, e.y, e.xp));
    var pal = e.def.palette || {};
    for (var i = 0; i < 7; i++) {
      var a = Math.random() * U.TAU, s = 40 + Math.random() * 110;
      g.particles.push(makeParticle(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s,
        0.28 + Math.random() * 0.25, i % 3 === 0 ? '#e0e0e6' : (pal.jacket || '#2b56a8'), 1.5 + Math.random() * 2));
    }
    root.AudioSys.event('kill');
  }

  function damagePlayer(g, amount, src) {
    var p = g.player;
    if (p.iframes > 0 || p.dead || g.mode !== 'running') return;
    var dmg = Math.max(1, amount - p.armour);
    p.hp -= dmg;
    p.iframes = CONFIG.player.iframes;
    p.hurtFlash = 0.35;
    g.shake = Math.min(9, g.shake + 4.5);
    g.damageTaken += dmg;
    root.AudioSys.event('hit');
    if (p.hp <= 0) {
      p.hp = 0;
      g.onPlayerDeath();
    }
  }

  root.Entities = {
    makePlayer: makePlayer,
    makeEnemy: makeEnemy,
    makeGem: makeGem,
    makeParticle: makeParticle,
    makeFloater: makeFloater,
    updateEnemies: updateEnemies,
    damageEnemy: damageEnemy,
    killEnemy: killEnemy,
    damagePlayer: damagePlayer,
    ENEMY_BEHAVIORS: ENEMY_BEHAVIORS
  };
})(window);
