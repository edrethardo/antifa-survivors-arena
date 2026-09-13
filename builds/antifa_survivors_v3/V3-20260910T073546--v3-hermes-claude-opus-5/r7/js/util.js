/* Antifa Survivors - small helpers. No dependencies. */
(function (global) {
  'use strict';

  var U = {};

  U.TAU = Math.PI * 2;

  U.clamp = function (v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };

  U.rand = function (a, b) {
    if (b === undefined) { b = a; a = 0; }
    return a + Math.random() * (b - a);
  };
  U.randInt = function (a, b) { return Math.floor(U.rand(a, b + 1)); };
  U.pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
  U.chance = function (p) { return Math.random() < p; };

  U.dist2 = function (ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay; return dx * dx + dy * dy;
  };
  U.dist = function (ax, ay, bx, by) { return Math.sqrt(U.dist2(ax, ay, bx, by)); };

  /* shortest signed angular difference b-a, in (-PI, PI] */
  U.angDiff = function (a, b) {
    var d = (b - a) % U.TAU;
    if (d > Math.PI) d -= U.TAU;
    if (d < -Math.PI) d += U.TAU;
    return d;
  };

  U.norm = function (x, y) {
    var l = Math.hypot(x, y);
    if (l < 1e-6) return { x: 0, y: 0, len: 0 };
    return { x: x / l, y: y / l, len: l };
  };

  /* seeded-ish shuffle (Fisher-Yates) */
  U.shuffle = function (arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  };

  /* weighted pick: items must have .weight (default 1) */
  U.weightedPick = function (items) {
    var total = 0, i;
    for (i = 0; i < items.length; i++) total += (items[i].weight === undefined ? 1 : items[i].weight);
    if (total <= 0) return items.length ? items[0] : null;
    var r = Math.random() * total;
    for (i = 0; i < items.length; i++) {
      r -= (items[i].weight === undefined ? 1 : items[i].weight);
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  };

  /* weighted sample without replacement */
  U.weightedSample = function (items, n) {
    var pool = items.slice(), out = [];
    while (out.length < n && pool.length) {
      var choice = U.weightedPick(pool);
      out.push(choice);
      pool.splice(pool.indexOf(choice), 1);
    }
    return out;
  };

  U.fmtTime = function (t) {
    var m = Math.floor(t / 60), s = Math.floor(t % 60);
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  };

  /* query string helper */
  U.query = function (key) {
    var m = new RegExp('[?&]' + key + '=([^&#]*)').exec(global.location.search);
    return m ? decodeURIComponent(m[1]) : null;
  };

  /* deep-ish clone for plain config objects */
  U.clone = function (o) {
    if (o === null || typeof o !== 'object') return o;
    if (Array.isArray(o)) return o.map(U.clone);
    var out = {};
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) out[k] = U.clone(o[k]);
    return out;
  };

  /* Gradient cache.
   *
   * createRadialGradient allocates on every call, and the zone/aura/sprite art
   * was building several per effect per frame - with a full arsenal on screen
   * that alone halved the frame rate. Every gradient here is drawn centred on
   * a translated origin, so it depends only on its radius and colour stops and
   * can be cached and reused. Radii are bucketed so a smoothly growing zone
   * does not defeat the cache.
   */
  var gradCache = Object.create(null);
  U.radialGrad = function (ctx, key, radius, stops) {
    var r = Math.max(1, Math.round(radius));
    var ck = key + '|' + r;
    var g = gradCache[ck];
    if (g) return g;
    g = ctx.createRadialGradient(0, 0, stops.inner === undefined ? 0 : stops.inner * r, 0, 0, r);
    for (var i = 0; i < stops.list.length; i++) {
      g.addColorStop(stops.list[i][0], stops.list[i][1]);
    }
    // keep the cache bounded; these are cheap to rebuild if it ever churns
    if (Object.keys(gradCache).length > 400) gradCache = Object.create(null);
    gradCache[ck] = g;
    return g;
  };

  U.clearGradCache = function () { gradCache = Object.create(null); };

  global.U = U;
})(window);
