/* PWA-UPDATE-SYSTEM v2, the build half (Lasersmith does this with tools/bump-version.sh by hand).
   Every build gets its own release, so every deploy to main is a new version and installed apps
   offer the update:
     version  1.0.<N>   major.minor from package.json, N = the GitHub Actions run number
     release  <version>-<YYYYMMDD>-<commit>
   The release goes into all three places that must agree: both pages (APP_RELEASE, and a
   <meta name="app-release"> the worker checks at install), dist/sw.js, and dist/version.json.
   A local build (no run number) is <package version>-dev, so it can never look newer than a deploy. */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execSync } from 'node:child_process';

export function release() {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const [maj, min] = pkg.version.split('.');
  const run = process.env.GITHUB_RUN_NUMBER;
  const version = run ? `${maj}.${min}.${run}` : `${pkg.version}-dev`;
  let sha = (process.env.GITHUB_SHA || '').slice(0, 7);
  if (!sha) try { sha = execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (e) { sha = 'local'; }
  const now = new Date(), date = now.toISOString().slice(0, 10);
  return { version, release: `${version}-${date.replace(/-/g, '')}-${sha}`, date, notes: process.env.RELEASE_NOTES || '' };
}

const HEAD = {
  'index.html': { manifest: 'tube.webmanifest', icon: 'tube', title: 'Rubens Tube' },
  'remote.html': { manifest: 'remote.webmanifest', icon: 'remote', title: 'Rubens Remote' }
};

export function pwa() {
  const R = release();
  let outDir = 'dist';
  return {
    name: 'pwa-update-system-v2',
    config: () => ({ define: { __APP_VERSION__: JSON.stringify(R.version), __APP_RELEASE__: JSON.stringify(R.release) } }),
    configResolved(c) { outDir = c.build.outDir; },
    transformIndexHtml(html, ctx) {
      const page = HEAD[ctx.filename.split('/').pop()] || HEAD['index.html'];
      return [
        { tag: 'meta', attrs: { name: 'app-release', content: R.release }, injectTo: 'head' },
        { tag: 'link', attrs: { rel: 'manifest', href: page.manifest }, injectTo: 'head' },
        { tag: 'link', attrs: { rel: 'icon', type: 'image/svg+xml', href: `icons/${page.icon}.svg` }, injectTo: 'head' },
        { tag: 'link', attrs: { rel: 'icon', type: 'image/png', sizes: '32x32', href: 'icons/favicon-32.png' }, injectTo: 'head' },
        { tag: 'link', attrs: { rel: 'apple-touch-icon', href: `icons/${page.icon}-apple-touch.png` }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'mobile-web-app-capable', content: 'yes' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: page.title }, injectTo: 'head' }
      ];
    },
    // After the build: the worker gets the release and the list of every built file.
    closeBundle(err) {
      if (err) return;        // a failed build leaves the old files alone
      const files = [];
      const walk = d => { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? walk(p) : files.push(relative(outDir, p).split('\\').join('/')); } };
      try { walk(outDir); } catch (e) { return; }      // dev server: nothing built
      const shell = files.filter(f => f !== 'sw.js' && f !== 'version.json' && !f.endsWith('.map')).sort();
      for (const p of ['index.html', 'remote.html']) if (!shell.includes(p)) throw new Error('pwa: ' + p + ' was not built');
      const sw = readFileSync(new URL('../src/pwa/sw.js', import.meta.url), 'utf8')
        .replace("'__RELEASE__'", JSON.stringify(R.release).replace(/"/g, "'"))
        .replace("'__DISPLAY_VERSION__'", JSON.stringify(R.version).replace(/"/g, "'"))
        .replace('__SHELL__', JSON.stringify(shell));
      if (/__RELEASE__|__DISPLAY_VERSION__|__SHELL__/.test(sw)) throw new Error('pwa: sw.js placeholders were not all filled');
      writeFileSync(join(outDir, 'sw.js'), sw);
      writeFileSync(join(outDir, 'version.json'), JSON.stringify({ release: R.release, version: R.version, date: R.date, notes: R.notes }) + '\n');
      // all three must agree
      for (const p of ['index.html', 'remote.html']) if (!readFileSync(join(outDir, p), 'utf8').includes(R.release)) throw new Error('pwa: ' + p + ' does not carry release ' + R.release);
      console.log(`pwa: release ${R.release}, ${shell.length} files precached`);
    }
  };
}
