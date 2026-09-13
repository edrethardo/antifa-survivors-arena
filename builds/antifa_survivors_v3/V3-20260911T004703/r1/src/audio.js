/*
 * Antifa Survivors — WebAudio engine.
 *
 * Round 1: procedural 2-bar synthwave/industrial loop (bass + noise hat +
 * kick) with a per-event SFX bank (bat swing, hit, hurt, level up, death,
 * start). A procedural PUNK ROCK engine (distorted bass, drum kit, boss /
 * level-up / death reaction) is introduced in round 2 — the API below is
 * already shaped for it:
 *
 *   Audio.start()     — create + resume the AudioContext (call on first
 *                       user gesture; browsers block audio until then).
 *                       Under ?autoplay=1 it is retried on every input
 *                       event until the browser allows it.
 *   Audio.playMusic() — (re)start the music scheduler for the current
 *                       mode/intensity.
 *   Audio.sfx(name)   — play a one-shot effect:
 *                       'swing','hit','hurt','levelup','death','start','pickup'
 *   Audio.setMuted(bool), Audio.toggleMute()
 */
(function () {
  'use strict';

  let ctx = null;
  let musicNodes = [];
  let musicTimer = null;
  let musicOn = false;
  let muted = false;
  let musicIntensity = 0; // 0 = calm (title), 1 = run, 2 = boss (round 2+)
  let nextNoteTime = 0;
  let step = 0;

  const BPM = 140; // round 1; the punk engine (170-200 bpm) lands in round 2
  const EIGHTEEN = 60 / BPM / 2; // 8th note in seconds

  function ensureCtx() {
    if (ctx) {
      if (ctx.state === 'suspended') { ctx.resume(); }
      return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    return ctx;
  }

  function masterVolume() {
    if (!ctx) return;
    if (ctx.destination) {
      const m = ctx.createGain();
      m.gain.value = muted ? 0 : 0.5;
      m.connect(ctx.destination);
      window.__afAudio = window.__afAudio || {};
      window.__afAudio.master = m;
    }
  }

  function applyMute() {
    const m = window.__afAudio && window.__afAudio.master;
    if (m) m.gain.setTargetAtTime(muted ? 0 : 0.5, ctx.currentTime, 0.01);
  }

  // --- music: 8th-note scheduler with a 2-bar pattern ---------------------

  const BASSLINE = [ // 2 bars of 8ths: E1 E1 E2 E1 G1 A1 B1 A1 ...
    41.2, 0, 41.2, 41.2, 82.4, 41.2, 0, 41.2,
    49.0, 49.0, 98.0, 49.0, 55.0, 55.0, 110.0, 82.4,
  ];
  const KICK_STEPS = { 0: true, 3: true, 6: true, 8: true, 11: true, 14: true };
  const HAT_STEPS = { 1: true, 3: true, 5: true, 7: true, 9: true, 11: true, 13: true, 15: true };
  const SNARE_STEPS = { 4: true, 12: true };
  const LEAD_STEPS = { // sparse melodic blip (round 2 turns this into punk guitar)
    0: 164.8, 6: 196.0, 10: 220.0, 14: 196.0,
  };

  function noiseBuffer() {
    if (window.__afAudio && window.__afAudio.noise) return window.__afAudio.noise;
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    window.__afAudio = window.__afAudio || {};
    window.__afAudio.noise = buf;
    return buf;
  }

  function envGain(t, peak, dec) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    return g;
  }

  function playBass(t, freq) {
    if (!freq) return;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(freq, t);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(380 + musicIntensity * 500, t);
    const g = envGain(t, 0.30, 0.16);
    o.connect(lp).connect(g).connect(window.__afAudio.master);
    o.start(t); o.stop(t + 0.2);
  }

  function playKick(t) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.11);
    const g = envGain(t, 0.55, 0.13);
    o.connect(g).connect(window.__afAudio.master);
    o.start(t); o.stop(t + 0.15);
  }

  function playHat(t, open) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuffer();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7000;
    const g = envGain(t, open ? 0.10 : 0.07, open ? 0.12 : 0.04);
    s.connect(hp).connect(g).connect(window.__afAudio.master);
    s.start(t); s.stop(t + 0.15);
  }

  function playSnare(t) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuffer();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 0.8;
    const g = envGain(t, 0.22, 0.09);
    s.connect(bp).connect(g).connect(window.__afAudio.master);
    s.start(t);
    s.stop(t + 0.12);
  }

  function playLead(t, freq) {
    if (!freq) return;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(freq, t);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    const g = envGain(t, 0.06, 0.22);
    o.connect(lp).connect(g).connect(window.__afAudio.master);
    o.start(t); o.stop(t + 0.25);
  }

  function schedulerTick() {
    while (nextNoteTime < ctx.currentTime + 0.12) {
      const s = step % 16;
      playBass(nextNoteTime, BASSLINE[s]);
      if (KICK_STEPS[s]) playKick(nextNoteTime);
      if (SNARE_STEPS[s]) playSnare(nextNoteTime);
      if (HAT_STEPS[s]) playHat(nextNoteTime, s % 4 === 3);
      playLead(nextNoteTime, LEAD_STEPS[s]);
      nextNoteTime += EIGHTEEN;
      step++;
    }
  }

  // --- one-shot effects ----------------------------------------------------

  function tone(type, f0, f1, t0, dur, peak, dest) {
    if (!ctx || muted) return;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(1, f0), t0);
    if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    const g = envGain(t0, peak, dur);
    o.connect(g).connect(dest || window.__afAudio.master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  function noiseBurst(t0, dur, peak, filterType, freq, q) {
    if (!ctx || muted) return;
    const s = ctx.createBufferSource();
    s.buffer = noiseBuffer();
    const f = ctx.createBiquadFilter();
    f.type = filterType || 'lowpass';
    f.frequency.value = freq || 1200;
    if (q) f.Q.value = q;
    const g = envGain(t0, peak, dur);
    s.connect(f).connect(g).connect(window.__afAudio.master);
    s.start(t0); s.stop(t0 + dur + 0.02);
  }

  const SFX = {
    swing(t) { // whoosh: rising noise sweep
      noiseBurst(t, 0.12, 0.12, 'bandpass', 900, 1.4);
      noiseBurst(t + 0.05, 0.10, 0.10, 'bandpass', 1600, 1.6);
    },
    hit(t) { // thud + click
      tone('sine', 160, 55, t, 0.08, 0.4);
      noiseBurst(t, 0.05, 0.25, 'lowpass', 2400);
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
  };

  const Audio = {
    started: false,

    // Call on any user gesture (or the autoplay title loop). Returns true
    // when the context is running NOW; a pending resume flips started=true
    // when it lands, and we keep retrying while the browser refuses.
    start() {
      const c = ensureCtx();
      if (!c) return false;
      if (c.state === 'running') { this.started = true; return true; }
      c.resume().then(() => { this.started = true; }, () => {});
      return false;
    },

    setMuted(m) {
      muted = !!m;
      applyMute();
    },
    toggleMute() {
      this.setMuted(!muted);
      return muted;
    },
    isMuted() { return muted; },

    setIntensity(v) { musicIntensity = v | 0; },

    // (Re)start the music loop. Safe to call repeatedly.
    playMusic() {
      if (!ctx || ctx.state !== 'running') return;
      masterVolume();
      if (musicOn) { this.stopMusic(); }
      musicOn = true;
      step = 0;
      nextNoteTime = ctx.currentTime + 0.06;
      musicTimer = setInterval(schedulerTick, 25);
    },

    stopMusic() {
      if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
      musicOn = false;
    },

    get musicOn() { return musicOn; },

    sfx(name) {
      if (!ctx || ctx.state !== 'running') return;
      if (muted) return;
      masterVolume();
      const t = ctx.currentTime;
      const fn = SFX[name];
      if (fn) fn(t);
    },
  };

  window.Audio = Audio;
})();
