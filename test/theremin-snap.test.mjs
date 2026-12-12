// "Tube resonances" snap: every note the theremin can land on must make a big standing wave,
// unlike the same notes unsnapped.
import { Tube1D, C_GAS } from '../src/audio/tube-worklet.js';
import { Theremin } from '../src/hands/theremin.js';

const sr = 48000, L = 2.4;
function swing(freq) {
  const tube = new Tube1D(sr, 96, L), buf = new Float32Array(128); let t = 0, maxP = 0;
  for (let b = 0; b < 1.2 * sr / 128; b++) {
    for (let i = 0; i < 128; i++) buf[i] = Math.sin(2 * Math.PI * freq * (t++) / sr);
    tube.process(buf, 128, 1);
    if (b > 0.6 * sr / 128) for (let i = 0; i < tube.N; i++) maxP = Math.max(maxP, Math.abs(tube.p[i]));
  }
  return maxP;
}
const play = (snap, y) => {
  const th = new Theremin({ set() {}, fadeOut() {}, gesture() {}, songKey: () => ({ tonic: 0, minor: false }) });
  Object.assign(th.opt, { snap, tubeF1: C_GAS / (2 * L) }); th.arm();
  for (let k = 0; k < 30; k++) th.input([{ x: 0.3, y, size: 0.2 }, { x: 0.7, y: 0.3, size: 0.2 }], k * 33);
  return th.freq;
};
let failed = 0, sumOff = 0, sumTube = 0, n = 0;
for (let y = 0.2; y <= 0.86; y += 0.06) {
  const fOff = play('off', y), fTube = play('tube', y), sOff = swing(fOff), sTube = swing(fTube);
  sumOff += sOff; sumTube += sTube; n++;
  if (sTube < 0.6) failed++;
  console.log(`${sTube < 0.6 ? 'FAIL' : 'ok  '} hand at ${y.toFixed(2)}: off ${fOff.toFixed(1)} Hz swing ${sOff.toFixed(2)} P0 | tube ${fTube.toFixed(1)} Hz (mode ${(fTube / (C_GAS / (2 * L))).toFixed(2)}) swing ${sTube.toFixed(2)} P0`);
}
console.log(`average swing: off ${(sumOff / n).toFixed(2)} P0, tube resonances ${(sumTube / n).toFixed(2)} P0`);
if (failed) { console.log(`${failed} failed`); process.exit(1); }
