/* Antifa Survivors - rendering. Canvas primitives only, no images.
 * Also computes the clickable rects for the level-up panel and HUD buttons,
 * stashed on game.uiRects for main.js to hit-test.
 */
(function (global) {
  'use strict';

  var C = CONFIG.ui.colors;

  function Renderer(canvas, game) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.game = game;
  }

  Renderer.prototype.resize = function (w, h, dpr) {
    var c = this.canvas;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    c.style.width = w + 'px';
    c.style.height = h + 'px';
    this.game.view.w = w;
    this.game.view.h = h;
    this.game.view.dpr = dpr;
    this.dpr = dpr;
    // gradients are bound to the old backing store; drop them on resize
    U.clearGradCache();
  };

  Renderer.prototype.frame = function () {
    var g = this.game, ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, g.view.w, g.view.h);
    g.uiRects = { options: [], buttons: [] };

    if (g.mode === 'title') { this.drawTitle(); this.drawHudButtons(); return; }

    /* Detail budget: above this many bodies the expensive additive glows are
     * dropped. One flag, read by every sprite, rather than per-sprite checks. */
    SPRITES.lowFx = g.enemies.length > CONFIG.ui.lowFxAbove;

    this.drawWorld();
    this.drawHud();
    if (g.pendingOptions) this.drawLevelUp();
    if (g.mode === 'ended') this.drawGameOver();
    this.drawTouchStick();
  };

  /* -------------------------------------------------------------- the world */

  Renderer.prototype.drawWorld = function () {
    var g = this.game, ctx = this.ctx;
    var W = g.view.w, H = g.view.h;

    /* Background tinted by district, so a new stage is visible immediately
     * rather than only announced. Read from the stage row. */
    var stg = g.stageDef ? (g.stageDef() || {}) : {};
    ctx.fillStyle = stg.ground || C.bg;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    var sx = 0, sy = 0;
    if (g.shake > 0) {
      sx = U.rand(-g.shake, g.shake);
      sy = U.rand(-g.shake, g.shake);
    }
    var camX = g.camera.x - W / 2 + sx;
    var camY = g.camera.y - H / 2 + sy;
    ctx.translate(-camX, -camY);

    this.drawGround(camX, camY, W, H);

    var i;
    // pickups under everything
    for (i = 0; i < g.pickups.length; i++) {
      var k = g.pickups[i];
      if (!this.onScreen(k.x, k.y, camX, camY, 30)) continue;
      ctx.save(); ctx.translate(k.x, k.y);
      SPRITES.gem(ctx, k, g.time);
      ctx.restore();
    }

    // chests: the evolution trigger, so they must be impossible to miss
    if (g.chests.length) {
      var evoReady = g.availableEvolutions().length > 0;
      for (i = 0; i < g.chests.length; i++) {
        var ch = g.chests[i];
        if (!this.onScreen(ch.x, ch.y, camX, camY, 60)) continue;
        ctx.save(); ctx.translate(ch.x, ch.y);
        SPRITES.chest(ctx, ch, g.time, evoReady);
        ctx.restore();
      }
    }

    // ground-level effects
    for (i = 0; i < g.effects.length; i++) {
      var ef = g.effects[i];
      if (ef.layer === 'ground' && ef.draw) ef.draw(ctx, g);
    }

    // enemies, allies and neutrals, painter-sorted by y together so they
    // interleave correctly instead of one class always drawing on top
    var vis = [];
    for (i = 0; i < g.bystanders.length; i++) {
      var b = g.bystanders[i];
      if (!this.onScreen(b.x, b.y, camX, camY, 40)) continue;
      vis.push({ e: b, kind: 'bystander' });
    }
    for (i = 0; i < g.enemies.length; i++) {
      var e = g.enemies[i];
      if (!this.onScreen(e.x, e.y, camX, camY, 40)) continue;
      vis.push({ e: e, kind: 'enemy' });
    }
    for (i = 0; i < g.allies.length; i++) {
      var al = g.allies[i];
      if (!this.onScreen(al.x, al.y, camX, camY, 40)) continue;
      vis.push({ e: al, kind: 'ally' });
    }
    vis.sort(function (a, b) { return a.e.y - b.e.y; });
    for (i = 0; i < vis.length; i++) {
      if (vis[i].kind === 'enemy') this.drawEnemy(vis[i].e);
      else if (vis[i].kind === 'ally') this.drawAlly(vis[i].e);
      else this.drawBystander(vis[i].e);
    }

    // player
    this.drawPlayer();

    // hostile projectiles, above everything so they are never lost in the mob
    for (i = 0; i < g.hazards.length; i++) {
      var h = g.hazards[i];
      if (!this.onScreen(h.x, h.y, camX, camY, 30)) continue;
      ctx.save();
      ctx.translate(h.x, h.y);
      var hf = HAZARD_ART[h.style] || HAZARD_ART.flyer;
      hf(ctx, h, g.time);
      ctx.restore();
    }

    // above-ground effects
    for (i = 0; i < g.effects.length; i++) {
      var e2 = g.effects[i];
      if (e2.layer !== 'ground' && e2.draw) e2.draw(ctx, g);
    }

    /* Particles. Three looks from one array: glowing sparks, tumbling debris
     * squares, and expanding shock rings. Additive glow is skipped entirely
     * under load, which is where the frame budget actually goes. */
    var addGlow = !SPRITES.lowFx;
    for (i = 0; i < g.particles.length; i++) {
      var pt = g.particles[i];
      var a = 1 - pt.life / pt.ttl;
      if (a <= 0) continue;
      if (pt.kind === 'ring') {
        var rt = pt.life / pt.ttl;
        ctx.globalAlpha = Math.max(0, (1 - rt) * 0.75);
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 2.5 * (1 - rt) + 0.6;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r * (0.5 + rt * 2.6), 0, U.TAU);
        ctx.stroke();
        continue;
      }
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = pt.color;
      if (pt.kind === 'debris') {
        // a tumbling chip: reads as matter, not light
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        var s = pt.r * (0.6 + a * 0.8);
        ctx.fillRect(-s, -s * 0.6, s * 2, s * 1.2);
        ctx.restore();
        continue;
      }
      if (pt.glow && addGlow) ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r * (0.4 + a * 0.6), 0, U.TAU); ctx.fill();
      if (pt.glow && addGlow) ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;

    /* Damage numbers. Crits pop bigger, overshoot, then settle - a flat rise
     * reads as a label, a pop reads as a hit. */
    ctx.textAlign = 'center';
    for (i = 0; i < g.floaters.length; i++) {
      var f = g.floaters[i];
      var t = f.life / f.ttl;
      ctx.globalAlpha = Math.max(0, 1 - t * t);
      var sz = f.size;
      if (f.crit) {
        // overshoot then settle
        var pop = t < 0.18 ? 1 + (0.18 - t) * 3.2 : 1;
        sz = f.size * pop;
      }
      ctx.font = (f.crit ? '900 ' : '700 ') + sz.toFixed(1) + 'px Helvetica, Arial, sans-serif';
      if (f.shadow !== false) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillText(f.text, f.x + 1, f.y + 1);
      }
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore();

    // off-screen threat pips at the edges
    this.drawEdgePips(camX, camY, W, H);
  };

  Renderer.prototype.onScreen = function (x, y, camX, camY, pad) {
    return x > camX - pad && x < camX + this.game.view.w + pad &&
           y > camY - pad && y < camY + this.game.view.h + pad;
  };

  Renderer.prototype.drawGround = function (camX, camY, W, H) {
    var ctx = this.ctx, g = this.game;
    var stg = g.stageDef ? (g.stageDef() || {}) : {};
    var cell = 64;
    var x0 = Math.floor(camX / cell) * cell;
    var y0 = Math.floor(camY / cell) * cell;
    ctx.strokeStyle = stg.accent || C.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var x = x0; x < camX + W + cell; x += cell) {
      ctx.moveTo(x + 0.5, camY); ctx.lineTo(x + 0.5, camY + H);
    }
    for (var y = y0; y < camY + H + cell; y += cell) {
      ctx.moveTo(camX, y + 0.5); ctx.lineTo(camX + W, y + 0.5);
    }
    ctx.stroke();

    // faint street markings so movement reads
    ctx.strokeStyle = 'rgba(255,255,255,0.028)';
    ctx.lineWidth = 8;
    ctx.setLineDash([26, 34]);
    ctx.beginPath();
    for (var yy = Math.floor(camY / 256) * 256; yy < camY + H + 256; yy += 256) {
      ctx.moveTo(camX, yy); ctx.lineTo(camX + W, yy);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // world border
    ctx.strokeStyle = 'rgba(224,32,42,0.35)';
    ctx.lineWidth = 6;
    ctx.strokeRect(0, 0, g.world.w, g.world.h);
  };

  Renderer.prototype.drawPlayer = function () {
    var g = this.game, ctx = this.ctx, p = g.player;
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.invuln > 0 && Math.floor(g.time * 22) % 2 === 0) ctx.globalAlpha = 0.55;
    SPRITES.player(ctx, p, g.time);
    ctx.globalAlpha = 1;
    if (p.hurtFlash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255,60,60,' + (p.hurtFlash * 0.8).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(0, 0, p.radius * 1.5, 0, U.TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
  };

  Renderer.prototype.drawEnemy = function (e) {
    var g = this.game, ctx = this.ctx;
    ctx.save();
    ctx.translate(e.x, e.y);
    /* Elites: a champion halo under the sprite. Generic decoration - it
     * applies to whatever archetype was promoted, never a bespoke sprite. */
    if (e.elite) {
      var er = e.radius * 1.5;
      ctx.globalAlpha = 0.5 + Math.sin(g.time * 3 + e.eliteGlow) * 0.16;
      ctx.fillStyle = U.radialGrad(ctx, 'elitehalo', er, { inner: 0.35, list: [
        [0, 'rgba(255,190,80,0)'],
        [0.7, 'rgba(255,170,60,0.22)'],
        [1, 'rgba(255,140,40,0)']
      ] });
      ctx.beginPath(); ctx.arc(0, 0, er, 0, U.TAU); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(255,196,90,0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, e.radius * 0.92, e.radius * 0.95, e.radius * 0.32, 0, 0, U.TAU);
      ctx.stroke();
    }
    var fn = SPRITES[e.sprite] || SPRITES.goon;
    fn(ctx, e, g.time);
    if (e.elite) {
      // a small crown of spikes, so it reads as a champion at a glance
      ctx.strokeStyle = '#ffc45a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (var ci = -1; ci <= 1; ci++) {
        var cx = ci * e.radius * 0.42;
        ctx.moveTo(cx - e.radius * 0.16, -e.radius * 1.55);
        ctx.lineTo(cx, -e.radius * 1.95);
        ctx.lineTo(cx + e.radius * 0.16, -e.radius * 1.55);
      }
      ctx.stroke();
    }
    if (e.flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255,255,255,' + (e.flash * 3.2).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(0, -e.radius * 0.2, e.radius * 1.15, 0, U.TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    if (e.stun > 0) {
      ctx.strokeStyle = 'rgba(255,240,140,0.8)';
      ctx.lineWidth = 2;
      for (var i = 0; i < 3; i++) {
        var a = g.time * 5 + i * U.TAU / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * e.radius * 0.7, -e.radius * 1.35, 2.2, 0, U.TAU);
        ctx.stroke();
      }
    }
    /* Status readouts. Each is a generic flag, so a new debuff needs no new
     * rendering branch beyond its own glyph. */
    if (e.blindT > 0) {
      // lost targeting: question marks over the head
      ctx.fillStyle = 'rgba(220,224,235,0.85)';
      ctx.font = 'bold ' + Math.round(e.radius * 1.1) + 'px Helvetica, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('?', Math.sin(g.time * 3 + e.phase) * e.radius * 0.3, -e.radius * 1.5);
    }
    if (e.slowT > 0) {
      ctx.strokeStyle = 'rgba(216,35,47,0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, e.radius * 0.5, e.radius * 0.85, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }
    if (e.buffT > 0) {
      // buffed by a Suit: a blue chevron above
      ctx.strokeStyle = 'rgba(120,180,255,0.8)';
      ctx.lineWidth = 2;
      var by = -e.radius * 1.7 + Math.sin(g.time * 4 + e.phase) * 1.5;
      ctx.beginPath();
      ctx.moveTo(-e.radius * 0.35, by + e.radius * 0.22);
      ctx.lineTo(0, by);
      ctx.lineTo(e.radius * 0.35, by + e.radius * 0.22);
      ctx.stroke();
    }
    // hp bar for damaged enemies
    if (e.hp < e.maxHp) {
      var w = e.radius * 1.9, h = 3;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(-w / 2, -e.radius * 1.75, w, h);
      ctx.fillStyle = '#e05050';
      ctx.fillRect(-w / 2, -e.radius * 1.75, w * Math.max(0, e.hp / e.maxHp), h);
    }
    ctx.restore();
  };

  Renderer.prototype.drawAlly = function (a) {
    var g = this.game, ctx = this.ctx;
    ctx.save();
    ctx.translate(a.x, a.y);
    var fn = SPRITES[a.def.sprite] || SPRITES.ally_bloc;
    fn(ctx, a, g.time);
    // hp bar when hurt
    if (a.hp < a.maxHp) {
      var w = a.radius * 1.8, h = 3;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(-w / 2, -a.radius * 1.95, w, h);
      ctx.fillStyle = '#5ad07a';
      ctx.fillRect(-w / 2, -a.radius * 1.95, w * Math.max(0, a.hp / a.maxHp), h);
    }
    ctx.restore();
  };

  Renderer.prototype.drawBystander = function (b) {
    var g = this.game, ctx = this.ctx;
    ctx.save();
    ctx.translate(b.x, b.y);
    SPRITES.bystander(ctx, b, g.time);
    if (b.flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255,255,255,' + (b.flash * 2.5).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(0, -b.radius * 0.2, b.radius * 1.1, 0, U.TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    if (b.hp < b.maxHp) {
      var w = b.radius * 1.6, h = 2.5;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(-w / 2, -b.radius * 1.8, w, h);
      ctx.fillStyle = 'rgba(200,200,210,0.8)';
      ctx.fillRect(-w / 2, -b.radius * 1.8, w * Math.max(0, b.hp / b.maxHp), h);
    }
    ctx.restore();
  };

  Renderer.prototype.drawEdgePips = function (camX, camY, W, H) {
    var g = this.game, ctx = this.ctx;
    if (!g.enemies.length) return;
    var shown = 0;
    ctx.save();
    for (var i = 0; i < g.enemies.length && shown < 14; i++) {
      var e = g.enemies[i];
      if (this.onScreen(e.x, e.y, camX, camY, 10)) continue;
      var sx = e.x - camX, sy = e.y - camY;
      var cx = W / 2, cy = H / 2;
      var dx = sx - cx, dy = sy - cy;
      var d = Math.hypot(dx, dy) || 1;
      var r = Math.min(W, H) * 0.46;
      var px = cx + (dx / d) * r, py = cy + (dy / d) * r;
      px = U.clamp(px, 8, W - 8); py = U.clamp(py, CONFIG.ui.hudHeight + 8, H - 8);
      ctx.fillStyle = 'rgba(47,111,176,0.55)';
      ctx.beginPath(); ctx.arc(px, py, 3.2, 0, U.TAU); ctx.fill();
      shown++;
    }
    ctx.restore();
  };

  /* ----------------------------------------------------------------- HUD */

  Renderer.prototype.drawHud = function () {
    var g = this.game, ctx = this.ctx;
    var W = g.view.w;
    var pad = 10;

    // xp bar across the very top
    var xpH = 7;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, W, xpH);
    var frac = g.xpNext > 0 ? U.clamp(g.xp / g.xpNext, 0, 1) : 0;
    ctx.fillStyle = C.xp;
    ctx.fillRect(0, 0, W * frac, xpH);

    // hp bar
    var hpW = Math.min(230, W * 0.46), hpH = 12;
    var hx = pad, hy = xpH + 8;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ART.roundRect(ctx, hx, hy, hpW, hpH, 3); ctx.fill();
    var hpFrac = U.clamp(g.player.hp / g.player.maxHp, 0, 1);
    ctx.fillStyle = hpFrac > 0.35 ? C.hp : '#ff8a3d';
    ART.roundRect(ctx, hx + 1, hy + 1, (hpW - 2) * hpFrac, hpH - 2, 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1;
    ART.roundRect(ctx, hx + 0.5, hy + 0.5, hpW - 1, hpH - 1, 3); ctx.stroke();

    ctx.font = '700 10px Helvetica, Arial, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(Math.ceil(g.player.hp) + ' / ' + Math.round(g.player.maxHp), hx + 6, hy + hpH / 2 + 0.5);

    // level badge
    ctx.textBaseline = 'top';
    ctx.font = '800 13px Helvetica, Arial, sans-serif';
    ctx.fillStyle = C.red;
    ctx.fillText('LV ' + g.level, hx, hy + hpH + 6);

    // active debuff on the player
    if (g.player.debuffT > 0) {
      ctx.font = '800 10px Helvetica, Arial, sans-serif';
      ctx.fillStyle = 'rgba(184,146,255,' + (0.55 + Math.sin(g.time * 8) * 0.35).toFixed(3) + ')';
      ctx.fillText('SMEARED ' + g.player.debuffT.toFixed(1) + 's', hx + 46, hy + hpH + 7);
    }

    // timer, centred
    ctx.textAlign = 'center';
    ctx.font = '800 20px Helvetica, Arial, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(U.fmtTime(g.elapsed), W / 2 + 1, xpH + 7);
    ctx.fillStyle = '#fff';
    ctx.fillText(U.fmtTime(g.elapsed), W / 2, xpH + 6);

    /* District indicator with a progress tick toward the boss. Sits BELOW the
     * timer: at the same baseline the two centred strings overlap. */
    var stg = g.stageDef() || {};
    if (stg.name) {
      ctx.textAlign = 'center';
      ctx.font = '800 8px Helvetica, Arial, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillText('D' + g.stage + ' \u00b7 ' + stg.name.toUpperCase(), W / 2, xpH + 20);
      var bw = Math.min(110, W * 0.28), bx = W / 2 - bw / 2, by = xpH + 24;
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(bx, by, bw, 2);
      var sf = U.clamp(g.stageElapsed() / (stg.duration || 1), 0, 1);
      ctx.fillStyle = (g.boss || g.bossPending) ? '#e0202a' : 'rgba(159,208,255,0.7)';
      ctx.fillRect(bx, by, bw * sf, 2);
    }

    // kills, right
    ctx.textAlign = 'right';
    ctx.font = '800 15px Helvetica, Arial, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(g.kills, W - pad, xpH + 8);
    ctx.font = '600 9px Helvetica, Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText('KILLS', W - pad, xpH + 26);

    // live ally count: the Solidarity bloc's damage scales off it, so it is
    // information the player needs, not decoration
    if (g.allies.length) {
      ctx.font = '800 13px Helvetica, Arial, sans-serif';
      ctx.fillStyle = '#e0202a';
      ctx.fillText('\u25b2 ' + g.allies.length, W - pad, xpH + 40);
      ctx.font = '600 8px Helvetica, Arial, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillText('WITH YOU', W - pad, xpH + 55);
    }

    // weapon chips, bottom-left
    this.drawWeaponChips();
    this.drawBossBar();
    this.drawStageBanners();
    this.drawEvolveBanner();
    this.drawHudButtons();
  };

  Renderer.prototype.drawWeaponChips = function () {
    var g = this.game, ctx = this.ctx;
    var y = g.view.h - 30, x = 10, s = 22;
    for (var i = 0; i < g.weapons.length; i++) {
      var w = g.weapons[i];
      var evo = !!w.def.evolved;
      var maxed = w.level >= (w.def.maxLevel || 8);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ART.roundRect(ctx, x, y, s, s, 4); ctx.fill();
      // an evolved weapon is framed in gold; a maxed one glows, because that is
      // the cue that it is waiting on a passive and a chest
      ctx.strokeStyle = evo ? 'rgba(255,212,122,0.95)'
                            : (maxed ? 'rgba(255,212,122,0.55)' : 'rgba(224,32,42,0.65)');
      ctx.lineWidth = evo ? 2 : 1;
      ART.roundRect(ctx, x + 0.5, y + 0.5, s - 1, s - 1, 4); ctx.stroke();
      ctx.save();
      ctx.translate(x + s / 2, y + s / 2);
      this.drawIcon(w.def.icon || w.id, s * 0.58);
      ctx.restore();
      ctx.font = '800 9px Helvetica, Arial, sans-serif';
      ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
      ctx.fillStyle = evo ? '#ffd47a' : (maxed ? '#ffd47a' : '#ffe37a');
      ctx.fillText(maxed ? 'M' : w.level, x + s - 2, y + s - 1);
      x += s + 5;
    }

    /* A held chest, waiting on a pairing. Shown because otherwise the player
     * has no idea an evolution is already paid for. */
    if (g.bankedChests > 0) {
      var bx = x + 4, by0 = y + 2;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ART.roundRect(ctx, bx, by0, 22, 18, 4); ctx.fill();
      ctx.strokeStyle = 'rgba(255,212,122,0.9)'; ctx.lineWidth = 1.5;
      ART.roundRect(ctx, bx + 0.5, by0 + 0.5, 21, 17, 4); ctx.stroke();
      ctx.fillStyle = '#ffd47a';
      ctx.font = '800 10px Helvetica, Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('\u2726' + (g.bankedChests > 1 ? g.bankedChests : ''), bx + 11, by0 + 9);
    }

    /* Passive chips on the row above, smaller and in a cooler tone so the two
     * inventories are never confused at a glance. */
    if (g.passives.length) {
      var py = y - 24, px = 10, ps = 19;
      for (var j = 0; j < g.passives.length; j++) {
        var p = g.passives[j];
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ART.roundRect(ctx, px, py, ps, ps, 4); ctx.fill();
        ctx.strokeStyle = 'rgba(150,170,210,0.55)'; ctx.lineWidth = 1;
        ART.roundRect(ctx, px + 0.5, py + 0.5, ps - 1, ps - 1, 4); ctx.stroke();
        ctx.save();
        ctx.translate(px + ps / 2, py + ps / 2);
        this.drawIcon(p.def.icon || p.id, ps * 0.56);
        ctx.restore();
        ctx.font = '800 8px Helvetica, Arial, sans-serif';
        ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
        ctx.fillStyle = '#bcd0f0';
        ctx.fillText(p.level, px + ps - 2, py + ps - 1);
        px += ps + 4;
      }
    }
  };

  /* The evolution moment. A full-width banner: this is the payoff for three
   * separate preconditions and it should not be missable. */
  Renderer.prototype.drawEvolveBanner = function () {
    var g = this.game, ctx = this.ctx;
    if (!(g.evolveFlash > 0) || !g.evolveName) return;
    var t = U.clamp(g.evolveFlash / 1.2, 0, 1);
    var W = g.view.w, H = g.view.h;
    var a = t > 0.8 ? (1 - t) / 0.2 : t / 0.8;
    ctx.save();
    ctx.globalAlpha = U.clamp(a, 0, 1);
    var by = H * 0.34, bh = 62;
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(0, by, W, bh);
    ctx.fillStyle = '#ffd47a';
    ctx.fillRect(0, by, W, 3);
    ctx.fillRect(0, by + bh - 3, W, 3);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd47a';
    ctx.font = '800 11px Helvetica, Arial, sans-serif';
    ctx.fillText('EVOLUTION', W / 2, by + 18);
    ctx.fillStyle = '#fff';
    ctx.font = '800 24px Helvetica, Arial, sans-serif';
    ctx.fillText(g.evolveName.toUpperCase(), W / 2, by + 42);
    ctx.restore();
  };

  /* Boss bar across the top: the boss's own health plus a pip per surviving
   * subsystem, because the subsystems are the actual counterplay. */
  Renderer.prototype.drawBossBar = function () {
    var g = this.game, ctx = this.ctx;
    var b = g.boss;
    if (!b || b.dead) return;
    var W = g.view.w;
    var pad = 22, h = 12;
    // clears the district indicator that now sits under the timer
    var y = CONFIG.ui.hudHeight + 20;
    var w = W - pad * 2;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '800 13px Helvetica, Arial, sans-serif';
    ctx.fillStyle = b.enraged ? '#ff6a5a' : '#cfe4ff';
    ctx.fillText(b.def.name.toUpperCase() + (b.enraged ? '  \u2014 ENRAGED' : ''), W / 2, y - 5);

    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ART.roundRect(ctx, pad, y, w, h, 4); ctx.fill();
    var frac = U.clamp(b.hp / b.maxHp, 0, 1);
    ctx.fillStyle = b.enraged ? '#e0202a' : '#2f6fb8';
    ART.roundRect(ctx, pad + 1, y + 1, Math.max(0, (w - 2) * frac), h - 2, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1;
    ART.roundRect(ctx, pad + 0.5, y + 0.5, w - 1, h - 1, 4); ctx.stroke();

    // subsystem pips
    var parts = b.parts || [];
    if (parts.length) {
      var ps = 9, gap = 5;
      var totalW = parts.length * ps + (parts.length - 1) * gap;
      var px = W / 2 - totalW / 2, py = y + h + 5;
      for (var i = 0; i < parts.length; i++) {
        var alive = !parts[i].dead;
        ctx.fillStyle = alive ? '#9fd0ff' : 'rgba(255,255,255,0.14)';
        ctx.beginPath();
        ctx.arc(px + i * (ps + gap) + ps / 2, py + ps / 2, ps / 2, 0, U.TAU);
        ctx.fill();
        if (alive) {
          ctx.strokeStyle = 'rgba(159,208,255,0.5)'; ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(px + i * (ps + gap) + ps / 2, py + ps / 2, ps / 2 + 2, 0, U.TAU);
          ctx.stroke();
        }
      }
      ctx.font = '600 8px Helvetica, Arial, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillText(b.def.ai === 'podium_speaker' ? 'AMPLIFICATION' : 'RELAYS',
                   W / 2, py + ps + 10);
    }
  };

  /* District and boss name cards. */
  Renderer.prototype.drawStageBanners = function () {
    var g = this.game, ctx = this.ctx;
    var W = g.view.w, H = g.view.h;

    if (g.stageBanner > 0) {
      var st = g.stageDef() || {};
      var t = U.clamp(g.stageBanner / CONFIG.bossIntro.stageBannerTime, 0, 1);
      var a = t > 0.75 ? (1 - t) / 0.25 : Math.min(1, t / 0.35);
      ctx.save();
      ctx.globalAlpha = U.clamp(a, 0, 1);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var by = H * 0.28;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, by - 34, W, 74);
      ctx.fillStyle = '#e0202a';
      ctx.fillRect(0, by - 34, W, 2);
      ctx.fillRect(0, by + 40 - 2, W, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font = '700 10px Helvetica, Arial, sans-serif';
      ctx.fillText('DISTRICT ' + g.stage + ' / ' + (CONFIG.stages || []).length, W / 2, by - 16);
      ctx.fillStyle = '#fff';
      ctx.font = '800 22px Helvetica, Arial, sans-serif';
      ctx.fillText((st.name || '').toUpperCase(), W / 2, by + 6);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '500 11px Helvetica, Arial, sans-serif';
      ctx.fillText(st.subtitle || '', W / 2, by + 26);
      ctx.restore();
    }

    // incoming siren
    if (g.bossPending) {
      var pulse = 0.5 + Math.sin(g.time * 9) * 0.5;
      ctx.save();
      ctx.globalAlpha = 0.30 + pulse * 0.35;
      ctx.fillStyle = '#e0202a';
      ctx.fillRect(0, 0, W, 5);
      ctx.fillRect(0, H - 5, W, 5);
      ctx.globalAlpha = 0.8;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ff8a7a';
      ctx.font = '800 15px Helvetica, Arial, sans-serif';
      ctx.fillText('THEY ARE BRINGING A PODIUM', W / 2, H * 0.3);
      ctx.restore();
    }

    if (g.bossBanner > 0) {
      var b = g.boss;
      if (b) {
        var bt = U.clamp(g.bossBanner / CONFIG.bossIntro.bannerTime, 0, 1);
        var ba = bt > 0.75 ? (1 - bt) / 0.25 : Math.min(1, bt / 0.3);
        ctx.save();
        ctx.globalAlpha = U.clamp(ba, 0, 1);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        var y2 = H * 0.42;
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillRect(0, y2 - 32, W, 70);
        ctx.fillStyle = '#1d4e8f';
        ctx.fillRect(0, y2 - 32, W, 3);
        ctx.fillRect(0, y2 + 38 - 3, W, 3);
        ctx.fillStyle = '#fff';
        ctx.font = '800 24px Helvetica, Arial, sans-serif';
        ctx.fillText(b.def.name.toUpperCase(), W / 2, y2 - 4);
        ctx.fillStyle = '#9fd0ff';
        ctx.font = '500 12px Helvetica, Arial, sans-serif';
        ctx.fillText(b.def.title || '', W / 2, y2 + 20);
        ctx.restore();
      }
    }
  };

  Renderer.prototype.drawHudButtons = function () {
    var g = this.game, ctx = this.ctx;
    var s = 42, pad = 12;                       // >=44px-ish tap target for touch
    var x = g.view.w - s - pad, y = g.view.h - s - pad;
    var st = (global.Audio2 && Audio2.status) ? Audio2.status() : { muted: false, playing: false };
    var muted = st.muted;

    // beat-reactive ring so it is visible that music is actually running
    if (st.playing) {
      var pulse = 0.5 + Math.sin(g.time * (st.bpm ? st.bpm / 60 : 3) * Math.PI) * 0.5;
      ctx.strokeStyle = 'rgba(224,32,42,' + (0.15 + pulse * 0.4).toFixed(3) + ')';
      ctx.lineWidth = 2;
      ART.roundRect(ctx, x - 3, y - 3, s + 6, s + 6, 9);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ART.roundRect(ctx, x, y, s, s, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1;
    ART.roundRect(ctx, x + 0.5, y + 0.5, s - 1, s - 1, 8); ctx.stroke();

    // speaker glyph
    ctx.save();
    ctx.translate(x + s / 2 - 2, y + s / 2);
    ctx.fillStyle = muted ? 'rgba(255,255,255,0.35)' : '#fff';
    ctx.beginPath();
    ctx.moveTo(-9, -4); ctx.lineTo(-4, -4); ctx.lineTo(2, -10);
    ctx.lineTo(2, 10); ctx.lineTo(-4, 4); ctx.lineTo(-9, 4);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = muted ? 'rgba(255,90,90,0.95)' : '#fff';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    if (muted) {
      ctx.beginPath(); ctx.moveTo(6, -7); ctx.lineTo(13, 7);
      ctx.moveTo(13, -7); ctx.lineTo(6, 7); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(3, 0, 6, -0.9, 0.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(3, 0, 10, -0.8, 0.8); ctx.stroke();
    }
    ctx.restore();
    g.uiRects.buttons.push({ id: 'mute', x: x - 6, y: y - 6, w: s + 12, h: s + 12 });
  };

  /* ------------------------------------------------------------ level-up */

  Renderer.prototype.drawLevelUp = function () {
    var g = this.game, ctx = this.ctx;
    var W = g.view.w, H = g.view.h;
    ctx.fillStyle = 'rgba(8,8,11,0.82)';
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 24px Helvetica, Arial, sans-serif';
    ctx.fillStyle = C.red;
    ctx.fillText('LEVEL ' + g.level, W / 2, H * 0.14);
    ctx.font = '600 11px Helvetica, Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('CHOOSE ONE', W / 2, H * 0.14 + 22);

    var opts = g.pendingOptions;
    var cardW = Math.min(360, W - 32);
    var cardH = Math.min(78, (H * 0.52) / opts.length - 10);
    var gap = 12;
    var totalH = opts.length * cardH + (opts.length - 1) * gap;
    var y0 = Math.max(H * 0.24, H / 2 - totalH / 2);

    for (var i = 0; i < opts.length; i++) {
      var o = opts[i];
      var x = W / 2 - cardW / 2, y = y0 + i * (cardH + gap);
      ctx.fillStyle = 'rgba(26,26,33,0.98)';
      ART.roundRect(ctx, x, y, cardW, cardH, 8); ctx.fill();
      ctx.strokeStyle = o.kind.indexOf('weapon') === 0 ? 'rgba(224,32,42,0.85)'
                      : o.kind.indexOf('passive') === 0 ? 'rgba(232,210,74,0.8)'
                      : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 1.5;
      ART.roundRect(ctx, x + 0.75, y + 0.75, cardW - 1.5, cardH - 1.5, 8); ctx.stroke();

      // icon
      ctx.save();
      ctx.translate(x + 32, y + cardH / 2);
      this.drawIcon(o.icon, 22);
      ctx.restore();

      ctx.textAlign = 'left';
      ctx.font = '800 14px Helvetica, Arial, sans-serif';
      ctx.fillStyle = '#fff';
      ctx.fillText(o.name, x + 60, y + cardH * 0.33);
      ctx.font = '600 10px Helvetica, Arial, sans-serif';
      // an evolution-enabling pick is called out in gold, not buried in grey
      ctx.fillStyle = o.evo ? '#ffd47a' : 'rgba(255,255,255,0.55)';
      if (o.sub) ctx.fillText(o.sub, x + 60, y + cardH * 0.56);
      ctx.font = '500 11px Helvetica, Arial, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.fillText(o.desc || '', x + 60, y + cardH * 0.79);

      // index key hint
      ctx.textAlign = 'right';
      ctx.font = '800 12px Helvetica, Arial, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fillText(String(i + 1), x + cardW - 10, y + 14);

      g.uiRects.options.push({ i: i, x: x, y: y, w: cardW, h: cardH });
    }

    ctx.textAlign = 'center';
    ctx.font = '600 10px Helvetica, Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillText('tap a card, or press 1 / 2 / 3', W / 2, y0 + totalH + 22);
  };

  /* Small vector icons keyed by string; unknown keys fall back to a star. */
  Renderer.prototype.drawIcon = function (key, s) {
    var ctx = this.ctx;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    switch (key) {
      case 'bat':
        ctx.strokeStyle = '#c9a06a'; ctx.lineWidth = s * 0.16;
        ctx.beginPath(); ctx.moveTo(-s * 0.42, s * 0.42); ctx.lineTo(s * 0.28, -s * 0.28); ctx.stroke();
        ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = s * 0.26;
        ctx.beginPath(); ctx.moveTo(s * 0.10, -s * 0.10); ctx.lineTo(s * 0.40, -s * 0.40); ctx.stroke();
        break;
      case 'brick':
        ctx.fillStyle = '#9c4a34';
        ctx.fillRect(-s * 0.5, -s * 0.32, s, s * 0.64);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(-s * 0.5, -s * 0.05, s, s * 0.10);
        ctx.strokeStyle = '#5f2b1d'; ctx.lineWidth = 1.2;
        ctx.strokeRect(-s * 0.5, -s * 0.32, s, s * 0.64);
        break;
      case 'molotov':
        ctx.fillStyle = '#4a7c4e';
        ctx.beginPath(); ctx.ellipse(0, s * 0.12, s * 0.30, s * 0.42, 0, 0, U.TAU); ctx.fill();
        ctx.fillStyle = '#356038';
        ctx.fillRect(-s * 0.11, -s * 0.42, s * 0.22, s * 0.30);
        ctx.fillStyle = '#ff9a30';
        ctx.beginPath(); ctx.arc(0, -s * 0.50, s * 0.17, 0, U.TAU); ctx.fill();
        break;
      case 'chain':
        ctx.strokeStyle = '#b8bcc4'; ctx.lineWidth = s * 0.13;
        for (var c = -1; c <= 1; c++) {
          ctx.beginPath();
          ctx.ellipse(c * s * 0.30, 0, s * 0.17, s * 0.26, 0, 0, U.TAU);
          ctx.stroke();
        }
        break;
      case 'banner':
        ctx.strokeStyle = '#6b4a30'; ctx.lineWidth = s * 0.10;
        ctx.beginPath(); ctx.moveTo(-s * 0.34, -s * 0.46); ctx.lineTo(-s * 0.34, s * 0.48); ctx.stroke();
        ctx.fillStyle = '#d8232f';
        ctx.beginPath();
        ctx.moveTo(-s * 0.30, -s * 0.42); ctx.lineTo(s * 0.44, -s * 0.30);
        ctx.lineTo(s * 0.44, s * 0.16); ctx.lineTo(-s * 0.30, s * 0.10);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#161619';
        ctx.beginPath();
        ctx.moveTo(-s * 0.30, -s * 0.14); ctx.lineTo(s * 0.44, -s * 0.06);
        ctx.lineTo(s * 0.44, s * 0.16); ctx.lineTo(-s * 0.30, s * 0.10);
        ctx.closePath(); ctx.fill();
        break;
      case 'megaphone':
        ctx.fillStyle = '#d8232f';
        ctx.beginPath();
        ctx.moveTo(-s * 0.40, -s * 0.18); ctx.lineTo(-s * 0.12, -s * 0.18);
        ctx.lineTo(s * 0.34, -s * 0.46); ctx.lineTo(s * 0.34, s * 0.46);
        ctx.lineTo(-s * 0.12, s * 0.18); ctx.lineTo(-s * 0.40, s * 0.18);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = s * 0.08;
        ctx.beginPath(); ctx.arc(s * 0.36, 0, s * 0.20, -0.85, 0.85); ctx.stroke();
        break;
      case 'paint':
        ctx.fillStyle = '#d8232f';
        ctx.beginPath();
        ctx.ellipse(0, s * 0.08, s * 0.42, s * 0.32, 0.2, 0, U.TAU);
        ctx.fill();
        for (var q = 0; q < 4; q++) {
          var qa = q * 1.7 + 0.4;
          ctx.beginPath();
          ctx.arc(Math.cos(qa) * s * 0.48, Math.sin(qa) * s * 0.40 + s * 0.06, s * 0.09, 0, U.TAU);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath(); ctx.ellipse(-s * 0.12, -s * 0.04, s * 0.12, s * 0.07, -0.5, 0, U.TAU); ctx.fill();
        break;
      case 'smoke':
        ctx.fillStyle = 'rgba(196,200,208,0.85)';
        for (var w2 = 0; w2 < 4; w2++) {
          var wa = w2 * 1.6;
          ctx.beginPath();
          ctx.arc(Math.cos(wa) * s * 0.20, Math.sin(wa) * s * 0.16, s * 0.24, 0, U.TAU);
          ctx.fill();
        }
        ctx.fillStyle = '#3c424e';
        ctx.fillRect(-s * 0.08, s * 0.18, s * 0.16, s * 0.30);
        break;
      case 'flare':
        ctx.strokeStyle = '#ff9a30'; ctx.lineWidth = s * 0.12; ctx.lineCap = 'round';
        for (var fi = 0; fi < 6; fi++) {
          var fa = fi * Math.PI / 3;
          ctx.beginPath();
          ctx.moveTo(Math.cos(fa) * s * 0.22, Math.sin(fa) * s * 0.22);
          ctx.lineTo(Math.cos(fa) * s * 0.50, Math.sin(fa) * s * 0.50);
          ctx.stroke();
        }
        ctx.fillStyle = '#fff0c0';
        ctx.beginPath(); ctx.arc(0, 0, s * 0.20, 0, U.TAU); ctx.fill();
        break;
      case 'bloc':
        // three figures shoulder to shoulder
        for (var bi = -1; bi <= 1; bi++) {
          ctx.fillStyle = bi === 0 ? '#e0202a' : '#1b1b22';
          ART.roundRect(ctx, bi * s * 0.30 - s * 0.13, -s * 0.06, s * 0.26, s * 0.44, s * 0.06);
          ctx.fill();
          ctx.fillStyle = bi === 0 ? '#e0202a' : '#2a2a33';
          ctx.beginPath(); ctx.arc(bi * s * 0.30, -s * 0.22, s * 0.13, 0, U.TAU); ctx.fill();
        }
        break;
      case 'soundsystem':
        ctx.fillStyle = '#2c313c';
        ART.roundRect(ctx, -s * 0.34, -s * 0.44, s * 0.68, s * 0.88, s * 0.07);
        ctx.fill();
        ctx.strokeStyle = '#8fd0e8'; ctx.lineWidth = s * 0.06;
        ctx.beginPath(); ctx.arc(0, -s * 0.18, s * 0.16, 0, U.TAU); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, s * 0.20, s * 0.10, 0, U.TAU); ctx.stroke();
        ctx.strokeStyle = 'rgba(150,215,240,0.6)';
        ctx.lineWidth = s * 0.05;
        ctx.beginPath(); ctx.arc(0, 0, s * 0.56, -0.6, 0.6); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, s * 0.56, Math.PI - 0.6, Math.PI + 0.6); ctx.stroke();
        break;
      case 'flyer':
        for (var yi = 0; yi < 3; yi++) {
          ctx.save();
          ctx.translate((yi - 1) * s * 0.20, (yi - 1) * s * 0.12);
          ctx.rotate((yi - 1) * 0.4);
          ctx.fillStyle = yi === 1 ? '#f2ede4' : 'rgba(242,237,228,0.7)';
          ctx.fillRect(-s * 0.16, -s * 0.22, s * 0.32, s * 0.44);
          ctx.fillStyle = '#e0202a';
          ctx.fillRect(-s * 0.11, -s * 0.16, s * 0.22, s * 0.10);
          ctx.restore();
        }
        break;
      /* ---- passives ---- */
      case 'toecaps': {
        // a boot with a reinforced cap
        ctx.fillStyle = '#3a3630';
        ctx.beginPath();
        ctx.moveTo(-s * 0.4, -s * 0.4);
        ctx.lineTo(-s * 0.1, -s * 0.4);
        ctx.lineTo(-s * 0.1, s * 0.1);
        ctx.lineTo(s * 0.45, s * 0.1);
        ctx.lineTo(s * 0.45, s * 0.4);
        ctx.lineTo(-s * 0.4, s * 0.4);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#c8ccd4';       // the steel cap
        ctx.beginPath();
        ctx.moveTo(s * 0.12, s * 0.1);
        ctx.lineTo(s * 0.45, s * 0.1);
        ctx.lineTo(s * 0.45, s * 0.4);
        ctx.lineTo(s * 0.12, s * 0.4);
        ctx.closePath(); ctx.fill();
        break;
      }
      case 'shoes': {
        // a running shoe with speed lines
        ctx.fillStyle = '#d8443c';
        ctx.beginPath();
        ctx.moveTo(-s * 0.15, -s * 0.3);
        ctx.lineTo(s * 0.1, -s * 0.3);
        ctx.lineTo(s * 0.5, s * 0.15);
        ctx.lineTo(s * 0.5, s * 0.4);
        ctx.lineTo(-s * 0.15, s * 0.4);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#e8e2d6';
        ctx.fillRect(-s * 0.15, s * 0.28, s * 0.65, s * 0.12);
        ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = s * 0.08;
        ctx.lineCap = 'round';
        for (var shi = 0; shi < 3; shi++) {
          var shy = -s * 0.2 + shi * s * 0.24;
          ctx.beginPath();
          ctx.moveTo(-s * 0.55, shy); ctx.lineTo(-s * 0.28, shy);
          ctx.stroke();
        }
        break;
      }
      case 'mask': {
        // balaclava
        ctx.fillStyle = '#1c1c20';
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.42, s * 0.5, 0, 0, U.TAU);
        ctx.fill();
        ctx.fillStyle = '#e8e2d6';
        ctx.beginPath();
        ctx.ellipse(-s * 0.15, -s * 0.06, s * 0.11, s * 0.07, 0, 0, U.TAU);
        ctx.ellipse(s * 0.15, -s * 0.06, s * 0.11, s * 0.07, 0, 0, U.TAU);
        ctx.fill();
        break;
      }
      case 'affinity': {
        // three figures shoulder to shoulder
        ctx.fillStyle = '#e0202a';
        for (var afi = -1; afi <= 1; afi++) {
          var ax = afi * s * 0.32;
          ctx.beginPath(); ctx.arc(ax, -s * 0.2, s * 0.14, 0, U.TAU); ctx.fill();
          ctx.fillRect(ax - s * 0.13, -s * 0.03, s * 0.26, s * 0.42);
        }
        break;
      }
      case 'adrenaline': {
        // a lightning bolt
        ctx.fillStyle = '#ffd447';
        ctx.beginPath();
        ctx.moveTo(s * 0.12, -s * 0.5);
        ctx.lineTo(-s * 0.3, s * 0.06);
        ctx.lineTo(-s * 0.02, s * 0.06);
        ctx.lineTo(-s * 0.14, s * 0.5);
        ctx.lineTo(s * 0.3, -s * 0.08);
        ctx.lineTo(s * 0.02, -s * 0.08);
        ctx.closePath(); ctx.fill();
        break;
      }
      case 'spraypaint': {
        // a spray can with a cone of paint
        ctx.fillStyle = '#4a4f5c';
        ART.roundRect(ctx, -s * 0.42, -s * 0.28, s * 0.34, s * 0.7, s * 0.08); ctx.fill();
        ctx.fillStyle = '#2c303a';
        ctx.fillRect(-s * 0.32, -s * 0.46, s * 0.14, s * 0.2);
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = '#e0202a';
        ctx.beginPath();
        ctx.moveTo(-s * 0.05, -s * 0.05);
        ctx.lineTo(s * 0.5, -s * 0.35);
        ctx.lineTo(s * 0.5, s * 0.3);
        ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 1;
        break;
      }

      /* ---- evolutions ---- */
      case 'sweep': {
        // a bat inside a full sweeping arc
        ctx.strokeStyle = '#ffb347'; ctx.lineWidth = s * 0.13; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(0, 0, s * 0.44, -2.6, 1.4); ctx.stroke();
        ctx.strokeStyle = '#c9a06a'; ctx.lineWidth = s * 0.17;
        ctx.beginPath();
        ctx.moveTo(-s * 0.1, s * 0.28); ctx.lineTo(s * 0.28, -s * 0.24);
        ctx.stroke();
        break;
      }
      case 'firewall': {
        // a line of flames
        for (var fwi = -1; fwi <= 1; fwi++) {
          var fx = fwi * s * 0.32;
          ctx.fillStyle = fwi === 0 ? '#ffd447' : '#ff7a2a';
          ctx.beginPath();
          ctx.moveTo(fx, -s * 0.42);
          ctx.quadraticCurveTo(fx + s * 0.17, -s * 0.02, fx + s * 0.09, s * 0.3);
          ctx.lineTo(fx - s * 0.09, s * 0.3);
          ctx.quadraticCurveTo(fx - s * 0.17, -s * 0.02, fx, -s * 0.42);
          ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,180,80,0.5)';
        ctx.fillRect(-s * 0.5, s * 0.3, s, s * 0.1);
        break;
      }
      case 'blocformation': {
        // several banners in a ring
        ctx.strokeStyle = 'rgba(224,32,42,0.5)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(0, 0, s * 0.42, 0, U.TAU); ctx.stroke();
        for (var bfi = 0; bfi < 4; bfi++) {
          var ba = bfi * U.TAU / 4 - Math.PI / 4;
          var bx = Math.cos(ba) * s * 0.42, by2 = Math.sin(ba) * s * 0.42;
          ctx.fillStyle = bfi % 2 ? '#e0202a' : '#141416';
          ctx.fillRect(bx - s * 0.11, by2 - s * 0.13, s * 0.22, s * 0.26);
        }
        break;
      }
      case 'soundcannon': {
        // a megaphone with heavy blast rings
        ctx.fillStyle = '#e0202a';
        ctx.beginPath();
        ctx.moveTo(-s * 0.45, -s * 0.16);
        ctx.lineTo(-s * 0.1, -s * 0.16);
        ctx.lineTo(s * 0.12, -s * 0.42);
        ctx.lineTo(s * 0.12, s * 0.42);
        ctx.lineTo(-s * 0.1, s * 0.16);
        ctx.lineTo(-s * 0.45, s * 0.16);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#ffb347';
        for (var sci = 0; sci < 3; sci++) {
          ctx.lineWidth = s * (0.1 - sci * 0.02);
          ctx.beginPath();
          ctx.arc(s * 0.12, 0, s * (0.24 + sci * 0.15), -0.85, 0.85);
          ctx.stroke();
        }
        break;
      }
      case 'massmob': {
        // a crowd, more of it than fits
        ctx.fillStyle = '#e0202a';
        for (var mmi = 0; mmi < 5; mmi++) {
          var mx = (-2 + mmi) * s * 0.22;
          var my = (mmi % 2) * s * 0.1;
          ctx.beginPath(); ctx.arc(mx, -s * 0.18 + my, s * 0.105, 0, U.TAU); ctx.fill();
          ctx.fillRect(mx - s * 0.095, -s * 0.05 + my, s * 0.19, s * 0.36);
        }
        ctx.fillStyle = '#141416';
        ctx.fillRect(-s * 0.5, s * 0.34, s, s * 0.1);
        break;
      }

      case 'star':
      default:
        ctx.fillStyle = '#e8d24a';
        ctx.beginPath();
        for (var i = 0; i < 10; i++) {
          var r = i % 2 === 0 ? s * 0.5 : s * 0.22;
          var a = -Math.PI / 2 + i * Math.PI / 5;
          ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath(); ctx.fill();
    }
  };

  /* --------------------------------------------------------- game over */

  Renderer.prototype.drawGameOver = function () {
    var g = this.game, ctx = this.ctx;
    var W = g.view.w, H = g.view.h;
    var victory = g.ended === 'victory';

    ctx.fillStyle = victory ? 'rgba(10,9,6,0.9)' : 'rgba(8,8,11,0.88)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    /* Victory gets a full run report. A run that can be completed deserves a
     * readout of how it was completed. */
    if (victory) {
      // celebratory rays behind the headline
      ctx.save();
      ctx.translate(W / 2, H * 0.22);
      for (var ri = 0; ri < 12; ri++) {
        var ra = ri * U.TAU / 12 + g.time * 0.25;
        ctx.globalAlpha = 0.05 + (ri % 2) * 0.03;
        ctx.fillStyle = '#e8d24a';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ra - 0.1) * W, Math.sin(ra - 0.1) * W);
        ctx.lineTo(Math.cos(ra + 0.1) * W, Math.sin(ra + 0.1) * W);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    var titleY = victory ? H * 0.17 : H * 0.17;

    /* Death gets its own treatment: a slow red vignette closing in, and the
     * district where it happened. It should read as a setback in a campaign,
     * not as a generic fail state. */
    if (!victory) {
      var vig = U.radialGrad(ctx, 'deathvig', Math.max(W, H) * 0.75, {
        inner: 0.35, list: [
          [0, 'rgba(0,0,0,0)'],
          [1, 'rgba(120,10,16,0.45)']
        ]
      });
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.fillStyle = vig;
      ctx.beginPath(); ctx.arc(0, 0, Math.max(W, H) * 0.75, 0, U.TAU); ctx.fill();
      ctx.restore();
      // three arrows, fallen: the sticker knocked askew
      ctx.save();
      ctx.translate(W / 2, titleY - 52);
      ctx.rotate(-0.22);
      ctx.globalAlpha = 0.35;
      ART.threeArrows(ctx, 26, '#e0202a');
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    ctx.font = '900 ' + (victory ? 30 : 30) + 'px Helvetica, Arial, sans-serif';
    ctx.fillStyle = victory ? '#e8d24a' : C.red;
    ctx.fillText(victory ? 'THEY DID NOT PASS' : 'YOU WENT DOWN', W / 2, titleY);

    ctx.font = '600 12px Helvetica, Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText(victory ? 'every district held \u00b7 the machinery is down'
                         : 'district ' + g.stage + ' \u00b7 ' + ((g.stageDef() || {}).name || ''),
                 W / 2, titleY + 24);

    /* The run statistics table. Two columns of label/value rows, built from a
     * list so adding a stat is one entry rather than more layout code. */
    var rows = [
      ['TIME SURVIVED', U.fmtTime(g.elapsed)],
      ['FASCISTS DOWN', String(g.kills)],
      ['LEVEL REACHED', String(g.level)],
      ['DISTRICTS CLEARED', g.stats.stagesCleared + ' / ' + (CONFIG.stages || []).length],
      ['PODIUMS BROKEN', g.stats.bossesDefeated + ' / ' + g.stats.bossesSpawned],
      ['WEAPONS', String(g.weapons.length)],
      ['EVOLUTIONS', String(g.evolutions.length)],
      ['PASSIVES', String(g.passives.length)],
      ['ALLIES RECRUITED', String(g.stats.converted + g.stats.recruited)],
      ['NIPSTERS UNMASKED', String(g.stats.nipstersRevealed)],
      ['CHESTS OPENED', String(g.stats.chests)],
      ['DAMAGE TAKEN', String(Math.round(g.stats.damageTaken))]
    ];

    var top = titleY + 48;
    var avail = H * 0.86 - top;
    var lh = U.clamp(avail / rows.length, 13, 21);
    var colX = W / 2;
    var pad = Math.min(150, W * 0.36);

    ctx.font = '700 10px Helvetica, Arial, sans-serif';
    for (var i = 0; i < rows.length; i++) {
      var y = top + i * lh + lh / 2;
      if (y > H * 0.88) break;
      // zebra banding so long tables stay readable
      if (i % 2 === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.035)';
        ctx.fillRect(colX - pad - 8, y - lh / 2, pad * 2 + 16, lh);
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '700 10px Helvetica, Arial, sans-serif';
      ctx.fillText(rows[i][0], colX - pad, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = victory ? '#ffe37a' : '#fff';
      ctx.font = '800 12px Helvetica, Arial, sans-serif';
      ctx.fillText(rows[i][1], colX + pad, y);
    }

    ctx.textAlign = 'center';
    ctx.font = '700 12px Helvetica, Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,' + (0.45 + Math.sin(g.time * 4) * 0.3).toFixed(3) + ')';
    ctx.fillText('press SPACE or tap to go again', W / 2, H * 0.925);

    ctx.font = '800 11px Helvetica, Arial, sans-serif';
    ctx.fillStyle = victory ? 'rgba(232,210,74,0.55)' : 'rgba(255,255,255,0.35)';
    ctx.fillText('NO PASARAN', W / 2, H * 0.965);
  };

  /* ------------------------------------------------------- touch joystick */

  Renderer.prototype.drawTouchStick = function () {
    var g = this.game, ctx = this.ctx;
    var s = Input.stick;
    if (!s.active || g.autoplayOn) return;
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(s.ox, s.oy, s.maxR, 0, U.TAU); ctx.stroke();
    ctx.fillStyle = C.red;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.arc(s.ox + s.dx * s.maxR, s.oy + s.dy * s.maxR, 17, 0, U.TAU);
    ctx.fill();
    ctx.restore();
  };

  /* ---------------------------------------------------------- title screen */

  Renderer.prototype.drawTitle = function () {
    var g = this.game, ctx = this.ctx;
    var W = g.view.w, H = g.view.h, t = g.time;

    // background: deep concrete with a red wash
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#141419');
    bg.addColorStop(1, '#0b0b0e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // diagonal hazard stripes, faint
    ctx.save();
    ctx.globalAlpha = 0.05;
    ctx.strokeStyle = C.red;
    ctx.lineWidth = 22;
    for (var i = -H; i < W + H; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, -10); ctx.lineTo(i + H, H + 10); ctx.stroke();
    }
    ctx.restore();

    /* Drifting embers. Deterministic from the index, so there is no particle
     * list to maintain on a screen that may sit idle for a long time. */
    ctx.save();
    for (var em = 0; em < 26; em++) {
      var es = 0.35 + (em % 5) * 0.16;
      var ex = ((em * 137.5) % W + Math.sin(t * es + em) * 22 + W) % W;
      var ey = H - ((t * (16 + em % 7 * 5) + em * 61) % (H + 60));
      var ea = U.clamp((ey / H) * 0.5, 0, 1) * 0.5;
      ctx.globalAlpha = ea;
      ctx.fillStyle = em % 4 === 0 ? '#e0202a' : '#c8843a';
      ctx.beginPath();
      ctx.arc(ex, ey, 1 + (em % 3) * 0.6, 0, U.TAU);
      ctx.fill();
    }
    ctx.restore();

    /* A crowd silhouette along the bottom: this is a demonstration, and a
     * single marching figure was reading as a lone jogger. */
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = '#07070d';
    // sits above the bottom edge so the heads and flags are not clipped
    var baseY = H * 0.935;
    for (var cfi = 0; cfi < 22; cfi++) {
      var cfx = (cfi * 47 + Math.sin(t * 0.35 + cfi * 1.7) * 7) % (W + 60) - 30;
      var hh = 26 + (cfi % 4) * 5;
      var sway = Math.sin(t * 2.1 + cfi) * 1.6;
      ctx.beginPath();
      ctx.arc(cfx + sway, baseY - hh, 6, 0, U.TAU);
      ctx.fill();
      ctx.fillRect(cfx - 6 + sway, baseY - hh + 4, 12, hh);
      // a few raised flags in the crowd
      if (cfi % 6 === 2) {
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = cfi % 12 === 2 ? '#e0202a' : '#111';
        ctx.translate(cfx + sway, baseY - hh - 4);
        ctx.rotate(-0.3 + Math.sin(t * 1.4 + cfi) * 0.08);
        ctx.fillRect(0, -26, 2, 26);
        ctx.fillRect(2, -26, 14, 9);
        ctx.restore();
      }
    }
    ctx.restore();

    // paste-up: the sticker
    var minSide = Math.min(W, H);
    var R = U.clamp(minSide * 0.155, 52, 118);
    var cx = W / 2, cy = H * 0.36;

    ctx.save();
    ctx.translate(cx, cy);
    /* The badge pulses on the beat, so the soundtrack is visibly running
     * before the player has pressed anything. */
    var ast = (global.Audio2 && Audio2.status) ? Audio2.status() : null;
    var beatHz = ast && ast.playing && ast.bpm ? ast.bpm / 60 : 0;
    var beat = beatHz ? Math.pow(0.5 + Math.sin(t * beatHz * Math.PI) * 0.5, 3) : 0;
    ctx.scale(1 + beat * 0.022, 1 + beat * 0.022);
    ART.flags(ctx, R, t);
    ctx.rotate(Math.sin(t * 0.7) * 0.012);
    ART.badge(ctx, R, t);
    ctx.restore();

    // title
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var titleSize = U.clamp(minSide * 0.093, 26, 54);
    ctx.save();
    ctx.translate(cx, cy + R * 1.72);
    ctx.rotate(-0.022);
    // red slab behind the wordmark
    ctx.font = '900 ' + titleSize + 'px Helvetica, Arial, sans-serif';
    var tw = ctx.measureText('ANTIFA SURVIVORS').width;
    ctx.fillStyle = C.red;
    ART.roundRect(ctx, -tw / 2 - 14, -titleSize * 0.62, tw + 28, titleSize * 1.24, 4);
    ctx.fill();
    ctx.fillStyle = '#0e0e12';
    ctx.fillText('ANTIFA SURVIVORS', 0, 1);
    ctx.restore();

    ctx.font = '700 ' + U.clamp(minSide * 0.026, 10, 14) + 'px Helvetica, Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText('HOLD THE STREET  \u00b7  ALERTA ALERTA ANTIFASCISTA', cx, cy + R * 1.72 + titleSize * 1.15);

    // prompt
    var pulse = 0.5 + Math.sin(t * 3.4) * 0.42;
    ctx.font = '800 ' + U.clamp(minSide * 0.036, 13, 19) + 'px Helvetica, Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,' + pulse.toFixed(3) + ')';
    ctx.fillText(g.autoplayOn ? 'AUTOPLAY ENGAGING\u2026' : 'PRESS SPACE  \u00b7  OR TAP TO START', cx, H * 0.78);

    ctx.font = '600 ' + U.clamp(minSide * 0.024, 9, 12) + 'px Helvetica, Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillText('WASD / ARROWS  \u00b7  DRAG ANYWHERE ON TOUCH  \u00b7  M MUTES', cx, H * 0.78 + 26);

    // small player figure marching along the bottom
    ctx.save();
    var px = (t * 46) % (W + 120) - 60;
    ctx.translate(px, H * 0.905);
    ctx.scale(1.25, 1.25);
    SPRITES.player(ctx, { radius: 14, face: 0, bob: t, moving: true }, t);
    ctx.restore();
  };

  global.Renderer = Renderer;
})(window);
