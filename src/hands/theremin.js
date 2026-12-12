/* Playing: the right hand sets the pitch, the left hand sets the volume. There is no on-screen
   hand, cursor or guide; the flames are the only feedback. Also reads the couch gestures. */
const SCALES = { chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], major: [0, 2, 4, 5, 7, 9, 11], pentatonic: [0, 3, 5, 7, 10], minor: [0, 2, 3, 5, 7, 8, 10] };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const RAISED = 0.66;        // a hand counts as raised above this height in the picture (0 = top)

export class Theremin {
  constructor({ set, fadeOut, gesture, songKey }) {
    this.out = { set, fadeOut, gesture, songKey };
    this.opt = { rangeLow: 48, rangeOctaves: 3, snap: 'tube', lefty: false, tubeF1: 53.75 };
    this.active = false; this.hold = 0; this.fists = 0; this.gone = 0; this.lastT = 0;
    this.py = null; this.vy = null; this.sizeRef = 0; this.vol = 0.7; this.trail = []; this.cool = 0; this.freq = 0;
    this.muted = true; this.hands = []; this.right = null; this.left = null;   // what the hand preview draws
  }
  // Turned on from the remote or the keyboard: play at once, no start gesture needed.
  arm() { this.active = true; this.hold = 0; this.fists = 0; this.gone = 0; this.py = this.vy = null; this.sizeRef = 0; }
  // hands: [{x, y, size, fist, open}] in camera picture coordinates (not mirrored)
  input(hands, now = performance.now()) {
    const dt = this.lastT ? Math.min(0.2, (now - this.lastT) / 1000) : 0.033; this.lastT = now;
    this.hands = hands; this.right = this.left = null;
    const raised = hands.filter(h => h.y < RAISED);
    if (!this.active) {
      // raise both hands and hold for 1 second: start the theremin
      this.hold = raised.length >= 2 && !raised.every(h => h.fist) ? this.hold + dt : 0;
      if (this.hold >= 1) { this.active = true; this.hold = 0; this.fists = 0; this.py = this.vy = null; this.out.gesture('start'); }
      this._swipe(hands, now, dt);
      return;
    }
    // make two fists and hold for 1 second: stop
    this.fists = hands.length >= 2 && hands.every(h => h.fist) ? this.fists + dt : 0;
    if (this.fists >= 1) { this._stop('stop'); return; }
    // Hands out of frame (or lost by the tracker for a moment): fade out over 300 ms, but stay on, so
    // the sound comes straight back with the hands. (It used to switch off completely here, and every
    // short tracking dropout meant raising both hands for a second again.)
    this.gone = hands.length ? 0 : this.gone + dt;
    if (this.gone > 0.3) { if (!this.muted) { this.muted = true; this.out.fadeOut(); } return; }
    if (!hands.length) return;
    // in the camera's picture the player's right hand is on the left
    const sorted = hands.slice().sort((a, b) => a.x - b.x);
    let right = null, left = null;
    if (sorted.length >= 2) { right = sorted[0]; left = sorted[sorted.length - 1]; }
    else if (sorted.length === 1) { if (sorted[0].x < 0.5) right = sorted[0]; else left = sorted[0]; }
    if (this.opt.lefty) [right, left] = [left, right];
    this.right = right; this.left = left;
    const a = 1 - Math.exp(-dt / 0.025);     // light smoothing: removes camera jitter, keeps the hand's natural tremor
    if (right) {
      this.py = this.py === null ? right.y : this.py + (right.y - this.py) * a;
      this.sizeRef = this.sizeRef ? this.sizeRef + (right.size - this.sizeRef) * Math.min(1, dt / 1.5) : right.size;
      const fine = clamp((right.size - this.sizeRef) / this.sizeRef * 5, -1.5, 1.5);       // toward the camera: fine tuning
      let midi = this.opt.rangeLow + clamp((0.9 - this.py) / 0.78, 0, 1) * 12 * this.opt.rangeOctaves + fine;
      midi = this._snap(midi);
      this.freq = 440 * Math.pow(2, (midi - 69) / 12);
    }
    if (left) {
      this.vy = this.vy === null ? left.y : this.vy + (left.y - this.vy) * a;
      this.vol = left.fist ? 0 : clamp((0.88 - this.vy) / 0.6, 0, 1);       // a closed fist mutes at once
    }
    if (this.freq) { this.muted = false; this.out.set(this.freq, this.vol); }
  }
  _snap(midi) {
    const s = this.opt.snap; if (s === 'off') return midi;
    if (s === 'tube') {
      // The tube only makes big standing waves when the note sits on one of its resonances, the
      // multiples of its lowest one (C / 2L). Between them the flames barely move. So lock onto the
      // nearest resonance and hold it there almost exactly: it is a narrow target.
      const f1 = this.opt.tubeF1, f = 440 * Math.pow(2, (midi - 69) / 12);
      const best = 69 + 12 * Math.log2(Math.max(1, Math.round(f / f1)) * f1 / 440);
      return best + (midi - best) * 0.02;
    }
    let scale = SCALES[s] || SCALES.chromatic, root = 0;
    if (s === 'songkey') { const k = this.out.songKey(); root = k.tonic; scale = k.minor ? SCALES.minor : SCALES.major; }
    let best = midi, bd = 99;
    for (let n = Math.floor(midi) - 6; n <= midi + 6; n++) if (scale.includes(((n - root) % 12 + 12) % 12) && Math.abs(n - midi) < bd) { bd = Math.abs(n - midi); best = n; }
    return best + (midi - best) * 0.12;     // locks to the note but still breathes a little
  }
  _stop(kind) { this.muted = true; this.active = false; this.fists = 0; this.gone = 0; this.hold = 0; this.freq = 0; this.out.fadeOut(); this.out.gesture(kind); }
  // open-palm swipe left or right: previous or next scene
  _swipe(hands, now, dt) {
    this.cool -= dt;
    const h = hands.length === 1 && hands[0].open ? hands[0] : null;
    if (!h) { this.trail.length = 0; return; }
    this.trail.push({ t: now, x: h.x, y: h.y }); while (this.trail[0] && now - this.trail[0].t > 450) this.trail.shift();
    const f = this.trail[0], dx = h.x - f.x;
    if (this.cool <= 0 && Math.abs(dx) > 0.3 && Math.abs(h.y - f.y) < 0.15) { this.cool = 1.3; this.trail.length = 0; this.out.gesture(dx < 0 ? 'next' : 'prev'); }   // picture is not mirrored
  }
  reset() { if (this.active) this._stop('rest'); this.hold = 0; }
}
