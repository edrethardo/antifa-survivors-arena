/* Antifa Survivors -- procedural punk rock soundtrack (WebAudio, no samples).
 * Oscillator bass, two detuned saws for power chords, noise drums, WaveShaper distortion.
 * Runs a lookahead sequencer; reacts to game events via setMode / levelUp / death. */
'use strict';
var Music = (function () {
  var ctx = null, master = null, comp = null, drumGain = null, bassChain = null, gtrChain = null, noiseBuf = null, analyser = null, anaBuf = null, sfxGain = null;
  var danger = 0, sfxLast = {};
  var timer = null, running = false, muted = false, mode = 'title';
  var TEMPO = { title: 176, run: 184, boss: 196 };
  var bpm = TEMPO.title, nextNoteTime = 0, step = 0, fillBar = -1, lastResumeTry = 0, deadUntil = 0;
  var LOOKAHEAD = 0.16, INTERVAL_MS = 30;
  // song sections as MIDI roots, four bars each (E2 = 40)
  var SECTIONS = [[40, 40, 45, 47], [40, 40, 45, 47], [45, 45, 50, 47], [43, 48, 40, 47]];
  var RIFF = [0, 0, 0, 0, 0, 0, 3, 5]; // bass ornament on 8ths (semitone offsets), last two walk up

  function midiToFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function makeDistortion(k) {
    var n = 4096, curve = new Float32Array(n);
    for (var i = 0; i < n; i++) { var x = i * 2 / n - 1; curve[i] = (1 + k) * x / (1 + k * Math.abs(x)); }
    return curve;
  }
  function init() {
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    try { ctx = new AC(); } catch (e) { return false; }
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8;
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.12;
    master.connect(comp); comp.connect(ctx.destination);
    analyser = ctx.createAnalyser(); analyser.fftSize = 256; comp.connect(analyser); anaBuf = new Uint8Array(analyser.fftSize);
    // guitar bus: heavy WaveShaper distortion -> lowpass -> gain
    var gd = ctx.createWaveShaper(); gd.curve = makeDistortion(70); gd.oversample = '2x';
    var gf = ctx.createBiquadFilter(); gf.type = 'lowpass'; gf.frequency.value = 2600; gf.Q.value = 0.8;
    var gg = ctx.createGain(); gg.gain.value = 0.16;
    gd.connect(gf); gf.connect(gg); gg.connect(master); gtrChain = { input: gd, gain: gg, filter: gf };
    // bass bus: mild distortion -> lowpass -> gain
    var bd = ctx.createWaveShaper(); bd.curve = makeDistortion(14); bd.oversample = '2x';
    var bf = ctx.createBiquadFilter(); bf.type = 'lowpass'; bf.frequency.value = 650;
    var bg = ctx.createGain(); bg.gain.value = 0.42;
    bd.connect(bf); bf.connect(bg); bg.connect(master); bassChain = { input: bd, gain: bg };
    drumGain = ctx.createGain(); drumGain.gain.value = 0.7; drumGain.connect(master);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.6; sfxGain.connect(master); // effects sit on the same master/compressor as the band
    var len = ctx.sampleRate * 1.0; noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0); for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  // ---- instruments
  function kick(t, v) {
    var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    g.gain.setValueAtTime(v || 1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g); g.connect(drumGain); o.start(t); o.stop(t + 0.22);
  }
  function noiseHit(t, v, type, freq, dur, q) {
    var s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 1;
    var f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q || 1;
    var g = ctx.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(drumGain); s.start(t); s.stop(t + dur + 0.03);
  }
  function snare(t, v) {
    noiseHit(t, (v || 0.8), 'bandpass', 1900, 0.15, 0.7);
    var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle';
    o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.08);
    g.gain.setValueAtTime((v || 0.8) * 0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(g); g.connect(drumGain); o.start(t); o.stop(t + 0.12);
  }
  function hat(t, v, open) { noiseHit(t, v, 'highpass', 7500, open ? 0.18 : 0.045, 1); }
  function crash(t, v) { noiseHit(t, v, 'highpass', 3500, 1.4, 0.5); }
  function bass(t, midi, dur, v) {
    var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square';
    o.frequency.setValueAtTime(midiToFreq(midi), t);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v || 0.9, t + 0.006);
    g.gain.setValueAtTime(v || 0.9, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(bassChain.input); o.start(t); o.stop(t + dur + 0.02);
  }
  function chord(t, midi, dur, v) { // power chord: root, fifth, octave; two detuned saws per voice
    var notes = [midi, midi + 7, midi + 12], g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.008);
    g.gain.setValueAtTime(v, t + dur * 0.5); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    g.connect(gtrChain.input);
    for (var i = 0; i < notes.length; i++) for (var k = -1; k <= 1; k += 2) {
      var o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midiToFreq(notes[i]); o.detune.value = k * 7;
      o.connect(g); o.start(t); o.stop(t + dur + 0.03);
    }
  }
  // ---- sequencer
  function scheduleStep(s, t) {
    var sib = s % 16, barIdx = Math.floor(s / 16);
    var section = SECTIONS[Math.floor(barIdx / 4) % SECTIONS.length], root = section[barIdx % 4];
    var sixteenth = 60 / bpm / 4, eighth = sixteenth * 2;
    var fill = (barIdx % 8 === 7 && sib >= 12) || (fillBar === barIdx && sib >= 8);
    if (fill) {
      snare(t, 0.5 + (sib % 4) * 0.12); if (sib % 2 === 0) kick(t, 0.8);
    } else {
      if (sib % 4 === 0) kick(t, 1);
      if ((mode === 'boss' || danger > 0.6) && sib % 4 === 2) kick(t, 0.75);
      if (sib % 8 === 4) snare(t, 0.85);
      if (sib % 2 === 0) hat(t, sib % 4 === 0 ? 0.45 : 0.28, sib === 14);
      else if (danger > 0.35) hat(t, 0.18, false);
    }
    if (sib === 0 && barIdx % 4 === 0) crash(t, 0.35);
    if (sib % 2 === 0) { // bass on 8ths with the walk-up riff at the end of the bar
      var e8 = sib / 2, off = (barIdx % 2 === 1) ? RIFF[e8] : 0;
      bass(t, root + off, eighth * 0.9, mode === 'title' ? 0.7 : 0.9);
    }
    var gtrOn = mode === 'title' ? (sib % 4 === 0) : (sib % 2 === 0);
    if (gtrOn) chord(t, root + 12, (sib % 4 === 0 ? eighth * 0.95 : eighth * 0.55), mode === 'title' ? 0.7 : 1.0);
  }
  function tick() {
    if (!ctx || !running) return;
    if (ctx.state !== 'running') { tryResume(); return; }
    var now = ctx.currentTime;
    if (now < deadUntil) return;
    if (nextNoteTime < now - 0.05) nextNoteTime = now + 0.02; // resumed after a gap: don't burst-catch-up
    while (nextNoteTime < now + LOOKAHEAD) { scheduleStep(step, nextNoteTime); nextNoteTime += 60 / bpm / 4; step++; }
  }
  function tryResume() {
    var now = Date.now(); if (now - lastResumeTry < 400) return; lastResumeTry = now;
    try { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
  function ensure() {
    if (!ctx && !init()) return false;
    if (!timer) timer = setInterval(tick, INTERVAL_MS);
    return true;
  }
  // ---- public
  var api = {
    unlock: function () { // call from a user gesture (or on load under autoplay); safe to call often
      if (!ensure()) return;
      if (ctx.state !== 'running') tryResume();
      if (!running) { running = true; nextNoteTime = ctx.currentTime + 0.05; }
    },
    setMode: function (m) {
      if (m === mode && running) return;
      mode = m; bpm = TEMPO[m] || TEMPO.run;
      if (ctx) { deadUntil = 0; if (!running) { running = true; nextNoteTime = ctx.currentTime + 0.05; } }
    },
    levelUp: function () {
      if (!ctx || ctx.state !== 'running') return;
      var t = ctx.currentTime; fillBar = Math.floor(step / 16);
      for (var i = 0; i < 2; i++) {
        var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(220 * (i + 1), t); o.frequency.exponentialRampToValueAtTime(880 * (i + 1), t + 0.35);
        g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
        o.connect(g); g.connect(gtrChain.input); o.start(t); o.stop(t + 0.5);
      }
      for (var k = 0; k < 6; k++) hat(t + k * 0.05, 0.3, k === 5);
    },
    death: function () {
      if (!ctx || ctx.state !== 'running') { running = false; return; }
      var t = ctx.currentTime; deadUntil = t + 3.0;
      crash(t, 0.9); kick(t, 1);
      chord(t, 28, 2.6, 0.9); bass(t, 28, 2.4, 0.9);
      var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; // pitch drop
      o.frequency.setValueAtTime(330, t); o.frequency.exponentialRampToValueAtTime(40, t + 1.6);
      g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
      o.connect(g); g.connect(gtrChain.input); o.start(t); o.stop(t + 1.9);
    },
    stinger: function (kind) { // generic hook for later rounds (boss appears, evolution, victory)
      if (!ctx || ctx.state !== 'running') return;
      var t = ctx.currentTime;
      if (kind === 'boss') { crash(t, 0.8); chord(t, 35, 0.8, 1); chord(t + 0.4, 34, 0.8, 1); }
      else if (kind === 'victory') { for (var i = 0; i < 4; i++) chord(t + i * 0.18, [40, 45, 47, 52][i] + 12, 0.5, 1); crash(t + 0.7, 0.8); }
      else { chord(t, 47, 0.3, 1); }
    },
    setMuted: function (m) { muted = !!m; if (master) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.02); },
    // 0..1: how much trouble the player is in. Darkens the guitar and thickens the drums.
    setDanger: function (f) {
      f = Math.max(0, Math.min(1, f || 0)); if (Math.abs(f - danger) < 0.02) return; danger = f;
      if (gtrChain) gtrChain.filter.frequency.setTargetAtTime(2600 - 1400 * f, ctx.currentTime, 0.4);
    },
    // short procedural sound effects; throttled per kind so a crowd does not turn into white noise
    sfx: function (kind, opt) {
      if (!ctx || ctx.state !== 'running' || muted) return;
      var t = ctx.currentTime, now = Date.now(), gap = { hit: 45, kill: 70, pickup: 45, hurt: 120, flare: 90 }[kind] || 0;
      if (gap && sfxLast[kind] && now - sfxLast[kind] < gap) return; sfxLast[kind] = now;
      function osc(type, f0, f1, dur, v, dest) {
        var o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t);
        if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
        g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        o.connect(g); g.connect(dest || sfxGain); o.start(t); o.stop(t + dur + 0.02);
      }
      function nz(type, freq, dur, v) {
        var sN = ctx.createBufferSource(); sN.buffer = noiseBuf; var f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
        var g = ctx.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        sN.connect(f); f.connect(g); g.connect(sfxGain); sN.start(t); sN.stop(t + dur + 0.02);
      }
      opt = opt || {};
      switch (kind) {
        case 'hit': nz('bandpass', 900 + Math.random() * 400, 0.05, 0.35); osc('square', 220, 90, 0.05, 0.12); break;
        case 'heavy': nz('lowpass', 500, 0.12, 0.6); osc('square', 140, 50, 0.15, 0.3); break;
        case 'kill': osc('square', 330, 110, 0.12, 0.25); nz('highpass', 4000, 0.06, 0.15); break;
        case 'pickup': var k = 880 * Math.pow(1.06, (opt.combo || 0) % 10); osc('sine', k, k * 1.5, 0.09, 0.22); break;
        case 'hurt': osc('triangle', 170, 55, 0.22, 0.6); nz('lowpass', 400, 0.18, 0.5); break;
        case 'chest': [0, 4, 7, 12].forEach(function (n, i) { var o2 = ctx.createOscillator(), g2 = ctx.createGain(); o2.type = 'sine'; o2.frequency.value = 523 * Math.pow(2, n / 12); g2.gain.setValueAtTime(0.0001, t + i * 0.09); g2.gain.linearRampToValueAtTime(0.3, t + i * 0.09 + 0.01); g2.gain.exponentialRampToValueAtTime(0.001, t + i * 0.09 + 0.3); o2.connect(g2); g2.connect(sfxGain); o2.start(t + i * 0.09); o2.stop(t + i * 0.09 + 0.32); }); break;
        case 'flare': nz('highpass', 3000, 0.25, 0.3); osc('sawtooth', 1200, 300, 0.25, 0.15); break;
        case 'convert': osc('sine', 440, 880, 0.15, 0.25); osc('sine', 660, 1320, 0.2, 0.15); break;
        case 'reveal': osc('sawtooth', 300, 900, 0.18, 0.3); nz('bandpass', 2000, 0.1, 0.3); break;
        case 'shock': nz('lowpass', 300, 0.5, 0.9); osc('sine', 90, 30, 0.5, 0.8); break;
        case 'bossdown': nz('highpass', 2500, 1.2, 0.8); osc('sawtooth', 400, 40, 1.4, 0.5, gtrChain.input); osc('square', 200, 30, 1.2, 0.4); break;
        default: osc('square', 440, 660, 0.1, 0.2);
      }
    },
    isPlaying: function () { return !!ctx && running && ctx.state === 'running' && !muted && ctx.currentTime >= deadUntil; },
    isMuted: function () { return muted; },
    level: function () { // RMS of the current output, 0..1 (used for the HUD beat indicator and self-checks)
      if (!analyser) return 0; analyser.getByteTimeDomainData(anaBuf); var sum = 0;
      for (var i = 0; i < anaBuf.length; i++) { var v = (anaBuf[i] - 128) / 128; sum += v * v; }
      return Math.sqrt(sum / anaBuf.length);
    },
    bpm: function () { return bpm; },
    state: function () { return ctx ? ctx.state : 'none'; }
  };
  document.addEventListener('visibilitychange', function () { if (!document.hidden && ctx && running) tryResume(); });
  return api;
})();
