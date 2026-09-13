/* weapons.js -- generic weapon runtime.
 *
 * A weapon instance is {id, def, level, cd}. Every frame the runtime ticks the
 * cooldown and, when it expires, calls the ONE function registered for the
 * weapon's `family`. Families are the VS function families (whip, magic wand,
 * cross, bible, garlic, ...); the twelve weapons are data rows on top of them.
 */
(function (root) {
  'use strict';

  var U = root.U, CONFIG = root.CONFIG, Entities = root.Entities;

  /* ------------------------------------------------------- stat resolution */
  /* base stats + per-level deltas, then the player's global modifiers */
  function resolve(g, inst) {
    var st = {};
    var b = inst.def.base, k;
    for (k in b) st[k] = b[k];
    var lv = inst.def.levels || [];
    for (var i = 0; i < inst.level - 1 && i < lv.length; i++) {
      var row = lv[i];
      for (k in row) {
        if (k === 'desc' || k === 'name') continue;
        st[k] = (st[k] || 0) + row[k];
      }
    }
    var m = g.player.mods;
    /* a debuff riding on the player (leaflets) scales everything they swing */
    var deb = Entities.statusMul(g.player, 'damageMul');
    st.damage = (st.damage || 0) * m.damage * m.might * deb;
    if (st.dot) st.dot *= m.damage * m.might * deb;
    /* the sound system is just a status with a cooldownMul, read here */
    st.cooldown = Math.max(0.08, (st.cooldown || 1) * m.cooldown
      * Entities.statusMul(g.player, 'cooldownMul'));
    st.area = (st.area || 0) * m.area;
    if (st.speed) st.speed *= m.speed;
    if (st.duration) st.duration *= m.duration;
    st.amount = (st.amount || 1) + (m.amount || 0);
    return st;
  }

  /* ---------------------------------------------------------- hit helpers */

  /* every live enemy inside a cone at (ox,oy) facing `ang`, half-width arc/2 */
  function enemiesInCone(g, ox, oy, radius, ang, arc, out) {
    out.length = 0;
    var cand = g.enemyGrid.query(ox, oy, radius + 24, g._scratch);
    var half = arc * 0.5;
    for (var i = 0; i < cand.length; i++) {
      var e = cand[i];
      if (e.dead || e.hidden) continue;
      var dx = e.x - ox, dy = e.y - oy;
      var d = U.len(dx, dy);
      if (d > radius + e.radius) continue;
      if (d > e.radius * 0.9) {
        var a = Math.atan2(dy, dx);
        if (Math.abs(U.angDiff(a, ang)) > half) continue;
      }
      out.push(e);
    }
    return out;
  }

  /* nearest live enemy within `radius`, or null */
  function nearestEnemy(g, ox, oy, radius) {
    var cand = g.enemyGrid.query(ox, oy, radius, g._scratch);
    var best = null, bd = radius * radius;
    for (var i = 0; i < cand.length; i++) {
      var e = cand[i];
      if (e.dead || e.hidden) continue;
      var d2 = U.dist2(e.x, e.y, ox, oy);
      if (d2 < bd) { bd = d2; best = e; }
    }
    return best;
  }

  /* every live enemy whose body overlaps a circle */
  function enemiesInCircle(g, ox, oy, radius, out) {
    out.length = 0;
    var cand = g.enemyGrid.query(ox, oy, radius + 24, g._scratch);
    for (var i = 0; i < cand.length; i++) {
      var e = cand[i];
      if (e.dead || e.hidden) continue;   // still passing for one of the crowd
      if (U.dist2(e.x, e.y, ox, oy) <= (radius + e.radius) * (radius + e.radius)) out.push(e);
    }
    return out;
  }

  /* ------------------------------------------------------------ aiming */
  /* Weapons declare `aim` as data; every family routes through this table, so
     a new weapon picks a targeting rule without touching family code. */
  var AIM = {
    facing: function (g) {
      var f = g.player.facing;
      return Math.atan2(f.y, f.x);
    },
    /* toward the closest enemy in range -- falls back to facing when alone */
    nearest: function (g, st) {
      var p = g.player;
      var e = nearestEnemy(g, p.x, p.y, (st.area || 100) * 1.9 + 40);
      if (!e) return AIM.facing(g);
      return Math.atan2(e.y - p.y, e.x - p.x);
    },
    random: function (g) { return g.rng() * U.TAU; }
  };

  function aimAngle(g, st) {
    return (AIM[st.aim] || AIM.facing)(g, st);
  }

  /* ------------------------------------------------------------- families */

  var FAMILIES = {

    /* Whip family -- Baseball bat. A melee arc with knockback, aimed by the
       weapon's own `aim` rule. Extra `amount` covers the opposite side,
       VS-style, slightly staggered so the swings read as separate hits. */
    melee_arc: function (g, inst, st) {
      for (var i = 0; i < st.amount; i++) {
        (function (n) {
          g.after(n * 0.12, function () {
            if (g.mode !== 'running') return;
            var ang = aimAngle(g, st);
            /* odd swings cover the other side */
            if (n % 2 === 1) ang += Math.PI;
            swing(g, inst, st, ang);
          });
        })(i);
      }
    },

    /* Magic-wand family -- Brick. Throws `amount` projectiles that fly in a
       straight line and break after `pierce` bodies. Each one re-aims when it
       leaves, so a volley spreads itself over the crowd. */
    projectile: function (g, inst, st) {
      for (var i = 0; i < st.amount; i++) {
        (function (n) {
          g.after(n * 0.09, function () {
            if (g.mode !== 'running') return;
            var p = g.player;
            /* successive bricks pick successively-further targets */
            var e = nthEnemy(g, p.x, p.y, 900, n);
            var ang = e ? Math.atan2(e.y - p.y, e.x - p.x) : aimAngle(g, st);
            ang += (g.rng() - 0.5) * (st.spread || 0);
            g.effects.push({
              type: 'shot', wid: inst.id,
              x: p.x, y: p.y,
              vx: Math.cos(ang) * st.speed, vy: Math.sin(ang) * st.speed,
              ang: ang, spin: (g.rng() < 0.5 ? -1 : 1) * (6 + g.rng() * 4),
              r: st.area, damage: st.damage, knockback: st.knockback,
              pierce: st.pierce, hit: {},
              life: st.duration, max: st.duration,
              colour: inst.def.colour, sprite: st.sprite || 'brick'
            });
            root.AudioSys.event('throw');
          });
        })(i);
      }
    },

    /* Fire-wand family -- Molotov. Lobbed to a point on the ground (an arc, so
       it passes over the front rank) and shatters into a burning pool that
       ticks damage to everything standing in it. */
    lob: function (g, inst, st) {
      for (var i = 0; i < st.amount; i++) {
        (function (n) {
          g.after(n * 0.16, function () {
            if (g.mode !== 'running') return;
            var p = g.player;
            var e = nthEnemy(g, p.x, p.y, st.range * 1.6, n);
            var ang, dist;
            if (e) {
              ang = Math.atan2(e.y - p.y, e.x - p.x);
              dist = Math.min(st.range, U.dist(e.x, e.y, p.x, p.y));
            } else {
              ang = aimAngle(g, st);
              dist = st.range * 0.6;
            }
            ang += (g.rng() - 0.5) * (st.spread || 0);
            if (n > 0) dist *= 0.6 + g.rng() * 0.6;
            var tx = p.x + Math.cos(ang) * dist, ty = p.y + Math.sin(ang) * dist;
            var flight = Math.max(0.18, dist / st.speed);
            g.effects.push({
              type: 'lob', wid: inst.id,
              x: p.x, y: p.y, sx: p.x, sy: p.y, tx: tx, ty: ty,
              t: 0, flight: flight,
              hop: Math.min(40, 12 + dist * 0.14),   // visual arc height
              st: st, def: inst.def,
              life: flight, max: flight,
              colour: inst.def.colour
            });
            root.AudioSys.event('throw');
          });
        })(i);
      }
    },

    /* Cross family -- Chain. Whirls out to `range`, turns around and homes back
       to the player, biting on both legs (a target can be re-hit after
       `rehit` seconds, so the return leg counts). */
    boomerang: function (g, inst, st) {
      for (var i = 0; i < st.amount; i++) {
        (function (n) {
          g.after(n * 0.11, function () {
            if (g.mode !== 'running') return;
            var p = g.player;
            var e = nthEnemy(g, p.x, p.y, 900, n);
            var ang = e ? Math.atan2(e.y - p.y, e.x - p.x) : aimAngle(g, st);
            if (n > 0) ang += (g.rng() - 0.5) * (st.spread || 0) * 2;
            g.effects.push({
              type: 'chain', wid: inst.id,
              x: p.x, y: p.y,
              vx: Math.cos(ang) * st.speed, vy: Math.sin(ang) * st.speed,
              ang: ang, spin: 9,
              r: st.area, damage: st.damage, knockback: st.knockback,
              speed: st.speed, range: st.range, rehit: st.rehit || 0.4,
              returning: false, travelled: 0, hit: {},
              life: st.duration, max: st.duration,
              colour: inst.def.colour
            });
            root.AudioSys.event('throw');
          });
        })(i);
      }
    },

    /* King-bible family -- Banner. Spawns `amount` heads on a ring that turns
       with the player at its centre for `duration`, then a gap before the next
       rotation. Each head keeps its own re-hit clock. */
    orbit: function (g, inst, st) {
      var base = g.rng() * U.TAU;
      for (var i = 0; i < st.amount; i++) {
        g.effects.push({
          type: 'orbit', wid: inst.id,
          x: g.player.x, y: g.player.y,
          ang: base + i * (U.TAU / st.amount),
          spin: st.speed, orbit: st.area, r: st.reach || 20,
          damage: st.damage, knockback: st.knockback,
          rehit: st.rehit || 0.45, hit: {},
          life: st.duration, max: st.duration,
          colour: inst.def.colour
        });
      }
      root.AudioSys.event('banner');
    },

    /* Garlic family -- Megaphone. One aura pinned to the player, refreshed on
       every cooldown so it reads as continuous. Ticks damage, shoves outward
       and leaves a stagger on whoever is inside. */
    aura: function (g, inst, st) {
      /* refresh the live one instead of stacking a second copy */
      for (var i = 0; i < g.effects.length; i++) {
        var f = g.effects[i];
        if (f.type === 'aura' && f.wid === inst.id && !f.dead) {
          f.r = st.area; f.dps = st.damage; f.tick = st.tick;
          f.repel = st.repel; f.applies = st.applies; f.statusDur = st.stagger;
          f.life = st.cooldown + 0.12; f.max = f.life;
          return;
        }
      }
      g.effects.push({
        type: 'aura', wid: inst.id,
        x: g.player.x, y: g.player.y,
        r: st.area, dps: st.damage, tick: st.tick, tcd: 0,
        repel: st.repel, applies: st.applies, statusDur: st.stagger,
        life: st.cooldown + 0.12, max: st.cooldown + 0.12,
        colour: inst.def.colour
      });
    },

    /* Santa-water family -- Paint bomb and Smoke grenade. Scatters `amount`
       ground zones around the player. What the zone DOES is data: damage over
       time, a status it applies, and which style it renders as. */
    zone_scatter: function (g, inst, st) {
      for (var i = 0; i < st.amount; i++) {
        (function (n) {
          g.after(n * 0.12, function () {
            if (g.mode !== 'running') return;
            var p = g.player;
            var ang = g.rng() * U.TAU;
            var minR = st.minRange || 0;
            var dist = minR + Math.sqrt(g.rng()) * Math.max(0, st.range - minR);
            var zx = p.x + Math.cos(ang) * dist;
            var zy = p.y + Math.sin(ang) * dist;
            if (st.damage > 0) {
              var hits = enemiesInCircle(g, zx, zy, st.area * 0.7, _hitBuf);
              for (var k = 0; k < hits.length; k++) {
                Entities.damageEnemy(g, hits[k], st.damage, hits[k].x - zx, hits[k].y - zy, st.knockback);
              }
            }
            g.effects.push({
              type: 'zone', wid: inst.id, style: st.zone || 'paint', layer: st.layer,
              x: zx, y: zy, r: st.area,
              dot: st.dot || 0, tick: st.tick || 0.5, tcd: 0,
              applies: st.applies, statusDur: st.statusDur || 1.5,
              life: st.duration, max: st.duration,
              seed: g.rng() * 100,
              colour: inst.def.colour
            });
            for (var q = 0; q < 6; q++) {
              var a2 = g.rng() * U.TAU, sp = 30 + g.rng() * 70;
              g.particles.push(Entities.makeParticle(zx, zy, Math.cos(a2) * sp, Math.sin(a2) * sp,
                0.4, inst.def.colour));
            }
            root.AudioSys.event(st.zone === 'smoke' ? 'smoke' : 'splat');
          });
        })(i);
      }
    },

    /* --------------------------------------------------------- round 4 */

    /* Solidarity bloc: tops the bloc back up toward `amount`. It does not
       fire -- it keeps people standing, and the standing is the weapon. */
    summon: function (g, inst, st) {
      var want = Math.round(st.amount || 1);
      var live = Entities.countAllies(g, inst.id);
      if (live >= want) return;
      var p = g.player;
      var ang = g.rng() * U.TAU;
      var r = (st.area || 46) * (0.6 + g.rng() * 0.5);
      var a = Entities.makeAlly(st.ally || 'bloc',
        p.x + Math.cos(ang) * r, p.y + Math.sin(ang) * r, {
          wid: inst.id,
          damage: st.damage,
          hp: st.allyHp || 30,
          scale: st.allyScale || 0,
          /* `permanent` rows hand out null: nothing ticks them down */
          life: st.permanent ? null : (st.duration || 12)
        });
      if (!a) return;
      g.allies.push(a);
      for (var i = 0; i < 8; i++) {
        var pa = g.rng() * U.TAU, sp = 30 + g.rng() * 80;
        g.particles.push(Entities.makeParticle(a.x, a.y, Math.cos(pa) * sp, Math.sin(pa) * sp,
          0.3, i % 2 ? inst.def.colour : '#f2f2f0'));
      }
      root.AudioSys.event('summon');
    },

    /* Sound system: a ring that buffs instead of damaging. Refreshes the live
       one rather than stacking, exactly the way the megaphone aura does. */
    aura_buff: function (g, inst, st) {
      for (var i = 0; i < g.effects.length; i++) {
        var f = g.effects[i];
        if (f.type === 'buffaura' && f.wid === inst.id && !f.dead) {
          f.r = st.area; f.applies = st.applies; f.statusDur = st.statusDur;
          f.life = st.cooldown + 0.20;
          return;
        }
      }
      g.effects.push({
        type: 'buffaura', wid: inst.id,
        x: g.player.x, y: g.player.y,
        r: st.area,
        applies: st.applies || 'amplified',
        statusDur: st.statusDur || 0.6,
        life: st.cooldown + 0.20, max: st.cooldown + 0.20,
        colour: inst.def.colour
      });
      root.AudioSys.event('sound_on');
    },

    /* Flyer drop: rolls against the rank and file nearby. Only rows flagged
       `convertible` in config can be reached -- the hardened ones never are. */
    convert: function (g, inst, st) {
      var tries = Math.round(st.amount || 1);
      var pool = enemiesInCircle(g, g.player.x, g.player.y, st.range || 240, _hitBuf);
      var cand = [];
      for (var i = 0; i < pool.length; i++) if (pool[i].def.convertible) cand.push(pool[i]);
      if (!cand.length) return;
      for (var t = 0; t < tries && cand.length; t++) {
        var pick = cand.splice(Math.floor(g.rng() * cand.length), 1)[0];
        /* a flyer always lands; whether it lands with anyone is the roll */
        g.effects.push({
          type: 'flyer', x: pick.x, y: pick.y - 6,
          vx: (g.rng() - 0.5) * 30, vy: -20 - g.rng() * 20,
          ang: g.rng() * U.TAU, spin: 2.4,
          life: 0.7, max: 0.7, colour: inst.def.colour
        });
        if (g.rng() >= (st.chance || 0.25)) continue;
        Entities.convertEnemy(g, pick, st.ally || 'convert', {
          wid: inst.id,
          damage: st.allyDamage || 9,
          hp: st.allyHp || 26,
          scale: 0,
          life: st.duration || 14
        });
      }
    },

    /* --------------------------------------------------------- round 5 */

    /* Firewall. Lays `segments` burning pools in a line ACROSS the direction
       you are facing -- a wall between you and them, not a lane toward them.
       The pools are the molotov's own effect, so it burns by the same rules. */
    line_zone: function (g, inst, st) {
      var lines = Math.round(st.amount || 1);
      for (var i = 0; i < lines; i++) {
        (function (n) {
          g.after(n * 0.20, function () {
            if (g.mode !== 'running') return;
            var p = g.player;
            var e = nthEnemy(g, p.x, p.y, 900, n);
            var ang = e ? Math.atan2(e.y - p.y, e.x - p.x) : aimAngle(g, st);
            /* a second line goes down further out, so they cross two of them */
            var off = (st.offset || 40) * (1 + n * 1.7);
            var cx = p.x + Math.cos(ang) * off;
            var cy = p.y + Math.sin(ang) * off;
            var px = -Math.sin(ang), py = Math.cos(ang);
            var segs = Math.max(1, Math.round(st.segments || 5));
            for (var k = 0; k < segs; k++) {
              var t = (k - (segs - 1) * 0.5) * (st.spacing || 46);
              var zx = cx + px * t, zy = cy + py * t;
              if (st.damage > 0) {
                var hits = enemiesInCircle(g, zx, zy, st.area * 0.8, _hitBuf);
                for (var h = 0; h < hits.length; h++) {
                  Entities.damageEnemy(g, hits[h], st.damage, hits[h].x - zx, hits[h].y - zy, st.knockback);
                }
              }
              g.effects.push({
                type: 'pool', wid: inst.id,
                x: zx, y: zy, r: st.area,
                dot: st.dot, tick: st.tick || 0.4, tcd: k * 0.04,
                knockback: 0,
                life: st.duration, max: st.duration,
                seed: g.rng() * 100,
                colour: inst.def.colour
              });
              for (var q = 0; q < 3; q++) {
                var a2 = g.rng() * U.TAU, sp = 30 + g.rng() * 80;
                g.particles.push(Entities.makeParticle(zx, zy, Math.cos(a2) * sp, Math.sin(a2) * sp,
                  0.4, '#ffb03a'));
              }
            }
            g.shake = Math.min(8, g.shake + 1.6);
            root.AudioSys.event('firewall');
          });
        })(i);
      }
    },

    /* Flare: reaches anything on screen, whatever is in the way. Marks the
       spot first, so it reads as a strike and not as damage from nowhere. */
    strike: function (g, inst, st) {
      var reach = Math.max(g.viewHalfW, g.viewHalfH) + 40;
      var pool = enemiesInCircle(g, g.player.x, g.player.y, reach, _hitBuf);
      if (!pool.length) return;
      var n = Math.min(Math.round(st.amount || 1), pool.length);
      var picked = pool.slice();
      for (var k = 0; k < n; k++) {
        var idx = Math.floor(g.rng() * picked.length);
        var tgt = picked.splice(idx, 1)[0];
        var tx = tgt.x, ty = tgt.y;
        g.effects.push({
          type: 'flare', x: tx, y: ty,
          r: st.area, t: 0, delay: st.delay || 0.4,
          damage: st.damage, knockback: st.knockback || 120,
          applies: st.applies, statusDur: st.statusDur || 0.5,
          fired: false,
          life: (st.delay || 0.4) + 0.55, max: (st.delay || 0.4) + 0.55,
          colour: inst.def.colour
        });
      }
      root.AudioSys.event('flare');
    }
  };


  function nthEnemy(g, ox, oy, radius, n) {
    var cand = g.enemyGrid.query(ox, oy, radius, g._scratch);
    var live = [];
    for (var i = 0; i < cand.length; i++) if (!cand[i].dead && !cand[i].hidden) live.push(cand[i]);
    if (!live.length) return null;
    if (n > 0) {
      live.sort(function (a, b) {
        return U.dist2(a.x, a.y, ox, oy) - U.dist2(b.x, b.y, ox, oy);
      });
      return live[Math.min(n, live.length - 1)];
    }
    var best = null, bd = Infinity;
    for (i = 0; i < live.length; i++) {
      var d2 = U.dist2(live[i].x, live[i].y, ox, oy);
      if (d2 < bd) { bd = d2; best = live[i]; }
    }
    return best;
  }

  function swing(g, inst, st, ang) {
    var p = g.player;
    var ox = p.x, oy = p.y;
    var hits = enemiesInCone(g, ox, oy, st.area, ang, st.arc, []);
    for (var i = 0; i < hits.length; i++) {
      var e = hits[i];
      Entities.damageEnemy(g, e, st.damage, e.x - ox, e.y - oy, st.knockback);
      /* a melee row may declare a status -- the Sweep puts them on the floor */
      if (st.applies && !e.dead) Entities.applyStatus(e, st.applies, st.statusDur || 0.5);
    }
    g.effects.push({
      type: 'arc',
      x: ox, y: oy, ang: ang, arc: st.arc, r: st.area,
      life: st.duration, max: st.duration,
      colour: inst.def.colour || '#ffffff',
      hits: hits.length
    });
    g.shake = Math.min(6, g.shake + (hits.length ? 1.6 : 0.5));
    root.AudioSys.event(hits.length ? 'swing_hit' : 'swing');
  }

  /* ----------------------------------------------------------- inventory */

  function makeInstance(id) {
    var def = CONFIG.weaponById[id];
    if (!def) return null;
    return { id: id, def: def, name: def.name, level: 1, cd: 0.25 };
  }

  function add(g, id) {
    var inst = makeInstance(id);
    if (!inst) return null;
    g.weapons.push(inst);
    return inst;
  }

  /* Swap a weapon for its evolution in the same slot. The evolved row is an
     ordinary weapon row, so everything downstream (levelling, HUD, autoplay)
     keeps working without knowing an evolution happened. */
  function evolve(g, inst, intoId) {
    var next = makeInstance(intoId);
    if (!next) return null;
    var i = g.weapons.indexOf(inst);
    if (i < 0) return null;
    next.cd = 0.2;
    g.weapons[i] = next;
    return next;
  }

  function find(g, id) {
    for (var i = 0; i < g.weapons.length; i++) if (g.weapons[i].id === id) return g.weapons[i];
    return null;
  }

  function update(g, dt) {
    for (var i = 0; i < g.weapons.length; i++) {
      var inst = g.weapons[i];
      var st = resolve(g, inst);
      inst.cd -= dt;
      if (inst.cd <= 0) {
        inst.cd += st.cooldown;
        if (inst.cd < 0) inst.cd = st.cooldown;
        var fam = FAMILIES[inst.def.family];
        if (fam) fam(g, inst, st);
      }
    }
  }

  /* ------------------------------------------------------- effect runtime */
  /* Effects are the world-space half of a weapon: the thing that is out there
     doing damage after the trigger pulled. One entry per `type`; render.js has
     a matching draw table, so a new family needs a row here and a row there. */

  var _hitBuf = [];

  var EFFECTS = {

    /* melee arc: pure visual, the damage already happened on the swing */
    arc: null,

    /* thrown brick: straight line, breaks after `pierce` bodies */
    shot: function (g, f, dt) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.ang += f.spin * dt;
      var hits = enemiesInCircle(g, f.x, f.y, f.r, _hitBuf);
      for (var i = 0; i < hits.length; i++) {
        var e = hits[i];
        if (f.hit[e.uid]) continue;
        f.hit[e.uid] = 1;
        Entities.damageEnemy(g, e, f.damage, f.vx, f.vy, f.knockback);
        root.AudioSys.event('hit');
        f.pierce--;
        if (f.pierce <= 0) { f.dead = true; burst(g, f, 4); return; }
      }
    },

    /* molotov in flight: parabola to the landing point, then it becomes a pool */
    lob: function (g, f, dt) {
      f.t += dt;
      var k = U.clamp(f.t / f.flight, 0, 1);
      f.x = U.lerp(f.sx, f.tx, k);
      f.y = U.lerp(f.sy, f.ty, k);
      f.z = Math.sin(k * Math.PI) * f.hop;    // render lifts the bottle by this
      if (k >= 1) {
        f.dead = true;
        var st = f.st;
        /* impact damage, then the pool */
        var hits = enemiesInCircle(g, f.x, f.y, st.area * 0.6, _hitBuf);
        for (var i = 0; i < hits.length; i++) {
          Entities.damageEnemy(g, hits[i], st.damage, hits[i].x - f.x, hits[i].y - f.y, st.knockback);
        }
        g.effects.push({
          type: 'pool', wid: f.wid,
          x: f.x, y: f.y, r: st.area,
          dot: st.dot, tick: st.tick || 0.4, tcd: 0,
          knockback: 0,
          life: st.duration, max: st.duration,
          seed: g.rng() * 100,
          colour: f.colour
        });
        for (var k2 = 0; k2 < 8; k2++) {
          var a = g.rng() * U.TAU, sp = 40 + g.rng() * 90;
          g.particles.push(Entities.makeParticle(f.x, f.y, Math.cos(a) * sp, Math.sin(a) * sp, 0.45, '#ffb03a'));
        }
        g.shake = Math.min(7, g.shake + 1.2);
        root.AudioSys.event('fire');
      }
    },

    /* burning pool: damages on a fixed tick so DPS does not depend on framerate */
    pool: function (g, f, dt) {
      f.tcd -= dt;
      if (f.tcd > 0) return;
      f.tcd += f.tick;
      var hits = enemiesInCircle(g, f.x, f.y, f.r, _hitBuf);
      for (var i = 0; i < hits.length; i++) {
        Entities.damageEnemy(g, hits[i], f.dot * f.tick, 0, 0, 0);
      }
      if (g.rng() < 0.8) {
        var a = g.rng() * U.TAU, rr = Math.sqrt(g.rng()) * f.r;
        g.particles.push(Entities.makeParticle(
          f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr, 0, -30 - g.rng() * 40, 0.5, '#ff9527'));
      }
    },

    /* chain: out to `range`, then home back to the player, biting both legs */
    chain: function (g, f, dt) {
      if (!f.returning) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.travelled += f.speed * dt;
        if (f.travelled >= f.range) f.returning = true;
      } else {
        var p = g.player;
        var dx = p.x - f.x, dy = p.y - f.y;
        var d = U.len(dx, dy) || 1;
        var sp = f.speed * 1.25;
        f.x += dx / d * sp * dt;
        f.y += dy / d * sp * dt;
        f.vx = dx / d * sp; f.vy = dy / d * sp;
        if (d < p.radius + f.r) { f.dead = true; return; }
      }
      f.ang += f.spin * dt;

      var hits = enemiesInCircle(g, f.x, f.y, f.r, _hitBuf);
      for (var i = 0; i < hits.length; i++) {
        var e = hits[i];
        var last = f.hit[e.uid];
        if (last !== undefined && g.time - last < f.rehit) continue;
        f.hit[e.uid] = g.time;
        Entities.damageEnemy(g, e, f.damage, f.vx, f.vy, f.knockback);
        root.AudioSys.event('hit');
      }
    },

    /* banner head: rides a ring centred on the player, sweeping bodies aside */
    orbit: function (g, f, dt) {
      var p = g.player;
      f.ang += f.spin * dt;
      f.x = p.x + Math.cos(f.ang) * f.orbit;
      f.y = p.y + Math.sin(f.ang) * f.orbit;
      /* tangent = direction of travel, which is the way the knockback points */
      var tx = -Math.sin(f.ang), ty = Math.cos(f.ang);

      var hits = enemiesInCircle(g, f.x, f.y, f.r, _hitBuf);
      for (var i = 0; i < hits.length; i++) {
        var e = hits[i];
        var last = f.hit[e.uid];
        if (last !== undefined && g.time - last < f.rehit) continue;
        f.hit[e.uid] = g.time;
        /* shove outward from the player as well as along the sweep */
        var ox = e.x - p.x, oy = e.y - p.y, ol = U.len(ox, oy) || 1;
        Entities.damageEnemy(g, e, f.damage,
          tx * 0.7 + ox / ol * 0.6, ty * 0.7 + oy / ol * 0.6, f.knockback);
        root.AudioSys.event('swing_hit');
      }
    },

    /* megaphone aura: follows the player, ticks damage, repels and staggers */
    aura: function (g, f, dt) {
      var p = g.player;
      f.x = p.x; f.y = p.y;
      f.tcd -= dt;
      var fire = f.tcd <= 0;
      if (fire) f.tcd = f.tick;

      var hits = enemiesInCircle(g, f.x, f.y, f.r, _hitBuf);
      for (var i = 0; i < hits.length; i++) {
        var e = hits[i];
        var dx = e.x - f.x, dy = e.y - f.y, d = U.len(dx, dy) || 1;
        /* continuous shove: strongest at the rim of the player, fades outward */
        var falloff = 1 - U.clamp(d / f.r, 0, 1) * 0.6;
        if (f.repel) {
          e.x += dx / d * f.repel * falloff * dt;
          e.y += dy / d * f.repel * falloff * dt;
        }
        if (fire) {
          Entities.damageEnemy(g, e, f.dps * f.tick, dx, dy, 0);
          if (f.applies) Entities.applyStatus(e, f.applies, f.statusDur);
        }
      }
      if (fire && hits.length) root.AudioSys.event('shout');
    },

    /* ground zone: paint or smoke. Damage over time is optional, the status
       it leaves is the point. Style is a data field, not a branch here. */
    zone: function (g, f, dt) {
      f.tcd -= dt;
      if (f.tcd > 0) return;
      f.tcd = f.tick;
      var hits = enemiesInCircle(g, f.x, f.y, f.r, _hitBuf);
      for (var i = 0; i < hits.length; i++) {
        var e = hits[i];
        if (f.dot > 0) Entities.damageEnemy(g, e, f.dot * f.tick, 0, 0, 0);
        if (f.applies) Entities.applyStatus(e, f.applies, f.statusDur);
      }
    },

    /* enemy projectile (propagandist leaflet): flies out, hits the player once */
    eshot: function (g, f, dt) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.ang += f.spin * dt;
      var p = g.player;
      if (U.dist2(f.x, f.y, p.x, p.y) < (p.radius + f.r) * (p.radius + f.r)) {
        f.dead = true;
        var took = Entities.damagePlayer(g, f.damage, f);
        if (took && f.applies) Entities.applyStatus(p, f.applies, f.statusDur);
        burst(g, f, 5);
      }
    },

    /* a boss's shout: a ring that expands from wherever it was called and
       hits the player once, as it passes over them */
    shockwave: function (g, f, dt) {
      f.r += f.speed * dt;
      if (!f.hitP) {
        var p = g.player;
        var d = U.dist(f.x, f.y, p.x, p.y);
        if (Math.abs(d - f.r) < p.radius + 15) {
          f.hitP = true;
          var took = Entities.damagePlayer(g, f.damage, f);
          if (took && f.applies) Entities.applyStatus(p, f.applies, f.statusDur);
        }
      }
      if (f.r >= f.max) f.dead = true;
    },

    /* the sound rig's ring: buffs you and everyone fighting with you */
    buffaura: function (g, f, dt) {
      var p = g.player;
      f.x = p.x; f.y = p.y;
      Entities.applyStatus(p, f.applies, f.statusDur);
      for (var i = 0; i < g.allies.length; i++) {
        var a = g.allies[i];
        if (a.dead) continue;
        if (U.dist2(a.x, a.y, f.x, f.y) <= f.r * f.r) Entities.applyStatus(a, f.applies, f.statusDur);
      }
    },

    /* a leaflet in the air -- pure visual, the roll already happened */
    flyer: function (g, f, dt) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vy += 34 * dt;
      f.ang += f.spin * dt;
    },

    /* flare: marks the ground, then comes down once */
    flare: function (g, f, dt) {
      f.t += dt;
      if (f.fired || f.t < f.delay) return;
      f.fired = true;
      var hits = enemiesInCircle(g, f.x, f.y, f.r, _hitBuf);
      for (var i = 0; i < hits.length; i++) {
        var e = hits[i];
        Entities.damageEnemy(g, e, f.damage, e.x - f.x, e.y - f.y, f.knockback);
        if (f.applies) Entities.applyStatus(e, f.applies, f.statusDur);
      }
      g.shake = Math.min(9, g.shake + 2.2);
      for (var k = 0; k < 12; k++) {
        var a = g.rng() * U.TAU, sp = 60 + g.rng() * 150;
        g.particles.push(Entities.makeParticle(f.x, f.y, Math.cos(a) * sp, Math.sin(a) * sp,
          0.3 + g.rng() * 0.3, k % 3 ? f.colour : '#ffd166', 1.6 + g.rng() * 2.2));
      }
      root.AudioSys.event('flare_hit');
    }
  };

  function burst(g, f, n) {
    for (var i = 0; i < n; i++) {
      var a = g.rng() * U.TAU, sp = 50 + g.rng() * 110;
      g.particles.push(Entities.makeParticle(f.x, f.y, Math.cos(a) * sp, Math.sin(a) * sp, 0.3, f.colour || '#b0562f'));
    }
  }

  function updateEffects(g, dt) {
    for (var i = 0; i < g.effects.length; i++) {
      var f = g.effects[i];
      f.life -= dt;
      if (f.life <= 0) f.dead = true;
      var sim = EFFECTS[f.type];
      if (sim && !f.dead) sim(g, f, dt);
    }
    U.compact(g.effects);
  }

  root.Weapons = {
    FAMILIES: FAMILIES,
    EFFECTS: EFFECTS,
    resolve: resolve,
    enemiesInCone: enemiesInCone,
    enemiesInCircle: enemiesInCircle,
    nearestEnemy: nearestEnemy,
    nthEnemy: nthEnemy,
    AIM: AIM,
    aimAngle: aimAngle,
    makeInstance: makeInstance,
    add: add,
    evolve: evolve,
    find: find,
    update: update,
    updateEffects: updateEffects
  };
})(window);
