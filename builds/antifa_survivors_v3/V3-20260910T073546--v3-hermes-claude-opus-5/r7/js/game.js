/* Antifa Survivors - the game core.
 *
 * Fixed timestep 60Hz simulation. Generic systems driven by CONFIG data:
 * entities are built from enemy rows, behaviour dispatched through ENEMY_AI,
 * weapons through WEAPONS.FAMILIES, level-ups through the upgrade generator.
 */
(function (global) {
  'use strict';

  var STEP = 1 / 60;
  var uidCounter = 1;

  /* ------------------------------------------------------------ enemy AI
   * Each entry is a per-frame behaviour. Adding an archetype = adding a row
   * in CONFIG plus (only if it needs new behaviour) a key here.
   */
  var ENEMY_AI = {
    chase: function (e, g, dt) {
      var p = g.player;
      var dx = p.x - e.x, dy = p.y - e.y;
      var d = Math.hypot(dx, dy) || 1;
      e.tx = dx / d; e.ty = dy / d;
      var sp = e.speed * e.speedMul * e.slowMul;
      // brawler lunge: brief speed burst when close
      if (d < 150) {
        e.lunge -= dt;
        if (e.lunge <= 0) { e.lunge = U.rand(1.6, 3.2); e.lungeT = 0.45; }
      }
      if (e.lungeT > 0) { e.lungeT -= dt; sp *= 1.55; }
      e.vx += (e.tx * sp - e.vx) * Math.min(1, dt * 9);
      e.vy += (e.ty * sp - e.vy) * Math.min(1, dt * 9);
    },

    /* Torchbearer: slow, relentless, and holds a rank. Each one is assigned a
     * slot offset within its spawn formation and steers toward the player
     * position offset by that slot, so a group advances as a line rather than
     * converging into a single point. */
    formation: function (e, g, dt) {
      var p = g.player;
      var ax = p.x + (e.slotX || 0);
      var ay = p.y + (e.slotY || 0);
      var dx = ax - e.x, dy = ay - e.y;
      var d = Math.hypot(dx, dy) || 1;
      // once near its slot, close the last distance on the player directly
      if (d < 26) { dx = p.x - e.x; dy = p.y - e.y; d = Math.hypot(dx, dy) || 1; }
      e.tx = dx / d; e.ty = dy / d;
      var sp = e.speed * e.speedMul * e.slowMul;
      // marching cadence: they surge on the beat and settle between
      e.march = (e.march || 0) + dt;
      sp *= 0.82 + 0.34 * Math.max(0, Math.sin(e.march * 3.1 + e.phase));
      e.vx += (e.tx * sp - e.vx) * Math.min(1, dt * 5);
      e.vy += (e.ty * sp - e.vy) * Math.min(1, dt * 5);
    },

    /* Troll: tiny and erratic. Darts in a wobbling line, overshoots, corrects.
     * Individually trivial, dangerous only as a swarm. */
    swarm: function (e, g, dt) {
      var p = g.player;
      var dx = p.x - e.x, dy = p.y - e.y;
      var d = Math.hypot(dx, dy) || 1;
      var base = Math.atan2(dy, dx);
      e.wob = (e.wob || 0) + dt * (5.5 + (e.phase % 2));
      var a = base + Math.sin(e.wob) * 0.62;
      var sp = e.speed * e.speedMul * e.slowMul;
      // dart-and-pause cadence
      e.dart = (e.dart === undefined ? U.rand(0, 1.2) : e.dart) - dt;
      if (e.dart <= 0) { e.dart = U.rand(0.7, 1.5); e.dartT = 0.35; }
      if (e.dartT > 0) { e.dartT -= dt; sp *= 1.7; }
      else sp *= 0.72;
      e.tx = Math.cos(a); e.ty = Math.sin(a);
      e.vx += (e.tx * sp - e.vx) * Math.min(1, dt * 12);
      e.vy += (e.ty * sp - e.vy) * Math.min(1, dt * 12);
    },

    /* Suit: keeps its distance, has no attack of its own, and buffs every
     * hostile inside its radius. The buff is applied as a per-frame flag the
     * damage and movement code already reads, so no archetype special-cases it.
     */
    buffer: function (e, g, dt) {
      var p = g.player;
      var dx = p.x - e.x, dy = p.y - e.y;
      var d = Math.hypot(dx, dy) || 1;
      var s = e.def;
      // hold a standoff band: approach if far, back off if the player closes
      var want = s.standoff || 210;
      var drive = (d - want) / want;              // + = too far, - = too close
      var sp = e.speed * e.speedMul * e.slowMul;
      e.tx = (dx / d) * U.clamp(drive, -1, 1);
      e.ty = (dy / d) * U.clamp(drive, -1, 1);
      // drift laterally so it does not sit on a straight line from the player
      var perp = Math.atan2(dy, dx) + Math.PI / 2;
      e.orbitDir = e.orbitDir || (U.chance(0.5) ? 1 : -1);
      e.tx += Math.cos(perp) * 0.45 * e.orbitDir;
      e.ty += Math.sin(perp) * 0.45 * e.orbitDir;
      var nrm = U.norm(e.tx, e.ty);
      e.vx += (nrm.x * sp - e.vx) * Math.min(1, dt * 6);
      e.vy += (nrm.y * sp - e.vy) * Math.min(1, dt * 6);

      // project the buff onto everything nearby, every frame
      e.buffPulse = (e.buffPulse || 0) + dt;
      var R = s.buffRadius || 150;
      var R2 = R * R;
      var list = g.enemies;
      var n = 0;
      for (var i = 0; i < list.length; i++) {
        var o = list[i];
        if (o === e || o.dead) continue;
        if (U.dist2(e.x, e.y, o.x, o.y) > R2) continue;
        o.buffT = 0.2;                                  // refreshed continuously
        o.buffDamage = Math.max(o.buffDamage || 1, s.buffDamage || 1.35);
        o.buffSpeed = Math.max(o.buffSpeed || 1, s.buffSpeed || 1.22);
        o.buffArmour = Math.max(o.buffArmour || 0, s.buffArmour || 0.25);
        n++;
      }
      e.buffed = n;
    },

    /* Propagandist: ranged. Keeps a firing distance and lobs projectiles that
     * apply a debuff on hit rather than heavy damage. Respects the accuracy
     * penalty and blindness that player zones inflict. */
    ranged: function (e, g, dt) {
      var p = g.player;
      var dx = p.x - e.x, dy = p.y - e.y;
      var d = Math.hypot(dx, dy) || 1;
      var s = e.def;
      var want = s.standoff || 230;
      var drive = (d - want) / (want * 0.5);
      var sp = e.speed * e.speedMul * e.slowMul;
      var nrm = U.norm((dx / d) * U.clamp(drive, -1, 1), (dy / d) * U.clamp(drive, -1, 1));
      e.tx = nrm.x; e.ty = nrm.y;
      e.vx += (e.tx * sp - e.vx) * Math.min(1, dt * 6);
      e.vy += (e.ty * sp - e.vy) * Math.min(1, dt * 6);

      e.fireCd = (e.fireCd === undefined ? U.rand(0.5, s.fireRate) : e.fireCd) - dt;
      if (e.blindT > 0) return;                    // in smoke: cannot acquire
      if (e.fireCd > 0) return;
      if (d > (s.fireRange || 340)) return;
      e.fireCd = s.fireRate;
      e.telegraph = 0.32;
      g.schedule(0.32, function () {
        if (e.dead || e.blindT > 0) return;
        var pl = g.player;
        var a = Math.atan2(pl.y - e.y, pl.x - e.x);
        // accuracy penalty from paint widens the spread
        var spread = (s.spread || 0.06) + (e.accuracyT > 0 ? (e.accuracyPenalty || 0) : 0);
        a += U.rand(-spread, spread);
        g.spawnEnemyProjectile(e, a, s);
        g.sfx('enemyshot');
      });
    },

    /* A boss subsystem. It is an ordinary enemy so every weapon can hit it,
     * but it does not act - it rides its owner's podium. */
    boss_part: function (e, g, dt) {
      var o = e.owner;
      if (!o || o.dead) { e.dead = true; return; }
      e.x = o.x + e.ox;
      e.y = o.y + e.oy;
      e.vx = 0; e.vy = 0;
    },

    /* Der Redner: a demagogue at a podium. He barely moves. He SPEAKS, and the
     * speech is what produces the wave - so the fight is not about his health
     * bar, it is about the two speaker stacks either side of him. Kill the
     * amplification and the spawning stops dead.
     *
     * Every part of that is read from `livingParts`, so the moment a speaker
     * goes down the next tick already behaves differently. */
    podium_speaker: function (e, g, dt) {
      var d = e.def;
      var p = g.player;
      var amps = g.livingParts(e, 'amp');

      // he faces the player: he is addressing them, not fighting them
      e.facing = Math.atan2(p.y - e.y, p.x - e.x);

      if (e.enraged) {
        // nothing left to speak through: he comes down off the podium
        var n = U.norm(p.x - e.x, p.y - e.y);
        e.vx = n.x * e.speed * e.speedMul * e.slowMul * e.buffSpeed;
        e.vy = n.y * e.speed * e.speedMul * e.slowMul * e.buffSpeed;
        return;
      }

      // slow drift to keep himself in frame
      e.moveTimer -= dt;
      if (e.moveTimer <= 0) {
        e.moveTimer = d.repositionInterval || 7.5;
        var a = Math.atan2(p.y - e.y, p.x - e.x);
        e.tx = p.x - Math.cos(a) * 240;
        e.ty = p.y - Math.sin(a) * 240;
      }
      var dx = (e.tx || e.x) - e.x, dy = (e.ty || e.y) - e.y;
      var dist = Math.hypot(dx, dy) || 1;
      var sp = e.speed * e.speedMul * e.slowMul * e.buffSpeed;
      if (dist > 24) { e.vx = (dx / dist) * sp; e.vy = (dy / dist) * sp; }
      else { e.vx *= 0.9; e.vy *= 0.9; }

      // the speech itself
      if (e.acting > 0) {
        e.acting -= dt;
        if (e.acting <= 0) e.acting = 0;
        return;
      }
      e.actTimer -= dt;
      if (e.actTimer > 0) return;

      /* No working amplification means no speech, and therefore no wave. This
       * single check is the entire 'destroy the amplification' mechanic. */
      if (amps <= 0) { e.actTimer = 1.5; return; }

      e.actTimer = (d.speakInterval || 4.2);
      e.acting = (d.speakDuration || 2.0);
      g.sfx('speech');

      // spawns scale with how much amplification is still standing
      var total = (d.parts || []).length || 1;
      var frac = amps / total;
      var n2 = Math.max(1, Math.round((d.spawnPerSpeech || 5) * frac));
      /* Hard cap on the crowd he can hold on the field. Without it a slow kill
       * on the speakers compounds - measured 34 adds alive and climbing, which
       * is not a difficulty curve, it is a wall. The speech still spawns; it
       * just cannot outrun the player's clear rate indefinitely. */
      var crowdCap = d.maxAdds || 26;
      var living = 0;
      for (var ci = 0; ci < g.enemies.length; ci++) {
        var ce = g.enemies[ci];
        if (!ce.dead && !ce.bossPart && ce !== e) living++;
      }
      n2 = Math.max(0, Math.min(n2, crowdCap - living));
      for (var i = 0; i < n2; i++) {
        (function (idx) {
          g.schedule(0.25 + idx * 0.16, function () {
            if (e.dead) return;
            var pick = U.weightedPick(d.spawnTypes || [{ id: 'goon', weight: 1 }]);
            var ang = Math.random() * U.TAU;
            var r = 90 + Math.random() * 60;
            var sx = U.clamp(e.x + Math.cos(ang) * r, 40, g.world.w - 40);
            var sy = U.clamp(e.y + Math.sin(ang) * r, 40, g.world.h - 40);
            var sp2 = g.spawnEnemy(pick.id, sx, sy);
            if (sp2) {
              g.burst(sx, sy, 6, '#4a7fc4', 110);
              g.stats.bossSpawned++;
            }
          });
        })(i);
      }
    },

    /* Die Funktionärin: she coordinates rather than shouts. She spawns nothing
     * at all. She takes the wave that is already on the field and makes it
     * genuinely worse - buffs it, then orders it to flank - so the counterplay
     * is her relays, not out-damaging a spawner.
     *
     * Deliberately a different pattern, not the same one with new numbers. */
    podium_coordinator: function (e, g, dt) {
      var d = e.def;
      var p = g.player;
      var relays = g.livingParts(e, 'relay');
      e.facing = Math.atan2(p.y - e.y, p.x - e.x);

      if (e.enraged) {
        var n = U.norm(p.x - e.x, p.y - e.y);
        e.vx = n.x * e.speed * e.speedMul * e.slowMul * e.buffSpeed;
        e.vy = n.y * e.speed * e.speedMul * e.slowMul * e.buffSpeed;
        return;
      }

      /* She keeps her distance and stays behind her own wave - a coordinator
       * standing in the front rank is a coordinator who has misunderstood. */
      e.moveTimer -= dt;
      if (e.moveTimer <= 0) {
        e.moveTimer = 3.0;
        var a = Math.atan2(e.y - p.y, e.x - p.x) + U.rand(-0.7, 0.7);
        e.tx = U.clamp(p.x + Math.cos(a) * 300, 50, g.world.w - 50);
        e.ty = U.clamp(p.y + Math.sin(a) * 300, 50, g.world.h - 50);
      }
      var dx = (e.tx || e.x) - e.x, dy = (e.ty || e.y) - e.y;
      var dist = Math.hypot(dx, dy) || 1;
      var sp = e.speed * e.speedMul * e.slowMul * e.buffSpeed;
      if (dist > 20) { e.vx = (dx / dist) * sp; e.vy = (dy / dist) * sp; }
      else { e.vx *= 0.9; e.vy *= 0.9; }

      if (e.acting > 0) { e.acting -= dt; return; }
      e.actTimer -= dt;
      if (e.actTimer > 0) return;

      // no relays, no coordination: she has nothing to give orders through
      if (relays <= 0) { e.actTimer = 1.5; return; }

      var total = (d.parts || []).length || 1;
      var frac = relays / total;

      e.actTimer = d.coordInterval || 5.0;
      e.acting = d.coordDuration || 1.6;

      // alternate: buff the wave, then reposition it
      e.coordMode = e.coordMode === 'rally' ? 'buff' : 'rally';

      var R = (e.coordMode === 'buff' ? (d.buffRadius || 460) : (d.rallyRadius || 520)) * frac;
      var touched = 0;
      for (var i = 0; i < g.enemies.length; i++) {
        var o = g.enemies[i];
        if (o === e || o.dead || o.boss) continue;
        if (U.dist2(o.x, o.y, e.x, e.y) > R * R) continue;
        touched++;
        if (e.coordMode === 'buff') {
          /* Same generic buff fields the Suit writes, so every archetype and
           * every later addition responds to it without new code. */
          o.buffT = Math.max(o.buffT, (d.buffDuration || 6) * frac);
          o.buffDamage = Math.max(o.buffDamage, 1 + ((d.buffDamage || 1.5) - 1) * frac);
          o.buffSpeed = Math.max(o.buffSpeed, 1 + ((d.buffSpeed || 1.45) - 1) * frac);
          o.buffArmour = Math.max(o.buffArmour, (d.buffArmour || 5) * frac);
        } else {
          /* Rally: she throws the wave onto the player's flanks rather than
           * letting it trail behind. A shove plus a fresh order. */
          var ang = Math.atan2(p.y - o.y, p.x - o.x) + (i % 2 ? 1 : -1) * 0.9;
          var push = 210 * frac;
          o.vx += Math.cos(ang) * push;
          o.vy += Math.sin(ang) * push;
          o.rallyT = 2.2;
          o.rallyX = p.x + Math.cos(ang + Math.PI) * 70;
          o.rallyY = p.y + Math.sin(ang + Math.PI) * 70;
        }
      }
      g.sfx(e.coordMode === 'buff' ? 'coord' : 'rally');
      g.floater(e.x, e.y - 46,
        e.coordMode === 'buff' ? 'ORDERS' : 'FLANK',
        '#9fd0ff', 12);
      if (e.coordMode === 'buff' && touched) g.burst(e.x, e.y, 14, '#9fd0ff', 180);
    },

    /* Kettle: a police-style blockade. It does not chase; it takes up station
     * near the player and physically obstructs. Movement constraint is the
     * mechanic, so it is heavy, slow and effectively immovable. */
    blockade: function (e, g, dt) {
      var p = g.player;
      // pick and hold a station point offset from the player
      if (e.stationT === undefined || e.stationT <= 0) {
        e.stationT = U.rand(2.5, 4.5);
        var a = Math.atan2(p.y - e.y, p.x - e.x) + U.rand(-0.9, 0.9);
        var r = U.rand(70, 150);
        e.stationX = p.x - Math.cos(a) * r;
        e.stationY = p.y - Math.sin(a) * r;
      }
      e.stationT -= dt;
      var dx = e.stationX - e.x, dy = e.stationY - e.y;
      var d = Math.hypot(dx, dy) || 1;
      var sp = e.speed * e.speedMul * e.slowMul;
      if (d < 12) sp = 0;
      e.tx = dx / d; e.ty = dy / d;
      e.vx += (e.tx * sp - e.vx) * Math.min(1, dt * 4);
      e.vy += (e.ty * sp - e.vy) * Math.min(1, dt * 4);
      e.shieldAngle = Math.atan2(p.y - e.y, p.x - e.x);
    },

    /* Nipster, revealed. It has dropped the disguise, so it is simply fast and
     * aggressive - the hiding is handled entirely on the neutral side, in
     * updateBystanders. What is special here is that it keeps recruiting: any
     * bystander it stands near long enough becomes a hostile. */
    nipster: function (e, g, dt) {
      var p = g.player;
      var s = e.def;

      /* Recruit. It prefers working the crowd over chasing the player, which
       * is what makes ignoring one expensive. */
      var mark = null, md = Infinity;
      for (var i = 0; i < g.bystanders.length; i++) {
        var b = g.bystanders[i];
        if (b.hiddenNipster) continue;          // does not recruit its own
        var d2b = U.dist2(e.x, e.y, b.x, b.y);
        if (d2b < md) { md = d2b; mark = b; }
      }
      var R = s.convertRadius;
      /* It will cross the arena to reach a mark: recruiting is its job, and a
       * short leash would make it behave like an ordinary chaser. */
      var seek = s.convertSeek || R * 6;
      if (mark && md < seek * seek) {
        e.mark = mark;
        if (md <= R * R) {
          // in position: work on them
          e.convertT = (e.convertT || 0) + dt;
          e.vx *= Math.pow(0.05, dt);
          e.vy *= Math.pow(0.05, dt);
          if (e.convertT >= s.convertTime) {
            e.convertT = 0;
            g.convertBystanderToEnemy(mark, s.convertsInto || 'goon', e);
          }
          return;
        }
        // move to the mark
        e.convertT = 0;
        var dm = U.norm(mark.x - e.x, mark.y - e.y);
        var msp = e.speed * e.speedMul * e.slowMul * 0.9;
        e.vx += (dm.x * msp - e.vx) * Math.min(1, dt * 8);
        e.vy += (dm.y * msp - e.vy) * Math.min(1, dt * 8);
        return;
      }

      e.mark = null;
      e.convertT = 0;
      // nothing to recruit: run the player down
      var dx = p.x - e.x, dy = p.y - e.y;
      var d = Math.hypot(dx, dy) || 1;
      e.tx = dx / d; e.ty = dy / d;
      var sp = e.speed * e.speedMul * e.slowMul;
      e.vx += (e.tx * sp - e.vx) * Math.min(1, dt * 11);
      e.vy += (e.ty * sp - e.vy) * Math.min(1, dt * 11);
    }
  };

  /* ------------------------------------------------------------- ally AI
   * Allies pick their own targets, hold a leash to the player, and expire.
   * One behaviour serves every ally row; rows differ only in numbers.
   */
  function updateAlly(a, g, dt) {
    var p = g.player;
    var d = a.def;

    // lifetime, unless the evolution has made them permanent
    if (!a.permanent) {
      a.life -= dt;
      if (a.life <= 0) { a.dead = true; return; }
    }
    if (a.hp <= 0) { a.dead = true; return; }

    if (a.flash > 0) a.flash -= dt;
    if (a.attackCd > 0) a.attackCd -= dt;

    var leashD = U.dist(a.x, a.y, p.x, p.y);
    var target = a.target;
    if (!target || target.dead || U.dist2(a.x, a.y, target.x, target.y) > d.seekRange * d.seekRange) {
      target = g.nearestEnemy(a.x, a.y, d.seekRange);
    }
    // outside the leash, coming home beats fighting
    if (leashD > d.leash) target = null;
    a.target = target;

    var sp = d.speed * (a.rateMul || 1);
    var tx, ty;
    if (target) {
      var td = U.norm(target.x - a.x, target.y - a.y);
      var reach = d.range + target.radius;
      if (td.len > reach * 0.75) {
        tx = td.x * sp; ty = td.y * sp;
      } else {
        // in range: hold and swing
        tx = td.x * sp * 0.15; ty = td.y * sp * 0.15;
        if (a.attackCd <= 0) {
          a.attackCd = d.attackCd / (a.rateMul || 1);
          a.swing = 0.22;
          a.swingAngle = Math.atan2(td.y, td.x);
          g.allyStrike(a, target);
        }
      }
      a.face = Math.atan2(td.y, td.x);
    } else {
      // follow the player at a loose offset
      var home = U.norm(p.x - a.x, p.y - a.y);
      var want = leashD > 70 ? sp : 0;
      tx = home.x * want; ty = home.y * want;
      if (want) a.face = Math.atan2(home.y, home.x);
    }
    a.vx += (tx - a.vx) * Math.min(1, dt * 8);
    a.vy += (ty - a.vy) * Math.min(1, dt * 8);
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    a.x = U.clamp(a.x, 8, g.world.w - 8);
    a.y = U.clamp(a.y, 8, g.world.h - 8);
    if (a.swing > 0) a.swing -= dt;
    a.bob += dt;
  }

  /* ------------------------------------------------------------------ Game */

  function Game(canvas) {
    this.canvas = canvas;
    this.cfg = CONFIG;
    this.mode = 'title';
    this.ended = false;
    this.world = { w: 2600, h: 2600 };
    this.view = { w: 800, h: 600, dpr: 1 };
    this.camera = { x: 0, y: 0 };

    this.enemies = [];
    this.allies = [];           // fight on their own, hostile to enemies
    this.bystanders = [];       // neutral crowd; some are disguised nipsters
    this.chests = [];           // dropped by elites; the evolution trigger
    this.bankedChests = 0;      // held until a pairing completes
    this.hazards = [];          // hostile projectiles
    this.pickups = [];
    this.effects = [];
    this.floaters = [];
    this.particles = [];
    this.timers = [];

    this.player = null;
    this.weapons = [];
    this.passives = [];
    this.evolutions = [];

    this.elapsed = 0;
    this.kills = 0;
    this.level = 1;
    this.xp = 0;
    this.xpNext = 0;
    this.stage = 1;
    /* Stage / boss machine state. */
    this.stageStart = 0;
    this.stageBanner = 0;
    this.boss = null;
    this.bossPending = false;
    this.bossWarn = 0;
    this.bossBanner = 0;
    this.bossDefeatedThisStage = false;

    this.paused = false;
    this.levelUpQueue = 0;
    this.pendingOptions = null;
    this.pickWait = 0;

    this.autoplay = new Autoplay(CONFIG.autoplay);
    this.autoplayOn = false;

    this.shake = 0;
    this.hitStop = 0;
    this.spawnTimer = 0;
    this.time = 0;             // wall-clock-ish accumulator for animation

    this.byId = { weapons: {}, enemies: {}, passives: {} };
    this.byId.allies = {};
    this.byId.bosses = {};
    this.byId.stages = {};
    var i;
    for (i = 0; i < CONFIG.weapons.length; i++) this.byId.weapons[CONFIG.weapons[i].id] = CONFIG.weapons[i];
    for (i = 0; i < CONFIG.enemies.length; i++) this.byId.enemies[CONFIG.enemies[i].id] = CONFIG.enemies[i];
    for (i = 0; i < CONFIG.passives.length; i++) this.byId.passives[CONFIG.passives[i].id] = CONFIG.passives[i];
    for (i = 0; i < (CONFIG.allies || []).length; i++) this.byId.allies[CONFIG.allies[i].id] = CONFIG.allies[i];
    for (i = 0; i < (CONFIG.bosses || []).length; i++) this.byId.bosses[CONFIG.bosses[i].id] = CONFIG.bosses[i];
    for (i = 0; i < (CONFIG.stages || []).length; i++) this.byId.stages[CONFIG.stages[i].id] = CONFIG.stages[i];

    /* Counters the state contract reports. Kept on the game, not derived, so
     * cumulative totals survive the entities themselves being removed. */
    this.stats = { nipstersRevealed: 0, converted: 0, recruited: 0, elites: 0,
                   chests: 0, bossesSpawned: 0, bossesDefeated: 0, bossSpawned: 0,
                   stagesCleared: 0, damageTaken: 0 };

    this.resetMods();
  }

  /* Global multipliers passives will drive; identity for now. */
  Game.prototype.resetMods = function () {
    this.mods = {
      damage: 1, area: 1, cooldown: 1, amount: 0, duration: 1,
      speed: 1, armour: 0, rate: 1, projectileSpeed: 1, magnet: 1,
      acquireDelay: 0, luck: 0
    };
    this.baseRate = 1;      // persistent floor for mods.rate (passives)
  };

  /* ------------------------------------------------------------- lifecycle */

  Game.prototype.start = function (opts) {
    opts = opts || {};
    this.mode = 'running';
    this.ended = false;
    this.enemies.length = 0;
    this.allies.length = 0;
    this.bystanders.length = 0;
    this.chests.length = 0;
    this.bankedChests = 0;
    this.hazards.length = 0;
    this.pickups.length = 0;
    this.effects.length = 0;
    this.floaters.length = 0;
    this.particles.length = 0;
    this.timers.length = 0;
    this.weapons = [];
    this.passives = [];
    this.evolutions = [];
    this.elapsed = 0;
    this.kills = 0;
    this.level = 1;
    this.xp = 0;
    this.stage = 1;
    this.stageStart = 0;
    this.stageBanner = CONFIG.bossIntro.stageBannerTime;
    this.boss = null;
    this.bossPending = false;
    this.bossWarn = 0;
    this.bossBanner = 0;
    this.bossDefeatedThisStage = false;
    this.paused = false;
    this.levelUpQueue = 0;
    this.pendingOptions = null;
    this.pickWait = 0;
    this.spawnTimer = 0.4;
    this.bystanderTimer = 0;
    this.shake = 0;
    this.eliteTimer = 0;
    this.evolveFlash = 0;
    this.evolveName = null;
    this.stats = { nipstersRevealed: 0, converted: 0, recruited: 0, elites: 0,
                   chests: 0, bossesSpawned: 0, bossesDefeated: 0, bossSpawned: 0,
                   stagesCleared: 0, damageTaken: 0 };
    this.resetMods();

    var pc = CONFIG.player;
    this.player = {
      x: this.world.w / 2, y: this.world.h / 2,
      vx: 0, vy: 0,
      radius: pc.radius,
      hp: pc.maxHp, maxHp: pc.maxHp,
      speed: pc.speed,
      pickupRadius: pc.pickupRadius,
      face: -Math.PI / 2,
      bob: 0,
      moving: false,
      invuln: 0,
      hurtFlash: 0,
      /* debuffs applied by hostile projectiles; all systems read the
       * multipliers, nothing reads the source */
      debuffT: 0,
      debuffSlow: 0,
      debuffDamage: 0,
      speedMul: 1
    };

    this.xpNext = this.xpFor(1);

    // starting weapon(s) from data
    for (var i = 0; i < CONFIG.weapons.length; i++) {
      if (CONFIG.weapons[i].starting) this.addWeapon(CONFIG.weapons[i].id);
    }
    if (!this.weapons.length && CONFIG.player.startWeapon) this.addWeapon(CONFIG.player.startWeapon);

    this.autoplay.reset();
    if (opts.autoplay !== undefined) this.autoplayOn = !!opts.autoplay;
    if (global.Audio2 && Audio2.onEvent) Audio2.onEvent('start', this);
  };

  Game.prototype.end = function (reason) {
    if (this.mode === 'ended') return;
    this.mode = 'ended';
    this.ended = reason || 'death';
    this.paused = false;
    this.pendingOptions = null;
    if (global.Audio2 && Audio2.onEvent) Audio2.onEvent(reason === 'victory' ? 'victory' : 'death', this);
  };

  Game.prototype.toTitle = function () {
    this.mode = 'title';
    this.ended = false;
  };

  /* --------------------------------------------------------------- helpers */

  Game.prototype.hostiles = function () { return this.enemies; };

  Game.prototype.addEffect = function (e) { this.effects.push(e); return e; };

  Game.prototype.schedule = function (delay, fn) {
    this.timers.push({ t: delay, fn: fn });
  };

  Game.prototype.sfx = function (name, opt) {
    if (global.Audio2 && Audio2.sfx) Audio2.sfx(name, opt);
  };

  Game.prototype.xpFor = function (level) {
    var p = CONFIG.progression;
    return Math.round(p.xpBase * Math.pow(p.xpGrowth, level - 1) + p.xpFlat * (level - 1));
  };

  Game.prototype.hasWeapon = function (id) {
    for (var i = 0; i < this.weapons.length; i++) if (this.weapons[i].id === id) return this.weapons[i];
    return null;
  };

  Game.prototype.addWeapon = function (id) {
    var def = this.byId.weapons[id];
    if (!def) return null;
    var existing = this.hasWeapon(id);
    if (existing) { this.levelWeapon(existing); return existing; }
    var w = WEAPONS.make(def, this);
    this.weapons.push(w);
    return w;
  };

  Game.prototype.levelWeapon = function (inst) {
    if (inst.level < (inst.def.maxLevel || 8)) {
      inst.level++;
      WEAPONS.refresh(inst, this);
      // maxing a weapon may complete a pairing a banked chest is waiting on
      if (inst.level >= (inst.def.maxLevel || 8)) this.redeemBankedChests();
    }
    return inst;
  };

  Game.prototype.floater = function (x, y, text, color, size, opt) {
    opt = opt || {};
    this.floaters.push({
      x: x, y: y, text: text, color: color || '#fff',
      size: size || 13, life: 0, ttl: opt.ttl || 0.75, vy: opt.vy || -34,
      vx: opt.vx || 0,
      crit: !!opt.crit,               // drawn larger with a punchier pop
      shadow: opt.shadow !== false
    });
    if (this.floaters.length > 90) this.floaters.splice(0, this.floaters.length - 90);
  };

  /* Particles carry a `kind` that decides how they move and draw. One system,
   * several looks - adding a new feel is a row here, not a new array. */
  Game.prototype.particle = function (o) {
    var p = {
      x: o.x, y: o.y,
      vx: o.vx || 0, vy: o.vy || 0,
      life: 0, ttl: o.ttl || 0.5,
      color: o.color || '#e0202a',
      r: o.r || 2,
      kind: o.kind || 'spark',
      drag: o.drag === undefined ? 0.12 : o.drag,
      grav: o.grav || 0,
      spin: o.spin || 0,
      rot: o.rot || 0,
      glow: !!o.glow,
      fade: o.fade === undefined ? 1 : o.fade
    };
    this.particles.push(p);
    if (this.particles.length > CONFIG.fx.maxParticles) {
      this.particles.splice(0, this.particles.length - CONFIG.fx.maxParticles);
    }
    return p;
  };

  Game.prototype.burst = function (x, y, n, color, spd, opt) {
    opt = opt || {};
    n = Math.round(n * (CONFIG.fx.density || 1));
    for (var i = 0; i < n; i++) {
      var a = opt.dir === undefined
        ? Math.random() * U.TAU
        : opt.dir + U.rand(-(opt.spread || 0.7), (opt.spread || 0.7));
      var s = U.rand(0.35, 1) * (spd || 130);
      this.particle({
        x: x + (opt.jitter ? U.rand(-opt.jitter, opt.jitter) : 0),
        y: y + (opt.jitter ? U.rand(-opt.jitter, opt.jitter) : 0),
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        ttl: U.rand(0.25, 0.6) * (opt.ttlMul || 1),
        color: color || '#e0202a',
        r: U.rand(1.4, 3.2) * (opt.rMul || 1),
        kind: opt.kind || 'spark',
        grav: opt.grav || 0,
        drag: opt.drag,
        glow: !!opt.glow,
        spin: opt.spin || 0
      });
    }
  };

  /* A directional impact: sparks thrown back along the hit normal, plus a
   * short-lived scuff on the ground. This is what makes a hit read as a hit
   * rather than as a number appearing. */
  Game.prototype.impactFx = function (x, y, dirX, dirY, power) {
    var f = CONFIG.fx;
    power = U.clamp(power || 1, 0.3, 3);
    var a = Math.atan2(dirY, dirX);
    this.burst(x, y, Math.round(3 + power * 3), '#ffd9a0',
               140 + power * 90,
               { dir: a, spread: 0.75, kind: 'spark', rMul: 0.8 + power * 0.25,
                 glow: true, ttlMul: 0.7 });
    if (power > 1.4 && f.debris) {
      this.burst(x, y, 2, '#8a6a44', 90 + power * 40,
                 { dir: a, spread: 1.2, kind: 'debris', grav: 420,
                   spin: U.rand(-14, 14), ttlMul: 1.6 });
    }
  };

  /* A death: a body-sized puff, a couple of tumbling fragments and a ring. */
  Game.prototype.deathFx = function (e, color) {
    var f = CONFIG.fx;
    var big = e.radius > 16;
    this.burst(e.x, e.y, big ? 14 : 8, color || '#b8452f', big ? 190 : 150,
               { kind: 'spark', jitter: e.radius * 0.4, glow: true });
    if (f.debris) {
      this.burst(e.x, e.y, big ? 5 : 3, e.color || '#3b4250', 130,
                 { kind: 'debris', grav: 520, spin: U.rand(-16, 16), ttlMul: 1.5 });
    }
    if (f.rings) {
      this.particle({ x: e.x, y: e.y, kind: 'ring', ttl: 0.3,
                      r: e.radius * 0.7, color: color || '#ff8a6a', fade: 1 });
    }
  };

  /* Pickup: the gem collapses into the player with a little spark trail. */
  Game.prototype.pickupFx = function (x, y, color) {
    var p = this.player;
    var a = Math.atan2(p.y - y, p.x - x);
    this.burst(x, y, 4, color || '#e8d24a', 90,
               { dir: a, spread: 1.1, kind: 'spark', rMul: 0.7, ttlMul: 0.6, glow: true });
  };

  /* --------------------------------------------------------------- spawning */

  Game.prototype.currentWave = function () {
    var rows = CONFIG.waves, cur = rows[0];
    for (var i = 0; i < rows.length; i++) if (this.elapsed >= rows[i].t) cur = rows[i];
    return cur;
  };

  Game.prototype.spawnEnemy = function (id, x, y) {
    var def = this.byId.enemies[id];
    if (!def) return null;
    var sc = CONFIG.scaling;
    var mins = this.elapsed / 60;
    var hpMul = 1 + sc.hpPerMinute * mins;
    var dmgMul = 1 + sc.damagePerMinute * mins;
    var spMul = Math.min(sc.speedCap, 1 + sc.speedPerMinute * mins);

    /* District scaling. Multiplies on top of the time curve, so a later stage
     * is harder even at the same clock. Read from the stage row - adding a
     * district is a data change, never a code change. */
    var st = this.stageDef();
    if (st) {
      hpMul *= st.hpMul || 1;
      dmgMul *= st.damageMul || 1;
    }

    if (x === undefined) {
      var pos = this.offscreenPoint();
      x = pos.x; y = pos.y;
    }
    var e = {
      uid: uidCounter++,
      type: id,
      def: def,
      x: x, y: y, vx: 0, vy: 0,
      tx: 0, ty: 0,
      radius: def.radius,
      hp: def.hp * hpMul, maxHp: def.hp * hpMul,
      damage: def.damage * dmgMul,
      speed: def.speed,
      speedMul: spMul,
      mass: def.mass || 1,
      color: def.color,
      sprite: def.sprite,
      xp: def.xp || 1,
      attackCd: 0,
      stun: 0,
      slowT: 0,
      slowAmt: 0,
      slowMul: 1,
      accuracyT: 0,
      accuracyPenalty: 0,
      blindT: 0,
      /* Black bloc mask makes them slow to pick you out of a crowd. */
      acquireT: this.mods.acquireDelay || 0,
      buffT: 0,
      buffDamage: 1,
      buffSpeed: 1,
      buffArmour: 0,
      flash: 0,
      lunge: U.rand(0.5, 2.5),
      lungeT: 0,
      phase: Math.random() * U.TAU,
      dead: false
    };
    this.enemies.push(e);
    return e;
  };

  /* A point just outside the visible viewport, but inside the world.
   * The radius is capped: on a wide desktop viewport an uncapped ring puts
   * spawns 800+px away, so a slow chaser needs 15s to become relevant. */
  Game.prototype.offscreenPoint = function () {
    var p = this.player;
    var halfW = this.view.w / 2 + 60, halfH = this.view.h / 2 + 60;
    var margin = 40;
    var maxR = 520;
    for (var tries = 0; tries < 24; tries++) {
      var a = Math.random() * U.TAU;
      var ca = Math.cos(a), sa = Math.sin(a);
      // distance to the viewport edge along this heading, then a little more
      var tx = Math.abs(ca) > 1e-3 ? halfW / Math.abs(ca) : Infinity;
      var ty = Math.abs(sa) > 1e-3 ? halfH / Math.abs(sa) : Infinity;
      var r = Math.min(tx, ty) + U.rand(20, 90);
      if (r > maxR) r = maxR + U.rand(0, 40);
      var x = p.x + ca * r;
      var y = p.y + sa * r;
      if (x > margin && x < this.world.w - margin && y > margin && y < this.world.h - margin) {
        return { x: x, y: y };
      }
    }
    return {
      x: U.clamp(p.x + U.rand(-1, 1) * halfW * 1.2, margin, this.world.w - margin),
      y: U.clamp(p.y + U.rand(-1, 1) * halfH * 1.2, margin, this.world.h - margin)
    };
  };

  /* Elite promotion. Generic: it decorates whatever archetype was already
   * being spawned rather than being an archetype of its own. Elites are the
   * chest source, so this is what feeds the evolution pipeline. */
  Game.prototype.eliteChance = function () {
    var rows = CONFIG.elites.chanceByTime || [];
    var c = 0;
    for (var i = 0; i < rows.length; i++) if (this.elapsed >= rows[i].t) c = rows[i].chance;
    return c;
  };

  Game.prototype.countElites = function () {
    var n = 0;
    for (var i = 0; i < this.enemies.length; i++) if (this.enemies[i].elite) n++;
    return n;
  };

  Game.prototype.promoteToElite = function (e) {
    var el = CONFIG.elites;
    if (!e || e.elite) return e;
    e.elite = true;
    e.hp = e.maxHp = e.maxHp * el.hpMul;
    e.damage *= el.damageMul;
    e.speed *= el.speedMul;
    e.radius = Math.round(e.radius * el.scale);
    e.mass = (e.mass || 1) * 2.2;
    e.xp = Math.round((e.xp || 1) * el.xpMul);
    e.knockbackResistBase = e.def.knockbackResist || 0;
    e.eliteGlow = Math.random() * U.TAU;
    this.stats.elites++;
    return e;
  };

  Game.prototype.maybePromoteElite = function (batch) {
    var el = CONFIG.elites;
    if (this.eliteTimer > 0) return;
    if (this.countElites() >= el.maxAlive) return;
    if (!U.chance(this.eliteChance())) return;
    // promote the toughest thing in the batch, so it reads as a champion
    var best = null;
    for (var i = 0; i < batch.length; i++) {
      var e = batch[i];
      if (e.def.disguised || e.def.boss) continue;
      if (!best || e.maxHp > best.maxHp) best = e;
    }
    if (!best) return;
    this.eliteTimer = el.minInterval;
    this.promoteToElite(best);
  };

  Game.prototype.updateSpawns = function (dt) {
    /* While a boss is on the field (or arriving) the ordinary waves stop. The
     * boss is the encounter; Der Redner supplies his own adds by speaking. */
    if (this.boss && !this.boss.dead) return;
    if (this.bossPending) return;
    if (this.bossDefeatedThisStage) return;

    var w = this.currentWave();
    /* Disguised archetypes never enter through the wave table - they are
     * placed into the neutral crowd instead. The check is on the declared
     * flag, so any future disguised enemy is handled the same way. */
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    var st = this.stageDef();
    var dens = st ? (st.densityMul || 1) : 1;
    /* Density shortens the gap between waves and thickens each one, but the
     * CAP is deliberately held much closer to the wave table's own value.
     * Multiplying the cap by density too compounds with the table's own ramp
     * and produced ~190 simultaneous enemies in the last district - measured,
     * a run drowned at 7 HP for ten seconds unable to clear. A district should
     * feel faster and heavier, not unplayable. */
    this.spawnTimer += w.interval / dens;
    var capMul = 1 + (dens - 1) * (CONFIG.scaling.densityCapShare || 0.35);
    if (this.enemies.length >= w.cap * capMul) return;
    var n = Math.max(1, Math.round(w.count * dens));
    // occasional tight formation, so density reads as waves not drizzle
    var formation = U.chance(0.35);
    var origin = formation ? this.offscreenPoint() : null;
    var spawned = [];
    for (var i = 0; i < n; i++) {
      var id = U.weightedPick(w.types).id;
      var def = this.byId.enemies[id];
      if (def && def.disguised) {
        // route it into the crowd rather than onto the field
        this.spawnBystander(undefined, undefined, true);
        continue;
      }
      /* A row may declare `swarm: k`, meaning one roll of that type puts down
       * a pack of k. Generic: no code names the troll. */
      var pack = def && def.swarm ? def.swarm : 1;
      var packOrigin = pack > 1 ? this.offscreenPoint() : null;
      for (var k = 0; k < pack; k++) {
        var e;
        if (pack > 1) {
          var pa = Math.random() * U.TAU, pr = U.rand(0, 14 + pack * 5);
          e = this.spawnEnemy(id, U.clamp(packOrigin.x + Math.cos(pa) * pr, 20, this.world.w - 20),
                                  U.clamp(packOrigin.y + Math.sin(pa) * pr, 20, this.world.h - 20));
        } else if (formation) {
          var a = Math.random() * U.TAU, r = U.rand(0, 46 + n * 5);
          e = this.spawnEnemy(id, U.clamp(origin.x + Math.cos(a) * r, 20, this.world.w - 20),
                                  U.clamp(origin.y + Math.sin(a) * r, 20, this.world.h - 20));
        } else {
          e = this.spawnEnemy(id);
        }
        if (e) spawned.push(e);
      }
    }
    this.assignFormationSlots(spawned);
    this.maybePromoteElite(spawned);
  };

  /* Any enemy whose AI reads slotX/slotY gets a rank position within the batch
   * it spawned with. Generic: a row only has to name ai:'formation'. */
  Game.prototype.assignFormationSlots = function (batch) {
    var ranked = [];
    for (var i = 0; i < batch.length; i++) {
      if (batch[i].def.ai === 'formation') ranked.push(batch[i]);
    }
    if (!ranked.length) return;
    var perRow = Math.max(2, Math.ceil(Math.sqrt(ranked.length)));
    var spacing = 34;
    // a line abreast, facing the player: offsets are perpendicular to approach
    for (i = 0; i < ranked.length; i++) {
      var e = ranked[i];
      var col = i % perRow, row = Math.floor(i / perRow);
      var toP = Math.atan2(this.player.y - e.y, this.player.x - e.x);
      var perp = toP + Math.PI / 2;
      var lateral = (col - (perRow - 1) / 2) * spacing;
      var depth = -row * spacing * 0.8;
      e.slotX = Math.cos(perp) * lateral + Math.cos(toP) * depth;
      e.slotY = Math.sin(perp) * lateral + Math.sin(toP) * depth;
      e.rank = row;
      e.file = col;
    }
  };

  /* ----------------------------------------------------------- damage/death */

  /* Damage entering a boss is unmodified; its subsystems are separate entities
   * in the enemy list (see spawnBoss), so every weapon, aura and zone already
   * hits them without knowing anything about bosses. */
  Game.prototype.damageEnemy = function (e, amount, opt) {
    if (e.dead) return;
    opt = opt || {};
    // a Suit's aura reduces incoming damage for everything it covers
    if (e.buffT > 0 && e.buffArmour) amount *= (1 - e.buffArmour);
    e.hp -= amount;
    e.flash = 0.12;
    var kb = opt.knockback || 0;
    if (kb) {
      var resist = 1 - (e.def.knockbackResist || 0);
      e.vx += (opt.kx || 0) * kb * resist / (e.mass || 1);
      e.vy += (opt.ky || 0) * kb * resist / (e.mass || 1);
    }
    if (opt.stun) e.stun = Math.max(e.stun, opt.stun);

    /* Impact feedback, scaled to how hard the hit was. A heavy hit shakes the
     * camera and eats a couple of frames; a chip of aura damage does neither,
     * or a Megaphone would shake the screen sixty times a second. */
    var f = CONFIG.fx;
    var heavy = kb > 220 || amount >= f.critThreshold;
    var power = U.clamp(amount / 30, 0.4, 3);
    if (!opt.quiet) {
      this.impactFx(e.x, e.y - e.radius * 0.2, opt.kx || 0, opt.ky || 0, power);
      if (heavy) {
        this.addShake(e.boss ? 'bossHit' : 'heavy', U.clamp(power * 0.5, 0.4, 1));
        this.addHitStop(e.boss ? 'boss' : 'heavy', 0.6);
      } else if (amount > 12) {
        this.addShake('hit', 0.5);
      }
    }

    if (f.damageNumbers) {
      var crit = amount >= f.critThreshold;
      this.floater(e.x + U.rand(-5, 5), e.y - e.radius - 4, Math.round(amount),
                   e.bossPart ? '#9fd0ff' : (crit ? '#ffd05a' : '#ffe9a8'),
                   crit ? 16 : 12,
                   { crit: crit, vx: U.rand(-14, 14), ttl: crit ? 0.9 : 0.75 });
    }

    /* Hits are audible. The SFX layer already rate-limits per name, so a
     * screen-wide volley collapses to a few thuds instead of a wall of noise;
     * `quiet` sources stay silent because they tick continuously. */
    if (!opt.quiet) this.sfx(heavy ? 'impact' : 'hit');

    if (e.hp <= 0) this.killEnemy(e, opt);
  };

  Game.prototype.killEnemy = function (e, opt) {
    if (e.dead) return;
    e.dead = true;
    if (e.bossPart) {
      /* A subsystem, not a body count. It does not score a kill and does not
       * drop XP; what it does is change how its owner behaves on the next
       * tick, which is the entire point of the mechanic. */
      this.partDown(e);
      return;
    }
    this.kills++;
    if (e.boss) {
      this.bossDown(e);
      this.dropXp(e);
      return;
    }
    if (e.elite) {
      // elites are the chest source, which is the third evolution precondition
      this.deathFx(e, '#ffd47a');
      this.burst(e.x, e.y, 18, '#ffd47a', 240, { kind: 'spark', glow: true });
      this.addShake('eliteDown');
      this.addHitStop('elite');
      if (U.chance(CONFIG.elites.chestChance)) {
        this.spawnChest(e.x, e.y);
        this.stats.chests++;
      }
      this.sfx('elitedown');
    } else {
      this.deathFx(e);
      this.addShake('kill', 0.5);
      this.sfx('kill');
    }
    this.dropXp(e);
  };

  Game.prototype.dropXp = function (e) {
    var v = e.xp || 1;
    this.pickups.push({
      x: e.x, y: e.y, vx: U.rand(-30, 30), vy: U.rand(-30, 30),
      radius: 5 + Math.min(4, v * 0.6), value: v, kind: 'xp',
      color: v >= 5 ? '#4ad2e8' : (v >= 2 ? '#57e07a' : '#e8d24a'),
      phase: Math.random() * U.TAU, life: 0
    });
    if (this.pickups.length > 500) this.pickups.splice(0, 100);
  };

  Game.prototype.hurtPlayer = function (amount, src) {
    var p = this.player;
    if (p.invuln > 0) return;
    var incoming = amount * (1 + (p.debuffT > 0 ? p.debuffDamage : 0));
    var reduced = Math.max(1, incoming - (this.mods.armour || 0));
    p.hp -= reduced;
    this.stats.damageTaken += reduced;
    p.invuln = CONFIG.player.invuln;
    p.hurtFlash = 0.3;
    /* Getting hit is the most important thing to feel. Shake, a frame of stop,
     * and blood thrown away from the source so the direction reads. */
    this.addShake('playerHurt', U.clamp(reduced / 18, 0.6, 1.8));
    this.addHitStop('playerHurt');
    var hd = src ? U.norm(p.x - src.x, p.y - src.y) : { x: 0, y: -1 };
    this.burst(p.x, p.y, 7, '#d8323c', 190,
               { dir: Math.atan2(hd.y, hd.x), spread: 0.9, kind: 'spark',
                 glow: true, ttlMul: 0.8 });
    this.sfx('hurt');
    this.floater(p.x, p.y - 24, '-' + Math.round(reduced), '#ff6b6b', 15,
                 { crit: true, ttl: 0.85 });
    if (p.hp <= 0) { p.hp = 0; this.end('death'); }
  };

  Game.prototype.gainXp = function (v) {
    this.xp += v;
    while (this.xp >= this.xpNext) {
      this.xp -= this.xpNext;
      this.level++;
      this.xpNext = this.xpFor(this.level);
      this.levelUpQueue++;
    }
    if (this.levelUpQueue > 0 && !this.pendingOptions) this.openLevelUp();
  };

  /* ---------------------------------------------------------- upgrade offer
   * Options are generated from the declared tables, never hardcoded.
   */
  Game.prototype.buildUpgradePool = function () {
    var pool = [], i, w, def, inst;
    var prog = CONFIG.progression;

    // level up an owned weapon
    for (i = 0; i < this.weapons.length; i++) {
      inst = this.weapons[i];
      if (inst.level >= (inst.def.maxLevel || 8)) continue;
      var nx = (inst.def.levels || [])[inst.level - 1];
      pool.push({
        id: 'w_' + inst.id, kind: 'weapon_up', inst: inst,
        name: inst.name, icon: inst.def.icon || inst.id,
        sub: 'Lv ' + inst.level + ' \u2192 ' + (inst.level + 1),
        desc: (nx && nx.desc) || 'Improve this weapon',
        weight: 1,
        apply: function (g) { g.levelWeapon(this.inst); }
      });
    }
    // acquire a new weapon
    if (this.weapons.length < prog.maxWeapons) {
      for (i = 0; i < CONFIG.weapons.length; i++) {
        def = CONFIG.weapons[i];
        if (def.evolved || def.hidden) continue;
        if (this.hasWeapon(def.id)) continue;
        pool.push({
          id: 'w_' + def.id, kind: 'weapon_new', def: def,
          name: def.name, icon: def.icon || def.id, sub: 'New weapon',
          desc: def.desc || '', weight: 1.1,
          apply: function (g) { g.addWeapon(this.def.id); }
        });
      }
    }
    /* Passives. A passive that would complete an evolution is weighted up and
     * labelled, so the build path is discoverable rather than a secret. This
     * is a generic lookup over CONFIG.evolutions, not a per-passive rule. */
    for (i = 0; i < CONFIG.passives.length; i++) {
      def = CONFIG.passives[i];
      var owned = this.hasPassive(def.id);
      var evoHint = this.evolutionHintFor(def.id);
      if (owned) {
        if (owned.level >= (def.maxLevel || 5)) continue;
        pool.push({
          id: 'p_' + def.id, kind: 'passive_up', pinst: owned,
          name: def.name, icon: def.icon || def.id,
          sub: 'Lv ' + owned.level + ' \u2192 ' + (owned.level + 1),
          desc: (def.levelDesc || def.desc || ''), weight: 1,
          apply: function (g) { g.levelPassive(this.pinst); }
        });
      } else if (this.passives.length < prog.maxPassives) {
        pool.push({
          id: 'p_' + def.id, kind: 'passive_new', def: def,
          name: def.name, icon: def.icon || def.id,
          sub: evoHint ? 'Evolves ' + evoHint : 'New passive',
          evo: !!evoHint,
          desc: def.desc || '', weight: evoHint ? 2.4 : 1.05,
          apply: function (g) { g.addPassive(this.def.id); }
        });
      }
    }
    // generic stat rows
    for (i = 0; i < CONFIG.genericUpgrades.length; i++) {
      def = CONFIG.genericUpgrades[i];
      if (def.available && !def.available(this)) continue;
      pool.push({
        id: def.id, kind: def.kind || 'stat', def: def,
        name: def.name, icon: def.icon || 'star', sub: '',
        desc: def.desc, weight: def.weight === undefined ? 1 : def.weight,
        apply: function (g) { this.def.apply(g); }
      });
    }
    return pool;
  };

  Game.prototype.openLevelUp = function () {
    var pool = this.buildUpgradePool();
    if (!pool.length) { this.levelUpQueue = Math.max(0, this.levelUpQueue - 1); return; }
    var n = Math.min(CONFIG.progression.upgradeChoices, pool.length);

    /* Bias the SAMPLE, not just the weights. With ~20 entries in the pool and
     * three slots, any one weapon's level-up shows up about 15% of the time,
     * so a weapon needs ~45 level-ups to reach 8 and no run ever evolves
     * anything. Reserving a slot for progressing what you already own is what
     * makes deep builds - and therefore evolutions - actually reachable. */
    var opts = null;
    var reserve = CONFIG.progression.reserveDepthSlot;
    if (reserve && n >= 2) {
      var deep = [];
      var weaponUps = [];
      for (var i = 0; i < pool.length; i++) {
        var o = pool[i];
        if (o.kind === 'weapon_up') { deep.push(o); weaponUps.push(o); }
        else if (o.kind === 'passive_up') deep.push(o);
      }
      /* With a chest banked, the reserved slot must be a WEAPON level-up:
       * passive levels never complete an evolution, only weapon level and
       * passive ownership do, so a passive_up here burns the chest's chance. */
      var src = (this.bankedChests > 0 && weaponUps.length) ? weaponUps : deep;
      if (src.length) {
        var first = U.weightedSample(src, 1);
        var rest = [];
        for (i = 0; i < pool.length; i++) if (pool[i] !== first[0]) rest.push(pool[i]);
        opts = first.concat(U.weightedSample(rest, n - 1));
        // do not always present the reserved pick in slot 1
        for (i = opts.length - 1; i > 0; i--) {
          var j = (Math.random() * (i + 1)) | 0;
          var tmp = opts[i]; opts[i] = opts[j]; opts[j] = tmp;
        }
      }
    }
    this.pendingOptions = opts || U.weightedSample(pool, n);
    this.paused = true;
    this.pickWait = 0;
    this.sfx('levelup');
    if (global.Audio2 && Audio2.onEvent) Audio2.onEvent('levelup', this);
  };

  Game.prototype.chooseUpgrade = function (idx) {
    if (!this.pendingOptions) return;
    var opt = this.pendingOptions[idx];
    if (!opt) return;
    opt.apply(this);
    this.pendingOptions = null;
    this.paused = false;
    this.levelUpQueue = Math.max(0, this.levelUpQueue - 1);
    this.sfx('pick');
    if (this.levelUpQueue > 0) this.schedule(0.12, (function (g) { return function () { if (!g.pendingOptions) g.openLevelUp(); }; })(this));
  };

  /* -------------------------------------------------------------- main step */

  Game.prototype.step = function (dt) {
    this.time += dt;

    if (this.mode === 'title') {
      if (this.autoplayOn) {
        this.autoplay.startTimer += dt;
        if (this.autoplay.startTimer >= CONFIG.autoplay.startDelay) this.start();
      }
      return;
    }
    if (this.mode === 'ended') return;

    // level-up modal: sim frozen, autoplay still picks
    if (this.paused) {
      if (this.pendingOptions) {
        this.pickWait += dt;
        if (this.autoplayOn && this.pickWait >= CONFIG.autoplay.pickDelay) {
          var opt = this.autoplay.chooseUpgrade(this.pendingOptions, this);
          this.chooseUpgrade(this.pendingOptions.indexOf(opt));
        } else if (this.pickWait >= CONFIG.progression.autoPickAfter) {
          /* Safety valve: an unattended run must never stall on the modal.
           * A player who is actually there will always beat this timer. */
          this.chooseUpgrade(0);
        }
      }
      return;
    }

    this.elapsed += dt;

    /* Hit-stop: the heaviest impacts briefly slow the simulation rather than
     * stopping it dead. A hard freeze eats input and reads as a stutter; a
     * steep slowdown reads as weight. FX keep running at full speed so the
     * particles from the hit that caused it are still lively.
     *
     * Wall-clock `elapsed` is NOT slowed - the run clock, wave schedule and
     * stage timers must stay honest regardless of how much is exploding. */
    var simDt = dt;
    var realDt = dt;
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      simDt = dt * (CONFIG.fx.hitStopSlow || 0.25);
    }
    dt = simDt;

    this.updateTimers(dt);
    /* Per-frame modifier reset. Passives write a persistent baseline into
     * mods.base; continuous sources (the Sound system aura) write on top of it
     * every frame and must not accumulate across frames. */
    this.mods.rate = this.baseRate || 1;
    this.updatePlayer(dt);
    this.updateWeapons(dt);
    this.updateEnemies(dt);
    this.updateAllies(dt);
    this.updateBystanders(dt);
    this.updateChests(dt);
    /* Stage progression, spawning and FX run on REAL time. Slowing the wave
     * schedule during a hit-stop would let a screen full of explosions quietly
     * postpone the boss, and slowing the particles would undo the effect the
     * hit-stop exists to sell. */
    this.updateStage(realDt);
    this.updateHazards(dt);
    this.updateEffects(dt);
    this.updatePickups(dt);
    this.updateSpawns(realDt);
    if (this.eliteTimer > 0) this.eliteTimer -= realDt;
    this.updateFx(realDt);
    this.updateCamera(realDt);
  };

  Game.prototype.updateTimers = function (dt) {
    for (var i = this.timers.length - 1; i >= 0; i--) {
      var t = this.timers[i];
      t.t -= dt;
      if (t.t <= 0) { this.timers.splice(i, 1); t.fn(this); }
    }
  };

  Game.prototype.updatePlayer = function (dt) {
    var p = this.player;
    var ax;
    if (this.autoplayOn) {
      ax = this.autoplay.steer(this, dt);
    } else {
      ax = Input.axis();
    }
    var mag = ax.mag !== undefined ? ax.mag : Math.min(1, Math.hypot(ax.x, ax.y));
    var sp = p.speed * (this.mods.speed || 1) * (p.speedMul || 1);
    var tvx = ax.x * sp * mag;
    var tvy = ax.y * sp * mag;
    var accel = Math.min(1, dt * 16);
    p.vx += (tvx - p.vx) * accel;
    p.vy += (tvy - p.vy) * accel;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.x = U.clamp(p.x, p.radius, this.world.w - p.radius);
    p.y = U.clamp(p.y, p.radius, this.world.h - p.radius);

    p.moving = Math.hypot(p.vx, p.vy) > 12;
    if (p.moving) p.bob += dt;

    /* Facing drives every directional weapon. Melee auto-fire is useless if it
     * points wherever you are running, so facing tracks the nearest hostile
     * inside engagement range and falls back to the movement direction.
     *
     * A deliberate hunt target (a boss subsystem, an elite) outranks proximity:
     * during a boss fight the nearest body is always some goon, and swinging at
     * goons while the amplification keeps producing them never ends. */
    var want = null;
    var near = this.nearestEnemy(p.x, p.y, 260);
    var hunted = this.autoplayOn && this.autoplay ? this.autoplay.huntTarget : null;
    if (hunted && !hunted.dead &&
        U.dist2(p.x, p.y, hunted.x, hunted.y) < 260 * 260) {
      near = hunted;
    }
    if (near) {
      want = Math.atan2(near.y - p.y, near.x - p.x);
    } else if (p.moving) {
      want = Math.atan2(p.vy, p.vx);
    }
    if (want !== null) {
      var d = U.angDiff(p.face, want);
      p.face += d * Math.min(1, dt * 14);
    }
    p.aimTarget = near;

    if (p.invuln > 0) p.invuln -= dt;
    if (p.hurtFlash > 0) p.hurtFlash -= dt;

    /* Propagandist debuff decay. Slow feeds the movement multiplier; the
     * damage-taken component is read in hurtPlayer. */
    if (p.debuffT > 0) {
      p.debuffT -= dt;
      p.speedMul = 1 - p.debuffSlow;
    } else {
      p.speedMul = 1;
      p.debuffSlow = 0;
      p.debuffDamage = 0;
    }
  };

  /* ------------------------------------------------------ hostile hazards
   * Enemy projectiles. Kept in their own list rather than in `effects` so the
   * player-collision test stays one tight loop and autoplay can see them.
   */
  Game.prototype.spawnEnemyProjectile = function (src, angle, def) {
    var h = {
      x: src.x, y: src.y - src.radius * 0.6,
      vx: Math.cos(angle) * (def.projectileSpeed || 190),
      vy: Math.sin(angle) * (def.projectileSpeed || 190),
      radius: def.projectileRadius || 6,
      damage: src.damage,
      life: 0,
      ttl: def.projectileTtl || 3.2,
      spin: Math.random() * U.TAU,
      style: def.projectileStyle || 'flyer',
      debuff: def.debuff || null,
      dead: false
    };
    this.hazards.push(h);
    if (this.hazards.length > 260) this.hazards.splice(0, 60);
    return h;
  };

  Game.prototype.updateHazards = function (dt) {
    var p = this.player;
    for (var i = this.hazards.length - 1; i >= 0; i--) {
      var h = this.hazards[i];
      h.life += dt;
      h.spin += dt * 5;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      var rr = h.radius + p.radius;
      if (U.dist2(h.x, h.y, p.x, p.y) < rr * rr) {
        this.hurtPlayer(h.damage, h);
        if (h.debuff) this.applyPlayerDebuff(h.debuff);
        this.burst(h.x, h.y, 5, '#c8d8ff', 90);
        this.hazards.splice(i, 1);
        continue;
      }
      if (h.life >= h.ttl ||
          h.x < -40 || h.y < -40 || h.x > this.world.w + 40 || h.y > this.world.h + 40) {
        this.hazards.splice(i, 1);
      }
    }
  };

  /* Debuff rows are declared on the enemy: { duration, slow, damageTaken }. */
  Game.prototype.applyPlayerDebuff = function (d) {
    var p = this.player;
    p.debuffT = Math.max(p.debuffT, d.duration || 3);
    p.debuffSlow = Math.max(p.debuffSlow, d.slow || 0);
    p.debuffDamage = Math.max(p.debuffDamage, d.damageTaken || 0);
    this.floater(p.x, p.y - 34, d.label || 'SMEARED', '#b892ff', 12);
  };

  /* ================================================================ NEUTRALS
   *
   * The crowd. Every neutral is the same entity; a fraction of them carry
   * `hiddenNipster: true` and a nipster def. Nothing about their appearance or
   * behaviour differs while hidden - that is the entire mechanic. They reveal
   * on proximity to the player, on their own timer, or when they finish
   * recruiting, and only then move into the enemy list.
   * ======================================================================= */

  Game.prototype.nipsterShare = function () {
    var rows = CONFIG.bystanders.nipsterShareByTime || [];
    var share = CONFIG.bystanders.nipsterShare || 0;
    for (var i = 0; i < rows.length; i++) if (this.elapsed >= rows[i].t) share = rows[i].share;
    return share;
  };

  Game.prototype.hiddenNipsterCount = function () {
    var n = 0;
    for (var i = 0; i < this.bystanders.length; i++) if (this.bystanders[i].hiddenNipster) n++;
    return n;
  };

  Game.prototype.spawnBystander = function (x, y, forceNipster) {
    var c = CONFIG.bystanders;
    if (x === undefined) {
      var pos = this.offscreenPoint();
      x = pos.x; y = pos.y;
    }
    var makeNipster = forceNipster;
    if (makeNipster === undefined) {
      makeNipster = this.hiddenNipsterCount() < c.maxHiddenNipsters &&
                    U.chance(this.nipsterShare());
    }
    var ndef = this.byId.enemies.nipster;
    var b = {
      uid: uidCounter++,
      kind: 'bystander',
      x: x, y: y, vx: 0, vy: 0,
      radius: c.radius,
      hp: c.hp, maxHp: c.hp,
      speed: c.speed,
      /* Visual identity is randomised per individual and is IDENTICAL for a
       * hidden nipster - it is drawn by the same function from the same seed
       * fields, so nothing on screen distinguishes it. */
      tone: U.randInt(0, 4),
      garb: U.randInt(0, 5),
      phase: Math.random() * U.TAU,
      wander: Math.random() * U.TAU,
      wanderT: U.rand(c.wanderChange[0], c.wanderChange[1]),
      flee: 0,
      flash: 0,
      dead: false,
      // hidden nipster payload
      hiddenNipster: !!makeNipster,
      nipsterDef: makeNipster ? ndef : null,
      revealT: makeNipster ? U.rand(ndef.revealDelay[0], ndef.revealDelay[1]) : 0,
      convertT: 0
    };
    this.bystanders.push(b);
    return b;
  };

  /* A hidden nipster drops the act and becomes a hostile. */
  Game.prototype.revealNipster = function (b) {
    if (!b.hiddenNipster || b.dead) return null;
    var idx = this.bystanders.indexOf(b);
    if (idx >= 0) this.bystanders.splice(idx, 1);
    b.dead = true;
    var e = this.spawnEnemy('nipster', b.x, b.y);
    if (!e) return null;
    e.vx = b.vx; e.vy = b.vy;
    e.revealed = true;
    e.revealFlash = 0.6;
    this.stats.nipstersRevealed++;
    this.burst(b.x, b.y, 12, '#2f6fb0', 170);
    this.floater(b.x, b.y - 26, 'NIPSTER', '#7fb6ff', 13);
    this.shake = Math.min(9, this.shake + 3);
    this.sfx('reveal');
    return e;
  };

  /* A nipster finishes working on a neutral: that neutral becomes hostile. */
  Game.prototype.convertBystanderToEnemy = function (b, enemyId, src) {
    if (!b || b.dead) return null;
    var idx = this.bystanders.indexOf(b);
    if (idx >= 0) this.bystanders.splice(idx, 1);
    b.dead = true;
    var e = this.spawnEnemy(enemyId, b.x, b.y);
    this.stats.recruited++;
    this.burst(b.x, b.y, 10, '#2f6fb0', 140);
    this.floater(b.x, b.y - 26, 'RECRUITED', '#7fb6ff', 12);
    this.sfx('recruit');
    return e;
  };

  Game.prototype.updateBystanders = function (dt) {
    var c = CONFIG.bystanders;
    var p = this.player;

    // top up the crowd
    this.bystanderTimer -= dt;
    if (this.bystanderTimer <= 0) {
      this.bystanderTimer = c.spawnRate;
      if (this.bystanders.length < c.target) this.spawnBystander();
    }

    /* Seed hidden nipsters independently of crowd top-up. Once the crowd is
     * full it stops spawning, so a share-of-new-spawns rule would mean they
     * never appear at all. Instead the entryist arrives in a crowd that is
     * already there - which is also what the archetype actually describes. */
    this.nipsterSeedTimer = (this.nipsterSeedTimer || 0) - dt;
    if (this.nipsterSeedTimer <= 0) {
      this.nipsterSeedTimer = c.nipsterSeedRate || 4;
      var share = this.nipsterShare();
      var want = Math.min(c.maxHiddenNipsters, Math.round(this.bystanders.length * share));
      if (this.hiddenNipsterCount() < want) {
        // pick an existing neutral, far enough away that it does not pop
        var cands = [];
        for (var k = 0; k < this.bystanders.length; k++) {
          var cb = this.bystanders[k];
          if (cb.hiddenNipster) continue;
          if (U.dist2(cb.x, cb.y, p.x, p.y) < 260 * 260) continue;
          cands.push(cb);
        }
        if (cands.length) {
          var pick = U.pick(cands);
          var nd = this.byId.enemies.nipster;
          pick.hiddenNipster = true;
          pick.nipsterDef = nd;
          pick.revealT = U.rand(nd.revealDelay[0], nd.revealDelay[1]);
        } else if (this.bystanders.length < c.target + 4) {
          this.spawnBystander(undefined, undefined, true);
        }
      }
    }

    /* One coarse grid of hostiles per frame. Each neutral only checks its own
     * neighbourhood; scanning the whole enemy list per bystander was O(n*m). */
    var fleeCell = Math.max(48, c.fleeRadius);
    var egrid = Object.create(null);
    for (var q = 0; q < this.enemies.length; q++) {
      var qe = this.enemies[q];
      if (qe.dead || qe.def.disguised) continue;      // a nipster reads as one of us
      var gk = ((qe.x / fleeCell) | 0) + ',' + ((qe.y / fleeCell) | 0);
      (egrid[gk] || (egrid[gk] = [])).push(qe);
    }

    for (var i = this.bystanders.length - 1; i >= 0; i--) {
      var b = this.bystanders[i];
      if (b.dead || b.hp <= 0) {
        // caught in the crossfire
        if (!b.dead) {
          this.burst(b.x, b.y, 6, '#8a8a95', 110);
          this.floater(b.x, b.y - 20, 'oh no', 'rgba(255,255,255,0.6)', 11);
        }
        this.bystanders.splice(i, 1);
        continue;
      }
      if (b.flash > 0) b.flash -= dt;

      /* Reveal checks. Proximity first, then the private timer. */
      if (b.hiddenNipster) {
        b.revealT -= dt;
        var rd = b.nipsterDef.revealRadius;
        if (U.dist2(b.x, b.y, p.x, p.y) < rd * rd || b.revealT <= 0) {
          this.revealNipster(b);
          continue;
        }
      }

      // wander
      b.wanderT -= dt;
      if (b.wanderT <= 0) {
        b.wanderT = U.rand(c.wanderChange[0], c.wanderChange[1]);
        b.wander = Math.random() * U.TAU;
      }
      var sp = c.speed;

      /* Flee from nearby violence. Neutrals scatter from the player and from
       * hostiles alike - they are not on anyone's side.
       *
       * The Nipster is the exception, and it is the whole point of the
       * archetype: the crowd does not read it as a threat, so it can stand
       * among them and work. Entryism only functions because nobody runs. */
      var threat = null, td2 = c.fleeRadius * c.fleeRadius;
      var pd2 = U.dist2(b.x, b.y, p.x, p.y);
      if (pd2 < td2) { threat = p; td2 = pd2; }
      var bcx = (b.x / fleeCell) | 0, bcy = (b.y / fleeCell) | 0;
      for (var ox = -1; ox <= 1; ox++) {
        for (var oy = -1; oy <= 1; oy++) {
          var bucket = egrid[(bcx + ox) + ',' + (bcy + oy)];
          if (!bucket) continue;
          for (var j = 0; j < bucket.length; j++) {
            var d2 = U.dist2(b.x, b.y, bucket[j].x, bucket[j].y);
            if (d2 < td2) { td2 = d2; threat = bucket[j]; }
          }
        }
      }
      if (threat) {
        b.flee = 0.8;
        var aw = U.norm(b.x - threat.x, b.y - threat.y);
        b.wander = Math.atan2(aw.y, aw.x) + U.rand(-0.4, 0.4);
      }
      if (b.flee > 0) { b.flee -= dt; sp = c.fleeSpeed; }

      b.vx += (Math.cos(b.wander) * sp - b.vx) * Math.min(1, dt * 4);
      b.vy += (Math.sin(b.wander) * sp - b.vy) * Math.min(1, dt * 4);
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // turn back at the world edge
      var m = 30;
      if (b.x < m || b.x > this.world.w - m) { b.wander = Math.PI - b.wander; b.x = U.clamp(b.x, m, this.world.w - m); }
      if (b.y < m || b.y > this.world.h - m) { b.wander = -b.wander; b.y = U.clamp(b.y, m, this.world.h - m); }

      // despawn neutrals that drift far off screen, so the crowd recycles
      if (U.dist2(b.x, b.y, p.x, p.y) > 1400 * 1400) this.bystanders.splice(i, 1);
    }
  };

  /* ================================================================== ALLIES */

  Game.prototype.spawnAlly = function (allyId, x, y, opt) {
    opt = opt || {};
    var d = this.byId.allies[allyId];
    if (!d) return null;
    var a = {
      uid: uidCounter++,
      kind: 'ally',
      id: allyId,
      def: d,
      sourceWeapon: opt.sourceWeapon || null,
      x: x, y: y, vx: 0, vy: 0,
      radius: d.radius,
      hp: d.hp, maxHp: d.hp,
      face: 0,
      bob: Math.random() * 10,
      phase: Math.random() * U.TAU,
      attackCd: U.rand(0, 0.3),
      swing: 0,
      swingAngle: 0,
      flash: 0,
      life: opt.lifetime !== undefined ? opt.lifetime : 12,
      maxLife: opt.lifetime !== undefined ? opt.lifetime : 12,
      permanent: !!opt.permanent,
      rateMul: 1,
      target: null,
      dead: false
    };
    this.allies.push(a);
    this.burst(x, y, 8, d.color, 130);
    return a;
  };

  /* Damage dealt by an ally. The Solidarity bloc's scaling lives here: its
   * per-hit damage rises with how many of its allies are currently alive. */
  Game.prototype.allyStrike = function (a, target) {
    var dmg = 10;
    var inst = a.sourceWeapon;
    if (inst) {
      var s = inst.stats;
      dmg = s.damage;
      if (s.solidarity) {
        var n = this.countAllies(inst);
        dmg *= 1 + s.solidarity * Math.max(0, n - 1);
      }
    }
    dmg *= (a.dmgMul || 1);
    var d = U.norm(target.x - a.x, target.y - a.y);
    this.damageEnemy(target, dmg, {
      kx: d.x, ky: d.y,
      knockback: a.def.knockback,
      source: 'ally'
    });
    this.sfx('allyhit');
  };

  /* Flyer drop's payoff: a hostile switches sides. The mirror of the Nipster
   * converting a bystander, and deliberately built from the same shape. */
  Game.prototype.convertEnemyToAlly = function (e, allyId, lifetime, inst) {
    if (!e || e.dead) return null;
    e.dead = true;                       // leaves the enemy list next tick
    var a = this.spawnAlly(allyId, e.x, e.y, {
      lifetime: lifetime,
      permanent: false,
      sourceWeapon: inst || null
    });
    if (!a) return null;
    // a convert keeps some of what it was: tougher archetypes make better allies
    a.hp = a.maxHp = Math.max(a.maxHp, Math.round(e.maxHp * 0.6));
    this.stats.converted++;
    this.burst(e.x, e.y, 14, '#e8a13a', 180);
    this.floater(e.x, e.y - 26, 'CONVERTED', '#ffd47a', 13);
    this.sfx('convert');
    return a;
  };

  Game.prototype.countAllies = function (inst) {
    var n = 0;
    for (var i = 0; i < this.allies.length; i++) {
      if (this.allies[i].dead) continue;
      if (!inst || this.allies[i].sourceWeapon === inst) n++;
    }
    return n;
  };

  Game.prototype.updateAllies = function (dt) {
    if (!this.allies.length) return;

    /* Enemies-that-can-hit-allies is built ONCE per frame into a coarse grid.
     * The naive version tested every ally against every enemy, which is O(n*m)
     * and became the dominant cost with a full field. */
    var cell = 48;
    var grid = null;
    if (this.enemies.length) {
      grid = Object.create(null);
      for (var q = 0; q < this.enemies.length; q++) {
        var qe = this.enemies[q];
        if (qe.dead || qe.def.damage <= 0) continue;
        var key = ((qe.x / cell) | 0) + ',' + ((qe.y / cell) | 0);
        (grid[key] || (grid[key] = [])).push(qe);
      }
    }

    for (var i = this.allies.length - 1; i >= 0; i--) {
      var a = this.allies[i];
      // buffs are reapplied every frame by whatever is granting them
      a.rateMul = a.nextRateMul || 1;
      a.dmgMul = a.nextDmgMul || 1;
      a.nextRateMul = 1; a.nextDmgMul = 1;

      updateAlly(a, this, dt);
      if (a.dead) {
        this.burst(a.x, a.y, 6, 'rgba(200,200,210,0.8)', 90);
        this.allies.splice(i, 1);
        continue;
      }
      if (!grid) continue;

      // enemies hurt allies on contact
      var cx = (a.x / cell) | 0, cy = (a.y / cell) | 0;
      for (var ox = -1; ox <= 1 && !a.dead; ox++) {
        for (var oy = -1; oy <= 1 && !a.dead; oy++) {
          var bucket = grid[(cx + ox) + ',' + (cy + oy)];
          if (!bucket) continue;
          for (var j = 0; j < bucket.length; j++) {
            var e = bucket[j];
            if (e.dead || e.allyHitCd > 0) continue;
            var rr = e.radius + a.radius;
            if (U.dist2(e.x, e.y, a.x, a.y) > rr * rr) continue;
            e.allyHitCd = e.def.attackCd || 0.7;
            a.hp -= e.damage * (e.buffT > 0 ? e.buffDamage : 1) * 0.6;
            a.flash = 0.14;
            if (a.hp <= 0) { a.dead = true; break; }
          }
        }
      }
    }
  };

  /* ============================================================== PASSIVES
   *
   * Modifiers are RECOMPUTED FROM SCRATCH whenever anything changes, never
   * mutated incrementally. That keeps stacking order irrelevant and makes a
   * passive's contribution exactly reversible, which matters because weapon
   * stats are derived from mods every time they are recalculated.
   */
  Game.prototype.recomputeMods = function () {
    this.resetMods();
    var i, k;
    for (i = 0; i < this.passives.length; i++) {
      var p = this.passives[i];
      var m = p.def.mods || {};
      var lv = p.level;
      if (m.mul) {
        for (k in m.mul) {
          if (this.mods[k] === undefined) this.mods[k] = 1;
          this.mods[k] += m.mul[k] * lv;
        }
      }
      if (m.add) {
        for (k in m.add) {
          if (this.mods[k] === undefined) this.mods[k] = 0;
          this.mods[k] += m.add[k] * lv;
        }
      }
    }
    // clamps so a deep passive stack cannot invert a stat
    this.mods.cooldown = Math.max(0.25, this.mods.cooldown);
    this.mods.damage = Math.max(0.1, this.mods.damage);
    this.mods.area = Math.max(0.2, this.mods.area);
    this.mods.speed = Math.max(0.3, this.mods.speed);
    this.baseRate = this.mods.rate;

    // every owned weapon re-derives its stats from the new modifiers
    for (i = 0; i < this.weapons.length; i++) WEAPONS.refresh(this.weapons[i], this);
  };

  /* If taking this passive would complete an evolution for a weapon the player
   * already owns, return that weapon's name. Pure data lookup. */
  Game.prototype.evolutionHintFor = function (passiveId) {
    var rows = CONFIG.evolutions || [];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].passive !== passiveId) continue;
      if (this.evolutions.indexOf(rows[i].into) >= 0) continue;
      var w = this.hasWeapon(rows[i].weapon);
      if (w) return w.name;
    }
    return null;
  };

  Game.prototype.hasPassive = function (id) {
    for (var i = 0; i < this.passives.length; i++) if (this.passives[i].id === id) return this.passives[i];
    return null;
  };

  Game.prototype.addPassive = function (id) {
    var def = this.byId.passives[id];
    if (!def) return null;
    var existing = this.hasPassive(id);
    if (existing) return this.levelPassive(existing);
    var p = { id: id, def: def, name: def.name, level: 1 };
    this.passives.push(p);
    this.recomputeMods();
    // this may have just completed a pairing a banked chest is waiting on
    this.redeemBankedChests();
    return p;
  };

  Game.prototype.levelPassive = function (p) {
    if (!p) return null;
    if (p.level < (p.def.maxLevel || 5)) {
      p.level++;
      this.recomputeMods();
    }
    return p;
  };

  /* ============================================================== CHESTS
   *
   * A chest is the third evolution precondition. Opening one looks for an
   * available evolution first; failing that it pays out.
   */
  Game.prototype.spawnChest = function (x, y) {
    var c = CONFIG.chests;
    var ch = {
      uid: uidCounter++,
      x: x, y: y, vx: U.rand(-40, 40), vy: U.rand(-70, -20),
      radius: c.radius,
      kind: 'chest',
      life: 0,
      phase: Math.random() * U.TAU,
      opened: false
    };
    this.chests.push(ch);
    this.floater(x, y - 30, 'CHEST', '#ffd47a', 13);
    return ch;
  };

  /* Which evolutions are currently ready to fire? Pure data check. */
  Game.prototype.availableEvolutions = function () {
    var out = [];
    var rows = CONFIG.evolutions || [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (this.evolutions.indexOf(row.into) >= 0) continue;   // already done
      var w = this.hasWeapon(row.weapon);
      if (!w) continue;
      if (w.level < (w.def.maxLevel || 8)) continue;          // must be maxed
      var p = this.hasPassive(row.passive);
      if (!p || p.level < (row.minPassiveLevel || 1)) continue;
      if (!this.byId.weapons[row.into]) continue;
      out.push({ row: row, weapon: w, passive: p });
    }
    return out;
  };

  /* Replace a maxed weapon with its evolution, in place. */
  Game.prototype.evolveWeapon = function (avail) {
    var row = avail.row;
    var idx = this.weapons.indexOf(avail.weapon);
    if (idx < 0) return null;
    var def = this.byId.weapons[row.into];
    if (!def) return null;

    // tear down whatever the old weapon was maintaining
    var oldInst = this.weapons[idx];
    this.releaseWeapon(oldInst);

    var w = WEAPONS.make(def, this);
    /* Carry the invested levels across.
     *
     * `make` starts at level 1, so evolving a level-8 weapon silently REPLACED
     * it with a level-1 one - measured mid-run: the bat hit 8, evolved, and the
     * build's main damage source dropped to level 1 entering a harder district.
     * An evolution is the reward for maxing something; it must never be a
     * downgrade. The evolved row's own level table is what it scales on. */
    var carry = Math.min(oldInst.level, def.maxLevel || 8);
    w.level = carry;
    WEAPONS.refresh(w, this);

    w.cd = 0.15;                       // it fires almost immediately: the payoff
    this.weapons[idx] = w;
    this.evolutions.push(row.into);

    this.floater(this.player.x, this.player.y - 42, def.name.toUpperCase(), '#ffd47a', 17);
    this.burst(this.player.x, this.player.y, 30, '#ffd47a', 260);
    this.shake = Math.min(14, this.shake + 8);
    this.evolveFlash = 1.2;
    this.evolveName = def.name;
    this.sfx('evolve');
    if (global.Audio2 && Audio2.onEvent) Audio2.onEvent('evolve', this);
    return w;
  };

  /* Weapons that own persistent effects must release them when replaced, or
   * the old aura/orbiters keep running forever. */
  Game.prototype.releaseWeapon = function (inst) {
    if (!inst || !inst.state) return;
    var s = inst.state;
    var i;
    if (s.aura) s.aura.dead = true;
    if (s.bodies) for (i = 0; i < s.bodies.length; i++) s.bodies[i].dead = true;
    if (s.allies) {
      // allies from the old weapon stay, but stop being counted by it
      for (i = 0; i < s.allies.length; i++) s.allies[i].sourceWeapon = null;
      s.allies.length = 0;
    }
  };

  Game.prototype.openChest = function (ch) {
    if (ch.opened) return;
    ch.opened = true;
    var avail = this.availableEvolutions();
    this.sfx('chest');
    if (avail.length) {
      var pick = U.pick(avail);
      var g = this;
      this.chestOpening = { name: null, t: 0 };
      this.schedule(CONFIG.chests.openDelay, function () { g.evolveWeapon(pick); });
      this.floater(ch.x, ch.y - 24, 'EVOLUTION', '#ffd47a', 14);
    } else if (CONFIG.chests.bankIfNotReady && this.evolutionPossible()) {
      /* Nothing is ready YET, but an evolution is still reachable. Bank the
       * chest instead of cashing it in for XP: chests are rare and the whole
       * evolution mechanic dies if early ones are spent before any weapon has
       * been maxed. It is redeemed automatically the moment a pairing lands. */
      this.bankedChests++;
      this.floater(ch.x, ch.y - 24, 'CHEST BANKED', '#ffd47a', 12);
    } else {
      // nothing ready and nothing reachable: it still pays
      this.gainXp(CONFIG.chests.xpFallback);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + CONFIG.chests.healFallback);
      this.floater(ch.x, ch.y - 24, '+' + CONFIG.chests.xpFallback + ' XP', '#e8d24a', 13);
    }
    this.burst(ch.x, ch.y, 18, '#ffd47a', 200);
  };

  /* Could ANY evolution still happen this run? Used to decide whether a chest
   * is worth banking. Generic over the declared table. */
  Game.prototype.evolutionPossible = function () {
    var rows = CONFIG.evolutions || [];
    for (var i = 0; i < rows.length; i++) {
      if (this.evolutions.indexOf(rows[i].into) >= 0) continue;
      // the weapon must be owned, or still be acquirable
      if (this.hasWeapon(rows[i].weapon)) return true;
      if (this.weapons.length < CONFIG.progression.maxWeapons) return true;
    }
    return false;
  };

  /* A banked chest redeems itself as soon as a pairing completes. */
  Game.prototype.redeemBankedChests = function () {
    if (this.bankedChests <= 0) return;
    var avail = this.availableEvolutions();
    if (!avail.length) return;
    this.bankedChests--;
    var pick = U.pick(avail);
    var g = this;
    this.schedule(0.25, function () { g.evolveWeapon(pick); });
  };

  Game.prototype.updateChests = function (dt) {
    var p = this.player;
    var c = CONFIG.chests;
    for (var i = this.chests.length - 1; i >= 0; i--) {
      var ch = this.chests[i];
      ch.life += dt;
      // settle
      ch.vy += 220 * dt;
      ch.x += ch.vx * dt;
      ch.y += ch.vy * dt;
      ch.vx *= Math.pow(0.1, dt);
      if (ch.vy > 0 && ch.life > 0.35) { ch.vy = 0; }

      var d2 = U.dist2(ch.x, ch.y, p.x, p.y);
      var R = c.magnetRadius;
      if (d2 < R * R) {
        var d = Math.sqrt(d2) || 1;
        ch.x += ((p.x - ch.x) / d) * 200 * dt;
        ch.y += ((p.y - ch.y) / d) * 200 * dt;
      }
      var rr = ch.radius + p.radius;
      if (d2 < rr * rr) {
        this.openChest(ch);
        this.chests.splice(i, 1);
      }
    }
    if (this.evolveFlash > 0) this.evolveFlash -= dt;
  };

  /* ============================================================== STAGES
   *
   * Districts. Each runs its waves for `duration`, then the boss arrives and
   * ordinary spawning stops. Killing the boss advances the stage; killing the
   * final stage's boss ends the run in victory.
   */
  Game.prototype.stageDef = function () {
    var rows = CONFIG.stages || [];
    if (!rows.length) return null;
    return rows[U.clamp(this.stage - 1, 0, rows.length - 1)];
  };

  Game.prototype.stageElapsed = function () {
    return this.elapsed - this.stageStart;
  };

  Game.prototype.updateStage = function (dt) {
    /* Banner timers tick unconditionally - the early-outs below are about
     * whether to summon, not about whether time passes. */
    if (this.stageBanner > 0) this.stageBanner -= dt;
    if (this.bossBanner > 0) this.bossBanner -= dt;
    if (this.bossWarn > 0) this.bossWarn -= dt;

    var st = this.stageDef();
    if (!st) return;

    // boss is out: no ordinary spawning, and nothing else to decide
    if (this.boss && !this.boss.dead) return;

    if (this.bossPending) return;

    if (!this.bossDefeatedThisStage && this.stageElapsed() >= st.duration) {
      this.summonBoss(st);
    }
  };

  Game.prototype.summonBoss = function (st) {
    var def = this.byId.bosses[st.boss];
    if (!def) return null;
    this.bossPending = true;
    this.bossWarn = CONFIG.bossIntro.warnTime;
    this.sfx('bosswarn');
    if (global.Audio2 && Audio2.onEvent) Audio2.onEvent('boss', this);
    var g = this;
    this.schedule(CONFIG.bossIntro.warnTime, function () {
      g.bossPending = false;
      g.spawnBoss(st.boss, !!st.bossElite);
    });
    return def;
  };

  Game.prototype.spawnBoss = function (bossId, elite) {
    var def = this.byId.bosses[bossId];
    if (!def) return null;
    var st = this.stageDef() || {};
    var p = this.player;

    // arrives from off screen, in front of the player
    var a = Math.random() * U.TAU;
    var x = U.clamp(p.x + Math.cos(a) * 340, 60, this.world.w - 60);
    var y = U.clamp(p.y + Math.sin(a) * 340, 60, this.world.h - 60);

    var hpMul = (st.hpMul || 1) * (elite ? 1.55 : 1);
    var dmgMul = (st.damageMul || 1) * (elite ? 1.2 : 1);

    var e = {
      uid: uidCounter++,
      type: bossId,
      def: def,
      boss: true,
      bossElite: !!elite,
      x: x, y: y, vx: 0, vy: 0,
      radius: def.radius,
      hp: def.hp * hpMul, maxHp: def.hp * hpMul,
      damage: def.damage * dmgMul,
      speed: def.speed,
      speedMul: 1,
      mass: def.mass || 40,
      color: def.color,
      sprite: def.sprite,
      xp: def.xp || 200,
      attackCd: 0, stun: 0, slowT: 0, slowAmt: 0, slowMul: 1,
      accuracyT: 0, accuracyPenalty: 0, blindT: 0, acquireT: 0,
      buffT: 0, buffDamage: 1, buffSpeed: 1, buffArmour: 0,
      flash: 0, phase: Math.random() * U.TAU, dead: false,
      // pattern state
      actTimer: U.rand(1.2, 2.0),
      acting: 0,
      moveTimer: 0,
      facing: 0,
      enraged: false,
      parts: []
    };

    /* Destructible subsystems, spawned as REAL ENTITIES in the enemy list.
     *
     * This is the whole trick: because a speaker stack is an ordinary enemy
     * with `bossPart` set, every weapon, aura, zone and ally already damages
     * it, autoplay already sees it, and collision already works - none of them
     * needed a single line about bosses. The alternative (parts as plain data
     * hanging off the boss) would have meant threading hit positions through
     * every weapon in the game. */
    var rows = def.parts || [];
    for (var i = 0; i < rows.length; i++) {
      var pr = rows[i];
      var part = {
        uid: uidCounter++,
        type: bossId + '_' + pr.id,
        def: {
          id: pr.id, ai: 'boss_part', radius: pr.radius,
          knockbackResist: 1, damage: 0, hp: pr.hp, speed: 0, xp: 0,
          color: '#7fb0e8', sprite: pr.kind === 'amp' ? 'part_amp' : 'part_relay'
        },
        bossPart: true,
        partKind: pr.kind,
        owner: e,
        ox: pr.offset[0], oy: pr.offset[1],
        x: x + pr.offset[0], y: y + pr.offset[1],
        vx: 0, vy: 0,
        radius: pr.radius,
        hp: pr.hp * hpMul, maxHp: pr.hp * hpMul,
        damage: 0,                 // subsystems do not attack
        speed: 0, speedMul: 1, mass: 999,
        color: '#7fb0e8',
        sprite: pr.kind === 'amp' ? 'part_amp' : 'part_relay',
        xp: 0,
        attackCd: 0, stun: 0, slowT: 0, slowAmt: 0, slowMul: 1,
        accuracyT: 0, accuracyPenalty: 0, blindT: 0, acquireT: 0,
        buffT: 0, buffDamage: 1, buffSpeed: 1, buffArmour: 0,
        flash: 0, phase: Math.random() * U.TAU, dead: false
      };
      e.parts.push(part);
      this.enemies.push(part);
    }

    this.enemies.push(e);
    this.boss = e;
    this.stats.bossesSpawned++;
    this.bossBanner = CONFIG.bossIntro.bannerTime;
    this.shake = Math.min(16, this.shake + 10);
    this.sfx('bossarrive');
    if (global.Audio2 && Audio2.onEvent) Audio2.onEvent('boss', this);
    return e;
  };

  /* Are any parts of `kind` still standing? The AI asks this instead of
   * tracking flags, so destroying a part takes effect on the very next tick. */
  Game.prototype.livingParts = function (e, kind) {
    var n = 0;
    if (!e.parts) return 0;
    for (var i = 0; i < e.parts.length; i++) {
      if (e.parts[i].dead) continue;
      // parts are entities: the kind lives on `partKind`, not `kind`
      if (kind && e.parts[i].partKind !== kind) continue;
      n++;
    }
    return n;
  };

  Game.prototype.partDown = function (part) {
    var e = part.owner;
    this.burst(part.x, part.y, 22, '#9fd0ff', 220);
    this.shake = Math.min(13, this.shake + 6);
    this.sfx('partdown');
    var label = part.partKind === 'amp' ? 'AMPLIFICATION DOWN' : 'RELAY DOWN';
    this.floater(part.x, part.y - 26, label, '#ffd47a', 13);
    if (!e || e.dead) return;
    /* Last subsystem down: it can no longer do the thing it exists to do, so
     * it comes at you instead. A boss with nothing left to do is not a fight. */
    if (this.livingParts(e) === 0 && !e.enraged) {
      e.enraged = true;
      e.speed = e.def.enragedSpeed || e.speed * 2.4;
      e.damage = e.def.enragedDamage || e.damage * 1.4;
      this.floater(e.x, e.y - 50, 'ENRAGED', '#ff5a4a', 15);
      this.shake = Math.min(16, this.shake + 8);
      this.sfx('enrage');
    }
  };

  Game.prototype.bossDown = function (e) {
    this.stats.bossesDefeated++;
    this.boss = null;
    this.bossDefeatedThisStage = true;
    // surviving subsystems go with it
    for (var i = 0; i < (e.parts || []).length; i++) {
      var pt = e.parts[i];
      if (!pt.dead) { pt.dead = true; this.burst(pt.x, pt.y, 10, '#9fd0ff', 160); }
    }
    this.burst(e.x, e.y, 56, '#ffd47a', 300);
    this.shake = Math.min(20, this.shake + 14);
    this.sfx('bossdown');
    if (global.Audio2 && Audio2.onEvent) Audio2.onEvent('bossdown', this);

    var st = this.stageDef() || {};
    var g = this;
    if (st.final) {
      // the run is completable, and this is where it completes
      this.stats.stagesCleared++;
      this.schedule(1.2, function () { g.end('victory'); });
      this.floater(e.x, e.y - 60, 'THEY DO NOT PASS', '#ffd47a', 18);
      return;
    }
    this.stats.stagesCleared++;
    this.floater(e.x, e.y - 60, 'DISTRICT CLEARED', '#ffd47a', 16);
    // a breather, a chest, then the next district
    this.spawnChest(e.x + 30, e.y);
    this.schedule(CONFIG.bossIntro.clearPause, function () { g.advanceStage(); });
  };

  Game.prototype.advanceStage = function () {
    if (this.stage >= (CONFIG.stages || []).length) return;
    this.stage++;
    this.stageStart = this.elapsed;
    this.bossDefeatedThisStage = false;
    this.stageBanner = CONFIG.bossIntro.stageBannerTime;
    this.waveIndex = 0;
    this.sfx('stage');
    if (global.Audio2 && Audio2.onEvent) Audio2.onEvent('stage', this);
  };

  Game.prototype.nearestEnemy = function (x, y, maxDist) {
    var lim = maxDist === undefined ? Infinity : maxDist * maxDist;
    var best = null, bestScore = Infinity;
    /* Boss subsystems are scored as if closer than they are, so auto-targeting
     * weapons (Brick, Chain, Flare) put shots into the amplification instead of
     * the endless stream of adds it is producing. The range cap is still tested
     * against TRUE distance - the bias picks between candidates, it does not
     * extend anything's reach. */
    var partBias = 0.36;
    for (var i = 0; i < this.enemies.length; i++) {
      var e = this.enemies[i];
      if (e.dead) continue;
      var d2 = U.dist2(x, y, e.x, e.y);
      if (d2 > lim) continue;
      var score = e.bossPart ? d2 * partBias : d2;
      if (score < bestScore) { bestScore = score; best = e; }
    }
    return best;
  };

  /* The n nearest hostiles, closest first. Used by every auto-targeting
   * weapon, so it is written once here rather than per family. */
  Game.prototype.nearestEnemies = function (x, y, n, maxDist) {
    var lim = maxDist === undefined ? Infinity : maxDist * maxDist;
    var found = [];
    for (var i = 0; i < this.enemies.length; i++) {
      var e = this.enemies[i];
      if (e.dead) continue;
      var d2 = U.dist2(x, y, e.x, e.y);
      if (d2 > lim) continue;
      found.push({ e: e, d: d2 });
    }
    found.sort(function (a, b) { return a.d - b.d; });
    var out = [];
    for (i = 0; i < found.length && i < n; i++) out.push(found[i].e);
    return out;
  };

  Game.prototype.updateWeapons = function (dt) {
    for (var i = 0; i < this.weapons.length; i++) WEAPONS.update(this.weapons[i], this, dt);
  };

  Game.prototype.updateEnemies = function (dt) {
    var p = this.player;
    var list = this.enemies;
    var i, e;

    for (i = list.length - 1; i >= 0; i--) {
      e = list[i];
      if (e.dead) { list.splice(i, 1); continue; }

      if (e.flash > 0) e.flash -= dt;
      /* Timed status effects. Every one is a multiplier or flag that the AI
       * and damage code read; nothing here knows which weapon caused it. */
      if (e.slowT > 0) {
        e.slowT -= dt;
        e.slowMul = 1 - e.slowAmt;
      } else {
        e.slowMul = 1;
        e.slowAmt = 0;
      }
      if (e.accuracyT > 0) e.accuracyT -= dt; else e.accuracyPenalty = 0;
      if (e.blindT > 0) e.blindT -= dt;
      if (e.allyHitCd > 0) e.allyHitCd -= dt;
      if (e.revealFlash > 0) e.revealFlash -= dt;
      if (e.buffT > 0) {
        e.buffT -= dt;
      } else {
        e.buffDamage = 1; e.buffSpeed = 1; e.buffArmour = 0;
      }
      // the Suit's buff feeds straight into the same speed multiplier chain
      e.slowMul *= (e.buffT > 0 ? e.buffSpeed : 1);

      if (e.stun > 0) {
        e.stun -= dt;
        e.vx *= Math.pow(0.02, dt);
        e.vy *= Math.pow(0.02, dt);
      } else if (e.bossPart) {
        /* Subsystems ride their podium. They are damageable and targetable but
         * are never stunned, blinded or knocked out of formation - a speaker
         * stack drifting away from the boss it belongs to reads as a bug. */
        ENEMY_AI.boss_part(e, this, dt);
      } else if (e.acquireT > 0) {
        /* Black bloc mask: they have not picked you out yet. Newly spawned
         * hostiles idle for `mods.acquireDelay` seconds before their AI
         * engages. Generic - it gates AI dispatch, so it applies to every
         * archetype including ones added later. */
        e.acquireT -= dt;
        e.vx *= Math.pow(0.4, dt);
        e.vy *= Math.pow(0.4, dt);
      } else if (e.blindT > 0) {
        /* Blinded by smoke: it has lost the player entirely. It commits to a
         * heading picked when it lost sight - deliberately NOT its heading at
         * that moment, since that one points straight at the player and would
         * make blindness nearly free. Generic: applies to every archetype
         * without any of them knowing that smoke exists. */
        if (e.blindWander === undefined) {
          e.blindWander = Math.random() * U.TAU;
          e.vx *= 0.2; e.vy *= 0.2;              // lose momentum on the turn
        }
        e.blindWander += U.rand(-1, 1) * dt * 1.6;
        var bsp = e.speed * e.speedMul * e.slowMul * 0.5;
        e.vx += (Math.cos(e.blindWander) * bsp - e.vx) * Math.min(1, dt * 3);
        e.vy += (Math.sin(e.blindWander) * bsp - e.vy) * Math.min(1, dt * 3);
      } else {
        e.blindWander = undefined;
        /* A rally order from Die Funktionärin overrides normal behaviour for a
         * couple of seconds: the enemy moves to the flanking position it was
         * given. Handled here rather than inside `chase`, so her orders work on
         * every archetype - including any added later. */
        if (e.rallyT > 0) {
          e.rallyT -= dt;
          var rdx = e.rallyX - e.x, rdy = e.rallyY - e.y;
          var rd = Math.hypot(rdx, rdy) || 1;
          if (rd < 26) {
            e.rallyT = 0;
          } else {
            var rsp = e.speed * e.speedMul * e.slowMul * 1.25;
            e.vx += ((rdx / rd) * rsp - e.vx) * Math.min(1, dt * 7);
            e.vy += ((rdy / rd) * rsp - e.vy) * Math.min(1, dt * 7);
          }
        }
        if (!(e.rallyT > 0)) {
          var ai = ENEMY_AI[e.def.ai] || ENEMY_AI.chase;
          ai(e, this, dt);
        }
      }

      // knockback decay
      e.vx *= Math.pow(0.16, dt);
      e.vy *= Math.pow(0.16, dt);
      if (!e.bossPart) {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.x = U.clamp(e.x, 8, this.world.w - 8);
        e.y = U.clamp(e.y, 8, this.world.h - 8);
      }

      // contact damage (subsystems have none: they are equipment, not fighters)
      if (e.attackCd > 0) e.attackCd -= dt;
      if (e.bossPart) continue;
      var rr = e.radius + p.radius;
      var d2 = U.dist2(e.x, e.y, p.x, p.y);
      if (d2 < rr * rr) {
        var d = Math.sqrt(d2) || 1;
        var nx = (e.x - p.x) / d, ny = (e.y - p.y) / d;

        if (e.def.solid) {
          /* Blockade: it does not attack on touch, it OBSTRUCTS. The player is
           * pushed out of it rather than the other way round, which is what
           * makes a kettle constrain movement instead of just hurting. */
          var overlap = rr - d;
          p.x -= nx * overlap;
          p.y -= ny * overlap;
          p.x = U.clamp(p.x, p.radius, this.world.w - p.radius);
          p.y = U.clamp(p.y, p.radius, this.world.h - p.radius);
          // kill inward velocity so the player does not vibrate against it
          var into = p.vx * nx + p.vy * ny;
          if (into > 0) { p.vx -= nx * into; p.vy -= ny * into; }
          if (e.def.damage > 0 && e.attackCd <= 0) {
            e.attackCd = e.def.attackCd || 1.0;
            this.hurtPlayer(e.damage * (e.buffT > 0 ? e.buffDamage : 1), e);
          }
        } else {
          if (e.def.damage > 0 && e.attackCd <= 0) {
            e.attackCd = e.def.attackCd || 0.7;
            this.hurtPlayer(e.damage * (e.buffT > 0 ? e.buffDamage : 1), e);
          }
          // push apart so they do not stack inside the player
          var push = (rr - d) * 0.5;
          e.x += nx * push; e.y += ny * push;
        }
      }
    }

    this.separate(dt);
  };

  /* Cheap uniform-grid separation so the mob does not collapse into a point. */
  Game.prototype.separate = function (dt) {
    var list = this.enemies;
    var n = list.length;
    if (n < 2) return;
    var cell = 34;
    var grid = Object.create(null);
    var i, e, key;
    for (i = 0; i < n; i++) {
      e = list[i];
      key = ((e.x / cell) | 0) + ',' + ((e.y / cell) | 0);
      (grid[key] || (grid[key] = [])).push(e);
    }
    for (i = 0; i < n; i++) {
      e = list[i];
      var cx = (e.x / cell) | 0, cy = (e.y / cell) | 0;
      for (var ox = -1; ox <= 1; ox++) {
        for (var oy = -1; oy <= 1; oy++) {
          var bucket = grid[(cx + ox) + ',' + (cy + oy)];
          if (!bucket) continue;
          for (var j = 0; j < bucket.length; j++) {
            var o = bucket[j];
            if (o === e) continue;
            var dx = o.x - e.x, dy = o.y - e.y;
            var rr = e.radius + o.radius;
            var d2 = dx * dx + dy * dy;
            if (d2 >= rr * rr || d2 < 1e-4) continue;
            var d = Math.sqrt(d2);
            var push = (rr - d) * 0.42;
            var nx = dx / d, ny = dy / d;
            var em = e.mass || 1, om = o.mass || 1, tot = em + om;
            e.x -= nx * push * (om / tot); e.y -= ny * push * (om / tot);
            o.x += nx * push * (em / tot); o.y += ny * push * (em / tot);
          }
        }
      }
    }
  };

  Game.prototype.updateEffects = function (dt) {
    for (var i = this.effects.length - 1; i >= 0; i--) {
      var e = this.effects[i];
      e.update(dt, this);
      if (e.dead) this.effects.splice(i, 1);
    }
  };

  Game.prototype.updatePickups = function (dt) {
    var p = this.player;
    var R = p.pickupRadius * (this.mods.magnet || 1);
    var R2 = R * R;
    for (var i = this.pickups.length - 1; i >= 0; i--) {
      var k = this.pickups[i];
      k.life += dt;
      var d2 = U.dist2(k.x, k.y, p.x, p.y);
      if (d2 < R2) {
        var d = Math.sqrt(d2) || 1;
        var pull = CONFIG.player.magnetSpeed * (1 - d / R) + 90;
        k.vx += ((p.x - k.x) / d) * pull * dt * 6;
        k.vy += ((p.y - k.y) / d) * pull * dt * 6;
      }
      k.vx *= Math.pow(0.08, dt);
      k.vy *= Math.pow(0.08, dt);
      k.x += k.vx * dt;
      k.y += k.vy * dt;
      var rr = p.radius + k.radius + 3;
      if (d2 < rr * rr) {
        this.pickups.splice(i, 1);
        if (k.kind === 'xp') { this.gainXp(k.value); this.sfx('pickup'); this.pickupFx(k.x, k.y, k.color); }
      }
    }
  };

  /* Every shake and every hit-stop goes through these, so the whole game's
   * feel is tunable from CONFIG.fx rather than from 20 scattered constants. */
  Game.prototype.addShake = function (kind, mul) {
    var f = CONFIG.fx;
    var amt = (f.shake[kind] !== undefined ? f.shake[kind] : kind) || 0;
    this.shake = Math.min(f.shake.max, this.shake + amt * (mul || 1) * f.shakeScale);
  };

  Game.prototype.addHitStop = function (kind, mul) {
    var f = CONFIG.fx;
    var amt = (f.hitStop[kind] !== undefined ? f.hitStop[kind] : kind) || 0;
    this.hitStop = Math.min(f.hitStop.max, this.hitStop + amt * (mul || 1) * f.hitStopScale);
  };

  Game.prototype.updateFx = function (dt) {
    var i;
    for (i = this.floaters.length - 1; i >= 0; i--) {
      var f = this.floaters[i];
      f.life += dt;
      f.y += f.vy * dt;
      f.x += (f.vx || 0) * dt;
      f.vy *= Math.pow(0.2, dt);
      if (f.life >= f.ttl) this.floaters.splice(i, 1);
    }
    for (i = this.particles.length - 1; i >= 0; i--) {
      var pt = this.particles[i];
      pt.life += dt;
      /* Rings do not travel; they expand in place. Everything else integrates
       * with its own drag and gravity, which is what separates a light spark
       * from a lump of tumbling debris. */
      if (pt.kind !== 'ring') {
        pt.x += pt.vx * dt; pt.y += pt.vy * dt;
        var d = Math.pow(pt.drag, dt);
        pt.vx *= d; pt.vy *= d;
        pt.vy += (pt.grav || 60) * dt;
        if (pt.spin) pt.rot += pt.spin * dt;
      }
      if (pt.life >= pt.ttl) this.particles.splice(i, 1);
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 26);
  };

  Game.prototype.updateCamera = function (dt) {
    var p = this.player;
    var tx = U.clamp(p.x, this.view.w / 2, this.world.w - this.view.w / 2);
    var ty = U.clamp(p.y, this.view.h / 2, this.world.h - this.view.h / 2);
    if (this.view.w >= this.world.w) tx = this.world.w / 2;
    if (this.view.h >= this.world.h) ty = this.world.h / 2;
    var k = Math.min(1, dt * 9);
    this.camera.x += (tx - this.camera.x) * k;
    this.camera.y += (ty - this.camera.y) * k;
  };

  Game.prototype.snapCamera = function () {
    if (!this.player) return;
    this.camera.x = U.clamp(this.player.x, this.view.w / 2, this.world.w - this.view.w / 2);
    this.camera.y = U.clamp(this.player.y, this.view.h / 2, this.world.h - this.view.h / 2);
  };

  /* ------------------------------------------------------- state contract */

  Game.prototype.publish = function () {
    var p = this.player;
    var names = [];
    var weaponLevels = {};
    for (var i = 0; i < this.weapons.length; i++) {
      names.push(this.weapons[i].name);
      weaponLevels[this.weapons[i].id] = this.weapons[i].level;
    }
    var passiveNames = [];
    var passiveLevels = {};
    for (i = 0; i < this.passives.length; i++) {
      passiveNames.push(this.passives[i].name);
      passiveLevels[this.passives[i].id] = this.passives[i].level;
    }

    // nipster accounting: hidden ones are in the crowd, revealed ones are alive
    var hidden = 0;
    for (i = 0; i < this.bystanders.length; i++) if (this.bystanders[i].hiddenNipster) hidden++;
    var revealedAlive = 0;
    var hostileCount = 0;
    for (i = 0; i < this.enemies.length; i++) {
      var en = this.enemies[i];
      if (en.type === 'nipster') revealedAlive++;
      // subsystems are targets, not hostiles: they never attack anything
      if (!en.bossPart) hostileCount++;
    }
    var stDef = this.stageDef() || {};

    global.__state = {
      mode: this.mode,
      alive: this.mode === 'running' && !!p && p.hp > 0,
      kills: this.kills,
      level: this.level,
      elapsed: Math.round(this.elapsed * 1000) / 1000,
      weapons: names,
      enemies: hostileCount,
      player: { x: p ? Math.round(p.x * 100) / 100 : 0, y: p ? Math.round(p.y * 100) / 100 : 0 },
      autoplay: !!this.autoplayOn,
      audio: (global.Audio2 && Audio2.status) ? Audio2.status() : { playing: false, muted: false },
      passives: passiveNames,
      evolutions: this.evolutions.slice(),
      bystanders: this.bystanders.length,
      nipsters: { hidden: hidden, revealed: revealedAlive },
      bosses: { spawned: this.stats.bossesSpawned, defeated: this.stats.bossesDefeated },
      stage: this.stage,
      ended: this.mode === 'ended' ? (this.ended || 'death') : false,
      // extra, non-contract diagnostics
      allies: this.allies.length,
      hp: p ? Math.round(p.hp) : 0,
      maxHp: p ? Math.round(p.maxHp) : 0,
      xp: this.xp,
      xpNext: this.xpNext,
      paused: this.paused,
      choosing: !!this.pendingOptions,
      nipstersRevealedTotal: this.stats.nipstersRevealed,
      convertedTotal: this.stats.converted,
      recruitedTotal: this.stats.recruited,
      chests: this.chests.length,
      chestsTotal: this.stats.chests,
      bankedChests: this.bankedChests,
      elites: this.countElites(),
      elitesTotal: this.stats.elites,
      evolutionsReady: this.availableEvolutions().length,
      stageName: stDef.name || '',
      stageCount: (CONFIG.stages || []).length,
      stageElapsed: Math.round(this.stageElapsed() * 100) / 100,
      stageDuration: stDef.duration || 0,
      stagesCleared: this.stats.stagesCleared,
      bossActive: !!(this.boss && !this.boss.dead),
      bossIncoming: !!this.bossPending,
      boss: (this.boss && !this.boss.dead) ? {
        id: this.boss.type,
        name: this.boss.def.name,
        hp: Math.round(this.boss.hp),
        maxHp: Math.round(this.boss.maxHp),
        enraged: !!this.boss.enraged,
        parts: this.livingParts(this.boss),
        partsTotal: (this.boss.def.parts || []).length
      } : null,
      damageTaken: Math.round(this.stats.damageTaken),
      passiveLevels: passiveLevels,
      weaponLevels: weaponLevels
    };
  };

  global.ENEMY_AI = ENEMY_AI;
  global.Game = Game;
  global.STEP = STEP;
})(window);
