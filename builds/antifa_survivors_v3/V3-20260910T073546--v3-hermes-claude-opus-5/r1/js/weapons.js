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
    }
  };

  global.WEAPONS = {
    FAMILIES: FAMILIES,
    make: makeWeapon,
    refresh: refresh,
    update: updateWeapon,
    computeStats: computeStats,
    SwingEffect: SwingEffect
  };
})(window);
