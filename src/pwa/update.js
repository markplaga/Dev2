// PWA-UPDATE-SYSTEM v2: auto-update, version banner, Check for updates. Do not remove this line.
/* The page half, ported from markplaga/Lasersmith src/index.html into one module that both pages
   (the TV page and the remote) load. Same steps: check version.json and the worker on launch, every
   hour and when the app comes back after 5 minutes; show a banner when the new release's worker is
   waiting; "Update now" saves first, checks the other tabs, activates only that worker, verifies the
   new release took over, then reloads once. "Later" hides it until the app is opened again.
   Differences: this app has no unsaved work to protect (settings save on every change and music sits
   in IndexedDB), so the bridge is just a flush; and once one tab has updated, this app's other open
   tabs reload too, because the old release's files are gone from the server and its cache. */
export const APP_VERSION = __APP_VERSION__;
export const APP_RELEASE = __APP_RELEASE__;
const LATER_KEY = 'rubens-update-later-v2', BC_NAME = 'rubens-update-v2';

export function initUpdates({ name, banner, onStatus = () => {}, onChange = () => {}, flush = () => true, busy = () => false }) {
  const api = { version: APP_VERSION, release: APP_RELEASE, supported: false, ready: null, status: '', check: () => Promise.resolve(false), apply: () => {}, later: () => {} };
  const say = t => { api.status = t; onStatus(t); onChange(); };
  if (import.meta.env.DEV || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return api;
  api.supported = true;

  let reg = null, reloading = false, updating = false, remote = null, pendingRelease = null, checkPromise = null;
  const tabId = 'tab-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  const blocked = () => { try { return !!busy(); } catch (e) { return true; } };

  // Multi-tab coordination over BroadcastChannel.
  let bc = null; const waiters = {};
  try { if ('BroadcastChannel' in window) bc = new BroadcastChannel(BC_NAME); } catch (e) {}
  if (bc) bc.onmessage = ev => {
    const d = ev.data || {};
    if (d.type === 'update-query' && d.from !== tabId) { try { bc.postMessage({ type: 'update-response', id: d.id, from: tabId, blocked: blocked() }); } catch (e) {} }
    else if (d.type === 'update-response' && waiters[d.id]) waiters[d.id].push(d);
    else if (d.type === 'updated' && d.from !== tabId && d.release !== APP_RELEASE && !reloading) { reloading = true; try { flush(); } catch (e) {} location.reload(); }
  };
  const queryTabs = rel => new Promise(res => {
    if (!bc) return res([]);
    const id = 'q-' + Math.random().toString(36).slice(2) + Date.now().toString(36), answers = waiters[id] = [];
    try { bc.postMessage({ type: 'update-query', id, from: tabId, release: rel }); } catch (e) {}
    setTimeout(() => { delete waiters[id]; res(answers); }, 800);
  });
  const ask = (worker, msg, ms, ok) => new Promise(res => {
    if (!worker || !('MessageChannel' in window)) return res(null);
    let done = false, timer = null;
    try {
      const ch = new MessageChannel();
      timer = setTimeout(() => { if (!done) { done = true; res(null); } }, ms);
      ch.port1.onmessage = ev => { if (done) return; done = true; clearTimeout(timer); res(ok(ev.data || {})); };
      worker.postMessage(msg, [ch.port2]);
    } catch (e) { if (timer) clearTimeout(timer); res(null); }
  });
  const workerVersion = (w, ms) => ask(w, { type: 'GET_VERSION' }, ms, d => d.release && d.displayVersion ? d : null);
  const workerClientCount = w => ask(w, { type: 'GET_CLIENTS' }, 2000, d => typeof d.count === 'number' ? d.count : null);
  const waitControllerChange = ms => new Promise(res => {
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; res(false); } }, ms);
    const on = () => { if (done) return; done = true; clearTimeout(timer); navigator.serviceWorker.removeEventListener('controllerchange', on); res(true); };
    navigator.serviceWorker.addEventListener('controllerchange', on);
  });

  // The banner: built here so both pages share it; each page styles .update-bar its own way.
  const bar = document.createElement('div'); bar.className = 'update-bar'; bar.setAttribute('role', 'status'); bar.setAttribute('aria-live', 'polite'); bar.hidden = true;
  const text = document.createElement('span'), btns = document.createElement('span'), now = document.createElement('button'), later = document.createElement('button');
  now.textContent = 'Update now'; later.textContent = 'Later'; later.className = 'ghost';
  btns.append(now, later); bar.append(text, btns); (banner || document.body).append(bar);

  function showBar(display, release, manual) {
    if (release) pendingRelease = release;
    api.ready = display || 'new';
    let l = null; try { l = sessionStorage.getItem(LATER_KEY); } catch (e) {}
    text.textContent = `${name} ${display ? 'v' + display + ' ' : ''}is ready. Updating keeps your settings and music.`;
    onChange();
    if (l && release && l === release && !manual) return;
    bar.hidden = false;
    say('An update is ready.');
  }
  const fetchRemote = () => fetch('version.json?t=' + Date.now(), { cache: 'no-store' })
    .then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
    .then(info => (remote = info && typeof info.release === 'string' ? info : null))
    .catch(() => (remote = null));
  async function maybeShowUpdate(manual) {
    const info = await fetchRemote();
    if (reg) await reg.update().catch(() => {});
    const w = reg && reg.waiting;
    if (!w || !navigator.serviceWorker.controller) {
      if (manual) {
        if (!info) say('Could not reach the server. Try again when you are online.');
        else if (info.release && info.release !== APP_RELEASE) say('Version ' + info.version + ' found. Downloading…');
        else say('You have the latest version (' + APP_VERSION + ').');
      }
      return false;
    }
    const verified = await workerVersion(w, 2000);
    if (verified) {
      if (info && info.release && verified.release !== info.release) { if (manual) say('The downloaded update did not match the published release. Try again.'); return false; }
      showBar(verified.displayVersion, verified.release, manual);
      return true;
    }
    showBar(null, info && info.release, manual);     // handshake failed: show the banner, but name no version
    return true;
  }
  function check(manual) {
    if (checkPromise) return checkPromise;
    if (manual) say('Checking…');
    checkPromise = maybeShowUpdate(manual).catch(() => false).then(ok => { checkPromise = null; onChange(); return ok; });
    return checkPromise;
  }
  const track = w => { if (w) w.addEventListener('statechange', () => { if (w.state === 'installed') check(false); }); };

  async function applyUpdate() {
    if (updating) return;
    updating = true;
    try {
      const w = reg && reg.waiting;
      if (!w) { say('No update is waiting. Tap Check for updates first.'); return; }
      const expected = pendingRelease || (remote && remote.release);
      // 1. Save before anything moves.
      let ok = false; try { ok = flush() !== false; } catch (e) {}
      if (!ok) { say('Could not save the current settings. Try again.'); return; }
      if (blocked()) { say('A music file is still arriving. Try again when it is done.'); return; }
      // 2. Coordinate with the other tabs of this app.
      say('Checking other tabs…');
      const answers = await queryTabs(expected);
      if (answers.some(a => a.blocked)) { say('Another Rubens Tube tab is busy. Try again in a moment.'); return; }
      if (answers.length === 0) {
        const count = await workerClientCount(w);
        if (count === null || count > 1) { say('Another Rubens Tube tab is open and couldn’t confirm it’s safe.'); return; }
      }
      // 3. Activate only the specific waiting worker.
      say('Updating…');
      const changed = waitControllerChange(8000);
      w.postMessage({ type: 'SKIP_WAITING' });
      if (!await changed) { say('The update did not start. Tap Update now to try again, or Later to defer it.'); return; }
      // 4. Verify the new controller really is the expected release, then reload exactly once.
      const info = await workerVersion(navigator.serviceWorker.controller, 2000);
      if (!info || (expected && info.release !== expected)) { say('The update did not take over as expected. Tap Update now to try again, or Later to defer it.'); return; }
      if (reloading) return;
      reloading = true;
      try { bc && bc.postMessage({ type: 'updated', from: tabId, release: info.release }); } catch (e) {}
      location.reload();
    } finally { updating = false; }
  }
  function deferUpdate() {
    bar.hidden = true;
    try { sessionStorage.setItem(LATER_KEY, pendingRelease || (remote && remote.release) || '?'); } catch (e) {}
    say('Update postponed. You will be asked again next time you open the app, or use Check for updates.');
  }
  now.onclick = applyUpdate; later.onclick = deferUpdate;
  Object.assign(api, { check, apply: applyUpdate, later: deferUpdate });

  // A controllerchange on its own (first install, or an update activated elsewhere) never reloads
  // this page: only Update now does, after verification. There is deliberately no reload here.
  const start = async () => {
    try { reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none', scope: './' }); } catch (e) { return; }
    if (reg.waiting) check(false);
    track(reg.installing);
    reg.addEventListener('updatefound', () => track(reg.installing));
    check(false);
  };
  if (document.readyState === 'complete') start(); else addEventListener('load', start);
  let last = Date.now();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - last > 5 * 60e3) { last = Date.now(); check(false); } });
  setInterval(() => { if (document.visibilityState === 'visible') { last = Date.now(); check(false); } }, 60 * 60e3);
  return api;
}
