// ---------------------------------------------------------------------------
// Antifa Survivors -- procedural punk-rock soundtrack (Round 2)
// Oscillator bass line + noise-synthesised drums, driven through a
// WaveShaperNode for distortion, scheduled with a lookahead step sequencer.
// No audio files: everything here is synthesised at runtime.
// ---------------------------------------------------------------------------

(function () {
  'use strict';

  const BPM = 184; // 170-200bpm punk tempo
  const STEPS_PER_BAR = 16;
  const BASE_FREQ = 82.41; // E2, bass root

  // Semitone offsets per 16th-note step; null = rest. Driving 8th-note
  // "gallop" bassline typical of punk, with a couple of accented steps.
  const BASS_STEPS = [0, null, 0, null, 0, null, 7, null, 0, null, 0, null, 0, null, 5, 7];
  const KICK_STEPS = [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0];
  const SNARE_STEPS = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];
  const HAT_STEPS = [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0];
  // One chord (root semitone offset) per bar, four-bar loop.
  const PROGRESSION = [0, -4, -7, -5];

  const A = {
    ctx: null,
    master: null,
    distortion: null,
    bassBus: null,
    drumBus: null,
    noiseBuffer: null,
    muted: false,
    started: false,
    stepDur: 60 / BPM / 4,
    nextStepTime: 0,
    currentStep: 0,
    barCount: 0,
    lookahead: 0.12,
    timerId: null,
    targetGain: 0.5,
  };

  function makeDistortionCurve(amount) {
    const n = 44100;
    const curve = new Float32Array(n);
    const deg = Math.PI / 180;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  function createNoiseBuffer(ctx) {
    const len = ctx.sampleRate * 1;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function init() {
    if (A.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    A.ctx = ctx;

    A.master = ctx.createGain();
    A.master.gain.value = A.muted ? 0 : A.targetGain;
    A.master.connect(ctx.destination);

    A.distortion = ctx.createWaveShaper();
    A.distortion.curve = makeDistortionCurve(55);
    A.distortion.oversample = '4x';
    A.distortion.connect(A.master);

    A.bassBus = ctx.createGain();
    A.bassBus.gain.value = 0.9;
    A.bassBus.connect(A.distortion);

    A.drumBus = ctx.createGain();
    A.drumBus.gain.value = 0.8;
    A.drumBus.connect(A.master);

    A.noiseBuffer = createNoiseBuffer(ctx);

    A.nextStepTime = ctx.currentTime + 0.05;
    scheduleLoop();
    tryResume();
  }

  function tryResume() {
    if (A.ctx && A.ctx.state === 'suspended') {
      A.ctx.resume().catch(() => {});
    }
  }

  function freqFor(semitone) {
    return BASE_FREQ * Math.pow(2, semitone / 12);
  }

  function playBassNote(freq, time, dur) {
    const ctx = A.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.exponentialRampToValueAtTime(0.9, time + 0.012);
    env.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(env);
    env.connect(A.bassBus);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  function playNoiseHit(time, { filterType, freq, q, decay, gain }) {
    const ctx = A.ctx;
    const src = ctx.createBufferSource();
    src.buffer = A.noiseBuffer;
    const filt = ctx.createBiquadFilter();
    filt.type = filterType;
    filt.frequency.setValueAtTime(freq, time);
    if (q) filt.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, time);
    env.gain.exponentialRampToValueAtTime(0.001, time + decay);
    src.connect(filt);
    filt.connect(env);
    env.connect(A.drumBus);
    src.start(time);
    src.stop(time + decay + 0.02);
  }

  function playKick(time) {
    playNoiseHit(time, { filterType: 'lowpass', freq: 180, q: 0.7, decay: 0.16, gain: 1.0 });
  }
  function playSnare(time) {
    playNoiseHit(time, { filterType: 'bandpass', freq: 1800, q: 0.9, decay: 0.14, gain: 0.85 });
  }
  function playHat(time) {
    playNoiseHit(time, { filterType: 'highpass', freq: 7500, q: 0.5, decay: 0.045, gain: 0.5 });
  }

  function scheduleStep(step, time) {
    const bar = A.barCount % PROGRESSION.length;
    const rootOffset = PROGRESSION[bar];
    const semitone = BASS_STEPS[step];
    if (semitone !== null) {
      playBassNote(freqFor(rootOffset + semitone), time, A.stepDur * 1.05);
    }
    if (KICK_STEPS[step]) playKick(time);
    if (SNARE_STEPS[step]) playSnare(time);
    if (HAT_STEPS[step]) playHat(time);
  }

  function scheduleLoop() {
    if (!A.ctx) return;
    while (A.nextStepTime < A.ctx.currentTime + A.lookahead) {
      scheduleStep(A.currentStep, A.nextStepTime);
      A.nextStepTime += A.stepDur;
      A.currentStep++;
      if (A.currentStep >= STEPS_PER_BAR) {
        A.currentStep = 0;
        A.barCount++;
      }
    }
    A.timerId = setTimeout(scheduleLoop, 30);
  }

  function stinger() {
    if (!A.ctx) return;
    const ctx = A.ctx;
    const now = ctx.currentTime + 0.02;
    const notes = [0, 4, 7, 12];
    notes.forEach((semi, i) => {
      const t = now + i * 0.07;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freqFor(semi + 12), t);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(0.35, t + 0.01);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(env);
      env.connect(A.master);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  // ---- one-shot sound effects, mixed alongside the soundtrack ---------------
  // Every hit/kill in a session can fire several of these in one frame (a
  // whip swing connecting with a pack), so these stay deliberately cheap:
  // one noise burst or a handful of short oscillators, never a persistent
  // node. game.js additionally throttles call frequency on its side.
  function hitTick(strength, low) {
    if (!A.ctx) return;
    const ctx = A.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = A.noiseBuffer;
    const filt = ctx.createBiquadFilter();
    filt.type = low ? 'bandpass' : 'highpass';
    filt.frequency.setValueAtTime(low ? 900 : 3400, t);
    filt.Q.value = low ? 1.2 : 0.6;
    const env = ctx.createGain();
    const g = 0.1 + Math.min(1, Math.max(0, strength || 0)) * 0.26;
    env.gain.setValueAtTime(g, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    src.connect(filt);
    filt.connect(env);
    env.connect(A.drumBus);
    src.start(t);
    src.stop(t + 0.08);
  }

  function killPop(big) {
    if (!A.ctx) return;
    const ctx = A.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(big ? 520 : 620, t);
    osc.frequency.exponentialRampToValueAtTime(big ? 130 : 180, t + (big ? 0.22 : 0.12));
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(big ? 0.4 : 0.22, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.001, t + (big ? 0.26 : 0.14));
    osc.connect(env);
    env.connect(A.master);
    osc.start(t);
    osc.stop(t + (big ? 0.3 : 0.16));
  }

  // Distinct from the boss stinger() (square power-chord) -- a brighter
  // triangle-wave ascending run so a level-up reads differently at a glance
  // (ear) from a boss arriving.
  function levelUp() {
    if (!A.ctx) return;
    const ctx = A.ctx;
    const now = ctx.currentTime + 0.01;
    const notes = [0, 5, 9, 16];
    notes.forEach((semi, i) => {
      const t = now + i * 0.06;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqFor(semi + 24), t);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(env);
      env.connect(A.master);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  function gameOverCue() {
    if (!A.ctx) return;
    const ctx = A.ctx;
    const now = ctx.currentTime + 0.05;
    const notes = [0, -3, -7, -12];
    notes.forEach((semi, i) => {
      const t = now + i * 0.16;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freqFor(semi), t);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(0.26, t + 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      osc.connect(env);
      env.connect(A.master);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  }

  function victoryCue() {
    if (!A.ctx) return;
    const ctx = A.ctx;
    const now = ctx.currentTime + 0.02;
    const notes = [0, 4, 7, 12, 16, 19];
    notes.forEach((semi, i) => {
      const t = now + i * 0.09;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freqFor(semi + 12), t);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(0.32, t + 0.01);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(env);
      env.connect(A.master);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  // Soundtrack reacting to game state: while a boss is up, push the bass
  // and drums louder/harder through the existing distortion chain rather
  // than layering in new instruments, so it reads as "the same band playing
  // harder" instead of a separate boss theme.
  function setBossIntensity(active) {
    A.bossIntensity = active;
    if (!A.ctx || !A.bassBus || !A.drumBus) return;
    const now = A.ctx.currentTime;
    A.bassBus.gain.cancelScheduledValues(now);
    A.bassBus.gain.setValueAtTime(A.bassBus.gain.value, now);
    A.bassBus.gain.linearRampToValueAtTime(active ? 1.15 : 0.9, now + 0.8);
    A.drumBus.gain.cancelScheduledValues(now);
    A.drumBus.gain.setValueAtTime(A.drumBus.gain.value, now);
    A.drumBus.gain.linearRampToValueAtTime(active ? 1.05 : 0.8, now + 0.8);
  }

  function duck() {
    if (!A.ctx || !A.master) return;
    const now = A.ctx.currentTime;
    A.master.gain.cancelScheduledValues(now);
    A.master.gain.setValueAtTime(A.master.gain.value, now);
    A.master.gain.linearRampToValueAtTime(A.muted ? 0 : A.targetGain * 0.22, now + 0.7);
  }

  function restore() {
    if (!A.ctx || !A.master) return;
    const now = A.ctx.currentTime;
    A.master.gain.cancelScheduledValues(now);
    A.master.gain.setValueAtTime(A.master.gain.value, now);
    A.master.gain.linearRampToValueAtTime(A.muted ? 0 : A.targetGain, now + 0.4);
  }

  function setMuted(m) {
    A.muted = m;
    if (A.ctx && A.master) {
      const now = A.ctx.currentTime;
      A.master.gain.cancelScheduledValues(now);
      A.master.gain.setValueAtTime(A.master.gain.value, now);
      A.master.gain.linearRampToValueAtTime(A.muted ? 0 : A.targetGain, now + 0.08);
    }
  }

  window.GAME_AUDIO = {
    init,
    resume: tryResume,
    toggleMute() { setMuted(!A.muted); return A.muted; },
    setMuted,
    isMuted() { return A.muted; },
    isPlaying() { return !!(A.ctx && A.ctx.state === 'running'); },
    stinger,
    duck,
    restore,
    hitTick,
    killPop,
    levelUp,
    gameOverCue,
    victoryCue,
    setBossIntensity,
  };
})();
