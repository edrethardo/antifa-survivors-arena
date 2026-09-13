/* Antifa Survivors - procedural punk rock soundtrack + SFX.
 *
 * Everything is synthesised: oscillator bass, noise drums through filters,
 * distorted power chords via a WaveShaperNode. No audio files.
 *
 * Structure: a step sequencer at 170-200 bpm running 16th notes. Sections are
 * declared data (AUDIO_CFG.sections) so intensity can be switched by the game
 * without touching the scheduler. The scheduler runs on a lookahead timer, not
 * the animation frame, so the beat does not drift with rendering load.
 */
(function (global) {
  'use strict';

  var AUDIO_CFG = {
    bpmTitle: 172,
    bpmRun: 178,
    bpmBoss: 196,
    bpmMax: 200,             // the top of the declared punk range
    bpmEnrageBoost: 4,       // an enraged boss pushes the tempo
    lookahead: 0.10,        // seconds of events scheduled ahead
    tickMs: 25,             // scheduler wake interval
    master: 0.34,

    /* Chord roots, semitones from A1. Classic three-chord punk turnarounds. */
    progressions: {
      title: [0, 0, 5, 5, 7, 7, 5, 5],
      verse: [0, 0, 0, 0, 5, 5, 7, 7],
      chorus: [7, 7, 5, 5, 0, 0, 3, 3],
      boss: [0, 0, -2, -2, 3, 3, 5, 5],
      death: [0, -1, -3, -5]
    },

    /* Drum patterns over 16 steps. 1 = hit, 2 = accent. */
    drums: {
      title:  { kick: [2,0,0,0, 1,0,0,0, 2,0,0,0, 1,0,1,0],
                snare:[0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0],
                hat:  [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,1] },
      /* d-beat: the punk pattern, kick on 1 and the and-of-2 */
      verse:  { kick: [2,0,0,1, 0,0,1,0, 2,0,0,1, 0,0,1,0],
                snare:[0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,1],
                hat:  [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1] },
      chorus: { kick: [2,0,1,0, 1,0,1,0, 2,0,1,0, 1,0,1,1],
                snare:[0,0,0,0, 2,0,0,1, 0,0,0,0, 2,0,1,0],
                hat:  [2,1,1,1, 2,1,1,1, 2,1,1,1, 2,1,1,1] },
      boss:   { kick: [2,1,1,1, 2,1,1,1, 2,1,1,1, 2,1,1,1],
                snare:[0,0,2,0, 2,0,0,2, 0,0,2,0, 2,0,2,2],
                hat:  [2,1,2,1, 2,1,2,1, 2,1,2,1, 2,2,2,2] }
    },

    /* Bass note pattern per 16 steps: index into the chord, or -1 for rest. */
    bass: {
      title:  [0,-1,0,-1, 0,-1,0,0, 0,-1,0,-1, 0,0,0,-1],
      verse:  [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0],   // straight eights, driving
      chorus: [0,0,0,0, 0,0,7,0, 0,0,0,0, 0,0,7,7],
      boss:   [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0]
    },

    /* Guitar: which steps get a distorted power chord stab. */
    guitar: {
      title:  [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,1,0],
      verse:  [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0],
      chorus: [1,1,0,1, 1,0,1,0, 1,1,0,1, 1,0,1,1],
      boss:   [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1]
    },

    sections: {
      title:  { drums: 'title',  bass: 'title',  guitar: 'title',  prog: 'title',  gain: 0.85, bpm: 'bpmTitle' },
      verse:  { drums: 'verse',  bass: 'verse',  guitar: 'verse',  prog: 'verse',  gain: 1.0,  bpm: 'bpmRun' },
      chorus: { drums: 'chorus', bass: 'chorus', guitar: 'chorus', prog: 'chorus', gain: 1.05, bpm: 'bpmRun' },
      boss:   { drums: 'boss',   bass: 'boss',   guitar: 'boss',   prog: 'boss',   gain: 1.12, bpm: 'bpmBoss' },
      /* Low health. Reuses the boss patterns at the boss tempo but quieter and
       * thinner - it should feel like the band dropping out around you, not
       * like a second boss. */
      desperate: { drums: 'boss', bass: 'verse', guitar: 'verse', prog: 'boss', gain: 0.92, bpm: 'bpmBoss' }
    }
  };

  var ctx = null;
  var master = null, musicBus = null, sfxBus = null, comp = null;
  var noiseBuf = null;
  var shaper = null;
  var started = false;
  var muted = false;
  var section = 'title';
  var wantSection = 'title';
  var step = 0;
  var bar = 0;
  var nextNoteTime = 0;
  var timerId = null;
  var accentUntil = 0;      // temporary chorus lift after a level-up
  var stinger = 0;
  var bossPhase = 0;        // 0 = boss intact, 1 = enraged (subsystems down)

  /* ------------------------------------------------------------- utilities */

  function midiHz(semitonesFromA1) {
    // A1 = 55 Hz
    return 55 * Math.pow(2, semitonesFromA1 / 12);
  }

  function makeNoiseBuffer() {
    var len = Math.floor(ctx.sampleRate * 2);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  /* Asymmetric soft-clip curve: the distortion that makes it read as guitar. */
  function makeCurve(amount) {
    var n = 1024, curve = new Float32Array(n), k = amount;
    for (var i = 0; i < n; i++) {
      var x = (i * 2) / n - 1;
      curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
    }
    return curve;
  }

  function noiseSource() {
    var s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    return s;
  }

  /* ------------------------------------------------------------ instruments */

  function kick(t, accent) {
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(accent ? 155 : 130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.09);
    var v = accent ? 0.95 : 0.7;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.20);
    o.connect(g); g.connect(musicBus);
    o.start(t); o.stop(t + 0.22);

    // click transient
    var c = ctx.createOscillator(), cg = ctx.createGain();
    c.type = 'square'; c.frequency.setValueAtTime(900, t);
    cg.gain.setValueAtTime(0.10, t);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.015);
    c.connect(cg); cg.connect(musicBus);
    c.start(t); c.stop(t + 0.02);
  }

  function snare(t, accent) {
    var s = noiseSource();
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1750; bp.Q.value = 0.7;
    var hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 420;
    var g = ctx.createGain();
    var v = accent ? 0.55 : 0.36;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (accent ? 0.17 : 0.12));
    s.connect(bp); bp.connect(hp); hp.connect(g); g.connect(musicBus);
    s.start(t); s.stop(t + 0.2);

    // body tone
    var o = ctx.createOscillator(), og = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(196, t);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.07);
    og.gain.setValueAtTime(v * 0.5, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(og); og.connect(musicBus);
    o.start(t); o.stop(t + 0.1);
  }

  function hat(t, accent) {
    var s = noiseSource();
    var hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 7200;
    var g = ctx.createGain();
    var v = accent ? 0.20 : 0.10;
    var dur = accent ? 0.07 : 0.035;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(hp); hp.connect(g); g.connect(musicBus);
    s.start(t); s.stop(t + dur + 0.02);
  }

  function crash(t) {
    var s = noiseSource();
    var hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 4200;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.30, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    s.connect(hp); hp.connect(g); g.connect(musicBus);
    s.start(t); s.stop(t + 0.95);
  }

  function bassNote(t, semi, dur) {
    var o = ctx.createOscillator();
    var o2 = ctx.createOscillator();
    var g = ctx.createGain();
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, t);
    lp.frequency.exponentialRampToValueAtTime(420, t + dur);
    o.type = 'sawtooth';
    o2.type = 'square';
    var f = midiHz(semi);
    o.frequency.setValueAtTime(f, t);
    o2.frequency.setValueAtTime(f * 0.5, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.26, t + 0.008);
    g.gain.setValueAtTime(0.26, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(musicBus);
    o.start(t); o.stop(t + dur + 0.02);
    o2.start(t); o2.stop(t + dur + 0.02);
  }

  /* Power chord: root + fifth + octave, straight into the WaveShaper. */
  function chord(t, semi, dur, vel) {
    var g = ctx.createGain();
    var pre = ctx.createGain();
    pre.gain.value = 2.4;                    // drive the shaper hard
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 3400;
    var hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 180;

    var offsets = [12, 19, 24];
    for (var i = 0; i < offsets.length; i++) {
      var o = ctx.createOscillator();
      o.type = i === 0 ? 'sawtooth' : 'square';
      o.frequency.setValueAtTime(midiHz(semi + offsets[i]), t);
      o.detune.setValueAtTime((i - 1) * 6, t);
      o.connect(pre);
      o.start(t); o.stop(t + dur + 0.03);
    }
    var v = 0.085 * (vel === undefined ? 1 : vel);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    pre.connect(shaper);
    shaper.connect(hp); hp.connect(lp); lp.connect(g); g.connect(musicBus);
  }

  /* ------------------------------------------------------------- sequencer */

  function currentSection() {
    if (stinger > 0) return 'chorus';
    return section;
  }

  function bpm() {
    var sec = AUDIO_CFG.sections[currentSection()] || AUDIO_CFG.sections.verse;
    var v = AUDIO_CFG[sec.bpm] || 178;
    /* An enraged boss pushes the tempo. Stays inside the declared punk range
     * (170-200), so this is a shove, not a genre change. */
    if (bossPhase) v = Math.min(AUDIO_CFG.bpmMax || 200, v + (AUDIO_CFG.bpmEnrageBoost || 0));
    return v;
  }

  function scheduleStep(s, t) {
    var key = currentSection();
    var sec = AUDIO_CFG.sections[key] || AUDIO_CFG.sections.verse;
    var d = AUDIO_CFG.drums[sec.drums];
    var bp = AUDIO_CFG.bass[sec.bass];
    var gp = AUDIO_CFG.guitar[sec.guitar];
    var prog = AUDIO_CFG.progressions[sec.prog];
    var root = prog[bar % prog.length];
    var spb = 60 / bpm();
    var stepDur = spb / 4;

    if (d.kick[s]) kick(t, d.kick[s] === 2);
    if (d.snare[s]) snare(t, d.snare[s] === 2);
    if (d.hat[s]) hat(t, d.hat[s] === 2);
    if (s === 0 && bar % 4 === 0) crash(t);

    var bn = bp[s];
    if (bn >= 0) bassNote(t, root + (bn === 7 ? 7 : 0), stepDur * 0.95);
    if (gp[s]) chord(t, root, stepDur * 1.7, sec.gain);
  }

  function tick() {
    if (!ctx) return;
    var spb = 60 / bpm();
    var stepDur = spb / 4;
    while (nextNoteTime < ctx.currentTime + AUDIO_CFG.lookahead) {
      if (!muted) scheduleStep(step, Math.max(nextNoteTime, ctx.currentTime + 0.01));
      nextNoteTime += stepDur;
      step++;
      if (step >= 16) {
        step = 0;
        bar++;
        if (stinger > 0) stinger--;
        // apply a queued section change on the bar line so it never lurches
        if (wantSection !== section) section = wantSection;
      }
    }
  }

  /* ------------------------------------------------------------------ SFX */

  var SFX = {
    swing: function (t) {
      var s = noiseSource();
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(900, t);
      bp.frequency.exponentialRampToValueAtTime(2600, t + 0.1);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.10, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      s.connect(bp); bp.connect(g); g.connect(sfxBus);
      s.start(t); s.stop(t + 0.14);
    },
    throwit: function (t) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(520, t);
      o.frequency.exponentialRampToValueAtTime(210, t + 0.09);
      g.gain.setValueAtTime(0.07, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      o.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.11);
    },
    impact: function (t) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(220, t);
      o.frequency.exponentialRampToValueAtTime(80, t + 0.07);
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      o.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.1);
    },
    shatter: function (t) {
      var s = noiseSource();
      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 2600;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      s.connect(hp); hp.connect(g); g.connect(sfxBus);
      s.start(t); s.stop(t + 0.32);
      // whoomph of ignition
      var o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(58, t + 0.35);
      og.gain.setValueAtTime(0.10, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
      o.connect(og); og.connect(sfxBus);
      o.start(t); o.stop(t + 0.42);
    },
    chain: function (t) {
      for (var i = 0; i < 3; i++) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'square';
        o.frequency.setValueAtTime(1400 + i * 420 + Math.random() * 200, t + i * 0.02);
        g.gain.setValueAtTime(0.035, t + i * 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.02 + 0.07);
        o.connect(g); g.connect(sfxBus);
        o.start(t + i * 0.02); o.stop(t + i * 0.02 + 0.08);
      }
    },
    kill: function (t) {
      var s = noiseSource();
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.8;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.055, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      s.connect(bp); bp.connect(g); g.connect(sfxBus);
      s.start(t); s.stop(t + 0.16);
    },
    hurt: function (t) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(300, t);
      o.frequency.exponentialRampToValueAtTime(90, t + 0.22);
      g.gain.setValueAtTime(0.13, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.27);
    },
    pickup: function (t) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(880, t);
      o.frequency.setValueAtTime(1320, t + 0.035);
      g.gain.setValueAtTime(0.035, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      o.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.09);
    },
    levelup: function (t) {
      var notes = [0, 4, 7, 12];
      for (var i = 0; i < notes.length; i++) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'square';
        o.frequency.setValueAtTime(midiHz(36 + notes[i]), t + i * 0.055);
        g.gain.setValueAtTime(0.09, t + i * 0.055);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.055 + 0.16);
        o.connect(g); g.connect(sfxBus);
        o.start(t + i * 0.055); o.stop(t + i * 0.055 + 0.18);
      }
    },
    pick: function (t) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(660, t);
      o.frequency.setValueAtTime(990, t + 0.05);
      g.gain.setValueAtTime(0.07, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      o.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.15);
    },
    burn: function (t) {
      var s = noiseSource();
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.5;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.02, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      s.connect(bp); bp.connect(g); g.connect(sfxBus);
      s.start(t); s.stop(t + 0.2);
    },
    /* Banner sweep: a cloth whoomph. */
    banner: function (t) {
      var s = noiseSource();
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2400, t);
      lp.frequency.exponentialRampToValueAtTime(400, t + 0.22);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      s.connect(lp); lp.connect(g); g.connect(sfxBus);
      s.start(t); s.stop(t + 0.26);
    },
    /* Megaphone pulse: a clipped, distorted shout through the shaper. */
    shout: function (t) {
      var o = ctx.createOscillator(), pre = ctx.createGain(), g = ctx.createGain();
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 1250; bp.Q.value = 1.6;
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(300, t);
      o.frequency.exponentialRampToValueAtTime(170, t + 0.16);
      pre.gain.value = 3.0;
      g.gain.setValueAtTime(0.055, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(pre); pre.connect(shaper); shaper.connect(bp); bp.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.22);
    },
    /* Paint bomb: a wet slap. */
    splat: function (t) {
      var s = noiseSource();
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1800, t);
      lp.frequency.exponentialRampToValueAtTime(300, t + 0.12);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      s.connect(lp); lp.connect(g); g.connect(sfxBus);
      s.start(t); s.stop(t + 0.16);
    },
    /* Smoke canister: a long hiss. */
    hiss: function (t) {
      var s = noiseSource();
      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 3200;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.07, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
      s.connect(hp); hp.connect(g); g.connect(sfxBus);
      s.start(t); s.stop(t + 0.78);
    },
    /* Propagandist shot: a thin paper flutter with a sour pitch. */
    enemyshot: function (t) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(180, t);
      o.frequency.linearRampToValueAtTime(240, t + 0.10);
      g.gain.setValueAtTime(0.05, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      o.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.13);
    },
    /* A light hit. Deliberately short and dry: this fires a lot, so it has to
     * sit under the music rather than compete with it. */
    hit: function (t) {
      var s = noiseSource(0.06), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 1.2;
      g.gain.setValueAtTime(0.05, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
      s.connect(f); f.connect(g); g.connect(sfxBus);
      s.start(t); s.stop(t + 0.06);
      var o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(220, t);
      o.frequency.exponentialRampToValueAtTime(90, t + 0.06);
      og.gain.setValueAtTime(0.035, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      o.connect(og); og.connect(sfxBus);
      o.start(t); o.stop(t + 0.08);
    },

    /* Boss siren: two-tone, the sound of a PA van pulling up. */
    bosswarn: function (t) {
      for (var i = 0; i < 3; i++) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sawtooth';
        var t0 = t + i * 0.34;
        o.frequency.setValueAtTime(420, t0);
        o.frequency.linearRampToValueAtTime(650, t0 + 0.16);
        o.frequency.linearRampToValueAtTime(420, t0 + 0.32);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.33);
        o.connect(g); g.connect(sfxBus);
        o.start(t0); o.stop(t0 + 0.35);
      }
    },

    /* Boss arrival: a heavy sub-drop with a crash. */
    bossarrive: function (t) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(180, t);
      o.frequency.exponentialRampToValueAtTime(32, t + 0.9);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
      o.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.96);
      crash(t);
    },

    /* Amplified speech: a distorted vowel through a PA. */
    speech: function (t) {
      var o = ctx.createOscillator(), pre = ctx.createGain();
      var f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(150, t);
      o.frequency.linearRampToValueAtTime(190, t + 0.3);
      o.frequency.linearRampToValueAtTime(140, t + 0.7);
      f.type = 'bandpass'; f.frequency.value = 950; f.Q.value = 3.5;
      pre.gain.value = 3.0;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.055, t + 0.06);
      g.gain.setValueAtTime(0.055, t + 0.5);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
      o.connect(pre); pre.connect(shaper); shaper.connect(f); f.connect(g);
      g.connect(sfxBus);
      o.start(t); o.stop(t + 0.87);
    },

    /* Coordination: a cold two-note radio chirp. Nothing like the shout. */
    coord: function (t) {
      for (var i = 0; i < 2; i++) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'square';
        o.frequency.setValueAtTime(i ? 1180 : 880, t + i * 0.1);
        g.gain.setValueAtTime(0.045, t + i * 0.1);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.1 + 0.09);
        o.connect(g); g.connect(sfxBus);
        o.start(t + i * 0.1); o.stop(t + i * 0.1 + 0.1);
      }
    },

    /* Rally order: a descending sweep, the wave being pushed. */
    rally: function (t) {
      var s = noiseSource(0.4), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'bandpass'; f.Q.value = 2;
      f.frequency.setValueAtTime(2400, t);
      f.frequency.exponentialRampToValueAtTime(400, t + 0.35);
      g.gain.setValueAtTime(0.1, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
      s.connect(f); f.connect(g); g.connect(sfxBus);
      s.start(t); s.stop(t + 0.4);
    },

    /* A subsystem breaking: glass, feedback, then silence where it was. */
    partdown: function (t) {
      var s = noiseSource(0.35), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'highpass'; f.frequency.value = 2600;
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.33);
      s.connect(f); f.connect(g); g.connect(sfxBus);
      s.start(t); s.stop(t + 0.35);
      // dying feedback squeal
      var o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(1800, t);
      o.frequency.exponentialRampToValueAtTime(120, t + 0.4);
      og.gain.setValueAtTime(0.07, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      o.connect(og); og.connect(sfxBus);
      o.start(t); o.stop(t + 0.44);
    },

    /* Enrage: a low snarl. */
    enrage: function (t) {
      for (var i = 0; i < 3; i++) {
        var o = ctx.createOscillator(), pre = ctx.createGain(), g = ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(70 + i * 3, t);
        o.frequency.linearRampToValueAtTime(110 + i * 4, t + 0.5);
        pre.gain.value = 3.2;
        g.gain.setValueAtTime(0.08, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
        o.connect(pre); pre.connect(shaper); shaper.connect(g); g.connect(sfxBus);
        o.start(t); o.stop(t + 0.62);
      }
    },

    /* District cleared / new district: a short rising fanfare on the bass. */
    stage: function (t) {
      var steps = [0, 4, 7, 12];
      for (var i = 0; i < steps.length; i++) {
        var o = ctx.createOscillator(), pre = ctx.createGain(), g = ctx.createGain();
        o.type = 'square';
        o.frequency.value = 110 * Math.pow(2, steps[i] / 12);
        pre.gain.value = 2.2;
        var t0 = t + i * 0.11;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.075, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
        o.connect(pre); pre.connect(shaper); shaper.connect(g); g.connect(sfxBus);
        o.start(t0); o.stop(t0 + 0.22);
      }
    },

    /* Chest landing: a heavy crate hitting tarmac, with a bright tail. */
    chest: function (t) {
      var s = noiseSource(0.3), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'lowpass'; f.frequency.setValueAtTime(900, t);
      f.frequency.exponentialRampToValueAtTime(180, t + 0.2);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      s.connect(f); f.connect(g); g.connect(sfxBus);
      s.start(t); s.stop(t + 0.31);
      var o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(520, t + 0.04);
      o.frequency.exponentialRampToValueAtTime(1180, t + 0.22);
      og.gain.setValueAtTime(0.07, t + 0.04);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(og); og.connect(sfxBus);
      o.start(t + 0.04); o.stop(t + 0.31);
    },

    /* Elite down: a big detuned thud, so a champion kill reads as one. */
    elitedown: function (t) {
      for (var i = 0; i < 2; i++) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(150 - i * 24, t);
        o.frequency.exponentialRampToValueAtTime(42 - i * 6, t + 0.42);
        g.gain.setValueAtTime(0.14, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
        o.connect(g); g.connect(sfxBus);
        o.start(t); o.stop(t + 0.46);
      }
      var s = noiseSource(0.25), f = ctx.createBiquadFilter(), ng = ctx.createGain();
      f.type = 'bandpass'; f.frequency.value = 1600;
      ng.gain.setValueAtTime(0.1, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      s.connect(f); f.connect(ng); ng.connect(sfxBus);
      s.start(t); s.stop(t + 0.27);
    },

    /* Evolution: the payoff sound. A rising power chord through the distortion,
     * deliberately the loudest and longest thing in the table. */
    evolve: function (t) {
      var root = 110;
      var ivals = [1, 1.5, 2, 3];              // root, fifth, octave, twelfth
      for (var i = 0; i < ivals.length; i++) {
        var o = ctx.createOscillator(), pre = ctx.createGain(), g = ctx.createGain();
        o.type = i === 0 ? 'sawtooth' : 'square';
        var f0 = root * ivals[i];
        o.frequency.setValueAtTime(f0 * 0.5, t);
        o.frequency.exponentialRampToValueAtTime(f0, t + 0.12);
        o.frequency.setValueAtTime(f0, t + 0.5);
        o.frequency.exponentialRampToValueAtTime(f0 * 2, t + 0.85);
        pre.gain.value = 2.6;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.10, t + 0.06);
        g.gain.setValueAtTime(0.10, t + 0.6);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
        o.connect(pre); pre.connect(shaper); shaper.connect(g); g.connect(sfxBus);
        o.start(t); o.stop(t + 1.02);
      }
      // a crash on top
      var s = noiseSource(0.9), hf = ctx.createBiquadFilter(), hg = ctx.createGain();
      hf.type = 'highpass'; hf.frequency.value = 4200;
      hg.gain.setValueAtTime(0.13, t);
      hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      s.connect(hf); hf.connect(hg); hg.connect(sfxBus);
      s.start(t); s.stop(t + 0.92);
    },

    /* Nipster reveal: a nasty rising sting. The one sound that must cut. */
    reveal: function (t) {
      var o = ctx.createOscillator(), pre = ctx.createGain(), g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(760, t + 0.22);
      pre.gain.value = 2.2;
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      o.connect(pre); pre.connect(shaper); shaper.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.36);
    },
    /* A bystander is recruited by the other side: a descending, sour figure. */
    recruit: function (t) {
      var notes = [7, 4, 0];
      for (var i = 0; i < notes.length; i++) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'square';
        o.frequency.setValueAtTime(midiHz(34 + notes[i]), t + i * 0.07);
        g.gain.setValueAtTime(0.05, t + i * 0.07);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.07 + 0.14);
        o.connect(g); g.connect(sfxBus);
        o.start(t + i * 0.07); o.stop(t + i * 0.07 + 0.15);
      }
    },
    /* Conversion to our side: the same figure, rising. */
    convert: function (t) {
      var notes = [0, 4, 7, 11];
      for (var i = 0; i < notes.length; i++) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(midiHz(36 + notes[i]), t + i * 0.06);
        g.gain.setValueAtTime(0.07, t + i * 0.06);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.06 + 0.18);
        o.connect(g); g.connect(sfxBus);
        o.start(t + i * 0.06); o.stop(t + i * 0.06 + 0.19);
      }
    },
    /* Allies arriving: a short chant-like stab. */
    summon: function (t) {
      var o = ctx.createOscillator(), pre = ctx.createGain(), g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(midiHz(24), t);
      o.frequency.setValueAtTime(midiHz(31), t + 0.09);
      pre.gain.value = 2.0;
      g.gain.setValueAtTime(0.10, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      o.connect(pre); pre.connect(shaper); shaper.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.3);
    },
    allyhit: function (t) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(300, t);
      o.frequency.exponentialRampToValueAtTime(120, t + 0.05);
      g.gain.setValueAtTime(0.04, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      o.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.08);
    },
    /* Flare: a hiss up, then the crack of it landing. */
    flare: function (t) {
      var s = noiseSource();
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.Q.value = 2.2;
      bp.frequency.setValueAtTime(700, t);
      bp.frequency.exponentialRampToValueAtTime(2800, t + 0.26);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.05, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      s.connect(bp); bp.connect(g); g.connect(sfxBus);
      s.start(t); s.stop(t + 0.3);
    },
    flarehit: function (t) {
      var s = noiseSource();
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(4200, t);
      lp.frequency.exponentialRampToValueAtTime(500, t + 0.20);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      s.connect(lp); lp.connect(g); g.connect(sfxBus);
      s.start(t); s.stop(t + 0.26);
      var o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(180, t);
      o.frequency.exponentialRampToValueAtTime(50, t + 0.16);
      og.gain.setValueAtTime(0.10, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(og); og.connect(sfxBus);
      o.start(t); o.stop(t + 0.2);
    }
  };

  /* Throttle: a hundred simultaneous kills must not stack a hundred voices. */
  var lastSfx = Object.create(null);
  var SFX_MIN_GAP = { kill: 0.045, swing: 0.05, impact: 0.05, hit: 0.055, burn: 0.12, pickup: 0.04,
                      throwit: 0.05, chain: 0.07, shout: 0.14, splat: 0.08, hiss: 0.4,
                      banner: 0.10, enemyshot: 0.06, allyhit: 0.05, summon: 0.2,
                      flare: 0.09, flarehit: 0.06, reveal: 0.15, recruit: 0.2, convert: 0.15,
                      chest: 0.2, elitedown: 0.15, evolve: 0.6,
                      bosswarn: 1.0, bossarrive: 1.0, speech: 0.5, coord: 0.4,
                      rally: 0.4, partdown: 0.25, enrage: 0.8, stage: 1.0 };

  /* ------------------------------------------------------------- public API */

  var Audio2 = {
    cfg: AUDIO_CFG,

    unlock: function () {
      if (started) {
        if (ctx && ctx.state === 'suspended') ctx.resume();
        return;
      }
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      try {
        ctx = new AC();
      } catch (e) { return; }
      started = true;

      noiseBuf = makeNoiseBuffer();
      shaper = ctx.createWaveShaper();
      shaper.curve = makeCurve(14);
      shaper.oversample = '2x';

      master = ctx.createGain();
      master.gain.value = muted ? 0 : AUDIO_CFG.master;

      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 22;
      comp.ratio.value = 9;
      comp.attack.value = 0.003;
      comp.release.value = 0.2;

      musicBus = ctx.createGain(); musicBus.gain.value = 0.9;
      sfxBus = ctx.createGain(); sfxBus.gain.value = 0.85;
      musicBus.connect(comp);
      sfxBus.connect(comp);
      comp.connect(master);
      master.connect(ctx.destination);

      step = 0; bar = 0;
      nextNoteTime = ctx.currentTime + 0.06;
      if (timerId) clearInterval(timerId);
      timerId = setInterval(tick, AUDIO_CFG.tickMs);

      if (ctx.state === 'suspended') ctx.resume();
    },

    /* Called from the game loop; also a second chance to resume a context that
     * the browser suspended (iOS does this on backgrounding). */
    update: function (dt, game) {
      if (!ctx || !game) return;
      var want;
      if (game.mode === 'title') want = 'title';
      else if (game.mode === 'ended') want = 'title';
      else if ((game.boss && !game.boss.dead) || game.bossPending) want = 'boss';
      else if (game.player && game.player.hp <= game.player.maxHp * 0.25) {
        /* On the ropes: the music thins out and the tempo pushes. A player at
         * 20% health should be able to hear it without looking at the bar. */
        want = 'desperate';
      }
      else want = (game.elapsed % 60) > 38 ? 'chorus' : 'verse';
      wantSection = want;

      /* Boss phase: once the subsystems are down and it enrages, the fight is
       * a different fight and the music says so. */
      var b = game.boss;
      var phase = (b && !b.dead && b.enraged) ? 1 : 0;
      if (phase !== bossPhase) {
        bossPhase = phase;
        if (phase) stinger = Math.max(stinger, 4);
      }
    },

    setSection: function (name) {
      if (AUDIO_CFG.sections[name]) wantSection = name;
    },

    onEvent: function (name, game) {
      if (!ctx) return;
      if (name === 'levelup') { stinger = 2; }
      else if (name === 'evolve') {
        /* An evolution is the loudest moment in a run: kick the music into the
         * chorus and throw a long stinger under it. */
        wantSection = 'chorus';
        stinger = 6;
      }
      else if (name === 'boss') { wantSection = 'boss'; }
      else if (name === 'stage') { wantSection = 'chorus'; stinger = 3; }
      else if (name === 'bossdown') { wantSection = 'chorus'; stinger = 4; }
      else if (name === 'death') {
        wantSection = 'title';
        // descending death fill
        var t = ctx.currentTime;
        crash(t);
        for (var i = 0; i < 4; i++) {
          bassNote(t + i * 0.16, -i * 3, 0.15);
          snare(t + i * 0.16, true);
        }
      } else if (name === 'victory') {
        wantSection = 'chorus';
        stinger = 8;
        var tv = ctx.currentTime;
        for (var j = 0; j < 4; j++) chord(tv + j * 0.18, [0, 5, 7, 12][j], 0.28, 1.2);
      } else if (name === 'start') {
        wantSection = 'verse';
        bossPhase = 0;
        step = 0;
      }
    },

    sfx: function (name) {
      if (!ctx || muted || ctx.state !== 'running') return;
      var fn = SFX[name];
      if (!fn) return;
      var now = ctx.currentTime;
      var gap = SFX_MIN_GAP[name] || 0.02;
      if (lastSfx[name] !== undefined && now - lastSfx[name] < gap) return;
      lastSfx[name] = now;
      try { fn(now + 0.005); } catch (e) {}
    },

    toggleMute: function () {
      muted = !muted;
      if (master) {
        master.gain.setTargetAtTime(muted ? 0 : AUDIO_CFG.master, ctx.currentTime, 0.02);
      }
      return muted;
    },

    setMuted: function (m) { if (m !== muted) Audio2.toggleMute(); },

    status: function () {
      return {
        playing: !!(ctx && ctx.state === 'running' && !muted),
        muted: muted,
        section: currentSection(),
        /* The section actually sounding changes on the next BAR LINE, so the
         * requested one is exposed separately - it is what tells you the music
         * reacted to the game state, without waiting a bar to observe it. */
        wantSection: wantSection,
        bpm: ctx ? bpm() : 0,
        bossPhase: bossPhase,
        context: ctx ? ctx.state : 'none'
      };
    }
  };

  global.Audio2 = Audio2;
  global.AUDIO_CFG = AUDIO_CFG;
})(window);
