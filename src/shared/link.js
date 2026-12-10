/* The link between the TV page (host) and phone remotes.
   Ported from Boxsmith's remote.js Link(): BroadcastChannel for windows in the same browser plus the
   relay WebSocket, messages de-duplicated by id, reconnect with backoff up to 15 seconds.
   Big messages go to the relay in 1 MiB chunk pieces ({t:'chunk',id,part,of,data}), paced by the
   socket's buffer, and are confirmed with a 'got' message. */
export const DEFAULT_RELAY = 'wss://marktheartist-rubens-tube-relay.hf.space/ws';
export const FALLBACK_RELAY = 'wss://marktheartist-boxsmith-relay.hf.space/ws';
const KEY = 'rubens-relay';

// ?relay=wss://.../ws overrides the relay address and is remembered.
export const relayOverride = () => {
  const q = new URLSearchParams(location.search).get('relay');
  if (q) { try { localStorage.setItem(KEY, q); } catch (e) {} return q; }
  try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; }
};

const LIMIT = 7.5 * 1024 * 1024;
const size = s => s.length;
export function splitMessage(msg, limit = LIMIT, chunkId) {
  const text = JSON.stringify(msg);
  if (size(text) <= limit) return [msg];
  const out = [];
  const id = chunkId || msg.id || ('m' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  const room = limit - 512, n = Math.ceil(size(text) / room);
  for (let k = 0; k < n; k++) out.push({ t: 'chunk', id, kind: msg.t, part: k + 1, of: n, data: text.slice(k * room, (k + 1) * room) });
  return out;
}
// Collects chunk pieces. Returns the whole message once every piece has arrived, else null.
export function joinParts(store, msg) {
  if (!msg || msg.t !== 'chunk') return msg;
  const slot = store[msg.id] = store[msg.id] || { of: msg.of, parts: [] };
  slot.parts[msg.part - 1] = msg.data;
  if (slot.parts.filter(p => p !== undefined).length < slot.of) return null;
  delete store[msg.id];
  try { return JSON.parse(slot.parts.join('')); } catch (e) { return null; }
}

const RELAY_PIECE = 1024 * 1024, RELAY_BUFFER = 2 * 1024 * 1024, PIECES_PER_SEC = 40;

export function Link(room, role, onMessage, onStatus) {
  const seen = [], me = Math.random().toString(36).slice(2), pieces = {}, wholeSeen = [];
  const outbox = [];   // big messages for the relay: {wid, texts, i, onProgress, bytes, sent}
  const unacked = [];  // big messages fully handed to the socket but not yet confirmed
  let joinedOnce = false;
  let tokens = PIECES_PER_SEC, lastTok = performance.now(), pumpTimer = 0;
  let bc = null, ws = null, closed = false, retry = 0, timer = null, relayState = 'connecting';
  const override = relayOverride();
  // The Rubens Tube Space first; if it never answers, the Boxsmith Space works unchanged as a fallback.
  const relayURL = () => override || (!joinedOnce && retry >= 3 && retry % 2 === 1 ? FALLBACK_RELAY : DEFAULT_RELAY);
  const deliver = msg => {
    if (!msg || msg.from === role || msg.src === me) return;
    if (msg.mid) { if (seen.includes(msg.mid)) return; seen.push(msg.mid); if (seen.length > 500) seen.shift(); }   // same packet by both routes
    const whole = joinParts(pieces, msg);                                                                          // big messages arrive in chunks
    if (!whole) { if (msg.t === 'chunk') onMessage({ t: 'progress', kind: msg.kind, part: msg.part, of: msg.of }); return; }
    if (whole.t === 'got') { const i = unacked.findIndex(m => m.wid === whole.wid); if (i >= 0) unacked.splice(i, 1); return; }   // the other side has it all
    if (whole.wid) {
      const k = whole.wid + '#' + (whole.part || '');
      if (!whole.part || whole.part === whole.of) sendNow({ t: 'got', wid: whole.wid });   // confirm (also for repeats)
      if (wholeSeen.includes(k)) return; wholeSeen.push(k); if (wholeSeen.length > 400) wholeSeen.shift();
    }
    onMessage(whole);
  };
  try { bc = new BroadcastChannel('rubens-remote-' + room); bc.onmessage = e => deliver(e.data); } catch (e) {}
  const status = s => { relayState = s; onStatus(s); };
  const open = () => {
    if (closed) return;
    let sock;
    try { sock = new WebSocket(relayURL()); } catch (e) { status('offline'); return; }
    ws = sock;
    sock.onopen = () => { retry = 0; sock.send(JSON.stringify({ t: 'join', room, role })); for (const m of outbox) { m.i = 0; m.sent = 0; } pump(); };
    sock.onmessage = e => {
      let msg; try { msg = JSON.parse(e.data); } catch (err) { return; }
      if (msg.t === 'joined') {
        status('relay'); if (role === 'host') onMessage({ t: 'peers', remotes: msg.remotes });
        // back after a drop: anything big that wasn't confirmed in the last 5 minutes goes again
        if (joinedOnce) { const now = Date.now(); for (const m of unacked.splice(0)) if (now - m.doneAt < 300000 && !outbox.some(o => o.wid === m.wid)) outbox.push(Object.assign(m, { i: 0, sent: 0 })); }
        joinedOnce = true; pump(); return;
      }
      if (msg.t === 'nohost') { status('nohost'); return; }
      if (msg.t === 'error' && msg.code) { onMessage({ t: 'relayError', code: msg.code, text: msg.msg || msg.code }); return; }   // a message was refused; the link is fine
      if (msg.t === 'error') { status('error:' + msg.msg); closed = role === 'host'; return; }
      if (msg.t === 'hostgone' || msg.t === 'hostback' || msg.t === 'peers') { onMessage(msg); return; }
      deliver(msg);
    };
    sock.onclose = () => {
      if (ws === sock) ws = null;
      if (closed) return;
      if (relayState !== 'nohost') status('offline');
      clearTimeout(timer);
      timer = setTimeout(open, Math.min(15000, 1500 * 2 ** retry++));   // the free Space may be waking up
    };
    sock.onerror = () => {};
  };
  open();
  let n = 0;
  const stamp = p => Object.assign({}, p, { mid: me + '.' + (n++), src: me, from: role });
  function pump() {
    clearTimeout(pumpTimer);
    while (outbox.length && ws && ws.readyState === 1 && relayState === 'relay') {
      const now = performance.now(); tokens = Math.min(PIECES_PER_SEC, tokens + (now - lastTok) / 1000 * PIECES_PER_SEC); lastTok = now;
      if (ws.bufferedAmount > RELAY_BUFFER || tokens < 1) break;
      const m = outbox[0], text = m.texts[m.i++]; tokens--;
      ws.send(text); m.sent += text.length;
      if (m.onProgress) m.onProgress(m.i, m.texts.length, m.sent, m.bytes);
      if (m.i >= m.texts.length) { outbox.shift(); m.doneAt = Date.now(); unacked.push(m); if (unacked.length > 8) unacked.shift(); }
    }
    if (outbox.length) pumpTimer = setTimeout(pump, 25);
  }
  function sendNow(obj) { const m = stamp(obj); if (bc) bc.postMessage(m); if (ws && ws.readyState === 1 && relayState === 'relay') ws.send(JSON.stringify(m)); }
  return {
    // opts.onProgress(piecesSent, pieces, bytesSent, bytes) for a big message going to the relay
    send(obj, opts = {}) {
      const big = JSON.stringify(obj).length > RELAY_PIECE;
      if (big) obj = Object.assign({}, obj, { wid: me + '.w' + (n++) });
      if (bc) for (const p of splitMessage(obj)) bc.postMessage(stamp(p));   // same browser: no pacing needed
      if (!big) { if (ws && ws.readyState === 1 && relayState === 'relay') ws.send(JSON.stringify(stamp(obj))); return; }
      // the relay copy is cut separately, with its own chunk id
      const parts = splitMessage(obj, RELAY_PIECE, (obj.id || 'm') + '~r' + me + (n++)).map(p => JSON.stringify(stamp(p)));
      outbox.push({ wid: obj.wid, texts: parts, i: 0, sent: 0, bytes: parts.reduce((a, t) => a + t.length, 0), onProgress: opts.onProgress });
      pump();
    },
    get sending() { return outbox.length || unacked.length ? { queued: outbox.length, pieces: outbox[0] ? outbox[0].texts.length : 0, sent: outbox[0] ? outbox[0].i : 0, unconfirmed: unacked.length } : null; },
    close() { closed = true; clearTimeout(timer); if (bc) bc.close(); if (ws) ws.close(); },
    get relay() { return relayState; }
  };
}
