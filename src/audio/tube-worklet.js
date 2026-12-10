/* The tube simulation. Runs in an AudioWorklet so it sees the exact waveform at audio rate.
   Gas in the tube is a 1D acoustic waveguide (finite-difference wave equation on up to 256 cells):
   a speaker membrane drives one end, the far end is a closed cap, the walls add a little damping.
   Gas escapes each hole in proportion to the square root of the local pressure; the time average of
   that is the flame height. Where pressure swings hard (antinodes) the average drops, so flames are
   low there and tallest at the nodes. Nothing here draws peaks: the pattern falls out of the model. */

export const C_GAS = 258;          // speed of sound in propane, m/s
const FLOW_TAU = 0.07;             // gas response lag, seconds
const LOSS_PER_SEC = 14;           // wall damping (amplitude decay rate)
const SPAN0 = 0.05, SPAN1 = 0.95;  // the drilled part of the tube
const DEPTH_FULL = 0.13;           // drop in mean flow that takes a flame to its lowest

export function flowToHeight(avg) {
  let n = (1 - avg) / DEPTH_FULL; n = n < 0 ? 0 : n > 1 ? 1 : n;
  return 1 - 0.93 * Math.pow(n, 0.6);
}
// The gas supply is steady: what the antinode holes hold back raises the pressure in the tube, so the
// flames at the nodes stand taller than they do at rest.
function conserve(h) {
  let m = 0; for (let j = 0; j < h.length; j++) m += h[j]; m /= h.length;
  const k = Math.min(2.1, Math.pow(1 / Math.max(m, 0.2), 0.72));
  if (k > 1.001) for (let j = 0; j < h.length; j++) h[j] *= k;
  return h;
}
const softLimit = x => x / Math.sqrt(1 + (x * x) / 2.25);   // keeps |p/P0| under 1.5: no flame reversal

export class Tube1D {
  constructor(sr, holes, length) {
    this.sr = sr; this.holes = holes; this.tick = 0;
    this.flow = new Float32Array(holes).fill(1);
    this.out = new Float32Array(holes).fill(1);
    this.a = 1 - Math.exp(-2 / (sr * FLOW_TAU));
    this.damp = 1 - 0.5 * LOSS_PER_SEC / sr;      // half the loss as leakage on pressure, half as friction on flow
    this.setLength(length, true);
  }
  setLength(L, now) {
    let N = 256;
    while (N > 32 && C_GAS * N / (this.sr * L) > 0.95) N >>= 1;
    if (N !== this.N) {
      this.N = N; this.p = new Float32Array(N); this.u = new Float32Array(N + 1);
      this.hi = new Int32Array(this.holes); this.hf = new Float32Array(this.holes);
      for (let j = 0; j < this.holes; j++) {
        const x = (SPAN0 + (SPAN1 - SPAN0) * (j + 0.5) / this.holes) * N - 0.5;
        const i = Math.max(0, Math.min(N - 2, Math.floor(x)));
        this.hi[j] = i; this.hf[j] = x - i;
      }
      now = true;
    }
    this.length = L;
    this.kTarget = C_GAS * N / (this.sr * L);
    this.gain = 0.036 * L;              // calibrated: a full-scale tone on a resonance swings p to about 1.3 P0
    if (now) this.k = this.kTarget;
  }
  // one block of drive samples
  process(drive, n, sens) {
    const { p, u, N, damp, hi, hf, flow, a, holes } = this;
    this.k += (this.kTarget - this.k) * 0.02;
    const k = this.k, g = this.gain;
    for (let s = 0; s < n; s++) {
      u[0] = drive[s] * g;
      for (let i = 1; i < N; i++) u[i] = (u[i] - k * (p[i] - p[i - 1])) * damp;      // wall friction
      for (let i = 0; i < N; i++) p[i] = (p[i] - k * (u[i + 1] - u[i])) * damp;
      const t = ++this.tick;
      if (t & 1) {
        for (let j = 0; j < holes; j++) {
          const i = hi[j], x = softLimit((p[i] + (p[i + 1] - p[i]) * hf[j]) * sens);
          const q = 1 + x;
          flow[j] += a * ((q > 0 ? Math.sqrt(q) : 0) - flow[j]);
        }
      }
    }
    if (!(Math.abs(p[N >> 1]) < 1e6)) { p.fill(0); u.fill(0); }   // safety: never let a bad sample stick
  }
  heights() { for (let j = 0; j < this.holes; j++) this.out[j] = flowToHeight(this.flow[j]); return conserve(this.out); }
}

// The flame table (Pyro Board): the same physics on a square plate, a 2D wave equation.
export class Table2D {
  constructor(sr, G, size) {
    this.sr = sr; this.G = G; this.tick = 0; this.pl = 0; this.pr = 0;
    this.cur = new Float32Array(G * G); this.prev = new Float32Array(G * G); this.next = new Float32Array(G * G);
    this.flow = new Float32Array(G * G).fill(1); this.out = new Float32Array(G * G).fill(1);
    this.a = 1 - Math.exp(-2 / (sr * FLOW_TAU));
    this.setLength(size, true);
  }
  setLength(size, now) {
    size = Math.max(0.7, size * 0.5);   // a 2.4 m tube setting maps to a 1.2 m plate
    this.kTarget = Math.min(0.68, C_GAS * 2 / this.sr / (size / this.G));
    if (now) this.k = this.kTarget;
  }
  process(left, right, n, sens) {
    const G = this.G, a = this.a;
    this.k += (this.kTarget - this.k) * 0.02;
    const k2 = this.k * this.k, loss = 2 * LOSS_PER_SEC * 2 / this.sr, leak = 1 - 6 / this.sr;
    const sL = 3 * G + 3, sR = (G - 6) * G + 9;      // two speakers, placed off the plate's symmetry lines so every mode can be driven
    for (let s = 0; s < n; s += 2) {
      const { cur, prev, next } = this;
      for (let y = 0; y < G; y++) {
        const ym = y > 0 ? y - 1 : 0, yp = y < G - 1 ? y + 1 : y;
        for (let x = 0; x < G; x++) {
          const i = y * G + x, c = cur[i];
          const lap = cur[y * G + (x > 0 ? x - 1 : 0)] + cur[y * G + (x < G - 1 ? x + 1 : x)] + cur[ym * G + x] + cur[yp * G + x] - 4 * c;
          next[i] = (2 * c - prev[i] + k2 * lap - loss * (c - prev[i])) * leak;
        }
      }
      // the speakers push gas in and out (so no steady build-up), and the holes let the mean pressure leak away
      next[sL] += (left[s] - this.pl) * 0.6; next[sR] += (right[s] - this.pr) * 0.6; this.pl = left[s]; this.pr = right[s];
      this.prev = cur; this.cur = next; this.next = prev;
      const p = this.cur, flow = this.flow;
      for (let i = 0; i < G * G; i++) {
        const q = 1 + softLimit(p[i] * sens);
        flow[i] += a * ((q > 0 ? Math.sqrt(q) : 0) - flow[i]);
      }
    }
    if (!(Math.abs(this.cur[sL]) < 1e6)) { this.cur.fill(0); this.prev.fill(0); }
  }
  heights() { for (let j = 0; j < this.out.length; j++) this.out[j] = flowToHeight(this.flow[j]); return conserve(this.out); }
}

export const ORGAN_RATIOS = [1, 0.64, 0.4];   // bass, middle, treble pipes
export const TABLE_GRID = 28;

if (typeof AudioWorkletProcessor !== 'undefined') {
  class TubeProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.mode = 'single'; this.holes = 96; this.length = 2.4; this.sens = 1;
      this.count = 0; this.every = Math.round(sampleRate / 60);
      this.mono = new Float32Array(128); this.b1 = new Float32Array(128); this.b2 = new Float32Array(128);
      this.lp1 = 0; this.lp2 = 0; this.lp1b = 0; this.lp2b = 0; this.silent = new Float32Array(128);
      this.build();
      this.port.onmessage = e => {
        const m = e.data;
        if (m.mode !== undefined || m.holes !== undefined) { this.mode = m.mode || this.mode; this.holes = m.holes || this.holes; if (m.length) this.length = m.length; this.build(); }
        else if (m.length !== undefined) { this.length = m.length; this.sims.forEach((s, i) => s.setLength(this.mode === 'organ' ? m.length * ORGAN_RATIOS[i] : m.length)); }
        if (m.sens !== undefined) this.sens = m.sens;
      };
    }
    build() {
      const L = this.length, h = this.holes;
      if (this.mode === 'table') this.sims = [new Table2D(sampleRate, TABLE_GRID, L)];
      else if (this.mode === 'stereo') this.sims = [new Tube1D(sampleRate, h, L), new Tube1D(sampleRate, h, L)];
      else if (this.mode === 'organ') this.sims = ORGAN_RATIOS.map(r => new Tube1D(sampleRate, Math.max(24, Math.round(h * (0.35 + 0.65 * r))), L * r));
      else this.sims = [new Tube1D(sampleRate, h, L)];
    }
    process(inputs) {
      const inp = inputs[0], n = 128;
      const L = inp && inp[0] ? inp[0] : this.silent, R = inp && inp[1] ? inp[1] : L;
      const mono = this.mono;
      for (let i = 0; i < n; i++) mono[i] = 0.5 * (L[i] + R[i]);
      if (this.mode === 'table') this.sims[0].process(L, R, n, this.sens);
      else if (this.mode === 'stereo') { this.sims[0].process(L, n, this.sens); this.sims[1].process(R, n, this.sens); }
      else if (this.mode === 'organ') {
        // crossover: bass below about 220 Hz, treble above about 900 Hz
        const a1 = 1 - Math.exp(-2 * Math.PI * 220 / sampleRate), a2 = 1 - Math.exp(-2 * Math.PI * 900 / sampleRate);
        const lo = this.b1, hi = this.b2;
        for (let i = 0; i < n; i++) {     // two-pole filters, so the treble pipe ignores the bass
          const x = mono[i];
          this.lp1 += a1 * (x - this.lp1); this.lp1b += a1 * (this.lp1 - this.lp1b);
          this.lp2 += a2 * (x - this.lp2); this.lp2b += a2 * (this.lp2 - this.lp2b);
          lo[i] = this.lp1b * 1.4; hi[i] = (x - 2 * this.lp2 + this.lp2b) * 2.5; mono[i] = (this.lp2b - this.lp1b) * 1.6;
        }
        this.sims[0].process(lo, n, this.sens); this.sims[1].process(mono, n, this.sens); this.sims[2].process(hi, n, this.sens);
      } else this.sims[0].process(mono, n, this.sens);
      this.count += n;
      if (this.count >= this.every) {
        this.count -= this.every;
        this.port.postMessage({ mode: this.mode, h: this.sims.map(s => s.heights().slice()) });
      }
      return true;
    }
  }
  registerProcessor('tube', TubeProcessor);
}
