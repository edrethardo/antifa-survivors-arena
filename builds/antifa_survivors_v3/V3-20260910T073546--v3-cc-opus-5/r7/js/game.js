/* game.js -- the run: state machine, fixed-step simulation, UI wiring. */
(function (root) {
  'use strict';

  var U = root.U, CONFIG = root.CONFIG, Entities = root.Entities,
      Weapons = root.Weapons, Spawner = root.Spawner, Upgrades = root.Upgrades,
      Autoplay = root.Autoplay, Render = root.Render, Input = root.Input,
      AudioSys = root.AudioSys;

  var _solidBuf = [];

  var START_KEYS = ['Enter', 'NumpadEnter', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD',
                    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

  var Game = {
    /* ---------------------------------------------------------- setup */
    init: function (canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.view = { w: 320, h: 480, dpr: 1, safeTop: 0, safeBottom: 0 };
      this.time = 0;
      this.enemyGrid = new U.Grid(48);
      this._scratch = [];

      /* safe-area probe -- iPhone notch/home indicator, read from CSS env() */
      this.probe = document.createElement('div');
      this.probe.style.cssText =
        'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
        'padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);';
      document.body.appendChild(this.probe);

      var params = new URLSearchParams(root.location.search);
      var ap = params.get('autoplay');
      this.autoplayRequested = (ap === '1' || ap === 'true');
      this.seed = parseInt(params.get('seed') || '', 10);
      if (!isFinite(this.seed)) this.seed = (Date.now() ^ 0x9e3779b9) >>> 0;

      Input.init(canvas);
      this.resize();
      root.addEventListener('resize', this.resize.bind(this));
      root.addEventListener('orientationchange', this.resize.bind(this));

      this.toTitle();

      if (this.autoplayRequested) AudioSys.unlock();
      AudioSys.playMusic('title');
    },

    resize: function () {
      var c = this.canvas;
      var w = Math.max(1, c.clientWidth || root.innerWidth);
      var h = Math.max(1, c.clientHeight || root.innerHeight);
      var dpr = Math.min(root.devicePixelRatio || 1, 2);
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.view.w = w; this.view.h = h; this.view.dpr = dpr;

      var cs = root.getComputedStyle(this.probe);
      this.view.safeTop = parseFloat(cs.paddingTop) || 0;
      this.view.safeBottom = parseFloat(cs.paddingBottom) || 0;

      /* Scale by AREA, not by the smaller axis: a desktop window and a phone
         in portrait then show the same amount of world, so enemy density and
         weapon reach mean the same thing on both. */
      this.scale = U.clamp(Math.sqrt((w * h) / (520 * 900)), 0.7, 2.4);
      /* visible world half-extents; enemies spawn just outside this rectangle
         so they arrive from every direction at the same distance off-screen */
      this.viewHalfW = w * 0.5 / this.scale;
      this.viewHalfH = h * 0.5 / this.scale;
      this.spawnMargin = 46;
      this.spawnR = Math.max(this.viewHalfW, this.viewHalfH) + this.spawnMargin;
      var far = this.spawnR * 2.1;
      this.despawnR2 = far * far;
    },

    /* ---------------------------------------------------------- state */
    toTitle: function () {
      this.mode = 'title';
      this.ended = false;
      this.titleT = 0;
      this.autoplay = this.autoplayRequested;
      this.resetRun();
      AudioSys.playMusic('title');
    },

    resetRun: function () {
      this.rng = U.makeRng(this.seed = (this.seed * 1664525 + 1013904223) >>> 0);
      this.player = Entities.makePlayer(this);
      this.enemies = [];
      this.allies = [];
      this.bystanders = [];
      this.gems = [];
      this.chests = [];
      this.particles = [];
      this.floaters = [];
      this.effects = [];
      this.timers = [];
      this.weapons = [];
      this.passives = [];
      this.weaponSlots = 6;
      this.passiveSlots = 6;
      this.upgradeCounts = {};
      this.takenUpgrades = [];
      this.kills = 0;
      this.level = 1;
      this.xp = 0;
      this.elapsed = 0;
      this.queuedLevelUps = 0;
      this.pending = null;
      this.cardHover = -1;
      this.cardTimer = 0;
      this.shake = 0;
      this.damageTaken = 0;
      this.enemiesSpawned = 0;
      this.enemiesDespawned = 0;
      this.converted = 0;      // bystanders the nipster turned against you
      this.won = 0;            // of theirs who came over to your side
      this.elitesKilled = 0;
      this.chestsOpened = 0;
      this.evolutions = [];    // names of the evolved weapons now held
      /* districts: which one we are in, how long we have been in it, and
         what is standing between us and the next one */
      this.stageIndex = 0;
      this.stageT = 0;
      this.bossSpawned = false;
      this.bossList = [];      // the boss entities of the current district
      this.bossAlive = false;
      this.bossesKilled = 0;
      this.stagesCleared = 0;
      this.victory = false;
      this.banner = null;      // district / boss card, briefly over the world
      this.bossCall = null;    // the last order a boss shouted
      this.aimOverride = null;
      this.endedAt = 0;
      this.cam = { x: 0, y: 0 };

      for (var i = 0; i < CONFIG.player.startWeapons.length; i++) {
        Weapons.add(this, CONFIG.player.startWeapons[i]);
      }
      Spawner.reset();
      Autoplay.reset();
    },

    startRun: function () {
      this.resetRun();
      this.mode = 'running';
      this.ended = false;
      var st = this.stage();
      this.banner = { name: st.name, sub: st.sub, t: 3.0, kind: 'district' };
      AudioSys.unlock();
      AudioSys.playMusic('run');
      AudioSys.event('start');
    },

    /* ------------------------------------------------------- districts */
    stage: function () {
      return CONFIG.stages[U.clamp(this.stageIndex, 0, CONFIG.stages.length - 1)];
    },

    /* The whole stage machine: run the district clock, put the boss on the
       field when it is due, and let killEnemy tell us when it is over. */
    updateStage: function (dt) {
      var st = this.stage();
      this.stageT += dt;

      if (this.banner) { this.banner.t -= dt; if (this.banner.t <= 0) this.banner = null; }
      if (this.bossCall) { this.bossCall.t -= dt; if (this.bossCall.t <= 0) this.bossCall = null; }

      if (!this.bossSpawned && this.stageT >= st.bossAt) this.spawnStageBoss(st);

      /* the live-boss flag is read back off the enemy list, never assumed */
      var live = 0;
      for (var i = 0; i < this.bossList.length; i++) if (!this.bossList[i].dead) live++;
      this.bossAlive = live > 0;
    },

    spawnStageBoss: function (st) {
      this.bossSpawned = true;
      this.bossList = [];
      var ids = st.boss || [];
      var r = Math.max(this.viewHalfW, this.viewHalfH) * 0.72;
      var base = this.rng() * U.TAU;
      var names = [];
      for (var i = 0; i < ids.length; i++) {
        var a = base + (i / Math.max(1, ids.length)) * U.TAU;
        var b = Entities.spawnBoss(this, ids[i],
          this.player.x + Math.cos(a) * r, this.player.y + Math.sin(a) * r);
        if (!b) continue;
        this.bossList.push(b);
        names.push(b.def.name.toUpperCase());
      }
      if (!this.bossList.length) return;
      this.bossAlive = true;
      this.banner = { name: names.join('   &   '), sub: 'HOLD THE STREET', t: 3.2, kind: 'boss' };
      this.shake = Math.min(12, this.shake + 9);
      AudioSys.event('boss_in');
      AudioSys.playMusic('boss');
    },

    /* called from Entities.killEnemy: any row with `boss: true` routes here */
    onBossKilled: function (e) {
      this.bossesKilled++;
      var live = 0;
      for (var i = 0; i < this.bossList.length; i++) if (!this.bossList[i].dead) live++;
      if (live > 0) return;                 // the other one is still standing
      this.clearStage();
    },

    clearStage: function () {
      var cfg = CONFIG.stageClear;
      this.stagesCleared++;
      var last = this.stageIndex >= CONFIG.stages.length - 1;
      if (last || this.stage().final) { this.onVictory(); return; }

      this.stageIndex++;
      this.stageT = 0;
      this.bossSpawned = false;
      this.bossAlive = false;
      this.bossList = [];
      Spawner.reset();
      var next = this.stage();
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + cfg.heal);
      this.banner = { name: next.name, sub: next.sub, t: cfg.banner, kind: 'district' };
      this.floaters.push(Entities.makeFloater(this.player.x, this.player.y - 34,
        'DISTRICT CLEARED', '#f0d43a', 2.2));
      AudioSys.event('stage');
      AudioSys.playMusic('run');
    },

    onVictory: function () {
      if (this.mode !== 'running') return;
      this.mode = 'ended';
      this.ended = 'victory';
      this.victory = true;
      this.endedAt = this.time;
      this.pending = null;
      this.queuedLevelUps = 0;
      this.bossAlive = false;
      this.shake = 14;
      AudioSys.event('victory');
      AudioSys.playMusic('victory');
    },

    onPlayerDeath: function () {
      if (this.mode !== 'running') return;
      this.player.dead = true;
      this.mode = 'ended';
      this.ended = 'death';
      this.endedAt = this.time;
      this.pending = null;
      this.shake = 12;
      AudioSys.event('death');
      AudioSys.playMusic('gameover');
    },

    /* helpers used by the systems ------------------------------------- */
    after: function (delay, fn) {
      if (delay <= 0) { fn(); return; }
      this.timers.push({ t: delay, fn: fn });
    },

    rebuildGrid: function () {
      this.enemyGrid.clear();
      for (var i = 0; i < this.enemies.length; i++) this.enemyGrid.insert(this.enemies[i]);
    },

    /* Kettles (def.solid) are bodies, not decoration: they physically hold the
       player back. Resolve the overlap mostly on the player's side, a little on
       theirs, so a ring of them pens you in but never traps you in geometry. */
    resolveSolids: function () {
      var p = this.player;
      var list = this.enemyGrid.query(p.x, p.y, 64, _solidBuf);
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (e.dead || !e.def.solid) continue;
        var dx = p.x - e.x, dy = p.y - e.y;
        var d = U.len(dx, dy);
        var min = p.radius + e.radius;
        if (d >= min) continue;
        if (d < 0.001) { dx = 1; dy = 0; d = 1; }
        var ux = dx / d, uy = dy / d, push = min - d;
        p.x += ux * push * 0.86;
        p.y += uy * push * 0.86;
        e.x -= ux * push * 0.14;
        e.y -= uy * push * 0.14;
      }
    },

    /* a gem going in should register even in a crowd */
    spawnPickupSpark: function (x, y) {
      var n = CONFIG.feel.pickupParticles;
      if (!n || this.particles.length > 300) return;
      for (var i = 0; i < n; i++) {
        var a = Math.random() * U.TAU, s = 30 + Math.random() * 70;
        this.particles.push(Entities.makeParticle(x, y,
          Math.cos(a) * s, Math.sin(a) * s - 40,
          0.20 + Math.random() * 0.16, '#7fe0a0', 1.5));
      }
    },

    spawnHitSpark: function (x, y, dx, dy) {
      if (this.particles.length > 320) return;
      var d = U.len(dx, dy) || 1;
      for (var i = 0; i < 2; i++) {
        this.particles.push(Entities.makeParticle(
          x, y - 4,
          dx / d * (40 + Math.random() * 60) + (Math.random() - 0.5) * 40,
          dy / d * (40 + Math.random() * 60) + (Math.random() - 0.5) * 40,
          0.16 + Math.random() * 0.12, '#ffffff', 1.6));
      }
    },

    addPassive: function (id) {
      var def = CONFIG.passiveById[id];
      if (!def) return;
      var have = null;
      for (var i = 0; i < this.passives.length; i++) if (this.passives[i].id === id) have = this.passives[i];
      if (have) {
        if (have.level >= (def.max || 1)) return;      // already at its cap
        have.level++;
      } else {
        if (this.passives.length >= this.passiveSlots) return;
        this.passives.push({ id: id, def: def, name: def.name, level: 1 });
      }
      if (def.apply) def.apply(this);
    },

    gainXp: function (n) {
      this.xp += n;
      var need = CONFIG.xp.curve(this.level);
      while (this.xp >= need) {
        this.xp -= need;
        this.level++;
        this.queuedLevelUps++;
        need = CONFIG.xp.curve(this.level);
      }
    },

    openLevelUp: function () {
      this.pending = Upgrades.roll(this, CONFIG.xp.choices);
      this.cardHover = -1;
      this.cardTimer = 0;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 2);
      AudioSys.event('levelup');
    },

    chooseCard: function (i) {
      if (!this.pending || i < 0 || i >= this.pending.length) return;
      Upgrades.apply(this, this.pending[i]);
      this.pending = null;
      this.queuedLevelUps = Math.max(0, this.queuedLevelUps - 1);
      AudioSys.event('pick');
    },

    /* ----------------------------------------------------------- input */
    hit: function (r, t) {
      return r && t.x >= r.x && t.x <= r.x + r.w && t.y >= r.y && t.y <= r.y + r.h;
    },

    handleUi: function (dt) {
      var i, t;
      var L = Render.computeLayout(this, this.view);

      if (Input.just('KeyM')) { AudioSys.toggleMute(); }

      var taps = Input.taps;
      var free = [];
      for (i = 0; i < taps.length; i++) {
        t = taps[i];
        if (this.hit(L.mute, t)) {
          AudioSys.toggleMute();
          Input.cancelJoy(t.id);
          continue;
        }
        free.push(t);
      }

      if (this.pending) {
        for (i = 0; i < free.length; i++) {
          for (var c = 0; c < L.cards.length; c++) {
            if (this.hit(L.cards[c], free[i])) {
              Input.cancelJoy(free[i].id);
              this.chooseCard(c);
              return;
            }
          }
        }
        if (Input.just('Digit1')) return this.chooseCard(0);
        if (Input.just('Digit2')) return this.chooseCard(1);
        if (Input.just('Digit3')) return this.chooseCard(2);
        return;
      }

      if (this.mode === 'title') {
        if (free.length || Input.anyJust(START_KEYS)) {
          AudioSys.unlock();
          this.autoplay = this.autoplayRequested;
          this.startRun();
          for (i = 0; i < free.length; i++) Input.cancelJoy(free[i].id);
        }
        return;
      }

      if (this.mode === 'ended') {
        if (this.time - this.endedAt < 0.6) return;
        if (free.length || Input.anyJust(START_KEYS)) {
          AudioSys.unlock();
          for (i = 0; i < free.length; i++) Input.cancelJoy(free[i].id);
          this.startRun();
        }
      }
    },

    /* ------------------------------------------------------ simulation */
    update: function (dt) {
      this.time += dt;
      AudioSys.update(dt, this);

      this.handleUi(dt);

      if (this.mode === 'title') {
        this.titleT += dt;
        /* ?autoplay=1 : show the title, then start the run by itself */
        if (this.autoplayRequested && this.titleT > 0.5) {
          this.autoplay = true;
          this.startRun();
        }
        return;
      }

      if (this.mode === 'ended') {
        this.decay(dt);
        /* unattended runs restart themselves so measurement can continue */
        var hold = this.ended === 'victory' ? 7.0 : 3.0;
        if (this.autoplay && this.time - this.endedAt > hold) this.toTitle();
        return;
      }

      /* --- level-up pauses the simulation ---------------------------- */
      if (this.pending) {
        this.cardTimer += dt;
        if (this.autoplay && this.cardTimer > 0.45) {
          this.chooseCard(Autoplay.chooseCard(this, this.pending));
        }
        this.decay(dt);
        return;
      }
      if (this.queuedLevelUps > 0) { this.openLevelUp(); return; }

      this.elapsed += dt;
      this.updateStage(dt);

      /* --- player ---------------------------------------------------- */
      var p = this.player;
      var ax = this.autoplay ? Autoplay.think(this, dt) : Input.axis();
      if (!this.autoplay) this.aimOverride = null;

      Entities.updateStatus(p, dt);
      var spd = p.speed * p.mods.moveSpeed * Entities.statusMul(p, 'speedMul');
      p.vx = ax.x * spd; p.vy = ax.y * spd;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.moving = (ax.x !== 0 || ax.y !== 0);
      if (p.moving) {
        p.walkPhase += dt * 9;
        var l = U.len(ax.x, ax.y) || 1;
        p.facing.x = ax.x / l; p.facing.y = ax.y / l;
      }
      if (this.aimOverride) { p.facing.x = this.aimOverride.x; p.facing.y = this.aimOverride.y; }
      p.facingAngle = Math.atan2(p.facing.y, p.facing.x);

      if (p.iframes > 0) p.iframes -= dt;
      if (p.hurtFlash > 0) p.hurtFlash -= dt;
      if (p.regen > 0) p.hp = Math.min(p.maxHp, p.hp + p.regen * dt);

      /* --- world ----------------------------------------------------- */
      Entities.updateBystanders(this, dt);
      U.compact(this.bystanders);

      Entities.updateEnemies(this, dt);
      U.compact(this.enemies);

      this.rebuildGrid();
      this.resolveSolids();

      /* allies run after the grid is fresh: they query it to pick their fights */
      Entities.updateAllies(this, dt);
      U.compact(this.allies);

      for (var i = this.timers.length - 1; i >= 0; i--) {
        var tm = this.timers[i];
        tm.t -= dt;
        if (tm.t <= 0) { this.timers.splice(i, 1); tm.fn(); }
      }

      Weapons.update(this, dt);
      Weapons.updateEffects(this, dt);

      Spawner.update(this, dt);
      Spawner.updateBystanders(this, dt);

      this.updateGems(dt);
      this.updateChests(dt);
      this.decay(dt);

      /* camera trails the player slightly */
      var k = Math.min(1, dt * 9);
      this.cam.x += (p.x - this.cam.x) * k;
      this.cam.y += (p.y - this.cam.y) * k;
    },

    updateGems: function (dt) {
      var p = this.player;
      var pr = p.pickupRadius, pr2 = pr * pr;
      for (var i = 0; i < this.gems.length; i++) {
        var g = this.gems[i];
        if (g.dead) continue;
        g.t += dt;
        var dx = p.x - g.x, dy = p.y - g.y;
        var d2 = dx * dx + dy * dy;
        if (!g.magnet && (d2 < pr2 || g.t > CONFIG.xp.vacuumAfter)) g.magnet = true;
        if (g.magnet) {
          var d = Math.sqrt(d2) || 1;
          var pull = 260 + (1 - U.clamp(d / pr, 0, 1)) * 420;
          g.x += dx / d * pull * dt;
          g.y += dy / d * pull * dt;
          if (d < 12) {
            g.dead = true;
            this.gainXp(g.value);
            AudioSys.event('xp');
            this.spawnPickupSpark(g.x, g.y);
          }
        }
      }
      U.compact(this.gems);
    },

    /* Chests drift to you like a gem once you are close, and open on touch. */
    updateChests: function (dt) {
      var cfg = CONFIG.chests;
      var p = this.player;
      for (var i = 0; i < this.chests.length; i++) {
        var c = this.chests[i];
        if (c.dead) continue;
        c.t += dt;
        c.life -= dt;
        if (c.life <= 0) { c.dead = true; continue; }
        var dx = p.x - c.x, dy = p.y - c.y;
        var d = U.len(dx, dy);
        if (d < cfg.magnet) {
          c.x += dx / (d || 1) * cfg.pull * dt * (1 - d / cfg.magnet);
          c.y += dy / (d || 1) * cfg.pull * dt * (1 - d / cfg.magnet);
        }
        if (d < cfg.radius) { c.dead = true; this.openChest(c); }
      }
      U.compact(this.chests);
    },

    /* An evolution needs three things at once: the weapon at max level, the
       passive in hand, and this chest. The table in CONFIG says which. */
    pendingEvolution: function () {
      for (var i = 0; i < CONFIG.evolutions.length; i++) {
        var row = CONFIG.evolutions[i];
        var inst = Weapons.find(this, row.from);
        if (!inst || inst.level < CONFIG.player.maxWeaponLevel) continue;
        if (!this.hasPassive(row.passive)) continue;
        if (Weapons.find(this, row.into)) continue;
        return { row: row, inst: inst };
      }
      return null;
    },

    hasPassive: function (id) {
      for (var i = 0; i < this.passives.length; i++) if (this.passives[i].id === id) return true;
      return false;
    },

    openChest: function (c) {
      this.chestsOpened++;
      var found = this.pendingEvolution();
      if (found) {
        var next = Weapons.evolve(this, found.inst, found.row.into);
        if (next) {
          this.evolutions.push(next.name);
          this.floaters.push(Entities.makeFloater(this.player.x, this.player.y - 34,
            next.name.toUpperCase(), '#f0d43a', 2.0));
          this.shake = Math.min(12, this.shake + 7);
          for (var i = 0; i < 26; i++) {
            var a = this.rng() * U.TAU, sp = 60 + this.rng() * 190;
            this.particles.push(Entities.makeParticle(this.player.x, this.player.y,
              Math.cos(a) * sp, Math.sin(a) * sp, 0.5 + this.rng() * 0.4,
              i % 2 ? '#f0d43a' : '#f2f2f0', 2.4));
          }
          AudioSys.event('evolve');
          return;
        }
      }
      /* nothing to evolve yet: a chest is still worth opening */
      var cfg = CONFIG.chests;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + cfg.heal);
      this.gainXp(cfg.xp);
      this.floaters.push(Entities.makeFloater(this.player.x, this.player.y - 30,
        '+' + cfg.heal + ' HP', '#f0d43a', 1.2));
      AudioSys.event('chest');
    },

    decay: function (dt) {
      var i, a;
      for (i = 0; i < this.particles.length; i++) {
        a = this.particles[i];
        a.life -= dt;
        if (a.life <= 0) { a.dead = true; continue; }
        a.x += a.vx * dt; a.y += a.vy * dt;
        var damp = Math.exp(-4 * dt);
        a.vx *= damp; a.vy *= damp;
      }
      U.compact(this.particles);

      for (i = 0; i < this.floaters.length; i++) {
        a = this.floaters[i];
        a.life -= dt;
        a.y -= (22 + (a.rise || 0) * (a.life / a.max)) * dt;
        if (a.life <= 0) a.dead = true;
      }
      U.compact(this.floaters);

      this.shake *= Math.exp(-7 * dt);
      if (this.shake < 0.05) this.shake = 0;
    },

    /* ---------------------------------------------------------- render */
    draw: function () {
      var ctx = this.ctx, view = this.view;
      ctx.fillStyle = CONFIG.theme.bg;
      ctx.fillRect(0, 0, view.w, view.h);

      Render.computeLayout(this, view);

      if (this.mode === 'title') {
        Render.drawTitle(ctx, this, view);
        return;
      }

      Render.drawWorld(ctx, this, view);
      Render.drawHUD(ctx, this, view);
      Render.drawJoystick(ctx, this);

      if (this.pending) Render.drawLevelUp(ctx, this, view);
      if (this.mode === 'ended') Render.drawGameOver(ctx, this, view);
    },

    /* ------------------------------------------------- state contract */
    snapshot: function () {
      var names = [];
      for (var i = 0; i < this.weapons.length; i++) names.push(this.weapons[i].name);
      var live = 0;
      for (var j = 0; j < this.enemies.length; j++) if (!this.enemies[j].dead) live++;
      var liveAllies = 0;
      for (var k = 0; k < this.allies.length; k++) if (!this.allies[k].dead) liveAllies++;
      var liveBystanders = 0;
      for (var n = 0; n < this.bystanders.length; n++) if (!this.bystanders[n].dead) liveBystanders++;
      var liveChests = 0;
      for (var c = 0; c < this.chests.length; c++) if (!this.chests[c].dead) liveChests++;
      var liveBosses = 0, boss = null;
      for (var b = 0; b < this.bossList.length; b++) {
        var bo = this.bossList[b];
        if (bo.dead) continue;
        liveBosses++;
        if (!boss) {
          boss = { name: bo.def.name, hp: bo.hp, maxHp: bo.maxHp };
          if (bo.partList) {
            boss.parts = Entities.livingParts(bo);
            boss.partsMax = bo.partList.length;
          }
        }
      }
      var st = this.stage();
      var passiveNames = [];
      for (var q = 0; q < this.passives.length; q++) {
        passiveNames.push(this.passives[q].name + ' ' + this.passives[q].level);
      }
      return {
        mode: this.mode,
        alive: this.mode === 'running' && this.player.hp > 0,
        kills: this.kills,
        level: this.level,
        elapsed: this.elapsed,
        weapons: names,
        enemies: live,
        player: { x: this.player.x, y: this.player.y },
        autoplay: !!this.autoplay,
        audio: AudioSys.state(),
        ended: this.ended,
        /* extras, not part of the contract but honest and useful */
        hp: this.player.hp,
        maxHp: this.player.maxHp,
        xp: this.xp,
        xpNeeded: CONFIG.xp.curve(this.level),
        levelUpPending: !!this.pending,
        upgrades: this.takenUpgrades.slice(),
        statuses: this.player.status ? Object.keys(this.player.status) : [],
        allies: liveAllies,
        bystanders: liveBystanders,
        passives: passiveNames,
        chests: liveChests,
        chestsOpened: this.chestsOpened,
        evolutions: this.evolutions.slice(),
        elitesKilled: this.elitesKilled,
        /* districts, bosses and the ending */
        stage: this.stageIndex + 1,
        stageName: st.name,
        stages: CONFIG.stages.length,
        stagesCleared: this.stagesCleared,
        stageElapsed: this.stageT,
        boss: boss,
        bosses: liveBosses,
        bossesKilled: this.bossesKilled,
        victory: !!this.victory
      };
    }
  };

  root.Game = Game;
})(window);
