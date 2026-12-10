/* Volumetric flames: one raymarched volume per tube (or per flame table), never flat sprites.
   Each hole's flame is a turbulent teardrop of animated 3D noise whose height comes from the tube
   simulation. Neighbors merge when tall, lean together in slow drafts, and tear off at the tip
   when driven hard. Color follows a blackbody-style ramp: blue base, bright core, orange body. */
import * as THREE from 'three';

export const REST_HEIGHT = 0.115;   // metres, a flame at rest with gas flow 1
export const MAX_HEIGHT = 0.44;

// linear RGB: base (at the hole), body, core, tip; blue = how far the blue base climbs
export const FLAME_COLORS = {
  propane: { base: [0.10, 0.28, 1.0], body: [1.0, 0.50, 0.10], core: [1.0, 0.86, 0.55], tip: [0.95, 0.22, 0.02], blue: 0.014 },
  natgas: { base: [0.06, 0.26, 1.0], body: [0.24, 0.42, 1.0], core: [0.45, 0.7, 1.0], tip: [0.85, 0.42, 0.14], blue: 0.06 },
  copper: { base: [0.05, 0.45, 0.9], body: [0.85, 0.75, 0.15], core: [0.8, 1.0, 0.6], tip: [0.05, 0.9, 0.35], blue: 0.016 },
  strontium: { base: [0.25, 0.2, 0.9], body: [1.0, 0.07, 0.05], core: [1.0, 0.3, 0.2], tip: [0.7, 0.01, 0.03], blue: 0.01 },
  potassium: { base: [0.2, 0.25, 1.0], body: [0.72, 0.45, 1.0], core: [0.95, 0.85, 1.0], tip: [0.5, 0.2, 0.85], blue: 0.014 },
  boron: { base: [0.1, 0.5, 0.8], body: [0.22, 1.0, 0.25], core: [0.8, 1.0, 0.75], tip: [0.05, 0.7, 0.12], blue: 0.012 },
  spectral: { base: [0.10, 0.28, 1.0], body: [1.0, 0.5, 0.1], core: [1.0, 0.9, 0.8], tip: [0.9, 0.2, 0.02], blue: 0.012 }
};
// Spectral: color follows pitch, low notes deep red and high notes violet.
export function spectralColor(hz) {
  const t = Math.min(1, Math.max(0, Math.log2(Math.max(hz, 40) / 55) / 4.5));
  const c = new THREE.Color().setHSL(0.0 + 0.78 * t, 1, 0.5); const tip = new THREE.Color().setHSL(0.0 + 0.78 * t, 1, 0.3);
  return { base: [0.1, 0.28, 1.0], body: [c.r, c.g, c.b], core: [0.6 + 0.4 * c.r, 0.6 + 0.4 * c.g, 0.6 + 0.4 * c.b], tip: [tip.r, tip.g, tip.b], blue: 0.012 };
}

const VERT = /* glsl */`
varying vec3 vLocal; varying vec3 vCam;
void main() {
  vLocal = position;
  vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */`
precision highp float;
varying vec3 vLocal; varying vec3 vCam;
uniform sampler2D uH;
uniform vec2 uGrid, uSpan;
uniform vec3 uBoxMin, uBoxMax;
uniform float uTime, uRadius, uRest, uGain, uSoft, uRipple, uBlue, uSeed, uTop;
uniform vec3 uBase, uBody, uCore, uTip;
uniform mat4 uMVP;

float hash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.23, 0.37)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float hAt(vec2 id) {
  float h = texture2D(uH, (id + 0.5) / uGrid).r;
  // natural flicker: every flame breathes a little on its own
  h *= 1.0 + 0.07 * (noise(vec3(id * 1.7 + uSeed, uTime * 5.5)) - 0.5) + 0.05 * (noise(vec3(id * 0.31, uTime * 1.3 + 9.0)) - 0.5);
  return h * uRest;
}
// one hole's flame: x = density, y = heat (0 at the skin, 1 on the axis), z = height fraction
vec3 flameAt(vec3 p, vec2 id, vec3 warp) {
  if (id.x < 0.0 || id.y < 0.0 || id.x >= uGrid.x || id.y >= uGrid.y) return vec3(0.0);
  float h = hAt(id);
  vec2 c = (id + 0.5) / uGrid * uSpan - 0.5 * uSpan;
  float t = p.y / max(h, 1e-4);
  vec2 d = p.xz - c;
  // slow, invisible drafts: neighbors lean together
  vec2 draft = vec2(noise(vec3(c.x * 1.3, uTime * 0.13, c.y * 1.3)) - 0.5, noise(vec3(c.x * 1.3 + 31.0, uTime * 0.11, c.y * 1.3)) - 0.5);
  d -= draft * 0.34 * p.y;
  d += warp.xz * (0.25 + 1.6 * clamp(t, 0.0, 1.3)) * (0.6 + 0.4 * h / uRest);
  float tt = t + warp.y * 0.22 * smoothstep(0.15, 0.9, t);
  float r = uRadius * mix(0.55, 1.22, smoothstep(0.0, 0.28, tt)) * pow(max(1.0 - tt, 0.0), 0.62) * (0.82 + 0.22 * min(h / uRest, 2.0));
  float f = 1.0 - length(d) / max(r, 1e-5);
  float dens = smoothstep(0.0, 0.55 + uSoft, f) * step(0.0, p.y) * step(tt, 1.0);
  // driven hard, the tip tears off into a brief detached flamelet
  float torn = smoothstep(1.55, 2.3, h / uRest);
  if (torn > 0.0) {
    float ph = fract(uTime * 1.7 + hash(vec3(id, 3.0)) * 7.0);
    vec3 q = vec3(d.x, p.y - h * (1.02 + 0.5 * ph), d.y);
    float rb = uRadius * 0.62 * (1.0 - ph);
    float b = 1.0 - length(q * vec3(1.0, 0.55, 1.0)) / max(rb, 1e-5);
    float bd = smoothstep(0.0, 0.7, b) * torn * (1.0 - ph);
    if (bd > dens) return vec3(bd, b * 0.4, 0.93);
  }
  return vec3(dens, max(f, 0.0), clamp(tt, 0.0, 1.0));
}
void main() {
  vec3 ro = vCam, rd = normalize(vLocal - vCam);
  vec3 inv = 1.0 / rd, a = (uBoxMin - ro) * inv, b = (vec3(uBoxMax.x, uTop, uBoxMax.z) - ro) * inv;   // only march as high as the tallest flame
  vec3 mn = min(a, b), mx = max(a, b);
  float t0 = max(max(mn.x, mn.y), max(mn.z, 0.0)), t1 = min(min(mx.x, mx.y), mx.z);
  if (t1 <= t0) discard;
  float steps = float(STEPS), ds = (t1 - t0) / steps;
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTime * 7.31);
  vec3 col = vec3(0.0); float alpha = 0.0, tw = 0.0, ww = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = ro + rd * (t0 + (float(i) + jit) * ds);
    // turbulence rises with the gas
    vec3 np = vec3(p.x * 55.0, p.y * 26.0 - uTime * 4.2, p.z * 55.0);
    vec3 warp = vec3(noise(np) - 0.5, noise(np * 0.6 + 17.0) - 0.5, noise(np + 41.0) - 0.5) * 0.011;
#ifdef FINE
    warp += vec3(noise(np * 2.3 + 5.0) - 0.5, 0.0, noise(np * 2.3 + 23.0) - 0.5) * 0.0045;
#endif
    warp.x += uRipple * 0.02 * sin(p.y * 70.0 + uTime * 3.0 + p.x * 9.0);
    warp.y /= 0.011;
    vec2 g = (p.xz + 0.5 * uSpan) / uSpan * uGrid - 0.5;
    vec2 id = floor(g + 0.5);
    vec3 fl = flameAt(p, id, warp);
#ifdef MERGE
    vec3 f1 = flameAt(p, id + vec2(1.0, 0.0), warp), f2 = flameAt(p, id - vec2(1.0, 0.0), warp);
    float sum = fl.x + f1.x + f2.x;
    if (sum > 0.0) fl = vec3(min(sum, 1.0), max(fl.y, max(f1.y, f2.y)), (fl.z * fl.x + f1.z * f1.x + f2.z * f2.x) / sum);
#endif
    if (fl.x <= 0.001) continue;
    float t = fl.z, heat = fl.y;
    // wisps: the tip erodes into soft threads
    float wisp = smoothstep(0.0, 0.4, 1.0 - t + (warp.y) * 0.5);
    float dens = fl.x * wisp;
    // transparent core near the hole, where unburnt gas still rises
    dens *= mix(1.0, 0.3, smoothstep(0.45, 1.0, heat) * (1.0 - smoothstep(0.0, 0.3, t)));
    vec3 body = mix(uTip, uBody, pow(1.0 - t, 1.6));
    body = mix(body, uCore, smoothstep(0.35, 1.0, heat) * (1.0 - t) * 0.85);
    float blue = exp(-p.y / uBlue) * (1.0 - 0.6 * heat);
    vec3 e = body * (1.0 - blue) * (0.55 + 0.85 * (1.0 - t)) + uBase * blue * 1.6;
    float w = dens * ds * 62.0;
    tw += (float(i) + 0.5) * w; ww += w;
    col += (1.0 - alpha) * e * w * uGain;
    alpha += (1.0 - alpha) * (1.0 - exp(-w * 0.35));
  }
  if (alpha < 0.012) discard;
  // the flame's own depth, so depth of field keeps the fire sharp against a soft background
  vec4 clip = uMVP * vec4(ro + rd * (t0 + tw / ww * ds), 1.0);
  gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha * 0.55);
}`;

// A flame field for cols x rows holes. Local origin is the centre of the hole row, at hole level.
export function makeFlames({ cols, rows = 1, spanX, spanZ = 0, steps = 32, fine = true, mirrorY = null }) {
  const data = new Float32Array(cols * rows).fill(1);
  const tex = new THREE.DataTexture(data, cols, rows, THREE.RedFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true;
  const pad = 0.085, radius = rows > 1 ? 0.0105 : Math.min(0.0125, Math.max(0.0085, spanX / cols * 0.52));
  const sx = spanX, sz = rows > 1 ? spanZ : 0.0001;
  const min = new THREE.Vector3(-sx / 2 - pad, 0.001, -sz / 2 - pad), max = new THREE.Vector3(sx / 2 + pad, MAX_HEIGHT * 1.18, sz / 2 + pad);
  const geo = new THREE.BoxGeometry(max.x - min.x, max.y - min.y, max.z - min.z);
  geo.translate(0, (max.y + min.y) / 2, 0);
  const uniforms = {
    uH: { value: tex }, uGrid: { value: new THREE.Vector2(cols, rows) },
    uSpan: { value: new THREE.Vector2(sx, rows > 1 ? spanZ : 1) },
    uBoxMin: { value: min }, uBoxMax: { value: max }, uTime: { value: 0 }, uRadius: { value: radius }, uRest: { value: REST_HEIGHT },
    uGain: { value: 1 }, uSoft: { value: 0 }, uRipple: { value: 0 }, uBlue: { value: 0.014 }, uSeed: { value: Math.random() * 50 }, uTop: { value: MAX_HEIGHT },
    uBase: { value: new THREE.Color() }, uBody: { value: new THREE.Color() }, uCore: { value: new THREE.Color() }, uTip: { value: new THREE.Color() }, uMVP: { value: new THREE.Matrix4() }
  };
  const defines = { STEPS: steps };
  if (rows === 1) defines.MERGE = 1;
  if (fine) defines.FINE = 1;
  const mat = new THREE.ShaderMaterial({
    uniforms, defines, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: true, side: THREE.FrontSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 3; mesh.frustumCulled = false;
  const mvp = m => (r, sc, cam) => m.material.uniforms.uMVP.value.multiplyMatrices(cam.projectionMatrix, m.modelViewMatrix);
  mesh.onBeforeRender = mvp(mesh);
  let mirror = null;
  if (mirrorY !== null) {     // the reflection in a polished floor or a pool: the same volume, upside down
    const mm = mat.clone();
    mm.uniforms = Object.assign({}, uniforms, { uGain: { value: 0.5 }, uSoft: { value: 0.25 }, uRipple: { value: 0 }, uMVP: { value: new THREE.Matrix4() } });
    mirror = new THREE.Mesh(geo, mm); mirror.scale.y = -1; mirror.renderOrder = 1; mirror.frustumCulled = false; mirror.onBeforeRender = mvp(mirror);
  }
  return { mesh, mirror, tex, data, cols, rows, uniforms, spanX: sx, spanZ, radius };
}

export function setFlameColor(f, c) {
  const u = f.uniforms;
  u.uBase.value.fromArray(c.base); u.uBody.value.fromArray(c.body); u.uCore.value.fromArray(c.core); u.uTip.value.fromArray(c.tip); u.uBlue.value = c.blue;
}
