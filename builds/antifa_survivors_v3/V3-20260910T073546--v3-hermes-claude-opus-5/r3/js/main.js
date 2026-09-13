/* Antifa Survivors - bootstrap, fixed-timestep loop, input routing. */
(function (global) {
  'use strict';

  var canvas = document.getElementById('game');
  var game = new Game(canvas);
  var renderer = new Renderer(canvas, game);

  /* ---------------------------------------------------------- query flags */
  var apParam = U.query('autoplay');
  game.autoplayOn = (apParam === '1' || apParam === 'true');

  /* --------------------------------------------------------------- resize */
  /* Render scale adapts to measured frame time. A phone that cannot fill
   * 1200x2600 pixels at 60fps gets a smaller backing store rather than a
   * slideshow; the canvas still fills the screen because CSS size is fixed.
   */
  var renderScale = 1;
  var scaleFloor = 0.6;

  function resize() {
    var w = global.innerWidth;
    var h = global.innerHeight;
    // visualViewport is more accurate on iOS Safari with the dynamic toolbar
    if (global.visualViewport) {
      w = Math.round(global.visualViewport.width);
      h = Math.round(global.visualViewport.height);
    }
    var dpr = Math.min(global.devicePixelRatio || 1, 2) * renderScale;
    renderer.resize(w, h, dpr);
    game.snapCamera();
  }
  global.addEventListener('resize', resize);
  global.addEventListener('orientationchange', function () { setTimeout(resize, 120); });
  if (global.visualViewport) global.visualViewport.addEventListener('resize', resize);
  resize();

  /* ------------------------------------------------------------ interaction */

  Input.attach(canvas);

  function startRun() {
    if (game.mode === 'running') return false;
    game.start();
    game.snapCamera();
    return true;
  }

  function unlockAudio() {
    if (global.Audio2 && Audio2.unlock) Audio2.unlock();
  }

  /* A generic "confirm" gesture: starts a run from title, restarts from ended,
   * otherwise falls through to the level-up panel. */
  function confirmGesture(point) {
    unlockAudio();
    if (game.mode === 'title') { startRun(); return true; }
    if (game.mode === 'ended') {
      game.toTitle();
      // going straight back into a run keeps unattended measurement going
      game.start();
      game.snapCamera();
      return true;
    }
    if (game.pendingOptions && point) {
      var rects = (game.uiRects && game.uiRects.options) || [];
      for (var i = 0; i < rects.length; i++) {
        var r = rects[i];
        if (point.x >= r.x && point.x <= r.x + r.w && point.y >= r.y && point.y <= r.y + r.h) {
          game.chooseUpgrade(r.i);
          return true;
        }
      }
    }
    return false;
  }

  Input.on('press', function (code) {
    unlockAudio();
    if (code === 'Enter' || code === 'Space' || code === 'NumpadEnter') {
      confirmGesture(null);
      return;
    }
    if (code === 'KeyM') {
      if (global.Audio2 && Audio2.toggleMute) Audio2.toggleMute();
      return;
    }
    if (game.pendingOptions) {
      var n = -1;
      if (code.indexOf('Digit') === 0) n = parseInt(code.slice(5), 10) - 1;
      else if (code.indexOf('Numpad') === 0) n = parseInt(code.slice(6), 10) - 1;
      if (n >= 0 && n < game.pendingOptions.length) game.chooseUpgrade(n);
    }
  });

  Input.on('tap', function (p) {
    unlockAudio();
    // HUD buttons first
    var btns = (game.uiRects && game.uiRects.buttons) || [];
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        if (b.id === 'mute' && global.Audio2 && Audio2.toggleMute) Audio2.toggleMute();
        return;
      }
    }
    confirmGesture(p);
  });

  /* ------------------------------------------------------------- main loop */

  var acc = 0;
  var last = performance.now();
  var MAX_STEPS = 5;
  var audioRetry = 0.5;
  var perfSamples = 0;
  var perfAcc = 0;

  function loop(now) {
    var dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;      // tab was backgrounded; do not spiral
    acc += dt;
    var steps = 0;
    while (acc >= STEP && steps < MAX_STEPS) {
      game.step(STEP);
      acc -= STEP;
      steps++;
    }
    if (steps === MAX_STEPS) acc = 0;

    renderer.frame();
    game.publish();
    if (global.Audio2 && Audio2.update) Audio2.update(dt, game);

    /* Adaptive resolution. Sustained slow frames drop the backing-store scale
     * one notch; sustained fast frames give it back. A long window and a gap
     * between the two thresholds keep it from oscillating on one stutter. */
    if (game.mode === 'running') {
      perfSamples++;
      perfAcc += dt;
      if (perfSamples >= 90) {
        var avg = perfAcc / perfSamples;
        perfSamples = 0; perfAcc = 0;
        if (avg > 0.026 && renderScale > scaleFloor) {          // under ~38fps
          renderScale = Math.max(scaleFloor, renderScale - 0.15);
          resize();
        } else if (avg < 0.0175 && renderScale < 1) {           // over ~57fps
          renderScale = Math.min(1, renderScale + 0.1);
          resize();
        }
      }
    }

    /* Browsers suspend the AudioContext until a gesture, and iOS re-suspends
     * it on backgrounding. Retry cheaply rather than only on the first tap. */
    audioRetry -= dt;
    if (audioRetry <= 0) {
      audioRetry = 1.0;
      var st = (global.Audio2 && Audio2.status) ? Audio2.status() : null;
      if (st && st.context !== 'running') unlockAudio();
    }

    requestAnimationFrame(loop);
  }

  game.publish();
  requestAnimationFrame(loop);

  /* Under ?autoplay=1 the AudioContext is created as soon as the browser
   * allows; some engines permit it without a gesture. Harmless if it fails. */
  if (game.autoplayOn) {
    setTimeout(function () { unlockAudio(); }, 60);
  }

  global.__game = game;
  global.__renderer = renderer;
})(window);
