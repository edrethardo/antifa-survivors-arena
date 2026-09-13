// ============================================================================
// Antifa Survivors -- core game loop, round 1.
// Fixed-timestep (60Hz) update, canvas-drawn everything (no images/audio files).
// ============================================================================

(function () {
  'use strict';

  // ---------------------------------------------------------------- canvas
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, DPR = 1;

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // ------------------------------------------------------------- query params
  const params = new URLSearchParams(location.search);
  const AUTOPLAY = params.get('autoplay') === '1';

  // -------------------------------------------------------------- game state
  const STATE_TITLE = 'title';
  const STATE_RUNNING = 'running';
  const STATE_ENDED = 'ended';

  const world = {
    mode: STATE_TITLE,
    alive: true,
    kills: 0,
    level: 1,
    elapsed: 0,
    enemies: [],
    projectiles: [], // melee swings represented briefly for rendering
    particles: [],
    waveIndex: 0,
    spawnTimer: 0,
    spawnedInWave: 0,
    time: 0,
    ended: false,
  };

  const player = {
    x: 0, y: 0,
    radius: 16,
    speed: 170,
    hp: 100,
    maxHp: 100,
    facing: { x: 1, y: 0 },
    invuln: 0,
    damageMult: 1,
    speedMult: 1,
    armour: 0,
    amount: 0,
    cooldownMult: 1,
    areaMult: 1,
  };

  const weapons = []; // active weapon instances: { id, level, cooldownRemaining }

  function addWeapon(id) {
    if (weapons.find(w => w.id === id)) return;
    weapons.push({ id, level: 1, cooldownRemaining: 0, swingT: 0 });
  }

  function weaponDef(id) {
    return WEAPON_DATA.find(w => w.id === id);
  }

  function weaponLevelStats(id, level) {
    const def = weaponDef(id);
    const idx = Math.min(level, def.levels.length) - 1;
    return def.levels[idx];
  }

  // ---------------------------------------------------------------- input
  const keys = {};
  let joystick = { active: false, startX: 0, startY: 0, dx: 0, dy: 0, id: null };
  let inputVec = { x: 0, y: 0 };

  window.addEventListener('keydown', (e) => {
    keys[e.key.toLowerCase()] = true;
    if (world.mode === STATE_TITLE && (e.key === ' ' || e.key === 'Enter')) {
      startRun(false);
    }
    if (e.key.toLowerCase() === 'm') {
      AudioSys.toggleMute();
    }
    if (e.key === ' ') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
  });

  function pointerPos(e) {
    const t = e.touches ? e.touches[0] : e;
    const rect = canvas.getBoundingClientRect();
    return { x: t.clientX - rect.left, y: t.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    AudioSys.start();
    if (world.mode === STATE_TITLE) {
      startRun(false);
      return;
    }
    if (world.mode === STATE_ENDED) {
      resetToTitle();
      return;
    }
    // check mute button hit region (top-right corner)
    const p = pointerPos(e);
    if (p.x > W - 54 && p.y < 54) {
      AudioSys.toggleMute();
      return;
    }
    joystick.active = true;
    joystick.id = e.pointerId;
    joystick.startX = p.x;
    joystick.startY = p.y;
    joystick.dx = 0;
    joystick.dy = 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!joystick.active || e.pointerId !== joystick.id) return;
    const p = pointerPos(e);
    let dx = p.x - joystick.startX;
    let dy = p.y - joystick.startY;
    const maxR = 60;
    const len = Math.hypot(dx, dy);
    if (len > maxR) { dx = dx / len * maxR; dy = dy / len * maxR; }
    joystick.dx = dx;
    joystick.dy = dy;
  });
  function endJoystick(e) {
    if (e.pointerId !== joystick.id) return;
    joystick.active = false;
    joystick.dx = 0;
    joystick.dy = 0;
  }
  canvas.addEventListener('pointerup', endJoystick);
  canvas.addEventListener('pointercancel', endJoystick);
  canvas.addEventListener('touchstart', (e) => { e.preventDefault(); }, { passive: false });
  canvas.addEventListener('touchmove', (e) => { e.preventDefault(); }, { passive: false });

  function readInput() {
    if (world.mode === STATE_RUNNING && world.autoplay) {
      return autoplayInput();
    }
    let x = 0, y = 0;
    if (keys['a'] || keys['arrowleft']) x -= 1;
    if (keys['d'] || keys['arrowright']) x += 1;
    if (keys['w'] || keys['arrowup']) y -= 1;
    if (keys['s'] || keys['arrowdown']) y += 1;
    if (joystick.active) {
      const len = Math.hypot(joystick.dx, joystick.dy);
      if (len > 8) {
        x = joystick.dx / 60;
        y = joystick.dy / 60;
      }
    }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  }

  // -------------------------------------------------------------- autoplay
  function autoplayInput() {
    // Kite away from the nearest cluster of enemies; simple centroid-flee.
    if (world.enemies.length === 0) return { x: 0, y: 0 };
    let cx = 0, cy = 0, n = 0;
    const nearRadius = 220;
    for (const e of world.enemies) {
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < nearRadius) { cx += e.x; cy += e.y; n++; }
    }
    if (n === 0) {
      // no immediate threat: drift toward map center gently
      const dx = 0 - player.x, dy = 0 - player.y;
      const len = Math.hypot(dx, dy) || 1;
      return { x: dx / len * 0.3, y: dy / len * 0.3 };
    }
    cx /= n; cy /= n;
    let dx = player.x - cx, dy = player.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }

  // ------------------------------------------------------------ spawning
  function worldToScreen(x, y) {
    return { x: x - player.x + W / 2, y: y - player.y + H / 2 };
  }

  function spawnEnemy() {
    const def = ENEMY_DATA[0]; // skinhead only, round 1
    // spawn just off-screen in a ring around the player
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.max(W, H) / 2 + 60 + Math.random() * 80;
    const x = player.x + Math.cos(angle) * dist;
    const y = player.y + Math.sin(angle) * dist;
    world.enemies.push({
      defId: def.id,
      x, y,
      hp: def.hp,
      maxHp: def.hp,
      speed: def.speed,
      damage: def.damage,
      radius: def.radius,
      contactCooldown: 0,
      knockbackX: 0,
      knockbackY: 0,
      hitFlash: 0,
    });
  }

  function updateSpawning(dt) {
    const waveCount = waveEnemyCount(world.waveIndex);
    world.spawnTimer -= dt;
    if (world.spawnTimer <= 0 && world.spawnedInWave < waveCount) {
      spawnEnemy();
      world.spawnedInWave++;
      world.spawnTimer = waveSpawnIntervalMs(world.waveIndex);
    }
    if (world.spawnedInWave >= waveCount && world.enemies.length === 0) {
      world.waveIndex++;
      world.spawnedInWave = 0;
      world.spawnTimer = 400;
    }
  }

  // -------------------------------------------------------------- weapons
  function updateWeapons(dtMs) {
    for (const w of weapons) {
      w.cooldownRemaining -= dtMs;
      if (w.swingT > 0) w.swingT -= dtMs;
      if (w.cooldownRemaining <= 0) {
        fireWeapon(w);
        const stats = weaponLevelStats(w.id, w.level);
        w.cooldownRemaining = stats.cooldown * player.cooldownMult;
        w.swingT = 180;
      }
    }
  }

  function fireWeapon(w) {
    if (w.id === 'bat') {
      const stats = weaponLevelStats(w.id, w.level);
      const range = stats.range * player.areaMult;
      const arcRad = (stats.arc * Math.PI) / 180;
      const facingAngle = Math.atan2(player.facing.y, player.facing.x);
      const dmg = stats.damage * player.damageMult;
      let hitAny = false;
      for (const e of world.enemies) {
        const dx = e.x - player.x, dy = e.y - player.y;
        const dist = Math.hypot(dx, dy);
        if (dist > range + e.radius) continue;
        const angleToE = Math.atan2(dy, dx);
        let diff = angleToE - facingAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) <= arcRad / 2) {
          damageEnemy(e, dmg);
          const kb = stats.knockback;
          const len = dist || 1;
          e.knockbackX += (dx / len) * kb;
          e.knockbackY += (dy / len) * kb;
          hitAny = true;
        }
      }
      if (hitAny) AudioSys.blip(120, 0.06, 'square');
      world.particles.push({
        type: 'swing', x: player.x, y: player.y, angle: facingAngle,
        arc: arcRad, range, t: 160, maxT: 160,
      });
    }
  }

  function damageEnemy(e, dmg) {
    e.hp -= dmg;
    e.hitFlash = 100;
    if (e.hp <= 0 && !e.dead) {
      e.dead = true;
      world.kills++;
      AudioSys.blip(90, 0.08, 'sawtooth');
    }
  }

  // -------------------------------------------------------------- update
  const FIXED_DT = 1000 / 60;
  let accumulator = 0;
  let lastTime = performance.now();

  function startRun(autoplay) {
    world.mode = STATE_RUNNING;
    world.alive = true;
    world.kills = 0;
    world.level = 1;
    world.elapsed = 0;
    world.enemies = [];
    world.particles = [];
    world.waveIndex = 0;
    world.spawnTimer = 300;
    world.spawnedInWave = 0;
    world.ended = false;
    world.autoplay = autoplay;
    player.x = 0; player.y = 0;
    player.hp = player.maxHp;
    player.invuln = 0;
    weapons.length = 0;
    addWeapon('bat');
    AudioSys.start();
  }

  function resetToTitle() {
    world.mode = STATE_TITLE;
  }

  function endRun() {
    world.mode = STATE_ENDED;
    world.alive = false;
    world.ended = 'death';
  }

  function update(dtMs) {
    if (world.mode !== STATE_RUNNING) return;
    world.elapsed += dtMs / 1000;
    world.time += dtMs;

    const input = readInput();
    if (Math.abs(input.x) > 0.01 || Math.abs(input.y) > 0.01) {
      player.facing.x = input.x;
      player.facing.y = input.y;
    }
    const spd = player.speed * player.speedMult * (dtMs / 1000);
    player.x += input.x * spd;
    player.y += input.y * spd;

    if (player.invuln > 0) player.invuln -= dtMs;

    updateSpawning(dtMs);
    updateWeapons(dtMs);

    // enemies
    for (const e of world.enemies) {
      if (e.dead) continue;
      const dx = player.x - e.x, dy = player.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      let mx = (dx / dist) * e.speed * (dtMs / 1000);
      let my = (dy / dist) * e.speed * (dtMs / 1000);
      // knockback decay
      if (Math.abs(e.knockbackX) > 1 || Math.abs(e.knockbackY) > 1) {
        mx += e.knockbackX * (dtMs / 1000);
        my += e.knockbackY * (dtMs / 1000);
        e.knockbackX *= 0.85;
        e.knockbackY *= 0.85;
      }
      e.x += mx;
      e.y += my;
      if (e.hitFlash > 0) e.hitFlash -= dtMs;
      if (e.contactCooldown > 0) e.contactCooldown -= dtMs;

      // collision with player
      const pd = Math.hypot(e.x - player.x, e.y - player.y);
      if (pd < e.radius + player.radius && e.contactCooldown <= 0) {
        e.contactCooldown = ENEMY_DATA[0].contactCooldown;
        if (player.invuln <= 0) {
          player.hp -= e.damage * (1 - Math.min(0.5, player.armour * 0.05));
          player.invuln = 400;
          AudioSys.blip(60, 0.12, 'square');
          if (player.hp <= 0) {
            player.hp = 0;
            endRun();
          }
        }
      }
    }
    world.enemies = world.enemies.filter(e => !e.dead);

    // particles (visual swing arcs) decay
    for (const p of world.particles) p.t -= dtMs;
    world.particles = world.particles.filter(p => p.t > 0);
  }

  // -------------------------------------------------------------- render
  function drawTitle() {
    ctx.fillStyle = '#141414';
    ctx.fillRect(0, 0, W, H);

    const cx = W / 2, cy = H * 0.38;

    // Two flags -- black and red, sticker aesthetic, crossed poles behind title.
    drawFlag(cx - 70, cy, -18, '#c81818');
    drawFlag(cx + 70, cy, 18, '#111111');

    // Three arrows pointing down-left (Iron Front / antifascist action symbol).
    drawArrows(cx, cy + 40, 46);

    // Title text, sticker-style stenciled look.
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8e8e8';
    ctx.font = 'bold 54px Arial Black, Arial, sans-serif';
    ctx.translate(cx, cy + 150);
    ctx.rotate(-0.02);
    ctx.fillStyle = '#c81818';
    ctx.fillText('ANTIFA', 4, 4);
    ctx.fillStyle = '#f2f2f2';
    ctx.fillText('ANTIFA', 0, 0);
    ctx.font = 'bold 34px Arial, sans-serif';
    ctx.fillText('S U R V I V O R S', 0, 44);
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#bbbbbb';
    ctx.font = '20px Arial, sans-serif';
    const blink = Math.floor(world.time / 500) % 2 === 0;
    if (blink) {
      ctx.fillText('PRESS ENTER / SPACE OR TAP TO START', cx, H - 70);
    }
    ctx.font = '14px Arial, sans-serif';
    ctx.fillStyle = '#777';
    ctx.fillText('WASD / Arrows to move  --  Touch: drag anywhere', cx, H - 40);
  }

  function drawFlag(x, y, angleDeg, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((angleDeg * Math.PI) / 180);
    // pole
    ctx.strokeStyle = '#3a2a1a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, -90);
    ctx.lineTo(0, 90);
    ctx.stroke();
    // cloth -- simple wavy triangle-ish flag shape
    ctx.beginPath();
    ctx.moveTo(0, -85);
    ctx.lineTo(85, -70);
    ctx.lineTo(60, -40);
    ctx.lineTo(85, -10);
    ctx.lineTo(0, -5);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function drawArrows(x, y, size) {
    ctx.save();
    ctx.translate(x, y);
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.translate(i * size * 0.55 - size * 0.55, 0);
      ctx.rotate((225 * Math.PI) / 180); // pointing down-left
      ctx.fillStyle = '#111111';
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.35);
      ctx.lineTo(size * 0.22, 0);
      ctx.lineTo(size * 0.08, 0);
      ctx.lineTo(size * 0.08, size * 0.35);
      ctx.lineTo(-size * 0.08, size * 0.35);
      ctx.lineTo(-size * 0.08, 0);
      ctx.lineTo(-size * 0.22, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawPlayer() {
    const sp = worldToScreen(player.x, player.y);
    ctx.save();
    ctx.translate(sp.x, sp.y);

    // flash while invulnerable
    if (player.invuln > 0 && Math.floor(world.time / 60) % 2 === 0) {
      ctx.globalAlpha = 0.5;
    }

    const facingAngle = Math.atan2(player.facing.y, player.facing.x);

    // body -- black bloc hoodie
    ctx.fillStyle = '#1c1c1c';
    ctx.beginPath();
    ctx.ellipse(0, 4, 15, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    // red scarf accent
    ctx.fillStyle = '#c81818';
    ctx.beginPath();
    ctx.ellipse(0, -4, 12, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // masked head
    ctx.fillStyle = '#111111';
    ctx.beginPath();
    ctx.arc(0, -12, 11, 0, Math.PI * 2);
    ctx.fill();

    // eyes toward facing direction
    ctx.fillStyle = '#ddd';
    const ex = Math.cos(facingAngle) * 4, ey = -12 + Math.sin(facingAngle) * 2;
    ctx.beginPath();
    ctx.arc(ex, ey, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // bat swing arcs
    for (const p of world.particles) {
      if (p.type !== 'swing') continue;
      const ps = worldToScreen(p.x, p.y);
      const alpha = p.t / p.maxT;
      ctx.save();
      ctx.globalAlpha = alpha * 0.5;
      ctx.fillStyle = '#a06a2c';
      ctx.beginPath();
      ctx.moveTo(ps.x, ps.y);
      ctx.arc(ps.x, ps.y, p.range, p.angle - p.arc / 2, p.angle + p.arc / 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawEnemies() {
    for (const e of world.enemies) {
      const sp = worldToScreen(e.x, e.y);
      if (sp.x < -40 || sp.x > W + 40 || sp.y < -40 || sp.y > H + 40) continue;
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : '#3355cc';
      ctx.beginPath();
      ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
      ctx.fill();
      // little boots
      ctx.fillStyle = '#111';
      ctx.fillRect(-8, e.radius - 4, 6, 6);
      ctx.fillRect(2, e.radius - 4, 6, 6);
      ctx.restore();
      // enemy hp sliver
      if (e.hp < e.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(sp.x - 14, sp.y - e.radius - 10, 28, 4);
        ctx.fillStyle = '#e33';
        ctx.fillRect(sp.x - 14, sp.y - e.radius - 10, 28 * Math.max(0, e.hp / e.maxHp), 4);
      }
    }
  }

  function drawGround() {
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    const grid = 64;
    const offX = ((-player.x) % grid + grid) % grid;
    const offY = ((-player.y) % grid + grid) % grid;
    for (let x = offX; x < W; x += grid) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = offY; y < H; y += grid) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
  }

  function drawHud() {
    // HP bar
    const barW = Math.min(300, W - 40);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(20, 20, barW, 20);
    ctx.fillStyle = '#c81818';
    ctx.fillRect(20, 20, barW * Math.max(0, player.hp / player.maxHp), 20);
    ctx.strokeStyle = '#000';
    ctx.strokeRect(20, 20, barW, 20);
    ctx.fillStyle = '#fff';
    ctx.font = '13px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`HP ${Math.ceil(player.hp)}/${player.maxHp}`, 26, 35);

    // kills / wave / time
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 16px Arial, sans-serif';
    ctx.fillText(`Kills: ${world.kills}`, 20, 62);
    ctx.fillText(`Wave: ${world.waveIndex + 1}`, 20, 82);
    const mins = Math.floor(world.elapsed / 60);
    const secs = Math.floor(world.elapsed % 60);
    ctx.fillText(`Time: ${mins}:${secs.toString().padStart(2, '0')}`, 20, 102);

    if (world.autoplay) {
      ctx.fillStyle = '#8f8';
      ctx.fillText('AUTOPLAY', 20, 122);
    }

    // mute button
    ctx.save();
    ctx.translate(W - 34, 34);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.strokeRect(-8, -4, 6, 8);
    ctx.beginPath();
    ctx.moveTo(-2, -4); ctx.lineTo(6, -10); ctx.lineTo(6, 10); ctx.lineTo(-2, 4);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.fill();
    if (AudioSys.isMuted()) {
      ctx.strokeStyle = '#f55';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-14, -14); ctx.lineTo(14, 14);
      ctx.stroke();
    }
    ctx.restore();

    // joystick visual
    if (joystick.active) {
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(joystick.startX, joystick.startY, 60, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(joystick.startX + joystick.dx, joystick.startY + joystick.dy, 24, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.restore();
    }
  }

  function drawEndScreen() {
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e33';
    ctx.font = 'bold 44px Arial, sans-serif';
    ctx.fillText('DOWN BUT NOT OUT', W / 2, H / 2 - 20);
    ctx.fillStyle = '#fff';
    ctx.font = '20px Arial, sans-serif';
    ctx.fillText(`Kills: ${world.kills}   Time: ${Math.floor(world.elapsed)}s`, W / 2, H / 2 + 20);
    ctx.font = '16px Arial, sans-serif';
    ctx.fillStyle = '#bbb';
    ctx.fillText('Tap or press Enter/Space to return to title', W / 2, H / 2 + 55);
  }

  function render() {
    if (world.mode === STATE_TITLE) {
      drawTitle();
      return;
    }
    drawGround();
    drawEnemies();
    drawPlayer();
    drawHud();
    if (world.mode === STATE_ENDED) {
      drawEndScreen();
    }
  }

  // allow returning from end screen via key too
  window.addEventListener('keydown', (e) => {
    if (world.mode === STATE_ENDED && (e.key === ' ' || e.key === 'Enter')) {
      resetToTitle();
    }
  });

  // ---------------------------------------------------------- state contract
  function publishState() {
    window.__state = {
      mode: world.mode,
      alive: world.alive,
      kills: world.kills,
      level: world.level,
      elapsed: world.elapsed,
      weapons: weapons.map(w => weaponDef(w.id).name),
      enemies: world.enemies.length,
      player: { x: player.x, y: player.y },
      autoplay: !!world.autoplay,
      audio: { playing: AudioSys.isPlaying(), muted: AudioSys.isMuted() },
      passives: [],
      evolutions: [],
      ended: world.ended,
    };
  }

  // -------------------------------------------------------------- main loop
  function frame(now) {
    let dt = now - lastTime;
    lastTime = now;
    if (dt > 250) dt = 250; // clamp for tab-out
    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      update(FIXED_DT);
      accumulator -= FIXED_DT;
    }
    render();
    publishState();
    requestAnimationFrame(frame);
  }

  // autoplay kickoff
  if (AUTOPLAY) {
    setTimeout(() => {
      if (world.mode === STATE_TITLE) {
        AudioSys.start();
        startRun(true);
      }
    }, 500);
  }

  publishState();
  requestAnimationFrame(frame);
})();
