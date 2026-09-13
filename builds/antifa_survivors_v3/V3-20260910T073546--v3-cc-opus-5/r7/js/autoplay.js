/* autoplay.js -- the scripted policy. Nothing learned, nothing random.
 *
 * Steering: sample candidate directions, score each by predicted enemy
 * proximity (ranged/high-threat enemies weighted up), pull toward loose XP,
 * add a little momentum so it doesn't dither. Pick the best.
 * Upgrades: score the offered cards against a declared weight table.
 */
(function (root) {
  'use strict';

  var U = root.U, CONFIG = root.CONFIG;

  var DIRS = 24;
  var LOOKAHEAD = 0.5;   // seconds of prediction

  var Autoplay = {
    enabled: false,
    lastDir: { x: 1, y: 0 },
    decideTimer: 0,
    cardDelay: 0,

    reset: function () {
      this.lastDir = { x: 1, y: 0 };
      this.decideTimer = 0;
      this.cardDelay = 0;
    },

    /* --------------------------------------------------------- steering */
    /* The policy in one sentence: hold the nearest threat at melee standoff
       while there is room to fight, and break away from the cluster when the
       crowd closes in. Everything below is that sentence, scored. */
    think: function (g, dt) {
      var p = g.player;
      var i, e;

      var hpFrac = p.hp / p.maxHp;
      var fear = 1 + (1 - hpFrac) * 2.4;

      /* reach of the melee arc decides the standoff band we want to hold */
      var reach = 60;
      for (i = 0; i < g.weapons.length; i++) {
        var wst = root.Weapons.resolve(g, g.weapons[i]);
        if (g.weapons[i].def.family === 'melee_arc' && wst.area > reach) reach = wst.area;
      }
      var ideal = reach * 0.62;

      /* nearby threat set, and how boxed in we are right now */
      var near = [];
      var R = 320, R2 = R * R;
      var crowd = 0;
      var nearest = null, nearestD = 1e9;
      for (i = 0; i < g.enemies.length; i++) {
        e = g.enemies[i];
        /* a disguised nipster is neither a threat nor a target until it acts:
           it cannot be hit and it does not hit back, so it is not in the set */
        if (e.dead || e.hidden) continue;
        var d2 = U.dist2(e.x, e.y, p.x, p.y);
        if (d2 > R2) continue;
        near.push(e);
        var d = Math.sqrt(d2);
        if (d < 92) crowd++;
        var pri = d - (e.def.ranged ? 260 : 0) - (e.def.threat || 1) * 30;
        if (pri < nearestD) { nearestD = pri; nearest = e; }
      }
      if (nearest) nearestD = U.dist(nearest.x, nearest.y, p.x, p.y);

      /* engage while there is room; disengage once the crowd is on top of us */
      var engageW = U.clamp((6 - crowd) / 6, 0, 1) * (0.35 + hpFrac * 0.85) * 1.4;

      /* Where the crowd actually is. The `danger` field below is deliberately
         sharp so that holding melee range is not itself frightening, but that
         makes it blind past about 40 units -- by the time it reacts the ring
         has already closed. This centroid is the long view: one vector saying
         which way the mass of the fight lies, so the policy can leave early. */
      var A = CONFIG.autoplay;
      var clx = 0, cly = 0, cw = 0;
      for (i = 0; i < near.length; i++) {
        e = near[i];
        if (!(e.damage > 0)) continue;          // harmless things are not a crowd
        var cdist = U.dist(e.x, e.y, p.x, p.y);
        if (cdist > A.clusterRadius) continue;
        var cwt = (1 - cdist / A.clusterRadius) * (e.def.threat || 1) *
                  (e.def.ranged ? A.rangedWeight : 1);
        clx += e.x * cwt; cly += e.y * cwt; cw += cwt;
      }
      var clusterX = 0, clusterY = 0, clusterD = 0, clusterW = 0;
      if (cw > 0) {
        clusterX = clx / cw; clusterY = cly / cw;
        clusterD = U.dist(p.x, p.y, clusterX, clusterY);
        clusterW = A.clusterWeight *
          (1 + (1 - hpFrac) * A.clusterLowHpBoost) *
          U.clamp(crowd / A.crowdFull, 0.35, 1.8);
      }

      var speed = p.speed * p.mods.moveSpeed;
      var reachStep = speed * LOOKAHEAD;

      /* nearest loose XP worth walking to */
      var gem = null, gemD = 1e9;
      for (i = 0; i < g.gems.length; i++) {
        var gm = g.gems[i];
        if (gm.dead) continue;
        var gd0 = U.dist(gm.x, gm.y, p.x, p.y);
        if (gd0 < gemD) { gemD = gd0; gem = gm; }
      }

      /* a chest is worth crossing the arena for -- it is the only way an
         evolution ever happens, and it expires */
      var chest = null, chestD = 1e9;
      for (i = 0; i < g.chests.length; i++) {
        var ch = g.chests[i];
        if (ch.dead) continue;
        var cd0 = U.dist(ch.x, ch.y, p.x, p.y);
        if (cd0 < chestD) { chestD = cd0; chest = ch; }
      }

      /* Objectives -- anything the enemy rows flag as one: a boss, or the
         equipment keeping it on the air. A district does not end until these
         are gone, so the policy has to go and stand in front of them rather
         than kite the crowd forever. Equipment first: it is the shorter job
         and it stops the reinforcements. */
      var obj = null, objD = 1e9, objPri = -1e9;
      for (i = 0; i < g.enemies.length; i++) {
        e = g.enemies[i];
        if (e.dead || e.hidden || !e.def.objective) continue;
        var od = U.dist(e.x, e.y, p.x, p.y);
        var opri = (e.def.part ? 900 : 0) - od;
        if (opri > objPri) { objPri = opri; obj = e; objD = od; }
      }
      /* Only chase while we are healthy enough to survive arriving, and let go
         entirely when nearly dead -- a stalled district beats a dead run. */
      var objW = obj ? A.objWeight *
        U.clamp((hpFrac - A.objAbandonBelow) / (1 - A.objAbandonBelow), 0, 1) : 0;
      /* A boss is fought from outside its own crowd. Measured against pulling
         in to melee reach instead: standing off loses some bat uptime but is
         worth it -- closing in cost twice as many deaths for no extra wins. */
      var objIdeal = (obj && obj.def.boss) ? Math.max(ideal, A.bossStandoff) : ideal;
      /* How far outside that band we are willing to drift. Measured: without
         this, Die Funktionaerin -- who never closes -- took 48s to lose a
         quarter of her health, because the crowd term kited happily just
         outside weapon range and the fight simply did not happen. */
      var objLeash = objIdeal + A.objLeashSlack;
      var objCommit = obj ? objW / A.objWeight : 0;

      var best = null, bestScore = -1e18;
      for (var k = 0; k < DIRS; k++) {
        var a = (k / DIRS) * U.TAU;
        var dx = Math.cos(a), dy = Math.sin(a);
        var fx = p.x + dx * reachStep;
        var fy = p.y + dy * reachStep;

        /* pressure: sharp, so standing at melee range is not itself scary */
        var danger = 0;
        for (i = 0; i < near.length; i++) {
          e = near[i];
          var ex = e.x + e.vx * LOOKAHEAD;
          var ey = e.y + e.vy * LOOKAHEAD;
          var dd = U.dist(fx, fy, ex, ey);
          var q = 50 / (dd + 50);
          q = q * q * q * q;
          /* something that cannot hurt you is not pressure: equipment and the
             buffing suits score a fraction, so the policy will stand next to
             a loudspeaker long enough to break it */
          var harm = (e.damage > 0) ? 1 : 0.15;
          danger += q * 100 * (e.def.threat || 1) * (e.def.ranged ? 2.2 : 1) * harm;
        }

        var score = -danger * fear;

        /* solid bodies (kettles) cannot be walked through: heading into one
           wastes the step entirely, so score it as no movement at all */
        for (i = 0; i < near.length; i++) {
          e = near[i];
          if (!e.def.solid) continue;
          var bd = U.dist(fx, fy, e.x, e.y);
          var minD = p.radius + e.radius;
          if (bd < minD) score -= 260 * (1 - bd / minD) + 90;
        }

        /* hold the standoff band against the priority target */
        if (nearest && engageW > 0) {
          var dFut = U.dist(fx, fy, nearest.x + nearest.vx * LOOKAHEAD, nearest.y + nearest.vy * LOOKAHEAD);
          var errNow = Math.abs(nearestD - ideal);
          var errFut = Math.abs(dFut - ideal);
          score += (errNow - errFut) * engageW;
        }

        if (gem) {
          var gd = U.dist(fx, fy, gem.x, gem.y);
          score += (gemD - gd) * (danger < 45 ? 2.0 : 0.6);
        }

        if (chest) {
          var cd = U.dist(fx, fy, chest.x, chest.y);
          /* worth crossing the arena for, but not worth walking into a wall
             of them: the same danger gate the XP pull uses, weighted higher */
          var urgency = danger < 45 ? (chest.life < 25 ? 5.0 : 3.2) : 0.8;
          score += (chestD - cd) * urgency;
        }

        if (obj) {
          var od2 = U.dist(fx, fy, obj.x, obj.y);
          var oErrNow = Math.abs(objD - objIdeal);
          var oErrFut = Math.abs(od2 - objIdeal);
          score += (oErrNow - oErrFut) * objW;
          /* Outside the leash, closing outranks kiting; inside it, kiting is
             free. The district does not end until this thing is dead. */
          if (od2 > objLeash) score -= (od2 - objLeash) * A.objLeashWeight * objCommit;
        }

        /* kite: reward putting distance between us and the mass of the crowd */
        if (clusterW > 0) {
          var cdFut = U.dist(fx, fy, clusterX, clusterY);
          score += (cdFut - clusterD) * clusterW;
        }

        score += (dx * this.lastDir.x + dy * this.lastDir.y) * 22;

        if (score > bestScore) { bestScore = score; best = { x: dx, y: dy }; }
      }

      if (!best) best = { x: this.lastDir.x, y: this.lastDir.y };
      this.lastDir.x = U.lerp(this.lastDir.x, best.x, 0.5);
      this.lastDir.y = U.lerp(this.lastDir.y, best.y, 0.5);
      var l = U.len(this.lastDir.x, this.lastDir.y) || 1;
      this.lastDir.x /= l; this.lastDir.y /= l;

      /* aim the melee arc at whatever is in reach, else look where we walk */
      var tgt = this.pickTarget(g, reach * 1.6 + 30);
      if (tgt) {
        var tx = tgt.x - p.x, ty = tgt.y - p.y;
        var tl = U.len(tx, ty) || 1;
        g.aimOverride = { x: tx / tl, y: ty / tl };
      } else {
        g.aimOverride = null;
      }

      return { x: this.lastDir.x, y: this.lastDir.y, from: 'autoplay' };
    },

    /* prioritise ranged / high-threat enemies, then closest */
    pickTarget: function (g, range) {
      var p = g.player, best = null, bestScore = -1e18;
      for (var i = 0; i < g.enemies.length; i++) {
        var e = g.enemies[i];
        if (e.dead || e.hidden) continue;   // nothing can be aimed at it yet
        var d = U.dist(e.x, e.y, p.x, p.y);
        if (d > range) continue;
        /* break the wall first when a kettle is in reach, then ranged, then threat */
        var pri = (e.def.part ? 620 : 0) + (e.def.solid ? 340 : 0) +
          (e.def.ranged ? 300 : 0) + (e.def.threat || 1) * 40;
        var s = pri - d;
        if (s > bestScore) { bestScore = s; best = e; }
      }
      return best;
    },

    /* --------------------------------------------------------- upgrades */
    chooseCard: function (g, cards) {
      var tbl = CONFIG.autoplayWeights;
      var hpFrac = g.player.hp / g.player.maxHp;
      var best = 0, bestW = -1e9;
      for (var i = 0; i < cards.length; i++) {
        var c = cards[i];
        var w = tbl.byId[c.id];
        if (w == null) w = tbl.default;
        if (c.kind === 'newweapon') w += 1.5;          // breadth beats depth early
        w += this.evolutionBonus(g, c);                 // finish a pair if one is close
        if (hpFrac < 0.60 && tbl.lowHpBoost[c.id]) w = tbl.lowHpBoost[c.id];
        w += g.rng() * 0.35;                            // break ties, stay varied
        if (w > bestW) { bestW = w; best = i; }
      }
      return best;
    },

    /* Read straight off CONFIG.evolutions: a card is worth more when it is the
       missing half of a pair we already hold half of. No ids are named here. */
    evolutionBonus: function (g, c) {
      var rows = CONFIG.evolutions || [];
      var bonus = 0;
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        var inst = root.Weapons.find(g, row.from);
        if (!inst) continue;
        if (root.Weapons.find(g, row.into)) continue;   // already evolved
        var holds = false;
        for (var j = 0; j < g.passives.length; j++) if (g.passives[j].id === row.passive) holds = true;
        if (c.kind === 'passive' && c.id === row.passive && !holds) bonus += 2.2;
        /* the closer that weapon is to its cap, the more a level is worth --
           the last one is what actually unlocks the evolution */
        if (c.kind === 'weapon' && c.id === row.from && holds) {
          bonus += 1.5 + 2.5 * (inst.level / CONFIG.player.maxWeaponLevel);
        }
      }
      return bonus;
    }
  };

  root.Autoplay = Autoplay;
})(window);
