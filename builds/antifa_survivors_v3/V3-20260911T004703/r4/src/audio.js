/*
 * Antifa Survivors — WebAudio engine.
 *
 * Round 2: a proper PUNK ROCK soundtrack — 185 bpm, a driving oscillator
 * bass (sawtooth + square) and a square/saw "guitar" power-chord crunch,
 * both slammed through a WaveShaperNode distortion, over a noise-based
 * drum kit (kick / snare backbeat / hi-hats). It plays on the title screen
 * and throughout a run, and is mutable with M (keyboard) or the on-screen
 * speaker button (touch). One-shot SFX are layered on top.
 *
 * Public API (stable across rounds):
 *   Audio.start()     — create + resume the AudioContext (call on first
 *                       user gesture; browsers block audio until then).
 *                       Under ?autoplay=1 it is retried on every input
 *                       event until the browser allows it.
 *   Audio.playMusic() — (re)start the music scheduler for the current
 *                       intensity.
 *   Audio.setIntensity(0|1|2) — 0 title / 1 run / 2 boss; drives the
 *                       distortion drive and whether the guitar plays.
 *   Audio.sfx(name)   — one-shot effect: 'swing','hit','hurt','levelup',
 *                       'death','start','pickup','throw','chain','shatter','wave'
 *   Audio.setMuted(bool), Audio.toggleMute(), Audio.isMuted(),
 *   Audio.muted (getter), Audio.playing (getter), Audio.musicOn (getter)
 */
(function () {
  'use strict';

  let ctx = null;
  let muted = false;
  let intensity = 0;          // 0 title, 1 run, 2 boss
  let musicOn = false;
  let musicTimer = null;
  let nextNoteTime = 0;
  let step = 0;
  let bar = 0;

  const BPM = 185;                    // squarely in the 170-200 punk band
  const EIGHTH = 60 / BPM / 2;        // one 8th note, in seconds

  // ---------------------------------------------------------------- ctx + graph
  function makeDistortionCurve(drive) {
    // tanh-based soft/hard clip; higher drive = more grind.
    const n = ctx.sampleRate;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh(x * drive);
    }
    return curve;
  }

  function ensureCtx() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();

    const A = (window.__afAudio = window.__afAudio || {});
    A.master = ctx.createGain();
    A.master.gain.value = muted ? 0 : 0.5;
    A.master.connect(ctx.destination);

    // The distortion path: two input gains -> WaveShaper -> lowpass -> master.
    // Drums stay clean (direct to master); bass + guitar go through the grind.
    A.distort = ctx.createWaveShaper();
    A.distort.curve = makeDistortionCurve(18);
    A.distort.oversample = '4x';
    A.distortLP = ctx.createBiquadFilter();
    A.distortLP.type = 'lowpass';
    A.distortLP.frequency.value = 1600;
    A.distortLP.connect(A.master);
    A.distort.connect(A.distortLP);
    A.drive = ctx.createGain();       // pre-distortion drive (intensity)
    A.drive.gain.value = 1;
    A.drive.connect(A.distort);
    A.bassIn = ctx.createGain(); A.bassIn.connect(A.drive);
    A.guitarIn = ctx.createGain(); A.guitarIn.connect(A.drive);

    // shared noise buffer for the whole drum kit
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    A.noise = buf;

    return ctx;
  }

  function master() { return window.__afAudio ? window.__afAudio.master : null; }

  function applyMute() {
    if (ctx && master()) master().gain.setTargetAtTime(muted ? 0 : 0.5, ctx.currentTime, 0.01);
  }

  function applyIntensity() {
    if (ctx && window.__afAudio) {
      // harder drive in the run / boss; the title is a touch gentler.
      window.__afAudio.drive.gain.setTargetAtTime(1 + intensity * 0.35, ctx.currentTime, 0.05);
    }
  }

  function envGain(t, peak, dec) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    return g;
  }

  // ---------------------------------------------------------------- music
  // A two-bar E-minor punk riff. Bass chugs in 8ths; the guitar stabs a
  // power chord on the offbeats; kick drives the 1 and 3, snare backbeats.
  const BASS = [
    82.4, 82.4, 82.4, 82.4,          // bar 1A: E  chug
    146.8, 146.8, 110, 110,          // bar 1B: D  -> A
    82.4, 82.4, 98, 98,              // bar 2A: E  -> G
    123.5, 110, 98, 82.4,            // bar 2B: B -> A G E (turnaround)
  ];
  const KICK = { 0: 1, 4: 0.4, 8: 1, 12: 0.45 };     // driving, accented 1 & 3
  const SNARE = { 4: 1, 12: 1 };                     // the backbeat
  const HAT_OPEN = { 2: 1, 10: 1 };                  // open hat on the "and"
  const GUITAR = {                                    // offbeat power chords
    2: [98, 146.8], 6: [110, 164.8], 10: [98, 146.8], 14: [123.5, 185],
  };

  function playBass(t, freq) {
    if (!freq) return;
    const A = window.__afAudio;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900 + intensity * 400;
    const g = envGain(t, 0.32, 0.15);
    // saw + square summed = thick aggressive punk bass
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = freq;
    const o2 = ctx.createOscillator(); o2.type = 'square';   o2.frequency.value = freq;
    const mix = ctx.createGain(); mix.gain.value = 0.5;
    o1.connect(mix); o2.connect(mix);
    mix.connect(lp).connect(g).connect(A.bassIn);
    o1.start(t); o1.stop(t + 0.2);
    o2.start(t); o2.stop(t + 0.2);
  }

  function playGuitar(t, freqs) {
    if (!freqs) return;
    if (intensity < 1) return;                    // guitar only in the run
    const A = window.__afAudio;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;
    const g = envGain(t, 0.12, 0.16);
    for (const f of freqs) {                       // the power chord (root + fifth)
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      o.connect(lp);
    }
    lp.connect(g).connect(A.guitarIn);
  }

  function playKick(t, vel) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(170, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    const g = envGain(t, 0.5 * (vel || 1), 0.14);
    o.connect(g).connect(master());
    o.start(t); o.stop(t + 0.16);
  }

  function playSnare(t, vel) {
    const s = ctx.createBufferSource();
    s.buffer = window.__afAudio.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 0.9;
    const g = envGain(t, 0.28 * (vel || 1), 0.1);
    s.connect(bp).connect(g).connect(master());
    s.start(t); s.stop(t + 0.14);
  }

  function playHat(t, open) {
    const s = ctx.createBufferSource();
    s.buffer = window.__afAudio.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 7500;
    const g = envGain(t, open ? 0.09 : 0.055, open ? 0.12 : 0.035);
    s.connect(hp).connect(g).connect(master());
    s.start(t); s.stop(t + 0.15);
  }

  function schedulerTick() {
    if (!ctx || ctx.state !== 'running') return;
    while (nextNoteTime < ctx.currentTime + 0.12) {
      const s = step % 16;
      playBass(nextNoteTime, BASS[s]);
      if (KICK[s] !== undefined) playKick(nextNoteTime, KICK[s]);
      if (SNARE[s] !== undefined) playSnare(nextNoteTime, SNARE[s]);
      playHat(nextNoteTime, HAT_OPEN[s] !== undefined);
      playGuitar(nextNoteTime, GUITAR[s]);
      nextNoteTime += EIGHTH;
      step++;
      if (step % 16 === 0) bar++;
    }
  }

  // ---------------------------------------------------------------- sfx
  function tone(type, f0, f1, t0, dur, peak, dest) {
    if (!ctx || muted) return;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(1, f0), t0);
    if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    const g = envGain(t0, peak, dur);
    o.connect(g).connect(dest || master());
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  function noiseBurst(t0, dur, peak, filterType, freq, q) {
    if (!ctx || muted) return;
    const s = ctx.createBufferSource();
    s.buffer = window.__afAudio.noise;
    const f = ctx.createBiquadFilter();
    f.type = filterType || 'lowpass';
    f.frequency.value = freq || 1200;
    if (q) f.Q.value = q;
    const g = envGain(t0, peak, dur);
    s.connect(f).connect(g).connect(master());
    s.start(t0); s.stop(t0 + dur + 0.02);
  }

  const SFX = {
    swing(t) { // bat whoosh: rising noise sweep
      noiseBurst(t, 0.12, 0.12, 'bandpass', 900, 1.4);
      noiseBurst(t + 0.05, 0.1, 0.1, 'bandpass', 1600, 1.6);
    },
    hit(t) { // thud + click
      tone('sine', 170, 55, t, 0.08, 0.4);
      noiseBurst(t, 0.05, 0.24, 'lowpass', 2600);
    },
    hurt(t) {
      tone('sawtooth', 220, 90, t, 0.22, 0.3);
      noiseBurst(t, 0.18, 0.2, 'lowpass', 700);
    },
    levelup(t) {
      [440, 554, 659, 880].forEach((f, i) => tone('square', f, f, t + i * 0.07, 0.14, 0.16));
    },
    death(t) {
      tone('sawtooth', 320, 40, t, 0.9, 0.4);
      noiseBurst(t + 0.1, 0.7, 0.25, 'lowpass', 500);
    },
    start(t) {
      [220, 330, 440].forEach((f, i) => tone('square', f, f, t + i * 0.06, 0.1, 0.18));
    },
    pickup(t) {
      tone('triangle', 880, 1320, t, 0.1, 0.2);
    },
    throw(t) { // whoosh for brick / molotov lobs
      noiseBurst(t, 0.16, 0.12, 'bandpass', 500, 1.2);
      tone('sine', 320, 140, t, 0.14, 0.18);
    },
    chain(t) { // metallic flick out + back
      tone('square', 700, 900, t, 0.09, 0.14);
      noiseBurst(t, 0.1, 0.1, 'highpass', 3000);
    },
    shatter(t) { // molotov glass break + ignite
      noiseBurst(t, 0.18, 0.26, 'highpass', 4000);
      noiseBurst(t + 0.08, 0.4, 0.16, 'bandpass', 1200, 1.0);
      tone('sawtooth', 200, 60, t + 0.05, 0.3, 0.12);
    },
    wave(t) { // wave-change sting
      [110, 165, 220].forEach((f, i) => tone('sawtooth', f, f, t + i * 0.05, 0.18, 0.14));
      noiseBurst(t, 0.2, 0.14, 'bandpass', 800, 1.4);
    },
  };

  // ---------------------------------------------------------------- public API
  const Audio = {
    started: false,

    start() {
      const c = ensureCtx();
      if (!c) return false;
      applyIntensity();
      if (c.state === 'running') { this.started = true; return true; }
      c.resume().then(() => { this.started = true; applyIntensity(); }, () => {});
      return false;
    },

    setMuted(m) { muted = !!m; applyMute(); },
    toggleMute() { this.setMuted(!muted); return muted; },
    isMuted() { return muted; },
    get muted() { return muted; },                 // <-- fixes the latent bug
    get playing() { return musicOn && !muted && !!ctx && ctx.state === 'running'; },
    get musicOn() { return musicOn; },

    setIntensity(v) { intensity = v | 0; applyIntensity(); },

    playMusic() {
      if (!ctx || ctx.state !== 'running') return;
      applyIntensity();
      if (musicOn) this.stopMusic();
      musicOn = true;
      step = 0; bar = 0;
      nextNoteTime = ctx.currentTime + 0.06;
      musicTimer = setInterval(schedulerTick, 25);
    },

    stopMusic() {
      if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
      musicOn = false;
    },

    // game.js calls this on death; stop the band (one-shot SFX still work).
    stop() { this.stopMusic(); },

    sfx(name) {
      if (!ctx || ctx.state !== 'running') return;
      if (muted) return;
      const t = ctx.currentTime;
      const fn = SFX[name];
      if (fn) fn(t);
    },
  };

  window.Audio = Audio;
})();
