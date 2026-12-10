// MediaPipe Hand Landmarker in a Web Worker on the GPU, so tracking never stalls the animation.
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { summarize } from './summary.js';
let lm = null;
self.onmessage = async e => {
  const m = e.data;
  if (m.init) {
    try {
      const files = await FilesetResolver.forVisionTasks(m.wasm);
      lm = await HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: m.model, delegate: 'GPU' }, runningMode: 'VIDEO', numHands: 2 });
      self.postMessage({ ready: true });
    } catch (err) { self.postMessage({ error: String(err) }); }
  } else if (m.frame) {
    let hands = [];
    try { if (lm) hands = lm.detectForVideo(m.frame, m.t).landmarks.map(summarize); } catch (err) {}
    m.frame.close();
    self.postMessage({ hands });
  }
};
