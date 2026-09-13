// Antifa Survivors — procedural audio (WebAudio API). No audio files: everything
// is synthesised from oscillators and noise buffers at runtime.
//
// Two layers, mixed through one master gain (so a global mute silences both):
//   1. The PUNK ROCK soundtrack — a 184bpm loop (198 in the boss phase) of a
//      distorted square-wave bass riff, noise-based kick/snare and 8th-note
//      hi-hats, pushed through a WaveShaperNode distortion. It plays on the
//      title screen and during the run, and REACTS to game state via setMood():
//      "normal" (base loop), "boss" (faster bpm + open hats + driving 8th
//      kick + snare on every beat), "dead" (the loop fades out and stops).
//   2. Short SFX one-shots — hit, kill, pickup, plus the level-up / boss /
//      death stings — that fire over the loop on game events.
//
// Browsers keep the AudioContext suspended until a user gesture, so `start()`
// is called both on load (a no-op until allowed) and on the first key/touch.
// Under ?autoplay=1 it is started as soon as the browser allows.

(function () {
  "use strict";
  let T = null; // lazily created on first ensure()
  let mood = "normal"; // "normal" | "boss" | "dead"  (drives the loop)

  function ensure() {
    if (T) return;
    const AC = (window.AudioContext || window.webkitAudioContext);
    if (!AC) { T = { ctx: null, muted: false }; return; } // no WebAudio: silent, but API stays well-formed
    const ctx = new AC();
    T = {
      ctx,
      master: ctx.createGain(),
      muted: false,
      vol: 0.32,
      bpm: 184,
    };
    T.master.gain.value = 0;
    T.master.connect(ctx.destination);

    // ---- distortion curve (soft clipping, the classic punk squash) -------
    const n = 256;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1) * 2 - 1;
      curve[i] = Math.tanh(x * 1.6);
    }
    T.dist = ctx.createWaveShaper();
    T.dist.curve = curve;
    T.dist.oversample = "2x";

    // ---- a shared white-noise buffer for the drum kit ---------------------
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    T.noiseBuf = buf;

    // ---- per-source gain buses so SFX and the loop don't fight ------------
    T.sfxBus = ctx.createGain();
    T.sfxBus.gain.value = 1.0;
    T.sfxBus.connect(T.master);
    T.loopBus = ctx.createGain();
    T.loopBus.gain.value = 1.0;
    T.loopBus.connect(T.master);

    T._s = { hit: 0, kill: 0, pickup: 0 }; // last-fire stamps for throttling
  }

  // ------------------------------------------------------- low-level voices
  function blip(freq, dur, type, vol, when) {
    ensure();
    if (!T.ctx) return;
    const t = (when !== undefined ? when : T.ctx.currentTime);
    const o = T.ctx.createOscillator();
    const g = T.ctx.createGain();
    o.type = type || "square";
    o.frequency.setValueAtTime(freq, t);
    o.connect(g);
    g.connect(T.sfxBus);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol || 0.3, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.1));
    o.start(t);
    o.stop(t + (dur || 0.1) + 0.02);
  }

  function noiseHit(when, dur, vol, filterFreq, filterType) {
    ensure();
    if (!T.ctx) return;
    const t = (when !== undefined ? when : T.ctx.currentTime);
    const src = T.ctx.createBufferSource();
    src.buffer = T.noiseBuf;
    src.loop = true;
    const f = T.ctx.createBiquadFilter();
    f.type = filterType || "bandpass";
    f.frequency.value = filterFreq || 1200;
    f.Q.value = 1.0;
    const g = T.ctx.createGain();
    src.connect(f);
    f.connect(g);
    g.connect(T.loopBus);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.start(t);
    src.stop(t + dur + 0.03);
  }

  // A short, pitch-bent "hit thud" for the SFX hit: a low square that drops
  // in pitch plus a touch of noise — reads as an impact over the loop.
  function thud(when, vol) {
    ensure();
    if (!T.ctx) return;
    const t = (when !== undefined ? when : T.ctx.currentTime);
    const o = T.ctx.createOscillator();
    o.type = "square";
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.09);
    const g = T.ctx.createGain();
    o.connect(g);
    g.connect(T.loopBus);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol || 0.25, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.start(t); o.stop(t + 0.16);
    noiseHit(t, 0.05, (vol || 0.25) * 0.5, 2200, "bandpass");
  }

  function noteHz(semi) { // A1 (55Hz) reference + semitones
    return 55 * Math.pow(2, semi / 12);
  }

  function bassNote(when, semi, dur) {
    ensure();
    if (!T.ctx) return;
    const t = (when !== undefined ? when : T.ctx.currentTime);
    const o = T.ctx.createOscillator();
    o.type = "square";
    o.frequency.setValueAtTime(noteHz(semi), t);
    const g = T.ctx.createGain();
    o.connect(T.dist);
    T.dist.connect(g);
    g.connect(T.loopBus);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.01);
    g.gain.setValueAtTime(0.16, t + Math.max(0.01, dur - 0.02));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function kick(when) {
    ensure();
    if (!T.ctx) return;
    const t = (when !== undefined ? when : T.ctx.currentTime);
    const o = T.ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const g = T.ctx.createGain();
    o.connect(g);
    g.connect(T.loopBus);
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.start(t);
    o.stop(t + 0.16);
  }

  function snare(when) {
    ensure();
    if (!T.ctx) return;
    const t = (when !== undefined ? when : T.ctx.currentTime);
    noiseHit(t, 0.13, 0.22, 1800, "bandpass");
  }

  function hat(when, open) {
    ensure();
    if (!T.ctx) return;
    const t = (when !== undefined ? when : T.ctx.currentTime);
    noiseHit(t, open ? 0.16 : 0.05, open ? 0.10 : 0.07, 8000, "highpass");
  }

  // ----------------------------------------------------------- the loop ----
  // A step scheduler driven by setInterval with a small lookahead, so the
  // beat stays tight even if the tab is backgrounded a little. The mood
  // changes the tempo and density of the same scheduler.
  let loop = null;

  function currentBpm() { return mood === "boss" ? 198 : 184; }

  function startLoop() {
    ensure();
    if (!T.ctx) return;
    T.master.gain.cancelScheduledValues(T.ctx.currentTime);
    T.master.gain.setValueAtTime(T.muted ? 0 : T.vol, T.ctx.currentTime);
    T.ctx.resume();
    if (loop && loop.timer) return; // already running
    const t = T.ctx.currentTime;
    const spb = 60 / currentBpm();
    const eighth = spb / 2;
    loop = {
      nextKick: t + 0.06,
      nextHat: t + 0.06,
      nextBass: t + 0.06,
      lastKick: 0,
      lastBass: 0,
      lastHat: 0,
      spb, eighth,
    };
    // The riff: a pumping punk pattern. Roots cycle every 2 beats; the octave
    // alternates every 8th note so it pumps. In the boss mood the kick runs
    // 8ths and the snare hits every beat; otherwise kick on the 4ths and the
    // snare on the 2nd and 4th beats of each bar.
    const riff = [0, 7, 12, 7, 0, 7, 12, 7]; // semitone offsets from A1
    const tick = () => {
      const now = T.ctx.currentTime;
      if (T.muted) return;
      const boss = mood === "boss";
      const kickStep = boss ? loop.eighth : loop.spb;
      const kickBeat = boss ? 1 : 2; // how many steps per kick (1=8th, 2=4th)
      // --- kick ---
      if (now >= loop.nextKick) {
        kick(loop.nextKick);
        loop.lastKick++;
        if (boss) {
          snare(loop.nextKick); // drive: snare on every 8th beat
        } else {
          if (loop.lastKick % 4 === 0 || loop.lastKick % 4 === 2) snare(loop.nextKick); // 2nd & 4th
        }
        loop.nextKick += kickStep;
      }
      // --- hi-hat: 8ths always; open on the offbeat while a boss is up ---
      if (now >= loop.nextHat) {
        hat(loop.nextHat, boss && (loop.lastHat % 2 === 1));
        loop.lastHat++;
        loop.nextHat += loop.eighth;
      }
      // --- bass: pumping 8ths ---
      if (now >= loop.nextBass) {
        const root = riff[Math.floor(loop.lastBass / 4) % 8];
        const oct = (loop.lastBass % 2) ? 12 : 0;
        bassNote(loop.nextBass, root + oct, loop.eighth * 0.92);
        loop.lastBass++;
        loop.nextBass += loop.eighth;
      }
      // keep the scheduler's clock from drifting behind when it falls out
      if (now > loop.nextKick + 0.5) loop.nextKick = now + 0.02;
      if (now > loop.nextHat + 0.5) loop.nextHat = now + 0.02;
      if (now > loop.nextBass + 0.5) loop.nextBass = now + 0.02;
    };
    loop.timer = setInterval(tick, 25);
  }

  function stopLoop(fade) {
    if (loop && loop.timer) {
      clearInterval(loop.timer);
      loop = null;
    }
    if (T.ctx && fade) {
      const t = T.ctx.currentTime;
      T.master.gain.cancelScheduledValues(t);
      T.master.gain.setValueAtTime(T.master.gain.value, t);
      T.master.gain.linearRampToValueAtTime(0, t + 1.2);
    }
  }

  // The soundtrack's reaction surface. Called by game.js on state changes.
  function setMood(m) {
    mood = m;
    if (!T.ctx) return;
    if (m === "dead") {
      stopLoop(true); // fade the music out (the death sting plays over the silence)
    } else if (loop && loop.timer) {
      // restart the scheduler so the new bpm/density takes effect immediately
      if (loop.timer) clearInterval(loop.timer);
      loop = null;
      startLoop();
    } else if (!loop) {
      startLoop();
    }
  }

  // ------------------------------------------------------------------ SFX --
  // Each SFX is short and routed through the SFX bus over the running loop,
  // so it "mixes" with the soundtrack rather than replacing it.
  function sfxHit(heavy) {
    ensure();
    if (!T.ctx || T.muted) return;
    const now = T.ctx.currentTime;
    if (now - T._s.hit < 0.03) return; // throttle so swarms don't machine-gun
    T._s.hit = now;
    thud(now, heavy ? 0.30 : 0.16);
  }

  function sfxKill() {
    ensure();
    if (!T.ctx || T.muted) return;
    const now = T.ctx.currentTime;
    if (now - T._s.kill < 0.04) return;
    T._s.kill = now;
    blip(420, 0.14, "square", 0.22, now);
    blip(300, 0.16, "sawtooth", 0.14, now + 0.02);
    // a downward "collapse" sweep
    const o = T.ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(600, now);
    o.frequency.exponentialRampToValueAtTime(70, now + 0.22);
    const g = T.ctx.createGain();
    o.connect(g); g.connect(T.sfxBus);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    o.start(now); o.stop(now + 0.3);
  }

  function sfxPickup() {
    ensure();
    if (!T.ctx || T.muted) return;
    const now = T.ctx.currentTime;
    if (now - T._s.pickup < 0.04) return;
    T._s.pickup = now;
    blip(880, 0.06, "sine", 0.16, now);
    blip(1320, 0.08, "sine", 0.14, now + 0.05);
  }

  // -------------------------------------------------------- event stings ----
  // The big moments. Each is a short, distinct motif that plays over (or, for
  // death, after) the loop.

  // Level-up sting: a quick rising 3-note fanfare (C5-E5-G5).
  function levelUp() {
    ensure();
    if (!T.ctx || T.muted) return;
    const t = T.ctx.currentTime;
    const notes = [72, 76, 79]; // C5, E5, G5
    notes.forEach((s, i) => {
      const o = T.ctx.createOscillator();
      o.type = "square";
      o.frequency.setValueAtTime(noteHz(s - 12), t + i * 0.07);
      const g = T.ctx.createGain();
      o.connect(g); g.connect(T.sfxBus);
      g.gain.setValueAtTime(0.0001, t + i * 0.07);
      g.gain.linearRampToValueAtTime(0.24, t + i * 0.07 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.07 + 0.22);
      o.start(t + i * 0.07);
      o.stop(t + i * 0.07 + 0.24);
    });
  }

  // Boss sting: a low growl plus a dramatic double hit — the "the podium is
  // live" moment, paired with setMood("boss") which turns the music up.
  function boss() {
    ensure();
    if (!T.ctx || T.muted) return;
    const t = T.ctx.currentTime;
    // low growl
    const o = T.ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(70, t);
    o.frequency.linearRampToValueAtTime(120, t + 0.5);
    const g = T.ctx.createGain();
    o.connect(T.dist); T.dist.connect(g); g.connect(T.sfxBus);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.05);
    g.gain.setValueAtTime(0.22, t + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    o.start(t); o.stop(t + 0.85);
    // dramatic double hit
    kick(t + 0.05);
    kick(t + 0.3);
    snare(t + 0.3);
    // a rising warning tone
    const w = T.ctx.createOscillator();
    w.type = "square";
    w.frequency.setValueAtTime(220, t + 0.35);
    w.frequency.exponentialRampToValueAtTime(440, t + 0.85);
    const wg = T.ctx.createGain();
    w.connect(wg); wg.connect(T.sfxBus);
    wg.gain.setValueAtTime(0.0001, t + 0.35);
    wg.gain.linearRampToValueAtTime(0.16, t + 0.4);
    wg.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    w.start(t + 0.35); w.stop(t + 0.95);
  }

  // Death: a slow, sad downward sweep + a low thud. Pairs with setMood("dead")
  // which fades the music to silence.
  function death() {
    ensure();
    if (!T.ctx || T.muted) return;
    setMood("dead");
    const t = T.ctx.currentTime;
    const o = T.ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(440, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 1.1);
    const g = T.ctx.createGain();
    o.connect(g); g.connect(T.sfxBus);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.26, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    o.start(t); o.stop(t + 1.25);
    thud(t + 0.1, 0.3);
  }

  // Victory: a triumphant rising fanfare, then the loop is stopped (the run
  // is over).
  function victory() {
    ensure();
    if (T.ctx) stopLoop(true);
    if (!T.ctx || T.muted) return;
    const t = T.ctx.currentTime;
    const seq = [60, 64, 67, 72, 76, 79, 84]; // C4 up to G5, a rising run
    seq.forEach((s, i) => {
      const o = T.ctx.createOscillator();
      o.type = "triangle";
      o.frequency.setValueAtTime(noteHz(s - 12), t + i * 0.12);
      const g = T.ctx.createGain();
      o.connect(g); g.connect(T.sfxBus);
      g.gain.setValueAtTime(0.0001, t + i * 0.12);
      g.gain.linearRampToValueAtTime(0.22, t + i * 0.12 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 0.3);
      o.start(t + i * 0.12);
      o.stop(t + i * 0.12 + 0.32);
    });
    kick(t);
  }

  // The small per-event blips that the older rounds used. Kept as-is (they all
  // go through the SFX bus now, so they mix with the new loop cleanly).
  function nipsterReveal() {
    ensure();
    if (!T.ctx || T.muted) return;
    const t = T.ctx.currentTime;
    blip(900, 0.05, "square", 0.18, t);
    blip(600, 0.06, "square", 0.16, t + 0.06);
    noiseHit(t + 0.02, 0.12, 0.14, 2400, "bandpass");
  }

  // ------------------------------------------------------------------ API --
  function start() { startLoop(); }
  // True while a live (unmuted) loop is scheduled. publishState reads this every
  // frame for the audio.playing contract field, so it must be cheap and accurate.
  function isPlaying() {
    if (!T || !T.ctx) return false;
    if (T.muted) return false;
    return !!(loop && loop.timer);
  }
  function isMuted() { return !!(T && T.muted); }
  function setMuted(m) {
    ensure();
    if (!T) return;
    T.muted = m;
    if (T.ctx) {
      T.master.gain.cancelScheduledValues(T.ctx.currentTime);
      T.master.gain.setValueAtTime(m ? 0 : T.vol, T.ctx.currentTime);
    }
  }

  window.AntifaAudio = {
    ensure,
    start,
    isPlaying,
    blip,
    isMuted,
    setMuted,
    setMood,
    sfxHit,
    sfxKill,
    sfxPickup,
    levelUp,
    boss,
    death,
    victory,
    nipsterReveal,
  };
})();
