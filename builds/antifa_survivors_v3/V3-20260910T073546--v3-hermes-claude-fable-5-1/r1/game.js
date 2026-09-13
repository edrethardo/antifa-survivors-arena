// ============================================================================
// Antifa Survivors -- engine.  Generic systems driven by data.js.
// ============================================================================
'use strict';

(function () {
  // ---------------------------------------------------------------- helpers
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const len = (x, y) => Math.sqrt(x * x + y * y);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };

  const params = new URLSearchParams(location.search);
  const AUTOPLAY = params.get('autoplay') === '1';

  // ---------------------------------------------------------------- canvas
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let W = 1, H = 1, DPR = 1, SCALE = 1;

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.floor(W * DPR); canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    SCALE = clamp(Math.min(W, H) / 560, 0.55, 2.2);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 100));
  resize();

  // ---------------------------------------------------------------- audio (stub; soundtrack arrives in a later round)
  const audio = {
    ctx: null, playing: false, muted: false,
    unlock() { /* AudioContext is created here once the soundtrack exists */ },
    toggleMute() { this.muted = !this.muted; },
    event(name) { /* boss / levelup / death hooks */ },
  };

  // ---------------------------------------------------------------- input
  const keys = Object.create(null);
  const input = { x: 0, y: 0, touch: null, touchActive: false };
  let startRequested = false;
  let menuKey = null;

  function keyDown(e) {
    const k = e.key;
    if (e.repeat) { if (['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(k)) e.preventDefault(); return; }
    keys[k] = true;
    audio.unlock();
    if (k === 'Enter' || k === ' ') { startRequested = true; menuKey = 'confirm'; e.preventDefault(); }
    if (k === 'm' || k === 'M') { audio.toggleMute(); }
    if (k === '1' || k === '2' || k === '3') menuKey = (k | 0) - 1;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A' || k === 'ArrowUp' || k === 'w' || k === 'W') menuKey = 'prev';
    if (k === 'ArrowRight' || k === 'd' || k === 'D' || k === 'ArrowDown' || k === 's' || k === 'S') menuKey = 'next';
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(k)) e.preventDefault();
  }
  function keyUp(e) { keys[e.key] = false; }
  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  function readKeyboard() {
    let x = 0, y = 0;
    if (keys['a'] || keys['A'] || keys['ArrowLeft']) x -= 1;
    if (keys['d'] || keys['D'] || keys['ArrowRight']) x += 1;
    if (keys['w'] || keys['W'] || keys['ArrowUp']) y -= 1;
    if (keys['s'] || keys['S'] || keys['ArrowDown']) y += 1;
    return { x, y };
  }

  // Virtual joystick: drag anywhere on the canvas.
  const JOY_RADIUS = 60;
  let tapCandidate = null; // {x, y, t} for tap detection on menus / title
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    if (hitMuteButton(e.clientX, e.clientY)) { audio.toggleMute(); return; }
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    input.touch = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
    input.touchActive = true;
    tapCandidate = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (game.mode !== 'running') startRequested = true;
    if (game.mode === 'running' && game.menu) menuTap(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!input.touch || e.pointerId !== input.touch.id) return;
    e.preventDefault();
    input.touch.x = e.clientX; input.touch.y = e.clientY;
    // Clamp the stick: keep the origin trailing behind the finger so long drags keep steering.
    const dx = e.clientX - input.touch.ox, dy = e.clientY - input.touch.oy;
    const d = len(dx, dy);
    if (d > JOY_RADIUS) { input.touch.ox = e.clientX - dx / d * JOY_RADIUS; input.touch.oy = e.clientY - dy / d * JOY_RADIUS; }
  });
  function pointerEnd(e) {
    if (!input.touch || e.pointerId !== input.touch.id) return;
    input.touch = null; input.touchActive = false;
  }
  canvas.addEventListener('pointerup', pointerEnd);
  canvas.addEventListener('pointercancel', pointerEnd);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // stop iOS Safari from scrolling / zooming
  ['touchstart', 'touchmove', 'touchend'].forEach((n) => canvas.addEventListener(n, (e) => e.preventDefault(), { passive: false }));

  function readTouch() {
    if (!input.touch) return { x: 0, y: 0 };
    const dx = input.touch.x - input.touch.ox, dy = input.touch.y - input.touch.oy;
    const d = len(dx, dy);
    if (d < 6) return { x: 0, y: 0 };
    const m = Math.min(1, d / JOY_RADIUS);
    return { x: dx / d * m, y: dy / d * m };
  }

  function readInput() {
    const k = readKeyboard();
    if (k.x || k.y) { const d = len(k.x, k.y); return { x: k.x / d, y: k.y / d }; }
    return readTouch();
  }

  // Mute button (touch) -- top-right corner.
  function muteRect() { const s = 40; return { x: W - s - 10, y: 10, w: s, h: s }; }
  function hitMuteButton(x, y) { const r = muteRect(); return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  // ---------------------------------------------------------------- game state
  const game = {
    mode: 'title',
    ended: false,
    elapsed: 0,
    kills: 0,
    player: null,
    enemies: [],
    gems: [],
    effects: [],
    projectiles: [],
    allies: [],
    bystanders: [],
    menu: null,     // {choices:[...], sel:int}
    spawnTimer: 0,
    autoplay: AUTOPLAY,
    autoStartAt: AUTOPLAY ? 0.6 : Infinity,
    titleTime: 0,
    shake: 0,
    stage: 1,
    bosses: { spawned: 0, defeated: 0 },
    nipsters: { hidden: 0, revealed: 0 },
    evolutions: [],
  };

  // ---------------------------------------------------------------- player
  function makePlayer() {
    return {
      x: WORLD.w / 2, y: WORLD.h / 2,
      hp: PLAYER_BASE.hp, maxHp: PLAYER_BASE.hp,
      radius: PLAYER_BASE.radius,
      facing: 0, vx: 0, vy: 0, moving: false, anim: 0,
      level: 1, xp: 0,
      weapons: [],   // {def, level, cd}
      passives: [],  // {def, level}
      mods: { damage: 1, speed: 1, armor: 0, amount: 0, cooldown: 1, area: 1, magnet: 1 },
      hurtFlash: 0, invuln: 0,
      hitTimers: new Map(),
    };
  }

  function weaponStats(w) {
    const s = Object.assign({}, w.def.base);
    for (let i = 0; i < w.level - 1 && i < w.def.upgrades.length; i++) {
      const d = w.def.upgrades[i];
      for (const k in d) s[k] = (s[k] || 0) + d[k];
    }
    const m = game.player.mods;
    if (s.damage != null) s.damage *= m.damage;
    if (s.cooldown != null) s.cooldown *= m.cooldown;
    if (s.range != null) s.range *= m.area;
    if (s.radius != null) s.radius *= m.area;
    if (s.amount != null) s.amount += m.amount;
    return s;
  }

  function addWeapon(def) {
    const w = { def, level: 1, cd: 0.3, stats: null };
    game.player.weapons.push(w);
    return w;
  }

  function startRun() {
    game.mode = 'running';
    game.ended = false;
    game.elapsed = 0; game.kills = 0;
    game.enemies = []; game.gems = []; game.effects = []; game.projectiles = []; game.allies = []; game.bystanders = [];
    game.menu = null; game.spawnTimer = 1.0; game.shake = 0;
    game.stage = 1; game.bosses = { spawned: 0, defeated: 0 }; game.nipsters = { hidden: 0, revealed: 0 }; game.evolutions = [];
    game.player = makePlayer();
    WEAPONS.filter((w) => w.starting).forEach(addWeapon);
    audio.event('start');
  }

  function endRun(reason) {
    game.mode = 'ended';
    game.ended = reason;
    game.menu = null;
    audio.event(reason === 'death' ? 'death' : 'victory');
    game.restartLockUntil = game.elapsed + 1.2;
  }

  // ---------------------------------------------------------------- enemies
  const enemyById = Object.fromEntries(ENEMIES.map((e) => [e.id, e]));

  function currentWave() {
    let w = WAVES[0];
    for (const c of WAVES) if (c.t <= game.elapsed) w = c;
    return w;
  }

  function viewRadius() { return len(W, H) / 2 / SCALE; }

  function spawnEnemy(typeId, x, y) {
    const def = enemyById[typeId];
    const wave = currentWave();
    const e = {
      def, x, y, hp: def.hp * wave.hpMul, maxHp: def.hp * wave.hpMul,
      radius: def.radius, speed: def.speed * rnd(0.9, 1.1),
      vx: 0, vy: 0, kx: 0, ky: 0, // knockback velocity
      facing: 1, anim: Math.random() * 10, flash: 0,
      state: 'chase', stateT: 0, chargeCd: rnd(0.5, def.charge ? def.charge.cooldown : 1),
      dirx: 0, diry: 0, stun: 0,
      hostile: def.hostile !== false,
    };
    game.enemies.push(e);
    return e;
  }

  function spawnWaveTick() {
    const wave = currentWave();
    if (game.enemies.length >= wave.cap) return;
    const p = game.player;
    const r = viewRadius() + 60;
    const baseA = Math.random() * TAU;
    for (let i = 0; i < wave.group; i++) {
      const a = baseA + rnd(-0.4, 0.4);
      let x = p.x + Math.cos(a) * (r + rnd(0, 80));
      let y = p.y + Math.sin(a) * (r + rnd(0, 80));
      x = clamp(x, 20, WORLD.w - 20); y = clamp(y, 20, WORLD.h - 20);
      spawnEnemy(pick(wave.types), x, y);
    }
  }

  const ENEMY_AI = {
    charger(e, dt) {
      const p = game.player;
      const dx = p.x - e.x, dy = p.y - e.y;
      const d = len(dx, dy) || 1;
      const c = e.def.charge;
      e.stateT += dt;
      if (e.state === 'chase') {
        e.chargeCd -= dt;
        e.dirx = dx / d; e.diry = dy / d;
        e.vx = e.dirx * e.speed; e.vy = e.diry * e.speed;
        if (c && e.chargeCd <= 0 && d < c.triggerDist && d > 40) { e.state = 'windup'; e.stateT = 0; e.vx = e.vy = 0; }
      } else if (e.state === 'windup') {
        e.vx *= 0.8; e.vy *= 0.8;
        e.dirx = dx / d; e.diry = dy / d;
        if (e.stateT >= c.windup) { e.state = 'charge'; e.stateT = 0; }
      } else if (e.state === 'charge') {
        e.vx = e.dirx * e.speed * c.speedMul; e.vy = e.diry * e.speed * c.speedMul;
        if (e.stateT >= c.duration) { e.state = 'chase'; e.chargeCd = c.cooldown; }
      }
    },
    chaser(e, dt) {
      const p = game.player;
      const dx = p.x - e.x, dy = p.y - e.y, d = len(dx, dy) || 1;
      e.vx = dx / d * e.speed; e.vy = dy / d * e.speed;
    },
  };

  function damageEnemy(e, amount, kx, ky, knock) {
    e.hp -= amount;
    e.flash = 0.12;
    if (knock) { const mass = e.def.mass || 1; e.kx += kx * knock / mass; e.ky += ky * knock / mass; if (e.state === 'charge') { e.state = 'chase'; e.chargeCd = e.def.charge.cooldown; } }
    addEffect({ type: 'number', x: e.x, y: e.y - e.radius, text: Math.round(amount), t: 0, life: 0.6 });
    if (e.hp <= 0) killEnemy(e);
  }

  function killEnemy(e) {
    e.dead = true;
    game.kills++;
    game.gems.push({ x: e.x, y: e.y, value: e.def.xp, t: 0 });
    addEffect({ type: 'burst', x: e.x, y: e.y, t: 0, life: 0.35, color: '#3a5fc8' });
  }

  function updateEnemies(dt) {
    const p = game.player;
    const list = game.enemies;
    for (const e of list) {
      if (e.stun > 0) { e.stun -= dt; e.vx = e.vy = 0; }
      else ENEMY_AI[e.def.behavior](e, dt);
      e.x += (e.vx + e.kx) * dt; e.y += (e.vy + e.ky) * dt;
      e.kx *= Math.pow(0.02, dt); e.ky *= Math.pow(0.02, dt);
      if (Math.abs(e.kx) < 2) e.kx = 0; if (Math.abs(e.ky) < 2) e.ky = 0;
      e.x = clamp(e.x, e.radius, WORLD.w - e.radius); e.y = clamp(e.y, e.radius, WORLD.h - e.radius);
      if (e.vx !== 0) e.facing = e.vx > 0 ? 1 : -1;
      e.anim += dt * (len(e.vx, e.vy) / 60 + 1);
      if (e.flash > 0) e.flash -= dt;
    }
    // separation (grid-bucketed)
    const cell = 40, grid = new Map();
    for (let i = 0; i < list.length; i++) {
      const e = list[i]; const k = ((e.x / cell) | 0) + ',' + ((e.y / cell) | 0);
      let b = grid.get(k); if (!b) grid.set(k, b = []); b.push(e);
    }
    for (const e of list) {
      const cx = (e.x / cell) | 0, cy = (e.y / cell) | 0;
      for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
        const b = grid.get(gx + ',' + gy); if (!b) continue;
        for (const o of b) {
          if (o === e) continue;
          const dx = o.x - e.x, dy = o.y - e.y; const d = len(dx, dy); const min = e.radius + o.radius;
          if (d < min && d > 0.001) { const push = (min - d) * 0.5; e.x -= dx / d * push; e.y -= dy / d * push; }
        }
      }
    }
    // contact damage
    for (const e of list) {
      if (!e.hostile) continue;
      const dx = p.x - e.x, dy = p.y - e.y; const d = len(dx, dy);
      if (d < p.radius + e.radius) {
        const t = e.hitTimer || 0;
        if (t <= 0) { hurtPlayer(e.def.damage, e); e.hitTimer = 0.7; }
      }
      if (e.hitTimer > 0) e.hitTimer -= dt;
    }
    game.enemies = list.filter((e) => !e.dead);
  }

  function hurtPlayer(amount, src) {
    const p = game.player;
    const dmg = Math.max(1, amount - p.mods.armor);
    p.hp -= dmg;
    p.hurtFlash = 0.25;
    game.shake = Math.min(8, game.shake + 3);
    audio.event('hurt');
    if (p.hp <= 0) { p.hp = 0; endRun('death'); }
  }

  // ---------------------------------------------------------------- weapons (behaviour families)
  function nearestEnemy(x, y, maxD, filter) {
    let best = null, bd = maxD == null ? Infinity : maxD;
    for (const e of game.enemies) {
      if (!e.hostile) continue;
      if (filter && !filter(e)) continue;
      const d = len(e.x - x, e.y - y) - e.radius;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  const FAMILIES = {
    melee_arc: {
      fire(w, s) {
        const p = game.player;
        const target = nearestEnemy(p.x, p.y, s.range * 1.15);
        if (target) p.facing = Math.atan2(target.y - p.y, target.x - p.x);
        const swings = Math.max(1, Math.round(s.amount));
        for (let i = 0; i < swings; i++) {
          // extra swings go behind / alternate sides
          const ang = p.facing + (i === 0 ? 0 : i % 2 === 1 ? Math.PI : Math.PI / 2 * (i - 1));
          const delay = i * 0.12;
          addEffect({ type: 'swing', x: 0, y: 0, ang, range: s.range, arc: s.arc, t: -delay, life: 0.22, color: w.def.color, hit: false,
            onHit: () => {
              for (const e of game.enemies) {
                if (!e.hostile || e.dead) continue;
                const dx = e.x - p.x, dy = e.y - p.y; const d = len(dx, dy);
                if (d - e.radius > s.range) continue;
                const a = Math.atan2(dy, dx);
                if (Math.abs(angDiff(a, ang)) > s.arc / 2) continue;
                damageEnemy(e, s.damage, dx / (d || 1), dy / (d || 1), s.knockback);
              }
            } });
        }
        return true;
      },
    },
  };

  function updateWeapons(dt) {
    const p = game.player;
    for (const w of p.weapons) {
      w.cd -= dt;
      if (w.cd > 0) continue;
      const s = weaponStats(w); w.stats = s;
      const fam = FAMILIES[w.def.family];
      if (fam && fam.fire(w, s)) { w.cd = s.cooldown; audio.event('fire:' + w.def.id); }
      else w.cd = 0.1;
    }
  }

  // ---------------------------------------------------------------- effects
  function addEffect(fx) { game.effects.push(fx); }
  function updateEffects(dt) {
    const p = game.player;
    for (const f of game.effects) {
      f.t += dt;
      if (f.type === 'swing' && !f.hit && f.t >= 0) { f.hit = true; f.onHit(); }
      if (f.type === 'swing') { f.x = p.x; f.y = p.y; }
    }
    game.effects = game.effects.filter((f) => f.t < f.life);
  }

  // ---------------------------------------------------------------- xp / level-up
  function updateGems(dt) {
    const p = game.player;
    const pr = PLAYER_BASE.pickupRadius * p.mods.magnet;
    for (const g of game.gems) {
      g.t += dt;
      const dx = p.x - g.x, dy = p.y - g.y; const d = len(dx, dy);
      if (d < pr) { const sp = 260 + (pr - d) * 6; g.x += dx / d * sp * dt; g.y += dy / d * sp * dt; }
      if (d < p.radius + 6) { g.dead = true; gainXp(g.value); }
    }
    game.gems = game.gems.filter((g) => !g.dead);
  }

  function gainXp(v) {
    const p = game.player;
    p.xp += v;
    while (p.xp >= xpForLevel(p.level)) {
      p.xp -= xpForLevel(p.level);
      p.level++;
      if (!game.menu) openLevelMenu(); else game.pendingLevels = (game.pendingLevels || 0) + 1;
    }
  }

  function buildUpgradePool() {
    const p = game.player;
    const pool = [];
    for (const w of p.weapons) {
      if (w.level < w.def.upgrades.length + 1) {
        const d = w.def.upgrades[w.level - 1];
        pool.push({ kind: 'weapon', id: w.def.id, name: w.def.name, sub: 'Level ' + (w.level + 1), desc: describeDelta(d), aiWeight: w.def.aiWeight, color: w.def.color, apply() { w.level++; } });
      }
    }
    for (const def of WEAPONS) {
      if (p.weapons.some((w) => w.def === def)) continue;
      if (p.weapons.length >= 6) continue;
      pool.push({ kind: 'weapon', id: def.id, name: def.name, sub: 'New weapon', desc: def.desc, aiWeight: def.aiWeight, color: def.color, apply() { addWeapon(def); } });
    }
    for (const def of PASSIVES) {
      const own = p.passives.find((x) => x.def === def);
      const maxL = def.maxLevel || 5;
      if (own && own.level >= maxL) continue;
      if (!own && p.passives.length >= 6) continue;
      pool.push({ kind: 'passive', id: def.id, name: def.name, sub: own ? 'Level ' + (own.level + 1) : 'New passive', desc: def.desc, aiWeight: def.aiWeight, color: def.color,
        apply() { if (own) own.level++; else p.passives.push({ def, level: 1 }); recomputeMods(); } });
    }
    for (const def of MISC_UPGRADES) {
      pool.push({ kind: 'misc', id: def.id, name: def.name, sub: '', desc: def.desc, aiWeight: def.aiWeight, color: '#8fd18f',
        apply() { const a = def.apply; if (a.maxHp) p.maxHp += a.maxHp; if (a.heal) p.hp = Math.min(p.maxHp, p.hp + a.heal); } });
    }
    return pool;
  }

  function describeDelta(d) {
    const names = { damage: 'damage', cooldown: 'cooldown', range: 'range', arc: 'arc width', knockback: 'knockback', amount: 'swings', radius: 'area', duration: 'duration', speed: 'speed' };
    return Object.keys(d).map((k) => (d[k] > 0 ? '+' : '') + (k === 'arc' ? Math.round(d[k] * 57) + '°' : d[k]) + ' ' + (names[k] || k)).join(', ');
  }

  function recomputeMods() {
    const p = game.player;
    p.mods = { damage: 1, speed: 1, armor: 0, amount: 0, cooldown: 1, area: 1, magnet: 1 };
    for (const ps of p.passives) {
      const m = ps.def.mods || {};
      for (const k in m) {
        if (k === 'armor' || k === 'amount') p.mods[k] += m[k] * ps.level; else p.mods[k] *= 1 + m[k] * ps.level;
      }
    }
  }

  function openLevelMenu() {
    const pool = buildUpgradePool();
    const choices = [];
    // weighted sample without replacement
    const bag = pool.slice();
    while (choices.length < 3 && bag.length) {
      let total = 0; for (const c of bag) total += c.aiWeight || 1;
      let r = Math.random() * total, idx = 0;
      for (; idx < bag.length; idx++) { r -= bag[idx].aiWeight || 1; if (r <= 0) break; }
      choices.push(bag.splice(Math.min(idx, bag.length - 1), 1)[0]);
    }
    game.menu = { choices, sel: 0, t: 0 };
    audio.event('levelup');
  }

  function chooseUpgrade(i) {
    const m = game.menu; if (!m) return;
    const c = m.choices[i]; if (!c) return;
    c.apply();
    game.menu = null;
    if (game.pendingLevels > 0) { game.pendingLevels--; openLevelMenu(); }
  }

  function menuRects() {
    const n = game.menu.choices.length;
    const portrait = H > W;
    const cw = portrait ? Math.min(W - 40, 360) : Math.min(260, (W - 80) / 3);
    const ch = portrait ? 96 : 150;
    const rects = [];
    for (let i = 0; i < n; i++) {
      if (portrait) rects.push({ x: (W - cw) / 2, y: H / 2 - (n * (ch + 14)) / 2 + i * (ch + 14), w: cw, h: ch });
      else rects.push({ x: W / 2 - (n * (cw + 16)) / 2 + i * (cw + 16), y: H / 2 - ch / 2, w: cw, h: ch });
    }
    return rects;
  }

  function menuTap(x, y) {
    const rects = menuRects();
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) { if (game.menu.t > 0.25) chooseUpgrade(i); return; }
    }
  }

  function updateMenu(dt) {
    const m = game.menu;
    m.t += dt;
    if (game.autoplay) {
      if (m.t > 0.6) { // weight table
        let total = 0; for (const c of m.choices) total += c.aiWeight || 1;
        let r = Math.random() * total, i = 0;
        for (; i < m.choices.length; i++) { r -= m.choices[i].aiWeight || 1; if (r <= 0) break; }
        chooseUpgrade(Math.min(i, m.choices.length - 1));
      }
      menuKey = null;
      return;
    }
    if (menuKey === 'prev') m.sel = (m.sel + m.choices.length - 1) % m.choices.length;
    else if (menuKey === 'next') m.sel = (m.sel + 1) % m.choices.length;
    else if (menuKey === 'confirm' && m.t > 0.25) chooseUpgrade(m.sel);
    else if (typeof menuKey === 'number' && m.t > 0.25) chooseUpgrade(Math.min(menuKey, m.choices.length - 1));
    menuKey = null;
  }

  // ---------------------------------------------------------------- autoplay policy (scripted)
  // Scripted: kite away from the nearest cluster, but hold the nearest enemy
  // at melee range so the auto-firing weapons actually connect; ranged
  // enemies are prioritised (approached to get them in range / fled harder).
  let aiOrbit = 1; // orbit direction, flipped now and then so we don't corner ourselves
  let aiOrbitT = 0;
  function autoplayInput() {
    const p = game.player;
    let fx = 0, fy = 0;
    const NEAR = 110, CLUSTER = 200;
    let pressure = 0, nearCount = 0;
    let cx = 0, cy = 0, cw = 0; // cluster centroid
    let nearest = null, nd = Infinity, ranged = null, rd = Infinity;
    for (const e of game.enemies) {
      if (!e.hostile) continue;
      const dx = e.x - p.x, dy = e.y - p.y; const d = len(dx, dy) || 1;
      if (d < nd) { nd = d; nearest = e; }
      if (e.def.ranged && d < rd) { rd = d; ranged = e; }
      if (d < CLUSTER) { const w = 1 - d / CLUSTER; cx += e.x * w; cy += e.y * w; cw += w; }
      if (d < NEAR) { nearCount++; pressure += (1 - d / NEAR) * (e.state === 'charge' ? 2 : 1); }
    }
    aiOrbitT -= STEP; if (aiOrbitT <= 0) { aiOrbit = Math.random() < 0.5 ? -1 : 1; aiOrbitT = rnd(2, 5); }
    const hpFrac = p.hp / p.maxHp;
    const bat = p.weapons[0] ? weaponStats(p.weapons[0]).range : 70;
    const tooMany = nearCount >= 4 + (hpFrac > 0.5 ? 2 : 0) || pressure > 2.2 || hpFrac < 0.25;
    if (tooMany && cw > 0) {
      // kite away from the cluster centroid, with a tangential component --
      // but throttle so the nearest chaser stays inside bat range (we are
      // faster than them; outrunning everything forever kills nothing).
      cx /= cw; cy /= cw;
      const dx = p.x - cx, dy = p.y - cy; const d = len(dx, dy) || 1;
      const mag = nd < bat * 0.55 ? 1 : nd < bat * 0.95 ? 0.55 : 0.15;
      fx += dx / d * mag; fy += dy / d * mag;
      fx += -dy / d * 0.6 * aiOrbit; fy += dx / d * 0.6 * aiOrbit;
    } else if (nearest) {
      // priority target: ranged enemy if one is around, else the nearest
      const t = ranged && rd < 420 ? ranged : nearest;
      const dx = t.x - p.x, dy = t.y - p.y; const d = len(dx, dy) || 1;
      const want = bat * 0.7;
      const err = (d - want) / 60; // >0 approach, <0 back off
      const k = clamp(err, -1, 1);
      fx += dx / d * k; fy += dy / d * k;
      // strafe around it so charges miss
      fx += -dy / d * 0.5 * aiOrbit; fy += dx / d * 0.5 * aiOrbit;
      // sidestep active charges
      for (const e of game.enemies) if (e.state === 'charge' && len(e.x - p.x, e.y - p.y) < 160) { fx += -e.diry * 0.9; fy += e.dirx * 0.9; }
    }
    // gems: attractive when things are calm, still tempting when not
    {
      let best = null, bd = tooMany ? 120 : 220;
      for (const g of game.gems) { const d = len(g.x - p.x, g.y - p.y); if (d < bd) { bd = d; best = g; } }
      if (best) { const d = bd || 1; const wgt = tooMany ? 0.35 : 0.6; fx += (best.x - p.x) / d * wgt; fy += (best.y - p.y) / d * wgt; }
    }
    // arena edges
    const M = 220;
    if (p.x < M) fx += (M - p.x) / M * 2; if (p.x > WORLD.w - M) fx -= (p.x - (WORLD.w - M)) / M * 2;
    if (p.y < M) fy += (M - p.y) / M * 2; if (p.y > WORLD.h - M) fy -= (p.y - (WORLD.h - M)) / M * 2;
    const d = len(fx, fy);
    if (d < 0.05) return { x: 0, y: 0 };
    if (d > 1) return { x: fx / d, y: fy / d };
    return { x: fx, y: fy };
  }

  // ---------------------------------------------------------------- update
  const STEP = 1 / 60;
  let acc = 0, last = performance.now();

  function update(dt) {
    if (game.mode === 'title') {
      game.titleTime += dt;
      if (game.autoplay && game.titleTime >= game.autoStartAt) startRequested = true;
      if (startRequested) { startRequested = false; startRun(); }
      return;
    }
    if (game.mode === 'ended') {
      game.elapsed += 0; game.titleTime += dt;
      for (const e of game.enemies) { e.anim += dt; }
      updateEffects(dt);
      if (startRequested) { startRequested = false; if (game.titleTime > 1.0) startRun(); }
      return;
    }
    // running
    startRequested = false;
    if (game.menu) { updateMenu(dt); return; }
    game.elapsed += dt;
    const p = game.player;
    const inp = game.autoplay ? autoplayInput() : readInput();
    const sp = PLAYER_BASE.speed * p.mods.speed;
    p.vx = inp.x * sp; p.vy = inp.y * sp;
    p.moving = !!(inp.x || inp.y);
    if (p.moving) { p.facing = Math.atan2(inp.y, inp.x); p.anim += dt * 10; }
    p.x = clamp(p.x + p.vx * dt, p.radius, WORLD.w - p.radius);
    p.y = clamp(p.y + p.vy * dt, p.radius, WORLD.h - p.radius);
    if (p.hurtFlash > 0) p.hurtFlash -= dt;

    game.spawnTimer -= dt;
    const wave = currentWave();
    if (game.spawnTimer <= 0) { spawnWaveTick(); game.spawnTimer = wave.interval; }

    updateWeapons(dt);
    updateEnemies(dt);
    if (game.mode !== 'running') return;
    updateGems(dt);
    updateEffects(dt);
    if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 20);
  }

  // ---------------------------------------------------------------- rendering
  function camera() {
    const p = game.player;
    const vw = W / SCALE, vh = H / SCALE;
    let cx = clamp(p.x, vw / 2, WORLD.w - vw / 2), cy = clamp(p.y, vh / 2, WORLD.h - vh / 2);
    if (vw > WORLD.w) cx = WORLD.w / 2; if (vh > WORLD.h) cy = WORLD.h / 2;
    return { x: cx, y: cy, vw, vh };
  }

  function drawFloor(cam) {
    ctx.fillStyle = '#2a2a2e';
    ctx.fillRect(0, 0, W, H);
    const left = cam.x - cam.vw / 2, top = cam.y - cam.vh / 2;
    // asphalt grid / paving
    const g = 80;
    ctx.strokeStyle = 'rgba(255,255,255,0.045)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = Math.floor(left / g) * g; x < left + cam.vw + g; x += g) { const sx = (x - left) * SCALE; ctx.moveTo(sx, 0); ctx.lineTo(sx, H); }
    for (let y = Math.floor(top / g) * g; y < top + cam.vh + g; y += g) { const sy = (y - top) * SCALE; ctx.moveTo(0, sy); ctx.lineTo(W, sy); }
    ctx.stroke();
    // deterministic street details (paint splats, manhole covers)
    for (let x = Math.floor(left / 320) * 320; x < left + cam.vw + 320; x += 320) {
      for (let y = Math.floor(top / 320) * 320; y < top + cam.vh + 320; y += 320) {
        const h = ((x * 73856093) ^ (y * 19349663)) >>> 0; const r = (h % 1000) / 1000;
        const px = x + (h % 200), py = y + ((h >> 5) % 200);
        const sx = (px - left) * SCALE, sy = (py - top) * SCALE;
        if (r < 0.35) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(sx, sy, 14 * SCALE, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.stroke(); }
        else if (r < 0.6) { ctx.fillStyle = r < 0.47 ? 'rgba(200,30,40,0.35)' : 'rgba(10,10,10,0.5)'; ctx.beginPath(); ctx.ellipse(sx, sy, 22 * SCALE, 12 * SCALE, r * 3, 0, TAU); ctx.fill(); }
        else if (r < 0.75) { ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx - 30 * SCALE, sy); ctx.lineTo(sx + 30 * SCALE, sy); ctx.stroke(); }
      }
    }
    // arena walls
    ctx.strokeStyle = '#c8202a'; ctx.lineWidth = 4;
    ctx.strokeRect((0 - left) * SCALE, (0 - top) * SCALE, WORLD.w * SCALE, WORLD.h * SCALE);
  }

  // Sprite: black-bloc protagonist
  function drawPlayer(p) {
    const s = SCALE;
    ctx.save();
    ctx.translate(p.x, p.y);
    const bob = p.moving ? Math.sin(p.anim) * 1.5 : 0;
    const flip = Math.cos(p.facing) < 0 ? -1 : 1;
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 12, 11, 4, 0, 0, TAU); ctx.fill();
    ctx.scale(flip, 1);
    // legs
    ctx.fillStyle = '#111';
    const lk = p.moving ? Math.sin(p.anim) * 4 : 0;
    ctx.fillRect(-6, 4, 5, 9 + lk); ctx.fillRect(1, 4, 5, 9 - lk);
    ctx.fillStyle = '#222'; ctx.fillRect(-7, 11 + lk, 7, 3); ctx.fillRect(0, 11 - lk, 7, 3);
    // hoodie body
    ctx.fillStyle = p.hurtFlash > 0 ? '#7a1f1f' : '#0e0e10';
    ctx.beginPath(); ctx.roundRect(-9, -8 + bob, 18, 15, 4); ctx.fill();
    // hood + head
    ctx.beginPath(); ctx.arc(0, -13 + bob, 8.5, 0, TAU); ctx.fill();
    // scarf (red) over lower face
    ctx.fillStyle = '#c8202a';
    ctx.beginPath(); ctx.roundRect(-7, -13 + bob, 14, 6, 2); ctx.fill();
    ctx.fillRect(4, -10 + bob, 5, 3);
    // eyes
    ctx.fillStyle = '#f2f2f2';
    ctx.fillRect(1, -16 + bob, 3.5, 1.8); ctx.fillRect(-4.5, -16 + bob, 3.5, 1.8);
    // arm holding bat
    ctx.fillStyle = '#0e0e10'; ctx.fillRect(6, -6 + bob, 6, 4);
    ctx.restore();
    // bat idle (in facing direction)
    ctx.save(); ctx.translate(p.x, p.y - 4); ctx.rotate(p.facing);
    ctx.strokeStyle = '#c9a36b'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(6, 2); ctx.lineTo(20, -4); ctx.stroke();
    ctx.restore();
  }

  const SPRITES = {
    goon(e) {
      const bob = Math.sin(e.anim * 1.4) * 1.5;
      const flip = e.facing;
      ctx.save(); ctx.translate(e.x, e.y);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 12, 10, 4, 0, 0, TAU); ctx.fill();
      ctx.scale(flip, 1);
      if (e.state === 'windup') { ctx.translate(Math.sin(e.anim * 40) * 1.5, 0); }
      const lk = Math.sin(e.anim * 1.4) * 4;
      // boots + jeans
      ctx.fillStyle = '#3b4a8a'; ctx.fillRect(-6, 4, 5, 8 + lk); ctx.fillRect(1, 4, 5, 8 - lk);
      ctx.fillStyle = '#111'; ctx.fillRect(-7, 10 + lk, 7, 4); ctx.fillRect(0, 10 - lk, 7, 4);
      ctx.fillStyle = '#e0e0e0'; ctx.fillRect(-6, 11 + lk, 5, 1); ctx.fillRect(1, 11 - lk, 5, 1);
      // bomber jacket -- party blue
      ctx.fillStyle = e.flash > 0 ? '#ffffff' : (e.state === 'charge' ? '#2f6bff' : '#1d4ed8');
      ctx.beginPath(); ctx.roundRect(-9, -7 + bob, 18, 14, 4); ctx.fill();
      ctx.fillStyle = e.flash > 0 ? '#fff' : '#e8a020'; ctx.fillRect(-9, -1 + bob, 3, 8); // orange lining flash
      // bald head
      ctx.fillStyle = e.flash > 0 ? '#fff' : '#f0c9a8';
      ctx.beginPath(); ctx.arc(0, -13 + bob, 7, 0, TAU); ctx.fill();
      // angry brow
      ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-4, -16 + bob); ctx.lineTo(-1, -14.5 + bob); ctx.moveTo(4, -16 + bob); ctx.lineTo(1, -14.5 + bob); ctx.stroke();
      ctx.fillStyle = '#222'; ctx.fillRect(-3.5, -14 + bob, 2, 1.5); ctx.fillRect(1.5, -14 + bob, 2, 1.5);
      ctx.restore();
      // hp bar when damaged
      if (e.hp < e.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - 10, e.y - 26, 20, 3);
        ctx.fillStyle = '#e03030'; ctx.fillRect(e.x - 10, e.y - 26, 20 * clamp(e.hp / e.maxHp, 0, 1), 3);
      }
    },
  };

  function drawEffects() {
    for (const f of game.effects) {
      if (f.t < 0) continue;
      const k = f.t / f.life;
      if (f.type === 'swing') {
        ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.ang);
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = 'rgba(255,240,200,0.35)';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, f.range, -f.arc / 2, f.arc / 2); ctx.closePath(); ctx.fill();
        // bat
        const a = -f.arc / 2 + f.arc * Math.min(1, k * 1.6);
        ctx.rotate(a);
        ctx.strokeStyle = f.color; ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(f.range * 0.75, 0); ctx.stroke();
        ctx.restore();
      } else if (f.type === 'burst') {
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = f.color; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(f.x, f.y, 6 + k * 22, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.type === 'number') {
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(f.text, f.x, f.y - k * 18);
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawWorld() {
    const cam = camera();
    drawFloor(cam);
    ctx.save();
    const shx = game.shake ? rnd(-game.shake, game.shake) : 0, shy = game.shake ? rnd(-game.shake, game.shake) : 0;
    ctx.translate(W / 2 + shx, H / 2 + shy); ctx.scale(SCALE, SCALE); ctx.translate(-cam.x, -cam.y);
    // gems
    for (const g of game.gems) {
      ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.t * 3);
      ctx.fillStyle = '#e03040'; ctx.fillRect(-4, -4, 8, 8);
      ctx.fillStyle = '#ffd0d0'; ctx.fillRect(-2, -2, 3, 3);
      ctx.restore();
    }
    // entities sorted by y
    const ents = game.enemies.slice();
    ents.sort((a, b) => a.y - b.y);
    let drewPlayer = false;
    for (const e of ents) {
      if (!drewPlayer && e.y > game.player.y) { drawPlayer(game.player); drewPlayer = true; }
      SPRITES[e.def.draw](e);
    }
    if (!drewPlayer) drawPlayer(game.player);
    drawEffects();
    ctx.restore();
  }

  function drawHUD() {
    const p = game.player;
    const pad = 12;
    // HP bar
    const bw = Math.min(260, W - 2 * pad - 60), bh = 16;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(pad, pad, bw, bh);
    ctx.fillStyle = '#c8202a'; ctx.fillRect(pad + 2, pad + 2, (bw - 4) * clamp(p.hp / p.maxHp, 0, 1), bh - 4);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('HP ' + Math.ceil(p.hp) + ' / ' + p.maxHp, pad + 6, pad + bh / 2);
    // XP bar
    const xy = pad + bh + 4;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(pad, xy, bw, 8);
    ctx.fillStyle = '#e8c830'; ctx.fillRect(pad + 1, xy + 1, (bw - 2) * clamp(p.xp / xpForLevel(p.level), 0, 1), 6);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif';
    ctx.fillText('LV ' + p.level, pad + bw + 8, xy + 2);
    // kills + timer
    ctx.textAlign = 'center'; ctx.font = 'bold 18px sans-serif';
    const m = Math.floor(game.elapsed / 60), s = Math.floor(game.elapsed % 60);
    ctx.fillStyle = '#fff'; ctx.fillText(m + ':' + (s < 10 ? '0' : '') + s, W / 2, pad + 10);
    ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = '#ffd0d0';
    ctx.fillText('KILLS ' + game.kills, W / 2, pad + 32);
    // weapons row
    let wx = pad, wy = xy + 16;
    for (const w of p.weapons) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(wx, wy, 26, 26);
      ctx.strokeStyle = w.def.color; ctx.lineWidth = 2; ctx.strokeRect(wx + 1, wy + 1, 24, 24);
      ctx.save(); ctx.translate(wx + 13, wy + 13); ctx.rotate(-0.8); ctx.strokeStyle = w.def.color; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(7, 0); ctx.stroke(); ctx.restore();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(w.level, wx + 24, wy + 24);
      wx += 30;
    }
    ctx.textBaseline = 'alphabetic';
    drawMuteButton();
    if (game.autoplay) { ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = '11px sans-serif'; ctx.textAlign = 'right'; ctx.fillText('AUTOPLAY', W - pad, H - pad); }
    // joystick
    if (input.touch && !game.autoplay) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(input.touch.ox, input.touch.oy, JOY_RADIUS, 0, TAU); ctx.stroke();
      const v = readTouch();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.arc(input.touch.ox + v.x * JOY_RADIUS, input.touch.oy + v.y * JOY_RADIUS, 22, 0, TAU); ctx.fill();
    }
  }

  function drawMuteButton() {
    const r = muteRect();
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
    // speaker glyph
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(cx - 10, cy - 4); ctx.lineTo(cx - 5, cy - 4); ctx.lineTo(cx + 1, cy - 9); ctx.lineTo(cx + 1, cy + 9); ctx.lineTo(cx - 5, cy + 4); ctx.lineTo(cx - 10, cy + 4); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    if (audio.muted) { ctx.beginPath(); ctx.moveTo(cx + 4, cy - 5); ctx.lineTo(cx + 12, cy + 5); ctx.moveTo(cx + 12, cy - 5); ctx.lineTo(cx + 4, cy + 5); ctx.stroke(); }
    else { ctx.beginPath(); ctx.arc(cx + 2, cy, 7, -0.9, 0.9); ctx.stroke(); ctx.beginPath(); ctx.arc(cx + 2, cy, 11, -0.9, 0.9); ctx.stroke(); }
  }

  function drawMenu() {
    const m = game.menu;
    ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(0, 0, W, H);
    const rects = menuRects();
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = 'bold 22px sans-serif';
    ctx.fillText('LEVEL UP!  Choose one', W / 2, rects[0].y - 24);
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i], c = m.choices[i];
      const sel = i === m.sel && !game.autoplay;
      ctx.fillStyle = sel ? '#3a3a44' : '#1c1c22';
      ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 10); ctx.fill();
      ctx.strokeStyle = sel ? '#fff' : c.color || '#888'; ctx.lineWidth = sel ? 3 : 2; ctx.stroke();
      ctx.fillStyle = c.color || '#fff'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText((i + 1) + '. ' + c.name, r.x + 14, r.y + 26);
      ctx.fillStyle = '#bbb'; ctx.font = '12px sans-serif';
      if (c.sub) ctx.fillText(c.sub, r.x + 14, r.y + 44);
      ctx.fillStyle = '#eee'; ctx.font = '13px sans-serif';
      wrapText(c.desc, r.x + 14, r.y + 64, r.w - 28, 16);
    }
    ctx.fillStyle = '#aaa'; ctx.font = '12px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('1 / 2 / 3, arrows + Enter, or tap', W / 2, rects[rects.length - 1].y + rects[rects.length - 1].h + 24);
  }

  function wrapText(text, x, y, maxW, lh) {
    const words = (text || '').split(' '); let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, x, y); line = w; y += lh; } else line = t;
    }
    if (line) ctx.fillText(line, x, y);
  }

  // ---- title screen: antifascist sticker -- black & red flags, three arrows down-left
  function drawFlag(x, y, color, lean) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(lean);
    ctx.strokeStyle = '#111'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -120); ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -120);
    ctx.quadraticCurveTo(35, -135, 70, -112);
    ctx.quadraticCurveTo(45, -95, 72, -70);
    ctx.quadraticCurveTo(35, -80, 0, -60);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#f4f1e8'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.restore();
  }

  function drawThreeArrows(x, y, size, t) {
    ctx.save(); ctx.translate(x, y);
    ctx.rotate(Math.PI * 0.75); // pointing down-left
    ctx.strokeStyle = '#111'; ctx.lineWidth = size * 0.14; ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
    for (let i = -1; i <= 1; i++) {
      const off = i * size * 0.3;
      const pulse = Math.sin(t * 4 + i) * size * 0.03;
      ctx.beginPath();
      ctx.moveTo(-size * 0.55 + pulse, off); ctx.lineTo(size * 0.5 + pulse, off);
      ctx.moveTo(size * 0.2 + pulse, off - size * 0.28); ctx.lineTo(size * 0.5 + pulse, off); ctx.lineTo(size * 0.2 + pulse, off + size * 0.28);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTitle() {
    const t = game.titleTime;
    ctx.fillStyle = '#141416'; ctx.fillRect(0, 0, W, H);
    // background stripes
    ctx.save(); ctx.globalAlpha = 0.08; ctx.strokeStyle = '#c8202a'; ctx.lineWidth = 18;
    for (let i = -H; i < W + H; i += 60) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i - H, H); ctx.stroke(); }
    ctx.restore();

    const portrait = H > W;
    const R = Math.min(W, H) * (portrait ? 0.3 : 0.26);
    const cx = W / 2, cy = portrait ? H * 0.36 : H * 0.42;
    const k = R / 150;
    // sticker
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.08 + Math.sin(t * 0.8) * 0.02);
    ctx.fillStyle = '#f4f1e8'; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
    ctx.lineWidth = 8 * k; ctx.strokeStyle = '#111'; ctx.stroke();
    ctx.lineWidth = 3 * k; ctx.strokeStyle = '#c8202a'; ctx.beginPath(); ctx.arc(0, 0, R - 12 * k, 0, TAU); ctx.stroke();
    // inner red half / black half disc
    ctx.beginPath(); ctx.arc(0, 0, R - 20 * k, 0, TAU); ctx.clip();
    ctx.fillStyle = '#c8202a'; ctx.fillRect(-R, -R, 2 * R, R * 0.95);
    ctx.fillStyle = '#111'; ctx.fillRect(-R, -R * 0.05, 2 * R, R * 1.1);
    // flags: crossed poles, cloth up in the red band
    ctx.save(); ctx.scale(k, k);
    drawFlag(-14, 85, '#0a0a0a', -0.5);
    drawFlag(14, 85, '#c8202a', 0.5);
    ctx.restore();
    // three arrows in white circle, lower half
    ctx.fillStyle = '#f4f1e8'; ctx.beginPath(); ctx.arc(0, 62 * k, 48 * k, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#111'; ctx.lineWidth = 4 * k; ctx.stroke();
    drawThreeArrows(0, 62 * k, 64 * k, t);
    ctx.restore();

    // title
    const fs = Math.min(W * 0.11, 64);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'italic bold ' + fs + 'px Impact, "Arial Black", sans-serif';
    const ty = cy + R + fs * 0.95;
    ctx.fillStyle = '#111'; ctx.fillText('ANTIFA', cx + 4, ty + 4);
    ctx.fillStyle = '#c8202a'; ctx.fillText('ANTIFA', cx, ty);
    ctx.fillStyle = '#111'; ctx.fillText('SURVIVORS', cx + 4, ty + fs * 1.05 + 4);
    ctx.fillStyle = '#f4f1e8'; ctx.fillText('SURVIVORS', cx, ty + fs * 1.05);
    // prompt
    const blink = Math.sin(t * 5) > -0.2;
    ctx.font = 'bold ' + Math.min(W * 0.045, 20) + 'px sans-serif';
    ctx.fillStyle = blink ? '#fff' : 'rgba(255,255,255,0.4)';
    ctx.fillText(game.autoplay ? 'AUTOPLAY starting...' : 'Press ENTER / SPACE or TAP to start', cx, ty + fs * 2.1);
    ctx.font = Math.min(W * 0.035, 14) + 'px sans-serif'; ctx.fillStyle = '#aaa';
    ctx.fillText('WASD / arrows to move  -  drag anywhere on touch  -  M mutes', cx, ty + fs * 2.1 + 26);
    ctx.fillText('The bat swings on its own. Keep moving.', cx, ty + fs * 2.1 + 46);
    ctx.textBaseline = 'alphabetic';
    drawMuteButton();
  }

  function drawEnded() {
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const fs = Math.min(W * 0.12, 60);
    ctx.font = 'italic bold ' + fs + 'px Impact, "Arial Black", sans-serif';
    const victory = game.ended === 'victory';
    ctx.fillStyle = victory ? '#f4f1e8' : '#c8202a';
    ctx.fillText(victory ? 'THEY SHALL NOT PASS' : 'OVERWHELMED', W / 2, H * 0.36);
    ctx.font = 'bold 18px sans-serif'; ctx.fillStyle = '#fff';
    const m = Math.floor(game.elapsed / 60), s = Math.floor(game.elapsed % 60);
    ctx.fillText('Kills: ' + game.kills + '    Level: ' + game.player.level + '    Time: ' + m + ':' + (s < 10 ? '0' : '') + s, W / 2, H * 0.36 + fs * 0.9);
    ctx.font = 'bold 16px sans-serif'; ctx.fillStyle = Math.sin(game.titleTime * 5) > -0.2 ? '#fff' : '#888';
    ctx.fillText('ENTER / SPACE / TAP to go again', W / 2, H * 0.36 + fs * 0.9 + 36);
    ctx.textBaseline = 'alphabetic';
  }

  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (game.mode === 'title') { drawTitle(); return; }
    drawWorld();
    drawHUD();
    if (game.mode === 'running' && game.menu) drawMenu();
    if (game.mode === 'ended') drawEnded();
  }

  // ---------------------------------------------------------------- state contract
  function publishState() {
    const p = game.player;
    let hostile = 0;
    if (game.mode !== 'title') for (const e of game.enemies) if (e.hostile) hostile++;
    window.__state = {
      mode: game.mode,
      alive: game.mode === 'running' || (game.mode === 'ended' && game.ended === 'victory'),
      kills: game.kills,
      level: p ? p.level : 1,
      elapsed: game.elapsed,
      weapons: p ? p.weapons.map((w) => w.def.name) : [],
      enemies: hostile,
      player: p ? { x: p.x, y: p.y } : { x: 0, y: 0 },
      autoplay: game.autoplay,
      audio: { playing: audio.playing, muted: audio.muted },
      passives: p ? p.passives.map((x) => x.def.name) : [],
      evolutions: game.evolutions.slice(),
      bystanders: game.bystanders.length,
      nipsters: { hidden: game.nipsters.hidden, revealed: game.nipsters.revealed },
      bosses: { spawned: game.bosses.spawned, defeated: game.bosses.defeated },
      stage: game.stage,
      ended: game.ended,
      hp: p ? p.hp : 0,
      maxHp: p ? p.maxHp : 0,
    };
  }

  // ---------------------------------------------------------------- main loop (fixed timestep, 60 Hz)
  function frame(now) {
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.25) dt = 0.25;
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 8) { update(STEP); acc -= STEP; steps++; }
    if (steps === 8) acc = 0;
    render();
    publishState();
    requestAnimationFrame(frame);
  }
  publishState();
  requestAnimationFrame(frame);

  // debug / checker convenience
  window.__game = game;
})();
