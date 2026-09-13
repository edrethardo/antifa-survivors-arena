/*
 * Antifa Survivors — engine.
 *
 * Round 1: 60 fps fixed-timestep loop, dual keyboard + touch input,
 * a canvas-only title screen (no image assets), a generic weapon system
 * (data-driven FAMILIES keyed by `family` from GAME_DATA), a skinhead
 * wave spawner, WebAudio procedural music + sfx, a scripted autoplay
 * policy (`?autoplay=1`), and a truthful `window.__state` for external
 * observation.
 *
 * Round 2: XP drops from every kill, a visible level bar, and a level-up
 * that PAUSES the run and offers THREE choices (new weapon or +1 to an
 * owned one, from a weight table; autoplay picks by weight). Three more
 * data-driven weapon families: brick (auto-targeting projectile),
 * molotov (arcing throw -> burning pool), chain (thrown out and back,
 * pierces on both legs). Two new enemies: torchbearer (marches in
 * formation) and troll (tiny, fast, swarms). A punk-rock WebAudio
 * soundtrack (distortion via WaveShaperNode) plays on the title and in
 * the run; M / touch mute button silences it.
 */
(function () {
  'use strict';

  // ------------------------------------------------------------- globals
  const D = window.GAME_DATA;
  const Audio = window.Audio;

  // ------------------------------------------------------------- constants
  const STEP = 1 / 60;
  const WORLD_W = 1000;   // logical world; camera shows a window of it
  const WORLD_H = 1400;
  const VIEW_W = 360;     // logical view width; height follows canvas (viewH)
  const PLAYER_R = 14;
  const PLAYER_SPEED = 190;
  const PLAYER_MAXHP = 200;
  const PLAYER_IFRAMES = 1.2;
  const AUTOSTART_DELAY = 0.9; // ?autoplay=1: start within 1 s
  const MAX_WEAPON_LEVEL = D.MAX_WEAPON_LEVEL || 8;
  const UPGRADE_PICK_DELAY = 1.3;   // autoplay: how long the menu lingers
  const ZONE_TICK = 0.14;           // molotov pool damage interval
  const MAGNET_R2 = 110 * 110;      // XP pickup magnet radius (squared)
  const XP_MULT = 1.2;              // gentle XP multiplier so the bot levels faster

  // autoplay policy flag — parsed up front (title state reads it at init)
  const params = new URLSearchParams(location.search);
  const autoplayWanted = params.get('autoplay') === '1';
  let autoplayTimer = 0;

  // ---------------------------------------------------------------- canvas
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let dpr = 1;
  let viewH = 640;          // logical view height
  let viewScale = 1;        // logical -> css px

  function resize() {
    dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = window.innerWidth, h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    viewH = (h * VIEW_W) / w; // keep aspect: viewH logical units visible
    viewScale = w / VIEW_W;
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  resize();

  // ------------------------------------------------------------------ util
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function dist(ax, ay, bx, by) { return Math.sqrt(dist2(ax, ay, bx, by)); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function approach(cur, target, maxDelta) {
    if (cur < target) return Math.min(cur + maxDelta, target);
    return Math.max(cur - maxDelta, target);
  }
  function lerpStat(def, baseKey, lv) {
    const delta = def[baseKey + 'DeltaPerLevel'] || 0;
    return def[baseKey] + delta * (lv - 1);
  }
  function weightedPick(items) {
    let total = 0;
    for (const it of items) total += it.weight;
    let r = Math.random() * total;
    for (const it of items) { r -= it.weight; if (r <= 0) return it; }
    return items[items.length - 1];
  }

  // ------------------------------------------------------------------ state
  const S = {
    mode: 'title',         // 'title' | 'running' | 'ended'
    autoplay: autoplayWanted, // ?autoplay=1 already commits the title to the policy
    elapsed: 0,
    kills: 0,
    level: 1,
    xp: 0,
    stage: 1,
    alive: true,
    ended: false,
    wave: { index: 1, timer: 0, spawnClock: 0, burstLeft: 0 },
    shake: 0,
    levelFlash: 0,
    // weapons keyed by def key -> { level, cooldown }
    weapons: {},
    passives: {},
    evolutions: [],
    // Passive stat hooks. Round 5 adds: areaMult (spray paint),
    // acquireMult (mask: >1 = enemies acquire the player more slowly),
    // projectileBonus (affinity group: +N projectiles for projectile weapons).
    stats: { dmgMult: 1, cdMult: 1, speedMult: 1, dmgResist: 0, areaMult: 1, acquireMult: 1, projectileBonus: 0 },
    enemies: [],
    effects: [],
    pickups: [],
    // Round 2: live weapon projectiles / fire zones / chain state
    projectiles: [],
    zones: [],
    chain: null,
    // Round 3: banner orbit angle + megaphone tick timer (player-centric weapons)
    banner: { angle: 0 },
    megaphone: { tick: 0 },
    // Round 4 (minimal) + 5: Solidarity Bloc allies (expiring unless evolved)
    allies: [],
    // Round 5: chests dropped by elites -> trigger weapon evolutions on pickup
    chests: [],
    // Round 3: live player debuffs (Propagandist: weaker weapons + less accurate)
    debuffWeapon: 0, debuffAccuracy: 0, debuffDur: 0,
    // Round 2: level-up pause menu
    upgradePending: null,   // true while the run is paused offering a choice
    upgradeChoices: [],     // [{kind, key, name, level}] for the current offer
    upgradeTimer: 0,        // autoplay countdown until auto-pick
  };

  const player = {
    x: WORLD_W / 2, y: WORLD_H / 2,
    hp: PLAYER_MAXHP, maxhp: PLAYER_MAXHP,
    facing: -Math.PI / 2,
    iframes: 0,
    deadTimer: 0,
  };

  // ----------------------------------------------------------------- input
  const keys = { up: false, down: false, left: false, right: false };
  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
  };
  let moveVec = { x: 0, y: 0 };   // final per-frame move direction, unit-ish

  // Virtual joystick (touch). Left half of the screen is the stick zone.
  const joystick = { active: false, baseX: 0, baseY: 0, curX: 0, curY: 0, id: -1 };
  const JOY_RADIUS = 64; // visual radius in logical units

  function applyKeyboard() {
    const x = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const y = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
    if (x || y) {
      const n = Math.hypot(x, y);
      moveVec = { x: x / n, y: y / n };
    } else if (joystick.active) {
      let jx = (joystick.curX - joystick.baseX) / JOY_RADIUS;
      let jy = (joystick.curY - joystick.baseY) / JOY_RADIUS;
      const n = Math.hypot(jx, jy);
      if (n < 0.15) { moveVec = { x: 0, y: 0 }; }
      else {
        if (n > 1) { jx /= n; jy /= n; }
        moveVec = { x: jx, y: jy };
      }
    } else {
      moveVec = { x: 0, y: 0 };
    }
  }

  window.addEventListener('keydown', (ev) => {
    if (ev.repeat) return;
    Audio.start(); // retry: browsers only allow audio after a user gesture
    const k = KEYMAP[ev.code];
    if (k) { keys[k] = true; ev.preventDefault(); }
    if (ev.code === 'Space' || ev.code === 'Enter') {
      if (S.mode === 'title') startRun();
      ev.preventDefault();
    }
    if (ev.code === 'KeyM') Audio.toggleMute();
    // Round 2: 1/2/3 pick an upgrade while the run is paused
    if (S.upgradePending && (ev.code === 'Digit1' || ev.code === 'Digit2' || ev.code === 'Digit3')) {
      applyUpgradeChoice(S.upgradeChoices[parseInt(ev.code.slice(5), 10) - 1]);
      ev.preventDefault();
    }
  });
  window.addEventListener('keyup', (ev) => {
    const k = KEYMAP[ev.code];
    if (k) keys[k] = false;
  });

  // Touch: left half = joystick, right half = tap (start / pick).
  let touchId = -1;
  function onTouchStart(ev) {
    ev.preventDefault();
    Audio.start(); // retry: browser only allows audio after this gesture
    for (const t of ev.changedTouches) {
      const x = t.clientX, y = t.clientY;
      if (S.mode === 'title') { startRun(); return; }
      if (S.upgradePending) { pickUpgradeByTouch(x, y); return; }
      // Mute button hit-test (top-right of HUD)
      if (x > window.innerWidth - 56 && y < 56) { Audio.toggleMute(); return; }
      if (x < window.innerWidth / 2 && joystick.id === -1) {
        joystick.active = true; joystick.id = t.identifier;
        joystick.baseX = x; joystick.baseY = y;
        joystick.curX = x; joystick.curY = y;
      } else if (x >= window.innerWidth / 2 && touchId === -1) {
        touchId = t.identifier; // right-side press = implicit "hold" toward that dir
        joystick.curX = x; joystick.curY = y;
      }
    }
  }
  function onTouchMove(ev) {
    ev.preventDefault();
    for (const t of ev.changedTouches) {
      if (t.identifier === joystick.id) {
        joystick.curX = t.clientX; joystick.curY = t.clientY;
      }
    }
  }
  function onTouchEnd(ev) {
    ev.preventDefault();
    for (const t of ev.changedTouches) {
      if (t.identifier === joystick.id) { joystick.active = false; joystick.id = -1; }
      if (t.identifier === touchId) touchId = -1;
    }
  }
  canvas.addEventListener('touchstart', onTouchStart, { passive: false });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  canvas.addEventListener('touchend', onTouchEnd, { passive: false });
  canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });

  // Mouse: title click to start; upgrade click-to-pick; left-side drag = joystick.
  canvas.addEventListener('mousedown', (ev) => {
    const x = ev.clientX, y = ev.clientY;
    Audio.start(); // retry: browser only allows audio after this gesture
    if (S.mode === 'title') { startRun(); return; }
    if (S.upgradePending) { pickUpgradeByTouch(x, y); return; }
    if (x > window.innerWidth - 56 && y < 56) { Audio.toggleMute(); return; }
    // Left-half mouse drag = virtual joystick (mirrors touch).
    if (x < window.innerWidth * 0.5) {
      joystick.active = true;
      joystick.baseX = x;
      joystick.baseY = y;
      joystick.curX = x;
      joystick.curY = y;
    }
  });
  canvas.addEventListener('mousemove', (ev) => {
    if (!joystick.active) return;
    if (ev.buttons & 1) { // left button held
      let nx = ev.clientX - joystick.baseX;
      let ny = ev.clientY - joystick.baseY;
      const d = Math.hypot(nx, ny);
      if (d > JOY_RADIUS) { nx = nx / d * JOY_RADIUS; ny = ny / d * JOY_RADIUS; }
      joystick.curX = joystick.baseX + nx;
      joystick.curY = joystick.baseY + ny;
    }
  });
  canvas.addEventListener('mouseup', (ev) => {
    if (!joystick.active) return;
    if (ev.button !== 0) return;
    joystick.active = false;
  });

  function pickUpgradeByTouch(px, py) {
    // Three horizontal panels span the HUD area; map x -> index 0..2.
    const third = window.innerWidth / 3;
    const i = clamp(Math.floor(px / third), 0, 2);
    applyUpgradeChoice(S.upgradeChoices[i]);
  }

  // Manual rounded-rect path (ctx.roundRect is unavailable in older Chromium).
  function roundRect(x, y, w, h, r) {
    if (r > w / 2) r = w / 2;
    if (r > h / 2) r = h / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ----------------------------------------------------------- title / run
  function startRun() {
    if (S.mode !== 'title') return;
    resetRun();
    Audio.start();
    S.mode = 'running';
  }

  function resetRun() {
    S.elapsed = 0;
    S.kills = 0;
    S.level = 1;
    S.xp = 0;
    S.stage = 1;
    S.alive = true;
    S.ended = false;
    S.wave = { index: 1, timer: 0, spawnClock: 0, burstLeft: 0, burstPending: true };
    S.shake = 0;
    S.levelFlash = 0;
    S.weapons = {};
    S.passives = {};
    S.evolutions = [];
    S.allies = [];
    S.chests = [];
    // R5 passives: area (spray), acquire (mask), projectile (affinity group)
    S.stats = { dmgMult: 1, cdMult: 1, speedMult: 1, dmgResist: 0, areaMult: 1, acquireMult: 1, projectileBonus: 0 };
    S.enemies = [];
    S.effects = [];
    S.pickups = [];
    S.projectiles = [];
    S.zones = [];
    S.chain = null;
    S.banner = { angle: 0 };
    S.megaphone = { tick: 0 };
    S.debuffWeapon = 0; S.debuffAccuracy = 0; S.debuffDur = 0;
    S.upgradePending = null;
    S.upgradeChoices = [];
    S.upgradeTimer = 0;
    window.__dmg = { contact: 0, prop: 0, xp: 0 };
    player.x = WORLD_W / 2;
    player.y = WORLD_H / 2;
    player.hp = PLAYER_MAXHP;
    player.maxhp = PLAYER_MAXHP;
    player.facing = -Math.PI / 2;
    player.iframes = 0;
    player.deadTimer = 0;
    addWeapon('baseball-bat', 1); // the round-1 starting weapon
    Audio.start();
  }

  // ------------------------------------------------------------- weapons
  // Each family is data: a `fire` (or `update`) function that uses the
  // generic weapon stats below. Adding a family here + a WEAPONS entry in
  // data.js is all it takes to add a weapon.
  function weaponStats(w, lv) {
    const dmgMult = S.stats.dmgMult * (1 - S.debuffWeapon); // debuff weakens every weapon
    return {
      damage: lerpStat(w, 'baseDamage', lv) * dmgMult,
      cooldown: lerpStat(w, 'baseCooldown', lv) * S.stats.cdMult,
      reach: w.baseReach ? lerpStat(w, 'baseReach', lv) : 0,
      range: w.baseRange ? lerpStat(w, 'baseRange', lv) : 0,
      speed: w.baseSpeed ? lerpStat(w, 'baseSpeed', lv) : 0,
      arcDeg: w.arcDegrees ? lerpStat(w, 'arcDegrees', lv) : 0,
      radius: w.baseRadius ? lerpStat(w, 'baseRadius', lv) : 0,
      arcLen: w.arcLength ? lerpStat(w, 'arcLength', lv) : 0,
      // Round 3 extended stats
      orbitSpeed: w.orbitSpeed || 0,
      orbitRadius: w.orbitRadius ? lerpStat(w, 'orbitRadius', lv) : 0,
      orbitWidth: w.orbitWidth || 0,
      auraRadius: w.auraRadius ? lerpStat(w, 'auraRadius', lv) : 0,
      tickRate: w.tick || 0,
      stagger: w.stagger || 0,
      repel: w.repel || 0,
      // Round 5: evolution stats (only set on evolved weapon defs)
      stun: w.stun ? lerpStat(w, 'stun', lv) : 0,         // sweep: stun seconds
      perAllDmg: w.perAllDmg ? lerpStat(w, 'perAllDmg', lv) : 0, // solidarity: per-ally
      perAllTick: w.tick ? lerpStat(w, 'tick', lv) : 0,      // solidarity: ticks/sec
      summonInterval: w.summonInterval ? lerpStat(w, 'summonInterval', lv) : 0,
      maxAllies: w.maxAllies ? lerpStat(w, 'maxAllies', lv) : 0,
      allyLife: w.allyLife || 0,                              // 0/9999 => permanent
      allyRange: w.allyRange ? lerpStat(w, 'allyRange', lv) : 0,
      orbitCount: w.orbitCount || 0,                          // bloc: banners at once
      orbitSpeed: w.orbitSpeed || 0,
      orbitWidth: w.orbitWidth || 0,
      fireRadius: w.fireRadius ? lerpStat(w, 'fireRadius', lv) : 0, // firewall
      fireLife: w.fireLife ? lerpStat(w, 'fireLife', lv) : 0,
      fireSlow: w.slow || 0,
      splats: w.splats || 0,
      splatRadius: w.splatRadius ? lerpStat(w, 'splatRadius', lv) : 0,
      smokeRadius: w.radius ? lerpStat(w, 'radius', lv) : 0,
      smokeLife: w.life ? lerpStat(w, 'life', lv) : 0,
      slow: w.slow || 0,
      zoneLife: w.zoneLife ? lerpStat(w, 'zoneLife', lv) : 0,
      poolLife: w.poolLife ? w.poolLife + (w.poolLifeDeltaPerLevel || 0) * (lv - 1) : 0,
      knockback: w.knockback || 0,
      ticks: w.ticks || 0,
      legGap: w.legGap || 0,
      spreadRadius: w.spreadRadius ? lerpStat(w, 'spreadRadius', lv) : 0,
    };
  }

  function addWeapon(key, level) {
    const def = D.WEAPONS[key];
    if (!def) return;
    S.weapons[key] = { level: level, cooldown: 0, def: def };
    Audio.sfx('levelup');
  }

  function nearestEnemy(x, y, maxR) {
    let best = null, bestD = maxR * maxR;
    for (const e of S.enemies) {
      const d = dist2(x, y, e.x, e.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  // ---- whip: the round-1 baseball bat — a melee arc in front of the player
  function updateWhip(w, dt) {
    const st = weaponStats(w.def, w.level);
    w.cooldown -= dt;
    const near = nearestEnemy(player.x, player.y, st.reach + 20);
    if (near && w.cooldown <= 0) {
      const a = Math.atan2(near.y - player.y, near.x - player.x);
      player.facing = a;
      const arcRad = st.arcDeg * Math.PI / 180;
      let hitAny = false;
      for (const e of S.enemies) {
        const d = dist(player.x, player.y, e.x, e.y);
        if (d > st.reach + e.r) continue;
        const ang = Math.atan2(e.y - player.y, e.x - player.x);
        let diff = ang - a;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) <= arcRad / 2) {
          hitEnemy(e, st.damage, a, st.knockback, w.def.key);
          hitAny = true;
        }
      }
      w.cooldown = st.cooldown;
      S.effects.push({ kind: 'arc', t: 0, life: 0.18, x: player.x, y: player.y, a: a, reach: st.reach, arc: arcRad });
      if (hitAny) Audio.sfx('hit');
      else Audio.sfx('swing');
    }
  }

  // ===================== ROUND 5: EVOLUTION + SOLIDARITY WEAPONS =====================
  // The five evolutions each REPLACE a base weapon when the player opens a chest
  // while holding the maxed source weapon + its paired passive (see tryEvolution
  // / onChestPickup below). These updaters are selected via FAMILIES by the
  // evolved def's `family`. They mirror the structure of their base weapon so
  // every existing stat (dmg/cd multipliers, debuffs, spray area) keeps working.
  // Solidarity Bloc is NOT an evolution: it is a normal (5th-weight) weapon the
  // player can pick from level-ups; its Mass-Mobilisation evolution (mass-mob)
  // shares the same family but sets `permanent`, so allies stop expiring.

  // SWEEP (baseball-bat + steel toecaps): a very wide, fast melee arc that
  // STUNS everything it touches — the evolution of the round-1 bat.
  function updateSweep(w, dt) {
    const st = weaponStats(w.def, w.level);
    w.cooldown -= dt;
    const near = nearestEnemy(player.x, player.y, st.reach + 20);
    if (!near || w.cooldown > 0) return;
    const a = Math.atan2(near.y - player.y, near.x - player.x);
    player.facing = a;
    const arcRad = st.arcDeg * Math.PI / 180;
    let hitAny = false;
    for (const e of S.enemies) {
      const d = dist(player.x, player.y, e.x, e.y);
      if (d > st.reach + e.r) continue;
      const ang = Math.atan2(e.y - player.y, e.x - player.x);
      let diff = ang - a;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) <= arcRad / 2) {
        hitEnemy(e, st.damage, a, st.knockback, w.def.key);
        if (st.stun > 0) e.stunTimer = Math.max(e.stunTimer || 0, st.stun); // stun on hit
        hitAny = true;
      }
    }
    w.cooldown = st.cooldown;
    S.effects.push({ kind: 'arc', t: 0, life: 0.2, x: player.x, y: player.y, a: a, reach: st.reach, arc: arcRad });
    if (hitAny) Audio.sfx('hit');
    else Audio.sfx('swing');
  }

  // FIREWALL (molotov + spray paint): a burning line that marches straight out
  // in front of the player, leaving a row of long-lived fire zones in its wake.
  function updateFirewall(w, dt) {
    const st = weaponStats(w.def, w.level);
    w.cooldown -= dt;
    if (w.cooldown > 0) return;
    const a = player.facing;
    const area = S.stats.areaMult || 1;      // spray: bigger fire segments
    const segments = 7;
    const lineR = Math.max(14, st.fireRadius * area);
    for (let i = 0; i < segments; i++) {
      const d = 30 + (i / (segments - 1)) * st.range;
      const x = clamp(player.x + Math.cos(a) * d, 40, WORLD_W - 40);
      const y = clamp(player.y + Math.sin(a) * d, 40, WORLD_H - 40);
      S.zones.push({ x: x, y: y, r: lineR, life: st.fireLife, maxLife: st.fireLife,
        damage: st.damage, tick: 0, tickInterval: 0.25, kind: 'fire',
        slow: st.fireSlow, age: 0, wkey: w.def.key });
    }
    w.cooldown = st.cooldown;
    S.effects.push({ kind: 'fireline', t: 0, life: 0.3, x: player.x, y: player.y, a: a, range: st.range });
    Audio.sfx('throw');
  }

  // BLOC FORMATION (banner + affinity group): SEVERAL banners orbit the player at
  // once, all sweeping — the evolution of the single orbiting banner.
  function updateBloc(w, dt) {
    const st = weaponStats(w.def, w.level);
    if (!S.bloc) S.bloc = { angle: 0 };
    S.bloc.angle += st.orbitSpeed * dt;
    const count = Math.max(1, st.orbitCount);
    const tickAcc = (w.tickAcc || 0) + dt * st.tickRate;
    if (tickAcc < 1) { w.tickAcc = tickAcc; return; }
    w.tickAcc = tickAcc % 1;
    const hitR = st.orbitRadius + st.orbitWidth;
    let touched = false;
    for (let b = 0; b < count; b++) {
      const ang = S.bloc.angle + (Math.PI * 2 * b) / count;
      const bx = player.x + Math.cos(ang) * st.orbitRadius;
      const by = player.y + Math.sin(ang) * st.orbitRadius;
      for (const e of S.enemies) {
        if (e._bhit && e._bhit === w.def.key) continue;
        if (dist2(bx, by, e.x, e.y) < (hitR + e.r) * (hitR + e.r)) {
          const a = Math.atan2(e.y - player.y, e.x - player.x);
          hitEnemy(e, st.damage, a, st.knockback, w.def.key);
          e._bhit = w.def.key;
          touched = true;
        }
      }
    }
    if (touched) Audio.sfx('swing');
  }

  // SOUND CANNON (megaphone + adrenaline): a much larger aura that HARD-staggers
  // everything inside — the evolution of the base megaphone aura.
  function updateSoundCannon(w, dt) {
    const st = weaponStats(w.def, w.level);
    if (!S.megaphone) S.megaphone = { tick: 0 };
    S.megaphone.tick += dt;
    const period = 1 / Math.max(0.001, st.tickRate);
    if (S.megaphone.tick < period) return;
    S.megaphone.tick -= period;
    const R = st.auraRadius;
    let hit = 0;
    for (const e of S.enemies) {
      if (dist2(player.x, player.y, e.x, e.y) < (R + e.r) * (R + e.r)) {
        const a = Math.atan2(e.y - player.y, e.x - player.x);
        hitEnemy(e, st.damage, a, st.repel, w.def.key);
        if (st.stagger > 0) {
          e.stunTimer = Math.max(e.stunTimer || 0, st.stagger);  // hard stagger
          e.flash = 0.12;
        }
        hit++;
      }
    }
    if (hit > 0) Audio.sfx('hit');
  }

  // SOLIDARITY BLOC: summons allies that fight nearby enemies. Each ally has a
  // finite lifetime; the evolved MASS MOBILISATION version sets `permanent`
  // (allyLife 9999) so allies stop expiring.
  function updateSolidarity(w, dt) {
    const st = weaponStats(w.def, w.level);
    if (w.summonClock === undefined) w.summonClock = 0;
    w.summonClock += dt;
    // spawn a new ally when the interval elapses and we're under the cap
    if (w.summonClock >= st.summonInterval && S.allies.length < st.maxAllies) {
      w.summonClock = 0;
      const a = Math.random() * Math.PI * 2;
      const r = 60 + Math.random() * 80;
      const life = (w.def.permanent) ? 9999 : st.allyLife;
      S.allies.push({
        x: clamp(player.x + Math.cos(a) * r, 40, WORLD_W - 40),
        y: clamp(player.y + Math.sin(a) * r, 40, WORLD_H - 40),
        life: life, maxLife: life, r: st.allyRange ? 14 : 14,
        permanent: !!w.def.permanent, tick: Math.random(),
        dmg: st.perAllDmg, tickRate: st.perAllTick, range: st.allyRange,
      });
      Audio.sfx('levelup');
    }
    // allies: keep near the player, attack the nearest enemy, expire over time
    for (let i = S.allies.length - 1; i >= 0; i--) {
      const al = S.allies[i];
      // stay within a leash of the player (drift back when strayed too far)
      const dp = dist(player.x, player.y, al.x, al.y);
      if (dp > al.range) {
        const back = Math.atan2(player.y - al.y, player.x - al.x);
        al.x += Math.cos(back) * 90 * dt;
        al.y += Math.sin(back) * 90 * dt;
      }
      // attack: every ally has its own tick; damage nearest enemy in range
      al.tick -= dt;
      if (al.tick <= 0) {
        al.tick = 1 / Math.max(0.5, al.tickRate);
        const tgt = nearestEnemy(al.x, al.y, al.range);
        if (tgt) {
          const a = Math.atan2(tgt.y - player.y, tgt.x - player.x); // shove away from player
          hitEnemy(tgt, al.dmg, a, 60, w.def.key);
        }
      }
      // lifetime: permanent allies (mass mobilisation) never expire
      if (!al.permanent) {
        al.life -= dt;
        if (al.life <= 0) {
          S.effects.push({ kind: 'puff', t: 0, life: 0.3, x: al.x, y: al.y, r: 14 });
          S.allies.splice(i, 1);
        }
      }
    }
  }

  // ---- brick: auto-targets the nearest enemy, throws a projectile at it
  function updateBrick(w, dt) {
    const st = weaponStats(w.def, w.level);
    w.cooldown -= dt;
    if (w.cooldown > 0) return;
    const target = nearestEnemy(player.x, player.y, st.range);
    if (!target) return;
    // accuracy debuff: scatter the throw off-target
    const a = Math.atan2(target.y - player.y, target.x - player.x) + (Math.random() - 0.5) * (S.debuffAccuracy * 2.4);
    // slight overshoot so the brick reliably reaches the target's position
    const ox = target.x + Math.cos(a) * 10;
    const oy = target.y + Math.sin(a) * 10;
    // Affinity group passive: +1 brick per charge
    const shots = 1 + (S.stats.projectileBonus || 0);
    for (let s = 0; s < shots; s++) {
      const sa = a + (s - (shots - 1) / 2) * 0.09; // fan the extra bricks slightly
      S.projectiles.push({
        family: 'brick', x: player.x, y: player.y,
        vx: Math.cos(sa) * st.speed, vy: Math.sin(sa) * st.speed,
        damage: st.damage, knockback: st.knockback,
        maxDist: st.range, travelled: 0,
        wkey: w.def.key, life: 2.5,
      });
    }
    w.cooldown = st.cooldown;
    Audio.sfx('throw');
  }

  // ---- molotov: arcing lob toward nearest (or aimed); shatters into a zone
  function updateMolotov(w, dt) {
    const st = weaponStats(w.def, w.level);
    w.cooldown -= dt;
    if (w.cooldown > 0) return;
    const target = nearestEnemy(player.x, player.y, st.range);
    let tx, ty;
    if (target) { tx = target.x; ty = target.y; }
    else { tx = player.x + Math.cos(player.facing) * st.range * 0.7; ty = player.y + Math.sin(player.facing) * st.range * 0.7; }
    // clamp lobe to the weapon's range
    const d = dist(player.x, player.y, tx, ty);
    if (d > st.range) {
      const a = Math.atan2(ty - player.y, tx - player.x);
      tx = player.x + Math.cos(a) * st.range;
      ty = player.y + Math.sin(a) * st.range;
    }
    const throwDist = Math.max(40, dist(player.x, player.y, tx, ty));
    const arcH = 120 + throwDist * 0.35;
    const throwTime = throwDist / 260; // seconds in the air
    // Spray paint passive: bigger fire zones; Affinity group: extra lobs
    const fireRadius = st.radius * (S.stats.areaMult || 1);
    const lobs = 1 + (S.stats.projectileBonus || 0);
    for (let s = 0; s < lobs; s++) {
      const la = Math.atan2(ty - player.y, tx - player.x) + (s - (lobs - 1) / 2) * 0.12;
      const lx = clamp(player.x + Math.cos(la) * throwDist, 40, WORLD_W - 40);
      const ly = clamp(player.y + Math.sin(la) * throwDist, 40, WORLD_H - 40);
      S.projectiles.push({
        family: 'molotov', x: player.x, y: player.y,
        sx: player.x, sy: player.y,
        tx: lx, ty: ly,
        t: 0, throwTime: throwTime, arcH: arcH,
        damage: st.damage, ticks: st.ticks,
        radius: fireRadius, poolLife: st.poolLife,
        wkey: w.def.key,
      });
    }
    w.cooldown = st.cooldown;
    Audio.sfx('throw');
  }

  // ---- chain: thrown straight out, pulled back in; pierces on both legs
  function updateChain(w, dt) {
    const st = weaponStats(w.def, w.level);
    if (S.chain && S.chain.wkey === w.def.key) return; // already out
    w.cooldown -= dt;
    if (w.cooldown > 0) return;
    const a = player.facing;
    S.chain = {
      wkey: w.def.key,
      x: player.x, y: player.y,
      vx: Math.cos(a), vy: Math.sin(a),
      len: 0, maxLen: st.reach,
      damage: st.damage, knockback: st.knockback,
      out: true, hitOut: {}, hitBack: {},
      speed: 520, legGap: st.legGap, legTimer: 0,
    };
    w.cooldown = st.cooldown;
    Audio.sfx('chain');
  }

  // ============ ROUND 3: defensive / area weapon families ============
  // Banner: an orbiting arc that sweeps around the player, damaging and
  // knocking back whatever it touches (no cooldown gate - always sweeping).
  function updateBanner(w, dt) {
    const st = weaponStats(w.def, w.level);
    S.banner.angle += st.orbitSpeed * dt;
    const bx = player.x + Math.cos(S.banner.angle) * st.orbitRadius;
    const by = player.y + Math.sin(S.banner.angle) * st.orbitRadius;
    w.cooldown = Math.max(0, w.cooldown - dt);
    if (w.cooldown > 0) return;
    const halfArc = (st.arcLen / 2) * Math.PI / 180;
    const hitR = st.orbitWidth;
    let touched = false;
    for (const e of S.enemies) {
      const d2 = dist2(bx, by, e.x, e.y);
      if (d2 < (hitR + e.r) * (hitR + e.r)) {
        const a = Math.atan2(e.y - player.y, e.x - player.x);
        hitEnemy(e, st.damage, a, st.knockback, w.def.key);
        touched = true;
      }
    }
    if (touched) {
      w.cooldown = st.cooldown;
      S.effects.push({ kind: 'banner', t: 0, life: 0.22, x: bx, y: by, r: hitR, angle: S.banner.angle });
      Audio.sfx('swing');
    }
  }

  // Megaphone: a constant aura that deals damage on a tick, repelling and
  // staggering (stun) every enemy inside the radius. No projectiles.
  function updateMegaphone(w, dt) {
    const st = weaponStats(w.def, w.level);
    S.megaphone.tick += dt;
    const period = 1 / st.tickRate;
    if (S.megaphone.tick < period) return;
    S.megaphone.tick -= period;
    const R = st.auraRadius;
    let hit = 0;
    for (const e of S.enemies) {
      if (dist2(player.x, player.y, e.x, e.y) < (R + e.r) * (R + e.r)) {
        const a = Math.atan2(e.y - player.y, e.x - player.x);
        hitEnemy(e, st.damage, a, st.repel, w.def.key);
        if (st.stagger > 0) {
          e.stunTimer = Math.max(e.stunTimer || 0, st.stagger);
          e.flash = 0.08;
        }
        hit++;
      }
    }
    if (hit > 0) Audio.sfx('hit');
  }

  // Paint bomb: on each cooldown, drop N splatter zones at random nearby
  // positions; enemies inside are slowed and take mild damage over life.
  function updatePaint(w, dt) {
    w.cooldown = Math.max(0, w.cooldown - dt);
    if (w.cooldown > 0) return;
    const st = weaponStats(w.def, w.level);
    const area = S.stats.areaMult || 1; // Spray paint passive: bigger zones
    for (let i = 0; i < st.splats; i++) {
      const a = Math.random() * Math.PI * 2;
      const rr = 30 + Math.random() * st.range;
      const x = clamp(player.x + Math.cos(a) * rr, 40, WORLD_W - 40);
      const y = clamp(player.y + Math.sin(a) * rr, 40, WORLD_H - 40);
      S.zones.push({ x: x, y: y, r: st.splatRadius * area, life: st.zoneLife, maxLife: st.zoneLife,
        damage: st.damage, tick: 0, tickInterval: 0.3, kind: 'paint', slow: st.slow, age: 0, wkey: w.def.key });
    }
    w.cooldown = st.cooldown;
    Audio.sfx('throw');
  }

  // Smoke grenade: on each cooldown, drop a defensive zone near the player;
  // enemies inside lose their targeting (they drift, don't home in).
  function updateSmoke(w, dt) {
    w.cooldown = Math.max(0, w.cooldown - dt);
    if (w.cooldown > 0) return;
    const st = weaponStats(w.def, w.level);
    const area = S.stats.areaMult || 1; // Spray paint passive: bigger zones
    const a = Math.random() * Math.PI * 2;
    const rr = 40 + Math.random() * (st.range * 0.8);
    const x = clamp(player.x + Math.cos(a) * rr, 40, WORLD_W - 40);
    const y = clamp(player.y + Math.sin(a) * rr, 40, WORLD_H - 40);
    S.zones.push({ x: x, y: y, r: st.smokeRadius * area, life: st.smokeLife, maxLife: st.smokeLife,
      damage: 0, tick: 0, tickInterval: 1, kind: 'smoke', age: 0, wkey: w.def.key });
    w.cooldown = st.cooldown;
    Audio.sfx('throw');
  }

  const FAMILIES = {
    whip: updateWhip,
    brick: updateBrick,
    molotov: updateMolotov,
    chain: updateChain,
    banner: updateBanner,
    megaphone: updateMegaphone,
    paint: updatePaint,
    smoke: updateSmoke,
    // Round 5: five evolutions + the solidarity-bloc ally weapon
    sweep: updateSweep,
    firewall: updateFirewall,
    'bloc-formation': updateBloc,
    'sound-cannon': updateSoundCannon,
    solidarity: updateSolidarity,
  };

  function updateWeapons(dt) {
    for (const key of Object.keys(S.weapons)) {
      const w = S.weapons[key];
      const fn = FAMILIES[w.def.family];
      if (fn) fn(w, dt);
    }
  }

  // -------------------------------------------------------- projectiles
  function updateProjectiles(dt) {
    for (let i = S.projectiles.length - 1; i >= 0; i--) {
      const p = S.projectiles[i];
      if (p.family === 'brick') {
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.travelled += Math.hypot(p.vx, p.vy) * dt;
        p.life -= dt;
        let hit = null;
        for (const e of S.enemies) {
          if (dist2(p.x, p.y, e.x, e.y) < (e.r + 8) * (e.r + 8)) { hit = e; break; }
        }
        if (hit) {
          const a = Math.atan2(p.vy, p.vx);
          hitEnemy(hit, p.damage, a, p.knockback, p.wkey);
          S.effects.push({ kind: 'puff', t: 0, life: 0.3, x: p.x, y: p.y, r: 10 });
          Audio.sfx('hit');
          S.projectiles.splice(i, 1);
          continue;
        }
        if (p.life <= 0 || p.travelled > p.maxDist + 40) {
          S.effects.push({ kind: 'puff', t: 0, life: 0.3, x: p.x, y: p.y, r: 8 });
          S.projectiles.splice(i, 1);
        }
      } else if (p.family === 'molotov') {
        p.t += dt;
        const u = clamp(p.t / p.throwTime, 0, 1);
        p.x = p.sx + (p.tx - p.sx) * u;
        p.y = p.sy + (p.ty - p.sy) * u;
        p.z = Math.sin(Math.PI * u) * p.arcH; // arc height
        if (u >= 1) {
          // shatter: spawn the burning pool at the landing point
          S.zones.push({
            kind: 'molotov', x: p.tx, y: p.ty,
            r: p.radius, radius: p.radius, damage: p.damage, ticks: p.ticks,
            tick: 0, tickInterval: 1 / Math.max(1, p.ticks),
            life: p.poolLife, age: 0,
            wkey: p.wkey,
          });
          S.effects.push({ kind: 'shatter', t: 0, life: 0.35, x: p.tx, y: p.ty, r: p.radius });
          Audio.sfx('shatter');
          S.projectiles.splice(i, 1);
        }
      } else if (p.family === 'prop') {
        // enemy propaganda: flies toward the player; on impact it DEBUFFS the
        // player (weaker weapons + reduced accuracy) and deals a little damage.
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.life -= dt;
        if (dist2(p.x, p.y, player.x, player.y) < (PLAYER_R + 7) * (PLAYER_R + 7)) {
          if (player.iframes <= 0) {
            player.hp -= p.damage * (1 - S.stats.dmgResist);
            player.iframes = PLAYER_IFRAMES;
            if (window.__dmg) window.__dmg.prop += 1;
          }
          // debuff: weaken + scatter the player's weapons while it lasts
          const acc = p.debuffDmg * 0.4; // smaller than the damage debuff, capped
          S.debuffWeapon = Math.min(0.7, S.debuffWeapon + p.debuffDmg);
          S.debuffAccuracy = Math.min(0.6, S.debuffAccuracy + acc);
          S.debuffDur = Math.max(S.debuffDur, p.debuffDur);
          S.effects.push({ kind: 'puff', t: 0, life: 0.3, x: p.x, y: p.y, r: 12 });
          Audio.sfx('hurt');
          S.projectiles.splice(i, 1);
          continue;
        }
        if (p.life <= 0) S.projectiles.splice(i, 1);
      }
    }
  }

  // -------------------------------------------------------------- zones
  function updateZones(dt) {
    for (let i = S.zones.length - 1; i >= 0; i--) {
      const z = S.zones[i];
      z.age += dt;
      z.life -= dt;

      if (z.kind === 'smoke') {
        // defensive: enemies inside lose targeting for this frame (drift only)
        for (const e of S.enemies) {
          e.inSmoke = dist2(z.x, z.y, e.x, e.y) < (z.r + e.r) * (z.r + e.r);
        }
      } else {
        // molotov (burn) / paint (splatter): tick damage + paint applies slow
        z.tick += dt;
        while (z.tick >= (z.tickInterval || (1 / Math.max(1, z.ticks)))) {
          z.tick -= (z.tickInterval || (1 / Math.max(1, z.ticks)));
          for (const e of S.enemies) {
            if (dist2(z.x, z.y, e.x, e.y) < (z.r + e.r) * (z.r + e.r)) {
              const a = Math.atan2(e.y - z.y, e.x - z.x);
              hitEnemy(e, z.damage, a, 0, z.wkey);
              if (z.kind === 'paint' && z.slow > 0) {
                e.slowTimer = Math.max(e.slowTimer || 0, z.slow);
                e.flash = 0.05;
              }
            }
          }
        }
        if (z.kind === 'paint' && Math.random() < 0.25) {
          S.effects.push({ kind: 'puff', t: 0, life: 0.3, x: z.x + rand(-z.r, z.r) * 0.6, y: z.y + rand(-z.r, z.r) * 0.6, r: rand(4, 9) });
        }
        if (z.kind === 'molotov' && Math.random() < 0.3) {
          S.effects.push({ kind: 'flame', t: 0, life: 0.25, x: z.x + rand(-z.r, z.r) * 0.6, y: z.y + rand(-z.r, z.r) * 0.6, r: rand(4, 9) });
        }
      }
      if (z.life <= 0) S.zones.splice(i, 1);
    }
  }

  // --------------------------------------------------------------- chain
  function updateChainProj(dt) {
    const c = S.chain;
    if (!c) return;
    // extend or retract
    const dir = c.out ? 1 : -1;
    c.x = player.x + c.vx * c.len;
    c.y = player.y + c.vy * c.len;
    c.len += c.speed * dt * dir;
    // hit enemies on whichever leg we're currently on
    const leg = c.out ? c.hitOut : c.hitBack;
    const hitR = 12;
    for (const e of S.enemies) {
      if (leg[e.id]) continue;
      // distance from the enemy to the chain segment
      const t = clamp(((e.x - player.x) * c.vx + (e.y - player.y) * c.vy), 0, c.len);
      const px = player.x + c.vx * t, py = player.y + c.vy * t;
      if (dist2(e.x, e.y, px, py) < (e.r + hitR) * (e.r + hitR)) {
        const a = c.out ? Math.atan2(c.vy, c.vx) : Math.atan2(-c.vy, -c.vx);
        hitEnemy(e, c.damage, a, c.knockback, c.wkey);
        leg[e.id] = true;
      }
    }
    // transition: fully out -> legGap pause -> retract
    if (c.out && c.len >= c.maxLen) {
      c.legTimer += dt;
      if (c.legTimer >= c.legGap) { c.out = false; c.legTimer = 0; }
    } else if (!c.out) {
      c.legTimer += dt;
      if (c.len <= 0) { S.chain = null; return; }
    }
  }

  // --------------------------------------------------------------- enemies
  const SPAWN_FLOOR_BASE = 5;   // minimum live field so the screen never empties
  const SPAWN_FLOOR_STEP = 0.5; // floor grows with wave index (rising density)
  const MAX_ENEMIES = 55;       // hard cap: keeps a multi-minute run bounded
  let enemyId = 0;

  // weighted enemy pick from a wave's `comp` table (relative weights)
  function pickEnemyType(comp) {
    const items = [];
    for (const key of Object.keys(comp)) {
      const c = comp[key];
      if (c <= 0) continue;
      items.push({ key: key, weight: c });
    }
    if (!items.length) return 'skinhead';
    const pick = weightedPick(items);
    return pick.key;
  }

  function spawnEnemy(kind, x, y) {
    const def = D.ENEMIES[kind];
    if (!def) return;
    if (S.enemies.length >= MAX_ENEMIES) return; // hard cap: no spawn path overflows
    if (x === undefined || y === undefined) {
      if (def.kettle) {
        // blockade: spawn in the middle range, close enough to matter
        const a = rand(0, Math.PI * 2);
        const r = rand(140, 240);
        x = clamp(player.x + Math.cos(a) * r, 40, WORLD_W - 40);
        y = clamp(player.y + Math.sin(a) * r, 40, WORLD_H - 40);
      } else {
        const a = rand(0, Math.PI * 2);
        const r = Math.max(WORLD_W, WORLD_H) * 0.62;
        x = clamp(player.x + Math.cos(a) * r, 20, WORLD_W - 20);
        y = clamp(player.y + Math.sin(a) * r, 20, WORLD_H - 20);
      }
    }
    const hpMul = S.waveDef.hpMul;
    const speedMul = S.waveDef.speedMul;
    // ---- Round 5: occasionally upgrade a spawn into an ELITE (drops chests) ----
    // Never applied to the already-bulky formations (troll swarm / torchbearer
    // line) to keep their positioning code simple.
    let eHPMul = 1, eSpeedMul = 1, eRadMul = 1, eDmgMul = 1, eXPMul = 1;
    let isElite = false;
    if (S.wave.index >= D.ELITE.fromWave && !def.kettle && kind !== 'troll' &&
        Math.random() < D.ELITE.chance) {
      isElite = true;
      eHPMul = D.ELITE.hpMul;
      eSpeedMul = D.ELITE.speedMul;
      eRadMul = D.ELITE.radiusMul;
      eDmgMul = D.ELITE.damageMul;
      eXPMul = D.ELITE.xpMul;
    }
    S.enemies.push({
      id: ++enemyId,
      kind: kind,
      elite: isElite,
      x: x, y: y,
      baseX: x, baseY: y,   // kettle anchors here (blockade never drifts)
      hp: def.hp * hpMul * eHPMul, maxhp: def.hp * hpMul * eHPMul,
      speed: def.speed * speedMul * eSpeedMul,
      r: def.radius * eRadMul,
      dmg: def.damage * eDmgMul,
      xp: def.xp * eXPMul,
      hitCD: 0,
      contactCD: 0,
      // torchbearer formation state
      march: !!def.march,
      formSlot: 0,
      // troll swarm state
      swarm: !!def.swarm,
      // ---- ROUND 3 behaviour state ----
      suit: !!def.suit,          // tanky, buffs nearby, no own attack
      ranged: !!def.ranged,      // propagandist: fires debuff projectiles
      kettle: !!def.kettle,      // blockade: blocks player movement
      buffRadius: def.buff ? def.buff.radius : 0,
      buffDmg: def.buff ? def.buff.dmg : 1,
      buffSpeed: def.buff ? def.buff.speed : 1,
      fireCD: def.fireCD || 0,
      fireRange: def.fireRange || 0,
      projSpeed: def.projSpeed || 0,
      projDmg: def.projDmg || 0,
      debuffDmg: def.debuffDmg || 0,
      debuffDur: def.debuffDur || 0,
      // per-frame status flags (set by zones / weapons)
      stunTimer: 0, slowTimer: 0, inSmoke: false,
      flash: 0,
    });
  }

  function updateWave(dt) {
    const w = S.wave;
    const def = D.WAVES[Math.min(w.index - 1, D.WAVES.length - 1)];
    S.waveDef = def; // stash for spawners this frame

    // breathing cycle: a one-shot burst at the start of each wave, then a steady trickle
    if (w.burstPending) {
      w.burstPending = false;
      w.burstLeft = def.burst;
      w.spawnClock = 0;
    }
    w.spawnClock += dt;
    if (w.burstLeft > 0 && w.spawnClock >= 0.18) {
      w.spawnClock = 0;
      w.burstLeft--;
      for (let i = 0; i < 3; i++) {
        const kind = pickEnemyType(def.comp);
        spawnEnemy(kind);
      }
    }
    // steady trickle
    if (w.spawnClock >= def.interval) {
      w.spawnClock = 0;
      const kind = pickEnemyType(def.comp);
      if (kind === 'troll' && D.ENEMIES.troll.swarm) {
        const a = rand(0, Math.PI * 2);
        const r = Math.max(WORLD_W, WORLD_H) * 0.6;
        const bx = clamp(player.x + Math.cos(a) * r, 20, WORLD_W - 20);
        const by = clamp(player.y + Math.sin(a) * r, 20, WORLD_H - 20);
        for (let i = 0; i < D.ENEMIES.troll.swarmCount; i++) {
          spawnEnemy('troll', bx + rand(-24, 24), by + rand(-24, 24));
        }
      } else if (kind === 'torchbearer' && D.ENEMIES.torchbearer.march) {
        const a = rand(0, Math.PI * 2);
        const r = Math.max(WORLD_W, WORLD_H) * 0.6;
        const bx = clamp(player.x + Math.cos(a) * r, 20, WORLD_W - 20);
        const by = clamp(player.y + Math.sin(a) * r, 20, WORLD_H - 20);
        const la = rand(0, Math.PI * 2);
        for (let i = 0; i < 4; i++) {
          spawnEnemy('torchbearer', bx + Math.cos(la) * i * 26, by + Math.sin(la) * i * 26);
        }
      } else {
        spawnEnemy(kind);
      }
    }
    // advance the wave on a fixed timer (classic survivor rhythm, rising difficulty)
    w.timer += dt;
    if (!w.burstPending && w.burstLeft <= 0 && w.timer >= def.duration) {
      w.timer = 0;
      w.index = Math.min(D.WAVES.length, w.index + 1);
      const next = D.WAVES[w.index - 1];
      w.burstPending = true;
      w.burstLeft = next.burst;
      w.spawnClock = 0;
      S.effects.push({ kind: 'banner', t: 0, life: 1.6, text: 'WAVE ' + w.index });
      Audio.sfx('wave');
    }
  }

  // hitEnemy is shared by every weapon family (melee, projectile, zone, chain)
  function hitEnemy(e, damage, angle, knockback, srcKey) {
    if (e.hp <= 0) return;
    e.hp -= damage;
    if (e.hitCD <= 0) {
      if (knockback) {
        e.x += Math.cos(angle) * (knockback * 0.06);
        e.y += Math.sin(angle) * (knockback * 0.06);
        e.hitCD = 0.12;
      }
      S.shake = Math.min(8, S.shake + 1.5);
    }
    if (e.hp <= 0) killEnemy(e);
  }

  function killEnemy(e) {
    const idx = S.enemies.indexOf(e);
    if (idx === -1) return;
    S.enemies.splice(idx, 1);
    S.kills++;
    gainXP(e.xp, e.x, e.y);
    S.effects.push({ kind: 'puff', t: 0, life: 0.4, x: e.x, y: e.y, r: e.r });
    Audio.sfx('kill');
  }

  // ------------------------------------------------------------------- xp
  function gainXP(amount, x, y) {
    S.pickups.push({ kind: 'xp', x: x + rand(-6, 6), y: y + rand(-6, 6), v: Math.round(amount * XP_MULT), t: 0, life: 12 });
  }

  function updatePickups(dt) {
    for (let i = S.pickups.length - 1; i >= 0; i--) {
      const p = S.pickups[i];
      p.t += dt;
      p.life -= dt;
      if (p.life <= 0) { S.pickups.splice(i, 1); continue; }
      // magnet: pull nearby XP toward the player
      const d2 = dist2(p.x, p.y, player.x, player.y);
      if (d2 < MAGNET_R2) {
        const d = Math.sqrt(d2) || 1;
        const pull = 320 * dt;
        p.x += ((player.x - p.x) / d) * pull;
        p.y += ((player.y - p.y) / d) * pull;
      }
      if (d2 < (PLAYER_R + 8) * (PLAYER_R + 8)) {
        S.xp += p.v;
        if (window.__dmg) window.__dmg.xp += p.v;
        S.pickups.splice(i, 1);
        Audio.sfx('pickup');
      }
    }
    // level-ups
    while (S.level < D.XP_PER_LEVEL.length - 1 && S.xp >= D.XP_PER_LEVEL[S.level]) {
      S.xp -= D.XP_PER_LEVEL[S.level];
      S.level++;
      S.levelFlash = 1.2;
      Audio.sfx('levelup');
      onLevelUp();
    }
  }

  // -------------------------------------------------- level-up: 3 choices
  // Pauses the run and offers THREE upgrade choices drawn from a weight
  // table: a new weapon (not yet owned) or +1 level to an owned weapon.
  // Autoplay picks the highest-weight option after a short linger; a human
  // presses 1/2/3 or taps a panel.
  function buildUpgradeChoices() {
    // In autoplay, boost the base weights of new weapons (defensive / area) so the
    // scripted bot builds a more capable loadout faster; humans see the base table.
    const newBoost = autoplayWanted ? 1.25 : 1;
    const items = [];
    for (const key of Object.keys(D.WEAPONS)) {
      const def = D.WEAPONS[key];
      const owned = S.weapons[key];
      if (owned) {
        if (owned.level < MAX_WEAPON_LEVEL) {
          items.push({ kind: 'level', key: key, name: def.name, level: owned.level + 1, weight: def.weight });
        }
      } else {
        items.push({ kind: 'new', key: key, name: def.name, level: 1, weight: def.weight * newBoost });
      }
    }
    // non-weapon extras (medkit etc.) join the same offer
    for (const ex of D.EXTRA_UPGRADES) {
      items.push({ kind: ex.kind, key: ex.key, name: ex.name, level: 0, weight: ex.weight });
    }
    // shuffle + pick three distinct items by weight (no repeats)
    const chosen = [];
    const pool = items.slice();
    while (chosen.length < 3 && pool.length) {
      const pick = weightedPick(pool);
      const idx = pool.indexOf(pick);
      pool.splice(idx, 1);
      chosen.push(pick);
    }
    return chosen;
  }

  function onLevelUp() {
    S.upgradeChoices = buildUpgradeChoices();
    S.upgradePending = true;
    S.upgradeTimer = UPGRADE_PICK_DELAY;
  }

  // Autoplay pick: a survival-aware policy (NOT the generic weighted table).
  // Human players still use buildUpgradeChoices' neutral weights; only the
  // scripted bot gets this logic so it actually builds a survivable loadout:
  // heal when hurt, buy vitals/armor while scarce, and level owned weapons
  // over new ones (new weapons only up to the cap, and never when low HP).
  function autoplayPick(choices) {
    const hpFrac = player.hp / player.maxhp;
    const pool = choices.slice();
    const find = (k) => pool.find((c) => c.kind === k);
    const pickOne = (k) => {
      const c = find(k);
      if (c) { applyUpgradeChoice(c); return true; }
      return false;
    };
    // R5-aware caps: survivability + combat passives. The bot used to die to
    // contact damage while starving on [vitals, speed] only, so now it actively
    // acquires armor/mask (dmg resist + slower acquire) and the combat passives
    // (toecaps/adrenaline/group/spray) alongside its weapons.
    const passCap = {
      vitals: 5, armor: 3, speed: 2,
      toecaps: 3, shoes: 2, mask: 3, group: 3, adrenaline: 3, spray: 3,
    };
    // Priority order: survivability first (armor/mask cut the contact damage
    // that killed the bot), then damage/cooldown, then projectile/area, then
    // speed last. `bestPassive` returns the highest-priority still-available
    // passive the bot has not maxed.
    const PASS_PRIORITY = ['armor', 'mask', 'vitals', 'toecaps', 'adrenaline', 'group', 'spray', 'speed', 'shoes'];
    const bestPassive = () => {
      for (const k of PASS_PRIORITY) {
        if (passCap[k] && (S.passives[k] || 0) < passCap[k]) {
          const c = find(k);
          if (c) return c;
        }
      }
      return null;
    };
    // 1) Heal when hurt: medkit first, then raise max HP / cut contact damage.
    if (hpFrac < 0.45) {
      if (pickOne('medkit')) return;
      if (pickOne('vitals')) return;
      if (pickOne('armor')) return;
      if (pickOne('mask')) return;
    }
    const weaponCount = Object.keys(S.weapons).length;
    // 2) Survivability first once a couple of weapons are up: take the best
    //    available passive before spending on yet another new weapon.
    if (weaponCount >= 2) {
      const p = bestPassive();
      if (p) { applyUpgradeChoice(p); return; }
    }
    // 3) Build the loadout: new weapon only if it is a real damage dealer.
    const MIN_PICK_SCORE = 8;
    if (weaponCount < 4) {
      const news = pool.filter((c) => c.kind === 'new' && ((D.WEAPONS[c.key] || {}).pickScore || 0) >= MIN_PICK_SCORE);
      if (news.length) {
        news.sort((a, b) => ((D.WEAPONS[b.key] || {}).pickScore || 0) - ((D.WEAPONS[a.key] || {}).pickScore || 0));
        applyUpgradeChoice(news[0]);
        return;
      }
    }
    // 4) Level the highest-level owned weapon (primary damage investment),
    //    but once the loadout is complete, alternate with passives so HP and
    //    resist keep growing instead of piling onto one weapon.
    const owned = pool.filter((c) => c.kind === 'level');
    if (owned.length) {
      if (weaponCount >= 4 && Math.random() < 0.5) {
        const p = bestPassive();
        if (p) { applyUpgradeChoice(p); return; }
      }
      owned.sort((a, b) => (b.level || 0) - (a.level || 0));
      applyUpgradeChoice(owned[0]);
      return;
    }
    // 5) Fallback: survivability passive, then medkit, then anything.
    const p = bestPassive();
    if (p) { applyUpgradeChoice(p); return; }
    if (pickOne('medkit')) return;
    applyUpgradeChoice(choices[0]);
  }

  function applyUpgradeChoice(choice) {
    if (!choice) return;
    if (choice.kind === 'new') addWeapon(choice.key, 1);
    else if (choice.kind === 'level') {
      const w = S.weapons[choice.key];
      if (w) w.level = Math.min(MAX_WEAPON_LEVEL, w.level + 1);
    } else if (choice.kind === 'medkit') {
      player.hp = Math.min(player.maxhp, player.hp + 100);
    } else if (choice.kind === 'vitals') {
      player.maxhp += 40;
      player.hp += 40;
      S.passives.vitals = (S.passives.vitals || 0) + 1;
    } else if (choice.kind === 'armor') {
      S.stats.dmgResist = Math.min(0.7, S.stats.dmgResist + 0.2);
      S.passives.armor = (S.passives.armor || 0) + 1;
    } else if (choice.kind === 'speed') {
      S.stats.speedMult = Math.min(1.9, S.stats.speedMult * 1.18);
      S.passives.speed = (S.passives.speed || 0) + 1;
    }
    // ---- Round 5 passives ----
    else if (choice.kind === 'toecaps') {
      // Steel toecaps: +18% damage to every weapon
      S.stats.dmgMult *= 1.18;
      S.passives.toecaps = (S.passives.toecaps || 0) + 1;
    } else if (choice.kind === 'shoes') {
      // Running shoes: +15% move speed
      S.stats.speedMult = Math.min(2.3, S.stats.speedMult * 1.15);
      S.passives.shoes = (S.passives.shoes || 0) + 1;
    } else if (choice.kind === 'mask') {
      // Black bloc mask: +10% contact resist; enemies acquire ~12% slower
      S.stats.dmgResist = Math.min(0.8, S.stats.dmgResist + 0.1);
      S.stats.acquireMult = Math.min(0.4, S.stats.acquireMult * 0.88);
      S.passives.mask = (S.passives.mask || 0) + 1;
    } else if (choice.kind === 'group') {
      // Affinity group: +1 projectile to projectile weapons
      S.stats.projectileBonus += 1;
      S.passives.group = (S.passives.group || 0) + 1;
    } else if (choice.kind === 'adrenaline') {
      // Adrenaline: -12% cooldown on every weapon
      S.stats.cdMult = Math.max(0.4, S.stats.cdMult * 0.88);
      S.passives.adrenaline = (S.passives.adrenaline || 0) + 1;
    } else if (choice.kind === 'spray') {
      // Spray paint: +20% area to zone weapons
      S.stats.areaMult *= 1.2;
      S.passives.spray = (S.passives.spray || 0) + 1;
    }
    S.upgradePending = false;
    S.upgradeChoices = [];
    S.upgradeTimer = 0;
    Audio.sfx('levelup');
  }

  // ------------------------------------------------------- enemies update
  function updateEnemies(dt) {
    // ---- pass 0: reset per-frame status flags
    for (const e of S.enemies) {
      e.inSmoke = false;
    }
    // smoke zones: enemies inside lose targeting (wander, can't see the player)
    for (const z of S.zones) {
      if (z.kind !== 'smoke') continue;
      for (const e of S.enemies) {
        if (dist2(e.x, e.y, z.x, z.y) < (z.r + e.r) * (z.r + e.r)) e.inSmoke = true;
      }
    }
    // ---- pass 1: suits' buff aura (stronger + faster nearby enemies)
    const buffs = []; // precomputed for pass 2
    for (const s of S.enemies) {
      if (s.suit) buffs.push({ x: s.x, y: s.y, r: s.buffRadius, dmg: s.buffDmg, spd: s.buffSpeed });
    }
    for (const e of S.enemies) {
      let dMult = 1, sMult = 1;
      for (const b of buffs) {
        if (dist2(e.x, e.y, b.x, b.y) < (b.r + e.r) * (b.r + e.r)) {
          dMult = Math.max(dMult, b.dmg);
          sMult = Math.max(sMult, b.spd);
        }
      }
      e.dmgNow = e.dmg * dMult;
      e.spdNow = e.speed * sMult;
      if (e.stunTimer > 0) e.stunTimer -= dt;
      if (e.slowTimer > 0) e.slowTimer -= dt;
    }
    // ---- pass 2: move + act
    for (const e of S.enemies) {
      e.hitCD -= dt;
      e.contactCD -= dt;
      let vx = 0, vy = 0;
      if (e.kettle) {
        // blockade: completely static, constrains movement via collision
        e.x = e.baseX; e.y = e.baseY;
      } else if (e.stunTimer > 0) {
        vx = 0; vy = 0; // staggered in place
      } else if (e.inSmoke) {
        // lost targeting: drift away from the player, no aim
        const a = Math.atan2(e.y - player.y, e.x - player.x);
        vx = Math.cos(a) * e.spdNow * 0.5;
        vy = Math.sin(a) * e.spdNow * 0.5;
      } else if (e.march) {
        // torchbearers hold formation: they move slowly and, once close,
        // keep a fixed offset around the player instead of all clumping on it
        const a = Math.atan2(player.y - e.y, player.x - e.x);
        const hold = (e.id % 5) * 0.5; // per-enemy angular slot
        const dirA = a + hold;
        const d = dist(e.x, e.y, player.x, player.y);
        const radial = (d - 60) * 1.4;
        vx = Math.cos(dirA) * e.spdNow * 0.6 + Math.cos(a) * radial * 0.02;
        vy = Math.sin(dirA) * e.spdNow * 0.6 + Math.sin(a) * radial * 0.02;
      } else {
        // Black bloc mask: enemies acquire (home in on) the player less often.
        // acquireMult < 1 gives each normal enemy a chance to drift instead of
        // aiming straight at the player this frame, easing contact pressure.
        const acquire = Math.random() > (1 - (S.stats.acquireMult || 1)) * 0.55;
        if (acquire) {
          const a = Math.atan2(player.y - e.y, player.x - e.x);
          vx = Math.cos(a) * e.spdNow;
          vy = Math.sin(a) * e.spdNow;
        } else {
          const a = Math.atan2(player.y - e.y, player.x - e.x) + 1.4; // loose orbit
          vx = Math.cos(a) * e.spdNow * 0.6;
          vy = Math.sin(a) * e.spdNow * 0.6;
        }
      }
      if (e.slowTimer > 0) { vx *= 0.4; vy *= 0.4; }
      e.x += vx * dt;
      e.y += vy * dt;
      // propagandist: ranged, keeps distance and fires debuff projectiles
      if (e.ranged && !e.kettle) {
        e.fireCD -= dt;
        const dp = dist(e.x, e.y, player.x, player.y);
        if (dp < e.fireRange && e.fireCD <= 0 && !e.inSmoke) {
          const a = Math.atan2(player.y - e.y, player.x - e.x);
          S.projectiles.push({
            family: 'prop', x: e.x, y: e.y,
            vx: Math.cos(a) * e.projSpeed, vy: Math.sin(a) * e.projSpeed,
            damage: e.projDmg, debuffDmg: e.debuffDmg, debuffDur: e.debuffDur,
            wkey: 'prop', life: 2.5,
          });
          e.fireCD = 1.6;
          Audio.sfx('throw');
        }
        // keep the firing distance: step back if the player is too close
        if (dp < e.fireRange * 0.45) {
          const a = Math.atan2(e.y - player.y, e.x - player.x);
          e.x += Math.cos(a) * e.spdNow * dt;
          e.y += Math.sin(a) * e.spdNow * dt;
        }
      }
      // contact damage (suits deal nothing; kettles thump if you lean on them)
      if (e.dmgNow > 0 && e.contactCD <= 0 &&
          dist2(e.x, e.y, player.x, player.y) < (e.r + PLAYER_R) * (e.r + PLAYER_R) &&
          player.iframes <= 0) {
        player.hp -= e.dmgNow * (1 - S.stats.dmgResist);
        player.iframes = PLAYER_IFRAMES;
        e.contactCD = 0.8;
        if (window.__dmg) window.__dmg.contact += 1;
        S.shake = Math.min(10, S.shake + 4);
        Audio.sfx('hurt');
      }
    }
    // ---- pass 3: soft separation so swarms don't perfectly stack (kettles pin)
    for (const e of S.enemies) {
      if (e.kettle) continue;
      for (const o of S.enemies) {
        if (o === e) continue;
        const d2 = dist2(e.x, e.y, o.x, o.y);
        const minD = e.r + o.r;
        if (d2 < minD * minD && d2 > 0.001) {
          const d = Math.sqrt(d2);
          const push = (minD - d) * 0.5;
          const ax = (e.x - o.x) / d, ay = (e.y - o.y) / d;
          if (o.kettle) {
            // kettles are immovable: only the other enemy gets pushed
            e.x += ax * push * 2;
            e.y += ay * push * 2;
          } else {
            e.x += ax * push;
            e.y += ay * push;
          }
        }
      }
    }
    // cull dead / far enemies
    for (let i = S.enemies.length - 1; i >= 0; i--) {
      const e = S.enemies[i];
      if (e.hp <= 0) { killEnemy(e); continue; }
      const d2 = dist2(e.x, e.y, player.x, player.y);
      if (d2 > (Math.max(WORLD_W, WORLD_H) * 1.3) ** 2) S.enemies.splice(i, 1);
    }
  }

  // ---------------------------------------------------------------- player
  function updatePlayer(dt) {
    // Round 2: while the level-up menu is up, the player can't move.
    if (S.upgradePending) return;
    // Round 3: decay active player debuffs (propagandist: weak + inaccurate)
    if (S.debuffDur > 0) {
      S.debuffDur -= dt;
      if (S.debuffDur <= 0) { S.debuffWeapon = 0; S.debuffAccuracy = 0; }
    }
    applyKeyboard();
    const sp = PLAYER_SPEED * S.stats.speedMult;
    player.x += moveVec.x * sp * dt;
    player.y += moveVec.y * sp * dt;
    player.x = clamp(player.x, PLAYER_R, WORLD_W - PLAYER_R);
    player.y = clamp(player.y, PLAYER_R, WORLD_H - PLAYER_R);
    // kettles are blockades: physically push the player out of them
    for (const e of S.enemies) {
      if (!e.kettle) continue;
      const minD = e.r + PLAYER_R;
      const dx = player.x - e.x, dy = player.y - e.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < minD * minD) {
        const d = Math.sqrt(d2) || 0.001;
        const push = (minD - d);
        player.x += (dx / d) * push;
        player.y += (dy / d) * push;
        player.x = clamp(player.x, PLAYER_R, WORLD_W - PLAYER_R);
        player.y = clamp(player.y, PLAYER_R, WORLD_H - PLAYER_R);
      }
    }
    if (moveVec.x || moveVec.y) {
      player.facing = Math.atan2(moveVec.y, moveVec.x);
    }
    player.iframes = Math.max(0, player.iframes - dt);
    if (player.hp <= 0 && S.alive) {
      S.alive = false;
      S.ended = 'death';
      S.mode = 'ended';
      Audio.stop();
      Audio.sfx('death');
    }
  }

  // --------------------------------------------------------------- autoplay
  // Scripted policy used when ?autoplay=1: kite away from the densest
  // cluster, favour ranged weapons, and (Round 2) let the level-up menu
  // resolve itself by weight after a short linger.
  let autoTurn = 0, autoTimer = 0;
  function autoplayDir() {
    // find the nearest enemy cluster by density within a radius
    let cx = 0, cy = 0, n = 0;
    for (const e of S.enemies) {
      if (dist2(e.x, e.y, player.x, player.y) < 260 * 260) { cx += e.x; cy += e.y; n++; }
    }
    if (!n) return { x: 0, y: 0 };
    cx /= n; cy /= n;
    const away = Math.atan2(player.y - cy, player.x - cx);
    return { x: Math.cos(away), y: Math.sin(away) };
  }

  // --------------------------------------------------------------- effects
  function updateEffects(dt) {
    for (let i = S.effects.length - 1; i >= 0; i--) {
      const f = S.effects[i];
      f.t += dt;
      if (f.t >= f.life) S.effects.splice(i, 1);
    }
    S.shake = Math.max(0, S.shake - dt * 30);
    S.levelFlash = Math.max(0, S.levelFlash - dt);
  }

  // ------------------------------------------------------------- main update
  function update(dt) {
    if (S.mode !== 'running') {
      if (S.mode === 'title' && autoplayWanted) {
        autoplayTimer += dt;
        if (autoplayTimer >= AUTOSTART_DELAY) startRun();
      }
      updateEffects(dt);
      return;
    }

    S.elapsed += dt;

    // autoplay resolves its own level-up choice with a survival-aware policy
    if (S.upgradePending && S.autoplay) {
      S.upgradeTimer -= dt;
      if (S.upgradeTimer <= 0 && S.upgradeChoices.length) {
        autoplayPick(S.upgradeChoices);
      }
    }

    // while the menu is up, freeze the simulation (but still run effects)
    if (S.upgradePending) {
      updateEffects(dt);
      return;
    }

    updateWave(dt);
    updatePlayer(dt);
    updateWeapons(dt);
    updateProjectiles(dt);
    updateZones(dt);
    updateChainProj(dt);
    updateEnemies(dt);
    updatePickups(dt);
    updateEffects(dt);
    if (S.mode === 'running' && !S.alive) {
      // player died mid-step; endRun is handled in updatePlayer
    }
  }

  // ---------------------------------------------------------------- render
  function render() {
    ctx.clearRect(0, 0, VIEW_W, viewH);
    if (S.mode === 'title') { drawTitle(); return; }
    if (S.mode === 'ended') { drawWorld(); drawHUD(); drawEnd(); return; }

    drawWorld();
    drawHUD();
    if (S.upgradePending) drawUpgradeMenu();
  }

  function drawWorld() {
    ctx.save();
    // camera: centre on player, shake offset
    const shx = (Math.random() - 0.5) * S.shake;
    const shy = (Math.random() - 0.5) * S.shake;
    ctx.translate((VIEW_W / 2) - (player.x + shx), 0);

    // ground
    const top = player.y - (viewH / 2) + (Math.random() - 0.5) * S.shake;
    drawGround(top);

    // fire zones (under everything)
    for (const z of S.zones) drawZone(z);
    // xp pickups
    for (const p of S.pickups) drawPickup(p);
    // enemies
    for (const e of S.enemies) drawEnemy(e);
    // projectiles (bricks / molotovs in the air)
    for (const p of S.projectiles) drawProjectile(p);
    // chain (out and back)
    if (S.chain) drawChain(S.chain);
    // player-attached auras (megaphone ring + orbiting banner)
    drawPlayerAuras();
    // player
    drawPlayer();
    // top-layer effects
    for (const f of S.effects) drawEffect(f);

    ctx.restore();
  }

  function drawGround(top) {
    // concrete pavement: a grid of faint seams that scrolls with the player
    const gx0 = Math.floor((player.x - VIEW_W / 2) / 64) * 64;
    const gy0 = Math.floor(top / 64) * 64;
    ctx.fillStyle = '#15161c';
    ctx.fillRect(-VIEW_W / 2 - 20, top - 20, VIEW_W + 40, viewH + 40);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let gx = gx0; gx < player.x + VIEW_W / 2 + 64; gx += 64) {
      ctx.beginPath(); ctx.moveTo(gx, top - 20); ctx.lineTo(gx, top + viewH + 20); ctx.stroke();
    }
    for (let gy = gy0; gy < top + viewH + 64; gy += 64) {
      ctx.beginPath(); ctx.moveTo(player.x - VIEW_W / 2 - 20, gy); ctx.lineTo(player.x + VIEW_W / 2 + 20, gy); ctx.stroke();
    }
    // a couple of static graffiti marks for flavour (deterministic from pos)
    ctx.fillStyle = 'rgba(210,31,46,0.10)';
    ctx.fillRect(player.x - 180, player.y - 120, 70, 70);
  }

  function drawEnemy(e) {
    const def = D.ENEMIES[e.kind];
    const col = def.color, acc = def.accent;
    ctx.save();
    ctx.translate(e.x, e.y);
    if (e.kind === 'troll') {
      // tiny fast brute: little body, two fists, jagged mouth
      ctx.fillStyle = acc;
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, e.r - 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = acc;
      ctx.beginPath(); ctx.arc(-e.r * 0.5, e.r * 0.4, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(e.r * 0.5, e.r * 0.4, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff5555';
      ctx.fillRect(-e.r * 0.4, e.r * 0.1, e.r * 0.8, 2);
    } else if (e.kind === 'torchbearer') {
      // slow marcher: hooded figure + a lit torch held in front
      ctx.fillStyle = acc;
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, e.r - 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = acc;
      ctx.beginPath(); ctx.arc(0, -e.r * 0.3, e.r * 0.55, 0, Math.PI * 2); ctx.fill(); // hood
      // torch: pole + flickering flame
      const tx = e.r * 0.7, ty = e.r * 0.3;
      ctx.strokeStyle = '#4a2f14'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(tx, ty); ctx.stroke();
      const fl = 6 + 3 * Math.sin(e.id * 3 + S.elapsed * 14);
      const g = ctx.createRadialGradient(tx, ty, 1, tx, ty, fl);
      g.addColorStop(0, 'rgba(255,210,90,0.95)');
      g.addColorStop(0.5, 'rgba(255,120,30,0.7)');
      g.addColorStop(1, 'rgba(255,60,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(tx, ty, fl, 0, Math.PI * 2); ctx.fill();
    } else if (e.kind === 'suit') {
      // Round 3: the Suit — a hulking suit-and-tie enforcer that buffs nearby
      // enemies. Tanky, no attack of its own. Pulsing buff aura around it.
      const aura = 8 + 2 * Math.sin(S.elapsed * 4 + e.id);
      ctx.fillStyle = 'rgba(150,40,200,' + (0.18 * (1 - aura / 10) + 0.2).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(0, 0, e.r + aura, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = acc;
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, e.r - 2, 0, Math.PI * 2); ctx.fill();
      // lapels + white shirt + red tie
      ctx.fillStyle = '#e8e8ee';
      ctx.beginPath();
      ctx.moveTo(0, -e.r * 0.4);
      ctx.lineTo(-e.r * 0.35, e.r * 0.5);
      ctx.lineTo(0, e.r * 0.2);
      ctx.lineTo(e.r * 0.35, e.r * 0.5);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c81e2e';
      ctx.beginPath();
      ctx.moveTo(0, -e.r * 0.2);
      ctx.lineTo(-2.5, e.r * 0.3);
      ctx.lineTo(0, e.r * 0.5);
      ctx.lineTo(2.5, e.r * 0.3);
      ctx.closePath(); ctx.fill();
      // wide shoulders
      ctx.fillStyle = acc;
      ctx.beginPath(); ctx.arc(-e.r * 0.7, -e.r * 0.2, e.r * 0.35, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(e.r * 0.7, -e.r * 0.2, e.r * 0.35, 0, Math.PI * 2); ctx.fill();
    } else if (e.kind === 'propagandist') {
      // Round 3: the Propagandist — ranged, fires debuff leaflets. Hood + a
      // handheld megaphone pointed at the player.
      ctx.fillStyle = acc;
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, e.r - 2.5, 0, Math.PI * 2); ctx.fill();
      // hood
      ctx.fillStyle = acc;
      ctx.beginPath(); ctx.arc(0, -e.r * 0.3, e.r * 0.5, 0, Math.PI * 2); ctx.fill();
      // megaphone cone aimed at the player
      const ang = e.aim || 0;
      ctx.save();
      ctx.rotate(ang);
      ctx.fillStyle = '#d9d9dd';
      ctx.beginPath();
      ctx.moveTo(e.r * 0.3, -3);
      ctx.lineTo(e.r * 1.4, -7);
      ctx.lineTo(e.r * 1.4, 7);
      ctx.lineTo(e.r * 0.3, 3);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c81e2e';
      ctx.fillRect(e.r * 1.35, -7, 3, 14);
      ctx.restore();
    } else if (e.kind === 'kettle') {
      // Round 3: the Kettle — a static blockade (enamel kettle) that the player
      // cannot pass through. Round body + spout + lid knob + steam.
      const wob = Math.sin(S.elapsed * 3 + e.id);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(0, e.r * 0.7, e.r * 0.9, e.r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = acc;
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, e.r - 2, 0, Math.PI * 2); ctx.fill();
      // enamel red with a white band
      ctx.fillStyle = '#d21f2e';
      ctx.beginPath(); ctx.arc(0, 0, e.r - 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f2f2f5';
      ctx.fillRect(-e.r + 2, -2, (e.r - 2) * 2, 4);
      // spout
      ctx.strokeStyle = '#d21f2e'; ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(e.r * 0.6, -e.r * 0.3);
      ctx.lineTo(e.r * 1.1, -e.r * 0.6);
      ctx.stroke();
      // lid + knob
      ctx.fillStyle = '#b81a26';
      ctx.beginPath(); ctx.arc(0, -e.r * 0.5, e.r * 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#888';
      ctx.beginPath(); ctx.arc(0, -e.r * 0.5, 3, 0, Math.PI * 2); ctx.fill();
      // steam wisps
      ctx.strokeStyle = 'rgba(220,225,235,' + (0.3 + 0.2 * wob).toFixed(2) + ')';
      ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) {
        const sx = e.r * 1.1 + k * 3, sy = -e.r * 0.7 - k * 5 - wob * 3;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + 3, sy - 4, sx - 2, sy - 8);
        ctx.stroke();
      }
    } else {
      // skinhead: black bomber jacket, shaven, sunglasses
      ctx.fillStyle = acc;
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, e.r - 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = acc;
      ctx.fillRect(-e.r * 0.6, -e.r * 0.15, e.r * 1.2, e.r * 0.5); // sunglasses band
    }
    // hp ring when damaged
    if (e.hp < e.maxhp) {
      const f = Math.max(0, e.hp / e.maxhp);
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, e.r + 3, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#d21f2e';
      ctx.beginPath(); ctx.arc(0, 0, e.r + 3, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlayer() {
    ctx.save();
    ctx.translate(player.x, player.y);
    if (player.iframes > 0 && Math.floor(S.elapsed * 20) % 2 === 0) ctx.globalAlpha = 0.4;
    // body: white t-shirt with three down-left arrows
    ctx.fillStyle = '#e8e8e8';
    ctx.beginPath(); ctx.arc(0, 0, PLAYER_R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#111116'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, PLAYER_R, 0, Math.PI * 2); ctx.stroke();
    // facing indicator (bat held out)
    ctx.rotate(player.facing);
    ctx.fillStyle = '#111116';
    ctx.fillRect(PLAYER_R - 3, -2, 16, 4); // bat handle/blade
    ctx.restore();
  }

  // Round 3: auras drawn around the player (not part of the enemy/zone loops).
  //  - Megaphone: a pulsing red ring (the constant damaging aura).
  //  - Banner: a small cloth flag orbiting the player on its radius.
  function drawPlayerAuras() {
    // megaphone aura
    const mega = S.weapons.megaphone;
    if (mega) {
      const st = weaponStats(mega.def, mega.level);
      const pulse = 0.9 + 0.1 * Math.sin(S.elapsed * 6);
      const R = st.auraRadius * pulse;
      const g = ctx.createRadialGradient(player.x, player.y, R * 0.4, player.x, player.y, R);
      g.addColorStop(0, 'rgba(255,60,60,0)');
      g.addColorStop(0.8, 'rgba(255,80,60,0.12)');
      g.addColorStop(1, 'rgba(255,40,40,0.45)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(player.x, player.y, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,60,50,0.55)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(player.x, player.y, R, 0, Math.PI * 2); ctx.stroke();
    }
    // banner orbit: small flag at S.banner.angle on st.orbitRadius
    const ban = S.weapons.banner;
    if (ban) {
      const st = weaponStats(ban.def, ban.level);
      const bx = player.x + Math.cos(S.banner.angle) * st.orbitRadius;
      const by = player.y + Math.sin(S.banner.angle) * st.orbitRadius;
      const wobble = 2 * Math.sin(S.elapsed * 10);
      // pole
      ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + 3, by - 16); ctx.stroke();
      // cloth: a waving rectangle in the banner's colour
      ctx.save();
      ctx.translate(bx + 3, by - 16);
      ctx.rotate(0.2 + 0.1 * wobble);
      ctx.fillStyle = '#ff8c1a';
      ctx.fillRect(0, 0, 14, 9);
      ctx.fillStyle = '#fff';
      ctx.fillRect(2, 2, 10, 5);
      // anti-fascist chevron (a simple V) on the cloth
      ctx.strokeStyle = '#2b6b2b'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(3, 2); ctx.lineTo(7, 5); ctx.lineTo(11, 2); ctx.stroke();
      ctx.restore();
    }
  }

  function drawPickup(p) {
    const bob = 2 * Math.sin(p.t * 6);
    ctx.fillStyle = 'rgba(89,216,255,0.25)';
    ctx.beginPath(); ctx.arc(p.x, p.y + bob, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#59d8ff';
    ctx.beginPath(); ctx.arc(p.x, p.y + bob, 4, 0, Math.PI * 2); ctx.fill();
  }

  function drawZone(z) {
    const R = z.r != null ? z.r : z.radius;
    const pulse = 0.85 + 0.15 * Math.sin(z.age * 12);
    if (z.kind === 'smoke') {
      // dense grey cloud; enemies inside visually "lost"
      const g = ctx.createRadialGradient(z.x, z.y, 2, z.x, z.y, R);
      g.addColorStop(0, 'rgba(200,205,215,' + (0.55 * pulse).toFixed(2) + ')');
      g.addColorStop(0.7, 'rgba(140,150,165,' + (0.4 * pulse).toFixed(2) + ')');
      g.addColorStop(1, 'rgba(100,110,125,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(z.x, z.y, R, 0, Math.PI * 2); ctx.fill();
    } else if (z.kind === 'paint') {
      // bright splatter: magenta/green anti-propaganda paint
      const g = ctx.createRadialGradient(z.x, z.y, 2, z.x, z.y, R);
      g.addColorStop(0, 'rgba(230,60,200,' + (0.5 * pulse).toFixed(2) + ')');
      g.addColorStop(0.6, 'rgba(80,200,120,' + (0.3 * pulse).toFixed(2) + ')');
      g.addColorStop(1, 'rgba(30,80,50,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(z.x, z.y, R, 0, Math.PI * 2); ctx.fill();
    } else {
      // molotov fire
      const g = ctx.createRadialGradient(z.x, z.y, 2, z.x, z.y, R);
      g.addColorStop(0, 'rgba(255,180,60,' + (0.5 * pulse).toFixed(2) + ')');
      g.addColorStop(0.6, 'rgba(255,90,20,' + (0.35 * pulse).toFixed(2) + ')');
      g.addColorStop(1, 'rgba(120,20,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(z.x, z.y, R, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawProjectile(p) {
    if (p.family === 'brick') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.atan2(p.vy, p.vx));
      ctx.fillStyle = '#8a3b2f';
      ctx.fillRect(-6, -4, 12, 8);
      ctx.strokeStyle = '#3a1a12'; ctx.lineWidth = 1;
      ctx.strokeRect(-6, -4, 12, 8);
      ctx.restore();
    } else if (p.family === 'molotov') {
      // bottle mid-air with an arc shadow
      ctx.save();
      ctx.translate(p.x, p.y);
      const z = p.z || 0;
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(0, 14 + z * 0.15, 7, 3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.translate(0, -z * 0.4);
      ctx.fillStyle = '#3f7a4a';
      ctx.fillRect(-3, -8, 6, 16); // bottle
      ctx.fillStyle = '#c9c27a';
      ctx.fillRect(-3, -11, 6, 4); // cap
      ctx.restore();
    } else if (p.family === 'prop') {
      // propaganda leaflet: a small fluttering paper with a red stamp
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.atan2(p.vy, p.vx) + 0.2 * Math.sin(S.elapsed * 18 + p.x * 0.1 + p.y * 0.05));
      ctx.fillStyle = '#e8e2c8';
      ctx.fillRect(-5, -6, 10, 12);
      ctx.strokeStyle = '#5a5340'; ctx.lineWidth = 1;
      ctx.strokeRect(-5, -6, 10, 12);
      ctx.fillStyle = '#c21f2e';
      ctx.fillRect(-3, -2, 6, 2); // red stamp line
      ctx.fillRect(-3, 2, 4, 2);
      ctx.restore();
    }
  }

  function drawChain(c) {
    // draw the chain line from the player to its current tip
    ctx.save();
    ctx.strokeStyle = '#9aa0aa';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(player.x, player.y);
    ctx.lineTo(c.x, c.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // weighted tip
    ctx.fillStyle = '#c9ced8';
    ctx.beginPath(); ctx.arc(c.x, c.y, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3a3f47'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(c.x, c.y, 7, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function drawEffect(f) {
    const u = f.t / f.life;
    if (f.kind === 'arc') {
      ctx.strokeStyle = 'rgba(232,232,232,' + (1 - u).toFixed(2) + ')';
      ctx.lineWidth = 8 * (1 - u) + 2;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.reach * (0.5 + 0.5 * u), f.a - f.arc / 2, f.a + f.arc / 2);
      ctx.stroke();
    } else if (f.kind === 'puff') {
      ctx.fillStyle = 'rgba(180,180,190,' + (0.5 * (1 - u)).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1 + u), 0, Math.PI * 2); ctx.fill();
    } else if (f.kind === 'flame') {
      ctx.fillStyle = 'rgba(255,' + Math.floor(120 + 100 * (1 - u)) + ',30,' + (0.8 * (1 - u)).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1 + u), 0, Math.PI * 2); ctx.fill();
    } else if (f.kind === 'shatter') {
      ctx.strokeStyle = 'rgba(255,140,40,' + (1 - u).toFixed(2) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * u, 0, Math.PI * 2); ctx.stroke();
    } else if (f.kind === 'heal') {
      ctx.strokeStyle = 'rgba(120,255,140,' + (1 - u).toFixed(2) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * u, 0, Math.PI * 2); ctx.stroke();
    }
  }

  // ------------------------------------------------------------------- HUD
  function drawHUD() {
    const w = VIEW_W;
    // top bar
    const by = 14;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, w, 64);
    ctx.fillStyle = '#fff';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('LVL ' + S.level, 14, by + 6);
    ctx.textAlign = 'right';
    ctx.fillText('WAVE ' + S.wave.index, w - 56, by + 6);
    // mute button (top-right, M / tap)
    drawMuteButton(w);
    ctx.textAlign = 'left';
    ctx.fillText('KILLS ' + S.kills, w - 14, by + 8 + 16);

    // hp bar
    const hx = 14, hy = by + 22, hw = Math.min(w * 0.6, 260);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(hx, hy, hw, 8);
    ctx.fillStyle = player.hp > 50 ? '#59d8ff' : (player.hp > 20 ? '#ffb020' : '#d21f2e');
    ctx.fillRect(hx, hy, hw * clamp(player.hp / player.maxhp, 0, 1), 8);

    // level / xp bar
    const lx = 14, ly = hy + 12, lw = Math.min(w * 0.6, 260);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(lx, ly, lw, 8);
    const prev = D.XP_PER_LEVEL[Math.max(0, S.level - 1)];
    const next = D.XP_PER_LEVEL[S.level];
    const frac = next > prev ? clamp((S.xp - prev) / (next - prev), 0, 1) : 0;
    ctx.fillStyle = '#59d8ff';
    ctx.fillRect(lx, ly, lw * frac, 8);

    // weapons row (level + small cd ring)
    let wx = 14;
    const wy = ly + 16;
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textAlign = 'left';
    for (const key of Object.keys(S.weapons)) {
      const wdef = S.weapons[key];
      const st = weaponStats(wdef.def, wdef.level);
      const frac2 = clamp(1 - wdef.cooldown / st.cooldown, 0, 1);
      const cw = 34;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(wx, wy, cw, 6);
      ctx.fillStyle = '#e8e8e8';
      ctx.fillRect(wx, wy, cw * frac2, 6);
      ctx.fillStyle = '#fff';
      ctx.fillText(wdef.def.name + ' ' + wdef.level, wx + 0, wy - 3);
      wx += cw + 12;
    }
    // virtual joystick visual (touch)
    if (joystick.active) {
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(joystick.baseX / viewScale, joystick.baseY / viewScale, JOY_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath();
      ctx.arc(joystick.curX / viewScale, joystick.curY / viewScale, 18, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawMuteButton(w) {
    // top-right speaker; tap / M toggles mute. Hit area is the 56x56 top-right.
    const bx = w - 44, byy = 12, s = 32;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(bx, byy, s, s);
    ctx.strokeStyle = Audio.muted ? '#d21f2e' : '#fff';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, byy, s, s);
    ctx.strokeStyle = Audio.muted ? '#d21f2e' : '#fff';
    ctx.fillStyle = Audio.muted ? '#d21f2e' : '#fff';
    // speaker cone
    ctx.beginPath();
    ctx.moveTo(bx + 8, byy + 14);
    ctx.lineTo(bx + 12, byy + 14);
    ctx.lineTo(bx + 16, byy + 10);
    ctx.lineTo(bx + 16, byy + 22);
    ctx.lineTo(bx + 12, byy + 18);
    ctx.lineTo(bx + 8, byy + 18);
    ctx.closePath();
    ctx.fill();
    if (Audio.muted) {
      // X over the speaker
      ctx.beginPath();
      ctx.moveTo(bx + 18, byy + 10); ctx.lineTo(bx + 28, byy + 22);
      ctx.moveTo(bx + 28, byy + 10); ctx.lineTo(bx + 18, byy + 22);
      ctx.stroke();
    } else {
      // sound waves
      ctx.beginPath();
      ctx.arc(bx + 18, byy + 16, 5, -0.8, 0.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bx + 18, byy + 16, 8, -0.8, 0.8);
      ctx.stroke();
    }
  }

  // ---------------------------------------------------- level-up menu (3)
  function drawUpgradeMenu() {
    const w = VIEW_W;
    // dim the world
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(0, 0, w, viewH);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#59d8ff';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText('LEVEL ' + S.level, w / 2, 70);
    ctx.fillStyle = '#fff';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(S.autoplay ? 'PICKING…' : 'TAP  /  1 · 2 · 3', w / 2, 92);

    const n = S.upgradeChoices.length;
    if (!n) return;
    // three horizontal panels across the width
    const pw = (w - 24) / n, ph = 120, gap = 12, py = 130;
    for (let i = 0; i < n; i++) {
      const c = S.upgradeChoices[i];
      const px = 12 + i * (pw + gap);
      const isWeapon = c.kind === 'new' || c.kind === 'level';
      const tag = c.kind === 'new' ? 'NEW' : (c.kind === 'level' ? 'LVL ' + c.level : '');
      const col = c.kind === 'new' ? '#59d8ff' : (c.kind === 'level' ? '#ffb020' : '#7dff8c');
      ctx.fillStyle = 'rgba(20,22,30,0.95)';
      roundRect(px, py, pw, ph, 10);
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      roundRect(px, py, pw, ph, 10);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = col;
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText(tag, px + pw / 2, py + 22);
      ctx.fillStyle = '#fff';
      ctx.font = '800 15px system-ui, sans-serif';
      // wrap the name onto two lines if long
      const name = c.name;
      if (name.length > 12) {
        ctx.fillText(name.slice(0, 12), px + pw / 2, py + 52);
        ctx.fillText(name.slice(12), px + pw / 2, py + 68);
      } else {
        ctx.fillText(name, px + pw / 2, py + 56);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.fillText(isWeapon ? 'WEAPON' : 'BONUS', px + pw / 2, py + ph - 14);
      // number label
      ctx.fillStyle = col;
      ctx.font = '800 18px system-ui, sans-serif';
      ctx.fillText(String(i + 1), px + 16, py + 18);
    }
  }

  // ------------------------------------------------------------------ title
  function drawTitle() {
    const w = VIEW_W, h = viewH;
    // night sky gradient
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0b0c12');
    g.addColorStop(1, '#191b26');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // skyline silhouette
    ctx.fillStyle = '#11131c';
    for (let i = 0; i < 14; i++) {
      const bw = 30, bx = i * (w / 13) - 8;
      const bh = 60 + ((i * 53) % 90);
      ctx.fillRect(bx, h - bh, bw, bh);
    }
    // title sticker: black/red, three down-left arrows, two flags
    const sw = Math.min(w * 0.72, 300), sh = sw * 0.82;
    const cx = w / 2, cy = h * 0.42;
    const sx = cx - sw / 2, sy = cy - sh / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(210,31,46,0.5)';
    ctx.shadowBlur = 30;
    ctx.fillStyle = '#111116';
    ctx.strokeStyle = '#d21f2e';
    ctx.lineWidth = 6;
    roundRect(sx, sy, sw, sh, 18);
    ctx.fill();
    ctx.stroke();
    // three down-left arrows (top of sticker)
    drawArrow3(ctx, cx, sy + sh * 0.26, sw * 0.13, '#ffffff');
    // two flags: black & red (bottom)
    drawFlag(ctx, cx - sw * 0.22, sy + sh * 0.42, sw * 0.30, sh * 0.34, '#e8e8e8', '#111116', -0.06);
    drawFlag(ctx, cx + sw * 0.10, sy + sh * 0.44, sw * 0.30, sh * 0.32, '#e8e8e8', '#d21f2e', 0.08);
    // title text
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 ' + Math.round(sw * 0.115) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ANTIFA', cx, sy + sh * 0.66);
    ctx.fillStyle = '#d21f2e';
    ctx.font = '900 ' + Math.round(sw * 0.095) + 'px system-ui, sans-serif';
    ctx.fillText('SURVIVORS', cx, sy + sh * 0.80);
    ctx.restore();

    // start prompt (pulsing)
    const a = 0.55 + 0.45 * Math.sin(S.elapsed * 4);
    ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(autoplayWanted ? 'STARTING…' : 'TAP / ENTER / SPACE  TO START', cx, cy + sh / 2 + 34);
    if (autoplayWanted) {
      const p = clamp(autoplayTimer / AUTOSTART_DELAY, 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(cx - 60, cy + sh / 2 + 52, 120, 5);
      ctx.fillStyle = '#d21f2e';
      ctx.fillRect(cx - 60, cy + sh / 2 + 52, 120 * p, 5);
    }
  }

  function drawArrow3(ctx, cx, cy, size, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(3, size * 0.28);
    ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      const ox = i * size * 1.1;
      ctx.beginPath();
      ctx.moveTo(cx + ox + size, cy - size);
      ctx.lineTo(cx + ox - size, cy + size);
      ctx.stroke();
      // arrowhead pointing down-left
      ctx.beginPath();
      ctx.moveTo(cx + ox - size, cy + size);
      ctx.lineTo(cx + ox - size + size * 0.6, cy + size - size * 0.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + ox - size, cy + size);
      ctx.lineTo(cx + ox - size + size * 0.5, cy + size - size * 0.6);
      ctx.stroke();
    }
  }

  function drawFlag(ctx, x, y, w, h, poleColor, flagColor, lean) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(lean);
    ctx.strokeStyle = poleColor;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, h); ctx.stroke();
    ctx.fillStyle = flagColor;
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(w, h * 0.18);
    ctx.lineTo(0, h * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // ------------------------------------------------------------------- end
  function drawEnd() {
    const w = VIEW_W, h = viewH;
    ctx.fillStyle = 'rgba(0,0,0,0.8)';
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const win = S.ended === 'victory';
    ctx.fillStyle = win ? '#7dff8c' : '#d21f2e';
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.fillText(win ? 'YOU SURVIVED' : 'TAKEN DOWN', w / 2, h * 0.4);
    ctx.fillStyle = '#fff';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText('KILLS  ' + S.kills, w / 2, h * 0.48);
    ctx.fillText('LEVEL  ' + S.level, w / 2, h * 0.53);
    ctx.fillText('WAVE   ' + S.wave.index, w / 2, h * 0.58);
    ctx.fillText(Math.floor(S.elapsed) + ' SECONDS', w / 2, h * 0.63);
    const a = 0.55 + 0.45 * Math.sin(S.elapsed * 4);
    ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText('TAP / ENTER  TO GO AGAIN', w / 2, h * 0.72);
  }

  // ------------------------------------------------------ state contract
  function publishState() {
    window.__state = {
      mode: S.mode,
      alive: S.alive,
      kills: S.kills,
      level: S.level,
      elapsed: S.elapsed,
      weapons: Object.keys(S.weapons),
      enemies: S.enemies.length,
      player: { x: player.x, y: player.y, hp: Math.round(player.hp), maxhp: player.maxhp },
      autoplay: S.autoplay,
      audio: { playing: !Audio.muted, muted: Audio.muted },
      passives: Object.keys(S.passives),
      evolutions: S.evolutions,
      bystanders: 0,
      nipsters: { hidden: 0, revealed: 0 },
      bosses: { spawned: 0, defeated: 0 },
      stage: S.stage,
      wave: S.wave ? S.wave.index : 1,
      ended: S.ended,
      // Round 2: level-up pause state (true only while the run is paused)
      upgrading: !!S.upgradePending,
      upgradeChoices: S.upgradeChoices.map(c => ({
        kind: c.kind, key: c.key, name: c.name, level: c.level,
      })),
    };
  }

  // --------------------------------------------------------------- main loop
  // The punk engine plays on the title and in the run. We only (re)arm the
  // scheduler when the intensity changes or the context has (re)started, so
  // the riff is never reset every frame; Audio.start() keeps trying on input
  // until the browser allows it, and this picks the moment it flips running.
  let lastMusicIntensity = -1;
  function playMusicIfChanged() {
    const intensity = S.mode === 'running' ? 1 : 0; // 0 title, 1 run
    const running = Audio.started;                 // context running + audio on
    if (running && !Audio.muted) {
      if (intensity !== lastMusicIntensity || !Audio.musicOn) {
        Audio.setIntensity(intensity);
        Audio.playMusic();
      }
      lastMusicIntensity = intensity;
    }
  }

  Audio.start(); // try to arm audio now; real playback unlocks on first gesture

  let last = performance.now();
  let acc = 0;
  function tick(now) {
    let frame = (now - last) / 1000;
    if (frame > 0.25) frame = 0.25; // tab-switch clamp
    last = now;
    acc += frame;
    while (acc >= STEP) {
      update(STEP);
      acc -= STEP;
    }
    playMusicIfChanged();
    render();
    publishState();
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // restart from the end screen
  window.addEventListener('keydown', (ev) => {
    if (S.mode === 'ended' && (ev.code === 'Enter' || ev.code === 'Space')) {
      S.mode = 'title';
      S.ended = false;
      Audio.start();
    }
  });
  canvas.addEventListener('mousedown', () => {
    if (S.mode === 'ended') { S.mode = 'title'; S.ended = false; Audio.start(); }
  });
  canvas.addEventListener('touchstart', (ev) => {
    if (S.mode === 'ended') { ev.preventDefault(); S.mode = 'title'; S.ended = false; Audio.start(); }
  }, { passive: false });

})();
