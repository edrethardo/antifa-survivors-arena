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

      this.drawGround(ctx, g, x0, y0, x1, y1);

      var i;
      /* ground-layer effects (fires, paint, the shout aura) go under everyone;
         an effect may override with its own `layer` field (smoke hangs above) */
      for (i = 0; i < g.effects.length; i++) {
        if (this.layerOf(g.effects[i]) === 'ground') this.drawEffect(ctx, g.effects[i], g.time);
      }
      for (i = 0; i < g.gems.length; i++) this.drawGem(ctx, g.gems[i], g.time);
      for (i = 0; i < g.chests.length; i++) this.drawChest(ctx, g.chests[i], g.time);
      /* the crowd sits behind the fighting -- they are the backdrop, and the
         one hiding in them is drawn here too, by the same function */
      for (i = 0; i < g.bystanders.length; i++) this.drawBystander(ctx, g.bystanders[i], g.time);
      for (i = 0; i < g.enemies.length; i++) this.drawEnemy(ctx, g.enemies[i], g.time);
      for (i = 0; i < g.allies.length; i++) this.drawAlly(ctx, g.allies[i], g.time);
      this.drawPlayer(ctx, g);
      for (i = 0; i < g.effects.length; i++) {
        if (this.layerOf(g.effects[i]) !== 'ground') this.drawEffect(ctx, g.effects[i], g.time);
      }
      for (i = 0; i < g.particles.length; i++) this.drawParticle(ctx, g.particles[i]);
      for (i = 0; i < g.floaters.length; i++) this.drawFloater(ctx, g.floaters[i]);

      ctx.restore();
    },

    /* The paving is the district's: every colour here comes off the stage row,
       so arriving somewhere new is visible before anything else happens. */
    drawGround: function (ctx, g, x0, y0, x1, y1) {
      var st = g.stage ? g.stage() : null;
      var gr = (st && st.ground) || {};
      ctx.fillStyle = gr.bg || T.bg;
      ctx.fillRect(x0 - 4, y0 - 4, (x1 - x0) + 8, (y1 - y0) + 8);

      /* paving grid */
      var cell = 96;
      ctx.strokeStyle = gr.grid || 'rgba(255,255,255,0.035)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      var gx = Math.floor(x0 / cell) * cell;
      for (var x = gx; x <= x1; x += cell) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
      var gy = Math.floor(y0 / cell) * cell;
      for (var y = gy; y <= y1; y += cell) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
      ctx.stroke();

      /* road stripes every 4 cells, to give the street some direction */
      var road = cell * 5;
      ctx.fillStyle = gr.slab || 'rgba(255,255,255,0.028)';
      var rx = Math.floor(x0 / road) * road;
      for (var r = rx; r <= x1; r += road) ctx.fillRect(r - 26, y0, 52, y1 - y0);
      ctx.fillStyle = gr.stripe || 'rgba(240,220,90,0.10)';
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

      /* the same status pips the crowd gets, so a leaflet debuff is visible */
      if (p.status) this.drawStatus(ctx, p, g.time);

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
      },

      /* Suit: the organiser. Sharp coat, clipboard, earpiece. Never swings at
         you -- the pulsing collar ring is him working the crowd up. */
      suit: function (ctx, e, pal, time) {
        var pulse = 0.5 + Math.sin(time * 5 + e.phase) * 0.5;

        ctx.fillStyle = pal.boots || '#101014';
        ctx.fillRect(-6.5, 5, 5.5, 8);
        ctx.fillRect(1, 5, 5.5, 8);

        /* long overcoat */
        ctx.fillStyle = pal.jacket || '#20242e';
        U.roundRect(ctx, -8, -8, 16, 14, 2.5); ctx.fill();
        /* shirt and tie in the open front */
        ctx.fillStyle = pal.shirt || '#e8e8ec';
        ctx.beginPath();
        ctx.moveTo(-2.6, -8); ctx.lineTo(2.6, -8); ctx.lineTo(0, 2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#8c1f28';
        ctx.beginPath();
        ctx.moveTo(-1, -6.5); ctx.lineTo(1, -6.5); ctx.lineTo(0.3, 0.5); ctx.lineTo(-0.3, 0.5);
        ctx.closePath(); ctx.fill();
        /* lapels */
        ctx.fillStyle = pal.trim || '#8f96a6';
        ctx.beginPath();
        ctx.moveTo(-3.2, -8); ctx.lineTo(-0.4, -8); ctx.lineTo(-2.6, -2); ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(3.2, -8); ctx.lineTo(0.4, -8); ctx.lineTo(2.6, -2); ctx.closePath(); ctx.fill();

        /* clipboard tucked under the arm */
        ctx.fillStyle = '#c8b58a';
        U.roundRect(ctx, 5.5, -4.5, 6, 8, 1); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(6.3, -3.6, 4.4, 6);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(6.8, -2.6, 3.2, 0.7);
        ctx.fillRect(6.8, -1.2, 3.2, 0.7);

        /* head, combed side parting, earpiece */
        ctx.fillStyle = pal.skin || '#d9a889';
        ctx.beginPath(); ctx.arc(0.4, -12.5, 5.4, 0, U.TAU); ctx.fill();
        ctx.fillStyle = '#2e2a26';
        ctx.beginPath(); ctx.arc(0.4, -14, 5.3, Math.PI * 1.02, U.TAU * 1.02); ctx.fill();
        ctx.fillRect(-4.9, -14.4, 4.4, 1.6);
        ctx.fillStyle = '#111';
        ctx.fillRect(2.4, -12.2, 1.4, 1.4);
        /* earpiece coil */
        ctx.strokeStyle = 'rgba(230,230,235,0.9)';
        ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.moveTo(-4.4, -12.2); ctx.quadraticCurveTo(-6, -8, -4.2, -5); ctx.stroke();
        ctx.fillStyle = '#e6e6eb';
        ctx.beginPath(); ctx.arc(-4.4, -12.4, 1.1, 0, U.TAU); ctx.fill();

        /* the rallying pulse: a ring of orders going out */
        ctx.strokeStyle = 'rgba(240,212,58,' + (0.30 + 0.22 * pulse).toFixed(3) + ')';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.ellipse(0, 4, 16 + pulse * 8, 6 + pulse * 3, 0, 0, U.TAU); ctx.stroke();
      },

      /* Propagandist: satchel of leaflets, one held up mid-pitch */
      prop: function (ctx, e, pal, time) {
        var wave = Math.sin(time * 8 + e.phase) * 0.35;
        var wind = e.windup > 0;

        ctx.fillStyle = pal.boots || '#151517';
        ctx.fillRect(-5.5, 3.5, 5, 7);
        ctx.fillRect(0.8, 3.5, 5, 7);

        /* anorak */
        ctx.fillStyle = pal.jacket || '#3a4a63';
        U.roundRect(ctx, -6.5, -7, 13, 11, 3); ctx.fill();
        ctx.fillStyle = pal.trim || '#c9ccd4';
        ctx.fillRect(-6.5, -2.6, 13, 1.4);

        /* satchel of paper across the hip */
        ctx.fillStyle = '#4a3a2c';
        U.roundRect(ctx, -9, -1, 6.5, 6, 1.5); ctx.fill();
        ctx.fillStyle = pal.paper || '#e9e6dc';
        ctx.fillRect(-8.2, -1.8, 4.8, 1.6);

        /* arm up, leaflet in hand -- flares when a throw is winding up */
        ctx.save();
        ctx.translate(5, -4);
        ctx.rotate(-0.5 + wave * (wind ? 0.2 : 1) - (wind ? 0.7 : 0));
        ctx.strokeStyle = pal.jacket || '#3a4a63';
        ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(7, -3); ctx.stroke();
        ctx.fillStyle = pal.paper || '#e9e6dc';
        ctx.save();
        ctx.translate(8.5, -4); ctx.rotate(0.4);
        ctx.fillRect(-3, -4, 6, 8);
        ctx.fillStyle = 'rgba(40,40,50,0.5)';
        ctx.fillRect(-2, -3, 4, 1.1);
        ctx.fillRect(-2, -1, 4, 0.7);
        ctx.restore();
        ctx.restore();

        /* head with cap */
        ctx.fillStyle = pal.skin || '#d9a889';
        ctx.beginPath(); ctx.arc(0.4, -11, 5, 0, U.TAU); ctx.fill();
        ctx.fillStyle = pal.jacket || '#3a4a63';
        ctx.beginPath(); ctx.arc(0.4, -12.4, 5.2, Math.PI, U.TAU); ctx.fill();
        ctx.fillRect(0.4, -13.2, 6.4, 1.6);
        ctx.fillStyle = '#111';
        ctx.fillRect(2.2, -11, 1.4, 1.4);
        /* open mouth, mid-pitch */
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.beginPath(); ctx.ellipse(2.6, -8.4, 1.1, 0.9 + Math.abs(wave), 0, 0, U.TAU); ctx.fill();
      },

      /* Kettle: riot line. Helmet and visor stay readable -- the shield is
         held out to one side rather than flat across the body, so it reads as
         a person holding a wall, not as a crate. */
      kettle: function (ctx, e, pal) {
        ctx.fillStyle = pal.boots || '#0e0e12';
        ctx.fillRect(-7, 6, 5.5, 8);
        ctx.fillRect(1.5, 6, 5.5, 8);

        /* body armour, narrower than the shield so the silhouette has shoulders */
        ctx.fillStyle = pal.jacket || '#1d2430';
        U.roundRect(ctx, -7, -6, 13, 13, 3); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        ctx.fillRect(-7, -2.6, 13, 1.5);
        /* shoulder pads */
        ctx.fillStyle = pal.shield || '#39404e';
        U.roundRect(ctx, -8.5, -7, 5, 4, 2); ctx.fill();
        U.roundRect(ctx, 3.5, -7, 5, 4, 2); ctx.fill();

        /* head: helmet dome, face, visor across the eyes */
        ctx.fillStyle = pal.skin || '#d9a889';
        ctx.beginPath(); ctx.arc(0, -11.5, 5.2, 0, U.TAU); ctx.fill();
        ctx.fillStyle = pal.jacket || '#1d2430';
        ctx.beginPath(); ctx.arc(0, -12.6, 6, Math.PI * 0.94, U.TAU * 1.06); ctx.fill();
        ctx.fillRect(-6, -13.2, 12, 1.6);
        ctx.fillStyle = 'rgba(150,180,205,0.7)';
        U.roundRect(ctx, -4.8, -12.6, 9.6, 4.2, 1.4); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.4)';
        ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.moveTo(-4, -11.8); ctx.lineTo(4, -12.3); ctx.stroke();
        /* chin strap */
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(-4.4, -8.4, 8.8, 1.2);

        /* the shield, held out on the leading side and angled toward you */
        ctx.save();
        ctx.translate(9.5, -2);
        ctx.rotate(0.12);
        ctx.fillStyle = 'rgba(0,0,0,0.30)';
        U.roundRect(ctx, -2.6, -11.4, 7, 24, 3); ctx.fill();
        ctx.fillStyle = pal.shield || '#39404e';
        U.roundRect(ctx, -3, -12, 7, 24, 3); ctx.fill();
        /* perspex highlight down the face of it */
        ctx.fillStyle = 'rgba(186,212,232,0.30)';
        U.roundRect(ctx, -2.2, -11.2, 3.2, 22.4, 2); ctx.fill();
        ctx.fillStyle = pal.trim || '#f0d43a';
        ctx.fillRect(-3, -2, 7, 2.8);
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.lineWidth = 1;
        U.roundRect(ctx, -3, -12, 7, 24, 3); ctx.stroke();
        ctx.restore();

        /* baton on the far arm */
        ctx.strokeStyle = '#15161a';
        ctx.lineCap = 'round'; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(-7.5, -1); ctx.lineTo(-11, 6); ctx.stroke();
      },

      /* Revealed: the coat comes off and what was underneath is a bomber
         jacket, boots and a shaved head. Deliberately the plainest sprite in
         the game -- the point is that it looked like anybody. */
      nipster: function (ctx, e, pal, time) {
        var sw = Math.sin(e.phase + time * 12) * 2.6;
        ctx.fillStyle = pal.boots || '#0d0d10';
        ctx.fillRect(-4.6 + sw * 0.4, 5, 3.8, 9);
        ctx.fillRect(0.8 - sw * 0.4, 5, 3.8, 9);
        /* bomber jacket, orange lining flashed at the hem */
        ctx.fillStyle = pal.jacket || '#23262c';
        U.roundRect(ctx, -6.2, -5.5, 12.4, 12, 3.5); ctx.fill();
        ctx.fillStyle = pal.trim || '#b8452f';
        ctx.fillRect(-6.2, 5.2, 12.4, 1.8);
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(-6.2, -2.4, 12.4, 1.2);
        /* arms out, already running */
        ctx.fillStyle = pal.jacket || '#23262c';
        U.roundRect(ctx, -8.6, -3.6, 3.2, 8, 1.6); ctx.fill();
        U.roundRect(ctx, 5.4, -4.6, 3.2, 8, 1.6); ctx.fill();
        /* shaved head */
        ctx.fillStyle = pal.skin || '#d9a889';
        ctx.beginPath(); ctx.arc(0, -10.2, 4.6, 0, U.TAU); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.beginPath(); ctx.arc(0, -11.4, 4.4, Math.PI, U.TAU); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(-3, -10.6, 2, 1.3);
        ctx.fillRect(1, -10.6, 2, 1.3);
      },

      /* ----------------------------------------------------- the podium */

      /* Amplification: a speaker stack on a tripod. It shows what it is doing
         -- the horn throws rings while the speech is still carrying, and goes
         dark the moment its owner is off the air. */
      amp: function (ctx, e, pal, time) {
        var h = e.host;
        var live = h && !h.dead && h.speaking && !h.silenced;

        /* tripod */
        ctx.strokeStyle = '#2a2f38';
        ctx.lineWidth = 2; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-6, 12); ctx.lineTo(0, 1); ctx.lineTo(6, 12);
        ctx.moveTo(0, 1); ctx.lineTo(0, 12);
        ctx.stroke();

        /* cabinet */
        ctx.fillStyle = pal.box || '#20242e';
        U.roundRect(ctx, -9, -14, 18, 16, 2.5); ctx.fill();
        ctx.fillStyle = pal.trim || '#2b56a8';
        ctx.fillRect(-9, -14, 18, 3);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath(); ctx.arc(-3.5, -6, 3.4, 0, U.TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(3.5, -6, 2.2, 0, U.TAU); ctx.fill();

        /* horn */
        ctx.fillStyle = pal.cone || '#8f96a6';
        ctx.beginPath();
        ctx.moveTo(3, -12); ctx.lineTo(14, -16); ctx.lineTo(14, -4); ctx.lineTo(3, -8);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = pal.horn || '#e8e8ec';
        ctx.fillRect(0, -11.5, 3.4, 4);

        /* on-air lamp, and the sound coming off the front */
        ctx.fillStyle = live ? (pal.led || '#f0d43a') : 'rgba(120,120,130,0.5)';
        ctx.beginPath(); ctx.arc(6.4, -11.4, 1.5, 0, U.TAU); ctx.fill();
        if (live) {
          ctx.strokeStyle = 'rgba(159,208,255,0.5)';
          ctx.lineWidth = 1.6;
          for (var i = 0; i < 3; i++) {
            var k = ((time * 1.5 + i * 0.33) % 1);
            ctx.globalAlpha = 0.6 * (1 - k);
            ctx.beginPath();
            ctx.arc(14, -10, 4 + k * 16, -0.75, 0.75);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
      },

      /* Der Redner: heavy, blue-suited, red tie, one arm up, mouth going --
         a generic platform demagogue behind a wooden lectern. */
      redner: function (ctx, e, pal, time) {
        var speaking = e.speaking && !e.silenced;
        var open = speaking ? (0.35 + Math.sin(time * 12) * 0.65) : 0;
        var arm = speaking ? Math.sin(time * 5.5) * 0.55 : -0.15;

        /* legs, mostly hidden by the lectern */
        ctx.fillStyle = '#141824';
        ctx.fillRect(-9, 2, 7, 14);
        ctx.fillRect(2, 2, 7, 14);
        ctx.fillStyle = pal.boots || '#101014';
        ctx.fillRect(-10.5, 14, 9, 4.5);
        ctx.fillRect(1.5, 14, 9, 4.5);

        /* the arm that is up, drawn behind the torso */
        ctx.save();
        ctx.translate(10, -15);
        ctx.rotate(-1.15 + arm);
        ctx.fillStyle = pal.jacket || '#2b56a8';
        U.roundRect(ctx, -2, -4, 19, 8, 4); ctx.fill();
        ctx.fillStyle = pal.skin || '#d9a889';
        ctx.beginPath(); ctx.arc(19, 0, 4.4, 0, U.TAU); ctx.fill();
        ctx.restore();

        /* torso: broad, double-breasted, party blue */
        ctx.fillStyle = pal.jacket || '#2b56a8';
        U.roundRect(ctx, -15, -19, 30, 25, 6); ctx.fill();
        ctx.fillStyle = pal.shirt || '#f2f2f0';
        ctx.beginPath();
        ctx.moveTo(-5, -19); ctx.lineTo(5, -19); ctx.lineTo(3, -1); ctx.lineTo(-3, -1);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = pal.tie || '#c0202a';
        ctx.beginPath();
        ctx.moveTo(-2.6, -18); ctx.lineTo(2.6, -18); ctx.lineTo(1.5, -2); ctx.lineTo(0, 1);
        ctx.lineTo(-1.5, -2);
        ctx.closePath(); ctx.fill();
        /* lapels */
        ctx.fillStyle = pal.trim || '#1c3c78';
        ctx.beginPath(); ctx.moveTo(-15, -19); ctx.lineTo(-4, -19); ctx.lineTo(-9, -4); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(15, -19); ctx.lineTo(4, -19); ctx.lineTo(9, -4); ctx.closePath(); ctx.fill();

        /* neck and head */
        ctx.fillStyle = pal.skin || '#d9a889';
        ctx.fillRect(-5, -24, 10, 6);
        ctx.beginPath(); ctx.ellipse(0, -31, 10.5, 11, 0, 0, U.TAU); ctx.fill();
        /* jowls */
        ctx.fillStyle = 'rgba(0,0,0,0.10)';
        ctx.beginPath(); ctx.ellipse(0, -26, 8.5, 4.5, 0, 0, U.TAU); ctx.fill();
        /* short dark hair, combed flat */
        ctx.fillStyle = pal.hair || '#2a2118';
        ctx.beginPath(); ctx.ellipse(0, -34.5, 10.6, 8, 0, Math.PI, U.TAU); ctx.fill();
        ctx.fillRect(-10.6, -35, 21.2, 3);
        /* brow, eyes */
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(-7.5, -33.5, 6, 1.8);
        ctx.fillRect(1.5, -33.5, 6, 1.8);
        ctx.fillStyle = '#f4f4f2';
        ctx.fillRect(-6.5, -31.5, 5, 3);
        ctx.fillRect(2, -31.5, 5, 3);
        ctx.fillStyle = '#101014';
        ctx.fillRect(-4, -31.2, 2, 2.4);
        ctx.fillRect(4.4, -31.2, 2, 2.4);
        /* mouth, open on the stresses */
        ctx.fillStyle = '#3a1418';
        U.roundRect(ctx, -4.5, -26.5, 9, 2.5 + open * 5.5, 2); ctx.fill();

        /* the lectern, drawn last so he stands behind it */
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(-4, 4, 8, 13);
        ctx.fillStyle = pal.wood || '#6d4d2c';
        U.roundRect(ctx, -19, -7, 38, 13, 2); ctx.fill();
        ctx.fillStyle = '#523a1f';
        ctx.fillRect(-19, -7, 38, 3);
        /* a plain party shield on the front of it -- no lettering, no crest */
        ctx.fillStyle = pal.jacket || '#2b56a8';
        ctx.beginPath();
        ctx.moveTo(-6, -3); ctx.lineTo(6, -3); ctx.lineTo(6, 1); ctx.lineTo(0, 5); ctx.lineTo(-6, 1);
        ctx.closePath(); ctx.fill();
        /* microphone on its gooseneck */
        ctx.strokeStyle = '#2a2f38'; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(9, -7); ctx.quadraticCurveTo(15, -14, 11, -20); ctx.stroke();
        ctx.fillStyle = '#3a4150';
        ctx.beginPath(); ctx.ellipse(10.5, -21.5, 2.8, 3.4, 0.4, 0, U.TAU); ctx.fill();
      },

      /* Die Funktionaerin: trim blue suit, dark cropped hair, earpiece and a
         board. She points; she does not shout. */
      funk: function (ctx, e, pal, time) {
        var call = e.orderCd != null && e.orderCd > ((e.def.coordinate || {}).orderEvery || 7) - 0.9;
        var point = call ? 1 : 0;
        var sw = Math.sin(e.walkPhase || 0) * 2.4;

        /* legs */
        ctx.fillStyle = '#151a24';
        ctx.fillRect(-6 + sw * 0.35, 3, 5, 13);
        ctx.fillRect(1.4 - sw * 0.35, 3, 5, 13);
        ctx.fillStyle = pal.boots || '#101014';
        ctx.fillRect(-7 + sw * 0.5, 14, 6.5, 4);
        ctx.fillRect(0.8 - sw * 0.5, 14, 6.5, 4);

        /* the arm that gives the order, behind the body */
        ctx.save();
        ctx.translate(9, -13);
        ctx.rotate(point ? -0.35 : 0.5 + Math.sin(time * 1.6) * 0.15);
        ctx.fillStyle = pal.jacket || '#2b56a8';
        U.roundRect(ctx, -2, -3, 16, 6, 3); ctx.fill();
        ctx.fillStyle = pal.skin || '#c98f68';
        ctx.beginPath(); ctx.arc(16, 0, 3.4, 0, U.TAU); ctx.fill();
        ctx.restore();

        /* blazer */
        ctx.fillStyle = pal.jacket || '#2b56a8';
        U.roundRect(ctx, -11, -18, 22, 22, 5); ctx.fill();
        ctx.fillStyle = pal.shirt || '#e8e8ec';
        ctx.beginPath();
        ctx.moveTo(-4, -18); ctx.lineTo(4, -18); ctx.lineTo(2, -4); ctx.lineTo(-2, -4);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = pal.trim || '#8fa8d8';
        ctx.beginPath(); ctx.moveTo(-11, -18); ctx.lineTo(-3, -18); ctx.lineTo(-7, -5); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(11, -18); ctx.lineTo(3, -18); ctx.lineTo(7, -5); ctx.closePath(); ctx.fill();
        /* lanyard and pass */
        ctx.strokeStyle = pal.badge || '#f0d43a';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(-3, -17); ctx.lineTo(0, -9); ctx.lineTo(3, -17); ctx.stroke();
        ctx.fillStyle = pal.badge || '#f0d43a';
        U.roundRect(ctx, -2, -9, 4, 5, 1); ctx.fill();

        /* the board she is working from */
        ctx.save();
        ctx.translate(-11, -8);
        ctx.rotate(-0.35);
        ctx.fillStyle = pal.board || '#d8d4c8';
        U.roundRect(ctx, -6, -5, 11, 14, 1.5); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        for (var li = 0; li < 4; li++) ctx.fillRect(-4.4, -2.4 + li * 3, 7.6, 1);
        ctx.restore();

        /* neck, head, cropped hair */
        ctx.fillStyle = pal.skin || '#c98f68';
        ctx.fillRect(-3, -22, 6, 5);
        ctx.beginPath(); ctx.arc(0, -27, 8, 0, U.TAU); ctx.fill();
        ctx.fillStyle = pal.hair || '#3a2b22';
        ctx.beginPath(); ctx.arc(0, -28.5, 8.4, Math.PI * 0.98, U.TAU * 1.02); ctx.fill();
        ctx.beginPath(); ctx.ellipse(-6.6, -25.5, 2.6, 5.4, 0.15, 0, U.TAU); ctx.fill();
        ctx.beginPath(); ctx.ellipse(6.6, -25.5, 2.6, 5.4, -0.15, 0, U.TAU); ctx.fill();
        /* eyes */
        ctx.fillStyle = '#f4f4f2';
        ctx.fillRect(-5, -27.6, 3.6, 2.4);
        ctx.fillRect(1.6, -27.6, 3.6, 2.4);
        ctx.fillStyle = '#101014';
        ctx.fillRect(-3.2, -27.4, 1.6, 2);
        ctx.fillRect(3.4, -27.4, 1.6, 2);
        /* mouth: a line. She is not shouting. */
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(-2.4, -22.6, 5, 1.2);
        /* earpiece, live while she is coordinating */
        ctx.fillStyle = '#2a2f38';
        ctx.beginPath(); ctx.arc(7.4, -27.5, 2.2, 0, U.TAU); ctx.fill();
        ctx.fillStyle = (Math.sin(time * 6) > 0) ? (pal.badge || '#f0d43a') : 'rgba(160,160,170,0.6)';
        ctx.beginPath(); ctx.arc(7.4, -27.5, 1, 0, U.TAU); ctx.fill();
      }
    },

    /* ------------------------------------------------------- the crowd */
    /* One body routine, used both for real bystanders and for whatever is
       pretending to be one. Everything that varies comes from the variant row,
       so a disguise cannot differ from the real thing in any detail. */
    bystanderBody: function (ctx, v, walkPhase, time, phase) {
      var sw = Math.sin(walkPhase) * 2.2;
      /* legs */
      ctx.fillStyle = v.trim;
      ctx.fillRect(-4.5 + sw * 0.4, 5, 3.6, 8);
      ctx.fillRect(1 - sw * 0.4, 5, 3.6, 8);
      /* coat */
      ctx.fillStyle = v.coat;
      U.roundRect(ctx, -6, -5, 12, 12, 3.5); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(-0.6, -5, 1.2, 12);
      /* arms tucked in */
      ctx.fillStyle = v.coat;
      U.roundRect(ctx, -8, -3.4, 3, 8, 1.5); ctx.fill();
      U.roundRect(ctx, 5, -3.4, 3, 8, 1.5); ctx.fill();
      /* head */
      ctx.fillStyle = v.skin;
      ctx.beginPath(); ctx.arc(0, -10, 4.6, 0, U.TAU); ctx.fill();
      if (v.hat) {
        ctx.fillStyle = v.hat;
        ctx.beginPath(); ctx.arc(0, -11.4, 4.8, Math.PI, U.TAU); ctx.fill();
        ctx.fillRect(-5.4, -11.6, 10.8, 1.5);
      }
    },

    drawBystander: function (ctx, b, time) {
      var v = CONFIG.bystanders.variants[b.variant];
      var f = (b.vx < 0) ? -1 : 1;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.beginPath(); ctx.ellipse(0, 10, 8, 3.2, 0, 0, U.TAU); ctx.fill();
      ctx.scale(f, 1);
      /* they are not part of the fight, so they sit back a shade in the mix */
      ctx.globalAlpha = 0.82;
      this.bystanderBody(ctx, v, b.walkPhase, time, b.phase);
      ctx.restore();
    },

    /* ------------------------------------------------------------ allies */

    ALLY_SPRITES: {
      /* bloc: black kit, red armband, hood up */
      bloc: function (ctx, a, pal, time) {
        var sw = Math.sin(a.walkPhase) * 2.4;
        ctx.fillStyle = pal.boots || '#0b0b0e';
        ctx.fillRect(-4.6 + sw * 0.4, 5, 3.8, 8);
        ctx.fillRect(0.8 - sw * 0.4, 5, 3.8, 8);
        ctx.fillStyle = pal.jacket || '#191b21';
        U.roundRect(ctx, -6.2, -5.5, 12.4, 12.5, 3.5); ctx.fill();
        /* armband */
        ctx.fillStyle = pal.trim || '#e8413c';
        ctx.fillRect(-7.4, -3.6, 3.4, 3.2);
        /* arms, the leading one swinging on the attack */
        ctx.save();
        ctx.translate(5.6, -2.6);
        ctx.rotate(a.swing > 0 ? -1.15 : Math.sin(a.walkPhase) * 0.25);
        ctx.fillStyle = pal.jacket || '#191b21';
        U.roundRect(ctx, -1.6, -1.6, 3.4, 8.5, 1.6); ctx.fill();
        ctx.fillStyle = pal.skin || '#d9a889';
        ctx.beginPath(); ctx.arc(0, 7, 2, 0, U.TAU); ctx.fill();
        ctx.restore();
        ctx.fillStyle = pal.jacket || '#191b21';
        U.roundRect(ctx, -8.4, -3.4, 3.2, 8, 1.6); ctx.fill();
        /* hood and the strip of face inside it */
        ctx.fillStyle = pal.skin || '#d9a889';
        ctx.beginPath(); ctx.arc(0, -10.2, 4.6, 0, U.TAU); ctx.fill();
        ctx.fillStyle = pal.jacket || '#191b21';
        ctx.beginPath(); ctx.arc(0, -11, 5.4, Math.PI * 0.9, U.TAU * 1.1); ctx.fill();
        ctx.fillRect(-5.2, -11.6, 10.4, 2.2);
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(-4.2, -7.4, 8.4, 2.2);
      },

      /* won over: still in their own coat, carrying the flyer that did it */
      convert: function (ctx, a, pal, time) {
        var sw = Math.sin(a.walkPhase) * 2.2;
        ctx.fillStyle = pal.boots || '#12141a';
        ctx.fillRect(-4.4 + sw * 0.4, 5, 3.6, 8);
        ctx.fillRect(0.8 - sw * 0.4, 5, 3.6, 8);
        ctx.fillStyle = pal.jacket || '#3d4a6b';
        U.roundRect(ctx, -6, -5, 12, 12, 3.5); ctx.fill();
        ctx.save();
        ctx.translate(5.4, -2.4);
        ctx.rotate(a.swing > 0 ? -1.05 : Math.sin(a.walkPhase) * 0.2);
        ctx.fillStyle = pal.jacket || '#3d4a6b';
        U.roundRect(ctx, -1.6, -1.6, 3.2, 8, 1.6); ctx.fill();
        ctx.restore();
        ctx.fillStyle = pal.skin || '#d9a889';
        ctx.beginPath(); ctx.arc(0, -10, 4.6, 0, U.TAU); ctx.fill();
        /* the flyer in the off hand */
        ctx.save();
        ctx.translate(-7.4, -1.4);
        ctx.rotate(-0.4 + Math.sin(time * 3 + a.phase) * 0.12);
        ctx.fillStyle = pal.trim || '#f4f0e2';
        ctx.fillRect(-2, -3, 4, 6);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(-1.2, -1.8, 2.4, 0.7);
        ctx.fillRect(-1.2, -0.4, 2.4, 0.7);
        ctx.restore();
      }
    },

    drawAlly: function (ctx, a, time) {
      var pal = a.def.palette || {};
      var wob = Math.sin(time * 9 + a.phase) * 1.2;
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath(); ctx.ellipse(0, 10, 9, 3.6, 0, 0, U.TAU); ctx.fill();
      /* a quiet red footprint so you can pick your own people out of a crowd */
      ctx.strokeStyle = 'rgba(232,65,60,0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(0, 10, 11, 4.4, 0, 0, U.TAU); ctx.stroke();
      ctx.scale(a.facing < 0 ? -1 : 1, 1);
      ctx.translate(0, wob * 0.3);
      var spr = this.ALLY_SPRITES[a.def.sprite] || this.ALLY_SPRITES.bloc;
      spr(ctx, a, pal, time);
      ctx.restore();

      /* the last third of their time shows as a fading body */
      if (a.life < a.maxLife * 0.34) {
        ctx.save();
        ctx.globalAlpha = 0.28 * (0.5 + 0.5 * Math.sin(time * 8));
        ctx.fillStyle = '#0d0d10';
        ctx.beginPath(); ctx.arc(a.x, a.y - 2, a.radius + 1, 0, U.TAU); ctx.fill();
        ctx.restore();
      }
      if (a.status) this.drawStatus(ctx, a, time);
      if (a.flash > 0) {
        ctx.save();
        ctx.globalAlpha = U.clamp(a.flash / 0.09, 0, 1) * 0.8;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(a.x, a.y - 4, a.radius + 2, 0, U.TAU); ctx.fill();
        ctx.restore();
      }
    },

    drawEnemy: function (ctx, e, time) {
      /* while it is passing, the crowd's own routine draws it end to end --
         same shadow, same alpha, same walk cycle, a real crowd palette.
         There is nothing here to spot, by construction. */
      if (e.hidden && e.def.disguise === 'bystander') { this.drawBystander(ctx, e, time); return; }

      var pal = e.def.palette || {};
      var f = (e.vx < 0) ? -1 : 1;
      var wob = Math.sin(time * 9 + e.phase) * 1.2;
      var sh = e.radius * 0.8;

      if (e.elite) this.drawEliteRing(ctx, e, time);
      if (e.def.boss) this.drawBossRing(ctx, e, time);
      if (e.def.part && e.host && !e.host.dead) this.drawPartTether(ctx, e, time);

      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath(); ctx.ellipse(0, sh * 0.95, sh, sh * 0.4, 0, 0, U.TAU); ctx.fill();
      ctx.scale(f, 1);
      /* the sprites are drawn at a fixed size, so an elite is the same body
         under a scale -- any enemy row can be promoted with no new artwork */
      if (e.scale && e.scale !== 1) ctx.scale(e.scale, e.scale);
      ctx.translate(0, wob * 0.3);

      var spr = this.ENEMY_SPRITES[e.def.sprite] || this.ENEMY_SPRITES.goon;
      spr(ctx, e, pal, time);

      ctx.restore();

      if (e.elite) this.drawEliteMark(ctx, e, time);
      if (e.def.part) this.drawPartMark(ctx, e);

      if (e.status && !e.hidden) this.drawStatus(ctx, e, time);

      if (e.flash > 0 && !e.hidden) {
        ctx.save();
        ctx.globalAlpha = U.clamp(e.flash / 0.09, 0, 1) * 0.85;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(e.x, e.y - 4, e.radius + 2, 0, U.TAU); ctx.fill();
        ctx.restore();
      }
    },

    /* An elite is marked twice: a gold ring on the paving under it, and a
       health bar with two chevrons over its head. Nothing enemy-specific. */
    drawEliteRing: function (ctx, e, time) {
      var r = e.radius + 6 + Math.sin(time * 3 + e.phase) * 1.6;
      ctx.save();
      ctx.translate(e.x, e.y + e.radius * 0.75);
      ctx.scale(1, 0.42);
      ctx.strokeStyle = 'rgba(240,212,58,0.55)';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,212,58,0.18)';
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.stroke();
      ctx.restore();
    },

    /* A boss stands in a wide party-blue circle -- the ground it has taken.
       Same shape as the elite ring, bigger and in the faction's colour. */
    drawBossRing: function (ctx, e, time) {
      var r = e.radius * 2.6 + Math.sin(time * 2 + e.phase) * 3;
      ctx.save();
      ctx.translate(e.x, e.y + e.radius * 0.8);
      ctx.scale(1, 0.40);
      ctx.strokeStyle = 'rgba(43,86,168,0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(43,86,168,0.16)';
      ctx.lineWidth = 14;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.stroke();
      /* a rotating gap so it reads as live rather than painted on */
      ctx.strokeStyle = 'rgba(159,208,255,0.5)';
      ctx.lineWidth = 2.5;
      var a0 = time * 0.8;
      for (var i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, r + 7, a0 + i * U.TAU / 3, a0 + i * U.TAU / 3 + 0.5);
        ctx.stroke();
      }
      ctx.restore();
    },

    /* Cable from a piece of equipment back to whoever it is serving: the
       reason the loudspeaker is worth shooting is that it is plugged in. */
    drawPartTether: function (ctx, e, time) {
      var h = e.host;
      var live = h.speaking && !h.silenced;
      ctx.save();
      ctx.globalAlpha = live ? 0.5 : 0.18;
      ctx.strokeStyle = live ? '#9fd0ff' : '#5a6070';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 6]);
      ctx.lineDashOffset = -time * 26;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.quadraticCurveTo((e.x + h.x) * 0.5, (e.y + h.y) * 0.5 + 16, h.x, h.y - 8);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    },

    /* Equipment carries its own small bar -- it is a target, not a body. */
    drawPartMark: function (ctx, e) {
      var top = e.y - e.radius * 1.9 - 6;
      var w = 22, h = 3;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(e.x - w * 0.5 - 1, top - 1, w + 2, h + 2);
      ctx.fillStyle = '#f0d43a';
      ctx.fillRect(e.x - w * 0.5, top, w * U.clamp(e.hp / e.maxHp, 0, 1), h);
      ctx.restore();
    },

    drawEliteMark: function (ctx, e, time) {
      var top = e.y - e.radius * 2.0 - 8;
      var w = 26, h = 4;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(e.x - w * 0.5 - 1, top - 1, w + 2, h + 2);
      ctx.fillStyle = '#f0d43a';
      ctx.fillRect(e.x - w * 0.5, top, w * U.clamp(e.hp / e.maxHp, 0, 1), h);
      /* two chevrons */
      ctx.strokeStyle = '#f0d43a';
      ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (var i = 0; i < 2; i++) {
        var y = top - 5 - i * 4;
        ctx.beginPath();
        ctx.moveTo(e.x - 5, y + 3); ctx.lineTo(e.x, y); ctx.lineTo(e.x + 5, y + 3);
        ctx.stroke();
      }
      ctx.restore();
    },

    /* Chests: what an elite leaves behind. Bobbing crate with a gold band,
       fading out over its last seconds so a missed one reads as expiring. */
    drawChest: function (ctx, c, time) {
      var bob = Math.sin(time * 3.4 + c.x * 0.03) * 2.2;
      var a = c.life < 6 ? U.clamp(c.life / 6, 0.15, 1) : 1;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(c.x, c.y + bob);

      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(0, 12 - bob, 13, 5, 0, 0, U.TAU); ctx.fill();

      /* glow, so it is findable in a crowd */
      var pulse = 0.30 + Math.sin(time * 4 + c.t) * 0.12;
      ctx.fillStyle = 'rgba(240,212,58,' + pulse.toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(0, 0, 20, 0, U.TAU); ctx.fill();

      /* body */
      ctx.fillStyle = '#5a3f24';
      U.roundRect(ctx, -12, -6, 24, 17, 2.5); ctx.fill();
      ctx.fillStyle = '#6d4d2c';
      U.roundRect(ctx, -12, -14, 24, 10, 3); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(-12, -5.4, 24, 2);

      /* gold band and lock */
      ctx.fillStyle = '#f0d43a';
      ctx.fillRect(-3, -14, 6, 25);
      ctx.fillStyle = '#c8a91f';
      ctx.fillRect(-3, -6.4, 6, 2.2);
      ctx.fillStyle = '#f7e77a';
      ctx.beginPath(); ctx.arc(0, 1.5, 2.6, 0, U.TAU); ctx.fill();

      /* sticker: a small red star on the lid */
      ctx.fillStyle = T.red;
      ctx.beginPath(); ctx.arc(-7.5, -9.5, 2.6, 0, U.TAU); ctx.fill();
      ctx.restore();
    },

    /* Statuses read off CONFIG.statuses -- a coloured footprint ring plus a pip
       per effect over the head, so a new status needs no new drawing code. */
    drawStatus: function (ctx, e, time) {
      var n = 0, id, def;
      for (id in e.status) {
        if (e.status[id] <= 0) continue;
        def = CONFIG.statusById[id];
        if (!def || !def.tint) continue;
        if (n === 0) {
          ctx.save();
          ctx.translate(e.x, e.y);
        }
        if (n === 0) {
          ctx.strokeStyle = def.tint;
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(0, e.radius * 0.76, e.radius * 0.95, e.radius * 0.4, 0, 0, U.TAU);
          ctx.stroke();
        }
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = def.tint;
        var bob = Math.sin(time * 6 + (e.phase || 0) + n) * 1.2;
        ctx.beginPath();
        ctx.arc(-4 + n * 4.4, -e.radius - 8 + bob, 1.9, 0, U.TAU);
        ctx.fill();
        /* blinded enemies get the classic lost-target swirl */
        if (def.blind) {
          ctx.globalAlpha = 0.5;
          ctx.strokeStyle = def.tint;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(0, -e.radius - 14, 5, time * 3, time * 3 + 4.2);
          ctx.stroke();
        }
        n++;
      }
      if (n > 0) { ctx.globalAlpha = 1; ctx.restore(); }
    },

    /* --------------------------------------------------------- effects */
    /* Same pattern as enemies: one entry per effect `type`, matching the
       simulation table in weapons.js. */
    /* which pass an effect type draws in; an individual effect can override
       it with `f.layer` (the smoke grenade does, so it hangs over the crowd) */
    EFFECT_LAYER: { pool: 'ground', zone: 'ground', aura: 'ground', buffaura: 'ground', flare: 'ground' },

    layerOf: function (f) {
      return f.layer || this.EFFECT_LAYER[f.type] || 'over';
    },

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
      },

      /* banner on its orbit: pole, rippling cloth, three-arrow badge */
      orbit: function (ctx, f, time) {
        var a = U.clamp(f.life / 0.35, 0, 1);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.globalAlpha = a;
        /* the sweep trail behind the head */
        ctx.strokeStyle = 'rgba(208,32,42,0.20)';
        ctx.lineWidth = f.r * 1.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-Math.cos(f.ang) * f.orbit, -Math.sin(f.ang) * f.orbit, f.orbit,
                f.ang - 0.55 * Math.sign(f.spin || 1), f.ang, (f.spin || 1) < 0);
        ctx.stroke();

        ctx.rotate(f.ang + Math.PI * 0.5);       // pole leads along the tangent
        /* pole */
        ctx.strokeStyle = '#8a6a3c';
        ctx.lineWidth = 2.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(0, -16); ctx.stroke();
        /* cloth, rippling */
        var rip = Math.sin(time * 9 + f.ang) * 2.2;
        ctx.fillStyle = f.colour || '#d0202a';
        ctx.beginPath();
        ctx.moveTo(0, -15);
        ctx.quadraticCurveTo(9, -13 + rip, 18, -15 - rip);
        ctx.lineTo(18, -3 - rip);
        ctx.quadraticCurveTo(9, -1 + rip, 0, -3);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(0, -15, 2, 12);
        /* three arrows on the cloth */
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 1.5; ctx.lineCap = 'round';
        for (var i = 0; i < 3; i++) {
          var yy = -13 + i * 3.4;
          ctx.beginPath();
          ctx.moveTo(4, yy); ctx.lineTo(13, yy + 2.6);
          ctx.moveTo(13, yy + 2.6); ctx.lineTo(10.4, yy + 3.2);
          ctx.moveTo(13, yy + 2.6); ctx.lineTo(11.6, yy + 0.4);
          ctx.stroke();
        }
        ctx.restore();
      },

      /* megaphone aura: shout rings pushing outward from the player */
      aura: function (ctx, f, time) {
        ctx.save();
        ctx.translate(f.x, f.y);
        var gr = ctx.createRadialGradient(0, 0, f.r * 0.25, 0, 0, f.r);
        gr.addColorStop(0, 'rgba(240,212,58,0.00)');
        gr.addColorStop(0.78, 'rgba(240,212,58,0.028)');
        gr.addColorStop(1, 'rgba(240,212,58,0.10)');
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.arc(0, 0, f.r, 0, U.TAU); ctx.fill();

        /* two rings travelling out on their own phase */
        for (var i = 0; i < 2; i++) {
          var k = ((time * 0.8 + i * 0.5) % 1);
          var rr = f.r * (0.35 + k * 0.65);
          ctx.strokeStyle = 'rgba(255,240,170,' + (0.26 * (1 - k)).toFixed(3) + ')';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(0, 0, rr, 0, U.TAU); ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(240,212,58,0.22)';
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(0, 0, f.r, 0, U.TAU); ctx.stroke();
        ctx.restore();
      },

      /* ground zone: paint splatter or a smoke bank, chosen by f.style */
      zone: function (ctx, f, time) {
        var a = U.clamp(f.life / 0.8, 0, 1);
        var grow = U.clamp((f.max - f.life) / 0.22, 0, 1);
        var r = f.r * (0.45 + grow * 0.55);
        var smoke = f.style === 'smoke';
        ctx.save();
        ctx.translate(f.x, f.y);

        if (smoke) {
          /* billowing grey bank: several drifting lobes */
          ctx.globalAlpha = a * 0.82;
          for (var i = 0; i < 7; i++) {
            var ang = f.seed + i * (U.TAU / 7) + time * 0.35;
            var rr = r * (0.30 + 0.30 * Math.abs(Math.sin(time * 0.9 + i * 1.4 + f.seed)));
            var bx = Math.cos(ang) * rr, by = Math.sin(ang) * rr * 0.62;
            var br = r * (0.42 + 0.14 * Math.sin(time * 1.6 + i * 2.1 + f.seed));
            var g2 = ctx.createRadialGradient(bx, by, 1, bx, by, br);
            g2.addColorStop(0, 'rgba(206,210,216,0.42)');
            g2.addColorStop(1, 'rgba(150,156,166,0)');
            ctx.fillStyle = g2;
            ctx.beginPath(); ctx.arc(bx, by, br, 0, U.TAU); ctx.fill();
          }
        } else {
          /* wet paint: an irregular blot with flung droplets. Kept translucent
             -- at high area levels these blots cover most of the screen, and a
             zone you cannot see enemies standing in is worse than no zone. */
          ctx.globalAlpha = a * 0.46;
          ctx.fillStyle = f.colour || '#e0429b';
          /* a rounded blot: many samples, gentle wobble, smoothed with curves */
          var N = 26, pts = [];
          for (var k = 0; k < N; k++) {
            var t2 = (k / N) * U.TAU;
            var wob = 0.84 + 0.11 * Math.sin(t2 * 3 + f.seed) + 0.05 * Math.sin(t2 * 5 + f.seed * 2);
            pts.push([Math.cos(t2) * r * wob, Math.sin(t2) * r * wob * 0.74]);
          }
          ctx.beginPath();
          ctx.moveTo((pts[0][0] + pts[N - 1][0]) * 0.5, (pts[0][1] + pts[N - 1][1]) * 0.5);
          for (var k2 = 0; k2 < N; k2++) {
            var cur = pts[k2], nxt = pts[(k2 + 1) % N];
            ctx.quadraticCurveTo(cur[0], cur[1], (cur[0] + nxt[0]) * 0.5, (cur[1] + nxt[1]) * 0.5);
          }
          ctx.closePath(); ctx.fill();
          /* a few blobs flung clear of the main pool */
          for (var sb = 0; sb < 3; sb++) {
            var sa2 = f.seed * 3 + sb * 2.2;
            var sd = r * (1.02 + (sb % 2) * 0.16);
            ctx.beginPath();
            ctx.ellipse(Math.cos(sa2) * sd, Math.sin(sa2) * sd * 0.74,
              r * (0.16 - sb * 0.03), r * (0.12 - sb * 0.02), sa2, 0, U.TAU);
            ctx.fill();
          }
          ctx.globalAlpha = a * 0.34;
          ctx.fillStyle = '#ffffff';
          for (var d = 0; d < 5; d++) {
            var da = f.seed * 2 + d * 1.7;
            var dd = r * (0.75 + (d % 3) * 0.22);
            ctx.beginPath();
            ctx.ellipse(Math.cos(da) * dd, Math.sin(da) * dd * 0.72, 1.8 - d * 0.2, 1.3, 0, 0, U.TAU);
            ctx.fill();
          }
          ctx.globalAlpha = a * 0.20;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.ellipse(-r * 0.22, -r * 0.2, r * 0.26, r * 0.16, -0.5, 0, U.TAU); ctx.fill();
        }
        ctx.restore();
      },

      /* leaflet in flight, thrown by the propagandist */
      eshot: function (ctx, f, time) {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath(); ctx.ellipse(0, f.r + 3, f.r * 0.7, f.r * 0.28, 0, 0, U.TAU); ctx.fill();
        ctx.rotate(f.ang);
        /* the page flutters: it thins out twice per spin */
        var flut = Math.abs(Math.cos(time * 9 + f.ang));
        var w = f.r * 1.5 * (0.35 + flut * 0.65), h = f.r * 1.5;
        ctx.fillStyle = f.colour || '#e9e6dc';
        ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
        ctx.fillStyle = 'rgba(40,40,50,0.45)';
        ctx.fillRect(-w * 0.28, -h * 0.28, w * 0.56, h * 0.14);
        ctx.fillRect(-w * 0.28, -h * 0.02, w * 0.44, h * 0.10);
        ctx.strokeStyle = 'rgba(0,0,0,0.30)';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
        ctx.restore();
      },

      /* a bellow travelling outward: a hard leading edge with the shout
         trailing behind it, so the gap you have to step out of is readable */
      shockwave: function (ctx, f, time) {
        var k = U.clamp(1 - f.r / f.max, 0, 1);
        var col = f.colour || '#9fd0ff';
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.globalAlpha = 0.16 * k;
        ctx.strokeStyle = col;
        ctx.lineWidth = 16;
        ctx.beginPath(); ctx.arc(0, 0, Math.max(1, f.r - 9), 0, U.TAU); ctx.stroke();
        ctx.globalAlpha = 0.85 * k + 0.15;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, f.r, 0, U.TAU); ctx.stroke();
        ctx.globalAlpha = 0.35 * k;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 10]);
        ctx.lineDashOffset = -time * 40;
        ctx.beginPath(); ctx.arc(0, 0, f.r * 0.72, 0, U.TAU); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.restore();
      },

      /* the sound rig's ring: bass circles pulsing outward */
      buffaura: function (ctx, f, time) {
        var k = U.clamp(f.life / f.max, 0, 1);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.scale(1, 0.42);
        for (var i = 0; i < 3; i++) {
          var ph = (time * 0.7 + i / 3) % 1;
          ctx.globalAlpha = (1 - ph) * 0.30 * k;
          ctx.strokeStyle = f.colour || '#37c8b0';
          ctx.lineWidth = 2.4 - i * 0.4;
          ctx.beginPath(); ctx.arc(0, 0, f.r * (0.35 + ph * 0.65), 0, U.TAU); ctx.stroke();
        }
        ctx.globalAlpha = 0.20 * k;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([9, 7]);
        ctx.beginPath(); ctx.arc(0, 0, f.r, 0, U.TAU); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.restore();
      },

      /* a leaflet turning over in the air */
      flyer: function (ctx, f, time) {
        var k = U.clamp(f.life / f.max, 0, 1);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.ang);
        ctx.globalAlpha = k;
        ctx.scale(Math.cos(f.ang * 1.6) * 0.6 + 0.7, 1);
        ctx.fillStyle = f.colour || '#f4f0e2';
        ctx.fillRect(-3, -4, 6, 8);
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.fillRect(-1.8, -2.4, 3.6, 0.9);
        ctx.fillRect(-1.8, -0.6, 3.6, 0.9);
        ctx.fillRect(-1.8, 1.2, 2.4, 0.9);
        ctx.globalAlpha = 1;
        ctx.restore();
      },

      /* flare: a shrinking sight ring and the light coming down, then the burn */
      flare: function (ctx, f, time) {
        if (!f.fired) {
          var k = U.clamp(f.t / f.delay, 0, 1);
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.scale(1, 0.5);
          ctx.strokeStyle = f.colour || '#ff7a2f';
          ctx.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(time * 14));
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(0, 0, f.r * (1.7 - k * 0.7), 0, U.TAU); ctx.stroke();
          ctx.globalAlpha = 0.22;
          ctx.beginPath(); ctx.arc(0, 0, f.r, 0, U.TAU); ctx.stroke();
          ctx.restore();
          /* and the flare itself falling toward the mark */
          ctx.save();
          ctx.translate(f.x, f.y - (1 - k) * 150);
          ctx.globalAlpha = 0.35;
          ctx.fillStyle = f.colour || '#ff7a2f';
          ctx.beginPath(); ctx.arc(0, 0, 7, 0, U.TAU); ctx.fill();
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = '#ffe6b0';
          ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, U.TAU); ctx.fill();
          ctx.globalAlpha = 1;
          ctx.restore();
          return;
        }
        var b = U.clamp(f.life / 0.55, 0, 1);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.scale(1, 0.5);
        var gr = ctx.createRadialGradient(0, 0, 0, 0, 0, f.r);
        gr.addColorStop(0, 'rgba(255,240,200,' + (0.75 * b) + ')');
        gr.addColorStop(0.45, 'rgba(255,122,47,' + (0.45 * b) + ')');
        gr.addColorStop(1, 'rgba(255,122,47,0)');
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.arc(0, 0, f.r, 0, U.TAU); ctx.fill();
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
      /* hold full opacity for the first stretch, then fade -- a number that
         starts fading immediately never reads at speed */
      ctx.globalAlpha = U.clamp(f.life / (f.max * 0.6), 0, 1);
      ctx.font = font(f.size || 11, 800);
      ctx.textAlign = 'center';
      /* dark backing so a figure stays legible over a pale sprite */
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillText(f.text, f.x + 1, f.y + 1);
      ctx.fillStyle = f.colour;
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

      /* which district this is, under the clock */
      var st = g.stage ? g.stage() : null;
      if (st) {
        ctx.font = font(10, 800);
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillText('DISTRICT ' + (g.stageIndex + 1) + '/' + CONFIG.stages.length +
          '  \u00b7  ' + st.name, w * 0.5, top + xh + 54);
      }

      /* one bar per boss actually in the arena, read off the live entities */
      this.drawBossBars(ctx, g, view, top + xh + 66, pad);

      /* the order she just gave, shouted across the middle of the screen */
      if (g.bossCall && g.bossCall.t > 0) {
        var bc = g.bossCall;
        var ka = U.clamp(bc.t / 1.2, 0, 1);
        ctx.save();
        ctx.globalAlpha = ka;
        ctx.textAlign = 'center';
        ctx.font = font(26, 900);
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillText(bc.text, w * 0.5 + 2, view.h * 0.30 + 2);
        ctx.fillStyle = '#9fd0ff';
        ctx.fillText(bc.text, w * 0.5, view.h * 0.30);
        ctx.font = font(11, 800);
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.fillText(bc.sub || '', w * 0.5, view.h * 0.30 + 18);
        ctx.restore();
      }

      /* the district / boss title card */
      if (g.banner && g.banner.t > 0) this.drawBanner(ctx, g, view);

      /* passive chips, in a row just above the weapons -- same chip, smaller */
      var by = view.h - view.safeBottom - pad - 22;
      if (g.passives.length) {
        var py = by - 24;
        for (var pi = 0; pi < g.passives.length; pi++) {
          var pv = g.passives[pi];
          var px = pad + pi * 24;
          ctx.fillStyle = 'rgba(0,0,0,0.42)';
          U.roundRect(ctx, px, py, 21, 18, 4); ctx.fill();
          this.drawIcon(ctx, pv.id, px + 10.5, py + 7.5, 6.5);
          ctx.fillStyle = 'rgba(255,255,255,0.75)';
          ctx.font = font(8, 800);
          ctx.textAlign = 'right';
          ctx.fillText(String(pv.level), px + 18.5, py + 15);
        }
      }

      /* weapon chips, bottom left */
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

    /* Boss health, one row per live boss. The amplification shows as pips
       beside the bar, so "shoot the speakers" is legible without a tutorial. */
    drawBossBars: function (ctx, g, view, y, pad) {
      var rows = [], i;
      for (i = 0; i < g.enemies.length; i++) {
        var e = g.enemies[i];
        if (e.def.boss && !e.dead) rows.push(e);
      }
      if (!rows.length) return;
      var w = Math.min(view.w - pad * 2, 300);
      var x = (view.w - w) * 0.5;
      ctx.save();
      ctx.textBaseline = 'middle';
      for (i = 0; i < rows.length; i++) {
        var b = rows[i];
        var by = y + i * 26;
        ctx.textAlign = 'center';
        ctx.font = font(10, 900);
        ctx.fillStyle = b.silenced ? '#ffb4a0' : 'rgba(255,255,255,0.8)';
        ctx.fillText(b.def.name.toUpperCase() + (b.silenced ? '  \u00b7  OFF THE AIR' : ''),
          view.w * 0.5, by);

        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        U.roundRect(ctx, x, by + 6, w, 9, 2); ctx.fill();
        var f = U.clamp(b.hp / b.maxHp, 0, 1);
        ctx.fillStyle = '#c0202a';
        U.roundRect(ctx, x + 1.5, by + 7.5, (w - 3) * f, 6, 1.5); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1;
        U.roundRect(ctx, x, by + 6, w, 9, 2); ctx.stroke();

        /* a pip per piece of equipment still standing */
        if (b.partList && b.partList.length) {
          for (var k = 0; k < b.partList.length; k++) {
            var alive = !b.partList[k].dead;
            ctx.fillStyle = alive ? '#f0d43a' : 'rgba(255,255,255,0.18)';
            ctx.beginPath();
            ctx.arc(x + w + 8 + k * 9, by + 10.5, 3, 0, U.TAU);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    },

    /* Title card for arriving in a district or meeting who runs it. */
    drawBanner: function (ctx, g, view) {
      var b = g.banner;
      var a = U.clamp(b.t / 0.7, 0, 1);
      var boss = b.kind === 'boss';
      var cy = view.h * 0.36;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      var w = Math.min(view.w * 0.82, 340);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      U.roundRect(ctx, (view.w - w) * 0.5, cy - 34, w, 68, 6); ctx.fill();
      ctx.strokeStyle = boss ? 'rgba(192,32,42,0.8)' : 'rgba(240,212,58,0.7)';
      ctx.lineWidth = 2;
      U.roundRect(ctx, (view.w - w) * 0.5, cy - 34, w, 68, 6); ctx.stroke();

      ctx.font = font(9, 800);
      ctx.fillStyle = boss ? '#ff8a7a' : 'rgba(255,255,255,0.55)';
      ctx.fillText(boss ? 'THEY SENT SOMEONE' : ('DISTRICT ' + (g.stageIndex + 1)), view.w * 0.5, cy - 20);

      ctx.font = font(24, 900);
      ctx.fillStyle = '#f2f2f0';
      ctx.fillText(b.name.toUpperCase(), view.w * 0.5, cy + 1);

      ctx.font = font(11, 700);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillText(b.sub || '', view.w * 0.5, cy + 21);
      ctx.restore();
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
        case 'banner':
          ctx.strokeStyle = '#8a6a3c'; ctx.lineWidth = Math.max(1.2, r * 0.2);
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(-r * 0.62, r * 0.95); ctx.lineTo(-r * 0.62, -r * 0.95); ctx.stroke();
          ctx.fillStyle = T.red;
          ctx.beginPath();
          ctx.moveTo(-r * 0.62, -r * 0.85);
          ctx.quadraticCurveTo(r * 0.1, -r * 0.62, r * 0.92, -r * 0.85);
          ctx.lineTo(r * 0.92, r * 0.10);
          ctx.quadraticCurveTo(r * 0.1, r * 0.34, -r * 0.62, r * 0.10);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = Math.max(1, r * 0.13);
          for (var bi = 0; bi < 3; bi++) {
            var by2 = -r * 0.60 + bi * r * 0.34;
            ctx.beginPath();
            ctx.moveTo(-r * 0.34, by2); ctx.lineTo(r * 0.52, by2 + r * 0.16);
            ctx.moveTo(r * 0.52, by2 + r * 0.16); ctx.lineTo(r * 0.28, by2 + r * 0.22);
            ctx.stroke();
          }
          break;
        case 'megaphone':
          ctx.fillStyle = '#f0d43a';
          ctx.beginPath();
          ctx.moveTo(-r * 0.85, -r * 0.30);
          ctx.lineTo(-r * 0.30, -r * 0.30);
          ctx.lineTo(r * 0.30, -r * 0.88);
          ctx.lineTo(r * 0.30, r * 0.72);
          ctx.lineTo(-r * 0.30, r * 0.14);
          ctx.lineTo(-r * 0.85, r * 0.14);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(0,0,0,0.30)';
          ctx.fillRect(-r * 0.34, -r * 0.30, r * 0.14, r * 0.44);
          ctx.strokeStyle = 'rgba(255,255,255,0.75)';
          ctx.lineWidth = Math.max(1, r * 0.12);
          ctx.beginPath(); ctx.arc(r * 0.34, -r * 0.08, r * 0.42, -0.8, 0.8); ctx.stroke();
          ctx.beginPath(); ctx.arc(r * 0.34, -r * 0.08, r * 0.72, -0.7, 0.7); ctx.stroke();
          break;
        case 'paint':
          ctx.fillStyle = '#e0429b';
          ctx.beginPath();
          for (var pk = 0; pk <= 12; pk++) {
            var pa = (pk / 12) * U.TAU;
            var pw = r * (0.62 + 0.24 * Math.sin(pa * 3) + 0.10 * Math.sin(pa * 7));
            var pxx = Math.cos(pa) * pw, pyy = Math.sin(pa) * pw * 0.85;
            if (pk === 0) ctx.moveTo(pxx, pyy); else ctx.lineTo(pxx, pyy);
          }
          ctx.closePath(); ctx.fill();
          for (var pd = 0; pd < 4; pd++) {
            var pda = 0.6 + pd * 1.6;
            ctx.beginPath();
            ctx.arc(Math.cos(pda) * r * 0.95, Math.sin(pda) * r * 0.85, r * 0.16, 0, U.TAU);
            ctx.fill();
          }
          ctx.fillStyle = 'rgba(255,255,255,0.4)';
          ctx.beginPath(); ctx.ellipse(-r * 0.2, -r * 0.24, r * 0.22, r * 0.14, -0.5, 0, U.TAU); ctx.fill();
          break;
        case 'smoke':
          ctx.fillStyle = '#4a4f58';
          U.roundRect(ctx, -r * 0.30, -r * 0.05, r * 0.60, r * 0.95, r * 0.18); ctx.fill();
          ctx.fillStyle = '#8a9099';
          ctx.fillRect(-r * 0.16, -r * 0.26, r * 0.32, r * 0.24);
          ctx.fillStyle = 'rgba(206,210,216,0.75)';
          for (var sk = 0; sk < 4; sk++) {
            var sr = r * (0.30 - sk * 0.03);
            ctx.beginPath();
            ctx.arc(-r * 0.42 + sk * r * 0.30, -r * (0.46 + sk * 0.18), sr, 0, U.TAU);
            ctx.fill();
          }
          break;
        case 'bloc':
          /* three heads in a row, shoulder to shoulder */
          for (var bi = 0; bi < 3; bi++) {
            var bx = (bi - 1) * r * 0.62;
            ctx.fillStyle = '#191b21';
            U.roundRect(ctx, bx - r * 0.26, -r * 0.08, r * 0.52, r * 0.72, r * 0.14); ctx.fill();
            ctx.beginPath(); ctx.arc(bx, -r * 0.28, r * 0.26, 0, U.TAU); ctx.fill();
          }
          ctx.fillStyle = '#e8413c';
          ctx.fillRect(-r * 0.9, r * 0.16, r * 0.26, r * 0.2);
          ctx.fillRect(r * 0.64, r * 0.16, r * 0.26, r * 0.2);
          break;
        case 'soundsystem':
          /* a stack with the sound coming off it */
          ctx.fillStyle = '#2b2f36';
          U.roundRect(ctx, -r * 0.78, -r * 0.7, r * 0.78, r * 1.42, r * 0.12); ctx.fill();
          ctx.fillStyle = '#151820';
          ctx.beginPath(); ctx.arc(-r * 0.39, -r * 0.28, r * 0.26, 0, U.TAU); ctx.fill();
          ctx.beginPath(); ctx.arc(-r * 0.39, r * 0.34, r * 0.18, 0, U.TAU); ctx.fill();
          ctx.strokeStyle = '#37c8b0'; ctx.lineWidth = r * 0.13; ctx.lineCap = 'round';
          for (var sy = 0; sy < 3; sy++) {
            ctx.beginPath();
            ctx.arc(r * 0.02, 0, r * (0.34 + sy * 0.28), -0.85, 0.85);
            ctx.stroke();
          }
          break;
        case 'flyers':
          /* a scatter of paper coming down */
          for (var fi = 0; fi < 4; fi++) {
            ctx.save();
            ctx.translate((fi % 2 ? 0.42 : -0.46) * r, (fi < 2 ? -0.5 : 0.42) * r);
            ctx.rotate(fi * 0.7 - 0.4);
            ctx.fillStyle = '#f4f0e2';
            ctx.fillRect(-r * 0.26, -r * 0.32, r * 0.52, r * 0.64);
            ctx.fillStyle = 'rgba(30,32,40,0.55)';
            ctx.fillRect(-r * 0.14, -r * 0.16, r * 0.28, r * 0.09);
            ctx.fillRect(-r * 0.14, r * 0.02, r * 0.2, r * 0.09);
            ctx.restore();
          }
          break;
        case 'flare':
          /* the light, and the streak it came down on */
          ctx.strokeStyle = 'rgba(255,122,47,0.55)';
          ctx.lineWidth = r * 0.16; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(r * 0.72, -r * 0.82); ctx.lineTo(-r * 0.1, r * 0.06); ctx.stroke();
          ctx.fillStyle = 'rgba(255,122,47,0.35)';
          ctx.beginPath(); ctx.arc(-r * 0.22, r * 0.24, r * 0.62, 0, U.TAU); ctx.fill();
          ctx.fillStyle = '#ffd166';
          ctx.beginPath(); ctx.arc(-r * 0.22, r * 0.24, r * 0.34, 0, U.TAU); ctx.fill();
          ctx.fillStyle = '#fff4d0';
          ctx.beginPath(); ctx.arc(-r * 0.22, r * 0.24, r * 0.17, 0, U.TAU); ctx.fill();
          break;
        /* --------------------------------------------- round 5: passives */
        case 'toecaps':
          /* a laced-up boot, side on, with a bright steel cap on the toe */
          ctx.fillStyle = '#1c1c22';
          ctx.beginPath();
          ctx.moveTo(-r * 0.78, -r * 0.95);
          ctx.lineTo(-r * 0.18, -r * 0.95);
          ctx.lineTo(-r * 0.12, r * 0.10);
          ctx.quadraticCurveTo(r * 0.20, r * 0.18, r * 0.62, r * 0.30);
          ctx.lineTo(r * 0.62, r * 0.62);
          ctx.lineTo(-r * 0.78, r * 0.62);
          ctx.closePath(); ctx.fill();
          /* laces */
          ctx.strokeStyle = '#e9e9e6'; ctx.lineWidth = Math.max(1, r * 0.11);
          for (var ti = 0; ti < 3; ti++) {
            var ty = -r * 0.78 + ti * r * 0.40;
            ctx.beginPath();
            ctx.moveTo(-r * 0.70, ty); ctx.lineTo(-r * 0.24, ty + r * 0.16);
            ctx.moveTo(-r * 0.70, ty + r * 0.16); ctx.lineTo(-r * 0.24, ty);
            ctx.stroke();
          }
          /* steel cap */
          ctx.fillStyle = '#cfd6e0';
          ctx.beginPath();
          ctx.moveTo(-r * 0.14, r * 0.08);
          ctx.quadraticCurveTo(r * 0.24, r * 0.16, r * 0.66, r * 0.30);
          ctx.lineTo(r * 0.66, r * 0.62);
          ctx.lineTo(-r * 0.14, r * 0.62);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#f2f6fa';
          ctx.beginPath();
          ctx.moveTo(r * 0.02, r * 0.16);
          ctx.quadraticCurveTo(r * 0.34, r * 0.24, r * 0.62, r * 0.34);
          ctx.lineTo(r * 0.62, r * 0.42);
          ctx.lineTo(r * 0.02, r * 0.30);
          ctx.closePath(); ctx.fill();
          /* sole */
          ctx.fillStyle = '#4a4a54';
          ctx.fillRect(-r * 0.82, r * 0.62, r * 1.52, r * 0.28);
          break;
        case 'shoes':
          /* trainer with a speed streak */
          ctx.strokeStyle = 'rgba(255,255,255,0.35)';
          ctx.lineWidth = r * 0.16; ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-r * 0.95, -r * 0.35); ctx.lineTo(-r * 0.2, -r * 0.35);
          ctx.moveTo(-r * 0.8, -r * 0.68); ctx.lineTo(-r * 0.35, -r * 0.68);
          ctx.stroke();
          ctx.fillStyle = '#e04b3a';
          ctx.beginPath();
          ctx.moveTo(-r * 0.7, r * 0.5);
          ctx.quadraticCurveTo(-r * 0.7, -r * 0.25, -r * 0.1, -r * 0.2);
          ctx.lineTo(r * 0.5, r * 0.1);
          ctx.lineTo(r * 0.92, r * 0.5);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#f4f4f0';
          ctx.fillRect(-r * 0.72, r * 0.5, r * 1.66, r * 0.26);
          ctx.strokeStyle = '#f4f4f0'; ctx.lineWidth = r * 0.14;
          ctx.beginPath(); ctx.moveTo(-r * 0.5, r * 0.32); ctx.lineTo(r * 0.35, -r * 0.02); ctx.stroke();
          break;
        case 'mask':
          /* balaclava: dark hood, one eye slit */
          ctx.fillStyle = '#0d0d10';
          ctx.beginPath();
          ctx.moveTo(-r * 0.75, -r * 0.15);
          ctx.quadraticCurveTo(-r * 0.75, -r * 0.95, 0, -r * 0.95);
          ctx.quadraticCurveTo(r * 0.75, -r * 0.95, r * 0.75, -r * 0.15);
          ctx.quadraticCurveTo(r * 0.7, r * 0.85, 0, r * 0.9);
          ctx.quadraticCurveTo(-r * 0.7, r * 0.85, -r * 0.75, -r * 0.15);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#d9a889';
          U.roundRect(ctx, -r * 0.52, -r * 0.35, r * 1.04, r * 0.34, r * 0.16); ctx.fill();
          ctx.fillStyle = '#101014';
          ctx.fillRect(-r * 0.34, -r * 0.28, r * 0.22, r * 0.2);
          ctx.fillRect(r * 0.12, -r * 0.28, r * 0.22, r * 0.2);
          break;
        case 'affinity':
          /* three heads together */
          var apos = [[-r * 0.5, r * 0.18], [r * 0.5, r * 0.18], [0, -r * 0.48]];
          for (var ai = 0; ai < 3; ai++) {
            ctx.fillStyle = ai === 2 ? T.red : '#f2f2f0';
            ctx.beginPath(); ctx.arc(apos[ai][0], apos[ai][1], r * 0.36, 0, U.TAU); ctx.fill();
            ctx.fillStyle = ai === 2 ? 'rgba(224,75,58,0.75)' : 'rgba(242,242,240,0.75)';
            ctx.beginPath();
            ctx.arc(apos[ai][0], apos[ai][1] + r * 0.62, r * 0.44, Math.PI, U.TAU);
            ctx.fill();
          }
          break;
        case 'adrenaline':
          /* a syringe on a lightning bolt */
          ctx.fillStyle = '#f0d43a';
          ctx.beginPath();
          ctx.moveTo(-r * 0.1, -r * 0.95);
          ctx.lineTo(-r * 0.72, r * 0.1);
          ctx.lineTo(-r * 0.16, r * 0.1);
          ctx.lineTo(-r * 0.34, r * 0.95);
          ctx.lineTo(r * 0.42, -r * 0.16);
          ctx.lineTo(-r * 0.14, -r * 0.16);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = '#cfd6e0'; ctx.lineWidth = r * 0.3; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(r * 0.15, r * 0.7); ctx.lineTo(r * 0.85, -r * 0.3); ctx.stroke();
          ctx.strokeStyle = '#e04b3a'; ctx.lineWidth = r * 0.18;
          ctx.beginPath(); ctx.moveTo(r * 0.3, r * 0.5); ctx.lineTo(r * 0.62, r * 0.05); ctx.stroke();
          break;
        case 'spray':
          /* spray can with a burst */
          ctx.fillStyle = '#3aa0c8';
          U.roundRect(ctx, -r * 0.42, -r * 0.4, r * 0.72, r * 1.2, r * 0.18); ctx.fill();
          ctx.fillStyle = '#e8e8ec';
          ctx.fillRect(-r * 0.3, -r * 0.68, r * 0.48, r * 0.3);
          ctx.fillStyle = '#e04b3a';
          ctx.fillRect(-r * 0.42, r * 0.1, r * 0.72, r * 0.24);
          for (var si = 0; si < 5; si++) {
            var sa = -0.9 + si * 0.42;
            ctx.fillStyle = 'rgba(224,75,58,0.7)';
            ctx.beginPath();
            ctx.arc(r * 0.5 + Math.cos(sa) * r * 0.3, -r * 0.5 + Math.sin(sa) * r * 0.42,
                    r * 0.13, 0, U.TAU);
            ctx.fill();
          }
          break;

        /* ------------------------------------------- round 5: evolutions */
        case 'sweep':
          /* the bat, mid-arc, with the arc drawn */
          ctx.strokeStyle = 'rgba(240,212,58,0.75)';
          ctx.lineWidth = r * 0.24;
          ctx.beginPath(); ctx.arc(-r * 0.35, r * 0.3, r * 1.05, -1.5, 0.35); ctx.stroke();
          ctx.strokeStyle = 'rgba(240,212,58,0.3)';
          ctx.lineWidth = r * 0.5;
          ctx.beginPath(); ctx.arc(-r * 0.35, r * 0.3, r * 1.05, -1.5, 0.35); ctx.stroke();
          ctx.strokeStyle = '#d8cfc0'; ctx.lineCap = 'round'; ctx.lineWidth = r * 0.42;
          ctx.beginPath(); ctx.moveTo(-r * 0.5, r * 0.55); ctx.lineTo(r * 0.5, -r * 0.35); ctx.stroke();
          ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = r * 0.26;
          ctx.beginPath(); ctx.moveTo(-r * 0.62, r * 0.66); ctx.lineTo(-r * 0.18, r * 0.26); ctx.stroke();
          break;
        case 'firewall':
          /* a row of flames on a line */
          ctx.fillStyle = 'rgba(255,122,47,0.28)';
          ctx.fillRect(-r, r * 0.25, r * 2, r * 0.55);
          for (var wi = -1; wi <= 1; wi++) {
            var wx = wi * r * 0.62;
            ctx.fillStyle = '#ff7a2f';
            ctx.beginPath();
            ctx.moveTo(wx, -r * 0.95);
            ctx.quadraticCurveTo(wx + r * 0.4, -r * 0.2, wx + r * 0.22, r * 0.42);
            ctx.lineTo(wx - r * 0.22, r * 0.42);
            ctx.quadraticCurveTo(wx - r * 0.4, -r * 0.2, wx, -r * 0.95);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#ffd166';
            ctx.beginPath();
            ctx.moveTo(wx, -r * 0.45);
            ctx.quadraticCurveTo(wx + r * 0.2, -r * 0.05, wx, r * 0.4);
            ctx.quadraticCurveTo(wx - r * 0.2, -r * 0.05, wx, -r * 0.45);
            ctx.closePath(); ctx.fill();
          }
          break;
        case 'blocform':
          /* several banners in a ring */
          ctx.strokeStyle = 'rgba(255,255,255,0.28)';
          ctx.lineWidth = r * 0.12;
          ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, U.TAU); ctx.stroke();
          for (var bi = 0; bi < 4; bi++) {
            var ba = bi * U.TAU / 4 - 0.6;
            ctx.save();
            ctx.translate(Math.cos(ba) * r * 0.72, Math.sin(ba) * r * 0.72);
            ctx.rotate(ba + Math.PI * 0.5);
            ctx.fillStyle = '#c9c4b4';
            ctx.fillRect(-r * 0.06, -r * 0.42, r * 0.12, r * 0.84);
            ctx.fillStyle = bi % 2 ? '#101014' : T.red;
            ctx.fillRect(r * 0.05, -r * 0.42, r * 0.42, r * 0.5);
            ctx.restore();
          }
          break;
        case 'soundcannon':
          /* the megaphone, with three heavy rings coming off it */
          ctx.fillStyle = '#e8e8ec';
          ctx.beginPath();
          ctx.moveTo(-r * 0.9, -r * 0.3);
          ctx.lineTo(-r * 0.3, -r * 0.16);
          ctx.lineTo(-r * 0.3, r * 0.36);
          ctx.lineTo(-r * 0.9, r * 0.5);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = T.red;
          ctx.beginPath();
          ctx.moveTo(-r * 0.3, -r * 0.5);
          ctx.lineTo(r * 0.16, -r * 0.8);
          ctx.lineTo(r * 0.16, r * 1.0);
          ctx.lineTo(-r * 0.3, r * 0.7);
          ctx.closePath(); ctx.fill();
          for (var ci = 0; ci < 3; ci++) {
            ctx.strokeStyle = 'rgba(240,212,58,' + (0.85 - ci * 0.22).toFixed(2) + ')';
            ctx.lineWidth = r * 0.2;
            ctx.beginPath();
            ctx.arc(r * 0.16, r * 0.1, r * (0.4 + ci * 0.34), -0.85, 0.85);
            ctx.stroke();
          }
          break;
        case 'massmob':
          /* a whole row of them, shoulder to shoulder */
          for (var mi = 0; mi < 4; mi++) {
            var mx = (mi - 1.5) * r * 0.52;
            ctx.fillStyle = mi % 2 ? '#101014' : '#2a2a33';
            U.roundRect(ctx, mx - r * 0.22, -r * 0.2, r * 0.44, r * 0.85, r * 0.1); ctx.fill();
            ctx.fillStyle = mi === 1 ? T.red : '#f2f2f0';
            ctx.beginPath(); ctx.arc(mx, -r * 0.42, r * 0.22, 0, U.TAU); ctx.fill();
          }
          ctx.fillStyle = T.red;
          ctx.fillRect(-r * 0.95, r * 0.72, r * 1.9, r * 0.2);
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
    /* A slow diagonal drift behind the sticker plus a bloc marching along the
       bottom -- movement so the title reads as alive rather than a still. */
    drawTitleBackdrop: function (ctx, g) {
      var t = g.time;

      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, 420, 720); ctx.clip();

      /* drifting hazard stripes */
      ctx.globalAlpha = 0.05;
      ctx.strokeStyle = '#f2f2f0';
      ctx.lineWidth = 26;
      var off = (t * 14) % 92;
      for (var i = -1; i < 12; i++) {
        var x = -140 + i * 92 + off;
        ctx.beginPath();
        ctx.moveTo(x, -40);
        ctx.lineTo(x + 300, 760);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      /* the bloc, marching */
      var n = 11;
      for (var k = 0; k < n; k++) {
        var phase = k * 0.7;
        var bx = ((t * 17 + k * 46) % 500) - 40;
        var by = 704 + Math.sin(t * 3 + phase) * 1.4;
        var lift = Math.abs(Math.sin(t * 3 + phase));
        ctx.globalAlpha = 0.20 + (k % 3) * 0.05;
        ctx.fillStyle = '#000000';
        /* body */
        U.roundRect(ctx, bx - 5, by - 22, 10, 22, 3); ctx.fill();
        /* head */
        ctx.beginPath(); ctx.arc(bx, by - 27, 4.4, 0, U.TAU); ctx.fill();
        /* legs, alternating */
        ctx.fillRect(bx - 4, by, 3, 6 - lift * 2);
        ctx.fillRect(bx + 1, by, 3, 4 + lift * 2);
        /* every third one carries a flag */
        if (k % 3 === 0) {
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(bx + 5, by - 20); ctx.lineTo(bx + 8, by - 38); ctx.stroke();
          ctx.fillStyle = k % 2 ? T.red : '#000000';
          ctx.globalAlpha = 0.30;
          ctx.beginPath();
          ctx.moveTo(bx + 8, by - 38);
          ctx.lineTo(bx + 24 + Math.sin(t * 2.4 + phase) * 3, by - 35);
          ctx.lineTo(bx + 23, by - 27);
          ctx.lineTo(bx + 7, by - 29);
          ctx.closePath(); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    },

    drawTitle: function (ctx, g, view) {
      /* design space 420 x 720, letterboxed into the viewport */
      var s = Math.min(view.w / 420, view.h / 720);
      ctx.save();
      ctx.translate(view.w * 0.5, view.h * 0.5);
      ctx.scale(s, s);
      ctx.translate(-210, -360);

      this.drawTitleBackdrop(ctx, g);

      /* the sticker */
      ctx.save();
      ctx.translate(210, 250 + Math.sin(g.time * 1.6) * 3);
      ctx.rotate(-0.045 + Math.sin(g.time * 1.1) * 0.008);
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
        /* text column: shrink to fit rather than run off the card -- the
           longest descriptions are wider than a phone in portrait */
        var tw = c.x + c.w - 14 - tx;
        ctx.fillStyle = '#f2f2f0';
        fitFont(ctx, card.name, tw, 16, 800);
        ctx.fillText(card.name, tx, c.y + 28);
        ctx.fillStyle = T.red;
        ctx.font = font(11, 800);
        if (card.sub) ctx.fillText(card.sub.toUpperCase(), tx, c.y + 44);
        ctx.fillStyle = 'rgba(242,242,240,0.7)';
        fitFont(ctx, card.desc, tw, 12, 600);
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

      var tall = g.ended === 'victory';
      this.drawThreeArrows(ctx, 0, tall ? -34 : -20, tall ? 30 : 40, '#f2f2f0');

      /* Every row here is read straight off the run's own counters. The
         victory sheet just shows more of them -- nothing is invented. */
      var rows = [
        ['SURVIVED', U.fmtTime(g.elapsed)],
        ['KILLS', String(g.kills)],
        ['LEVEL', String(g.level)]
      ];
      if (g.ended === 'victory') {
        rows.push(['DISTRICTS', g.stagesCleared + ' / ' + CONFIG.stages.length]);
        rows.push(['BOSSES DOWN', String(g.bossesKilled)]);
        rows.push(['ELITES', String(g.elitesKilled)]);
        rows.push(['CHESTS', String(g.chestsOpened)]);
        rows.push(['EVOLUTIONS', String(g.evolutions.length)]);
        rows.push(['WON OVER', String(g.won)]);
        rows.push(['DAMAGE TAKEN', String(Math.round(g.damageTaken))]);
      } else {
        rows.push(['DISTRICT', (g.stageIndex + 1) + ' / ' + CONFIG.stages.length]);
        if (g.bossesKilled) rows.push(['BOSSES DOWN', String(g.bossesKilled)]);
      }
      /* the sheet gets taller with a win, so tighten the spacing to match */
      var step = rows.length > 6 ? 21 : 26;
      var top0 = rows.length > 6 ? 46 : 55;

      /* a sheet to print the numbers on -- gold for a win, red for a death */
      var win = g.ended === 'victory';
      var padT = 34, padB = 14;
      /* rows span (n-1) steps, not n -- the last baseline is the bottom */
      var cardY = top0 - padT, cardH = (rows.length - 1) * step + padT + padB + 6;
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      U.roundRect(ctx, -172, cardY, 344, cardH, 8); ctx.fill();
      ctx.strokeStyle = win ? 'rgba(240,212,58,0.55)' : 'rgba(208,32,42,0.55)';
      ctx.lineWidth = 2;
      U.roundRect(ctx, -172, cardY, 344, cardH, 8); ctx.stroke();
      /* header rule with the sheet's own label */
      ctx.textAlign = 'center';
      ctx.fillStyle = win ? 'rgba(240,212,58,0.85)' : 'rgba(242,242,240,0.45)';
      ctx.font = font(10, 800);
      ctx.fillText(win ? 'RUN REPORT' : 'HOW FAR YOU GOT', 0, cardY + 15);
      ctx.strokeStyle = 'rgba(242,242,240,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-150, cardY + 23); ctx.lineTo(150, cardY + 23); ctx.stroke();

      ctx.font = font(rows.length > 6 ? 13 : 15, 800);
      for (var i = 0; i < rows.length; i++) {
        var y = top0 + i * step;
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(242,242,240,0.5)';
        ctx.fillText(rows[i][0], -12, y);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#f2f2f0';
        ctx.fillText(rows[i][1], 12, y);
      }
      var endY = cardY + cardH;

      /* the weapons that did it, named, on a win -- below the sheet, not in it */
      if (win && g.weapons.length) {
        var wn = [];
        for (var wi = 0; wi < g.weapons.length; wi++) {
          wn.push(g.weapons[wi].name + ' ' + g.weapons[wi].level);
        }
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(242,242,240,0.42)';
        fitFont(ctx, wn.join('  \u00b7  '), 384, 11, 700);
        ctx.fillText(wn.join('  \u00b7  '), 0, endY + 16);
        endY += 16;
      }

      ctx.textAlign = 'center';
      var blink = 0.5 + 0.5 * Math.sin(g.time * 5);
      ctx.globalAlpha = g.autoplay ? 0.6 : blink;
      ctx.fillStyle = '#f2f2f0';
      var again = g.autoplay ? 'RESTARTING…' : 'PRESS SPACE OR TAP TO GO AGAIN';
      fitFont(ctx, again, 384, 16, 800);
      ctx.fillText(again, 0, Math.max(165, endY + 30));
      ctx.globalAlpha = 1;
      ctx.restore();
    }
  };

  Render.font = font;
  root.Render = Render;
})(window);
