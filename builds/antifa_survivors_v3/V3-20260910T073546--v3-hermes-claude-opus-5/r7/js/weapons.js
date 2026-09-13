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
      style: s.style || 'bat',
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
      var sweepStyle = this.style === 'sweep';
      // sweep wedge; cached gradient, alpha carried by globalAlpha
      ctx.globalAlpha = alpha / 0.55;
      ctx.fillStyle = sweepStyle
        ? U.radialGrad(ctx, 'sweepwedge', this.reach, { inner: 0.15, list: [
            [0, 'rgba(255,210,120,0)'],
            [0.6, 'rgba(255,180,80,0.28)'],
            [1, 'rgba(255,120,40,0.62)']
          ] })
        : U.radialGrad(ctx, 'swing', this.reach, { inner: 0.25, list: [
            [0, 'rgba(255,255,255,0)'],
            [1, 'rgba(232,226,214,0.55)']
          ] });
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, this.reach, Math.min(from, cur), Math.max(from, cur));
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      // leading edge
      ctx.strokeStyle = sweepStyle
        ? 'rgba(255,220,150,' + (0.9 * (1 - t)).toFixed(3) + ')'
        : 'rgba(255,255,255,' + (0.75 * (1 - t)).toFixed(3) + ')';
      ctx.lineWidth = sweepStyle ? 5 : 3;
      ctx.beginPath();
      ctx.arc(0, 0, this.reach * 0.98, cur - 0.12 * this.dir, cur + 0.12 * this.dir);
      ctx.stroke();
      // the bat itself
      ctx.rotate(cur);
      ctx.strokeStyle = sweepStyle ? '#d8b06a' : '#c9a06a';
      ctx.lineCap = 'round';
      ctx.lineWidth = sweepStyle ? 7 : 5;
      ctx.beginPath();
      ctx.moveTo(this.reach * 0.18, 0);
      ctx.lineTo(this.reach * 0.86, 0);
      ctx.stroke();
      ctx.strokeStyle = sweepStyle ? '#a07a44' : '#8a6a44';
      ctx.lineWidth = sweepStyle ? 10 : 7;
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
      accuracy: opt.accuracy || 0,   // ranged attackers inside miss more
      blind: opt.blind || 0,         // enemies inside lose targeting entirely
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

      var list = g.hostiles();
      var i, en, rr;

      /* Debuffs apply continuously while inside; damage only on the tick.
       * A smoke grenade deals no damage at all, so these must be separate. */
      if (this.slow || this.accuracy || this.blind) {
        for (i = 0; i < list.length; i++) {
          en = list[i];
          if (en.dead) continue;
          rr = this.radius + en.radius;
          if (U.dist2(this.x, this.y, en.x, en.y) > rr * rr) continue;
          if (this.slow) {
            en.slowT = Math.max(en.slowT || 0, 0.35);
            en.slowAmt = Math.max(en.slowAmt || 0, this.slow);
          }
          if (this.accuracy) {
            en.accuracyT = Math.max(en.accuracyT || 0, 0.35);
            en.accuracyPenalty = Math.max(en.accuracyPenalty || 0, this.accuracy);
          }
          if (this.blind) {
            en.blindT = Math.max(en.blindT || 0, 0.35);
          }
        }
      }

      this.acc += dt;
      if (this.acc >= this.tick) {
        this.acc -= this.tick;
        if (this.damage > 0) {
          var any = false;
          for (i = 0; i < list.length; i++) {
            en = list[i];
            if (en.dead) continue;
            rr = this.radius + en.radius;
            if (U.dist2(this.x, this.y, en.x, en.y) > rr * rr) continue;
            /* `quiet`: a burning pool ticks over a dozen bodies several times a
             * second. Full impact feedback on each would be a strobe. */
            g.damageEnemy(en, this.damage, { source: this.weaponId, knockback: 0, quiet: true });
            any = true;
          }
          if (any) g.sfx(this.style === 'fire' ? 'burn' : 'splat');
        }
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
      ctx.fillStyle = U.radialGrad(ctx, 'fire', r, { inner: 0.1, list: [
        [0, 'rgba(255,228,120,0.85)'],
        [0.45, 'rgba(255,132,32,0.6)'],
        [1, 'rgba(190,40,20,0)']
      ] });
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
    },

    /* Paint splatter: an irregular blob of colour with drips. Deliberately
     * translucent - at high levels several overlap, and an opaque fill turns
     * the whole screen into one red mass you cannot read enemies through. */
    paint: function (ctx, e, t, fade) {
      var r = e.radius;
      var col = e.color || '#d8232f';
      ctx.globalAlpha = fade * 0.42;
      ctx.fillStyle = col;
      ctx.beginPath();
      var n = e.seeds.length;
      for (var i = 0; i <= n; i++) {
        var sd = e.seeds[i % n];
        var a = (i / n) * U.TAU;
        var rr = r * (0.72 + sd.r * 0.42);
        var x = Math.cos(a) * rr, y = Math.sin(a) * rr * 0.86;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.quadraticCurveTo(Math.cos(a - 0.3) * rr * 1.16, Math.sin(a - 0.3) * rr * 1.0, x, y);
      }
      ctx.closePath();
      ctx.fill();
      // a brighter rim so the zone boundary stays legible when they overlap
      ctx.globalAlpha = fade * 0.75;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.stroke();
      // spatter droplets
      ctx.globalAlpha = fade * 0.6;
      for (i = 0; i < n; i++) {
        var s2 = e.seeds[i];
        var da = s2.a, dr = r * (1.0 + s2.r * 0.45);
        ctx.beginPath();
        ctx.arc(Math.cos(da) * dr, Math.sin(da) * dr * 0.86, r * 0.08 * (0.5 + s2.r), 0, U.TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },

    /* Smoke: layered drifting puffs, opaque enough to read as cover. */
    smoke: function (ctx, e, t, fade) {
      var r = e.radius;
      ctx.globalAlpha = fade * 0.85;
      /* One cached puff gradient, translated per puff, instead of building a
       * fresh gradient for each of the nine puffs on every frame. */
      var puffR = r * 0.55;
      var puff = U.radialGrad(ctx, 'smokepuff', puffR, { list: [
        [0, 'rgba(196,200,208,0.34)'],
        [1, 'rgba(150,155,165,0)']
      ] });
      for (var i = 0; i < e.seeds.length; i++) {
        var sd = e.seeds[i];
        var drift = t * 0.35 * sd.s + sd.p;
        var rad = r * (0.30 + sd.r * 0.5);
        var px = Math.cos(sd.a + drift * 0.35) * rad;
        var py = Math.sin(sd.a + drift * 0.28) * rad * 0.8;
        var scale = (0.40 + sd.r * 0.30) * (1 + Math.sin(drift) * 0.08) * r / puffR;
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(scale, scale);
        ctx.fillStyle = puff;
        ctx.beginPath(); ctx.arc(0, 0, puffR, 0, U.TAU); ctx.fill();
        ctx.restore();
      }
      // soft edge ring so the boundary is legible
      ctx.strokeStyle = 'rgba(210,214,222,' + (0.16 * fade).toFixed(3) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  };

  /* --------------------------------------------------- effect: orbiting body
   * Bodies circling the player that damage on contact and knock back.
   * King Bible family; the Banner and its evolution are both rows over this.
   */
  function Orbiter(g, inst, index, count) {
    var s = inst.stats;
    var e = {
      kind: 'orbit',
      weaponId: inst.id,
      index: index,
      count: count,
      angle: (index / count) * U.TAU,
      radius: s.orbitRadius * (s.area || 1),
      size: (s.size || 16) * (s.area || 1),
      damage: s.damage,
      knockback: s.knockback,
      speed: s.orbitSpeed,
      life: 0,
      ttl: s.duration,
      permanent: !!s.permanent,
      hit: Object.create(null),
      hitCooldown: s.hitCooldown || 0.45,
      x: g.player.x, y: g.player.y,
      style: s.style || 'banner',
      dead: false
    };
    e.update = function (dt, g) {
      this.life += dt;
      this.angle += this.speed * dt;
      var p = g.player;
      // ease outward on spawn so it does not pop into existence at full reach
      var ramp = U.clamp(this.life / 0.25, 0, 1);
      var rr = this.radius * ramp;
      this.x = p.x + Math.cos(this.angle) * rr;
      this.y = p.y + Math.sin(this.angle) * rr;

      var list = g.hostiles();
      for (var i = 0; i < list.length; i++) {
        var en = list[i];
        if (en.dead) continue;
        var last = this.hit[en.uid];
        if (last !== undefined && this.life - last < this.hitCooldown) continue;
        var reach = this.size * 0.5 + en.radius;
        if (U.dist2(this.x, this.y, en.x, en.y) > reach * reach) continue;
        this.hit[en.uid] = this.life;
        var d = U.norm(en.x - p.x, en.y - p.y);
        g.damageEnemy(en, this.damage, {
          kx: d.x, ky: d.y, knockback: this.knockback, source: this.weaponId
        });
      }
      if (!this.permanent && this.life >= this.ttl) this.dead = true;
    };
    e.draw = function (ctx, g) {
      ctx.save();
      ctx.translate(this.x, this.y);
      // banner trails behind its own motion
      ctx.rotate(this.angle + Math.PI / 2 * (this.speed > 0 ? 1 : -1));
      var fade = this.permanent ? 1 : U.clamp((this.ttl - this.life) / 0.4, 0, 1);
      ctx.globalAlpha = fade * U.clamp(this.life / 0.2, 0, 1);
      ORBIT_ART[this.style](ctx, this, g.time);
      ctx.globalAlpha = 1;
      ctx.restore();
    };
    return e;
  }

  var ORBIT_ART = {
    banner: function (ctx, e, t) {
      var s = e.size;
      // pole
      ctx.strokeStyle = '#6b4a30';
      ctx.lineWidth = Math.max(2, s * 0.11);
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, -s * 0.6); ctx.lineTo(0, s * 0.6); ctx.stroke();
      // cloth, waving with travel
      var wave = Math.sin(t * 9 + e.index) * s * 0.10;
      ctx.fillStyle = e.color || '#d8232f';
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.55);
      ctx.quadraticCurveTo(s * 0.45, -s * 0.42 + wave, s * 0.92, -s * 0.30 + wave);
      ctx.lineTo(s * 0.92, s * 0.34 + wave);
      ctx.quadraticCurveTo(s * 0.45, s * 0.30 - wave, 0, s * 0.42);
      ctx.closePath();
      ctx.fill();
      // black stripe: the two-flag motif carried onto the banner
      ctx.fillStyle = '#161619';
      ctx.beginPath();
      ctx.moveTo(0, s * 0.02);
      ctx.quadraticCurveTo(s * 0.45, s * 0.02 - wave * 0.4, s * 0.92, s * 0.04 + wave);
      ctx.lineTo(s * 0.92, s * 0.34 + wave);
      ctx.quadraticCurveTo(s * 0.45, s * 0.30 - wave, 0, s * 0.42);
      ctx.closePath();
      ctx.fill();
      // motion smear
      ctx.strokeStyle = 'rgba(255,255,255,0.20)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s * 0.1, -s * 0.5); ctx.lineTo(s * 0.9, -s * 0.28 + wave);
      ctx.stroke();
    }
  };

  /* ---------------------------------------------------------- effect: aura
   * A permanent field centred on the player that ticks damage, pushes and
   * staggers. Garlic family; the Megaphone and Sound cannon are rows over it.
   * Lives for the whole run and is refreshed on level-up rather than respawned.
   */
  function Aura(g, inst) {
    var e = {
      kind: 'aura',
      layer: 'ground',
      weaponId: inst.id,
      inst: inst,
      x: g.player.x, y: g.player.y,
      radius: 40,
      acc: 0,
      life: 0,
      pulse: 0,
      dead: false
    };
    e.sync = function (inst) {
      var s = inst.stats;
      this.radius = s.auraRadius * (s.area || 1);
      this.damage = s.tickDamage;
      this.tick = s.tickRate;
      this.push = s.push || 0;
      this.stagger = s.stagger || 0;
      this.style = s.style || 'megaphone';
      this.cannon = this.style === 'cannon';
    };
    e.sync(inst);
    e.update = function (dt, g) {
      this.life += dt;
      this.x = g.player.x; this.y = g.player.y;
      this.sync(this.inst);          // picks up level-ups immediately
      this.acc += dt;
      var fired = false;
      if (this.acc >= this.tick) {
        this.acc -= this.tick;
        fired = true;
        this.pulse = 1;
        var list = g.hostiles();
        var any = false;
        for (var i = 0; i < list.length; i++) {
          var en = list[i];
          if (en.dead) continue;
          var rr = this.radius + en.radius;
          var d2 = U.dist2(this.x, this.y, en.x, en.y);
          if (d2 > rr * rr) continue;
          any = true;
          var d = Math.sqrt(d2) || 1;
          var nx = (en.x - this.x) / d, ny = (en.y - this.y) / d;
          g.damageEnemy(en, this.damage, {
            kx: nx, ky: ny, knockback: this.push, source: this.weaponId,
            quiet: true          // a permanent aura pulsing on a crowd
          });
          if (this.stagger) en.stun = Math.max(en.stun, this.stagger);
        }
        if (any) g.sfx('shout');
      }
      if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - dt * 3.2);
    };
    e.draw = function (ctx, g) {
      ctx.save();
      ctx.translate(this.x, this.y);
      var r = this.radius;
      var pl = this.pulse;
      /* Sound field. The pulse only modulates opacity, so the gradient itself
       * is static and cached; globalAlpha carries the throb. The evolved
       * Sound cannon is the same field, harder and louder. */
      var cn = this.cannon;
      ctx.globalAlpha = (cn ? 0.85 : 0.55) + pl * (cn ? 1.3 : 0.9);
      ctx.fillStyle = cn
        ? U.radialGrad(ctx, 'cannon', r, { inner: 0.10, list: [
            [0, 'rgba(255,90,60,0.16)'],
            [0.6, 'rgba(224,32,42,0.11)'],
            [1, 'rgba(180,20,30,0)']
          ] })
        : U.radialGrad(ctx, 'aura', r, { inner: 0.15, list: [
            [0, 'rgba(224,32,42,0.10)'],
            [0.7, 'rgba(224,60,60,0.07)'],
            [1, 'rgba(224,32,42,0)']
          ] });
      ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.fill();
      ctx.globalAlpha = 1;
      // expanding shout rings; the cannon throws more, and faster
      var rings = cn ? 5 : 3, rate = cn ? 2.4 : 1.5;
      for (var i = 0; i < rings; i++) {
        var ph = ((g.time * rate + i / rings) % 1);
        ctx.strokeStyle = cn
          ? 'rgba(255,190,150,' + (0.5 * (1 - ph)).toFixed(3) + ')'
          : 'rgba(255,150,150,' + (0.30 * (1 - ph)).toFixed(3) + ')';
        ctx.lineWidth = cn ? 3.5 * (1 - ph) + 0.8 : 2;
        ctx.beginPath(); ctx.arc(0, 0, r * (0.25 + ph * 0.75), 0, U.TAU); ctx.stroke();
      }
      // boundary
      ctx.strokeStyle = cn
        ? 'rgba(255,120,80,' + (0.4 + pl * 0.5).toFixed(3) + ')'
        : 'rgba(224,32,42,' + (0.22 + pl * 0.4).toFixed(3) + ')';
      ctx.lineWidth = (cn ? 3 : 1.5) + pl * 1.5;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.stroke();
      ctx.restore();
    };
    return e;
  }

  /* ------------------------------------------------- effect: flare strike
   * Marks a target, then lands a burning flare on that position after a short
   * telegraph. Lands on the POSITION, not the entity, so a fast enemy can
   * genuinely run out from under it.
   */
  function FlareStrike(g, inst, target) {
    var s = inst.stats;
    var e = {
      kind: 'strike',
      weaponId: inst.id,
      x: target.x, y: target.y,
      target: target,
      radius: s.blastRadius * (s.area || 1),
      damage: s.damage,
      knockback: s.knockback || 0,
      stun: s.stun || 0,
      delay: s.delay,
      life: 0,
      landed: false,
      flashT: 0,
      dead: false,
      seeds: []
    };
    for (var i = 0; i < 7; i++) {
      e.seeds.push({ a: Math.random() * U.TAU, r: Math.random(), s: 0.6 + Math.random() });
    }
    e.update = function (dt, g) {
      this.life += dt;
      if (!this.landed) {
        // track the target while falling, so the telegraph follows them
        if (this.target && !this.target.dead) { this.x = this.target.x; this.y = this.target.y; }
        if (this.life >= this.delay) {
          this.landed = true;
          this.flashT = 0.25;
          var list = g.hostiles();
          for (var i = 0; i < list.length; i++) {
            var en = list[i];
            if (en.dead) continue;
            var rr = this.radius + en.radius;
            if (U.dist2(this.x, this.y, en.x, en.y) > rr * rr) continue;
            var d = U.norm(en.x - this.x, en.y - this.y);
            g.damageEnemy(en, this.damage, {
              kx: d.x, ky: d.y, knockback: this.knockback,
              stun: this.stun, source: this.weaponId
            });
          }
          g.burst(this.x, this.y, 14, '#ff5a2a', 200);
          g.sfx('flarehit');
        }
      } else {
        this.flashT -= dt;
        if (this.flashT <= 0) this.dead = true;
      }
    };
    e.draw = function (ctx, g) {
      ctx.save();
      ctx.translate(this.x, this.y);
      if (!this.landed) {
        var k = U.clamp(this.life / this.delay, 0, 1);
        // ground marker closing in
        ctx.strokeStyle = 'rgba(255,120,40,' + (0.35 + k * 0.5).toFixed(3) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, this.radius * (1.9 - k * 0.9), 0, U.TAU); ctx.stroke();
        ctx.setLineDash([4, 6]);
        ctx.lineDashOffset = -g.time * 30;
        ctx.beginPath(); ctx.arc(0, 0, this.radius, 0, U.TAU); ctx.stroke();
        ctx.setLineDash([]);
        // the flare itself, dropping in
        var fy = -180 * (1 - k);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255,150,60,0.5)';
        ctx.beginPath(); ctx.ellipse(0, fy, 3.5, 16, 0, 0, U.TAU); ctx.fill();
        ctx.fillStyle = '#fff0c0';
        ctx.beginPath(); ctx.arc(0, fy, 3.4, 0, U.TAU); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      } else {
        var f = U.clamp(this.flashT / 0.25, 0, 1);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = f;
        ctx.fillStyle = U.radialGrad(ctx, 'flareblast', this.radius * 1.7, { list: [
          [0, 'rgba(255,240,190,0.95)'],
          [0.4, 'rgba(255,140,50,0.55)'],
          [1, 'rgba(255,80,20,0)']
        ] });
        ctx.beginPath(); ctx.arc(0, 0, this.radius * 1.7, 0, U.TAU); ctx.fill();
        // sparks
        for (var i = 0; i < this.seeds.length; i++) {
          var sd = this.seeds[i];
          var rr = this.radius * (0.6 + sd.r) * (1.2 - f);
          ctx.fillStyle = 'rgba(255,220,150,' + (f * 0.8).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(Math.cos(sd.a) * rr, Math.sin(sd.a) * rr, 2.2 * f + 0.6, 0, U.TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.restore();
    };
    return e;
  }

  /* ---------------------------------------------- effect: support aura
   * No damage. Grants an action-rate multiplier to the player and to allies
   * inside it, plus an ally damage bonus. Everything it grants is written as a
   * per-frame `next*` field that its recipients consume, so several sources
   * could stack without any of them knowing about each other.
   */
  function SupportAura(g, inst) {
    var e = {
      kind: 'buffaura',
      layer: 'ground',
      weaponId: inst.id,
      inst: inst,
      x: g.player.x, y: g.player.y,
      radius: 60,
      rate: 0,
      allyDamage: 0,
      covered: 0,
      life: 0,
      dead: false
    };
    e.sync = function (inst) {
      var s = inst.stats;
      this.radius = s.auraRadius * (s.area || 1);
      this.rate = s.rate || 0;
      this.allyDamage = s.allyDamage || 0;
    };
    e.sync(inst);
    e.update = function (dt, g) {
      this.life += dt;
      this.x = g.player.x; this.y = g.player.y;
      this.sync(this.inst);

      // the player is always at the centre, so always inside
      g.mods.rate = Math.max(g.mods.rate, 1 + this.rate);

      var n = 0;
      var R2 = this.radius * this.radius;
      for (var i = 0; i < g.allies.length; i++) {
        var a = g.allies[i];
        if (a.dead) continue;
        if (U.dist2(this.x, this.y, a.x, a.y) > R2) continue;
        a.nextRateMul = Math.max(a.nextRateMul || 1, 1 + this.rate);
        a.nextDmgMul = Math.max(a.nextDmgMul || 1, 1 + this.allyDamage);
        n++;
      }
      this.covered = n;
    };
    e.draw = function (ctx, g) {
      var r = this.radius;
      ctx.save();
      ctx.translate(this.x, this.y);
      // speaker-stack field: cool, distinct from the megaphone's red
      ctx.fillStyle = U.radialGrad(ctx, 'sound', r, { inner: 0.2, list: [
        [0, 'rgba(90,180,220,0.055)'],
        [0.75, 'rgba(120,200,235,0.045)'],
        [1, 'rgba(90,180,220,0)']
      ] });
      ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.fill();
      // bass rings pulsing outward on a musical period
      for (var i = 0; i < 3; i++) {
        var ph = ((g.time * 1.1 + i / 3) % 1);
        ctx.strokeStyle = 'rgba(150,215,240,' + (0.22 * (1 - ph)).toFixed(3) + ')';
        ctx.lineWidth = 2.5 * (1 - ph) + 0.5;
        ctx.beginPath(); ctx.arc(0, 0, r * (0.2 + ph * 0.8), 0, U.TAU); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(150,215,240,0.28)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 9]);
      ctx.lineDashOffset = -g.time * 18;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    };
    return e;
  }

  /* ------------------------------------------------- effect: leaflet throw
   * A leaflet flies to a specific enemy; on arrival it rolls the conversion.
   * Modelled as its own effect rather than a Projectile so the roll happens on
   * arrival at a named target, which is what "low chance to convert" means.
   */
  function LeafletThrow(g, inst, target) {
    var s = inst.stats;
    var e = {
      kind: 'leaflet',
      weaponId: inst.id,
      x: g.player.x, y: g.player.y,
      target: target,
      spin: Math.random() * U.TAU,
      life: 0,
      ttl: 1.6,
      speed: 300,
      dead: false
    };
    e.update = function (dt, g) {
      this.life += dt;
      this.spin += dt * 9;
      if (!this.target || this.target.dead) { this.dead = true; return; }
      var d = U.norm(this.target.x - this.x, this.target.y - this.y);
      this.x += d.x * this.speed * dt;
      this.y += d.y * this.speed * dt;
      if (d.len < this.target.radius + 8) {
        this.dead = true;
        var st = inst.stats;
        // the roll: most leaflets are simply litter
        if (this.target.hp <= st.maxHpToConvert && U.chance(st.chance)) {
          g.convertEnemyToAlly(this.target, st.allyId, st.allyLifetime, inst);
        } else {
          g.floater(this.target.x, this.target.y - 20, 'read it', 'rgba(230,226,216,0.65)', 10);
        }
      }
      if (this.life >= this.ttl) this.dead = true;
    };
    e.draw = function (ctx, g) {
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.spin);
      var sq = 0.35 + Math.abs(Math.cos(this.spin * 1.5)) * 0.65;
      ctx.scale(1, sq);
      ctx.fillStyle = '#f2ede4';
      ctx.fillRect(-5, -6, 10, 12);
      ctx.fillStyle = '#e0202a';
      ctx.fillRect(-3.5, -4.5, 7, 3);
      ctx.fillStyle = 'rgba(40,40,50,0.5)';
      ctx.fillRect(-3.5, 0, 7, 1.2);
      ctx.fillRect(-3.5, 2.4, 7, 1.2);
      ctx.restore();
    };
    return e;
  }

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
    },

    /* King Bible family: bodies orbiting the player. Reissued on cooldown; if
     * the row declares `permanent`, one set is maintained forever instead. */
    orbit: {
      init: function (inst, g) { inst.state.bodies = []; },
      onLevel: function (inst, g) {
        // rebuild the ring so a new count/radius takes effect immediately
        if (!inst.state.bodies) return;
        for (var i = 0; i < inst.state.bodies.length; i++) inst.state.bodies[i].dead = true;
        inst.state.bodies = [];
        if (inst.stats.permanent) FAMILIES.orbit.spawnRing(inst, g);
      },
      spawnRing: function (inst, g) {
        var n = Math.max(1, Math.round(inst.stats.amount || 1));
        inst.state.bodies = [];
        for (var i = 0; i < n; i++) {
          var o = Orbiter(g, inst, i, n);
          inst.state.bodies.push(o);
          g.addEffect(o);
        }
      },
      tick: function (inst, g, dt) {
        if (!inst.stats.permanent) return;
        // maintain exactly one live ring
        var live = 0, b = inst.state.bodies || [];
        for (var i = 0; i < b.length; i++) if (!b[i].dead) live++;
        if (live === 0) FAMILIES.orbit.spawnRing(inst, g);
      },
      fire: function (inst, g) {
        if (inst.stats.permanent) return;      // tick maintains it instead
        FAMILIES.orbit.spawnRing(inst, g);
        g.sfx('banner');
      }
    },

    /* Garlic family: one permanent aura, synced to the weapon each frame. */
    aura: {
      init: function (inst, g) { inst.state.aura = null; },
      tick: function (inst, g, dt) {
        if (!inst.state.aura || inst.state.aura.dead) {
          inst.state.aura = Aura(g, inst);
          g.addEffect(inst.state.aura);
        }
      }
      /* no fire(): it is continuous, not periodic */
    },

    /* Santa Water family: drops zones at random positions near the player.
     * Row options decide what the zone does - damage, slow, accuracy debuff,
     * or blinding - so paint and smoke are the same code. */
    scatter_zone: {
      fire: function (inst, g) {
        var s = inst.stats;
        var n = Math.max(1, Math.round(s.amount || 1));
        var p = g.player;
        for (var i = 0; i < n; i++) {
          (function (idx) {
            g.schedule(idx * 0.09, function () {
              var pl = g.player;
              var a = Math.random() * U.TAU;
              var r = U.rand(s.minDist || 30, s.scatterRange);
              // bias toward wherever the pressure is, if there is any
              var near = g.nearestEnemy(pl.x, pl.y, s.scatterRange * 1.6);
              if (near && U.chance(0.55)) {
                a = Math.atan2(near.y - pl.y, near.x - pl.x) + U.rand(-0.7, 0.7);
                r = U.clamp(U.dist(pl.x, pl.y, near.x, near.y), s.minDist || 30, s.scatterRange);
              }
              var zx = U.clamp(pl.x + Math.cos(a) * r, 12, g.world.w - 12);
              var zy = U.clamp(pl.y + Math.sin(a) * r, 12, g.world.h - 12);
              g.addEffect(Zone(g, inst, {
                x: zx, y: zy,
                radius: s.zoneRadius,
                damage: s.tickDamage || 0,
                tick: s.tickRate || 0.3,
                ttl: s.duration,
                style: s.style || 'paint',
                slow: s.slow || 0,
                accuracy: s.accuracy || 0,
                blind: s.blind || 0,
                color: s.color
              }));
              g.sfx(s.sfx || 'splat');
            });
          })(i);
        }
      }
    },

    /* Firewall (evolved Molotov): instead of one pool, a LINE of fire laid
     * perpendicular to the threat, across their line of advance. */
    fire_line: {
      fire: function (inst, g) {
        var s = inst.stats;
        var walls = Math.max(1, Math.round(s.amount || 1));
        var p = g.player;
        for (var w = 0; w < walls; w++) {
          (function (wi) {
            g.schedule(wi * 0.14, function () {
              var pl = g.player;
              // aim: across the densest direction of approach
              var tgt = g.nearestEnemy(pl.x, pl.y, s.seekRange);
              var toward = tgt ? Math.atan2(tgt.y - pl.y, tgt.x - pl.x)
                               : pl.face + wi * (Math.PI / walls);
              toward += (wi - (walls - 1) / 2) * 0.9;
              var dist = U.clamp(s.throwRange, 60, s.throwRange);
              // the wall itself runs perpendicular to that heading
              var perp = toward + Math.PI / 2;
              var cxp = pl.x + Math.cos(toward) * dist;
              var cyp = pl.y + Math.sin(toward) * dist;
              var segs = Math.max(2, Math.round(s.segments));
              var len = s.lineLength * (s.area || 1);
              var flight = 0.30;
              for (var i = 0; i < segs; i++) {
                var t = segs > 1 ? (i / (segs - 1)) - 0.5 : 0;
                var sx = cxp + Math.cos(perp) * t * len;
                var sy = cyp + Math.sin(perp) * t * len;
                (function (zx, zy, idx) {
                  g.schedule(idx * 0.035, function () {
                    g.addEffect(Zone(g, inst, {
                      x: U.clamp(zx, 12, g.world.w - 12),
                      y: U.clamp(zy, 12, g.world.h - 12),
                      radius: s.segmentRadius,
                      damage: s.tickDamage,
                      tick: s.tickRate,
                      ttl: s.duration,
                      style: 'fire'
                    }));
                    g.burst(zx, zy, 5, '#ff9c3a', 90);
                  });
                })(sx, sy, i);
              }
              g.sfx('shatter');
            });
          })(w);
        }
      }
    },

    /* Lightning Ring family: picks random enemies anywhere on screen and drops
     * a flare on each after a short telegraph. Hits things the player never
     * had to approach, which is what makes it valuable to a kiting build. */
    strike: {
      fire: function (inst, g) {
        var s = inst.stats;
        var n = Math.max(1, Math.round(s.amount || 1));
        // candidates: anything currently visible, so it reads as "on screen"
        var pool = [];
        var halfW = g.view.w / 2 + 40, halfH = g.view.h / 2 + 40;
        for (var i = 0; i < g.enemies.length; i++) {
          var e = g.enemies[i];
          if (e.dead) continue;
          if (Math.abs(e.x - g.camera.x) > halfW || Math.abs(e.y - g.camera.y) > halfH) continue;
          pool.push(e);
        }
        if (!pool.length) return;
        U.shuffle(pool);
        for (var k = 0; k < n; k++) {
          var target = pool[k % pool.length];
          g.addEffect(FlareStrike(g, inst, target));
        }
        g.sfx('flare');
      }
    },

    /* Familiar family: summons allies that fight independently. The weapon
     * keeps its own roster so `maxAllies` is enforced per weapon, and the
     * evolution only has to flip `permanentAllies`. */
    summon: {
      init: function (inst, g) { inst.state.allies = []; },
      tick: function (inst, g, dt) {
        // prune dead references so countAllies and the cap stay honest
        var live = [];
        for (var i = 0; i < (inst.state.allies || []).length; i++) {
          var a = inst.state.allies[i];
          if (!a.dead) live.push(a);
        }
        inst.state.allies = live;
        // the evolution can flip this mid-run; apply it to those already out
        if (inst.stats.permanentAllies) {
          for (i = 0; i < live.length; i++) live[i].permanent = true;
        }
      },
      fire: function (inst, g) {
        var s = inst.stats;
        var cap = Math.max(1, Math.round(s.maxAllies || 1));
        var have = (inst.state.allies || []).length;
        if (have >= cap) return;
        var want = Math.min(Math.max(1, Math.round(s.amount || 1)), cap - have);
        var p = g.player;
        for (var i = 0; i < want; i++) {
          var a = (i / want) * U.TAU + Math.random();
          var r = U.rand(28, 48);
          var ally = g.spawnAlly(s.allyId, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, {
            lifetime: s.lifetime,
            permanent: !!s.permanentAllies,
            sourceWeapon: inst
          });
          if (ally) inst.state.allies.push(ally);
        }
        g.sfx('summon');
      }
    },

    /* Support aura: no damage at all. It speeds up the player's weapons and
     * every ally standing inside it, and buffs ally damage. Cooperates with
     * the summon family by design - the two are a build path. */
    buff_aura: {
      init: function (inst, g) { inst.state.aura = null; },
      tick: function (inst, g, dt) {
        if (!inst.state.aura || inst.state.aura.dead) {
          inst.state.aura = SupportAura(g, inst);
          g.addEffect(inst.state.aura);
        }
      }
    },

    /* Passive proc: throws leaflets at weak enemies; each has a chance to turn
     * one into an ally. The mirror image of the Nipster, deliberately. */
    convert_proc: {
      fire: function (inst, g) {
        var s = inst.stats;
        var n = Math.max(1, Math.round(s.amount || 1));
        var p = g.player;
        // only weak enemies can be turned - a cap on CURRENT hp, so softening
        // something up first makes it convertible
        var pool = [];
        for (var i = 0; i < g.enemies.length; i++) {
          var e = g.enemies[i];
          if (e.dead || e.def.boss) continue;
          if (e.hp > s.maxHpToConvert) continue;
          if (U.dist2(p.x, p.y, e.x, e.y) > s.range * s.range) continue;
          pool.push(e);
        }
        if (!pool.length) return;
        U.shuffle(pool);
        for (var k = 0; k < n && k < pool.length; k++) {
          g.addEffect(LeafletThrow(g, inst, pool[k]));
        }
        g.sfx('throwit');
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
    Orbiter: Orbiter,
    Aura: Aura,
    PROJ_ART: PROJ_ART,
    ZONE_ART: ZONE_ART,
    ORBIT_ART: ORBIT_ART
  };
})(window);
