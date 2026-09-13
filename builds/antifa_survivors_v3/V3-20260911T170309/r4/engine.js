/* ==========================================================================
 * engine.js  —  the generic, data-driven game core
 * --------------------------------------------------------------------------
 * The engine knows only *families* (code paths). All per-instance numbers
 * come from GAME_CONFIG (config.js). Adding a weapon/enemy/passive is a data
 * change, not a code change — later rounds are purely additive.
 *
 * Round 1 ships: fixed-timestep 60fps loop, dual input (keys + touch
 * joystick), the masked protagonist, ONE weapon (baseball_bat, 'whip' family),
 * ONE enemy (skinhead, chasing, charging), collision / damage / death,
 * player HP bar + kill counter, canvas title screen, ?autoplay=1 policy, and
 * the window.__state contract.
 * ========================================================================== */

(function () {
  'use strict';

  const C = window.GAME_CONFIG;
  if (!C) { console.error('GAME_CONFIG missing'); return; }

  /* ---------------------------- canvas / view --------------------------- */
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let DPR = 1, W = 360, H = 640;

  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    W = Math.max(320, rect.width | 0);
    H = Math.max(420, rect.height | 0);
    canvas.width = W * DPR;
    canvas.height = H * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));

  /* --------------------------- tiny helpers --------------------------- */
  const TAU = Math.PI * 2;
  const rand  = (a, b) => a + Math.random() * (b - a);
  const randi = (a, b) => Math.floor(rand(a, b + 1));
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; }

  /* ------------------------------ state ------------------------------- */
  let mode = 'title';                 // 'title' | 'running' | 'ended'
  let ended = false;                  // false | 'victory' | 'death'
  let autoplay = false;
  let titleTimer = 0;                 // time since title shown (drives autoplay auto-start)

  let player, playerStats, playerDamageMul, playerSpeedMul;
  let weapons = [];
  let passiveCounts = {};
  let enemies = [], gems = [], fx = [];
  let projects = [], pools = [];          // round 2: thrown things + burning pools
  let bystanders = [];                    // round 4: neutral wanderers (+ hidden nipsters)
  let allies = [];                        // round 4: solidarity-bloc allied figures (player side)
  let nipsterTimer = 0;                   // round 4: cadence for the next disguised Nipster
  let zones = [];                          // round 3: paint splatter + smoke (persistent area effects)
  let enemyProjectiles = [];               // round 3: ranged enemies' debuff projectiles
  let paused = false;                           // hard pause while a level-up offer is up
  let xp = 0, level = 1, nextXp = C.XP_BASE, kills = 0;
  let elapsed = 0, stage = 0, stageTime = 0;
  let spawnAcc = 0;
  let offer = null;                  // active level-up choice overlay
  let toast = { text: '', t: 0 };
  /* --------------------------- AUDIO (WebAudio) ---------------------- */
  // Procedural PUNK ROCK: oscillator sawtooth bass, noise drums (kick/snare/
  // hat), distortion through a WaveShaperNode, ~184 bpm. No audio files.
  // It plays on the title screen and in the run, reacts to level-up/death,
  // and is mutable with M (key) and a small touch button. Browsers block audio
  // until the first user gesture, so we create the AudioContext lazily on the
  // first key/tap (and under ?autoplay=1 as soon as the browser allows).
  let AC = null, masterGain = null, distNode = null, noiseBuf = null;
  function distCurve(k) {
    const n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i * 2 / n - 1; c[i] = Math.tanh(k * x); }
    return c;
  }
  function makeNoise(dur) {
    const len = Math.floor(AC.sampleRate * dur), b = AC.createBuffer(1, len, AC.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  function mtof(n) { return 440 * Math.pow(2, (n - 69) / 12); }
  function env(g, t, a, s, r, peak) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + Math.max(a, s));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a, s) + r);
  }
  function playBass(midi, t, dur) {
    if (!AC || audio.muted) return;
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = 'sawtooth'; o.frequency.value = mtof(midi);
    env(g, t, 0.004, dur * 0.5, Math.max(0.02, dur * 0.4), 0.9);
    o.connect(g); g.connect(distNode); o.start(t); o.stop(t + dur + 0.1);
  }
  function playKick(t) {
    if (!AC || audio.muted) return;
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.11);
    env(g, t, 0.002, 0.02, 0.12, 1.2);
    o.connect(g); g.connect(masterGain); o.start(t); o.stop(t + 0.2);
  }
  function playSnare(t) {
    if (!AC || audio.muted) return;
    const s = AC.createBufferSource(), g = AC.createGain(), f = AC.createBiquadFilter();
    s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.8;
    env(g, t, 0.002, 0.03, 0.09, 0.7);
    s.connect(f); f.connect(g); g.connect(distNode); s.start(t); s.stop(t + 0.16);
  }
  function playHat(t, vol) {
    if (!AC || audio.muted) return;
    const s = AC.createBufferSource(), g = AC.createGain(), f = AC.createBiquadFilter();
    s.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = 6500;
    env(g, t, 0.001, 0.01, 0.03, 0.32 * vol);
    s.connect(f); f.connect(g); g.connect(masterGain); s.start(t); s.stop(t + 0.08);
  }
  function playNotes(spec) {
    if (!AC) return;
    const now = AC.currentTime;
    spec.notes.forEach((n, i) => {
      const o = AC.createOscillator(), g = AC.createGain();
      o.type = 'square'; o.frequency.value = mtof(n);
      const t = now + i * spec.step;
      env(g, t, 0.005, spec.step * 0.6, spec.step * 0.6, 0.5);
      o.connect(g); g.connect(masterGain); o.start(t); o.stop(t + spec.step * 2);
    });
  }
  let audio = {
    playing: false, muted: false,
    _timer: null, _next: 0, _step: 0,
    init() {
      if (AC) return;
      try {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return;
        AC = new Ctor();
        distNode = AC.createWaveShaper();
        distNode.curve = distCurve(C.SOUNDTRACK.distortion); distNode.oversample = '4x';
        masterGain = AC.createGain(); masterGain.gain.value = C.SOUNDTRACK.gain;
        distNode.connect(masterGain); masterGain.connect(AC.destination);
        noiseBuf = makeNoise(0.25);
      } catch (e) { AC = null; }
    },
    unlock() { this.init(); if (AC && AC.state === 'suspended') AC.resume().catch(() => {}); },
    start() {
      if (!AC) return;
      if (this.playing) return;
      this.playing = true;
      if (AC.state === 'suspended') AC.resume().catch(() => {});
      this._next = AC.currentTime + 0.08; this._step = 0;
      if (this._timer) clearInterval(this._timer);
      const tick = () => { if (!this.playing) return; this._sched(); };
      this._timer = setInterval(tick, 25); this._sched();
    },
    _sched() {
      if (!AC) return;
      const spb = 60 / C.SOUNDTRACK.bpm, e = spb / 2, S = C.SOUNDTRACK;
      while (this._next < AC.currentTime + 0.14) {
        const s = this._step % 8, t = this._next;
        if (S.kick[s]) playKick(t);
        if (S.snare[s]) playSnare(t);
        if (S.hat[s]) playHat(t, s === 7 ? 0.4 : 1);
        const r = S.bassRiff[s];
        if (r) playBass(S.bassRoot + r, t, e * 0.96);
        this._next += e; this._step++;
      }
    },
    stop() { if (this._timer) { clearInterval(this._timer); this._timer = null; } this.playing = false; },
    applyMute() { this.muted = !this.muted; if (AC && masterGain) masterGain.gain.setTargetAtTime(this.muted ? 0 : C.SOUNDTRACK.gain, AC.currentTime, 0.02); },
    levelUp() { if (AC) playNotes(C.SOUNDTRACK.levelUp); },
    death() { if (AC) playNotes(C.SOUNDTRACK.death); },
    boss() { if (AC) playNotes(C.SOUNDTRACK.boss); }
  };

  /* ------------------------------ autoplay --------------------------- */
  function readAutoplay() {
    let q = '';
    try { q = new URLSearchParams(location.search).get('autoplay'); } catch (e) {}
    C.AUTOPLAY.enabled = (q === '1' || q === 'true');
  }
  readAutoplay();

  /* Scripted movement policy (not anything learned).
   *  - threat vector toward the weighted cluster (ranged + charging weigh more);
   *  - kite AWAY from it; but when CROWDED (a foe inside personal space) break
   *    hard toward the OPEN direction (away from the nearest foe) instead of
   *    orbiting centre — that is what keeps a kiting policy alive in swarm stages;
   *  - wall-avoidance + a weak centreing bias (only when no crowd) so it never
   *    parks in a corner. Returns a unit (x,y) move direction.
   */
  function autoplayMove() {
    const A = C.AUTOPLAY;
    const psR = 46;                      // personal-space radius
    // 1) nearest foe (drives the crowded escape)
    let nx = 0, ny = 0, nd = 1e9, haveN = false;
    // 2) weighted threat centroid (kite target when uncrowded)
    let tx = 0, ty = 0, wsum = 0, any = false;
    for (const e of enemies) {
      const dx = e.x - player.x, dy = e.y - player.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < nd) { nd = d; nx = dx; ny = dy; haveN = true; }
      let w = 1 / (1 + d * 0.02);          // closer = stronger pull
      if (e.cfg.type === 'ranged') w *= A.evadeRangedBias;
      if (e.charge > 0) w *= 2.5;          // a charging brawler is very dangerous
      if (d > A.clusterRadius) continue;
      tx += (dx / d) * w; ty += (dy / d) * w; wsum += w; any = true;
    }
    let mx, my;
    if (haveN && nd < psR * 1.5) {
      // CROWDED: run into the OPENEST of 8 candidate arcs (least enemy
      // presence ahead), falling back to "away from the nearest foe".
      let best = -1, bestScore = -1e9;
      for (let k = 0; k < 8; k++) {
        const ang = k * Math.PI / 4;
        const ax = Math.cos(ang), ay = Math.sin(ang);
        let score = 0;
        for (const e of enemies) {
          const dx = e.x - player.x, dy = e.y - player.y;
          const d = Math.hypot(dx, dy);
          if (d > 150) continue;
          // dot > 0 => enemy is in front of this candidate direction
          const dot = (dx * ax + dy * ay) / (d || 1);
          if (dot > 0.2) score -= 1 / (1 + d * 0.03);  // penalty for crowd ahead
        }
        // small bias toward open arc vs the "away-from-nearest" direction
        score += 0.15 * ((ax * -nx + ay * -ny) / (nd || 1));
        if (score > bestScore) { bestScore = score; best = k; }
      }
      mx = Math.cos(best * Math.PI / 4); my = Math.sin(best * Math.PI / 4);
    } else if (any) {
      const tl = Math.hypot(tx, ty) || 1;
      mx = -tx / tl; my = -ty / tl;        // kite away from the weighted centroid
    } else { mx = 0; my = 0; }
    // 3) wall avoidance (dominant) + a weak centreing bias ONLY when uncrowded
    const m = 46;
    let wx = 0, wy = 0;
    if (player.x < m) wx += 1; else if (player.x > W - m) wx -= 1;
    if (player.y < m) wy += 1; else if (player.y > H - m) wy -= 1;
    const ccx = W / 2 - player.x, ccy = H / 2 - player.y;
    const cl = Math.hypot(ccx, ccy) || 1;
    const crowded = haveN && nd < psR * 1.5;
    const cW = crowded ? 0.0 : 0.5;        // don't fight the kite when surrounded
    let fx = mx * 1.0 + (ccx / cl) * cW + wx * 1.2;
    let fy = my * 1.0 + (ccy / cl) * cW + wy * 1.2;
    const l = Math.hypot(fx, fy);
    if (l < 0.01) { mx = 1; my = 0; } else { mx = fx / l; my = fy / l; }
    return { x: mx, y: my };
  }

  /* ------------------------------ input ------------------------------- */
  const keys = {};
  let joy = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 };

  const KEYMAP = {
    KeyW: [0, -1], ArrowUp: [0, -1],
    KeyS: [0, 1],  ArrowDown: [0, 1],
    KeyA: [-1, 0], ArrowLeft: [-1, 0],
    KeyD: [1, 0],  ArrowRight: [1, 0]
  };

  function onKeyStart(code) {
    if (mode === 'title' && (code === 'Enter' || code === 'Space')) { audio.unlock(); audio.start(); startRun(false); return; }
    if (mode === 'ended' && (code === 'Enter' || code === 'Space')) { backToTitle(); return; }
    if (mode === 'running' && offer && (code === 'Digit1' || code === 'Digit2' || code === 'Digit3')) {
      pickOffer(code === 'Digit1' ? 0 : code === 'Digit2' ? 1 : 2);
    }
  }

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const c = e.code;
    if (KEYMAP[c] || c === 'Enter' || c === 'Space' || c === 'Digit1' || c === 'Digit2' || c === 'Digit3') e.preventDefault();
    audio.unlock();
    if (c === 'KeyM') { audio.applyMute(); return; }
    onKeyStart(c);
    keys[c] = true;
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function pointerPos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function muteButtonRect() { return { x: W - 46, y: H - 38, w: 40, h: 28 }; }
  function hitMuteButton(p) {
    const r = muteButtonRect();
    return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  }
  function drawMuteButton() {
    const r = muteButtonRect();
    ctx.fillStyle = 'rgba(20,20,30,0.7)';
    roundRect(r.x, r.y, r.w, r.h, 6); ctx.fill();
    ctx.strokeStyle = audio.muted ? '#e33' : '#39d98a'; ctx.lineWidth = 1.5;
    roundRect(r.x, r.y, r.w, r.h, 6); ctx.stroke();
    // speaker glyph
    const cx = r.x + 11, cy = r.y + r.h / 2;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy - 2); ctx.lineTo(cx - 2, cy - 2);
    ctx.lineTo(cx + 2, cy - 5); ctx.lineTo(cx + 2, cy + 5);
    ctx.lineTo(cx - 2, cy + 2); ctx.lineTo(cx - 5, cy + 2);
    ctx.closePath(); ctx.fill();
    // waves / mute slash
    if (audio.muted) {
      ctx.strokeStyle = '#e33'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx + 6, cy - 6); ctx.lineTo(cx + 16, cy + 6); ctx.stroke();
    } else {
      ctx.strokeStyle = '#39d98a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx + 5, cy, 4, -0.8, 0.8); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx + 5, cy, 7, -0.8, 0.8); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = '9px system-ui'; ctx.textAlign = 'left';
    ctx.fillText('M', r.x + r.w - 12, r.y + r.h / 2 + 3);
  }
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();                    // first gesture: start the AudioContext
    const p = pointerPos(e);
    if (hitMuteButton(p)) { audio.applyMute(); return; } // touch mute button
    if (mode === 'title') { audio.unlock(); audio.start(); startRun(false); return; }
    if (mode === 'ended') { return; } // stays ended until a key restart (tap = ignored)
    // tap an offer card?
    if (offer) { const i = hitOfferCard(p); if (i >= 0) { pickOffer(i); return; } }
    if (e.pointerType === 'touch') {
      joy.active = true; joy.id = e.pointerId; joy.ox = p.x; joy.oy = p.y; joy.dx = 0; joy.dy = 0;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (joy.active && e.pointerId === joy.id) {
      const p = pointerPos(e);
      let dx = p.x - joy.ox, dy = p.y - joy.oy;
      const d = Math.hypot(dx, dy), cap = 52;
      if (d > cap) { dx = dx / d * cap; dy = dy / d * cap; }
      joy.dx = dx; joy.dy = dy;
    }
  });
  function endJoy(e) { if (joy.active && e.pointerId === joy.id) { joy.active = false; joy.id = null; joy.dx = 0; joy.dy = 0; } }
  canvas.addEventListener('pointerup', endJoy);
  canvas.addEventListener('pointercancel', endJoy);
  canvas.addEventListener('pointerleave', endJoy);

  function hitOfferCard(p) {
    if (!offer || offer.choices.length < 1) return -1;
    const cards = offerCardRects();
    for (let i = 0; i < cards.length; i++) { const r = cards[i]; if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return i; }
    return -1;
  }

  /* ------------------------- run lifecycle --------------------------- */
  function backToTitle() {
    mode = 'title'; ended = false; titleTimer = 0;
    C.AUTOPLAY.enabled = C.AUTOPLAY.enabled; // keep flag
  }

  function startRun(isAutoplay) {
    autoplay = !!isAutoplay;
    C.AUTOPLAY.enabled = autoplay;
    mode = 'running'; ended = false;
    resetGame();
    resize();
    audio.unlock(); audio.start();     // soundtrack on for title and run
  }

  function resetGame() {
    player = {
      x: W / 2, y: H / 2, vx: 0, vy: 0,
      hp: C.PLAYER.hp, maxHp: C.PLAYER.hp,
      radius: C.PLAYER.radius,
      facing: { x: 1, y: 0 },
      invuln: 0,
      debuffT: 0,               // propagandist debuff (slower movement)
      speedBase: C.PLAYER.speed,
      invulnBase: C.PLAYER.invulnTime
    };
    playerDamageMul = 1;
    playerSpeedMul = 1;
    weapons = [makeWeapon('baseball_bat', 1)];  // starting weapon
    passiveCounts = {};
    recomputePlayerStats();
    enemies = []; gems = []; fx = []; projects = []; pools = [];
    bystanders = []; allies = []; nipsterTimer = 0;
    zones = []; enemyProjectiles = [];
    seedBystanders();
    paused = false;
    xp = 0; level = 1; nextXp = C.XP_BASE; kills = 0;
    elapsed = 0; stage = 0; stageTime = 0; spawnAcc = 0;
    offer = null; toast = { text: '', t: 0 };
  }

  function makeWeapon(key, lvl) {
    return { key, level: lvl, cfg: C.WEAPONS[key], timer: 0 };
  }

  function recomputePlayerStats() {
    const s = { damage: 1, speed: 1, cooldown: 1, area: 1, amount: 1, armour: 0, acquire: 0 };
    for (const pk in passiveCounts) {
      const n = passiveCounts[pk] || 0; if (!n) continue;
      const pc = C.PASSIVES[pk];
      const frac = pc.value + (pc.perStack || 0) * (n - 1);
      if (pc.stat === 'damage') s.damage += frac;
      else if (pc.stat === 'speed') s.speed += frac;
      else if (pc.stat === 'cooldown') s.cooldown -= frac;
      else if (pc.stat === 'area') s.area += frac;
      else if (pc.stat === 'amount') s.amount += frac;
      else if (pc.stat === 'armour') s.armour += frac;
      else if (pc.stat === 'acquire') s.acquire += frac;
    }
    s.cooldown = Math.max(0.5, s.cooldown);
    // data-driven late-game scale: as total weapon levels climb past a floor,
    // a small extra damage multiplier keeps out-damaging the stage-3 swarm
    // once every weapon has hit its level cap (no more per-level growth left).
    const totalLvl = weapons.reduce((a, w) => a + w.level, 0);
    s.damage *= 1 + Math.max(0, totalLvl - 12) * 0.05;
    s.damage *= playerDamageMul;
    s.speed *= playerSpeedMul;
    playerStats = s;
  }

  /* --------------------------- level-up offer ------------------------- */
  function nextXpFor(l) { return Math.floor(C.XP_BASE * Math.pow(C.XP_GROWTH, l - 1)); }

  function addXp(v, x, y) {
    if (x == null) { gems.push({ x: player.x + rand(-14, 14), y: player.y + rand(-14, 14), v, t: 0 }); return; }
    gems.push({ x, y, v, t: 0 });
  }

  function collectGems() {
    for (let i = gems.length - 1; i >= 0; i--) {
      const g = gems[i];
      g.t += 1 / 60;
      if (g.t > 14) { gems.splice(i, 1); continue; }
      if (dist2(g.x, g.y, player.x, player.y) < (player.radius + 12) * (player.radius + 12)) {
        xp += g.v;
        gems.splice(i, 1);
        while (xp >= nextXp) {
          xp -= nextXp;
          level++;
          nextXp = nextXpFor(level);
          onLevelUp();
        }
      }
    }
  }

  function onLevelUp() {
    offer = { t: 0, choices: buildOffer(3) };
    toast = { text: 'LEVEL ' + level, t: 1.6 };
    audio.levelUp();
  }

  /* Level-up offer (genre standard): THREE choices, each a WEAPON upgrade —
   * either a NEW weapon not yet owned, or +1 level to an owned one (1..8).
   * Weapons level 1->8 with real per-level scaling; the data drives it. */
  function weaponAtMax(w) { return w.level >= C.MAX_WEAPON_LEVEL; }
  function buildOffer(n) {
    const pool = [];
    for (const key of C.WEAPON_ORDER) {
      const w = weapons.find(x => x.key === key);
      if (w) {
        if (!weaponAtMax(w))
          pool.push({ key, label: w.cfg.name + '  Lv ' + (w.level + 1),
            type: 'weaponLevel', weight: 3.0,
            apply() { w.level++; recomputePlayerStats(); } });
      } else {
        // a weapon not yet owned: offer to acquire it at level 1.
        // (Round 4: every family in WEAPON_ORDER — incl. the passive proc/flyer
        //  drop — is now a real acquirable weapon; none are excluded.)
        pool.push({ key, label: C.WEAPONS[key].name,
          type: 'weapon', weight: 5.0,
          apply() { weapons.push(makeWeapon(key, 1)); recomputePlayerStats(); } });
      }
    }
    // never offer an all-new weapon twice, and keep exactly 3 distinct choices
    shuffle(pool);
    const seen = new Set(), out = [];
    for (const c of pool) { if (!seen.has(c.key)) { seen.add(c.key); out.push(c); if (out.length >= n) break; } }
    return out;
  }

  function offerCardRects() {
    const n = offer.choices.length;
    const gap = 12, pad = 14;
    const cw = (W - pad * 2 - gap * (n - 1)) / n;
    const ch = 64;
    const y = H - ch - 18;
    const out = [];
    for (let i = 0; i < n; i++) out.push({ x: pad + i * (cw + gap), y, w: cw, h: ch });
    return out;
  }

  function pickOffer(i) {
    if (!offer) return;
    const c = offer.choices[i];
    if (c) c.apply();
    offer = null;
    toast = { text: c ? c.label : '', t: 1.2 };
  }

  function updateOffer(dt) {
    if (!offer) return;
    offer.t += dt;
    if (autoplay && C.AUTOPLAY.enabled && offer.t > 0.4) {
      // weighted pick (autoplay policy: pick from the weight table)
      let best = 0, bw = -1;
      offer.choices.forEach((c, idx) => { const w = c.weight * rand(0.8, 1.2); if (w > bw) { bw = w; best = idx; } });
      pickOffer(best);
    } else if (offer.t > 4) {
      pickOffer(0); // timeout: default to first
    }
  }

  /* ------------------------------ spawning --------------------------- */
  function spawnPerSec() {
    const base = C.SPAWN.basePerSec[Math.min(stage, C.SPAWN.basePerSec.length - 1)];
    return base + C.SPAWN.intraStageRamp * (stageTime / 10);
  }

  function spawnPoint() {
    const m = 40;
    const side = randi(0, 3);
    if (side === 0) return { x: rand(0, W), y: -m };
    if (side === 1) return { x: W + m, y: rand(0, H) };
    if (side === 2) return { x: rand(0, W), y: H + m };
    return { x: -m, y: rand(0, H) };
  }

  /* Weighted pick of an enemy type that is active this stage (its `stage`
   * weight array gates which types join the mix as the run progresses). */
  function pickEnemyType() {
    const si = Math.min(stage, C.STAGES.length - 1);
    let total = 0; const ws = [];
    for (const k of C.ENEMY_ACTIVE) {
      const w = (C.ENEMIES[k].stage || [0,0,0])[si] || 0;
      ws.push([k, w]); total += w;
    }
    if (total <= 0) return 'skinhead';
    let r = Math.random() * total;
    for (let i = 0; i < ws.length; i++) { r -= ws[i][1]; if (r <= 0) return ws[i][0]; }
    return 'skinhead';
  }
  function makeEnemy(key, p) {
    const e = C.ENEMIES[key];
    const hp = e.hp + Math.floor(stage * 6) + Math.floor(elapsed * 0.35); // scaling over time
    return {
      key, cfg: e, x: p.x, y: p.y, vx: 0, vy: 0,
      hp, maxHp: hp, size: e.size,
      charge: 0, chargeCd: e.charge ? e.charge.cd : 999, chargeDir: { x: 0, y: 0 },
      fireCd: e.fire ? e.fire.cd : 0,          // ranged types (later rounds)
      // per-frame debuff flags (reset in updateEnemies, set by zones/aura):
      slow: 1, auraSlow: false, smokeT: 0, debuff: 0,
      // kettle blockade: a slow wall that drifts across the field
      kdir: { x: Math.random() < 0.5 ? -1 : 1, y: Math.random() * 0.6 - 0.3 },
      lastHit: -99,                     // when last damaged (Nipster "engaged" clock)
      idleT: 0,                         // how long it has gone un-engaged (Nipster)
      dead: false
    };
  }
  function spawnEnemy() {
    const key = pickEnemyType();
    const e = C.ENEMIES[key];
    // torchbearer = a marching formation (a small line abreast);
    // troll = a swarm (a tight burst); everything else = a single.
    const p0 = spawnPoint();
    if (e.formation) {
      const n = e.formationCount || 4;
      const perp = { x: p0.y > H / 2 ? 1 : -1, y: 0 }; // fan out horizontally
      for (let i = 0; i < n; i++) {
        const off = (i - (n - 1) / 2) * 26;
        enemies.push(makeEnemy(key, { x: p0.x + off, y: p0.y }));
      }
    } else if (e.swarm) {
      const n = e.swarmCount || 5;
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU), rr = rand(0, 26);
        enemies.push(makeEnemy(key, { x: p0.x + Math.cos(a) * rr, y: p0.y + Math.sin(a) * rr }));
      }
    } else {
      enemies.push(makeEnemy(key, p0));
    }
  }

  function updateSpawning(dt) {
    if (enemies.length >= C.SPAWN.maxAlive) return;
    spawnAcc += spawnPerSec() * dt;
    let guard = 0;
    while (spawnAcc >= 1 && enemies.length < C.SPAWN.maxAlive && guard++ < 8) {
      spawnAcc -= 1;
      spawnEnemy();
    }
  }

  /* ---------------- round 4: bystanders + the disguised Nipster ----------------
   * The arena keeps a small POPULATION of neutral bystanders wandering around.
   * The NIPSTER spawns disguised among them (it is literally one of the
   * `bystanders` until it REVEALS — the player cannot tell which is which). Once
   * revealed it is fast and attacks; if it is left un-engaged it CONVERTS the
   * idle bystanders around it into enemies (enforcers). This is all data-driven:
   * the bystander/nipster/enforcer stats live in config; the code below is the
   * generic "neutral population + disguised infiltrator" system. */
  function makeBystander() {
    const e = C.ENEMIES.bystander;
    const hp = e.hp;
    return {
      key: 'bystander', cfg: e, x: rand(40, W - 40), y: rand(40, H - 40),
      vx: 0, vy: 0, hp, maxHp: hp, size: e.size,
      dir: rand(0, TAU), wanderT: rand(0, 1.5),
      dead: false, isNipster: false, revealed: false, revealT: 0,
      idleT: 0, lastHit: -99
    };
  }
  function seedBystanders() {
    bystanders = [];
    const n = (C.BYSTANDER_PER_STAGE || [3, 4, 5])[Math.min(stage, C.BYSTANDER_PER_STAGE.length - 1)] || 3;
    for (let i = 0; i < n; i++) bystanders.push(makeBystander());
  }
  // spawn one disguised Nipster into the bystander population (district 2+)
  function spawnNipster() {
    const c = C.ENEMIES.nipster;
    const b = makeBystander();
    b.key = 'nipster'; b.cfg = c;
    b.hp = c.hp + Math.floor(stage * 6) + Math.floor(elapsed * 0.35);
    b.maxHp = b.hp;
    b.isNipster = true;
    b.revealed = false;
    b.revealT = (c.reveal && c.reveal.delay) || 6;   // seconds hidden before it acts
    b.size = c.size;
    bystanders.push(b);
  }
  function updateBystanders(dt) {
    for (let i = bystanders.length - 1; i >= 0; i--) {
      const b = bystanders[i];
      if (b.dead) { bystanders.splice(i, 1); continue; }
      if (b.isNipster) {
        if (!b.revealed) {
          // HIDDEN: it wanders like the other neutral bystanders — the player's
          // weapons (which iterate `enemies`) cannot even see it.
          b.revealT -= dt;
          wanderBystander(b, dt);
          if (b.revealT <= 0) {
            // IT ACTS — the disguise drops. It is promoted into the hostile pool
            // as a FAST enemy so the player can finally fight it.
            b.revealed = true; b.dead = true;
            const n = makeEnemy('nipster', { x: b.x, y: b.y });
            n.lastHit = -99;                 // start "un-engaged"
            n.idleT = 0;
            n.speed = (b.cfg || C.ENEMIES.nipster).speed * ((b.cfg || C.ENEMIES.nipster).reveal ? (b.cfg || C.ENEMIES.nipster).reveal.speed : 2.0); // fast once revealed
            enemies.push(n);
            fx.push({ type: 'reveal', x: b.x, y: b.y, t: 0, life: 0.8, r: b.size });
            if (audio.shout) audio.shout();
          }
        }
        continue; // a revealed nipster lives in `enemies`, not here
      }
      // plain neutral bystander: idle wander, never attacks
      wanderBystander(b, dt);
    }
    // keep the neutral population near the per-stage count (bystanders only)
    const target = (C.BYSTANDER_PER_STAGE || [3, 4, 5])[Math.min(stage, C.BYSTANDER_PER_STAGE.length - 1)] || 3;
    let plain = 0;
    for (const b of bystanders) if (!b.isNipster && !b.dead) plain++;
    if (plain < target && Math.random() < 0.03) bystanders.push(makeBystander());
  }
  function wanderBystander(b, dt) {
    b.wanderT -= dt;
    if (b.wanderT <= 0) { b.dir = rand(0, TAU); b.wanderT = rand(0.6, 1.8); }
    const sp = b.cfg.speed * (b.cfg.wander ? 0.5 : 1);
    b.x += Math.cos(b.dir) * sp * dt;
    b.y += Math.sin(b.dir) * sp * dt;
    b.x = clamp(b.x, 20, W - 20); b.y = clamp(b.y, 20, H - 20);
  }
  function convertBystander(o) {
    // the bystander flips to a hostile enforcer: leaves `bystanders`, joins `enemies`
    o.dead = true;
    const e = makeEnemy('enforcer', { x: o.x, y: o.y });
    e.lastHit = -99;
    enemies.push(e);
    fx.push({ type: 'convert', x: o.x, y: o.y, t: 0, life: 0.5 });
  }
  function nipsterHiddenCount() { let n = 0; for (const b of bystanders) if (b.isNipster && !b.revealed) n++; return n; }
  function nipsterRevealedCount() { let n = 0; for (const e of enemies) if (e.key === 'nipster' && !e.dead) n++; return n; }
  function bystanderPlainCount() { let n = 0; for (const b of bystanders) if (!b.isNipster && !b.dead) n++; return n; }

  /* ------------------------- projectiles + pools -------------------- */
  function updateProjects(dt) {
    for (let i = projects.length - 1; i >= 0; i--) {
      const p = projects[i];
      p.t += dt;
      if (p.kind === 'chain') {
        if (p.t > 3) { projects.splice(i, 1); continue; } // safety: never strand a chain
        const tx = (p.phase === 'out') ? p.cx : player.x, ty = (p.phase === 'out') ? p.cy : player.y;
        const d = Math.hypot(tx - p.x, ty - p.y) || 1;
        const speed = Math.hypot(p.vx, p.vy);          // |v|
        const step = speed * dt;
        if (d <= Math.max(14, step)) {
          p.x = tx; p.y = ty;
          if (p.phase === 'out') { p.phase = 'back'; }
          else { projects.splice(i, 1); continue; }
        } else { p.x += (tx - p.x) / d * step; p.y += (ty - p.y) / d * step; }
        continue;
      }
      // brick / molotov / paintball / smokeball: fly straight
      p.x += p.vx * dt; p.y += p.vy * dt;
      let landed = p.t >= p.life;
      let contact = false;
      if (!landed) {
        for (const e of enemies) {
          if (e.dead) continue;
          if (Math.hypot(e.x - p.x, e.y - p.y) < e.size + p.r) { contact = true; break; }
        }
      }
      if (landed || contact) {
        if (p.kind === 'molotov') {
          pools.push({ x: p.x, y: p.y, r: p.poolR, life: p.poolLife, t: 0, dps: p.dpsTick, tick: 0 });
          fx.push({ type: 'shatter', x: p.x, y: p.y, t: 0, life: 0.35, r: p.poolR });
        } else if (p.kind === 'paintball') {
          // splatter: a persistent paint zone (slow + accuracy-debuff)
          zones.push({ kind: 'paint', x: p.x, y: p.y, r: p.zoneR, t: 0, life: 4.0, slow: p.slow, debuff: p.debuff });
          fx.push({ type: 'splat', x: p.x, y: p.y, t: 0, life: 0.4, r: p.zoneR });
        } else if (p.kind === 'smokeball') {
          // smoke: a zone that makes enemies lose targeting
          zones.push({ kind: 'smoke', x: p.x, y: p.y, r: p.rad, t: 0, life: p.dur });
          fx.push({ type: 'smoke', x: p.x, y: p.y, t: 0, life: 0.5, r: p.rad });
        } else if (p.kind === 'brick') {
          // brick only hurts on contact (a brick that simply expires is a miss)
          if (contact) {
            for (const e of enemies) {
              if (e.dead) continue;
              if (Math.hypot(e.x - p.x, e.y - p.y) < e.size + p.r + 6) { damageEnemy(e, p.dmg); break; }
            }
          }
        }
        projects.splice(i, 1);
      }
    }
  }

  /* Burning pools: a damaging-over-time zone the molotov leaves behind. */
  function updatePools(dt) {
    for (let i = pools.length - 1; i >= 0; i--) {
      const po = pools[i];
      po.t += dt; po.tick -= dt;
      if (po.tick <= 0) {
        po.tick = 0.4;
        for (const e of enemies) {
          if (e.dead) continue;
          if (Math.hypot(e.x - po.x, e.y - po.y) < e.size + po.r) {
            damageEnemy(e, po.dps * 0.4);
          }
        }
      }
      if (po.t >= po.life) pools.splice(i, 1);
    }
  }

  /* ------------------------------ weapons --------------------------- */
  function weaponCooldown(w) {
    const c = w.cfg;
    let base = (c.cooldown != null ? c.cooldown : 1) + ((c.perLevel && c.perLevel.cooldown) ? c.perLevel.cooldown * (w.level - 1) : 0);
    // the Sound system's aura reduces the effective cooldown of every weapon the
    // player owns (the player stands at its centre, so they are always in it)
    if (player && player.soundCdr > 0) base *= (1 - player.soundCdr);
    return Math.max(0.1, base * playerStats.cooldown);
  }

  function updateWeapons(dt) {
    for (const w of weapons) {
      if (w.cfg.family === 'garlic') {           // megaphone: constant damaging aura
        fireMegaphone(w);
        w.timer = 0;
        continue;
      }
      if (w.cfg.family === 'kingBible') {        // banner: constant orbiting sweep
        fireBanner(w, dt);
        w.timer = 0;
        continue;
      }
      if (w.cfg.family === 'auraBuff') {         // sound system: constant cooldown aura
        fireSoundSystem(w);
        w.timer = 0;
        continue;
      }
      if (w.cfg.family === 'proc') {             // flyer drop: passive conversion proc
        procFlyer(w);
        w.timer = 0;
        continue;
      }
      w.timer -= dt;
      if (w.timer <= 0) { fireWeapon(w); w.timer = weaponCooldown(w); }
    }
  }

  function fireWeapon(w) {
    switch (w.cfg.family) {
      case 'whip': fireWhip(w); break;
      case 'magicWand': fireMagicWand(w); break;   // brick: auto-target nearest, thrown
      case 'santaWater': fireMolotov(w); break;    // molotov: thrown arc -> burning pool
      case 'cross': fireChain(w); break;           // chain: out + return, pierces both legs
      case 'kingBible': fireBanner(w); break;      // banner: orbits player, sweeps + knockback
      case 'paint': firePaint(w); break;           // paint bomb: splatter zone (slow+debuff)
      case 'zone': fireSmoke(w); break;            // smoke: zone, enemies lose targeting
      case 'lightningRing': fireFlare(w); break;   // flare: strikes random enemies anywhere
      case 'familiar': fireSolidarity(w); break;  // solidarity bloc: summons allied figures
      // (megaphone/garlic, sound/auraBuff, flyer/proc are constant/passive, handled in updateWeapons)
      default: break;
    }
  }

  /* per-level scaling: base + perLevel[field]*(lvl-1), then player multipliers */
  function lvlVal(c, lvl, field) {
    const base = c[field] || 0;
    const per = (c.perLevel && c.perLevel[field]) || 0;
    return base + per * (lvl - 1);
  }
  /* nearest non-dead enemy within `maxD` (Infinity = any) */
  function nearestEnemy(maxD) {
    let best = null, bd = maxD;
    for (const e of enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  /* 'whip' family — melee arc in the facing direction, knockback, short cd.
   * The swing auto-aims at the nearest in-reach enemy (genre standard for an
   * auto-firing melee weapon); if nothing is near it swings in the movement
   * direction. This keeps kiting and killing compatible for the autoplay. */
  function fireWhip(w) {
    const c = w.cfg;
    const lvl = w.level;
    const range = (c.range + (c.perLevel && c.perLevel.range ? c.perLevel.range * (lvl - 1) : 0)) * playerStats.area;
    const arc = (c.arcDeg * Math.PI / 180);
    const dmg = (c.damage + (c.perLevel && c.perLevel.damage ? c.perLevel.damage * (lvl - 1) : 0)) * playerStats.damage;
    const kb = c.knockback || 0;
    // find the nearest in-reach enemy to aim at
    let aimX = player.facing.x, aimY = player.facing.y;
    let bestD = range + 20;
    for (const e of enemies) {
      if (e.dead) continue;
      const dx = e.x - player.x, dy = e.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d < bestD) { bestD = d; aimX = dx / (d || 1); aimY = dy / (d || 1); }
    }
    const base = Math.atan2(aimY, aimX);
    for (const e of enemies) {
      if (e.dead) continue;
      const dx = e.x - player.x, dy = e.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d > range + e.size) continue;
      const a = Math.atan2(dy, dx);
      if (Math.abs(angDiff(a, base)) <= arc / 2 + (e.size / (d || 1))) {
        damageEnemy(e, dmg);
        const nx = dx / (d || 1), ny = dy / (d || 1);
        e.vx += nx * kb; e.vy += ny * kb;
      }
    }
    fx.push({ type: 'arc', x: player.x, y: player.y, base, arc, range, t: 0, life: 0.16 });
  }

  /* 'magicWand' — Brick: auto-targets the NEAREST enemy, thrown straight,
   * reliable. Damage/speed scale per level. */
  function fireMagicWand(w) {
    const c = w.cfg;
    const dmg = lvlVal(c, w.level, 'damage') * playerStats.damage;
    const spd = (c.speed + ((c.perLevel && c.perLevel.speed) ? c.perLevel.speed * (w.level - 1) : 0)) * playerStats.speed;
    const amt = 1 + Math.floor(playerStats.amount - 1);
    const target = nearestEnemy(Infinity);
    const ang = target ? Math.atan2(target.y - player.y, target.x - player.x) : Math.atan2(player.facing.y, player.facing.x);
    for (let i = 0; i < amt; i++) {
      const a = ang + (i - (amt - 1) / 2) * 0.12;
      projects.push({ kind: 'brick', x: player.x, y: player.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        dmg, t: 0, life: 1.6, r: 5 });
    }
  }

  /* 'santaWater' — Molotov: thrown in an arc toward the nearest enemy, then
   * shatters into a BURNING POOL that damages over time. */
  function fireMolotov(w) {
    const c = w.cfg;
    const dmg = lvlVal(c, w.level, 'damage') * playerStats.damage;
    const poolR = lvlVal(c, w.level, 'poolR') * playerStats.area;
    const poolLife = lvlVal(c, w.level, 'poolLife') * playerStats.area;
    const throwSpeed = c.throwSpeed;
    const target = nearestEnemy(Infinity);
    const aim = target ? { x: target.x, y: target.y } : { x: player.x + player.facing.x * 120, y: player.y + player.facing.y * 120 };
    const a = Math.atan2(aim.y - player.y, aim.x - player.x);
    const poolDps = (c.poolDps || 22) * playerStats.damage;
    projects.push({ kind: 'molotov', x: player.x, y: player.y, vx: Math.cos(a) * throwSpeed, vy: Math.sin(a) * throwSpeed,
      dmg, poolR, poolLife, dpsTick: poolDps, t: 0, life: 0.7, r: 5 });
  }

  /* 'cross' — Chain: thrown out in the facing direction, pierces everything on
   * the way, then returns to the player and pierces again on the return leg. */
  function fireChain(w) {
    const c = w.cfg;
    const dmg = lvlVal(c, w.level, 'damage') * playerStats.damage;
    const outSpeed = (c.outSpeed + ((c.perLevel && c.perLevel.outSpeed) ? c.perLevel.outSpeed * (w.level - 1) : 0));
    const reach = lvlVal(c, w.level, 'reach') * playerStats.area;
    const a = Math.atan2(player.facing.y, player.facing.x);
    const endX = player.x + Math.cos(a) * reach, endY = player.y + Math.sin(a) * reach;
    // precompute the set of enemies the line will pass (both legs)
    const hitOut = new Set(), hitBack = new Set();
    const seg = (ax, ay, bx, by, set) => {
      for (const e of enemies) {
        if (e.dead) continue;
        const t = clamp(((e.x - ax) * (bx - ax) + (e.y - ay) * (by - ay)) / ((bx - ax) * (bx - ax) + (by - ay) * (by - ay)), 0, 1);
        const px = ax + (bx - ax) * t, py = ay + (by - ay) * t;
        if (Math.hypot(e.x - px, e.y - py) < e.size + 8) set.add(e);
      }
    };
    seg(player.x, player.y, endX, endY, hitOut);
    seg(endX, endY, player.x, player.y, hitBack);
    for (const e of hitOut) damageEnemy(e, dmg);
    for (const e of hitBack) damageEnemy(e, dmg);
    projects.push({ kind: 'chain', x: player.x, y: player.y, cx: endX, cy: endY,
      vx: Math.cos(a) * outSpeed, vy: Math.sin(a) * outSpeed, dmg,
      t: 0, life: 2.0, r: 6, phase: 'out', backHit: true });
    fx.push({ type: 'chain', x: player.x, y: player.y, cx: endX, cy: endY, t: 0, life: 0.5 });
  }

  /* 'kingBible' — Banner: a flag that ORBITS the player on a ring; it SWEEPS
   * (damages + KNOCKS BACK) the enemies near its head as it circles — a constant
   * defensive ring. Level raises damage, orbit radius and orbit speed. */
  function fireBanner(w, dt) {
    const c = w.cfg;
    const lvl = w.level;
    const orbR = (c.orbitR + ((c.perLevel && c.perLevel.orbitR) ? c.perLevel.orbitR * (lvl - 1) : 0)) * playerStats.area;
    const dps = (c.damage + ((c.perLevel && c.perLevel.damage) ? c.perLevel.damage * (lvl - 1) : 0)) * playerStats.damage;
    const kb = (c.knockback || 80) + (c.perLevel && c.perLevel.knockback ? c.perLevel.knockback * (lvl - 1) : 0);
    const spd = 2.6 + 0.5 * (lvl - 1);                 // rad/s orbit speed
    w.orbAng = (w.orbAng == null ? 0 : w.orbAng) + spd * dt;
    const bx = player.x + Math.cos(w.orbAng) * orbR;
    const by = player.y + Math.sin(w.orbAng) * orbR;
    w.bx = bx; w.by = by; w.orbR = orbR;               // cached for rendering
    const sweepR = 34 + 4 * (lvl - 1);                 // the sweep radius around the banner
    for (const e of enemies) {
      if (e.dead) continue;
      if (Math.hypot(e.x - bx, e.y - by) < e.size + sweepR) {
        damageEnemy(e, dps / 60);                       // continuous tick
        const dx = e.x - player.x, dy = e.y - player.y, d = Math.hypot(dx, dy) || 1;
        e.vx += dx / d * kb * 0.05; e.vy += dy / d * kb * 0.05;  // knock back away from player
      }
    }
  }

  /* 'garlic' — Megaphone: a CONSTANT damaging AURA around the player; deals
   * continuous dps, REPELS (pushes) and STAGGERS (slows) everything inside. */
  function fireMegaphone(w) {
    const c = w.cfg;
    const lvl = w.level;
    const auraR = (c.auraR + ((c.perLevel && c.perLevel.auraR) ? c.perLevel.auraR * (lvl - 1) : 0)) * playerStats.area;
    const dps = (c.dps + ((c.perLevel && c.perLevel.dps) ? c.perLevel.dps * (lvl - 1) : 0)) * playerStats.damage;
    const repel = 40 + 12 * (lvl - 1);
    const stagger = (c.stagger || 0.15);               // speed multiplier while inside
    for (const e of enemies) {
      if (e.dead) continue;
      const dx = e.x - player.x, dy = e.y - player.y, d = Math.hypot(dx, dy);
      if (d < auraR + e.size) {
        damageEnemy(e, dps / 60);                     // continuous tick
        e.vx += dx / (d || 1) * repel * 0.05;         // gentle repel impulse
        // stagger handled in updateEnemies via e.auraSlow (set true here)
        e.auraSlow = true;
      } else {
        e.auraSlow = false;
      }
    }
  }

  /* 'paint' — Paint bomb: fires a paintball that SPLATTERS into a persistent
   * paint zone (a slow + accuracy-debuff zone, distinct from the molotov's
   * burning pool). */
  function firePaint(w) {
    const c = w.cfg;
    const lvl = w.level;
    const spd = 300;
    const zoneR = (c.zoneR + ((c.perLevel && c.perLevel.zoneR) ? c.perLevel.zoneR * (lvl - 1) : 0)) * playerStats.area;
    const target = nearestEnemy(Infinity);
    const ang = target ? Math.atan2(target.y - player.y, target.x - player.x) : Math.atan2(player.facing.y, player.facing.x);
    projects.push({ kind: 'paintball', x: player.x, y: player.y,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
      dmg: 0, t: 0, life: 0.9, r: 5, zoneR, slow: c.slow || 0.4, debuff: c.debuff || 0.4 });
  }

  /* 'zone' — Smoke grenade: throws a grenade that leaves a SMOKE ZONE; enemies
   * inside LOSE TARGETING (stop chasing the player). */
  function fireSmoke(w) {
    const c = w.cfg;
    const lvl = w.level;
    const spd = 280;
    const rad = (c.radius + ((c.perLevel && c.perLevel.radius) ? c.perLevel.radius * (lvl - 1) : 0)) * playerStats.area;
    const dur = (c.dur || 5) + 0.4 * (lvl - 1);
    const target = nearestEnemy(Infinity);
    const ang = target ? Math.atan2(target.y - player.y, target.x - player.x) : Math.atan2(player.facing.y, player.facing.x);
    projects.push({ kind: 'smokeball', x: player.x, y: player.y,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
      dmg: 0, t: 0, life: 0.8, r: 6, rad, dur });
  }

  /* ------------------------------ round 4 weapons --------------------- */
  /* 'lightningRing' — Flare: STRIKES RANDOM ENEMIES anywhere on screen (a few
   * bolts of light that hit at distance). Level raises damage + number of strikes. */
  function fireFlare(w) {
    const c = w.cfg;
    const lvl = w.level;
    const dmg = (c.damage + ((c.perLevel && c.perLevel.damage) ? c.perLevel.damage * (lvl - 1) : 0)) * playerStats.damage;
    const strikes = (c.strikes + ((c.perLevel && c.perLevel.strikes) ? c.perLevel.strikes * (lvl - 1) : 0)) | 0;
    const live = enemies.filter(e => !e.dead);
    if (live.length === 0) return;
    let hit = 0;
    for (let i = 0; i < strikes && live.length > 0; i++) {
      // random distinct victim (anywhere on screen)
      const idx = (Math.random() * live.length) | 0;
      const e = live[idx];
      live.splice(idx, 1);
      damageEnemy(e, dmg);
      fx.push({ type: 'flare', x: e.x, y: e.y, t: 0, life: 0.3, r: e.size });
      hit++;
    }
    w.lastStrikes = hit;
  }

  /* 'auraBuff' — Sound system: a RADIUS AURA around the player that grants
   * COOLDOWN REDUCTION to the player and to allied figures standing inside it.
   * It is a CONSTANT aura (like the megaphone): it applies every frame, not on
   * a shot. It stores the current cdr on the player; weaponCooldown reads it. */
  function fireSoundSystem(w) {
    const c = w.cfg;
    const lvl = w.level;
    const radius = (c.radius + ((c.perLevel && c.perLevel.radius) ? c.perLevel.radius * (lvl - 1) : 0)) * playerStats.area;
    const cdr = Math.min(0.5, (c.cdr || 0.12) + 0.02 * (lvl - 1));  // extra cooldown reduction per level (cap 50%)
    w.soundRadius = radius;
    w.soundCdr = cdr;
    // the player stands at the aura's centre: always buffed by their own system
    player.soundCdr = cdr;
    // allies standing inside the radius also get the field (they fight faster)
    for (const a of allies) a.inSound = (Math.hypot(a.x - player.x, a.y - player.y) < radius);
  }

  /* 'familiar' — Solidarity bloc: SUMMONS allied figures that fight on their own.
   * Each summons a small squad (allies) that auto-attack the nearest enemy. The
   * damage an ally deals scales with how many allies are alive (the bigger the
   * bloc, the harder each one hits). */
  function fireSolidarity(w) {
    const c = w.cfg;
    const lvl = w.level;
    const count = (c.allies + ((c.perLevel && c.perLevel.allies) ? c.perLevel.allies * (lvl - 1) : 0)) | 0;
    const dps = (c.allyDps + ((c.perLevel && c.perLevel.allyDps) ? c.perLevel.allyDps * (lvl - 1) : 0)) * playerStats.damage;
    const life = (c.allyLife || 9) + 1.0 * (lvl - 1);
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU), rr = rand(20, 46);
      allies.push({
        x: player.x + Math.cos(a) * rr, y: player.y + Math.sin(a) * rr,
        vx: 0, vy: 0, life, maxLife: life, dps, target: null, atkCd: 0,
        inSound: false
      });
    }
    // cap the bloc so it can't grow without bound
    if (allies.length > 24) allies.splice(0, allies.length - 24);
  }
  /* advance the summoned allies: they home onto the nearest enemy and strike on
   * a short cooldown; their damage scales with how many allies are alive. */
  function updateAllies(dt) {
    const n = allies.length; // the "bloc size" that scales each ally's damage
    for (let i = allies.length - 1; i >= 0; i--) {
      const a = allies[i];
      a.life -= dt;
      if (a.life <= 0) { allies.splice(i, 1); continue; }
      // pick / keep the nearest live enemy
      let best = null, bd = 220;
      for (const e of enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - a.x, e.y - a.y);
        if (d < bd) { bd = d; best = e; }
      }
      a.target = best;
      if (best) {
        const dx = best.x - a.x, dy = best.y - a.y, d = Math.hypot(dx, dy) || 1;
        const inAura = a.inSound;                    // the sound system's field
        const sp = 150 * (inAura ? 1.3 : 1);
        if (d > (best.size + 12)) { a.x += dx / d * sp * dt; a.y += dy / d * sp * dt; }
        a.atkCd -= dt * (inAura ? 1.15 : 1);          // fire faster inside the sound field
        if (a.atkCd <= 0 && d < best.size + 20) {
          // per-ally dps, SCALED BY THE NUMBER OF ALLIES ALIVE (the bloc)
          const scale = 1 + 0.12 * (n - 1);
          damageEnemy(best, a.dps * scale / 60);     // continuous-ish tick
          best.lastHit = elapsed;                     // mark the enemy as engaged (for the Nipster)
          a.atkCd = 0.5;
        }
      } else {
        // no target: drift gently with the player (stay on the player's side)
        const dx = player.x - a.x, dy = player.y - a.y, d = Math.hypot(dx, dy) || 1;
        if (d > 60) { a.x += dx / d * 90 * dt; a.y += dy / d * 90 * dt; }
      }
    }
  }

  /* 'proc' — Flyer drop: a PASSIVE (it never "fires"). On each frame there is a
   * low chance to CONVERT a weak, low-HP enemy into an ALLY (it joins the
   * player's side and fights). A proc weapon has no cooldown; it just watches. */
  function procFlyer(w) {
    const c = w.cfg;
    const chance = (c.procChance || 0.05) + ((c.perLevel && c.perLevel.procChance) ? c.perLevel.procChance * (w.level - 1) : 0);
    for (const e of enemies) {
      if (e.dead) continue;
      // "weak" = low remaining HP (it is about to fall, so a flyer can turn it)
      if (e.hp / e.maxHp < 0.35 && Math.random() < chance) {
        convertEnemyToAlly(e);
        return; // one conversion per frame is plenty
      }
    }
  }
  function convertEnemyToAlly(e) {
    // the hostile flips sides: it leaves the enemy pool and becomes an ally that
    // now fights FOR the player (it keeps its own melee behaviour on a short cd).
    e.dead = true;
    allies.push({
      x: e.x, y: e.y, vx: 0, vy: 0,
      life: 9999, maxLife: 9999,              // converted ones stick around for the rest of the fight
      dps: 40, target: null, atkCd: 0, inSound: false, converted: true
    });
    fx.push({ type: 'convert', x: e.x, y: e.y, t: 0, life: 0.5, good: true });
  }

  /* ------------------------------ zones ----------------------------- */
  /* Paint splatter (slow + accuracy-debuff) and smoke (lose targeting) zones.
   * Generic: both live in `zones` and differ only by `kind`. */
  function inZone(e, z) { return Math.hypot(e.x - z.x, e.y - z.y) < e.size + z.r; }
  function updateZones(dt) {
    for (let i = zones.length - 1; i >= 0; i--) {
      const z = zones[i];
      z.t += dt;
      if (z.t >= z.life) { zones.splice(i, 1); continue; }
      // reset per-frame flags (set true when a zone applies this frame)
      for (const e of enemies) {
        if (e.dead) continue;
        if (z.kind === 'paint') {
          if (inZone(e, z)) { e.slow = 1 - (z.slow || 0.4); e.debuff = z.debuff || 0.4; }
        } else if (z.kind === 'smoke') {
          if (inZone(e, z)) { e.smokeT = 0.4; }        // lose targeting briefly
        }
      }
    }
  }

  /* --------------------- enemy projectiles ------------------------- */
  /* Ranged enemies (propagandist) fire debuff projectiles at the player. */
  function hurtByProjectile(p) {
    if (player.invuln > 0) return;                 // can't be re-hit while invulnerable
    const dmg = Math.max(1, (p.dmg || 0) - Math.floor(playerStats.armour));
    player.hp -= dmg;
    player.invuln = 0.4;                             // short i-frames (a projectile can't dodge full i-frames)
    player.debuffT = Math.max(player.debuffT, 2.5); // the propagandist's debuff: slower movement
    player.debuff = p.debuff || 0;
    const dx = player.x - p.x, dy = player.y - p.y, d = Math.hypot(dx, dy) || 1;
    player.x += dx / d * 6; player.y += dy / d * 6;  // small push
    fx.push({ type: 'hit', x: player.x, y: player.y, t: 0, life: 0.25 });
    if (player.hp <= 0) { player.hp = 0; die(); }
  }

  function updateEnemyProjectiles(dt) {
    for (let i = enemyProjectiles.length - 1; i >= 0; i--) {
      const p = enemyProjectiles[i];
      p.t += dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.t > 3) { enemyProjectiles.splice(i, 1); continue; } // safety
      if (Math.hypot(player.x - p.x, player.y - p.y) < player.radius + 6) {
        hurtByProjectile(p);
        enemyProjectiles.splice(i, 1);
      }
    }
  }

  /* ------------------------------ damage ---------------------------- */
  function damageEnemy(e, dmg) {
    if (e.dead) return;
    e.hp -= dmg;
    e.lastHit = elapsed;                 // record when it was last hit (Nipster's "engaged" clock)
    if (e.hp <= 0) {
      e.dead = true;
      kills++;
      addXp(e.cfg.xp, e.x, e.y);
      fx.push({ type: 'puff', x: e.x, y: e.y, t: 0, life: 0.3, r: e.size });
    }
  }

  function hurtPlayer(e) {
    if (player.invuln > 0) return;
    const baseDmg = (e.cfg.charge && e.charge > 0) ? (e.cfg.charge.dmg || e.cfg.damage) : e.cfg.damage;
    const dmg = Math.max(1, baseDmg - Math.floor(playerStats.armour));
    player.hp -= dmg;
    player.invuln = player.invulnBase;
    // knock the player back a little
    const dx = player.x - e.x, dy = player.y - e.y, d = Math.hypot(dx, dy) || 1;
    player.x += dx / d * 10; player.y += dy / d * 10;
    fx.push({ type: 'hit', x: player.x, y: player.y, t: 0, life: 0.25 });
    if (player.hp <= 0) { player.hp = 0; die(); }
  }

  function die() {
    mode = 'ended'; ended = 'death';
    fx.push({ type: 'death', x: player.x, y: player.y, t: 0, life: 1.2 });
    audio.death();
  }

  function victory() {
    mode = 'ended'; ended = 'victory';
  }

  /* ------------------------------- update --------------------------- */
  const STEP = 1 / 60;
  let last = performance.now(), acc = 0;

  function update(dt) {
    // global timers that tick regardless of mode
    if (toast.t > 0) toast.t -= dt;

    if (mode === 'title') {
      titleTimer += dt;
      // ?autoplay=1: auto-start a run shortly after the title appears
      if (C.AUTOPLAY.enabled && titleTimer > C.AUTOPLAY.enableAfterSec) {
        startRun(true);
      }
      return;
    }

    // the run ends (death/victory): stop the loop's world updates; render handles it

    if (mode === 'ended') {
      // let the death flash finish, then freeze
      updateFx(dt);
      return;
    }

    // ---- running ----
    // HARD PAUSE: while a level-up offer is on screen the whole world freezes
    // (classic VS). Only the offer + its (autoplay) timer advance.
    if (offer) {
      updateFx(dt);
      updateOffer(dt);
      return;
    }
    paused = false;
    elapsed += dt;
    stageTime += dt;

    // stage progression (districts as stages)
    const st = C.STAGES[stage];
    if (st && stageTime >= st.duration) {
      if (stage < C.STAGES.length - 1) {
        stage++; stageTime = 0;
        toast = { text: 'DISTRICT ' + (stage + 1) + '  —  ' + C.STAGES[stage].name.toUpperCase(), t: 2.4 };
      } else {
        victory(); return;
      }
    }

    // player movement (keys OR joystick, chosen at runtime; autoplay overrides)
    let mx = 0, my = 0;
    for (const k in KEYMAP) if (keys[k]) { mx += KEYMAP[k][0]; my += KEYMAP[k][1]; }
    if (joy.active && (joy.dx || joy.dy)) {
      const jl = Math.hypot(joy.dx, joy.dy);
      if (jl > 6) { mx = joy.dx / 52; my = joy.dy / 52; }
    }
    if (autoplay && C.AUTOPLAY.enabled && offer === null) {
      // the scripted policy drives movement (not anything learned)
      const m = autoplayMove();
      mx = m.x; my = m.y;
    }
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    if (player.invuln > 0) player.invuln -= dt;
    if (player.debuffT > 0) player.debuffT -= dt;   // propagandist debuff tick
    const debuffSlow = player.debuffT > 0 ? 0.7 : 1; // debuffed: 30% slower
    player.x += mx * C.PLAYER.speed * playerStats.speed * debuffSlow * dt;
    player.y += my * C.PLAYER.speed * playerStats.speed * debuffSlow * dt;
    player.x = clamp(player.x, player.radius, W - player.radius);
    player.y = clamp(player.y, player.radius, H - player.radius);
    if (ml > 0.05) { player.facing.x = mx; player.facing.y = my; }

    updateSpawning(dt);
    // the NIPSTER: a disguised bystander is dropped into the arena on a cadence
    // (district 2+ only — it needs a bystander population to hide among).
    {
      const nw = (C.ENEMIES.nipster && C.ENEMIES.nipster.stage) || [0, 0, 0];
      const nwW = nw[stage] || 0;
      if (nwW > 0) {
        nipsterTimer += dt;
        const interval = (C.ENEMIES.nipster && C.ENEMIES.nipster.spawnCd) || 20; // seconds between infiltrators
        if (nipsterTimer >= interval) {
          nipsterTimer = 0;
          spawnNipster();
        }
      }
    }
    // reset per-frame debuff flags BEFORE the aura/zone setters so their
    // effects (megaphone stagger, paint slow, smoke lose-targeting) survive
    // until the enemy movement below reads them this frame.
    player.soundCdr = 0;               // the sound aura re-grants it in updateWeapons
    for (const e of enemies) {
      if (e.dead) continue;
      e.slow = 1; e.auraSlow = false; e._buffed = 1;
      if (e.smokeT > 0) e.smokeT -= dt;
      e.debuff = 0;
    }
    updateWeapons(dt);      // banner orbit + megaphone aura + sound cdr + flyer proc
    updateZones(dt);        // paint slow / smoke lose-targeting
    updateBystanders(dt);   // round 4: neutral wander + nipster reveal/convert
    updateAllies(dt);       // round 4: solidarity bloc + converted enemies fight
    updateEnemies(dt);
    updateProjects(dt);
    updatePools(dt);
    updateEnemyProjectiles(dt);
    collectGems();
    updateFx(dt);
    updateOffer(dt);

    // clean up dead enemies + dead bystanders (keep the alive sets for the contract)
    if (enemies.some(e => e.dead)) enemies = enemies.filter(e => !e.dead);
    if (bystanders.some(b => b.dead)) bystanders = bystanders.filter(b => !b.dead);
  }

  function updateEnemies(dt) {
    // per-frame debuff flags were reset in the main loop (before the aura/zone
    // setters), so read them directly here; only the suit-buff pass is local.
    // SUIT aura buff (BEFORE movement so it affects this frame): each suit marks
    // the non-suit enemies inside its range as sped-up.
    for (const s of enemies) {
      if (s.dead || !s.cfg.aura) continue;
      const r = s.cfg.aura.r || 90;
      const mul = 1 + (s.cfg.aura.speedBuff || 0);
      for (const e of enemies) {
        if (e.dead || e === s) continue;
        if (Math.hypot(e.x - s.x, e.y - s.y) < r) e._buffed = Math.max(e._buffed, mul);
      }
    }
    for (const e of enemies) {
      if (e.dead) continue;
      const c = e.cfg;

      // SMOKE: enemies inside a smoke zone LOSE TARGETING (stop chasing)
      if (e.smokeT > 0) {
        // they keep drifting but no longer steer at the player
        e.x += e.vx * dt; e.y += e.vy * dt;
        e.vx *= Math.max(0, 1 - 6 * dt); e.vy *= Math.max(0, 1 - 6 * dt);
        continue;
      }

      const dx = player.x - e.x, dy = player.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      let dirx = dx / d, diry = dy / d;


      // KETTLE: a slow BLOCKADE that drifts across the field (constrains the
      // player's movement), no homing — it just plods in its heading.
      let spMul = 1;
      let kx = 0, ky = 0;
      if (c.blockade) {
        // apply paint-zone slow to the drift too
        spMul = e.slow;
        kx = e.kdir.x; ky = e.kdir.y;
        // small random steering so the wall wanders but stays a barrier
        if (Math.random() < 0.03) { e.kdir.y += rand(-0.3, 0.3); }
        e.x += (kx * c.speed * spMul + e.vx) * dt;
        e.y += (ky * c.speed * spMul + e.vy) * dt;
        e.vx *= Math.max(0, 1 - 6 * dt); e.vy *= Math.max(0, 1 - 6 * dt);
        // contact: a heavy push (the "constrains movement" feel)
        if (d < player.radius + e.size) {
          const pdx = player.x - e.x, pdy = player.y - e.y, pd = Math.hypot(pdx, pdy) || 1;
          if (player.invuln <= 0) { player.x += pdx / pd * 6; player.y += pdy / pd * 6; }
          hurtPlayer(e);
        }
        continue;
      }

      // charge behaviour (skinhead "fast brawler that charges")
      if (c.charge) {
        if (e.charge > 0) { spMul = c.charge.speedMul; dirx = e.chargeDir.x; diry = e.chargeDir.y; e.charge -= dt; }
        else {
          e.chargeCd -= dt;
          if (e.chargeCd <= 0 && d < 320 && d > 40) {
            e.charge = c.charge.dur;
            e.chargeDir = { x: dx / d, y: dy / d };
            e.chargeCd = c.charge.cd;
          }
        }
      }
      // torchbearer: slow, deliberate forward march (small perpendicular waddle)
      let jx = 0, jy = 0;
      if (c.formation) {
        const w = Math.sin((elapsed * 6) + e.x * 0.05) * 0.4;
        jx += -diry * w; jy += dirx * w;
        spMul *= 0.85;
      }
      // troll: fast, jittery flanking (random zig-zag, no charge)
      if (c.swarm) {
        if (Math.random() < 0.25) {
          const a = rand(-0.7, 0.7);
          jx += Math.cos(a) * 0.8; jy += Math.sin(a) * 0.8;
        }
        spMul *= 1.05;
      }

      // SUIT: tanky, NO attack of its own, but BUFFS nearby enemies (speed).
      // It just closes in slowly; the buff is applied in the aura pass below.
      if (c.aura) { /* no own attack; the buff aura is computed after positions */ }

      // apply debuff-based speed multipliers (paint slow, megaphone stagger)
      // (a nipster's revealed fast speed was stored on the instance)
      let spBase = (e.speed != null) ? e.speed : c.speed;
      if (e.slow < 1) spBase *= e.slow;            // paint-zone slow
      if (e.auraSlow) spBase *= 0.55;              // megaphone stagger
      spBase *= e._buffed;                          // suit aura buff
      const sp = spBase * spMul;
      e.x += ((dirx + jx) * sp + e.vx) * dt;
      e.y += ((diry + jy) * sp + e.vy) * dt;
      // decay knockback
      e.vx *= Math.max(0, 1 - 6 * dt);
      e.vy *= Math.max(0, 1 - 6 * dt);

      // PROPAGANDIST: ranged — fires a debuff projectile at the player on a cd
      if (c.fire) {
        e.fireCd -= dt;
        if (e.fireCd <= 0 && d < 360) {
          e.fireCd = c.fire.cd;
          const a = Math.atan2(dy, dx);
          enemyProjectiles.push({
            x: e.x, y: e.y,
            vx: Math.cos(a) * c.fire.projSpeed, vy: Math.sin(a) * c.fire.projSpeed,
            dmg: c.fire.dmg || 0, debuff: c.fire.debuff || 0, src: c, t: 0
          });
          fx.push({ type: 'shout', x: e.x, y: e.y, t: 0, life: 0.3 });
        }
      }

      // NIPSTER (revealed): a FAST chaser, and — if left UN-ENGAGED (not hit and
      // the player is far) it CONVERTS the neutral bystanders around it into
      // enforcers (the "rounds up the crowd" threat). The fast speed is stored
      // on the instance so it is observable/honest in __state and rendering.
      if (c.reveal) {
        e.speed = c.speed * (c.reveal.speed || 2.0);
        const engaged = (elapsed - (e.lastHit != null ? e.lastHit : -99)) < 1.0 || d < 90;
        if (!engaged) e.idleT = (e.idleT || 0) + dt; else e.idleT = 0;
        e.convertCd = e.convertCd || 0;
        const conv = c.convert;
        if (conv && e.idleT >= conv.idleAfter && e.convertCd <= 0 && d > 120) {
          let n = 0;
          for (const o of bystanders) {
            if (o.dead || o.isNipster) continue;
            if (Math.hypot(o.x - e.x, o.y - e.y) < (conv.radius || 90)) {
              convertBystander(o);
              if (++n >= 2) break; // a couple per pulse, not the whole crowd
            }
          }
          e.convertCd = conv.cd || 3;
          fx.push({ type: 'convert', x: e.x, y: e.y, t: 0, life: 0.6 });
        }
        if (e.convertCd > 0) e.convertCd -= dt;
      }

      // contact damage (the suit's 0 damage means contact is harmless)
      if (d < player.radius + e.size) hurtPlayer(e);
    }
  }

  function updateFx(dt) {
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.t += dt;
      if (f.t >= f.life) fx.splice(i, 1);
    }
  }

  /* ------------------------------ render ---------------------------- */
  function render() {
    ctx.clearRect(0, 0, W, H);
    if (mode === 'title') { renderTitle(); return; }
    renderWorld();
    renderPlayer();
    renderFx();
    renderHud();
    if (offer) renderOffer();
    if (mode === 'ended') renderEnded();
  }

  function stageTint() {
    const t = ['1a1420', '141a20', '1a2016'][stage] || '1a1420';
    return '#' + t;
  }

  function renderWorld() {
    ctx.fillStyle = stageTint();
    ctx.fillRect(0, 0, W, H);
    // faint grid so movement reads
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    const g = 46;
    for (let x = 0; x < W; x += g) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += g) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    // district border
    ctx.strokeStyle = 'rgba(220,40,40,0.25)';
    ctx.lineWidth = 3;
    ctx.strokeRect(3, 3, W - 6, H - 6);

    // gems
    for (const g2 of gems) {
      ctx.fillStyle = '#39d98a';
      ctx.beginPath(); ctx.arc(g2.x, g2.y, 3.2, 0, TAU); ctx.fill();
    }

    // burning pools (under everything)
    for (const po of pools) {
      const a = clamp(1 - po.t / po.life, 0, 1);
      const flick = 0.75 + 0.25 * Math.sin(po.t * 22 + po.x);
      ctx.globalAlpha = 0.5 * a * flick;
      const g = ctx.createRadialGradient(po.x, po.y, 2, po.x, po.y, po.r);
      g.addColorStop(0, 'rgba(255,220,80,0.9)');
      g.addColorStop(0.5, 'rgba(255,90,20,0.7)');
      g.addColorStop(1, 'rgba(120,20,0,0.0)');
      ctx.fillStyle = g;
      circle(po.x, po.y, po.r); ctx.fill();
      ctx.globalAlpha = 1;
    }

    // paint splatter + smoke zones (under enemies)
    renderZones();

    // NEUTRAL BYSTANDERS (wanderers + disguised Nipster) — drawn BEFORE enemies
    // so hostile mobs read on top. Disguised nipsters are drawn with the SAME
    // sprite as ordinary bystanders (visually indistinguishable).
    renderBystanders();

    // enemies
    for (const e of enemies) renderEnemy(e);

    // allied figures (solidarity bloc + converted enemies) — on top of the crowd
    renderAllies();

    // defensive aura + orbiting banner around the player
    renderAura();

    // projectiles (bricks / molotovs / chain / paint / smoke) on top
    renderProjects();
    renderEnemyProjectiles();
  }

  /* A "person" sprite (bomber jacket + head + hair). SHARED by bystanders, the
   * disguised Nipster, and revealed enemies — so a DISGUISED Nipster is drawn
   * with exactly the same sprite as an ordinary bystander (visually
   * indistinguishable). When `hostile` is set (a revealed Nipster or a
   * converted Enforcer) it is tinted red and given a small cap-symbol so the
   * player can finally tell it apart from the crowd. */
  function drawPerson(x, y, s, c, hostile) {
    // boots
    ctx.fillStyle = '#111';
    ctx.fillRect(x - s * 0.5, y + s * 0.4, s * 0.34, s * 0.5);
    ctx.fillRect(x + s * 0.16, y + s * 0.4, s * 0.34, s * 0.5);
    // bomber jacket
    ctx.fillStyle = hostile ? '#c22' : c.color;
    roundRect(x - s * 0.62, y - s * 0.15, s * 1.24, s * 1.0, 4); ctx.fill();
    // head (skin) + short hair (dark cap)
    ctx.fillStyle = '#d8a878';
    ctx.beginPath(); ctx.arc(x, y - s * 0.5, s * 0.42, 0, TAU); ctx.fill();
    ctx.fillStyle = hostile ? '#701010' : '#222';
    ctx.beginPath(); ctx.arc(x, y - s * 0.56, s * 0.42, Math.PI, TAU); ctx.fill();
    if (hostile) {
      // a small red band/symbol on the cap -> "the one that was hiding"
      ctx.fillStyle = '#ff2b2b';
      ctx.beginPath(); ctx.arc(x, y - s * 0.56, s * 0.12, 0, TAU); ctx.fill();
    }
  }

  function renderEnemy(e) {
    const c = e.cfg;
    const x = e.x, y = e.y, s = e.size;
    drawPerson(x, y, s, c, e.key === 'nipster' || e.key === 'enforcer');
    // torchbearer's torch (a small flame off one side)
    if (c.torch) {
      const fxp = x + s * 0.7, fyp = y - s * 0.2;
      ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(fxp, fyp + 4); ctx.lineTo(fxp, fyp - 10); ctx.stroke();
      const fl = 3 + 2 * Math.sin(elapsed * 20 + e.x);
      ctx.fillStyle = 'rgba(255,150,40,0.9)';
      ctx.beginPath(); ctx.arc(fxp, fyp - 12, fl, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,230,120,0.9)';
      ctx.beginPath(); ctx.arc(fxp, fyp - 13, fl * 0.5, 0, TAU); ctx.fill();
    }
    // SUIT: a visible buff aura (it buffs nearby enemies' speed)
    if (c.aura) {
      const r = c.aura.r || 90;
      const pulse = 0.3 + 0.1 * Math.sin(elapsed * 5 + e.x);
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = 'rgba(180,60,220,0.8)'; ctx.lineWidth = 2;
      circle(x, y, r); ctx.stroke();
      ctx.globalAlpha = 0.06 * (1 + pulse);
      ctx.fillStyle = 'rgba(180,60,220,0.9)';
      circle(x, y, r); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // PROPAGANDIST: holds a megaphone (ranged, fires debuff projectiles)
    if (c.fire) {
      const fxp = x - s * 0.7, fyp = y - s * 0.1;
      ctx.strokeStyle = '#222'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(fxp, fyp); ctx.lineTo(fxp - 8, fyp - 2); ctx.stroke();
      ctx.fillStyle = '#e0b040';
      ctx.beginPath();
      ctx.moveTo(fxp - 8, fyp - 6);
      ctx.lineTo(fxp - 16, fyp - 10);
      ctx.lineTo(fxp - 16, fyp + 2);
      ctx.lineTo(fxp - 8, fyp - 2);
      ctx.closePath(); ctx.fill();
    }
    // KETTLE: a slow metal blockade (drawn as a kettle, not a person)
    if (c.blockade) {
      ctx.fillStyle = c.color;
      roundRect(x - s * 0.6, y - s * 0.5, s * 1.2, s * 0.9, 4); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y - s * 0.5, s * 0.5, Math.PI, TAU); ctx.stroke(); // lid
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      circle(x - s * 0.2, y, 2); ctx.fill();
    }
    // charge telegraph
    if (e.charge > 0) { ctx.strokeStyle = 'rgba(255,60,60,0.8)'; ctx.lineWidth = 2; circle(x, y, s + 4); ctx.stroke(); }
    // HP bar (when damaged)
    if (e.hp < e.maxHp) {
      const w = s * 2, h = 3;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(x - w / 2, y - s * 0.5 - 8, w, h);
      ctx.fillStyle = '#e33';
      ctx.fillRect(x - w / 2, y - s * 0.5 - 8, w * clamp(e.hp / e.maxHp, 0, 1), h);
    }
  }

  /* NEUTRAL BYSTANDERS. A plain wanderer and a DISGUISED Nipster are drawn with
   * the SAME shared person-sprite (no hostile tint, no symbol) — that is the
   * "visually indistinguishable" requirement. Only a REVEALED nipster (now in
   * the enemy list) gets the hostile tint, so the moment it acts you can tell. */
  function renderBystanders() {
    for (const b of bystanders) {
      if (b.dead || b.revealed) continue;
      drawPerson(b.x, b.y, b.size, b.cfg || C.ENEMIES.bystander, false);
      // a tiny idle wobble so the crowd feels alive
      const bob = Math.sin((elapsed * 2 + b.x * 0.1)) * 1.2;
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(b.x, b.y + b.size * 0.6 + bob, b.size * 0.5, b.size * 0.22, 0, 0, TAU); ctx.fill();
    }
  }

  /* ALLIED figures (solidarity-bloc buddies + enemies turned by a flyer).
   * Drawn as a person too, but in a bright ally color + a little banner so the
   * player can tell "our side" from "the crowd" at a glance. */
  function renderAllies() {
    for (const a of allies) {
      if (a.dead) continue;
      const s = 11;
      const bob = Math.sin((elapsed * 2 + a.x * 0.1)) * 1.2;
      const y = a.y - bob;
      // shadow
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(a.x, a.y + s * 0.6, s * 0.5, s * 0.22, 0, 0, TAU); ctx.fill();
      // body (ally = the player's team colour, warm red-white)
      ctx.fillStyle = a.converted ? '#2e8b57' : '#c0392b';
      roundRect(a.x - s * 0.62, y - s * 0.15, s * 1.24, s * 1.0, 4); ctx.fill();
      ctx.fillStyle = '#d8a878';
      ctx.beginPath(); ctx.arc(a.x, y - s * 0.5, s * 0.42, 0, TAU); ctx.fill();
      ctx.fillStyle = '#e33';
      ctx.beginPath(); ctx.arc(a.x, y - s * 0.56, s * 0.42, Math.PI, TAU); ctx.fill();
      // a tiny raised fist (the solidarity bloc's signature)
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(a.x + s * 0.6, y); ctx.lineTo(a.x + s * 0.95, y - s * 0.6); ctx.stroke();
      ctx.fillStyle = '#fff';
      circle(a.x + s * 0.95, y - s * 0.65, 2.5); ctx.fill();
    }
  }

  function renderPlayer() {
    const p = player;
    const flash = p.invuln > 0 && Math.floor((p.invuln * 20) | 0) % 2 === 0;
    const x = p.x, y = p.y;
    // scarf
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(x - 9, y + 2, 18, 6);
    // hoodie body
    ctx.fillStyle = flash ? 'rgba(255,255,255,0.5)' : '#111';
    roundRect(x - 10, y - 6, 20, 18, 5); ctx.fill();
    // hood
    ctx.fillStyle = '#151515';
    ctx.beginPath(); ctx.arc(x, y - 2, 9, 0, TAU); ctx.fill();
    // mask (balaclava) with eye slits
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(x, y - 2, 7, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff';
    const ex = p.facing.x * 2, ey = p.facing.y * 2;
    ctx.fillRect(x - 4 + ex, y - 3 + ey, 3, 2);
    ctx.fillRect(x + 1 + ex, y - 3 + ey, 3, 2);
    // facing nub
    ctx.fillStyle = '#39d98a';
    ctx.beginPath(); ctx.arc(x + p.facing.x * 11, y + p.facing.y * 11, 2, 0, TAU); ctx.fill();
  }

  function renderProjects() {
    for (const p of projects) {
      if (p.kind === 'brick') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.fillStyle = '#b5651d';
        roundRect(-6, -4, 12, 8, 2); ctx.fill();
        ctx.strokeStyle = '#7a3f12'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0, 4); ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'molotov') {
        ctx.fillStyle = '#3a7';
        roundRect(p.x - 4, p.y - 7, 8, 12, 3); ctx.fill();
        ctx.fillStyle = '#f3b';
        ctx.fillRect(p.x - 2, p.y - 10, 4, 4);
        // fire trail
        ctx.fillStyle = 'rgba(255,140,30,0.6)';
        circle(p.x - p.vx * 0.02, p.y - p.vy * 0.02, 5); ctx.fill();
      } else if (p.kind === 'chain') {
        const ax = p.phase === 'out' ? player.x : p.cx;
        const ay = p.phase === 'out' ? player.y : p.cy;
        ctx.strokeStyle = '#cfd6e0'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(ax, ay);
        // a few links between the two ends
        const seg = 8;
        for (let i = 1; i <= seg; i++) {
          const t = i / seg;
          ctx.lineTo(ax + (p.x - ax) * t, ay + (p.y - ay) * t);
        }
        ctx.stroke();
        ctx.fillStyle = '#e8eef5';
        circle(p.x, p.y, 6); ctx.fill();
      } else if (p.kind === 'paintball') {
        ctx.fillStyle = '#e33';
        circle(p.x, p.y, 5); ctx.fill();
        ctx.fillStyle = 'rgba(230,60,60,0.5)';
        circle(p.x - p.vx * 0.03, p.y - p.vy * 0.03, 3); ctx.fill();
      } else if (p.kind === 'smokeball') {
        ctx.fillStyle = 'rgba(180,180,200,0.8)';
        circle(p.x, p.y, 6); ctx.fill();
        ctx.fillStyle = 'rgba(160,160,180,0.5)';
        circle(p.x - p.vx * 0.03, p.y - p.vy * 0.03, 4); ctx.fill();
      }
    }
  }

  /* Paint splatter + smoke zones (persistent area effects on the ground). */
  function renderZones() {
    for (const z of zones) {
      const a = clamp(1 - z.t / z.life, 0, 1);
      if (z.kind === 'paint') {
        // a rough splatter: a few overlapping blobs
        ctx.globalAlpha = 0.55 * a;
        ctx.fillStyle = '#d23';
        circle(z.x, z.y, z.r); ctx.fill();
        ctx.globalAlpha = 0.4 * a;
        ctx.fillStyle = '#f6c';
        for (let i = 0; i < 5; i++) {
          const ang = i * 1.26 + z.x * 0.1;
          circle(z.x + Math.cos(ang) * z.r * 0.5, z.y + Math.sin(ang) * z.r * 0.5, z.r * 0.35); ctx.fill();
        }
      } else if (z.kind === 'smoke') {
        // defensive smoke: a drifting grey cloud (enemies inside lose targeting)
        ctx.globalAlpha = 0.35 * a;
        const g = ctx.createRadialGradient(z.x, z.y, 2, z.x, z.y, z.r);
        g.addColorStop(0, 'rgba(200,200,220,0.9)');
        g.addColorStop(0.6, 'rgba(150,150,170,0.6)');
        g.addColorStop(1, 'rgba(120,120,140,0.0)');
        ctx.fillStyle = g;
        circle(z.x, z.y, z.r); ctx.fill();
        // a few puff lobes
        ctx.globalAlpha = 0.3 * a;
        for (let i = 0; i < 6; i++) {
          const ang = i * 1.05 + z.t;
          ctx.fillStyle = 'rgba(190,190,210,0.5)';
          circle(z.x + Math.cos(ang) * z.r * 0.4, z.y + Math.sin(ang) * z.r * 0.4, z.r * 0.3); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  /* Megaphone aura ring + orbiting banner flag (drawn around the player). */
  function renderAura() {
    let auraR = 0, auraCol = '255,255,255';
    let orbiting = null;
    let soundW = null;
    for (const w of weapons) {
      if (w.cfg.family === 'garlic') {
        auraR = lvlVal(w.cfg, w.level, 'auraR') * playerStats.area;
        auraCol = '255,210,120';
      } else if (w.cfg.family === 'kingBible') {
        orbiting = w;
      } else if (w.cfg.family === 'auraBuff') {
        soundW = w;
      }
    }
    // the SOUND SYSTEM: a distinct cool-toned aura ring (cooldown field)
    if (soundW) {
      const sr = lvlVal(soundW.cfg, soundW.level, 'radius') * playerStats.area;
      const pulse = 0.5 + 0.12 * Math.sin(elapsed * 7);
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = 'rgba(90,200,255,0.9)'; ctx.lineWidth = 2;
      circle(player.x, player.y, sr); ctx.stroke();
      ctx.globalAlpha = 0.08 * pulse;
      ctx.fillStyle = 'rgba(90,200,255,0.5)';
      circle(player.x, player.y, sr); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (auraR > 0) {
      const pulse = 0.5 + 0.1 * Math.sin(elapsed * 8);
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = 'rgba(' + auraCol + ',0.8)';
      ctx.lineWidth = 3;
      circle(player.x, player.y, auraR); ctx.stroke();
      ctx.globalAlpha = 0.12 * pulse;
      ctx.fillStyle = 'rgba(' + auraCol + ',0.5)';
      circle(player.x, player.y, auraR); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (orbiting) {
      const r = lvlVal(orbiting.cfg, orbiting.level, 'orbitR') * playerStats.area;
      const ox = player.x + Math.cos(orbiting.angle) * r;
      const oy = player.y + Math.sin(orbiting.angle) * r;
      // flag
      ctx.strokeStyle = '#ddd'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox, oy - 16); ctx.stroke();
      ctx.fillStyle = '#e33';
      ctx.beginPath();
      ctx.moveTo(ox, oy - 16);
      ctx.lineTo(ox + 12, oy - 12);
      ctx.lineTo(ox, oy - 8);
      ctx.closePath(); ctx.fill();
      // the orbit path (faint)
      ctx.globalAlpha = 0.25;
      ctx.strokeStyle = 'rgba(255,90,90,0.8)'; ctx.lineWidth = 2;
      circle(player.x, player.y, r); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  /* Propagandist debuff projectiles. */
  function renderEnemyProjectiles() {
    for (const p of enemyProjectiles) {
      const col = (p.src && p.src.debuffColor) || '255,180,60';
      ctx.fillStyle = 'rgba(' + col + ',0.9)';
      circle(p.x, p.y, 5); ctx.fill();
      ctx.fillStyle = 'rgba(' + col + ',0.4)';
      circle(p.x - p.vx * 0.03, p.y - p.vy * 0.03, 3); ctx.fill();
    }
  }

  function renderFx() {
    for (const f of fx) {
      const k = f.t / f.life;
      if (f.type === 'arc') {
        ctx.save();
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = 'rgba(255,255,255,0.30)';
        ctx.beginPath();
        ctx.moveTo(f.x, f.y);
        ctx.arc(f.x, f.y, f.range, f.base - f.arc / 2, f.base + f.arc / 2);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.range, f.base - f.arc / 2, f.base + f.arc / 2);
        ctx.stroke();
        ctx.restore();
      } else if (f.type === 'puff') {
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = 'rgba(120,120,140,0.5)';
        circle(f.x, f.y, f.r * (0.6 + k)); ctx.fill();
        ctx.globalAlpha = 1;
      } else if (f.type === 'hit') {
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = '#f33'; ctx.lineWidth = 3;
        circle(f.x, f.y, 6 + k * 16); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.type === 'shatter') {
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = 'rgba(255,140,30,0.8)'; ctx.lineWidth = 2;
        circle(f.x, f.y, f.r * k); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.type === 'chain') {
        ctx.globalAlpha = (1 - k) * 0.5;
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.cx, f.cy);
        ctx.lineTo(f.x, f.y); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.type === 'death') {
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = '#f00'; circle(f.x, f.y, 10 + k * 40); ctx.fill();
        ctx.globalAlpha = 1;
      } else if (f.type === 'flare') {
        // the Flare: a jagged lightning bolt that strikes an enemy anywhere on
        // screen (it is screen-space, so it reads as a sudden flash + bolt).
        ctx.globalAlpha = 1 - k;
        const x0 = f.x, y0 = f.y;
        // flash core
        ctx.fillStyle = 'rgba(180,230,255,0.9)';
        circle(x0, y0, 6 + k * 10); ctx.fill();
        // the bolt: a few jagged segments
        ctx.strokeStyle = '#dff'; ctx.lineWidth = 2.5;
        let bx = x0, by = y0 - 90;
        ctx.beginPath(); ctx.moveTo(bx, by);
        const segs = 5;
        for (let i = 1; i <= segs; i++) {
          const t = i / segs;
          bx = x0 + Math.sin(f.seed * 12.9 + i * 3.1) * 14 * (1 - t);
          by = (y0 - 90) + (90 * t);
          ctx.lineTo(bx, by);
        }
        ctx.stroke();
        // a small ground impact ring
        ctx.strokeStyle = 'rgba(120,200,255,0.8)'; ctx.lineWidth = 2;
        circle(x0, y0, 4 + k * 14); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.type === 'reveal') {
        // a disguised Nipster ACTING: a shockwave ring as the disguise drops
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = 'rgba(255,60,60,0.9)'; ctx.lineWidth = 3;
        circle(f.x, f.y, 6 + k * 34); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,160,160,0.6)'; ctx.lineWidth = 1.5;
        circle(f.x, f.y, 2 + k * 22); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.type === 'convert') {
        // a bystander converting to an enforcer: a red flash + rising marker
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = 'rgba(220,40,40,0.5)';
        circle(f.x, f.y, 8 + k * 24); ctx.fill();
        // a rising "!" marker
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 16px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('!', f.x, f.y - 8 - k * 22);
        ctx.textAlign = 'left';
        ctx.globalAlpha = 1;
      }
    }
  }

  function renderHud() {
    // player HP bar (top-left)
    const bw = 150, bh = 12, bx = 12, by = 12;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
    ctx.fillStyle = '#333'; ctx.fillRect(bx, by, bw, bh);
    const hpk = clamp(player.hp / player.maxHp, 0, 1);
    ctx.fillStyle = hpk > 0.4 ? '#39d98a' : '#e33';
    ctx.fillRect(bx, by, bw * hpk, bh);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 9px system-ui'; ctx.textBaseline = 'middle';
    ctx.fillText(Math.ceil(player.hp) + ' / ' + player.maxHp, bx + 3, by + bh / 2 + 1);

    // kills (top-right)
    ctx.textAlign = 'right'; ctx.font = 'bold 15px system-ui';
    ctx.fillStyle = '#fff';
    ctx.fillText('KILLS  ' + kills, W - 12, 20);
    // level + xp (under kills)
    ctx.font = 'bold 11px system-ui'; ctx.fillStyle = '#9ad';
    ctx.fillText('LV ' + level, W - 12, 36);
    const xpw = 120;
    ctx.fillStyle = '#333'; ctx.fillRect(W - 12 - xpw, 42, xpw, 4);
    ctx.fillStyle = '#39d98a'; ctx.fillRect(W - 12 - xpw, 42, xpw * clamp(xp / nextXp, 0, 1), 4);
    ctx.textAlign = 'left';

    // stage (top-center)
    const st = C.STAGES[stage];
    ctx.textAlign = 'center'; ctx.font = 'bold 12px system-ui';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('DISTRICT ' + (stage + 1) + '/' + C.STAGES.length + '  ' + st.name, W / 2, 18);
    const rem = Math.max(0, st.duration - stageTime);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '10px system-ui';
    ctx.fillText(Math.ceil(rem) + 's', W / 2, 30);
    ctx.textAlign = 'left';

    // weapon pips
    ctx.font = '10px system-ui'; ctx.fillStyle = 'rgba(255,255,255,0.7)';
    let wx = 12, wy = H - 14;
    for (const w of weapons) {
      const label = w.cfg.name + ' ' + w.level;
      const tw = ctx.measureText(label).width;
      ctx.fillText(label, wx, wy);
      wx += tw + 14;
    }

    // autoplay tag
    if (autoplay) {
      ctx.fillStyle = '#f5a'; ctx.font = 'bold 10px system-ui';
      ctx.fillText('AUTOPLAY', 12, 44);
    }

    // toast
    if (toast.t > 0) {
      ctx.globalAlpha = clamp(toast.t, 0, 1);
      ctx.textAlign = 'center'; ctx.font = 'bold 20px system-ui';
      ctx.fillStyle = '#fff';
      ctx.fillText(toast.text, W / 2, H * 0.32);
      ctx.globalAlpha = 1; ctx.textAlign = 'left';
    }

    // joystick (touch)
    if (joy.active) {
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2;
      circle(joy.ox, joy.oy, 52); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      circle(joy.ox + joy.dx, joy.oy + joy.dy, 16); ctx.fill();
    }
    drawMuteButton();
  }

  function renderOffer() {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.font = 'bold 16px system-ui'; ctx.fillStyle = '#fff';
    ctx.fillText('CHOOSE AN UPGRADE  (1 / 2 / 3)', W / 2, H - 108);
    ctx.textAlign = 'left';
    const cards = offerCardRects();
    const n = offer.choices.length;
    for (let i = 0; i < n; i++) {
      const r = cards[i], c = offer.choices[i];
      ctx.fillStyle = 'rgba(20,20,30,0.9)';
      roundRect(r.x, r.y, r.w, r.h, 8); ctx.fill();
      ctx.strokeStyle = '#39d98a'; ctx.lineWidth = 2;
      roundRect(r.x, r.y, r.w, r.h, 8); ctx.stroke();
      ctx.fillStyle = '#9ad'; ctx.font = 'bold 11px system-ui';
      ctx.fillText('[' + (i + 1) + ']', r.x + 8, r.y + 14);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui';
      wrapText(c.label, r.x + 8, r.y + 32, r.w - 16, 13, 2);
    }
  }

  function renderEnded() {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.font = 'bold 30px system-ui';
    ctx.fillStyle = ended === 'victory' ? '#39d98a' : '#f33';
    ctx.fillText(ended === 'victory' ? 'VICTORY' : 'DEAD', W / 2, H * 0.4);
    ctx.font = '14px system-ui'; ctx.fillStyle = '#fff';
    ctx.fillText('Kills ' + kills + '   Level ' + level, W / 2, H * 0.4 + 28);
    ctx.font = '12px system-ui'; ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText('Press ENTER / SPACE to return to title', W / 2, H * 0.4 + 52);
    ctx.textAlign = 'left';
  }

  /* ------------------------- title screen --------------------------- */
  function renderTitle() {
    ctx.fillStyle = '#0b0b0e';
    ctx.fillRect(0, 0, W, H);
    // subtle vignette
    const grd = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, Math.max(W, H) * 0.7);
    grd.addColorStop(0, 'rgba(40,30,45,0.5)'); grd.addColorStop(1, 'rgba(0,0,0,0.9)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);

    const cx = W / 2, cy = H * 0.42;

    // sticker (die-cut) holding the antifascist 3-arrow emblem
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.05);
    const sw = 150, sh = 150;
    ctx.fillStyle = '#fff';
    roundRect(-sw / 2 - 8, -sh / 2 - 8, sw + 16, sh + 16, 16); ctx.fill();
    ctx.fillStyle = '#111';
    roundRect(-sw / 2, -sh / 2, sw, sh, 12); ctx.fill();
    drawThreeArrows(ctx, 0, 0, 22, '#e11');
    ctx.restore();

    // title text
    ctx.textAlign = 'center';
    ctx.font = 'bold ' + Math.min(52, W * 0.14) + 'px system-ui';
    ctx.fillStyle = '#fff';
    ctx.fillText('ANTIFA', cx, cy - 118);
    ctx.font = 'bold ' + Math.min(26, W * 0.08) + 'px system-ui';
    ctx.fillStyle = '#e11';
    ctx.fillText('S U R V I V O R S', cx, cy - 92);
    ctx.textAlign = 'left';

    // two flags (black + red)
    drawFlags(ctx, cx, cy + 60);

    // prompt
    const blink = 0.5 + 0.5 * Math.sin(performance.now() / 300);
    ctx.textAlign = 'center';
    ctx.font = 'bold 14px system-ui';
    ctx.fillStyle = 'rgba(255,255,255,' + (0.4 + 0.6 * blink).toFixed(2) + ')';
    ctx.fillText(C.AUTOPLAY.enabled ? 'AUTOPLAY — STARTING…' : 'PRESS  ENTER  /  TAP  TO  START', cx, H * 0.82);
    ctx.textAlign = 'left';
    drawMuteButton();
  }

  function drawThreeArrows(ctx, cx, cy, size, color) {
    const n = 3, len = size * 1.7, gap = size * 0.62;
    const dirAng = 3 * Math.PI / 4;                 // down-left
    const dir = { x: Math.cos(dirAng), y: Math.sin(dirAng) };
    const perp = { x: -dir.y, y: dir.x };
    ctx.strokeStyle = color; ctx.lineWidth = size * 0.28; ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const off = (i - 1) * gap;
      const sx = cx + perp.x * off - dir.x * len / 2;
      const sy = cy + perp.y * off - dir.y * len / 2;
      const ex = cx + perp.x * off + dir.x * len / 2;
      const ey = cy + perp.y * off + dir.y * len / 2;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
      // arrowhead at the down-left end
      const ah = size * 0.5;
      const a1 = dirAng + Math.PI - 0.5, a2 = dirAng + Math.PI + 0.5;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex + Math.cos(a1) * ah, ey + Math.sin(a1) * ah);
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex + Math.cos(a2) * ah, ey + Math.sin(a2) * ah);
      ctx.stroke();
    }
  }

  function drawFlags(ctx, cx, cy) {
    const fw = 70, fh = 46, poleH = 90;
    // left: black flag with white 3-arrows
    drawFlag(ctx, cx - 70, cy, fw, fh, poleH, '#000', 'emblem');
    // right: red flag with white star
    drawFlag(ctx, cx + 70, cy, fw, fh, poleH, '#c01414', 'star');
  }

  function drawFlag(ctx, x, y, w, h, poleH, color, emblem) {
    // pole
    ctx.strokeStyle = '#666'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, y - h / 2); ctx.lineTo(x, y + poleH); ctx.stroke();
    // cloth
    ctx.fillStyle = color;
    ctx.fillRect(x, y - h / 2, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1;
    ctx.strokeRect(x, y - h / 2, w, h);
    // emblem
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y - h / 2, w, h); ctx.clip();
    if (emblem === 'emblem') drawThreeArrows(ctx, x + w / 2, y, 9, '#fff');
    else if (emblem === 'star') drawStar(ctx, x + w / 2, y, 14, 6, '#fff');
    ctx.restore();
  }

  function drawStar(ctx, cx, cy, r, spikes, color) {
    ctx.fillStyle = color; ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const rad = i % 2 ? r * 0.45 : r;
      const a = (i / (spikes * 2)) * TAU - Math.PI / 2;
      const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
  }

  /* ------------------------------ draw utils ------------------------ */
  function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function wrapText(text, x, y, maxW, lh, maxLines) {
    const words = text.split(' ');
    let line = '', lines = 0;
    for (let i = 0; i < words.length; i++) {
      const test = line + words[i] + ' ';
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, y); lines++;
        if (lines >= maxLines) { ctx.fillText(words[i] + '…', x, y + (lines) * lh); return; }
        line = words[i] + ' ';
      } else line = test;
    }
    ctx.fillText(line, x, y);
  }

  /* ------------------------------ state contract -------------------- */
  function publishState() {
    const s = {
      mode: mode,
      alive: (mode === 'running') ? player.hp > 0 : false,
      kills: kills,
      level: level,
      elapsed: mode === 'running' ? elapsed : (ended ? elapsed : 0),
      weapons: weapons.map(w => w.cfg.name),
      enemies: enemies.length,
      player: { x: player.x, y: player.y },
      autoplay: C.AUTOPLAY.enabled,
      audio: { playing: audio.playing, muted: audio.muted },
      stage: stage + 1,               // 1-based district index
      ended: ended,                   // false | 'victory' | 'death'
      // ---- Round 4: allies + the enemy that hides among them ----
      // HONEST counts straight from the live entity sets (not a constant):
      //  bystanders = the neutral wanderers actually on screen (a disguised
      //  Nipster is NOT counted here — it is one of the nipsters below).
      //  nipsters.hidden  = Nipsters still in disguise (indistinguishable from a
      //                     bystander; the player cannot tell them apart).
      //  nipsters.revealed = Nipsters that have dropped the disguise and are now
      //                     live hostiles the player can fight.
      bystanders: bystanderPlainCount(),
      nipsters: {
        hidden: nipsterHiddenCount(),
        revealed: nipsterRevealedCount()
      }
    };
    window.__state = Object.freeze(s);
  }

  /* ------------------------------- main loop ------------------------ */
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.1) dt = 0.1;          // clamp huge gaps (tab switch)
    acc += dt;
    while (acc >= STEP) { update(STEP); acc -= STEP; }
    render();
    publishState();
  }

  /* ------------------------------- boot ---------------------------- */
  resize();
  // build a throwaway player so the very first title render has no nulls
  player = { x: W / 2, y: H / 2, hp: 1, maxHp: 1, radius: C.PLAYER.radius, facing: { x: 1, y: 0 }, invuln: 0 };
  playerStats = { damage: 1, speed: 1, cooldown: 1, area: 1, amount: 1, armour: 0, acquire: 0 };
  weapons = [makeWeapon('baseball_bat', 1)];
  // Prime the punk soundtrack at boot: the scheduler runs (suspended) until the
  // first user gesture unlocks the AudioContext, so the beat kicks in on the
  // title screen — and autoplay starts it the instant ?autoplay=1 is on.
  audio.unlock(); audio.start();
  last = performance.now();
  requestAnimationFrame(frame);

  // Expose a tiny debug hook (harmless; the checker reads __state).
  window.__game = {
    startRun, backToTitle,
    get state() { return window.__state; },
    // tooling-only introspection (not contract state)
    debug: {
      get enemies() { return enemies; },
      get weapons() { return weapons; },
      get pools() { return pools; },
      get projects() { return projects; },
      get zones() { return zones; },
      get enemyProjectiles() { return enemyProjectiles; },
      get bystanders() { return bystanders; },
      get allies() { return allies; },
      get offer() { return offer; },
      get xp() { return xp; },
      get nextXp() { return nextXp; },
      get stage() { return stage; },
      get elapsed() { return elapsed; },
      addXp, fireWeapon, makeWeapon, damageEnemy, spawnEnemy, hurtPlayer,
      update, frame,
      tick(dt) { update(dt); publishState(); },
      setStage(i) { stage = i; stageTime = 0; },
      setPlayer(x, y) { player.x = x; player.y = y; },
      buildOffer,
      get player() { return player; },
      fireBanner, fireMegaphone, firePaint, fireSmoke, pickEnemyType,
      get audio() { return audio; },
      // ---- Round-4 harness helpers (debug-surface only) ----
      newBystander() { return makeBystander(); },
      spawnEnemyAt(key, x, y) { const e = makeEnemy(key, { x, y }); enemies.push(e); return e; },
      acquire(key, lvl) { weapons.push(makeWeapon(key, lvl || 1)); recomputePlayerStats(); },
      cooldownOf(w) { return weaponCooldown(w); }
    }
  };
})();
