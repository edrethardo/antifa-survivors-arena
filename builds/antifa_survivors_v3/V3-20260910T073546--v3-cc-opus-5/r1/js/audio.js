/* audio.js -- procedural soundtrack + sfx.
 *
 * Round 1 ships the plumbing only: gesture unlocking, mute toggle and the
 * event hooks the game already calls. The WebAudio graph (punk rock: osc bass,
 * noise drums, WaveShaper distortion) lands in the next round. `state()`
 * reports what is actually true right now -- nothing is playing yet, so
 * `playing` is false.
 */
(function (root) {
  'use strict';

  var AudioSys = {
    ctx: null,
    muted: false,
    unlocked: false,
    playing: false,
    _wantMusic: false,

    /* Called from the first real user gesture (key or pointer), and
       immediately under ?autoplay=1 (where the browser may still refuse --
       we retry on any later gesture). */
    unlock: function () {
      if (this.ctx) { this._resume(); return; }
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch (e) { this.ctx = null; return; }
      this._resume();
    },

    _resume: function () {
      var self = this;
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') {
        var p = this.ctx.resume();
        if (p && p.then) p.then(function () { self.unlocked = self.ctx.state === 'running'; }, function () {});
      }
      this.unlocked = this.ctx.state === 'running';
    },

    setMuted: function (m) {
      this.muted = !!m;
    },

    toggleMute: function () {
      this.setMuted(!this.muted);
      return this.muted;
    },

    /* music intent, honoured once the synth exists */
    playMusic: function (which) { this._wantMusic = true; this.track = which || 'title'; },
    stopMusic: function () { this._wantMusic = false; },

    /* game -> audio event bus: 'levelup', 'hit', 'kill', 'death', 'boss', ... */
    event: function (name) { /* wired up with the synth next round */ },

    update: function (dt, game) { /* per-frame music scheduling goes here */ },

    state: function () {
      return { playing: this.playing, muted: this.muted };
    }
  };

  root.AudioSys = AudioSys;
})(window);
