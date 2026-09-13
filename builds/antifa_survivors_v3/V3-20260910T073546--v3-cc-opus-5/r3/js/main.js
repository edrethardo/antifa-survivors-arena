/* main.js -- bootstrap, fixed 60 Hz timestep, and the read-only state contract. */
(function (root) {
  'use strict';

  var STEP = 1 / 60;
  var MAX_STEPS = 5;

  function boot() {
    var canvas = document.getElementById('game');
    root.Game.init(canvas);

    /* audio needs a gesture; catch the first one wherever it lands */
    var unlock = function () { root.AudioSys.unlock(); };
    root.addEventListener('keydown', unlock, { once: false });
    root.addEventListener('pointerdown', unlock, { once: false });
    root.addEventListener('touchstart', unlock, { once: false });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) root.AudioSys.unlock();
    });

    publish();

    var acc = 0;
    var last = (root.performance || Date).now();

    function frame(now) {
      root.requestAnimationFrame(frame);
      var dt = (now - last) / 1000;
      last = now;
      if (!(dt > 0)) dt = 0;
      if (dt > 0.25) dt = 0.25;      // tab was backgrounded: don't fast-forward

      acc += dt;
      var steps = 0;
      while (acc >= STEP && steps < MAX_STEPS) {
        root.Game.update(STEP);
        root.Input.endFrame();
        acc -= STEP;
        steps++;
      }
      if (steps === MAX_STEPS) acc = 0;

      root.Game.draw();
      publish();
    }
    root.requestAnimationFrame(frame);
  }

  function publish() {
    root.__state = root.Game.snapshot();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
