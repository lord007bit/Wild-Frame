import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Terrain, Biome, WL, HALF } from './terrain';
import { hash2, noise2, smoothstep, clamp, lerp, makeRng } from './util';

export const windU = {
  uTime: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0) }, uWindStr: { value: 1 }, uCam: { value: new THREE.Vector3() },
};

export function patchWind(mat: THREE.Material, k: number, fadeFrom = 1e9, fadeTo = 1e9 + 1) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, windU);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec2 uWind; uniform float uWindStr; uniform vec3 uCam;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
        vec3 ip = vec3(0.);
        #endif
        float ph = ip.x*0.11 + ip.z*0.13;
        float hh = max(position.y, 0.0);
        float gust = 0.55 + 0.45*sin(uTime*1.3 + ph*0.7) + 0.35*sin(uTime*0.37 + ip.x*0.02);
        float sw = sin(uTime*1.9 + ph*3.0 + position.x*2.0)*0.5 + 0.5;
        transformed.xz += uWind * (gust*0.8 + sw*0.35) * uWindStr * ${k.toFixed(5)} * hh * hh;
        transformed.y *= 1.0 - smoothstep(${fadeFrom.toFixed(1)}, ${fadeTo.toFixed(1)}, distance(ip, uCam));
      `);
  };
}

const col = (h: number) => new THREE.Color(h);
function prep(g: THREE.BufferGeometry) {
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute('uv');
  return n;
}
function paint(g: THREE.BufferGeometry, fn: (x: number, y: number, z: number, c: THREE.Color) => void) {
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  const t = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    fn(p.getX(i), p.getY(i), p.getZ(i), t);
    c[i * 3] = t.r; c[i * 3 + 1] = t.g; c[i * 3 + 2] = t.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
function cyl(rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, color: THREE.Color, rx = 0, rz = 0, dark = 0.7) {
  const g = prep(new THREE.CylinderGeometry(rt, rb, h, seg, 1));
  g.translate(0, h / 2, 0);
  g.rotateX(rx); g.rotateZ(rz);
  g.translate(x, y, z);
  return paint(g, (_x, py, _z, c) => c.copy(color).multiplyScalar(dark + (1 - dark) * clamp((py - y) / (h + 0.01))));
}
function cone(r: number, h: number, seg: number, y: number, c1: THREE.Color, c2: THREE.Color, k: number) {
  const g = prep(new THREE.ConeGeometry(r, h, seg, 1, true));
  g.translate(0, y + h / 2, 0);
  const rng = makeRng(Math.floor(y * 100));
  const jit = rng() * 6;
  return paint(g, (x, py, z, c) => {
    const t = clamp((py - y) / h);
    c.copy(c1).lerp(c2, k).multiplyScalar(0.5 + 0.55 * t + noise2(x * 1.3 + jit, z * 1.3) * 0.12);
  });
}
function blob(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, base: THREE.Color, jitter = 0.2, seed = 0, detail = 1) {
  const g = prep(new THREE.IcosahedronGeometry(1, detail));
  const p = g.attributes.position;
  const nor = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const l = Math.hypot(x, y, z);
    const d = 1 + noise2(x * 2.1 + seed, z * 2.1 + y * 1.7) * jitter;
    nor[i * 3] = x / l; nor[i * 3 + 1] = y / l; nor[i * 3 + 2] = z / l;
    x = (x / l) * d; y = (y / l) * d; z = (z / l) * d;
    p.setXYZ(i, cx + x * rx, cy + y * ry, cz + z * rz);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return paint(g, (x, y, z, c) => {
    const t = clamp((y - (cy - ry)) / (2 * ry));
    c.copy(base).multiplyScalar(0.45 + 0.7 * t + noise2(x * 1.7 + seed, z * 1.7) * 0.15);
  });
}
const merge = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs, false)!;

export function conifer() {
  const bark = col(0x4a3523), g1 = col(0x16381f), g2 = col(0x2c5a30);
  const parts = [cyl(0.22, 0.42, 11, 6, 0, 0, 0, bark)];
  for (let k = 0; k < 6; k++) parts.push(cone(3.3 * (1 - k * 0.14), 4.4 - k * 0.3, 9, 2.0 + k * 1.75, g1, g2, k / 5));
  return merge(parts);
}
export function oak() {
  const bark = col(0x55402c);
  const parts = [cyl(0.3, 0.6, 4.8, 7, 0, 0, 0, bark), cyl(0.15, 0.28, 3, 5, 0, 3.6, 0, bark, 0.5, 0), cyl(0.15, 0.28, 3, 5, 0, 3.8, 0, bark, -0.3, 0.5)];
  const gc = [col(0x3f6b25), col(0x4d7a2b), col(0x345c20)];
  const spots: [number, number, number, number][] = [[0, 7.2, 0, 3.0], [2.2, 6.2, 0.6, 2.4], [-2.1, 6.4, -0.5, 2.5], [0.4, 6.1, 2.3, 2.3], [-0.5, 6.5, -2.2, 2.3], [0.2, 8.6, 0.3, 2.2]];
  spots.forEach((s, i) => parts.push(blob(s[0], s[1], s[2], s[3], s[3] * 0.82, s[3], gc[i % 3], 0.22, i * 3)));
  return merge(parts);
}
function acacia() {
  const bark = col(0x5b4630);
  const parts = [cyl(0.2, 0.42, 4.6, 6, 0, 0, 0, bark, 0.0, 0.12), cyl(0.12, 0.2, 3.2, 5, 0.5, 4.2, 0, bark, 0, -0.7), cyl(0.12, 0.2, 3.0, 5, 0.5, 4.2, 0, bark, 0.5, 0.5)];
  const gc = col(0x6f7f30), gc2 = col(0x5d7430);
  parts.push(blob(0.8, 7.0, 0, 5.2, 0.9, 4.6, gc, 0.2, 1, 1), blob(-1.6, 6.5, 1.0, 3.2, 0.7, 3.0, gc2, 0.2, 5, 1), blob(3.8, 6.6, -1.0, 2.8, 0.65, 2.6, gc, 0.2, 9, 1));
  return merge(parts);
}
function deadTree() {
  const bark = col(0x8a8176);
  const parts = [cyl(0.15, 0.38, 6.5, 6, 0, 0, 0, bark)];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.9, y = 2.5 + i * 0.8;
    const g = cyl(0.04, 0.13, 2.0, 4, 0, 0, 0, bark, 0, 0);
    g.rotateZ(-0.9); g.rotateY(a); g.translate(0, y, 0);
    parts.push(g);
  }
  return merge(parts);
}
function bush() {
  const parts = [blob(0, 0.6, 0, 0.9, 0.65, 0.9, col(0x3a6226), 0.3, 1, 1), blob(0.7, 0.45, 0.3, 0.6, 0.45, 0.6, col(0x4a7430), 0.3, 4, 1), blob(-0.6, 0.5, -0.3, 0.65, 0.5, 0.6, col(0x335a22), 0.3, 8, 1)];
  return merge(parts);
}
export function rock() {
  const g = prep(new THREE.IcosahedronGeometry(1, 1));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = 0.78 + noise2(x * 1.6, y * 1.6 + z * 1.3) * 0.38 + noise2(x * 4, z * 4 + y * 3) * 0.1;
    p.setXYZ(i, x * d * 1.15, y * d * 0.72 - 0.15, z * d);
  }
  g.computeVertexNormals();
  return paint(g, (x, y, z, c) => c.setRGB(0.5, 0.48, 0.45).multiplyScalar(0.7 + noise2(x * 3, z * 3 + y) * 0.25 + y * 0.18));
}
function grassTuft() {
  const rng = makeRng(77);
  const pos: number[] = [], nor: number[] = [], cs: number[] = [];
  const bc = col(0x1c3a0e), tc = col(0x7da83a);
  for (let i = 0; i < 16; i++) {
    const a = rng() * 6.28, r = Math.sqrt(rng()) * 0.38, bx = Math.cos(a) * r, bz = Math.sin(a) * r;
    const h = 0.45 + rng() * 0.55, w = 0.035 + rng() * 0.02, la = rng() * 6.28, lean = 0.1 + rng() * 0.28;
    const tx = bx + Math.cos(la) * lean * h, tz = bz + Math.sin(la) * lean * h;
    const px = Math.cos(la + 1.57) * w, pz = Math.sin(la + 1.57) * w;
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, tx, h, tz);
    for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
    cs.push(bc.r, bc.g, bc.b, bc.r, bc.g, bc.b, tc.r, tc.g, tc.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3));
  return g;
}
function reeds() {
  const rng = makeRng(31);
  const pos: number[] = [], nor: number[] = [], cs: number[] = [];
  const bc = col(0x3a4a1f), tc = col(0xb2a867);
  for (let i = 0; i < 10; i++) {
    const a = rng() * 6.28, r = Math.sqrt(rng()) * 0.35, bx = Math.cos(a) * r, bz = Math.sin(a) * r;
    const h = 1.3 + rng() * 1.1, w = 0.035, la = rng() * 6.28, lean = 0.08 + rng() * 0.2;
    const tx = bx + Math.cos(la) * lean * h, tz = bz + Math.sin(la) * lean * h;
    const px = Math.cos(la + 1.57) * w, pz = Math.sin(la + 1.57) * w;
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, tx, h, tz);
    for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
    cs.push(bc.r, bc.g, bc.b, bc.r, bc.g, bc.b, tc.r, tc.g, tc.b);
  }
  const reed = new THREE.BufferGeometry();
  reed.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  reed.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  reed.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3));
  const cat = prep(new THREE.CylinderGeometry(0.035, 0.035, 0.32, 5));
  cat.translate(0.1, 1.85, 0.05);
  paint(cat, (_x, _y, _z, c) => c.set(0x4a2f1c));
  const stem = prep(new THREE.CylinderGeometry(0.012, 0.012, 1.7, 3));
  stem.translate(0.1, 0.85, 0.05);
  paint(stem, (_x, _y, _z, c) => c.set(0x6a7a3a));
  return mergeGeometries([reed, cat, stem], false)!;
}
function flowerGeo(color: number) {
  const parts: THREE.BufferGeometry[] = [];
  const rng = makeRng(color);
  for (let i = 0; i < 5; i++) {
    const x = (rng() - 0.5) * 0.5, z = (rng() - 0.5) * 0.5, h = 0.25 + rng() * 0.25;
    const s = prep(new THREE.CylinderGeometry(0.008, 0.008, h, 3)); s.translate(x, h / 2, z);
    paint(s, (_x, _y, _z, c) => c.set(0x4c7a2c));
    const f = prep(new THREE.IcosahedronGeometry(0.05, 0)); f.scale(1, 0.55, 1); f.translate(x, h, z);
    paint(f, (_x, _y, _z, c) => c.set(color));
    parts.push(s, f);
  }
  return mergeGeometries(parts, false)!;
}

type Emit = (x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, r: number, g: number, b: number, colR?: number) => void;
interface LayerDef {
  name: string; geo: THREE.BufferGeometry; mat: THREE.Material; cap: number; spacing: number; minR: number; maxR: number; rebuild: number;
  cast?: boolean; seed: number;
  accept: (x: number, z: number, i: number, j: number, h: number, t: Terrain, emit: Emit) => void;
}

class Layer {
  mesh: THREE.InstancedMesh;
  lx = 1e9; lz = 1e9;
  col: number[] = [];
  constructor(public d: LayerDef) {
    this.mesh = new THREE.InstancedMesh(d.geo, d.mat, d.cap);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(d.cap * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = !!d.cast;
    this.mesh.receiveShadow = !!d.cast;
    this.mesh.count = 0;
  }
  update(px: number, pz: number, t: Terrain, force = false) {
    const d = this.d;
    if (!force && Math.hypot(px - this.lx, pz - this.lz) < d.rebuild) return;
    this.lx = px; this.lz = pz;
    const arr = this.mesh.instanceMatrix.array as Float32Array;
    const ca = this.mesh.instanceColor!.array as Float32Array;
    let n = 0;
    this.col.length = 0;
    const emit: Emit = (x, y, z, yaw, sx, sy, sz, r, g, b, colR = 0) => {
      if (n >= d.cap) return;
      const c = Math.cos(yaw), s = Math.sin(yaw), o = n * 16;
      arr[o] = c * sx; arr[o + 1] = 0; arr[o + 2] = -s * sx; arr[o + 3] = 0;
      arr[o + 4] = 0; arr[o + 5] = sy; arr[o + 6] = 0; arr[o + 7] = 0;
      arr[o + 8] = s * sz; arr[o + 9] = 0; arr[o + 10] = c * sz; arr[o + 11] = 0;
      arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
      ca[n * 3] = r; ca[n * 3 + 1] = g; ca[n * 3 + 2] = b;
      if (colR > 0 && Math.abs(x - px) < 70 && Math.abs(z - pz) < 70) this.col.push(x, z, colR);
      n++;
    };
    const sp = d.spacing;
    const i0 = Math.floor((px - d.maxR) / sp), i1 = Math.ceil((px + d.maxR) / sp);
    const j0 = Math.floor((pz - d.maxR) / sp), j1 = Math.ceil((pz + d.maxR) / sp);
    const min2 = d.minR * d.minR, max2 = d.maxR * d.maxR;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = (i + hash2(i, j, d.seed)) * sp, z = (j + hash2(i, j, d.seed + 7)) * sp;
      const dx = x - px, dz = z - pz, d2 = dx * dx + dz * dz;
      if (d2 > max2 || d2 < min2) continue;
      if (Math.abs(x) > HALF - 8 || Math.abs(z) > HALF - 8) continue;
      d.accept(x, z, i, j, t.height(x, z), t, emit);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

export class Vegetation {
  layers: Layer[] = [];
  group = new THREE.Group();
  constructor(scene: THREE.Scene, public t: Terrain, public quality = 1) {
    const std = (r = 0.92) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: r, metalness: 0 });
    const treeMat = (k: number, ff: number, ft: number) => { const m = std(); patchWind(m, k, ff, ft); return m; };
    const coniferG = conifer(), oakG = oak(), acaciaG = acacia(), deadG = deadTree();
    const nearR = 95 * quality, farR = 480;
    const tintTree = (h: number, i: number, j: number) => 0.85 + hash2(i, j, h) * 0.3;

    const coniferFrac = (x: number, z: number, h: number) => clamp(0.3 + 0.55 * smoothstep(30, 90, h) + noise2(x * 0.004 + 10, z * 0.004) * 0.8 - (x < -300 ? 0 : 0.1));
    const coniferAcc = (x: number, z: number, i: number, j: number, h: number, t: Terrain, emit: Emit) => {
      if (t.depth(x, z) > -0.0 && h < WL + 0.3) return;
      const f = t.forest(x, z);
      const alpine = (1 - smoothstep(95, 130, h)) * smoothstep(40, 70, h) * 0.45;
      const dens = Math.max(f * 0.95, alpine);
      if (hash2(i, j, 11) > dens) return;
      if (hash2(i, j, 3) > coniferFrac(x, z, h)) return;
      if (t.slope(x, z) > 0.75) return;
      const s = 0.75 + hash2(i, j, 5) * 0.8, k = tintTree(1, i, j);
      emit(x, h - 0.3, z, hash2(i, j, 9) * 6.28, s, s * (0.85 + hash2(i, j, 13) * 0.35), s, k, k, k, 0.45 * s);
    };
    const oakAcc = (x: number, z: number, i: number, j: number, h: number, t: Terrain, emit: Emit) => {
      if (h < WL + 0.3) return;
      const f = t.forest(x, z);
      const dens = Math.max(f * 0.95, 0.04 * (1 - t.wet(x, z)) * (1 - t.rock(x, z)) * smoothstep(-300, -600, x + 200));
      if (hash2(i, j, 11) > dens || h > 100) return;
      if (hash2(i, j, 3) <= coniferFrac(x, z, h)) return;
      if (t.slope(x, z) > 0.7) return;
      const s = 0.8 + hash2(i, j, 5) * 0.75, k = 0.8 + hash2(i, j, h) * 0.45;
      emit(x, h - 0.3, z, hash2(i, j, 9) * 6.28, s, s * (0.85 + hash2(i, j, 13) * 0.3), s, k * (1 + hash2(j, i, 4) * 0.15), k, k * 0.9, 0.6 * s);
    };
    const defs: LayerDef[] = [];
    const addTree = (name: string, geo: THREE.BufferGeometry, acc: LayerDef['accept'], sp: number, seed: number, kSway: number) => {
      defs.push({ name: name + 'N', geo, mat: treeMat(kSway, 1e9, 1e9 + 1), cap: Math.floor(1800 * quality), spacing: sp, minR: 0, maxR: nearR, rebuild: 30, cast: true, seed, accept: acc });
      defs.push({ name: name + 'F', geo, mat: treeMat(kSway, 1e9, 1e9 + 1), cap: Math.floor(9000 * quality), spacing: sp, minR: nearR - 8, maxR: farR, rebuild: 60, seed, accept: acc });
    };
    addTree('conifer', coniferG, coniferAcc, 7, 21, 0.0012);
    addTree('oak', oakG, oakAcc, 8, 31, 0.0014);
    const acaAcc: LayerDef['accept'] = (x, z, i, j, h, t, emit) => {
      if (h < WL + 1 || t.biome(x, z) !== Biome.Grass) return;
      const p = (1 - t.forest(x, z)) * 0.3 * smoothstep(-0.15, 0.5, noise2(x * 0.006 + 4, z * 0.006)) * smoothstep(-600, 100, x);
      if (hash2(i, j, 11) > p || t.slope(x, z) > 0.4) return;
      const s = 0.8 + hash2(i, j, 5) * 0.7, k = 0.85 + hash2(i, j, h) * 0.3;
      emit(x, h - 0.3, z, hash2(i, j, 9) * 6.28, s, s, s, k, k, k * 0.9, 0.4 * s);
    };
    addTree('acacia', acaciaG, acaAcc, 14, 41, 0.0009);
    const deadAcc: LayerDef['accept'] = (x, z, i, j, h, t, emit) => {
      if (h < WL + 0.5) return;
      const p = t.rock(x, z) * 0.22 + t.wet(x, z) * 0.12 + (h > 100 ? 0.03 : 0);
      if (hash2(i, j, 11) > p) return;
      const s = 0.7 + hash2(i, j, 5) * 0.8, k = 0.8 + hash2(i, j, h) * 0.3;
      emit(x, h - 0.3, z, hash2(i, j, 9) * 6.28, s, s, s, k, k, k, 0.3 * s);
    };
    addTree('dead', deadG, deadAcc, 18, 51, 0.0004);

    const bushMat = std(); patchWind(bushMat, 0.02, 150, 200);
    defs.push({
      name: 'bush', geo: bush(), mat: bushMat, cap: Math.floor(9000 * quality), spacing: 5, minR: 0, maxR: 140, rebuild: 25, seed: 61,
      accept: (x, z, i, j, h, t, emit) => {
        if (h < WL + 0.4) return;
        const f = t.forest(x, z), b = t.biome(x, z);
        if (b === Biome.Rock || b === Biome.Alpine) return;
        const p = 0.12 + f * 0.5 + t.wet(x, z) * 0.1;
        if (hash2(i, j, 11) > p) return;
        const s = 0.7 + hash2(i, j, 5) * 1.0, k = 0.7 + hash2(i, j, h) * 0.6;
        emit(x, h - 0.1, z, hash2(i, j, 9) * 6.28, s, s * 0.9, s, k, k * (0.9 + hash2(j, i, 2) * 0.3), k * 0.8);
      },
    });
    const rockMat = std(0.95);
    defs.push({
      name: 'rock', geo: rock(), mat: rockMat, cap: Math.floor(7000 * quality), spacing: 8, minR: 0, maxR: 260, rebuild: 40, seed: 71,
      accept: (x, z, i, j, h, t, emit) => {
        if (t.depth(x, z) > 0.2) return;
        const r = t.rock(x, z), sl = t.slope(x, z);
        const p = 0.05 + r * 0.7 + smoothstep(0.4, 0.9, sl) * 0.5 + (h > 90 ? 0.25 : 0);
        if (hash2(i, j, 11) > p) return;
        const s = 0.5 + Math.pow(hash2(i, j, 5), 2) * (1.2 + r * 2.5), k = 0.75 + hash2(i, j, h) * 0.5;
        emit(x, h - 0.1 * s, z, hash2(i, j, 9) * 6.28, s * 1.1, s, s, k, k * 0.97, k * 0.92, s > 1.1 ? 0.75 * s : 0);
      },
    });
    defs.push({
      name: 'boulder', geo: rock(), mat: rockMat, cap: Math.floor(1500 * quality), spacing: 36, minR: 0, maxR: 520, rebuild: 80, seed: 81,
      accept: (x, z, i, j, h, t, emit) => {
        if (t.depth(x, z) > 0.2) return;
        const r = t.rock(x, z);
        const p = 0.04 + r * 0.55 + (h > 90 ? 0.3 : 0) + smoothstep(0.5, 0.95, t.slope(x, z)) * 0.3;
        if (hash2(i, j, 11) > p) return;
        const s = 3 + hash2(i, j, 5) * 5, k = 0.7 + hash2(i, j, h) * 0.4;
        emit(x, h - 0.5 * s * 0.4, z, hash2(i, j, 9) * 6.28, s * 1.2, s * 0.9, s, k, k * 0.96, k * 0.9, 0.8 * s);
      },
    });

    const grassMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    patchWind(grassMat, 0.55, 38 * quality, 62 * quality);
    defs.push({
      name: 'grass', geo: grassTuft(), mat: grassMat, cap: Math.floor(26000 * quality), spacing: 0.8, minR: 0, maxR: 64 * quality, rebuild: 7, seed: 91,
      accept: (x, z, i, j, h, t, emit) => {
        const b = t.biome(x, z);
        if (b === Biome.Water || b === Biome.Alpine || h < WL + 0.15) return;
        const f = t.forest(x, z), w = t.wet(x, z), r = t.rock(x, z);
        let p = b === Biome.Rock ? 0.12 : 0.95 - f * 0.35;
        p *= 0.65 + 0.5 * smoothstep(-0.4, 0.4, noise2(x * 0.03, z * 0.03 + 8));
        if (hash2(i, j, 11) > p) return;
        const dry = clamp(x * 0.0012 + 0.35 + noise2(x * 0.02, z * 0.02) * 0.4);
        const k = 0.8 + hash2(i, j, 4) * 0.5;
        const rr = lerp(lerp(0.75, 0.55, dry), 0.55, f) * k, gg = lerp(lerp(0.85, 0.75, dry), 0.7, f) * k, bb = lerp(0.55, 0.4, dry) * k * (1 - r * 0.2);
        const s = (0.5 + hash2(i, j, 5) * 0.55) * (1 + dry * 0.35) * (1 + w * 0.3);
        emit(x, h - 0.02, z, hash2(i, j, 9) * 6.28, s, s * (0.8 + hash2(i, j, 6) * 0.6), s, rr, gg, bb);
      },
    });
    const reedMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    patchWind(reedMat, 0.12, 80, 120);
    defs.push({
      name: 'reed', geo: reeds(), mat: reedMat, cap: Math.floor(9000 * quality), spacing: 1.5, minR: 0, maxR: 120, rebuild: 15, seed: 101,
      accept: (x, z, i, j, h, t, emit) => {
        const d = t.depth(x, z), w = t.wet(x, z);
        const ok = (d > 0 && d < 0.75) || (d <= 0 && h < WL + 0.9 + noise2(x * 0.1, z * 0.1) * 0.5 && h > WL - 0.2) || (w > 0.3 && h < WL + 1.4 && d < 0.8);
        if (!ok || h > 60) return;
        if (hash2(i, j, 11) > 0.65) return;
        const s = 0.7 + hash2(i, j, 5) * 0.7, k = 0.85 + hash2(i, j, 4) * 0.3;
        emit(x, h - 0.05, z, hash2(i, j, 9) * 6.28, s, s, s, k, k, k);
      },
    });
    const flowers: [number, number][] = [[0xf2d23a, 111], [0xf4f4f0, 121], [0x9a6ad8, 131]];
    flowers.forEach(([c, seed], fi) => {
      const fm = new THREE.MeshLambertMaterial({ vertexColors: true });
      patchWind(fm, 0.3, 30, 48);
      defs.push({
        name: 'flower' + fi, geo: flowerGeo(c), mat: fm, cap: Math.floor(3500 * quality), spacing: 1.5, minR: 0, maxR: 48, rebuild: 8, seed,
        accept: (x, z, i, j, h, t, emit) => {
          const b = t.biome(x, z);
          if (b !== Biome.Grass && b !== Biome.Forest) return;
          const patch = smoothstep(0.35, 0.6, noise2(x * 0.045 + fi * 31, z * 0.045 - fi * 17));
          if (hash2(i, j, 11) > patch * 0.8) return;
          emit(x, h, z, hash2(i, j, 9) * 6.28, 1.3, 1.3, 1.3, 1, 1, 1);
        },
      });
    });

    for (const d of defs) {
      const l = new Layer(d);
      this.layers.push(l);
      this.group.add(l.mesh);
    }
    scene.add(this.group);
  }
  update(px: number, pz: number, force = false) {
    for (const l of this.layers) l.update(px, pz, this.t, force);
  }
  /** push player (circle radius r) out of nearby trunks/boulders */
  collide(p: THREE.Vector3, r: number) {
    for (const l of this.layers) {
      const c = l.col;
      for (let k = 0; k < c.length; k += 3) {
        const dx = p.x - c[k], dz = p.z - c[k + 1];
        const rr = c[k + 2] + r;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          p.x = c[k] + (dx / d) * rr; p.z = c[k + 1] + (dz / d) * rr;
        }
      }
    }
  }
}
