"use strict";

(() => {
  let ac = null, master = null, drive = null, timer = null, nextBeat = 0, beatIndex = 0;
  let muted = false;
  const BPM = 185;
  const beatSeconds = 60 / BPM / 2; // eighth-note drive

  function makeCurve(amount = 32) {
    const n = 2048, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i * 2 / n - 1;
      curve[i] = (3 + amount) * x * 20 * Math.PI / 180 / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  function setup() {
    if (ac) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = muted ? .0001 : .16;
    drive = ac.createWaveShaper(); drive.curve = makeCurve(); drive.oversample = "2x";
    drive.connect(master); master.connect(ac.destination);
    nextBeat = ac.currentTime + .03;
    timer = setInterval(schedule, 25);
  }

  function bass(time, frequency, length = .14, gainValue = .18) {
    if (!ac) return;
    const osc = ac.createOscillator(), gain = ac.createGain();
    osc.type = "sawtooth"; osc.frequency.setValueAtTime(frequency, time);
    osc.frequency.exponentialRampToValueAtTime(frequency * .985, time + length);
    gain.gain.setValueAtTime(gainValue, time);
    gain.gain.exponentialRampToValueAtTime(.001, time + length);
    osc.connect(gain); gain.connect(drive); osc.start(time); osc.stop(time + length + .02);
  }

  function noise(time, length, gainValue, highpass) {
    if (!ac) return;
    const size = Math.max(1, Math.floor(ac.sampleRate * length));
    const buffer = ac.createBuffer(1, size, ac.sampleRate), out = buffer.getChannelData(0);
    for (let i = 0; i < size; i++) out[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(), filter = ac.createBiquadFilter(), gain = ac.createGain();
    src.buffer = buffer; filter.type = "highpass"; filter.frequency.value = highpass;
    gain.gain.setValueAtTime(gainValue, time); gain.gain.exponentialRampToValueAtTime(.001, time + length);
    src.connect(filter); filter.connect(gain); gain.connect(drive); src.start(time);
  }

  function kick(time) {
    if (!ac) return;
    const osc = ac.createOscillator(), gain = ac.createGain();
    osc.type = "sine"; osc.frequency.setValueAtTime(145, time); osc.frequency.exponentialRampToValueAtTime(43, time + .11);
    gain.gain.setValueAtTime(.5, time); gain.gain.exponentialRampToValueAtTime(.001, time + .14);
    osc.connect(gain); gain.connect(master); osc.start(time); osc.stop(time + .15);
  }

  function schedule() {
    if (!ac || ac.state !== "running") return;
    const notes = [55, 55, 65.41, 73.42, 55, 82.41, 73.42, 65.41];
    while (nextBeat < ac.currentTime + .12) {
      bass(nextBeat, notes[beatIndex % notes.length], beatSeconds * .82, beatIndex % 2 ? .12 : .17);
      if (beatIndex % 2 === 0) kick(nextBeat);
      if (beatIndex % 4 === 2) noise(nextBeat, .11, .19, 1100);
      else noise(nextBeat, .035, .065, 4500);
      beatIndex++; nextBeat += beatSeconds;
    }
  }

  async function ensure() {
    setup();
    if (ac && ac.state !== "running") {
      try { await ac.resume(); } catch (_) { /* browser will allow a later gesture */ }
    }
  }

  function toggle() {
    ensure(); muted = !muted;
    if (master && ac) master.gain.setTargetAtTime(muted ? .0001 : .16, ac.currentTime, .015);
    return muted;
  }

  function react(kind) {
    if (!ac || ac.state !== "running" || muted) return;
    const t = ac.currentTime + .015;
    if (kind === "level") {
      [110, 146.83, 196, 220].forEach((n, i) => bass(t + i * .07, n, .16, .21));
    } else if (kind === "death") {
      [110, 82.41, 55, 41.2].forEach((n, i) => bass(t + i * .12, n, .25, .24));
    } else if (kind === "boss") {
      [55, 55, 41.2, 55].forEach((n, i) => bass(t + i * .08, n, .2, .25));
    }
  }

  window.PUNK_AUDIO = Object.freeze({
    ensure, toggle, react,
    get playing() { return !!ac && ac.state === "running" && !muted; },
    get muted() { return muted; },
    get bpm() { return BPM; }
  });
})();
