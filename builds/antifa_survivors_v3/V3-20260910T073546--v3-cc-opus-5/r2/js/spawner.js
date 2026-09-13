/* spawner.js -- wave-table driven spawning.
 *
 * The active row is the last entry in CONFIG.waves whose `t` <= elapsed.
 * Density rises purely as data: shorter interval, bigger batch, richer pool.
 */
(function (root) {
  'use strict';

  var U = root.U, CONFIG = root.CONFIG, Entities = root.Entities;

  var Spawner = {
    timer: 0,
    waveIndex: 0,

    reset: function () {
      this.timer = 0.35;
      this.waveIndex = 0;
    },

    activeWave: function (elapsed) {
      var w = CONFIG.waves[0], idx = 0;
      for (var i = 0; i < CONFIG.waves.length; i++) {
        if (CONFIG.waves[i].t <= elapsed) { w = CONFIG.waves[i]; idx = i; }
        else break;
      }
      this.waveIndex = idx;
      return w;
    },

    /* returns the chosen pool ROW, so callers can read `burst` too */
    pick: function (pool, rng) {
      var total = 0, i;
      for (i = 0; i < pool.length; i++) total += pool[i].w;
      var r = rng() * total;
      for (i = 0; i < pool.length; i++) {
        r -= pool[i].w;
        if (r <= 0) return pool[i];
      }
      return pool[pool.length - 1];
    },

    update: function (g, dt) {
      var wave = this.activeWave(g.elapsed);
      this.timer -= dt;
      if (this.timer > 0) return;
      this.timer += wave.interval;
      if (this.timer < 0) this.timer = wave.interval;

      var cap = CONFIG.difficulty.enemyCap;
      var room = cap - g.enemies.length;
      if (room <= 0) return;
      var n = Math.min(wave.batch, room);

      /* arrive as a loose group from one direction, so the crowd has shape --
         often from ahead, so running away is not a free escape */
      var bias = CONFIG.spawnBias;
      var baseAng;
      var pv = U.len(g.player.vx, g.player.vy);
      if (pv > bias.minSpeed && g.rng() < bias.forwardChance) {
        baseAng = Math.atan2(g.player.vy, g.player.vx) + (g.rng() - 0.5) * bias.forwardArc;
      } else {
        baseAng = g.rng() * U.TAU;
      }
      var spread = 0.55 + g.rng() * 0.9;
      for (var i = 0; i < n; i++) {
        var a = baseAng + (g.rng() - 0.5) * spread;
        var pos = this.edgePoint(g, a, 0.02 + g.rng() * 0.10);
        var row = this.pick(wave.pool, g.rng);
        /* `burst` rows drop a tight cluster around the chosen point */
        var count = Math.min(row.burst || 1, cap - g.enemies.length);
        for (var k = 0; k < count; k++) {
          var jx = count > 1 ? (g.rng() - 0.5) * 46 : 0;
          var jy = count > 1 ? (g.rng() - 0.5) * 46 : 0;
          var e = Entities.makeEnemy(row.id, pos.x + jx, pos.y + jy, g.elapsed);
          if (e) { g.enemies.push(e); g.enemiesSpawned++; }
        }
      }
    },

    /* a point on the view rectangle, pushed `extra` beyond the margin */
    edgePoint: function (g, ang, extra) {
      var cx = Math.cos(ang), cy = Math.sin(ang);
      var hw = g.viewHalfW + g.spawnMargin, hh = g.viewHalfH + g.spawnMargin;
      var tx = Math.abs(cx) > 1e-4 ? hw / Math.abs(cx) : 1e9;
      var ty = Math.abs(cy) > 1e-4 ? hh / Math.abs(cy) : 1e9;
      var t = Math.min(tx, ty) * (1 + (extra || 0));
      return { x: g.player.x + cx * t, y: g.player.y + cy * t };
    }
  };

  root.Spawner = Spawner;
})(window);
