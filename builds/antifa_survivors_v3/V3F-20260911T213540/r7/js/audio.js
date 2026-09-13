// Antifa Survivors — procedural soundtrack (WebAudio).
//
// A punk-rock loop: oscillator bass line + noise drums (kick/snare/hat) + a
// distorted guitar chord, all routed through a WaveShaperNode distortion at a
// 170-200 bpm tempo. Runs on a scheduler that looks ahead in real time so the
// groove stays tight. No audio files, no network — every sample is synthesised.
//
// Browsers block audio until a user gesture. We start the AudioContext lazily on
// the first key/touch (or as soon as allowed under ?autoplay=1) and resume it
// whenever it is suspended.

(function () {
  "use strict";

  let ctx = null;
  let master = null; // gain to destination
  let musicGain = null; // music bus
  let sfxGain = null; // sfx bus
  let shaper = null;
  let noiseBuf = null;
  let muted = false;
  let playing = false; // music currently looping
  let running = false; // scheduler armed
  let nextNoteTime = 0;
  let current16th = 0;
  let bpm = 184;
  let started = false;
  let bossMode = false; // round 7: soundtrack reacts — heavier drive while a boss is up
  let lastHitAt = 0;    // round 7: rate-limit the per-hit SFX so the bus isn't spammed

  // A minor-ish 4-bar punk progression, 16 steps each bar, 4 bars = 64 steps.
  const BASS = [
    55, 0, 55, 55, 65.41, 0, 55, 55, // bar 1 (A, C)
    49, 0, 49, 49, 58.27, 0, 49, 49, // bar 2 (G, B)
    41.2, 0, 41.2, 41.2, 49, 0, 41.2, 41.2, // bar 3 (D, G)
    55, 0, 55, 55, 73.42, 0, 65.41, 55, // bar 4 (A, D, C -> A)
  ];
  // Chord (power-chord-ish) roots per 4-step beat: A, G, D, A
  const CHORDS = [440, 392, 440, 494]; // root of the chord stabs
  const CHORD_SEMIS = [0, 7, 12]; // root + 5th + octave

  function distort(x) {
    // classic tanh-ish distortion
    const k = 28;
    return (1 + k) * x / (1 + k * Math.abs(x));
  }

  function makeShaper() {
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1) * 2 - 1;
      curve[i] = distort(x);
    }
    const node = ctx.createWaveShaper();
    node.curve = curve;
    node.oversample = "2x";
    return node;
  }

  function makeNoiseBuffer() {
    const len = ctx.sampleRate * 1; // 1 second of white noise
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function ensureContext() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    // Music bus: distortion -> gain -> master
    shaper = makeShaper();
    musicGain = ctx.createGain();
    musicGain.gain.value = 0.9;
    shaper.connect(musicGain);
    musicGain.connect(master);

    sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.7;
    sfxGain.connect(master);

    noiseBuf = makeNoiseBuffer();
    return true;
  }

  function kick(t) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(1.0, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g);
    g.connect(musicGain);
    o.start(t);
    o.stop(t + 0.2);
  }

  function snare(t) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 1200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.7, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    src.connect(hp);
    hp.connect(g);
    g.connect(musicGain);
    src.start(t);
    src.stop(t + 0.2);
    // snare body
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = 180;
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.3, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(og);
    og.connect(musicGain);
    o.start(t);
    o.stop(t + 0.12);
  }

  function hat(t, open) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 6000;
    const g = ctx.createGain();
    const dur = open ? 0.12 : 0.04;
    g.gain.setValueAtTime(open ? 0.35 : 0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(musicGain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function bass(t, freq) {
    if (!freq) return;
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g);
    g.connect(shaper);
    o.start(t);
    o.stop(t + 0.24);
  }

  function chordStab(t, root) {
    // round 7: in boss mode the chord is louder and denser (root + 5th + octave
    // + a 9th) and lands every beat, so the music *reacts* to the fight.
    const semis = bossMode ? [0, 7, 12, 14] : CHORD_SEMIS;
    const vol = bossMode ? 0.22 : 0.16;
    for (const semi of semis) {
      const f = root * Math.pow(2, semi / 12);
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      o.connect(g);
      g.connect(shaper);
      o.start(t);
      o.stop(t + 0.16);
    }
  }

  function schedule16th(step, t) {
    const bar = Math.floor(step / 16) % 4;
    const pos = step % 16;
    // Kick on 0, 4, 8, 12 (the "four-on-the-floor" punk pulse)
    if (pos % 4 === 0) kick(t);
    // Snare on 4 and 12 (backbeat)
    if (pos === 4 || pos === 12) snare(t);
    // Hats on every 8th, open hat on the "and" of 4
    if (pos % 2 === 0) hat(t, pos === 14);
    // Bass every 16th following the pattern
    const bassFreq = BASS[(step % 64)];
    if (pos % 2 === 0) bass(t, bassFreq);
    // Chord stab on each beat
    if (pos % 4 === 0) chordStab(t, CHORDS[bar]);
  }

  function scheduler() {
    if (!running || !ctx) return;
    const lookahead = 0.1; // seconds
    const secondsPer16th = 60 / bpm / 4;
    while (nextNoteTime < ctx.currentTime + lookahead) {
      schedule16th(current16th % 64, nextNoteTime);
      nextNoteTime += secondsPer16th;
      current16th++;
    }
    schedulerTimer = setTimeout(scheduler, 25);
  }
  let schedulerTimer = null;

  /* ------------------------------------------------------------ public api */
  function start() {
    if (!ensureContext()) return;
    if (ctx.state === "suspended") ctx.resume().catch(function () {});
    if (started) return;
    started = true;
    if (schedulerTimer) clearTimeout(schedulerTimer);
    nextNoteTime = ctx.currentTime + 0.06;
    current16th = 0;
    running = true;
    playing = true;
    schedulerTimer = setTimeout(scheduler, 25);
  }

  function stop() {
    running = false;
    playing = false;
    if (schedulerTimer) {
      clearTimeout(schedulerTimer);
      schedulerTimer = null;
    }
  }

  function setMuted(m) {
    muted = !!m;
    if (master) master.gain.value = muted ? 0 : 0.5;
  }

  function isMuted() {
    return muted;
  }
  function isPlaying() {
    return playing;
  }

  // A tiny UI/impact blip for feedback (muted with the rest).
  function blip(freq, dur, type) {
    if (!ctx || !sfxGain || muted) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type || "square";
    o.frequency.value = freq || 880;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (dur || 0.1));
    o.connect(g);
    g.connect(sfxGain);
    o.start(t);
    o.stop(t + (dur || 0.1) + 0.02);
  }

  // React-to-game cues (round 2): level-up fanfare and a death sting,
  // routed through the SFX bus so they respect the mute state.
  function levelUp() {
    if (!ctx || !sfxGain || muted) return;
    const t = ctx.currentTime;
    [0, 4, 7, 12].forEach(function (semi, i) {
      const f = 440 * Math.pow(2, semi / 12);
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.value = f;
      const gn = ctx.createGain();
      const at = t + i * 0.07;
      gn.gain.setValueAtTime(0.22, at);
      gn.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
      o.connect(gn);
      gn.connect(sfxGain);
      o.start(at);
      o.stop(at + 0.18);
    });
  }

  // round 6: boss-fight cues, routed through the SFX bus so they respect mute.
  // boss(): a low, distorted "the podium is live" swell when a boss walks in.
  function boss() {
    if (!ctx || !sfxGain || muted) return;
    const t = ctx.currentTime;
    [110, 138.6].forEach(function (f, i) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      const gn = ctx.createGain();
      const at = t + i * 0.12;
      gn.gain.setValueAtTime(0.001, at);
      gn.gain.exponentialRampToValueAtTime(0.32, at + 0.08);
      gn.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
      o.connect(gn); gn.connect(sfxGain);
      o.start(at); o.stop(at + 0.52);
    });
  }

  // victory(): a short triumphant arpeggio when the final boss dies.
  function victory() {
    if (!ctx || !sfxGain || muted) return;
    const t = ctx.currentTime;
    [392, 523.3, 659.3, 784].forEach(function (f, i) {
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.value = f;
      const gn = ctx.createGain();
      const at = t + i * 0.12;
      gn.gain.setValueAtTime(0.22, at);
      gn.gain.exponentialRampToValueAtTime(0.001, at + 0.3);
      o.connect(gn); gn.connect(sfxGain);
      o.start(at); o.stop(at + 0.34);
    });
  }

  function death() {
    if (!ctx || !sfxGain || muted) return;
    const t = ctx.currentTime;
    [0, -5, -10].forEach(function (semi, i) {
      const f = 220 * Math.pow(2, semi / 12);
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      const gn = ctx.createGain();
      const at = t + i * 0.11;
      gn.gain.setValueAtTime(0.28, at);
      gn.gain.exponentialRampToValueAtTime(0.001, at + 0.32);
      o.connect(gn);
      gn.connect(sfxGain);
      o.start(at);
      o.stop(at + 0.36);
    });
  }

  // round 4: a sharp two-note sting for the moment a disguised nipster reveals
  // itself — a "react to the game" cue, routed through the SFX bus.
  function nipsterReveal() {
    if (!ctx || !sfxGain || muted) return;
    const t = ctx.currentTime;
    [440, 880].forEach(function (f, i) {
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.value = f;
      const gn = ctx.createGain();
      const at = t + i * 0.08;
      gn.gain.setValueAtTime(0.24, at);
      gn.gain.exponentialRampToValueAtTime(0.001, at + 0.14);
      o.connect(gn);
      gn.connect(sfxGain);
      o.start(at);
      o.stop(at + 0.16);
    });
  }

  // round 7: a short, filtered noise-burst "thud" for melee hits, rate-limited
  // so a fast weapon loop (hundreds of hits/s) doesn't turn the SFX bus into
  // white noise. The pitch is a random walk so consecutive hits don't alias.
  let hitPitch = 320;
  function hit() {
    if (!ctx || !sfxGain || muted) return;
    const now = ctx.currentTime;
    if (now - lastHitAt < 0.06) return; // ~16 hits/s ceiling
    lastHitAt = now;
    hitPitch = 240 + Math.random() * 180;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(hitPitch * 4, now);
    lp.frequency.exponentialRampToValueAtTime(120, now + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(lp); lp.connect(g); g.connect(sfxGain);
    src.start(now); src.stop(now + 0.1);
  }

  // round 7: a punchy "thunk" for a kill — a pitched noise burst + a short
  // descending sine, so a kill reads differently from a hit.
  function kill() {
    if (!ctx || !sfxGain || muted) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(90, t + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    src.connect(lp); lp.connect(g); g.connect(sfxGain);
    src.start(t); src.stop(t + 0.18);
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(300, t);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.14);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.16, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(og); og.connect(sfxGain);
    o.start(t); o.stop(t + 0.18);
  }

  // round 7: the soundtrack REACTS to the game state. setBossMode(true) while
  // a podium boss is up thickens the chord stabs (see chordStab); false when
  // it falls. setPlayingState lets game.js duck the music on death/victory.
  function setBossMode(m) { bossMode = !!m; }
  function setPlayingState(on) { if (ctx) { /* no-op hook for future ducking */ } }

  window.AntifaAudio = {
    start,
    stop,
    setMuted,
    isMuted,
    isPlaying,
    blip,
    levelUp,
    boss,
    victory,
    death,
    nipsterReveal,
    hit,
    kill,
    setBossMode,
    setPlayingState,
    ensureContext,
  };
})();
