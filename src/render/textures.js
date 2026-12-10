// Procedural textures, drawn once on a canvas: no image downloads, so the first frame comes fast.
import * as THREE from 'three';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, srgb, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t;
}
const rnd = (a = 1) => Math.random() * a;
function speckle(g, w, h, n, alpha, size = 1, col = '255,255,255') {
  for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${col},${rnd(alpha)})`; g.fillRect(rnd(w), rnd(h), rnd(size) + 0.5, rnd(size) + 0.5); }
}

// Tube color: brushed metal with heat tint above the holes (u = 0.25 is the top of the tube).
export function tubeColor(base, { heat = true, patches = null } = {}) {
  const [c, g] = canvas(512, 512);
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${rnd(0.05)})`; g.fillRect(rnd(512), 0, 1, 512); }   // brushing along the tube
  if (patches) for (let i = 0; i < 260; i++) {       // verdigris blooms
    const x = rnd(512), y = rnd(512) / 0.14, r = 5 + rnd(30), gr = g.createRadialGradient(x, y, 0, x, y, r);
    g.save(); g.scale(1, 0.14);      // the texture is stretched along the tube, so blooms are drawn squashed
    gr.addColorStop(0, patches + 'cc'); gr.addColorStop(1, patches + '00'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.restore();
  }
  if (heat) {          // straw, purple and blue temper colors fading out from a dark burnt strip
    const gr = g.createLinearGradient(128 - 60, 0, 128 + 60, 0);
    const stops = [[0, 'rgba(60,80,140,0)'], [0.22, 'rgba(70,90,150,0.20)'], [0.34, 'rgba(110,60,120,0.28)'], [0.43, 'rgba(150,110,50,0.30)'], [0.5, 'rgba(8,6,5,0.82)']];
    for (const [o, col] of stops) { gr.addColorStop(o, col); gr.addColorStop(1 - o, col); }
    g.fillStyle = gr; g.fillRect(128 - 60, 0, 120, 512);
  }
  return tex(c, true);
}
// Roughness: fine wear, plus fingerprints and smudges that catch the firelight.
export function tubeRoughness(level) {
  const [c, g] = canvas(512, 512), v = Math.round(level * 255);
  g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${rnd(0.12)})`; g.fillRect(rnd(512), 0, 1, 512); }
  { const gr = g.createLinearGradient(128 - 46, 0, 128 + 46, 0); gr.addColorStop(0, 'rgba(235,235,235,0)'); gr.addColorStop(0.5, 'rgba(235,235,235,0.95)'); gr.addColorStop(1, 'rgba(235,235,235,0)'); g.fillStyle = gr; g.fillRect(128 - 46, 0, 92, 512); }   // soot above the holes is dull
  for (let i = 0; i < 26; i++) {
    const x = rnd(512), y = rnd(512);
    g.save(); g.translate(x, y); g.scale(1, 0.14); g.rotate(rnd(Math.PI)); g.strokeStyle = `rgba(255,255,255,${0.05 + rnd(0.09)})`; g.lineWidth = 1;
    for (let k = 2; k < 12; k += 1.6) { g.beginPath(); g.ellipse(0, 0, k * 0.8, k * 1.25, 0, 0, Math.PI * 2); g.stroke(); }
    g.restore();
  }
  for (let i = 0; i < 30; i++) { g.strokeStyle = `rgba(255,255,255,${rnd(0.12)})`; g.lineWidth = rnd(1.2); g.beginPath(); const x = rnd(512), y = rnd(512); g.moveTo(x, y); g.lineTo(x + rnd(30) - 15, y + rnd(120) - 60); g.stroke(); }
  return tex(c, false);
}
export function wood(dark = '#2a0f08', light = '#5a2414') {
  const [c, g] = canvas(1024, 256);
  g.fillStyle = dark; g.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 420; i++) {
    g.strokeStyle = i % 3 ? light : '#120503'; g.globalAlpha = 0.05 + rnd(0.22); g.lineWidth = 0.5 + rnd(2.2);
    const y = rnd(256), a = rnd(6), f = 0.004 + rnd(0.01), ph = rnd(7);
    g.beginPath(); for (let x = 0; x <= 1024; x += 16) g.lineTo(x, y + Math.sin(x * f + ph) * a); g.stroke();
  }
  g.globalAlpha = 1; return tex(c, true);
}
export function planks() {
  const [c, g] = canvas(1024, 1024);
  for (let i = 0; i < 8; i++) {
    const v = 10 + rnd(10); g.fillStyle = `rgb(${v + 4},${v},${v - 3})`; g.fillRect(0, i * 128, 1024, 128);
    for (let k = 0; k < 90; k++) { g.strokeStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '90,70,50'},${rnd(0.16)})`; g.beginPath(); const y = i * 128 + rnd(128); g.moveTo(0, y); g.lineTo(1024, y + rnd(6) - 3); g.stroke(); }
    g.fillStyle = '#020202'; g.fillRect(0, i * 128, 1024, 2); g.fillRect(rnd(1024), i * 128, 2, 128);
  }
  return tex(c, true, 4, 4);
}
export function marble() {
  const [c, g] = canvas(1024, 1024);
  g.fillStyle = '#e9e7e2'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 60; i++) { const x = rnd(1024), y = rnd(1024), r = 60 + rnd(220), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(150,150,160,${rnd(0.1)})`); gr.addColorStop(1, 'rgba(150,150,160,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  for (let i = 0; i < 34; i++) {
    g.strokeStyle = `rgba(${90 + rnd(50)},${90 + rnd(50)},${105 + rnd(50)},${0.1 + rnd(0.35)})`; g.lineWidth = 0.4 + rnd(2.2);
    let x = rnd(1024), y = rnd(1024), a = rnd(Math.PI * 2); g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 60; k++) { a += rnd(0.7) - 0.35; x += Math.cos(a) * 18; y += Math.sin(a) * 18; g.lineTo(x, y); }
    g.stroke();
  }
  return tex(c, true);
}
export function concrete(base = 18) {
  const [c, g] = canvas(512, 512);
  g.fillStyle = `rgb(${base},${base},${base})`; g.fillRect(0, 0, 512, 512);
  speckle(g, 512, 512, 5000, 0.05, 2); speckle(g, 512, 512, 4000, 0.12, 2, '0,0,0');
  return tex(c, true, 6, 6);
}
export function rough(base = 0.2, vary = 0.15) {
  const [c, g] = canvas(512, 512), v = Math.round(base * 255);
  g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) { const x = rnd(512), y = rnd(512), r = 20 + rnd(120), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${rnd(vary)})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  speckle(g, 512, 512, 3000, 0.08, 2);
  return tex(c, false, 5, 5);
}
// A palm or fern silhouette for the conservatory.
export function frond(kind) {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#000'; g.strokeStyle = '#000';
  const leaf = (x0, y0, ang, len, droop) => {
    let x = x0, y = y0, a = ang; const pts = [];
    for (let i = 0; i < 26; i++) { pts.push([x, y, a]); x += Math.cos(a) * len / 26; y += Math.sin(a) * len / 26; a += droop / 26; }
    g.lineWidth = 3; g.beginPath(); pts.forEach(p => g.lineTo(p[0], p[1])); g.stroke();
    pts.forEach((p, i) => { if (i < 2) return; const l = len * 0.24 * Math.sin(i / 26 * Math.PI) + 4; for (const s of [-1, 1]) { g.lineWidth = 2.2; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0] + Math.cos(p[2] + s * 1.0) * l, p[1] + Math.sin(p[2] + s * 1.0) * l + l * 0.25); g.stroke(); } });
  };
  if (kind === 'palm') { g.lineWidth = 14; g.beginPath(); g.moveTo(256, 512); g.quadraticCurveTo(240, 330, 262, 200); g.stroke(); for (let i = 0; i < 11; i++) { const a = -Math.PI * (0.02 + 0.96 * i / 10); leaf(262, 200, a, 170 + rnd(60), (a < -Math.PI / 2 ? -1 : 1) * (0.9 + rnd(0.8))); } }
  else for (let i = 0; i < 13; i++) { const a = -Math.PI * (0.12 + 0.76 * i / 12); leaf(256, 512, a, 230 + rnd(200), (a < -Math.PI / 2 ? -1 : 1) * (0.7 + rnd(0.9))); }
  return tex(c, true);
}
export function softBlob() {
  const [c, g] = canvas(128, 128), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return tex(c, true);
}
