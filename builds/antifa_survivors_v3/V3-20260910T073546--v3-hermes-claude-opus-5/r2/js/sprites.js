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

    // pooled torchlight on the ground, drawn first so figures sit in it
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 4.2 * flick);
    glow.addColorStop(0, 'rgba(255,150,50,0.20)');
    glow.addColorStop(1, 'rgba(255,120,30,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, r * 4.2 * flick, 0, U.TAU); ctx.fill();
    ctx.restore();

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
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var pg = ctx.createRadialGradient(0, -r * 0.18, 0, 0, -r * 0.18, r * 0.85);
    pg.addColorStop(0, 'rgba(120,190,255,0.42)');
    pg.addColorStop(1, 'rgba(120,190,255,0)');
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.arc(0, -r * 0.25, r * 0.85, 0, U.TAU); ctx.fill();
    ctx.restore();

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

  var SPRITES = {
    player: drawPlayer,
    goon: drawGoon,
    torchbearer: drawTorchbearer,
    troll: drawTroll,
    gem: drawGem
  };

  global.SPRITES = SPRITES;
  global.ART = {
    badge: drawBadge,
    flags: drawFlags,
    threeArrows: drawThreeArrows,
    roundRect: rr,
    circle: circle
  };
})(window);
