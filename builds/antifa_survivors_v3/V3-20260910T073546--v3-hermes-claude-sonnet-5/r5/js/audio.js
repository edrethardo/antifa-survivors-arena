// ============================================================================
// Antifa Survivors -- audio module.
// Procedural punk-rock soundtrack: oscillator bass, noise-burst drums,
// distortion via WaveShaperNode, 170-200bpm scheduled with a lookahead
// scheduler (Chris Wilson pattern) so tempo stays tight regardless of
// requestAnimationFrame jitter. Reacts to level-up / boss / death events.
// Mute via M key or touch button; state is queryable for __state.audio.
// ============================================================================

const AudioSys = (function () {
  let ctx = null;
  let masterGain = null;
  let musicGain = null;
  let sfxGain = null;
  let distortion = null;
  let muted = false;
  let started = false;

  // ------------------------------------------------------------- scheduler
  const BPM = 184; // within the 170-200 spec range
  const SIXTEENTH = 60 / BPM / 4; // seconds per 16th note
  let nextNoteTime = 0;
  let sixteenthIndex = 0;
  let schedulerTimer = null;
  const SCHEDULE_AHEAD = 0.12;
  const LOOKAHEAD_MS = 25;

  // intensity: 0 = calm title loop, 1 = normal run, 2 = boss/hype
  let intensity = 1;
  let hypeUntil = 0; // ctx time until which we force hype (level-up/boss stinger)

  // simple punk progression, root notes in Hz (E - power chord punk feel)
  const ROOT_NOTES = [82.41, 82.41, 110.00, 98.00]; // E2 E2 A2 G2 -- I - I - IV - biii
  const BAR_LEN_16 = 16; // 16 sixteenth-notes per bar (4/4)

  function makeDistortionCurve(amount) {
    const n = 1024;
    const curve = new Float32Array(n);
    const k = amount;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
    }
    return curve;
  }

  function ensureCtx() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();

    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.8;
    masterGain.connect(ctx.destination);

    musicGain = ctx.createGain();
    musicGain.gain.value = 0.55;

    distortion = ctx.createWaveShaper();
    distortion.curve = makeDistortionCurve(38);
    distortion.oversample = '4x';

    musicGain.connect(distortion);
    distortion.connect(masterGain);

    sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.5;
    sfxGain.connect(masterGain);

    nextNoteTime = ctx.currentTime + 0.05;
  }

  function start() {
    ensureCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume();
    if (!started) {
      started = true;
      scheduler();
    }
  }

  function toggleMute() {
    muted = !muted;
    if (masterGain) masterGain.gain.value = muted ? 0 : 0.8;
    return muted;
  }

  function isPlaying() {
    return !!(ctx && ctx.state === 'running' && started);
  }
  function isMuted() {
    return muted;
  }

  // -------------------------------------------------------------- events
  function onLevelUp() {
    hype(1.2);
    playStinger([523.25, 659.25, 783.99], 0.09); // bright triad "ding"
  }
  function onBossSpawn() {
    hype(6);
    playStinger([98, 73.4, 87.3], 0.35, 'sawtooth', true);
  }
  function onBossDefeat() {
    hype(1.6);
    playStinger([392, 523.25, 659.25, 783.99], 0.5);
  }
  function onDeath() {
    hype(0);
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 1.1);
    g.gain.setValueAtTime(0.3, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.1);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start();
    osc.stop(ctx.currentTime + 1.1);
  }
  function hype(seconds) {
    if (!ctx) return;
    hypeUntil = ctx.currentTime + seconds;
  }
  function playStinger(freqs, dur, type, low) {
    if (!ctx) return;
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type || 'triangle';
      osc.frequency.value = low ? f : f;
      g.gain.value = 0.001;
      g.gain.setValueAtTime(0.001, ctx.currentTime);
      g.gain.linearRampToValueAtTime(0.22 / freqs.length, ctx.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(g);
      g.connect(sfxGain);
      osc.start(ctx.currentTime + i * 0.02);
      osc.stop(ctx.currentTime + dur + 0.05);
    });
  }

  // percussive one-shot hit sound (used by weapons for feedback)
  function blip(freq, dur, type) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'square';
    osc.frequency.value = freq || 220;
    g.gain.value = 0.15;
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (dur || 0.08));
    osc.connect(g);
    g.connect(sfxGain);
    osc.start();
    osc.stop(ctx.currentTime + (dur || 0.08));
  }

  // -------------------------------------------------------------- drums
  function noiseBurst(time, dur, filterType, freq, gainVal) {
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filt = ctx.createBiquadFilter();
    filt.type = filterType;
    filt.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(musicGain);
    src.start(time);
    src.stop(time + dur);
  }

  function kick(time) {
    // low sine thump, pitch-drops -- classic 4-on-the-floor punk kick
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(48, time + 0.12);
    g.gain.setValueAtTime(0.9, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    osc.connect(g);
    g.connect(musicGain);
    osc.start(time);
    osc.stop(time + 0.2);
  }
  function snare(time) {
    noiseBurst(time, 0.14, 'highpass', 1400, 0.55);
  }
  function hihat(time, open) {
    noiseBurst(time, open ? 0.09 : 0.035, 'highpass', 7000, 0.18);
  }

  // -------------------------------------------------------------- bass
  function bassNote(time, freq, dur) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.5, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(g);
    g.connect(musicGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  // -------------------------------------------------------------- pattern
  // Called once per 16th note. Builds the punk beat + driving bass line.
  function scheduleStep(time, step) {
    const bar = Math.floor(step / BAR_LEN_16) % ROOT_NOTES.length;
    const inBar = step % BAR_LEN_16;
    const hyped = ctx.currentTime < hypeUntil;
    const level = hyped ? Math.max(intensity, 1.6) : intensity;

    // drums: kick on 0,4,8,12 (quarter notes); snare on 4,12 (backbeat);
    // hats on every 8th, offbeat accent when hyped.
    if (inBar % 4 === 0) kick(time);
    if (inBar === 4 || inBar === 12) snare(time);
    if (inBar % 2 === 0) hihat(time, inBar % 8 === 0);
    if (level > 1.4 && inBar % 2 === 1) hihat(time, false);

    // bass: eighth-note driving root, punk style, root + octave jabs
    if (inBar % 2 === 0) {
      const root = ROOT_NOTES[bar];
      const octJab = (inBar % 8 === 6) ? root * 2 : root;
      bassNote(time, octJab, SIXTEENTH * 1.8 * (0.6 + level * 0.15));
    }
  }

  function scheduler() {
    if (!ctx) return;
    while (nextNoteTime < ctx.currentTime + SCHEDULE_AHEAD) {
      scheduleStep(nextNoteTime, sixteenthIndex);
      sixteenthIndex++;
      nextNoteTime += SIXTEENTH;
    }
    schedulerTimer = setTimeout(scheduler, LOOKAHEAD_MS);
  }

  function setContextIntensity(v) {
    intensity = v;
  }

  return {
    start, toggleMute, isPlaying, isMuted, blip, ensureCtx,
    onLevelUp, onBossSpawn, onBossDefeat, onDeath, setContextIntensity,
  };
})();
