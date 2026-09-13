/* input.js -- keyboard AND touch in one build, chosen at runtime.
 *
 * Desktop: WASD / arrow keys.
 * Touch:   virtual joystick, drag starting anywhere on the canvas.
 * Both are always live; whichever the player uses wins for that frame.
 */
(function (root) {
  'use strict';

  var U = root.U;

  var Input = {
    keys: Object.create(null),      // held
    justKeys: Object.create(null),  // pressed since last endFrame()
    taps: [],                       // {x,y,id} in CSS pixels, this frame
    joy: { active: false, id: -1, ox: 0, oy: 0, cx: 0, cy: 0, x: 0, y: 0, touch: false },
    lastDevice: 'none',             // 'key' | 'touch' -- what the HUD should hint at
    anyInputEver: false,
    maxRadius: 58,
    deadzone: 7,

    init: function (canvas) {
      var self = this;
      this.canvas = canvas;

      root.addEventListener('keydown', function (e) {
        if (e.repeat) { return; }
        var c = e.code || e.key;
        self.keys[c] = true;
        self.justKeys[c] = true;
        self.lastDevice = 'key';
        self.anyInputEver = true;
        if (BLOCK[c]) e.preventDefault();
      }, { passive: false });

      root.addEventListener('keyup', function (e) {
        var c = e.code || e.key;
        self.keys[c] = false;
        if (BLOCK[c]) e.preventDefault();
      }, { passive: false });

      root.addEventListener('blur', function () {
        self.keys = Object.create(null);
        self.endJoy();
      });

      if (root.PointerEvent) {
        canvas.addEventListener('pointerdown', function (e) { self.onDown(e, e.pointerId, e.pointerType !== 'mouse'); e.preventDefault(); }, { passive: false });
        canvas.addEventListener('pointermove', function (e) { self.onMove(e, e.pointerId); }, { passive: false });
        canvas.addEventListener('pointerup', function (e) { self.onUp(e.pointerId); e.preventDefault(); }, { passive: false });
        canvas.addEventListener('pointercancel', function (e) { self.onUp(e.pointerId); }, { passive: false });
      } else {
        /* legacy touch fallback */
        canvas.addEventListener('touchstart', function (e) {
          for (var i = 0; i < e.changedTouches.length; i++) {
            var t = e.changedTouches[i];
            self.onDown(t, t.identifier, true);
          }
          e.preventDefault();
        }, { passive: false });
        canvas.addEventListener('touchmove', function (e) {
          for (var i = 0; i < e.changedTouches.length; i++) {
            var t = e.changedTouches[i];
            self.onMove(t, t.identifier);
          }
          e.preventDefault();
        }, { passive: false });
        var end = function (e) {
          for (var i = 0; i < e.changedTouches.length; i++) self.onUp(e.changedTouches[i].identifier);
          e.preventDefault();
        };
        canvas.addEventListener('touchend', end, { passive: false });
        canvas.addEventListener('touchcancel', end, { passive: false });
        canvas.addEventListener('mousedown', function (e) { self.onDown(e, 'mouse', false); });
        canvas.addEventListener('mousemove', function (e) { self.onMove(e, 'mouse'); });
        canvas.addEventListener('mouseup', function () { self.onUp('mouse'); });
      }

      /* keep the page from scrolling/zooming under the game */
      document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
      document.addEventListener('touchmove', function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
    },

    local: function (e) {
      var r = this.canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    },

    onDown: function (e, id, isTouch) {
      var p = this.local(e);
      this.anyInputEver = true;
      this.lastDevice = isTouch ? 'touch' : 'key';
      this.taps.push({ x: p.x, y: p.y, id: id, touch: !!isTouch });
      if (!this.joy.active) {
        this.joy.active = true;
        this.joy.id = id;
        this.joy.ox = this.joy.cx = p.x;
        this.joy.oy = this.joy.cy = p.y;
        this.joy.x = 0; this.joy.y = 0;
        this.joy.touch = !!isTouch;
        if (this.canvas.setPointerCapture && typeof id === 'number') {
          try { this.canvas.setPointerCapture(id); } catch (err) {}
        }
      }
    },

    onMove: function (e, id) {
      if (!this.joy.active || this.joy.id !== id) return;
      var p = this.local(e);
      this.joy.cx = p.x; this.joy.cy = p.y;
      var dx = p.x - this.joy.ox, dy = p.y - this.joy.oy;
      var d = U.len(dx, dy);
      if (d < this.deadzone) { this.joy.x = 0; this.joy.y = 0; return; }
      /* let the stick re-centre if the finger travels past the ring, so long
         drags keep steering instead of pinning at full tilt from a stale origin */
      if (d > this.maxRadius * 1.8) {
        this.joy.ox = p.x - dx / d * this.maxRadius;
        this.joy.oy = p.y - dy / d * this.maxRadius;
        dx = p.x - this.joy.ox; dy = p.y - this.joy.oy; d = U.len(dx, dy);
      }
      var m = Math.min(1, d / this.maxRadius);
      this.joy.x = dx / d * m;
      this.joy.y = dy / d * m;
    },

    onUp: function (id) {
      if (this.joy.active && this.joy.id === id) this.endJoy();
    },

    endJoy: function () {
      this.joy.active = false; this.joy.id = -1;
      this.joy.x = 0; this.joy.y = 0;
    },

    /* UI consumed this tap -- don't also treat it as a joystick grab */
    cancelJoy: function (id) {
      if (this.joy.active && this.joy.id === id) this.endJoy();
    },

    down: function (code) { return !!this.keys[code]; },
    just: function (code) { return !!this.justKeys[code]; },

    anyJust: function (list) {
      for (var i = 0; i < list.length; i++) if (this.justKeys[list[i]]) return true;
      return false;
    },

    /* movement axis in [-1,1]^2, magnitude clamped to 1 */
    axis: function () {
      var x = 0, y = 0;
      if (this.down('KeyA') || this.down('ArrowLeft')) x -= 1;
      if (this.down('KeyD') || this.down('ArrowRight')) x += 1;
      if (this.down('KeyW') || this.down('ArrowUp')) y -= 1;
      if (this.down('KeyS') || this.down('ArrowDown')) y += 1;
      if (x || y) {
        var d = U.len(x, y);
        return { x: x / d, y: y / d, from: 'key' };
      }
      if (this.joy.active && (this.joy.x || this.joy.y)) {
        return { x: this.joy.x, y: this.joy.y, from: 'touch' };
      }
      return { x: 0, y: 0, from: 'none' };
    },

    endFrame: function () {
      this.justKeys = Object.create(null);
      this.taps.length = 0;
    }
  };

  var BLOCK = {
    Space: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1,
    Enter: 1, KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, Tab: 1,
    Digit1: 1, Digit2: 1, Digit3: 1, Digit4: 1, Digit5: 1
  };

  root.Input = Input;
})(window);
