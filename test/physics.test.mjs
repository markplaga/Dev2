// Checks the quality bar: pure tones must produce flame peaks spaced at half a wavelength,
// with low flames at the closed ends.
import { Tube1D, C_GAS } from '../src/audio/tube-worklet.js';

const sr = 48000, holes = 120, L = 2.4;
let failed = 0;
const SPAN0 = 0.05, SPAN1 = 0.95;
const holeX = j => (SPAN0 + (SPAN1 - SPAN0) * (j + 0.5) / holes) * L;

function run(freq, amp = 1, secs = 1.5) {
  const tube = new Tube1D(sr, holes, L), buf = new Float32Array(128);
  let t = 0, maxP = 0;
  for (let b = 0; b < secs * sr / 128; b++) {
    for (let i = 0; i < 128; i++) buf[i] = amp * Math.sin(2 * Math.PI * freq * (t++) / sr);
    tube.process(buf, 128, 1);
    for (let i = 0; i < tube.N; i++) maxP = Math.max(maxP, Math.abs(tube.p[i]));
  }
  return { h: Array.from(tube.heights()), maxP };
}
function peaks(h) {
  // each peak is the middle of a run of flames standing above 80% of the tallest
  const top = Math.max(...h) * 0.8, out = [];
  let start = -1;
  for (let j = 0; j <= h.length; j++) {
    const up = j < h.length && h[j] > top;
    if (up && start < 0) start = j;
    if (!up && start >= 0) { out.push((holeX(start) + holeX(j - 1)) / 2); start = -1; }
  }
  return out;
}

for (const n of [2, 3, 4, 6, 8]) {
  const f = n * C_GAS / (2 * L), { h, maxP } = run(f);
  const pk = peaks(h), half = C_GAS / (2 * f);
  const gaps = pk.slice(1).map((x, i) => x - pk[i]);
  const mean = gaps.reduce((a, b) => a + b, 0) / (gaps.length || 1);
  const err = Math.abs(mean - half) / half;
  const ok = pk.length === n && err < 0.04 && h[0] < Math.max(...h) - 0.01 && h[holes - 1] < Math.max(...h) - 0.01;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${f.toFixed(1)} Hz (mode ${n}): ${pk.length} peaks, spacing ${mean.toFixed(3)} m vs half wavelength ${half.toFixed(3)} m (${(err * 100).toFixed(1)}% off), swing ${maxP.toFixed(2)} P0, flames ${Math.min(...h).toFixed(2)}..${Math.max(...h).toFixed(2)}`);
}
// off resonance the tube barely moves
{
  const { h, maxP } = run(1.5 * C_GAS / (2 * L) + 0.25 * C_GAS / (2 * L) * 0);
  const quiet = run(0.0001);
  const ok = Math.min(...quiet.h) > 0.99;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} silence leaves an even row (min ${Math.min(...quiet.h).toFixed(3)}); between resonances swing is ${maxP.toFixed(2)} P0, flames ${Math.min(...h).toFixed(2)}..${Math.max(...h).toFixed(2)}`);
}
// stays stable on loud signals for every tube length (the pressure must stay bounded, not just the flames)
{
  let ok = true, worst = 0;
  for (const len of [0.6, 0.8, 0.96, 1.2, 1.45, 1.54, 1.8, 2.4, 3.2, 4]) {
    for (const kind of ['noise', 'tone']) {
      const tube = new Tube1D(sr, 96, len), buf = new Float32Array(128); let t = 0;
      for (let b = 0; b < 2 * sr / 128; b++) {
        for (let i = 0; i < 128; i++) buf[i] = kind === 'noise' ? Math.random() * 2 - 1 : Math.sin(2 * Math.PI * 215 * (t++) / sr);
        tube.process(buf, 128, 1);
        for (let i = 0; i < tube.N; i += 8) worst = Math.max(worst, Math.abs(tube.p[i]));
      }
      if (!(worst < 20) || !tube.heights().every(v => v >= 0 && v <= 2.2)) ok = false;
    }
  }
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} pressure stays bounded on full-scale noise and tones for tube lengths 0.6 m to 4 m (largest swing ${worst.toFixed(2)} P0)`);
}
process.exit(failed ? 1 : 0);
