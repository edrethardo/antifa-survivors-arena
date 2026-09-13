// ---------------------------------------------------------------------------
// Antifa Survivors -- core engine (Round 1)
// Fixed-timestep loop, WASD/arrow + virtual-joystick input, one weapon
// (Baseball bat), one enemy (Skinhead goon) spawning in rising-density waves,
// collision/damage/death, HUD, title screen, and a scripted autoplay policy.
// ---------------------------------------------------------------------------

(function () {
  'use strict';

  if (!CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      if (typeof r === 'number') r = { tl: r, tr: r, br: r, bl: r };
      this.beginPath();
      this.moveTo(x + r.tl, y);
      this.lineTo(x + w - r.tr, y);
      this.arcTo(x + w, y, x + w, y + r.tr, r.tr);
      this.lineTo(x + w, y + h - r.br);
      this.arcTo(x + w, y + h, x + w - r.br, y + h, r.br);
      this.lineTo(x + r.bl, y + h);
      this.arcTo(x, y + h, x, y + h - r.bl, r.bl);
      this.lineTo(x, y + r.tl);
      this.arcTo(x, y, x + r.tl, y, r.tl);
      this.closePath();
      return this;
    };
  }

  const WEAPONS = window.GAME_DATA.WEAPONS;
  const ENEMIES = window.GAME_DATA.ENEMIES;
  const WEAPON_BY_ID = {};
  WEAPONS.forEach(w => { WEAPON_BY_ID[w.id] = w; });

  const params = new URLSearchParams(location.search);
  const autoplayParam = params.get('autoplay') === '1';

  // ---- canvas / dpr setup --------------------------------------------------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let dpr = Math.max(1, window.devicePixelRatio || 1);
  let cssW = 0, cssH = 0;

  function resize() {
    cssW = window.innerWidth;
    cssH = window.innerHeight;
    dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  resize();

  // ---- input ----------------------------------------------------------------
  const keys = Object.create(null);
  const MOVE_KEYS = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
  ]);

  const joystick = { active: false, id: null, ox: 0, oy: 0, cx: 0, cy: 0, maxR: 55 };

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if ((e.code === 'Enter' || e.code === 'Space') && game.mode === 'title') {
      startRun();
    }
    if ((e.code === 'Enter' || e.code === 'Space') && game.mode === 'ended' && !game.autoplay) {
      game.mode = 'title';
      titleT = 0;
    }
    if (MOVE_KEYS.has(e.code)) e.preventDefault();
  }, { passive: false });

  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function canvasPoint(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (game.mode === 'title') { startRun(); return; }
    if (game.mode === 'ended') { if (!game.autoplay) { game.mode = 'title'; titleT = 0; } return; }
    if (game.mode === 'running' && !game.autoplay) {
      const p = canvasPoint(e);
      joystick.active = true;
      joystick.id = e.pointerId;
      joystick.ox = p.x; joystick.oy = p.y;
      joystick.cx = p.x; joystick.cy = p.y;
    }
  }, { passive: false });

  canvas.addEventListener('pointermove', (e) => {
    if (joystick.active && e.pointerId === joystick.id) {
      e.preventDefault();
      const p = canvasPoint(e);
      joystick.cx = p.x; joystick.cy = p.y;
    }
  }, { passive: false });

  function releasePointer(e) {
    if (joystick.active && e.pointerId === joystick.id) joystick.active = false;
  }
  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', releasePointer);
  canvas.addEventListener('pointerleave', releasePointer);

  function keyboardVector() {
    let x = 0, y = 0;
    if (keys.KeyA || keys.ArrowLeft) x -= 1;
    if (keys.KeyD || keys.ArrowRight) x += 1;
    if (keys.KeyW || keys.ArrowUp) y -= 1;
    if (keys.KeyS || keys.ArrowDown) y += 1;
    if (x !== 0 || y !== 0) {
      const len = Math.hypot(x, y);
      x /= len; y /= len;
    }
    return { x, y };
  }

  function joystickVector() {
    const dx = joystick.cx - joystick.ox;
    const dy = joystick.cy - joystick.oy;
    const len = Math.hypot(dx, dy);
    if (len < 4) return { x: 0, y: 0 };
    const clamped = Math.min(len, joystick.maxR);
    return { x: (dx / len) * (clamped / joystick.maxR), y: (dy / len) * (clamped / joystick.maxR) };
  }

  function playerInputVector() {
    if (joystick.active) return joystickVector();
    return keyboardVector();
  }

  // ---- game state -------------------------------------------------------
  const game = {
    mode: 'title',           // title | running | ended
    autoplay: autoplayParam,
    kills: 0,
    level: 1,
    elapsed: 0,
    endedReason: false,      // false | 'death' | 'victory'
    titleAutoStartTimer: 1.0,
  };

  let player = null;
  let enemies = [];
  let effects = [];
  let spawner = { timer: 1.2 };
  let titleT = 0;

  function makePlayer() {
    return {
      x: 0, y: 0, vx: 0, vy: 0,
      hp: 100, maxHp: 100,
      speed: 190,
      radius: 16,
      facing: 0,
      invuln: 0,
      weapons: [{ id: 'bat', level: 1, cooldown: 0.4 }],
    };
  }

  function resetRun() {
    player = makePlayer();
    enemies = [];
    effects = [];
    spawner = { timer: 1.2 };
    game.kills = 0;
    game.level = 1;
    game.elapsed = 0;
    game.endedReason = false;
    game.mode = 'running';
  }

  function startRun() {
    resetRun();
    ensureAudioResumed();
  }

  function ensureAudioResumed() {
    // Hook for round 2's WebAudio soundtrack; harmless no-op for now.
  }

  // ---- spawning -----------------------------------------------------------
  function spawnEnemy() {
    const def = ENEMIES[Math.floor(Math.random() * ENEMIES.length)];
    const angle = Math.random() * Math.PI * 2;
    const viewR = Math.max(cssW, cssH) / 2;
    const dist = viewR + 140 + Math.random() * 120;
    enemies.push({
      def,
      x: player.x + Math.cos(angle) * dist,
      y: player.y + Math.sin(angle) * dist,
      hp: def.hp,
      maxHp: def.hp,
      kbX: 0, kbY: 0,
      contactCd: 0,
    });
  }

  function updateSpawner(dt) {
    spawner.timer -= dt;
    if (spawner.timer <= 0) {
      const interval = Math.max(0.32, 1.7 - game.elapsed * 0.018);
      spawner.timer = interval;
      const count = 1 + Math.floor(game.elapsed / 32);
      for (let i = 0; i < count; i++) spawnEnemy();
    }
  }

  // ---- weapons --------------------------------------------------------------
  function nearestEnemy(x, y, maxDist) {
    let best = null, bestD = maxDist * maxDist;
    for (const en of enemies) {
      const dx = en.x - x, dy = en.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD) { bestD = d2; best = en; }
    }
    return best;
  }

  function angleDiff(a, b) {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function updateFacing(inputVec) {
    const target = nearestEnemy(player.x, player.y, 320);
    if (target) {
      player.facing = Math.atan2(target.y - player.y, target.x - player.x);
    } else if (inputVec.x !== 0 || inputVec.y !== 0) {
      player.facing = Math.atan2(inputVec.y, inputVec.x);
    }
    // else: no threat and no movement -- keep the last facing.
  }

  function fireBat(inst, lvl) {
    const facing = player.facing;
    const halfArc = (lvl.arcDeg * Math.PI / 180) / 2;
    for (const en of enemies) {
      const dx = en.x - player.x, dy = en.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > lvl.range + en.def.radius) continue;
      const ang = Math.atan2(dy, dx);
      if (Math.abs(angleDiff(ang, facing)) > halfArc) continue;
      damageEnemy(en, lvl.damage);
      const kAng = dist > 0.001 ? Math.atan2(dy, dx) : facing;
      en.kbX += Math.cos(kAng) * lvl.knockback;
      en.kbY += Math.sin(kAng) * lvl.knockback;
    }

    effects.push({
      type: 'swing',
      x: player.x, y: player.y,
      facing, arcDeg: lvl.arcDeg, range: lvl.range,
      t: 0, duration: 0.16,
    });
  }

  function updateWeapons(dt) {
    for (const inst of player.weapons) {
      inst.cooldown -= dt;
      if (inst.cooldown <= 0) {
        const def = WEAPON_BY_ID[inst.id];
        const lvl = def.levels[inst.level - 1];
        if (def.id === 'bat') fireBat(inst, lvl);
        inst.cooldown += lvl.cooldown;
      }
    }
  }

  // ---- damage / death -------------------------------------------------------
  function damageEnemy(en, dmg) {
    en.hp -= dmg;
    effects.push({ type: 'hit', x: en.x, y: en.y, t: 0, duration: 0.12 });
    if (en.hp <= 0) {
      en.dead = true;
      game.kills += 1;
      effects.push({ type: 'death', x: en.x, y: en.y, t: 0, duration: 0.3 });
    }
  }

  function damagePlayer(amount) {
    player.hp -= amount;
    player.invuln = 0.6;
    effects.push({ type: 'playerhit', t: 0, duration: 0.25 });
    if (player.hp <= 0) {
      player.hp = 0;
      game.mode = 'ended';
      game.endedReason = 'death';
    }
  }

  // ---- autoplay policy --------------------------------------------------
  // Melee weapon means full-time retreat would outrun the arc and never
  // score a hit, so the policy only kites away from the nearest cluster
  // when it's actually dangerous (surrounded, or low HP); otherwise it
  // strafes around the nearest threat to stay inside swing range and let
  // the auto-fire weapon do the work.
  function autoplayVector() {
    const DANGER_RADIUS = 95;
    let nearD = Infinity, nearX = 0, nearY = 0;
    let sumX = 0, sumY = 0, dangerCount = 0;
    for (const en of enemies) {
      const dx = en.x - player.x, dy = en.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d < nearD) { nearD = d; nearX = en.x; nearY = en.y; }
      if (d < DANGER_RADIUS) { sumX += en.x; sumY += en.y; dangerCount++; }
    }
    if (enemies.length === 0) {
      const t = game.elapsed * 0.35;
      return { x: Math.cos(t), y: Math.sin(t) * 0.6 };
    }
    const surrounded = dangerCount >= 3;
    const lowHp = player.hp / player.maxHp < 0.35;
    if (surrounded || lowHp) {
      const cx = dangerCount > 0 ? sumX / dangerCount : nearX;
      const cy = dangerCount > 0 ? sumY / dangerCount : nearY;
      const dx = player.x - cx, dy = player.y - cy;
      const len = Math.hypot(dx, dy) || 1;
      return { x: dx / len, y: dy / len };
    }
    // strafe around the nearest enemy, alternating direction slowly
    const ang = Math.atan2(nearY - player.y, nearX - player.x);
    const side = Math.sin(game.elapsed * 0.6) >= 0 ? 1 : -1;
    const strafeAng = ang + (Math.PI / 2) * side;
    return { x: Math.cos(strafeAng), y: Math.sin(strafeAng) };
  }

  // ---- update -------------------------------------------------------------
  function updateEnemies(dt) {
    for (const en of enemies) {
      const dx = player.x - en.x, dy = player.y - en.y;
      const dist = Math.hypot(dx, dy) || 1;
      const spd = en.def.speed;
      let mx = (dx / dist) * spd;
      let my = (dy / dist) * spd;
      // knockback impulse decays
      en.kbX *= Math.pow(0.001, dt);
      en.kbY *= Math.pow(0.001, dt);
      en.x += (mx + en.kbX) * dt;
      en.y += (my + en.kbY) * dt;

      en.contactCd -= dt;
      const rr = en.def.radius + player.radius;
      if (dist < rr && player.invuln <= 0 && en.contactCd <= 0) {
        damagePlayer(en.def.contactDamage);
        en.contactCd = 0.5;
      }
    }
    enemies = enemies.filter(en => !en.dead);
  }

  function updateEffects(dt) {
    for (const fx of effects) fx.t += dt;
    effects = effects.filter(fx => fx.t < fx.duration);
  }

  function tick(dt) {
    if (game.mode === 'title') {
      titleT += dt;
      if (game.autoplay) {
        game.titleAutoStartTimer -= dt;
        if (game.titleAutoStartTimer <= 0) startRun();
      }
      syncState();
      return;
    }

    if (game.mode === 'ended') {
      if (game.autoplay) {
        game.titleAutoStartTimer -= dt;
        if (game.titleAutoStartTimer <= 0) {
          game.titleAutoStartTimer = 2.5;
          startRun();
        }
      }
      syncState();
      return;
    }

    // running
    game.elapsed += dt;

    const inputVec = game.autoplay ? autoplayVector() : playerInputVector();
    player.vx = inputVec.x * player.speed;
    player.vy = inputVec.y * player.speed;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    updateFacing(inputVec);
    if (player.invuln > 0) player.invuln -= dt;

    updateSpawner(dt);
    updateWeapons(dt);
    updateEnemies(dt);
    updateEffects(dt);

    syncState();
  }

  // ---- state contract -------------------------------------------------------
  function syncState() {
    window.__state = {
      mode: game.mode,
      alive: player ? player.hp > 0 : false,
      kills: game.kills,
      level: game.level,
      elapsed: Number(game.elapsed.toFixed(2)),
      weapons: player ? player.weapons.map(w => WEAPON_BY_ID[w.id].name) : [],
      enemies: enemies.length,
      player: { x: player ? player.x : 0, y: player ? player.y : 0 },
      autoplay: game.autoplay,
      audio: { playing: false, muted: false },
      ended: game.mode === 'ended' ? game.endedReason : false,
    };
  }
  syncState();

  // ---- rendering: world -----------------------------------------------------
  function worldToScreen(x, y) {
    return { x: x - player.x + cssW / 2, y: y - player.y + cssH / 2 };
  }

  function drawGrid() {
    const spacing = 64;
    const offX = ((-player.x % spacing) + spacing) % spacing;
    const offY = ((-player.y % spacing) + spacing) % spacing;
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offX; x < cssW; x += spacing) {
      ctx.moveTo(x, 0); ctx.lineTo(x, cssH);
    }
    for (let y = offY; y < cssH; y += spacing) {
      ctx.moveTo(0, y); ctx.lineTo(cssW, y);
    }
    ctx.stroke();
  }

  function drawPlayer() {
    const s = worldToScreen(player.x, player.y);
    const flash = player.invuln > 0 && Math.floor(game.elapsed * 20) % 2 === 0;
    ctx.save();
    ctx.translate(s.x, s.y);
    const facing = player.facing;

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, player.radius + 6, player.radius * 0.9, player.radius * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();

    // body (hoodie)
    ctx.fillStyle = flash ? '#888' : '#1c1c1c';
    ctx.beginPath();
    ctx.roundRect(-11, -6, 22, 26, 6);
    ctx.fill();

    // scarf
    ctx.fillStyle = '#c31f2b';
    ctx.beginPath();
    ctx.ellipse(0, -2, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // head + mask
    ctx.fillStyle = '#1c1c1c';
    ctx.beginPath();
    ctx.arc(0, -16, 10, 0, Math.PI * 2);
    ctx.fill();
    // eyes slit
    ctx.fillStyle = '#e8e8e8';
    const ex = Math.cos(facing) * 3;
    const ey = -16 + Math.sin(facing) * 1.5;
    ctx.beginPath();
    ctx.roundRect(ex - 5, ey - 1.5, 10, 3, 1.5);
    ctx.fill();

    // facing indicator (bat)
    ctx.save();
    ctx.rotate(facing);
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(8, 4);
    ctx.lineTo(24, 8);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  function drawEnemy(en) {
    const s = worldToScreen(en.x, en.y);
    ctx.save();
    ctx.translate(s.x, s.y);

    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(0, en.def.radius + 4, en.def.radius * 0.8, en.def.radius * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();

    // jacket torso
    ctx.fillStyle = en.def.jacketColor;
    ctx.beginPath();
    ctx.roundRect(-10, -6, 20, 20, 4);
    ctx.fill();

    // boots
    ctx.fillStyle = en.def.bootColor;
    ctx.fillRect(-9, 12, 7, 6);
    ctx.fillRect(2, 12, 7, 6);

    // bald head
    ctx.fillStyle = '#c98f6b';
    ctx.beginPath();
    ctx.arc(0, -14, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // hp bar
    if (en.hp < en.maxHp) {
      const w = 24;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(s.x - w / 2, s.y - en.def.radius - 14, w, 4);
      ctx.fillStyle = '#e23b3b';
      ctx.fillRect(s.x - w / 2, s.y - en.def.radius - 14, w * Math.max(0, en.hp / en.maxHp), 4);
    }
  }

  function drawEffects() {
    for (const fx of effects) {
      const p = fx.t / fx.duration;
      if (fx.type === 'swing') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(fx.facing);
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = '#e8e8e8';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        const halfArc = (fx.arcDeg * Math.PI / 180) / 2;
        ctx.beginPath();
        ctx.arc(0, 0, fx.range * (0.4 + 0.6 * p), -halfArc, halfArc);
        ctx.stroke();
        ctx.restore();
        ctx.globalAlpha = 1;
      } else if (fx.type === 'hit') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(s.x, s.y, 6 + p * 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (fx.type === 'death') {
        const s = worldToScreen(fx.x, fx.y);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = '#c31f2b';
        ctx.lineWidth = 3;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const r = 4 + p * 18;
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r);
          ctx.stroke();
        }
        ctx.restore();
      } else if (fx.type === 'playerhit') {
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.35;
        ctx.fillStyle = '#c31f2b';
        ctx.fillRect(0, 0, cssW, cssH);
        ctx.restore();
      }
    }
  }

  function drawHUD() {
    // HP bar
    const barW = Math.min(280, cssW - 32);
    const barX = 16, barY = 16;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(barX - 3, barY - 3, barW + 6, 22);
    ctx.fillStyle = '#3a0d0d';
    ctx.fillRect(barX, barY, barW, 16);
    const hpFrac = Math.max(0, player.hp / player.maxHp);
    ctx.fillStyle = hpFrac > 0.3 ? '#3fc25b' : '#e23b3b';
    ctx.fillRect(barX, barY, barW * hpFrac, 16);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.strokeRect(barX, barY, barW, 16);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.ceil(player.hp)} / ${player.maxHp}`, barX + barW / 2, barY + 12);

    // kills / timer
    ctx.textAlign = 'left';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(`Kills: ${game.kills}`, barX, barY + 42);
    const t = game.elapsed;
    const mm = Math.floor(t / 60).toString().padStart(2, '0');
    const ss = Math.floor(t % 60).toString().padStart(2, '0');
    ctx.textAlign = 'right';
    ctx.fillText(`${mm}:${ss}`, cssW - 16, barY + 12);
    ctx.textAlign = 'left';

    if (game.autoplay) {
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font = '11px sans-serif';
      ctx.fillText('AUTOPLAY', barX, barY + 60);
    }

    // joystick visual
    if (joystick.active) {
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(joystick.ox, joystick.oy, joystick.maxR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      const dx = joystick.cx - joystick.ox, dy = joystick.cy - joystick.oy;
      const len = Math.min(Math.hypot(dx, dy), joystick.maxR);
      const ang = Math.atan2(dy, dx);
      ctx.arc(joystick.ox + Math.cos(ang) * len, joystick.oy + Math.sin(ang) * len, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawEndScreen() {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e23b3b';
    ctx.font = 'bold 42px sans-serif';
    ctx.fillText('YOU FELL', cssW / 2, cssH / 2 - 20);
    ctx.fillStyle = '#fff';
    ctx.font = '18px sans-serif';
    ctx.fillText(`Kills: ${game.kills}   Time: ${game.elapsed.toFixed(1)}s`, cssW / 2, cssH / 2 + 16);
    if (!game.autoplay) {
      ctx.font = '14px sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillText('press start or tap to continue', cssW / 2, cssH / 2 + 46);
    }
    ctx.restore();
  }

  // ---- rendering: title screen ----------------------------------------------
  function jaggedCircle(cx, cy, r, seed, jag) {
    ctx.beginPath();
    const N = 28;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const rr = r + Math.sin(a * 7 + seed) * jag + Math.sin(a * 3 + seed * 2) * jag * 0.5;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawArrow(cx, cy, len, width, angle) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(-len / 2, -width / 2);
    ctx.lineTo(len * 0.15, -width / 2);
    ctx.lineTo(len * 0.15, -width * 1.4);
    ctx.lineTo(len / 2, 0);
    ctx.lineTo(len * 0.15, width * 1.4);
    ctx.lineTo(len * 0.15, width / 2);
    ctx.lineTo(-len / 2, width / 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawFlag(x, y, h, color, phase) {
    ctx.save();
    ctx.translate(x, y);
    // pole
    ctx.strokeStyle = '#5a5a5a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -h);
    ctx.stroke();
    // cloth
    ctx.fillStyle = color;
    ctx.beginPath();
    const w = h * 0.65, ch = h * 0.42;
    ctx.moveTo(0, -h);
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const wave = Math.sin(t * Math.PI * 2 + phase) * 4;
      ctx.lineTo(t * w, -h + ch * 0.15 + wave);
    }
    for (let i = 10; i >= 0; i--) {
      const t = i / 10;
      const wave = Math.sin(t * Math.PI * 2 + phase + 1) * 4;
      ctx.lineTo(t * w, -h + ch + wave);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawTitle() {
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, cssW, cssH);

    const cx = cssW / 2;
    const cy = cssH * 0.42;
    const R = Math.min(cssW, cssH) * 0.30;

    // two waving flags behind the badge
    drawFlag(cx - R * 1.15, cy + R * 0.85, R * 1.5, '#111111', titleT * 2);
    drawFlag(cx + R * 1.15, cy + R * 0.85, R * 1.5, '#c31f2b', titleT * 2 + 0.7);

    // sticker badge
    ctx.save();
    jaggedCircle(cx, cy, R, 1.3, 3.5);
    ctx.fillStyle = '#c31f2b';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#f4f0e6';
    ctx.stroke();
    ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.fillRect(cx - R, cy - R, R * 2, R * 0.5);
    ctx.restore();

    // three arrows pointing down-left inside the badge
    const arrowAngle = (Math.PI * 3) / 4; // down-left
    ctx.fillStyle = '#f4f0e6';
    const spread = R * 0.34;
    for (let i = -1; i <= 1; i++) {
      const perp = arrowAngle - Math.PI / 2;
      const ox = Math.cos(perp) * i * spread * 0.6;
      const oy = Math.sin(perp) * i * spread * 0.6;
      drawArrow(cx + ox, cy + oy, R * 1.05, R * 0.11, arrowAngle);
    }

    // title text
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f4f0e6';
    ctx.font = `bold ${Math.round(R * 0.38)}px sans-serif`;
    ctx.save();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    const titleY = cy + R + Math.round(R * 0.55);
    ctx.strokeText('ANTIFA', cx, titleY);
    ctx.fillText('ANTIFA', cx, titleY);
    ctx.strokeText('SURVIVORS', cx, titleY + R * 0.4);
    ctx.fillText('SURVIVORS', cx, titleY + R * 0.4);
    ctx.restore();

    // prompt
    const pulse = 0.55 + 0.45 * Math.sin(titleT * 4);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#fff';
    ctx.font = '16px sans-serif';
    ctx.fillText(
      game.autoplay ? 'AUTOPLAY STARTING…' : 'press ENTER / SPACE or tap to start',
      cx, cssH - 40
    );
    ctx.globalAlpha = 1;
  }

  // ---- main loop --------------------------------------------------------
  const STEP = 1 / 60;
  let acc = 0;
  let last = performance.now();

  function render() {
    if (game.mode === 'title') {
      drawTitle();
      return;
    }
    ctx.fillStyle = '#141414';
    ctx.fillRect(0, 0, cssW, cssH);
    drawGrid();
    for (const en of enemies) drawEnemy(en);
    drawPlayer();
    drawEffects();
    drawHUD();
    if (game.mode === 'ended') drawEndScreen();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 8) {
      tick(STEP);
      acc -= STEP;
      steps++;
    }
    render();
  }
  requestAnimationFrame(frame);
})();
