/* Antifa Survivors - canvas-primitive sprite drawing.
 * No images anywhere. Every draw fn takes (ctx, e, t) and paints centred on 0,0
 * with the caller having already translated/scaled.
 */
(function (global) {
  'use strict';

  var C = CONFIG.ui.colors;

  function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, U.TAU); ctx.fill(); }
  function strokeCircle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, U.TAU); ctx.stroke(); }
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ---------------------------------------------------------------- shadow */
  function shadow(ctx, r) {
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.85, r * 0.95, r * 0.38, 0, 0, U.TAU);
    ctx.fill();
  }

  /* --------------------------------------------------------------- player
   * Masked black-bloc figure: hood, scarf over the face, red accent.
   * `e.face` is the facing angle; `e.bob` a walk cycle phase.
   */
  function drawPlayer(ctx, e, t) {
    var r = e.radius;
    shadow(ctx, r);

    var lean = Math.cos(e.face) * 0.14;
    var bob = Math.sin(e.bob * 9) * (e.moving ? 1.4 : 0.35);

    ctx.save();
    ctx.translate(0, bob);
    ctx.rotate(lean * 0.25);

    // legs
    ctx.strokeStyle = '#101014';
    ctx.lineWidth = r * 0.36;
    ctx.lineCap = 'round';
    var stride = Math.sin(e.bob * 9) * r * 0.45 * (e.moving ? 1 : 0.15);
    ctx.beginPath();
    ctx.moveTo(-r * 0.22, r * 0.25); ctx.lineTo(-r * 0.28 + stride, r * 0.92);
    ctx.moveTo(r * 0.22, r * 0.25); ctx.lineTo(r * 0.28 - stride, r * 0.92);
    ctx.stroke();

    // boots
    ctx.strokeStyle = '#2b2b33';
    ctx.lineWidth = r * 0.30;
    ctx.beginPath();
    ctx.moveTo(-r * 0.28 + stride, r * 0.92); ctx.lineTo(-r * 0.30 + stride, r * 1.02);
    ctx.moveTo(r * 0.28 - stride, r * 0.92); ctx.lineTo(r * 0.30 - stride, r * 1.02);
    ctx.stroke();

    // body / hoodie
    ctx.fillStyle = '#191920';
    rr(ctx, -r * 0.62, -r * 0.30, r * 1.24, r * 0.95, r * 0.32);
    ctx.fill();

    // red armband
    ctx.fillStyle = C.red;
    rr(ctx, r * 0.30, -r * 0.16, r * 0.30, r * 0.34, r * 0.08);
    ctx.fill();

    // arms
    ctx.strokeStyle = '#15151b';
    ctx.lineWidth = r * 0.28;
    ctx.beginPath();
    ctx.moveTo(-r * 0.55, -r * 0.14); ctx.lineTo(-r * 0.78, r * 0.30 - stride * 0.5);
    ctx.moveTo(r * 0.55, -r * 0.14); ctx.lineTo(r * 0.80, r * 0.26 + stride * 0.5);
    ctx.stroke();

    // hood (behind head)
    ctx.fillStyle = '#101015';
    circle(ctx, 0, -r * 0.52, r * 0.62);

    // face patch (masked - dark with a scarf)
    ctx.fillStyle = '#2a2a33';
    circle(ctx, 0, -r * 0.50, r * 0.44);

    // scarf across the lower face
    ctx.fillStyle = C.red;
    ctx.save();
    ctx.beginPath(); ctx.arc(0, -r * 0.50, r * 0.44, 0, U.TAU); ctx.clip();
    ctx.fillRect(-r * 0.5, -r * 0.50, r, r * 0.5);
    ctx.restore();

    // eyes - a slit
    ctx.fillStyle = '#e9e9ee';
    ctx.fillRect(-r * 0.28, -r * 0.62, r * 0.20, r * 0.10);
    ctx.fillRect(r * 0.08, -r * 0.62, r * 0.20, r * 0.10);

    // hood rim
    ctx.strokeStyle = '#26262f';
    ctx.lineWidth = r * 0.13;
    ctx.beginPath();
    ctx.arc(0, -r * 0.52, r * 0.60, Math.PI * 0.86, Math.PI * 2.14);
    ctx.stroke();

    ctx.restore();
  }

  /* ---------------------------------------------------------------- goon
   * Skinhead goon: shaved head, bomber jacket in party blue, boots.
   */
  function drawGoon(ctx, e, t) {
    var r = e.radius;
    shadow(ctx, r);

    var bob = Math.sin((t * 8) + e.phase) * 1.2;
    ctx.save();
    ctx.translate(0, bob);

    // legs
    ctx.strokeStyle = '#23232b';
    ctx.lineWidth = r * 0.34; ctx.lineCap = 'round';
    var stride = Math.sin(t * 8 + e.phase) * r * 0.4;
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, r * 0.25); ctx.lineTo(-r * 0.26 + stride, r * 0.9);
    ctx.moveTo(r * 0.2, r * 0.25); ctx.lineTo(r * 0.26 - stride, r * 0.9);
    ctx.stroke();
    // ox-blood boots
    ctx.strokeStyle = '#6b2b1e';
    ctx.lineWidth = r * 0.28;
    ctx.beginPath();
    ctx.moveTo(-r * 0.26 + stride, r * 0.88); ctx.lineTo(-r * 0.28 + stride, r * 1.0);
    ctx.moveTo(r * 0.26 - stride, r * 0.88); ctx.lineTo(r * 0.28 - stride, r * 1.0);
    ctx.stroke();

    // bomber jacket
    ctx.fillStyle = e.color || C.blue;
    rr(ctx, -r * 0.60, -r * 0.28, r * 1.20, r * 0.90, r * 0.26);
    ctx.fill();
    // jacket highlight + zip
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = Math.max(1, r * 0.09);
    ctx.beginPath(); ctx.moveTo(0, -r * 0.24); ctx.lineTo(0, r * 0.54); ctx.stroke();

    // arms
    ctx.strokeStyle = e.color || C.blue;
    ctx.lineWidth = r * 0.26;
    ctx.beginPath();
    ctx.moveTo(-r * 0.54, -r * 0.10); ctx.lineTo(-r * 0.80, r * 0.28 - stride * 0.5);
    ctx.moveTo(r * 0.54, -r * 0.10); ctx.lineTo(r * 0.80, r * 0.24 + stride * 0.5);
    ctx.stroke();
    // fists
    ctx.fillStyle = '#d9a583';
    circle(ctx, -r * 0.82, r * 0.30 - stride * 0.5, r * 0.15);
    circle(ctx, r * 0.82, r * 0.26 + stride * 0.5, r * 0.15);

    // shaved head
    ctx.fillStyle = '#d9a583';
    circle(ctx, 0, -r * 0.55, r * 0.42);
    // scalp shade
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath();
    ctx.arc(0, -r * 0.55, r * 0.42, Math.PI, U.TAU);
    ctx.fill();
    // scowl
    ctx.strokeStyle = '#5a3a2c';
    ctx.lineWidth = Math.max(1, r * 0.10);
    ctx.beginPath();
    ctx.moveTo(-r * 0.24, -r * 0.66); ctx.lineTo(-r * 0.06, -r * 0.60);
    ctx.moveTo(r * 0.24, -r * 0.66); ctx.lineTo(r * 0.06, -r * 0.60);
    ctx.stroke();

    ctx.restore();
  }

  /* ---------------------------------------------------------- torchbearer
   * Slow marcher, hooded coat, carrying a lit torch. Torchlight is the point:
   * the formation reads as a night march.
   */
  function drawTorchbearer(ctx, e, t) {
    var r = e.radius;
    var flick = 0.72 + Math.sin(t * 14 + e.phase) * 0.14 + Math.sin(t * 31 + e.phase * 2) * 0.08;

    /* Pooled torchlight. A large additive-composited fill is the single most
     * expensive thing any sprite does, so it is skipped when the field is
     * dense - at 150+ bodies nobody can see individual glows anyway, and
     * keeping them costs a third of the frame budget. */
    if (!SPRITES.lowFx) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var glowR = r * 4.2;
      ctx.scale(flick, flick);
      ctx.fillStyle = U.radialGrad(ctx, 'torch', glowR, { list: [
        [0, 'rgba(255,150,50,0.20)'],
        [1, 'rgba(255,120,30,0)']
      ] });
      ctx.beginPath(); ctx.arc(0, 0, glowR, 0, U.TAU); ctx.fill();
      ctx.restore();
    }

    shadow(ctx, r);

    var stride = Math.sin(t * 3.2 + e.phase) * r * 0.34;
    ctx.save();
    ctx.translate(0, Math.abs(Math.sin(t * 3.2 + e.phase)) * -1.1);

    // legs
    ctx.strokeStyle = '#1b1b22';
    ctx.lineWidth = r * 0.32; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.18, r * 0.28); ctx.lineTo(-r * 0.24 + stride, r * 0.92);
    ctx.moveTo(r * 0.18, r * 0.28); ctx.lineTo(r * 0.24 - stride, r * 0.92);
    ctx.stroke();

    // long coat
    ctx.fillStyle = e.color || '#2a4f7c';
    ctx.beginPath();
    ctx.moveTo(-r * 0.58, -r * 0.28);
    ctx.lineTo(r * 0.58, -r * 0.28);
    ctx.lineTo(r * 0.70, r * 0.72);
    ctx.lineTo(-r * 0.70, r * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.30)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -r * 0.26); ctx.lineTo(0, r * 0.70); ctx.stroke();

    // torch arm, raised
    ctx.strokeStyle = e.color || '#2a4f7c';
    ctx.lineWidth = r * 0.24;
    ctx.beginPath();
    ctx.moveTo(r * 0.5, -r * 0.16); ctx.lineTo(r * 0.86, -r * 0.72);
    ctx.stroke();

    // torch shaft
    ctx.strokeStyle = '#6b4a2c';
    ctx.lineWidth = r * 0.17;
    ctx.beginPath();
    ctx.moveTo(r * 0.86, -r * 0.62); ctx.lineTo(r * 1.02, -r * 1.55);
    ctx.stroke();

    // flame
    ctx.save();
    ctx.translate(r * 1.04, -r * 1.66);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255,90,20,0.75)';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.34 * flick, r * 0.58 * flick, Math.sin(t * 9 + e.phase) * 0.2, 0, U.TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,205,90,0.9)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.07, r * 0.18 * flick, r * 0.32 * flick, 0, 0, U.TAU);
    ctx.fill();
    ctx.restore();

    // hood, face in shadow
    ctx.fillStyle = '#1e2733';
    circle(ctx, 0, -r * 0.54, r * 0.42);
    ctx.fillStyle = '#0c0f14';
    circle(ctx, 0, -r * 0.50, r * 0.30);
    // eyes catching the torchlight
    ctx.fillStyle = 'rgba(255,170,80,' + (0.5 + flick * 0.4).toFixed(2) + ')';
    ctx.fillRect(-r * 0.19, -r * 0.56, r * 0.13, r * 0.07);
    ctx.fillRect(r * 0.06, -r * 0.56, r * 0.13, r * 0.07);

    ctx.restore();
  }

  /* ------------------------------------------------------------------ troll
   * Tiny, hunched, jittery. Phone glow on the face - the online agitator who
   * only exists in a swarm.
   */
  function drawTroll(ctx, e, t) {
    var r = e.radius;
    shadow(ctx, r * 0.9);

    var jitter = Math.sin(t * 22 + e.phase) * r * 0.10;
    ctx.save();
    ctx.translate(jitter, Math.sin(t * 17 + e.phase) * r * 0.12);

    // stubby legs
    ctx.strokeStyle = '#22222a';
    ctx.lineWidth = r * 0.34; ctx.lineCap = 'round';
    var st = Math.sin(t * 16 + e.phase) * r * 0.34;
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, r * 0.34); ctx.lineTo(-r * 0.26 + st, r * 0.86);
    ctx.moveTo(r * 0.2, r * 0.34); ctx.lineTo(r * 0.26 - st, r * 0.86);
    ctx.stroke();

    // hunched body, hoodie
    ctx.fillStyle = e.color || '#3b6ea8';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.10, r * 0.62, r * 0.52, 0, 0, U.TAU);
    ctx.fill();

    // oversized head
    ctx.fillStyle = '#dcae8b';
    circle(ctx, 0, -r * 0.52, r * 0.56);
    // hood over the crown
    ctx.fillStyle = e.color || '#3b6ea8';
    ctx.beginPath();
    ctx.arc(0, -r * 0.52, r * 0.58, Math.PI * 1.02, Math.PI * 1.98);
    ctx.closePath();
    ctx.fill();

    // phone glow washing the face from below
    if (!SPRITES.lowFx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(0, -r * 0.22);
    ctx.fillStyle = U.radialGrad(ctx, 'phoneglow', r * 0.85, { list: [
      [0, 'rgba(120,190,255,0.42)'],
      [1, 'rgba(120,190,255,0)']
    ] });
    ctx.beginPath(); ctx.arc(0, 0, r * 0.85, 0, U.TAU); ctx.fill();
    ctx.restore();
    }

    // the phone itself
    ctx.fillStyle = '#cfe6ff';
    ctx.fillRect(-r * 0.16, -r * 0.10, r * 0.32, r * 0.22);
    ctx.strokeStyle = '#20242c';
    ctx.lineWidth = 1;
    ctx.strokeRect(-r * 0.16, -r * 0.10, r * 0.32, r * 0.22);

    // sneering little face
    ctx.fillStyle = '#2a2018';
    ctx.fillRect(-r * 0.26, -r * 0.62, r * 0.17, r * 0.09);
    ctx.fillRect(r * 0.09, -r * 0.62, r * 0.17, r * 0.09);
    ctx.strokeStyle = '#5a3a2c';
    ctx.lineWidth = Math.max(1, r * 0.10);
    ctx.beginPath();
    ctx.arc(0, -r * 0.30, r * 0.20, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    ctx.restore();
  }

  /* ------------------------------------------------------------------- suit
   * The respectable face: blue suit, tie, briefcase. Never throws a punch;
   * stands behind the line and makes everyone around it worse.
   */
  function drawSuit(ctx, e, t) {
    var r = e.radius;

    // authority aura: a slow rotating ring showing who it is buffing
    if (e.buffed > 0) {
      ctx.save();
      var R = (e.def.buffRadius || 150);
      if (!SPRITES.lowFx) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = U.radialGrad(ctx, 'suitaura', R, { inner: 0.35, list: [
          [0, 'rgba(70,120,200,0)'],
          [0.8, 'rgba(80,140,220,0.055)'],
          [1, 'rgba(90,150,230,0)']
        ] });
        ctx.beginPath(); ctx.arc(0, 0, R, 0, U.TAU); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.strokeStyle = 'rgba(120,175,240,0.16)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([10, 12]);
      ctx.lineDashOffset = -t * 22;
      ctx.beginPath(); ctx.arc(0, 0, R, 0, U.TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    shadow(ctx, r);
    ctx.save();
    ctx.translate(0, Math.sin(t * 2.2 + e.phase) * 0.8);

    // trousers
    ctx.strokeStyle = '#1e2c40';
    ctx.lineWidth = r * 0.30; ctx.lineCap = 'round';
    var st = Math.sin(t * 3.4 + e.phase) * r * 0.24;
    ctx.beginPath();
    ctx.moveTo(-r * 0.18, r * 0.28); ctx.lineTo(-r * 0.22 + st, r * 0.92);
    ctx.moveTo(r * 0.18, r * 0.28); ctx.lineTo(r * 0.22 - st, r * 0.92);
    ctx.stroke();
    // shoes
    ctx.strokeStyle = '#0f1218';
    ctx.lineWidth = r * 0.22;
    ctx.beginPath();
    ctx.moveTo(-r * 0.22 + st, r * 0.92); ctx.lineTo(-r * 0.30 + st, r * 0.99);
    ctx.moveTo(r * 0.22 - st, r * 0.92); ctx.lineTo(r * 0.30 - st, r * 0.99);
    ctx.stroke();

    // suit jacket, party blue
    ctx.fillStyle = e.color || '#28518c';
    rr(ctx, -r * 0.62, -r * 0.26, r * 1.24, r * 0.92, r * 0.16);
    ctx.fill();
    // white shirt V
    ctx.fillStyle = '#e8ecf2';
    ctx.beginPath();
    ctx.moveTo(-r * 0.20, -r * 0.26);
    ctx.lineTo(r * 0.20, -r * 0.26);
    ctx.lineTo(0, r * 0.36);
    ctx.closePath();
    ctx.fill();
    // tie
    ctx.fillStyle = '#8f1f26';
    ctx.beginPath();
    ctx.moveTo(-r * 0.07, -r * 0.22);
    ctx.lineTo(r * 0.07, -r * 0.22);
    ctx.lineTo(r * 0.05, r * 0.30);
    ctx.lineTo(0, r * 0.40);
    ctx.lineTo(-r * 0.05, r * 0.30);
    ctx.closePath();
    ctx.fill();
    // lapels
    ctx.strokeStyle = '#1d3f70';
    ctx.lineWidth = Math.max(1, r * 0.07);
    ctx.beginPath();
    ctx.moveTo(-r * 0.22, -r * 0.24); ctx.lineTo(-r * 0.05, r * 0.20);
    ctx.moveTo(r * 0.22, -r * 0.24); ctx.lineTo(r * 0.05, r * 0.20);
    ctx.stroke();

    // arms
    ctx.strokeStyle = e.color || '#28518c';
    ctx.lineWidth = r * 0.24;
    ctx.beginPath();
    ctx.moveTo(-r * 0.56, -r * 0.10); ctx.lineTo(-r * 0.74, r * 0.42);
    ctx.moveTo(r * 0.56, -r * 0.10); ctx.lineTo(r * 0.72, r * 0.36);
    ctx.stroke();

    // briefcase
    ctx.fillStyle = '#3a2b1e';
    rr(ctx, -r * 0.95, r * 0.40, r * 0.46, r * 0.36, r * 0.05);
    ctx.fill();
    ctx.strokeStyle = '#6b533a'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(-r * 0.72, r * 0.40, r * 0.10, Math.PI, 0);
    ctx.stroke();

    // head, neat side-part
    ctx.fillStyle = '#dcb08c';
    circle(ctx, 0, -r * 0.56, r * 0.40);
    ctx.fillStyle = '#4a4038';
    ctx.beginPath();
    ctx.arc(0, -r * 0.58, r * 0.41, Math.PI * 1.04, Math.PI * 2.0);
    ctx.closePath();
    ctx.fill();
    // glasses
    ctx.strokeStyle = '#20242c';
    ctx.lineWidth = Math.max(1, r * 0.07);
    ctx.beginPath();
    ctx.arc(-r * 0.15, -r * 0.56, r * 0.13, 0, U.TAU);
    ctx.arc(r * 0.15, -r * 0.56, r * 0.13, 0, U.TAU);
    ctx.moveTo(-r * 0.02, -r * 0.56); ctx.lineTo(r * 0.02, -r * 0.56);
    ctx.stroke();

    ctx.restore();
  }

  /* ---------------------------------------------------------- propagandist
   * Ranged. Camera-phone and a stack of leaflets; throws smears, not fists.
   * Flashes white just before it fires, so the shot is telegraphed.
   */
  function drawPropagandist(ctx, e, t) {
    var r = e.radius;
    shadow(ctx, r);
    ctx.save();

    // telegraph flash before firing
    if (e.telegraph > 0) {
      e.telegraph -= 1 / 60;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(220,235,255,' + (0.35 * U.clamp(e.telegraph / 0.32, 0, 1)).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(0, -r * 0.3, r * 1.9, 0, U.TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    var st = Math.sin(t * 4 + e.phase) * r * 0.26;
    // legs
    ctx.strokeStyle = '#232833';
    ctx.lineWidth = r * 0.28; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.18, r * 0.28); ctx.lineTo(-r * 0.22 + st, r * 0.90);
    ctx.moveTo(r * 0.18, r * 0.28); ctx.lineTo(r * 0.22 - st, r * 0.90);
    ctx.stroke();

    // gilet / press vest
    ctx.fillStyle = e.color || '#3d74b8';
    rr(ctx, -r * 0.56, -r * 0.26, r * 1.12, r * 0.86, r * 0.14);
    ctx.fill();
    // hi-vis stripe
    ctx.fillStyle = 'rgba(230,220,120,0.75)';
    ctx.fillRect(-r * 0.56, r * 0.10, r * 1.12, r * 0.14);

    // arm holding a phone up
    ctx.strokeStyle = e.color || '#3d74b8';
    ctx.lineWidth = r * 0.22;
    ctx.beginPath();
    ctx.moveTo(r * 0.5, -r * 0.14); ctx.lineTo(r * 0.78, -r * 0.60);
    ctx.stroke();
    // phone, screen toward the player
    ctx.save();
    ctx.translate(r * 0.82, -r * 0.72);
    ctx.rotate(0.3);
    ctx.fillStyle = '#15181e';
    ctx.fillRect(-r * 0.16, -r * 0.26, r * 0.32, r * 0.52);
    ctx.fillStyle = e.telegraph > 0 ? '#ffffff' : '#7fb6ff';
    ctx.fillRect(-r * 0.12, -r * 0.22, r * 0.24, r * 0.44);
    ctx.restore();

    // leaflets under the other arm
    ctx.save();
    ctx.translate(-r * 0.72, r * 0.24);
    ctx.rotate(-0.35);
    for (var i = 0; i < 3; i++) {
      ctx.fillStyle = i === 0 ? '#e8e4da' : 'rgba(230,226,216,0.75)';
      ctx.fillRect(-r * 0.20, -r * 0.24 + i * r * 0.09, r * 0.40, r * 0.46);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.8;
      ctx.strokeRect(-r * 0.20, -r * 0.24 + i * r * 0.09, r * 0.40, r * 0.46);
    }
    ctx.restore();

    // head with a cap
    ctx.fillStyle = '#d9a583';
    circle(ctx, 0, -r * 0.54, r * 0.38);
    ctx.fillStyle = '#22304a';
    ctx.beginPath();
    ctx.arc(0, -r * 0.56, r * 0.40, Math.PI, U.TAU);
    ctx.closePath(); ctx.fill();
    ctx.fillRect(-r * 0.42, -r * 0.60, r * 0.52, r * 0.10);   // peak

    ctx.restore();
  }

  /* ----------------------------------------------------------------- kettle
   * A blockade: riot shields locked together, helmet, no face. It is scenery
   * with hit points - the point is that you cannot walk through it.
   */
  function drawKettle(ctx, e, t) {
    var r = e.radius;
    shadow(ctx, r * 1.1);

    ctx.save();
    // solid body, barely animated: it is a wall
    var sway = Math.sin(t * 1.4 + e.phase) * r * 0.03;
    ctx.translate(sway, 0);

    // boots and legs, planted wide
    ctx.strokeStyle = '#1a1d24';
    ctx.lineWidth = r * 0.30; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.30, r * 0.30); ctx.lineTo(-r * 0.42, r * 0.94);
    ctx.moveTo(r * 0.30, r * 0.30); ctx.lineTo(r * 0.42, r * 0.94);
    ctx.stroke();

    // torso armour
    ctx.fillStyle = '#2c313c';
    rr(ctx, -r * 0.60, -r * 0.30, r * 1.20, r * 0.86, r * 0.14);
    ctx.fill();
    ctx.strokeStyle = '#454c5c'; ctx.lineWidth = 1.2;
    rr(ctx, -r * 0.60, -r * 0.30, r * 1.20, r * 0.86, r * 0.14);
    ctx.stroke();

    // helmet with a visor
    ctx.fillStyle = '#343a47';
    circle(ctx, 0, -r * 0.56, r * 0.42);
    ctx.fillStyle = 'rgba(140,170,200,0.45)';
    ctx.beginPath();
    ctx.arc(0, -r * 0.52, r * 0.34, Math.PI * 0.10, Math.PI * 0.90);
    ctx.closePath();
    ctx.fill();

    // the shield, facing the player
    ctx.save();
    ctx.rotate((e.shieldAngle || 0) + Math.PI / 2);
    var sw = r * 1.5, sh = r * 0.42;
    ctx.fillStyle = 'rgba(150,165,185,0.30)';
    rr(ctx, -sw / 2, -r * 1.30, sw, sh + r * 0.9, r * 0.12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(200,214,230,0.65)';
    ctx.lineWidth = 2;
    rr(ctx, -sw / 2, -r * 1.30, sw, sh + r * 0.9, r * 0.12);
    ctx.stroke();
    // reinforcing bars
    ctx.strokeStyle = 'rgba(200,214,230,0.30)';
    ctx.lineWidth = 1.2;
    for (var i = 1; i < 3; i++) {
      var yy = -r * 1.30 + (sh + r * 0.9) * (i / 3);
      ctx.beginPath(); ctx.moveTo(-sw / 2, yy); ctx.lineTo(sw / 2, yy); ctx.stroke();
    }
    ctx.restore();

    ctx.restore();
  }

  /* ============================================================= NEUTRALS
   *
   * ONE function draws every neutral. A hidden Nipster is drawn by this exact
   * function from this exact data - there is deliberately no branch on
   * `hiddenNipster` anywhere in here, because the moment there is one, the
   * disguise is a lie. Variety comes from per-entity `tone` and `garb` seeds
   * that hidden and ordinary neutrals draw from identically.
   */
  var CIV_TONES = ['#e0b48f', '#c98f66', '#8d5a3b', '#f0d0b0', '#6f4529'];
  var CIV_GARB = [
    { coat: '#6f7480', trim: '#565b66' },
    { coat: '#7d6a56', trim: '#5f5043' },
    { coat: '#5c6b74', trim: '#47535a' },
    { coat: '#8a7f6b', trim: '#6b6255' },
    { coat: '#6b6f7d', trim: '#525663' },
    { coat: '#7a6d78', trim: '#5d525b' }
  ];

  function drawBystander(ctx, e, t) {
    var r = e.radius;
    var garb = CIV_GARB[e.garb % CIV_GARB.length];
    var tone = CIV_TONES[e.tone % CIV_TONES.length];
    shadow(ctx, r);

    var walking = Math.hypot(e.vx || 0, e.vy || 0) > 8;
    var cadence = walking ? 5.5 : 1.2;
    var st = Math.sin(t * cadence + e.phase) * r * (walking ? 0.30 : 0.06);
    ctx.save();
    ctx.translate(0, Math.abs(Math.sin(t * cadence + e.phase)) * (walking ? -1.0 : -0.2));

    // legs
    ctx.strokeStyle = '#3a3f4a';
    ctx.lineWidth = r * 0.28; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.17, r * 0.28); ctx.lineTo(-r * 0.21 + st, r * 0.90);
    ctx.moveTo(r * 0.17, r * 0.28); ctx.lineTo(r * 0.21 - st, r * 0.90);
    ctx.stroke();

    // everyday coat
    ctx.fillStyle = garb.coat;
    rr(ctx, -r * 0.54, -r * 0.26, r * 1.08, r * 0.84, r * 0.20);
    ctx.fill();
    ctx.fillStyle = garb.trim;
    ctx.fillRect(-r * 0.54, r * 0.30, r * 1.08, r * 0.12);

    // arms
    ctx.strokeStyle = garb.coat;
    ctx.lineWidth = r * 0.22;
    ctx.beginPath();
    ctx.moveTo(-r * 0.50, -r * 0.08); ctx.lineTo(-r * 0.66, r * 0.34 - st * 0.4);
    ctx.moveTo(r * 0.50, -r * 0.08); ctx.lineTo(r * 0.66, r * 0.30 + st * 0.4);
    ctx.stroke();

    // head
    ctx.fillStyle = tone;
    circle(ctx, 0, -r * 0.52, r * 0.38);
    // hair, keyed off the same garb seed
    ctx.fillStyle = ['#2b2119', '#4a3a28', '#6b5a43', '#1c1a18', '#8a7a5f', '#3a2f42'][e.garb % 6];
    ctx.beginPath();
    ctx.arc(0, -r * 0.54, r * 0.39, Math.PI * 1.02, Math.PI * 1.98);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  /* ---------------------------------------------------------- nipster
   * REVEALED only. Bomber jacket over the same civilian silhouette, the
   * subcultural crossover made literal: the haircut and the boots, worn with
   * ordinary clothes. Flashes on reveal so the moment is legible.
   */
  function drawNipster(ctx, e, t) {
    var r = e.radius;

    if (e.revealFlash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var f = U.clamp(e.revealFlash / 0.6, 0, 1);
      ctx.fillStyle = 'rgba(120,180,255,' + (f * 0.5).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(0, -r * 0.3, r * (2.2 + (1 - f) * 3), 0, U.TAU); ctx.fill();
      ctx.restore();
    }

    shadow(ctx, r);
    var st = Math.sin(t * 9 + e.phase) * r * 0.34;
    ctx.save();
    ctx.translate(0, Math.abs(Math.sin(t * 9 + e.phase)) * -1.4);

    // rolled jeans and boots
    ctx.strokeStyle = '#2f3a4a';
    ctx.lineWidth = r * 0.28; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.17, r * 0.28); ctx.lineTo(-r * 0.21 + st, r * 0.84);
    ctx.moveTo(r * 0.17, r * 0.28); ctx.lineTo(r * 0.21 - st, r * 0.84);
    ctx.stroke();
    ctx.strokeStyle = '#151820';
    ctx.lineWidth = r * 0.26;
    ctx.beginPath();
    ctx.moveTo(-r * 0.21 + st, r * 0.84); ctx.lineTo(-r * 0.24 + st, r * 0.98);
    ctx.moveTo(r * 0.21 - st, r * 0.84); ctx.lineTo(r * 0.24 - st, r * 0.98);
    ctx.stroke();

    // bomber over a hoodie: the crossover look
    ctx.fillStyle = '#4a5462';
    rr(ctx, -r * 0.56, -r * 0.30, r * 1.12, r * 0.60, r * 0.18);
    ctx.fill();
    ctx.fillStyle = e.color || '#3b6ea8';
    rr(ctx, -r * 0.58, -r * 0.24, r * 1.16, r * 0.78, r * 0.20);
    ctx.fill();
    // party-blue armband, only visible now
    ctx.fillStyle = '#1f4f88';
    ctx.fillRect(r * 0.26, -r * 0.14, r * 0.30, r * 0.28);

    // arms
    ctx.strokeStyle = e.color || '#3b6ea8';
    ctx.lineWidth = r * 0.23;
    ctx.beginPath();
    ctx.moveTo(-r * 0.52, -r * 0.08); ctx.lineTo(-r * 0.72, r * 0.34 - st * 0.4);
    ctx.moveTo(r * 0.52, -r * 0.08); ctx.lineTo(r * 0.72, r * 0.30 + st * 0.4);
    ctx.stroke();

    // undercut: shaved sides, longer on top
    ctx.fillStyle = '#dcae8b';
    circle(ctx, 0, -r * 0.54, r * 0.38);
    ctx.fillStyle = '#2b2119';
    ctx.beginPath();
    ctx.arc(0, -r * 0.60, r * 0.36, Math.PI * 1.06, Math.PI * 1.94);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath();
    ctx.arc(0, -r * 0.48, r * 0.37, Math.PI * 1.05, Math.PI * 1.95);
    ctx.closePath(); ctx.fill();
    // narrowed eyes
    ctx.fillStyle = '#2a2018';
    ctx.fillRect(-r * 0.22, -r * 0.56, r * 0.15, r * 0.07);
    ctx.fillRect(r * 0.07, -r * 0.56, r * 0.15, r * 0.07);

    ctx.restore();

    // recruitment tether to whoever it is working on
    if (e.mark && e.convertT > 0) {
      ctx.save();
      var prog = U.clamp(e.convertT / (e.def.convertTime || 3), 0, 1);
      ctx.strokeStyle = 'rgba(120,180,255,' + (0.25 + prog * 0.45).toFixed(3) + ')';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 4]);
      ctx.lineDashOffset = -t * 26;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.4);
      ctx.lineTo(e.mark.x - e.x, e.mark.y - e.y - r * 0.4);
      ctx.stroke();
      ctx.setLineDash([]);
      // progress arc over its head
      ctx.strokeStyle = '#7fb6ff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -r * 1.7, r * 0.5, -Math.PI / 2, -Math.PI / 2 + prog * U.TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  /* ================================================================ ALLIES */

  /* Shared body for allied figures. `opt` carries the colours so the bloc
   * comrade and a convert are the same drawing with a different palette. */
  function allyBody(ctx, e, t, opt) {
    var r = e.radius;
    shadow(ctx, r);

    // ally marker on the ground: how you tell them from the mob at a glance
    ctx.save();
    ctx.strokeStyle = opt.ring;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.9, r * 0.95, r * 0.36, 0, 0, U.TAU);
    ctx.stroke();
    ctx.restore();

    var moving = Math.hypot(e.vx || 0, e.vy || 0) > 12;
    var cadence = moving ? 9 : 2.2;
    var st = Math.sin(t * cadence + e.phase) * r * (moving ? 0.36 : 0.08);
    ctx.save();
    ctx.translate(0, Math.abs(Math.sin(t * cadence + e.phase)) * (moving ? -1.3 : -0.3));

    // legs
    ctx.strokeStyle = '#15161c';
    ctx.lineWidth = r * 0.30; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.18, r * 0.26); ctx.lineTo(-r * 0.23 + st, r * 0.90);
    ctx.moveTo(r * 0.18, r * 0.26); ctx.lineTo(r * 0.23 - st, r * 0.90);
    ctx.stroke();

    // body
    ctx.fillStyle = opt.body;
    rr(ctx, -r * 0.56, -r * 0.28, r * 1.12, r * 0.86, r * 0.24);
    ctx.fill();
    // accent flash
    ctx.fillStyle = opt.accent;
    ctx.fillRect(-r * 0.56, -r * 0.10, r * 1.12, r * 0.20);

    // arms
    ctx.strokeStyle = opt.body;
    ctx.lineWidth = r * 0.23;
    ctx.beginPath();
    ctx.moveTo(-r * 0.50, -r * 0.10); ctx.lineTo(-r * 0.70, r * 0.32 - st * 0.4);
    ctx.moveTo(r * 0.50, -r * 0.10); ctx.lineTo(r * 0.70, r * 0.28 + st * 0.4);
    ctx.stroke();

    // masked head
    ctx.fillStyle = opt.head;
    circle(ctx, 0, -r * 0.52, r * 0.40);
    ctx.fillStyle = opt.accent;
    ctx.save();
    ctx.beginPath(); ctx.arc(0, -r * 0.52, r * 0.40, 0, U.TAU); ctx.clip();
    ctx.fillRect(-r * 0.45, -r * 0.52, r * 0.9, r * 0.45);
    ctx.restore();
    ctx.fillStyle = '#e9e9ee';
    ctx.fillRect(-r * 0.24, -r * 0.62, r * 0.17, r * 0.08);
    ctx.fillRect(r * 0.07, -r * 0.62, r * 0.17, r * 0.08);

    ctx.restore();

    // swing arc when it strikes
    if (e.swing > 0) {
      var k = U.clamp(e.swing / 0.22, 0, 1);
      ctx.save();
      ctx.rotate(e.swingAngle || 0);
      ctx.strokeStyle = 'rgba(255,255,255,' + (k * 0.65).toFixed(3) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, (e.def.range || 44) * 0.9, -0.7 * k, 0.7 * k);
      ctx.stroke();
      ctx.restore();
    }

    // lifetime ring: how long this one has left
    if (!e.permanent && e.maxLife > 0) {
      var frac = U.clamp(e.life / e.maxLife, 0, 1);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, -r * 1.55, r * 0.32, 0, U.TAU); ctx.stroke();
      ctx.strokeStyle = frac > 0.3 ? opt.ring : 'rgba(255,120,120,0.9)';
      ctx.beginPath();
      ctx.arc(0, -r * 1.55, r * 0.32, -Math.PI / 2, -Math.PI / 2 + frac * U.TAU);
      ctx.stroke();
      ctx.restore();
    }

    if (e.flash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255,90,90,' + (e.flash * 2.6).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(0, -r * 0.2, r * 1.1, 0, U.TAU); ctx.fill();
      ctx.restore();
    }
  }

  function drawAllyBloc(ctx, e, t) {
    allyBody(ctx, e, t, {
      body: '#1b1b22', accent: '#e0202a', head: '#2a2a33',
      ring: 'rgba(224,32,42,0.7)'
    });
  }

  function drawAllyConvert(ctx, e, t) {
    allyBody(ctx, e, t, {
      body: '#4a4436', accent: '#e8a13a', head: '#d9a583',
      ring: 'rgba(232,161,58,0.7)'
    });
    // a leaflet still in hand: this one changed its mind
    var r = e.radius;
    ctx.save();
    ctx.translate(r * 0.74, r * 0.30);
    ctx.rotate(Math.sin(t * 3 + e.phase) * 0.3);
    ctx.fillStyle = '#f2ede4';
    ctx.fillRect(-r * 0.16, -r * 0.20, r * 0.32, r * 0.40);
    ctx.fillStyle = '#e0202a';
    ctx.fillRect(-r * 0.11, -r * 0.15, r * 0.22, r * 0.10);
    ctx.restore();
  }

  /* ---------------------------------------------------------------- chest
   * The evolution trigger. When an evolution is actually ready it burns gold
   * and throws sparks, because a player who walks past one loses the build.
   */
  function drawChest(ctx, ch, time, ready) {
    var bob = Math.sin(time * 3 + ch.phase) * 2.5;
    ctx.translate(0, bob);
    var s = ch.radius;

    // ground glow
    ctx.globalAlpha = ready ? 0.5 + Math.sin(time * 5) * 0.2 : 0.25;
    ctx.fillStyle = U.radialGrad(ctx, ready ? 'chestglow' : 'chestglowdim', s * 3.2, {
      inner: 0, list: ready
        ? [[0, 'rgba(255,212,122,0.55)'], [1, 'rgba(255,180,60,0)']]
        : [[0, 'rgba(200,180,140,0.35)'], [1, 'rgba(200,180,140,0)']]
    });
    ctx.beginPath(); ctx.arc(0, s * 0.4, s * 3.2, 0, U.TAU); ctx.fill();
    ctx.globalAlpha = 1;

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(0, s * 0.95, s * 1.1, s * 0.36, 0, 0, U.TAU); ctx.fill();

    // body: a battered supply crate, not a treasure chest
    ctx.fillStyle = '#3c3a34';
    ctx.fillRect(-s, -s * 0.2, s * 2, s * 1.15);
    // lid
    ctx.fillStyle = '#514d45';
    ctx.beginPath();
    ctx.moveTo(-s, -s * 0.2);
    ctx.lineTo(-s * 0.82, -s * 0.85);
    ctx.lineTo(s * 0.82, -s * 0.85);
    ctx.lineTo(s, -s * 0.2);
    ctx.closePath();
    ctx.fill();
    // metal banding
    ctx.strokeStyle = ready ? '#ffd47a' : '#7a7468';
    ctx.lineWidth = 2;
    ctx.strokeRect(-s, -s * 0.2, s * 2, s * 1.15);
    ctx.beginPath();
    ctx.moveTo(-s * 0.4, -s * 0.2); ctx.lineTo(-s * 0.4, s * 0.95);
    ctx.moveTo(s * 0.4, -s * 0.2); ctx.lineTo(s * 0.4, s * 0.95);
    ctx.stroke();
    // latch
    ctx.fillStyle = ready ? '#ffd47a' : '#8d8676';
    ctx.fillRect(-s * 0.16, -s * 0.05, s * 0.32, s * 0.42);

    // a red star stencilled on the lid
    ctx.fillStyle = ready ? '#ff5a4a' : '#8a3a30';
    ctx.beginPath();
    for (var si = 0; si < 10; si++) {
      var sr = (si % 2 === 0) ? s * 0.3 : s * 0.13;
      var sa = -Math.PI / 2 + si * Math.PI / 5;
      var px = Math.cos(sa) * sr, py = -s * 0.52 + Math.sin(sa) * sr * 0.75;
      if (si === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    if (ready) {
      // rising sparks: this one is going to change your build
      for (var i = 0; i < 4; i++) {
        var ph = ((time * 0.9 + i / 4) % 1);
        ctx.globalAlpha = (1 - ph) * 0.85;
        ctx.fillStyle = '#ffe6a8';
        var sx = Math.sin((i * 2.3) + time * 2) * s * 0.8;
        ctx.beginPath();
        ctx.arc(sx, -s * 0.85 - ph * s * 2.4, 1.6, 0, U.TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  /* ============================================================== BOSSES
   *
   * Two podium figures. Deliberately archetypal - a demagogue amplified at a
   * lectern, and a functionary who coordinates without ever raising her voice.
   * Party blue throughout; no likeness of any specific living politician.
   */

  /* Der Redner: the demagogue. Mouth open, arm raised, gripping the lectern. */
  function drawRedner(ctx, e, t) {
    var r = e.radius;
    var speaking = e.acting > 0;
    var enraged = !!e.enraged;
    shadow(ctx, r * 1.1);

    // the podium itself, drawn behind him
    if (!enraged) {
      ctx.fillStyle = '#242833';
      ctx.fillRect(-r * 0.85, r * 0.15, r * 1.7, r * 0.95);
      ctx.fillStyle = '#2f3442';
      ctx.fillRect(-r * 0.95, r * 0.05, r * 1.9, r * 0.22);
      // party-blue banner draped over the front
      ctx.fillStyle = '#1d4e8f';
      ctx.fillRect(-r * 0.68, r * 0.32, r * 1.36, r * 0.62);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-r * 0.68, r * 0.32, r * 1.36, r * 0.62);
    }

    var bob = Math.sin(t * (speaking ? 8 : 2.2) + e.phase) * (speaking ? 2.2 : 1);

    // torso: suit jacket, party blue
    ctx.save();
    ctx.translate(0, bob);
    ctx.fillStyle = enraged ? '#7a2028' : '#1d4e8f';
    ctx.beginPath();
    ctx.moveTo(-r * 0.62, r * 0.35);
    ctx.lineTo(-r * 0.5, -r * 0.42);
    ctx.lineTo(r * 0.5, -r * 0.42);
    ctx.lineTo(r * 0.62, r * 0.35);
    ctx.closePath();
    ctx.fill();
    // shirt + tie
    ctx.fillStyle = '#e8e6e0';
    ctx.beginPath();
    ctx.moveTo(-r * 0.16, -r * 0.42);
    ctx.lineTo(r * 0.16, -r * 0.42);
    ctx.lineTo(r * 0.1, r * 0.2);
    ctx.lineTo(-r * 0.1, r * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = enraged ? '#ff4a3a' : '#8f1d24';
    ctx.beginPath();
    ctx.moveTo(-r * 0.07, -r * 0.38);
    ctx.lineTo(r * 0.07, -r * 0.38);
    ctx.lineTo(r * 0.04, r * 0.16);
    ctx.lineTo(-r * 0.04, r * 0.16);
    ctx.closePath();
    ctx.fill();

    // raised arm: the gesture, held higher while speaking
    var armA = speaking ? -1.25 : -0.75;
    ctx.strokeStyle = enraged ? '#7a2028' : '#1d4e8f';
    ctx.lineWidth = r * 0.24;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(r * 0.42, -r * 0.24);
    ctx.lineTo(r * 0.42 + Math.cos(armA) * r * 0.72,
               -r * 0.24 + Math.sin(armA) * r * 0.72);
    ctx.stroke();
    // fist
    ctx.fillStyle = '#c8a184';
    ctx.beginPath();
    ctx.arc(r * 0.42 + Math.cos(armA) * r * 0.78,
            -r * 0.24 + Math.sin(armA) * r * 0.78, r * 0.15, 0, U.TAU);
    ctx.fill();

    // head
    ctx.fillStyle = '#c8a184';
    ctx.beginPath();
    ctx.arc(0, -r * 0.68, r * 0.32, 0, U.TAU);
    ctx.fill();
    // neat side-parted hair, no specific likeness
    ctx.fillStyle = '#4a4038';
    ctx.beginPath();
    ctx.arc(0, -r * 0.74, r * 0.32, Math.PI * 1.02, Math.PI * 2.05);
    ctx.fill();
    // shouting mouth: opens while speaking
    ctx.fillStyle = '#3a1a18';
    var mh = speaking ? r * 0.17 : r * 0.06;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.55, r * 0.11, mh, 0, 0, U.TAU);
    ctx.fill();
    ctx.restore();

    /* Sound cones when the speech is actually producing a wave. This is the
     * visual tell for the mechanic: no cones means no spawning. */
    if (speaking && !SPRITES.lowFx) {
      ctx.save();
      for (var s = -1; s <= 1; s += 2) {
        for (var i = 0; i < 3; i++) {
          var ph = ((t * 2.2 + i / 3) % 1);
          ctx.globalAlpha = (1 - ph) * 0.5;
          ctx.strokeStyle = '#9fd0ff';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(s * r * 2.0, -r * 0.55, r * (0.3 + ph * 1.5),
                  s > 0 ? -0.8 : Math.PI - 0.8, s > 0 ? 0.8 : Math.PI + 0.8);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }
  }

  /* Die Funktionärin: the functionary. She holds a clipboard and gestures with
   * an open hand - directing, not exhorting. Older, composed, deliberately not
   * the mirror image of the other boss. */
  function drawFunktionaerin(ctx, e, t) {
    var r = e.radius;
    var acting = e.acting > 0;
    var enraged = !!e.enraged;
    shadow(ctx, r * 1.05);

    if (!enraged) {
      // a lectern-height table rather than a rally podium: committee, not rally
      ctx.fillStyle = '#242833';
      ctx.fillRect(-r * 0.95, r * 0.28, r * 1.9, r * 0.16);
      ctx.fillStyle = '#1e222c';
      ctx.fillRect(-r * 0.72, r * 0.44, r * 0.14, r * 0.5);
      ctx.fillRect(r * 0.58, r * 0.44, r * 0.14, r * 0.5);
    }

    var bob = Math.sin(t * 1.8 + e.phase) * 1.1;
    ctx.save();
    ctx.translate(0, bob);

    // skirt-suit silhouette, party blue, cut differently from his
    ctx.fillStyle = enraged ? '#7a2028' : '#1d4e8f';
    ctx.beginPath();
    ctx.moveTo(-r * 0.5, -r * 0.40);
    ctx.lineTo(r * 0.5, -r * 0.40);
    ctx.lineTo(r * 0.66, r * 0.42);
    ctx.lineTo(-r * 0.66, r * 0.42);
    ctx.closePath();
    ctx.fill();
    // blouse collar
    ctx.fillStyle = '#e8e6e0';
    ctx.beginPath();
    ctx.moveTo(-r * 0.18, -r * 0.42);
    ctx.lineTo(0, -r * 0.06);
    ctx.lineTo(r * 0.18, -r * 0.42);
    ctx.closePath();
    ctx.fill();
    // party pin
    ctx.fillStyle = '#9fd0ff';
    ctx.beginPath();
    ctx.arc(-r * 0.3, -r * 0.18, r * 0.07, 0, U.TAU);
    ctx.fill();

    // clipboard, held level: the instrument of the archetype
    ctx.save();
    ctx.translate(-r * 0.52, r * 0.02);
    ctx.rotate(-0.35);
    ctx.fillStyle = '#3a3f4c';
    ctx.fillRect(-r * 0.2, -r * 0.26, r * 0.4, r * 0.52);
    ctx.fillStyle = '#e8e6e0';
    ctx.fillRect(-r * 0.16, -r * 0.22, r * 0.32, r * 0.44);
    ctx.strokeStyle = '#8a9099';
    ctx.lineWidth = 1;
    for (var li = 0; li < 3; li++) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.11, -r * 0.12 + li * r * 0.12);
      ctx.lineTo(r * 0.11, -r * 0.12 + li * r * 0.12);
      ctx.stroke();
    }
    ctx.restore();

    // directing hand: open, palm down, held out while giving orders
    var ha = acting ? -0.35 : -0.05;
    ctx.strokeStyle = enraged ? '#7a2028' : '#1d4e8f';
    ctx.lineWidth = r * 0.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(r * 0.4, -r * 0.2);
    ctx.lineTo(r * 0.4 + Math.cos(ha) * r * 0.62, -r * 0.2 + Math.sin(ha) * r * 0.62);
    ctx.stroke();
    ctx.fillStyle = '#d6b294';
    ctx.beginPath();
    ctx.ellipse(r * 0.4 + Math.cos(ha) * r * 0.7, -r * 0.2 + Math.sin(ha) * r * 0.7,
                r * 0.16, r * 0.1, ha, 0, U.TAU);
    ctx.fill();

    // head, with a short practical cut - not a blonde ponytail
    ctx.fillStyle = '#d6b294';
    ctx.beginPath();
    ctx.arc(0, -r * 0.66, r * 0.30, 0, U.TAU);
    ctx.fill();
    ctx.fillStyle = '#5a4a42';
    ctx.beginPath();
    ctx.arc(0, -r * 0.70, r * 0.33, Math.PI * 0.95, Math.PI * 2.1);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-r * 0.28, -r * 0.62, r * 0.1, r * 0.16, 0.3, 0, U.TAU);
    ctx.ellipse(r * 0.28, -r * 0.62, r * 0.1, r * 0.16, -0.3, 0, U.TAU);
    ctx.fill();
    // glasses: the bureaucratic tell
    ctx.strokeStyle = '#2a2e38';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(-r * 0.11, -r * 0.66, r * 0.085, 0, U.TAU);
    ctx.arc(r * 0.11, -r * 0.66, r * 0.085, 0, U.TAU);
    ctx.moveTo(-r * 0.025, -r * 0.66);
    ctx.lineTo(r * 0.025, -r * 0.66);
    ctx.stroke();
    // a thin, level mouth. She does not shout.
    ctx.strokeStyle = '#7a4a44';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-r * 0.09, -r * 0.5);
    ctx.lineTo(r * 0.09, -r * 0.5);
    ctx.stroke();
    ctx.restore();

    /* Coordination pulse: a flat administrative ring, nothing like his cones. */
    if (acting && !SPRITES.lowFx) {
      for (var i2 = 0; i2 < 2; i2++) {
        var ph2 = ((t * 1.6 + i2 / 2) % 1);
        ctx.globalAlpha = (1 - ph2) * 0.42;
        ctx.strokeStyle = '#9fd0ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, r * 0.5, r * (0.6 + ph2 * 3.4), r * (0.2 + ph2 * 1.1), 0, 0, U.TAU);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  /* A speaker stack. Destroying both is how you stop Der Redner spawning. */
  function drawPartAmp(ctx, e, t) {
    var r = e.radius;
    var live = e.hp > 0;
    shadow(ctx, r * 0.8);
    // stand
    ctx.strokeStyle = '#2a2e38';
    ctx.lineWidth = r * 0.16;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.2); ctx.lineTo(0, r * 0.9);
    ctx.stroke();
    // cabinet
    ctx.fillStyle = live ? '#2f3542' : '#22252c';
    ART.roundRect(ctx, -r * 0.62, -r * 0.95, r * 1.24, r * 1.25, r * 0.12);
    ctx.fill();
    ctx.strokeStyle = live ? '#5f7fa8' : '#3a3f48';
    ctx.lineWidth = 1.5;
    ART.roundRect(ctx, -r * 0.62, -r * 0.95, r * 1.24, r * 1.25, r * 0.12);
    ctx.stroke();
    // driver cones
    ctx.fillStyle = '#171a20';
    ctx.beginPath(); ctx.arc(0, -r * 0.5, r * 0.34, 0, U.TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(0, r * 0.05, r * 0.2, 0, U.TAU); ctx.fill();
    if (live) {
      var pulse = 0.5 + Math.sin(t * 9 + e.phase) * 0.5;
      ctx.fillStyle = 'rgba(159,208,255,' + (0.25 + pulse * 0.5).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(0, -r * 0.5, r * 0.18 * (0.7 + pulse * 0.5), 0, U.TAU); ctx.fill();
    }
  }

  /* A comms relay. Destroying all three stops Die Funktionärin coordinating. */
  function drawPartRelay(ctx, e, t) {
    var r = e.radius;
    var live = e.hp > 0;
    shadow(ctx, r * 0.65);
    ctx.strokeStyle = '#2a2e38';
    ctx.lineWidth = r * 0.14;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.9); ctx.lineTo(0, -r * 0.4);
    ctx.stroke();
    // dish
    ctx.save();
    ctx.rotate(Math.sin(t * 0.8 + e.phase) * 0.25);
    ctx.fillStyle = live ? '#39404f' : '#262a31';
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.6, r * 0.62, r * 0.4, 0, 0, U.TAU);
    ctx.fill();
    ctx.strokeStyle = live ? '#7fb0e8' : '#3a3f48';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.6, r * 0.62, r * 0.4, 0, 0, U.TAU);
    ctx.stroke();
    ctx.fillStyle = live ? '#9fd0ff' : '#4a4f58';
    ctx.beginPath(); ctx.arc(0, -r * 0.6, r * 0.13, 0, U.TAU); ctx.fill();
    ctx.restore();
    if (live && !SPRITES.lowFx) {
      var ph = (t * 1.3 + e.phase) % 1;
      ctx.globalAlpha = (1 - ph) * 0.55;
      ctx.strokeStyle = '#9fd0ff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, -r * 0.6, r * (0.5 + ph * 1.5), -2.4, -0.75);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  /* ------------------------------------------------------- shared XP gem */
  function drawGem(ctx, e, t) {
    var r = e.radius, pulse = 1 + Math.sin(t * 6 + e.phase) * 0.10;
    ctx.save();
    ctx.scale(pulse, pulse);
    ctx.rotate(t * 1.4 + e.phase);
    ctx.fillStyle = e.color;
    ctx.beginPath();
    ctx.moveTo(0, -r); ctx.lineTo(r * 0.78, 0); ctx.lineTo(0, r); ctx.lineTo(-r * 0.78, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.moveTo(0, -r); ctx.lineTo(r * 0.4, -r * 0.2); ctx.lineTo(0, 0);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  /* ----------------------------------------------- title screen iconography */

  /* Three arrows pointing down-left, the antifascist three-arrow symbol,
   * inside a circle - drawn as a sticker. */
  function drawThreeArrows(ctx, size, color) {
    ctx.save();
    ctx.rotate(Math.PI * 0.75); // point down-left
    ctx.strokeStyle = color;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    var w = size * 0.155;
    ctx.lineWidth = w;
    for (var i = 0; i < 3; i++) {
      var off = (i - 1) * size * 0.30;
      ctx.beginPath();
      ctx.moveTo(off, -size * 0.72);
      ctx.lineTo(off, size * 0.62);
      ctx.stroke();
      // arrowhead
      ctx.beginPath();
      ctx.moveTo(off - size * 0.26, size * 0.30);
      ctx.lineTo(off, size * 0.70);
      ctx.lineTo(off + size * 0.26, size * 0.30);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* The circular black/red badge with the three arrows. */
  function drawBadge(ctx, R, t) {
    ctx.save();
    // sticker backing, slightly rotated square
    ctx.save();
    ctx.rotate(-0.06);
    ctx.fillStyle = '#f2ede4';
    rr(ctx, -R * 1.16, -R * 1.16, R * 2.32, R * 2.32, R * 0.12);
    ctx.fill();
    ctx.restore();

    // red disc
    ctx.fillStyle = C.red;
    circle(ctx, 0, 0, R);
    // black ring
    ctx.strokeStyle = '#101014';
    ctx.lineWidth = R * 0.10;
    strokeCircle(ctx, 0, 0, R * 0.94);

    drawThreeArrows(ctx, R * 0.86, '#101014');
    ctx.restore();
  }

  /* Two flags, black and red, crossed behind the badge. */
  function drawFlags(ctx, R, t) {
    function flag(ctx, dir, color, phase) {
      ctx.save();
      ctx.translate(dir * R * 0.95, R * 0.15);
      ctx.scale(dir, 1);
      ctx.rotate(0.30);
      // pole
      ctx.strokeStyle = '#5b4a38';
      ctx.lineWidth = Math.max(3, R * 0.075);
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, R * 1.35); ctx.lineTo(0, -R * 1.75); ctx.stroke();
      // finial
      ctx.fillStyle = '#8a8a95';
      circle(ctx, 0, -R * 1.80, R * 0.075);
      // cloth, waving, hanging away from the badge
      ctx.fillStyle = color;
      ctx.beginPath();
      var top = -R * 1.68, h = R * 1.05, w = R * 1.15;
      ctx.moveTo(0, top);
      var steps = 12, i, x, y;
      for (i = 0; i <= steps; i++) {
        x = (w * i) / steps;
        y = top + Math.sin(t * 2.6 + phase + i * 0.55) * R * 0.09 * (i / steps);
        ctx.lineTo(x, y);
      }
      for (i = steps; i >= 0; i--) {
        x = (w * i) / steps;
        y = top + h + Math.sin(t * 2.6 + phase + i * 0.55) * R * 0.12 * (i / steps);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      // cloth shading so black reads against the dark backdrop
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = Math.max(1, R * 0.02);
      ctx.stroke();
      ctx.restore();
    }
    flag(ctx, -1, '#141418', 0);
    flag(ctx, 1, C.red, 1.7);
  }

  /* --------------------------------------------------- hostile projectiles
   * Drawn from game.hazards. Keyed by the enemy row's projectileStyle.
   */
  var HAZARD_ART = {
    /* A tumbling leaflet - the propagandist's smear. */
    flyer: function (ctx, h, t) {
      var r = h.radius;
      ctx.save();
      ctx.rotate(h.spin);
      // paper, squashed as it tumbles
      var sq = 0.35 + Math.abs(Math.cos(h.spin * 1.6)) * 0.65;
      ctx.scale(1, sq);
      ctx.fillStyle = '#e6e2d6';
      ctx.fillRect(-r, -r * 1.25, r * 2, r * 2.5);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(-r, -r * 1.25, r * 2, r * 2.5);
      // lines of text, and a blue bar: the party's own leaflet
      ctx.fillStyle = '#2f6fb0';
      ctx.fillRect(-r * 0.7, -r * 1.0, r * 1.4, r * 0.5);
      ctx.fillStyle = 'rgba(40,40,50,0.55)';
      for (var i = 0; i < 3; i++) {
        ctx.fillRect(-r * 0.7, -r * 0.2 + i * r * 0.45, r * 1.4, r * 0.16);
      }
      ctx.restore();
      // faint trail so it reads as incoming
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(150,190,255,0.10)';
      ctx.beginPath(); ctx.arc(0, 0, r * 2.1, 0, U.TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
  };

  var SPRITES = {
    player: drawPlayer,
    goon: drawGoon,
    torchbearer: drawTorchbearer,
    troll: drawTroll,
    suit: drawSuit,
    propagandist: drawPropagandist,
    kettle: drawKettle,
    nipster: drawNipster,
    bystander: drawBystander,
    ally_bloc: drawAllyBloc,
    ally_convert: drawAllyConvert,
    redner: drawRedner,
    funktionaerin: drawFunktionaerin,
    part_amp: drawPartAmp,
    part_relay: drawPartRelay,
    chest: drawChest,
    gem: drawGem
  };

  global.SPRITES = SPRITES;
  global.HAZARD_ART = HAZARD_ART;
  global.ART = {
    badge: drawBadge,
    flags: drawFlags,
    threeArrows: drawThreeArrows,
    roundRect: rr,
    circle: circle
  };
})(window);
