/* ============================================================================
 * main.js — game: player, weapons (data-driven), enemies, waves, collisions,
 * XP/leveling, HUD, autoplay policy, punk soundtrack.
 * ==========================================================================*/

(() => {
  const ctx = Core.ctx;
  const PCONF = CONFIG.player;
  const WCONF = CONFIG.world;

  // ---------------------------------------------------------------------------
  // Run state
  // ---------------------------------------------------------------------------
  const RS = {
    elapsed: 0,
    kills: 0,
    level: 1,
    xp: 0,
    wave: 1,
    waveTimer: 0,
    pendingSpawns: 0,
    spawnTimer: 0,
    spawnInterval: 0.4,
    shake: 0,
    timeScale: 1,
  };

  const player = {
    x: 0, y: 0,
    vx: 0, vy: 0,
    hp: PCONF.maxHp, maxHp: PCONF.maxHp,
    facing: -Math.PI / 2,   // default up
    moving: false,
    invuln: 0,
    // stats modified by passives/upgrades
    damageMul: 1, speed: PCONF.speed, armor: 0,
    cooldownMul: 1, areaMul: 1, amountAdd: 0,
    // weapons: array of owned weapon instances {id, level, cooldownTimer, ...}
    weapons: [],
    hitFlash: 0,
  };

  const enemies = [];        // live hostile entities
  const projectiles = [];    // player projectiles
  const effects = [];        // visual only
  let ended = false;         // false | "victory" | "death"

  const st = window.__state;

  // ---------------------------------------------------------------------------
  // Weapon instances
  // ---------------------------------------------------------------------------
  function makeWeapon(id) {
    const def = CONFIG.weapons[id];
    return { id, def, level: 1, cd: 0, angle: 0, orbitA: Math.random() * Math.PI * 2 };
  }

  // ---------------------------------------------------------------------------
  // Audio: procedural punk (round 2 will expand; must already be playing)
  // ---------------------------------------------------------------------------
  let music = { playing: false, gain: null, nextNote: 0, step: 0 };
  const BPM = 182;
  const SPB = 60 / BPM; // seconds per beat

  function buildMusic() {
    const A = Core.audio();
    if (!A.ready() || music.playing) return;
    const actx = A.ctx;
    const master = actx.createGain();
    master.gain.value = 0.5;
    // distortion
    const ws = actx.createWaveShaper();
    const k = 60;
    const n = 256;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1) * 2 - 1;
      curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
    }
    ws.curve = curve;
    const comp = actx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 12;
    comp.ratio.value = 8;
    master.connect(ws).connect(comp).connect(actx.destination);
    music.gain = master;
    music.playing = true;
    music.nextNote = actx.currentTime + 0.1;
    music.step = 0;
  }

  function stopMusic() {
    if (music.gain) {
      music.gain.gain.setTargetAtTime(0.0001, Core.audio().ctx.currentTime, 0.15);
    }
    music.playing = false;
  }

  const E_CH = [0, 3, 5, 7, 10, 12];          // E minor pentatonic-ish
  const BASS = [41, 41, 41, 43, 41, 41, 46, 41]; // E1, E2-ish, G1
  const CHORDS = [[40, 43, 45], [38, 41, 45], [40, 43, 45], [37, 40, 45]];

  function freqOf(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  // scheduler: called each render; schedules ~0.15s ahead
  function musicTick() {
    const A = Core.audio();
    if (!A.ready() || !music.playing || A.muted()) return;
    const actx = A.ctx;
    while (music.nextNote < actx.currentTime + 0.15) {
      scheduleStep(music.step, music.nextNote);
      music.nextNote += SPB / 4; // 16th notes
      music.step++;
    }
  }

  function scheduleStep(step, t) {
    const s16 = step % 16;
    const bar = Math.floor(step / 16) % 4;
    const chord = CHORDS[bar];
    // drums: kick on quarters, snare on 2 & 4, hats on 8ths
    if (s16 % 4 === 0) kick(t);
    if (s16 === 4 || s16 === 12) snare(t);
    if (s16 % 2 === 0) hat(t, s16 % 4 === 0 ? 0.05 : 0.08);
    // bass: driving 8ths, root notes
    if (s16 % 2 === 0) bassNote(freqOf(BASS[Math.floor(step / 2) % BASS.length] + 12), t);
    // power chords on beat changes (sawtooth + detune = punk)
    if (s16 === 0 || s16 === 8) {
      for (const m of chord) guitarChord(freqOf(m), t, 0.42);
    }
  }

  function noiseBuf(actx, dur) {
    const len = Math.max(1, (actx.sampleRate * dur) | 0);
    const buf = actx.createBuffer(1, len, actx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  let _noiseCache = null;
  function getNoise(actx) {
    if (!_noiseCache || _noiseCache.ctx !== actx) {
      _noiseCache = { ctx: actx, kick: noiseBuf(actx, 0.12), snare: noiseBuf(actx, 0.18), hat: noiseBuf(actx, 0.05) };
    }
    return _noiseCache;
  }

  function kick(t) {
    const actx = Core.audio().ctx;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.1);
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(g).connect(music.gain);
    o.start(t); o.stop(t + 0.15);
  }

  function snare(t) {
    const actx = Core.audio().ctx;
    const src = actx.createBufferSource();
    src.buffer = getNoise(actx).snare;
    const f = actx.createBiquadFilter();
    f.type = "highpass"; f.frequency.value = 1400;
    const g = actx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    src.connect(f).connect(g).connect(music.gain);
    src.start(t); src.stop(t + 0.18);
  }

  function hat(t, vol) {
    const actx = Core.audio().ctx;
    const src = actx.createBufferSource();
    src.buffer = getNoise(actx).hat;
    const f = actx.createBiquadFilter();
    f.type = "highpass"; f.frequency.value = 6000;
    const g = actx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    src.connect(f).connect(g).connect(music.gain);
    src.start(t); src.stop(t + 0.05);
  }

  function bassNote(freq, t) {
    const actx = Core.audio().ctx;
    const o = actx.createOscillator();
    o.type = "square";
    o.frequency.value = freq;
    const g = actx.createGain();
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + SPB / 4 * 0.9);
    o.connect(g).connect(music.gain);
    o.start(t); o.stop(t + SPB / 2);
  }

  function guitarChord(freq, t, dur) {
    const actx = Core.audio().ctx;
    for (const det of [-7, 7]) {
      const o = actx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = freq;
      o.detune.value = det;
      const f = actx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.setValueAtTime(2400, t);
      f.frequency.exponentialRampToValueAtTime(500, t + dur);
      const g = actx.createGain();
      g.gain.setValueAtTime(0.16, t);
      g.gain.setValueAtTime(0.16, t + dur * 0.7);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(f).connect(g).connect(music.gain);
      o.start(t); o.stop(t + dur + 0.05);
    }
  }

  // SFX
  function sfxHit() { Core.blip(220, 0.05, "square", 0.1); Core.noise(0.04, 0.08); }
  function sfxSwing() { Core.noise(0.05, 0.06); }
  function sfxLevelUp() {
    Core.blip(523, 0.09, "square", 0.18);
    setTimeout(() => Core.blip(659, 0.09, "square", 0.18), 90);
    setTimeout(() => Core.blip(784, 0.14, "square", 0.18), 180);
  }
  function sfxDeath() {
    Core.blip(180, 0.3, "sawtooth", 0.2);
    Core.noise(0.4, 0.2);
  }
  function sfxWave() {
    Core.blip(392, 0.1, "square", 0.12);
    setTimeout(() => Core.blip(523, 0.12, "square", 0.12), 110);
  }

  // ---------------------------------------------------------------------------
  // Run lifecycle
  // ---------------------------------------------------------------------------
  function startRun(autoplay) {
    const { w, h } = Core.size();
    RS.elapsed = 0; RS.kills = 0; RS.level = 1; RS.xp = 0;
    RS.wave = 1; RS.waveTimer = 0; RS.pendingSpawns = 0;
    RS.spawnTimer = 0; RS.shake = 0; RS.timeScale = 1;
    player.x = w / 2; player.y = h / 2;
    player.hp = player.maxHp;
    player.invuln = 0; player.hitFlash = 0;
    player.facing = -Math.PI / 2;
    player.damageMul = 1; player.speed = PCONF.speed; player.armor = 0;
    player.cooldownMul = 1; player.areaMul = 1; player.amountAdd = 0;
    player.weapons = [makeWeapon("baseball_bat")];
    enemies.length = 0;
    projectiles.length = 0;
    effects.length = 0;
    ended = false;
    st.kills = 0; st.level = 1; st.elapsed = 0;
    st.weapons = ["Baseball bat"];
    st.enemies = 0;
    st.ended = false;
    st.alive = true;
    // queue first wave
    queueWave();
    // music
    if (Core.audio().ready()) {
      if (!music.playing) buildMusic();
    }
  }

  function endRun(kind) {
    ended = kind;
    st.ended = kind;
    st.alive = kind !== "death";
    Core.setMode("ended");
    stopMusic();
    if (kind === "death") {
      sfxDeath();
    } else {
      sfxLevelUp();
    }
  }

  // ---------------------------------------------------------------------------
  // Waves
  // ---------------------------------------------------------------------------
  function waveCountFor(w) {
    return Math.round(WCONF.waveBaseCount * Math.pow(WCONF.waveGrowth, w - 1));
  }

  function queueWave() {
    RS.pendingSpawns = waveCountFor(RS.wave);
    RS.spawnInterval = Math.max(0.12, 0.5 - RS.wave * 0.02);
    sfxWave();
  }

  function spawnWave() {
    RS.waveTimer += 1 / 60;
    if (RS.waveTimer < WCONF.waveInterval) return;
    // next wave when current one is mostly cleared, or timer expired
    if (enemies.length > 0 && RS.waveTimer < WCONF.waveInterval + 8) return;
    RS.wave++;
    RS.waveTimer = 0;
    queueWave();
  }

  function dripSpawns(dt) {
    if (RS.pendingSpawns <= 0) return;
    RS.spawnTimer -= dt;
    if (RS.spawnTimer > 0) return;
    RS.spawnTimer = RS.spawnInterval;
    RS.pendingSpawns--;
    spawnEnemy("skinhead");
  }

  function spawnEnemy(type) {
    const def = CONFIG.enemies[type];
    if (!def) return;
    const { w, h } = Core.size();
    // spawn just off-screen on a random edge
    const edge = (Math.random() * 4) | 0;
    let x, y;
    const m = 30;
    if (edge === 0) { x = Math.random() * w; y = -m; }
    else if (edge === 1) { x = w + m; y = Math.random() * h; }
    else if (edge === 2) { x = Math.random() * w; y = h + m; }
    else { x = -m; y = Math.random() * h; }
    const hpMul = Math.pow(WCONF.hpGrowth, RS.wave - 1);
    enemies.push({
      type, def,
      x, y, vx: 0, vy: 0,
      hp: def.hp * hpMul,
      maxHp: def.hp * hpMul,
      speed: def.speed * Math.pow(WCONF.speedGrowth, RS.wave - 1),
      damage: def.damage,
      attackCd: 0,
      kb: 0, kbx: 0, kby: 0,   // knockback velocity
      hitFlash: 0,
      seed: Math.random() * 1000,
    });
  }

  // ---------------------------------------------------------------------------
  // Player update
  // ---------------------------------------------------------------------------
  function inputVec() {
    let x = 0, y = 0;
    // keyboard
    if (Core.keys.up) y -= 1;
    if (Core.keys.down) y += 1;
    if (Core.keys.left) x -= 1;
    if (Core.keys.right) x += 1;
    // touch joystick
    const j = Core.joy();
    if (j) {
      const dx = j.x - j.sx, dy = j.y - j.sy;
      const d = Math.hypot(dx, dy);
      if (d > 6) {
        const cl = Math.min(d, 40) / 40;
        x += (dx / d) * cl;
        y += (dy / d) * cl;
      }
    }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  }

  function autoplayVec() {
    const { w, h } = Core.size();
    const halfW = w / 2, halfH = h / 2;
    const margin = 80;

    // --- nearest enemy is what the bot faces ---
    let target = null, td2 = Infinity;
    for (const e of enemies) {
      const dx = e.x - player.x, dy = e.y - player.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < td2) { td2 = d2; target = e; }
    }

    let vx = 0, vy = 0;

    if (target) {
      const dx = target.x - player.x, dy = target.y - player.y;
      const d = Math.hypot(dx, dy) || 1;
      const nx = dx / d, ny = dy / d;  // unit toward target

      // face the target so the bat arc sweeps it
      player.facing = Math.atan2(dy, dx);
      player.autoAim = true;

      // compute the bat's effective range (same formula as batSwing)
      const bat = player.weapons.find(x => x.def.family === "whip");
      const range = bat ? (bat.def.range * (1 + (bat.level - 1) * CONFIG.weaponLevelScale.area) * player.areaMul) : 55;

      // desired separation: just inside bat range so the arc connects
      const ideal = range * 0.7;

      if (d < ideal * 0.5) {
        // too close — sprint straight away
        vx = -nx; vy = -ny;
      } else if (d < ideal) {
        // slightly close — move away + a little perpendicular for a smooth arc
        const px = -ny, py = nx;
        vx = -nx * 0.7 + px * 0.5;
        vy = -ny * 0.7 + py * 0.5;
      } else if (d < range * 1.3) {
        // sweet spot — strafe perpendicular, drifting away slowly
        const px = -ny, py = nx;
        vx = px * 0.6 - nx * 0.15;
        vy = py * 0.6 - ny * 0.15;
      } else {
        // too far — advance toward the herd (bat will close the gap)
        vx = nx; vy = ny;
      }

      // edge correction: never run off-screen
      if (player.x < margin)       vx += 0.6;
      if (player.x > w - margin)   vx -= 0.6;
      if (player.y < margin)       vy += 0.6;
      if (player.y > h - margin)   vy -= 0.6;

    } else {
      // no enemies on screen: drift toward centre
      vx = (halfW - player.x) / (halfW || 1);
      vy = (halfH - player.y) / (halfH || 1);
      player.autoAim = false;
    }

    // normalise
    const len = Math.hypot(vx, vy);
    if (len > 1) { vx /= len; vy /= len; }
    return { x: vx, y: vy };
  }

  function updatePlayer(dt) {
    const iv = Core.isAutoplay() ? autoplayVec() : inputVec();
    player.moving = (iv.x !== 0 || iv.y !== 0);
    if (player.moving) {
      player.x += iv.x * player.speed * dt;
      player.y += iv.y * player.speed * dt;
      // Under autoplay the bat must keep aiming at the hunted target, NOT
      // face the movement direction (the bot often moves perpendicular /
      // away while its whip should stay pointed at the herd).  autoplayVec
      // sets player.autoAim + player.facing; preserve that here.
      if (!player.autoAim) {
        player.facing = Math.atan2(iv.y, iv.x);
      }
    }
    // clamp to screen
    const { w, h } = Core.size();
    const r = PCONF.radius;
    player.x = Math.max(r, Math.min(w - r, player.x));
    player.y = Math.max(r, Math.min(h - r, player.y));
    if (player.invuln > 0) player.invuln -= dt;
    if (player.hitFlash > 0) player.hitFlash -= dt;
  }

  // ---------------------------------------------------------------------------
  // Weapons: generic per-family implementations
  // ---------------------------------------------------------------------------
  function updateWeapons(dt) {
    for (const w of player.weapons) {
      if (w.def.family === "whip") updateWhip(w, dt);
      // more families added in later rounds
    }
  }

  // Whip (Baseball bat): melee arc in facing direction, knockback, short cooldown
  function updateWhip(w, dt) {
    w.cd -= dt * player.cooldownMul;
    if (w.cd > 0) return;
    // swing only when there is something in the arc (feels better, same damage)
    const range = w.def.range * (1 + (w.level - 1) * CONFIG.weaponLevelScale.area) * player.areaMul;
    const arc = w.def.arc;
    let hitAny = false;
    for (const e of enemies) {
      const dx = e.x - player.x, dy = e.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d > range + e.def.radius) continue;
      let da = Math.atan2(dy, dx) - player.facing;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) <= arc / 2 + 0.1) { hitAny = true; break; }
    }
    if (!hitAny) return;
    w.cd = w.def.cooldown / player.cooldownMul;
    w.swingT = 0.16;
    w.swingDir = player.facing;
    sfxSwing();
    const dmg = w.def.damage * Math.pow(CONFIG.weaponLevelScale.damage, w.level - 1) * player.damageMul;
    for (const e of enemies) {
      const dx = e.x - player.x, dy = e.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d > range + e.def.radius) continue;
      let da = Math.atan2(dy, dx) - player.facing;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > arc / 2 + 0.1) continue;
      damageEnemy(e, dmg);
      const kb = w.def.knockback * player.areaMul;
      e.kbx = (dx / (d || 1)) * kb;
      e.kby = (dy / (d || 1)) * kb;
    }
  }

  // ---------------------------------------------------------------------------
  // Enemies
  // ---------------------------------------------------------------------------
  function damageEnemy(e, dmg) {
    e.hp -= dmg;
    e.hitFlash = 0.1;
    if (e.hp <= 0) killEnemy(e);
  }

  function killEnemy(e) {
    const i = enemies.indexOf(e);
    if (i >= 0) enemies.splice(i, 1);
    RS.kills++;
    st.kills = RS.kills;
    gainXp(CONFIG.progression.xpForKill[e.type] || 3);
    effects.push({ kind: "poof", x: e.x, y: e.y, t: 0.3 });
  }

  function gainXp(n) {
    RS.xp += n;
    let need = CONFIG.progression.xpCurve(RS.level);
    while (RS.xp >= need) {
      RS.xp -= need;
      RS.level++;
      st.level = RS.level;
      player.maxHp += 10;
      player.hp = Math.min(player.maxHp, player.hp + 15);
      sfxLevelUp();
      effects.push({ kind: "levelup", x: player.x, y: player.y, t: 0.8 });
      need = CONFIG.progression.xpCurve(RS.level);
    }
  }

  function updateEnemies(dt) {
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      // chase
      let dx = player.x - e.x, dy = player.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      if (e.def.behavior === "chase") {
        // charge: burst speed when in mid range
        const speed = e.speed * (d < 130 && d > 30 ? 1.7 : 1);
        e.vx = (dx / d) * speed;
        e.vy = (dy / d) * speed;
      } else {
        e.vx = (dx / d) * e.speed;
        e.vy = (dy / d) * e.speed;
      }
      // knockback decays
      e.x += (e.vx + e.kbx) * dt;
      e.y += (e.vy + e.kby) * dt;
      e.kbx *= Math.pow(0.001, dt * 6);
      e.kby *= Math.pow(0.001, dt * 6);
      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.attackCd > 0) e.attackCd -= dt;
      // collide with player
      const rr = e.def.radius + PCONF.radius;
      if (d < rr && e.attackCd <= 0 && player.invuln <= 0 && e.damage > 0) {
        e.attackCd = 0.8;
        hurtPlayer(e.damage, Math.atan2(dy, dx));
      }
      // separation from other enemies (cheap: push against closest only when overlapping)
      if (e.def.radius > 0 && enemies.length < 140) {
        for (let j = 0; j < enemies.length; j++) {
          if (j === i) continue;
          const o = enemies[j];
          const sx = e.x - o.x, sy = e.y - o.y;
          const sd = Math.hypot(sx, sy);
          const min = (e.def.radius + o.def.radius) * 0.85;
          if (sd > 0 && sd < min) {
            const push = (min - sd) * 0.5;
            e.x += (sx / sd) * push;
            e.y += (sy / sd) * push;
          }
        }
      }
    }
  }

  function hurtPlayer(dmg, angFromEnemy) {
    const real = Math.max(1, dmg - player.armor);
    player.hp -= real;
    player.invuln = PCONF.invulnAfterHit;
    player.hitFlash = 0.25;
    RS.shake = Math.min(14, 6 + real * 0.15);
    sfxHit();
    // knock player a bit
    player.x += Math.cos(angFromEnemy) * 10;
    player.y += Math.sin(angFromEnemy) * 10;
    if (player.hp <= 0) {
      player.hp = 0;
      endRun("death");
    }
  }

  // ---------------------------------------------------------------------------
  // Per-frame update (fixed 60fps step)
  // ---------------------------------------------------------------------------
  function tick(dt) {
    if (ended) return;
    RS.elapsed += dt;
    st.elapsed = RS.elapsed;
    st.alive = true;

    spawnWave();
    dripSpawns(dt);
    updatePlayer(dt);
    updateWeapons(dt);
    updateEnemies(dt);

    // decay whip swing visuals
    for (const w of player.weapons) {
      if (w.swingT > 0) w.swingT -= dt;
    }
    // effects
    for (let i = effects.length - 1; i >= 0; i--) {
      effects[i].t -= dt;
      if (effects[i].t <= 0) effects.splice(i, 1);
    }
    if (RS.shake > 0) RS.shake = Math.max(0, RS.shake - 40 * dt);

    // player position into state
    st.player.x = player.x;
    st.player.y = player.y;
    st.enemies = enemies.length;
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function render() {
    const { w, h } = Core.size();
    ctx.save();
    if (RS.shake > 0) {
      ctx.translate((Math.random() - 0.5) * RS.shake, (Math.random() - 0.5) * RS.shake);
    }

    // background: dark street grid
    ctx.fillStyle = "#101013";
    ctx.fillRect(-20, -20, w + 40, h + 40);
    ctx.strokeStyle = "rgba(255,255,255,0.04)";
    ctx.lineWidth = 1;
    const gs = 64;
    for (let x = 0; x < w + gs; x += gs) {
      ctx.beginPath(); ctx.moveTo(x, -20); ctx.lineTo(x, h + 20); ctx.stroke();
    }
    for (let y = 0; y < h + gs; y += gs) {
      ctx.beginPath(); ctx.moveTo(-20, y); ctx.lineTo(w + 20, y); ctx.stroke();
    }

    if (!ended && mode === "running" || ended) {
      drawWaveBanner();
      for (const e of enemies) drawEnemy(e);
      drawPlayer();
      drawEffects();
      drawHud();
      if (ended) drawEndScreen();
      if (Core.isAutoplay()) drawJoystickGhost();
    }
    ctx.restore();
  }

  const mode = () => Core.mode();

  function drawEnemy(e) {
    const r = e.def.radius;
    const flash = e.hitFlash > 0;
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + r * 0.9, r * 0.8, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    // body: bomber jacket (skinhead goon) — blue-faction trim per spec
    ctx.fillStyle = flash ? "#fff" : "#3b3f45";
    ctx.beginPath();
    ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
    ctx.fill();
    // bomber shoulders (two darker arcs)
    ctx.strokeStyle = flash ? "#ddd" : "#22262b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(e.x, e.y, r * 0.65, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(e.x, e.y, r * 0.65, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    // shaved head
    ctx.fillStyle = flash ? "#fff" : "#d9b38c";
    ctx.beginPath();
    ctx.arc(e.x, e.y - r * 0.15, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
    // angry eyes
    if (!flash) {
      ctx.fillStyle = "#111";
      const ang = Math.atan2(player.y - e.y, player.x - e.x);
      const ex = Math.cos(ang) * r * 0.14;
      const ey = Math.sin(ang) * r * 0.14;
      ctx.fillRect(e.x - r * 0.2 + ex, e.y - r * 0.22 + ey, 3, 2);
      ctx.fillRect(e.x + r * 0.08 + ex, e.y - r * 0.22 + ey, 3, 2);
    }
    // boots
    ctx.fillStyle = flash ? "#eee" : "#1b1b1b";
    ctx.fillRect(e.x - r * 0.55, e.y + r * 0.55, r * 0.38, r * 0.35);
    ctx.fillRect(e.x + r * 0.17, e.y + r * 0.55, r * 0.38, r * 0.35);
    // faction blue sash
    if (!flash) {
      ctx.strokeStyle = "#1e5bc8";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(e.x - r * 0.6, e.y - r * 0.55);
      ctx.lineTo(e.x + r * 0.6, e.y + r * 0.55);
      ctx.stroke();
    }
    // hp bar when damaged
    if (e.hp < e.maxHp) {
      const bw = r * 2;
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(e.x - bw / 2, e.y - r - 8, bw, 4);
      ctx.fillStyle = "#e33";
      ctx.fillRect(e.x - bw / 2, e.y - r - 8, bw * (e.hp / e.maxHp), 4);
    }
  }

  function drawPlayer() {
    const x = player.x, y = player.y, r = PCONF.radius;
    const t = performance.now() / 1000;
    const bob = player.moving ? Math.sin(t * 14) * 2 : 0;
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.beginPath();
    ctx.ellipse(x, y + r, r * 0.85, r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    // legs
    ctx.strokeStyle = "#151515";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    const la = player.facing;
    ctx.beginPath();
    ctx.moveTo(x, y + 2);
    ctx.lineTo(x + Math.cos(la + 0.7) * 10 + (player.moving ? Math.sin(t * 14) * 5 : 0), y + 8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y + 2);
    ctx.lineTo(x + Math.cos(la - 0.7) * 10 - (player.moving ? Math.sin(t * 14) * 5 : 0), y + 8);
    ctx.stroke();
    // body: black hoodie
    const flash = player.hitFlash > 0;
    ctx.fillStyle = flash ? "#f66" : "#1c1c1f";
    ctx.beginPath();
    ctx.arc(x, y + bob, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 2;
    ctx.stroke();
    // hood
    ctx.fillStyle = flash ? "#faa" : "#26262a";
    ctx.beginPath();
    ctx.arc(x, y - r * 0.25 + bob, r * 0.66, Math.PI * 0.8, Math.PI * 2.2);
    ctx.fill();
    // balaclava face
    ctx.fillStyle = flash ? "#fff" : "#0b0b0c";
    ctx.beginPath();
    ctx.arc(x, y - r * 0.1 + bob, r * 0.5, 0, Math.PI * 2);
    ctx.fill();
    // eye slit (white line, looks like the movement's icon)
    ctx.strokeStyle = flash ? "#333" : "#f5f5f5";
    ctx.lineWidth = 3;
    const ex = Math.cos(la) * r * 0.12;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.3 + ex, y - r * 0.2 + bob);
    ctx.lineTo(x + r * 0.3 + ex, y - r * 0.2 + bob);
    ctx.stroke();
    // red scarf
    ctx.strokeStyle = "#c81e1e";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.6, y + r * 0.35 + bob);
    ctx.quadraticCurveTo(x, y + r * 0.5 + bob, x + r * 0.6, y + r * 0.35 + bob);
    ctx.stroke();
    // bat: held in the facing direction; swing arc when swinging
    const w = player.weapons[0];
    if (w && w.def.family === "whip") {
      drawBat(x, y, r, w, la);
    }
  }

  function drawBat(x, y, r, w, facing) {
    const swing = w.swingT > 0;
    let ang = facing;
    if (swing) {
      const p = 1 - w.swingT / 0.16;          // 0..1 through the swing
      ang = facing - 0.9 + p * 1.8;
    }
    // bat: brown handle + grey barrel
    const bx = x + Math.cos(ang) * r * 0.4;
    const by = y + Math.sin(ang) * r * 0.4;
    ctx.strokeStyle = "#7a5230";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(bx, by);
    const mx = x + Math.cos(ang) * r * 1.5;
    const my = y + Math.sin(ang) * r * 1.5;
    ctx.lineTo(mx, my);
    ctx.stroke();
    ctx.strokeStyle = "#9aa0a6";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(ang) * r * 1.1, y + Math.sin(ang) * r * 1.1);
    ctx.lineTo(mx, my);
    ctx.stroke();
    // swing arc effect
    if (swing) {
      const range = w.def.range * player.areaMul;
      ctx.strokeStyle = "rgba(255,255,255,0.25)";
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(x, y, range * 0.8, facing - w.def.arc / 2, facing + w.def.arc / 2);
      ctx.stroke();
    }
  }

  function drawEffects() {
    for (const ef of effects) {
      if (ef.kind === "poof") {
        const p = 1 - ef.t / 0.3;
        ctx.globalAlpha = ef.t / 0.3;
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, 4 + p * 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (ef.kind === "levelup") {
        const p = 1 - ef.t / 0.8;
        ctx.globalAlpha = ef.t / 0.8;
        ctx.fillStyle = "#fff";
        ctx.font = "700 16px 'Courier New', monospace";
        ctx.textAlign = "center";
        ctx.fillText("LEVEL UP", ef.x, ef.y - 24 - p * 20);
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawWaveBanner() {
    // show wave number briefly after each queue
    if (!RS.bannerT) RS.bannerT = 1.6;
    if (RS.bannerT <= 0) return;
    RS.bannerT -= 1 / 60;
    ctx.globalAlpha = Math.min(1, RS.bannerT);
    ctx.fillStyle = "#fff";
    ctx.font = "900 26px 'Courier New', monospace";
    ctx.textAlign = "center";
    ctx.fillText("WAVE " + RS.wave, Core.size().w / 2, 70);
    ctx.globalAlpha = 1;
  }

  function drawHud() {
    const { w, h } = Core.size();
    // top-left: HP bar
    const hpw = Math.min(220, w * 0.4);
    const top = 14;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(12, top, hpw, 16);
    const frac = Math.max(0, player.hp / player.maxHp);
    ctx.fillStyle = frac > 0.5 ? "#4c4" : frac > 0.25 ? "#cc4" : "#c44";
    ctx.fillRect(13, top + 1, (hpw - 2) * frac, 14);
    ctx.strokeStyle = "#000";
    ctx.strokeRect(12, top, hpw, 16);
    ctx.fillStyle = "#fff";
    ctx.font = "700 12px 'Courier New', monospace";
    ctx.textAlign = "left";
    ctx.fillText(Math.ceil(player.hp) + "/" + player.maxHp, 16, top + 12);
    // kills + wave
    ctx.textAlign = "right";
    ctx.font = "700 15px 'Courier New', monospace";
    ctx.fillText("KILLS " + RS.kills, w - 12, 26);
    ctx.fillText("WAVE " + RS.wave, w - 12, 44);
    ctx.fillText("LVL " + RS.level, w - 12, 62);
    // xp bar under hp
    const need = CONFIG.progression.xpCurve(RS.level);
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(12, top + 20, hpw, 6);
    ctx.fillStyle = "#5af";
    ctx.fillRect(12, top + 20, hpw * Math.min(1, RS.xp / need), 6);
  }

  function drawJoystickGhost() {
    // visual hint that autoplay is driving the stick
    const j = Core.joy();
    if (!j) {
      const iv = autoplayVec();
      if (iv.x || iv.y) {
        const { w, h } = Core.size();
        const bx = w / 2 - 70, by = h - 90, R = 42;
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(bx, by, R, 0, Math.PI * 2); ctx.stroke();
        const l = Math.min(1, Math.hypot(iv.x, iv.y));
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(bx + iv.x * R * 0.8 * l, by + iv.y * R * 0.8 * l, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#888";
        ctx.font = "12px 'Courier New', monospace";
        ctx.textAlign = "center";
        ctx.fillText("AUTOPLAY", bx, by + R + 18);
      }
    }
  }

  function drawEndScreen() {
    const { w, h } = Core.size();
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
    ctx.fillStyle = ended === "death" ? "#f44" : "#4f4";
    ctx.font = "900 44px 'Courier New', monospace";
    ctx.fillText(ended === "death" ? "YOU'RE DOWN" : "DISTRICT HELD", w / 2, h / 2 - 40);
    ctx.fillStyle = "#fff";
    ctx.font = "700 20px 'Courier New', monospace";
    ctx.fillText("KILLS " + RS.kills + "  —  WAVE " + RS.wave + "  —  " + Math.floor(RS.elapsed) + "s", w / 2, h / 2 + 4);
    ctx.font = "16px 'Courier New', monospace";
    ctx.fillStyle = "#aaa";
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 300);
    ctx.globalAlpha = pulse;
    ctx.fillText("PRESS ENTER / TAP TO CONTINUE", w / 2, h / 2 + 50);
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------------------
  // Hook into Core
  // ---------------------------------------------------------------------------
  Core.setHooks({
    onStartRun: (autoplay) => startRun(autoplay),
    onToTitle: () => {
      ended = false;
      enemies.length = 0;
      projectiles.length = 0;
      effects.length = 0;
      st.enemies = 0;
      st.alive = true;
      st.ended = false;
      if (music.playing) buildMusic(); // keep title music going
    },
    tick,
    render,
    musicActive: () => music.playing && Core.mode() !== "title" ? true : music.playing,
  });

  // ensure title music starts as soon as the first gesture unlocks audio
  const iv = setInterval(() => {
    if (Core.audio().ready() && !music.playing) buildMusic();
    if (Core.mode() === "running") musicTick();
    if (music.playing && !Core.audio().muted()) musicTick();
  }, 33);

  // expose a tiny debug hook (harmless if unused)
  window.__debug = { player: () => player, enemies: () => enemies, rs: () => RS };
})();
