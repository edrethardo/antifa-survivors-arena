/* spawner.js -- wave-table driven spawning.
 *
 * The active row is the last entry in the current district's `waves` table
 * whose `t` <= the time spent in that district.
 * Density rises purely as data: shorter interval, bigger batch, richer pool.
 */
(function (root) {
  'use strict';

  var U = root.U, CONFIG = root.CONFIG, Entities = root.Entities;

  var _counts = {};

  var Spawner = {
    timer: 0,
    waveIndex: 0,

    reset: function () {
      this.timer = 0.35;
      this.bTimer = 0.2;
      this.eliteTimer = CONFIG.elites.after;
      this.waveIndex = 0;
    },

    /* Elites are not a separate enemy list: every so often the spawner marks
       the next arrival as one, whatever it happens to be. `wantsElite` says
       whether this batch is carrying one. The clock it reads is ticked in
       update() every frame -- this runs only on spawn ticks. */
    wantsElite: function (g) {
      var c = CONFIG.elites;
      if (this.eliteTimer > 0 || g.elapsed < c.after) return false;
      this.eliteTimer = c.every;
      var live = 0;
      for (var i = 0; i < g.enemies.length; i++) if (!g.enemies[i].dead && g.enemies[i].elite) live++;
      if (live >= c.maxLive) return false;
      return g.rng() < c.chance;
    },

    /* Ambient crowd. Nobody fights these; they are the reason the nipster
       works at all, so they are kept topped up whether or not you engage. */
    updateBystanders: function (g, dt) {
      var cfg = CONFIG.bystanders;
      this.bTimer -= dt;
      if (this.bTimer > 0) return;
      this.bTimer += cfg.interval;
      var live = 0;
      for (var i = 0; i < g.bystanders.length; i++) if (!g.bystanders[i].dead) live++;
      if (live >= cfg.cap) return;
      var pos = this.edgePoint(g, g.rng() * U.TAU, 0.01 + g.rng() * 0.06);
      g.bystanders.push(Entities.makeBystander(pos.x, pos.y, g.rng));
    },

    /* The table is the DISTRICT's table, and the clock is the district's
       clock: arriving in a new district starts its waves from the top, at its
       own density, with its own pool. */
    activeWave: function (g) {
      var st = g.stage();
      var rows = (st && st.waves) || [];
      if (!rows.length) return null;
      var w = rows[0], idx = 0;
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].t <= g.stageT) { w = rows[i]; idx = i; }
        else break;
      }
      this.waveIndex = idx;
      return w;
    },

    /* returns the chosen pool ROW, so callers can read `burst` too.
       A row may declare `max`: how many of that enemy may be alive at once.
       Standoff types (the propagandist) would otherwise pile up out of reach,
       and it is how elites stay rare without a special case anywhere. */
    pick: function (pool, rng, counts) {
      for (var attempt = 0; attempt < 5; attempt++) {
        var total = 0, i;
        for (i = 0; i < pool.length; i++) {
          var p = pool[i];
          if (p.max != null && counts && (counts[p.id] || 0) >= p.max) continue;
          total += p.w;
        }
        if (total <= 0) return null;
        var r = rng() * total, chosen = null;
        for (i = 0; i < pool.length; i++) {
          var q = pool[i];
          if (q.max != null && counts && (counts[q.id] || 0) >= q.max) continue;
          r -= q.w;
          if (r <= 0) { chosen = q; break; }
        }
        if (chosen) return chosen;
      }
      return null;
    },

    /* how many of each enemy id are alive right now */
    liveCounts: function (g, out) {
      for (var k in out) delete out[k];
      for (var i = 0; i < g.enemies.length; i++) {
        var e = g.enemies[i];
        if (e.dead) continue;
        out[e.id] = (out[e.id] || 0) + 1;
      }
      return out;
    },

    update: function (g, dt) {
      var wave = this.activeWave(g);
      this.eliteTimer -= dt;
      this.timer -= dt;
      if (this.timer > 0 || !wave) return;
      /* the street thins out while a boss is up: the fight should be the
         fight, not the fight plus a full wave on top of it */
      var interval = wave.interval * (g.bossAlive ? CONFIG.difficulty.bossIntervalMul : 1);
      this.timer += interval;
      if (this.timer < 0) this.timer = interval;

      var cap = CONFIG.difficulty.enemyCap;
      var room = cap - g.enemies.length;
      if (room <= 0) return;          // ask for an elite only when one can land
      var elite = this.wantsElite(g);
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
      var counts = this.liveCounts(g, _counts);
      for (var i = 0; i < n; i++) {
        var a = baseAng + (g.rng() - 0.5) * spread;
        var pos = this.edgePoint(g, a, 0.02 + g.rng() * 0.10);
        var row = this.pick(wave.pool, g.rng, counts);
        if (!row) break;                       // everything left is at its cap
        /* `burst` rows drop a tight cluster around the chosen point */
        var count = Math.min(row.burst || 1, cap - g.enemies.length);
        if (row.max != null) count = Math.min(count, row.max - (counts[row.id] || 0));
        /* `spawnWith` rows arrive among a crowd instead of at the edge: the
           nipster is only hidden if it is standing where people are. */
        var def = CONFIG.enemyById[row.id];
        var at = pos;
        if (def && def.spawnWith === 'bystander') {
          var host = g.bystanders.length
            ? g.bystanders[Math.floor(g.rng() * g.bystanders.length)] : null;
          if (host && !host.dead) at = { x: host.x + (g.rng() - 0.5) * 40, y: host.y + (g.rng() - 0.5) * 40 };
          else continue;    // no crowd to melt into: wait for one
        }
        for (var k = 0; k < count; k++) {
          var jx = count > 1 ? (g.rng() - 0.5) * 46 : 0;
          var jy = count > 1 ? (g.rng() - 0.5) * 46 : 0;
          var e = Entities.makeEnemy(row.id, at.x + jx, at.y + jy, g);
          if (!e) continue;
          /* one per batch at most, and never the one that is still in disguise */
          if (elite && !e.hidden && !e.def.boss && !e.def.part) { Entities.makeElite(g, e); elite = false; }
          g.enemies.push(e); g.enemiesSpawned++; counts[row.id] = (counts[row.id] || 0) + 1;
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
