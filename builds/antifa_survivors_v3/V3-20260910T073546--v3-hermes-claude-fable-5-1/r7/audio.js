// ============================================================================
// Antifa Survivors -- procedural punk rock soundtrack (WebAudio).
// Oscillator bass + distorted power-chord "guitar" through a WaveShaperNode,
// noise-buffer drums, 184 bpm, lookahead scheduler. Reacts to game events.
// ============================================================================
'use strict';

const AUDIO = (function () {
  const A = {
    ctx: null, master: null, muted: false, playing: false,
    bpm: 184, started: false, mode: 'title', // title | run | boss | dead
    _nextNote: 0, _step: 0, _timer: null, _lastGesture: 0,
  };

  // Chord progressions in semitones relative to E1 (bass) -- punk power chords.
  const PROGS = {
    title: [0, 0, 5, 7,   0, 0, 5, 3],            // E E A B  E E A G
    run:   [0, 5, 7, 5,   0, 5, 10, 7],           // E A B A  E A D B
    victory: [0, 5, 7, 7, 0, 5, 10, 12],
    boss:  [0, 1, 0, 6,   0, 1, 3, 1],            // chromatic, menacing
    dead:  [0, -2, -4, -5],
  };
  const E1 = 41.2;
  const f = (semi, oct) => E1 * Math.pow(2, semi / 12) * Math.pow(2, oct || 0);

  function makeDistCurve(amount) {
    const n = 2048, curve = new Float32Array(n), k = amount;
    for (let i = 0; i < n; i++) { const x = (i * 2) / n - 1; curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x)); }
    return curve;
  }

  function init() {
    if (A.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    A.ctx = ctx;
    A.master = ctx.createGain(); A.master.gain.value = A.muted ? 0 : 0.5;
    A.musicGain = ctx.createGain(); A.musicGain.gain.value = 1; A.musicGain.connect(A.master);
    // gentle compressor so the distortion doesn't clip the master
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    A.master.connect(comp); comp.connect(ctx.destination);
    // guitar chain: osc -> waveshaper (heavy) -> lowpass -> gain
    A.guitarDist = ctx.createWaveShaper(); A.guitarDist.curve = makeDistCurve(120); A.guitarDist.oversample = '2x';
    A.guitarLP = ctx.createBiquadFilter(); A.guitarLP.type = 'lowpass'; A.guitarLP.frequency.value = 2600;
    A.guitarGain = ctx.createGain(); A.guitarGain.gain.value = 0.28;
    A.guitarDist.connect(A.guitarLP); A.guitarLP.connect(A.guitarGain); A.guitarGain.connect(A.musicGain);
    // bass chain: osc -> waveshaper (mild) -> lowpass -> gain
    A.bassDist = ctx.createWaveShaper(); A.bassDist.curve = makeDistCurve(25);
    A.bassLP = ctx.createBiquadFilter(); A.bassLP.type = 'lowpass'; A.bassLP.frequency.value = 700;
    A.bassGain = ctx.createGain(); A.bassGain.gain.value = 0.6;
    A.bassDist.connect(A.bassLP); A.bassLP.connect(A.bassGain); A.bassGain.connect(A.musicGain);
    // drums bus
    A.drumGain = ctx.createGain(); A.drumGain.gain.value = 0.9; A.drumGain.connect(A.musicGain);
    // noise buffer (1 s white noise)
    const len = ctx.sampleRate;
    A.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = A.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // sfx bus
    A.sfxGain = ctx.createGain(); A.sfxGain.gain.value = 0.5; A.sfxGain.connect(A.master);
    A.started = true;
    A._nextNote = ctx.currentTime + 0.05; A._step = 0;
    if (A._timer) clearInterval(A._timer);
    A._timer = setInterval(schedule, 25);
    ctx.onstatechange = updatePlaying;
    updatePlaying();
  }

  function updatePlaying() { A.playing = !!(A.ctx && A.ctx.state === 'running' && !A.muted && A.started); }

  // Called on every user gesture and (under autoplay) periodically.
  function unlock() {
    init();
    if (!A.ctx) return;
    if (A.ctx.state !== 'running') A.ctx.resume().then(updatePlaying, () => {});
    updatePlaying();
  }

  function toggleMute() {
    A.muted = !A.muted;
    if (A.master) A.master.gain.setTargetAtTime(A.muted ? 0 : 0.5, A.ctx.currentTime, 0.02);
    updatePlaying();
  }

  // --- instruments ------------------------------------------------------
  function bassNote(t, semi, dur) {
    const ctx = A.ctx;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f(semi, 0);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.005);
    g.gain.setValueAtTime(1, t + dur * 0.7); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g); g.connect(A.bassDist); o.start(t); o.stop(t + dur + 0.02);
  }
  function powerChord(t, semi, dur, accent) {
    const ctx = A.ctx;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(accent ? 1 : 0.7, t + 0.004);
    g.gain.setValueAtTime(accent ? 1 : 0.7, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    g.connect(A.guitarDist);
    for (const iv of [0, 7, 12]) {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f(semi + iv, 2);
      o.detune.value = (Math.random() - 0.5) * 12;
      o.connect(g); o.start(t); o.stop(t + dur + 0.02);
    }
  }
  function noiseHit(t, dur, hp, gain, q) {
    const ctx = A.ctx;
    const s = ctx.createBufferSource(); s.buffer = A.noise;
    const fl = ctx.createBiquadFilter(); fl.type = hp ? 'highpass' : 'bandpass'; fl.frequency.value = hp || 1800; if (q) fl.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(A.drumGain); s.start(t); s.stop(t + dur + 0.02);
  }
  function kick(t) {
    const ctx = A.ctx;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.09);
    const g = ctx.createGain(); g.gain.setValueAtTime(1.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g); g.connect(A.drumGain); o.start(t); o.stop(t + 0.18);
    noiseHit(t, 0.03, 3000, 0.25);
  }
  function snare(t) { noiseHit(t, 0.14, 1500, 0.9, 0.7); const o = A.ctx.createOscillator(); o.frequency.value = 190; const g = A.ctx.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08); o.connect(g); g.connect(A.drumGain); o.start(t); o.stop(t + 0.1); }
  function hat(t, open) { noiseHit(t, open ? 0.12 : 0.04, 7000, open ? 0.3 : 0.22); }

  // --- sequencer --------------------------------------------------------
  function schedule() {
    if (!A.ctx || A.ctx.state !== 'running') return;
    const ctx = A.ctx;
    const stepDur = 60 / A.bpm / 2; // 8th notes
    while (A._nextNote < ctx.currentTime + 0.12) {
      playStep(A._step, A._nextNote, stepDur);
      A._nextNote += stepDur;
      A._step++;
    }
  }

  function playStep(step, t, dur) {
    const prog = PROGS[A.mode] || PROGS.run;
    const bar = Math.floor(step / 8) % prog.length;   // one chord per bar (8 eighths)
    const beat8 = step % 8;
    const chord = prog[bar];
    const intense = A.mode === 'boss' || A.mode === 'victory';
    const drive = A.intensity || 0;              // later districts: busier drums
    if (A.mode === 'dead') {
      if (beat8 === 0) { bassNote(t, chord, dur * 6); powerChord(t, chord, dur * 6, true); kick(t); }
      return;
    }
    // bass: constant 8ths on the root, octave pop on the last 8th of a bar
    bassNote(t, beat8 === 7 ? chord + 12 : chord, dur * 0.9);
    // guitar: downstroke 8ths, accent on 1 and the "and" of 2; palm-mute pattern in title
    const accent = beat8 === 0 || beat8 === 3 || (intense && beat8 === 6);
    if (A.mode === 'title') { if (beat8 % 2 === 0 || bar % 4 === 3) powerChord(t, chord, dur * 0.8, accent); }
    else powerChord(t, chord, dur * 0.95, accent);
    // drums: punk beat -- kick on 1 & 3 (and pickups), snare on 2 & 4, hats every 8th
    if (beat8 === 0 || beat8 === 4 || (beat8 === 7 && bar % 2 === 1) || (intense && beat8 === 3)) kick(t);
    if (beat8 === 2 || beat8 === 6) snare(t);
    if (intense && bar % 4 === 3 && beat8 >= 4) snare(t + dur * 0.5); // fill
    hat(t, beat8 === 7);
    if (drive >= 1 && beat8 % 2 === 1) hat(t + dur * 0.5, false);           // off-beat 16th hats
    if (drive >= 2 && (beat8 === 1 || beat8 === 5)) kick(t + dur * 0.5);      // double kicks
  }

  // --- game hooks -------------------------------------------------------
  // Per-kind rate limit so a hundred simultaneous hits don't turn into white noise.
  const lastAt = {};
  const LIMIT = { hit: 0.05, kill: 0.07, xp: 0.04, swing: 0.08, throw: 0.06, shout: 0.2, bighit: 0.1 };
  function duck(amount, seconds) {
    // sidechain the music under a big sting
    if (!A.musicGain) return;
    const t = A.ctx.currentTime;
    A.musicGain.gain.cancelScheduledValues(t);
    A.musicGain.gain.setValueAtTime(A.musicGain.gain.value, t);
    A.musicGain.gain.linearRampToValueAtTime(amount, t + 0.03);
    A.musicGain.gain.linearRampToValueAtTime(1, t + seconds);
  }
  function sfx(kind) {
    if (!A.ctx || A.ctx.state !== 'running' || A.muted) return;
    const ctx = A.ctx, t = ctx.currentTime;
    if (LIMIT[kind] != null) { if (t - (lastAt[kind] || -1) < LIMIT[kind]) return; lastAt[kind] = t; }
    const o = ctx.createOscillator(), g = ctx.createGain(); o.connect(g); g.connect(A.sfxGain);
    if (kind === 'swing') { o.type = 'triangle'; o.frequency.setValueAtTime(320, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.08); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09); o.start(t); o.stop(t + 0.1); }
    else if (kind === 'throw') { o.type = 'square'; o.frequency.setValueAtTime(700, t); o.frequency.exponentialRampToValueAtTime(300, t + 0.06); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07); o.start(t); o.stop(t + 0.08); }
    else if (kind === 'fire') { noiseHit(t, 0.35, 900, 0.5, 0.4); o.type = 'sawtooth'; o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.3); g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.start(t); o.stop(t + 0.32); }
    else if (kind === 'chain') { o.type = 'sawtooth'; o.frequency.setValueAtTime(1200, t); o.frequency.exponentialRampToValueAtTime(400, t + 0.12); g.gain.setValueAtTime(0.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14); o.start(t); o.stop(t + 0.15); }
    else if (kind === 'flare') { o.type = 'sine'; o.frequency.setValueAtTime(1400, t); o.frequency.exponentialRampToValueAtTime(300, t + 0.4); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45); o.start(t); o.stop(t + 0.46); noiseHit(t + 0.3, 0.2, 1200, 0.3, 0.5); }
    else if (kind === 'speech') { o.type = 'sawtooth'; o.frequency.setValueAtTime(140, t); o.frequency.linearRampToValueAtTime(220, t + 0.25); o.frequency.linearRampToValueAtTime(160, t + 0.5); g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.55); o.start(t); o.stop(t + 0.56); }
    else if (kind === 'hoarse') { noiseHit(t, 0.3, 600, 0.25, 0.8); o.start(t); o.stop(t); }
    else if (kind === 'order') { o.type = 'sine'; o.frequency.setValueAtTime(660, t); o.frequency.setValueAtTime(880, t + 0.1); g.gain.setValueAtTime(0.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25); o.start(t); o.stop(t + 0.26); }
    else if (kind === 'reveal') { o.type = 'square'; o.frequency.setValueAtTime(500, t); o.frequency.setValueAtTime(380, t + 0.08); o.frequency.setValueAtTime(500, t + 0.16); g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.start(t); o.stop(t + 0.32); }
    else if (kind === 'shout') { o.type = 'sawtooth'; o.frequency.setValueAtTime(240, t); o.frequency.linearRampToValueAtTime(300, t + 0.12); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15); o.start(t); o.stop(t + 0.16); }
    else if (kind === 'hiss') { noiseHit(t, 0.5, 4000, 0.25); o.start(t); o.stop(t); }
    else if (kind === 'hit') { o.type = 'square'; o.frequency.setValueAtTime(420 + Math.random() * 120, t); o.frequency.exponentialRampToValueAtTime(160, t + 0.05); g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.06); o.start(t); o.stop(t + 0.07); }
    else if (kind === 'bighit') { o.type = 'square'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.12); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14); o.start(t); o.stop(t + 0.15); noiseHit(t, 0.08, 2500, 0.3); }
    else if (kind === 'kill') { o.type = 'sawtooth'; o.frequency.setValueAtTime(300, t); o.frequency.exponentialRampToValueAtTime(80, t + 0.13); g.gain.setValueAtTime(0.14, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15); o.start(t); o.stop(t + 0.16); noiseHit(t, 0.1, 1200, 0.25, 0.6); }
    else if (kind === 'bigkill') { o.type = 'sawtooth'; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.6); g.gain.setValueAtTime(0.45, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7); o.start(t); o.stop(t + 0.72); noiseHit(t, 0.5, 700, 0.6, 0.5); kick(t); kick(t + 0.12); duck(0.25, 0.9); }
    else if (kind === 'chest') { [0, 4, 7, 12, 16].forEach((s, i) => { const oo = ctx.createOscillator(), gg = ctx.createGain(); oo.type = 'triangle'; oo.frequency.value = f(s + 12, 3); gg.gain.setValueAtTime(0.14, t + i * 0.06); gg.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.3); oo.connect(gg); gg.connect(A.sfxGain); oo.start(t + i * 0.06); oo.stop(t + i * 0.06 + 0.32); }); o.start(t); o.stop(t); }
    else if (kind === 'bossintro') { [0, 0, 1, 0].forEach((s, i) => { const oo = ctx.createOscillator(), gg = ctx.createGain(); oo.type = 'square'; oo.frequency.value = f(s, 1); gg.gain.setValueAtTime(0.5, t + i * 0.22); gg.gain.exponentialRampToValueAtTime(0.001, t + i * 0.22 + 0.2); oo.connect(gg); gg.connect(A.guitarDist); oo.start(t + i * 0.22); oo.stop(t + i * 0.22 + 0.22); kick(t + i * 0.22); }); duck(0.2, 1.2); o.start(t); o.stop(t); }
    else if (kind === 'die') { [0, -1, -3, -5, -7].forEach((s, i) => { const oo = ctx.createOscillator(), gg = ctx.createGain(); oo.type = 'sawtooth'; oo.frequency.value = f(s, 2); gg.gain.setValueAtTime(0.3, t + i * 0.16); gg.gain.exponentialRampToValueAtTime(0.001, t + i * 0.16 + 0.35); oo.connect(gg); gg.connect(A.guitarDist); oo.start(t + i * 0.16); oo.stop(t + i * 0.16 + 0.36); }); noiseHit(t, 1.2, 400, 0.5, 0.3); duck(0.1, 1.5); o.start(t); o.stop(t); }
    else if (kind === 'victory') { [0, 4, 7, 12, 7, 12, 16, 19].forEach((s, i) => { const oo = ctx.createOscillator(), gg = ctx.createGain(); oo.type = 'square'; oo.frequency.value = f(s, 2); gg.gain.setValueAtTime(0.35, t + i * 0.13); gg.gain.exponentialRampToValueAtTime(0.001, t + i * 0.13 + 0.3); oo.connect(gg); gg.connect(A.guitarDist); oo.start(t + i * 0.13); oo.stop(t + i * 0.13 + 0.32); if (i % 2 === 0) kick(t + i * 0.13); else snare(t + i * 0.13); }); duck(0.3, 1.4); o.start(t); o.stop(t); }
    else if (kind === 'hurt') { o.type = 'square'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.15); g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); o.start(t); o.stop(t + 0.2); }
    else if (kind === 'xp') { o.type = 'sine'; o.frequency.setValueAtTime(880, t); o.frequency.setValueAtTime(1320, t + 0.04); g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1); o.start(t); o.stop(t + 0.11); }
    else if (kind === 'levelup') {
      duck(0.35, 0.6);
      [0, 7, 12, 19].forEach((s, i) => { const oo = ctx.createOscillator(), gg = ctx.createGain(); oo.type = 'square'; oo.frequency.value = f(s, 3); gg.gain.setValueAtTime(0.2, t + i * 0.07); gg.gain.exponentialRampToValueAtTime(0.001, t + i * 0.07 + 0.25); oo.connect(gg); gg.connect(A.guitarDist); oo.start(t + i * 0.07); oo.stop(t + i * 0.07 + 0.3); });
      o.start(t); o.stop(t);
    }
    else { o.start(t); o.stop(t); }
  }

  function event(name) {
    if (name === 'start') { A.mode = 'run'; A.bpm = 184; A.intensity = 0; }
    else if (name === 'boss') { A.mode = 'boss'; A.bpm = 196; sfx('bossintro'); }
    else if (name === 'bossdown') { A.mode = 'run'; A.bpm = 184; sfx('victory'); }
    else if (name === 'death') { A.mode = 'dead'; A.bpm = 120; sfx('die'); }
    else if (name === 'victory') { A.mode = 'victory'; A.bpm = 184; sfx('victory'); }
    else if (name === 'stage') { A.intensity = Math.min(2, (A.intensity || 0) + 1); }
    else if (name === 'hit' || name === 'bighit' || name === 'kill' || name === 'bigkill' || name === 'chest') sfx(name);
    else if (name === 'title') { A.mode = 'title'; A.bpm = 184; }
    else if (name === 'levelup') sfx('levelup');
    else if (name === 'reveal') sfx('reveal');
    else if (name === 'speech') sfx('speech');
    else if (name === 'hoarse') sfx('hoarse');
    else if (name === 'order') sfx('order');
    else if (name === 'evolve') { sfx('levelup'); setTimeout(() => sfx('levelup'), 180); }
    else if (name === 'hurt') sfx('hurt');
    else if (name === 'xp') sfx('xp');
    else if (name.startsWith('fire:')) {
      const w = name.slice(5);
      if (w === 'megaphone' || w === 'soundcannon') { if (Math.random() < 0.35) sfx('shout'); return; }
      if (w === 'flyer' || w === 'soundsystem') return;
      if (w === 'flare') { sfx('flare'); return; }
      if (w === 'bloc') { sfx('levelup'); return; }
      sfx(w === 'bat' || w === 'sweep' ? 'swing' : w === 'molotov' || w === 'firewall' ? 'fire' : w === 'chain' ? 'chain' : w === 'smoke' ? 'hiss' : 'throw');
    }
  }

  return { state: A, init, unlock, toggleMute, event, sfx,
    get playing() { return A.playing; }, get muted() { return A.muted; } };
})();
