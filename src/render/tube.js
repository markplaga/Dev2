/* The tube itself: physically based metal or glass with brushing, fingerprints, wear and heat tint,
   plus the real details: drilled holes, a rubber membrane and speaker housing at one end, an end
   cap, a gas inlet with a brass valve. */
import * as THREE from 'three';
import { tubeColor, tubeRoughness } from './textures.js';

export const TUBE_R = 0.05;
export const METALS = {
  steel: { color: '#1c1d20', metalness: 0.95, roughness: 0.46, aniso: 0.6 },
  bronze: { color: '#8a5a30', metalness: 1, roughness: 0.3, aniso: 0.5 },
  brass: { color: '#d4a94e', metalness: 1, roughness: 0.17, aniso: 0.7 },
  copper: { color: '#c56f3f', metalness: 1, roughness: 0.3, aniso: 0.4, patches: '#4fae90' },
  matte: { color: '#141416', metalness: 0.5, roughness: 0.66, aniso: 0.2 },
  glass: { glass: true }
};
const cache = new Map();
export function tubeMaterial(id) {
  if (cache.has(id)) return cache.get(id);
  const m = METALS[id]; let mat;
  if (m.glass) {
    mat = new THREE.MeshPhysicalMaterial({ color: '#dfeef2', metalness: 0, roughness: 0.16, transparent: true, opacity: 0.2, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false });
  } else {
    mat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff', map: tubeColor(m.color, { patches: m.patches }), metalness: m.metalness, roughness: 1, roughnessMap: tubeRoughness(m.roughness),
      anisotropy: m.aniso, clearcoat: id === 'brass' ? 0.4 : 0, clearcoatRoughness: 0.2
    });
  }
  cache.set(id, mat); return mat;
}
const black = new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.55, metalness: 0.3 });
const rubber = new THREE.MeshStandardMaterial({ color: '#050505', roughness: 0.9 });
const brass = new THREE.MeshStandardMaterial({ color: '#c9a04a', roughness: 0.25, metalness: 1 });
const holeMat = new THREE.MeshBasicMaterial({ color: '#000000' });
export const fittings = { black, rubber, brass };

function cyl(r, len, mat, x, y = 0, z = 0, seg = 40) {
  const g = new THREE.CylinderGeometry(r, r, len, seg); g.rotateZ(Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m;
}

// A tube lying along x, centred on the origin. Holes run along the top between 5% and 95%.
export function buildTube({ length, metal, holes }) {
  const g = new THREE.Group(), R = TUBE_R, mat = tubeMaterial(metal), glass = !!METALS[metal].glass;
  const bodyGeo = new THREE.CylinderGeometry(R, R, length, 72, 1, true); bodyGeo.rotateZ(Math.PI / 2);
  const body = new THREE.Mesh(bodyGeo, mat); body.castShadow = !glass; body.receiveShadow = true; g.add(body);
  if (glass) {      // the gas column, faintly visible through the glass
    const gas = cyl(R * 0.8, length * 0.99, new THREE.MeshBasicMaterial({ color: '#30405a', transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }), 0);
    gas.castShadow = false; g.add(gas);
  }
  // drilled holes
  const span = length * 0.9, disc = new THREE.CircleGeometry(0.0021, 12); disc.rotateX(-Math.PI / 2);
  const inst = new THREE.InstancedMesh(disc, holeMat, holes), m4 = new THREE.Matrix4();
  for (let i = 0; i < holes; i++) { m4.makeTranslation(-span / 2 + (i + 0.5) * span / holes, R + 0.0005, 0); inst.setMatrixAt(i, m4); }
  g.add(inst);
  const end = glass ? brass : mat;
  // closed end cap, with a turned lip
  g.add(cyl(R * 1.07, 0.03, end, length / 2 + 0.012)); g.add(cyl(R * 0.5, 0.012, end, length / 2 + 0.032));
  // speaker end: clamp ring, rubber membrane, housing
  const x0 = -length / 2;
  g.add(cyl(R * 1.1, 0.022, end, x0 + 0.004)); g.add(cyl(R * 1.16, 0.012, rubber, x0 - 0.012));
  g.add(cyl(R * 1.62, 0.15, black, x0 - 0.094, 0, 0, 48)); g.add(cyl(R * 1.7, 0.012, brass, x0 - 0.02, 0, 0, 48)); g.add(cyl(R * 1.25, 0.03, black, x0 - 0.18));
  // gas inlet with a brass valve, and a rubber hose running off behind
  const vx = length / 2 - 0.16;
  const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.05, 16), brass); stub.position.set(vx, -0.02, -R - 0.01); stub.rotation.x = Math.PI / 2.6; g.add(stub);
  const valve = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.024, 0.024), brass); valve.position.set(vx, -0.035, -R - 0.035); g.add(valve);
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.005, 0.012), new THREE.MeshStandardMaterial({ color: '#7a1410', roughness: 0.4 })); lever.position.set(vx + 0.012, -0.02, -R - 0.035); g.add(lever);
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(vx, -0.045, -R - 0.04), new THREE.Vector3(vx + 0.03, -0.12, -R - 0.12), new THREE.Vector3(vx + 0.2, -0.2, -R - 0.3), new THREE.Vector3(vx + 0.5, -0.24, -R - 0.75)]);
  const hose = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.006, 8), rubber); g.add(hose);
  return { group: g, span, length };
}

// The flame table: a drilled plate over a shallow gas box, with the speaker housings underneath.
export function buildTable({ size, metal, grid }) {
  const g = new THREE.Group(), mat = tubeMaterial(metal === 'glass' ? 'steel' : metal);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(size + 0.08, 0.07, size + 0.08), mat); plate.position.y = -0.035; plate.castShadow = plate.receiveShadow = true; g.add(plate);
  const disc = new THREE.CircleGeometry(0.0024, 10); disc.rotateX(-Math.PI / 2);
  const inst = new THREE.InstancedMesh(disc, holeMat, grid * grid), m4 = new THREE.Matrix4();
  for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) { m4.makeTranslation(-size / 2 + (i + 0.5) * size / grid, 0.0006, -size / 2 + (j + 0.5) * size / grid); inst.setMatrixAt(j * grid + i, m4); }
  g.add(inst);
  for (const s of [-1, 1]) { const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.1, 32), black); sp.position.set(s * size * 0.3, -0.12, s * size * 0.2); g.add(sp); }
  return { group: g, span: size };
}
