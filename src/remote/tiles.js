// Small live preview tiles for the remote: each one is a tiny animated sketch of the look.
const SCENE = {
  noir: { bg: ['#050505', '#0d0d0f'], tube: '#2a2b2f', base: '#161616' },
  water: { bg: ['#000205', '#03080f'], tube: '#7a5230', base: null, water: true },
  lab: { bg: ['#1a0b05', '#080302'], tube: '#c9a24a', base: '#3a1509' },
  conservatory: { bg: ['#0a1630', '#02050c'], tube: '#b5673a', base: '#0b0d0e', bars: true },
  stage: { bg: ['#0a0f18', '#020304'], tube: '#111', base: null, beam: true },
  museum: { bg: ['#8a8d92', '#62656a'], tube: 'rgba(230,245,250,0.55)', base: '#e9e7e2' }
};
const FLAME = {
  propane: ['#2a55ff', '#ff8a1e', '#ffe6a8'], natgas: ['#1f4dff', '#5a80ff', '#cfe0ff'], copper: ['#1f7fe0', '#d9c22a', '#3dff8a'],
  strontium: ['#4433e0', '#ff1f14', '#ff8a70'], potassium: ['#3a45ff', '#b877ff', '#f0dcff'], boron: ['#2080c0', '#3dff46', '#d0ffc4'], spectral: null
};
const hsl = (t, x) => `hsl(${(x * 300 + t * 20) % 360} 100% 55%)`;

function flame(g, x, y, w, h, cols, t, i) {
  const sway = Math.sin(t * 3 + i * 1.7) * w * 0.35, hh = h * (0.9 + 0.12 * Math.sin(t * 7 + i * 2.3));
  const gr = g.createLinearGradient(0, y, 0, y - hh);
  gr.addColorStop(0, cols[0]); gr.addColorStop(0.18, cols[2]); gr.addColorStop(0.55, cols[1]); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(x - w * 0.5, y); g.quadraticCurveTo(x - w, y - hh * 0.4, x + sway, y - hh); g.quadraticCurveTo(x + w, y - hh * 0.4, x + w * 0.5, y); g.fill();
}
function row(g, x0, x1, y, n, h, cols, t, mode, seed = 0) {
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, wave = 0.45 + 0.75 * Math.abs(Math.sin(u * Math.PI * mode + Math.sin(t * 0.4 + seed) * 0.4));
    flame(g, x0 + (x1 - x0) * u, y, (x1 - x0) / n * 0.5, h * wave, cols || ['#2a55ff', hsl(t, u), '#fff'], t, i + seed * 9);
  }
  g.globalCompositeOperation = 'source-over';
}
function tube(g, x0, x1, y, th, color) { g.fillStyle = color; g.fillRect(x0, y, x1 - x0, th); g.fillStyle = '#000'; g.fillRect(x0 - 6, y - 2, 8, th + 4); }

export function drawTile(g, kind, id, t, S) {
  const W = 160, H = 100, sc = SCENE[kind === 'scene' ? id : (S && S.scene) || 'noir'] || SCENE.noir;
  const cols = FLAME[kind === 'color' ? id : (S && S.color) || 'propane'];
  const layout = kind === 'layout' ? id : kind === 'scene' ? 'hero' : (S && S.layout) || 'hero';
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, sc.bg[0]); bg.addColorStop(1, sc.bg[1]); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  if (sc.bars && kind === 'scene') { g.fillStyle = 'rgba(0,0,0,0.7)'; for (let x = 10; x < W; x += 28) g.fillRect(x, 0, 2, H); g.fillRect(0, 30, W, 2); }
  if (sc.beam && kind === 'scene') { const b = g.createLinearGradient(30, 0, 90, 70); b.addColorStop(0, 'rgba(160,190,255,0.28)'); b.addColorStop(1, 'rgba(160,190,255,0)'); g.fillStyle = b; g.beginPath(); g.moveTo(28, 0); g.lineTo(40, 0); g.lineTo(130, 80); g.lineTo(50, 80); g.fill(); }
  if (kind === 'color') { row(g, 14, 146, 82, 9, 62, cols, t, 1.5); return; }
  if (layout === 'macro') { row(g, -10, 170, 88, 5, 84, cols, t, 0.6); tube(g, -10, 170, 88, 14, sc.tube); return; }
  if (layout === 'table') {
    g.fillStyle = sc.tube; g.beginPath(); g.moveTo(30, 70); g.lineTo(110, 86); g.lineTo(140, 58); g.lineTo(66, 46); g.fill();
    for (let r = 0; r < 5; r++) row(g, 36 + r * 8, 112 + r * 7, 80 - r * 7 + (r * 0.6), 7, 16 - r, cols, t, 1.2, r);
    return;
  }
  if (sc.base && layout !== 'panorama') { g.fillStyle = sc.base; g.fillRect(14, 76, 132, 30); }
  if (layout === 'stereo') { tube(g, 30, 140, 56, 4, sc.tube); row(g, 34, 138, 56, 14, 20, cols, t, 2, 1); tube(g, 20, 134, 72, 5, sc.tube); row(g, 24, 132, 72, 14, 24, cols, t, 3, 2); return; }
  if (layout === 'organ') { tube(g, 22, 140, 48, 4, sc.tube); row(g, 26, 138, 48, 15, 18, cols, t, 2, 1); tube(g, 44, 122, 62, 4, sc.tube); row(g, 48, 120, 62, 10, 16, cols, t, 3, 2); tube(g, 60, 108, 76, 4, sc.tube); row(g, 64, 106, 76, 6, 14, cols, t, 4, 3); return; }
  if (layout === 'panorama') { tube(g, -4, 164, 70, 9, sc.tube); row(g, 2, 158, 70, 18, 44, cols, t, 3); return; }
  tube(g, 22, 140, 68, 5, sc.tube); row(g, 26, 138, 68, 16, 30, cols, t, 2);
  if (sc.water) { g.save(); g.globalAlpha = 0.35; g.translate(0, 146); g.scale(1, -1); row(g, 26, 138, 68, 16, 30, cols, t, 2); g.restore(); }
}
