/* Extra analysis: loudness, beats, the dominant pitch and the key.
   It never draws anything. It only nudges the physics, the light and the camera. */
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export class Analysis {
  constructor(ctx, input) {
    this.ctx = ctx;
    const an = this.an = ctx.createAnalyser(); an.fftSize = 4096; an.smoothingTimeConstant = 0.5;
    input.connect(an);
    this.time = new Float32Array(1024); this.freq = new Float32Array(an.frequencyBinCount);
    this.rms = 0; this.loud = 0; this.slow = 0.05; this.beat = 0; this.bassAvg = 0; this.bass = 0;
    this.pitch = 0; this.chroma = new Float32Array(12); this.key = { tonic: 0, minor: false, sure: 0 };
    this.frame = 0; this.lastSound = performance.now();
  }
  update(dt) {
    const an = this.an; an.getFloatTimeDomainData(this.time);
    let s = 0; for (let i = 0; i < 1024; i++) s += this.time[i] * this.time[i];
    const rms = this.rms = Math.sqrt(s / 1024);
    if (rms > 0.004) this.lastSound = performance.now();
    this.slow += (Math.max(rms, 0.002) - this.slow) * Math.min(1, dt / 2.5);      // long-term level
    this.loud += (Math.min(1.6, rms / Math.max(0.03, this.slow)) - this.loud) * Math.min(1, dt / 0.25);   // level relative to the song's own average
    this.beat *= Math.exp(-dt / 0.14);
    if ((this.frame++ & 1) === 0) {
      an.getFloatFrequencyData(this.freq);
      const hz = this.ctx.sampleRate / an.fftSize, f = this.freq;
      let bass = 0; for (let i = Math.round(40 / hz); i <= Math.round(160 / hz); i++) bass += Math.pow(10, f[i] / 10);
      bass = Math.sqrt(bass);
      if (bass > this.bassAvg * 1.6 && bass > 0.004 && bass > this.bass * 1.15) this.beat = 1;
      this.bass = bass; this.bassAvg += (bass - this.bassAvg) * 0.04;
      if (rms > 0.006) {
        // dominant pitch in the range a tube resonates at
        let best = -1e9, bi = 0;
        for (let i = Math.round(55 / hz); i <= Math.round(520 / hz); i++) if (f[i] > best) { best = f[i]; bi = i; }
        const a = f[bi - 1], b = f[bi], c = f[bi + 1], off = (a - c) / (2 * (a - 2 * b + c) || 1);
        const p = (bi + Math.max(-0.5, Math.min(0.5, off))) * hz;
        this.pitch = this.pitch ? this.pitch + (p - this.pitch) * 0.08 : p;
        // chroma for the key
        for (let i = Math.round(110 / hz); i <= Math.round(2000 / hz); i++) {
          const pc = ((Math.round(12 * Math.log2(i * hz / 440)) % 12) + 12 + 9) % 12;   // 0 = C
          this.chroma[pc] += Math.pow(10, f[i] / 20);
        }
        for (let i = 0; i < 12; i++) this.chroma[i] *= 0.998;
        if ((this.frame & 63) === 0) this._key();
      }
    }
  }
  _key() {
    const c = this.chroma; let best = -2, second = -2, out = this.key;
    const mean = c.reduce((a, b) => a + b, 0) / 12;
    for (let minor = 0; minor < 2; minor++) for (let t = 0; t < 12; t++) {
      const prof = minor ? MINOR : MAJOR, pm = prof.reduce((a, b) => a + b, 0) / 12;
      let num = 0, d1 = 0, d2 = 0;
      for (let i = 0; i < 12; i++) { const x = c[(i + t) % 12] - mean, y = prof[i] - pm; num += x * y; d1 += x * x; d2 += y * y; }
      const r = num / (Math.sqrt(d1 * d2) || 1);
      if (r > best) { second = best; best = r; out = { tonic: t, minor: !!minor, sure: r }; } else if (r > second) second = r;
    }
    this.key = out;
  }
  get silentFor() { return (performance.now() - this.lastSound) / 1000; }
}
