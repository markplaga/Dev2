// Draws the app icons as SVG, then renders the PNG sizes with the preinstalled Playwright Chromium.
// Run: node tools/make-icons.mjs   (writes public/icons/)
import { writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const OUT = new URL('../public/icons/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

// One flame: a teardrop from (x, base) up to height h, width w.
const flame = (x, base, h, w) => {
  const t = base - h;
  return `M${x - w / 2} ${base} C${x - w * 0.62} ${base - h * 0.42} ${x - w * 0.3} ${base - h * 0.72} ${x} ${t} C${x + w * 0.3} ${base - h * 0.72} ${x + w * 0.62} ${base - h * 0.42} ${x + w / 2} ${base} Z`;
};
// The art: a tube with 13 flames in a 3-peak standing wave, drawn in a 512 box, scaled by s about the centre.
function art(s = 1, dy = 0) {
  const n = 17, x0 = 116, x1 = 396, base = 300, flames = [], cores = [];
  for (let i = 0; i < n; i++) {
    const x = x0 + (x1 - x0) * i / (n - 1), u = i / (n - 1);
    const env = Math.pow(Math.sin(Math.PI * 2 * (u * 0.92 + 0.04)), 2);       // 2 smooth peaks, low flames at the ends
    const h = 30 + 112 * env;
    flames.push(flame(x, base, h, 19)); cores.push(flame(x, base, Math.min(26, h * 0.3), 9));
  }
  return `<g transform="translate(256 ${256 + dy}) scale(${s}) translate(-256 -256)">
    <ellipse cx="256" cy="262" rx="190" ry="120" fill="url(#halo)"/>
    <path d="${flames.join(' ')}" fill="url(#fire)"/>
    <path d="${cores.join(' ')}" fill="#6fb6ff" opacity="0.85"/>
    <rect x="92" y="300" width="328" height="38" rx="19" fill="url(#brass)"/>
    <rect x="80" y="294" width="22" height="50" rx="6" fill="#5a3a1c"/>
    <rect x="410" y="294" width="22" height="50" rx="6" fill="#8b6232"/>
    <rect x="160" y="338" width="16" height="44" fill="#3a2a1a"/><rect x="336" y="338" width="16" height="44" fill="#3a2a1a"/>
    <rect x="140" y="378" width="56" height="10" rx="3" fill="#3a2a1a"/><rect x="316" y="378" width="56" height="10" rx="3" fill="#3a2a1a"/>
  </g>`;
}
const defs = `<defs>
  <linearGradient id="fire" x1="0" y1="1" x2="0" y2="0">
    <stop offset="0" stop-color="#ff5a14"/><stop offset="0.45" stop-color="#ff9a3c"/><stop offset="0.85" stop-color="#ffd08a"/><stop offset="1" stop-color="#fff1d6"/>
  </linearGradient>
  <linearGradient id="brass" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#f3cf8a"/><stop offset="0.35" stop-color="#c8913f"/><stop offset="1" stop-color="#6b4516"/>
  </linearGradient>
  <radialGradient id="halo" cx="0.5" cy="0.62" r="0.5"><stop offset="0" stop-color="#ff8a2a" stop-opacity="0.45"/><stop offset="1" stop-color="#ff8a2a" stop-opacity="0"/></radialGradient>
  <radialGradient id="bg" cx="0.5" cy="0.45" r="0.75"><stop offset="0" stop-color="#2a1a10"/><stop offset="1" stop-color="#0a0706"/></radialGradient>
</defs>`;
// remote: the same art inside a phone outline
const phone = (s, dy = 0) => `<g transform="translate(256 ${256 + dy}) scale(${s}) translate(-256 -256)">
  <rect x="146" y="56" width="220" height="400" rx="38" fill="#14100c" stroke="#c8913f" stroke-width="12"/>
  <rect x="226" y="76" width="60" height="10" rx="5" fill="#c8913f" opacity="0.7"/>
  <circle cx="256" cy="400" r="22" fill="none" stroke="#ff9a3c" stroke-width="8"/><path d="M250 388 L268 400 L250 412 Z" fill="#ff9a3c"/>
  ${art(0.56, -50)}
</g>`;

const svg = (body, { round = 0, full = true } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">${defs}
  ${full ? `<rect width="512" height="512" fill="url(#bg)"/>` : `<rect x="${round ? 40 : 0}" y="${round ? 40 : 0}" width="${round ? 432 : 512}" height="${round ? 432 : 512}" rx="${round}" fill="url(#bg)"/>`}
  ${body}</svg>`;

const sets = {
  tube: { any: svg(art(0.92, -6), { round: 96, full: false }), mask: svg(art(0.72, -4)), apple: svg(art(0.86, -6)) },
  remote: { any: svg(phone(0.84), { round: 96, full: false }), mask: svg(phone(0.7)), apple: svg(phone(0.8)) }
};
const jobs = [];
for (const [name, s] of Object.entries(sets)) {
  writeFileSync(OUT + `${name}.svg`, s.any);
  jobs.push([s.any, `${name}-192.png`, 192], [s.any, `${name}-512.png`, 512], [s.mask, `${name}-maskable-512.png`, 512], [s.apple, `${name}-apple-touch.png`, 180]);
}
jobs.push([sets.tube.any, 'favicon-32.png', 32]);
const { chromium } = require('playwright');
const b = await chromium.launch(); const p = await b.newPage();
for (const [src, file, size] of jobs) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<style>html,body{margin:0;background:transparent}</style>${src.replace('width="512" height="512"', `width="${size}" height="${size}"`)}`);
  await p.screenshot({ path: OUT + file, omitBackground: true });
}
await b.close();
console.log('wrote', jobs.length, 'PNGs and 2 SVGs to public/icons/');
