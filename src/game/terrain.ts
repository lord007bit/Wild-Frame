import * as THREE from 'three';
import { fbm, ridged, smoothstep, clamp, lerp, noise2, hash2 } from './util';

export const WORLD = 2048;
export const HALF = 1024;
export const CELL = 2;
export const N = 1024;
export const NG = N + 1;
export const WL = 2.0;
export const MG = 512; // mask grid (4m)
export const MCELL = WORLD / MG;
export const CHUNK = 128;
export const NCH = WORLD / CHUNK;

export enum Biome { Grass, Forest, Wetland, Rock, Alpine, Water }
export const BIOME_NAMES = ['Savanna Grassland', 'Dense Forest', 'Wetlands', 'Rocky Badlands', 'Alpine Mountains', 'Waters'];

export interface RiverPt { x: number; z: number; w: number; h: number }

const RIVERS: { pts: [number, number][]; w0: number; w1: number }[] = [
  { pts: [[-140, -700], [-90, -560], [-150, -400], [-80, -250], [-40, -110], [60, -10], [150, 70], [225, 112]], w0: 3, w1: 8 },
  { pts: [[430, 200], [470, 330], [380, 470], [220, 540], [40, 520], [-160, 470], [-330, 440]], w0: 8, w1: 6 },
  { pts: [[-760, -60], [-620, -140], [-460, -170], [-300, -230], [-160, -260], [-90, -252]], w0: 2.5, w1: 4 },
];

function catmull(p: [number, number][], step: number) {
  const out: [number, number][] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[Math.max(0, i - 1)], p1 = p[i], p2 = p[i + 1], p3 = p[Math.min(p.length - 1, i + 2)];
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const n = Math.max(2, Math.floor(len / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

export class Terrain {
  heights = new Float32Array(NG * NG);
  river = new Float32Array(NG * NG).fill(-999);
  forestG = new Uint8Array(MG * MG);
  wetG = new Uint8Array(MG * MG);
  rockG = new Uint8Array(MG * MG);
  biomeG = new Uint8Array(MG * MG);
  rivers: RiverPt[][] = [];
  shorePts: THREE.Vector2[] = [];
  deepPts: THREE.Vector2[] = [];
  waterTex!: THREE.DataTexture;

  private raw(x: number, z: number) {
    let h = 16 + fbm(x * 0.0011 + 3.1, z * 0.0011 - 1.7, 4) * 12 + fbm(x * 0.0045, z * 0.0045, 4) * 6 + fbm(x * 0.02 + 9, z * 0.02, 3) * 1.1;
    const mw = fbm(x * 0.002 + 5, z * 0.002, 2) * 160;
    const mount = smoothstep(-260, -760, z + mw);
    if (mount > 0) h += mount * (ridged(x * 0.0032 + 7, z * 0.0032, 5) * 190 + 30 + fbm(x * 0.02, z * 0.02, 3) * 8);
    const edge = smoothstep(780, 1010, Math.max(Math.abs(x), Math.abs(z)));
    if (edge > 0) h += edge * (90 + ridged(x * 0.006, z * 0.006, 4) * 120);
    const rock = this.rockMask(x, z);
    if (rock > 0) {
      h += rock * ridged(x * 0.008 + 2, z * 0.008, 4) * 40;
      const t = h / 7, fl = Math.floor(t), fr = t - fl;
      h = lerp(h, (fl + smoothstep(0.55, 0.95, fr)) * 7, rock * 0.7);
    }
    const dl = Math.hypot(x - 330, (z - 120) * 1.2) / 175;
    if (dl < 1.5) {
      const bed = -5 + 9 * dl * dl + noise2(x * 0.03, z * 0.03) * 0.5;
      h = lerp(h, bed, smoothstep(1.5, 0.95, dl));
    }
    const dw = Math.hypot(x + 460, (z - 430) * 1.1) / 330;
    if (dw < 1) {
      const target = 2.3 + fbm(x * 0.035 + 11, z * 0.035, 3) * 1.1 + fbm(x * 0.008, z * 0.008, 2) * 0.4;
      h = lerp(h, target, smoothstep(1.0, 0.45, dw));
    }
    return h;
  }
  rockMask(x: number, z: number) {
    return smoothstep(420, 700, x) * smoothstep(-500, -200, z) * smoothstep(520, 250, z) * (0.55 + 0.45 * smoothstep(-0.2, 0.3, fbm(x * 0.004, z * 0.004, 2)));
  }
  wetMask(x: number, z: number) {
    const dw = Math.hypot(x + 460, (z - 430) * 1.1) / 330;
    return smoothstep(1.05, 0.5, dw);
  }

  async bake(progress: (p: number, msg: string) => void) {
    const rows = 32;
    for (let j0 = 0; j0 < NG; j0 += rows) {
      for (let j = j0; j < Math.min(NG, j0 + rows); j++) {
        const z = -HALF + j * CELL;
        for (let i = 0; i < NG; i++) this.heights[j * NG + i] = this.raw(-HALF + i * CELL, z);
      }
      progress(0.05 + 0.3 * (j0 / NG), 'Sculpting terrain');
      await new Promise((r) => setTimeout(r, 0));
    }
    progress(0.38, 'Carving rivers');
    await new Promise((r) => setTimeout(r, 0));
    this.carveRivers();
    progress(0.5, 'Mapping ecosystems');
    await new Promise((r) => setTimeout(r, 0));
    this.buildMasks();
    progress(0.56, 'Charting waterways');
    await new Promise((r) => setTimeout(r, 0));
    this.buildWater();
  }

  private carveRivers() {
    const K = new Float32Array(NG * NG);
    const B = new Float32Array(NG * NG);
    for (const def of RIVERS) {
      const pts = catmull(def.pts, 6);
      const g = pts.map((p) => this.raw(p[0], p[1]));
      const prof: number[] = [];
      let m = 1e9;
      for (let i = 0; i < g.length; i++) { m = Math.min(m, g[i]); prof.push(m); }
      for (let pass = 0; pass < 6; pass++) {
        for (let i = 1; i < prof.length - 1; i++) prof[i] = (prof[i - 1] + prof[i] + prof[i + 1]) / 3;
      }
      // gentle descent & end level
      for (let i = 1; i < prof.length; i++) prof[i] = Math.min(prof[i], prof[i - 1] - 0.01);
      const last = prof.length - 1;
      for (let i = 0; i <= last; i++) {
        const t = i / last;
        if (t > 0.8) prof[i] = lerp(prof[i], Math.max(WL + 0.15, Math.min(prof[i], WL + 0.9)), smoothstep(0.8, 1, t));
      }
      const rv: RiverPt[] = [];
      pts.forEach((p, i) => {
        const t = i / (pts.length - 1);
        const w = lerp(def.w0, def.w1, t);
        const surf = prof[i] - 0.1;
        rv.push({ x: p[0], z: p[1], w, h: surf });
        const R = w * 3.3 + 2;
        const ci = Math.round((p[0] + HALF) / CELL), cj = Math.round((p[1] + HALF) / CELL);
        const rc = Math.ceil(R / CELL);
        for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
          const ii = ci + di, jj = cj + dj;
          if (ii < 0 || jj < 0 || ii >= NG || jj >= NG) continue;
          const x = -HALF + ii * CELL, z = -HALF + jj * CELL;
          const d = Math.hypot(x - p[0], z - p[1]);
          if (d > R) continue;
          const k = 1 - smoothstep(w * 0.8, w * 3.2, d);
          const dd = clamp(d / w);
          const bed = prof[i] - 0.9 - 0.8 * (1 - dd * dd) - w * 0.08;
          const idx = jj * NG + ii;
          if (k > K[idx]) { K[idx] = k; B[idx] = bed; }
          if (d < w * 1.25) this.river[idx] = Math.max(this.river[idx], surf);
        }
      });
      this.rivers.push(rv);
    }
    for (let i = 0; i < K.length; i++) if (K[i] > 0) this.heights[i] = lerp(this.heights[i], B[i], K[i]);
  }

  private buildMasks() {
    for (let j = 0; j < MG; j++) for (let i = 0; i < MG; i++) {
      const x = -HALF + (i + 0.5) * MCELL, z = -HALF + (j + 0.5) * MCELL;
      const h = this.height(x, z);
      const rock = this.rockMask(x, z);
      const wet = this.wetMask(x, z);
      let moist = fbm(x * 0.0023 + 50, z * 0.0023 + 20, 3) - x * 0.00035 + 0.08;
      const near = this.depth(x, z);
      if (near > 0) moist = -1;
      let f = smoothstep(-0.02, 0.28, moist) * (1 - smoothstep(70, 125, h)) * (1 - rock * 0.9) * (1 - wet * 0.8);
      f *= 0.85 + 0.15 * smoothstep(-0.3, 0.3, noise2(x * 0.01, z * 0.01));
      const idx = j * MG + i;
      this.forestG[idx] = Math.round(clamp(f) * 255);
      this.wetG[idx] = Math.round(clamp(wet) * 255);
      this.rockG[idx] = Math.round(clamp(rock) * 255);
      const s = this.slope(x, z);
      let b: Biome;
      if (h < WL - 0.1 || near > 0.05) b = Biome.Water;
      else if (h > 95 + noise2(x * 0.01, z * 0.01) * 12) b = Biome.Alpine;
      else if (rock > 0.45 || s > 0.85) b = Biome.Rock;
      else if (wet > 0.3) b = Biome.Wetland;
      else if (f > 0.5) b = Biome.Forest;
      else b = Biome.Grass;
      this.biomeG[idx] = b;
    }
  }

  private buildWater() {
    const S = 512;
    const data = new Uint8Array(S * S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const d = this.depth(-HALF + (i + 0.5) * MCELL, -HALF + (j + 0.5) * MCELL);
      data[j * S + i] = Math.round(clamp(d / 6) * 255);
    }
    this.waterTex = new THREE.DataTexture(data, S, S, THREE.RedFormat, THREE.UnsignedByteType);
    this.waterTex.magFilter = THREE.LinearFilter;
    this.waterTex.minFilter = THREE.LinearFilter;
    this.waterTex.needsUpdate = true;
    for (let z = -HALF + 8; z < HALF - 8; z += 14) for (let x = -HALF + 8; x < HALF - 8; x += 14) {
      const d = this.depth(x, z);
      if (d > 0.15 && d < 0.55 && (x * x + z * z) > 10) this.shorePts.push(new THREE.Vector2(x, z));
      if (d > 1.6 && this.height(x, z) < WL + 5 && Math.abs(x) < 950 && Math.abs(z) < 950) this.deepPts.push(new THREE.Vector2(x, z));
    }
  }

  height(x: number, z: number) {
    const fx = clamp((x + HALF) / CELL, 0, N - 0.001), fz = clamp((z + HALF) / CELL, 0, N - 0.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const tx = fx - i, tz = fz - j;
    const k = j * NG + i, H = this.heights;
    return (H[k] * (1 - tx) + H[k + 1] * tx) * (1 - tz) + (H[k + NG] * (1 - tx) + H[k + NG + 1] * tx) * tz;
  }
  slope(x: number, z: number) {
    const e = 1.5;
    const dx = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e);
    const dz = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e);
    return Math.hypot(dx, dz);
  }
  surface(x: number, z: number) {
    const fx = clamp((x + HALF) / CELL, 0, N), fz = clamp((z + HALF) / CELL, 0, N);
    const r = this.river[Math.round(fz) * NG + Math.round(fx)];
    const g = this.height(x, z);
    if (r > -900 && r > g) return r;
    return g < WL ? WL : -999;
  }
  depth(x: number, z: number) {
    const s = this.surface(x, z);
    return s < -900 ? 0 : s - this.height(x, z);
  }
  g8(arr: Uint8Array, x: number, z: number) {
    const fx = clamp((x + HALF) / MCELL - 0.5, 0, MG - 1.001), fz = clamp((z + HALF) / MCELL - 0.5, 0, MG - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const k = j * MG + i;
    return ((arr[k] * (1 - tx) + arr[k + 1] * tx) * (1 - tz) + (arr[k + MG] * (1 - tx) + arr[k + MG + 1] * tx) * tz) / 255;
  }
  forest(x: number, z: number) { return this.g8(this.forestG, x, z); }
  wet(x: number, z: number) { return this.g8(this.wetG, x, z); }
  rock(x: number, z: number) { return this.g8(this.rockG, x, z); }
  biome(x: number, z: number): Biome {
    const i = clamp(Math.floor((x + HALF) / MCELL), 0, MG - 1), j = clamp(Math.floor((z + HALF) / MCELL), 0, MG - 1);
    return this.biomeG[j * MG + i] as Biome;
  }
  normal(x: number, z: number, out: THREE.Vector3) {
    const e = 1.2;
    const dx = this.height(x + e, z) - this.height(x - e, z);
    const dz = this.height(x, z + e) - this.height(x, z - e);
    return out.set(-dx, 2 * e, -dz).normalize();
  }
  /** march a ray against terrain; returns distance or Infinity */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxD = 1500) {
    let t = 1.5, step = 1.5;
    let prevT = 0;
    while (t < maxD) {
      const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      if (Math.abs(x) > HALF || Math.abs(z) > HALF) return Infinity;
      if (y < this.height(x, z)) {
        let a = prevT, b = t;
        for (let k = 0; k < 6; k++) {
          const m = (a + b) / 2;
          if (oy + dy * m < this.height(ox + dx * m, oz + dz * m)) b = m; else a = m;
        }
        return b;
      }
      prevT = t;
      t += step;
      step = Math.min(step * 1.03, 14);
    }
    return Infinity;
  }
  /** line-of-sight between two points against terrain */
  los(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const d = Math.hypot(dx, dy, dz);
    if (d < 3) return true;
    const n = Math.min(40, Math.ceil(d / 6));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (ay + dy * t < this.height(ax + dx * t, az + dz * t) + 0.15) return false;
    }
    return true;
  }
}

// ----- textures & materials -----
export function makeDetailTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const vn = (x: number, y: number, p: number, s: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const h = (a: number, b: number) => hash2(((a % p) + p) % p, ((b % p) + p) % p, s);
    return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0, a = 0.5, tot = 0;
    for (let o = 0; o < 5; o++) {
      const p = 4 << o;
      v += vn((x / S) * p, (y / S) * p, p, o + 3) * a; tot += a; a *= 0.55;
    }
    v = clamp((v / tot - 0.5) * 1.8 + 0.5);
    const g = Math.round(v * 255);
    const k = (y * S + x) * 4;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = g; img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

export function makeTerrainMaterial(tex: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, map: tex });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <map_fragment>',
      `vec4 d1 = texture2D(map, vMapUv); vec4 d2 = texture2D(map, vMapUv*0.137+vec2(.31,.77)); vec4 d3 = texture2D(map, vMapUv*6.3);
       float dl = (0.55+d1.r*0.9)*(0.7+d2.r*0.6)*(0.8+d3.r*0.4);
       diffuseColor.rgb *= dl;`
    );
  };
  return m;
}

const C = (h: number) => new THREE.Color(h);
const cGrass = C(0x7d8c46), cLush = C(0x4f8034), cDry = C(0xa59a58), cForest = C(0x2c4a22), cMoss = C(0x3c5a2a), cWet = C(0x56622f), cMud = C(0x5a4a33),
  cRock = C(0x7b756c), cRock2 = C(0x5f5a54), cAlp = C(0x8e8c86), cSnow = C(0xeef3f7), cSand = C(0xb7a679), cRed = C(0x9a6a48);
const tmpC = new THREE.Color();

export function terrainColor(t: Terrain, x: number, z: number, h: number, slope: number, out: THREE.Color) {
  const n1 = noise2(x * 0.045, z * 0.045), n2 = noise2(x * 0.19 + 5, z * 0.19);
  const forest = t.forest(x, z), wet = t.wet(x, z), rock = t.rock(x, z);
  out.copy(cGrass).lerp(cLush, clamp(0.5 + n1 * 0.9 - x * 0.0003)).lerp(cDry, clamp(x * 0.0012 + z * 0.0004 + n1 * 0.3 - 0.2));
  out.lerp(cForest, forest * 0.85).lerp(cMoss, forest * clamp(n2 * 0.6 + 0.3) * 0.5);
  out.lerp(cWet, wet * 0.9);
  const mud = smoothstep(WL + 0.9, WL - 0.3, h) * (1 - rock);
  out.lerp(cMud, wet > 0.2 ? mud : mud * 0.4);
  const sand = smoothstep(WL + 1.3, WL + 0.1, h) * smoothstep(0.1, 0.5, 1 - wet) * smoothstep(WL - 3, WL - 0.4, h);
  out.lerp(cSand, sand * 0.8);
  tmpC.copy(cRock).lerp(cRock2, clamp(0.5 + n1)).lerp(cRed, rock * 0.35 * clamp(0.5 + n2));
  out.lerp(tmpC, Math.max(rock * 0.9, smoothstep(0.5, 0.95, slope)));
  const alp = smoothstep(80, 110, h + n1 * 10);
  out.lerp(cAlp, alp * 0.8);
  out.lerp(cSnow, smoothstep(135, 165, h + n1 * 14) * (1 - smoothstep(0.7, 1.2, slope)));
  const sh = 0.9 + n2 * 0.12;
  out.multiplyScalar(sh);
}

export class TerrainRenderer {
  group = new THREE.Group();
  chunks = new Map<number, { mesh: THREE.Mesh; lod: number }>();
  mat: THREE.Material;
  constructor(public scene: THREE.Scene, public t: Terrain) {
    this.mat = makeTerrainMaterial(makeDetailTexture());
    scene.add(this.group);
  }
  build(cx: number, cz: number, lod: number) {
    const segs = lod === 0 ? 64 : 16;
    const step = CHUNK / segs;
    const x0 = -HALF + cx * CHUNK, z0 = -HALF + cz * CHUNK;
    const side = segs + 3;
    const pos = new Float32Array(side * side * 3), nor = new Float32Array(side * side * 3), col = new Float32Array(side * side * 3), uv = new Float32Array(side * side * 2);
    const nv = new THREE.Vector3(), cc = new THREE.Color();
    let v = 0;
    for (let iz = -1; iz <= segs + 1; iz++) for (let ix = -1; ix <= segs + 1; ix++) {
      const cix = clamp(ix, 0, segs), ciz = clamp(iz, 0, segs);
      const x = x0 + cix * step, z = z0 + ciz * step;
      let h = this.t.height(x, z);
      const skirt = ix !== cix || iz !== ciz;
      this.t.normal(x, z, nv);
      terrainColor(this.t, x, z, h, Math.hypot(nv.x, nv.z) / nv.y, cc);
      if (skirt) h -= lod === 0 ? 6 : 14;
      pos[v * 3] = x - x0 - CHUNK / 2; pos[v * 3 + 1] = h; pos[v * 3 + 2] = z - z0 - CHUNK / 2;
      nor[v * 3] = nv.x; nor[v * 3 + 1] = nv.y; nor[v * 3 + 2] = nv.z;
      col[v * 3] = cc.r; col[v * 3 + 1] = cc.g; col[v * 3 + 2] = cc.b;
      uv[v * 2] = x / 7; uv[v * 2 + 1] = z / 7;
      v++;
    }
    const idx = new Uint32Array(segs * 2 + 2 > 0 ? (side - 1) * (side - 1) * 6 : 0);
    let k = 0;
    for (let j = 0; j < side - 1; j++) for (let i = 0; i < side - 1; i++) {
      const a = j * side + i, b = a + 1, c = a + side, d = c + 1;
      idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, this.mat);
    mesh.position.set(x0 + CHUNK / 2, 0, z0 + CHUNK / 2);
    mesh.receiveShadow = true;
    return mesh;
  }
  update(px: number, pz: number, maxBuild = 2, radius = 1250) {
    let built = 0;
    const cands: { key: number; cx: number; cz: number; d: number; want: number }[] = [];
    for (let cz = 0; cz < NCH; cz++) for (let cx = 0; cx < NCH; cx++) {
      const mx = -HALF + (cx + 0.5) * CHUNK, mz = -HALF + (cz + 0.5) * CHUNK;
      const d = Math.hypot(mx - px, mz - pz);
      const key = cz * NCH + cx;
      const cur = this.chunks.get(key);
      if (d > radius) { if (cur) cur.mesh.visible = false; continue; }
      const want = d < 340 ? 0 : 1;
      if (cur && cur.lod === want) { cur.mesh.visible = true; continue; }
      cands.push({ key, cx, cz, d, want });
    }
    cands.sort((a, b) => a.d - b.d);
    for (const c of cands) {
      if (built >= maxBuild) break;
      const old = this.chunks.get(c.key);
      const mesh = this.build(c.cx, c.cz, c.want);
      this.group.add(mesh);
      if (old) { this.group.remove(old.mesh); old.mesh.geometry.dispose(); }
      this.chunks.set(c.key, { mesh, lod: c.want });
      built++;
    }
  }
  warm(px: number, pz: number) {
    for (let i = 0; i < 8; i++) this.update(px, pz, 40, 600);
    this.update(px, pz, 400, 1250);
  }
}

export function bakeMapCanvas(t: Terrain, size = 512) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const tmp = new THREE.Color();
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = -HALF + ((i + 0.5) / size) * WORLD, z = -HALF + ((j + 0.5) / size) * WORLD;
    const h = t.height(x, z);
    const d = t.depth(x, z);
    const sl = (t.height(x - 4, z - 4) - t.height(x + 4, z + 4)) * 0.035;
    let r: number, g: number, b: number;
    if (d > 0.05) {
      const k = clamp(d / 6);
      r = lerp(70, 22, k); g = lerp(120, 62, k); b = lerp(140, 100, k);
    } else {
      terrainColor(t, x, z, h, t.slope(x, z), tmp);
      const s = (v: number) => Math.pow(v, 1 / 2.2) * 255;
      const shade = 1 + clamp(sl, -0.5, 0.5);
      r = s(tmp.r) * shade; g = s(tmp.g) * shade; b = s(tmp.b) * shade;
    }
    const k = (j * size + i) * 4;
    img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
