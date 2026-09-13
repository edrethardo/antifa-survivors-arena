/* Antifa Survivors - weapon system.
 *
 * A weapon INSTANCE is { def, level, cd, timers, state }. Stats are recomputed
 * from def.base + def.levels[0..level-2] + the player's global modifiers.
 *
 * A FAMILY is the behaviour code: { fire(inst, g), tick(inst, g, dt) }.
 * Adding a weapon = a config row naming an existing family, or one new family
 * here. Nothing else in the codebase knows any weapon by name.
 *
 * Weapons emit EFFECTS into g.effects. An effect is a plain object with
 * update(dt, g) and draw(ctx, g); the game loop never special-cases them.
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------ stat maths */

  function computeStats(inst, g) {
    var s = U.clone(inst.def.base);
    var lv = inst.def.levels || [];
    for (var i = 0; i < inst.level - 1 && i < lv.length; i++) {
      var row = lv[i];
      for (var k in row) {
        if (k === 'desc' || k === 'name') continue;
        var v = row[k];
        if (typeof v === 'number') {
          if (k === 'area') s.area = (s.area === undefined ? 1 : s.area) + v;
          else s[k] = (s[k] || 0) + v;
        } else {
          s[k] = v;
        }
      }
    }
    // global player modifiers (passives arrive in a later round; the hooks
    // exist now so the same code path serves them)
    var m = g ? g.mods : null;
    if (m) {
      s.damage = (s.damage || 0) * (m.damage || 1);
      s.area = (s.area === undefined ? 1 : s.area) * (m.area || 1);
      s.cooldown = (s.cooldown || 1) * (m.cooldown || 1);
      if (s.amount !== undefined) s.amount += (m.amount || 0);
      if (s.duration !== undefined) s.duration *= (m.duration || 1);
      if (s.speed !== undefined) s.speed *= (m.projectileSpeed || 1);
    }
    if (s.cooldown !== undefined) s.cooldown = Math.max(0.08, s.cooldown);
    return s;
  }

  function makeWeapon(def, g) {
    var inst = {
      id: def.id,
      def: def,
      name: def.name,
      level: 1,
      cd: 0.25,
      state: {},
      stats: null
    };
    inst.stats = computeStats(inst, g);
    var fam = FAMILIES[def.family];
    if (fam && fam.init) fam.init(inst, g);
    return inst;
  }

  function refresh(inst, g) {
    inst.stats = computeStats(inst, g);
    var fam = FAMILIES[inst.def.family];
    if (fam && fam.onLevel) fam.onLevel(inst, g);
  }

  function updateWeapon(inst, g, dt) {
    var fam = FAMILIES[inst.def.family];
    if (!fam) return;
    if (fam.tick) fam.tick(inst, g, dt);
    if (!fam.fire) return;
    inst.cd -= dt * (g.mods.rate || 1);
    if (inst.cd <= 0) {
      inst.cd += inst.stats.cooldown;
      if (inst.cd < 0) inst.cd = inst.stats.cooldown;
      fam.fire(inst, g);
    }
  }

  /* ---------------------------------------------------------- effect: swing
   * A melee arc centred on the player, sweeping through `arc` radians.
   */
  function SwingEffect(g, inst, baseAngle, dir) {
    var s = inst.stats;
    var reach = s.range * s.area;
    var e = {
      kind: 'swing',
      owner: 'player',
      weaponId: inst.id,
      x: g.player.x, y: g.player.y,
      angle: baseAngle,
      arc: s.arc,
      reach: reach,
      dir: dir,
      damage: s.damage,
      knockback: s.knockback,
      stun: s.stun || 0,
      life: 0,
      duration: s.duration,
      dead: false,
      hit: Object.create(null),
      trail: []
    };
    e.update = function (dt, g) {
      this.life += dt;
      this.x = g.player.x; this.y = g.player.y;
      var t = U.clamp(this.life / this.duration, 0, 1);
      // sweep from -arc/2 to +arc/2 relative to the base angle
      var sweep = (t - 0.5) * this.arc * this.dir;
      this.cur = this.angle + sweep;
      var half = this.arc * 0.5;
      // damage anything within the sector traced so far
      var list = g.hostiles();
      for (var i = 0; i < list.length; i++) {
        var en = list[i];
        if (this.hit[en.uid]) continue;
        var dx = en.x - this.x, dy = en.y - this.y;
        var d = Math.hypot(dx, dy);
        if (d > this.reach + en.radius) continue;
        var a = Math.atan2(dy, dx);
        var ad = Math.abs(U.angDiff(this.angle, a));
        if (ad > half) continue;
        // only the part of the arc already swept through
        var rel = U.angDiff(this.angle, a) * this.dir;
        if (rel > sweep + 0.25) continue;
        this.hit[en.uid] = true;
        g.damageEnemy(en, this.damage, {
          kx: dx / (d || 1), ky: dy / (d || 1),
          knockback: this.knockback,
          stun: this.stun,
          source: this.weaponId
        });
      }
      if (this.life >= this.duration) this.dead = true;
    };
    e.draw = function (ctx, g) {
      var t = U.clamp(this.life / this.duration, 0, 1);
      var half = this.arc * 0.5;
      var cur = this.angle + (t - 0.5) * this.arc * this.dir;
      var from = this.angle - half * this.dir;
      ctx.save();
      ctx.translate(this.x, this.y);
      var alpha = 0.55 * (1 - t * 0.55);
      // sweep wedge
      var grad = ctx.createRadialGradient(0, 0, this.reach * 0.25, 0, 0, this.reach);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(1, 'rgba(232,226,214,' + alpha.toFixed(3) + ')');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, this.reach, Math.min(from, cur), Math.max(from, cur));
      ctx.closePath();
      ctx.fill();
      // leading edge
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.75 * (1 - t)).toFixed(3) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, this.reach * 0.98, cur - 0.12 * this.dir, cur + 0.12 * this.dir);
      ctx.stroke();
      // the bat itself
      ctx.rotate(cur);
      ctx.strokeStyle = '#c9a06a';
      ctx.lineCap = 'round';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(this.reach * 0.18, 0);
      ctx.lineTo(this.reach * 0.86, 0);
      ctx.stroke();
      ctx.strokeStyle = '#8a6a44';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(this.reach * 0.62, 0);
      ctx.lineTo(this.reach * 0.88, 0);
      ctx.stroke();
      ctx.restore();
    };
    return e;
  }

  /* ------------------------------------------------------- effect: projectile
   * Generic travelling projectile. Options drive every variant: piercing,
   * homing, gravity-arc, return leg. Later weapons reuse this wholesale.
   */
  function Projectile(g, inst, opt) {
    var s = inst.stats;
    var e = {
      kind: 'projectile',
      weaponId: inst.id,
      x: opt.x, y: opt.y,
      vx: opt.vx, vy: opt.vy,
      radius: (opt.radius || 7) * (s.area || 1),
      damage: opt.damage !== undefined ? opt.damage : s.damage,
      knockback: opt.knockback !== undefined ? opt.knockback : (s.knockback || 0),
      pierce: opt.pierce !== undefined ? opt.pierce : (s.pierce || 0),
      life: 0,
      ttl: opt.ttl || 2.2,
      spin: Math.random() * U.TAU,
      spinRate: opt.spinRate === undefined ? 12 : opt.spinRate,
      style: opt.style || 'brick',
      homing: opt.homing || 0,
      target: opt.target || null,
      hitCooldown: opt.hitCooldown || 0,   // >0 = re-hits same target after delay
      hit: Object.create(null),
      onExpire: opt.onExpire || null,
      onHit: opt.onHit || null,
      trail: [],
      color: opt.color,
      dead: false
    };
    e.update = function (dt, g) {
      this.life += dt;
      this.spin += this.spinRate * dt;

      if (this.homing > 0) {
        if (!this.target || this.target.dead) this.target = g.nearestEnemy(this.x, this.y, 420);
        if (this.target) {
          var want = Math.atan2(this.target.y - this.y, this.target.x - this.x);
          var cur = Math.atan2(this.vy, this.vx);
          var na = cur + U.angDiff(cur, want) * Math.min(1, this.homing * dt);
          var sp = Math.hypot(this.vx, this.vy);
          this.vx = Math.cos(na) * sp;
          this.vy = Math.sin(na) * sp;
        }
      }

      this.x += this.vx * dt;
      this.y += this.vy * dt;

      this.trail.push(this.x, this.y);
      if (this.trail.length > 12) this.trail.splice(0, 2);

      var list = g.hostiles();
      for (var i = 0; i < list.length; i++) {
        var en = list[i];
        if (en.dead) continue;
        var prev = this.hit[en.uid];
        if (prev !== undefined) {
          if (!this.hitCooldown || this.life - prev < this.hitCooldown) continue;
        }
        var rr = this.radius + en.radius;
        if (U.dist2(this.x, this.y, en.x, en.y) > rr * rr) continue;
        this.hit[en.uid] = this.life;
        var d = U.norm(en.x - this.x, en.y - this.y);
        g.damageEnemy(en, this.damage, {
          kx: d.x || this.vx * 0.01, ky: d.y || this.vy * 0.01,
          knockback: this.knockback, source: this.weaponId
        });
        if (this.onHit) this.onHit(this, en, g);
        if (this.pierce > 0) { this.pierce--; }
        else { this.expire(g); return; }
      }

      if (this.life >= this.ttl) this.expire(g);
    };
    e.expire = function (g) {
      if (this.dead) return;
      this.dead = true;
      if (this.onExpire) this.onExpire(this, g);
    };
    e.draw = function (ctx, g) {
      ctx.save();
      // motion trail
      if (this.trail.length >= 4) {
        ctx.strokeStyle = 'rgba(255,255,255,0.10)';
        ctx.lineWidth = this.radius * 0.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(this.trail[0], this.trail[1]);
        for (var i = 2; i < this.trail.length; i += 2) ctx.lineTo(this.trail[i], this.trail[i + 1]);
        ctx.stroke();
      }
      ctx.translate(this.x, this.y);
      ctx.rotate(this.spin);
      PROJ_ART[this.style](ctx, this, g);
      ctx.restore();
    };
    return e;
  }

  /* Projectile looks, keyed by style string. */
  var PROJ_ART = {
    brick: function (ctx, e) {
      var r = e.radius;
      ctx.fillStyle = '#9c4a34';
      ctx.fillRect(-r, -r * 0.66, r * 2, r * 1.32);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(-r, -r * 0.10, r * 2, r * 0.20);
      ctx.strokeStyle = '#5f2b1d';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-r, -r * 0.66, r * 2, r * 1.32);
    },
    molotov: function (ctx, e, g) {
      var r = e.radius;
      // bottle
      ctx.fillStyle = '#4a7c4e';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.62, r, 0, 0, U.TAU);
      ctx.fill();
      ctx.fillStyle = '#356038';
      ctx.fillRect(-r * 0.22, -r * 1.5, r * 0.44, r * 0.6);
      // burning rag
      var f = 0.6 + Math.sin((g ? g.time : 0) * 22 + e.spin) * 0.4;
      ctx.fillStyle = 'rgba(255,' + Math.floor(150 + f * 80) + ',60,0.95)';
      ctx.beginPath();
      ctx.arc(0, -r * 1.6, r * (0.34 + f * 0.16), 0, U.TAU);
      ctx.fill();
    },
    chain: function (ctx, e) {
      var r = e.radius;
      ctx.strokeStyle = '#b8bcc4';
      ctx.lineWidth = Math.max(1.6, r * 0.28);
      for (var i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.ellipse(i * r * 0.72, 0, r * 0.42, r * 0.62, 0, 0, U.TAU);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.15, r * 0.3, r * 0.4, 0, 0, U.TAU);
      ctx.stroke();
    }
  };

  /* -------------------------------------------------------- effect: zone
   * A persistent ground area that ticks damage. Molotov pools, paint splatter
   * and smoke all become rows of options over this one behaviour.
   */
  function Zone(g, inst, opt) {
    var s = inst.stats;
    var e = {
      kind: 'zone',
      layer: 'ground',
      weaponId: inst.id,
      x: opt.x, y: opt.y,
      radius: (opt.radius || 40) * (s.area || 1),
      damage: opt.damage !== undefined ? opt.damage : (s.tickDamage || s.damage),
      tick: opt.tick || 0.28,
      acc: 0,
      life: 0,
      ttl: opt.ttl !== undefined ? opt.ttl : (s.duration || 3),
      style: opt.style || 'fire',
      slow: opt.slow || 0,
      grow: opt.grow || 0,
      color: opt.color,
      dead: false,
      seeds: null
    };
    // stable random flicker seeds so it does not shimmer every frame
    e.seeds = [];
    for (var i = 0; i < 9; i++) {
      e.seeds.push({ a: Math.random() * U.TAU, r: Math.random(), p: Math.random() * U.TAU, s: 0.6 + Math.random() * 0.8 });
    }
    e.update = function (dt, g) {
      this.life += dt;
      if (this.grow) this.radius += this.grow * dt;
      this.acc += dt;
      if (this.acc >= this.tick) {
        this.acc -= this.tick;
        var list = g.hostiles();
        for (var i = 0; i < list.length; i++) {
          var en = list[i];
          if (en.dead) continue;
          var rr = this.radius + en.radius;
          if (U.dist2(this.x, this.y, en.x, en.y) > rr * rr) continue;
          g.damageEnemy(en, this.damage, { source: this.weaponId, knockback: 0 });
          if (this.slow) en.slowT = Math.max(en.slowT || 0, 0.5), en.slowAmt = this.slow;
        }
        if (list.length) g.sfx('burn');
      }
      if (this.life >= this.ttl) this.dead = true;
    };
    e.draw = function (ctx, g) {
      var fade = U.clamp((this.ttl - this.life) / 0.6, 0, 1);
      var t = g.time;
      ctx.save();
      ctx.translate(this.x, this.y);
      ZONE_ART[this.style](ctx, this, t, fade);
      ctx.restore();
    };
    return e;
  }

  var ZONE_ART = {
    fire: function (ctx, e, t, fade) {
      var r = e.radius;
      ctx.globalAlpha = fade;
      // scorched ground
      ctx.fillStyle = 'rgba(30,14,8,0.55)';
      ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.fill();
      // flame body
      var grad = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
      grad.addColorStop(0, 'rgba(255,228,120,0.85)');
      grad.addColorStop(0.45, 'rgba(255,132,32,0.6)');
      grad.addColorStop(1, 'rgba(190,40,20,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.fill();
      // licking tongues
      ctx.globalCompositeOperation = 'lighter';
      for (var i = 0; i < e.seeds.length; i++) {
        var sd = e.seeds[i];
        var wob = Math.sin(t * 6 * sd.s + sd.p);
        var rad = r * (0.28 + sd.r * 0.55);
        var fx = Math.cos(sd.a) * rad;
        var fy = Math.sin(sd.a) * rad - Math.abs(wob) * r * 0.22;
        var fr = r * (0.13 + 0.09 * (1 + wob));
        ctx.fillStyle = 'rgba(255,' + Math.floor(140 + 90 * (1 + wob) * 0.5) + ',50,0.30)';
        ctx.beginPath(); ctx.arc(fx, fy, fr, 0, U.TAU); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
  };

  /* ------------------------------------------------------------- families */

  var FAMILIES = {

    /* Whip family: a melee arc in the facing direction. */
    melee_arc: {
      fire: function (inst, g) {
        var n = Math.max(1, Math.round(inst.stats.amount || 1));
        var base = g.player.face;
        for (var i = 0; i < n; i++) {
          var dir = (i % 2 === 0) ? 1 : -1;
          var a = base + (i % 2 === 0 ? 0 : Math.PI);
          // stagger extra swings slightly in time
          (function (angle, d, delay) {
            if (delay <= 0) { g.addEffect(SwingEffect(g, inst, angle, d)); return; }
            g.schedule(delay, function () {
              g.addEffect(SwingEffect(g, inst, g.player.face + (angle - base), d));
            });
          })(a, dir, i * 0.10);
        }
        g.sfx('swing');
      }
    },

    /* Magic Wand family: auto-targets the nearest enemies, one shot each. */
    seek_projectile: {
      fire: function (inst, g) {
        var s = inst.stats;
        var n = Math.max(1, Math.round(s.amount || 1));
        var targets = g.nearestEnemies(g.player.x, g.player.y, n, s.seekRange || 520);
        if (!targets.length) return;
        for (var i = 0; i < n; i++) {
          var tgt = targets[i % targets.length];
          (function (target, idx) {
            g.schedule(idx * 0.07, function () {
              if (target.dead) target = g.nearestEnemy(g.player.x, g.player.y, s.seekRange || 520);
              var p = g.player;
              var a = target ? Math.atan2(target.y - p.y, target.x - p.x)
                             : p.face + U.rand(-0.3, 0.3);
              g.addEffect(Projectile(g, inst, {
                x: p.x, y: p.y,
                vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed,
                radius: 7, style: 'brick',
                pierce: s.pierce || 0,
                homing: s.homing || 0,
                target: target,
                ttl: s.ttl || 2.0,
                spinRate: 9
              }));
              g.sfx('throwit');
            });
          })(tgt, i);
        }
      }
    },

    /* Fire Wand / Santa Water hybrid: lobbed, shatters into a burning pool. */
    lob_pool: {
      fire: function (inst, g) {
        var s = inst.stats;
        var n = Math.max(1, Math.round(s.amount || 1));
        var p = g.player;
        for (var i = 0; i < n; i++) {
          var tgt = g.nearestEnemies(p.x, p.y, n, s.seekRange || 460)[i] ||
                    g.nearestEnemy(p.x, p.y, s.seekRange || 460);
          var a, dist;
          if (tgt) {
            a = Math.atan2(tgt.y - p.y, tgt.x - p.x);
            dist = U.clamp(U.dist(p.x, p.y, tgt.x, tgt.y), 60, s.throwRange);
          } else {
            a = p.face + U.rand(-0.5, 0.5);
            dist = s.throwRange * 0.7;
          }
          a += U.rand(-0.14, 0.14) + (i - (n - 1) / 2) * 0.22;
          var flight = U.clamp(dist / s.speed, 0.22, 1.1);
          var tx = p.x + Math.cos(a) * dist;
          var ty = p.y + Math.sin(a) * dist;
          var proj = Projectile(g, inst, {
            x: p.x, y: p.y,
            vx: (tx - p.x) / flight, vy: (ty - p.y) / flight,
            radius: 6, style: 'molotov',
            damage: s.impactDamage || 0,
            pierce: 9999,             // it does not stop on contact; it lands
            ttl: flight,
            spinRate: 7,
            onExpire: function (self, g) {
              g.addEffect(Zone(g, inst, {
                x: self.x, y: self.y,
                radius: s.poolRadius,
                damage: s.tickDamage,
                tick: s.tickRate,
                ttl: s.duration,
                style: 'fire'
              }));
              g.burst(self.x, self.y, 10, '#ff9c3a', 120);
              g.sfx('shatter');
            }
          });
          // arc visual: the lob rises then falls
          proj.arcT = 0; proj.arcDur = flight;
          var baseUpdate = proj.update;
          proj.update = function (dt, gg) {
            this.arcT += dt;
            baseUpdate.call(this, dt, gg);
          };
          var baseDraw = proj.draw;
          proj.draw = function (ctx, gg) {
            var k = U.clamp(this.arcT / this.arcDur, 0, 1);
            var lift = Math.sin(k * Math.PI) * 26;
            ctx.save();
            // shadow on the ground
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath(); ctx.ellipse(this.x, this.y, 5, 2.4, 0, 0, U.TAU); ctx.fill();
            ctx.translate(0, -lift);
            baseDraw.call(this, ctx, gg);
            ctx.restore();
          };
          g.addEffect(proj);
        }
        g.sfx('throwit');
      }
    },

    /* Cross family: flies out, decelerates, returns to the player, pierces
     * everything on both legs and can re-hit on the way back. */
    boomerang: {
      fire: function (inst, g) {
        var s = inst.stats;
        var n = Math.max(1, Math.round(s.amount || 1));
        var p = g.player;
        var base;
        var tgt = g.nearestEnemy(p.x, p.y, s.seekRange || 520);
        base = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : p.face;
        for (var i = 0; i < n; i++) {
          var a = base + (i - (n - 1) / 2) * 0.42;
          (function (angle, idx) {
            g.schedule(idx * 0.06, function () {
              var pl = g.player;
              var proj = Projectile(g, inst, {
                x: pl.x, y: pl.y,
                vx: Math.cos(angle) * s.speed, vy: Math.sin(angle) * s.speed,
                radius: 9, style: 'chain',
                pierce: 9999,
                hitCooldown: 0.34,        // re-hits on the return leg
                knockback: s.knockback,
                ttl: s.duration,
                spinRate: 16
              });
              proj.phase = 'out';
              proj.outT = 0;
              var baseUpdate = proj.update;
              proj.update = function (dt, gg) {
                this.outT += dt;
                if (this.phase === 'out') {
                  // decelerate, then flip to the return leg
                  var damp = Math.pow(0.30, dt);
                  this.vx *= damp; this.vy *= damp;
                  if (this.outT >= s.reachTime || Math.hypot(this.vx, this.vy) < 40) {
                    this.phase = 'back';
                  }
                } else {
                  var pl2 = gg.player;
                  var d = U.norm(pl2.x - this.x, pl2.y - this.y);
                  var want = s.returnSpeed;
                  this.vx += (d.x * want - this.vx) * Math.min(1, dt * 7);
                  this.vy += (d.y * want - this.vy) * Math.min(1, dt * 7);
                  if (d.len < 18) { this.dead = true; return; }
                }
                baseUpdate.call(this, dt, gg);
              };
              gg_add(g, proj);
              g.sfx('chain');
            });
          })(a, i);
        }
      }
    }
  };

  function gg_add(g, e) { g.addEffect(e); }

  global.WEAPONS = {
    FAMILIES: FAMILIES,
    make: makeWeapon,
    refresh: refresh,
    update: updateWeapon,
    computeStats: computeStats,
    SwingEffect: SwingEffect,
    Projectile: Projectile,
    Zone: Zone,
    PROJ_ART: PROJ_ART,
    ZONE_ART: ZONE_ART
  };
})(window);
