// Antifa Survivors — game core.
//
// A fixed-timestep (60 Hz) Vampire-Survivors-style loop. Everything gameplay-
// relevant is data-driven: WEAPONS / ENEMIES / PASSIVES from data.js drive
// generic behaviour registries below, so future rounds add entries (and one
// handler) instead of special-casing the simulation.
//
// Public surface: window.__state (the state contract), window.ANTIFA_DEBUG
// (for the harness).

(function () {
  "use strict";

  const A = window.ANTIFA;
  const T = A.TUNING;
  const ENEMY_TYPES = {};
  for (const k in A.ENEMIES) ENEMY_TYPES[k] = A.ENEMIES[k];

  /* ------------------------------------------------------------- canvas */
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const DPR = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  let W = 0, H = 0;

  function resize() {
    const r = canvas.getBoundingClientRect();
    W = Math.max(240, Math.floor(r.width));
    H = Math.max(240, Math.floor(r.height));
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", resize);
  resize();

  /* ------------------------------------------------------------ constants */
  const WORLD = { w: 2400, h: 2400 };
  const STEP = 1 / 60;
  const START_WEAPON = "bat";
  const PLAYER = {
    radius: 13,
    hp: 100,
    maxHp: 100,
    baseSpeed: 150,
    iFrame: 0.9,
    dmgIframe: 0.0, // filled below
  };

  /* ------------------------------------------------------------ helpers */
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const dist2 = (ax, ay, bx, by) => {
    const dx = ax - bx, dy = ay - by;
    return dx * dx + dy * dy;
  };

  // Pick N distinct random items from a list (Fisher-Yates partial).
  function pickN(arr, n) {
    const a = arr.slice();
    const out = [];
    while (a.length && out.length < n) {
      out.push(a.splice(Math.floor(Math.random() * a.length), 1)[0]);
    }
    return out;
  }

  /* -------------------------------------------------------------- game
     state. `g` is the single mutable game object. */
  const g = {
    mode: "title", // "title" | "running" | "ended"
    alive: true,
    kills: 0,
    level: 1,
    xp: 0,
    elapsed: 0,
    stage: 1,
    stageTimer: 0,
    autoplay: false,

    // world
    cam: { x: 0, y: 0 },
    shake: 0,

    // player
    player: {
      r: PLAYER.radius,
      x: WORLD.w / 2,
      y: WORLD.h / 2,
      vx: 0, vy: 0,
      facing: Math.PI, // default: face down-left (the arrow motif)
      hp: PLAYER.maxHp,
      iFrame: 0,
      debuffs: [], // active status effects on the player (e.g. demoralize)
      // derived stats, recomputed on passive changes
      stats: { dmg: 1, speed: 1, armor: 0, ammo: 1, cd: 1, area: 1 },
    },

    weapons: [],
    passives: {},
    enemies: [],
    bystanders: [],  // round 4: neutral crowd (wandering; recruitable by nipsters)
    allies: [],      // round 4: allied figures (solidarity bloc / flyer conversions)
    chests: [],      // round 5: elite drops, opened by the player on touch
    eliteTimer: 0,   // round 5: seconds until the next elite spawn
    evolutions: {},  // round 5: recipe key -> true once that evolution has happened
    // round 5 runtime counters (debug/verification only; reset each run)
    elitesSpawned: 0,  // elites that walked in this run
    chestsDropped: 0,  // chests dropped by elites
    chestsOpened: 0,   // chests the player opened
    evolutionsFired: 0,// evolution replacements made (the core r5 mechanic)
    nipsterTimer: 0, // round 4: seconds until the next disguised-nipster spawn
    npcRecruits: 0,   // round 4: mooks spawned by nipster recruitment this run

    particles: [],
    texts: [],
    projectiles: [],
    zones: [],

    spawnTimer: 0,
    lastWave: 0,
    choicePanel: null, // { level, choices: [...] }
    banner: null, // { text, t }
    muteBtn: { x: 0, y: 0, r: 22 },

    // input
    keys: {},
    joy: { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 },
    firstGesture: false,
  };

  /* ----------------------------------------------------------- stat recalc */
  function recalc() {
    const p = g.player;
    const s = p.stats;
    const pk = g.passives;
    const toecaps = pk["toecaps"] || 0;
    const shoes = pk["shoes"] || 0;
    const mask = pk["mask"] || 0;
    const affinity = pk["affinity"] || 0;
    const adrenaline = pk["adrenaline"] || 0;
    const spray = pk["spray"] || 0;
    s.dmg = 1 + 0.14 * toecaps;
    s.speed = 1 + 0.16 * shoes;
    s.armor = mask;
    s.ammo = 1 + affinity;
    s.cd = Math.max(0.4, 1 - 0.08 * adrenaline);
    s.area = 1 + 0.14 * spray;
  }

  /* --------------------------------------------------------------- weapons
     A registry maps a weapon `type` (from data.js) to a handler. The handler
     is given (w) — the owned weapon instance with {def, level, cd} — and is
     responsible for firing/progressing it against g.enemies. Adding a new
     weapon family in a future round = add data row + register one handler. */
  const WEAPON_HANDLERS = {};
  function registerWeapon(type, handler) { WEAPON_HANDLERS[type] = handler; }

  // --- bat: melee arc in the facing direction with knockback --------------
  let batSwing = 0; // global swing animation clock (shared, cosmetic)
  function batFire(w) {
    const p = g.player;
    const lv = w.level;
    const range = w.def.range * p.stats.area * (1 + 0.03 * (lv - 1));
    const arc = 1.35; // radians half-width of the swing cone (~154 deg)
    const dmg = w.def.dmg * p.stats.dmg * A.levelMult(lv);
    const kb = 150 * (1 + 0.05 * (lv - 1));
    // auto-aim: if any enemy is in range, turn the swing to face the nearest one.
    // (Whip-style: the bat is reliable, so kiting still works — no manual aim.)
    const search = range + 40;
    let best = null, bestD2 = Infinity;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const dx = e.x - p.x, dy = e.y - p.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > search * search) continue;
      if (d2 < bestD2) { bestD2 = d2; best = e; }
    }
    if (best) p.facing = Math.atan2(best.y - p.y, best.x - p.x);
    const hits = new Set();
    const maxHits = 3 + p.stats.ammo;
    for (const e of g.enemies) {
      if (hits.size >= maxHits) break;
      if (e.dead) continue;
      const dx = e.x - p.x, dy = e.y - p.y;
      const d2 = dx * dx + dy * dy;
      const rr = range + e.r;
      if (d2 > rr * rr) continue;
      const ang = Math.atan2(dy, dx);
      let da = Math.abs(ang - p.facing);
      if (da > Math.PI) da = 2 * Math.PI - da;
      if (da > arc) continue;
      hits.add(e);
      dealDamage(e, dmg, p.facing, kb, p.x, p.y);
    }
  }
  registerWeapon("bat", function (w) {
    w.cd -= STEP;
    if (w.cd > 0) return;
    w.cd = w.def.cooldown * g.player.stats.cd;
    batSwing = 0.18; // start swing animation
    batFire(w);
    if (window.AntifaAudio) window.AntifaAudio.blip(140, 0.08, "square");
  });

  /* ----------------------------------------------------------- projectiles
     Shared helpers for the three round-2 weapon families. A projectile is a
     plain {x,y,vx,vy,kind,...} object in g.projectiles; updateProjectiles
     advances and hits them. `hitSet` on a brick/chain prevents re-hitting the
     same enemy on a piercing leg; the chain also records `lastHit` to turn
     around and come back. */
  function nearestEnemy(x, y, maxD) {
    let best = null, bd = maxD * maxD;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const d2 = dist2(e.x, e.y, x, y);
      if (d2 < bd) { bd = d2; best = e; }
    }
    return best;
  }

  // --- brick (wand family): auto-target the nearest, throw, pierce --------
  registerWeapon("wand", function (w) {
    w.cd -= STEP;
    if (w.cd > 0) return;
    w.cd = w.def.cooldown * g.player.stats.cd;
    const p = g.player;
    const lv = w.level;
    const dmg = w.def.dmg * p.stats.dmg * A.levelMult(lv);
    const count = 1 + Math.floor((lv - 1) / 2) + (p.stats.ammo - 1); // 1 at lv1, more at higher lv
    const target = nearestEnemy(p.x, p.y, 900);
    for (let i = 0; i < count; i++) {
      let ang;
      if (target) {
        ang = Math.atan2(target.y - p.y, target.x - p.x) + (i - (count - 1) / 2) * 0.14;
      } else {
        ang = p.facing + (i - (count - 1) / 2) * 0.35; // idle: spread across the face
      }
      const sp = w.def.speed * (1 + 0.02 * (lv - 1));
      g.projectiles.push({
        kind: "brick", x: p.x, y: p.y,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        dmg: dmg, life: w.def.range / sp, hit: {}, r: 6, color: w.def.color,
      });
    }
    if (window.AntifaAudio) window.AntifaAudio.blip(520, 0.05, "triangle");
  });

  // --- molotov: lobe in an arc toward a target, shatter into a pool ------
  registerWeapon("molotov", function (w) {
    w.cd -= STEP;
    if (w.cd > 0) return;
    w.cd = w.def.cooldown * g.player.stats.cd;
    const p = g.player;
    const lv = w.level;
    const count = 1 + (p.stats.ammo - 1);
    const range = w.def.poolRadius * p.stats.area * (1 + 0.04 * (lv - 1));
    for (let i = 0; i < count; i++) {
      let ang;
      const target = nearestEnemy(p.x, p.y, 600);
      if (target) {
        ang = Math.atan2(target.y - p.y, target.x - p.x) + (i - (count - 1) / 2) * 0.28;
      } else {
        ang = p.facing + (i - (count - 1) / 2) * 0.5;
      }
      const lobe = 0.62 + 0.05 * (lv - 1); // how far it travels
      const dist = lobe * 320;
      const tx = p.x + Math.cos(ang) * dist;
      const ty = p.y + Math.sin(ang) * dist;
      const T = 0.72; // time-to-impact
      const sx = p.x, sy = p.y;
      g.projectiles.push({
        kind: "molotov",
        x: sx, y: sy,
        // parabolic arc: horizontal lerp + vertical lobe (z), peak at T/2
        sx: sx, sy: sy, tx: tx, ty: ty, z: 0,
        t: 0, T: T,
        arc: w.def.arc * (1 + 0.02 * (lv - 1)),
        dmg: w.def.dmg * p.stats.dmg * A.levelMult(lv),
        splash: w.def.splash * (1 + 0.04 * (lv - 1)),
        poolR: range,
        poolDmg: w.def.poolDmg * p.stats.dmg * A.levelMult(lv),
        poolLife: w.def.poolLife * (1 + 0.03 * (lv - 1)),
        r: 7, color: w.def.color,
      });
    }
    if (window.AntifaAudio) window.AntifaAudio.blip(220, 0.09, "sawtooth");
  });

  // --- chain: throw out, then return, cutting everything on both legs ----
  registerWeapon("chain", function (w) {
    w.cd -= STEP;
    if (w.cd > 0) return;
    w.cd = w.def.cooldown * g.player.stats.cd;
    const p = g.player;
    const lv = w.level;
    const dmg = w.def.dmg * p.stats.dmg * A.levelMult(lv);
    const count = 1 + (p.stats.ammo - 1);
    const length = w.def.length * p.stats.area * (1 + 0.04 * (lv - 1));
    const sp = w.def.speed;
    for (let i = 0; i < count; i++) {
      let ang;
      const target = nearestEnemy(p.x, p.y, 700);
      if (target) ang = Math.atan2(target.y - p.y, target.x - p.x);
      else ang = p.facing;
      ang += (i - (count - 1) / 2) * 0.3;
      const dx = Math.cos(ang), dy = Math.sin(ang);
      g.projectiles.push({
        kind: "chain",
        x: p.x, y: p.y,
        vx: dx * sp, vy: dy * sp, // outbound leg
        dx: dx, dy: dy,
        speed: sp,
        phase: "out",
        dist: 0, maxDist: length,
        dmg: dmg, hit: {},
        r: 5, color: w.def.color,
      });
    }
    if (window.AntifaAudio) window.AntifaAudio.blip(360, 0.06, "square");
  });

  /* ------------------------ round 3: defensive / area weapons ------------ */
  // --- banner (orbit family): a banner circles the player continuously,
  //     sweeping and knocking back anything it touches (defensive). -------
  registerWeapon("orbit", function (w) {
    const p = g.player;
    const lv = w.level;
    const count = 1 + (lv - 1); // one banner, gains an extra at higher levels
    const orbitR = w.def.orbitR * p.stats.area * (1 + 0.04 * (lv - 1));
    const spin = w.def.spin * (1 + 0.02 * (lv - 1));
    const dmg = w.def.dmg * p.stats.dmg * A.levelMult(lv);
    const kb = w.def.kb * (1 + 0.04 * (lv - 1));
    if (!w.angle) w.angle = Math.random() * Math.PI * 2;
    w.angle += spin * STEP;
    w.hit = w.hit || {};
    // position the banner(s) around the player
    w.pos = [];
    for (let i = 0; i < count; i++) {
      const a = w.angle + (i / count) * Math.PI * 2;
      w.pos.push({ x: p.x + Math.cos(a) * orbitR, y: p.y + Math.sin(a) * orbitR });
    }
    // sweep: hit enemies the banner passed over this tick
    const rr = 22 * p.stats.area;
    for (const e of g.enemies) {
      if (e.dead) continue;
      // per-enemy gate: the banner can hit a given enemy at most once / 0.5s
      if (e.lastBannerHit != null && g.elapsed - e.lastBannerHit < 0.5) continue;
      for (const q of w.pos) {
        if (dist2(e.x, e.y, q.x, q.y) < (rr + e.r) * (rr + e.r)) {
          const a = Math.atan2(e.y - q.y, e.x - q.x);
          dealDamage(e, dmg, a, kb, q.x, q.y);
          e.lastBannerHit = g.elapsed;
          e.stagger = Math.max(e.stagger, 0.25); // knockback + brief stagger
          break;
        }
      }
    }
  });

  // --- megaphone (aura family): a constant damaging field around the player
  //     that repels and staggers anything inside it. ----------------------
  registerWeapon("aura", function (w) {
    const p = g.player;
    const lv = w.level;
    const radius = w.def.radius * p.stats.area * (1 + 0.05 * (lv - 1));
    const dps = w.def.dps * p.stats.dmg * A.levelMult(lv);
    const kb = w.def.kb * (1 + 0.05 * (lv - 1));
    const stagger = w.def.stagger;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const rr = radius + e.r;
      if (dist2(e.x, e.y, p.x, p.y) > rr * rr) continue;
      // continuous burn (scales with any active player debuff, like other damage)
      e.hp -= dps * playerDamageMult() * STEP;
      if (e.hp <= 0 && !e.dead) { killEnemy(e); continue; }
      // repel: push away from the player each frame (impulse channel, decays)
      const dx = e.x - p.x, dy = e.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      e.ix += (dx / d) * kb;
      e.iy += (dy / d) * kb;
      // stagger: interrupt their control while inside
      e.stagger = Math.max(e.stagger, stagger);
    }
  });

  // --- paint bomb (zone family): lobs splatter at random nearby positions;
  //     each splat becomes a slowing/blinding zone. ------------------------
  registerWeapon("paint", function (w) {
    w.cd -= STEP;
    if (w.cd > 0) return;
    w.cd = w.def.cooldown * g.player.stats.cd;
    const p = g.player;
    const lv = w.level;
    const count = 1 + (lv - 1);
    const dropR = w.def.dropRadius * p.stats.area;
    const zoneR = w.def.zoneR * p.stats.area * (1 + 0.04 * (lv - 1));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = rand(0.3, 1) * dropR;
      const x = clamp(p.x + Math.cos(a) * d, 20, WORLD.w - 20);
      const y = clamp(p.y + Math.sin(a) * d, 20, WORLD.h - 20);
      // initial splat: a little splash damage on the enemies already there
      const dmg = w.def.dmg * p.stats.dmg * A.levelMult(lv);
      const rr = w.def.splash;
      for (const e of g.enemies) {
        if (e.dead) continue;
        if (dist2(e.x, e.y, x, y) < (rr + e.r) * (rr + e.r)) {
          dealDamage(e, dmg, Math.atan2(e.y - y, e.x - x), 30, x, y);
        }
      }
      g.zones.push({
        kind: "paint", x, y, r: zoneR,
        color: w.def.color,
        slow: w.def.slow, slowDur: w.def.slowDur,
        accDebuff: w.def.accDebuff, accDur: w.def.accDur,
        life: w.def.zoneLife * (1 + 0.03 * (lv - 1)),
        max: w.def.zoneLife * (1 + 0.03 * (lv - 1)),
      });
      spawnDeathFX(x, y, w.def.color);
    }
    if (window.AntifaAudio) window.AntifaAudio.blip(300, 0.07, "square");
  });

  // --- smoke grenade (zone family): drops a smokescreen; enemies inside lose
  //     their target (they wander instead of chasing you). ----------------
  registerWeapon("smoke", function (w) {
    w.cd -= STEP;
    if (w.cd > 0) return;
    w.cd = w.def.cooldown * g.player.stats.cd;
    const p = g.player;
    const lv = w.level;
    const count = 1 + (lv - 1);
    const dropR = w.def.dropRadius * p.stats.area;
    const zoneR = w.def.zoneR * p.stats.area * (1 + 0.04 * (lv - 1));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = rand(0.3, 1) * dropR;
      const x = clamp(p.x + Math.cos(a) * d, 20, WORLD.w - 20);
      const y = clamp(p.y + Math.sin(a) * d, 20, WORLD.h - 20);
      g.zones.push({
        kind: "smoke", x, y, r: zoneR,
        color: w.def.color,
        disorient: w.def.disorient * (1 + 0.05 * (lv - 1)),
        life: w.def.zoneLife * (1 + 0.03 * (lv - 1)),
        max: w.def.zoneLife * (1 + 0.03 * (lv - 1)),
      });
      spawnDeathFX(x, y, w.def.color);
    }
    if (window.AntifaAudio) window.AntifaAudio.blip(180, 0.09, "triangle");
  });

  /* ---------------- round 4: the ally-side weapons (the bloc build path) --- */
  // --- flare (lightning-ring family): strikes random enemies anywhere on
  //     screen — a teleporting bolt, no projectile in flight. --------------
  registerWeapon("flare", function (w) {
    w.cd -= STEP;
    if (w.cd > 0) return;
    w.cd = w.def.cooldown * g.player.stats.cd;
    const lv = w.level;
    const p = g.player;
    const dmg = w.def.dmg * p.stats.dmg * A.levelMult(lv);
    const strikes = 1 + (lv - 1);
    const targets = [];
    for (const e of g.enemies) {
      if (!e.dead) targets.push(e);
    }
    const picked = pickN(targets, strikes);
    for (const e of picked) {
      const a = Math.atan2(e.y - p.y, e.x - p.x);
      dealDamage(e, dmg, a, 90, p.x, p.y);
      g.flareStrikes++;
      g.particles.push({
        kind: "flare", x: p.x, y: p.y, tx: e.x, ty: e.y,
        t: 0.18, max: 0.18, color: w.def.color,
      });
    }
    if (window.AntifaAudio) window.AntifaAudio.blip(920, 0.05, "square");
  });

  // --- sound system (aura-buff family): a radius that cuts weapon cooldowns
  //     for the player and any allies inside it. The effect is read by the
  //     weapon-loop (player CD) and by updateAllies (ally CD). -------------
  registerWeapon("cdaura", function (w) {
    const p = g.player;
    const lv = w.level;
    const radius = w.def.radius * p.stats.area * (1 + 0.04 * (lv - 1));
    // per-frame flag consumed by the weapon loop: the player's cooldowns run
    // faster while owned (and the radius scales with level)
    const red = w.def.cdReduction * (1 + 0.06 * (lv - 1));
    g._soundCdMult = 1 - Math.min(0.45, red); // clamp so CD can never go <= 0
    g.cdAuraTicks++;
    // allies inside the radius get their attack cooldown cut too
    for (const a of g.allies) {
      const rr = radius + a.r;
      a.soundCut = dist2(a.x, a.y, p.x, p.y) < rr * rr ? (1 + red) : 1;
    }
  });

  // --- solidarity bloc (familiar family): summons allied figures that fight
  //     on their own; each one has independent targeting and a lifetime.
  //     Damage scaling with the number alive is applied in updateAllies.
  registerWeapon("summon", function (w) {
    w.cd -= STEP;
    if (w.cd > 0) return;
    w.cd = w.def.cooldown * g.player.stats.cd;
    const p = g.player;
    const lv = w.level;
    const max = w.def.maxAllies + (lv - 1); // level raises the ceiling
    if (g.allies.filter((a) => !a.fromFlyer).length < max) {
      const a = makeAlly(p.x + rand(-20, 20), p.y + rand(-20, 20), false);
      a.life = 0; // bloc summons expire after ~7s (the evolution removes this)
      g.allies.push(a);
      g.npcSummons++;
      addText("SOLIDARITY", p.x, p.y - 26, 1.0, A.COLORS.ally);
      if (window.AntifaAudio) window.AntifaAudio.blip(330, 0.08, "triangle");
    }
  });

  // --- flyer drop (proc family): a low-chance proc that converts a WEAK
  //     enemy into an ally on the player's side. This is the recruitment
  //     mechanic that mirrors the Nipster in reverse.
  registerWeapon("proc", function (w) {
    w.cd -= STEP;
    if (w.cd > 0) return;
    w.cd = w.def.cooldown * g.player.stats.cd;
    const lv = w.level;
    const p = g.player;
    const R = w.def.radius;
    // pick the weakest eligible enemy in range (hp <= 40% of its max, or <= 8 hp)
    let target = null, bestHp = Infinity;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const weak = e.hp <= e.maxHp * 0.4 || e.maxHp <= 8;
      if (!weak) continue;
      if (dist2(e.x, e.y, p.x, p.y) > R * R) continue;
      if (e.hp < bestHp) { bestHp = e.hp; target = e; }
    }
    // a low chance to convert it (scales a little with level)
    if (target && Math.random() < w.def.chance * (1 + 0.08 * (lv - 1))) {
      const bx = target.x, by = target.y;
      target.dead = true; // remove it from the enemy list
      const a = makeAlly(bx, by, true);
      a.fromFlyer = true; // flyer allies never expire
      g.allies.push(a);
      g.npcSummons++;
      g.npcConversions++;
      addText("RECRUITED", bx, by - 16, 1.1, A.COLORS.ally);
      spawnDeathFX(bx, by, A.COLORS.ally);
      if (window.AntifaAudio) window.AntifaAudio.blip(440, 0.1, "triangle");
    }
  });

  /* =========================== ROUND 5: EVOLVED WEAPONS ====================
     Each evolution is a replacement weapon with genuinely NEW behaviour, not a
     stat bump. They are registered here as their own WEAPON_HANDLERS entries
     keyed by the data.js `type`, exactly like every other weapon family — the
     evolution system (tryEvolve) simply swaps a base weapon's `def` to point at
     one of these, so the generic per-frame weapon loop picks them up with zero
     special-casing in the simulation. */

  // --- Sweep: the bat evolved. A WIDER, heavier arc that STUNS what it hits.
  //     New mechanic vs the base bat: it applies a `stagger` so stunned enemies
  //     can't move for a beat, and it has a bigger reach + arc. -------------
  registerWeapon("sweep", function (w) {
    w.cd -= STEP;
    if (w.cd > 0) return;
    w.cd = w.def.cooldown * g.player.stats.cd;
    const p = g.player;
    const lv = w.level;
    const range = w.def.range * p.stats.area * (1 + 0.03 * (lv - 1));
    const arc = w.def.arc; // wider half-arc than the base bat (1.35)
    const dmg = w.def.dmg * p.stats.dmg * A.levelMult(lv);
    const kb = w.def.kb * (1 + 0.05 * (lv - 1));
    const stun = w.def.stun;
    // auto-aim toward the nearest in-range enemy (reliable, like the base bat)
    const search = range + 50;
    let best = null, bestD2 = Infinity;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const d2 = dist2(e.x, e.y, p.x, p.y);
      if (d2 > search * search) continue;
      if (d2 < bestD2) { bestD2 = d2; best = e; }
    }
    if (best) p.facing = Math.atan2(best.y - p.y, best.x - p.x);
    batSwing = 0.22; // a heavier swing animation
    for (const e of g.enemies) {
      if (e.dead) continue;
      const dx = e.x - p.x, dy = e.y - p.y;
      const d2 = dx * dx + dy * dy;
      const rr = range + e.r;
      if (d2 > rr * rr) continue;
      const ang = Math.atan2(dy, dx);
      let da = Math.abs(ang - p.facing);
      if (da > Math.PI) da = 2 * Math.PI - da;
      if (da > arc) continue;
      dealDamage(e, dmg, p.facing, kb, p.x, p.y);
      e.stagger = Math.max(e.stagger, stun); // THE new behaviour: a stun
    }
    if (window.AntifaAudio) window.AntifaAudio.blip(120, 0.1, "square");
  });

  // --- Firewall: the molotov evolved. A persistent burning LINE ahead of you
  //     (a wall), not a pool: it burns and repels everything in its band for
  //     its life. It is a zone-like object kept on `w` itself (not the shared
  //     g.zones list) so its lifetime/angle are tied to the weapon instance.
  registerWeapon("firewall", function (w) {
    w.cd -= STEP;
    if (w.cd > 0) return;
    w.cd = w.def.cooldown * g.player.stats.cd;
    const p = g.player;
    const lv = w.level;
    const len = w.def.length * p.stats.area * (1 + 0.04 * (lv - 1));
    const wid = w.def.width * (1 + 0.04 * (lv - 1));
    const life = w.def.life * (1 + 0.03 * (lv - 1));
    const dps = w.def.dmg * p.stats.dmg * A.levelMult(lv);
    const kb = w.def.kb;
    // the wall is cast ahead of the player in the facing direction
    const a = p.facing;
    const midX = p.x + Math.cos(a) * (len / 2 + 20);
    const midY = p.y + Math.sin(a) * (len / 2 + 20);
    w.wall = { x: midX, y: midY, ang: a, len: len, wid: wid, life: life, max: life };
    if (window.AntifaAudio) window.AntifaAudio.blip(160, 0.12, "sawtooth");
  });
  // The wall persists across frames even when its cooldown is running, so it is
  // ticked in the main update() loop (see updateFirewalls) — damage + repel.

  function updateFirewalls() {
    const p = g.player;
    for (const w of g.weapons) {
      if (w.def.type !== "firewall" || !w.wall) continue;
      const fw = w.wall;
      fw.life -= STEP;
      if (fw.life <= 0) { w.wall = null; continue; }
      const half = fw.len / 2;
      const halfW = fw.wid / 2;
      const ca = Math.cos(fw.ang), sa = Math.sin(fw.ang);
      const nx = -sa, ny = ca; // perpendicular (width axis)
      for (const e of g.enemies) {
        if (e.dead) continue;
        // project the enemy into the wall's local frame
        const ex = e.x - fw.x, ey = e.y - fw.y;
        const along = ex * ca + ey * sa;      // distance along the line
        const across = ex * nx + ey * ny;     // distance across the width
        if (Math.abs(along) > half + e.r || Math.abs(across) > halfW + e.r) continue;
        const dps = w.def.dmg * p.stats.dmg * A.levelMult(w.level);
        damageOnly(e, dps * playerDamageMult() * STEP);
        // continuous repel: push away from the wall's centre line
        const perpSign = across >= 0 ? 1 : -1;
        e.ix += nx * perpSign * w.def.kb;
        e.iy += ny * perpSign * w.def.kb;
      }
    }
  }

  // --- Bloc Formation: the banner evolved. SEVERAL banners orbit at once
  //     (the `banners` count is the new scaling axis, not level), each
  //     sweeping and knocking back, for a dense defensive ring. -----------
  registerWeapon("orbitmulti", function (w) {
    const p = g.player;
    const lv = w.level;
    const count = w.def.banners; // several at once (base banner = 1)
    const orbitR = w.def.orbitR * p.stats.area * (1 + 0.04 * (lv - 1));
    const spin = w.def.spin * (1 + 0.02 * (lv - 1));
    const dmg = w.def.dmg * p.stats.dmg * A.levelMult(lv);
    const kb = w.def.kb * (1 + 0.04 * (lv - 1));
    if (!w.angle) w.angle = Math.random() * Math.PI * 2;
    w.angle += spin * STEP;
    w.hit = w.hit || {};
    w.pos = [];
    for (let i = 0; i < count; i++) {
      const a = w.angle + (i / count) * Math.PI * 2;
      w.pos.push({ x: p.x + Math.cos(a) * orbitR, y: p.y + Math.sin(a) * orbitR });
    }
    const rr = 24 * p.stats.area;
    for (const e of g.enemies) {
      if (e.dead) continue;
      if (e.lastBannerHit != null && g.elapsed - e.lastBannerHit < 0.5) continue;
      for (const q of w.pos) {
        if (dist2(e.x, e.y, q.x, q.y) < (rr + e.r) * (rr + e.r)) {
          const a = Math.atan2(e.y - q.y, e.x - q.x);
          dealDamage(e, dmg, a, kb, q.x, q.y);
          e.lastBannerHit = g.elapsed;
          e.stagger = Math.max(e.stagger, 0.3);
          break;
        }
      }
    }
  });

  // --- Sound Cannon: the megaphone evolved. A MUCH larger aura that
  //     HARD-STAGGERS (near-total control loss) anything caught in it.
  registerWeapon("bigaura", function (w) {
    const p = g.player;
    const lv = w.level;
    const radius = w.def.radius * p.stats.area * (1 + 0.05 * (lv - 1));
    const dps = w.def.dps * p.stats.dmg * A.levelMult(lv);
    const kb = w.def.kb * (1 + 0.05 * (lv - 1));
    const stagger = w.def.stagger; // hard stagger: ~full control loss
    for (const e of g.enemies) {
      if (e.dead) continue;
      const rr = radius + e.r;
      if (dist2(e.x, e.y, p.x, p.y) > rr * rr) continue;
      e.hp -= dps * playerDamageMult() * STEP;
      if (e.hp <= 0 && !e.dead) { killEnemy(e); continue; }
      const dx = e.x - p.x, dy = e.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      e.ix += (dx / d) * kb;
      e.iy += (dy / d) * kb;
      e.stagger = Math.max(e.stagger, stagger);
    }
  });

  // --- Mass Mobilisation: the solidarity bloc evolved. Allies it summons
  //     NEVER EXPIRE (the evolution's whole point: the bloc keeps growing).
  //     It shares the bloc's summon logic but tags its allies with a permanent
  //     lifetime, so updateAllies never prunes them. ------------------------
  registerWeapon("mobilise", function (w) {
    w.cd -= STEP;
    if (w.cd > 0) return;
    w.cd = w.def.cooldown * g.player.stats.cd;
    const p = g.player;
    const lv = w.level;
    const max = w.def.maxAllies + (lv - 1); // level raises the ceiling a little
    // count the bloc's own (non-flyer) allies; flyer-converted allies are
    // already permanent, so they don't count against the mobilisation cap.
    const mine = g.allies.filter((a) => a.fromMobilisation).length;
    if (mine < max) {
      const a = makeAlly(p.x + rand(-20, 20), p.y + rand(-20, 20), false);
      a.life = 0;
      a.fromMobilisation = true;          // tag: these never expire
      a.permanent = true;                 // the evolved lifetime rule
      g.allies.push(a);
      g.npcSummons++;
      addText("MOBILISED", p.x, p.y - 26, 1.0, A.COLORS.ally);
      if (window.AntifaAudio) window.AntifaAudio.blip(330, 0.08, "triangle");
    }
  });

  /* -------------------------------------------------------------- enemies
     A registry maps an enemy `type` (from data.js) to an AI handler. The
     handler gets (e) — the enemy instance — and mutates its velocity/behaviour
     this frame. Default AI (chase) is provided as a fallback so a new type
     with no handler still moves. */
  const ENEMY_HANDLERS = {};
  function registerEnemy(type, handler) { ENEMY_HANDLERS[type] = handler; }

  // Shared "brawler" AI: chase, wobble, and charge when close.
  function brawlerAI(e) {
    const p = g.player;
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    // charge: surge when inside 220 px
    let sp = e.speed;
    if (d < 220) sp *= 1.55;
    // small perpendicular wobble so the mob doesn't stack in a line
    const w = Math.sin(g.elapsed * 3 + e.seed) * 0.35;
    const cx = dx / d, cy = dy / d;
    e.vx = (cx * Math.cos(w) - cy * Math.sin(w)) * sp;
    e.vy = (cx * Math.sin(w) + cy * Math.cos(w)) * sp;
  }
  registerEnemy("brawler", brawlerAI);

  function defaultAI(e) {
    const p = g.player;
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    e.vx = (dx / d) * e.speed;
    e.vy = (dy / d) * e.speed;
  }
  // Torchbearer (marcher family): slow, tanky, advances in a straight
  // formation line with a strong shared drift — reads as a marching column.
  function marcherAI(e) {
    const p = g.player;
    // A fixed "bearing" per seed keeps a wave marching the same direction,
    // forming a line, while still edging toward the player over time.
    const bearing = (e.seed % 6) * (Math.PI / 3); // 6 evenly-spread directions
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const toward = 0.5, drift = 0.5; // blend of toward-player and fixed bearing
    const ux = (dx / d) * toward + Math.cos(bearing) * drift;
    const uy = (dy / d) * toward + Math.sin(bearing) * drift;
    const ul = Math.sqrt(ux * ux + uy * uy) || 1;
    // steady march, no charge — the whole point is the slow unbroken line
    e.vx = (ux / ul) * e.speed;
    e.vy = (uy / ul) * e.speed;
  }
  registerEnemy("marcher", marcherAI);

  // Troll (swarm family): tiny, very fast, tight zig-zag — a panicked mob.
  function swarmAI(e) {
    const p = g.player;
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const w = Math.sin(g.elapsed * 10 + e.seed) * 0.9; // fast, tight wiggle
    const cx = dx / d, cy = dy / d;
    e.vx = (cx * Math.cos(w) - cy * Math.sin(w)) * e.speed;
    e.vy = (cx * Math.sin(w) + cy * Math.cos(w)) * e.speed;
  }
  registerEnemy("swarm", swarmAI);

  // --- Suit (tank family): tanky, no attack of its own; it walks toward you
  //     and buffss nearby enemies (handled in the buff pass below). -------
  function tankAI(e) {
    const p = g.player;
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    e.vx = (dx / d) * e.speed;
    e.vy = (dy / d) * e.speed;
  }
  registerEnemy("tank", tankAI);

  // --- Propagandist (ranged family): keeps a band distance, strafes, and
  //     fires debuffing shots at you on its own timer. ---------------------
  function rangedAI(e) {
    const p = g.player;
    const def = ENEMY_TYPES[e.key] || {};
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    // keep within the strafe band: retreat if too close, close in if too far
    let sp = e.speed;
    if (d < def.minBand) sp *= -0.9; // back away
    else if (d > def.maxBand) sp *= 1.1; // close the gap
    else sp *= 0.5; // hold and strafe
    // strafe: small perpendicular drift so it doesn't just sit in a line
    const strafe = Math.sin(g.elapsed * 1.5 + e.seed);
    const ux = dx / d, uy = dy / d;
    e.vx = (ux - uy * strafe * 0.6) * sp;
    e.vy = (uy + ux * strafe * 0.6) * sp;
    // fire a debuffing shot on its own timer
    e.fireTimer -= STEP;
    if (e.fireTimer <= 0) {
      e.fireTimer = def.fireInterval;
      // disoriented enemies (in smoke) lose accuracy: spread their shots
      const spread = e.disoriented > 0 ? 1.0 : 0.0;
      const a = Math.atan2(p.y - e.y, p.x - e.x) + (Math.random() * 2 - 1) * spread;
      g.projectiles.push({
        kind: "ebolt",
        x: e.x, y: e.y,
        vx: Math.cos(a) * def.shotSpeed,
        vy: Math.sin(a) * def.shotSpeed,
        dmg: def.shotDmg * (e.suitBuff ? 1 + (def.buffDmg || 0) : 1),
        debuff: def.debuff,
        life: 2.4, r: 5, color: "#ff6a3b",
      });
      if (window.AntifaAudio) window.AntifaAudio.blip(680, 0.05, "sawtooth");
    }
  }
  registerEnemy("ranged", rangedAI);

  // --- Kettle (blockade family): a low, slow physical blockage that follows
  //     you and stops to hold the line, constraining your movement. --------
  function blockadeAI(e) {
    const p = g.player;
    const def = ENEMY_TYPES[e.key] || {};
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    // once it's close it stops and holds — a wall you have to break
    if (d < (def.holdRadius || 74) + e.r) {
      e.vx = 0; e.vy = 0;
      return;
    }
    e.vx = (dx / d) * e.speed;
    e.vy = (dy / d) * e.speed;
  }
  registerEnemy("blockade", blockadeAI);

  // Bystander / boss keep the generic fallback until their own rounds add them.
  for (const t of ["bystander", "boss"]) {
    ENEMY_HANDLERS[t] = defaultAI;
  }

  // --- Nipster (round 4): the enemy that hides among the crowd --------------
  // Phase 1 "hidden": disguised as a bystander - it even wanders like one, so
  // it is visually indistinguishable until it acts. After its lurk timer it
  // Phase 2 "reveals" (fast brawler from here on) and Phase 3 "recruits": it
  // spends a few seconds channeling on an idle bystander, which then converts
  // into a hostile mook. A hit (stagger) interrupts the recruit.
  function nipsterRevealNow(e) {
    e.revealed = true;
    e.revealT = 0;
    addText("!", e.x, e.y - e.r - 6, 1.0, "#ff4757");
    spawnDeathFX(e.x, e.y, "#ff4757");
    if (window.AntifaAudio) window.AntifaAudio.nipsterReveal();
  }
  // Round 4 recruit: a revealed nipster picks the nearest idle bystander within
  // recruitRadius, then "channels" on it for recruitTime seconds (paused while
  // staggered/disoriented). When the channel finishes the bystander is removed
  // from the crowd and re-spawns as a hostile mook at its last position.
  // A per-nipster cooldown (5s) prevents a single nipster from converting the
  // whole crowd before the player can react.
  function recruitBystander(e) {
    if (e.recruitCd > 0) return; // on cooldown after the last conversion
    const def = ENEMY_TYPES[e.key] || {};
    const R = def.recruitRadius || 150;
    const R2 = R * R;
    // Keep the current target if it is still a valid idle bystander in range;
    // otherwise pick the nearest idle bystander.
    let best = e._target;
    if (!best || best.converted || best._channeler !== e || dist2(best.x, best.y, e.x, e.y) > R2) {
      best = null;
      let bd = R2;
      for (const b of g.bystanders) {
        if (b.converted || b._channeler) continue;
        const d2 = dist2(b.x, b.y, e.x, e.y);
        if (d2 < bd) { bd = d2; best = b; }
      }
    }
    if (!best) { e._target = null; e.recruitT = 0; return; }
    if (e.stagger > 0 || e.disoriented > 0) return; // a hit pauses the channel
    best._channeler = e;        // only this nipster is channeling on it now
    e._target = best;
    if (e.recruitT == null) e.recruitT = 0;
    e.recruitT += STEP;
    best.recruited = 0.6; // hold it in place while channeled (blocks fleeing)
    if (e.recruitT >= (def.recruitTime || 3.4)) {
      best.converted = true;
      best._channeler = null;
      g.bystanders.splice(g.bystanders.indexOf(best), 1);
      spawnEnemy("mook", g.stage);
      const m = g.enemies[g.enemies.length - 1];
      if (m) { m.x = clamp(best.x, 20, WORLD.w - 20); m.y = clamp(best.y, 20, WORLD.h - 20); }
      g.npcRecruits++;
      addText("TURNED", m ? m.x : e.x, m ? m.y - 14 : e.y - 14, 1.1, "#ff4757");
      if (window.AntifaAudio) window.AntifaAudio.blip(120, 0.12, "sawtooth");
      e.recruitT = 0;
      e._target = null;
      e.recruitCd = 5; // cooldown before this nipster can convert again
    }
  }
  function nipsterAI(e) {
    const p = g.player;
    const def = ENEMY_TYPES[e.key] || {};
    if (e.recruitCd > 0) e.recruitCd -= STEP;
    if (!e.revealed) {
      // still disguised: lurk in place, drifting like a neutral bystander
      if (e.lurkT == null) e.lurkT = rand(T.nipster.revealMin, T.nipster.revealMax);
      e.lurkT -= STEP;
      if (e.wanderAng == null) e.wanderAng = Math.random() * Math.PI * 2;
      e.wanderAng += (Math.random() - 0.5) * 0.3;
      e.vx = Math.cos(e.wanderAng) * (def.speed || 118) * 0.28;
      e.vy = Math.sin(e.wanderAng) * (def.speed || 118) * 0.28;
      if (e.lurkT <= 0) nipsterRevealNow(e);
      return;
    }
    // revealed: a fast brawler. It PREFERs to hunt the nearest idle bystander
    // (to recruit it) and only chases the player when no bystander is close.
    let target = null;
    if (g.npcRecruits < 40) {
      let bd = 320 * 320; // search wider than recruitRadius so it can approach
      for (const b of g.bystanders) {
        if (b.converted || b._channeler) continue;
        const d2 = dist2(b.x, b.y, e.x, e.y);
        if (d2 < bd) { bd = d2; target = b; }
      }
    }
    const tx = target ? target.x : p.x;
    const ty = target ? target.y : p.y;
    const dx = tx - e.x, dy = ty - e.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    let sp = e.speed;
    if (target) {
      // linger close to the bystander so the recruit channel can finish
      if (d < 40) sp *= 0.35;
      else sp *= 1.2;
      recruitBystander(e);
    } else if (d < 200) {
      sp *= 1.15;
    }
    e.vx = (dx / d) * sp;
    e.vy = (dy / d) * sp;
  }
  registerEnemy("nipster", nipsterAI);

  // --- Ally figures (round 4): independent targeting, lifetime and damage.
  //     Damage scales with how many allies are alive (the bloc build path),
  //     and the Sound System's radius cuts their attack cooldowns.
  function makeAlly(x, y, fromFlyer) {
    return {
      x, y,
      hp: 26, maxHp: 26,
      r: 11,
      color: A.COLORS.ally,
      cd: 0,
      life: 0,
      soundCut: 1,
      fromFlyer: !!fromFlyer,
    };
  }
  function updateAllies() {
    const p = g.player;
    const list = g.allies;
    const n = list.length;
    if (!n) return;
    for (let i = list.length - 1; i >= 0; i--) {
      const a = list[i];
      a.life += STEP;
      // lifetime: bloc summons expire (~7s); flyer-converted AND mobilisation
      // allies are permanent (the Mass Mobilisation evolution's whole point:
      // `permanent` overrides the bloc's expiring rule).
      if (!a.permanent && a.life > 7 && !a.fromFlyer) { list.splice(i, 1); continue; }
      // independent targeting: fight the nearest live enemy on their own
      let t = null, bd = 420 * 420;
      for (const e of g.enemies) {
        if (e.dead) continue;
        const d2 = dist2(e.x, e.y, a.x, a.y);
        if (d2 < bd) { bd = d2; t = e; }
      }
      if (t) {
        const dx = t.x - a.x, dy = t.y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const sp = 125;
        if (d > t.r + a.r + 4) { a.x += (dx / d) * sp * STEP; a.y += (dy / d) * sp * STEP; }
        a.x = clamp(a.x, a.r, WORLD.w - a.r);
        a.y = clamp(a.y, a.r, WORLD.h - a.r);
        a.cd -= STEP * (a.soundCut || 1); // sound system cuts the cooldown
        if (a.cd <= 0 && d <= t.r + a.r + 12) {
          const w = g.weapons.find((w) => w.def.type === "summon");
          let dmg = 11;
          if (w) dmg = w.def.dmg * A.levelMult(w.level) * p.stats.dmg;
          dmg *= (0.5 + 0.12 * n); // the core rule: more alive = each one harder
          a.cd = 0.95;
          dealDamage(t, dmg, Math.atan2(dy, dx), 40, a.x, a.y);
        }
      } else {
        a.cd = Math.min(a.cd, 0); // ready the instant a target appears
      }
    }
  }

  // --- Bystanders (round 4): the neutral crowd. They wander the arena, flee a
  //     REVEALED nipster, and sit still while one is recruiting them. Hidden
  //     nipsters do NOT scare them - that is the whole point of the disguise.
  function updateBystanders() {
    const BT = T.bystander;
    if (g.bystanders.length < BT.target && Math.random() < 0.1) {
      for (let i = 0; i < 2 && g.bystanders.length < BT.target; i++) {
        g.bystanders.push({
          x: rand(60, WORLD.w - 60), y: rand(60, WORLD.h - 60),
          wanderAng: Math.random() * Math.PI * 2,
          recruited: 0,
          converted: false,
        });
      }
    }
    for (const b of g.bystanders) {
      if (b.converted) continue;
      if (b.recruited > 0) { b.recruited -= STEP; continue; } // held while channeled
      let fxF = 0, fyF = 0, fleeing = false;
      for (const e of g.enemies) {
        if (e.dead || e.type !== "nipster" || !e.revealed) continue;
        const dx = b.x - e.x, dy = b.y - e.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < BT.fleeRadius * BT.fleeRadius) {
          const d = Math.sqrt(d2) || 1;
          fxF += dx / d; fyF += dy / d;
          fleeing = true;
        }
      }
      if (fleeing) {
        const L = Math.sqrt(fxF * fxF + fyF * fyF) || 1;
        b.x += (fxF / L) * BT.speed * 2.1 * STEP;
        b.y += (fyF / L) * BT.speed * 2.1 * STEP;
      } else {
        b.wanderAng += (Math.random() - 0.5) * 0.5;
        b.x += Math.cos(b.wanderAng) * BT.speed * STEP;
        b.y += Math.sin(b.wanderAng) * BT.speed * STEP;
      }
      b.x = clamp(b.x, 12, WORLD.w - 12);
      b.y = clamp(b.y, 12, WORLD.h - 12);
    }
  }

  // --- Suit buff aura: each frame, mark every enemy inside a Suit's aura as
  //     buffed (they deal and move faster). The Suits themselves don't attack.
  function applySuitBuffs() {
    const tanks = [];
    for (const e of g.enemies) {
      if (e.dead) continue;
      e.suitBuff = 0;
      if (e.type === "tank") tanks.push(e);
    }
    if (!tanks.length) return;
    for (const t of tanks) {
      const r = (ENEMY_TYPES[t.key] || {}).buffRadius || 120;
      const r2 = (r + t.r) * (r + t.r);
      for (const e of g.enemies) {
        if (e.dead || e.type === "tank") continue;
        if (dist2(e.x, e.y, t.x, t.y) < r2) e.suitBuff = 1;
      }
    }
  }

  /* --------------------------------------------------------------- damage */
  // Effective weapon-damage multiplier, folded in with any active player debuffs
  // (e.g. a Propagandist "demoralize" that weakens your output while it lasts).
  function playerDamageMult() {
    let m = 1;
    for (const d of g.player.debuffs) {
      if (d.type === "demoralize") m *= Math.max(0, 1 - d.dmg);
    }
    return m;
  }

  function dealDamage(e, dmg, angle, kb, fromX, fromY) {
    e.hp -= dmg * playerDamageMult();
    if (kb) {
      const kx = Math.cos(angle), ky = Math.sin(angle);
      e.ix += kx * kb;   // knockback lives in the impulse channel (decays)
      e.iy += ky * kb;
    }
    spawnHitFX(e.x, e.y, angle);
    if (e.hp <= 0 && !e.dead) killEnemy(e);
  }

  function killEnemy(e) {
    e.dead = true;
    g.kills++;
    addText("+" + e.xp, e.x, e.y - e.r, 0.8, "#46e08a");
    spawnDeathFX(e.x, e.y, e.color);
    if (window.AntifaAudio) window.AntifaAudio.blip(700, 0.05, "triangle");
    // round 5: an elite that dies drops a chest where it fell.
    if (e.elite) {
      const et = T.elite;
      for (let i = 0; i < (et.chestDrops || 1); i++) {
        const jx = e.x + rand(-26, 26);
        const jy = e.y + rand(-26, 26);
        g.chests.push({
          x: clamp(jx, 20, WORLD.w - 20),
          y: clamp(jy, 20, WORLD.h - 20),
          r: 13,
          t: et.chestLife,
          color: et.chestColor || "#f2b52e",
        });
      }
      g.chestsDropped++;
    }
    // grant xp (collected on death for simplicity; a gem field is a later round)
    addXP(e.xp);
  }

  function addXP(n) {
    g.xp += n;
    let need = nextXP();
    while (g.xp >= need && g.level < 8) {
      g.xp -= need;
      g.level++;
      openLevelUp(g.level);
      need = nextXP();
    }
  }

  function nextXP() {
    // cumulative threshold crossed to reach the NEXT level (level->level+1)
    const th = T.levelUp;
    const i = g.level - 1; // 0-based index of the threshold for the next level
    return i < th.length ? th[i] : 999999;
  }

  /* ------------------------------------------------------------- level-up */
  function buildChoices() {
    // Key weapon instances by their DATA key (A.WEAPONS[...]) — not by handler
    // type — because some data keys differ from their type (banner→orbit,
    // megaphone→aura, bloc→summon ...). Keying by type re-offered those weapons
    // as "new" every level-up and let pickUpgrade push duplicate copies.
    // An evolved weapon keeps its base's data key in evolvedFrom, so the base is
    // counted as owned and never re-offered alongside its evolution.
    const owned = {};
    for (const w of g.weapons) {
      if (w.key) owned[w.key] = true;
      if (w.evolvedFrom) owned[w.evolvedFrom] = true;
    }
    const pool = [];
    // 1) level up an owned weapon (real per-level scaling)
    for (const w of g.weapons) {
      if (w.level < 8) pool.push({ kind: "lvl", ref: w.key, name: w.def.name, tag: "Lv " + (w.level + 1) });
    }
    // 2) pick up a weapon you don't have yet
    for (const k in A.WEAPONS) {
      if (!owned[k]) pool.push({ kind: "new", ref: k, name: A.WEAPONS[k].name, tag: "new weapon" });
    }
    // 3) add / stack a passive
    for (const k in A.PASSIVES) {
      pool.push({ kind: "passive", ref: k, name: A.PASSIVES[k].name, tag: "x" + ((g.passives[k] || 0) + 1) });
    }
    return pickN(pool, 3);
  }

  function openLevelUp(lv) {
    g.choicePanel = { level: lv, choices: buildChoices(), t: 0, autoAt: 2.6 };
    if (window.AntifaAudio) window.AntifaAudio.levelUp(); // react: level-up fanfare
  }

  // Weight table used by the autoplay policy when choosing an upgrade.
  // Skewed toward UNLOCKING new weapons (new:default 6) over leveling
  // (lvl:* <= 3) so an unattended run widens into the full arsenal before it
  // deepens — over a few minutes __state.weapons grows to most of the twelve,
  // demonstrating breadth. Once every weapon is owned the "new" choices stop
  // appearing and the run naturally falls back to leveling and passives.
  const AUTOWEIGHT = {
    "lvl:bat": 2,
    "lvl:default": 3,
    "new:default": 6,
    // round-3 defensive/area weapons: the autoplay policy leans on them so an
    // unattended run builds the defensive half of the arsenal, not just bricks.
    "new:banner": 7,
    "new:megaphone": 7,
    "new:paint": 5,
    "new:smoke": 5,
    "new:chain": 6,
    // round-4 ally-side weapons: the bloc build path (sound cuts CDs, bloc
    // summons allies, flyer converts weak enemies, flare strikes randomly).
    "new:flare": 4,
    "new:sound": 8,
    "new:bloc": 8,
    "new:flyer": 7,
    "passive:toecaps": 4,
    "passive:shoes": 3,
    "passive:mask": 3,
    "passive:adrenaline": 2,
    "passive:affinity": 1,
    "passive:spray": 2,
  };

  function pickUpgrade(choice) {
    const p = g.player;
    if (choice.kind === "lvl") {
      const w = g.weapons.find((w) => w.key === choice.ref);
      if (w) w.level = Math.min(8, w.level + 1);
    } else if (choice.kind === "new") {
      // Dedupe on data key / type / evolvedFrom so a base whose evolution is
      // already held can never be re-added alongside its evolution, no matter
      // which path (level-up, autoplay, or debug) calls this.
      const def = A.WEAPONS[choice.ref];
      if (def && !g.weapons.some((w) =>
        w.key === choice.ref || w.def.type === def.type || w.evolvedFrom === choice.ref
      )) {
        g.weapons.push({ key: choice.ref, def, level: 1, cd: 0 });
      }
    } else if (choice.kind === "passive") {
      g.passives[choice.ref] = (g.passives[choice.ref] || 0) + 1;
    }
    recalc();
    // round 5: maxing a weapon while its paired passive is held can evolve it
    // (a chest is the canonical trigger, but this path covers maxing via level-
    // ups; the g.evolutions flag keeps it idempotent either way).
    tryEvolve();
  }

  function chooseUpgrade(idx) {
    const c = g.choicePanel;
    if (!c || c.choices[idx] == null) return;
    pickUpgrade(c.choices[idx]);
    g.choicePanel = null;
    addText("LEVEL " + g.level, g.player.x, g.player.y - 30, 1.2, "#ffffff");
    if (window.AntifaAudio) window.AntifaAudio.blip(1000, 0.12, "sine");
  }

  function autoplayChoose() {
    const c = g.choicePanel;
    if (!c) return;
    let best = c.choices[0], bestW = -1;
    for (const ch of c.choices) {
      const key = ch.kind === "lvl"
        ? ("lvl:" + ch.ref)
        : ch.kind === "new"
        ? ("new:" + ch.ref)
        : ("passive:" + ch.ref);
      const w = AUTOWEIGHT[key] != null ? AUTOWEIGHT[key] : AUTOWEIGHT[ch.kind + ":default"];
      if (w > bestW) { bestW = w; best = ch; }
    }
    pickUpgrade(best);
    g.choicePanel = null;
    if (window.AntifaAudio) window.AntifaAudio.blip(1000, 0.12, "sine");
  }

  /* --------------------------------------------------------------- input */
  const KEYMAP = {
    KeyW: [0, -1], ArrowUp: [0, -1],
    KeyS: [0, 1], ArrowDown: [0, 1],
    KeyA: [-1, 0], ArrowLeft: [-1, 0],
    KeyD: [1, 0], ArrowRight: [1, 0],
  };

  function isTouchDevice() {
    return ("ontouchstart" in window) || (navigator.maxTouchPoints > 0);
  }

  function firstGesture() {
    if (g.firstGesture) return;
    g.firstGesture = true;
    if (window.AntifaAudio) window.AntifaAudio.start();
  }

  function handleKeyDown(e) {
    if (e.repeat) return;
    firstGesture();
    const code = e.code;
    if (code === "KeyM") { toggleMute(); return; }
    if (g.mode === "title") {
      if (code === "Enter" || code === "Space") { startRun(false); return; }
    } else if (g.mode === "ended") {
      if (code === "Enter" || code === "Space") { startRun(g.autoplay); return; }
    } else if (g.mode === "running") {
      if (g.choicePanel) {
        if (code === "Digit1") chooseUpgrade(0);
        else if (code === "Digit2") chooseUpgrade(1);
        else if (code === "Digit3") chooseUpgrade(2);
      }
    }
    if (KEYMAP[code]) {
      g.keys[code] = true;
      if (!isTouchDevice() && g.mode === "title") startRun(false);
      e.preventDefault();
    }
  }

  function handleKeyUp(e) {
    if (KEYMAP[e.code]) g.keys[e.code] = false;
  }

  function canvasPos(e) {
    const r = canvas.getBoundingClientRect();
    const cx = e.clientX != null ? e.clientX : (e.touches && e.touches[0] ? e.touches[0].clientX : 0);
    const cy = e.clientY != null ? e.clientY : (e.touches && e.touches[0] ? e.touches[0].clientY : 0);
    return { x: cx - r.left, y: cy - r.top };
  }

  function handleTouchStart(e) {
    e.preventDefault();
    firstGesture();
    const pos = canvasPos(e.changedTouches ? e.changedTouches[0] : e);
    // mute button tap
    const mb = g.muteBtn;
    if (dist2(pos.x, pos.y, mb.x, mb.y) < (mb.r + 12) * (mb.r + 12)) {
      toggleMute();
      return;
    }
    if (g.mode === "title") { startRun(false); return; }
    if (g.mode === "ended") { startRun(g.autoplay); return; } // tap to replay
    if (g.mode === "running" && g.choicePanel) {
      // tap a choice box
      const c = g.choicePanel;
      const idx = choiceBoxHit(pos.x, pos.y, c);
      if (idx != null) { chooseUpgrade(idx); return; }
    }
    // otherwise: start a virtual joystick anchored at the touch point
    const t = e.changedTouches ? e.changedTouches[0] : e;
    g.joy = { active: true, id: t.identifier, ox: pos.x, oy: pos.y, x: pos.x, y: pos.y };
  }

  function handleTouchMove(e) {
    e.preventDefault();
    if (!g.joy.active) return;
    for (const t of e.changedTouches) {
      if (t.identifier === g.joy.id) {
        const pos = { x: t.clientX - canvas.getBoundingClientRect().left, y: t.clientY - canvas.getBoundingClientRect().top };
        g.joy.x = pos.x;
        g.joy.y = pos.y;
      }
    }
  }

  function handleTouchEnd(e) {
    e.preventDefault();
    if (!g.joy.active) return;
    for (const t of e.changedTouches) {
      if (t.identifier === g.joy.id) {
        g.joy.active = false;
        g.joy.id = null;
      }
    }
  }

  function toggleMute() {
    if (!window.AntifaAudio) return;
    window.AntifaAudio.setMuted(!window.AntifaAudio.isMuted());
  }

  // Hit-test the three level-up boxes (positions match the render layout).
  function choiceBoxHit(x, y, c) {
    const boxes = choiceBoxes(c);
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return i;
    }
    return null;
  }

  function currentInput() {
    // Returns a unit-ish vector from keyboard or the touch joystick.
    let ix = 0, iy = 0;
    for (const code in g.keys) {
      const v = KEYMAP[code];
      if (!v) continue;
      ix += v[0];
      iy += v[1];
    }
    if (g.joy.active) {
      const dx = g.joy.x - g.joy.ox, dy = g.joy.y - g.joy.oy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 12) {
        const m = Math.min(1, d / 45);
        ix += (dx / d) * m;
        iy += (dy / d) * m;
      }
    }
    const len = Math.sqrt(ix * ix + iy * iy);
    if (len > 1) { ix /= len; iy /= len; }
    return { x: ix, y: iy, len: Math.min(1, len) };
  }

  // Autoplay scripted policy: kite away from the nearest cluster, weighing
  // ranged/boss/blockade threats heavier, steer clear of world walls, and ease
  // back toward centre when nothing is pressing.
  //
  // Key idea: instead of summing raw flee vectors from every enemy (which cancel
  // when you are surrounded and leave the player pinned), bucket threats into
  // directional sectors, find the sector with the highest pressure, and run
  // AWAY from that cluster. This always produces motion, matches the spec's
  // "kite away from the nearest cluster", and makes ranged/boss threats the
  // direction we flee first.
  function autoplayInput() {
    const p = g.player;
    const SECTORS = 12;
    // pressure per sector, weighted by proximity and threat type
    const press = new Array(SECTORS).fill(0);
    const cx = new Array(SECTORS).fill(0); // weighted centroid x per sector
    const cy = new Array(SECTORS).fill(0);
    let anyNear = 0;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const dx = e.x - p.x, dy = e.y - p.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 520 * 520) continue; // react within ~520 px
      const d = Math.sqrt(d2) || 1;
      let w = (1 - Math.min(1, d / 520)) * 2.2 + 0.4; // closer = more pressure
      if (e.type === "ranged") w *= 2.4;
      if (e.type === "boss") w *= 2.6;
      if (e.type === "blockade") w *= 1.5;
      const a = Math.atan2(dy, dx);
      const s = ((Math.floor((a + Math.PI) / (Math.PI * 2) * SECTORS) % SECTORS) + SECTORS) % SECTORS;
      press[s] += w;
      cx[s] += dx * w;
      cy[s] += dy * w;
      anyNear += 1;
    }
    // pick the worst (highest-pressure) sector and its centroid direction
    let worst = -1, wmax = 0.0001;
    for (let i = 0; i < SECTORS; i++) if (press[i] > wmax) { wmax = press[i]; worst = i; }
    let fx = 0, fy = 0;
    if (worst >= 0) {
      // run directly AWAY from the centroid of the worst cluster
      const dx = cx[worst], dy = cy[worst];
      const L = Math.sqrt(dx * dx + dy * dy) || 1;
      fx = -(dx / L);
      fy = -(dy / L);
    }
    // wall avoidance: push back from any edge we are approaching
    const M = 240;
    if (p.x < M) fx += (M - p.x) / M * 0.7;
    if (p.x > WORLD.w - M) fx -= (p.x - (WORLD.w - M)) / M * 0.7;
    if (p.y < M) fy += (M - p.y) / M * 0.7;
    if (p.y > WORLD.h - M) fy -= (p.y - (WORLD.h - M)) / M * 0.7;
    // gentle centering only when there is essentially no threat near; when a
    // flee direction is active it must dominate the centering pull so the
    // player actually kites away instead of oscillating around the centre.
    if (anyNear === 0) {
      fx += (WORLD.w / 2 - p.x) / (WORLD.w / 2) * 0.3;
      fy += (WORLD.h / 2 - p.y) / (WORLD.h / 2) * 0.3;
    }
    const len = Math.sqrt(fx * fx + fy * fy);
    if (len > 1) { fx /= len; fy /= len; }
    return { x: fx, y: fy, len: Math.min(1, len) };
  }

  /* --------------------------------------------------------- run lifecycle */
  function startRun(autoplay) {
    firstGesture();
    resetRun();
    g.mode = "running";
    g.autoplay = !!autoplay;
    g.spawnTimer = 0; // first wave fires on the next tick
    spawnWave();      // seed an immediate wave so the run is alive at once
    if (window.AntifaAudio) window.AntifaAudio.start();
  }

  function resetRun() {
    const p = g.player;
    p.x = WORLD.w / 2; p.y = WORLD.h / 2;
    p.vx = p.vy = 0;
    p.facing = Math.PI;
    p.hp = PLAYER.maxHp;
    p.iFrame = 0;
    p.debuffs = [];
    g.passives = {};
    recalc();
    g.weapons = [{ key: START_WEAPON, def: A.WEAPONS[START_WEAPON], level: 1, cd: 0.2 }];
    g.enemies = [];
    g.particles = [];
    g.texts = [];
    g.projectiles = [];
    g.zones = [];
    g.bystanders = [];
    g.allies = [];
    g.chests = [];          // round 5: cleared at run start
    g.eliteTimer = T.elite.interval; // round 5: first elite comes after the interval
    g.evolutions = {};      // round 5: no evolutions yet this run
    g.nipsterTimer = T.nipster.firstAt;
    g.npcRecruits = 0;
    g.npcConversions = 0;
    g.npcSummons = 0;
    g.alliesMax = 0;
    // round 5 counters reset
    g.elitesSpawned = 0;
    g.chestsDropped = 0;
    g.chestsOpened = 0;
    g.evolutionsFired = 0;
    g.cdAuraTicks = 0;
    g.flareStrikes = 0;
    g.kills = 0;
    g.level = 1;
    g.xp = 0;
    g.elapsed = 0;
    g.alive = true; // fresh run starts alive
    g.stage = 1;
    g.stageTimer = 0;
    g.spawnTimer = 0.4;
    g.lastWave = 0;
    g.choicePanel = null;
    g.banner = { text: "DISTRICT 1", t: 2.0 };
    g.shake = 0;
  }

  function endRun(result) {
    g.mode = "ended";
    g.alive = result === "victory";
    g.endedResult = result;
    if (result === "death" && window.AntifaAudio) window.AntifaAudio.death(); // react: death sting
  }

  /* --------------------------------------------------------------- spawning */
  function spawnWave() {
    const stage = g.stage;
    // Rising density: base per-stage growth PLUS a continuous ramp with
    // elapsed time, so waves get steadily bigger through the whole run.
    const timeRamp = 1 + Math.min(2.2, (g.elapsed / 60) * 0.5); // 1x -> 3.2x over a few min
    const count = Math.max(3, Math.floor(T.wave.basePerWave * (1 + 0.4 * (stage - 1)) * timeRamp));
    // goons dominate the wave; other archetypes trickle in on later stages.
    const mix = ["goon", "goon", "goon", "goon", "goon", "goon", "goon", "goon", "goon"];
    if (stage >= 2) { mix.push("torch", "troll", "troll"); }
    if (stage >= 3) { mix.push("suit", "propagandist"); }
    if (stage >= 4) { mix.push("kettle", "propagandist"); }
    const p = g.player;
    for (let i = 0; i < count; i++) {
      const key = mix[Math.floor(Math.random() * mix.length)];
      spawnEnemy(key, stage);
    }
  }

  function spawnEnemy(key, stage) {
    const def = ENEMY_TYPES[key];
    if (!def) return;
    const p = g.player;
    // spawn just outside the visible ring around the player
    const ang = Math.random() * Math.PI * 2;
    const rr = Math.max(W, H) * 0.5 + rand(20, 90); // just outside the visible ring
    const x = clamp(p.x + Math.cos(ang) * rr, 20, WORLD.w - 20);
    const y = clamp(p.y + Math.sin(ang) * rr, 20, WORLD.h - 20);
    const t = 1 + 0.25 * (stage - 1);
    const baseSpeed = def.speed * (1 + 0.05 * (stage - 1));
    const e = {
      key: key,
      type: def.type,
      x: x, y: y,
      vx: 0, vy: 0, // base velocity (set by the AI each frame)
      ix: 0, iy: 0,  // knockback / repel impulse (decays)
      baseSpeed: baseSpeed, // before per-frame buff/slow/stagger modifiers
      speed: baseSpeed,
      hp: Math.round(def.hp * t),
      maxHp: Math.round(def.hp * t),
      dmg: def.dmg * t,
      r: def.r,
      xp: def.xp,
      color: def.color,
      seed: Math.random() * 100,
      dead: false,
      iFrame: 0,
      // round-3 behaviour state (all defaulted here so every type is uniform)
      fireTimer: rand(0.4, def.fireInterval || 1.5), // ranged shot clock
      disoriented: 0, // seconds of lost targeting (smoke)
      stagger: 0, // seconds of staggered control (megaphone / banner)
      slow: 0, // seconds of speed debuff (paint)
      accDebuff: 0, // seconds of accuracy debuff (paint)
      suitBuff: 0, // per-frame: 1 if inside a suit's buff aura
    };
    g.enemies.push(e);
  }

  /* ------------------------------------------------- round 5: elite + chest
     An elite is a tanky special enemy spawned on a timer. On death it drops a
     chest where it fell. Opening a chest (walking onto it) is the trigger that
     fires any evolution whose preconditions (maxed base weapon + held passive)
     are all met at that moment. This is the core of the genre: level tracking,
     an inventory precondition check, a pickup trigger, and a replacement weapon
     with genuinely new behaviour. */
  function spawnElite() {
    const def = ENEMY_TYPES.elite;
    if (!def) return;
    const p = g.player;
    const ang = Math.random() * Math.PI * 2;
    const rr = Math.max(W, H) * 0.5 + rand(20, 60);
    const x = clamp(p.x + Math.cos(ang) * rr, 20, WORLD.w - 20);
    const y = clamp(p.y + Math.sin(ang) * rr, 20, WORLD.h - 20);
    const t = 1 + 0.2 * (g.stage - 1); // a little tougher each district
    g.enemies.push({
      key: "elite", type: "brawler", // walks in like a big brawler, charges you
      elite: true, // marker: drops a chest on death
      x: x, y: y, vx: 0, vy: 0, ix: 0, iy: 0,
      baseSpeed: def.speed, speed: def.speed,
      hp: Math.round(def.hp * t), maxHp: Math.round(def.hp * t),
      dmg: def.dmg * t, r: def.radius, xp: def.xp,
      color: def.color,
      seed: Math.random() * 100, dead: false, iFrame: 0,
      fireTimer: 1.5, disoriented: 0, stagger: 0, slow: 0, accDebuff: 0, suitBuff: 0,
    });
    addText("ELITE", x, y - def.radius, 1.0, def.color);
    g.elitesSpawned++;
  }

  // A chest that the player has opened (or will open). It grants a big XP bump
  // and, if a recipe is ready, fires the evolution immediately.
  function openChest(c) {
    addXP(T.elite.chestXp || 60);
    spawnDeathFX(c.x, c.y, "#ffd24a");
    addText("CHEST", c.x, c.y - 18, 1.1, "#ffd24a");
    if (window.AntifaAudio) window.AntifaAudio.blip(880, 0.14, "triangle");
    g.chestsOpened++;
    // Try every evolution recipe; fire any whose preconditions are all met.
    tryEvolve();
  }

  // Check every evolution recipe. For each one whose base weapon is MAXED and
  // whose passive is held, replace that weapon with its evolved form. Firing
  // here is idempotent via the g.evolutions flag, so it is safe to call from
  // both a chest pickup and a level-up that maxes a weapon.
  function tryEvolve() {
    for (const key in A.EVOLUTIONS) {
      if (g.evolutions[key]) continue; // already evolved this run
      const evo = A.EVOLUTIONS[key];
      const base = g.weapons.find((w) => w.def.type === evo.from);
      if (!base) continue;                       // base weapon not owned
      if (base.level < 8) continue;              // not maxed yet
      if (!(g.passives[evo.passive] > 0)) continue; // passive not held
      // Precondition satisfied -> replace the base weapon with the evolved one.
      const evolvedDef = A.WEAPONS[evo.evolved];
      if (!evolvedDef) continue;
      // Keep the level (starts maxed) and carry the existing cooldown forward.
      // Record the base's DATA key so buildChoices keeps the base marked as
      // owned (it must not be re-offered alongside its evolution), then re-key
      // the instance to the evolved weapon's data key.
      base.evolvedFrom = base.key || evo.from;
      base.key = evo.evolved;
      base.def = evolvedDef;
      base.level = 8;
      base.evolvedKey = key;
      g.evolutions[key] = true;
      g.evolutionsFired++;
      const p = g.player;
      addText(evo.name.toUpperCase() + "!", p.x, p.y - 34, 1.6, evo.color || "#ffffff");
      g.shake = 0.4;
      if (window.AntifaAudio) window.AntifaAudio.levelUp();
    }
  }

  /* --------------------------------------------------------------- FX */
  function spawnHitFX(x, y, ang) {
    g.particles.push({ x, y, vx: Math.cos(ang) * 60, vy: Math.sin(ang) * 60, t: 0.15, color: "#ffffff", r: 3 });
  }
  function spawnDeathFX(x, y, color) {
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * Math.PI * 2;
      g.particles.push({ x, y, vx: Math.cos(a) * rand(30, 120), vy: Math.sin(a) * rand(30, 120), t: rand(0.3, 0.6), color: color || "#888", r: rand(2, 4) });
    }
  }
  function addText(text, x, y, t, color) {
    g.texts.push({ text, x, y, t: t || 1, color: color || "#fff", vy: -30 });
  }

  /* ----------------------------------------------------- projectiles / zones
     Generic updaters for the round-2 weapon families. Brick is a straight
     piercing bolt; molotov is a parabolic lobe that becomes a burning pool on
     impact; chain flies out, flips, and flies back (cutting on both legs).
     All read their stats off the projectile record, so behaviour is generic. */
  function damageOnly(e, dmg) {
    // continuous (no-fx, no-knockback) damage for zones/burn
    e.hp -= dmg;
    if (e.hp <= 0 && !e.dead) killEnemy(e);
  }

  function updateProjectiles() {
    const list = g.projectiles;
    const p = g.player;
    for (let i = list.length - 1; i >= 0; i--) {
      const pr = list[i];
      if (pr.kind === "ebolt") {
        // enemy (Propagandist) shot — travels toward the player, applies a debuff
        pr.x += pr.vx * STEP; pr.y += pr.vy * STEP;
        pr.life -= STEP;
        if (dist2(pr.x, pr.y, p.x, p.y) < (pr.r + p.r) * (pr.r + p.r)) {
          const dmg = Math.max(1, pr.dmg - p.stats.armor);
          p.hp -= dmg;
          if (pr.debuff) {
            // apply / refresh the debuff on the player
            let found = false;
            for (const d of p.debuffs) {
              if (d.type === pr.debuff.type) { d.timer = pr.debuff.dur; found = true; break; }
            }
            if (!found) p.debuffs.push({ type: pr.debuff.type, dmg: pr.debuff.dmg, timer: pr.debuff.dur });
            addText("WEAKENED", p.x, p.y - 22, 0.8, "#ff6a3b");
          }
          spawnHitFX(p.x, p.y, Math.atan2(pr.vy, pr.vx));
          if (window.AntifaAudio) window.AntifaAudio.blip(140, 0.09, "sawtooth");
          list.splice(i, 1);
          continue;
        }
        if (pr.life <= 0) list.splice(i, 1);

      } else if (pr.kind === "brick") {
        pr.x += pr.vx * STEP; pr.y += pr.vy * STEP;
        pr.life -= STEP;
        for (const e of g.enemies) {
          if (e.dead || pr.hit[e]) continue;
          const rr = e.r + pr.r;
          if (dist2(pr.x, pr.y, e.x, e.y) < rr * rr) {
            pr.hit[e] = true;
            const a = Math.atan2(pr.vy, pr.vx);
            dealDamage(e, pr.dmg, a, 40, pr.x, pr.y); // light push; pierces on
          }
        }
        if (pr.life <= 0) list.splice(i, 1);

      } else if (pr.kind === "molotov") {
        pr.t += STEP;
        const f = Math.min(1, pr.t / pr.T);
        pr.x = pr.sx + (pr.tx - pr.sx) * f;
        pr.y = pr.sy + (pr.ty - pr.sy) * f;
        pr.z = pr.arc * Math.sin(Math.PI * f); // lobe height
        if (f >= 1) {
          for (const e of g.enemies) {
            if (e.dead) continue;
            const rr = pr.splash + e.r;
            if (dist2(pr.x, pr.y, e.x, e.y) < rr * rr) {
              const a = Math.atan2(e.y - pr.y, e.x - pr.x);
              dealDamage(e, pr.dmg, a, 120, pr.x, pr.y);
            }
          }
          g.zones.push({
            kind: "fire", x: pr.x, y: pr.y, r: pr.poolR,
            dmg: pr.poolDmg, life: pr.poolLife, max: pr.poolLife,
          });
          spawnDeathFX(pr.x, pr.y, pr.color);
          if (window.AntifaAudio) window.AntifaAudio.blip(120, 0.14, "sawtooth");
          list.splice(i, 1);
        }

      } else if (pr.kind === "chain") {
        pr.dist += pr.speed * STEP;
        if (pr.phase === "out" && pr.dist >= pr.maxDist) {
          pr.phase = "back"; pr.vx = -pr.vx; pr.vy = -pr.vy; // return leg
        }
        pr.x += pr.vx * STEP; pr.y += pr.vy * STEP;
        for (const e of g.enemies) {
          if (e.dead || pr.hit[e]) continue;
          const rr = e.r + pr.r + 4; // a cutting line, a bit generous
          if (dist2(pr.x, pr.y, e.x, e.y) < rr * rr) {
            pr.hit[e] = true;
            const a = Math.atan2(pr.vy, pr.vx);
            dealDamage(e, pr.dmg, a, 60, pr.x, pr.y);
          }
        }
        // retract once it has come back to the thrower
        if (pr.phase === "back" && dist2(pr.x, pr.y, p.x, p.y) < 28 * 28) {
          list.splice(i, 1);
        }
      }
    }
  }

  function updateZones() {
    const list = g.zones;
    for (let i = list.length - 1; i >= 0; i--) {
      const z = list[i];
      z.life -= STEP;
      for (const e of g.enemies) {
        if (e.dead) continue;
        const rr = z.r + e.r;
        if (dist2(z.x, z.y, e.x, e.y) >= rr * rr) continue;
        if (z.kind === "fire") {
          // molotov burning pool: damage per second
          damageOnly(e, z.dmg * STEP);
        } else if (z.kind === "paint") {
          // paint splatter: slow + accuracy debuff (no damage)
          e.slow = Math.max(e.slow, z.slowDur);
          e.accDebuff = Math.max(e.accDebuff, z.accDur);
        } else if (z.kind === "smoke") {
          // smoke: the enemy loses its target while inside (wander)
          e.disoriented = Math.max(e.disoriented, z.disorient);
        }
      }
      if (z.life <= 0) list.splice(i, 1);
    }
  }

  /* --------------------------------------------------------------- update */
  function update() {
    // --- level-up PAUSES the run. While the three choices are on screen the
    //     player, enemies, weapons, zones and the elapsed clock all freeze;
    //     only the panel (and drifting particles) run. This is the genre
    //     standard: the game halts so you can pick an upgrade. Autoplay picks
    //     by its weight table after a short beat; a manual run picks on
    //     1/2/3 or a tap, with a safety timeout so an unattended run resumes.
    if (g.choicePanel) {
      const cp = g.choicePanel;
      cp.t += STEP;
      if (g.autoplay) {
        if (cp.t >= 1.1) autoplayChoose();
      } else if (cp.t >= (cp.autoAt || 2.6)) {
        chooseUpgrade(0);
      }
      for (let i = g.particles.length - 1; i >= 0; i--) {
        const pt = g.particles[i];
        pt.t -= STEP; pt.x += pt.vx * STEP; pt.y += pt.vy * STEP;
        pt.vx *= 0.9; pt.vy *= 0.9;
        if (pt.t <= 0) g.particles.splice(i, 1);
      }
      if (g.shake > 0) g.shake -= STEP;
      return; // frozen: no clock, no enemies, no weapons, no spawning
    }

    g.elapsed += STEP;
    g.stageTimer += STEP;
    if (g.banner && (g.banner.t -= STEP) <= 0) g.banner = null;
    if (g.shake > 0) g.shake -= STEP;
    batSwing = Math.max(0, batSwing - STEP);

    // stage progression
    if (g.stage < T.stages && g.stageTimer >= T.stageDuration) {
      g.stage++;
      g.stageTimer = 0;
      g.banner = { text: "DISTRICT " + g.stage, t: 2.0 };
    }

    // --- wave spawning (rising density dial, per stage) ---
    g.spawnTimer -= STEP;
    if (g.spawnTimer <= 0 && g.enemies.length < 150) {
      const stageT = (g.stage - 1) / (T.stages - 1); // 0..1
      const interval = T.wave.baseInterval - (T.wave.baseInterval - T.wave.minInterval) * stageT;
      g.spawnTimer = Math.max(T.wave.minInterval, interval * (0.85 + 0.3 * Math.random()));
      spawnWave();
    }

    // --- round 4: disguised-nipster spawner (spawns near the player, among
    //     the crowd, not at the world edge like normal enemies) -------------
    g.nipsterTimer -= STEP;
    const hiddenNips = g.enemies.filter((e) => e.type === "nipster" && !e.revealed).length;
    if (g.nipsterTimer <= 0 && hiddenNips < T.nipster.maxHidden) {
      g.nipsterTimer = T.nipster.spawnEvery;
      const nDef = ENEMY_TYPES.nipster;
      const ang = Math.random() * Math.PI * 2;
      const rr = rand(80, 220);
      const nx = clamp(g.player.x + Math.cos(ang) * rr, 20, WORLD.w - 20);
      const ny = clamp(g.player.y + Math.sin(ang) * rr, 20, WORLD.h - 20);
      const t = 1 + 0.25 * (g.stage - 1);
      g.enemies.push({
        key: "nipster", type: "nipster",
        x: nx, y: ny, vx: 0, vy: 0, ix: 0, iy: 0,
        baseSpeed: nDef.speed, speed: nDef.speed,
        hp: Math.round(nDef.hp * t), maxHp: Math.round(nDef.hp * t),
        dmg: nDef.dmg * t, r: nDef.radius, xp: nDef.xp,
        // hidden: disguised as a bystander (grey) until it reveals
        color: T.bystander.color,
        seed: Math.random() * 100,
        dead: false, iFrame: 0,
        fireTimer: 0, disoriented: 0, stagger: 0, slow: 0, accDebuff: 0, suitBuff: 0,
        revealed: false,
        lurkT: rand(T.nipster.revealMin, T.nipster.revealMax),
        recruitT: 0, recruitCd: 0,
      });
    }

    // --- round 5: elite spawner. Every `T.elite.interval` seconds an elite
    //     walks in from the world edge (a tanky special that drops a chest on
    //     death). The player must reach the chest to trigger any ready
    //     evolution, so the whole loop is player-driven. ---------------------
    if (g.elapsed > T.elite.firstAt) {
      g.eliteTimer -= STEP;
      if (g.eliteTimer <= 0 && g.enemies.length < 150) {
        g.eliteTimer = T.elite.interval;
        spawnElite();
      }
    }

    // --- round 5: chests. They sit where the elite fell; opening one is a
    //     proximity trigger (the player walks onto it). Opening may fire an
    //     evolution whose preconditions are all met. -------------------------
    {
      const p2 = g.player;
      for (let i = g.chests.length - 1; i >= 0; i--) {
        const c = g.chests[i];
        c.t -= STEP; // slow fade-out if left unclaimed
        if (c.t <= 0) { g.chests.splice(i, 1); continue; }
        if (dist2(c.x, c.y, p2.x, p2.y) < (c.r + p2.r) * (c.r + p2.r)) {
          openChest(c);
          g.chests.splice(i, 1);
        }
      }
    }

    // --- player ---
    const p = g.player;
    const inp = g.autoplay ? autoplayInput() : currentInput();
    if (inp.len > 0.01) {
      p.vx = inp.x * PLAYER.baseSpeed * p.stats.speed;
      p.vy = inp.y * PLAYER.baseSpeed * p.stats.speed;
      p.facing = Math.atan2(inp.y, inp.x);
    } else {
      p.vx = 0; p.vy = 0;
    }
    p.x = clamp(p.x + p.vx * STEP, p.r, WORLD.w - p.r);
    p.y = clamp(p.y + p.vy * STEP, p.r, WORLD.h - p.r);
    if (p.iFrame > 0) p.iFrame -= STEP;
    // decay active player debuffs (e.g. Propagandist "demoralize")
    for (let i = p.debuffs.length - 1; i >= 0; i--) {
      p.debuffs[i].timer -= STEP;
      if (p.debuffs[i].timer <= 0) p.debuffs.splice(i, 1);
    }

    // --- weapons ---
    // The Sound System (cdaura) sets g._soundCdMult during the loop below
    // (1 - reduction); reset it to 1 each frame so the aura only applies
    // while it is owned and active.
    g._soundCdMult = 1;
    for (const w of g.weapons) {
      const h = WEAPON_HANDLERS[w.def.type];
      if (h) h(w);
    }
    // Post-loop nudge: while the aura is up, decrement every weapon's cooldown
    // a little extra so the aura has a real, measurable effect on recharge.
    if (g._soundCdMult < 1) {
      const extra = STEP * (1 - g._soundCdMult);
      for (const w of g.weapons) if (w.cd > 0) w.cd -= extra;
    }

    // --- projectiles (brick / molotov / chain) and zones (burning pools) ---
    updateProjectiles();
    updateZones();
    updateFirewalls(); // round 5: the Firewall wall persists and burns/repels

    // --- enemies ---
    updateEnemies();

    // --- round 4: neutral crowd + allied figures ---
    g.alliesMax = Math.max(g.alliesMax, g.allies.length);
    updateBystanders();
    updateAllies();

    // --- particles / texts ---
    for (let i = g.particles.length - 1; i >= 0; i--) {
      const pt = g.particles[i];
      pt.t -= STEP;
      pt.x += pt.vx * STEP;
      pt.y += pt.vy * STEP;
      pt.vx *= 0.9; pt.vy *= 0.9;
      if (pt.t <= 0) g.particles.splice(i, 1);
    }
    for (let i = g.texts.length - 1; i >= 0; i--) {
      const tx = g.texts[i];
      tx.t -= STEP;
      tx.y += tx.vy * STEP;
      if (tx.t <= 0) g.texts.splice(i, 1);
    }

    // --- camera ---
    const cam = g.cam;
    cam.x = clamp(p.x - W / 2, 0, Math.max(0, WORLD.w - W));
    cam.y = clamp(p.y - H / 2, 0, Math.max(0, WORLD.h - H));
    if (WORLD.w < W) cam.x = -(W - WORLD.w) / 2;
    if (WORLD.h < H) cam.y = -(H - WORLD.h) / 2;

    // --- end conditions ---
    if (p.hp <= 0) {
      endRun("death");
    } else if (g.stage >= T.stages && g.enemies.length === 0 && g.elapsed > T.stages * T.stageDuration * 0.5) {
      // final district cleared with time to spare
      if (g.elapsed >= T.stages * T.stageDuration * 0.98) endRun("victory");
    }
  }

  function updateEnemies() {
    const p = g.player;
    const list = g.enemies;
    // per-frame: which enemies are inside a Suit's buff aura
    applySuitBuffs();

    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead) continue;
      // --- decay status effects (seconds) ---
      if (e.disoriented > 0) e.disoriented -= STEP;
      if (e.stagger > 0) e.stagger -= STEP;
      if (e.slow > 0) e.slow -= STEP;
      if (e.accDebuff > 0) e.accDebuff -= STEP;

      // --- AI sets the base velocity (vx/vy) for this frame ---
      const h = ENEMY_HANDLERS[e.type] || defaultAI;
      h(e);

      // --- separation from nearby enemies (light O(n^2), radius-capped) ---
      for (let j = i + 1; j < list.length; j++) {
        const o = list[j];
        if (o.dead) continue;
        const dx = e.x - o.x, dy = e.y - o.y;
        const rr = (e.r + o.r) * 0.9;
        const d2 = dx * dx + dy * dy;
        if (d2 < rr * rr && d2 > 0.01) {
          const d = Math.sqrt(d2);
          const push = (rr - d) / d * 0.5;
          e.vx += dx * push;
          e.vy += dy * push;
          o.vx -= dx * push;
          o.vy -= dy * push;
        }
      }

      // --- apply status multipliers to the base velocity ---
      let m = 1;
      if (e.suitBuff) m *= 1 + (ENEMY_TYPES[e.key] || {}).buffSpeed * 1; // suit buff: +speed
      if (e.slow > 0) m *= 1 - 0.45; // paint: move 45% slower
      if (e.stagger > 0) m *= 0.25;  // staggered: barely in control
      e.vx *= m; e.vy *= m;
      // disoriented: the enemy has lost its target — replace the (player-bound)
      // base velocity with a wandering one so it visibly stops hunting you.
      if (e.disoriented > 0) {
        if (e.wanderAng == null) e.wanderAng = Math.random() * Math.PI * 2;
        e.wanderAng += (Math.random() - 0.5) * 0.4;
        const sp = e.baseSpeed * (e.slow > 0 ? 0.5 : 1) * 0.8;
        e.vx = Math.cos(e.wanderAng) * sp;
        e.vy = Math.sin(e.wanderAng) * sp;
      }

      // --- integrate: base velocity + knockback impulse, then decay impulse ---
      e.x = clamp(e.x + (e.vx + e.ix) * STEP, e.r, WORLD.w - e.r);
      e.y = clamp(e.y + (e.vy + e.iy) * STEP, e.r, WORLD.h - e.r);
      e.ix *= 0.86; e.iy *= 0.86;
      if (e.iFrame > 0) e.iFrame -= STEP;

      // --- contact damage to the player ---
      const rr = e.r + p.r - 4;
      const d2 = dist2(e.x, e.y, p.x, p.y);
      if (d2 < rr * rr && e.dmg > 0 && p.iFrame <= 0) {
        const dmg = Math.max(1, e.dmg - p.stats.armor);
        p.hp -= dmg;
        p.iFrame = PLAYER.iFrame;
        g.shake = 0.18;
        const a = Math.atan2(p.y - e.y, p.x - e.x);
        p.vx += Math.cos(a) * 220;
        p.vy += Math.sin(a) * 220;
        spawnHitFX(p.x, p.y, a);
        if (window.AntifaAudio) window.AntifaAudio.blip(90, 0.1, "sawtooth");
      }
    }

    // purge the dead
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].dead) list.splice(i, 1);
    }
  }

  /* --------------------------------------------------------------- render */
  function render() {
    const cam = g.cam;
    let sx = 0, sy = 0;
    if (g.shake > 0) {
      sx = rand(-4, 4) * (g.shake / 0.2);
      sy = rand(-4, 4) * (g.shake / 0.2);
    }
    ctx.clearRect(0, 0, W, H);
    if (g.mode === "title") {
      drawTitle();
    } else {
      ctx.save();
      ctx.translate(-cam.x + sx, -cam.y + sy);
      drawGround();
      drawZones();
      drawParticles();
      drawBystanders();
      drawChests();   // round 5: chests dropped by elites (under the entities)
      for (const e of g.enemies) drawEnemy(e);
      drawAllies();
      drawPlayer();
      drawWeaponFX();
      drawProjectiles();
      drawTexts();
      ctx.restore();
      drawHUD();
      if (g.choicePanel) drawChoicePanel();
      if (g.mode === "ended") drawEndOverlay();
    }
    drawMuteButton();
  }

  function drawGround() {
    ctx.fillStyle = A.COLORS.bg;
    ctx.fillRect(0, 0, WORLD.w, WORLD.h);
    ctx.strokeStyle = A.COLORS.bgLine;
    ctx.lineWidth = 2;
    const s = 80;
    const x0 = Math.floor(g.cam.x / s) * s;
    const y0 = Math.floor(g.cam.y / s) * s;
    ctx.beginPath();
    for (let x = x0; x < g.cam.x + W + s; x += s) {
      ctx.moveTo(x, g.cam.y - s);
      ctx.lineTo(x, g.cam.y + H + s);
    }
    for (let y = y0; y < g.cam.y + H + s; y += s) {
      ctx.moveTo(g.cam.x - s, y);
      ctx.lineTo(g.cam.x + W + s, y);
    }
    ctx.stroke();
    // world border
    ctx.strokeStyle = "#2a2a3a";
    ctx.lineWidth = 6;
    ctx.strokeRect(0, 0, WORLD.w, WORLD.h);
  }

  function drawPlayer() {
    const p = g.player;
    if (p.iFrame > 0 && Math.floor(p.iFrame * 20) % 2 === 0) return; // blink
    const x = p.x, y = p.y;
    // megaphone aura: a pulsing field drawn UNDER the player so it reads as a
    // zone the player sits inside. (aura family)
    for (const w of g.weapons) {
      if (w.def.type !== "aura") continue;
      const lv = w.level;
      const radius = w.def.radius * p.stats.area * (1 + 0.05 * (lv - 1));
      const pulse = 0.85 + 0.15 * Math.sin(g.elapsed * 6);
      const rr = radius * pulse;
      const c = w.def.color || "#ff5a2b";
      ctx.fillStyle = "rgba(255,80,40,0.10)";
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,110,60," + (0.45 + 0.25 * pulse) + ")";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.stroke();
    }
    // scarf
    ctx.fillStyle = A.COLORS.scarf;
    ctx.beginPath();
    ctx.arc(x, y + 4, 7, 0, Math.PI * 2);
    ctx.fill();
    // hoodie body
    ctx.fillStyle = A.COLORS.hood;
    ctx.beginPath();
    ctx.arc(x, y, p.r, 0, Math.PI * 2);
    ctx.fill();
    // mask (black-bloc) over the face
    ctx.fillStyle = A.COLORS.mask;
    ctx.beginPath();
    ctx.arc(x, y, p.r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    // eye slit
    ctx.fillStyle = "#3a3a44";
    ctx.fillRect(x - 6, y - 3, 12, 3);
    // facing nub
    ctx.fillStyle = A.COLORS.player;
    ctx.beginPath();
    ctx.arc(x + Math.cos(p.facing) * p.r, y + Math.sin(p.facing) * p.r, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawEnemy(e) {
    const x = e.x, y = e.y;
    // body (party-blue family)
    ctx.fillStyle = e.color;
    ctx.beginPath();
    if (e.type === "tank") {
      ctx.rect(x - e.r, y - e.r, e.r * 2, e.r * 2);
    } else {
      ctx.arc(x, y, e.r, 0, Math.PI * 2);
    }
    ctx.fill();
    // type accents
    if (e.type === "brawler") {
      // bomber-jacket stripes
      ctx.fillStyle = "#d81a3f";
      ctx.fillRect(x - e.r * 0.6, y - 2, e.r * 1.2, 4);
    } else if (e.type === "marcher") {
      // torch flame
      ctx.fillStyle = "#ffb347";
      ctx.beginPath();
      ctx.arc(x, y - e.r - 4, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.type === "swarm") {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.type === "ranged") {
      ctx.fillStyle = "#8fd0ff";
      ctx.beginPath();
      ctx.arc(x + 4, y, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.type === "nipster" && e.revealed) {
      // a red ring around a revealed nipster (the "!" it showed on reveal)
      ctx.strokeStyle = "#ff4757";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, e.r + 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    // hp bar (visible, per spec)
    if (e.hp < e.maxHp) {
      const w = e.r * 2;
      const frac = clamp(e.hp / e.maxHp, 0, 1);
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(x - w / 2, y - e.r - 8, w, 4);
      ctx.fillStyle = e.type === "boss" ? "#ffd24a" : "#d81a3f";
      ctx.fillRect(x - w / 2, y - e.r - 8, w * frac, 4);
    }
  }

  // --- round 4: bystanders (neutral crowd) and allies (bloc / flyer) ---
  function drawBystanders() {
    const BT = T.bystander;
    for (const b of g.bystanders) {
      if (b.converted) continue;
      ctx.fillStyle = BT.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, BT.radius, 0, Math.PI * 2);
      ctx.fill();
      // a small dark dot for the face (reads as a neutral civilian)
      ctx.fillStyle = "#3a3a44";
      ctx.beginPath();
      ctx.arc(b.x, b.y - 2, 3, 0, Math.PI * 2);
      ctx.fill();
      // if being recruited, a red pulse ring
      if (b.recruited > 0) {
        const pulse = 0.5 + 0.5 * Math.sin(g.elapsed * 8);
        ctx.strokeStyle = "rgba(255,71,87," + (0.4 + 0.4 * pulse) + ")";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, BT.radius + 4 + 2 * pulse, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  function drawAllies() {
    for (const a of g.allies) {
      // white circle (the player's colour) with a red "S" (solidarity)
      ctx.fillStyle = a.color;
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "#d81a3f";
      ctx.font = "bold 9px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("S", a.x, a.y);
      ctx.textBaseline = "alphabetic";
    }
  }

  // Orbiting banners (King Bible family): draw each banner as a short waving
  // cloth on its orbital path.
  function drawWeaponFX() {
    // orbit + orbitmulti: banners sweep around the player
    for (const w of g.weapons) {
      if (w.def.type !== "orbit" && w.def.type !== "orbitmulti") continue;
      if (!w.pos) continue;
      const col = w.def.color || "#c92bd1";
      for (const q of w.pos) {
        const ang = w.angle; // banner points tangentially
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(ang + Math.PI / 2);
        // pole
        ctx.strokeStyle = "#3a3a3a";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(0, 9);
        ctx.stroke();
        // cloth: a small waving flag on the pole
        const wave = Math.sin(g.elapsed * 8 + q.x * 0.03) * 2;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(11 + wave, -6);
        ctx.lineTo(11, 0);
        ctx.lineTo(0, -1);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    // round 5: Firewall wall — a burning line (a rotated rect band) that fades
    // as it burns out.
    for (const w of g.weapons) {
      if (w.def.type !== "firewall" || !w.wall) continue;
      const fw = w.wall;
      const frac = Math.max(0, fw.life / fw.max); // 1 -> 0 over its life
      const col = w.def.color || "#ff7a1a";
      ctx.save();
      ctx.translate(fw.x, fw.y);
      ctx.rotate(fw.ang);
      // the wall is a long thin band along the x axis, width along y
      const grad = ctx.createLinearGradient(0, -fw.wid / 2, 0, fw.wid / 2);
      grad.addColorStop(0, "rgba(255,255,255,0.0)");
      grad.addColorStop(0.5, col);
      grad.addColorStop(1, "rgba(255,255,255,0.0)");
      ctx.globalAlpha = 0.35 + 0.6 * frac;
      ctx.fillStyle = grad;
      ctx.fillRect(-fw.len / 2, -fw.wid / 2, fw.len, fw.wid);
      // a hot white core line so it reads as fire
      ctx.globalAlpha = 0.6 * frac;
      ctx.fillStyle = "#fff";
      ctx.fillRect(-fw.len / 2, -2, fw.len, 4);
      ctx.globalAlpha = 1;
      ctx.restore();
    }
  }

  function drawChests() {
    // round 5: chests that elites drop. A gold box with a pulsing lid + a
    // bright ring so the player (and the checker) can see them clearly.
    for (const c of g.chests) {
      if (!c) continue;
      const pulse = 0.6 + 0.4 * Math.sin(g.elapsed * 6 + c.x);
      // glow ring
      ctx.strokeStyle = "rgba(242,181,46," + (0.35 * pulse).toFixed(3) + ")";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 16 + 4 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      // the chest body
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.fillStyle = "#8a5a1e";            // wood
      ctx.fillRect(-11, -8, 22, 18);
      ctx.fillStyle = c.color;             // gold lid / trim
      ctx.fillRect(-11, -11, 22, 6);        // lid
      ctx.fillRect(-13, -1, 26, 3);          // middle band
      ctx.fillRect(-2, -11, 4, 6);           // clasp
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fillRect(-8, -9, 2, 2);
      ctx.restore();
    }
  }

  function drawProjectiles() {
    for (const pr of g.projectiles) {
      if (pr.kind === "brick") {
        // a brick: a small rotated rectangle
        const a = Math.atan2(pr.vy, pr.vx);
        ctx.save();
        ctx.translate(pr.x, pr.y);
        ctx.rotate(a);
        ctx.fillStyle = pr.color;
        ctx.fillRect(-6, -3.5, 12, 7);
        ctx.strokeStyle = "rgba(0,0,0,0.4)";
        ctx.lineWidth = 1;
        ctx.strokeRect(-6, -3.5, 12, 7);
        ctx.restore();
      } else if (pr.kind === "molotov") {
        // a bottle on a parabolic arc (drawn raised by z) + a faint shadow
        const yy = pr.y - (pr.z || 0);
        ctx.fillStyle = "rgba(0,0,0,0.3)";
        ctx.beginPath();
        ctx.ellipse(pr.x, pr.y + 3, 4, 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.arc(pr.x, yy, pr.r || 7, 0, Math.PI * 2);
        ctx.fill();
      } else if (pr.kind === "chain") {
        // a short bright segment along its travel direction
        const a = Math.atan2(pr.vy, pr.vx);
        const L = 26;
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(pr.x - Math.cos(a) * L / 2, pr.y - Math.sin(a) * L / 2);
        ctx.lineTo(pr.x + Math.cos(a) * L / 2, pr.y + Math.sin(a) * L / 2);
        ctx.stroke();
        // sparkle tip
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, pr.r || 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Burning pools (molotov), paint splatters and smokescreens — all drawn in
  // the world layer under the entities so they read as ground/air effects.
  function drawZones() {
    for (const z of g.zones) {
      const frac = clamp(z.life / z.max, 0, 1);
      const cx = z.x, cy = z.y;
      if (z.kind === "fire") {
        const r = z.r * (0.7 + 0.3 * frac); // pool shrinks as it burns out
        // ember bed
        ctx.fillStyle = "rgba(40,12,4," + (0.5 * frac + 0.15) + ")";
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        // flame ring
        ctx.strokeStyle = "rgba(255," + Math.floor(120 + 80 * frac) + ",30," + (0.55 + 0.35 * frac) + ")";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
        ctx.stroke();
        // flickering tongues
        const flick = 0.6 + 0.4 * Math.sin(g.elapsed * 14 + (cx + cy) * 0.05);
        ctx.fillStyle = "rgba(255," + Math.floor(150 + 60 * flick) + ",40," + (0.25 + 0.3 * frac * flick) + ")";
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.5 * flick, 0, Math.PI * 2);
        ctx.fill();
      } else if (z.kind === "paint") {
        // splatter: a few overlapping blobs so it reads as paint, not a disc
        const col = z.color || "#c92bd1"; // vivid splat colour (set at drop)
        const r = z.r * (0.6 + 0.4 * frac);
        ctx.globalAlpha = 0.55 * frac;
        ctx.fillStyle = col;
        const blobs = 5;
        for (let i = 0; i < blobs; i++) {
          const a = (i / blobs) * Math.PI * 2 + (cx + cy) * 0.01;
          const d = r * 0.55;
          const bx = cx + Math.cos(a) * d;
          const by = cy + Math.sin(a) * d;
          ctx.beginPath();
          ctx.arc(bx, by, r * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (z.kind === "smoke") {
        // smokescreen: soft grey clouds, a little lighter in the middle
        const r = z.r * (0.75 + 0.25 * frac);
        ctx.globalAlpha = 0.5 * frac;
        ctx.fillStyle = "#9aa0ad";
        const puffs = 6;
        for (let i = 0; i < puffs; i++) {
          const a = (i / puffs) * Math.PI * 2 + g.elapsed * 0.3;
          const d = r * 0.45;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = "#c2c6d0";
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawParticles() {
    for (const pt of g.particles) {
      ctx.globalAlpha = clamp(pt.t / 0.6, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r || 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawTexts() {
    ctx.textAlign = "center";
    for (const tx of g.texts) {
      ctx.globalAlpha = clamp(tx.t / 0.8, 0, 1);
      ctx.fillStyle = tx.color;
      ctx.font = "bold 13px system-ui, sans-serif";
      ctx.fillText(tx.text, tx.x, tx.y);
    }
    ctx.globalAlpha = 1;
  }

  /* --------------------------------------------------------------- HUD */
  function weaponAbbr(name) {
    return name.replace(/\s+/g, "").slice(0, 3).toUpperCase();
  }
  function drawHUD() {
    const p = g.player;
    const hpw = Math.min(190, W * 0.6);
    // HP bar
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(12, 12, hpw, 15);
    ctx.fillStyle = p.hp > 30 ? "#d81a3f" : "#ff3b3b";
    ctx.fillRect(12, 12, hpw * clamp(p.hp / p.maxHp, 0, 1), 15);
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(12.5, 12.5, hpw - 1, 14);
    // Level / XP bar (genre-standard progress toward the next level-up)
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(12, 31, hpw, 9);
    const frac = g.level >= 8 ? 1 : clamp(g.xp / nextXP(), 0, 1);
    ctx.fillStyle = A.COLORS.xp;
    ctx.fillRect(12, 31, hpw * frac, 9);
    ctx.strokeRect(12.5, 31.5, hpw - 1, 8);
    // status line
    const mm = Math.floor(g.elapsed / 60), ss = Math.floor(g.elapsed % 60);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#fff";
    ctx.font = "bold 12px system-ui, sans-serif";
    ctx.fillText("LV " + g.level + "   " + g.kills + " KILLS   DISTRICT " + g.stage + "   " + mm + ":" + String(ss).padStart(2, "0"), 12, 56);
    // weapon strip: one icon per owned weapon, with its level
    let wx = 12, wy = 64;
    for (const w of g.weapons) {
      const bw = 34, bh = 30;
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      roundRect(wx, wy, bw, bh, 5);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.3)";
      ctx.lineWidth = 1;
      roundRect(wx, wy, bw, bh, 5);
      ctx.stroke();
      // family colour dot
      ctx.fillStyle = w.def.color || "#fff";
      ctx.beginPath();
      ctx.arc(wx + 9, wy + 15, 4, 0, Math.PI * 2);
      ctx.fill();
      // abbreviation + level
      ctx.fillStyle = "#fff";
      ctx.font = "bold 9px system-ui, sans-serif";
      ctx.fillText(weaponAbbr(w.def.name), wx + 15, wy + 13);
      ctx.fillStyle = w.level >= 8 ? "#ffd24a" : "#cfe6ff";
      ctx.font = "bold 9px system-ui, sans-serif";
      ctx.fillText("Lv" + w.level, wx + 15, wy + 24);
      wx += bw + 6;
      if (wx > W - 40) break; // keep on screen
    }
    if (g.banner) {
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(W / 2 - 120, H * 0.3, 240, 40);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 22px system-ui, sans-serif";
      ctx.fillText(g.banner.text, W / 2, H * 0.3 + 27);
    }
  }

  function drawMuteButton() {
    const mb = g.muteBtn;
    mb.x = W - 30; mb.y = 30;
    const muted = window.AntifaAudio ? window.AntifaAudio.isMuted() : false;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.beginPath();
    ctx.arc(mb.x, mb.y, mb.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mb.x, mb.y, mb.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = "13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(muted ? "MUTED" : "SOUND", mb.x, mb.y);
    ctx.textBaseline = "alphabetic";
  }

  function choiceBoxes(c) {
    const n = c.choices.length;
    const bw = Math.min(220, (W - 40) / n);
    const bh = 64;
    const total = bw * n + 10 * (n - 1);
    const x0 = W / 2 - total / 2;
    const y = H / 2 - bh / 2;
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push({ x: x0 + i * (bw + 10), y: y, w: bw, h: bh });
    }
    return out;
  }

  function drawChoicePanel() {
    const c = g.choicePanel;
    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff";
    ctx.font = "bold 24px system-ui, sans-serif";
    ctx.fillText("LEVEL " + c.level, W / 2, H / 2 - 60);
    ctx.font = "13px system-ui, sans-serif";
    ctx.fillText(g.autoplay ? "auto-selecting…" : "tap / press 1-3 to pick one", W / 2, H / 2 - 38);
    const boxes = choiceBoxes(c);
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      ctx.fillStyle = "rgba(216,26,63,0.9)";
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 13px system-ui, sans-serif";
      ctx.fillText(c.choices[i].name, b.x + b.w / 2, b.y + 28);
      ctx.font = "11px system-ui, sans-serif";
      ctx.fillText(c.choices[i].tag, b.x + b.w / 2, b.y + 46);
    }
  }

  function drawEndOverlay() {
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff";
    ctx.font = "bold 30px system-ui, sans-serif";
    ctx.fillText(g.alive ? "SOLIDARITY — VICTORY" : "YOU WENT DOWN", W / 2, H / 2 - 10);
    ctx.font = "14px system-ui, sans-serif";
    ctx.fillText("Kills: " + g.kills + "   Level " + g.level + "   District " + g.stage, W / 2, H / 2 + 20);
  }

  /* -------------------------------------------------------------- title */
  function drawArrowDownLeft(x, y, s) {
    // a thick chevron arrow pointing down-left
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = s * 0.28;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    // shaft
    ctx.moveTo(x + s * 0.7, y - s * 0.7);
    ctx.lineTo(x, y);
    // arrowhead (down and left)
    ctx.moveTo(x, y);
    ctx.lineTo(x + s * 0.35, y - s * 0.05);
    ctx.moveTo(x, y);
    ctx.lineTo(x + s * 0.05, y + s * 0.35);
    ctx.stroke();
  }

  function drawFlag(x, y, s, color) {
    // pole
    ctx.strokeStyle = "#e8e8ee";
    ctx.lineWidth = Math.max(2, s * 0.07);
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.lineTo(x, y + s);
    ctx.stroke();
    // flag cloth (trailing to the right of the pole)
    ctx.fillStyle = color;
    ctx.strokeStyle = "#fff";       // visible outline so black reads on dark
    ctx.lineWidth = Math.max(1.5, s * 0.05);
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.lineTo(x + s * 1.2, y - s * 0.62);
    ctx.lineTo(x + s * 1.05, y - s * 0.35);
    ctx.lineTo(x + s * 1.2, y - s * 0.08);
    ctx.lineTo(x, y + s * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  function drawTitle() {
    // background grid
    ctx.fillStyle = A.COLORS.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = A.COLORS.bgLine;
    ctx.lineWidth = 2;
    ctx.beginPath();
    const s = 60;
    for (let x = 0; x < W + s; x += s) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let y = 0; y < H + s; y += s) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();

    const cx = W / 2;
    const base = Math.min(W, H);            // scale everything to the viewport
    // sticker plate
    const pw = Math.min(base * 0.82, 560);
    const ph = base * 0.22;
    const py = H * 0.17;
    ctx.save();
    ctx.translate(cx, py);
    ctx.rotate(-0.03);
    ctx.fillStyle = "#111";
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = Math.max(3, base * 0.008);
    roundRect(-pw / 2, -ph / 2, pw, ph, 18);
    ctx.fill();
    ctx.stroke();
    // title text
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const t1 = Math.min(52, base * 0.07);
    const t2 = Math.min(26, base * 0.036);
    ctx.fillStyle = "#fff";
    ctx.font = "900 " + t1 + "px system-ui, sans-serif";
    ctx.fillText("ANTIFA", 0, -ph / 2 + t1 * 0.95);
    ctx.fillStyle = A.COLORS.scarf;
    ctx.font = "700 " + t2 + "px system-ui, sans-serif";
    ctx.fillText("SURVIVORS", 0, -ph / 2 + t1 * 0.95 + t2 * 1.15);
    ctx.textBaseline = "alphabetic";
    ctx.restore();

    // imagery: two flags (black + red) and three down-left arrows
    const fy = H * 0.52;
    const fsz = Math.min(95, base * 0.13);   // flag size
    const fx = cx - Math.min(150, base * 0.30);
    drawFlag(fx, fy, fsz, "#111");           // black
    drawFlag(fx + fsz * 1.05, fy, fsz, "#d81a3f"); // red
    const asz = Math.min(34, base * 0.05);   // arrow size
    const ax0 = cx + Math.min(90, base * 0.18);
    const ay0 = fy - fsz * 0.4;
    drawArrowDownLeft(ax0, ay0, asz);
    drawArrowDownLeft(ax0 + asz, ay0 + asz, asz);
    drawArrowDownLeft(ax0 + asz * 2, ay0 + asz * 2, asz);

    // prompt
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff";
    ctx.font = "700 " + Math.min(18, base * 0.03) + "px system-ui, sans-serif";
    ctx.fillText("PRESS ENTER / TAP TO START", W / 2, H * 0.76);
    ctx.fillStyle = "#888";
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillText(g.autoplay ? "autoplay armed" : "move: WASD / arrows · drag on touch", W / 2, H * 0.8);
    // autoplay countdown hint if armed
    if (g._autoStartAt) {
      const left = g._autoStartAt - performance.now();
      if (left > 0) {
        ctx.fillStyle = A.COLORS.scarf;
        ctx.font = "700 13px system-ui, sans-serif";
        ctx.fillText("autostart in " + (left / 1000).toFixed(1) + "s", W / 2, H * 0.84);
      }
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ------------------------------------------------------- fixed-timestep */
  let acc = 0;
  let last = performance.now();

  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;
    if (g.mode === "running") {
      acc += dt;
      while (acc >= STEP) {
        update();
        acc -= STEP;
        if (g.mode !== "running") break;
      }
    }
    render();
    publishState();
    requestAnimationFrame(frame);
  }

  /* -------------------------------------------------------- state contract */
  function publishState() {
    const a = window.AntifaAudio;
    const weaponNames = g.mode === "title"
      ? [A.WEAPONS[START_WEAPON].name]
      : g.weapons.map((w) => w.def.name);
    // owned passives, by declared name (a passive you actually own)
    const passiveNames = [];
    for (const k in g.passives) {
      if (g.passives[k] > 0) passiveNames.push(A.PASSIVES[k].name);
    }
    // `ended` mirrors mode+alive so it can never contradict them:
    //   running/title -> false ;  ended+alive -> "victory" ;  ended+!alive -> "death"
    // round 4: hostile entities in the world (enemies includes hidden nipsters,
    // which ARE hostile even though they look like bystanders)
    const hiddenNips = g.enemies.filter((e) => e.type === "nipster" && !e.revealed).length;
    const revealedNips = g.enemies.filter((e) => e.type === "nipster" && e.revealed).length;
    // round 5 will populate this; round 4 declares the field so the contract
    // is stable from this point on.
    const evolutionNames = [];
    if (g.evolutions) {
      for (const k in g.evolutions) {
        if (g.evolutions[k]) evolutionNames.push(A.EVOLUTIONS[k] ? A.EVOLUTIONS[k].name : k);
      }
    }
    window.__state = {
      mode: g.mode,
      alive: g.alive,
      kills: g.kills,
      level: g.level,
      elapsed: g.elapsed,
      weapons: weaponNames,
      passives: passiveNames,
      evolutions: evolutionNames,
      enemies: g.enemies.length,
      bystanders: g.bystanders.length,
      nipsters: { hidden: hiddenNips, revealed: revealedNips },
      allies: g.allies.length,
      player: { x: g.player.x, y: g.player.y },
      autoplay: g.autoplay,
      stage: g.stage,
      ended: g.mode === "ended" ? (g.alive ? "victory" : "death") : false,
      audio: {
        playing: a ? a.isPlaying() : false,
        muted: a ? a.isMuted() : false,
      },
    };
  }

  /* ------------------------------------------------------------ bootstrap */
  const params = new URLSearchParams(location.search);
  g.autoplay = params.get("autoplay") === "1";

  if (g.autoplay) {
    // Start a run by itself within ~1s once the browser allows.
    g._autoStartAt = performance.now() + 700;
    setTimeout(function () {
      if (g.mode === "title") startRun(true);
    }, 700);
  }

  window.addEventListener("keydown", handleKeyDown, true);
  window.addEventListener("keyup", handleKeyUp, true);
  canvas.addEventListener("touchstart", handleTouchStart, { passive: false });
  canvas.addEventListener("touchmove", handleTouchMove, { passive: false });
  canvas.addEventListener("touchend", handleTouchEnd, { passive: false });
  canvas.addEventListener("touchcancel", handleTouchEnd, { passive: false });
  // mouse-drag joystick for desktops that want it too
  let mouseDown = false;
  canvas.addEventListener("mousedown", function (e) {
    firstGesture();
    if (g.mode === "title") { startRun(false); return; }
    if (g.mode === "ended") { startRun(g.autoplay); return; }
    const pos = canvasPos(e);
    const mb = g.muteBtn;
    if (dist2(pos.x, pos.y, mb.x, mb.y) < (mb.r + 12) * (mb.r + 12)) { toggleMute(); return; }
    if (g.choicePanel) {
      const idx = choiceBoxHit(pos.x, pos.y, g.choicePanel);
      if (idx != null) { chooseUpgrade(idx); return; }
    }
    mouseDown = true;
    g.joy = { active: true, id: -1, ox: pos.x, oy: pos.y, x: pos.x, y: pos.y };
  });
  window.addEventListener("mousemove", function (e) {
    if (!mouseDown) return;
    const r = canvas.getBoundingClientRect();
    g.joy.x = e.clientX - r.left;
    g.joy.y = e.clientY - r.top;
  });
  window.addEventListener("mouseup", function () {
    if (mouseDown) { mouseDown = false; g.joy.active = false; g.joy.id = null; }
  });

  // debug hooks for the checker / harness. These are TEST-ONLY and each one
  // routes through the same real code paths a player action would (openLevelUp,
  // pickUpgrade, addXP) so they can never make __state report something the
  // simulation does not actually have.
  window.ANTIFA_DEBUG = {
    startRun: function (autoplay) { startRun(!!autoplay); },
    get state() { return g; },
    // Grant `n` XP through the real XP path (may trigger one or more level-ups).
    grantXP: function (n) { addXP(n); },
    // Open the level-up choice panel at the given level (used to inspect the
    // three-choice UI and the pause without having to kill N enemies).
    openLevelUp: function (lv) { openLevelUp(lv || g.level); },
    // Pick choice idx from the currently-open panel, exactly like a player press.
    pick: function (idx) { chooseUpgrade(idx); },
    // Equip a weapon (by data key: brick|molotov|chain|...) at level 1 — the
    // level-up "new weapon" path.
    equipWeapon: function (key) {
      const def = A.WEAPONS[key];
      if (def) {
        const existing = g.weapons.find((w) => w.key === key || w.def.type === def.type);
        if (!existing) g.weapons.push({ key, def, level: 1, cd: 0 });
        recalc();
      }
    },
    // DEBUG-ONLY: grant or raise a weapon level (harness/testing).
    grantWeapon: function (key, level) {
      if (g.mode !== "running") return;
      const def = A.WEAPONS[key];
      if (!def) return;
      const lv = level || 3;
      const existing = g.weapons.find((w) => w.def === def);
      if (existing) {
        existing.level = Math.max(existing.level, lv);
      } else {
        g.weapons.push({ key, def, level: lv, cd: 0 });
      }
      recalc();
    },
    // round-4 runtime counters (debug/verification only)
    get counters() {
      return {
        npcRecruits: g.npcRecruits,
        npcConversions: g.npcConversions,
        npcSummons: g.npcSummons,
        alliesMax: g.alliesMax,
        cdAuraTicks: g.cdAuraTicks,
        flareStrikes: g.flareStrikes,
        // round 5
        elitesSpawned: g.elitesSpawned,
        chestsDropped: g.chestsDropped,
        chestsOpened: g.chestsOpened,
        evolutionsFired: g.evolutionsFired,
      };
    },
    // Debug: place a DISGUISED nipster at (x,y) (default: by the player).
    // `lurk` overrides how long it stays disguised before revealing (default
    // random 8-20s; pass a small number for a deterministic reveal in tests).
    // Lets a test force the reveal/recruit window without waiting for the
    // (rare) organic spawn to survive the player's weapons.
    spawnNipsterAt: function (x, y, lurk) {
      if (g.mode !== "running") return null;
      x = (typeof x === "number") ? clamp(x, 30, WORLD.w - 30) : g.player.x + 40;
      y = (typeof y === "number") ? clamp(y, 30, WORLD.h - 30) : g.player.y + 40;
      const nDef = ENEMY_TYPES.nipster;
      const t = 1 + 0.25 * (g.stage - 1);
      const e = {
        key: "nipster", type: "nipster",
        x, y, vx: 0, vy: 0, ix: 0, iy: 0,
        baseSpeed: nDef.speed, speed: nDef.speed,
        hp: Math.round(nDef.hp * t), maxHp: Math.round(nDef.hp * t),
        dmg: nDef.dmg * t, r: nDef.radius, xp: nDef.xp,
        color: T.bystander.color, // disguised as a bystander until it reveals
        seed: Math.random() * 100,
        dead: false, iFrame: 0,
        fireTimer: 0, disoriented: 0, stagger: 0, slow: 0, accDebuff: 0, suitBuff: 0,
        revealed: false,
        lurkT: (typeof lurk === "number") ? lurk : rand(T.nipster.revealMin, T.nipster.revealMax),
        recruitT: 0, recruitCd: 0, _target: null,
      };
      g.enemies.push(e);
      return e;
    },
    // round 5: grant a passive by data key (toecaps|shoes|mask|affinity|
    // adrenaline|spray) at the given stack count, through the real stat path.
    grantPassive: function (key, n) {
      if (g.mode !== "running") return;
      g.passives[key] = (g.passives[key] || 0) + (n || 1);
      recalc();
    },
    // round 5: spawn a chest at (x,y) (default: on the player) and open it,
    // exactly like the player touching it — fires any ready evolution.
    openChestAt: function (x, y) {
      if (g.mode !== "running") return null;
      x = (typeof x === "number") ? x : g.player.x;
      y = (typeof y === "number") ? y : g.player.y;
      const c = { x: clamp(x, 20, WORLD.w - 20), y: clamp(y, 20, WORLD.h - 20), r: 13, t: 22, color: "#f2b52e" };
      openChest(c);
      return c;
    },
    // round 5: spawn an elite directly (bypasses the timer) so a test can force
    // the elite -> chest -> evolution chain without waiting ~30s.
    spawnEliteNow: function () {
      if (g.mode !== "running") return null;
      spawnElite();
      return g.enemies[g.enemies.length - 1];
    },
    // round 5: deal real damage to an enemy through the actual dealDamage path
    // (the same one bricks/molotovs/zones use) so a test can force a specific
    // enemy — e.g. the elite — to die and exercise its chest drop.
    damageEnemy: function (e, dmg) {
      if (g.mode !== "running" || !e || e.dead) return;
      dealDamage(e, dmg, 0, 0);
    },
  };

  if (window.AntifaAudio) window.AntifaAudio.start(); // try; will be resumed on gesture
  requestAnimationFrame(frame);
})();
