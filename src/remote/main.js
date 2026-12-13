/* The phone remote: a companion page on the same site. It joins the TV's room through the relay
   and sends setting changes; the TV sends back its state so every phone stays in sync. */
import { Link } from '../shared/link.js';
import { initUpdates } from '../pwa/update.js';
import { SCENES, LAYOUTS, COLORS, SOURCES, TONES, VOICES, SNAPS, ROOMS, TIERS, DEFAULTS } from '../shared/state.js';
import { drawTile } from './tiles.js';

const app = document.getElementById('app');
const KEY = 'rubens-remote-code';
let lastKey = '';
let link = null, code = '', S = null, now = {}, info = {}, relay = 'connecting', hostGone = false, tab = 'play', upload = null, tracker = null;
try { code = localStorage.getItem(KEY) || ''; } catch (e) {}
// Opened as the panel over the flames (the TV page's Remote button) or on its own.
const EMBEDDED = window.parent !== window || new URLSearchParams(location.search).has('embedded');
const qCode = new URLSearchParams(location.search).get('code');
// The menu starts on its own screen (HOME) and can switch to controlling another screen by its code.
const HOME = EMBEDDED && /^\d{6}$/.test(qCode || '') ? qCode : '';
const HERE = () => EMBEDDED && code === HOME;
let awayMsg = ''; if (/^\d{6}$/.test(qCode || '')) code = qCode;

const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'class') el.className = v; else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v); }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
};
// While the link is down, setting changes wait here (the newest value of each wins) and go out the
// moment it reconnects, so nothing tapped during a dropout is lost.
const pending = new Map();
// "Both": a second link to the other screen; settings and commands go to both screens.
let link2 = null, bothWith = '', both2 = 'connecting';
const BOTH_SKIP = ['updateApp', 'checkApp', 'mirrorTo', 'mirrorStop'];
// copied to the other screen when Both starts: its look, its tube, and how the theremin plays
const BOTH_COPY = ['scene', 'layout', 'color', 'tubeLength', 'physics', 'gas', 'voice', 'rangeLow', 'rangeOctaves', 'snap', 'room'];
const send = m => {
  if (link2 && (m.t === 'set' || (m.t === 'cmd' && !BOTH_SKIP.includes(m.op)))) link2.send(m);
  if (!link) return;
  if (m.t === 'set' && !link.connected) pending.set(m.k, m);
  link.send(m);      // also reaches a TV page in this same browser at once
};
function flush() { for (const m of pending.values()) link.send(m); pending.clear(); }
const set = (k, v) => { if (S) S[k] = v; send({ t: 'set', k, v }); render(); };
// sliders are throttled to 20 updates a second, well under the relay's cap
const throttled = {};
function slide(k, v) {
  if (S) S[k] = v; const t = throttled[k] = throttled[k] || { last: 0, timer: 0 };
  const go = () => { t.last = performance.now(); send({ t: 'set', k, v: S[k] }); };
  clearTimeout(t.timer); const wait = 50 - (performance.now() - t.last); if (wait <= 0) go(); else t.timer = setTimeout(go, wait);
}

/* ---------- pairing ---------- */
function connect(c) {
  code = c; hostGone = false; relay = 'connecting'; S = null;
  if (link) link.close();
  link = Link(code, 'remote', onMessage, st => {
    relay = st;
    if (st === 'relay') { try { if (!EMBEDDED) localStorage.setItem(KEY, code); } catch (e) {} flush(); send({ t: 'hello' }); }
    if (st === 'nohost' && !S && EMBEDDED && c !== HOME) { forget(c); awayMsg = `No screen is showing ${c.slice(0, 3)} ${c.slice(3)} right now. Is the app open there? Check the code at the top of its menu.`; controlHere(); return; }
    if (st === 'nohost' && !S) { link.close(); link = null; pairing('No TV is showing that code right now.'); return; }
    renderStatus();
  });
  send({ t: 'hello', local: true });     // a TV page in the same browser answers at once
  render();
}
function onMessage(m) {
  if (m.t === 'state') {
    const first = !S, key = JSON.stringify([m.s, m.now, m.tier, m.app]), same = key === lastKey; lastKey = key;
    S = Object.assign({}, DEFAULTS, m.s); now = m.now || {}; info = { tier: m.tier, fps: m.fps, hand: m.hand, app: m.app, mirror: m.mirror };
    // the menu reopened while this screen is still playing on another one: show "Both" again
    if (EMBEDDED && code === HOME && m.mirror && !link2) controlBoth(m.mirror, true); hostGone = false;
    // the TV sends the theremin's status every second: then only that line changes, so an open menu stays open
    if (same && !first) { const el = document.getElementById('hand-status'); if (el) el.replaceWith(handStatusEl()); return; }
    if (first || !dragging) render();
  }
  else if (m.t === 'hostgone') { hostGone = true; if (m.final) { S = null; pairing('The TV page was closed.'); } else renderStatus(); }
  else if (m.t === 'hostback') { hostGone = false; send({ t: 'hello' }); renderStatus(); }
  else if (m.t === 'fileDone') { if (upload) { upload.done++; if (upload.done >= upload.total) upload = null; render(); } }
}
function pairing(msg) {
  app.replaceChildren(h('div', { class: 'pair' },
    switchBtn(), h('h1', {}, 'Rubens Tube'),
    h('p', {}, msg || 'Enter the six-digit code shown in the corner of the TV.'),
    h('form', { onsubmit: e => { e.preventDefault(); const v = e.target.elements.code.value.replace(/\D/g, ''); if (v.length === 6) connect(v); } },
      h('input', { name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 7, placeholder: '000 000', 'aria-label': 'Pairing code', value: code }),
      h('button', { type: 'submit' }, 'Connect')),
    EMBEDDED ? null : h('p', { style: 'margin-top:26px' }, 'Or make this device the TV: ', h('a', { href: 'index.html', style: 'color:var(--fire2)' }, 'show the flames here'), '.')));
  document.querySelector('nav')?.remove();
}

/* ---------- between the remote and the flames ---------- */
// As the panel over the flames: close the panel; the flames never stopped. On its own: this device
// becomes the TV (in the installed app it stays in the same app window).
function switchBtn() {
  return EMBEDDED
    ? h('button', { class: 'switch', onclick: () => parent.postMessage({ t: 'closeRemote' }, location.origin) }, '✕ Close menu')
    : h('a', { class: 'switch', href: 'index.html', onclick: () => { if (link) { send({ t: 'bye' }); link.close(); link = null; } } }, 'Show the flames on this device ›');
}
addEventListener('keydown', e => { if (EMBEDDED && e.key === 'Escape') parent.postMessage({ t: 'closeRemote' }, location.origin); });

/* ---------- pieces ---------- */
const seg = (list, cur, pick) => h('div', { class: 'seg' }, list.map(o => h('button', { class: o.id === cur ? 'on' : '', 'aria-pressed': o.id === cur, onclick: () => pick(o.id) }, o.name)));
const toggle = (label, on, pick) => h('button', { class: on ? 'on' : '', 'aria-pressed': on, onclick: () => pick(!on) }, label);
let dragging = false;
function range(label, k, min, max, step, fmt, map) {
  const val = h('em', {}, fmt(S[k]));
  let wrap = null;
  const fill = x => { const p = Math.max(0, Math.min(100, (x - min) / (max - min) * 100)) + '%'; inp.style.setProperty('--p', p); if (wrap) wrap.style.setProperty('--p', p); };
  const inp = h('input', { type: 'range', min, max, step, value: map ? map.to(S[k]) : S[k], 'aria-label': label,
    oninput: e => { dragging = true; fill(+e.target.value); const v = map ? map.from(+e.target.value) : +e.target.value; slide(k, v); val.textContent = fmt(v); },
    onchange: () => { dragging = false; } });
  if (k === 'volume') wrap = h('div', { class: 'wedge' }, inp);
  fill(+inp.value);
  return [h('div', { class: 'field' }, h('b', {}, label), val), wrap || inp];
}
const select = (label, list, cur, pick) => [h('div', { class: 'field' }, h('b', {}, label)), h('select', { 'aria-label': label, onchange: e => pick(e.target.value) }, list.map(o => h('option', { value: o.id, selected: String(o.id) === String(cur) }, o.name)))];
const tiles = (kind, list, cur, pick) => h('div', { class: 'tiles' }, list.map(o => {
  const c = h('canvas', { width: 160, height: 100, 'data-kind': kind, 'data-id': o.id });
  return h('button', { class: 'tile' + (o.id === cur ? ' on' : ''), 'aria-pressed': o.id === cur, onclick: () => pick(o.id) }, c, h('span', {}, o.name));
}));

/* ---------- the theremin's status, in words ---------- */
function handStatusEl() {
  const t = info.hand;
  let text = '', bad = false;
  if (!S.theremin) text = 'Theremin is off.';
  else if (!t) text = 'Waiting for the TV…';
  else if (t.status === 'camera') { text = 'The TV computer is asking for the camera: click Allow there.'; bad = true; }
  else if (t.status === 'camera-blocked' || t.status === 'model-failed') { text = t.error; bad = true; }
  else if (t.status === 'model') text = 'Loading the hand model…';
  else if (t.status === 'phone-waiting') { text = 'Waiting for this phone: tap "Start hand tracking" below.'; bad = true; }
  else if (t.status !== 'tracking') text = 'Starting the camera…';
  else if (t.cam === 'back camera') { text = 'The TV device opened its back camera, and no front camera was found.'; bad = true; }
  else if (!t.hands) { text = 'Camera is on, but no hands are seen. Step closer and face your palms to the camera.'; bad = true; }
  else if (!t.active) text = `${t.hands} hand${t.hands > 1 ? 's' : ''} seen. Raise both hands and hold for a second to start.`;
  else if (t.playing) text = `Playing ${t.freq} Hz at ${t.vol}% volume.`;
  else text = `${t.hands} hand${t.hands > 1 ? 's' : ''} seen. Bring in your right hand for pitch.`;
  if (t && t.status === 'tracking' && t.cam === 'front camera' && S.camera === 'webcam') text = 'Using the front camera. ' + text;
  if (t && S.theremin && !t.audio) { text += HERE() ? ' Sound is off: tap ▶ on the Playing tab, or tap the flames.' : ' Sound is blocked: tap the screen of the phone you are casting from, or press a key on the TV computer.'; bad = true; }
  return h('p', { id: 'hand-status', class: 'note', style: 'margin-top:10px;' + (bad ? 'color:#ff9b7a' : '') }, text);
}

/* ---------- the five sections ---------- */
function playSection() {
  const src = S.source, out = [h('h2', {}, 'Now playing')];
  const title = src === 'files' ? (now.title || 'No music yet') : SOURCES.find(s => s.id === src).name;
  out.push(h('div', { class: 'title' }, title));
  out.push(h('div', { class: 'row' },
    h('button', { 'aria-label': 'Previous', disabled: src !== 'files', onclick: () => send({ t: 'cmd', op: 'prev' }) }, '‹'),
    // Until the TV computer has had a key press, nothing can sound there: show Play, and send "play".
    h('button', { class: 'play', 'aria-label': S.playing && now.running !== false ? 'Pause' : 'Play', onclick: () => set('playing', now.running === false ? true : !S.playing) }, S.playing && now.running !== false ? '❙❙' : '▶'),
    h('button', { 'aria-label': 'Next', disabled: src !== 'files', onclick: () => send({ t: 'cmd', op: 'next' }) }, '›'),
    h('span', { class: 'grow' }), toggle('Shuffle', S.shuffle, v => set('shuffle', v))));
  if (now.running === false && HERE()) out.push(h('p', { class: 'note' }, 'Tap ▶ to start the sound.'));
  else if (now.running === false) out.push(h('p', { class: 'note' }, 'Sound is off on the TV. Browsers only start sound after a tap on the device that runs the tube page: tap the screen of the phone you are casting from (or press a key on a computer). This remote cannot start it. Tap ▶ here, then tap that screen once.'));
  out.push(range('Volume', 'volume', 0, 1, 0.01, v => Math.round(v * 100) + '%'));
  out.push(h('h2', {}, 'Source'), seg(SOURCES, src, v => set('source', v)));
  if (src === 'tone') {
    out.push(h('h2', {}, 'Tone'), seg(TONES, S.toneMode, v => set('toneMode', v)));
    if (S.toneMode !== 'sweep') {
      out.push(range('Pitch', 'toneFreq', 0, 1, 0.001, v => v.toFixed(1) + ' Hz', { to: v => Math.log(v / 40) / Math.log(20), from: x => Math.round(40 * Math.pow(20, x) * 10) / 10 }));
      const f1 = 258 / (2 * S.tubeLength);
      out.push(h('p', { class: 'note' }, 'Resonances of this tube:'), h('div', { class: 'seg' }, [2, 3, 4, 5, 6, 8].map(n => h('button', { class: Math.abs(S.toneFreq - n * f1) < 0.3 ? 'on' : '', onclick: () => set('toneFreq', Math.round(n * f1 * 10) / 10) }, `${(n * f1).toFixed(0)} Hz · ${n} peaks`))));
    }
  }
  if (src === 'mic') out.push(h('p', { class: 'note' }, now.live ? 'The tube is listening to the room.' : 'Allow the microphone on the TV computer when it asks.'));
  if (src === 'tab') out.push(h('p', { class: 'note' }, now.live ? 'The tube is listening to the shared tab.' : 'Press any key on the TV computer, then choose the tab or screen to share and tick "share audio".'));
  if (src === 'none') out.push(h('p', { class: 'note' }, 'The tube waits for the theremin.'));
  if (src === 'files' || (now.tracks || []).length) {
    out.push(h('h2', {}, 'Queue'));
    out.push(h('ul', { class: 'tracks' }, (now.tracks || []).map((t, i) => h('li', {},
      h('button', { class: 'name' + (src === 'files' && i === now.index ? ' cur' : ''), onclick: () => send({ t: 'cmd', op: 'playTrack', id: t.id }) }, t.name.replace(/\.[a-z0-9]+$/i, '')),
      h('button', { class: 'x', 'aria-label': 'Remove ' + t.name, onclick: () => send({ t: 'cmd', op: 'remove', id: t.id }) }, '×')))));
  }
  const pick = h('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.aac,.flac,.wav', multiple: true, class: 'hide', onchange: e => sendFiles([...e.target.files]) });
  out.push(h('h2', {}, 'From this phone'), pick, h('button', { disabled: !!upload, onclick: () => pick.click() }, upload ? `Sending ${upload.name}…` : 'Send music files to the TV'));
  if (upload) out.push(h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': Math.round(upload.frac * 100) }, h('i', { style: `width:${Math.round(upload.frac * 100)}%` })));
  return out;
}
function sceneSection() {
  const rec = SCENES.find(s => s.id === S.scene);
  return [h('h2', {}, 'Scene'), tiles('scene', SCENES, S.scene, v => set('scene', v)),
    h('p', { class: 'note' }, `Recommended with ${rec.name}: ${LAYOUTS.find(l => l.id === rec.layout).name}, ${COLORS.find(c => c.id === rec.color).name.toLowerCase()} flames.`),
    h('button', { style: 'margin-top:10px', onclick: () => { send({ t: 'cmd', op: 'recommended' }); } }, 'Use the recommended pairing'),
    h('h2', {}, 'Layout'), tiles('layout', LAYOUTS, S.layout, v => set('layout', v)),
    h('h2', {}, 'Flame color'), tiles('color', COLORS, S.color, v => set('color', v))];
}
function thereminSection() {
  const low = [{ id: 36, name: 'C2' }, { id: 48, name: 'C3' }, { id: 60, name: 'C4' }], oct = [2, 3, 4].map(n => ({ id: n, name: n + ' octaves' }));
  const out = [h('h2', {}, 'Theremin'), h('div', { class: 'row' }, toggle(S.theremin ? 'Theremin is on' : 'Theremin is off', S.theremin, v => set('theremin', v)), toggle('Left-handed', S.lefty, v => set('lefty', v))),
    h('p', { class: 'note' }, 'It plays as soon as it sees your hands: right hand for pitch, left hand for volume, a fist to mute. Two fists held for a second to stop; raise both hands for a second to start again.'),
    handStatusEl(),
    h('div', { class: 'row', style: 'margin-top:12px' }, toggle(S.handPreview ? 'Hand preview on TV: on' : 'Hand preview on TV: off', S.handPreview, v => set('handPreview', v))),
    h('p', { class: 'note' }, 'Shows what the camera sees, which hand plays pitch and which plays volume, and what is going wrong. H on the TV keyboard does the same.'),
    select('Camera', HERE()
      ? [{ id: 'webcam', name: 'Front camera of this device' }, { id: 'phone', name: 'Front camera of a second phone, on a stand (open the remote on it)' }]
      : [{ id: 'webcam', name: 'Front camera of the TV device (the phone you cast from, or the computer)' }, { id: 'phone', name: 'Front camera of this phone, on a stand' }], S.camera, v => { set('camera', v); if (v !== 'phone') stopCamera(); })];
  if (S.camera === 'phone' && !HERE()) out.push(h('button', { style: 'margin-top:10px', class: tracker ? 'on' : '', onclick: () => tracker ? stopCamera() : startCamera() }, tracker ? `Tracking hands with this phone's ${tracker.cameraLabel || 'front camera'}. Tap to stop.` : 'Start hand tracking on this phone'),
    h('p', { class: 'note' }, 'Only hand positions are sent, never video. The trip through the relay adds some delay.'));
  out.push(select('Voice', VOICES, S.voice, v => set('voice', v)), select('Lowest note', low, S.rangeLow, v => set('rangeLow', +v)), select('Range', oct, S.rangeOctaves, v => set('rangeOctaves', +v)),
    select('Scale snap', SNAPS, S.snap, v => set('snap', v)),
    h('p', { class: 'note' }, S.snap === 'tube'
      ? 'The pitch steps from one tube resonance to the next, so every note makes a full standing wave. Moving your pitch hand slowly up and down walks through them: 2 peaks, 3 peaks, 4 peaks…'
      : 'The flames only dance hard when the note hits one of the tube\'s resonances. For the biggest reaction, choose "Tube resonances" here, and keep your volume hand high.'),
    select('Reverb room', ROOMS, S.room, v => set('room', v)));
  return out;
}
function physicsSection() {
  return [h('h2', {}, 'Physics'), seg([{ id: 'pure', name: 'Pure physics' }, { id: 'expressive', name: 'Expressive' }], S.physics, v => set('physics', v)),
    h('p', { class: 'note' }, S.physics === 'pure' ? 'The tube responds exactly as a real one would. Some songs barely move it.' : 'The tube slowly retunes toward the song, so patterns stay vivid.'),
    range('Tube length', 'tubeLength', 1, 4, 0.05, v => v.toFixed(2) + ' m'), range('Gas flow', 'gas', 0.3, 1.8, 0.01, v => Math.round(v * 100) + '%')];
}
function displaySection() {
  const mins = [0, 5, 10, 20, 30, 60].map(m => ({ id: m, name: m ? `Every ${m} minutes` : 'Off' }));
  return [h('h2', {}, 'Display'), select('Quality', TIERS, S.tier, v => set('tier', v)),
    h('p', { class: 'note' }, info.tier ? `Running at the ${TIERS.find(t => t.id === info.tier).name} tier.` : ''),
    select('Gallery mode', mins, S.galleryMinutes, v => set('galleryMinutes', +v)),
    h('div', { class: 'row', style: 'margin-top:18px' }, toggle('Idle dimming', S.idleDim, v => set('idleDim', v)), toggle('Camera motion', S.cameraMotion, v => set('cameraMotion', v))),
    ...appSection(),
    ...(EMBEDDED ? phoneRemoteSection() : [h('h2', {}, 'This remote'), h('button', { onclick: () => { try { localStorage.removeItem(KEY); } catch (e) {} if (link) { send({ t: 'bye' }); link.close(); link = null; } S = null; code = ''; pairing(); } }, 'Pair with a different TV')])];
}
// In the menu: control another screen running the app, by the code in its own menu. This screen's
// flames keep going; the menu switches back with one tap.
function controlThere(c) { stopBoth(); send({ t: 'bye' }); awayMsg = ''; remember(c); connect(c); }
function controlHere() {
  // also ends a "Both" this menu has not picked up yet (the screen reports it in its state)
  if (!link2 && code === HOME && info.mirror) send({ t: 'cmd', op: 'mirrorStop' });
  stopBoth(); if (code !== HOME) { send({ t: 'bye' }); connect(HOME); } else render();
}
// Both: this screen stays the one the menu shows; the other gets the same settings and commands,
// and this screen's theremin notes (see mirrorTo in src/tv/main.js).
function controlBoth(c, resume) {
  if (code !== HOME) { send({ t: 'bye' }); connect(HOME); }
  if (!resume) stopBoth(); bothWith = c; both2 = 'connecting'; awayMsg = ''; remember(c);
  link2 = Link(c, 'remote', m => {
    if (m.t !== 'state' || both2 === 'up') return;
    both2 = 'up';
    // make the other screen look and tune like this one, so the same notes make the same flames
    if (!resume && S) for (const k of BOTH_COPY) if (k in S && JSON.stringify(S[k]) !== JSON.stringify((m.s || {})[k])) link2.send({ t: 'set', k, v: S[k] });
    render();
  }, st => {
    if (st === 'nohost' && both2 !== 'up') { const gone = bothWith; stopBoth(); forget(gone); awayMsg = `No screen is showing ${fmt(gone)} right now. Is the app open there? Check the code at the top of its menu.`; render(); }
    else if (st === 'relay') link2.send({ t: 'hello' });
  });
  link2.send({ t: 'hello' });
  if (!resume) send({ t: 'cmd', op: 'mirrorTo', code: c });
  render();
}
function stopBoth() {
  if (!link2) return;
  send({ t: 'cmd', op: 'mirrorStop' });
  try { link2.send({ t: 'bye' }); link2.close(); } catch (e) {}
  link2 = null; bothWith = '';
}
// Other screens this menu has controlled, newest first, so switching back to one is a single tap.
const OTHERS_KEY = 'rubens-other-screens';
let adding = false;
const others = () => { try { return (JSON.parse(localStorage.getItem(OTHERS_KEY) || '[]') || []).filter(c => /^\d{6}$/.test(c) && c !== HOME); } catch (e) { return []; } };
function remember(c) { try { localStorage.setItem(OTHERS_KEY, JSON.stringify([c, ...others().filter(x => x !== c)].slice(0, 3))); } catch (e) {} }
function forget(c) { try { localStorage.setItem(OTHERS_KEY, JSON.stringify(others().filter(x => x !== c))); } catch (e) {} }
const fmt = c => c.slice(0, 3) + ' ' + c.slice(3);
// The switcher at the top of the menu: which screen this menu controls.
function switcher() {
  const list = others(); if (!HERE() && !list.includes(code)) list.unshift(code);
  const out = [h('div', { class: 'field', style: 'margin:0 0 8px' }, h('b', {}, 'Controlling'), h('em', {}, 'This screen’s code: ' + fmt(HOME))),
    h('div', { class: 'seg' },
      h('button', { class: HERE() && !link2 ? 'on' : '', 'aria-pressed': HERE() && !link2, onclick: () => { adding = false; controlHere(); } }, 'This screen'),
      ...list.map(c => h('button', { class: code === c ? 'on' : '', 'aria-pressed': code === c, onclick: () => { adding = false; if (code !== c) controlThere(c); } }, 'Screen ' + fmt(c))),
      // Both: this screen plus the other screen used most recently
      list.length ? h('button', { class: link2 ? 'on' : '', 'aria-pressed': !!link2, onclick: () => { adding = false; if (!link2) controlBoth(list[0]); } }, 'Both: this + ' + fmt(link2 ? bothWith : list[0])) : null,
      h('button', { class: adding ? 'on' : '', onclick: () => { adding = !adding; awayMsg = ''; render(); } }, '+ Another screen'))];
  if (awayMsg) out.push(h('p', { class: 'note', style: 'color:#ff9b7a' }, awayMsg));
  if (link2) out.push(h('p', { class: 'note' }, both2 === 'up'
    ? `${fmt(bothWith)} now looks and tunes like this screen. Every change goes to both, and the theremin played here also plays there. That screen needs one tap of its own before it can make sound.`
    : `Reaching ${fmt(bothWith)} through the relay…`));
  if (adding) out.push(
    h('p', { class: 'note' }, 'Enter the code shown at the top of the other screen’s menu (or in its corner):'),
    h('form', { class: 'row', style: 'margin-top:8px', onsubmit: e => { e.preventDefault(); const v = e.target.elements.other.value.replace(/\D/g, ''); if (v.length !== 6) return; if (v === HOME) { awayMsg = 'That is this screen’s own code.'; render(); return; } adding = false; controlThere(v); } },
      h('input', { name: 'other', inputmode: 'numeric', maxlength: 7, placeholder: '000 000', 'aria-label': 'Code of the other screen', autofocus: true, style: 'flex:1;min-width:0;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px 14px;font-size:20px;letter-spacing:0.2em' }),
      h('button', { type: 'submit' }, 'Control it')));
  return h('div', { class: 'switcher' }, out);
}
// In the menu: how to control this screen from another device.
function phoneRemoteSection() {
  const url = new URL('remote.html', location.href).href.replace(/^https?:\/\//, '');
  return [h('h2', {}, 'Control this screen from another device'),
    h('p', { class: 'note' }, 'From another screen running the app: open its Menu, tap "+ Another screen" and enter this code. From a phone: open this address and enter the code (or install it there as the Rubens Remote app):'),
    h('p', { style: 'margin-top:10px;font:500 15px/1.4 ui-monospace,monospace;color:var(--text);overflow-wrap:anywhere' }, url),
    h('p', { style: 'margin-top:6px;font:400 30px/1.2 ui-sans-serif,system-ui,sans-serif;letter-spacing:0.25em;color:var(--fire2)' }, HOME.slice(0, 3) + ' ' + HOME.slice(3))];
}
/* ---------- installed app: versions and updates (src/pwa/) ---------- */
// The panel over the flames shares the TV page's app, which already checks for updates.
const pwaApp = EMBEDDED ? { version: __APP_VERSION__, supported: false, ready: null, status: 'part of the Rubens Tube app' } : initUpdates({ name: 'Rubens Remote', busy: () => !!upload, onChange: () => { if (tab === 'display' && !dragging) render(); } });
function appSection() {
  const tv = info.app, out = [h('h2', {}, 'App version')];
  // The TV page: nobody sits at the TV, so its update is started from here.
  if (tv) {
    out.push(h('p', { class: 'note' }, `${HERE() ? 'This app' : 'TV'}: Rubens Tube v${tv.version}` + (tv.ready ? ` · v${tv.ready} is ready` : '') + (tv.status && !tv.ready ? ` · ${tv.status}` : '')));
    if (tv.ready && !HERE()) out.push(h('p', { class: 'note' }, 'Updating reloads the TV page. Afterwards, tap the screen of the phone you cast from once so sound can start again.'));
    if (tv.supported) out.push(h('div', { class: 'row', style: 'margin-top:10px' },
      tv.ready ? h('button', { class: 'on', onclick: () => send({ t: 'cmd', op: 'updateApp' }) }, HERE() ? 'Update now' : 'Update the TV') : h('button', { onclick: () => send({ t: 'cmd', op: 'checkApp' }) }, HERE() ? 'Check for updates' : 'Check the TV for updates')));
  }
  if (!EMBEDDED) out.push(h('p', { class: 'note', style: 'margin-top:14px' }, `This remote: Rubens Remote v${pwaApp.version}` + (pwaApp.status ? ` · ${pwaApp.status}` : '')));
  if (pwaApp.supported && !EMBEDDED) out.push(h('div', { class: 'row', style: 'margin-top:10px' },
    pwaApp.ready ? h('button', { class: 'on', onclick: () => pwaApp.apply() }, 'Update this remote') : h('button', { onclick: () => pwaApp.check(true) }, 'Check for updates')));
  return out;
}
const TABS = [['play', 'Playing', playSection], ['scene', 'Scene', sceneSection], ['theremin', 'Theremin', thereminSection], ['physics', 'Physics', physicsSection], ['display', 'Display', displaySection]];

function renderStatus() {
  const el = document.querySelector('.status'); if (!el) return;
  const up = S && !hostGone && (relay === 'relay' || HERE());     // the menu talks to its own page directly, never through the relay
  el.className = 'status' + (up ? ' on' : '') + (HERE() && !link2 ? ' hide' : '');
  const c = `${code.slice(0, 3)} ${code.slice(3)}`;
  el.lastChild.textContent = !S ? (EMBEDDED ? `Looking for screen ${c}…` : 'Looking for the TV…') : hostGone ? 'The TV went away. Waiting for it…' : up ? (link2 ? `Controlling both screens · this + ${fmt(bothWith)}` : EMBEDDED ? `Controlling another screen · ${c}` : `Connected · ${c}`) : 'Reconnecting… changes will be sent when it’s back';
}
function render() {
  if (!code) return pairing();
  const y = scrollY;
  const body = S ? TABS.find(t => t[0] === tab)[2]() : EMBEDDED ? [h('p', {}, HERE() ? 'Opening the menu…' : 'Reaching the other screen through the relay. It can take a few seconds to wake up.')] : [h('p', {}, 'The free relay can take a few seconds to wake up.'), h('button', { style: 'margin-top:20px', onclick: () => { if (link) link.close(); link = null; pairing(); } }, 'Enter a different code')];
  app.replaceChildren(switchBtn(), h('h1', {}, EMBEDDED ? 'Menu' : 'Rubens Tube'), h('div', { class: 'status' + (HERE() && !link2 ? ' hide' : '') }, h('i'), h('span', {}, '')),
    EMBEDDED && (S || !HERE()) ? switcher() : null, ...body.flat());     // shown once the screen has said what it is doing
  renderStatus();
  let nav = document.querySelector('nav'); if (!nav) { nav = h('nav', { 'aria-label': 'Sections' }); document.body.append(nav); }
  nav.replaceChildren(...TABS.map(([id, name]) => h('button', { class: id === tab ? 'on' : '', 'aria-current': id === tab ? 'page' : null, onclick: () => { tab = id; render(); scrollTo(0, 0); } }, name)));
  nav.classList.toggle('hide', !S);
  scrollTo(0, y);
}

/* ---------- music files from the phone: 1 MiB chunks through the relay, with a progress bar ---------- */
async function sendFiles(files) {
  if (!files.length || !link) return;
  upload = { name: files[0].name, frac: 0, done: 0, total: files.length }; render();
  for (const f of files) {
    const buf = new Uint8Array(await f.arrayBuffer()); let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    if (upload) upload.name = f.name;
    link.send({ t: 'file', id: 'f' + Date.now().toString(36), name: f.name, type: f.type, data: btoa(bin) }, { onProgress: (i, n) => { if (upload) { upload.frac = i / n; const b = document.querySelector('.bar i'); if (b) b.style.width = Math.round(upload.frac * 100) + '%'; } } });
  }
  setTimeout(() => { if (upload && link && !link.sending) { upload = null; render(); } }, 4000);     // same-browser links have nothing to wait for
}

/* ---------- this phone as the hand-tracking camera ---------- */
async function startCamera() {
  const { HandTracker } = await import('../hands/tracker.js');
  let last = 0;
  tracker = new HandTracker(hands => { const t = performance.now(); if (t - last < 33) return; last = t; send({ t: 'hands', hands }); });   // 30 a second, inside the relay's limit
  render();
  try { await tracker.start(); render(); } catch (e) { tracker = null; render(); }
}
function stopCamera() { if (tracker) { tracker.stop(); tracker = null; render(); } }

/* ---------- live preview tiles ---------- */
function animate(t) {
  requestAnimationFrame(animate);
  if (Math.floor(t / 66) === animate.f) return; animate.f = Math.floor(t / 66);
  for (const c of document.querySelectorAll('.tile canvas')) drawTile(c.getContext('2d'), c.dataset.kind, c.dataset.id, t / 1000, S);
}
requestAnimationFrame(animate);
// Closing the menu keeps "Both" going on the screen (its theremin keeps playing on the other one);
// only choosing "This screen" or another screen ends it.
addEventListener('pagehide', () => { if (link2) { try { link2.close(); } catch (e) {} link2 = null; } if (link) { send({ t: 'bye' }); link.close(); } });
if (code) connect(code); else pairing();
