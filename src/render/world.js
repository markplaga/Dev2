/* A world is one finished installation: a scene (tube, setting and light), a layout (how the tube
   is composed and filmed) and a flame color. Any combination works. The flames are the main light
   source: they light the tube, the stands, the floor and the walls. */
import * as THREE from 'three';
import { makeFlames, setFlameColor, FLAME_COLORS, spectralColor, REST_HEIGHT, MAX_HEIGHT } from './flames.js';
import { buildTube, buildTable, tubeMaterial, fittings, TUBE_R } from './tube.js';
import * as T from './textures.js';

const TABLE_GRID = 28, BASE_LEN = 2.4;
export const ORGAN = [1, 0.64, 0.4];

const LAYOUTS = {
  hero: { tubes: [{ len: 1, y: 0, z: 0 }], cam: { pos: [1.15, 0.42, 3.3], look: [0, 0.08, 0], fov: 30, aperture: 0.5, drift: 1 } },
  panorama: { tubes: [{ len: 1, y: 0, z: 0 }], cam: { pos: [0, 0.1, 2.02], look: [0, 0.14, 0], fov: 40, aperture: 0.35, drift: 0.5 } },
  macro: { tubes: [{ len: 1, y: 0, z: 0 }], cam: { pos: [0, 0.07, 0.31], look: [0, 0.056, 0], fov: 28, aperture: 2.2, drift: 0.06, glide: 0.86 } },
  stereo: { tubes: [{ len: 1, y: 0, z: 0.19 }, { len: 1, y: 0.1, z: -0.19 }], cam: { pos: [1.3, 0.8, 3.2], look: [0, 0.1, 0], fov: 30, aperture: 0.4, drift: 1 } },
  organ: { tubes: [{ len: ORGAN[0], y: 0.32, z: -0.25 }, { len: ORGAN[1], y: 0.16, z: 0 }, { len: ORGAN[2], y: 0, z: 0.25 }], cam: { pos: [-1.25, 0.66, 3.3], look: [0, 0.2, 0], fov: 30, aperture: 0.4, drift: 1 } },
  table: { table: 1.2, cam: { pos: [1.0, 1.18, 2.0], look: [0, 0.08, 0], fov: 32, aperture: 0.45, drift: 0.8 } }
};

function box(w, h, d, mat, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m; }
function plane(w, h, mat, x, y, z, rx = 0) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.x = rx; m.receiveShadow = true; return m; }
const std = (o) => new THREE.MeshStandardMaterial(o);

/* ---------- the six scenes ---------- */
const SCENES = {
  // A dark gallery with one overhead spotlight; a low plinth over polished black concrete.
  noir: {
    metal: 'steel', baseTop: 0.42, stand: 'block', exposure: 1.2, envTop: [0.5, 0.46, 0.42], mirror: 0.55, bg: 0x000000,
    build(w) {
      const floor = plane(60, 60, std({ color: '#070707', roughness: 1, roughnessMap: w.keep(T.rough(0.12, 0.25)), transparent: true, opacity: 0.8 }), 0, 0, 0, -Math.PI / 2); floor.renderOrder = 2; w.scene.add(floor);
      w.scene.add(plane(60, 12, std({ color: '#0c0c0e', roughness: 0.95 }), 0, 6, -4.6));
      w.scene.add(box(w.foot.w + 0.55, 0.42, w.foot.d + 0.42, std({ color: '#4a4a4c', roughness: 0.42, map: w.keep(T.concrete(120)) }), 0, 0.21, 0));
      const spot = new THREE.SpotLight('#fff0dc', 420, 14, 0.36, 0.95, 2); spot.position.set(0.5, 5.2, 1.4); spot.target.position.set(0, 0.5, 0); w.shadow(spot); w.scene.add(spot, spot.target);
      const wash = new THREE.SpotLight('#c9d4e6', 260, 16, 0.7, 1, 2); wash.position.set(-3, 5.5, 1.5); wash.target.position.set(0.5, 2.2, -4.6); w.scene.add(wash, wash.target);
      w.scene.add(new THREE.HemisphereLight(0x262a32, 0x000000, 0.4));
    }
  },
  // The tube floats on slim stands above a black reflecting pool that ripples faintly with the bass.
  water: {
    metal: 'bronze', baseTop: 0, standH: 0.2, stand: 'slim', fire: 0.5, exposure: 1.15, envTop: [0.45, 0.6, 0.9], mirror: 0.85, ripple: 1, bg: 0x000000,
    build(w) {
      const pool = plane(120, 120, new THREE.MeshBasicMaterial({ color: '#010204', transparent: true, opacity: 0.5 }), 0, 0, 0, -Math.PI / 2); pool.renderOrder = 2; w.scene.add(pool);
      w.scene.fog = new THREE.FogExp2(0x000000, 0.07);
      w.scene.add(new THREE.HemisphereLight(0x22324f, 0x000000, 1.0));
      const moon = new THREE.DirectionalLight('#7f9bd0', 1.6); moon.position.set(-4, 3, 4); w.scene.add(moon);
    }
  },
  // A mahogany workbench, glass apparatus and old books in soft focus, warm low lamplight, dust in the air.
  lab: {
    metal: 'brass', baseTop: 0.9, stand: 'brass', fire: 0.6, exposure: 1.0, envTop: [0.5, 0.32, 0.16], mirror: 0, bg: 0x020100,
    build(w) {
      const woodTex = w.keep(T.wood()), mahogany = std({ map: woodTex, roughness: 0.32, color: '#b9a090' });
      w.scene.add(box(4.2, 0.07, 1.15, mahogany, 0, 0.865, -0.1), box(4.0, 0.16, 0.05, mahogany, 0, 0.76, 0.4));
      for (const x of [-1.95, 1.95]) for (const z of [-0.58, 0.38]) w.scene.add(box(0.09, 0.83, 0.09, mahogany, x, 0.415, z));
      w.scene.add(plane(30, 30, std({ map: w.keep(T.planks()), roughness: 0.6 }), 0, 0, 0, -Math.PI / 2));
      const panelTex = w.keep(T.wood('#160804', '#2e130a')); panelTex.repeat.set(3, 3);
      w.scene.add(plane(14, 6, std({ map: panelTex, roughness: 0.55 }), 0, 3, -2.0));
      const glass = new THREE.MeshPhysicalMaterial({ color: '#cfe6e0', roughness: 0.05, transparent: true, opacity: 0.28, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
      const flask = (x, z, s, kind) => {
        const pts = kind ? [[0.001, 0], [0.11, 0], [0.12, 0.03], [0.035, 0.24], [0.03, 0.36], [0.04, 0.37]] : [[0.001, 0], [0.09, 0.01], [0.13, 0.1], [0.09, 0.2], [0.03, 0.24], [0.028, 0.4], [0.036, 0.41]];
        const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0] * s, p[1] * s)), 28), glass); m.position.set(x, 0.9, z); w.scene.add(m);
        const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * s, 0.1 * s, 0.07 * s, 20), std({ color: kind ? '#5a1408' : '#0d3a30', roughness: 0.2, transparent: true, opacity: 0.8 })); liquid.position.set(x, 0.9 + 0.045 * s, z); w.scene.add(liquid);
      };
      flask(-1.45, -0.42, 1.2, 0); flask(-1.08, -0.5, 0.9, 1); flask(0.72, -0.5, 1.1, 1); flask(1.05, -0.4, 0.8, 0); flask(-0.3, -0.55, 1.0, 0);
      const cols = ['#3b0d0d', '#10261a', '#1c1a33', '#3a2a10', '#241010'];
      let y = 0.9; for (let i = 0; i < 5; i++) { const h = 0.035 + Math.random() * 0.03; const b = box(0.3 - i * 0.012, h, 0.22, std({ color: cols[i], roughness: 0.7 }), 1.55 + (Math.random() - 0.5) * 0.03, y + h / 2, -0.42); b.rotation.y = (Math.random() - 0.5) * 0.3; w.scene.add(b); y += h; }
      for (let i = 0; i < 6; i++) w.scene.add(box(0.045 + Math.random() * 0.02, 0.26 + Math.random() * 0.06, 0.2, std({ color: cols[i % 5], roughness: 0.7 }), -1.95 + i * 0.065, 1.04, -0.52));
      // the lamp
      const lamp = new THREE.PointLight('#ffad5c', 2.6, 9, 2); lamp.position.set(-1.72, 1.52, -0.3); w.scene.add(lamp);
      const shade = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.3, 0.5) })); shade.position.copy(lamp.position); w.scene.add(shade);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.05, 0.56, 16), fittings.brass); stem.position.set(-1.72, 1.18, -0.3); w.scene.add(stem);
      w.scene.add(new THREE.HemisphereLight(0x2a1a10, 0x000000, 0.35));
      w.dust(260, [4.5, 1.4, 1.6], [0, 1.6, 0.2], '#ffcf96');
    }
  },
  // An iron and glass conservatory at night: palms and ferns in silhouette, rain on the panes, cool moonlight.
  conservatory: {
    metal: 'copper', baseTop: 0.78, stand: 'iron', fire: 0.75, exposure: 1.1, envTop: [0.3, 0.42, 0.7], mirror: 0.25, bg: 0x01030a,
    build(w) {
      const iron = std({ color: '#0b0d0e', roughness: 0.5, metalness: 0.7 });
      w.scene.add(box(w.foot.w + 0.5, 0.03, w.foot.d + 0.46, iron, 0, 0.765, 0));
      for (const x of [-1, 1]) for (const z of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.76, 10), iron); leg.position.set(x * (w.foot.w / 2 + 0.16), 0.38, z * (w.foot.d / 2 + 0.16)); w.scene.add(leg); }
      const floor = plane(40, 40, std({ map: w.keep(T.concrete(34)), roughness: 1, roughnessMap: w.keep(T.rough(0.22, 0.3)), transparent: true, opacity: 0.9 }), 0, 0, 0, -Math.PI / 2); floor.renderOrder = 2; w.scene.add(floor);
      // night sky and moon glow beyond the glass
      const sky = new THREE.ShaderMaterial({
        uniforms: { uTime: w.time }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: `varying vec2 vUv; uniform float uTime;
          float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
          void main(){ vec2 m=vUv-vec2(0.28,0.74); float moon=exp(-dot(m,m)*28.0);
            vec3 c=mix(vec3(0.004,0.008,0.02),vec3(0.02,0.04,0.09),vUv.y)+vec3(0.35,0.45,0.7)*moon*0.3;
            // rain running down the panes
            vec2 g=vec2(vUv.x*900.0, vUv.y*14.0); float col=floor(g.x); float sp=0.5+h(vec2(col,1.0));
            float y=fract(g.y*0.5+uTime*sp*0.35+h(vec2(col,7.0))*9.0);
            float drop=smoothstep(0.0,0.04,y)*smoothstep(0.22,0.04,y)*step(0.8,h(vec2(col,3.0)))*smoothstep(0.5,0.2,abs(fract(g.x)-0.5));
            c+=vec3(0.2,0.27,0.42)*drop*(0.10+moon*0.5);
            gl_FragColor=vec4(c,1.0); }`
      });
      w.scene.add(plane(22, 9, sky, 0, 4.2, -3.3));
      for (let i = -7; i <= 7; i++) w.scene.add(box(0.05, 8, 0.05, iron, i * 1.05, 4, -3.15));
      for (const yy of [0.9, 2.6, 4.3]) w.scene.add(box(18, 0.05, 0.05, iron, 0, yy, -3.15));
      w.scene.add(box(18, 0.5, 0.3, std({ color: '#0d0f10', roughness: 0.8 }), 0, 0.25, -3.1));
      const palm = w.keep(T.frond('palm')), fern = w.keep(T.frond('fern'));
      const plant = (tex, x, z, s, flip) => { const m = plane(s, s, new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.4, color: '#000', side: THREE.DoubleSide }), x, s / 2, z); m.scale.x = flip ? -1 : 1; m.receiveShadow = false; w.scene.add(m); };
      plant(palm, -2.6, -2.1, 3.6, 0); plant(palm, 2.9, -2.5, 4.2, 1); plant(fern, -1.2, -2.6, 1.9, 0); plant(fern, 1.5, -2.2, 1.7, 1); plant(fern, 3.4, -1.3, 2.1, 0); plant(fern, -3.6, -1.1, 2.3, 1); plant(palm, 0.4, -2.9, 3.0, 1);
      const moon = new THREE.DirectionalLight('#8fb0ff', 0.55); moon.position.set(-3.5, 5, -5); moon.target.position.set(0, 0.8, 0); w.scene.add(moon, moon.target);
      w.scene.add(new THREE.HemisphereLight(0x1b2a4a, 0x020304, 0.45));
    }
  },
  // A dark stage with thin haze and a single rim light; the beam catches the heat shimmer.
  stage: {
    metal: 'matte', baseTop: 0, standH: 0.72, stand: 'tripod', exposure: 1.0, envTop: [0.2, 0.24, 0.32], mirror: 0.3, bg: 0x010203,
    build(w) {
      const floor = plane(60, 60, std({ map: w.keep(T.planks()), roughness: 0.3, transparent: true, opacity: 0.9 }), 0, 0, 0, -Math.PI / 2); floor.renderOrder = 2; w.scene.add(floor);
      w.scene.fog = new THREE.FogExp2(0x04060a, 0.055);
      const lp = new THREE.Vector3(-1.6, 5.2, -3.6), tp = new THREE.Vector3(0, 0.8, 0);
      const rim = new THREE.SpotLight('#cfe0ff', 240, 16, 0.24, 0.7, 2); rim.position.copy(lp); rim.target.position.copy(tp); w.shadow(rim); w.scene.add(rim, rim.target);
      // the beam in the haze
      const len = lp.distanceTo(tp) + 1.2, cone = new THREE.ConeGeometry(Math.tan(0.24) * len, len, 48, 1, true); cone.translate(0, -len / 2, 0);
      const beam = new THREE.Mesh(cone, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uLen: { value: len } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vY; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); vY=-position.y; gl_Position=projectionMatrix*mv; }',
        fragmentShader: 'varying vec3 vN; varying vec3 vV; varying float vY; uniform float uLen; void main(){ float f=pow(abs(dot(normalize(vN),normalize(vV))),2.5); float a=f*smoothstep(uLen,uLen*0.2,vY)*smoothstep(0.0,0.6,vY); gl_FragColor=vec4(vec3(0.55,0.68,1.0)*a*0.085,1.0); }'
      }));
      beam.position.copy(lp); beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), tp.clone().sub(lp).normalize()); beam.renderOrder = 4; w.scene.add(beam);
      const can = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 10, 14) })); can.position.copy(lp); w.scene.add(can);
      w.scene.add(new THREE.HemisphereLight(0x10141c, 0x000000, 0.3));
      w.dust(160, [5, 3, 3], [0, 2, -0.5], '#b9cdf5');
    }
  },
  // White marble plinth, cool museum light, a glass tube. The brightest, cleanest scene.
  museum: {
    metal: 'glass', baseTop: 1.0, stand: 'brass', fire: 0.6, exposure: 0.8, envTop: [1.5, 1.6, 1.75], mirror: 0.22, bg: 0x4a4d52,
    build(w) {
      const floor = plane(40, 40, std({ color: '#77787a', roughness: 1, roughnessMap: w.keep(T.rough(0.2, 0.2)), transparent: true, opacity: 0.93 }), 0, 0, 0, -Math.PI / 2); floor.renderOrder = 2; w.scene.add(floor);
      const wall = std({ color: '#74777c', roughness: 0.95 });
      w.scene.add(plane(40, 12, wall, 0, 6, -3.6));
      const mt = w.keep(T.marble());
      w.scene.add(box(w.foot.w + 0.4, 1.0, w.foot.d + 0.36, new THREE.MeshPhysicalMaterial({ map: mt, roughness: 0.22, clearcoat: 0.5, clearcoatRoughness: 0.15 }), 0, 0.5, 0));
      const key = new THREE.DirectionalLight('#eef4ff', 1.5); key.position.set(2.2, 6, 3.5); key.target.position.set(0, 1, 0); w.shadow(key, 3); w.scene.add(key, key.target);
      w.scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x6a6a68, 0.9));
    }
  }
};

export class World {
  constructor(renderer, look, tier) {
    this.look = look; this.tier = tier; this.trash = []; this.time = { value: 0 };
    const S = this.S = SCENES[look.scene] || SCENES.noir, L = this.L = LAYOUTS[look.layout] || LAYOUTS.hero;
    const scene = this.scene = new THREE.Scene(); scene.background = new THREE.Color(S.bg);
    this.camera = new THREE.PerspectiveCamera(L.cam.fov, 16 / 9, 0.05, 80);
    this.shadows = tier.shadows;
    // footprint of the piece, so plinths and tables fit any layout
    const zs = L.table ? [-L.table / 2, L.table / 2] : L.tubes.map(t => t.z);
    this.foot = { w: L.table ? L.table + 0.1 : BASE_LEN + 0.42, d: Math.max(...zs) - Math.min(...zs) + (L.table ? 0.1 : 0.14) };
    const standH = S.standH || 0.14;
    this.anchor = new THREE.Vector3(0, S.baseTop + standH + (L.table ? 0.07 : 2 * TUBE_R), 0);   // hole level of the lowest tube
    S.build(this);
    this.flames = [];
    const mirrorY = S.mirror > 0 ? 0 : null;
    const addFlames = (f, x, y, z, nLights) => {
      f.mesh.position.set(x, y, z); scene.add(f.mesh);
      if (f.mirror) { f.mirror.position.set(x, -y, z); f.mirror.material.uniforms.uGain.value = S.mirror; scene.add(f.mirror); }
      f.h = new Float32Array(f.cols * f.rows).fill(1); f.v = new Float32Array(f.cols * f.rows); f.target = new Float32Array(f.cols * f.rows).fill(1);
      f.lights = [];
      for (let i = 0; i < nLights; i++) {
        const l = new THREE.PointLight(0xffffff, 0, 9, 1.5);
        if (f.rows > 1) l.position.set(x + ((i % 2) - 0.5) * f.spanX * 0.5, y + 0.3, z + (Math.floor(i / 2) - 0.5) * f.spanZ * 0.5);
        else l.position.set(x + ((i + 0.5) / nLights - 0.5) * f.spanX, y + 0.26, z);
        scene.add(l); f.lights.push(l);
      }
      f.pos = new THREE.Vector3(x, y, z); this.flames.push(f);
    };
    if (L.table) {
      const t = buildTable({ size: L.table, metal: S.metal, grid: TABLE_GRID }); t.group.position.copy(this.anchor); scene.add(t.group);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.stand(sx * L.table * 0.42, sz * L.table * 0.42, this.anchor.y - 0.07, S);
      addFlames(makeFlames({ cols: TABLE_GRID, rows: TABLE_GRID, spanX: L.table, spanZ: L.table, steps: Math.round(tier.steps * 1.5), fine: false, mirrorY }), 0, this.anchor.y, 0, 4);
    } else {
      L.tubes.forEach((t, k) => {
        const len = BASE_LEN * t.len, holes = L.tubes.length === 3 ? Math.max(24, Math.round(tier.holes * (0.35 + 0.65 * t.len))) : tier.holes;
        const tube = buildTube({ length: len, metal: S.metal, holes }); const y = this.anchor.y - TUBE_R + t.y;
        tube.group.position.set(0, y, t.z); scene.add(tube.group);
        for (const s of [-1, 1]) this.stand(s * len * 0.34, t.z, y - TUBE_R, S);
        if (S.baseTop > 0 || S.mirror === 0) { const sh = plane(len + 0.5, 0.42, new THREE.MeshBasicMaterial({ map: this.blob(), transparent: true, opacity: 0.55, depthWrite: false }), 0, S.baseTop + 0.004, t.z, -Math.PI / 2); sh.renderOrder = 1; scene.add(sh); }   // soft contact shadow
        addFlames(makeFlames({ cols: holes, spanX: tube.span, steps: tier.steps, fine: tier.fine, mirrorY }), 0, y + TUBE_R, t.z, L.tubes.length === 1 ? 5 : 3);
      });
    }
    this.setColor(look.color);
    // what the metal reflects: the glow of its own flames overhead, and the room's light
    const env = new THREE.Scene(); env.background = new THREE.Color(0x000000);
    const c = FLAME_COLORS[look.color] || FLAME_COLORS.propane;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(5, 0.4, 0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(c.body[0] * 3.2, c.body[1] * 3.2, c.body[2] * 3.2) })); bar.position.set(0, 1.6, 0); env.add(bar);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(...S.envTop), side: THREE.DoubleSide })); top.position.set(0.5, 5, 2); top.rotation.x = Math.PI / 2; env.add(top);
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(S.envTop[0] * 0.12, S.envTop[1] * 0.12, S.envTop[2] * 0.12), side: THREE.DoubleSide })); fill.position.set(0, 1, 6); env.add(fill);
    const pm = new THREE.PMREMGenerator(renderer); this.envRT = pm.fromScene(env, 0.03); pm.dispose();
    env.traverse(o => { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } });
    scene.environment = this.envRT.texture; scene.environmentIntensity = 1;
    // camera
    this.cam = { off: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1, wait: 6, glide: Math.random() * 100 };
    this.pose(0, false);
  }
  keep(tex) { this.trash.push(tex); return tex; }
  blob() { return this._blob || (this._blob = this.keep(T.softBlob())); }
  shadow(light, size = 0) {
    if (!this.shadows) return;
    light.castShadow = true; light.shadow.mapSize.set(1024, 1024); light.shadow.bias = -0.0004; light.shadow.radius = 6;
    if (size) { const c = light.shadow.camera; c.left = c.bottom = -size; c.right = c.top = size; c.far = 20; }
  }
  dust(n, size, at, color) {
    const pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = at[k] + (Math.random() - 0.5) * size[k];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ color, size: 0.006, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.dustPts = { p, at, size }; this.scene.add(p);
  }
  stand(x, z, top, S) {
    const base = S.baseTop, h = top - base, sc = this.scene;
    if (S.stand === 'slim' || S.stand === 'iron') {
      const mat = S.stand === 'iron' ? std({ color: '#0b0d0e', roughness: 0.5, metalness: 0.7 }) : std({ color: '#2a1c10', roughness: 0.35, metalness: 1 });
      for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, Math.hypot(h, 0.05), 8), mat); leg.position.set(x, base + h / 2, z + s * 0.025); leg.rotation.x = -s * Math.atan2(0.05, h); leg.castShadow = true; sc.add(leg); }
      sc.add(box(0.03, 0.012, 0.11, mat, x, top - 0.004, z));
    } else if (S.stand === 'tripod') {
      const mat = fittings.black; const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, h, 12), mat); post.position.set(x, base + h / 2, z); post.castShadow = true; sc.add(post);
      for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5, leg = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 8), mat); leg.position.set(x + Math.cos(a) * 0.14, base + 0.14, z + Math.sin(a) * 0.14); leg.rotation.z = Math.cos(a) * 0.82; leg.rotation.x = -Math.sin(a) * 0.82; sc.add(leg); }
      sc.add(box(0.04, 0.016, 0.12, mat, x, top - 0.006, z));
    } else {
      const mat = S.stand === 'brass' ? fittings.brass : std({ color: '#161617', roughness: 0.4, metalness: 0.8 });
      sc.add(box(0.045, h - 0.02, 0.1, mat, x, base + (h - 0.02) / 2, z), box(0.06, 0.03, 0.135, mat, x, top - 0.012, z), box(0.09, 0.012, 0.16, mat, x, base + 0.006, z));
    }
  }
  setColor(id) { this.colorId = id; const c = FLAME_COLORS[id] || FLAME_COLORS.propane; this.color = c; for (const f of this.flames) setFlameColor(f, c); }

  // base camera pose plus slow, deliberate movement: one gentle dolly or drift every 60 to 120 seconds
  pose(dt, motion) {
    const c = this.L.cam, cam = this.cam, A = this.anchor;
    if (motion) {
      if (cam.t < 1) { cam.t = Math.min(1, cam.t + dt / 18); const e = cam.t * cam.t * cam.t * (cam.t * (cam.t * 6 - 15) + 10); cam.off.lerpVectors(cam.from, cam.to, e); }
      else if ((cam.wait -= dt) <= 0) { cam.wait = 60 + Math.random() * 60; cam.t = 0; cam.from.copy(cam.off); cam.to.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.3) * 0.14, (Math.random() - 0.6) * 0.5).multiplyScalar(c.drift); }
      cam.glide += dt;
    } else cam.off.multiplyScalar(Math.exp(-dt / 3));
    const gx = c.glide ? Math.sin(cam.glide * Math.PI * 2 / 260) * c.glide : 0;
    this.camera.position.set(A.x + c.pos[0] + cam.off.x + gx, A.y + c.pos[1] + cam.off.y, A.z + c.pos[2] + cam.off.z);
    this.lookAt = this.lookAt || new THREE.Vector3(); this.lookAt.set(A.x + c.look[0] + gx, A.y + c.look[1], A.z + c.look[2]);
    this.camera.lookAt(this.lookAt);
    this.focus = this.camera.position.distanceTo(this.lookAt); this.aperture = c.aperture;
  }
  setAspect(aspect) {
    // wider or taller screens crop the scene's edges, never letterbox it
    const base = this.L.cam.fov, wide = 16 / 9;
    this.camera.fov = aspect >= wide ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(base) / 2) * wide / aspect)) : base;
    this.camera.aspect = aspect; this.camera.updateProjectionMatrix();
  }
  // heights: one array per simulated tube, or null while the audio engine is not running
  update(dt, x) {
    this.time.value += dt;
    this.pose(dt, x.motion);
    const color = this.colorId === 'spectral' && x.pitch ? spectralColor(x.pitch) : this.color;
    const k = 330, damp = 21;            // flames carry momentum: a lightly damped spring, not a bar graph
    this.flames.forEach((f, idx) => {
      const src = x.heights && x.heights[idx], n = f.h.length;
      if (src) { if (src.length === n) f.target.set(src); else for (let i = 0; i < n; i++) f.target[i] = src[Math.min(src.length - 1, Math.floor(i * src.length / n))]; }
      else if (x.rest) f.target.fill(1);
      const cap = MAX_HEIGHT / REST_HEIGHT; let sum = 0; f.peak = 0;
      const nl = f.lights.length, seg = new Float32Array(nl), sdt = Math.min(dt, 0.033);
      for (let i = 0; i < n; i++) {
        f.v[i] += ((f.target[i] - f.h[i]) * k - f.v[i] * damp) * sdt; f.h[i] += f.v[i] * sdt;
        const v = Math.min(cap, Math.max(0.04, f.h[i] * x.gas)); f.data[i] = v; sum += v; if (v > f.peak) f.peak = v;
        seg[f.rows > 1 ? (((i % f.cols) * 2 / f.cols) | 0) + 2 * ((Math.floor(i / f.cols) * 2 / f.rows) | 0) : Math.min(nl - 1, (i * nl / n) | 0)] += v;
      }
      f.tex.needsUpdate = true; f.level = sum / n;
      f.uniforms.uTop.value = Math.min(MAX_HEIGHT * 1.18, f.peak * REST_HEIGHT * 1.65 + 0.02);
      const u = f.uniforms; u.uTime.value = this.time.value; u.uGain.value = 1 + 0.3 * x.beat;
      if (this.colorId === 'spectral') setFlameColor(f, color);
      if (f.mirror) f.mirror.material.uniforms.uRipple.value = this.S.ripple ? 0.12 + 0.7 * x.bass : 0.05;
      const per = n / nl, flick = 0.9 + 0.1 * Math.sin(this.time.value * 13 + idx) * Math.sin(this.time.value * 7.3);
      f.lights.forEach((l, i) => { l.color.setRGB(color.body[0] + 0.25 * color.core[0], color.body[1] + 0.25 * color.core[1], color.body[2] + 0.25 * color.core[2]); l.intensity = (this.S.fire || 1) / Math.sqrt(this.flames.length) * (f.rows > 1 ? 0.3 : 0.24 * 5 / nl) * (seg[i] / per) * flick * (1 + 0.3 * x.beat); });
    });
    if (this.dustPts) { const a = this.dustPts.p.geometry.attributes.position; for (let i = 0; i < a.count; i++) { let y = a.getY(i) + dt * 0.012; if (y > this.dustPts.at[1] + this.dustPts.size[1] / 2) y -= this.dustPts.size[1]; a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(this.time.value * 0.3 + i) * dt * 0.004); } a.needsUpdate = true; }
  }
  // where heat shimmer bends the picture: each flame row as a screen-space segment
  shimmer(out) {
    const v = new THREE.Vector3(); let n = 0;
    const put = (x, y, z, arr, o) => { v.set(x, y, z).project(this.camera); arr[o] = v.x * 0.5 + 0.5; arr[o + 1] = v.y * 0.5 + 0.5; };
    for (const f of this.flames) {
      if (n >= 3) break;
      const p = f.pos, hx = f.spanX / 2, a = [0, 0], b = [0, 0], c = [0, 0], d = [0, 0];
      put(p.x - hx, p.y, p.z, a, 0); put(p.x + hx, p.y, p.z, b, 0); put(p.x, p.y, p.z, c, 0); put(p.x, p.y + 0.3, p.z, d, 0);
      out.seg[n].set(a[0], a[1], b[0], b[1]); out.up[n].set(d[0] - c[0], d[1] - c[1]); out.level[n] = f.level * (f.rows > 1 ? 0.6 : 1); n++;
    }
    for (; n < 3; n++) out.level[n] = 0;
  }
  dispose() {
    this.scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && !Object.values(fittings).includes(o.material) && !o.material.roughnessMap?.isShared && o.material !== tubeMaterial(this.S.metal)) o.material.dispose();
      if (o.isLight && o.shadow && o.shadow.map) o.shadow.map.dispose();
    });
    for (const f of this.flames) f.tex.dispose();
    for (const t of this.trash) t.dispose();
    this.envRT.dispose();
  }
}
