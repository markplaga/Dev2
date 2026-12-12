/* Hand tracking with Google's MediaPipe Hand Landmarker: 21 points on each of 2 hands, on-device.
   Runs in a Web Worker when the browser allows it, and on the main thread otherwise.
   status: 'starting' → 'camera' (waiting for permission) → 'model' (loading) → 'tracking',
   or 'camera-blocked' / 'model-failed' with the reason in error. */
import { summarize, WASM_URL, MODEL_URL } from './summary.js';

/* The front (selfie) camera, for certain. A plain facingMode is only a preference, and many phones
   hand over the back camera anyway, especially when a size is asked for too. So: ask for it as a
   requirement, check what arrived, and if it is still not the front camera, pick it by name. */
const SIZE = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
const isFront = track => {
  const st = track.getSettings ? track.getSettings() : {};
  if (st.facingMode) return st.facingMode === 'user';
  return /front|user|face|selfie|facetime/i.test(track.label || '') ? true : /back|rear|environment/i.test(track.label || '') ? false : null;
};
const stop = s => s && s.getTracks().forEach(t => t.stop());
async function openCamera(facing) {
  const gum = video => navigator.mediaDevices.getUserMedia({ video, audio: false });
  if (facing !== 'user') return gum(Object.assign({ facingMode: facing }, SIZE));
  let s = null;
  try { s = await gum(Object.assign({ facingMode: { exact: 'user' } }, SIZE)); }
  catch (err) { if (err && err.name === 'NotAllowedError') throw err; }
  if (!s) s = await gum(Object.assign({ facingMode: 'user' }, SIZE));      // computers' webcams often report no facing
  const track = s.getVideoTracks()[0];
  if (isFront(track) !== false) return s;
  // A back camera arrived: find the front one among the cameras (labels are readable now permission is granted).
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.deviceId !== (track.getSettings().deviceId || ''));
  const front = cams.find(d => /front|user|face|selfie|facetime/i.test(d.label)) || cams.find(d => !/back|rear|environment/i.test(d.label));
  if (!front) return s;
  stop(s);
  return gum(Object.assign({ deviceId: { exact: front.deviceId } }, SIZE));
}
const describe = stream => {
  const t = stream.getVideoTracks()[0], f = t ? isFront(t) : null;
  return f === true ? 'front camera' : f === false ? 'back camera' : 'camera';
};

export class HandTracker {
  constructor(onHands, { facing = 'user', onStatus = () => {} } = {}) {
    this.onHands = onHands; this.facing = facing; this.onStatus = onStatus;
    this.running = false; this.fps = 0; this.status = 'off'; this.error = ''; this.where = '';
  }
  _set(status, error = '') { this.status = status; this.error = error; this.onStatus(status, error); }
  async start() {
    if (this.running) return true;
    this.running = true; this._set('camera');
    try {
      this.stream = await openCamera(this.facing);
      this.cameraLabel = describe(this.stream);
    } catch (err) {
      this.running = false;
      this._set('camera-blocked', err && err.name === 'NotAllowedError' ? 'The camera was not allowed. Allow it in the browser on this computer.' : err && err.name === 'NotFoundError' ? 'No camera was found on this computer.' : String(err && err.message || err));
      throw err;
    }
    if (!this.running) { this._release(); return false; }
    // The video sits in the page, invisible: some browsers stop delivering frames from a video that
    // isn't in the document, and the hand preview draws from it.
    const v = this.video = document.createElement('video'); v.playsInline = true; v.muted = true; v.srcObject = this.stream;
    v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
    document.body.append(v);
    await v.play().catch(() => {});
    this._set('model');
    try { await this._init(); }
    catch (err) {
      // The camera stays on (until the theremin is turned off) so the preview still shows its picture:
      // that tells "the camera works but the model didn't load" apart from "no camera".
      this.running = false;
      // a failed download arrives as a bare Event, which prints as "[object Event]"
      const why = err instanceof Event || /importScripts|fetch|network|load/i.test(String(err && err.message)) ? 'a file could not be downloaded (cdn.jsdelivr.net or storage.googleapis.com). Check the internet connection or an ad blocker.' : String(err && err.message || err);
      this._set('model-failed', 'The hand model did not load: ' + why); throw err;
    }
    if (!this.running) return false;
    this._set('tracking');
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
      this.where = 'worker';
    } catch (err) {
      console.warn('Hand tracker: worker unavailable, using the main thread', err);
      if (this._w) this._w.terminate(); this.worker = null;
      const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
      const files = await FilesetResolver.forVisionTasks(WASM_URL);
      this.local = await HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' }, runningMode: 'VIDEO', numHands: 2 });
      this.where = 'main thread';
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
  _release() { if (this.stream) this.stream.getTracks().forEach(t => t.stop()); this.stream = null; if (this.video) { this.video.srcObject = null; this.video.remove(); this.video = null; } }
  stop() {
    this.running = false; this._release();
    if (this.worker) { this.worker.terminate(); this.worker = null; }
    if (this.local) { try { this.local.close(); } catch (e) {} this.local = null; }
    this._set('off');
  }
}
