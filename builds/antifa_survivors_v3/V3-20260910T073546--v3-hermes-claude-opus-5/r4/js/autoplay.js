/* Antifa Survivors - the autoplay policy.
 *
 * Scripted, not learned. Each decision tick it builds a steering vector from
 * weighted contributions:
 *   - repulsion from every nearby hostile, weighted by threat and inverse
 *     distance squared (this is the "kite away from the nearest cluster" term)
 *   - extra repulsion weight for ranged archetypes so they get prioritised
 *   - attraction to XP pickups
 *   - a wall-avoidance term so it does not pin itself in a corner
 *   - a facing term: it drifts so the melee arc points into the cluster
 * Level-up choices come from a weight table.
 */
(function (global) {
  'use strict';

  function Autoplay(cfg) {
    this.cfg = cfg;
    this.enabled = false;
    this.t = 0;
    this.decide = 0;
    this.vx = 0; this.vy = 0;
    this.pickTimer = 0;
    this.startTimer = 0;
    this.wander = Math.random() * U.TAU;
  }

  Autoplay.prototype.reset = function () {
    this.t = 0; this.decide = 0; this.vx = 0; this.vy = 0;
    this.pickTimer = 0; this.startTimer = 0;
  };

  /* Threat weight of a hostile: ranged archetypes matter more, so does hp. */
  Autoplay.prototype.threatOf = function (e) {
    var w = 1;
    var d = e.def || {};
    if (d.ai === 'ranged' || d.ranged) w *= this.cfg.rangedPriority;
    if (d.ai === 'buffer') w *= this.cfg.bufferPriority || 1.6;
    if (d.boss) w *= 2.4;
    if (d.ai === 'blockade' || d.ai === 'blocker') w *= 1.6;
    if (e.revealed === false) w *= 0.15;      // disguised: unknown, treat lightly
    // a buffed enemy is a genuinely worse enemy
    if (e.buffT > 0) w *= 1.35;
    w *= 0.6 + Math.min(1.4, (d.speed || 60) / 90);
    return w;
  };

  /* A hostile the policy should walk INTO rather than away from: the ones that
   * are only dangerous because they are alive, not because they are close. */
  Autoplay.prototype.priorityTarget = function (g, p, maxDist) {
    var best = null, bestScore = 0;
    var lim = maxDist * maxDist;
    for (var i = 0; i < g.enemies.length; i++) {
      var e = g.enemies[i];
      if (e.dead) continue;
      var ai = (e.def || {}).ai;
      if (ai !== 'ranged' && ai !== 'buffer') continue;
      var d2 = U.dist2(p.x, p.y, e.x, e.y);
      if (d2 > lim) continue;
      // nearer and squishier is a better kill
      var score = (ai === 'ranged' ? 1.6 : 1.2) * (1 - Math.sqrt(d2) / maxDist);
      if (score > bestScore) { bestScore = score; best = e; }
    }
    return best;
  };

  /* Returns {x,y,mag} steering axis for this frame. */
  Autoplay.prototype.steer = function (g, dt) {
    this.t += dt;
    this.decide -= dt;
    if (this.decide > 0) return { x: this.vx, y: this.vy, mag: Math.min(1, Math.hypot(this.vx, this.vy)) };
    this.decide = this.cfg.decisionRate;

    var p = g.player;
    var ax = 0, ay = 0;
    var R = this.cfg.threatRadius;
    var R2 = R * R;

    var hostiles = g.hostiles();
    var nearest = null, nearestD2 = Infinity;
    var i, e, dx, dy, d2, d, w;

    for (i = 0; i < hostiles.length; i++) {
      e = hostiles[i];
      dx = p.x - e.x; dy = p.y - e.y;
      d2 = dx * dx + dy * dy;
      if (d2 > R2) continue;
      d = Math.sqrt(d2) || 1;
      if (d2 < nearestD2) { nearestD2 = d2; nearest = e; }
      w = this.threatOf(e);
      // inverse-square falloff, saturating close up
      var strength = w * (R - d) / R;
      if (d < this.cfg.dangerRadius) strength *= 2.6;
      ax += (dx / d) * strength;
      ay += (dy / d) * strength;
    }

    var repel = U.norm(ax, ay);
    var sx = repel.x * this.cfg.kiteWeight * Math.min(1.8, repel.len * 0.55);
    var sy = repel.y * this.cfg.kiteWeight * Math.min(1.8, repel.len * 0.55);

    /* Cluster avoidance: find the densest local blob and add a push from its
     * centroid, so it slides around packs rather than into their far side. */
    if (hostiles.length > 3) {
      var cx = 0, cy = 0, n = 0;
      for (i = 0; i < hostiles.length; i++) {
        e = hostiles[i];
        d2 = U.dist2(p.x, p.y, e.x, e.y);
        if (d2 > (R * 1.5) * (R * 1.5)) continue;
        cx += e.x; cy += e.y; n++;
      }
      if (n > 2) {
        cx /= n; cy /= n;
        var cn = U.norm(p.x - cx, p.y - cy);
        sx += cn.x * this.cfg.clusterWeight * 0.6;
        sy += cn.y * this.cfg.clusterWeight * 0.6;
      }
    }

    /* XP attraction. Kills happen at our feet, but the policy immediately
     * kites off them, so this term has to stay live under moderate pressure or
     * the run levels far too slowly. */
    var pressure = Math.min(1, repel.len / 2.2);
    if (g.pickups && g.pickups.length) {
      var best = null, bd = Infinity;
      for (i = 0; i < g.pickups.length; i++) {
        var pk = g.pickups[i];
        d2 = U.dist2(p.x, p.y, pk.x, pk.y);
        if (d2 < bd) { bd = d2; best = pk; }
      }
      if (best) {
        var pn = U.norm(best.x - p.x, best.y - p.y);
        // near gems are nearly free to grab; distant ones only when calm
        var prox = U.clamp(1 - Math.sqrt(bd) / 420, 0, 1);
        var pull = this.cfg.pickupWeight * (0.35 + prox) * (1 - pressure * 0.55);
        sx += pn.x * pull;
        sy += pn.y * pull;
      }
    }

    /* Neutral crowd: the policy CANNOT tell a hidden nipster from an ordinary
     * bystander - that is the mechanic, and reading `hiddenNipster` here would
     * be cheating. So it treats every neutral as a mild, uniform hazard: keep
     * some distance, because any one of them might stand up. This is exactly
     * how a human plays it. */
    if (g.bystanders && g.bystanders.length) {
      var CR = this.cfg.crowdCaution || 0;
      if (CR > 0) {
        var CRad = this.cfg.crowdRadius || 90;
        for (i = 0; i < g.bystanders.length; i++) {
          var nb = g.bystanders[i];
          var nx = p.x - nb.x, ny = p.y - nb.y;
          var nd2 = nx * nx + ny * ny;
          if (nd2 > CRad * CRad) continue;
          var nd = Math.sqrt(nd2) || 1;
          var w3 = CR * (1 - nd / CRad);
          sx += (nx / nd) * w3;
          sy += (ny / nd) * w3;
        }
      }
    }

    /* Incoming hazards: sidestep perpendicular to the shot line. Running
     * directly away from a projectile that is faster than you never works. */
    if (g.hazards && g.hazards.length) {
      for (i = 0; i < g.hazards.length; i++) {
        var hz = g.hazards[i];
        var hdx = p.x - hz.x, hdy = p.y - hz.y;
        var hd2 = hdx * hdx + hdy * hdy;
        if (hd2 > this.cfg.dodgeRadius * this.cfg.dodgeRadius) continue;
        // only if it is actually closing on us
        if (hz.vx * (-hdx) + hz.vy * (-hdy) <= 0) continue;
        var hd = Math.sqrt(hd2) || 1;
        var hv = U.norm(hz.vx, hz.vy);
        // perpendicular, on whichever side we are already offset toward
        var side = (hdx * -hv.y + hdy * hv.x) >= 0 ? 1 : -1;
        var w2 = this.cfg.dodgeWeight * (1 - hd / this.cfg.dodgeRadius);
        sx += -hv.y * side * w2;
        sy += hv.x * side * w2;
      }
    }

    /* Arena edge avoidance - push back in when close to a wall. Quadratic and
     * strong: pinning itself in a corner is how a kiting policy dies. */
    var m = 200;
    var W = g.world.w, H = g.world.h;
    var EDGE = 5.5;
    if (p.x < m) { var t1 = (m - p.x) / m; sx += t1 * t1 * EDGE; }
    if (p.x > W - m) { var t2 = (p.x - (W - m)) / m; sx -= t2 * t2 * EDGE; }
    if (p.y < m) { var t3 = (m - p.y) / m; sy += t3 * t3 * EDGE; }
    if (p.y > H - m) { var t4 = (p.y - (H - m)) / m; sy -= t4 * t4 * EDGE; }

    /* Centre bias: drift back toward mid-arena so it always has room to kite. */
    var toC = U.norm(W / 2 - p.x, H / 2 - p.y);
    var centreDist = toC.len;
    sx += toC.x * Math.min(0.9, centreDist / 900);
    sy += toC.y * Math.min(0.9, centreDist / 900);

    /* Engage: with little pressure it walks stragglers into melee range rather
     * than running forever, otherwise it never earns XP. */
    var nearD = nearest ? Math.sqrt(nearestD2) : Infinity;
    var pressureEarly = Math.min(1, repel.len / 2.2);
    var hpFrac = g.player.hp / g.player.maxHp;
    /* Only push into contact when the local field is thin and health is good;
     * a crowded screen is where a melee build dies. Crowding is measured by
     * THREAT, not headcount: eight trolls are not eight torchbearers, and a
     * raw count keeps the policy permanently fleeing from harmless swarms. */
    var crowded = 0;
    for (i = 0; i < hostiles.length; i++) {
      var ce = hostiles[i];
      if (U.dist2(p.x, p.y, ce.x, ce.y) > 120 * 120) continue;
      var cd = ce.def || {};
      // scale by contact damage relative to a baseline goon
      crowded += U.clamp((cd.damage || 0) / 9, 0.15, 2.5);
    }
    this.crowded = crowded;
    var wantEngage = nearest && nearD > this.cfg.engageRange &&
                     crowded <= this.cfg.engageMaxCrowd && hpFrac > 0.45;
    if (wantEngage) {
      /* Prefer hunting a Propagandist or Suit over whatever happens to be
       * closest: those two make every other enemy worse until they are down. */
      var hunt = this.priorityTarget(g, p, this.cfg.huntRange || 300);
      var tgt = hunt || nearest;
      var en = U.norm(tgt.x - p.x, tgt.y - p.y);
      var eng = this.cfg.engageWeight * (1 - pressureEarly * 0.6) * (hunt ? 1.5 : 1);
      sx += en.x * eng;
      sy += en.y * eng;
      this.huntTarget = hunt || null;
    } else {
      this.huntTarget = null;
    }

    /* Idle wander so it keeps collecting when the field is empty. */
    if (Math.hypot(sx, sy) < 0.12) {
      this.wander += U.rand(-0.9, 0.9) * dt * 10;
      sx += Math.cos(this.wander) * 0.5;
      sy += Math.sin(this.wander) * 0.5;
    }

    var out = U.norm(sx, sy);
    var mag = U.clamp(out.len, 0, 1);
    if (pressure > 0.3) mag = 1;

    /* Throttle. The player outruns every chaser, so a policy that always runs
     * flat out never lets anything into weapon range and farms nothing. Speed
     * is therefore a function of how close the nearest threat is: sprint when
     * it is on top of us, loiter when the field is loose. */
    var band = this.cfg.engageRange;
    if (!wantEngage && crowded > this.cfg.engageMaxCrowd) {
      mag = 1;                                   // crowded: full-speed disengage
    } else if (nearD > band) {
      var loiter = this.cfg.loiterSpeed;
      mag = Math.min(mag, loiter + (1 - loiter) * U.clamp((nearD - band) / 260, 0, 1) * 0.35);
    } else if (nearD < this.cfg.dangerRadius) {
      mag = 1;
    } else {
      mag = Math.min(mag, this.cfg.loiterSpeed);
    }
    if (hpFrac < 0.45) mag = Math.max(mag, 0.92);   // wounded: disengage

    this.vx = out.x * mag;
    this.vy = out.y * mag;

    /* Facing: melee wants to point at the nearest hostile, so the policy
     * exposes a preferred aim the game applies when it is not moving away. */
    this.aim = nearest ? Math.atan2(nearest.y - p.y, nearest.x - p.x) : null;
    this.nearestDist = nearest ? Math.sqrt(nearestD2) : Infinity;

    return { x: this.vx, y: this.vy, mag: mag };
  };

  /* Score a level-up option using the weight table. */
  Autoplay.prototype.scoreOption = function (opt, g) {
    var W = this.cfg.weights;
    var s = (W.byId && W.byId[opt.id] !== undefined) ? W.byId[opt.id]
          : (W.byKind && W.byKind[opt.kind] !== undefined) ? W.byKind[opt.kind]
          : 1;
    if (opt.weight !== undefined) s *= opt.weight;
    // early on, breadth beats depth
    if (opt.kind === 'weapon_new' && g.weapons.length < 3) s *= 1.5;
    if (opt.kind === 'weapon_up' && opt.inst && opt.inst.level >= 6) s *= 1.4;
    if (opt.kind === 'stat' && g.player.hp < g.player.maxHp * 0.4) s *= 1.8;
    return Math.max(0.01, s);
  };

  Autoplay.prototype.chooseUpgrade = function (options, g) {
    var scored = options.map(function (o) {
      return { opt: o, weight: this.scoreOption(o, g) };
    }, this);
    var win = U.weightedPick(scored);
    return win ? win.opt : options[0];
  };

  global.Autoplay = Autoplay;
})(window);
