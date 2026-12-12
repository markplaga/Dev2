/* Audio engine: mixes every source, plays it, measures it, and feeds the tube simulation.
   Every source, the theremin included, drives the same AudioWorklet waveguide. */
import workletUrl from './tube-worklet.js?worker&url';
import { Analysis } from './analysis.js';
import { ThereminSynth } from './theremin-synth.js';
import { Library } from './library.js';

export class AudioEngine {
  constructor() {
    this.ctx = null; this.ready = false; this.onHeights = null; this.onChange = () => {};
    this.source = 'tone'; this.playing = false; this.volume = 0.8; this.shuffle = false;
    this.toneMode = 'tone'; this.toneFreq = 215;
    this.tubeCfg = { mode: 'single', holes: 96, length: 2.4 };
    this.library = new Library(); this.tracks = []; this.index = 0; this.cur = null; this.nextUp = null; this.pauseAt = 0;
    this.buffers = new Map(); this.needGesture = [];
    this.analysis = null; this.theremin = null; this.live = {};
    this.library.list().then(t => { this.tracks = t; this.onChange(); });
  }

  // The browser only starts audio after a key press or click on the TV computer (or with autoplay allowed).
  async unlock() {
    if (!this.ctx) {
      // On an iPhone, web sound is silent while the ring/silent switch is set to silent unless the page
      // says it is media playback (Safari 17 and later).
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
      const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      // Phones stop the sound when casting starts, a call or another app takes the audio, or the screen
      // sleeps. Once sound has run, the browser lets the page start it again without a new tap, so try.
      ctx.onstatechange = () => {
        if (ctx.state === 'running') this.wasRunning = true;
        else if (this.wasRunning && ctx.state !== 'closed') setTimeout(() => { if (ctx.state !== 'running') ctx.resume().catch(() => {}); }, 400);
        this.onChange();
      };
      this.master = ctx.createGain(); this.master.gain.value = this.volume; this.master.connect(ctx.destination);
      this.musicBus = ctx.createGain(); this.musicBus.connect(this.master);
      this.tubeBus = ctx.createGain();
      this.musicBus.connect(this.tubeBus);
      this.liveBus = ctx.createGain(); this.liveBus.connect(this.tubeBus);
      this.analysis = new Analysis(ctx, this.tubeBus);
      this.theremin = new ThereminSynth(ctx, ctx.destination, this.tubeBus);
      try {
        await ctx.audioWorklet.addModule(workletUrl);
        this.node = new AudioWorkletNode(ctx, 'tube', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
        this.node.port.onmessage = e => { if (this.onHeights) this.onHeights(e.data); };
        this.tubeBus.connect(this.node);
        const sink = ctx.createGain(); sink.gain.value = 0; this.node.connect(sink); sink.connect(ctx.destination);
        this.node.port.postMessage(this.tubeCfg);
      } catch (err) { console.warn('Tube worklet failed to start', err); }
      this.ready = true;
    }
    if (this.ctx.state !== 'running') { try { await this.ctx.resume(); } catch (e) {} }
    if (this.ctx.state === 'running') {
      for (const fn of this.needGesture.splice(0)) fn();
      if (this.playing) this._apply();
    }
    return this.ctx.state === 'running';
  }
  get running() { return !!this.ctx && this.ctx.state === 'running'; }

  configureTube(cfg) { Object.assign(this.tubeCfg, cfg); if (this.node) this.node.port.postMessage(this.tubeCfg); }
  setLength(length) { this.tubeCfg.length = length; if (this.node) this.node.port.postMessage({ length }); }
  setSensitivity(sens) { if (this.node) this.node.port.postMessage({ sens }); }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03); }

  /* ---------- transport ---------- */
  setSource(id) {
    if (id === this.source) return;
    this._stopAll(); this.source = id; this._apply(); this.onChange();
  }
  play() { this.playing = true; this._apply(); this.onChange(); }
  pause() { this.playing = false; this._apply(); this.onChange(); }
  toggle() { this.playing ? this.pause() : this.play(); }
  next(dir = 1) {
    if (this.source !== 'files' || !this.tracks.length) return;
    this._stopFiles(false); this.pauseAt = 0;
    this.index = this._pick(dir);
    if (this.playing) this._startTrack(this.index, 0); this.onChange();
  }
  _pick(dir) {
    const n = this.tracks.length; if (!n) return 0;
    if (this.shuffle && n > 1) { let i; do { i = Math.floor(Math.random() * n); } while (i === this.index); return i; }
    return (this.index + dir + n) % n;
  }
  _apply() {
    if (!this.running) return;
    const on = this.playing;
    if (this.source === 'files') { if (on && !this.cur) this._startTrack(this.index, this.pauseAt); if (!on) this._stopFiles(true); }
    else if (this.source === 'tone') { on ? this._startTone() : this._stopTone(); }
    else if (this.source === 'mic') { on ? this._startLive('mic') : this._stopLive(); }
    else if (this.source === 'tab') { on ? this._startLive('tab') : this._stopLive(); }
  }
  _stopAll() { this._stopFiles(true); this._stopTone(); this._stopLive(); }

  /* ---------- music files: a queue with gapless playback ---------- */
  async addFiles(files) {
    for (const f of files) {
      if (!/^audio\//.test(f.type) && !/\.(mp3|m4a|aac|flac|wav|ogg)$/i.test(f.name || '')) continue;
      this.tracks.push(await this.library.add(f, f.name || 'Untitled'));
    }
    this.onChange();
  }
  async removeTrack(id) {
    const i = this.tracks.findIndex(t => t.id === id); if (i < 0) return;
    if (this.cur && this.cur.i === i) this._stopFiles(false);
    this.tracks.splice(i, 1); await this.library.remove(id);
    if (this.index >= this.tracks.length) this.index = 0;
    this.onChange();
  }
  async _decode(track) {
    if (this.buffers.has(track.id)) return this.buffers.get(track.id);
    const blob = await this.library.blob(track.id);
    const buf = await this.ctx.decodeAudioData(await blob.arrayBuffer());
    this.buffers.set(track.id, buf);
    while (this.buffers.size > 3) this.buffers.delete(this.buffers.keys().next().value);   // keep memory flat over long sessions
    return buf;
  }
  async _startTrack(i, offset) {
    const track = this.tracks[i]; if (!track) return;
    const token = this.token = {};
    let buf; try { buf = await this._decode(track); } catch (e) { console.warn('Could not decode', track.name); this.tracks.length > 1 && this.next(); return; }
    if (token !== this.token || !this.playing || this.source !== 'files') return;
    this.cur = this._schedule(buf, i, this.ctx.currentTime + 0.02, offset % buf.duration);
    this.index = i; this.onChange(); this._queueNext();
  }
  _schedule(buf, i, when, offset) {
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.connect(this.musicBus); src.start(when, offset);
    const item = { src, i, t0: when, offset, endsAt: when + buf.duration - offset };
    src.onended = () => {
      if (this.cur !== item) return;
      this.cur = this.nextUp; this.nextUp = null; this.pauseAt = 0;
      if (this.cur) { this.index = this.cur.i; this.onChange(); this._queueNext(); }
      else if (this.playing && this.tracks.length) { this.index = this._pick(1); this._startTrack(this.index, 0); }
    };
    return item;
  }
  // The next song is decoded early and scheduled on the audio clock at the exact end of this one.
  async _queueNext() {
    const cur = this.cur; if (!cur || this.tracks.length < 2) return;
    const i = this._pick(1);
    let buf; try { buf = await this._decode(this.tracks[i]); } catch (e) { return; }
    if (this.cur !== cur || this.nextUp || cur.endsAt < this.ctx.currentTime + 0.05) return;
    this.nextUp = this._schedule(buf, i, cur.endsAt, 0);
  }
  _stopFiles(remember) {
    this.token = {};
    if (this.cur && remember) this.pauseAt = Math.max(0, this.ctx.currentTime - this.cur.t0 + this.cur.offset);
    for (const it of [this.cur, this.nextUp]) if (it) { it.src.onended = null; try { it.src.stop(); } catch (e) {} it.src.disconnect(); }
    this.cur = this.nextUp = null;
  }

  /* ---------- tone generator: pure tones, slow sweeps and chords ---------- */
  setTone(mode, freq) {
    const modeChanged = mode && mode !== this.toneMode;
    if (mode) this.toneMode = mode; if (freq) this.toneFreq = freq;
    if (this.tone && !modeChanged && this.toneMode !== 'sweep') {
      // A new pitch glides on the running oscillators. Restarting them (as before) faded the tone to
      // silence and back on every step, so the standing wave never had time to build while tuning.
      const t = this.ctx.currentTime;
      this.tone.oscs.forEach((o, i) => o.frequency.setTargetAtTime(this.toneFreq * this.tone.ratios[i], t, 0.03));
    } else if (this.tone) { this._stopTone(); if (this.playing && this.source === 'tone') this._startTone(); }
    this.onChange();
  }
  _startTone() {
    if (this.tone) return;
    const ctx = this.ctx, g = ctx.createGain(); g.gain.value = 0; g.connect(this.musicBus);
    const ratios = this.toneMode === 'chord' ? [1, 1.5, 2.5] : [1];
    const oscs = ratios.map(r => { const o = ctx.createOscillator(); o.frequency.value = this.toneFreq * r; o.connect(g); o.start(); return o; });
    g.gain.setTargetAtTime(0.5 / Math.sqrt(ratios.length), ctx.currentTime, 0.08);
    let timer = 0;
    if (this.toneMode === 'sweep') {      // 50 Hz to 650 Hz and back, slowly enough to watch each resonance bloom
      const t0 = ctx.currentTime;
      timer = setInterval(() => {
        const ph = ((ctx.currentTime - t0) / 150) % 1, tri = ph < 0.5 ? ph * 2 : 2 - ph * 2;
        oscs[0].frequency.setTargetAtTime(50 * Math.pow(13, tri), ctx.currentTime, 0.1);
      }, 100);
    }
    this.tone = { g, oscs, timer, ratios };
  }
  _stopTone() {
    const t = this.tone; if (!t) return; this.tone = null; clearInterval(t.timer);
    t.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    setTimeout(() => { t.oscs.forEach(o => { o.stop(); o.disconnect(); }); t.g.disconnect(); }, 400);
  }

  /* ---------- room microphone, and browser tab or system audio ---------- */
  async _startLive(kind) {
    if (this.live.kind === kind) return;
    this._stopLive(); this.live = { kind };
    const open = async () => {
      try {
        const stream = kind === 'mic'
          ? await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
          : await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { suppressLocalAudioPlayback: false }, systemAudio: 'include' });
        if (this.live.kind !== kind) { stream.getTracks().forEach(t => t.stop()); return; }
        if (!stream.getAudioTracks().length) { stream.getTracks().forEach(t => t.stop()); throw new Error('no audio was shared'); }
        const node = this.ctx.createMediaStreamSource(stream);
        const gain = this.ctx.createGain(); gain.gain.value = kind === 'mic' ? 2.5 : 1;
        node.connect(gain); gain.connect(this.liveBus);     // heard by the tube only: the room already hears it
        this.live = { kind, stream, node, gain };
        stream.getAudioTracks()[0].onended = () => { if (this.live.stream === stream) { this._stopLive(); this.playing = false; this.onChange(); } };
      } catch (err) {
        // The share prompt needs a key press or click on the TV computer: try again on the next one.
        if (this.live.kind === kind && !this.live.stream) { this.live = {}; this.needGesture.push(() => { if (this.playing && this.source === kind) this._startLive(kind); }); }
      }
    };
    await open();
  }
  _stopLive() {
    const l = this.live; this.live = {};
    if (l.stream) { l.stream.getTracks().forEach(t => t.stop()); l.node.disconnect(); l.gain.disconnect(); }
  }

  /* ---------- what the remote shows ---------- */
  nowPlaying() {
    const t = this.tracks[this.index];
    return {
      source: this.source, playing: this.playing, running: this.running, volume: this.volume, shuffle: this.shuffle,
      title: this.source === 'files' ? (t ? t.name.replace(/\.[a-z0-9]+$/i, '') : '') : '',
      index: this.index, tracks: this.tracks.map(x => ({ id: x.id, name: x.name })),
      toneMode: this.toneMode, toneFreq: this.toneFreq,
      live: this.source === 'mic' || this.source === 'tab' ? !!this.live.stream : undefined
    };
  }
}
