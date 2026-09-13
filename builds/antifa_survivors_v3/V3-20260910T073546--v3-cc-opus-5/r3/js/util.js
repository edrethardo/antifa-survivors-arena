/* util.js -- math, RNG, spatial hash. No dependencies. */
(function (root) {
  'use strict';

  var TAU = Math.PI * 2;

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function dist2(ax, ay, bx, by) { var dx = bx - ax, dy = by - ay; return dx * dx + dy * dy; }
  function dist(ax, ay, bx, by) { return Math.sqrt(dist2(ax, ay, bx, by)); }
  function len(x, y) { return Math.sqrt(x * x + y * y); }

  /* shortest signed angular difference a-b, in (-PI, PI] */
  function angDiff(a, b) {
    var d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  }

  /* deterministic-ish, seedable RNG (mulberry32) so runs can be reproduced */
  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s |= 0; s = (s + 0x6D2B79F5) | 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Uniform spatial hash. Rebuilt every frame; keeps neighbour queries cheap
     when a few hundred entities are alive. */
  function Grid(cell) {
    this.cell = cell;
    this.map = new Map();
  }
  Grid.prototype.clear = function () { this.map.clear(); };
  Grid.prototype._key = function (cx, cy) { return cx * 73856093 ^ cy * 19349663; };
  Grid.prototype.insert = function (obj) {
    var cx = Math.floor(obj.x / this.cell), cy = Math.floor(obj.y / this.cell);
    var k = this._key(cx, cy);
    var b = this.map.get(k);
    if (!b) { b = []; this.map.set(k, b); }
    b.push(obj);
  };
  Grid.prototype.query = function (x, y, r, out) {
    out.length = 0;
    var c = this.cell;
    var x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    var y0 = Math.floor((y - r) / c), y1 = Math.floor((y + r) / c);
    for (var cy = y0; cy <= y1; cy++) {
      for (var cx = x0; cx <= x1; cx++) {
        var b = this.map.get(this._key(cx, cy));
        if (!b) continue;
        for (var i = 0; i < b.length; i++) out.push(b[i]);
      }
    }
    return out;
  };

  /* remove dead entries in place, preserving order, without allocating */
  function compact(arr) {
    var w = 0;
    for (var i = 0; i < arr.length; i++) {
      if (!arr[i].dead) { arr[w++] = arr[i]; }
    }
    arr.length = w;
    return arr;
  }

  function fmtTime(t) {
    var m = Math.floor(t / 60), s = Math.floor(t % 60);
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  root.U = {
    TAU: TAU, clamp: clamp, lerp: lerp, dist: dist, dist2: dist2, len: len,
    angDiff: angDiff, makeRng: makeRng, Grid: Grid, compact: compact,
    fmtTime: fmtTime, roundRect: roundRect
  };
})(window);
