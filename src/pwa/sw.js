// PWA-UPDATE-SYSTEM v2: auto-update, version banner, Check for updates. Do not remove this line.
// Rubens Tube service worker. Copied from markplaga/Lasersmith src/pwa/sw.js; the only changes:
// the cache namespace, the shell list (filled in by the build, because Vite renames files on every
// build), two pages (the TV page and the remote) instead of one, and the release stamped by the build.
// PWA-UPDATE-SYSTEM v2 notes:
// - One cache per release, named pwa::markplaga/Rubens-Tube::<release>.
//   Cache Storage is origin-wide, so only this app's caches are ever
//   deleted, and only in activate: previous releases under the current
//   namespace, plus leftovers from the pre-rename namespace
//   pwa::markplaga/Dev2::. This worker never deletes any other cache.
// - Version-consistent shell: a navigation is served from this
//   release's own cache; the network is only a fallback and its
//   response is never written into this cache, so a new index.html
//   can never land in an old release's cache.
// - Only the precached shell files are ever served from cache.
//   MediaPipe (jsDelivr, Google's model store), the remote relay
//   (WebSocket) and every other cross-origin request are never
//   intercepted. version.json is never intercepted. Non-GET requests
//   are never intercepted.
// - localStorage / IndexedDB / saved settings and music are never touched.
const RELEASE = '__RELEASE__';
const DISPLAY_VERSION = '__DISPLAY_VERSION__';
const NAMESPACE = 'pwa::markplaga/Rubens-Tube::';
const CACHE = NAMESPACE + RELEASE;
// Caches written before the repository was renamed. They share this
// origin, so a namespace change would otherwise leave them forever.
const RETIRED_NAMESPACES = ['pwa::markplaga/Dev2::'];
// The two pages; each must contain this release's ID (see install).
const PAGES = ['index.html', 'remote.html'];
// Every file of the build, written in by the build (tools/pwa-plugin.js).
const SHELL = ['./'].concat(__SHELL__);
// Shell paths relative to the app base (the worker's scope). The
// worker lives at the app base, so a request path is the base path
// plus one of these; at the site root the base path is empty.
const SHELL_PATHS = new Set(SHELL.map(u => u === './' ? '/' : '/' + u));

self.addEventListener('install', e => {
  // cache:'reload' skips the browser's HTTP cache, so a new version
  // never installs stale files. Install fails if any required shell
  // file is missing or does not belong to this release, so a broken
  // deploy can never replace the working release.
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const u of SHELL) {
      const r = await fetch(new Request(u, { cache: 'reload' }));
      if (!r.ok) throw new Error('precache failed: ' + u + ' ' + r.status);
      if (u === './' || PAGES.includes(u)) {
        const text = await r.clone().text();
        if (!text.includes(RELEASE)) throw new Error('precache mismatch: ' + u + ' is not release ' + RELEASE);
      }
      await cache.put(u, r);
    }
  })());
  // No skipWaiting here: the page asks the user first.
});

self.addEventListener('message', e => {
  const port = e.ports && e.ports[0];
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
  if (e.data && e.data.type === 'GET_VERSION' && port) {
    port.postMessage({ release: RELEASE, displayVersion: DISPLAY_VERSION });
  }
  if (e.data && e.data.type === 'GET_CLIENTS' && port) {
    // includeUncontrolled: a waiting worker controls no clients yet,
    // but the pages it is about to take over are in its scope and
    // must be counted. Without this the count would always be 0.
    self.clients.matchAll({ includeUncontrolled: true })
      .then(cs => port.postMessage({ count: cs.length }));
  }
});

self.addEventListener('activate', e => {
  // Delete previous releases of this app, including caches from before
  // the repo rename. Other apps on this origin are left alone (see header).
  const retired = k => RETIRED_NAMESPACES.some(ns => k.startsWith(ns));
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys
      .filter(k => (k.startsWith(NAMESPACE) && k !== CACHE) || retired(k))
      .map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // The version file is always fetched live so update checks are
  // never fooled by a cache.
  if (url.origin === location.origin && url.pathname.endsWith('/version.json')) return;
  // MediaPipe, the relay and every other cross-origin request:
  // never cached, never intercepted.
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    // The remote and the TV page are separate pages of one release.
    const page = url.pathname.endsWith('/remote.html') ? './remote.html' : './index.html';
    e.respondWith((async () => {
      // Version-consistent shell: this release's own cached page.
      // A navigation to /?anything (the remote's ?code=) still gets this release's page.
      const cached = await caches.match(page, { cacheName: CACHE });
      if (cached) return cached;
      try {
        // Network is a fallback only; the response is NOT cached,
        // so a newer page can never be written into this cache.
        return await fetch(req);
      } catch (err) {
        return caches.match(page, { cacheName: CACHE });
      }
    })());
    return;
  }

  // Same-origin static files: only the precached shell may be
  // served from cache. Anything else is left to the browser.
  // Accept the shell path with or without the app-base prefix.
  const stripped = url.pathname.replace(/^\/[^/]+(\/.*)$/, '$1');
  const shellPath = SHELL_PATHS.has(url.pathname) ? url.pathname
    : (SHELL_PATHS.has(stripped) ? stripped : null);
  if (!shellPath) return;
  e.respondWith((async () => {
    const cached = await caches.match(req, { cacheName: CACHE });
    if (cached) return cached;
    // Network fallback, never cached: only this release's precache
    // populates the cache, at install time.
    return fetch(req);
  })());
});
