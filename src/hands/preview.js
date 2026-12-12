/* Hand preview: a troubleshooting panel on the TV, off unless asked for (H key, or the remote's
   Theremin tab). It shows what the hand tracker sees: the camera picture, mirrored like a mirror,
   each hand's 21 points, which hand plays pitch and which plays volume, the height a hand must
   reach to count as raised, and in words what the theremin is doing and why. Nothing is recorded. */
import { RAISED } from './theremin.js';

const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
const NOTE = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const note = f => { const m = Math.round(69 + 12 * Math.log2(f / 440)); return NOTE[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); };
const PITCH = '#ffb347', VOLUME = '#7fc8ff', OTHER = 'rgba(255,255,255,0.7)';

export class HandPreview {
  constructor() {
    const c = this.canvas = document.createElement('canvas');
    // bottom left, inside the 5% title-safe margin; the pairing code sits bottom right
    c.style.cssText = 'position:fixed;inset:auto;left:5vw;bottom:5vh;width:30vw;height:18.75vw;border-radius:10px;box-shadow:0 0 0 1px rgba(255,255,255,0.18),0 8px 40px rgba(0,0,0,0.6);opacity:0;transition:opacity 0.6s ease;pointer-events:none;z-index:5;background:#000';
    c.width = 960; c.height = 600;
    this.ctx = c.getContext('2d');
    this.on = false;
    document.body.append(c);
  }
  show(on) { this.on = on; this.canvas.style.opacity = on ? '1' : '0'; }
  // info: { tracker, theremin, camera, armed, audio, phoneHands, phoneAt }
  draw(info) {
    if (!this.on) return;
    const { ctx } = this, W = this.canvas.width, H = this.canvas.height, th = info.theremin, tr = info.tracker;
    const PH = H - 168;                                   // picture height; words underneath
    ctx.fillStyle = '#050505'; ctx.fillRect(0, 0, W, H);
    // the camera picture, mirrored so your right hand appears on the right
    const v = tr && tr.video;
    ctx.save(); ctx.translate(W, 0); ctx.scale(-1, 1);
    if (v && v.readyState >= 2) { ctx.globalAlpha = 0.55; ctx.drawImage(v, 0, 0, W, PH); ctx.globalAlpha = 1; }
    ctx.restore();
    // the "raised" line: a hand above it counts as raised for the start gesture
    const ry = RAISED * PH;
    ctx.setLineDash([10, 8]); ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, ry); ctx.lineTo(W, ry); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = '22px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillText('raise hands above this line to start', 14, ry - 10);
    // the hands
    for (const h of th.hands || []) {
      const role = h === th.right ? 'pitch' : h === th.left ? 'volume' : '';
      const col = role === 'pitch' ? PITCH : role === 'volume' ? VOLUME : OTHER;
      const X = x => (1 - x) * W, Y = y => y * PH;
      if (h.pts) {
        ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.beginPath();
        for (const [a, b] of BONES) { ctx.moveTo(X(h.pts[a][0]), Y(h.pts[a][1])); ctx.lineTo(X(h.pts[b][0]), Y(h.pts[b][1])); }
        ctx.stroke(); ctx.fillStyle = col;
        for (const [x, y] of h.pts) { ctx.beginPath(); ctx.arc(X(x), Y(y), 5, 0, 7); ctx.fill(); }
      } else { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X(h.x), Y(h.y), 16, 0, 7); ctx.fill(); }
      ctx.font = 'bold 26px system-ui, sans-serif'; ctx.fillStyle = col;
      const label = (role ? role.toUpperCase() : 'HAND') + (h.fist ? ' · fist' : h.open ? ' · open' : '');
      ctx.fillText(label, Math.min(W - 220, Math.max(8, X(h.x) - 60)), Math.max(30, Y(h.y) - 70));
    }
    // the words
    ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillRect(0, PH, W, H - PH);
    const lines = this.words(info);
    ctx.font = '25px system-ui, sans-serif';
    let row = 0;
    for (const [text, color] of lines) {          // wrapped to the panel's width, at most 5 rows
      ctx.fillStyle = color || '#f2ece4';
      let cur = '';
      for (const word of String(text).split(' ')) {
        if (cur && ctx.measureText(cur + ' ' + word).width > W - 32) { if (row < 5) ctx.fillText(cur, 16, PH + 32 + row * 31); row++; cur = word; }
        else cur = cur ? cur + ' ' + word : word;
      }
      if (row < 5) ctx.fillText(cur, 16, PH + 32 + row * 31); row++;
    }
  }
  words({ tracker: tr, theremin: th, camera, armed, audio, phoneAt }) {
    const out = [];
    const warn = '#ff9b7a', ok = '#bfe8b0';
    // 1. the camera and the model
    if (camera === 'phone') {
      const age = phoneAt ? (performance.now() - phoneAt) / 1000 : Infinity;
      out.push(age < 1 ? ['Camera: the phone (hand positions only, no picture)', ok] : ['Camera: waiting for the phone. Tap "Start hand tracking" on it.', warn]);
    } else if (!armed) out.push(['Theremin is off. Turn it on from the remote, or press T.', warn]);
    else if (!tr || tr.status === 'off' || tr.status === 'starting') out.push(['Camera: starting…']);
    else if (tr.status === 'camera') out.push(['Camera: waiting for permission. Click "Allow" on this computer.', warn]);
    else if (tr.status === 'camera-blocked' || tr.status === 'model-failed') out.push([tr.error, warn]);
    else if (tr.status === 'model') out.push(['Loading the hand model…']);
    else out.push([`Camera: ${tr.cameraLabel || 'camera'}, tracking at ${Math.round(tr.fps)} fps (${tr.where})`, tr.cameraLabel === 'back camera' ? warn : ok]);
    // 2. what the theremin is doing
    const n = (th.hands || []).length;
    if (!th.active) {
      const raised = (th.hands || []).filter(h => h.y < RAISED).length;
      out.push([n === 0 ? 'No hands seen. Step closer, face your palms to the camera, add light.' : `${n} hand${n > 1 ? 's' : ''} seen, ${raised} above the line. Raise both and hold ${th.hold > 0 ? '(' + Math.round(th.hold * 100) + '%)' : 'for 1 second'}.`, n ? undefined : warn]);
    } else if (n === 0) out.push(['Playing, but no hands seen: muted until they come back.', warn]);
    else if (!th.right) out.push(['Only the volume hand is seen. Bring in your right hand for pitch.', warn]);
    else out.push([`Playing ${note(th.freq)} (${Math.round(th.freq)} Hz) at ${Math.round(th.vol * 100)}% volume`, ok]);
    // 3. sound
    if (!audio) out.push(['Sound is blocked by the browser: press any key on this computer once.', warn]);
    return out.slice(0, 3);
  }
}
