/* Antifa Survivors - input. Keyboard and touch joystick, both live at once.
 * Exposes Input.axis() -> {x,y} normalised, plus tap/press events.
 */
(function (global) {
  'use strict';

  var keys = Object.create(null);
  var listeners = { press: [], tap: [] };

  var stick = {
    active: false,
    id: null,
    ox: 0, oy: 0,      // origin in canvas css px
    x: 0, y: 0,        // current
    dx: 0, dy: 0,      // normalised vector
    maxR: 46,
    lastActive: 0
  };

  var Input = {
    keys: keys,
    stick: stick,
    lastMode: 'keyboard',   // or 'touch'
    canvas: null,

    on: function (ev, fn) { listeners[ev].push(fn); },
    emit: function (ev, a) { for (var i = 0; i < listeners[ev].length; i++) listeners[ev][i](a); },

    /* Combined movement axis. Keyboard wins if a key is down. */
    axis: function () {
      var x = 0, y = 0;
      if (keys['KeyA'] || keys['ArrowLeft']) x -= 1;
      if (keys['KeyD'] || keys['ArrowRight']) x += 1;
      if (keys['KeyW'] || keys['ArrowUp']) y -= 1;
      if (keys['KeyS'] || keys['ArrowDown']) y += 1;
      if (x || y) {
        var n = U.norm(x, y);
        return { x: n.x, y: n.y, mag: 1 };
      }
      if (stick.active) {
        var m = Math.hypot(stick.dx, stick.dy);
        return { x: stick.dx, y: stick.dy, mag: Math.min(1, m) };
      }
      return { x: 0, y: 0, mag: 0 };
    },

    isDown: function (code) { return !!keys[code]; }
  };

  function cssPos(canvas, clientX, clientY) {
    var r = canvas.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  }

  Input.attach = function (canvas) {
    Input.canvas = canvas;

    /* ------------------------------------------------------------ keyboard */
    global.addEventListener('keydown', function (e) {
      var code = e.code || e.key;
      if (!keys[code]) {
        Input.lastMode = 'keyboard';
        Input.emit('press', code);
      }
      keys[code] = true;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(code) >= 0) {
        e.preventDefault();
      }
    }, { passive: false });

    global.addEventListener('keyup', function (e) {
      keys[e.code || e.key] = false;
    });

    global.addEventListener('blur', function () {
      for (var k in keys) keys[k] = false;
      stick.active = false; stick.id = null; stick.dx = 0; stick.dy = 0;
    });

    /* --------------------------------------------------------------- touch */
    function startAt(id, p) {
      Input.lastMode = 'touch';
      stick.active = true;
      stick.id = id;
      stick.ox = p.x; stick.oy = p.y;
      stick.x = p.x; stick.y = p.y;
      stick.dx = 0; stick.dy = 0;
      Input.emit('tap', p);
    }
    function moveAt(p) {
      if (!stick.active) return;
      stick.x = p.x; stick.y = p.y;
      var dx = p.x - stick.ox, dy = p.y - stick.oy;
      var len = Math.hypot(dx, dy);
      if (len > stick.maxR) {
        // drag the origin along so the stick never pins
        stick.ox = p.x - (dx / len) * stick.maxR;
        stick.oy = p.y - (dy / len) * stick.maxR;
        dx = (dx / len) * stick.maxR; dy = (dy / len) * stick.maxR;
        len = stick.maxR;
      }
      var dead = 5;
      if (len < dead) { stick.dx = 0; stick.dy = 0; return; }
      var m = (len - dead) / (stick.maxR - dead);
      stick.dx = (dx / len) * m;
      stick.dy = (dy / len) * m;
    }
    function endStick() {
      stick.active = false; stick.id = null; stick.dx = 0; stick.dy = 0;
    }

    canvas.addEventListener('touchstart', function (e) {
      e.preventDefault();
      var t = e.changedTouches[0];
      if (stick.id === null) startAt(t.identifier, cssPos(canvas, t.clientX, t.clientY));
    }, { passive: false });

    canvas.addEventListener('touchmove', function (e) {
      e.preventDefault();
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        if (t.identifier === stick.id) moveAt(cssPos(canvas, t.clientX, t.clientY));
      }
    }, { passive: false });

    function touchEnd(e) {
      for (var i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === stick.id) endStick();
      }
    }
    canvas.addEventListener('touchend', touchEnd, { passive: false });
    canvas.addEventListener('touchcancel', touchEnd, { passive: false });

    /* ------------------------------------------- pointer / mouse (desktop) */
    var mouseDown = false;
    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch') return;   // touch handlers own it
      mouseDown = true;
      if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (err) {} }
      startAt('mouse', cssPos(canvas, e.clientX, e.clientY));
    });
    canvas.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      if (mouseDown) moveAt(cssPos(canvas, e.clientX, e.clientY));
    });
    function up(e) {
      if (e && e.pointerType === 'touch') return;
      mouseDown = false; endStick();
    }
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    global.addEventListener('pointerup', up);

    /* Some automated drivers dispatch plain mouse events with no pointer
     * events at all. Mirror them defensively; guarded so we never double-fire
     * when pointer events are present. */
    var sawPointer = false;
    canvas.addEventListener('pointerdown', function () { sawPointer = true; });
    canvas.addEventListener('mousedown', function (e) {
      if (sawPointer) return;
      mouseDown = true;
      startAt('mouse', cssPos(canvas, e.clientX, e.clientY));
    });
    canvas.addEventListener('mousemove', function (e) {
      if (sawPointer) return;
      if (mouseDown) moveAt(cssPos(canvas, e.clientX, e.clientY));
    });
    canvas.addEventListener('mouseup', function () { if (!sawPointer) { mouseDown = false; endStick(); } });

    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  };

  global.Input = Input;
})(window);
