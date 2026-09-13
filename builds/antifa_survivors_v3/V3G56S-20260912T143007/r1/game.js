"use strict";

(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d", { alpha: false });
  const DATA = window.GAME_DATA;
  const STEP = 1 / 60;
  const MAX_STEPS = 65;
  const DPR_CAP = 2;
  const AUTOPLAY = new URLSearchParams(location.search).get("autoplay") === "1";
  const TURBO = Math.max(1, Math.min(20, Number(new URLSearchParams(location.search).get("turbo")) || 1));
  let liveAutoplay = AUTOPLAY;
  let W = 0, H = 0, dpr = 1;
  let mode = "title";
  let alive = true;
  let ended = false;
  let elapsed = 0;
  let kills = 0;
  let wave = 0;
  let nextWave = 0;
  let enemySerial = 0;
  let last = performance.now() / 1000;
  let accumulator = 0;
  let fps = 60, frames = 0, fpsClock = 0;

  const keys = new Set();
  const joy = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
  const enemies = [];
  const effects = [];
  const player = {
    x: 0, y: 0, r: 15, hp: 100, maxHp: 100, speed: 185,
    facing: 0, hurt: 0, flash: 0
  };
  const inventory = {
    weapons: ["baseball_bat"],
    weaponLevels: { baseball_bat: 1 },
    passives: [], evolutions: []
  };
  const weaponState = { baseball_bat: { cooldown: 0.2, swing: 0, swingId: 0 } };

  function resize() {
    const r = canvas.getBoundingClientRect();
    W = Math.max(240, r.width || innerWidth);
    H = Math.max(320, r.height || innerHeight);
    dpr = Math.min(DPR_CAP, devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!player.x) { player.x = W / 2; player.y = H / 2; }
    player.x = Math.min(W - 24, Math.max(24, player.x));
    player.y = Math.min(H - 24, Math.max(24, player.y));
  }
  addEventListener("resize", resize, { passive: true });
  resize();

  function weaponDef(id) { return DATA.weapons.find(w => w.id === id); }
  function weaponStats(id) {
    const w = weaponDef(id);
    return w.levels[Math.min(w.levels.length, inventory.weaponLevels[id] || 1) - 1];
  }
  function enemyDef(id) { return DATA.enemies.find(e => e.id === id); }

  function resetRun() {
    mode = "running"; alive = true; ended = false; elapsed = 0; kills = 0;
    wave = 0; nextWave = 0; enemies.length = 0; effects.length = 0;
    player.x = W / 2; player.y = H / 2; player.hp = player.maxHp;
    player.facing = -Math.PI / 2; player.hurt = 0; player.flash = 0;
    weaponState.baseball_bat.cooldown = 0.18;
    weaponState.baseball_bat.swing = 0;
    weaponState.baseball_bat.swingId = 0;
    spawnWave();
    publishState();
  }

  function startRun() {
    if (mode === "title") resetRun();
  }

  function spawnEnemy(id = "skinhead_goon", x, y) {
    if (enemies.length >= 220) return null;
    const d = enemyDef(id);
    if (x == null || y == null) {
      const side = Math.floor(Math.random() * 4);
      const margin = 28;
      if (side === 0) { x = Math.random() * W; y = -margin; }
      else if (side === 1) { x = W + margin; y = Math.random() * H; }
      else if (side === 2) { x = Math.random() * W; y = H + margin; }
      else { x = -margin; y = Math.random() * H; }
    }
    const scale = 1 + Math.min(1.45, elapsed / 210);
    const e = {
      id: ++enemySerial, type: id, x, y, vx: 0, vy: 0, r: d.radius,
      hp: d.hp * scale, maxHp: d.hp * scale,
      speed: d.speed * (1 + Math.min(.30, elapsed / 480)),
      damage: d.damage * (1 + Math.min(.65, elapsed / 300)),
      attack: Math.random() * .4, hitSwing: -1, flash: 0, phase: Math.random() * 6.28
    };
    enemies.push(e);
    return e;
  }

  function spawnWave() {
    wave++;
    const count = Math.min(28, 3 + wave + Math.floor(elapsed / 35));
    for (let i = 0; i < count; i++) spawnEnemy();
    nextWave = 8.5 - Math.min(3.3, elapsed / 75);
    effects.push({ kind: "wave", text: `WAVE ${wave}`, t: 1.35, max: 1.35 });
  }

  function inputVector() {
    if (liveAutoplay && mode === "running") return autoplayVector();
    if (joy.active) {
      const dx = joy.x - joy.ox, dy = joy.y - joy.oy;
      const mag = Math.hypot(dx, dy);
      if (mag < 7) return { x: 0, y: 0 };
      return { x: dx / mag, y: dy / mag };
    }
    let x = 0, y = 0;
    if (keys.has("arrowleft") || keys.has("a")) x--;
    if (keys.has("arrowright") || keys.has("d")) x++;
    if (keys.has("arrowup") || keys.has("w")) y--;
    if (keys.has("arrowdown") || keys.has("s")) y++;
    const mag = Math.hypot(x, y) || 1;
    return { x: x / mag, y: y / mag };
  }

  function autoplayVector() {
    let rx = 0, ry = 0;
    let nearest = null, nearestD = Infinity;
    for (const e of enemies) {
      const dx = player.x - e.x, dy = player.y - e.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < nearestD) { nearestD = d2; nearest = e; }
      const d = Math.sqrt(d2) || 1;
      if (d < 105) {
        const force = (106 - d) / 106;
        rx += dx / d * force * 2.4;
        ry += dy / d * force * 2.4;
      }
    }
    if (nearest) {
      const dx = nearest.x - player.x, dy = nearest.y - player.y;
      const d = Math.hypot(dx, dy) || 1;
      const batRange = weaponStats("baseball_bat").area * .72;
      if (d > batRange) { rx += dx / d * .62; ry += dy / d * .62; }
      rx += -dy / d * .48;
      ry += dx / d * .48;
    }
    const edge = 74;
    if (player.x < edge) rx += (edge - player.x) / edge * 3;
    if (player.x > W - edge) rx -= (player.x - (W - edge)) / edge * 3;
    if (player.y < edge) ry += (edge - player.y) / edge * 3;
    if (player.y > H - edge) ry -= (player.y - (H - edge)) / edge * 3;
    rx += (W / 2 - player.x) / W * .12;
    ry += (H / 2 - player.y) / H * .12;
    const mag = Math.hypot(rx, ry);
    return mag > .04 ? { x: rx / mag, y: ry / mag } : { x: 0, y: 0 };
  }

  const WEAPON_FAMILIES = {
    meleeArc(id, def, stats, ws) {
      ws.swing = .16;
      ws.swingId++;
      effects.push({ kind: "slash", t: .16, max: .16, angle: player.facing, range: stats.area });
      for (const e of enemies) {
        const dx = e.x - player.x, dy = e.y - player.y;
        const dist = Math.hypot(dx, dy);
        if (dist > stats.area + e.r || e.hitSwing === ws.swingId) continue;
        const delta = Math.atan2(Math.sin(Math.atan2(dy, dx) - player.facing), Math.cos(Math.atan2(dy, dx) - player.facing));
        if (Math.abs(delta) <= stats.arc / 2) {
          e.hitSwing = ws.swingId;
          e.hp -= stats.damage;
          e.flash = .10;
          const inv = 1 / (dist || 1);
          e.vx += dx * inv * stats.knockback * 4.2;
          e.vy += dy * inv * stats.knockback * 4.2;
          effects.push({ kind: "hit", x: e.x, y: e.y, t: .18, max: .18 });
        }
      }
    }
  };

  function updateWeapons(dt) {
    let threat = null, best = Infinity;
    for (const e of enemies) {
      const d = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
      if (d < best) { best = d; threat = e; }
    }
    if (threat) player.facing = Math.atan2(threat.y - player.y, threat.x - player.x);
    for (const id of inventory.weapons) {
      const def = weaponDef(id), stats = weaponStats(id), ws = weaponState[id];
      ws.cooldown -= dt;
      ws.swing = Math.max(0, ws.swing - dt);
      if (ws.cooldown <= 0) {
        WEAPON_FAMILIES[def.family](id, def, stats, ws);
        ws.cooldown += stats.cooldown;
      }
    }
  }

  function updateEnemies(dt) {
    const d = enemyDef("skinhead_goon");
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      e.flash = Math.max(0, e.flash - dt);
      e.attack -= dt;
      if (e.hp <= 0) {
        enemies.splice(i, 1); kills++;
        effects.push({ kind: "poof", x: e.x, y: e.y, t: .28, max: .28 });
        continue;
      }
      const dx = player.x - e.x, dy = player.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      e.vx += dx / dist * e.speed * 5.2 * dt;
      e.vy += dy / dist * e.speed * 5.2 * dt;
      const drag = Math.pow(.002, dt);
      e.vx *= drag; e.vy *= drag;
      const v = Math.hypot(e.vx, e.vy);
      if (v > e.speed) { e.vx *= e.speed / v; e.vy *= e.speed / v; }
      e.x += e.vx * dt; e.y += e.vy * dt;
      if (dist < player.r + e.r + 2 && e.attack <= 0 && player.hurt <= 0) {
        player.hp -= e.damage;
        player.hurt = .46; player.flash = .14;
        e.attack = d.contactCooldown;
        const push = 120;
        player.x += dx / dist * push * dt;
        player.y += dy / dist * push * dt;
      }
    }
  }

  function updateEffects(dt) {
    for (let i = effects.length - 1; i >= 0; i--) {
      effects[i].t -= dt;
      if (effects[i].t <= 0) effects.splice(i, 1);
    }
  }

  function update(dt) {
    if (mode !== "running") return;
    elapsed += dt;
    player.hurt = Math.max(0, player.hurt - dt);
    player.flash = Math.max(0, player.flash - dt);
    const v = inputVector();
    player.x = Math.max(20, Math.min(W - 20, player.x + v.x * player.speed * dt));
    player.y = Math.max(28, Math.min(H - 20, player.y + v.y * player.speed * dt));
    if (!enemies.length && Math.hypot(v.x, v.y) > .1) player.facing = Math.atan2(v.y, v.x);
    nextWave -= dt;
    if (nextWave <= 0) spawnWave();
    updateWeapons(dt);
    updateEnemies(dt);
    updateEffects(dt);
    if (player.hp <= 0) {
      player.hp = 0; alive = false; ended = "death"; mode = "ended";
      joy.active = false;
      effects.push({ kind: "death", t: 2, max: 2 });
    }
  }

  function roundedRect(x, y, w, h, r) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  }

  function drawBackground() {
    ctx.fillStyle = "#11100f"; ctx.fillRect(0, 0, W, H);
    const grid = 54;
    ctx.strokeStyle = "rgba(244,233,216,.055)"; ctx.lineWidth = 1;
    const ox = (elapsed * 7) % grid, oy = (elapsed * 4) % grid;
    for (let x = -grid + ox; x < W + grid; x += grid) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = -grid + oy; y < H + grid; y += grid) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.fillStyle = "rgba(188,27,35,.06)";
    for (let i = 0; i < 12; i++) {
      const x = ((i * 137 + 31) % Math.max(W, 1));
      const y = ((i * 223 + 77) % Math.max(H, 1));
      ctx.save(); ctx.translate(x, y); ctx.rotate((i % 4) * .4); ctx.fillRect(-22, -3, 44, 6); ctx.restore();
    }
  }

  function drawPlayer() {
    const x = player.x, y = player.y;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.beginPath(); ctx.ellipse(1, 14, 17, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = player.flash ? "#e9ddd0" : "#1b1b1d";
    ctx.beginPath(); ctx.moveTo(-14, 13); ctx.lineTo(-10, -6); ctx.quadraticCurveTo(0, -20, 10, -6); ctx.lineTo(15, 14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#080809"; ctx.beginPath(); ctx.arc(0, -7, 12, Math.PI, 0); ctx.lineTo(11, 5); ctx.lineTo(-11, 5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#c9272e"; ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(11, -1); ctx.lineTo(9, 8); ctx.lineTo(-9, 7); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#ded4c7"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-6, -3); ctx.lineTo(-2, -2); ctx.moveTo(3, -2); ctx.lineTo(7, -3); ctx.stroke();
    ctx.rotate(player.facing);
    ctx.fillStyle = "#9b7446"; ctx.fillRect(8, -3, 27, 6);
    ctx.fillStyle = "#c7a16b"; ctx.fillRect(29, -4, 13, 8);
    ctx.restore();
  }

  function drawEnemy(e) {
    const def = enemyDef(e.type);
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.beginPath(); ctx.ellipse(0, 13, 15, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = e.flash ? "#fff2d7" : def.factionColor;
    roundedRect(-12, -6, 24, 25, 5); ctx.fill();
    ctx.fillStyle = "#111"; ctx.fillRect(-13, 0, 26, 6);
    ctx.fillStyle = "#e1bea1"; ctx.beginPath(); ctx.arc(0, -10, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#171717"; ctx.beginPath(); ctx.arc(0, -14, 9, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = "#3b2b25"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-5, -8); ctx.lineTo(-1, -7); ctx.moveTo(2, -7); ctx.lineTo(6, -8); ctx.stroke();
    ctx.fillStyle = "#111"; ctx.fillRect(-11, 16, 8, 6); ctx.fillRect(4, 16, 8, 6);
    if (e.hp < e.maxHp) {
      ctx.fillStyle = "#25090b"; ctx.fillRect(-13, -25, 26, 3);
      ctx.fillStyle = "#d21f2a"; ctx.fillRect(-13, -25, 26 * e.hp / e.maxHp, 3);
    }
    ctx.restore();
  }

  function drawEffects() {
    for (const fx of effects) {
      const a = Math.max(0, fx.t / fx.max);
      if (fx.kind === "slash") {
        ctx.save(); ctx.translate(player.x, player.y); ctx.rotate(fx.angle);
        ctx.strokeStyle = `rgba(245,226,187,${a * .9})`; ctx.lineWidth = 9 * a + 2; ctx.lineCap = "round";
        ctx.beginPath(); ctx.arc(0, 0, fx.range * .78, -.78, .78); ctx.stroke();
        ctx.strokeStyle = `rgba(210,31,41,${a})`; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
      } else if (fx.kind === "hit" || fx.kind === "poof") {
        ctx.strokeStyle = fx.kind === "hit" ? `rgba(255,221,140,${a})` : `rgba(210,31,41,${a})`;
        ctx.lineWidth = 3;
        for (let i = 0; i < 6; i++) {
          const ang = i * Math.PI / 3;
          ctx.beginPath(); ctx.moveTo(fx.x + Math.cos(ang) * 5, fx.y + Math.sin(ang) * 5);
          ctx.lineTo(fx.x + Math.cos(ang) * (18 - a * 8), fx.y + Math.sin(ang) * (18 - a * 8)); ctx.stroke();
        }
      } else if (fx.kind === "wave") {
        ctx.globalAlpha = Math.min(1, (1 - a) * 5, a * 2);
        ctx.fillStyle = "#f4e9d8"; ctx.textAlign = "center"; ctx.font = `900 ${Math.min(42, W / 9)}px Impact, sans-serif`;
        ctx.fillText(fx.text, W / 2, H * .28); ctx.globalAlpha = 1;
      }
    }
  }

  function drawHud() {
    const pad = 14, barW = Math.min(230, W * .54);
    ctx.fillStyle = "rgba(0,0,0,.70)"; roundedRect(pad, pad, barW, 24, 5); ctx.fill();
    ctx.fillStyle = "#541017"; roundedRect(pad + 3, pad + 3, barW - 6, 18, 3); ctx.fill();
    const hpw = (barW - 6) * player.hp / player.maxHp;
    if (hpw > 0) { ctx.fillStyle = "#d4202a"; roundedRect(pad + 3, pad + 3, hpw, 18, Math.min(3, hpw / 2)); ctx.fill(); }
    ctx.fillStyle = "#fff3df"; ctx.textAlign = "left"; ctx.font = "bold 13px Arial, sans-serif"; ctx.fillText(`HP ${Math.ceil(player.hp)} / ${player.maxHp}`, pad + 9, pad + 17);
    ctx.textAlign = "right"; ctx.font = "900 18px Impact, sans-serif";
    ctx.fillText(`KILLS  ${kills}`, W - pad, 30);
    ctx.font = "bold 12px Arial, sans-serif"; ctx.fillStyle = "#d9cebf";
    ctx.fillText(`WAVE ${wave}   ${Math.floor(elapsed / 60)}:${String(Math.floor(elapsed % 60)).padStart(2, "0")}`, W - pad, 49);
    if (liveAutoplay) {
      ctx.fillStyle = "#d4202a"; ctx.font = "bold 11px Arial, sans-serif"; ctx.fillText("AUTOPLAY", W - pad, 67);
    }
  }

  function drawJoystick() {
    if (!joy.active || liveAutoplay) return;
    const dx = joy.x - joy.ox, dy = joy.y - joy.oy, m = Math.hypot(dx, dy), limit = 48;
    const kx = joy.ox + dx / (m || 1) * Math.min(limit, m);
    const ky = joy.oy + dy / (m || 1) * Math.min(limit, m);
    ctx.fillStyle = "rgba(244,233,216,.11)"; ctx.beginPath(); ctx.arc(joy.ox, joy.oy, 52, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(244,233,216,.35)"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "rgba(210,31,41,.65)"; ctx.beginPath(); ctx.arc(kx, ky, 22, 0, Math.PI * 2); ctx.fill();
  }

  function arrow(x, y, scale, angle, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(scale, scale);
    ctx.fillStyle = color; ctx.beginPath();
    ctx.moveTo(-5, -32); ctx.lineTo(8, -32); ctx.lineTo(8, 8); ctx.lineTo(20, -3);
    ctx.lineTo(24, 34); ctx.lineTo(-12, 20); ctx.lineTo(1, 10); ctx.lineTo(-5, 10); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function flag(x, y, s, color, flip) {
    ctx.save(); ctx.translate(x, y); ctx.scale(flip ? -s : s, s);
    ctx.strokeStyle = "#e8dfd1"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, 40); ctx.lineTo(0, -34); ctx.stroke();
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(2, -31); ctx.quadraticCurveTo(25, -43, 48, -27); ctx.quadraticCurveTo(27, -12, 2, -20); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawTitle() {
    ctx.fillStyle = "#d21f2a"; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-.035);
    const sw = Math.min(W - 28, 590), sh = Math.min(H - 44, 720);
    ctx.fillStyle = "#eee5d6"; roundedRect(-sw / 2, -sh / 2, sw, sh, 13); ctx.fill();
    ctx.strokeStyle = "#111"; ctx.lineWidth = 7; ctx.stroke();
    ctx.fillStyle = "#111"; ctx.textAlign = "center";
    const titleSize = Math.min(64, sw / 7.4);
    ctx.font = `900 ${titleSize}px Impact, sans-serif`; ctx.fillText("ANTIFA", 0, -sh * .29);
    ctx.fillStyle = "#d21f2a"; ctx.font = `900 ${titleSize * .72}px Impact, sans-serif`; ctx.fillText("SURVIVORS", 0, -sh * .20);
    const iconY = -sh * .015;
    ctx.beginPath(); ctx.arc(0, iconY, Math.min(112, sw * .22), 0, Math.PI * 2); ctx.fillStyle = "#d21f2a"; ctx.fill();
    ctx.strokeStyle = "#111"; ctx.lineWidth = 7; ctx.stroke();
    flag(-26, iconY + 6, .83, "#111", false); flag(24, iconY + 7, .83, "#d21f2a", true);
    arrow(-48, iconY + 5, .84, -2.34, "#111");
    arrow(0, iconY + 9, .84, -2.34, "#111");
    arrow(48, iconY + 13, .84, -2.34, "#111");
    ctx.fillStyle = "#111"; ctx.font = `900 ${Math.min(24, sw / 19)}px Arial, sans-serif`;
    ctx.fillText("SOLIDARITY  •  RESISTANCE", 0, sh * .25);
    const pulse = .62 + Math.sin(performance.now() / 330) * .30;
    ctx.globalAlpha = pulse; ctx.fillStyle = "#d21f2a"; roundedRect(-sw * .37, sh * .31, sw * .74, 48, 7); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = "#fff5e6"; ctx.font = `900 ${Math.min(20, sw / 22)}px Arial, sans-serif`;
    ctx.fillText(AUTOPLAY ? "AUTOPLAY STARTING…" : "TAP  •  ENTER  •  SPACE", 0, sh * .31 + 31);
    ctx.restore();
  }

  function drawEnded() {
    drawBackground();
    for (const e of enemies) drawEnemy(e);
    drawPlayer(); drawEffects(); drawHud();
    ctx.fillStyle = "rgba(0,0,0,.78)"; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center"; ctx.fillStyle = "#d4202a"; ctx.font = `900 ${Math.min(72, W / 6)}px Impact, sans-serif`; ctx.fillText("RUN ENDED", W / 2, H * .40);
    ctx.fillStyle = "#f4e9d8"; ctx.font = "900 22px Arial, sans-serif"; ctx.fillText(`${kills} GOONS STOPPED`, W / 2, H * .48);
    ctx.font = "bold 15px Arial, sans-serif"; ctx.fillText("TAP OR PRESS ENTER TO RETURN", W / 2, H * .57);
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (mode === "title") drawTitle();
    else if (mode === "ended") drawEnded();
    else {
      drawBackground();
      for (const e of enemies) drawEnemy(e);
      drawPlayer(); drawEffects(); drawHud(); drawJoystick();
    }
    publishState();
  }

  function publishState() {
    window.__state = Object.freeze({
      mode, alive, kills, level: 1, elapsed,
      weapons: Object.freeze(inventory.weapons.map(id => weaponDef(id).name)),
      enemies: enemies.length,
      player: Object.freeze({ x: player.x, y: player.y }),
      autoplay: liveAutoplay,
      audio: Object.freeze({ playing: false, muted: false }),
      passives: Object.freeze([]), evolutions: Object.freeze([]), bystanders: 0,
      nipsters: Object.freeze({ hidden: 0, revealed: 0 }),
      bosses: Object.freeze({ spawned: 0, defeated: 0 }),
      stage: 1, ended
    });
  }

  function tick(nowMs) {
    const now = (typeof nowMs === "number" ? nowMs : performance.now()) / 1000;
    let delta = Math.max(0, now - last); last = now;
    delta = Math.min(1.05, delta) * TURBO;
    accumulator += delta;
    let steps = 0;
    while (accumulator >= STEP && steps < MAX_STEPS * TURBO) {
      update(STEP); accumulator -= STEP; steps++;
    }
    if (steps >= MAX_STEPS * TURBO) accumulator = 0;
    frames++; fpsClock += delta / TURBO;
    if (fpsClock >= 1) { fps = frames / fpsClock; frames = 0; fpsClock = 0; }
    render();
  }
  function rafLoop(t) { tick(t); requestAnimationFrame(rafLoop); }
  requestAnimationFrame(rafLoop);
  setInterval(() => tick(performance.now()), 16);

  addEventListener("keydown", e => {
    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
    if ((k === "enter" || k === " ") && mode === "title") startRun();
    else if ((k === "enter" || k === " ") && mode === "ended") { mode = "title"; alive = true; ended = false; enemies.length = 0; publishState(); }
    keys.add(k);
  }, { passive: false });
  addEventListener("keyup", e => keys.delete(e.key.toLowerCase()), { passive: true });
  addEventListener("blur", () => keys.clear());

  canvas.addEventListener("pointerdown", e => {
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    if (mode === "title") startRun();
    else if (mode === "ended") { mode = "title"; alive = true; ended = false; enemies.length = 0; publishState(); return; }
    joy.active = true; joy.id = e.pointerId; joy.ox = joy.x = e.clientX; joy.oy = joy.y = e.clientY;
  }, { passive: false });
  canvas.addEventListener("pointermove", e => {
    if (!joy.active || e.pointerId !== joy.id) return;
    e.preventDefault(); joy.x = e.clientX; joy.y = e.clientY;
  }, { passive: false });
  function releaseJoy(e) {
    if (e.pointerId === joy.id) { joy.active = false; joy.id = null; }
  }
  canvas.addEventListener("pointerup", releaseJoy, { passive: true });
  canvas.addEventListener("pointercancel", releaseJoy, { passive: true });
  canvas.addEventListener("contextmenu", e => e.preventDefault());

  window.AF_DEBUG = Object.freeze({
    state: () => ({ mode, t: elapsed, wave, kills, hp: player.hp, px: player.x, py: player.y, facing: player.facing, fps, enemies: enemies.length }),
    keydir(dir) { keys.clear(); const m = { left: "arrowleft", right: "arrowright", up: "arrowup", down: "arrowdown" }; if (m[dir]) keys.add(m[dir]); },
    joy(x, y, active = true) { joy.active = active; joy.ox = player.x; joy.oy = player.y; joy.x = player.x + x * 50; joy.y = player.y + y * 50; },
    spawnNear(n = 1) { for (let i = 0; i < n; i++) { const a = player.facing + (Math.random() - .5) * .45; spawnEnemy("skinhead_goon", player.x + Math.cos(a) * 68, player.y + Math.sin(a) * 68); } },
    setHp(n) {
      player.hp = Math.max(0, Math.min(player.maxHp, n));
      if (player.hp <= 0 && mode === "running") update(STEP);
      publishState();
    },
    start: startRun,
    get autoplay() { return liveAutoplay; },
    set autoplay(v) { liveAutoplay = !!v; publishState(); }
  });

  publishState();
  render();
  if (AUTOPLAY) setTimeout(() => { if (mode === "title") startRun(); }, 350);
})();
