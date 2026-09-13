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
    // subsystems never attack: fleeing from one is how you lose a boss fight
    if (e.bossPart) return 0;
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
      /* Elites outrank everything. They are the only chest source, and a chest
       * is the only route to an evolution - so an elite left alive is a whole
       * build path forgone, which no amount of ordinary kills replaces. */
      var isElite = !!e.elite;
      /* Boss subsystems outrank everything while a boss is up: destroying the
       * amplification is what stops the wave, so a policy that ignores them
       * fights an endlessly respawning boss it cannot out-damage. */
      if (e.bossPart) {
        var pd2 = U.dist2(p.x, p.y, e.x, e.y);
        if (pd2 <= lim) {
          var pscore = (this.cfg.partPriority || 5) * (1 - Math.sqrt(pd2) / maxDist);
          if (pscore > bestScore) { bestScore = pscore; best = e; }
        }
        continue;
      }
      if (!isElite && ai !== 'ranged' && ai !== 'buffer') continue;
      var d2 = U.dist2(p.x, p.y, e.x, e.y);
      if (d2 > lim) continue;
      // nearer and squishier is a better kill
      var base = isElite ? (this.cfg.elitePriority || 3)
                         : (ai === 'ranged' ? 1.6 : 1.2);
      var score = base * (1 - Math.sqrt(d2) / maxDist);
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

    /* Chests: the third evolution precondition, so they outrank gems by a wide
     * margin. A chest walked past is an entire build path lost, and unlike XP
     * there is no second one coming along shortly. */
    if (g.chests.length) {
      var cb = null, cbd = Infinity;
      for (i = 0; i < g.chests.length; i++) {
        var cc = g.chests[i];
        d2 = U.dist2(p.x, p.y, cc.x, cc.y);
        if (d2 < cbd) { cbd = d2; cb = cc; }
      }
      if (cb) {
        var cn = U.norm(cb.x - p.x, cb.y - p.y);
        // pressure barely dampens this: it is worth taking a hit for
        var cpull = this.cfg.chestWeight * (1 - pressure * 0.2);
        sx += cn.x * cpull;
        sy += cn.y * cpull;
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

    /* Escape-route awareness.
     *
     * Pure repulsion walks you into the gap between two groups that is about
     * to close. This samples a ring of candidate headings and scores each by
     * how much hostile threat lies along it, weighted by distance, then pushes
     * toward the emptiest direction.
     *
     * It is SUPPRESSED while a boss is on the field. Measured: with the escape
     * term live through a boss fight the policy backed off for the full fight,
     * dealt literally zero damage, and died to the adds - the boss's health bar
     * never moved. A term that says "go where it is empty" and a term that says
     * "go break the amplification" are in direct opposition, and during a boss
     * the second one has to win.
     */
    var bossFight = !!(g.boss && !g.boss.dead) || !!g.bossPending;
    var hpFrac = g.player.hp / g.player.maxHp;
    /* One exception to the suppression: if the boss fight is already going
     * badly, running is correct - the weapons keep firing while it recovers
     * distance, and a dead policy breaks no amplification at all. */
    if (bossFight && hpFrac < (this.cfg.panicHp || 0.35)) bossFight = false;
    if (!bossFight && hostiles.length >= (this.cfg.escapeMinCrowd || 4)) {
      var RAYS = this.cfg.escapeRays || 12;
      var LOOK = this.cfg.escapeLook || 300;
      var bestOpen = -Infinity, bestA = 0;
      for (var ri = 0; ri < RAYS; ri++) {
        var ra = (ri / RAYS) * U.TAU;
        var rcx = Math.cos(ra), rcy = Math.sin(ra);
        var cost = 0;
        for (i = 0; i < hostiles.length; i++) {
          var he = hostiles[i];
          var hex = he.x - p.x, hey = he.y - p.y;
          var proj = hex * rcx + hey * rcy;
          if (proj <= 0) continue;                  // behind us on this heading
          var hdist = Math.hypot(hex, hey);
          if (hdist > LOOK) continue;
          // how aligned with this heading, times how close, times how bad
          var align = proj / (hdist || 1);
          cost += align * align * (1 - hdist / LOOK) * this.threatOf(he);
        }
        // walls are a cost too: a clear heading into a corner is not clear
        var wx = p.x + rcx * LOOK, wy = p.y + rcy * LOOK;
        if (wx < 80 || wx > g.world.w - 80) cost += 2.2;
        if (wy < 80 || wy > g.world.h - 80) cost += 2.2;
        if (-cost > bestOpen) { bestOpen = -cost; bestA = ra; }
      }
      this.escapeAngle = bestA;
      /* Weighted by pressure, and harder when hurt: at low health the run is
       * won by staying alive while the weapons do the work, not by trading. */
      var lowHp = g.player.hp / g.player.maxHp < (this.cfg.panicHp || 0.35);
      var ew = (this.cfg.escapeWeight || 1.5) *
               Math.min(1, pressure / 1.5) *
               (lowHp ? (this.cfg.panicKiteBoost || 1.7) : 1);
      sx += Math.cos(bestA) * ew;
      sy += Math.sin(bestA) * ew;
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
    /* An elite in range overrides the ordinary engage gate. Elites arrive with
     * the wave that spawned them, so "only engage when it is calm" means never
     * engaging one - and never opening a chest. */
    var eliteHunt = null;
    for (i = 0; i < hostiles.length; i++) {
      if (!hostiles[i].elite) continue;
      var ed2 = U.dist2(p.x, p.y, hostiles[i].x, hostiles[i].y);
      if (ed2 < (this.cfg.huntRange || 320) * (this.cfg.huntRange || 320)) {
        eliteHunt = hostiles[i];
        break;
      }
    }
    /* Boss fight: go for the nearest living subsystem. This overrides the
     * elite hunt and the ordinary engage gate, because while the amplification
     * is up the wave never stops arriving and kiting only delays the loss. */
    var partHunt = null, partD = Infinity;
    if (g.boss && !g.boss.dead) {
      for (i = 0; i < g.enemies.length; i++) {
        var pe = g.enemies[i];
        if (!pe.bossPart || pe.dead) continue;
        var qd = U.dist2(p.x, p.y, pe.x, pe.y);
        if (qd < partD) { partD = qd; partHunt = pe; }
      }
      // nothing left to break: finish the boss itself
      if (!partHunt) partHunt = g.boss;
    }
    /* Engage gating.
     *
     * The ordinary gate requires reasonable health, but it must NOT close
     * permanently: measured a run that spent 200s alive at 6 HP with 74 kills,
     * kiting forever and never re-engaging, because health never recovered
     * above the threshold once it fell. So a wounded policy still engages
     * isolated targets - it just demands the screen be genuinely calm first.
     * Surviving without progressing is a losing run that has not ended yet. */
    var calm = crowded <= this.cfg.engageMaxCrowd;
    var veryCalm = crowded <= this.cfg.engageMaxCrowd * (this.cfg.woundedCalm || 0.4);
    var wantEngage = (partHunt && hpFrac > 0.25) ||
                     (eliteHunt && hpFrac > 0.3) ||
                     (nearest && nearD > this.cfg.engageRange &&
                      (hpFrac > 0.45 ? calm : veryCalm));
    if (wantEngage) {
      /* Prefer hunting a Propagandist or Suit over whatever happens to be
       * closest: those two make every other enemy worse until they are down.
       * A boss subsystem outranks all of them. */
      var hunt = partHunt || eliteHunt || this.priorityTarget(g, p, this.cfg.huntRange || 300);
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

    /* Evolution chasing. Generic, driven off CONFIG.evolutions.
     *
     * The policy commits to ONE pairing rather than nudging all five. Spreading
     * weight across every possible evolution is how a run ends with five
     * half-levelled weapons, four banked chests and no evolution at all - so
     * the closest pairing is chosen and everything else is deprioritised. */
    var evos = CONFIG.evolutions || [];
    var k, row;
    var focus = this.evolutionFocus(g);

    if (opt.kind === 'passive_new' && opt.def) {
      for (k = 0; k < evos.length; k++) {
        row = evos[k];
        if (row.passive !== opt.def.id) continue;
        if (g.evolutions.indexOf(row.into) >= 0) continue;
        var pw = g.hasWeapon(row.weapon);
        if (!pw) continue;
        var isFocus = focus && focus.row === row;
        // completing the focused pairing's missing half is the best pick there is
        s *= (pw.level >= (pw.def.maxLevel || 8)) ? (isFocus ? 9.0 : 4.0)
                                                  : (isFocus ? 4.0 : 1.6);
      }
    }
    if (opt.kind === 'weapon_up' && opt.inst) {
      for (k = 0; k < evos.length; k++) {
        row = evos[k];
        if (row.weapon !== opt.inst.id) continue;
        if (g.evolutions.indexOf(row.into) >= 0) continue;
        var togo = (opt.inst.def.maxLevel || 8) - opt.inst.level;
        var held = !!g.hasPassive(row.passive);
        var banked = (g.bankedChests || 0) > 0;
        var focused = focus && focus.row === row;
        if (focused) s *= 4.0;                 // drive the chosen pairing home
        if (held) s *= togo <= 1 ? 6.0 : (togo <= 3 ? 3.0 : 2.0);
        /* A chest is already paid for and sitting in the bank. Finishing an
         * evolvable weapon cashes it in, so that outranks breadth entirely -
         * a banked chest that is never redeemed is a wasted elite kill. */
        if (banked) s *= togo <= 2 ? 5.0 : 2.5;
      }
    }
    /* Breadth is only worth it early. Once the roster is wide enough, spreading
     * picks across six weapons means none of them ever reaches level 8, and no
     * evolution can ever fire. With a chest already banked it is worse still:
     * the pick that cashes it in is always a level-up, never a new weapon. */
    if (opt.kind === 'weapon_new' && g.weapons.length >= 3) s *= 0.3;
    if (opt.kind === 'weapon_new' && (g.bankedChests || 0) > 0) s *= 0.25;
    if (opt.kind === 'passive_new' && (g.bankedChests || 0) > 0 && !opt.evo) s *= 0.4;
    /* Levelling a passive never completes an evolution - only weapon level and
     * passive OWNERSHIP do. With a chest banked it is close to a wasted pick. */
    if (opt.kind === 'passive_up') {
      s *= 0.45;
      if ((g.bankedChests || 0) > 0) s *= 0.35;
      if (opt.pinst && opt.pinst.level >= 3) s *= 0.5;
    }

    /* Survival weighting.
     *
     * Measured: runs were ending mid-district-2 with a strong offence and no
     * durability at all, because every survival option scored below a damage
     * option at every single level-up. Offence is still the default, but as
     * the run gets deeper and the screen gets fuller, staying alive becomes
     * worth real weight - a build that dies at 120s never sees its own
     * evolutions pay off.
     *
     * Driven off the passive's declared mods, so a new defensive passive added
     * to CONFIG later is picked up without touching this code. */
    var deep = Math.min(1, g.elapsed / (this.cfg.survivalRampTime || 150));
    var crowd = Math.min(1, g.enemies.length / (this.cfg.survivalCrowdRef || 70));
    var need = Math.max(deep, crowd);
    if (need > 0) {
      var def = opt.def || (opt.pinst && opt.pinst.def);
      var defensive = false;
      if (def && def.mods) {
        var mm = def.mods.mul || {}, ma = def.mods.add || {};
        defensive = (mm.armour !== undefined) || (ma.armour !== undefined) ||
                    (mm.maxHp !== undefined) || (ma.maxHp !== undefined) ||
                    (mm.speed !== undefined) || (ma.acquireDelay !== undefined) ||
                    (ma.regen !== undefined);
      }
      if (opt.kind === 'stat') defensive = true;
      if (defensive) {
        /* Never let survival weighting outbid a pick that completes the
         * evolution being chased. Measured: adding this term raised average
         * survival but halved evolutions per run, because defensive options
         * were outscoring the one weapon level-up that mattered. A banked
         * chest or a nearly-complete pairing suppresses it. */
        var chasing = (g.bankedChests || 0) > 0 ||
                      (focus && focus.cost <= (this.cfg.survivalYieldCost || 2));
        var sw = this.cfg.survivalWeight || 1.6;
        if (chasing) sw *= (this.cfg.survivalYield || 0.3);
        s *= 1 + need * sw;
      }
    }
    return Math.max(0.01, s);
  };

  /* Pick ONE evolution to actually chase: the pairing needing the fewest
   * further picks. Recomputed each time, so it follows what the offers happen
   * to give rather than stubbornly holding a plan that never arrives. */
  Autoplay.prototype.evolutionFocus = function (g) {
    var rows = CONFIG.evolutions || [];
    var best = null, bestCost = Infinity;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (g.evolutions.indexOf(row.into) >= 0) continue;
      var w = g.hasWeapon(row.weapon);
      // a weapon not yet owned costs a pick, plus a full climb to max
      var cost = w ? ((w.def.maxLevel || 8) - w.level)
                   : (1 + ((g.byId.weapons[row.weapon] || {}).maxLevel || 8) - 1);
      cost += g.hasPassive(row.passive) ? 0 : 1;
      if (cost < bestCost) { bestCost = cost; best = { row: row, cost: cost }; }
    }
    return best;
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
