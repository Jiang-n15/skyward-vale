// Procedural sound, no audio files: twin-engine hum that follows the
// throttle, wind rush with airspeed, a chime for each ring, warning
// beeps and a soft thump on touchdown. Starts on first interaction.

export function makeAudio() {
  let ctx = null, engine = null, engineGain = null, wind = null, windGain = null;
  function start() {
    if (ctx) { ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    engine = ctx.createOscillator();
    engine.type = 'sawtooth';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;
    engine.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engine.start();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    wind = ctx.createBufferSource();
    wind.buffer = buffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 900;
    windGain = ctx.createGain();
    windGain.gain.value = 0.0;
    wind.connect(windFilter).connect(windGain).connect(ctx.destination);
    wind.start();
  }
  function tone(freq, dur, gain, type = 'sine', when = 0) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const t = ctx.currentTime + when;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }
  return {
    start,
    update(s) {
      if (!ctx) return;
      const flying = s.mode === 'flying' || s.mode === 'title';
      engine.frequency.setTargetAtTime(52 + s.throttle * 88, ctx.currentTime, 0.1);
      engineGain.gain.setTargetAtTime(flying ? 0.028 + s.throttle * 0.05 : 0, ctx.currentTime, 0.15);
      windGain.gain.setTargetAtTime(flying ? Math.min(0.09, s.speed / 2600) : 0, ctx.currentTime, 0.2);
    },
    ring() { tone(880, 0.35, 0.12); tone(1318, 0.5, 0.1, 'sine', 0.09); },
    gear() { tone(220, 0.18, 0.08, 'square'); tone(330, 0.22, 0.07, 'square', 0.14); },
    landed() { tone(98, 0.4, 0.16, 'sine'); tone(659, 0.4, 0.1, 'sine', 0.25); tone(988, 0.6, 0.1, 'sine', 0.42); },
    crashed() { tone(64, 0.9, 0.22, 'sawtooth'); },
    warning() { tone(1175, 0.14, 0.06, 'square'); },
  };
}
