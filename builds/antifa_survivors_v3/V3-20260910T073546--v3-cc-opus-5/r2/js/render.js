/* render.js -- everything drawn with canvas primitives. No images, ever.
 *
 * Layout for the interactive bits (mute button, upgrade cards) is computed
 * here into Render.layout so game.js can hit-test taps against the same rects
 * that were drawn.
 */
(function (root) {
  'use strict';

  var U = root.U, CONFIG = root.CONFIG, T = CONFIG.theme;

  function font(px, weight) {
    return (weight || 700) + ' ' + px + 'px "Helvetica Neue", Helvetica, Arial, sans-serif';
  }

  /* set the biggest font up to `px` that keeps `text` inside `maxW` */
  function fitFont(ctx, text, maxW, px, weight) {
    var size = px;
    ctx.font = font(size, weight);
    var w = ctx.measureText(text).width;
    if (w > maxW) {
      size = Math.max(8, Math.floor(size * maxW / w));
      ctx.font = font(size, weight);
    }
    return size;
  }

  var Render = {
    layout: { w: 0, h: 0, mute: null, cards: [] },

    /* --------------------------------------------------------- layout */
    computeLayout: function (g, view) {
      var L = this.layout;
      L.w = view.w; L.h = view.h;
      var s = Math.min(view.w, view.h);
      var btn = U.clamp(s * 0.10, 34, 52);
      var pad = U.clamp(s * 0.025, 8, 18);
      L.mute = { x: view.w - btn - pad, y: pad + view.safeTop, w: btn, h: btn };

      L.cards.length = 0;
      if (g.pending && g.pending.length) {
        var n = g.pending.length;
        var cw = Math.min(view.w - pad * 2, 460);
        var ch = U.clamp(view.h * 0.135, 68, 108);
        var gap = U.clamp(view.h * 0.018, 8, 16);
        var totalH = n * ch + (n - 1) * gap;
        var y0 = view.h * 0.5 - totalH * 0.5 + view.h * 0.06;
        for (var i = 0; i < n; i++) {
          L.cards.push({ x: view.w * 0.5 - cw * 0.5, y: y0 + i * (ch + gap), w: cw, h: ch, index: i });
        }
      }
      return L;
    },

    /* ---------------------------------------------------------- world */
    drawWorld: function (ctx, g, view) {
      var scale = g.scale;
      var sx = 0, sy = 0;
      if (g.shake > 0.05) {
        sx = (Math.random() - 0.5) * g.shake;
        sy = (Math.random() - 0.5) * g.shake;
      }
      ctx.save();
      ctx.translate(view.w * 0.5 + sx, view.h * 0.5 + sy);
      ctx.scale(scale, scale);
      ctx.translate(-g.cam.x, -g.cam.y);

      var hw = view.w * 0.5 / scale, hh = view.h * 0.5 / scale;
      var x0 = g.cam.x - hw, x1 = g.cam.x + hw;
      var y0 = g.cam.y - hh, y1 = g.cam.y + hh;

      this.drawGround(ctx, x0, y0, x1, y1);

      var i;
      /* ground-layer effects (burning pools) go under everyone */
      for (i = 0; i < g.effects.length; i++) {
        if (g.effects[i].type === 'pool') this.drawEffect(ctx, g.effects[i], g.time);
      }
      for (i = 0; i < g.gems.length; i++) this.drawGem(ctx, g.gems[i], g.time);
      for (i = 0; i < g.enemies.length; i++) this.drawEnemy(ctx, g.enemies[i], g.time);
      this.drawPlayer(ctx, g);
      for (i = 0; i < g.effects.length; i++) {
        if (g.effects[i].type !== 'pool') this.drawEffect(ctx, g.effects[i], g.time);
      }
      for (i = 0; i < g.particles.length; i++) this.drawParticle(ctx, g.particles[i]);
      for (i = 0; i < g.floaters.length; i++) this.drawFloater(ctx, g.floaters[i]);

      ctx.restore();
    },

    drawGround: function (ctx, x0, y0, x1, y1) {
      ctx.fillStyle = T.bg;
      ctx.fillRect(x0 - 4, y0 - 4, (x1 - x0) + 8, (y1 - y0) + 8);

      /* paving grid */
      var cell = 96;
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      var gx = Math.floor(x0 / cell) * cell;
      for (var x = gx; x <= x1; x += cell) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
      var gy = Math.floor(y0 / cell) * cell;
      for (var y = gy; y <= y1; y += cell) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
      ctx.stroke();

      /* road stripes every 4 cells, to give the street some direction */
      var road = cell * 5;
      ctx.fillStyle = 'rgba(255,255,255,0.028)';
      var rx = Math.floor(x0 / road) * road;
      for (var r = rx; r <= x1; r += road) ctx.fillRect(r - 26, y0, 52, y1 - y0);
      ctx.fillStyle = 'rgba(240,220,90,0.10)';
      for (var r2 = rx; r2 <= x1; r2 += road) {
        var sy0 = Math.floor(y0 / 70) * 70;
        for (var yy = sy0; yy <= y1; yy += 70) ctx.fillRect(r2 - 2, yy, 4, 34);
      }
    },

    /* ------------------------------------------------------- the player */
    drawPlayer: function (ctx, g) {
      var p = g.player;
      var f = p.facing.x < 0 ? -1 : 1;
      var bob = p.moving ? Math.sin(p.walkPhase * 2) * 1.1 : 0;

      ctx.save();
      ctx.translate(p.x, p.y);

      /* shadow */
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath(); ctx.ellipse(0, 9, 10, 4, 0, 0, U.TAU); ctx.fill();

      if (p.iframes > 0 && Math.floor(p.iframes * 20) % 2 === 0) ctx.globalAlpha = 0.55;

      ctx.scale(f, 1);
      ctx.translate(0, bob);

      /* legs */
      var swing = p.moving ? Math.sin(p.walkPhase * 2) * 3.2 : 0;
      ctx.fillStyle = '#1a1a1f';
      ctx.fillRect(-5.5, 2, 4.5, 8 + swing * 0.2);
      ctx.fillRect(1, 2, 4.5, 8 - swing * 0.2);
      ctx.fillStyle = '#0a0a0c';
      ctx.fillRect(-6.2 + swing * 0.4, 9.2, 5.6, 3.2);
      ctx.fillRect(0.6 - swing * 0.4, 9.2, 5.6, 3.2);

      /* torso / hoodie */
      ctx.fillStyle = '#141418';
      U.roundRect(ctx, -7.5, -8, 15, 12, 4); ctx.fill();

      /* red armband */
      ctx.fillStyle = T.red;
      ctx.fillRect(-7.6, -5.5, 3.2, 3);

      /* arm forward */
      ctx.fillStyle = '#18181d';
      U.roundRect(ctx, 4, -6, 8, 4.2, 2); ctx.fill();

      /* hood */
      ctx.fillStyle = '#101014';
      ctx.beginPath();
      ctx.moveTo(-8, -7);
      ctx.quadraticCurveTo(-9.5, -18, 0, -18.5);
      ctx.quadraticCurveTo(9, -18, 7.5, -7);
      ctx.closePath(); ctx.fill();

      /* face hole */
      ctx.fillStyle = '#2a2a31';
      U.roundRect(ctx, -2.5, -15.5, 8.5, 7, 2.4); ctx.fill();

      /* scarf over the lower face */
      ctx.fillStyle = T.red;
      ctx.beginPath();
      ctx.moveTo(-3, -11.2);
      ctx.lineTo(6, -11.2);
      ctx.lineTo(6, -8.4);
      ctx.lineTo(-3.4, -8);
      ctx.closePath(); ctx.fill();
      /* scarf tail */
      ctx.beginPath();
      ctx.moveTo(-3, -10.5);
      ctx.lineTo(-8.5, -6 + Math.sin(g.time * 6) * 1.2);
      ctx.lineTo(-7.2, -3.5 + Math.sin(g.time * 6) * 1.2);
      ctx.lineTo(-3.2, -8.5);
      ctx.closePath(); ctx.fill();

      /* eyes */
      ctx.fillStyle = '#f4f4f2';
      ctx.fillRect(-1.2, -13.6, 6.2, 1.7);
      ctx.fillStyle = '#101014';
      ctx.fillRect(1.6, -13.6, 1.1, 1.7);

      /* cap brim */
      ctx.fillStyle = '#0a0a0c';
      ctx.fillRect(-2.5, -16.2, 10, 1.8);

      ctx.restore();

      if (p.hurtFlash > 0) {
        ctx.save();
        ctx.globalAlpha = U.clamp(p.hurtFlash, 0, 1) * 0.55;
        ctx.fillStyle = T.red;
        ctx.beginPath(); ctx.arc(p.x, p.y - 6, 16, 0, U.TAU); ctx.fill();
        ctx.restore();
      }
    },

    /* -------------------------------------------------------- enemies */
    /* One draw function per enemy row's `sprite` field. drawEnemy does the
       shared bits (shadow, facing flip, walk wobble, hit flash) and dispatches
       the body, so a new enemy is a data row plus one entry here. */
    ENEMY_SPRITES: {

      /* Skinhead goon: bomber jacket in party blue, shaved head */
      goon: function (ctx, e, pal) {
        /* boots */
        ctx.fillStyle = pal.boots || '#151517';
        ctx.fillRect(-6, 3, 5, 7);
        ctx.fillRect(1, 3, 5, 7);
        ctx.fillStyle = '#e0d8c0';
        ctx.fillRect(-6, 4.2, 5, 0.9);
        ctx.fillRect(1, 4.2, 5, 0.9);

        /* bomber jacket, party blue */
        ctx.fillStyle = pal.jacket || T.enemyBlue;
        U.roundRect(ctx, -7, -7, 14, 11, 3.5); ctx.fill();
        ctx.fillStyle = pal.trim || '#e8e8ec';
        ctx.fillRect(-7, 2.4, 14, 1.8);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(-0.6, -7, 1.2, 9.4);

        /* arms */
        ctx.fillStyle = pal.jacket || T.enemyBlue;
        U.roundRect(ctx, 5.5, -5.5, 5, 3.6, 1.8); ctx.fill();

        /* shaved head */
        ctx.fillStyle = pal.skin || '#d9a889';
        ctx.beginPath(); ctx.arc(0.6, -11, 5.4, 0, U.TAU); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.beginPath(); ctx.arc(0.6, -12.6, 5.2, Math.PI, U.TAU); ctx.fill();
        /* brow + eye */
        ctx.fillStyle = '#2a1a12';
        ctx.fillRect(1.4, -12.4, 4.2, 1.3);
        ctx.fillStyle = '#111';
        ctx.fillRect(2.6, -10.7, 1.5, 1.5);
      },

      /* Torchbearer: heavy coat, hood, torch held high. Bigger and slower than
         the goon, and the flame flickers on its own phase. */
      torch: function (ctx, e, pal, time) {
        var flick = 0.75 + Math.sin(time * 17 + e.phase * 3) * 0.25;

        /* boots */
        ctx.fillStyle = pal.boots || '#151517';
        ctx.fillRect(-7, 4, 6, 8);
        ctx.fillRect(1.5, 4, 6, 8);

        /* long coat */
        ctx.fillStyle = pal.jacket || '#39404e';
        U.roundRect(ctx, -8.5, -8, 17, 13.5, 3); ctx.fill();
        ctx.fillStyle = pal.trim || '#242a34';
        ctx.fillRect(-8.5, 2.6, 17, 2.6);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(-0.8, -8, 1.6, 11);

        /* hood + face in shadow */
        ctx.fillStyle = pal.skin || '#d9a889';
        ctx.beginPath(); ctx.arc(0.5, -12.5, 5.6, 0, U.TAU); ctx.fill();
        ctx.fillStyle = pal.jacket || '#39404e';
        ctx.beginPath(); ctx.arc(0.5, -13.6, 6.2, Math.PI * 0.98, U.TAU * 1.02); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(-2.4, -13.4, 6.4, 2.2);

        /* raised arm and the torch */
        ctx.strokeStyle = pal.jacket || '#39404e';
        ctx.lineWidth = 3.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(5, -4); ctx.lineTo(10, -13); ctx.stroke();
        ctx.strokeStyle = '#6b4a2a';
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(9, -10); ctx.lineTo(12, -20); ctx.stroke();

        /* flame: glow, body, core */
        ctx.globalCompositeOperation = 'lighter';
        var gr = ctx.createRadialGradient(12.5, -23, 1, 12.5, -23, 13 * flick);
        gr.addColorStop(0, 'rgba(255,190,90,0.55)');
        gr.addColorStop(1, 'rgba(255,120,20,0)');
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.arc(12.5, -23, 13 * flick, 0, U.TAU); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = pal.flame || '#ffae3b';
        ctx.beginPath();
        ctx.moveTo(12.5, -30 * flick - 2);
        ctx.quadraticCurveTo(16.5, -23, 12.5, -19);
        ctx.quadraticCurveTo(8.5, -23, 12.5, -30 * flick - 2);
        ctx.fill();
        ctx.fillStyle = '#fff2c0';
        ctx.beginPath(); ctx.ellipse(12.5, -22.5, 1.6, 3.2 * flick, 0, 0, U.TAU); ctx.fill();
      },

      /* Troll: small, hunched, hood up, face lit by a phone screen */
      troll: function (ctx, e, pal, time) {
        var glow = 0.6 + Math.sin(time * 12 + e.phase) * 0.2;

        ctx.fillStyle = pal.boots || '#141418';
        ctx.fillRect(-3.6, 2.5, 3, 4.5);
        ctx.fillRect(0.8, 2.5, 3, 4.5);

        /* hoodie */
        ctx.fillStyle = pal.jacket || '#4b3f72';
        U.roundRect(ctx, -4.6, -4, 9.2, 7.5, 2.6); ctx.fill();

        /* oversized head, hood up */
        ctx.fillStyle = pal.skin || '#c9a184';
        ctx.beginPath(); ctx.arc(0.4, -8, 4.4, 0, U.TAU); ctx.fill();
        ctx.fillStyle = pal.jacket || '#4b3f72';
        ctx.beginPath(); ctx.arc(0.4, -9.2, 4.9, Math.PI * 0.95, U.TAU * 1.05); ctx.fill();

        /* screen glow on the face */
        ctx.fillStyle = 'rgba(143,209,79,' + (0.5 * glow).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(2.2, -7, 3.2, 0, U.TAU); ctx.fill();
        ctx.fillStyle = pal.trim || '#8fd14f';
        ctx.fillRect(4.2, -8.4, 1.8, 3);
        ctx.fillStyle = '#141418';
        ctx.fillRect(1.4, -7.6, 1.2, 1.2);
      }
    },

    drawEnemy: function (ctx, e, time) {
      var pal = e.def.palette || {};
      var f = (e.vx < 0) ? -1 : 1;
      var wob = Math.sin(time * 9 + e.phase) * 1.2;
      var sh = e.radius * 0.8;

      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath(); ctx.ellipse(0, sh * 0.95, sh, sh * 0.4, 0, 0, U.TAU); ctx.fill();
      ctx.scale(f, 1);
      ctx.translate(0, wob * 0.3);

      var spr = this.ENEMY_SPRITES[e.def.sprite] || this.ENEMY_SPRITES.goon;
      spr(ctx, e, pal, time);

      ctx.restore();

      if (e.flash > 0) {
        ctx.save();
        ctx.globalAlpha = U.clamp(e.flash / 0.09, 0, 1) * 0.85;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(e.x, e.y - 4, e.radius + 2, 0, U.TAU); ctx.fill();
        ctx.restore();
      }
    },

    /* --------------------------------------------------------- effects */
    /* Same pattern as enemies: one entry per effect `type`, matching the
       simulation table in weapons.js. */
    EFFECT_DRAW: {

      /* melee arc -- the bat sweeping through its cone */
      arc: function (ctx, f) {
        var t = 1 - f.life / f.max;             // 0 -> 1 across the swing
        var a = U.clamp(1 - t, 0, 1);
        var half = f.arc * 0.5;
        var sweep = f.ang - half + f.arc * U.clamp(t * 1.5, 0, 1);

        ctx.save();
        ctx.translate(f.x, f.y);

        /* the wedge */
        var grd = ctx.createRadialGradient(0, 0, f.r * 0.15, 0, 0, f.r);
        grd.addColorStop(0, 'rgba(255,255,255,0)');
        grd.addColorStop(0.65, 'rgba(255,255,255,' + (0.10 * a).toFixed(3) + ')');
        grd.addColorStop(1, 'rgba(208,32,42,' + (0.30 * a).toFixed(3) + ')');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, f.r, f.ang - half, f.ang + half);
        ctx.closePath();
        ctx.fill();

        /* leading edge */
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.75 * a).toFixed(3) + ')';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, f.r * 0.92, sweep - 0.35, sweep + 0.12);
        ctx.stroke();

        /* the bat itself, swinging through the arc */
        ctx.save();
        ctx.rotate(sweep);
        ctx.globalAlpha = a;
        var L = f.r * 0.82;
        ctx.strokeStyle = '#7a5a34';
        ctx.lineCap = 'round';
        ctx.lineWidth = 3.2;
        ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(L * 0.55, 0); ctx.stroke();
        ctx.strokeStyle = f.colour || '#d8cfc0';
        ctx.lineWidth = 5.2;
        ctx.beginPath(); ctx.moveTo(L * 0.5, 0); ctx.lineTo(L, 0); ctx.stroke();
        ctx.restore();

        ctx.restore();
      },

      /* thrown brick, tumbling */
      shot: function (ctx, f) {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath(); ctx.ellipse(0, f.r + 3, f.r * 0.9, f.r * 0.35, 0, 0, U.TAU); ctx.fill();
        ctx.rotate(f.ang);
        var w = f.r * 2.0, h = f.r * 1.25;
        ctx.fillStyle = f.colour || '#a8493c';
        U.roundRect(ctx, -w / 2, -h / 2, w, h, 1.5); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(-w / 2, -0.6, w, 1.2);
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1;
        U.roundRect(ctx, -w / 2, -h / 2, w, h, 1.5); ctx.stroke();
        ctx.restore();
      },

      /* molotov in flight: bottle lifted by its arc height, rag alight */
      lob: function (ctx, f, time) {
        var z = f.z || 0;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath(); ctx.ellipse(f.x, f.y + 3, 5, 2.2, 0, 0, U.TAU); ctx.fill();
        ctx.translate(f.x, f.y - z);
        ctx.rotate(Math.sin(time * 14) * 0.5);
        /* bottle */
        ctx.fillStyle = '#3f6b47';
        U.roundRect(ctx, -3, -5, 6, 10, 2); ctx.fill();
        ctx.fillRect(-1.4, -8, 2.8, 3.5);
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.fillRect(-2, -4, 1.2, 7);
        /* burning rag */
        ctx.globalCompositeOperation = 'lighter';
        var gr = ctx.createRadialGradient(0, -9, 0.5, 0, -9, 8);
        gr.addColorStop(0, 'rgba(255,200,110,0.8)');
        gr.addColorStop(1, 'rgba(255,110,20,0)');
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.arc(0, -9, 8, 0, U.TAU); ctx.fill();
        ctx.restore();
      },

      /* burning pool: flickering petrol fire on the paving */
      pool: function (ctx, f, time) {
        var a = U.clamp(f.life / 0.6, 0, 1);          // fades as it burns out
        var grow = U.clamp((f.max - f.life) / 0.25, 0, 1);
        var r = f.r * (0.55 + grow * 0.45);
        ctx.save();
        ctx.translate(f.x, f.y);

        var gr = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
        gr.addColorStop(0, 'rgba(255,214,120,' + (0.45 * a).toFixed(3) + ')');
        gr.addColorStop(0.55, 'rgba(255,124,26,' + (0.34 * a).toFixed(3) + ')');
        gr.addColorStop(1, 'rgba(150,32,10,0)');
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.fill();

        /* licking tongues around the rim */
        ctx.globalCompositeOperation = 'lighter';
        for (var i = 0; i < 7; i++) {
          var ang = f.seed + i * (U.TAU / 7) + time * 0.6;
          var rr = r * (0.45 + 0.4 * Math.abs(Math.sin(time * 4 + i * 1.7 + f.seed)));
          var fx = Math.cos(ang) * rr, fy = Math.sin(ang) * rr * 0.6;
          var h = 6 + 7 * Math.abs(Math.sin(time * 9 + i * 2.1 + f.seed));
          ctx.fillStyle = 'rgba(255,' + (150 + (i % 3) * 30) + ',60,' + (0.30 * a).toFixed(3) + ')';
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          ctx.quadraticCurveTo(fx + 3, fy - h * 0.6, fx, fy - h);
          ctx.quadraticCurveTo(fx - 3, fy - h * 0.6, fx, fy);
          ctx.fill();
        }
        ctx.restore();
      },

      /* chain: a whirling length of links, motion-blurred by its own arc */
      chain: function (ctx, f) {
        var r = f.r;
        ctx.save();
        ctx.translate(f.x, f.y);

        /* the circle it is scribing, so fast rotation still reads */
        ctx.strokeStyle = 'rgba(220,226,236,0.16)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, r * 1.05, 0, U.TAU); ctx.stroke();

        ctx.rotate(f.ang);
        ctx.strokeStyle = f.colour || '#b9bec8';
        ctx.lineCap = 'round';
        /* four interlocking links laid end to end, alternating on their side */
        var n = 4, span = r * 2.1, step = span / n;
        for (var i = 0; i < n; i++) {
          var x = -span * 0.5 + step * (i + 0.5);
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(x, 0, step * 0.62, i % 2 ? step * 0.5 : step * 0.24, 0, 0, U.TAU);
          ctx.stroke();
        }
        /* a hot edge on the leading link */
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(span * 0.5 - step * 0.5, 0, step * 0.62, step * 0.5, 0, -0.9, 0.9);
        ctx.stroke();
        ctx.restore();
      }
    },

    drawEffect: function (ctx, f, time) {
      var d = this.EFFECT_DRAW[f.type];
      if (d) d(ctx, f, time || 0);
    },

    drawParticle: function (ctx, p) {
      var a = U.clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.colour;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      ctx.globalAlpha = 1;
    },

    drawFloater: function (ctx, f) {
      ctx.globalAlpha = U.clamp(f.life / 0.8, 0, 1);
      ctx.fillStyle = f.colour;
      ctx.font = font(11, 800);
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
      ctx.globalAlpha = 1;
    },

    drawGem: function (ctx, gm, time) {
      var s = 3.4 + Math.sin(time * 6 + gm.x * 0.05) * 0.4;
      ctx.save();
      ctx.translate(gm.x, gm.y);
      ctx.rotate(Math.PI * 0.25);
      ctx.fillStyle = T.xp;
      ctx.fillRect(-s, -s, s * 2, s * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillRect(-s * 0.4, -s * 0.9, s * 0.5, s * 0.8);
      ctx.restore();
    },

    /* ------------------------------------------------------------- HUD */
    drawHUD: function (ctx, g, view) {
      var pad = U.clamp(Math.min(view.w, view.h) * 0.025, 8, 18);
      var top = view.safeTop;
      var w = view.w;

      /* XP bar across the very top */
      var xh = 7;
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(0, top, w, xh);
      var need = CONFIG.xp.curve(g.level);
      var frac = U.clamp(g.xp / need, 0, 1);
      ctx.fillStyle = T.xp;
      ctx.fillRect(0, top, w * frac, xh);

      /* level pill */
      ctx.font = font(12, 800);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      var lvTxt = 'LV ' + g.level;
      var lw = ctx.measureText(lvTxt).width + 14;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      U.roundRect(ctx, pad, top + xh + 6, lw, 20, 4); ctx.fill();
      ctx.fillStyle = T.xp;
      ctx.fillText(lvTxt, pad + 7, top + xh + 16);

      /* HP bar */
      var hy = top + xh + 32;
      /* leave room for the centred timer/kills column */
      var hw2 = Math.min(w * 0.38, 190);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      U.roundRect(ctx, pad, hy, hw2, 16, 3); ctx.fill();
      var hf = U.clamp(g.player.hp / g.player.maxHp, 0, 1);
      ctx.fillStyle = hf > 0.3 ? T.hp : '#ff5a3c';
      U.roundRect(ctx, pad + 2, hy + 2, (hw2 - 4) * hf, 12, 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = font(11, 800);
      ctx.fillText(Math.ceil(g.player.hp) + ' / ' + Math.round(g.player.maxHp), pad + 7, hy + 8);

      /* timer, centred */
      ctx.textAlign = 'center';
      ctx.font = font(20, 800);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText(U.fmtTime(g.elapsed), w * 0.5, top + xh + 18);

      /* kills */
      ctx.textAlign = 'center';
      ctx.font = font(12, 800);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillText('KILLS  ' + g.kills, w * 0.5, top + xh + 38);

      /* weapon chips, bottom left */
      var by = view.h - view.safeBottom - pad - 22;
      for (var i = 0; i < g.weapons.length; i++) {
        var inst = g.weapons[i];
        var cx = pad + i * 30;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        U.roundRect(ctx, cx, by, 26, 22, 4); ctx.fill();
        this.drawIcon(ctx, inst.id, cx + 13, by + 9, 8);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = font(9, 800);
        ctx.textAlign = 'right';
        ctx.fillText(String(inst.level), cx + 23, by + 18);
      }

      this.drawMute(ctx, g);

      if (g.autoplay) {
        ctx.textAlign = 'right';
        ctx.font = font(10, 800);
        ctx.fillStyle = 'rgba(255,255,255,0.42)';
        ctx.fillText('AUTOPLAY', this.layout.mute.x - 8, this.layout.mute.y + 12);
      }

      ctx.textBaseline = 'alphabetic';
    },

    drawMute: function (ctx, g) {
      var m = this.layout.mute;
      if (!m) return;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      U.roundRect(ctx, m.x, m.y, m.w, m.h, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1.5; ctx.stroke();
      var cx = m.x + m.w * 0.5, cy = m.y + m.h * 0.5, s = m.w * 0.24;
      ctx.fillStyle = root.AudioSys.muted ? 'rgba(255,255,255,0.35)' : '#f2f2f0';
      ctx.beginPath();
      ctx.moveTo(cx - s, cy - s * 0.45);
      ctx.lineTo(cx - s * 0.35, cy - s * 0.45);
      ctx.lineTo(cx + s * 0.25, cy - s);
      ctx.lineTo(cx + s * 0.25, cy + s);
      ctx.lineTo(cx - s * 0.35, cy + s * 0.45);
      ctx.lineTo(cx - s, cy + s * 0.45);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1.8;
      if (root.AudioSys.muted) {
        ctx.strokeStyle = T.red;
        ctx.beginPath();
        ctx.moveTo(cx - s * 1.1, cy - s * 1.1); ctx.lineTo(cx + s * 1.15, cy + s * 1.15);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(cx + s * 0.5, cy, s * 0.75, -0.9, 0.9);
        ctx.stroke();
      }
      ctx.restore();
    },

    drawJoystick: function (ctx, g) {
      var j = root.Input.joy;
      if (!j.active || !j.touch || g.mode !== 'running' || g.pending) return;
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = '#f2f2f0';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(j.ox, j.oy, root.Input.maxRadius, 0, U.TAU); ctx.stroke();
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = T.red;
      ctx.beginPath();
      ctx.arc(j.ox + j.x * root.Input.maxRadius, j.oy + j.y * root.Input.maxRadius, 18, 0, U.TAU);
      ctx.fill();
      ctx.restore();
    },

    /* ------------------------------------------------------------ icons */
    drawIcon: function (ctx, id, cx, cy, r) {
      ctx.save();
      ctx.translate(cx, cy);
      switch (id) {
        case 'bat':
          ctx.strokeStyle = '#d8cfc0'; ctx.lineCap = 'round';
          ctx.lineWidth = r * 0.5;
          ctx.beginPath(); ctx.moveTo(-r * 0.6, r * 0.6); ctx.lineTo(r * 0.55, -r * 0.55); ctx.stroke();
          ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = r * 0.3;
          ctx.beginPath(); ctx.moveTo(-r * 0.7, r * 0.7); ctx.lineTo(-r * 0.15, r * 0.15); ctx.stroke();
          break;
        case 'brick':
          ctx.fillStyle = '#a8493c';
          U.roundRect(ctx, -r * 0.95, -r * 0.62, r * 1.9, r * 1.24, r * 0.16); ctx.fill();
          ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = Math.max(1, r * 0.13);
          ctx.beginPath();
          ctx.moveTo(-r * 0.95, 0); ctx.lineTo(r * 0.95, 0);
          ctx.moveTo(-r * 0.3, -r * 0.62); ctx.lineTo(-r * 0.3, 0);
          ctx.moveTo(r * 0.3, 0); ctx.lineTo(r * 0.3, r * 0.62);
          ctx.stroke();
          break;
        case 'molotov':
          ctx.fillStyle = '#3f6b47';
          U.roundRect(ctx, -r * 0.45, -r * 0.25, r * 0.9, r * 1.15, r * 0.25); ctx.fill();
          ctx.fillRect(-r * 0.2, -r * 0.62, r * 0.4, r * 0.42);
          ctx.fillStyle = '#ff8a2b';
          ctx.beginPath();
          ctx.moveTo(0, -r * 1.25);
          ctx.quadraticCurveTo(r * 0.42, -r * 0.72, 0, -r * 0.55);
          ctx.quadraticCurveTo(-r * 0.42, -r * 0.72, 0, -r * 1.25);
          ctx.fill();
          break;
        case 'chain':
          ctx.strokeStyle = '#b9bec8'; ctx.lineWidth = Math.max(1.2, r * 0.2);
          for (var ci = 0; ci < 3; ci++) {
            ctx.beginPath();
            ctx.ellipse(-r * 0.6 + ci * r * 0.6, r * 0.5 - ci * r * 0.5,
              r * 0.42, r * 0.26, -0.7, 0, U.TAU);
            ctx.stroke();
          }
          break;
        case 'heart':
          ctx.fillStyle = T.red;
          ctx.beginPath();
          ctx.moveTo(0, r * 0.8);
          ctx.bezierCurveTo(-r * 1.4, -r * 0.2, -r * 0.5, -r * 1.1, 0, -r * 0.35);
          ctx.bezierCurveTo(r * 0.5, -r * 1.1, r * 1.4, -r * 0.2, 0, r * 0.8);
          ctx.fill();
          break;
        case 'cross':
          ctx.fillStyle = '#f2f2f0';
          ctx.fillRect(-r * 0.25, -r * 0.8, r * 0.5, r * 1.6);
          ctx.fillRect(-r * 0.8, -r * 0.25, r * 1.6, r * 0.5);
          break;
        case 'boot':
          /* running shoe, side on, toe to the right */
          ctx.fillStyle = '#3a3a46';
          ctx.beginPath();
          ctx.moveTo(-r * 0.85, r * 0.30);
          ctx.lineTo(-r * 0.70, -r * 0.55);
          ctx.lineTo(-r * 0.15, -r * 0.55);
          ctx.quadraticCurveTo(r * 0.15, -r * 0.10, r * 0.90, r * 0.20);
          ctx.lineTo(r * 0.90, r * 0.42);
          ctx.lineTo(-r * 0.85, r * 0.42);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = T.red; ctx.lineWidth = r * 0.16; ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-r * 0.50, -r * 0.30); ctx.lineTo(r * 0.20, r * 0.05);
          ctx.stroke();
          ctx.fillStyle = '#e9e9e6';
          ctx.fillRect(-r * 0.90, r * 0.42, r * 1.82, r * 0.26);
          break;
        case 'fist':
          /* raised clenched fist */
          ctx.fillStyle = '#e8b48a';
          U.roundRect(ctx, -r * 0.62, -r * 0.62, r * 1.24, r * 0.98, r * 0.26); ctx.fill();
          U.roundRect(ctx, -r * 0.40, r * 0.24, r * 0.88, r * 0.58, r * 0.16); ctx.fill();
          ctx.fillStyle = '#d69a70';
          U.roundRect(ctx, r * 0.28, -r * 0.30, r * 0.34, r * 0.62, r * 0.16); ctx.fill();
          ctx.strokeStyle = 'rgba(60,30,15,0.45)'; ctx.lineWidth = Math.max(1, r * 0.09);
          for (var kf = 0; kf < 3; kf++) {
            var kx = -r * 0.38 + kf * r * 0.34;
            ctx.beginPath();
            ctx.moveTo(kx, -r * 0.30); ctx.lineTo(kx, r * 0.16);
            ctx.stroke();
          }
          break;
        case 'magnet':
          ctx.strokeStyle = T.xp; ctx.lineWidth = r * 0.45;
          ctx.beginPath(); ctx.arc(0, r * 0.1, r * 0.65, Math.PI, 0); ctx.stroke();
          break;
        default:
          ctx.fillStyle = '#f2f2f0';
          ctx.beginPath(); ctx.arc(0, 0, r * 0.6, 0, U.TAU); ctx.fill();
      }
      ctx.restore();
    },

    /* ------------------------------------------------- antifa iconography */

    /* the three arrows (Iron Front), pointing down-left inside a ring */
    drawThreeArrows: function (ctx, cx, cy, r, colour) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = colour;
      ctx.lineWidth = r * 0.14;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.stroke();

      ctx.rotate(Math.PI * 0.75);   // +x now points down-left
      ctx.lineCap = 'butt';
      var L = r * 0.72, step = r * 0.42, head = r * 0.30;
      for (var i = -1; i <= 1; i++) {
        var y = i * step;
        ctx.lineWidth = r * 0.17;
        ctx.beginPath();
        ctx.moveTo(-L, y); ctx.lineTo(L * 0.86, y);
        ctx.stroke();
        ctx.lineWidth = r * 0.17;
        ctx.beginPath();
        ctx.moveTo(L * 0.9 - head, y - head);
        ctx.lineTo(L * 0.9, y);
        ctx.lineTo(L * 0.9 - head, y + head);
        ctx.stroke();
      }
      ctx.restore();
    },

    /* the two flags, black and red, in a ring */
    drawFlagBadge: function (ctx, cx, cy, r) {
      ctx.save();
      ctx.translate(cx, cy);

      ctx.fillStyle = '#e9e9e6';
      ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.fill();
      ctx.strokeStyle = T.red;
      ctx.lineWidth = r * 0.13;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.93, 0, U.TAU); ctx.stroke();

      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.86, 0, U.TAU); ctx.clip();

      /* Two flags on separate poles, both flying right: the red one behind
         and high, the black one in front and lower, so neither hides the
         other. Each banner is a wavy quad hanging off its pole top. */
      function pole(x0, y0, x1, y1, w) {
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#23232c';
        ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = w * 0.30;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }

      function banner(px, py, w, h, fill) {
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.quadraticCurveTo(px + w * 0.5, py - h * 0.30, px + w, py - h * 0.06);
        ctx.lineTo(px + w, py + h * 0.74);
        ctx.quadraticCurveTo(px + w * 0.5, py + h * 0.46, px, py + h * 0.80);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = 'rgba(233,233,230,0.85)';
        ctx.lineWidth = r * 0.030;
        ctx.stroke();
      }

      /* back flag: red, high */
      pole(-r * 0.28, r * 0.95, -r * 0.02, -r * 0.66, r * 0.072);
      banner(-r * 0.02, -r * 0.62, r * 0.70, r * 0.46, T.red);

      /* front flag: black, lower and to the left */
      pole(-r * 0.68, r * 0.95, -r * 0.44, -r * 0.24, r * 0.085);
      banner(-r * 0.44, -r * 0.20, r * 0.74, r * 0.50, '#101014');

      ctx.restore();
      ctx.restore();
    },

    /* --------------------------------------------------------- title */
    drawTitle: function (ctx, g, view) {
      /* design space 420 x 720, letterboxed into the viewport */
      var s = Math.min(view.w / 420, view.h / 720);
      ctx.save();
      ctx.translate(view.w * 0.5, view.h * 0.5);
      ctx.scale(s, s);
      ctx.translate(-210, -360);

      /* the sticker */
      ctx.save();
      ctx.translate(210, 250);
      ctx.rotate(-0.045);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      U.roundRect(ctx, -178, -172, 356, 344, 10); ctx.fill();
      ctx.fillStyle = '#0d0d10';
      U.roundRect(ctx, -172, -166, 344, 332, 8); ctx.fill();
      ctx.strokeStyle = '#f2f2f0';
      ctx.lineWidth = 5;
      U.roundRect(ctx, -172, -166, 344, 332, 8); ctx.stroke();

      /* red bar behind the badge */
      ctx.fillStyle = T.red;
      ctx.fillRect(-172, -34, 344, 66);

      this.drawFlagBadge(ctx, 0, -58, 84);
      this.drawThreeArrows(ctx, -118, 92, 42, '#f2f2f0');
      this.drawThreeArrows(ctx, 118, 92, 42, T.red);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#f2f2f0';
      ctx.font = font(28, 900);
      ctx.fillText('ALERTA', 0, 106);
      ctx.font = font(15, 800);
      ctx.fillStyle = 'rgba(242,242,240,0.72)';
      ctx.fillText('ANTIFASCISTA', 0, 130);
      ctx.restore();

      /* title */
      ctx.textAlign = 'center';
      ctx.fillStyle = T.red;
      ctx.font = font(52, 900);
      ctx.fillText('ANTIFA', 210, 500);
      ctx.fillStyle = '#f2f2f0';
      ctx.font = font(40, 900);
      ctx.fillText('SURVIVORS', 210, 542);

      /* prompt */
      var blink = 0.55 + 0.45 * Math.sin(g.time * 4.5);
      ctx.globalAlpha = blink;
      ctx.fillStyle = '#f2f2f0';
      ctx.font = font(17, 800);
      var prompt = g.autoplay ? 'AUTOPLAY STARTING…'
        : (root.Input.lastDevice === 'touch' ? 'TAP TO START' : 'PRESS SPACE OR TAP TO START');
      fitFont(ctx, prompt, 400, 17, 800);
      ctx.fillText(prompt, 210, 600);
      ctx.globalAlpha = 1;

      ctx.fillStyle = 'rgba(242,242,240,0.45)';
      var hint = 'WASD / ARROWS  •  DRAG TO STEER  •  M MUTES';
      fitFont(ctx, hint, 400, 12, 700);
      ctx.fillText(hint, 210, 636);
      ctx.font = font(12, 700);
      ctx.fillText('THEY SHALL NOT PASS', 210, 660);

      ctx.restore();
      this.drawMute(ctx, g);
    },

    /* ------------------------------------------------------- level up */
    drawLevelUp: function (ctx, g, view) {
      ctx.fillStyle = 'rgba(6,6,8,0.82)';
      ctx.fillRect(0, 0, view.w, view.h);

      ctx.textAlign = 'center';
      var headY = this.layout.cards.length ? this.layout.cards[0].y - 54 : view.h * 0.3;
      ctx.fillStyle = T.red;
      ctx.font = font(30, 900);
      ctx.fillText('LEVEL UP', view.w * 0.5, headY);
      ctx.fillStyle = 'rgba(242,242,240,0.6)';
      ctx.font = font(12, 700);
      ctx.fillText('CHOOSE ONE  •  TAP OR PRESS 1-3', view.w * 0.5, headY + 20);

      for (var i = 0; i < this.layout.cards.length; i++) {
        var c = this.layout.cards[i];
        var card = g.pending[i];
        if (!card) continue;
        var hot = (g.cardHover === i);
        ctx.fillStyle = hot ? '#24242c' : '#16161b';
        U.roundRect(ctx, c.x, c.y, c.w, c.h, 8); ctx.fill();
        ctx.strokeStyle = card.kind === 'stat' ? 'rgba(242,242,240,0.28)' : T.red;
        ctx.lineWidth = 2.5;
        U.roundRect(ctx, c.x, c.y, c.w, c.h, 8); ctx.stroke();

        /* icon plate */
        var ps = c.h - 22;
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        U.roundRect(ctx, c.x + 11, c.y + 11, ps, ps, 6); ctx.fill();
        this.drawIcon(ctx, card.icon || card.id, c.x + 11 + ps * 0.5, c.y + 11 + ps * 0.5, ps * 0.34);

        ctx.textAlign = 'left';
        var tx = c.x + 22 + ps;
        ctx.fillStyle = '#f2f2f0';
        ctx.font = font(16, 800);
        ctx.fillText(card.name, tx, c.y + 28);
        ctx.fillStyle = T.red;
        ctx.font = font(11, 800);
        if (card.sub) ctx.fillText(card.sub.toUpperCase(), tx, c.y + 44);
        ctx.fillStyle = 'rgba(242,242,240,0.7)';
        ctx.font = font(12, 600);
        ctx.fillText(card.desc, tx, c.y + 62);

        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(242,242,240,0.3)';
        ctx.font = font(14, 900);
        ctx.fillText(String(i + 1), c.x + c.w - 12, c.y + 22);
        ctx.textAlign = 'center';
      }
    },

    /* ------------------------------------------------------ game over */
    drawGameOver: function (ctx, g, view) {
      ctx.fillStyle = 'rgba(6,6,8,0.78)';
      ctx.fillRect(0, 0, view.w, view.h);
      var s = Math.min(view.w / 420, view.h / 720);
      ctx.save();
      ctx.translate(view.w * 0.5, view.h * 0.5);
      ctx.scale(s, s);
      ctx.textAlign = 'center';

      ctx.fillStyle = T.red;
      var head = g.ended === 'victory' ? 'THEY DID NOT PASS' : 'YOU WENT DOWN';
      fitFont(ctx, head, 384, 46, 900);
      ctx.fillText(head, 0, -110);

      ctx.fillStyle = 'rgba(242,242,240,0.55)';
      ctx.font = font(13, 700);
      ctx.fillText(g.ended === 'victory' ? 'THE STREET HELD' : 'GET UP. AGAIN.', 0, -84);

      this.drawThreeArrows(ctx, 0, -20, 40, '#f2f2f0');

      var rows = [
        ['SURVIVED', U.fmtTime(g.elapsed)],
        ['KILLS', String(g.kills)],
        ['LEVEL', String(g.level)]
      ];
      ctx.font = font(15, 800);
      for (var i = 0; i < rows.length; i++) {
        var y = 55 + i * 26;
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(242,242,240,0.5)';
        ctx.fillText(rows[i][0], -12, y);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#f2f2f0';
        ctx.fillText(rows[i][1], 12, y);
      }

      ctx.textAlign = 'center';
      var blink = 0.5 + 0.5 * Math.sin(g.time * 5);
      ctx.globalAlpha = g.autoplay ? 0.6 : blink;
      ctx.fillStyle = '#f2f2f0';
      var again = g.autoplay ? 'RESTARTING…' : 'PRESS SPACE OR TAP TO GO AGAIN';
      fitFont(ctx, again, 384, 16, 800);
      ctx.fillText(again, 0, 165);
      ctx.globalAlpha = 1;
      ctx.restore();
    }
  };

  Render.font = font;
  root.Render = Render;
})(window);
