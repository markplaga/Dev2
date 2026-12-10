/* Hand tracking with Google's MediaPipe Hand Landmarker: 21 points on each of 2 hands, on-device.
   Runs in a Web Worker when the browser allows it, and on the main thread otherwise. */
import { summarize, WASM_URL, MODEL_URL } from './summary.js';

export class HandTracker {
  constructor(onHands, { facing = 'user' } = {}) { this.onHands = onHands; this.facing = facing; this.running = false; this.fps = 0; }
  async start() {
    if (this.running) return true;
    this.running = true;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: this.facing }, audio: false });
    } catch (err) { this.running = false; throw err; }
    if (!this.running) { this._release(); return false; }
    const v = this.video = document.createElement('video'); v.playsInline = true; v.muted = true; v.srcObject = this.stream;
    await v.play().catch(() => {});
    await this._init();
    this._loop();
    return true;
  }
  async _init() {
    // worker first
    try {
      await new Promise((res, rej) => {
        const w = new Worker(new URL('./hands-worker.js', import.meta.url), { type: 'classic' });
        const to = setTimeout(() => rej(new Error('worker timeout')), 20000);
        w.onerror = e => { clearTimeout(to); rej(e); };
        w.onmessage = e => {
          if (e.data.ready) { clearTimeout(to); this.worker = w; w.onmessage = ev => { this.busy = false; if (ev.data.hands) this._emit(ev.data.hands); }; res(); }
          else if (e.data.error) { clearTimeout(to); rej(new Error(e.data.error)); }
        };
        w.postMessage({ init: true, wasm: WASM_URL, model: MODEL_URL });
        this._w = w;
      });
      if (typeof createImageBitmap !== 'function') throw new Error('no ImageBitmap');
    } catch (err) {
      if (this._w) this._w.terminate(); this.worker = null;
      const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
      const files = await FilesetResolver.forVisionTasks(WASM_URL);
      this.local = await HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' }, runningMode: 'VIDEO', numHands: 2 });
    }
  }
  _emit(hands) { const now = performance.now(); if (this.last) this.fps += (1000 / (now - this.last) - this.fps) * 0.1; this.last = now; this.onHands(hands, now); }
  _loop() {
    const v = this.video; let lastT = -1;
    const step = async () => {
      if (!this.running) return;
      if (v.readyState >= 2 && v.currentTime !== lastT) {
        lastT = v.currentTime; const t = performance.now();
        if (this.worker) {
          if (!this.busy) { this.busy = true; try { const frame = await createImageBitmap(v); this.worker.postMessage({ frame, t }, [frame]); } catch (e) { this.busy = false; } }
        } else if (this.local) {
          try { this._emit(this.local.detectForVideo(v, t).landmarks.map(summarize)); } catch (e) {}
        }
      }
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(step); else setTimeout(step, 33);
    };
    step();
  }
  _release() { if (this.stream) this.stream.getTracks().forEach(t => t.stop()); this.stream = null; }
  stop() {
    this.running = false; this._release();
    if (this.worker) { this.worker.terminate(); this.worker = null; }
    if (this.local) { try { this.local.close(); } catch (e) {} this.local = null; }
    if (this.video) { this.video.srcObject = null; this.video = null; }
  }
}
