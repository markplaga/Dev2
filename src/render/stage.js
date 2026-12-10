/* The renderer: HDR worlds, slow cross-dissolves between looks, and cinematic finishing
   (heat shimmer, shallow depth of field, bloom, filmic tone mapping, film grain, vignette). */
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { World } from './world.js';
import { TIER_ORDER } from '../shared/state.js';

export const TIERS = {
  cinema: { height: 2160, steps: 44, fine: true, msaa: 4, dof: true, shadows: true, holes: 120, bloom: 0.55 },
  high: { height: 1080, steps: 34, fine: true, msaa: 4, dof: true, shadows: true, holes: 96, bloom: 0.55 },
  standard: { height: 720, steps: 24, fine: false, msaa: 2, dof: false, shadows: false, holes: 80, bloom: 0.5 },
  tv: { height: 540, steps: 14, fine: false, msaa: 0, dof: false, shadows: false, holes: 60, bloom: 0.45 }   // simplified flames
};

const QUAD_VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
const LENS_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tA, tB, tDepth;
uniform float uMix, uTime, uNear, uFar, uFocus, uAperture, uDof, uBeat;
uniform vec2 uRes;
uniform vec4 uSeg[3]; uniform vec2 uUp[3]; uniform float uLevel[3];
float hash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.23, 0.37)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec3 scene(vec2 uv) { vec3 a = texture2D(tA, uv).rgb; if (uMix > 0.001) a = mix(a, texture2D(tB, uv).rgb, uMix); return a; }
float lin(float d) { float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
float coc(vec2 uv) { float z = lin(texture2D(tDepth, uv).x); return clamp(abs(z - uFocus) / max(z, 0.01) * uAperture, 0.0, 1.0); }
void main() {
  vec2 uv = vUv;
  // heat shimmer: the air above the flames bends the background, most where they are tallest
  float s = 0.0;
  for (int k = 0; k < 3; k++) {
    if (uLevel[k] <= 0.0) continue;
    vec2 a = uSeg[k].xy, ab = uSeg[k].zw - a, up = uUp[k], r = uv - a;
    float det = ab.x * up.y - ab.y * up.x; if (abs(det) < 1e-7) continue;
    float along = (r.x * up.y - r.y * up.x) / det, h = (ab.x * r.y - ab.y * r.x) / det;
    s += smoothstep(-0.04, 0.03, along) * smoothstep(1.04, 0.97, along) * smoothstep(0.05, 0.4, h) * exp(-h / (0.9 + 0.8 * uLevel[k])) * min(uLevel[k], 2.5);
  }
  if (s > 0.002) {
    vec3 q = vec3(uv * vec2(90.0, 46.0) - vec2(0.0, uTime * 1.5), uTime * 0.6);
    uv += (vec2(noise(q), noise(q + 19.0)) - 0.5) * s * 0.0042 * (1.0 + 1.2 * uBeat);
  }
  vec3 col = scene(uv);
  if (uDof > 0.0) {
    float R = uRes.y / 1080.0 * 11.0, c = coc(uv) * R;
    if (c > 0.7) {
      float wsum = 1.0; float ang = hash(vec3(gl_FragCoord.xy, uTime)) * 6.2831;
      for (int i = 1; i <= 14; i++) {
        float rr = sqrt(float(i) / 14.0) * c; ang += 2.39996;
        vec2 o = vec2(cos(ang), sin(ang)) * rr / uRes;
        float w = clamp(coc(uv + o) * R - rr + 1.5, 0.0, 1.0);
        col += scene(uv + o) * w; wsum += w;
      }
      col /= wsum;
    }
  }
  gl_FragColor = vec4(col, 1.0);
}`;
const FINAL_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tDiffuse; uniform float uExposure, uFade, uTime, uAspect;
vec3 aces(vec3 x) {   // filmic tone mapping (ACES, Hill's fit)
  x = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * x;
  vec3 a = x * (x + 0.0245786) - 0.000090537, b = x * (0.983729 * x + 0.4329510) + 0.238081;
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * (a / b), 0.0, 1.0);
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb * uExposure;
  vec2 d = (vUv - 0.5) * vec2(uAspect / 1.7778, 1.0);
  c *= 1.0 - 0.42 * smoothstep(0.25, 0.95, length(d) * 1.25);            // vignette
  c = aces(c * 1.25);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  float g = hash(gl_FragCoord.xy + fract(uTime * 0.7) * 317.0) + hash(gl_FragCoord.yx + fract(uTime * 0.9) * 113.0) - 1.0;
  c += g * 0.016 * (1.0 - 0.5 * dot(c, vec3(0.333)));                    // fine film grain, which also hides banding in the dark
  gl_FragColor = vec4(c * uFade, 1.0);
}`;

function pickTier() {
  const ua = navigator.userAgent;
  if (/SmartTV|SMART-TV|Tizen|Web0S|webOS|BRAVIA|AppleTV|CrKey|AFT|GoogleTV|HbbTV/i.test(ua)) return 'tv';
  let gpu = '';
  try { const c = document.createElement('canvas').getContext('webgl2'); const e = c.getExtension('WEBGL_debug_renderer_info'); gpu = e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; } catch (e) {}
  if (/SwiftShader|llvmpipe|Software/i.test(gpu)) return 'tv';
  if (/Apple M\d|RTX|RX\s?[5-9]\d{3}|GTX 1[06-9]|GTX 16|Arc\(TM\) A[5-9]/i.test(gpu)) return 'cinema';
  if (/Iris\(R\) Xe|Iris Xe|Radeon\(TM\) Graphics|Radeon Graphics|Apple GPU|GTX|Arc/i.test(gpu)) return 'high';
  if (/Android|iPhone|iPad/i.test(ua)) return 'standard';
  return 'standard';
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    r.setPixelRatio(1); r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.autoClear = true;
    this.autoTier = pickTier(); this.tierId = this.autoTier; this.tierMode = 'auto';
    this.quadGeo = new THREE.PlaneGeometry(2, 2); this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(this.quadGeo, null); this.quad.frustumCulled = false;
    this.lens = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT, fragmentShader: LENS_FRAG, depthTest: false, depthWrite: false,
      uniforms: {
        tA: { value: null }, tB: { value: null }, tDepth: { value: null }, uMix: { value: 0 }, uTime: { value: 0 }, uNear: { value: 0.05 }, uFar: { value: 80 }, uFocus: { value: 3 }, uAperture: { value: 0.4 }, uDof: { value: 1 }, uBeat: { value: 0 },
        uRes: { value: new THREE.Vector2(1920, 1080) }, uSeg: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uUp: { value: [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()] }, uLevel: { value: [0, 0, 0] }
      }
    });
    this.final = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: FINAL_FRAG, depthTest: false, depthWrite: false, uniforms: { tDiffuse: { value: null }, uExposure: { value: 1 }, uFade: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 16 / 9 } } });
    this.world = null; this.next = null; this.mix = 0; this.pending = null; this.look = null;
    this.fade = 0; this.started = false; this.time = 0; this.heights = null; this.simMode = '';
    this.x = { heights: null, gas: 1, beat: 0, bass: 0, pitch: 0, motion: true, rest: true };
    this.slow = 0; this.onSim = () => {}; this.onTier = () => {};
    this.shim = { seg: this.lens.uniforms.uSeg.value, up: this.lens.uniforms.uUp.value, level: this.lens.uniforms.uLevel.value };
    this.resize(); addEventListener('resize', () => this.resize());
  }
  get tier() { return TIERS[this.tierId]; }
  setTier(mode) {
    this.tierMode = mode; const id = mode === 'auto' ? this.autoTier : mode;
    if (id === this.tierId) return; this.tierId = id; this.resize();
    if (this.look) this.setLook(this.look, false, true);
    this.onTier(id);
  }
  resize() {
    const dpr = window.devicePixelRatio || 1, cw = Math.max(2, innerWidth), ch = Math.max(2, innerHeight), t = this.tier;
    const h = Math.round(Math.min(t.height, ch * dpr)), w = Math.round(h * cw / ch);
    this.w = w; this.h = h; this.aspect = cw / ch;
    this.renderer.setSize(w, h, false);
    const mk = (depth, samples) => {
      const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthBuffer: depth });
      if (depth) { rt.depthTexture = new THREE.DepthTexture(w, h); rt.depthTexture.type = THREE.UnsignedIntType; }
      return rt;
    };
    for (const k of ['rtA', 'rtB', 'rtLens']) if (this[k]) { this[k].depthTexture && this[k].depthTexture.dispose(); this[k].dispose(); }
    this.rtA = mk(true, t.msaa); this.rtB = mk(true, t.msaa); this.rtLens = mk(false, 0);
    if (this.bloom) this.bloom.dispose();
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), t.bloom, 0.62, 1.15);
    this.lens.uniforms.uRes.value.set(w, h); this.final.uniforms.uAspect.value = this.aspect;
    for (const wd of [this.world, this.next]) if (wd) wd.setAspect(this.aspect);
  }
  simConfig(look) {
    const mode = look.layout === 'table' ? 'table' : look.layout === 'stereo' ? 'stereo' : look.layout === 'organ' ? 'organ' : 'single';
    return { mode, holes: this.tier.holes };
  }
  // Every change of look is a slow cross-dissolve.
  setLook(look, immediate = false, force = false) {
    look = { scene: look.scene, layout: look.layout, color: look.color };
    if (!force && this.look && look.scene === this.look.scene && look.layout === this.look.layout) {     // only the gas changed: the flames change color in place
      if (look.color !== this.look.color) { this.look = look; this.colorMix = { from: (this.next || this.world).color, to: look.color, t: 0 }; (this.next || this.world).look = look; }
      return;
    }
    if (immediate && this.next) { this.next.dispose(); this.next = null; this.pending = null; this.colorMix = null; }
    if (this.next) { this.pending = look; return; }
    this.look = look;
    const w = new World(this.renderer, look, this.tier); w.setAspect(this.aspect);
    this.renderer.compile(w.scene, w.camera);
    const cfg = this.simConfig(look); this.simMode = cfg.mode; this.heights = null; this.onSim(cfg);
    if (!this.world || immediate) { if (this.world) this.world.dispose(); this.world = w; this.mix = 0; }
    else { this.next = w; this.mix = 0; }
  }
  feed(msg) { if (msg.mode === this.simMode) this.heights = msg.h; }
  frame(dt) {
    if (!this.world) return;
    dt = Math.min(dt, 0.1); this.time += dt;
    const x = this.x, r = this.renderer;
    // tier watchdog: frames over 20 ms for 5 seconds in a row drop one tier, quietly
    if (this.tierMode === 'auto' && this.started) {
      this.slow = dt > 0.02 && !document.hidden ? this.slow + dt : 0;
      const i = TIER_ORDER.indexOf(this.tierId);
      if (this.slow > 5 && i < TIER_ORDER.length - 1 && !this.next) { this.slow = 0; this.autoTier = TIER_ORDER[i + 1]; this.setTier('auto'); }
    }
    if (this.colorMix) this._blendColor(dt);
    const target = this.next || this.world;
    if (this.next) {
      this.mix += dt / 2.6;
      this.world.update(dt, Object.assign({}, x, { heights: null, rest: false }));
    }
    target.update(dt, Object.assign({}, x, { heights: this.heights, rest: !this.heights }));
    r.setRenderTarget(this.rtA); r.render(this.world.scene, this.world.camera);
    const L = this.lens.uniforms; let m = 0;
    if (this.next) {
      r.setRenderTarget(this.rtB); r.render(this.next.scene, this.next.camera);
      m = Math.min(1, this.mix); m = m * m * (3 - 2 * m);
    }
    const lead = m > 0.5 ? this.next : this.world;
    L.tA.value = this.rtA.texture; L.tB.value = this.rtB.texture; L.uMix.value = m; L.tDepth.value = (m > 0.5 ? this.rtB : this.rtA).depthTexture;
    L.uTime.value = this.time; L.uFocus.value = lead.focus; L.uAperture.value = lead.aperture; L.uDof.value = this.tier.dof ? 1 : 0; L.uBeat.value = x.beat;
    L.uNear.value = lead.camera.near; L.uFar.value = lead.camera.far;
    lead.shimmer(this.shim);
    this.quad.material = this.lens; r.setRenderTarget(this.rtLens); r.render(this.quad, this.quadCam);
    this.bloom.render(r, null, this.rtLens, dt, false);
    const F = this.final.uniforms; F.tDiffuse.value = this.rtLens.texture; F.uTime.value = this.time;
    const eA = this.world.S.exposure, eB = this.next ? this.next.S.exposure : eA; F.uExposure.value = eA + (eB - eA) * m;
    if (this.started) this.fade = Math.min(1, this.fade + dt / 3);     // startup fades up from black over 3 seconds
    F.uFade.value = this.fade * this.fade * (3 - 2 * this.fade);
    this.quad.material = this.final; r.setRenderTarget(null); r.render(this.quad, this.quadCam);
    this.started = true;
    if (this.next && this.mix >= 1) {
      this.world.dispose(); this.world = this.next; this.next = null; this.mix = 0;
      if (this.pending) { const p = this.pending; this.pending = null; this.setLook(p); }
    }
  }
  _blendColor(dt) {
    const c = this.colorMix, w = this.next || this.world; c.t = Math.min(1, c.t + dt / 2.5);
    w.setColor(c.to); const to = w.color, e = c.t * c.t * (3 - 2 * c.t), out = { blue: c.from.blue + (to.blue - c.from.blue) * e };
    for (const k of ['base', 'body', 'core', 'tip']) out[k] = c.from[k].map((v, i) => v + (to[k][i] - v) * e);
    if (c.t < 1) { w.color = out; if (c.to !== 'spectral') w.flames.forEach(f => { const u = f.uniforms; u.uBase.value.fromArray(out.base); u.uBody.value.fromArray(out.body); u.uCore.value.fromArray(out.core); u.uTip.value.fromArray(out.tip); u.uBlue.value = out.blue; }); }
    else this.colorMix = null;
  }
}
