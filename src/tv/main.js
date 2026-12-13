/* The TV page. Nothing on screen but the scene: every control lives on the phone remote,
   the keyboard or hand gestures. */
import { Stage } from '../render/stage.js';
import { AudioEngine } from '../audio/engine.js';
import { C_GAS } from '../audio/tube-worklet.js';
import { Link } from '../shared/link.js';
import { HandTracker } from '../hands/tracker.js';
import { Theremin } from '../hands/theremin.js';
import { HandPreview } from '../hands/preview.js';
import { initUpdates } from '../pwa/update.js';
import { SCENES, LAYOUTS, COLORS, TIERS, loadState, saveState, cycle, clamp } from '../shared/state.js';

const state = loadState();
const stage = new Stage(document.getElementById('tv'));
const engine = new AudioEngine();
const codeEl = document.getElementById('code'), soundEl = document.getElementById('sound');
let link = null, remotes = 0, phoneCam = false;
let lastActive = performance.now(), idle = 1, loudGas = 1, length = state.tubeLength, sens = 1, galleryAt = performance.now();

/* ---------- state ---------- */
const sceneInfo = id => SCENES.find(s => s.id === id) || SCENES[0];
function reverbRoom() { return state.room === 'auto' ? sceneInfo(state.scene).room : state.room; }
function applyLook() { stage.setLook(state); if (engine.theremin) engine.theremin.setRoom(reverbRoom()); }
function applyAudio() {
  engine.shuffle = state.shuffle; engine.setVolume(state.volume);
  if (engine.toneMode !== state.toneMode || engine.toneFreq !== state.toneFreq) engine.setTone(state.toneMode, state.toneFreq);
  engine.setSource(state.source);
  if (state.playing !== engine.playing) state.playing ? engine.play() : engine.pause();
  if (engine.theremin) { engine.theremin.setVoice(state.voice); engine.theremin.setRoom(reverbRoom()); }
}
function set(k, v, quiet) {
  if (!(k in state)) return;
  state[k] = v; wake();
  if (k === 'scene' || k === 'layout' || k === 'color') applyLook();
  else if (k === 'tier') stage.setTier(v);
  else if (k === 'theremin' || k === 'camera') { applyTheremin(); if (k === 'theremin' && v) { theremin.arm(); unlock(); } }
  else if (k === 'handPreview') preview.show(v);
  else if (['rangeLow', 'rangeOctaves', 'snap', 'lefty'].includes(k)) Object.assign(theremin.opt, { rangeLow: state.rangeLow, rangeOctaves: state.rangeOctaves, snap: state.snap, lefty: state.lefty });
  else if (k === 'galleryMinutes') galleryAt = performance.now();
  else applyAudio();
  saveState(state); if (!quiet) sync();
}
function recommended(sceneId) { const s = sceneInfo(sceneId); state.layout = s.layout; state.color = s.color; set('scene', s.id); }

/* ---------- audio ---------- */
engine.onHeights = msg => stage.feed(msg);
engine.onChange = () => { if (state.playing !== engine.playing) { state.playing = engine.playing; saveState(state); } sync(); };
stage.onSim = cfg => engine.configureTube(Object.assign({ length }, cfg));
stage.onTier = () => sync();
async function unlock() { const ok = await engine.unlock(); if (ok && !unlock.done) { unlock.done = true; applyAudio(); engine.configureTube(Object.assign({ length }, stage.simConfig(state))); } showSound(); sync(); return ok; }
// The browser holds sound back until a key press or click on this computer. Messages from the phone
// arrive over the network and do not count, so the TV says so plainly instead of staying silent.
function showSound() { soundEl.classList.toggle('on', !engine.running); if (engine.running) soundEl.classList.remove('ask'); }
function askForKey() { if (engine.running) return; showSound(); soundEl.classList.remove('ask'); void soundEl.offsetWidth; soundEl.classList.add('ask'); }
// A press or click that turns sound on does only that (plus starting playback), so pressing Space to
// unlock cannot also toggle a tone the phone just started back off.
function gestureUnlock() {
  if (engine.running) { unlock(); return false; }
  unlock().then(ok => { if (ok && !state.playing) set('playing', true); });
  return true;
}

/* ---------- theremin ---------- */
const theremin = new Theremin({
  set: (f, v) => { if (engine.theremin) engine.theremin.set(f, v); mirrorNote(f, v); },
  fadeOut: () => { if (engine.theremin) engine.theremin.fadeOut(); mirrorNote(0, 0, true); },
  songKey: () => engine.analysis ? engine.analysis.key : { tonic: 0, minor: false },
  gesture: g => { wake(); if (g === 'next' || g === 'prev') set('scene', cycle(SCENES, state.scene, g === 'next' ? 1 : -1)); }
});
Object.assign(theremin.opt, { rangeLow: state.rangeLow, rangeOctaves: state.rangeOctaves, snap: state.snap, lefty: state.lefty });
let tracker = null, phoneAt = 0;
const preview = new HandPreview(); preview.show(state.handPreview);
function applyTheremin() {
  const wantCam = state.theremin && state.camera === 'webcam';
  if (wantCam && !tracker) {
    // A failed tracker is kept (not dropped) so the preview and the remote can say what went wrong;
    // turning the theremin off and on again tries once more.
    const tr = tracker = new HandTracker((hands, t) => { if (performance.now() - mirrorAt > 1000) theremin.input(hands, t); }, { onStatus: (st, err) => { if (err) console.warn('Hand tracker:', err); sync(); } });
    unlock(); tr.start().catch(() => {});
  } else if (!wantCam && tracker) { tracker.stop(); tracker = null; }
  if (!state.theremin) theremin.reset();
}
// what the remote's Theremin tab shows
function handStatus() {
  const th = theremin, n = th.hands.length;
  return {
    status: state.camera === 'phone' ? (performance.now() - phoneAt < 1000 ? 'tracking' : 'phone-waiting') : tracker ? tracker.status : 'off',
    error: tracker ? tracker.error : '', cam: tracker ? tracker.cameraLabel || '' : '', fps: tracker ? Math.round(tracker.fps) : 0,
    hands: n, active: th.active, playing: th.active && !th.muted && !!th.freq, freq: Math.round(th.freq), vol: Math.round(th.vol * 100), audio: engine.running
  };
}

/* ---------- "Both": this screen's theremin also plays on another screen ---------- */
// The menu's "Both" asks this page to send the notes its theremin plays (pitch and volume, never
// video) to the other screen, whose flames and speaker then follow. 30 a second, inside the relay's limit.
let mirror = null, mirrorCode = '', mirrorAt = 0, lastNoteAt = 0;
function mirrorTo(c) {
  if (mirror && mirrorCode === c) return;
  mirrorStop(); mirrorCode = c;
  mirror = Link(c, 'remote', () => {}, st => { if (st === 'nohost') { mirrorStop(); sync(); } });
  sync();
}
function mirrorStop() { if (mirror) { mirror.send({ t: 'thereminOut', fade: true }); mirror.close(); } mirror = null; mirrorCode = ''; sync(); }
function mirrorNote(f, v, fade) {
  if (!mirror) return;
  const t = performance.now();
  if (!fade && t - lastNoteAt < 33) return;
  lastNoteAt = t; mirror.send(fade ? { t: 'thereminOut', fade: true } : { t: 'thereminOut', f: Math.round(f * 100) / 100, v: Math.round(v * 1000) / 1000, tube: theremin.opt.snap === 'tube' });
}

/* ---------- phone remote ---------- */
function newCode() { const c = String(100000 + Math.floor(Math.random() * 900000)); try { localStorage.setItem('rubens-code', c); } catch (e) {} return c; }
let code = ''; try { code = localStorage.getItem('rubens-code') || ''; } catch (e) {}
if (!/^\d{6}$/.test(code)) code = newCode();
let local = 0;      // remotes in the same browser (BroadcastChannel), handy for testing
function showCode() { codeEl.textContent = code.slice(0, 3) + ' ' + code.slice(3); codeEl.classList.toggle('on', remotes + local === 0); if (typeof verEl !== 'undefined') showVersion(); }
let syncTimer = 0;
function sync() { clearTimeout(syncTimer); syncTimer = setTimeout(() => { if (link) link.send({ t: 'state', s: state, now: engine.nowPlaying(), tier: stage.tierId, fps: tracker ? Math.round(tracker.fps) : 0, hand: handStatus(), app: appInfo(), mirror: mirrorCode }); }, 60); }

/* ---------- installed app: version and updates (src/pwa/) ---------- */
// Nobody sits at the TV, so the remote shows this page's version and can start its update.
const app = initUpdates({ name: 'Rubens Tube', flush: () => { saveState(state); return true; }, onChange: () => { showVersion(); sync(); } });
function appInfo() { return { version: app.version, ready: app.ready, status: app.status, supported: app.supported }; }
const verEl = document.getElementById('ver');
function showVersion() { verEl.textContent = 'v' + app.version + (app.ready ? ' · update ready: press U' : ''); verEl.classList.toggle('on', codeEl.classList.contains('on') || !!app.ready); }
function startLink() {
  if (link) link.close();
  link = Link(code, 'host', onRemote, status => { if (/^error:/.test(status)) { code = newCode(); startLink(); } showCode(); });
  showCode();
}
async function onRemote(msg) {
  if (msg.t === 'peers') { remotes = msg.remotes || 0; showCode(); sync(); return; }
  if (msg.t === 'hello') { if (msg.local) { local = 1; showCode(); } sync(); return; }
  if (msg.t === 'bye') { local = 0; showCode(); return; }
  if (msg.t === 'hands') { phoneAt = performance.now(); if (state.theremin && state.camera === 'phone') theremin.input(msg.hands); return; }
  if (msg.t === 'progress' || msg.t === 'relayError') return;
  // notes from another screen's theremin ("Both" in its menu)
  if (msg.t === 'thereminOut') {
    mirrorAt = performance.now(); wake(); if (!engine.theremin) return;
    if (msg.fade) { engine.theremin.fadeOut(); return; }
    // A note locked to the other screen's tube is locked again to this tube's own resonances, so this
    // screen's flames dance too even if its tube is set up differently (or Expressive mode retuned it).
    const f1 = theremin.opt.tubeF1, f = msg.tube && f1 > 0 ? Math.max(1, Math.round(msg.f / f1)) * f1 : msg.f;
    engine.theremin.set(f, msg.v); return;
  }
  wake(); unlock();
  // While sound is locked, a Play or Pause from the phone means "play": flipping it off again would
  // leave the tube silent once someone does press a key on the TV.
  const locked = !engine.running;
  if (locked && (msg.t === 'set' && msg.k === 'playing' || msg.t === 'cmd' && msg.op === 'toggle')) { askForKey(); set('playing', true); return; }
  if (locked && msg.t === 'set' && msg.k === 'source') askForKey();
  if (msg.t === 'set') set(msg.k, msg.v);
  else if (msg.t === 'cmd') {
    if (msg.op === 'toggle') set('playing', !state.playing);
    else if (msg.op === 'next') engine.next(1); else if (msg.op === 'prev') engine.next(-1);
    else if (msg.op === 'remove') engine.removeTrack(msg.id);
    else if (msg.op === 'playTrack') { const i = engine.tracks.findIndex(t => t.id === msg.id); if (i >= 0) { state.source = 'files'; engine.setSource('files'); engine.index = i; engine._stopFiles(false); engine.pauseAt = 0; set('playing', true); if (engine.running) engine._startTrack(i, 0); } }
    else if (msg.op === 'recommended') recommended(state.scene);
    else if (msg.op === 'mirrorTo' && /^\d{6}$/.test(msg.code || '') && msg.code !== code) mirrorTo(msg.code);
    else if (msg.op === 'mirrorStop') mirrorStop();
    else if (msg.op === 'updateApp') app.apply();
    else if (msg.op === 'checkApp') app.check(true);
  } else if (msg.t === 'file' && msg.data) {
    // a music file sent from the phone, reassembled from 1 MiB chunks by the link
    const bin = atob(msg.data), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: msg.type || 'audio/mpeg' }); blob.name = msg.name;
    const had = engine.tracks.length;
    await engine.addFiles([Object.assign(blob, { name: msg.name })]);
    if (!had) { set('source', 'files'); set('playing', true); }
    link.send({ t: 'fileDone', name: msg.name });
  }
}

/* ---------- keyboard, pointer, files dropped onto the computer ---------- */
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  wake();
  const k = e.key.toLowerCase();
  if (k === 'f') unlock(); else if (gestureUnlock()) { if (k === ' ') e.preventDefault(); return; }
  if (k === ' ') { e.preventDefault(); set('playing', !state.playing); }
  else if (k === 'arrowright') set('scene', cycle(SCENES, state.scene, 1));
  else if (k === 'arrowleft') set('scene', cycle(SCENES, state.scene, -1));
  else if (k === 'arrowup') { e.preventDefault(); set('gas', clamp(Math.round((state.gas + 0.1) * 10) / 10, 0.3, 1.8)); }
  else if (k === 'arrowdown') { e.preventDefault(); set('gas', clamp(Math.round((state.gas - 0.1) * 10) / 10, 0.3, 1.8)); }
  else if (k === 'l') set('layout', cycle(LAYOUTS, state.layout));
  else if (k === 'c') set('color', cycle(COLORS, state.color));
  else if (k === 't') set('theremin', !state.theremin);
  else if (k === 'h') set('handPreview', !state.handPreview);
  else if (k === 'f') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
  else if (k === 'q') set('tier', cycle(TIERS, state.tier));
  else if (k === 'm' || k === 'r') panel ? closeRemote() : openRemote();
  else if (k === 'escape' && panel) closeRemote();
  else if (k === 'u') app.ready ? app.apply() : app.check(true);
});
let stillTimer = 0;
const moved = () => { document.body.classList.remove('still'); clearTimeout(stillTimer); stillTimer = setTimeout(() => document.body.classList.add('still'), 1000); };   // the cursor hides after 1 second of stillness
addEventListener('pointermove', moved); addEventListener('pointerdown', () => { moved(); wake(); gestureUnlock(); }); moved();
// Browsers differ in which events count as the user's go-ahead for sound, so every likely one is tried.
// iPhone Safari only counts the end of a tap (touchend or click), so each of these gets the same treatment.
for (const ev of ['pointerup', 'mousedown', 'click', 'touchend']) addEventListener(ev, () => { if (!engine.running) gestureUnlock(); });
// When the page is shown on a TV by casting or mirroring a phone, the page runs on the phone. If the
// phone's screen sleeps, the browser stops the sound and the cast often ends, so keep the screen awake.
let wakeLock = null;
async function keepAwake() {
  if (document.visibilityState !== 'visible' || wakeLock || !navigator.wakeLock) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); if (!engine.running) unlock(); } });
addEventListener('pageshow', () => { if (!engine.running) unlock(); });
/* ---------- the remote, inside this app ---------- */
// The screen showing the flames is seldom touched; when it is, a Remote button appears for a few
// seconds. It opens the remote as a panel over the flames (not a new page, so the flames and the
// music keep going); it connects to this page directly, without the relay.
const remoteBtn = document.getElementById('remoteBtn');
let remoteBtnTimer = 0, panel = null;
function offerRemote() { if (panel) return; remoteBtn.classList.add('on'); clearTimeout(remoteBtnTimer); remoteBtnTimer = setTimeout(() => remoteBtn.classList.remove('on'), 5000); }
function openRemote() {
  remoteBtn.classList.remove('on');
  if (panel) return;
  panel = document.createElement('iframe'); panel.id = 'remotePanel'; panel.title = 'Menu';
  panel.src = 'remote.html?embedded=1&code=' + code;
  document.body.append(panel); document.body.classList.add('panel');
  requestAnimationFrame(() => requestAnimationFrame(() => panel && panel.classList.add('on')));
}
function closeRemote() {
  if (!panel) return;
  const p = panel; panel = null; p.classList.remove('on'); document.body.classList.remove('panel');
  setTimeout(() => p.remove(), 320);     // removing it says goodbye to this page, so the pairing code returns
  local = 0; showCode();
}
remoteBtn.addEventListener('click', e => { e.stopPropagation(); openRemote(); });
addEventListener('message', e => { if (e.origin === location.origin && e.data && e.data.t === 'closeRemote') closeRemote(); });
addEventListener('pointerdown', e => { if (e.target !== remoteBtn && !panel) offerRemote(); });
addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !panel) offerRemote(); });

addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => {
  e.preventDefault(); wake(); await unlock();
  const files = [...(e.dataTransfer.files || [])]; if (!files.length) return;
  const had = engine.tracks.length; await engine.addFiles(files);
  if (engine.tracks.length > had) { engine.index = had; set('source', 'files'); engine._stopFiles(false); engine.pauseAt = 0; set('playing', true); if (engine.running) engine._startTrack(had, 0); }
});
addEventListener('pagehide', () => { mirrorStop(); if (link) link.close(); });

/* ---------- the loop ---------- */
function wake() { lastActive = performance.now(); }
let last = performance.now(), lenTimer = 0, handSyncAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const an = engine.running ? engine.analysis : null;
  let beat = 0, bass = 0, pitch = 0, silent = true;
  if (an) {
    an.update(dt); silent = an.silentFor > 1.2; beat = an.beat; bass = Math.min(1, an.bass * 6); pitch = an.pitch;
    if (!silent) wake();
    // loudness drives the gas supply: a quiet passage lowers every flame, a crescendo raises them
    loudGas += ((silent ? 1 : 0.8 + 0.2 * an.loud) - loudGas) * Math.min(1, dt / 0.35);
    // the speaker is turned up or down so any source drives the tube at a sensible level
    const want = clamp(0.65 / Math.max(an.slow, 0.01), 0.5, 10); sens += (want - sens) * Math.min(1, dt / 1.5);
    if ((lenTimer += dt) > 0.1) {
      lenTimer = 0; engine.setSensitivity(sens);
      // Expressive: the virtual tube slowly retunes so a resonance sits on the song's dominant pitch
      let target = state.tubeLength;
      if (state.physics === 'expressive' && !silent) {
        const f = pitch > 40 ? pitch : 65.4 * Math.pow(2, an.key.tonic / 12);
        const n = Math.max(1, Math.round(f * 2 * state.tubeLength / C_GAS));
        target = clamp(n * C_GAS / (2 * f), state.tubeLength * 0.72, state.tubeLength * 1.35);
      }
      const nl = length + (target - length) * 0.025;       // several seconds, never a visible jump
      if (Math.abs(nl - length) > 1e-4) { length = nl; engine.setLength(length); }
    }
  }
  // idle: after 30 minutes of silence the flames dim to a low pilot glow, and wake on any sound or command
  const asleep = state.idleDim && now - lastActive > 30 * 60 * 1000;
  idle += ((asleep ? 0.14 : 1) - idle) * Math.min(1, dt / (asleep ? 12 : 1.2));
  // gallery mode rotates through the scenes
  if (state.galleryMinutes > 0 && now - galleryAt > state.galleryMinutes * 60000) { galleryAt = now; recommended(cycle(SCENES, state.scene, 1)); }
  theremin.opt.tubeF1 = C_GAS / (2 * length);      // follows the tube length, also as Expressive mode retunes it
  Object.assign(stage.x, { gas: state.gas * loudGas * idle, beat, bass, pitch, motion: state.cameraMotion });
  stage.frame(dt);
  if ((frame.n = (frame.n || 0) + 1) % 30 === 0) showSound();
  preview.draw({ tracker, theremin, camera: state.camera, armed: state.theremin, audio: engine.running, phoneAt });
  // while the theremin is on, the remote's Theremin tab gets a fresh status every second
  if (state.theremin && remotes + local > 0 && now - handSyncAt > 1000) { handSyncAt = now; sync(); }
}

applyLook();
stage.setTier(state.tier);
startLink();
applyTheremin();
if (state.theremin) theremin.arm();
unlock();          // works at once where the browser allows autoplay; otherwise on the first key press or tap
keepAwake(); addEventListener('pointerdown', keepAwake);
if (matchMedia('(pointer: coarse)').matches) soundEl.textContent = 'Tap the screen to turn on sound';
showSound();
requestAnimationFrame(frame);
window.rubens = { state, stage, engine, set, theremin, get tracker() { return tracker; } };   // for the console and tests
