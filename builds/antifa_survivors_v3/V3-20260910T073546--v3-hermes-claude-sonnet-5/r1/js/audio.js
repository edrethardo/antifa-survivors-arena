// ============================================================================
// Antifa Survivors -- audio module. Full punk soundtrack lands round 2.
// This round: minimal WebAudio scaffold + mute state + simple SFX hook so the
// state contract's audio.{playing,muted} is real and the first-gesture unlock
// pattern is already in place for later rounds to build on.
// ============================================================================

const AudioSys = (function () {
  let ctx = null;
  let masterGain = null;
  let muted = false;
  let started = false;

  function ensureCtx() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.8;
    masterGain.connect(ctx.destination);
  }

  function start() {
    ensureCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume();
    started = true;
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

  // simple percussive click, useful for hit feedback even before round 2's
  // full soundtrack exists.
  function blip(freq, dur, type) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'square';
    osc.frequency.value = freq || 220;
    g.gain.value = 0.15;
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (dur || 0.08));
    osc.connect(g);
    g.connect(masterGain);
    osc.start();
    osc.stop(ctx.currentTime + (dur || 0.08));
  }

  return { start, toggleMute, isPlaying, isMuted, blip, ensureCtx };
})();
