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
      status: null,           // the player can be debuffed too (leaflets)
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
      status: null,           // {statusId: secondsRemaining}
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

  /* ------------------------------------------------------------- statuses */
  /* A status is a timer on a target plus a row in CONFIG.statuses. Nothing
     that applies one knows what it does -- it names an id and a duration, and
     the systems that care read the row. Works on enemies and on the player. */

  function applyStatus(target, id, dur) {
    var def = CONFIG.statusById[id];
    if (!def || !target || target.dead) return;
    if (!target.status) target.status = {};
    var cur = target.status[id];
    /* refresh rather than stack: standing in the cloud keeps you lost */
    if (!cur || cur < dur) target.status[id] = dur;
  }

  function hasStatus(target, id) {
    return !!(target.status && target.status[id] > 0);
  }

  /* product of every active status's multiplier for one field (1 if none) */
  function statusMul(target, field) {
    if (!target.status) return 1;
    var m = 1;
    for (var id in target.status) {
      if (target.status[id] <= 0) continue;
      var def = CONFIG.statusById[id];
      if (def && def[field] != null) m *= def[field];
    }
    return m;
  }

  /* sum of an additive field across active statuses (0 if none) */
  function statusAdd(target, field) {
    if (!target.status) return 0;
    var v = 0;
    for (var id in target.status) {
      if (target.status[id] <= 0) continue;
      var def = CONFIG.statusById[id];
      if (def && def[field] != null) v += def[field];
    }
    return v;
  }

  function updateStatus(target, dt) {
    if (!target.status) return;
    for (var id in target.status) {
      target.status[id] -= dt;
      if (target.status[id] <= 0) delete target.status[id];
    }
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
    },

    /* Blinded: no idea where the player is, so it drifts on its last heading
       with a slow random turn. Not a config archetype -- the status routes
       here, and the enemy goes back to its own behaviour when it clears. */
    wander: function (e, dt, g) {
      if (e.wanderAng == null) e.wanderAng = Math.atan2(e.vy || 0, e.vx || 1);
      e.wanderAng += (Math.sin(g.time * 1.7 + e.phase * 3) * 1.3) * dt;
      e.vx = Math.cos(e.wanderAng) * e.speed * 0.7;
      e.vy = Math.sin(e.wanderAng) * e.speed * 0.7;
    },

    /* Suit: hangs back at `standoff` and pulses a buff over the enemies around
       it. It never closes and never attacks -- its whole contribution is the
       ring of rallied bodies in front of it. */
    handler: function (e, dt, g) {
      var cfg = e.def.buff || {};
      var dx = g.player.x - e.x, dy = g.player.y - e.y;
      var d = U.len(dx, dy) || 1;
      var want = cfg.standoff || 200;
      /* creep in or back off to hold the standoff band */
      var drive = U.clamp((d - want) / 90, -1, 1);
      e.vx = dx / d * e.speed * drive;
      e.vy = dy / d * e.speed * drive;
      /* drift sideways so it does not sit perfectly still */
      var px = -dy / d, py = dx / d;
      var slide = Math.sin(g.time * 0.7 + e.phase) * 0.35;
      e.vx += px * e.speed * slide;
      e.vy += py * e.speed * slide;

      e.buffCd = (e.buffCd || 0) - dt;
      if (e.buffCd <= 0) {
        e.buffCd = cfg.tick || 0.5;
        var near = g.enemyGrid.query(e.x, e.y, cfg.radius || 130, _beh);
        e.buffed = 0;
        for (var i = 0; i < near.length; i++) {
          var o = near[i];
          if (o === e || o.dead) continue;
          if (U.dist2(o.x, o.y, e.x, e.y) > (cfg.radius || 130) * (cfg.radius || 130)) continue;
          applyStatus(o, cfg.status || 'rally', cfg.dur || 1.1);
          e.buffed++;
        }
      }
    },

    /* Propagandist: closes to `standoff`, then throws leaflets. Blinded (in
       smoke) it cannot line up a shot at all. */
    ranged: function (e, dt, g) {
      var a = e.def.attack || {};
      var dx = g.player.x - e.x, dy = g.player.y - e.y;
      var d = U.len(dx, dy) || 1;
      var want = a.standoff || 200;
      var drive = U.clamp((d - want) / 70, -1, 1);
      e.vx = dx / d * e.speed * drive;
      e.vy = dy / d * e.speed * drive;
      var px = -dy / d, py = dx / d;
      var slide = Math.sin(g.time * 0.9 + e.phase) * 0.45;
      e.vx += px * e.speed * slide;
      e.vy += py * e.speed * slide;

      e.shotCd = (e.shotCd || 0) - dt;
      if (hasStatus(e, 'blind')) return;
      if (d > (a.range || 300)) return;
      if (e.shotCd > 0) return;
      e.shotCd = a.cooldown || 2.3;
      e.windup = 0.28;
      g.after(0.28, function () {
        if (e.dead || g.mode !== 'running') return;
        /* aim, degraded by any accuracy debuff riding on it */
        var jitter = statusAdd(e, 'aimJitter');
        var ang = Math.atan2(g.player.y - e.y, g.player.x - e.x);
        for (var k = 0; k < (a.amount || 1); k++) {
          var aa = ang + (g.rng() - 0.5) * ((a.spread || 0.1) + jitter);
          g.effects.push({
            type: 'eshot', src: e.id,
            x: e.x, y: e.y,
            vx: Math.cos(aa) * (a.speed || 220), vy: Math.sin(aa) * (a.speed || 220),
            ang: aa, spin: 7,
            r: a.radius || 9,
            damage: a.damage || 8,
            applies: a.applies, statusDur: a.statusDur || 4,
            life: a.life || 2.2, max: a.life || 2.2,
            colour: (e.def.palette || {}).paper || '#e9e6dc'
          });
        }
        root.AudioSys.event('enemy_shot');
      });
    },

    /* Kettle: walks to a ring around the player, then holds the line and
       creeps inward. Solid, so the ring is an actual wall -- the way out is
       through whichever link you break. */
    blockade: function (e, dt, g) {
      var cfg = e.def.blockade || {};
      var dx = e.x - g.player.x, dy = e.y - g.player.y;
      var d = U.len(dx, dy) || 1;
      /* the ring shrinks slowly once they have taken up position */
      if (e.ring == null) e.ring = cfg.ring || 130;
      if (d < e.ring + 30) e.ring = Math.max(56, e.ring - (cfg.close || 5) * dt);

      var err = d - e.ring;
      var ux = dx / d, uy = dy / d;
      /* radial: move to the ring. tangential: slide along it to close gaps. */
      var vr = -U.clamp(err / 40, -1, 1);
      var px = -uy, py = ux;
      var slide = 0;
      var near = g.enemyGrid.query(e.x, e.y, 90, _beh);
      for (var i = 0; i < near.length; i++) {
        var o = near[i];
        if (o === e || o.dead || o.id !== e.id) continue;
        var od = U.dist(o.x, o.y, e.x, e.y);
        if (od > 0.001 && od < 52) slide += ((e.x - o.x) * px + (e.y - o.y) * py) / od * 0.5;
      }
      slide = U.clamp(slide, -1, 1);
      var sp = e.speed * (Math.abs(err) > 24 ? 1 : 0.35);
      e.vx = (ux * vr + px * slide * 0.5) * sp;
      e.vy = (uy * vr + py * slide * 0.5) * sp;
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
      if (e.windup > 0) e.windup -= dt;
      updateStatus(e, dt);

      if (e.stun > 0) {
        e.stun -= dt;
        e.vx = 0; e.vy = 0;
      } else {
        /* a blinding status replaces the archetype's AI with a wander --
           it has lost the player, it has not lost its legs */
        var beh = hasStatus(e, 'blind')
          ? ENEMY_BEHAVIORS.wander
          : (ENEMY_BEHAVIORS[e.def.behavior] || ENEMY_BEHAVIORS.chase);
        beh(e, dt, g);
        var sm = statusMul(e, 'speedMul');
        if (sm !== 1) { e.vx *= sm; e.vy *= sm; }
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
      if (e.damage > 0 && pd < e.radius + g.player.radius && e.atkCd <= 0 && e.stun <= 0) {
        e.atkCd = e.def.contactCooldown;
        damagePlayer(g, e.damage * statusMul(e, 'damageMul'), e);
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
    if (p.iframes > 0 || p.dead || g.mode !== 'running') return false;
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
    return true;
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
    applyStatus: applyStatus,
    hasStatus: hasStatus,
    statusMul: statusMul,
    statusAdd: statusAdd,
    updateStatus: updateStatus,
    ENEMY_BEHAVIORS: ENEMY_BEHAVIORS
  };
})(window);
