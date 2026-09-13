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

  /* `g` is the run: the arrival is scaled by the clock AND by the district it
     arrives in. A row with `noScale` (bosses, their equipment) takes the
     district multiplier only -- a boss should be the boss of its district, not
     of how long you spent getting there. */
  function makeEnemy(defId, x, y, g) {
    var def = CONFIG.enemyById[defId];
    if (!def) return null;
    var d = CONFIG.difficulty;
    var mins = (g.elapsed || 0) / 60;
    var st = g.stage ? g.stage() : null;
    var m = (st && st.mul) || {};
    var t = def.noScale ? 0 : mins;
    var hp = def.hp * (1 + d.hpPerMinute * t) * (m.hp || 1);
    return {
      kind: 'enemy',
      uid: _uid++,            // unique per spawn: lets an effect remember who it already bit
      id: def.id,
      def: def,
      x: x, y: y,
      vx: 0, vy: 0,
      kx: 0, ky: 0,           // knockback velocity, decays
      hp: hp, maxHp: hp,
      speed: def.speed * (1 + d.speedPerMinute * t) * (m.speed || 1),
      damage: def.damage * (1 + d.damagePerMinute * t) * (m.damage || 1),
      radius: def.radius,
      mass: def.mass || 1,
      xp: Math.max(1, Math.round(def.xp * (1 + d.xpPerMinute * t) * (m.xp || 1))),
      atkCd: 0,
      stun: 0,
      flash: 0,
      age: 0,                 // seconds since it arrived: see acquireDelay
      elite: false,
      scale: 1,
      phase: Math.random() * U.TAU,
      status: null,           // {statusId: secondsRemaining}
      host: null,             // set on a boss part: the boss it belongs to
      partList: null,         // set on a boss: its parts
      formation: null,        // set while it is holding a slot in a formation
      hostile: true,
      /* a disguised enemy is drawn as, and is as untouchable as, a bystander:
         no weapon query returns it and it deals no contact damage until it
         drops the act. It borrows a real bystander variant to wear. */
      hidden: !!def.disguise,
      revealed: !def.disguise,
      variant: def.disguise
        ? Math.floor(Math.random() * CONFIG.bystanders.variants.length) % CONFIG.bystanders.variants.length
        : 0,
      dead: false
    };
  }

  /* Neutral crowd. Not in g.enemies, so no weapon can reach them -- and the
     nipster hides here precisely because of that. */
  function makeBystander(x, y, rng) {
    var vs = CONFIG.bystanders.variants;
    var vi = Math.floor(rng() * vs.length) % vs.length;
    return {
      kind: 'bystander',
      uid: _uid++,
      x: x, y: y, vx: 0, vy: 0,
      radius: CONFIG.bystanders.radius,
      variant: vi,
      ang: rng() * U.TAU,
      pause: rng() < CONFIG.bystanders.pauseChance ? 0.6 + rng() * 1.8 : 0,
      phase: rng() * U.TAU,
      walkPhase: 0,
      dead: false
    };
  }

  /* An ally is an enemy turned inside out: same shape of row, same kind of
     behaviour table, but it hunts the crowd instead of you. */
  function makeAlly(defId, x, y, opts) {
    var def = CONFIG.allyById[defId];
    if (!def) return null;
    opts = opts || {};
    var hp = opts.hp || 30;
    return {
      kind: 'ally',
      uid: _uid++,
      id: def.id,
      def: def,
      wid: opts.wid || null,   // which weapon put it here, for damage scaling
      x: x, y: y, vx: 0, vy: 0,
      kx: 0, ky: 0,
      hp: hp, maxHp: hp,
      damage: opts.damage || 10,
      scale: opts.scale || 0,  // extra damage per additional comrade alive
      speed: def.speed,
      radius: def.radius,
      /* life === null means no expiry at all (Mass mobilisation) */
      life: opts.life === null ? null : (opts.life || 12),
      maxLife: opts.life === null ? null : (opts.life || 12),
      atkCd: 0,
      swing: 0,                // >0 while the attack animation plays
      facing: 1,
      flash: 0,
      phase: Math.random() * U.TAU,
      walkPhase: 0,
      status: null,
      dead: false
    };
  }

  function makeGem(x, y, value) {
    return { kind: 'gem', x: x, y: y, vx: 0, vy: 0, value: value, t: 0, magnet: false, dead: false };
  }

  function makeParticle(x, y, vx, vy, life, colour, size) {
    return { x: x, y: y, vx: vx, vy: vy, life: life, max: life, colour: colour, size: size, dead: false };
  }

  function makeFloater(x, y, text, colour, life, size, rise) {
    life = life || 0.8;
    return { x: x, y: y, text: text, colour: colour, life: life, max: life,
             size: size || 11, rise: rise || 0, dead: false };
  }

  /* Damage numbers. Every hit on an enemy accumulates; the figure is only
     emitted once the merge window since the last one has passed, so ten burn
     ticks become one number that reads as the total rather than ten "3"s. */
  function accrueDamageNumber(g, e, amount) {
    var f = CONFIG.feel;
    if (!f.damageNumbers) return;
    e.dmgAccum = (e.dmgAccum || 0) + amount;
    if (e.dmgAt != null && g.elapsed - e.dmgAt < f.dmgMerge) return;
    var n = Math.round(e.dmgAccum);
    e.dmgAccum = 0;
    e.dmgAt = g.elapsed;
    if (n < f.dmgMin) return;
    if (g.floaters.length >= f.floaterCap) return;
    var big = n >= f.dmgBig;
    g.floaters.push(makeFloater(
      e.x + (Math.random() - 0.5) * 12, e.y - (e.radius || 10) - 4, String(n),
      big ? f.dmgBigColour : f.dmgColour,
      big ? f.dmgBigLife : f.dmgLife,
      big ? f.dmgBigSize : f.dmgSize, f.dmgRise));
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
  /* true if ANY status the target is carrying declares this flag. Data rows
     get to turn behaviour off (`blind`, `noAttack`) without code knowing which
     status did it. */
  function statusFlag(target, key) {
    if (!target.status) return false;
    for (var id in target.status) {
      if (target.status[id] <= 0) continue;
      var def = CONFIG.statusById[id];
      if (def && def[key]) return true;
    }
    return false;
  }
  /* A status row may name a `behavior`: while it holds, that AI replaces the
     archetype's own. Smoke does it (wander), and so does an order from Die
     Funktionaerin (formation). Nothing here knows which. */
  function statusBehavior(target) {
    if (!target.status) return null;
    for (var id in target.status) {
      if (target.status[id] <= 0) continue;
      var def = CONFIG.statusById[id];
      if (def && def.behavior) return def.behavior;
    }
    return null;
  }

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
      if (statusFlag(e, 'blind')) return;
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

    /* Nipster: while it is passing it walks the crowd like anyone else and is
       flagged `hidden`, so no weapon query will return it and nothing can hit
       it. It works its way to whoever is standing nearest and turns them; the
       first conversion, or you walking into it, drops the act for good. */
    infiltrator: function (e, dt, g) {
      var cfg = e.def.infiltrate || {};
      var pdx = g.player.x - e.x, pdy = g.player.y - e.y;
      var pd = U.len(pdx, pdy) || 1;

      if (!e.revealed) {
        /* clocked at close range */
        if (pd < (cfg.revealRange || 60)) { reveal(g, e); }
      }

      if (e.revealed) {
        e.vx = pdx / pd * e.speed;
        e.vy = pdy / pd * e.speed;
        return;
      }

      /* still passing: drift toward the nearest bystander to work on */
      if (e.convCd == null) e.convCd = cfg.first != null ? cfg.first : 3;
      e.convCd -= dt;

      var mark = nearestBystander(g, e.x, e.y, cfg.seek || 300);
      if (mark) {
        var dx = mark.x - e.x, dy = mark.y - e.y;
        var d = U.len(dx, dy) || 1;
        /* stroll, do not sprint -- sprinting is what would give it away */
        var closing = d > 26 ? 1 : 0.15;
        e.vx = dx / d * e.speed * 0.62 * closing;
        e.vy = dy / d * e.speed * 0.62 * closing;
        if (d < 30 && e.convCd <= 0) {
          e.convCd = cfg.cooldown || 5;
          convertBystander(g, mark, cfg.into || 'goon');
          reveal(g, e);       // turning someone in the open is acting
        }
      } else {
        ENEMY_BEHAVIORS.wander(e, dt, g);
        e.vx *= 0.5; e.vy *= 0.5;
      }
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
    },

    /* ------------------------------------------------------------ bosses */

    /* Equipment: holds station on the enemy that brought it, and goes when
       that enemy goes. Reads the offsets off the HOST's `parts` row, so
       nothing here knows what a loudspeaker is. */
    attached: function (e, dt, g) {
      var h = e.host;
      if (!h || h.dead) { dropPart(g, e); return; }
      var cfg = h.def.parts || {};
      var ang = (e.hostAngle || 0) + g.time * (cfg.spin || 0);
      var tx = h.x + Math.cos(ang) * (cfg.radius || 60);
      var ty = h.y + Math.sin(ang) * (cfg.radius || 60) * 0.62;
      var dx = tx - e.x, dy = ty - e.y;
      var d = U.len(dx, dy);
      if (d < 1.5) { e.vx = 0; e.vy = 0; return; }
      var sp = Math.min(e.speed, d * 6);
      e.vx = dx / d * sp;
      e.vy = dy / d * sp;
    },

    /* Der Redner. He does not come for you: he plants a podium and talks, and
       the street fills up while he does. Everything he does is on the clock in
       his `orator` row. The one thing that is not a timer: while any of his
       amplification is still standing the speech carries and reinforcements
       keep arriving -- destroy all of it and that stops, permanently. */
    orator: function (e, dt, g) {
      var cfg = e.def.orator || {};
      if (!e.oratorInit) {
        e.oratorInit = true;
        e.speaking = true;
        e.speakT = cfg.speakFor || 6;
        e.spawnCd = 0.8;
        e.bellowCd = 1.6;
      }

      /* the amplification is just enemies: count what is still standing */
      if (!e.silenced && livingParts(e) === 0) silence(g, e);

      var dx = g.player.x - e.x, dy = g.player.y - e.y;
      var d = U.len(dx, dy) || 1;
      if (e.silenced) {
        /* nothing left to speak through, so he comes himself */
        e.vx = dx / d * e.speed;
        e.vy = dy / d * e.speed;
      } else {
        /* half a step forward on the stresses, no more: he holds the podium */
        var drive = d > (cfg.hold || 150) ? 0.4 : 0;
        e.vx = dx / d * e.speed * drive;
        e.vy = dy / d * e.speed * drive;
      }

      e.speakT -= dt;
      if (e.speaking) {
        if (!e.silenced) {
          e.spawnCd -= dt;
          if (e.spawnCd <= 0) { e.spawnCd = cfg.spawnEvery || 1.2; oratorCall(g, e, cfg); }
        }
        if (e.speakT <= 0) { e.speaking = false; e.speakT = cfg.restFor || 3; }
      } else if (e.speakT <= 0) {
        e.speaking = true;
        e.speakT = cfg.speakFor || 6;
      }

      /* the shockwave off the front of the stacks -- and off him alone, closer
         and more often, once there are no stacks left */
      e.bellowCd -= dt;
      if (e.bellowCd <= 0) {
        e.bellowCd = (cfg.bellowEvery || 3.5) * (e.silenced ? (cfg.rageBellowMul || 1) : 1);
        bellow(g, e, cfg);
      }
    },

    /* Die Funktionaerin. She spawns nothing. She holds the edge of the fight,
       keeps everyone inside her radius coordinated, and every few seconds
       calls a shape -- and the crowd that is already on the street stops
       chasing you and takes up position in it. */
    coordinator: function (e, dt, g) {
      var cfg = e.def.coordinate || {};
      var dx = g.player.x - e.x, dy = g.player.y - e.y;
      var d = U.len(dx, dy) || 1;
      var want = cfg.standoff || 230;
      var drive = U.clamp((d - want) / 80, -1, 1);
      e.vx = dx / d * e.speed * drive;
      e.vy = dy / d * e.speed * drive;
      /* she walks the line rather than standing on it */
      var px = -dy / d, py = dx / d;
      var slide = Math.sin(g.time * 0.55 + e.phase) * 0.55;
      e.vx += px * e.speed * slide;
      e.vy += py * e.speed * slide;

      e.buffCd = (e.buffCd || 0) - dt;
      if (e.buffCd <= 0) {
        e.buffCd = cfg.buffTick || 0.7;
        var r = cfg.buffRadius || 240;
        var near = g.enemyGrid.query(e.x, e.y, r, _beh);
        e.buffed = 0;
        for (var i = 0; i < near.length; i++) {
          var o = near[i];
          if (o === e || o.dead || o.def.part) continue;
          if (U.dist2(o.x, o.y, e.x, e.y) > r * r) continue;
          applyStatus(o, cfg.buffStatus || 'coordinated', cfg.buffDur || 2);
          e.buffed++;
        }
      }

      e.orderCd = (e.orderCd == null ? (cfg.orderEvery || 7) * 0.5 : e.orderCd) - dt;
      if (e.orderCd <= 0) {
        e.orderCd = cfg.orderEvery || 7;
        callFormation(g, e, cfg);
      }
    },

    /* Holding a slot. The slot is computed against the player EVERY frame, so
       a ring she called thirty metres ago closes on you as you run. */
    formation: function (e, dt, g) {
      var f = e.formation;
      if (!f) { ENEMY_BEHAVIORS.chase(e, dt, g); return; }
      var fn = FORMATIONS[f.shape] || FORMATIONS.ring;
      var t = fn(g, f);
      var dx = t.x - e.x, dy = t.y - e.y;
      var d = U.len(dx, dy) || 1;
      var sp = d > 14 ? e.speed : e.speed * 0.12;
      e.vx = dx / d * sp;
      e.vy = dy / d * sp;
    }
  };

  /* ------------------------------------------------------ formations */
  /* One function per shape id in a boss's `formations` list. Each answers:
     where does slot i of n stand, relative to the player, right now? */

  var FORMATIONS = {
    /* all the way round: the classic kettle, but made of whoever was nearby */
    ring: function (g, f) {
      var a = f.base + (f.i / f.n) * U.TAU;
      return { x: g.player.x + Math.cos(a) * f.r, y: g.player.y + Math.sin(a) * f.r };
    },
    /* two arcs, front and back along the heading she called it on */
    pincer: function (g, f) {
      var half = Math.ceil(f.n / 2);
      var first = f.i < half;
      var k = first ? f.i : f.i - half;
      var m = first ? half : (f.n - half);
      var frac = m > 1 ? k / (m - 1) : 0.5;
      var a = f.base + (first ? 0 : Math.PI) + (frac - 0.5) * 1.25;
      return { x: g.player.x + Math.cos(a) * f.r, y: g.player.y + Math.sin(a) * f.r };
    },
    /* a wall thrown across the way you were going */
    line: function (g, f) {
      var px = Math.cos(f.base), py = Math.sin(f.base);
      var qx = -py, qy = px;
      var off = ((f.n > 1 ? f.i / (f.n - 1) : 0.5) - 0.5) * f.r * 2.1;
      return { x: g.player.x + px * f.r + qx * off, y: g.player.y + py * f.r + qy * off };
    }
  };

  /* ------------------------------------------------------- boss support */

  function livingParts(e) {
    if (!e.partList) return 0;
    var n = 0;
    for (var i = 0; i < e.partList.length; i++) if (!e.partList[i].dead) n++;
    return n;
  }

  /* equipment leaving with its owner: not a kill, no gem, no credit */
  function dropPart(g, e) {
    if (e.dead) return;
    e.dead = true;
    for (var i = 0; i < 6; i++) {
      var a = Math.random() * U.TAU, sp = 40 + Math.random() * 90;
      g.particles.push(makeParticle(e.x, e.y, Math.cos(a) * sp, Math.sin(a) * sp,
        0.3, '#8f96a6', 1.6));
    }
  }

  /* the amplification is all down: the speech stops for the rest of the fight */
  function silence(g, e) {
    var cfg = e.def.orator || {};
    e.silenced = true;
    e.speed *= cfg.rageSpeedMul || 1;
    e.damage *= cfg.rageDamageMul || 1;
    g.floaters.push(makeFloater(e.x, e.y - 40, 'AMPLIFICATION DOWN', '#f0d43a', 2.4));
    g.shake = Math.min(12, g.shake + 6);
    g.bossCall = { text: 'THE SPEECH IS OVER', sub: 'HE IS SHOUTING WITHOUT IT', t: 2.6 };
    for (var i = 0; i < 18; i++) {
      var a = Math.random() * U.TAU, sp = 60 + Math.random() * 170;
      g.particles.push(makeParticle(e.x, e.y, Math.cos(a) * sp, Math.sin(a) * sp,
        0.45, i % 2 ? '#f0d43a' : '#f2f2f0', 2.2));
    }
    root.AudioSys.event('silence');
  }

  /* reinforcements, while the speech carries. The pool is a wave-table pool,
     picked by the same weighted picker the street spawner uses. */
  function oratorCall(g, e, cfg) {
    var pool = cfg.pool || [];
    var room = CONFIG.difficulty.enemyCap - g.enemies.length;
    if (room <= 0 || !pool.length) return;
    var n = Math.min(cfg.batch || 2, room);
    for (var i = 0; i < n; i++) {
      var row = root.Spawner.pick(pool, g.rng, null);
      if (!row) return;
      var a = g.rng() * U.TAU, rr = (cfg.spawnR || 90) * (0.7 + g.rng() * 0.5);
      var bx = e.x + Math.cos(a) * rr, by = e.y + Math.sin(a) * rr * 0.7;
      var count = Math.min(row.burst || 1, CONFIG.difficulty.enemyCap - g.enemies.length);
      for (var k = 0; k < count; k++) {
        var ne = makeEnemy(row.id, bx + (g.rng() - 0.5) * 40, by + (g.rng() - 0.5) * 40, g);
        if (!ne) continue;
        g.enemies.push(ne);
        g.enemiesSpawned++;
      }
    }
    root.AudioSys.event('summon');
  }

  /* the shout itself: an expanding ring that hits the player once */
  function bellow(g, e, cfg) {
    var reach = (cfg.bellowRange || 240) * (e.silenced ? 0.7 : 1);
    g.effects.push({
      type: 'shockwave',
      x: e.x, y: e.y, r: 12, max: reach,
      speed: cfg.bellowSpeed || 200,
      damage: cfg.bellowDamage || 12,
      applies: 'demoralised', statusDur: 3.0,
      colour: e.silenced ? '#ffb4a0' : '#9fd0ff',
      life: 4, hitP: false
    });
    root.AudioSys.event('bellow');
  }

  /* She calls a shape and the street rearranges itself into it. Everything
     about which shape and how many comes off her config row. */
  function callFormation(g, boss, cfg) {
    var shapes = cfg.formations || [];
    if (!shapes.length) return;
    var pool = [], i;
    var range = cfg.orderRange || 460;
    for (i = 0; i < g.enemies.length; i++) {
      var o = g.enemies[i];
      if (o.dead || o === boss || o.def.boss || o.def.part || o.hidden) continue;
      if (U.dist2(o.x, o.y, g.player.x, g.player.y) > range * range) continue;
      pool.push(o);
    }
    if (pool.length < 3) return;              // nothing worth arranging
    boss.formIndex = (boss.formIndex == null ? 0 : (boss.formIndex + 1) % shapes.length);
    var shape = shapes[boss.formIndex];

    var p = g.player;
    pool.sort(function (a, b) {
      return U.dist2(a.x, a.y, p.x, p.y) - U.dist2(b.x, b.y, p.x, p.y);
    });
    /* the shape is anchored on the way you were going when she called it */
    var base = U.len(p.vx, p.vy) > 12 ? Math.atan2(p.vy, p.vx) : Math.atan2(boss.y - p.y, boss.x - p.x);
    var n = Math.min(pool.length, cfg.orderCount || 20);
    for (i = 0; i < n; i++) {
      pool[i].formation = { shape: shape.id, i: i, n: n, r: shape.radius || 140, base: base };
      applyStatus(pool[i], cfg.orderStatus || 'ordered', cfg.orderDur || 4);
    }
    g.floaters.push(makeFloater(boss.x, boss.y - 34, shape.call || 'FORMATION', '#9fd0ff', 1.6));
    g.bossCall = { text: shape.call || 'FORMATION', sub: boss.def.name.toUpperCase() + ' GIVES AN ORDER', t: 2.0 };
    root.AudioSys.event('order');
  }

  /* A boss arrives with whatever its row says it brings. The parts are
     ordinary enemies pushed into the ordinary list -- that is the whole
     trick: every weapon, every query and every death path already works. */
  function spawnBoss(g, id, x, y) {
    var e = makeEnemy(id, x, y, g);
    if (!e) return null;
    g.enemies.push(e);
    g.enemiesSpawned++;
    var pc = e.def.parts;
    if (pc && pc.count) {
      e.partList = [];
      for (var i = 0; i < pc.count; i++) {
        var a = (i / pc.count) * U.TAU;
        var px = x + Math.cos(a) * (pc.radius || 60);
        var py = y + Math.sin(a) * (pc.radius || 60) * 0.62;
        var part = makeEnemy(pc.id, px, py, g);
        if (!part) continue;
        part.host = e;
        part.hostAngle = a;
        e.partList.push(part);
        g.enemies.push(part);
        g.enemiesSpawned++;
      }
    }
    return e;
  }

  /* A boss that has lost you does not chase across the district -- it moves
     the whole rally to where you went, and it is in front of you when you
     turn round. Driven by the `relocate` row, so any enemy could do it. */
  function bossKeepUp(e, dt, g) {
    var cfg = e.def.relocate;
    var d = U.dist(e.x, e.y, g.player.x, g.player.y);
    if (d < cfg.beyond) { e.awayT = 0; return; }
    e.awayT = (e.awayT || 0) + dt;
    if (e.awayT < (cfg.delay || 3)) return;
    e.awayT = 0;
    var ang = U.len(g.player.vx, g.player.vy) > 12
      ? Math.atan2(g.player.vy, g.player.vx) : g.rng() * U.TAU;
    var r = Math.max(g.viewHalfW, g.viewHalfH) * 0.85;
    var nx = g.player.x + Math.cos(ang) * r, ny = g.player.y + Math.sin(ang) * r;
    var ox = nx - e.x, oy = ny - e.y;
    e.x = nx; e.y = ny;
    if (e.partList) {
      for (var i = 0; i < e.partList.length; i++) {
        var p = e.partList[i];
        if (p.dead) continue;
        p.x += ox; p.y += oy;
      }
    }
    for (var k = 0; k < 12; k++) {
      var a = g.rng() * U.TAU, sp = 50 + g.rng() * 130;
      g.particles.push(makeParticle(e.x, e.y, Math.cos(a) * sp, Math.sin(a) * sp,
        0.4, '#6fa8ff', 2));
    }
  }

  /* ------------------------------------------------------- crowd & turning */

  function nearestBystander(g, x, y, maxR) {
    var best = null, bd = maxR * maxR;
    for (var i = 0; i < g.bystanders.length; i++) {
      var b = g.bystanders[i];
      if (b.dead) continue;
      var d2 = U.dist2(b.x, b.y, x, y);
      if (d2 < bd) { bd = d2; best = b; }
    }
    return best;
  }

  /* the act drops: it becomes targetable, hittable and quick */
  function reveal(g, e) {
    if (e.revealed) return;
    e.revealed = true;
    e.hidden = false;
    var cfg = e.def.infiltrate || {};
    e.speed *= cfg.speedMul || 2;
    g.floaters.push(makeFloater(e.x, e.y - 18, 'NIPSTER', '#ff5a4a'));
    for (var i = 0; i < 10; i++) {
      var a = Math.random() * U.TAU, sp = 50 + Math.random() * 120;
      g.particles.push(makeParticle(e.x, e.y, Math.cos(a) * sp, Math.sin(a) * sp,
        0.3 + Math.random() * 0.25, '#ff5a4a', 1.6 + Math.random() * 2));
    }
    root.AudioSys.event('reveal');
  }

  /* a bystander is talked round the wrong way and joins the other side */
  function convertBystander(g, b, enemyId) {
    if (b.dead) return null;
    b.dead = true;
    var e = makeEnemy(enemyId, b.x, b.y, g);
    if (!e) return null;
    g.enemies.push(e);
    g.enemiesSpawned++;
    g.converted++;
    g.floaters.push(makeFloater(b.x, b.y - 16, 'turned', '#ff8a5a'));
    for (var i = 0; i < 8; i++) {
      var a = Math.random() * U.TAU, sp = 40 + Math.random() * 90;
      g.particles.push(makeParticle(b.x, b.y, Math.cos(a) * sp, Math.sin(a) * sp,
        0.3, '#ff8a5a', 1.4 + Math.random() * 1.8));
    }
    root.AudioSys.event('turned');
    return e;
  }

  /* and the other direction: a flyer lands, and one of theirs walks over.
     Not a kill -- nobody died, so nothing is credited and no gem drops. */
  function convertEnemy(g, e, allyId, opts) {
    if (e.dead) return null;
    e.dead = true;
    var a = makeAlly(allyId, e.x, e.y, opts);
    if (!a) return null;
    g.allies.push(a);
    g.won++;
    g.floaters.push(makeFloater(e.x, e.y - 18, 'won over', '#9fe8c8'));
    for (var i = 0; i < 10; i++) {
      var ang = Math.random() * U.TAU, sp = 40 + Math.random() * 100;
      g.particles.push(makeParticle(e.x, e.y, Math.cos(ang) * sp, Math.sin(ang) * sp,
        0.34, i % 2 ? '#9fe8c8' : '#f4f0e2', 1.4 + Math.random() * 2));
    }
    root.AudioSys.event('won');
    return a;
  }

  /* ------------------------------------------------------------- simulation */

  /* ---------------------------------------------------------- ally AI */
  /* Same dispatch-table shape as the enemy side. An ally row names a
     `behavior`; adding a kind of ally is a config row plus (maybe) one entry. */

  var _ally = [];

  var ALLY_BEHAVIORS = {
    /* picks its own fight: nearest enemy inside `seek`, unless it has drifted
       past `leash` from you, in which case it comes back first */
    fighter: function (a, dt, g) {
      var p = g.player;
      var home = U.dist(a.x, a.y, p.x, p.y);
      var def = a.def;
      var target = null;
      if (home < (def.leash || 220)) target = nearestEnemyTo(g, a.x, a.y, def.seek || 300);

      if (!target) {
        /* fall in beside you, loosely, so the bloc travels as a group */
        var dx = p.x - a.x, dy = p.y - a.y;
        var d = U.len(dx, dy) || 1;
        var want = 46 + (a.phase % 1) * 26;
        var drive = U.clamp((d - want) / 50, -1, 1);
        a.vx = dx / d * a.speed * drive;
        a.vy = dy / d * a.speed * drive;
        return;
      }

      a.target = target;
      var tdx = target.x - a.x, tdy = target.y - a.y;
      var td = U.len(tdx, tdy) || 1;
      var reach = (def.attackRange || 26) + target.radius;
      if (td > reach * 0.8) {
        a.vx = tdx / td * a.speed;
        a.vy = tdy / td * a.speed;
      } else {
        a.vx *= 0.3; a.vy *= 0.3;
      }
      if (tdx !== 0) a.facing = tdx < 0 ? -1 : 1;

      if (td <= reach && a.atkCd <= 0) {
        /* an ally's cooldown is shortened by the sound system exactly the way
           yours is -- same status, same field, read the same way */
        a.atkCd = (def.cooldown || 0.7) * statusMul(a, 'cooldownMul');
        a.swing = 0.16;
        damageEnemy(g, target, allyDamage(g, a), tdx, tdy, def.knockback || 120);
        root.AudioSys.event('ally_hit');
      }
    }
  };

  /* the bloc's whole point: each of them hits harder for every one still up */
  function allyDamage(g, a) {
    if (!a.scale || !a.wid) return a.damage;
    var n = 0;
    for (var i = 0; i < g.allies.length; i++) {
      var o = g.allies[i];
      if (!o.dead && o.wid === a.wid) n++;
    }
    return a.damage * (1 + a.scale * Math.max(0, n - 1));
  }

  function nearestEnemyTo(g, x, y, maxR) {
    var cand = g.enemyGrid.query(x, y, maxR, _ally);
    var best = null, bd = maxR * maxR;
    for (var i = 0; i < cand.length; i++) {
      var e = cand[i];
      if (e.dead || e.hidden) continue;   // nobody can pick a fight with a face in the crowd
      var d2 = U.dist2(e.x, e.y, x, y);
      if (d2 < bd) { bd = d2; best = e; }
    }
    return best;
  }

  function damageAlly(g, a, amount) {
    if (a.dead) return;
    a.hp -= amount;
    a.flash = 0.09;
    if (a.hp <= 0) killAlly(g, a);
  }

  function killAlly(g, a) {
    if (a.dead) return;
    a.dead = true;
    var pal = a.def.palette || {};
    for (var i = 0; i < 6; i++) {
      var ang = Math.random() * U.TAU, sp = 40 + Math.random() * 90;
      g.particles.push(makeParticle(a.x, a.y, Math.cos(ang) * sp, Math.sin(ang) * sp,
        0.3, i % 3 === 0 ? '#e0e0e6' : (pal.trim || '#e8413c'), 1.4 + Math.random() * 1.8));
    }
    root.AudioSys.event('ally_down');
  }

  function countAllies(g, wid) {
    var n = 0;
    for (var i = 0; i < g.allies.length; i++) {
      var a = g.allies[i];
      if (!a.dead && (wid == null || a.wid === wid)) n++;
    }
    return n;
  }

  function updateAllies(g, dt) {
    var list = g.allies;
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (a.dead) continue;

      if (a.flash > 0) a.flash -= dt;
      if (a.atkCd > 0) a.atkCd -= dt;
      if (a.swing > 0) a.swing -= dt;
      updateStatus(a, dt);

      /* life === null is the mobilised bloc: nothing but a fight ends them */
      if (a.life != null) {
        a.life -= dt;
        if (a.life <= 0) { killAlly(g, a); continue; }
      }

      (ALLY_BEHAVIORS[a.def.behavior] || ALLY_BEHAVIORS.fighter)(a, dt, g);

      var damp = Math.exp(-9 * dt);
      a.kx *= damp; a.ky *= damp;
      a.x += (a.vx + a.kx) * dt;
      a.y += (a.vy + a.ky) * dt;
      if (a.vx || a.vy) a.walkPhase += dt * 9;

      /* they are in the crowd, so the crowd hits back */
      var near = g.enemyGrid.query(a.x, a.y, a.radius + 22, _ally);
      for (var j = 0; j < near.length; j++) {
        var e = near[j];
        if (e.dead || e.hidden || e.damage <= 0 || e.atkCd > 0 || e.stun > 0) continue;
        if (statusFlag(e, 'noAttack')) continue;
        if (U.dist2(e.x, e.y, a.x, a.y) > (e.radius + a.radius) * (e.radius + a.radius)) continue;
        e.atkCd = e.def.contactCooldown;
        damageAlly(g, a, e.damage * statusMul(e, 'damageMul') * 0.8);
      }
    }
  }

  /* ------------------------------------------------------- bystander sim */

  function updateBystanders(g, dt) {
    var cfg = CONFIG.bystanders;
    var list = g.bystanders;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (b.dead) continue;
      if (b.pause > 0) {
        b.pause -= dt;
        b.vx = 0; b.vy = 0;
      } else {
        b.ang += (Math.sin(g.time * 0.8 + b.phase * 3) * cfg.turn) * dt;
        b.vx = Math.cos(b.ang) * cfg.speed;
        b.vy = Math.sin(b.ang) * cfg.speed;
        b.walkPhase += dt * 6;
        /* stop and look at something now and then */
        if (g.rng() < 0.12 * dt) b.pause = 0.6 + g.rng() * 2.0;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      /* people give the fighting a wide berth */
      var dx = b.x - g.player.x, dy = b.y - g.player.y;
      var d = U.len(dx, dy);
      if (d > 0.001 && d < 54) {
        b.x += dx / d * 40 * dt;
        b.y += dy / d * 40 * dt;
      }
      if (U.dist2(b.x, b.y, g.player.x, g.player.y) > g.despawnR2) b.dead = true;
    }
  }

  function updateEnemies(g, dt) {
    var list = g.enemies, i, e;
    var grid = g.enemyGrid;
    grid.clear();
    for (i = 0; i < list.length; i++) grid.insert(list[i]);

    var near = [];
    for (i = 0; i < list.length; i++) {
      e = list[i];
      if (e.dead) continue;

      e.age += dt;
      if (e.flash > 0) e.flash -= dt;
      if (e.atkCd > 0) e.atkCd -= dt;
      if (e.windup > 0) e.windup -= dt;
      updateStatus(e, dt);

      /* a slot is only held while the order that assigned it holds */
      if (e.formation && statusBehavior(e) !== 'formation') e.formation = null;
      /* a boss that has lost you moves the rally rather than jogging after it */
      if (e.def.relocate) bossKeepUp(e, dt, g);

      if (e.stun > 0) {
        e.stun -= dt;
        e.vx = 0; e.vy = 0;
      } else {
        /* Two things can take the archetype's AI away from it: a status row
           that names a replacement behaviour (smoke says `wander`, an order
           says `formation`), or simply not having found you yet -- a masked
           player is picked out of the crowd more slowly. */
        var over = statusBehavior(e);
        var lost = !e.def.disguise && e.age < g.player.mods.acquireDelay;
        var beh = over ? (ENEMY_BEHAVIORS[over] || ENEMY_BEHAVIORS.chase)
          : (lost ? ENEMY_BEHAVIORS.wander
                  : (ENEMY_BEHAVIORS[e.def.behavior] || ENEMY_BEHAVIORS.chase));
        beh(e, dt, g);
        var sm = statusMul(e, 'speedMul');
        if (sm !== 1) { e.vx *= sm; e.vy *= sm; }
      }

      /* a nipster still in the crowd has to walk like the crowd does */
      if (e.vx || e.vy) e.walkPhase += dt * 6;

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
      if (e.damage > 0 && !e.hidden && !statusFlag(e, 'noAttack')
          && pd < e.radius + g.player.radius && e.atkCd <= 0 && e.stun <= 0) {
        e.atkCd = e.def.contactCooldown;
        damagePlayer(g, e.damage * statusMul(e, 'damageMul'), e);
      }

      /* despawn stragglers far outside the view so the cap isn't wasted --
         never a boss or its equipment: the district ends when they are beaten,
         not when they wander off the edge of the screen */
      if (!e.def.boss && !e.def.part
          && U.dist2(e.x, e.y, g.player.x, g.player.y) > g.despawnR2) {
        e.dead = true;
        g.enemiesDespawned++;
      }
    }
  }

  function damageEnemy(g, e, amount, kbx, kby, kb) {
    if (e.dead) return false;
    e.hp -= amount;
    e.flash = 0.09;
    accrueDamageNumber(g, e, amount);
    if (kb && (kbx || kby)) {
      var d = U.len(kbx, kby) || 1;
      var resist = 1 - Math.min(0.96, (e.def.knockbackResist || 0) + (e.knockbackResistBonus || 0));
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

  /* Promote a spawned enemy in place. Everything here is a number from
     CONFIG.elites, so any enemy row can be an elite without knowing it is. */
  function makeElite(g, e) {
    var c = CONFIG.elites;
    e.elite = true;
    e.hp *= c.hpMul; e.maxHp *= c.hpMul;
    e.damage *= c.damageMul;
    e.speed *= c.speedMul;
    e.xp = Math.round(e.xp * c.xpMul);
    e.scale = c.scale;
    e.radius *= c.scale;
    e.mass *= 2.2;
    e.knockbackResistBonus = c.knockbackResist;
    return e;
  }

  function makeChest(x, y) {
    return {
      kind: 'chest', x: x, y: y, vx: 0, vy: 0,
      t: 0, life: CONFIG.chests.life, magnet: false, dead: false
    };
  }

  function killEnemy(g, e) {
    if (e.dead) return;
    e.dead = true;
    /* equipment is destroyed, not killed: it drops its xp but nobody went down */
    if (!e.def.part) g.kills++;
    g.gems.push(makeGem(e.x, e.y, e.xp));
    /* elites are the everyday source of chests; a boss drops one too */
    if (e.elite) {
      g.chests.push(makeChest(e.x, e.y));
      g.elitesKilled++;
      g.floaters.push(makeFloater(e.x, e.y - 18, 'CHEST', '#f0d43a', 1.1));
      root.AudioSys.event('chest_drop');
    }
    var pal = e.def.palette || {};
    var n = e.def.boss ? 40 : 7;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * U.TAU, s = 40 + Math.random() * (e.def.boss ? 260 : 110);
      g.particles.push(makeParticle(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s,
        0.28 + Math.random() * (e.def.boss ? 0.7 : 0.25),
        i % 3 === 0 ? '#e0e0e6' : (pal.jacket || '#2b56a8'), 1.5 + Math.random() * 2));
    }

    if (e.def.boss) {
      /* the gear goes down with them, and a boss always leaves something */
      if (e.partList) {
        for (var k = 0; k < e.partList.length; k++) dropPart(g, e.partList[k]);
      }
      if (CONFIG.stageClear.chest) g.chests.push(makeChest(e.x, e.y));
      g.shake = Math.min(14, g.shake + 10);
      g.floaters.push(makeFloater(e.x, e.y - 40, e.def.name.toUpperCase() + ' IS DOWN', '#f0d43a', 2.6));
      root.AudioSys.event('boss_down');
      if (g.onBossKilled) g.onBossKilled(e);
      return;
    }
    if (e.def.part) {
      g.floaters.push(makeFloater(e.x, e.y - 24, 'DOWN', '#f0d43a', 1.2));
      root.AudioSys.event('part_down');
      return;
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
    var fl = CONFIG.feel;
    g.shake = Math.min(fl.hurtShakeMax,
      g.shake + fl.hurtShakeBase + dmg * fl.hurtShakePerDamage);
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
    makeChest: makeChest,
    makeElite: makeElite,
    makeBystander: makeBystander,
    spawnBoss: spawnBoss,
    livingParts: livingParts,
    FORMATIONS: FORMATIONS,
    makeAlly: makeAlly,
    makeParticle: makeParticle,
    makeFloater: makeFloater,
    updateEnemies: updateEnemies,
    updateAllies: updateAllies,
    updateBystanders: updateBystanders,
    damageAlly: damageAlly,
    killAlly: killAlly,
    countAllies: countAllies,
    convertEnemy: convertEnemy,
    convertBystander: convertBystander,
    nearestBystander: nearestBystander,
    reveal: reveal,
    damageEnemy: damageEnemy,
    killEnemy: killEnemy,
    damagePlayer: damagePlayer,
    applyStatus: applyStatus,
    hasStatus: hasStatus,
    statusFlag: statusFlag,
    statusBehavior: statusBehavior,
    statusMul: statusMul,
    statusAdd: statusAdd,
    updateStatus: updateStatus,
    ENEMY_BEHAVIORS: ENEMY_BEHAVIORS,
    ALLY_BEHAVIORS: ALLY_BEHAVIORS
  };
})(window);
