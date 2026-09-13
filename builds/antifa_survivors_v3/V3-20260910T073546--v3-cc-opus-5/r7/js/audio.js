/* audio.js -- procedural punk soundtrack + sfx, WebAudio only.
 *
 * No audio files: everything is synthesised. The music is a step sequencer
 * driven by the TRACKS table below -- oscillator bass and power-chord "guitar"
 * pushed through a WaveShaperNode for distortion, plus drums built from a
 * noise buffer (kick, snare, hat). 170-200 bpm, four-on-the-floor punk.
 *
 * Graph:
 *   bass/guitar -> drive (WaveShaper) -> tone (lowpass) -> musicGain -.
 *   drums ------------------------------> drumGain ------------------ +-> master -> out
 *   sfx --------------------------------> sfxGain -------------------'
 *
 * Scheduling uses the standard lookahead pattern: update() runs every frame
 * and queues any 16th notes that fall inside the next LOOKAHEAD seconds, so
 * timing comes from the audio clock, not the render clock.
 */
(function (root) {
  'use strict';

  var LOOKAHEAD = 0.18;      // seconds of notes queued ahead of the audio clock
  var STEPS = 16;            // 16th notes per bar

  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  /* ------------------------------------------------------------- tracks */
  /* Patterns are 16-character strings, one char per 16th note ('x' = hit).
     `roots` is the bar-by-bar chord root as a MIDI note (28 = E1). */
  var TRACKS = {

    /* title: mid-tempo, insistent, eighth-note downstrokes */
    title: {
      bpm: 176,
      roots: [28, 28, 24, 26],
      bass:  'x-x-x-x-x-x-x-x-',
      chug:  'x---x---x---x-x-',
      kick:  'x---x---x---x---',
      snare: '----x-------x---',
      hat:   'x-x-x-x-x-x-x-x-',
      octave: false
    },

    /* run: faster, d-beat kick, sixteenth hats, gallop in the bass */
    run: {
      bpm: 192,
      roots: [28, 28, 31, 26, 28, 24, 26, 26],
      bass:  'xxx-xx-xxxx-xx-x',
      chug:  'x-x-x-x-x-x-x-x-',
      kick:  'x--x--x-x--x--x-',
      snare: '----x-------x---',
      hat:   'xxxxxxxxxxxxxxxx',
      octave: true
    },

    /* boss: the same band playing angrier -- faster, lower root, no let-up */
    boss: {
      bpm: 200,
      roots: [26, 26, 24, 27, 26, 26, 31, 30],
      bass:  'xxxxxx-xxxxxxx-x',
      chug:  'x-xx--x-x-xx--x-',
      kick:  'x-x-x-x-x-x-x-x-',
      snare: '----x-------x--x',
      hat:   'xxxxxxxxxxxxxxxx',
      octave: true
    },

    /* victory: the last chord of the set, everyone still standing */
    victory: {
      bpm: 178,
      roots: [33, 33, 28, 31],
      bass:  'x-x-x-x-x-x-x-x-',
      chug:  'x---x---x-x-x---',
      kick:  'x---x---x---x---',
      snare: '----x-------x---',
      hat:   'x-x-x-x-x-x-x-x-',
      octave: true
    },

    /* game over: same band, half time, the room emptying out */
    gameover: {
      bpm: 172,
      roots: [28, 26, 24, 23],
      bass:  'x-------x-------',
      chug:  'x---------------',
      kick:  'x-------x-------',
      snare: '--------x-------',
      hat:   'x---x---x---x---',
      octave: false
    }
  };

  /* ---------------------------------------------------------------- sfx */
  /* Each row is data for one of the three generic synth voices below. */
  var SFX = {
    swing:     { voice: 'noise', f: 1500, q: 1.1, dur: 0.11, gain: 0.16, sweep: -900, type: 'bandpass' },
    swing_hit: { voice: 'noise', f: 900,  q: 0.8, dur: 0.14, gain: 0.30, sweep: -600, type: 'bandpass', thump: 130 },
    hit:       { voice: 'noise', f: 2200, q: 1.4, dur: 0.05, gain: 0.13, sweep: -800, type: 'bandpass' },
    throw:     { voice: 'noise', f: 2600, q: 0.7, dur: 0.09, gain: 0.11, sweep: 1200, type: 'highpass' },
    fire:      { voice: 'noise', f: 620,  q: 0.5, dur: 0.42, gain: 0.26, sweep: -420, type: 'lowpass', thump: 70 },
    kill:      { voice: 'noise', f: 420,  q: 0.9, dur: 0.16, gain: 0.22, sweep: -300, type: 'bandpass', thump: 95 },
    xp:        { voice: 'blip',  f: 880,  to: 1320, dur: 0.07, gain: 0.10, type: 'square' },
    pick:      { voice: 'blip',  f: 520,  to: 780,  dur: 0.10, gain: 0.14, type: 'square' },
    levelup:   { voice: 'arp',   notes: [64, 68, 71, 76], step: 0.075, dur: 0.16, gain: 0.16, type: 'sawtooth' },
    start:     { voice: 'arp',   notes: [40, 47, 52, 59], step: 0.055, dur: 0.22, gain: 0.18, type: 'sawtooth' },
    death:     { voice: 'arp',   notes: [52, 49, 45, 40], step: 0.13,  dur: 0.35, gain: 0.20, type: 'sawtooth' },
    /* round 3: banner sweep, megaphone shout, wet paint, smoke hiss, leaflets */
    banner:    { voice: 'noise', f: 1100, q: 0.6, dur: 0.22, gain: 0.13, sweep: -700, type: 'bandpass' },
    shout:     { voice: 'blip',  f: 300,  to: 180,  dur: 0.13, gain: 0.09, type: 'square' },
    splat:     { voice: 'noise', f: 480,  q: 1.2, dur: 0.16, gain: 0.16, sweep: -340, type: 'lowpass', thump: 80 },
    smoke:     { voice: 'noise', f: 3200, q: 0.4, dur: 0.55, gain: 0.12, sweep: -2400, type: 'highpass' },
    enemy_shot:{ voice: 'noise', f: 1800, q: 0.9, dur: 0.08, gain: 0.09, sweep: 900,  type: 'highpass' },

    /* round 4: the ally side, and the one that was never a bystander */
    summon:    { voice: 'blip',  f: 180,  to: 300,  dur: 0.20, gain: 0.13, type: 'square' },
    ally_hit:  { voice: 'noise', f: 900,  q: 0.8, dur: 0.07, gain: 0.07, sweep: -400, type: 'bandpass' },
    ally_down: { voice: 'blip',  f: 260,  to: 110,  dur: 0.22, gain: 0.09, type: 'triangle' },
    sound_on:  { voice: 'blip',  f: 110,  to: 220,  dur: 0.30, gain: 0.11, type: 'sawtooth' },
    won:       { voice: 'blip',  f: 320,  to: 560,  dur: 0.26, gain: 0.13, type: 'square' },
    turned:    { voice: 'blip',  f: 300,  to: 120,  dur: 0.20, gain: 0.11, type: 'sawtooth' },
    reveal:    { voice: 'noise', f: 260,  q: 1.4, dur: 0.34, gain: 0.19, sweep: 620,  type: 'bandpass', thump: 60 },
    flare:     { voice: 'noise', f: 2400, q: 0.5, dur: 0.26, gain: 0.11, sweep: 1600, type: 'highpass' },
    flare_hit: { voice: 'noise', f: 700,  q: 1.0, dur: 0.30, gain: 0.20, sweep: -520, type: 'lowpass', thump: 52 },

    /* round 5: the elite's drop, the lid coming off, the weapon becoming
       something else, and a whole line of it going up at once */
    chest_drop:{ voice: 'blip',  f: 520,  to: 880,  dur: 0.20, gain: 0.13, type: 'triangle' },
    chest:     { voice: 'arp',   notes: [59, 64, 68, 71], step: 0.06, dur: 0.18, gain: 0.15, type: 'square' },
    evolve:    { voice: 'arp',   notes: [40, 47, 52, 59, 64, 71], step: 0.085, dur: 0.34, gain: 0.20, type: 'sawtooth' },
    firewall:  { voice: 'noise', f: 540,  q: 0.5, dur: 0.52, gain: 0.24, sweep: -400, type: 'lowpass', thump: 58 },

    /* round 6: the podium, the orders off it, and the end of the whole thing */
    boss_in:   { voice: 'arp',   notes: [40, 39, 35, 28], step: 0.13, dur: 0.42, gain: 0.22, type: 'sawtooth' },
    bellow:    { voice: 'noise', f: 300,  q: 0.7, dur: 0.60, gain: 0.26, sweep: -220, type: 'lowpass', thump: 46 },
    order:     { voice: 'blip',  f: 760,  to: 430,  dur: 0.26, gain: 0.15, type: 'square' },
    silence:   { voice: 'noise', f: 2400, q: 0.6, dur: 0.55, gain: 0.20, sweep: -2200, type: 'highpass', thump: 70 },
    part_down: { voice: 'noise', f: 380,  q: 0.9, dur: 0.30, gain: 0.24, sweep: -260, type: 'lowpass', thump: 64 },
    boss_down: { voice: 'arp',   notes: [52, 45, 40, 33, 28], step: 0.12, dur: 0.45, gain: 0.24, type: 'sawtooth' },
    stage:     { voice: 'arp',   notes: [45, 52, 57, 64], step: 0.08, dur: 0.26, gain: 0.18, type: 'square' },
    victory:   { voice: 'arp',   notes: [40, 47, 52, 59, 64, 71, 76], step: 0.11, dur: 0.5, gain: 0.22, type: 'sawtooth' }
  };

  /* how often the same sfx may retrigger -- the horde generates a lot of hits */
  var THROTTLE = { hit: 0.045, swing: 0.05, swing_hit: 0.05, kill: 0.05, xp: 0.05, throw: 0.06, fire: 0.09,
                   banner: 0.10, shout: 0.28, splat: 0.10, smoke: 0.30, enemy_shot: 0.09,
                   ally_hit: 0.07, ally_down: 0.12, summon: 0.12, won: 0.15,
                   turned: 0.15, flare: 0.10, flare_hit: 0.08, sound_on: 0.8,
                   firewall: 0.25, chest: 0.20, chest_drop: 0.30, evolve: 0.50,
                   bellow: 0.35, order: 0.45, part_down: 0.20, silence: 1.0,
                   boss_in: 1.0, boss_down: 1.0, stage: 1.0, victory: 2.0 };

  /* classic waveshaper distortion curve */
  function makeCurve(amount) {
    var n = 1024, curve = new Float32Array(n), deg = Math.PI / 180, k = amount;
    for (var i = 0; i < n; i++) {
      var x = (i * 2) / n - 1;
      curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
    }
    return curve;
  }

  var AudioSys = {
    ctx: null,
    muted: false,
    unlocked: false,
    playing: false,          // true only when music is actually audible
    track: 'title',

    _wantMusic: false,
    _built: false,
    _nextTime: 0,
    _step: 0,
    _lastAt: {},
    _voices: 0,
    _intensity: 0,

    /* Called from the first real user gesture (key or pointer), and
       immediately under ?autoplay=1 (where the browser may still refuse --
       we retry on any later gesture). */
    unlock: function () {
      if (this.ctx) { this._resume(); return; }
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch (e) { this.ctx = null; return; }
      this._build();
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

    /* ------------------------------------------------------------ graph */
    _build: function () {
      if (this._built || !this.ctx) return;
      var ctx = this.ctx;

      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(ctx.destination);

      /* a little glue compression so the mix does not spike when the whole
         band and a dozen hits land on the same beat */
      if (ctx.createDynamicsCompressor) {
        this.comp = ctx.createDynamicsCompressor();
        this.comp.threshold.value = -14;
        this.comp.ratio.value = 6;
        this.comp.attack.value = 0.004;
        this.comp.release.value = 0.16;
        this.comp.connect(this.master);
      }
      var busOut = this.comp || this.master;

      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = 0.55;
      this.musicGain.connect(busOut);

      /* distortion -- the punk part */
      this.tone = ctx.createBiquadFilter();
      this.tone.type = 'lowpass';
      this.tone.frequency.value = 3000;
      this.tone.Q.value = 0.7;
      this.tone.connect(this.musicGain);

      this.drive = ctx.createWaveShaper();
      this.drive.curve = makeCurve(28);
      if ('oversample' in this.drive) this.drive.oversample = '2x';
      this.drive.connect(this.tone);

      this.preDrive = ctx.createGain();
      this.preDrive.gain.value = 0.62;
      this.preDrive.connect(this.drive);

      this.drumGain = ctx.createGain();
      this.drumGain.gain.value = 0.75;
      this.drumGain.connect(busOut);

      this.sfxGain = ctx.createGain();
      this.sfxGain.gain.value = 0.85;
      this.sfxGain.connect(busOut);

      /* one second of white noise, reused by every drum and noise sfx */
      var len = Math.floor(ctx.sampleRate);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;

      this._built = true;
      this._nextTime = ctx.currentTime + 0.08;
      this._step = 0;
    },

    setMuted: function (m) {
      this.muted = !!m;
      if (this.master) {
        var now = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(now);
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, now, 0.02);
      }
      if (!this.muted && this.ctx) this._nextTime = Math.max(this._nextTime, this.ctx.currentTime + 0.05);
      this.playing = this._audible();
    },

    toggleMute: function () {
      this.setMuted(!this.muted);
      return this.muted;
    },

    playMusic: function (which) {
      var next = which || 'title';
      if (this._wantMusic && this.track === next) return;
      this._wantMusic = true;
      this.track = TRACKS[next] ? next : 'title';
      this._step = 0;
      if (this.ctx) this._nextTime = this.ctx.currentTime + 0.06;
      this.playing = this._audible();
    },

    stopMusic: function () {
      this._wantMusic = false;
      this.playing = false;
    },

    _audible: function () {
      return !!(this._wantMusic && !this.muted && this.ctx &&
                this.ctx.state === 'running' && this._built);
    },

    /* --------------------------------------------------------- sequencer */
    update: function (dt, game) {
      if (!this.ctx) { this.playing = false; return; }
      this.unlocked = this.ctx.state === 'running';

      /* the mix leans harder as the street fills up */
      if (game) {
        var want = game.mode === 'running' ? Math.min(1, (game.enemies ? game.enemies.length : 0) / 90) : 0;
        this._intensity += (want - this._intensity) * Math.min(1, dt * 0.8);
        if (this.tone) {
          this.tone.frequency.setTargetAtTime(2400 + this._intensity * 2600, this.ctx.currentTime, 0.3);
        }
      }

      this.playing = this._audible();
      if (!this.playing) return;

      var trk = TRACKS[this.track] || TRACKS.title;
      var stepDur = 60 / trk.bpm / 4;
      var now = this.ctx.currentTime;
      if (this._nextTime < now) this._nextTime = now + 0.02;

      var guard = 0;
      while (this._nextTime < now + LOOKAHEAD && guard++ < 64) {
        this._scheduleStep(trk, this._step, this._nextTime, stepDur);
        this._step++;
        this._nextTime += stepDur;
      }
    },

    _scheduleStep: function (trk, step, t, stepDur) {
      var s = step % STEPS;
      var bar = Math.floor(step / STEPS) % trk.roots.length;
      var root_ = trk.roots[bar];

      if (trk.bass.charAt(s) === 'x') {
        this._note(root_, t, stepDur * 1.6, 0.34, 'sawtooth');
        if (trk.octave && s % 4 === 0) this._note(root_ + 12, t, stepDur * 1.2, 0.13, 'square');
      }
      /* power chord: root + fifth, short and choked, like a downstroke */
      if (trk.chug.charAt(s) === 'x') {
        this._note(root_ + 24, t, stepDur * 1.1, 0.10, 'sawtooth');
        this._note(root_ + 31, t, stepDur * 1.1, 0.08, 'sawtooth');
      }
      if (trk.kick.charAt(s) === 'x') this._kick(t);
      if (trk.snare.charAt(s) === 'x') this._snare(t);
      if (trk.hat.charAt(s) === 'x') this._hat(t, s % 4 === 0 ? 0.10 : 0.06);
      /* crash the top of every fourth bar */
      if (s === 0 && bar % 4 === 0) this._hat(t, 0.16, 0.5);
    },

    /* ------------------------------------------------------------ voices */
    _note: function (midi, t, dur, gain, type) {
      var ctx = this.ctx;
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = type || 'sawtooth';
      o.frequency.setValueAtTime(mtof(midi), t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.preDrive);
      o.start(t); o.stop(t + dur + 0.02);
    },

    _noise: function (t, dur, gain, type, f, q, sweepTo, dest) {
      var ctx = this.ctx;
      var src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      var bp = ctx.createBiquadFilter();
      bp.type = type || 'bandpass';
      bp.frequency.setValueAtTime(Math.max(40, f), t);
      if (sweepTo) bp.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), t + dur);
      bp.Q.value = q || 1;
      var g = ctx.createGain();
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(bp); bp.connect(g); g.connect(dest || this.drumGain);
      src.start(t); src.stop(t + dur + 0.02);
    },

    _kick: function (t) {
      var ctx = this.ctx;
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(46, t + 0.10);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.85, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g); g.connect(this.drumGain);
      o.start(t); o.stop(t + 0.2);
      this._noise(t, 0.03, 0.25, 'highpass', 1800, 0.5, 0, this.drumGain);
    },

    _snare: function (t) {
      this._noise(t, 0.13, 0.55, 'bandpass', 1900, 0.8, 900);
      var ctx = this.ctx;
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(220, t);
      o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
      g.gain.setValueAtTime(0.28, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      o.connect(g); g.connect(this.drumGain);
      o.start(t); o.stop(t + 0.12);
    },

    _hat: function (t, gain, dur) {
      this._noise(t, dur || 0.035, gain, 'highpass', 7200, 0.6, 0);
    },

    /* ------------------------------------------------- game -> audio bus */
    event: function (name) {
      if (!this.ctx || !this._built || this.muted) return;
      if (this.ctx.state !== 'running') return;
      var def = SFX[name];
      if (!def) return;

      var now = this.ctx.currentTime;
      var th = THROTTLE[name];
      if (th) {
        if (this._lastAt[name] !== undefined && now - this._lastAt[name] < th) return;
        this._lastAt[name] = now;
      }
      /* hard cap so a big kill cluster cannot open fifty oscillators */
      if (this._voices > 24) return;
      this._voices++;
      var self = this;
      root.setTimeout(function () { self._voices--; }, 300);

      if (def.voice === 'noise') {
        this._noise(now, def.dur, def.gain, def.type, def.f, def.q,
          def.sweep ? def.f + def.sweep : 0, this.sfxGain);
        if (def.thump) {
          var o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = 'sine';
          o.frequency.setValueAtTime(def.thump, now);
          o.frequency.exponentialRampToValueAtTime(def.thump * 0.5, now + 0.09);
          g.gain.setValueAtTime(def.gain * 0.8, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
          o.connect(g); g.connect(this.sfxGain);
          o.start(now); o.stop(now + 0.15);
        }
      } else if (def.voice === 'blip') {
        var o2 = this.ctx.createOscillator(), g2 = this.ctx.createGain();
        o2.type = def.type || 'square';
        o2.frequency.setValueAtTime(def.f, now);
        o2.frequency.exponentialRampToValueAtTime(def.to || def.f, now + def.dur);
        g2.gain.setValueAtTime(0.0001, now);
        g2.gain.exponentialRampToValueAtTime(def.gain, now + 0.008);
        g2.gain.exponentialRampToValueAtTime(0.0001, now + def.dur);
        o2.connect(g2); g2.connect(this.sfxGain);
        o2.start(now); o2.stop(now + def.dur + 0.02);
      } else if (def.voice === 'arp') {
        for (var i = 0; i < def.notes.length; i++) {
          var t = now + i * def.step;
          var o3 = this.ctx.createOscillator(), g3 = this.ctx.createGain();
          o3.type = def.type || 'sawtooth';
          o3.frequency.setValueAtTime(mtof(def.notes[i]), t);
          g3.gain.setValueAtTime(0.0001, t);
          g3.gain.exponentialRampToValueAtTime(def.gain, t + 0.01);
          g3.gain.exponentialRampToValueAtTime(0.0001, t + def.dur);
          o3.connect(g3); g3.connect(this.sfxGain);
          o3.start(t); o3.stop(t + def.dur + 0.02);
        }
      }
    },

    state: function () {
      return { playing: this.playing, muted: this.muted };
    }
  };

  root.AudioSys = AudioSys;
})(window);
