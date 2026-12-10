// Reduces MediaPipe's 21 landmarks per hand to the few numbers the theremin needs.
// Only these numbers ever leave the tracker: no video is recorded, stored or sent anywhere.
const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export function summarize(lm) {
  const wrist = lm[0], size = d(wrist, lm[9]) || 1e-3;
  let curled = 0, open = 0;
  for (const [tip, pip] of [[8, 6], [12, 10], [16, 14], [20, 18]]) {
    const rt = d(lm[tip], wrist), rp = d(lm[pip], wrist);
    if (rt < rp * 1.05) curled++; else if (rt > rp * 1.25) open++;
  }
  const r = v => Math.round(v * 1000) / 1000;
    // pts: all 21 points (for the hand preview), about 300 bytes a hand
  return { x: r((wrist.x + lm[9].x) / 2), y: r((wrist.y + lm[9].y) / 2), size: r(size), fist: curled >= 3, open: open >= 3, pts: lm.map(p => [r(p.x), r(p.y)]) };
}
export const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';
export const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
