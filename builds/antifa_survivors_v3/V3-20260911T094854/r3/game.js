// Antifa Survivors — game engine (round 1: playable core + title + autoplay).
// Generic, data-driven systems driven by window.ASF_DATA (data.js).
// Fixed 60fps timestep, dual input (keyboard + touch joystick), one weapon
// (Baseball bat), one enemy (Skinhead goon), collision/damage/death, HUD,
// a canvas-drawn antifascist title screen, and a scripted autoplay policy.

(function () {
  "use strict";

  const DATA = window.ASF_DATA;
  const WEAPONS = DATA.WEAPONS;
  const PASSIVES = DATA.PASSIVES;
  const ENEMIES = DATA.ENEMIES;
  const PLAYER_DEF = DATA.PLAYER;
  const WAVES = DATA.WAVES;
  const PUNK = DATA.PUNK;
  const XP = DATA.XP;
  const AUTOPLAY = DATA.AUTOPLAY;
  const STAGES = DATA.STAGES;
  const BOSSES = DATA.BOSSES;

  // ----------------------------------------------------------------------
  // Canvas + viewport (logical units = CSS pixels; DPR-scaled backing store)
  // ----------------------------------------------------------------------
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, DPR = 1;

  function resize() {
    DPR = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    W = Math.max(1, window.innerWidth);
    H = Math.max(1, window.innerHeight);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", resize);

  // ----------------------------------------------------------------------
  // Frame clock + state machine
  // ----------------------------------------------------------------------
  const params = new URLSearchParams(window.location.search);
  const autoplayParam = params.get("autoplay") === "1";

  const f = {
    mode: "title",            // "title" | "running" | "ended"
    ended: false,             // false | "victory" | "death"
    time: 0,                  // total real seconds since boot
    elapsed: 0,               // seconds since the current run started
    kills: 0,
    level: 1,
    stage: 1,
    alive: true,
    autoplay: autoplayParam,  // is the autoplay policy driving right now
    autoplayTimer: autoplayParam ? 0.9 : 0,
    paused: false,            // true while the level-up panel is up
    upgrade: null,            // {options:[{id,kind,label}], panels:[], t, timeout}
    muted: false,
    audioOn: false,           // true once the soundtrack is actually sounding
    punk: null,                 // set by startPunk()
    enemies: [],
    projectiles: [],
    pools: [],
    pickups: [],
    particles: [],
    swings: [],
    waveIndex: 0,
    nextWaveTime: 0,
    zones: [],           // persistent zone pools (burn/paint/smoke)
    orbits: [],          // banner orbiting nodes
    allies: [],          // summoned allied figures (bloc)
    auras: [],           // aura fields (megaphone dmg, sound cdr)
    boss: null,          // { id, def, hp, maxHp, x, y, ... } active boss
    nipsters: { hidden: 0, revealed: 0 },
    bosses: { spawned: 0, defeated: 0 },
    nipsterSpawnAcc: 0,
    zapEffects: [],
    shake: 0
  };

  const player = {
    x: 0, y: 0, vx: 0, vy: 0,
    radius: PLAYER_DEF.radius,
    hp: PLAYER_DEF.maxHp, maxHp: PLAYER_DEF.maxHp,
    facing: 0,
    invuln: 0,
    alive: true,
    stats: { damage: 1, speed: 1, armour: 0, amount: 1, cooldown: 1, area: 1 },
    weaponList: [],
    xp: 0, level: 1
  };
  let passiveCounts = {};   // id -> stacks

  // ----------------------------------------------------------------------
  // Small math helpers
  // ----------------------------------------------------------------------
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function normAng(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
  function clampPos(o) {
    o.x = clamp(o.x, o.radius, W - o.radius);
    o.y = clamp(o.y, o.radius, H - o.radius);
  }

  // ----------------------------------------------------------------------
  // Input — keyboard (desktop) + virtual joystick (touch / pointer drag).
  // Chosen at runtime; both coexist in one build.
  // ----------------------------------------------------------------------
  const keys = {};
  const joy = { active: false, id: null, bx: 0, by: 0, cx: 0, cy: 0, dx: 0, dy: 0 };
  const JOY_RADIUS = 60;

  function isTypingTarget(t) {
    return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
  }

  window.addEventListener("keydown", function (e) {
    if (isTypingTarget(e.target)) return;
    const k = e.key;
    // ended screen: restart the run on Space / Enter
    if (f.mode === "ended" && (k === " " || k === "Enter")) {
      startRun(autoplayParam);
      e.preventDefault();
      return;
    }
    if (k === " " || k === "Enter" || k === "ArrowUp" || k === "ArrowDown" ||
        k === "ArrowLeft" || k === "ArrowRight") {
      // prevent page scroll; space/enter also start the run
    }
    if (k === "m" || k === "M") { toggleMute(); return; }
    if (f.mode === "title" && (k === " " || k === "Enter")) {
      startRun(f.autoplay);
      e.preventDefault();
      return;
    }
    // level-up selection via number keys
    if (f.mode === "running" && f.paused && f.upgrade) {
      if (k === "1" || k === "2" || k === "3") {
        selectUpgrade(f.upgrade.options[parseInt(k, 10) - 1]);
        e.preventDefault();
        return;
      }
    }
    keys[k] = true;
    keys[k.toLowerCase()] = true;
    e.preventDefault();
  }, { passive: false });

  window.addEventListener("keyup", function (e) {
    keys[e.key] = false;
    keys[e.key.toLowerCase()] = false;
  });

  function keyVector() {
    let x = 0, y = 0;
    if (keys["a"] || keys["arrowleft"]) x -= 1;
    if (keys["d"] || keys["arrowright"]) x += 1;
    if (keys["w"] || keys["arrowup"]) y -= 1;
    if (keys["s"] || keys["arrowdown"]) y += 1;
    return { x, y };
  }

  function pointerPos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  canvas.addEventListener("pointerdown", function (e) {
    const p = pointerPos(e);
    // ended screen: tap to restart the run
    if (f.mode === "ended") {
      startRun(autoplayParam);
      return;
    }
    // start the run on any pointer while on the title screen
    if (f.mode === "title") {
      startRun(f.autoplay);
      initAudio(); startPunk();
      return;
    }
    if (f.mode === "running") {
      // level-up panel: tap a card to choose
      if (f.paused && f.upgrade) {
        for (let i = 0; i < f.upgrade.panels.length; i++) {
          const pn = f.upgrade.panels[i];
          if (p.x >= pn.x && p.x <= pn.x + pn.w && p.y >= pn.y && p.y <= pn.y + pn.h) {
            selectUpgrade(f.upgrade.options[i]);
            return;
          }
        }
        return;
      }
      // mute button (touch / pointer), bottom-right
      if (muteBtnHit(p)) { toggleMute(); return; }
      // virtual joystick: drag anywhere
      joy.active = true;
      joy.id = e.pointerId;
      joy.bx = p.x; joy.by = p.y; joy.cx = p.x; joy.cy = p.y;
      joy.dx = 0; joy.dy = 0;
      // startRun() (called right after) begins the soundtrack; initAudio here too for safety
      initAudio();
      if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (err) {} }
    }
  });

  canvas.addEventListener("pointermove", function (e) {
    if (!joy.active || e.pointerId !== joy.id) return;
    const p = pointerPos(e);
    joy.cx = p.x; joy.cy = p.y;
    let dx = p.x - joy.bx, dy = p.y - joy.by;
    const d = Math.hypot(dx, dy);
    if (d > JOY_RADIUS) { dx = dx / d * JOY_RADIUS; dy = dy / d * JOY_RADIUS; }
    joy.dx = dx / JOY_RADIUS; joy.dy = dy / JOY_RADIUS;
  });

  function endPointer(e) {
    if (joy.active && (e.pointerId === joy.id || e.type === "pointercancel")) {
      joy.active = false; joy.id = null; joy.dx = 0; joy.dy = 0;
    }
  }
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);

  // Mute button (touch / pointer) — drawn in the HUD, hit-tested here.
  const MUTE_BTN = { x: 0, y: 0, r: 18 };
  function muteBtnHit(p) {
    return Math.hypot(p.x - MUTE_BTN.x, p.y - MUTE_BTN.y) <= MUTE_BTN.r + 10;
  }
  function toggleMute() {
    f.muted = !f.muted;
    if (f.punk && f.punk.playing) {
      setAudioMuted(f.muted);              // duck the mix to silence
      f.punk.playing = !f.muted;          // honest: track is (not) sounding while muted
      if (!f.muted) { if (audioCtx && audioCtx.state === "suspended") audioCtx.resume(); }
    }
    publishState(); // reflect the new mute state in the contract immediately
  }
  // route pointerdown through mute button first (so the button works in running)
  const _origDown = canvas.onpointerdown; // (unused; we keep listeners)

  // ----------------------------------------------------------------------
  // Audio — lazy WebAudio context, created on first user gesture.
  // Round 1 has no soundtrack; the context is created here so round 2 can
  // attach the procedural punk track immediately.
  // ----------------------------------------------------------------------
  let audioCtx = null;
  let masterGain = null;
  f.punk = null;   // lazily created by startPunk(); set true when sounding
  function initAudio() {
    if (audioCtx) { if (audioCtx.state === "suspended") audioCtx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = f.muted ? 0 : 0.9;
      masterGain.connect(audioCtx.destination);
      if (audioCtx.state === "suspended") audioCtx.resume();
    } catch (err) { /* no audio available */ }
  }
  function setAudioMuted(m) { if (masterGain) masterGain.gain.value = m ? 0 : 0.9; }

  // ----------------------------------------------------------------------
  // PUNK ROCK SOUNDTRACK — synthesised with WebAudio (no audio files):
  // square-wave power-chord bass through a WaveShaper distortion, kick
  // (pitch-swept sine), and noise hi-hat/snare, 8th-note grid at PUNK.bpm.
  // Data-driven: the pattern lives in DATA.PUNK.
  // ----------------------------------------------------------------------
  let noiseBuf = null;
  function makeNoise() {
    if (!audioCtx) return null;
    const rate = audioCtx.sampleRate || 44100;
    const len = Math.max(128, Math.floor(rate * 0.1));
    const b = audioCtx.createBuffer(1, len, rate);
    const data = b.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return b;
  }
  function setParam(node, val, t) {
    if (node && node.setValueAtTime) node.setValueAtTime(val, t);
    else if (node) node.value = val;
  }
  function rampParam(node, val, t) {
    if (node && node.exponentialRampToValueAtTime) node.exponentialRampToValueAtTime(val, t);
    else if (node) node.value = val;
  }
  function startPunk() {
    if (!audioCtx) return;
    if (f.punk && f.punk.playing) return;
    try {
      const P = PUNK;
      const shaper = audioCtx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(4 * x); }
      shaper.curve = curve;
      const gain = audioCtx.createGain();
      gain.gain.value = P.gain || 0.5;
      shaper.connect(gain);
      gain.connect(masterGain);
      noiseBuf = makeNoise();
      f.punk = { playing: true, nextTime: audioCtx.currentTime + 0.05, step: 0, shaper: shaper, gain: gain };
      f.audioOn = true;
    } catch (_) { f.punk = { playing: false }; }
  }
  function stopPunk() { if (f.punk) f.punk.playing = false; }
  function schedulePunk() {
    if (!f.punk || !f.punk.playing || !audioCtx) return;
    const P = PUNK, p = f.punk;
    const spb = 60 / P.bpm / 2; // one 8th note
    while (p.nextTime < audioCtx.currentTime + 0.12) {
      try {
        const step = p.step, t = p.nextTime;
        const osc = audioCtx.createOscillator();
        osc.type = P.wave || "square";
        setParam(osc.frequency, P.bass[step] || 82.41, t);
        const og = audioCtx.createGain();
        setParam(og.gain, 0.85, t); rampParam(og.gain, 0.001, t + spb * 0.9);
        osc.connect(og); og.connect(p.shaper);
        osc.start(t); osc.stop(t + spb);
        if (P.kick[step]) {
          const k = audioCtx.createOscillator(); k.type = "sine";
          setParam(k.frequency, 130, t);
          const kg = audioCtx.createGain();
          setParam(kg.gain, 1.0, t); rampParam(kg.gain, 0.001, t + 0.12);
          k.connect(kg); kg.connect(masterGain);
          k.start(t); k.stop(t + 0.14);
        }
        if (P.hat[step] || P.snare[step]) {
          if (noiseBuf) {
            const src = audioCtx.createBufferSource(); src.buffer = noiseBuf;
            const bp = audioCtx.createBiquadFilter();
            bp.type = P.snare[step] ? "bandpass" : "highpass";
            setParam(bp.frequency, P.snare[step] ? 1800 : 6000, t);
            const ng = audioCtx.createGain();
            setParam(ng.gain, P.snare[step] ? 0.5 : 0.16, t);
            rampParam(ng.gain, 0.001, t + (P.snare[step] ? 0.12 : 0.05));
            src.connect(bp); bp.connect(ng); ng.connect(masterGain);
            src.start(t); src.stop(t + 0.06);
          }
        }
      } catch (_) { /* keep the scheduler crash-proof */ }
      p.nextTime += spb;
      p.step = (p.step + 1) % 8;
    }
  }

  // ----------------------------------------------------------------------
  // Weapons — generic factory; only the 'whip' family (bat) is wired in r1.
  // ----------------------------------------------------------------------
  function makeWeapon(id) {
    return { id: id, def: WEAPONS[id], level: 1, cd: 0 };
  }
  function wScale(w, key) { return Math.pow((w.def.scale && w.def.scale[key]) || 1, w.level - 1); }

  function computeStats() {
    const s = { damage: 1, speed: 1, armour: 0, amount: 1, cooldown: 1, area: 1 };
    for (const id in passiveCounts) {
      const p = PASSIVES[id];
      const c = passiveCounts[id];
      if (!p) continue;
      if (p.stat === "damage") s.damage += p.value * c;
      else if (p.stat === "speed") s.speed += p.value * c;
      else if (p.stat === "armour") s.armour += p.value * c;
      else if (p.stat === "amount") s.amount += p.value * c;
      else if (p.stat === "cooldown") s.cooldown -= p.value * c;
      else if (p.stat === "area") s.area += p.value * c;
    }
    s.cooldown = Math.max(0.25, s.cooldown);
    player.stats = s;
  }

  function updateWeapons(dt) {
    for (const w of player.weaponList) {
      w.cd -= dt;
      switch (w.def.family) {
        case "whip": doWhip(w); break;
        case "magic_wand": doMagicWand(w); break;
        case "santa_water": doSantaWater(w); break;
        case "cross": doCross(w); break;
        case "king_bible": doKingBible(w); break;
        case "garlic": doGarlic(w); break;
        case "zone": doZone(w); break;
        case "lightning_ring": doLightningRing(w); break;
        case "aura_buff": doAuraBuff(w); break;
        case "familiar": doFamiliar(w); break;
        case "proc": doProc(w); break;
        default: break;
      }
    }
    // expire swing flashes
    for (let i = f.swings.length - 1; i >= 0; i--) {
      f.swings[i].t -= dt;
      if (f.swings[i].t <= 0) f.swings.splice(i, 1);
    }
  }

  function doWhip(w) {
    if (w.cd > 0) return;
    const cd = w.def.cooldown * wScale(w, "cooldown") * player.stats.cooldown;
    w.cd = Math.max(0.05, cd);
    const dmg = w.def.damage * wScale(w, "damage") * player.stats.damage;
    const rad = w.def.radius * wScale(w, "radius") * player.stats.area;
    const arc = w.def.arcHalf;
    const kb = w.def.knockback;
    const fAng = player.facing;
    let hit = 0;
    let inRange = 0;
    let lastD = 0;
    for (const e of f.enemies) {
      if (!e.alive) continue;
      const dx = e.x - player.x, dy = e.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d > rad + e.radius) continue;
      inRange++; lastD = d;
      const a = Math.atan2(dy, dx);
      if (Math.abs(normAng(a - fAng)) <= arc) {
        e.hp -= dmg;
        e.flash = 0.12;
        const nn = d || 1;
        e.kbx += (dx / nn) * kb;
        e.kby += (dy / nn) * kb;
        hit++;
        if (e.hp <= 0) killEnemy(e);
      }
    }
    if (hit) f.shake = Math.min(6, f.shake + 2);
    f.swings.push({ f: fAng, rad: rad, arc: arc, t: 0.14, dur: 0.14 });
  }

  // ----------------------------------------------------------------------
  // Weapon families (rounds 2-3). Each is data-driven: it reads w.def for
  // damage/cooldown/radius/etc and scales via wScale(). They reuse the shared
  // projectile / zone / orbit / aura / ally systems.
  // ----------------------------------------------------------------------

  // shared: fire N homing-ish projectiles toward nearest enemies
  function nearestEnemies(n, maxR) {
    const list = f.enemies.filter(e => e.alive && !e.disguised).slice();
    list.sort((a, b) =>
      (Math.hypot(a.x - player.x, a.y - player.y)) - (Math.hypot(b.x - player.x, b.y - player.y)));
    return list.slice(0, n);
  }

  // BRICK — auto-target nearest, thrown projectile, pierces 1
  function doMagicWand(w) {
    if (w.cd > 0) return;
    const cd = w.def.cooldown * wScale(w, "cooldown") * player.stats.cooldown;
    w.cd = Math.max(0.05, cd);
    const dmg = w.def.damage * wScale(w, "damage") * player.stats.damage;
    const speed = (w.def.speed || 360) * player.stats.projSpeed;
    const count = Math.round((w.def.count || 1) * wScale(w, "count"));
    const targets = nearestEnemies(count);
    for (let i = 0; i < count; i++) {
      const t = targets[i] || { x: player.x + 60, y: player.y };
      const a = Math.atan2(t.y - player.y, t.x - player.x) + (i ? (i - (count - 1) / 2) * 0.12 : 0);
      f.projectiles.push({
        x: player.x, y: player.y,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        dmg: dmg, radius: 8, life: 2.2, from: "player",
        pierce: w.def.pierce || 1, hitSet: new Set(), color: "#c9a", kind: "brick"
      });
    }
  }

  // SANTA_WATER — molotov (arc -> burning pool) OR paint bomb (slow/accuracy zone).
  // def.poolRadius => molotov (burn DoT); def.zoneRadius => paint (slow+accuracy debuff).
  function doSantaWater(w) {
    if (w.cd > 0) return;
    const cd = w.def.cooldown * wScale(w, "cooldown") * player.stats.cooldown;
    w.cd = Math.max(0.05, cd);
    const dmg = w.def.damage * wScale(w, "damage") * player.stats.damage;
    const speed = (w.def.speed || 300) * player.stats.projSpeed;
    const isPaint = !!w.def.zoneRadius;
    const count = Math.round((w.def.count || 1) * wScale(w, "count"));
    for (let i = 0; i < count; i++) {
      // throw toward a nearby point / nearest enemy with a slight arc
      const t = nearestEnemies(1)[0] || { x: player.x + 50, y: player.y - 20 };
      const a = Math.atan2(t.y - player.y, t.x - player.x) + (i ? 0.25 : 0);
      const dist = Math.min(220, Math.hypot(t.x - player.x, t.y - player.y) * 0.85 + 30);
      f.projectiles.push({
        x: player.x, y: player.y,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        dmg: dmg, radius: 9, life: dist / speed, from: "player",
        pierce: 0, hitSet: new Set(),
        // on impact create a zone (pool or paint)
        onImpact: isPaint ? "paint" : "pool",
        poolRadius: w.def.poolRadius || 66,
        poolDuration: w.def.poolDuration || 3.0,
        poolDps: w.def.poolDps || 12,
        zoneRadius: w.def.zoneRadius || 54,
        zoneDuration: w.def.zoneDuration || 2.5,
        color: isPaint ? "#7c4fd0" : "#f59e0b", kind: isPaint ? "paint" : "molotov"
      });
    }
  }

  // CROSS — thrown out, returns; pierces everything on both legs.
  function doCross(w) {
    if (w.cd > 0) return;
    const cd = w.def.cooldown * wScale(w, "cooldown") * player.stats.cooldown;
    w.cd = Math.max(0.05, cd);
    const dmg = w.def.damage * wScale(w, "damage") * player.stats.damage;
    const speed = (w.def.speed || 420) * player.stats.projSpeed;
    const targets = nearestEnemies(1);
    const a = targets.length ? Math.atan2(targets[0].y - player.y, targets[0].x - player.x) : player.facing;
    f.projectiles.push({
      x: player.x, y: player.y,
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
      dmg: dmg, radius: 10, life: 1.0, from: "player",
      pierce: 99, hitSet: new Set(),
      // out-and-back: reverse direction after life, then expire
      returns: true, returnAt: 0.5,
      color: "#9ecbff", kind: "chain"
    });
  }

  // KING_BIBLE — banner: orbits the player, sweeps + knockback.
  function doKingBible(w) {
    if (w.cd > 0) return;
    const cd = Math.max(0.05, w.def.cooldown * wScale(w, "cooldown")); // 0 => always sweeping
    w.cd = Math.max(0.0, cd === 0 ? 0.05 : cd);
    const count = Math.max(1, Math.round((w.def.orbitCount || 1) * wScale(w, "count")));
    const radius = (w.def.orbitRadius || 54) * wScale(w, "orbitRadius") * player.stats.area;
    const dmg = w.def.damage * wScale(w, "damage") * player.stats.damage;
    const kb = 180;
    // (re)build orbit nodes around the player
    f.orbits.length = 0;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + f.elapsed * 2.4;
      f.orbits.push({
        x: player.x + Math.cos(a) * radius, y: player.y + Math.sin(a) * radius,
        radius: 22, dmg: dmg, kb: kb, sweepCd: 0, phase: a, orbitR: radius
      });
    }
  }

  // GARLIC — megaphone: constant damaging aura; repels + staggers.
  function doGarlic(w) {
    if (w.cd > 0) return;
    const cd = w.def.cooldown * wScale(w, "cooldown") * player.stats.cooldown;
    w.cd = Math.max(0.05, cd);
    const dmg = w.def.damage * wScale(w, "damage") * player.stats.damage;
    const radius = (w.def.auraRadius || 96) * wScale(w, "auraRadius") * player.stats.area;
    const kb = 200;
    for (const e of f.enemies) {
      if (!e.alive || e.disguised) continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d > radius + e.radius) continue;
      e.hp -= dmg;
      const ang = Math.atan2(e.y - player.y, e.x - player.x);
      e.kbx += Math.cos(ang) * kb * 0.4;
      e.kby += Math.sin(ang) * kb * 0.4;
      e.stagger = Math.min(0.6, (e.stagger || 0) + 0.2); // stagger = brief slow
      if (e.hp <= 0) killEnemy(e);
    }
  }

  // ZONE — smoke grenade: defensive zone; enemies inside lose targeting.
  function doZone(w) {
    if (w.cd > 0) return;
    const cd = w.def.cooldown * wScale(w, "cooldown") * player.stats.cooldown;
    w.cd = Math.max(0.05, cd);
    const radius = (w.def.radius || 78) * wScale(w, "radius") * player.stats.area;
    const dur = w.def.duration || 4.0;
    // drop a smoke zone at the player (defensive); it disables enemy targeting
    f.zones.push({
      x: player.x, y: player.y, radius: radius,
      dur: dur, type: "smoke", dmg: 0, slow: 0, disorient: true
    });
  }

  // LIGHTNING_RING — flare: strikes random enemies anywhere on screen.
  function doLightningRing(w) {
    if (w.cd > 0) return;
    const cd = w.def.cooldown * wScale(w, "cooldown") * player.stats.cooldown;
    w.cd = Math.max(0.05, cd);
    const dmg = w.def.damage * wScale(w, "damage") * player.stats.damage;
    const count = Math.round((w.def.count || 1) * wScale(w, "count"));
    const pool = f.enemies.filter(e => e.alive && !e.disguised);
    for (let i = 0; i < count && pool.length; i++) {
      const e = pool[randInt(0, pool.length - 1)];
      if (!e) continue;
      e.hp -= dmg;
      e.flash = 0.12;
      f.zapEffects = f.zapEffects || [];
      f.zapEffects.push({ x: e.x, y: e.y, t: 0.12, dur: 0.12 });
      if (e.hp <= 0) killEnemy(e);
    }
  }

  // AURA_BUFF — sound system: radius aura granting cooldown reduction.
  function doAuraBuff(w) {
    // aura is passive: grant cdr to player (allies too, but no allies yet in scope)
    const radius = (w.def.radius || 120) * wScale(w, "radius") * player.stats.area;
    const cdr = w.def.cdr || 0.12;
    // store the aura for the per-frame aura update (affects player.stats.cooldown multiplicatively)
    f.auras.push({ x: player.x, y: player.y, radius: radius, cdr: cdr, type: "cdr" });
    // apply once per level change rather than per frame: fold into player.stats
    // (idempotent: reset base then add each aura)
    recomputeAuraCdR();
  }

  // FAMILIAR — bloc: summons allied figures that fight on their own.
  function doFamiliar(w) {
    if (w.cd > 0) return;
    const cd = w.def.cooldown * wScale(w, "cooldown") * player.stats.cooldown;
    w.cd = Math.max(0.05, cd);
    const count = Math.round((w.def.count || 1) * wScale(w, "count"));
    const dmg = (w.def.allyDamage || 12) * wScale(w, "damage") * player.stats.damage;
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      f.allies.push({
        x: player.x + Math.cos(a) * 30, y: player.y + Math.sin(a) * 30,
        r: 12, dmg: dmg, life: w.def.allyLifetime || 12, atkCd: 0
      });
    }
  }

  // PROC — flyer drop: low chance to convert a weak enemy into an ally.
  function doProc(w) {
    if (w.cd > 0) return;
    const cd = w.def.cooldown * wScale(w, "cooldown") * player.stats.cooldown;
    w.cd = Math.max(0.05, cd);
    const chance = (w.def.chance || 0.05) * wScale(w, "chance");
    const pool = f.enemies.filter(e => e.alive && !e.disguised && e.hp < (e.maxHp || 999) * 0.6);
    if (pool.length && Math.random() < chance) {
      const e = pool[randInt(0, pool.length - 1)];
      convertToAlly(e);
    }
  }

  // convert a weak enemy into a short-lived ally that fights for the player
  function convertToAlly(e) {
    if (!e || !e.alive) return;
    e.alive = false;
    f.nipsters.revealed++; // converting an enemy counts as revealing/turning it
    f.allies.push({
      x: e.x, y: e.y, r: e.radius || 12,
      dmg: 14 * player.stats.damage, life: 8, atkCd: 0
    });
    f.enemies.splice(f.enemies.indexOf(e), 1);
  }

  // recompute the player's effective cooldown from CDR auras (sound system)
  function recomputeAuraCdR() {
    let base = 1;
    let bonus = 0;
    for (const a of f.auras) if (a.type === "cdr") bonus += a.cdr;
    player.stats.cooldown = base * Math.max(0.4, 1 - bonus);
  }

  // ----------------------------------------------------------------------
  // Enemies — generic spawn from data; round 1 wires the 'chase' mechanic
  // (Skinhead goon). Rounds 2-3 add march/swarm/buff/ranged/blockade/disguised.
  // ----------------------------------------------------------------------
  function spawnEnemy(type, x, y) {
    const def = ENEMIES[type];
    if (!def) return;
    const hpMul = WAVES.hpMul(f.waveIndex);
    const e = {
      id: type, def: def,
      x: x, y: y,
      vx: 0, vy: 0, kbx: 0, kby: 0,
      hp: def.hp * hpMul, maxHp: def.hp * hpMul,
      radius: def.radius,
      contactCd: 0,
      flash: 0,
      alive: true,
      facing: 0,
      charging: 0, chargeCd: rand(1, 3),
      // mechanic-specific state (populated per def.mechanic)
      marchAngle: 0, marchDir: 1, marchT: 0,
      projCd: rand(0.4, 1.2),
      buffCd: 0, blockadeCd: 0,
      disguised: def.mechanic === "disguised",
      disguiseTimer: def.revealAfter || 6,
      converted: false
    };
    if (e.disguised) f.nipsters.hidden++;
    clampPos(e);
    f.enemies.push(e);
  }

  function spawnWave() {
    f.waveIndex++;
    // district advances every WAVES.wavesPerStage waves
    f.stage = clamp(1 + Math.floor((f.waveIndex - 1) / WAVES.wavesPerStage), 1, STAGES.length);
    // density: grows with wave index, capped per wave and by the arena
    let want = WAVES.baseCount + (f.waveIndex - 1) * WAVES.growth;
    let count = Math.min(WAVES.maxPerWave, Math.floor(want));
    const budget = WAVES.maxAlive - f.enemies.length;
    count = Math.max(0, Math.min(count, budget));
    // spawn around the edges of the arena, not on top of the player.
    // Roster is data-driven: each enemy has an unlockWave + weight; we
    // draw a weighted random enemy from those unlocked at this wave index.
    for (let i = 0; i < count; i++) {
      const side = randInt(0, 3);
      let x, y;
      if (side === 0) { x = rand(0, W); y = -20; }
      else if (side === 1) { x = W + 20; y = rand(0, H); }
      else if (side === 2) { x = rand(0, W); y = H + 20; }
      else { x = -20; y = rand(0, H); }
      x = clamp(x, 10, W - 10);
      y = clamp(y, 10, H - 10);
      if (Math.hypot(x - player.x, y - player.y) < 70) { x = clamp(x + (Math.random() < 0.5 ? -90 : 90), 10, W - 10); }
      spawnEnemy(pickWaveEnemy(f.waveIndex), x, y);
    }
  }

  // Per-enemy unlock wave (data-driven difficulty dial). skinhead from
  // wave 1 keeps the very early game identical to round 1 (no regression).
  const UNLOCK = { skinhead: 1, torchbearer: 3, troll: 3, suit: 4, propagandist: 5, kettle: 7, nipster: 6 };
  function pickWaveEnemy(wi) {
    const pool = [];
    for (const id in ENEMIES) {
      if (ENEMIES[id].mechanic === "disguised") continue; // nipsters spawn separately
      const uw = UNLOCK[id] || 999;
      if (wi < uw) continue;
      for (let k = 0; k < (ENEMIES[id].weight || 1); k++) pool.push(id);
    }
    if (!pool.length) return "skinhead";
    return pool[randInt(0, pool.length - 1)];
  }

  function spawnWaves(dt) {
    f.nextWaveTime -= dt;
    if (f.nextWaveTime <= 0) {
      if (f.waveIndex < WAVES.TOTAL_WAVES) {
        spawnWave();
      }
      // One podium boss per run, mid-run (wave 12). Data-driven from BOSSES.
      if (f.waveIndex === 12 && !f.boss) { spawnBoss(); f.bosses.spawned++; }
      // stage advance (visual / difficulty tiers)
      if (f.waveIndex >= 12 && f.stage < 2) f.stage = 2;
      if (f.waveIndex >= 24 && f.stage < 3) f.stage = 3;
      const interval = Math.max(WAVES.intervalMin, WAVES.baseInterval * Math.pow(WAVES.intervalDecay, f.waveIndex - 1));
      f.nextWaveTime = interval;
    }
  }

  function spawnBoss() {
    const ids = Object.keys(BOSSES);
    const id = ids[randInt(0, ids.length - 1)];
    const def = BOSSES[id];
    const hpMul = WAVES.hpMul(f.waveIndex);
    f.boss = {
      id: id, def: def,
      x: W / 2, y: -30,
      vx: 0, vy: 0, kbx: 0, kby: 0,
      hp: def.hp * hpMul, maxHp: def.hp * hpMul,
      radius: def.radius, contactCd: 0, flash: 0, alive: true, facing: 0,
      spawnCd: def.spawnEvery || 3, coordCd: def.coordEvery || 3,
      isBoss: true
    };
    f.enemies.push(f.boss);   // the amplifier joins the crowd so every weapon path can hit it
  }

  function updateEnemies(dt) {
    for (let i = f.enemies.length - 1; i >= 0; i--) {
      const e = f.enemies[i];
      if (!e.alive) { f.enemies.splice(i, 1); continue; }
      if (e.isBoss) continue;   // the boss's movement/lifecycle is owned by updateBoss()
      // knockback integration + decay
      e.x += e.kbx * dt; e.y += e.kby * dt;
      e.kbx *= 0.85; e.kby *= 0.85;
      if (Math.abs(e.kbx) < 0.02) e.kbx = 0;
      if (Math.abs(e.kby) < 0.02) e.kby = 0;

      let dx = player.x - e.x, dy = player.y - e.y;
      let d = Math.hypot(dx, dy) || 1;
      let sp = e.def.speed;

      // generic 'chase' mechanic (Skinhead): fast brawler that charges toward the player
      if (e.def.mechanic === "chase") {
        e.chargeCd -= dt;
        if (d < 190 && e.chargeCd <= 0 && e.charging <= 0) {
          e.charging = 0.6; e.chargeCd = rand(2.5, 4.5);
        }
        if (e.charging > 0) { e.charging -= dt; sp *= 1.7; }
        e.vx = (dx / d) * sp; e.vy = (dy / d) * sp;
      }
      else if (e.def.mechanic === "march") {
        // Torchbearer: slow, advances along a marching bearing; chases when close.
        e.marchT -= dt;
        if (e.marchT <= 0) { e.marchT = rand(2.0, 4.0); e.marchAngle = rand(0, Math.PI * 2); }
        if (d < 120) { e.vx = (dx / d) * sp; e.vy = (dy / d) * sp; }
        else { e.vx = Math.cos(e.marchAngle) * sp * 0.6; e.vy = Math.sin(e.marchAngle) * sp * 0.6; }
      }
      else if (e.def.mechanic === "swarm") {
        // Troll: tiny + fast with a wobble; no charge, just floods in.
        sp *= 1.35;
        e.vx = (dx / d) * sp + Math.cos(f.elapsed * 8 + e.x) * 26;
        e.vy = (dy / d) * sp + Math.sin(f.elapsed * 7 + e.y) * 26;
      }
      else if (e.def.mechanic === "buff") {
        // Suit: tanky, no attack of its own; periodically buffs nearby enemies.
        sp *= 0.55;
        e.buffCd -= dt;
        if (e.buffCd <= 0) {
          e.buffCd = 2.0;
          for (const n of f.enemies) {
            if (n === e || !n.alive) continue;
            if (Math.hypot(n.x - e.x, n.y - e.y) < 120) {
              n.dmgBuff = 1.25; n.spdBuff = 1.15; n.buffTimer = 1.2;
            }
          }
        }
        e.vx = (dx / d) * sp; e.vy = (dy / d) * sp;
      }
      else if (e.def.mechanic === "ranged" || e.def.mechanic === "propagandist") {
        // Propagandist: keeps its distance and fires debuffing projectiles.
        const want = 240;
        let mvx = (dx / d) * sp, mvy = (dy / d) * sp;
        if (d < want - 30) { mvx *= -1; mvy *= -1; }       // back off if too close
        else if (d > want + 30) { mvx *= 1.2; mvy *= 1.2; }  // close in if too far
        e.vx = mvx; e.vy = mvy;
        e.projCd -= dt;
        if (e.projCd <= 0 && d < 380) {
          e.projCd = (e.def.projCd || 1.5);
          const a = Math.atan2(player.y - e.y, player.x - e.x);
          f.projectiles.push({
            x: e.x, y: e.y,
            vx: Math.cos(a) * 220, vy: Math.sin(a) * 220,
            dmg: e.def.damage, radius: 8, life: 2.5, from: "enemy",
            debuff: "propaganda", color: "#c084fc", kind: "propaganda"
          });
        }
      }
      else if (e.def.mechanic === "blockade") {
        // Kettle: slow, no attack, forms a wall that shoves the player around.
        sp *= 0.4;
        e.vx = (dx / d) * sp; e.vy = (dy / d) * sp;
        const nd0 = Math.hypot(player.x - e.x, player.y - e.y);
        if (player.alive && nd0 < e.radius + player.radius + 6) {
          const a = Math.atan2(player.y - e.y, player.x - e.x);
          player.kbx += Math.cos(a) * 140; player.kby += Math.sin(a) * 140;
        }
      }
      else if (e.def.mechanic === "disguised") {
        // Nipster: strolls around disguised as a bystander until revealed.
        if (e.disguiseTimer > 0) { e.disguiseTimer -= dt; if (e.disguiseTimer <= 0) revealNipster(e); }
        const nd1 = Math.hypot(player.x - e.x, player.y - e.y);
        if (nd1 < 90) revealNipster(e);   // player got too close -> reveal
        if (e.disguised) {
          e.marchT -= dt;
          if (e.marchT <= 0) { e.marchT = rand(1.5, 3.0); e.marchAngle = rand(0, Math.PI * 2); }
          e.vx = Math.cos(e.marchAngle) * sp * 0.5; e.vy = Math.sin(e.marchAngle) * sp * 0.5;
        } else {
          e.vx = (dx / d) * sp; e.vy = (dy / d) * sp;  // revealed -> fights
        }
      }
      else {
        e.vx = (dx / d) * sp; e.vy = (dy / d) * sp;
      }

      // stagger (from megaphone): brief slow
      if (e.stagger > 0) { e.stagger -= dt; e.vx *= 0.35; e.vy *= 0.35; }
      // buff from a nearby Suit
      if (e.buffTimer > 0) {
        e.buffTimer -= dt;
        e.vx *= (e.spdBuff || 1); e.vy *= (e.spdBuff || 1);
      }
      // smoke zone: enemy inside loses targeting (stands / wanders, no damage)
      e.disorient = false;
      for (const z of f.zones) {
        if (z.type === "smoke" && Math.hypot(e.x - z.x, e.y - z.y) < z.radius) { e.disorient = true; break; }
      }
      if (e.disorient) { e.vx *= 0.2; e.vy *= 0.2; }

      e.x += e.vx * dt; e.y += e.vy * dt;
      clampPos(e);
      e.facing = Math.atan2(dy, dx);

      // contact damage
      e.contactCd -= dt;
      const nd = Math.hypot(player.x - e.x, player.y - e.y);
      if (e.def.damage > 0 && player.alive && !e.disorient && !e.disguised &&
          nd < e.radius + player.radius + 2 && e.contactCd <= 0) {
        e.contactCd = e.def.contactCd || 0.6;
        damagePlayer((e.def.damage) * (e.dmgBuff || 1));
      }

      if (e.flash > 0) e.flash -= dt;
    }
  }

  // reveal a disguised nipster (becomes a real enemy; no longer a bystander)
  function revealNipster(e) {
    if (!e || e.revealed) return;
    e.revealed = true; e.disguised = false;
    f.nipsters.hidden = Math.max(0, f.nipsters.hidden - 1);
    f.nipsters.revealed++;
    spawnParticles(e.x, e.y, "#fbbf24", 10);
    // once revealed it fights like a fast swarm enemy
    e.def = Object.assign({}, e.def, { mechanic: "swarm", speed: (e.def.speed||60)*1.3 });
  }

  // periodically spawn a disguised nipster among the crowd (harmless until revealed)
  function maybeSpawnNipster() {
    if (f.mode !== "running") return;
    f.nipsterTimer = (f.nipsterTimer == null) ? 10 : f.nipsterTimer - 0;
    // every ~12s, if fewer than 3 hidden, drop one in
    if (!f.nipsterSpawnAcc) f.nipsterSpawnAcc = 0;
    f.nipsterSpawnAcc += 1 / 60;
    if (f.nipsters.hidden < 3 && f.nipsterSpawnAcc >= 12) {
      f.nipsterSpawnAcc = 0;
      const a = rand(0, Math.PI * 2), rr = rand(120, 360);
      const x = clamp(player.x + Math.cos(a) * rr, 20, W - 20);
      const y = clamp(player.y + Math.sin(a) * rr, 20, H - 20);
      spawnEnemy("nipster", x, y);
    }
  }

  function killEnemy(e) {
    if (!e.alive) return;   // idempotent: one enemy can be hit by several weapons in a frame
    e.alive = false;
    if (e.isBoss) {
      // the amplifier falls: this is the demonstrable stage-boss defeat mechanic
      f.bosses.defeated++;
      f.boss = null;
    }
    f.kills++;
    if (e.disguised) { f.nipsters.hidden = Math.max(0, f.nipsters.hidden - 1); }
    gainXp(e.def.xp);
    spawnParticles(e.x, e.y, e.def.colour, 8);
    // drop 1-3 XP orbs around the corpse (a fallen boss drops a generous shower)
    const n = e.isBoss ? 6 : randInt(1, 2);
    const orbVal = e.isBoss ? e.def.xp / 6 : e.def.xp;
    for (let i = 0; i < n; i++) {
      f.pickups.push({
        kind: "xp",
        x: e.x + rand(-14, 14), y: e.y + rand(-14, 14),
        r: 5, value: orbVal, vx: rand(-40, 40), vy: rand(-40, 40), life: 12
      });
    }
  }

  // ----------------------------------------------------------------------
  // Player
  // ----------------------------------------------------------------------
  function beginAudio() { initAudio(); startPunk(); }   // startPunk() self-guards; returns if already playing
  function startRun(autoplay) {
    // soundtrack keeps running from the title screen (Round 2); startPunk self-guards.
    beginAudio();
    f.mode = "running";
    f.ended = false;
    f.elapsed = 0;
    f.kills = 0;
    f.stage = 1;
    f.alive = true;
    f.autoplay = autoplay;
    f.paused = false;
    f.upgrade = null;
    f.enemies = [];
    f.projectiles = [];
    f.pools = [];
    f.zones = [];
    f.orbits = [];
    f.allies = [];
    f.auras = [];
    f.boss = null;
    f.nipsters = { hidden: 0, revealed: 0 };
    f.bosses = { spawned: 0, defeated: 0 };
    f.nipsterSpawnAcc = 0;
    f.zapEffects = [];
    f.pickups = [];
    f.particles = [];
    f.swings = [];
    f.waveIndex = 0;
    f.nextWaveTime = 3.0;   // first wave after 3s
    passiveCounts = {};

    player.x = W / 2;
    player.y = H * 0.6;
    player.vx = 0; player.vy = 0;
    player.hp = PLAYER_DEF.maxHp;
    player.maxHp = PLAYER_DEF.maxHp;
    player.facing = -Math.PI / 2;
    player.invuln = 0;
    player.alive = true;
    player.xp = 0;
    player.level = 1;
    player.kbx = 0; player.kby = 0;
    player.propaganda = 0;
    f.nipsterSpawnAcc = 0;
    f.zapEffects = [];
    f.bosses = { spawned: 0, defeated: 0 };
    player.weaponList = [makeWeapon("bat")]; // starting weapon
    computeStats();
  }

  function damagePlayer(dmg) {
    if (!player.alive || player.invuln > 0) return;
    let d = dmg;
    if (player.propaganda > 0) d *= 1.25;  // propaganda debuff: take more damage
    if (player.stats.armour > 0) d = Math.max(1, d - player.stats.armour);
    player.hp -= d;
    player.invuln = 0.6;
    f.shake = Math.min(10, f.shake + 3);
    spawnParticles(player.x, player.y, "#e03a3a", 6);
    if (player.hp <= 0) {
      player.hp = 0;
      player.alive = false;
      endRun("death");
    }
  }

  function updatePlayer(dt) {
    if (!player.alive) return;
    if (player.invuln > 0) player.invuln -= dt;

    let mx, my;
    if (f.autoplay) {
      const v = autoplayMove();
      mx = v.x; my = v.y;
    } else {
      // manual: joystick first (touch), else keyboard
      if (joy.active && (joy.dx !== 0 || joy.dy !== 0)) {
        mx = joy.dx; my = joy.dy;
      } else {
        const kv = keyVector();
        mx = kv.x; my = kv.y;
      }
    }
    const l = Math.hypot(mx, my);
    if (l > 1) { mx /= l; my /= l; }
    const sp = PLAYER_DEF.baseSpeed * player.stats.speed;
    player.vx = mx * sp; player.vy = my * sp;
    // knockback (from kettle blockade / banner sweeps / repel)
    if (player.kbx || player.kby) {
      player.x += player.kbx * dt; player.y += player.kby * dt;
      player.kbx *= 0.8; player.kby *= 0.8;
      if (Math.abs(player.kbx) < 0.02) player.kbx = 0;
      if (Math.abs(player.kby) < 0.02) player.kby = 0;
    }
    player.x += player.vx * dt; player.y += player.vy * dt;
    clampPos(player);
    // Autoplay sets player.facing deliberately (toward the nearest threat so the
    // starting weapon can land hits while kiting) — don't clobber it here.
    if (!f.autoplay && l > 0.05) player.facing = Math.atan2(my, mx);
  }

  // ----------------------------------------------------------------------
  // Autoplay policy — scripted, not learned.
  // Kite away from the nearest (weighted) cluster, face the target, and avoid
  // the screen edges so it can run unattended for a long time.
  // ----------------------------------------------------------------------
  function autoplayMove() {
    let best = null, bestD = Infinity;
    for (const e of f.enemies) {
      if (!e.alive) continue;
      const d = dist(player, e);
      // ranged enemies are more dangerous -> treat them as "closer"
      const w = (e.def.mechanic === "ranged" || e.def.mechanic === "propagandist") ? 0.55 : 1.0;
      const ed = d * w;
      if (ed < bestD) { bestD = ed; best = e; }
    }
    let mx = 0, my = 0;
    if (best) {
      const d = dist(player, best) || 1;
      mx = (player.x - best.x) / d;
      my = (player.y - best.y) / d;
      player.facing = Math.atan2(best.y - player.y, best.x - player.x);
    } else {
      const dx = W / 2 - player.x, dy = H * 0.5 - player.y;
      const d = Math.hypot(dx, dy) || 1;
      mx = dx / d; my = dy / d;
    }
    // edge avoidance so kiting never leaves the arena
    const m = player.radius + 10;
    if (player.x < m) mx += 1.2;
    if (player.x > W - m) mx -= 1.2;
    if (player.y < m) my += 1.2;
    if (player.y > H - m) my -= 1.2;
    const ll = Math.hypot(mx, my) || 1;
    return { x: mx / ll, y: my / ll };
  }

  // ----------------------------------------------------------------------
  // XP / levels / upgrade selection
  // ----------------------------------------------------------------------
  function xpNeed(lv) { return XP.xpForLevel(lv); }

  function gainXp(n) {
    player.xp += n;
    while (player.xp >= xpNeed(player.level)) {
      player.xp -= xpNeed(player.level);
      player.level++;
      f.level = player.level;
      onLevelUp();
    }
  }

  function buildUpgradeOptions() {
    const options = [];
    // weapons: starting one first, then a random other
    const owned = player.weaponList.map(w => w.id);
    const candidates = ["bat", "brick", "molotov", "chain", "banner", "megaphone", "paintbomb", "smoke", "flare", "sound", "bloc", "flyer"];
    const picks = new Set();
    let tries = 0;
    while (picks.size < 2 && tries++ < 40) {
      const c = candidates[randInt(0, candidates.length - 1)];
      if (!owned.includes(c)) picks.add(c);
    }
    options.push({ id: "bat", kind: "weapon", label: WEAPONS.bat.name });
    for (const id of picks) options.push({ id: id, kind: "weapon", label: WEAPONS[id].name });
    // one passive
    const pids = Object.keys(PASSIVES);
    const pid = pids[randInt(0, pids.length - 1)];
    options.push({ id: pid, kind: "passive", label: PASSIVES[pid].name });
    return options;
  }

  function onLevelUp() {
    spawnParticles(player.x, player.y, "#6cf06c", 14);
    if (f.autoplay) {
      const options = buildUpgradeOptions();
      applyUpgrade(pickUpgrade(options));
      return;
    }
    const options = buildUpgradeOptions();
    f.paused = true;
    f.upgrade = { options: options, panels: [], t: 0, timeout: 2.5 };
  }

  function pickUpgrade(options) {
    // weight table; prefer items the player doesn't have yet
    const owned = new Set(player.weaponList.map(w => w.id));
    let total = 0;
    const weights = options.map(o => {
      let wgt = AUTOPLAY.weights[o.id] || 1;
      if (o.kind === "weapon" && owned.has(o.id)) wgt *= 0.4; // duplicates less useful
      if (o.kind === "passive" && passiveCounts[o.id]) wgt *= 0.5;
      total += wgt;
      return wgt;
    });
    let r = Math.random() * total;
    for (let i = 0; i < options.length; i++) {
      r -= weights[i];
      if (r <= 0) return options[i];
    }
    return options[0];
  }

  function selectUpgrade(option) {
    if (!option || !f.upgrade) return;
    applyUpgrade(option);
  }

  function applyUpgrade(option) {
    if (!option) return;
    if (option.kind === "weapon") {
      const existing = player.weaponList.find(w => w.id === option.id);
      if (existing) existing.level = Math.min(8, existing.level + 1);
      else player.weaponList.push(makeWeapon(option.id));
    } else if (option.kind === "passive") {
      passiveCounts[option.id] = (passiveCounts[option.id] || 0) + 1;
    }
    computeStats();
    f.paused = false;
    f.upgrade = null;
  }

  // ----------------------------------------------------------------------
  // Pickups / particles
  // ----------------------------------------------------------------------
  function spawnParticles(x, y, colour, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(20, 120);
      f.particles.push({
        x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: rand(0.3, 0.7), t: 0, colour: colour, r: rand(1.5, 3.5)
      });
    }
  }

  function updateParticles(dt) {
    for (let i = f.particles.length - 1; i >= 0; i--) {
      const p = f.particles[i];
      p.t += dt;
      if (p.t >= p.life) { f.particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.92; p.vy *= 0.92;
    }
  }

  function updatePickups(dt) {
    for (let i = f.pickups.length - 1; i >= 0; i--) {
      const p = f.pickups[i];
      p.life -= dt;
      if (p.life <= 0) { f.pickups.splice(i, 1); continue; }
      // magnet toward the player when close
      const dx = player.x - p.x, dy = player.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 90) {
        const s = 260;
        p.x += (dx / d) * s * dt;
        p.y += (dy / d) * s * dt;
      } else {
        p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt;
      }
      if (d < player.radius + p.r) {
        gainXp(p.value);
        f.pickups.splice(i, 1);
      }
    }
  }

  // ----------------------------------------------------------------------
  // Ending — a run must be completable: clear the final district's last wave.
  // ----------------------------------------------------------------------
  function endRun(result) {
    if (f.mode === "ended") return;
    f.mode = "ended";
    f.ended = result;
    f.alive = result !== "death";
    f.paused = false;
    f.upgrade = null;
    f.autoplay = false; // stop driving once the run is over
  }

  // ----------------------------------------------------------------------
  // Projectile / zone / orbit / ally / boss update (rounds 2-3).
  // ----------------------------------------------------------------------
  function updateProjectiles(dt) {
    for (let i = f.projectiles.length - 1; i >= 0; i--) {
      const p = f.projectiles[i];
      // out-and-back (chain): reverse after returnAt
      if (p.returns) {
        p.ctr = (p.ctr == null) ? 0 : p.ctr + dt;
        if (p.ctr >= p.returnAt && !p.back) { p.back = true; p.vx *= -1; p.vy *= -1; }
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.life -= dt;
      if (p.x < 0 || p.x > W || p.y < 0 || p.y > H) { p.life = Math.min(p.life, 0.02); }

      // hit enemies (player projectiles) or player (enemy projectiles)
      if (p.from === "player") {
        for (const e of f.enemies) {
          if (!e.alive || e.disguised) continue;
          if ((p.hitSet && p.hitSet.has(e))) continue;
          if (Math.hypot(e.x - p.x, e.y - p.y) < e.radius + p.radius) {
            e.hp -= p.dmg; e.flash = 0.1;
            if (p.kb) { const a = Math.atan2(e.y - p.y, e.x - p.x); e.kbx += Math.cos(a) * p.kb; e.kby += Math.sin(a) * p.kb; }
            if (p.debuff === "propaganda") { e.propAgg = 1.6; }
            if (p.hitSet) p.hitSet.add(e);
            if (p.pierce == null || p.hitSet.size >= p.pierce) { p.life = 0; break; }
            if (e.hp <= 0) killEnemy(e);
          }
        }
      } else {
        if (player.alive && Math.hypot(player.x - p.x, player.y - p.y) < player.radius + p.radius) {
          damagePlayer(p.dmg || 6);
          if (p.debuff === "propaganda") player.propaganda = 3.0;
          p.life = 0;
        }
      }

      // impact -> spawn zone (molotov pool / paint zone)
      if (p.life <= 0 && p.onImpact && !p.impactDone) {
        p.impactDone = true;
        if (p.onImpact === "pool") {
          f.pools.push({ x: p.x, y: p.y, radius: p.poolRadius, dur: p.poolDuration, max: p.poolDuration,
                         type: "burn", dps: p.poolDps, col: "#f59e0b" });
        } else if (p.onImpact === "paint") {
          f.zones.push({ x: p.x, y: p.y, radius: p.zoneRadius, dur: p.zoneDuration,
                         type: "paint", slow: 0.5, accuracyDebuff: true });
        }
      }
      if (p.life <= 0) f.projectiles.splice(i, 1);
    }
  }

  function updatePools(dt) {
    for (let i = f.pools.length - 1; i >= 0; i--) {
      const z = f.pools[i];
      z.dur -= dt;
      // burning pool: continuous damage inside
      for (const e of f.enemies) {
        if (!e.alive || e.disguised) continue;
        if (Math.hypot(e.x - z.x, e.y - z.y) < z.radius) {
          e.hp -= (z.dps || 10) * dt; e.flash = 0.06;
          if (e.hp <= 0) killEnemy(e);
        }
      }
      if (z.dur <= 0) f.pools.splice(i, 1);
    }
    // general zones (smoke/paint)
    for (let i = f.zones.length - 1; i >= 0; i--) {
      const z = f.zones[i];
      z.dur -= dt;
      if (z.type === "paint") {
        for (const e of f.enemies) {
          if (!e.alive || e.disguised) continue;
          if (Math.hypot(e.x - z.x, e.y - z.y) < z.radius) {
            e.slow = Math.min(0.7, (e.slow || 0) + (z.slow || 0.5) * dt * 4);
            e.slowT = 0.4; // short-lived slow refresh
          }
        }
      }
      if (z.dur <= 0) f.zones.splice(i, 1);
    }
    // apply short-lived slow to enemies (decays each frame)
    for (const e of f.enemies) {
      if (e.slowT > 0) { e.slowT -= dt; e.vx *= (1 - (e.slow||0)); e.vy *= (1 - (e.slow||0)); }
      else if (e.slow) e.slow = 0;
    }
  }

  function updateOrbits(dt) {
    // banner orbit nodes sweep + knock back enemies they touch
    for (const o of f.orbits) {
      o.x = player.x + Math.cos(o.phase) * o.orbitR;
      o.y = player.y + Math.sin(o.phase) * o.orbitR;
      o.phase += 2.6 * dt;
      o.sweepCd -= dt;
      for (const e of f.enemies) {
        if (!e.alive || e.disguised) continue;
        if (Math.hypot(e.x - o.x, e.y - o.y) < o.radius + e.radius) {
          if (o.sweepCd <= 0) {
            o.sweepCd = 0.35;
            e.hp -= o.dmg; e.flash = 0.08;
            const a = Math.atan2(e.y - o.y, e.x - o.x);
            e.kbx += Math.cos(a) * o.kb; e.kby += Math.sin(a) * o.kb;
            if (e.hp <= 0) killEnemy(e);
          }
        }
      }
    }
  }

  function updateAllies(dt) {
    for (let i = f.allies.length - 1; i >= 0; i--) {
      const a = f.allies[i];
      a.life -= dt; a.atkCd -= dt;
      // nearest target
      let best = null, bd = 140;
      for (const e of f.enemies) {
        if (!e.alive || e.disguised) continue;
        const d = Math.hypot(e.x - a.x, e.y - a.y);
        if (d < bd) { bd = d; best = e; }
      }
      if (best) {
        const ang = Math.atan2(best.y - a.y, best.x - a.x);
        a.x += Math.cos(ang) * 95 * dt; a.y += Math.sin(ang) * 95 * dt;
        a.facing = ang;
        if (bd < a.r + best.radius && a.atkCd <= 0) {
          a.atkCd = 0.5;
          best.hp -= a.dmg; best.flash = 0.08;
          if (best.hp <= 0) killEnemy(best);
        }
      } else {
        // drift back toward the player
        const ang = Math.atan2(player.y - a.y, player.x - a.x);
        a.x += Math.cos(ang) * 55 * dt; a.y += Math.sin(ang) * 55 * dt;
      }
      clampPos(a);
      if (a.life <= 0) f.allies.splice(i, 1);
    }
  }

  function updateAuras(dt) {
    // keep aura positions glued to the player and refresh CDR each level change
    for (const a of f.auras) { a.x = player.x; a.y = player.y; }
    if (f.propagandaTimer != null) {
      if (player.propaganda > 0) player.propaganda -= dt;
    }
  }

  function updateBoss(dt) {
    if (!f.boss) return;
    const b = f.boss;
    const dx = player.x - b.x, dy = player.y - b.y;
    const d = Math.hypot(dx, dy) || 1;
    const sp = (b.def.speed || 55) * (b.aggro ? 1.5 : 0.8);
    b.x += (dx / d) * sp * dt; b.y += (dy / d) * sp * dt;
    clampPos(b);
    b.attackCd -= dt;
    // rage at half hp
    if (!b.aggro && b.hp < b.maxHp * 0.5) { b.aggro = true; spawnParticles(b.x, b.y, "#ef4444", 30); }
    // contact damage
    if (player.alive && Math.hypot(player.x - b.x, player.y - b.y) < b.radius + player.radius && b.attackCd <= 0) {
      b.attackCd = b.def.contactCd || 1.0;
      damagePlayer(b.def.damage);
    }
    // (boss death is owned by killEnemy, which fires the instant b.hp <= 0 from any weapon)
    // ranged slam for stage bosses
    if (b.def.range && b.def.range > 0 && b.attackCd <= 0) {
      b.attackCd = b.def.contactCd || 1.2;
      const a = Math.atan2(player.y - b.y, player.x - b.x);
      for (let k = -1; k <= 1; k++) {
        f.projectiles.push({ x: b.x, y: b.y, vx: Math.cos(a + k * 0.35) * 260, vy: Math.sin(a + k * 0.35) * 260,
          dmg: b.def.damage, radius: 12, life: 2.2, from: "enemy", color: "#ef4444", kind: "boss" });
      }
    }
  }

  function checkEnd() {
    if (!player.alive) return; // death handled in damagePlayer
    // victory: the final wave has been dispatched and the arena is swept
    if (f.waveIndex >= WAVES.TOTAL_WAVES && f.enemies.length === 0 && f.boss === null) {
      f.stage = STAGES.length;
      endRun("victory");
    }
  }

  // ----------------------------------------------------------------------
  // Fixed-timestep loop
  // ----------------------------------------------------------------------
  const STEP = 1 / 60;
  let acc = 0;
  let last = performance.now();
  let running = false;

  function update(dt) {
    f.time += dt;
    if (f.shake > 0) f.shake = Math.max(0, f.shake - dt * 30);
    if (f.audioOn) schedulePunk();   // keep the punk track going (title + run)

    if (f.mode === "title") {
      if (f.autoplayTimer > 0) {
        f.autoplayTimer -= dt;
        if (f.autoplayTimer <= 0) startRun(true);
      }
      return;
    }

    if (f.mode === "ended") return;

    // running
    if (f.paused && f.upgrade) {
      f.upgrade.t += dt;
      if (f.upgrade.t >= f.upgrade.timeout) {
        applyUpgrade(pickUpgrade(f.upgrade.options));
      }
      return;
    }

    f.elapsed += dt;
    updatePlayer(dt);
    updateWeapons(dt);
    spawnWaves(dt);
    maybeSpawnNipster();
    updateEnemies(dt);
    updateProjectiles(dt);
    updatePools(dt);
    updateOrbits(dt);
    updateAllies(dt);
    updateAuras(dt);
    updateBoss(dt);
    updatePickups(dt);
    updateParticles(dt);
    checkEnd();
  }

  function loop(now) {
    if (running) requestAnimationFrame(loop);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25; // tab was backgrounded — clamp
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 5) {
      update(STEP);
      acc -= STEP;
      steps++;
    }
    if (steps >= 5) acc = 0; // avoid death spiral
    render();
    publishState();
  }

  function startLoop() {
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(loop);
  }

  // ----------------------------------------------------------------------
  // Rendering
  // ----------------------------------------------------------------------
  function render() {
    ctx.clearRect(0, 0, W, H);
    if (f.mode === "title") {
      drawTitle();
      return;
    }
    ctx.save();
    if (f.shake > 0) {
      ctx.translate(rand(-f.shake, f.shake) * 0.5, rand(-f.shake, f.shake) * 0.5);
    }
    drawFloor();
    drawZones();
    drawPickups();
    drawSwings();
    drawOrbits();
    for (const e of f.enemies) if (!e.isBoss) drawEnemy(e);
    if (player.alive) {
      drawAuras();
      drawAllies();
      drawPlayer();
    }
    drawProjectiles();
    drawParticles();
    drawBoss();
    ctx.restore();
    drawHUD();
    if (f.paused && f.upgrade) drawUpgrade();
    if (f.mode === "ended") drawEnded();
  }

  function drawFloor() {
    ctx.fillStyle = "#0f0f14";
    ctx.fillRect(0, 0, W, H);
    // faint grid to convey motion
    ctx.strokeStyle = "rgba(255,255,255,0.04)";
    ctx.lineWidth = 1;
    const g = 48;
    for (let x = 0; x < W; x += g) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += g) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    // vignette
    const grd = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    grd.addColorStop(0, "rgba(0,0,0,0)");
    grd.addColorStop(1, "rgba(0,0,0,0.55)");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W, H);
  }

  function drawPlayer() {
    const p = player;
    const blink = p.invuln > 0 && Math.floor(f.time * 20) % 2 === 0;
    ctx.save();
    ctx.translate(p.x, p.y);
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.beginPath(); ctx.ellipse(0, p.radius * 0.9, p.radius, p.radius * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    if (blink) ctx.globalAlpha = 0.4;

    const r = p.radius;
    // hoodie body
    ctx.fillStyle = "#151519";
    ctx.beginPath();
    ctx.moveTo(-r, r * 0.85);
    ctx.quadraticCurveTo(-r * 1.15, -r * 0.6, 0, -r * 1.05);
    ctx.quadraticCurveTo(r * 1.15, -r * 0.6, r, r * 0.85);
    ctx.closePath();
    ctx.fill();
    // hood
    ctx.fillStyle = "#1d1d24";
    ctx.beginPath();
    ctx.arc(0, -r * 0.25, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    // red scarf around the neck
    ctx.strokeStyle = "#c22b2b";
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, r * 0.18, r * 0.55, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    // mask (lower face): light band with two eye dots
    ctx.fillStyle = "#e9e9ef";
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-r * 0.42, -r * 0.42, r * 0.84, r * 0.5, 3) : ctx.rect(-r * 0.42, -r * 0.42, r * 0.84, r * 0.5);
    ctx.fill();
    ctx.fillStyle = "#111";
    ctx.beginPath(); ctx.arc(-r * 0.16, -r * 0.18, r * 0.08, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.16, -r * 0.18, r * 0.08, 0, Math.PI * 2); ctx.fill();

    // bat held in the facing direction
    const fAng = p.facing;
    ctx.save();
    ctx.rotate(fAng);
    ctx.fillStyle = "#5a3a22";
    const bx = r * 0.5;
    ctx.beginPath();
    ctx.moveTo(bx, -2);
    ctx.lineTo(bx + r * 0.9, -4);
    ctx.lineTo(bx + r * 1.0, 4);
    ctx.lineTo(bx, 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.globalAlpha = 1;
    ctx.restore();

    // personal HP bar
    if (p.hp < p.maxHp) {
      const bw = 34, bh = 5;
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(p.x - bw / 2, p.y - r - 12, bw, bh);
      ctx.fillStyle = "#4fd06a";
      ctx.fillRect(p.x - bw / 2, p.y - r - 12, bw * (p.hp / p.maxHp), bh);
    }
  }

  function drawEnemy(e) {
    ctx.save();
    ctx.translate(e.x, e.y);
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath(); ctx.ellipse(0, e.radius * 0.9, e.radius, e.radius * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    const r = e.radius;
    if (e.flash > 0) ctx.globalAlpha = 0.7;

    if (e.def.mechanic === "chase") {
      // Skinhead goon: bomber jacket (party blue), shaved head, boots
      // body / bomber jacket
      ctx.fillStyle = e.def.colour;
      ctx.beginPath();
      ctx.moveTo(-r, r * 0.9);
      ctx.quadraticCurveTo(-r * 1.1, -r * 0.5, 0, -r * 0.95);
      ctx.quadraticCurveTo(r * 1.1, -r * 0.5, r, r * 0.9);
      ctx.closePath(); ctx.fill();
      // bomber collar
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(-r * 0.55, r * 0.55, r * 1.1, r * 0.35);
      // shaved head
      ctx.fillStyle = "#d8a27a";
      ctx.beginPath(); ctx.arc(0, -r * 0.35, r * 0.5, 0, Math.PI * 2); ctx.fill();
      // angry brows
      ctx.strokeStyle = "#3a2a1a"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-r * 0.28, -r * 0.5); ctx.lineTo(-r * 0.08, -r * 0.42); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(r * 0.28, -r * 0.5); ctx.lineTo(r * 0.08, -r * 0.42); ctx.stroke();
      // eyes
      ctx.fillStyle = "#111";
      ctx.beginPath(); ctx.arc(-r * 0.16, -r * 0.32, r * 0.07, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(r * 0.16, -r * 0.32, r * 0.07, 0, Math.PI * 2); ctx.fill();
    } else if (e.def.mechanic === "march") {
      // Torchbearer: black jacket, hood up, carries a flaming torch
      ctx.fillStyle = e.def.colour;
      ctx.beginPath();
      ctx.moveTo(-r, r * 0.9); ctx.quadraticCurveTo(-r * 1.1, -r * 0.5, 0, -r * 0.9);
      ctx.quadraticCurveTo(r * 1.1, -r * 0.5, r, r * 0.9); ctx.closePath(); ctx.fill();
      // hood
      ctx.fillStyle = "#1a1a20";
      ctx.beginPath(); ctx.arc(0, -r * 0.3, r * 0.5, 0, Math.PI * 2); ctx.fill();
      // torch arm + flame
      ctx.strokeStyle = "#6a4a2a"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(r * 0.5, 0); ctx.lineTo(r * 1.0, -r * 0.7); ctx.stroke();
      const fl = r * 0.35 + Math.sin(f.elapsed * 14 + e.x) * r * 0.1;
      ctx.fillStyle = "#f59e0b";
      ctx.beginPath(); ctx.arc(r * 1.0, -r * 0.7, fl, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fde047";
      ctx.beginPath(); ctx.arc(r * 1.0, -r * 0.75, fl * 0.5, 0, Math.PI * 2); ctx.fill();
    } else if (e.def.mechanic === "swarm") {
      // Troll: tiny fast blob
      ctx.fillStyle = e.def.colour;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#111";
      ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.2, r * 0.12, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(r * 0.3, -r * 0.2, r * 0.12, 0, Math.PI * 2); ctx.fill();
    } else if (e.def.mechanic === "buff") {
      // Suit: broad shoulder, grey, buff aura ring when active
      ctx.fillStyle = e.def.colour;
      ctx.beginPath();
      ctx.moveTo(-r * 1.3, r * 0.9); ctx.quadraticCurveTo(-r * 1.5, -r * 0.7, 0, -r);
      ctx.quadraticCurveTo(r * 1.5, -r * 0.7, r * 1.3, r * 0.9); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#d8a27a";
      ctx.beginPath(); ctx.arc(0, -r * 0.4, r * 0.45, 0, Math.PI * 2); ctx.fill();
      if (e.buffTimer > 0) {
        ctx.strokeStyle = "rgba(251,191,36,0.6)"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, r * 1.6 + Math.sin(f.elapsed * 6) * 3, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (e.def.mechanic === "ranged" || e.def.mechanic === "propagandist") {
      // Propagandist: cap, holds a megaphone
      ctx.fillStyle = e.def.colour;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#1a1a20";
      ctx.beginPath(); ctx.arc(0, -r * 0.3, r * 0.5, 0, Math.PI * 2); ctx.fill();
      // cap brim
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(-r * 0.5, -r * 0.55, r * 1.0, r * 0.25);
      // megaphone cone
      ctx.fillStyle = "#c084fc";
      ctx.beginPath();
      ctx.moveTo(r * 0.3, 0); ctx.lineTo(r * 1.1, -r * 0.35); ctx.lineTo(r * 1.1, r * 0.35); ctx.closePath(); ctx.fill();
    } else if (e.def.mechanic === "blockade") {
      // Kettle: kettle body with a spout, no face
      ctx.fillStyle = e.def.colour;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      // lid + spout
      ctx.fillStyle = "#c9c9d4";
      ctx.beginPath(); ctx.arc(0, -r * 0.4, r * 0.5, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = "#c9c9d4"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(r * 0.6, -r * 0.3); ctx.lineTo(r * 1.2, -r * 0.6); ctx.stroke();
      // handle
      ctx.beginPath(); ctx.arc(0, -r * 0.4, r * 0.6, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    } else if (e.def.mechanic === "disguised") {
      // Nipster / bystander: looks like a harmless passer-by (hoodie, no mask)
      ctx.fillStyle = e.disguised ? "#3a4a5a" : "#e0b864";
      ctx.beginPath();
      ctx.moveTo(-r, r * 0.9); ctx.quadraticCurveTo(-r * 1.05, -r * 0.5, 0, -r * 0.9);
      ctx.quadraticCurveTo(r * 1.05, -r * 0.5, r, r * 0.9); ctx.closePath(); ctx.fill();
      // face (no mask when disguised; angry when revealed)
      ctx.fillStyle = "#d8a27a";
      ctx.beginPath(); ctx.arc(0, -r * 0.3, r * 0.5, 0, Math.PI * 2); ctx.fill();
      if (e.disguised) {
        ctx.fillStyle = "#888";
        ctx.fillRect(-r * 0.35, -r * 0.35, r * 0.7, r * 0.15); // neutral
      } else {
        ctx.fillStyle = "#111";
        ctx.beginPath(); ctx.arc(-r * 0.16, -r * 0.3, r * 0.08, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 0.16, -r * 0.3, r * 0.08, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#e03a3a"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-r * 0.3, -r * 0.5); ctx.lineTo(-r * 0.05, -r * 0.4); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(r * 0.3, -r * 0.5); ctx.lineTo(r * 0.05, -r * 0.4); ctx.stroke();
      }
    } else {
      // generic enemy (future mechanics)
      ctx.fillStyle = e.def.colour;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#d8a27a";
      ctx.beginPath(); ctx.arc(0, -r * 0.3, r * 0.45, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // HP pip when damaged
    if (e.hp < e.maxHp) {
      const bw = e.radius * 2, bh = 3;
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(e.x - bw / 2, e.y - e.radius - 8, bw, bh);
      ctx.fillStyle = "#d03a3a";
      ctx.fillRect(e.x - bw / 2, e.y - e.radius - 8, bw * Math.max(0, e.hp / e.maxHp), bh);
    }
  }

  function drawSwings() {
    for (const s of f.swings) {
      const a = s.t / s.dur;
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(s.f);
      ctx.globalAlpha = 0.5 * a;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, s.rad, -s.arc, s.arc);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 0.85 * a;
      ctx.strokeStyle = "#ffd24a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, s.rad, -s.arc, s.arc);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPickups() {
    for (const p of f.pickups) {
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath(); ctx.arc(p.x, p.y + 2, p.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#6cf06c";
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#0e2a0e";
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("XP", p.x, p.y + 1);
    }
  }

  function drawParticles() {
    for (const p of f.particles) {
      const a = 1 - p.t / p.life;
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = p.colour;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawZones() {
    // paint / smoke / burn pools
    for (const z of f.zones) {
      const a = Math.min(1, z.dur / (z.max || 3)) * 0.5;
      if (z.type === "smoke") {
        ctx.fillStyle = `rgba(120,120,130,${a * 0.8})`;
        ctx.beginPath(); ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2); ctx.fill();
        // drifting puffs
        ctx.fillStyle = `rgba(180,180,190,${a * 0.5})`;
        for (let i = 0; i < 4; i++) {
          const px = z.x + Math.cos(f.elapsed * 2 + i * 1.6) * z.radius * 0.4;
          const py = z.y + Math.sin(f.elapsed * 1.7 + i) * z.radius * 0.4;
          ctx.beginPath(); ctx.arc(px, py, z.radius * 0.3, 0, Math.PI * 2); ctx.fill();
        }
      } else { // paint splatter
        ctx.fillStyle = `rgba(220,60,200,${a})`;
        ctx.beginPath(); ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(255,90,220,${a * 0.8})`;
        for (let i = 0; i < 5; i++) {
          const px = z.x + Math.cos(i * 1.26) * z.radius * 0.5;
          const py = z.y + Math.sin(i * 1.26) * z.radius * 0.5;
          ctx.beginPath(); ctx.arc(px, py, z.radius * 0.18, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    for (const z of f.pools) { // molotov fire
      const a = Math.min(1, z.dur / (z.max || 4)) * 0.6;
      ctx.fillStyle = `rgba(245,158,11,${a * 0.5})`;
      ctx.beginPath(); ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `rgba(255,90,20,${a})`;
      for (let i = 0; i < 6; i++) {
        const px = z.x + Math.cos(f.elapsed * 6 + i) * z.radius * 0.6;
        const py = z.y + Math.sin(f.elapsed * 5 + i * 2) * z.radius * 0.5;
        ctx.beginPath(); ctx.arc(px, py, 3 + Math.sin(f.elapsed * 12 + i) * 1.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  function drawAuras() {
    for (const a of f.auras) {
      const a0 = (a.col || "#c22b2b").replace(")", "");
      ctx.strokeStyle = a.col; ctx.lineWidth = 2;
      ctx.globalAlpha = 0.5 + Math.sin(f.elapsed * 3) * 0.2;
      ctx.beginPath(); ctx.arc(a.x, a.y, a.radius, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = a.col;
      ctx.beginPath(); ctx.arc(a.x, a.y, a.radius, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function drawOrbits() {
    for (const o of f.orbits) {
      // orbit path
      ctx.strokeStyle = "rgba(255,60,80,0.25)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(player.x, player.y, o.orbitR, 0, Math.PI * 2); ctx.stroke();
      // banner body
      ctx.save();
      ctx.translate(o.x, o.y); ctx.rotate(o.phase + Math.PI / 2);
      ctx.fillStyle = "#e03a3a";
      ctx.fillRect(-o.radius, -o.radius * 0.7, o.radius * 2, o.radius * 1.4);
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath(); ctx.arc(0, 0, o.radius * 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  function drawAllies() {
    for (const a of f.allies) {
      ctx.save();
      ctx.translate(a.x, a.y); ctx.rotate(a.facing);
      ctx.fillStyle = a.col || "#fbbf24";
      ctx.beginPath(); ctx.arc(0, 0, a.r, 0, Math.PI * 2); ctx.fill();
      // head band
      ctx.fillStyle = "#111";
      ctx.fillRect(-a.r * 0.4, -a.r * 0.3, a.r * 0.8, a.r * 0.2);
      ctx.restore();
    }
  }

  function drawProjectiles() {
    for (const p of f.projectiles) {
      ctx.fillStyle = p.color || "#fff";
      ctx.beginPath(); ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2); ctx.fill();
      if (p.kind === "propaganda") {
        ctx.fillStyle = "rgba(192,132,252,0.4)";
        ctx.beginPath(); ctx.arc(p.x, p.y, p.radius * 1.8, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  function drawBoss() {
    if (!f.boss) return;
    const b = f.boss;
    ctx.save();
    ctx.translate(b.x, b.y);
    // podium
    ctx.fillStyle = "#3a3a44";
    ctx.fillRect(-b.radius * 0.8, b.radius * 0.4, b.radius * 1.6, b.radius * 0.7);
    // body
    ctx.fillStyle = b.def.colour || "#ef4444";
    ctx.beginPath(); ctx.arc(0, 0, b.radius, 0, Math.PI * 2); ctx.fill();
    // angry eyes
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(-b.radius * 0.35, -b.radius * 0.2, b.radius * 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(b.radius * 0.35, -b.radius * 0.2, b.radius * 0.12, 0, Math.PI * 2); ctx.fill();
    if (b.aggro) {
      ctx.strokeStyle = "rgba(255,60,60,0.6)"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, b.radius + 6 + Math.sin(f.elapsed * 8) * 3, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
    // boss HP bar (top center)
    const bw = Math.min(W * 0.7, 360);
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(W / 2 - bw / 2, 40, bw, 10);
    ctx.fillStyle = b.aggro ? "#ef4444" : "#fbbf24";
    ctx.fillRect(W / 2 - bw / 2, 40, bw * (b.hp / b.maxHp), 10);
    ctx.fillStyle = "#fff";
    ctx.font = "12px monospace"; ctx.textAlign = "center";
    ctx.fillText(b.def.name, W / 2, 34);
  }

  function drawHUD() {
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    // top-left: kills / level / stage
    ctx.font = "bold 14px monospace";
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(8, 8, 150, 66);
    ctx.fillStyle = "#ffffff";
    ctx.fillText("KILLS " + f.kills, 16, 16);
    ctx.fillStyle = "#ffd24a";
    ctx.fillText("LVL   " + f.level, 16, 36);
    ctx.fillStyle = "#6cf06c";
    ctx.fillText("STAGE " + f.stage + "/" + STAGES.length, 16, 56);

    // top-center: player HP bar
    const bw = Math.min(260, W * 0.5), bh = 14;
    const bx = W / 2 - bw / 2, by = 12;
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
    ctx.fillStyle = "#3a1010";
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = "#e04848";
    ctx.fillRect(bx, by, bw * clamp(player.hp / player.maxHp, 0, 1), bh);
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 1;
    ctx.strokeRect(bx - 2, by - 2, bw + 4, bh + 4);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 11px monospace";
    ctx.textAlign = "center";
    ctx.fillText(Math.ceil(player.hp) + " / " + player.maxHp, W / 2, by + 2);

    // top-right: timer + weapon
    const mm = String(Math.floor(f.elapsed / 60)).padStart(2, "0");
    const ss = String(Math.floor(f.elapsed % 60)).padStart(2, "0");
    ctx.font = "bold 14px monospace";
    ctx.textAlign = "right";
    ctx.fillStyle = "#cfcfda";
    ctx.fillText(mm + ":" + ss, W - 14, 16);
    ctx.fillStyle = "#9a9ab0";
    ctx.font = "12px monospace";
    const wnames = player.weaponList.map(w => w.def.name + (w.level > 1 ? " " + w.level : "")).join(", ");
    ctx.fillText(wnames.slice(0, 26), W - 14, 36);

    // mute button (touch / pointer), bottom-right
    MUTE_BTN.x = W - 30; MUTE_BTN.y = H - 30; MUTE_BTN.r = 18;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.beginPath(); ctx.arc(MUTE_BTN.x, MUTE_BTN.y, MUTE_BTN.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.4)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(MUTE_BTN.x, MUTE_BTN.y, MUTE_BTN.r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 16px monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(f.muted ? "x" : "S", MUTE_BTN.x, MUTE_BTN.y + 1);

    // virtual joystick (touch)
    if (f.autoplay) {
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.font = "11px monospace";
      ctx.textAlign = "center";
      ctx.fillText("AUTOPLAY", W / 2, H - 16);
    } else if (joy.active) {
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(joy.bx, joy.by, JOY_RADIUS, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(joy.bx + joy.dx * JOY_RADIUS, joy.by + joy.dy * JOY_RADIUS, 20, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  function drawUpgrade() {
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#ffd24a";
    ctx.font = "bold 20px monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.fillText("LEVEL " + f.level + " — CHOOSE", W / 2, H * 0.3);
    ctx.fillStyle = "#cfcfda";
    ctx.font = "12px monospace";
    ctx.fillText("(tap a card  /  press 1-2-3)", W / 2, H * 0.3 + 20);

    const opts = f.upgrade.options;
    const cw = Math.min(150, (W - 60) / 3), ch = 110, gap = 12;
    const totalW = opts.length * cw + (opts.length - 1) * gap;
    let x0 = W / 2 - totalW / 2;
    const y0 = H * 0.42;
    f.upgrade.panels = [];
    for (let i = 0; i < opts.length; i++) {
      const x = x0 + i * (cw + gap), y = y0;
      f.upgrade.panels.push({ x: x, y: y, w: cw, h: ch });
      ctx.fillStyle = opts[i].kind === "weapon" ? "#1b2a4a" : "#2a1b2a";
      ctx.fillRect(x, y, cw, ch);
      ctx.strokeStyle = opts[i].kind === "weapon" ? "#4a6adf" : "#df4adf";
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, cw, ch);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 13px monospace";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const name = opts[i].label;
      ctx.fillText(name.length > 16 ? name.slice(0, 15) + "…" : name, x + cw / 2, y + 42);
      ctx.fillStyle = "#9a9ab0";
      ctx.font = "11px monospace";
      ctx.fillText(opts[i].kind, x + cw / 2, y + 66);
      ctx.fillStyle = "#ffd24a";
      ctx.font = "bold 16px monospace";
      ctx.fillText(String(i + 1), x + cw / 2, y + 90);
    }
  }

  function drawEnded() {
    ctx.fillStyle = "rgba(0,0,0,0.72)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = f.ended === "victory" ? "#6cf06c" : "#e04848";
    ctx.font = "bold 34px monospace";
    ctx.fillText(f.ended === "victory" ? "DISTRICTS CLEARED" : "TAKEN DOWN", W / 2, H * 0.4);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 18px monospace";
    ctx.fillText("KILLS " + f.kills + "   LEVEL " + f.level + "   " + STAGES[f.stage - 1].name, W / 2, H * 0.48);
    ctx.fillStyle = "#cfcfda";
    ctx.font = "14px monospace";
    ctx.fillText("Press ENTER / SPACE or TAP to play again", W / 2, H * 0.58);
    // allow restarting on input
    if (f._endReady === undefined) f._endReady = f.time;
    if (f.time - f._endReady > 0.8) {
      // a fresh input event (handled in keydown / pointerdown) restarts the run
    }
  }

  // restart from the ended screen is handled by the main keydown / pointerdown
  // handlers above (they call startRun when f.mode === "ended").
  function tryRestart() {
    if (f.mode !== "ended") return;
    startRun(autoplayParam);
  }

  // ----------------------------------------------------------------------
  // Title screen — canvas-drawn antifascist sticker.
  // Three arrows pointing down-left, two flags (black + red), a masked
  // black-bloc figure, and the game name.
  // ----------------------------------------------------------------------
  function drawTitle() {
    // background
    ctx.fillStyle = "#0d0d10";
    ctx.fillRect(0, 0, W, H);
    // diagonal stripes
    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 14;
    for (let i = -H; i < W + H; i += 60) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + H, H);
      ctx.stroke();
    }
    ctx.restore();

    // subtle idle wobble
    const t = f.time;
    const wob = Math.sin(t * 1.2) * 0.03;

    // --- the sticker ---
    const cx = W / 2, cy = H * 0.42;
    const sw = Math.min(W * 0.7, 300), sh = Math.min(H * 0.5, 360);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(wob - 0.04);
    // sticker base
    ctx.fillStyle = "#f4f4f0";
    roundRect(-sw / 2, -sh / 2, sw, sh, 22);
    ctx.fill();
    // thick black border
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#111";
    roundRect(-sw / 2, -sh / 2, sw, sh, 22);
    ctx.stroke();
    ctx.restore();

    // --- three arrows pointing down-left ---
    const ax = cx, ay = cy - sh * 0.28;
    for (let i = 0; i < 3; i++) {
      drawArrow(ax - i * 16 - 6, ay + i * 10, Math.PI * 0.75, 26, "#111", 4);
    }

    // --- two flags: black + red, crossed ---
    const fy = cy + sh * 0.02;
    // left pole (black flag)
    ctx.save();
    ctx.translate(cx - sw * 0.18, fy);
    ctx.rotate(-0.12);
    ctx.strokeStyle = "#333"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 30); ctx.lineTo(0, -34); ctx.stroke();
    waveFlag(0, -34, 34, 20, "#111");
    ctx.restore();
    // right pole (red flag)
    ctx.save();
    ctx.translate(cx + sw * 0.18, fy);
    ctx.rotate(0.12);
    ctx.strokeStyle = "#333"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 30); ctx.lineTo(0, -34); ctx.stroke();
    waveFlag(0, -34, 34, 20, "#c22b2b");
    ctx.restore();

    // --- masked black-bloc figure (lower part of the sticker) ---
    drawFigure(cx, cy + sh * 0.3, 34);

    // --- game name ---
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#c22b2b";
    ctx.font = "bold " + Math.min(40, W * 0.09) + "px monospace";
    ctx.fillText("ANTIFA", cx, cy + sh / 2 + 46);
    ctx.fillStyle = "#f4f4f0";
    ctx.fillText("SURVIVORS", cx, cy + sh / 2 + 78);

    // --- start prompt (blinking) ---
    const on = Math.floor(t * 2) % 2 === 0;
    if (on) {
      ctx.fillStyle = "#ffd24a";
      ctx.font = "bold 15px monospace";
      ctx.fillText(autoplayParam ? "AUTOPLAY ENGAGING…" : "PRESS ENTER / SPACE  OR  TAP TO START", cx, H * 0.86);
    }
    if (autoplayParam) {
      ctx.fillStyle = "#6cf06c";
      ctx.font = "12px monospace";
      ctx.fillText("starting in " + Math.max(0, f.autoplayTimer).toFixed(1) + "s", cx, H * 0.86 + 18);
    }
  }

  function drawArrow(x, y, angle, len, colour, width) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.lineTo(0, 0);
    ctx.stroke();
    // head at the (down-left) end
    const hx = len * 0.55;
    ctx.beginPath();
    ctx.moveTo(hx, 0);
    ctx.lineTo(hx - 10, -8);
    ctx.lineTo(hx - 10, 8);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.restore();
  }

  function waveFlag(x, y, w, h, colour) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 0; i <= w; i += 4) {
      ctx.lineTo(x + i, y + Math.sin((i / w) * Math.PI * 2) * 3);
    }
    for (let i = w; i >= 0; i -= 4) {
      ctx.lineTo(x + i, y + h + Math.sin((i / w) * Math.PI * 2) * 3);
    }
    ctx.closePath();
    ctx.fill();
  }

  function drawFigure(x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    // hooded body
    ctx.fillStyle = "#151519";
    ctx.beginPath();
    ctx.moveTo(-r, r * 0.95);
    ctx.quadraticCurveTo(-r * 1.2, -r * 0.6, 0, -r * 1.1);
    ctx.quadraticCurveTo(r * 1.2, -r * 0.6, r, r * 0.95);
    ctx.closePath();
    ctx.fill();
    // hood
    ctx.fillStyle = "#1d1d24";
    ctx.beginPath(); ctx.arc(0, -r * 0.25, r * 0.66, 0, Math.PI * 2); ctx.fill();
    // scarf
    ctx.strokeStyle = "#c22b2b"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(0, r * 0.2, r * 0.58, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    // mask
    ctx.fillStyle = "#e9e9ef";
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-r * 0.45, -r * 0.45, r * 0.9, r * 0.52, 4) : ctx.rect(-r * 0.45, -r * 0.45, r * 0.9, r * 0.52);
    ctx.fill();
    ctx.fillStyle = "#111";
    ctx.beginPath(); ctx.arc(-r * 0.18, -r * 0.2, r * 0.09, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.18, -r * 0.2, r * 0.09, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ----------------------------------------------------------------------
  // State contract — updated every frame; read-only to consumers.
  // ----------------------------------------------------------------------
  function publishState() {
    const snap = {
      mode: f.mode,
      alive: player.alive,
      kills: f.kills,
      level: f.level,
      elapsed: f.elapsed,
      weapons: player.weaponList.map(w => w.def.name),
      enemies: f.enemies.length,
      player: { x: player.x, y: player.y },
      autoplay: f.autoplay,
      audio: { playing: f.punk ? !!f.punk.playing && !f.muted : false, muted: f.muted },
      passives: Object.keys(passiveCounts).filter(k => passiveCounts[k] > 0)
        .map(k => PASSIVES[k].name),
      evolutions: [],
      bystanders: f.enemies.filter(e => e.def.mechanic === "disguised" && e.disguised).length,
      nipsters: { hidden: f.nipsters.hidden, revealed: f.nipsters.revealed },
      bosses: { spawned: f.bosses.spawned, defeated: f.bosses.defeated },
      stage: f.stage,
      ended: f.ended
    };
    try {
      Object.defineProperty(window, "__state", {
        value: Object.freeze(snap), writable: false, configurable: true
      });
    } catch (err) {
      window.__state = snap;
    }
  }
  // DEV/TEST exposure (harmless in browser; lets headless probes read internals)
  if (typeof window !== 'undefined') { window.__f = f; window.__player = player; }

  // ----------------------------------------------------------------------
  // Boot
  // ----------------------------------------------------------------------
  function boot() {
    resize();
    // place player at centre for the title (harmless)
    player.x = W / 2; player.y = H * 0.6;
    beginAudio();             // punk track plays on the title screen AND in the run (Round 2)
    startLoop();
    publishState();           // expose __state immediately, before the first rAF frame
  }

  window.ASF = {
    state: () => window.__state,
    data: DATA,
    startRun: function (a) { startRun(a !== undefined ? a : f.autoplay); },
    toggleMute: toggleMute
  };

  if (document.readyState === "loading") {
    window.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
