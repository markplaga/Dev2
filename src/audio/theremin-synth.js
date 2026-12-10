/* The theremin's sound, synthesized with Web Audio. Its dry waveform also drives the tube. */
const VOICES = {
  classic: { waves: [[0, 1, 0.3, 0.13, 0.06, 0.03, 0.012]], detune: [0], cutoff: 9, formants: null, attack: 0.012 },
  sine: { waves: ['sine'], detune: [0], cutoff: 20, formants: null, attack: 0.012 },
  glass: { waves: [[0, 1, 0.02, 0.09, 0, 0.03], [0, 1, 0.05]], detune: [0, 5], cutoff: 12, formants: null, attack: 0.09 },
  cello: { waves: ['sawtooth', 'sawtooth'], detune: [0, -4], cutoff: 3.2, formants: [[280, 3, 0.9], [520, 4, 0.5], [1500, 5, 0.25]], attack: 0.03 },
  choir: { waves: ['sawtooth', 'sawtooth', 'sawtooth'], detune: [-9, 0, 8], cutoff: 5, formants: [[700, 6, 1.2], [1150, 8, 0.8], [2800, 9, 0.3]], attack: 0.07 }
};
const ROOMS = { hall: [2.6, 0.55, 0.32], chapel: [4.8, 0.3, 0.42], wood: [0.7, 0.45, 0.22] };   // seconds, brightness, wet level

// Impulse responses are built in the browser: decaying noise that grows darker as it fades.
function impulse(ctx, secs, bright) {
  const n = Math.floor(ctx.sampleRate * secs), buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch); let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n, a = 0.04 + bright * Math.pow(1 - t, 3);
      lp += a * ((Math.random() * 2 - 1) - lp);
      d[i] = lp * Math.pow(10, -3 * t) * (i < 400 ? i / 400 : 1);
    }
    for (let k = 0; k < 7; k++) { const at = Math.floor((0.008 + Math.random() * 0.05 * secs) * ctx.sampleRate); if (at < n) d[at] += (Math.random() < 0.5 ? -1 : 1) * 0.5 * Math.pow(0.8, k); }   // early reflections
  }
  return buf;
}

export class ThereminSynth {
  constructor(ctx, dest, tubeBus) {
    this.ctx = ctx; this.freq = 440; this.level = 0; this.voice = ''; this.room = '';
    this.oscs = [0, 1, 2].map(() => { const o = ctx.createOscillator(), g = ctx.createGain(); g.gain.value = 0; o.connect(g); o.start(); return { o, g }; });
    this.mix = ctx.createGain();
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 0.7;
    this.dry = ctx.createGain(); this.form = ctx.createGain(); this.form.gain.value = 0;
    this.bands = [0, 1, 2].map(() => { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; const g = ctx.createGain(); this.lp.connect(b); b.connect(g); g.connect(this.form); return { b, g }; });
    this.amp = ctx.createGain(); this.amp.gain.value = 0;
    this.oscs.forEach(x => x.g.connect(this.mix)); this.mix.connect(this.lp); this.lp.connect(this.dry);
    this.dry.connect(this.amp); this.form.connect(this.amp);
    this.out = ctx.createGain(); this.out.gain.value = 0.5; this.amp.connect(this.out); this.out.connect(dest);
    this.conv = ctx.createConvolver(); this.wet = ctx.createGain(); this.amp.connect(this.conv); this.conv.connect(this.wet); this.wet.connect(dest);
    const toTube = ctx.createGain(); toTube.gain.value = 0.9; this.amp.connect(toTube); toTube.connect(tubeBus);   // the theremin's own waveform drives the tube
    this.setVoice('classic'); this.setRoom('hall');
  }
  setVoice(id) {
    const v = VOICES[id] || VOICES.classic; if (id === this.voice) return; this.voice = id; this.v = v;
    const t = this.ctx.currentTime;
    this.oscs.forEach((x, i) => {
      const w = v.waves[i];
      if (!w) { x.g.gain.setTargetAtTime(0, t, 0.02); return; }
      if (typeof w === 'string') x.o.type = w; else x.o.setPeriodicWave(this.ctx.createPeriodicWave(new Float32Array(w.length), new Float32Array(w)));
      x.o.detune.value = v.detune[i] || 0;
      x.g.gain.setTargetAtTime((typeof w === 'string' && w !== 'sine' ? 0.5 : 1) / v.waves.length, t, 0.02);
    });
    this.dry.gain.setTargetAtTime(v.formants ? 0.25 : 1, t, 0.02); this.form.gain.setTargetAtTime(v.formants ? 1 : 0, t, 0.02);
    if (v.formants) v.formants.forEach(([f, q, g], i) => { this.bands[i].b.frequency.value = f; this.bands[i].b.Q.value = q; this.bands[i].g.gain.value = g; });
    this._cut();
  }
  setRoom(id) {
    const r = ROOMS[id] || ROOMS.hall; if (id === this.room) return; this.room = id;
    this.conv.buffer = impulse(this.ctx, r[0], r[1]); this.wet.gain.value = r[2];
  }
  _cut() { this.lp.frequency.setTargetAtTime(Math.min(16000, this.freq * this.v.cutoff + 300), this.ctx.currentTime, 0.02); }
  // freq in Hz, level 0..1. Short time constants keep hand-to-sound delay far under 50 ms.
  set(freq, level) {
    const t = this.ctx.currentTime;
    if (freq > 20) { this.freq = freq; for (const x of this.oscs) x.o.frequency.setTargetAtTime(freq, t, 0.008); this._cut(); }
    this.level = level;
    this.amp.gain.setTargetAtTime(level * level, t, level > 0 ? this.v.attack : 0.008);
  }
  fadeOut() { this.level = 0; this.amp.gain.setTargetAtTime(0, this.ctx.currentTime, 0.075); }   // gone within 300 ms
}
