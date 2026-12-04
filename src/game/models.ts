import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SpeciesDef, QuadSpec, BirdSpec } from './species';
import { noise3, clamp, smoothstep, lerp } from './util';

type V = THREE.Vector3;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = new THREE.Vector3(0, 1, 0);

type ColorFn = (tag: string, mx: number, my: number, mz: number, lx: number, ly: number, lz: number, out: THREE.Color) => void;

class Builder {
  pieces: { g: THREE.BufferGeometry; tag: string }[] = [];
  ell(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, tag: string, rotX = 0, rotY = 0, rotZ = 0, seg = 16) {
    const g = new THREE.SphereGeometry(1, seg, Math.max(6, Math.round(seg * 0.7)));
    g.applyMatrix4(new THREE.Matrix4().compose(v3(cx, cy, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ)), v3(rx, ry, rz)));
    this.pieces.push({ g, tag });
  }
  limb(a: V, b: V, rA: number, rB: number, tag: string, seg = 8) {
    const dir = b.clone().sub(a);
    const len = dir.length();
    const g = new THREE.CylinderGeometry(rB, rA, len, seg, 1);
    g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()), v3(1, 1, 1)));
    this.pieces.push({ g, tag });
  }
  path(pts: V[], r0: number, r1: number, tag: string, seg = 6) {
    for (let i = 0; i < pts.length - 1; i++) {
      const ra = lerp(r0, r1, i / (pts.length - 1)), rb = lerp(r0, r1, (i + 1) / (pts.length - 1));
      this.limb(pts[i], pts[i + 1], ra, rb, tag, seg);
      if (i > 0) this.ell(pts[i].x, pts[i].y, pts[i].z, ra * 1.02, ra * 1.02, ra * 1.02, tag, 0, 0, 0, 8);
    }
  }
  build(fn: ColorFn, off: V) {
    if (!this.pieces.length) return null;
    const c = new THREE.Color();
    const gs = this.pieces.map(({ g, tag }) => {
      const p = g.attributes.position;
      const col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        fn(tag, x + off.x, y + off.y, z + off.z, x, y, z, c);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return g;
    });
    const m = mergeGeometries(gs, false)!;
    gs.forEach((g) => g.dispose());
    return m;
  }
}

export interface ModelGeo {
  torso: THREE.BufferGeometry; head: { g: THREE.BufferGeometry; p: V } | null; legs: { g: THREE.BufferGeometry; p: V }[];
  tail: { g: THREE.BufferGeometry; p: V } | null; wings: { g: THREE.BufferGeometry; p: V; side: number }[];
  y0: number; legL: number; height: number; length: number; headTop: number;
}

const WHITE = new THREE.Color(0xf4f0e8);
function morphIt(c: THREE.Color, kind: 'white' | 'black' | 'gold' | null) {
  if (!kind) return;
  const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
  if (kind === 'white') { const w = WHITE.clone().multiplyScalar(0.55 + l * 1.6); c.lerp(w, 0.88); }
  else if (kind === 'black') c.multiplyScalar(0.14);
  else c.lerp(new THREE.Color(0xd9a23a).multiplyScalar(0.5 + l * 1.5), 0.75);
}

function buildQuad(s: QuadSpec, male: boolean, morph: 'white' | 'black' | 'gold' | null): ModelGeo {
  const { L, H, W } = s;
  const y0 = s.legL + H * 0.3;
  const T = new Builder(), Hd = new Builder(), Tl = new Builder();
  const Lg = [0, 1, 2, 3].map(() => new Builder());
  T.ell(0, y0, L * 0.24, W * 0.5, H * 0.52, L * 0.3, 'body', 0, 0, 0, 20);
  T.ell(0, y0 - H * 0.02, -L * 0.24, W * 0.49, H * 0.5, L * 0.3, 'body', 0, 0, 0, 20);
  T.ell(0, y0 - H * 0.03, 0, W * 0.47, H * 0.49, L * 0.36, 'body', 0, 0, 0, 20);
  if (s.hump) T.ell(0, y0 + H * 0.3, L * 0.2, W * 0.4, H * 0.42, L * 0.2, 'body');

  // neck + head (pivot-relative)
  const N0 = v3(0, y0 + H * 0.22, L * 0.4);
  const na = s.neckA, nd = v3(0, Math.sin(na), Math.cos(na));
  const nup = v3(0, Math.cos(na), -Math.sin(na));
  const n1 = nd.clone().multiplyScalar(s.neckL);
  Hd.limb(v3(0, -H * 0.05, -H * 0.25), n1, Math.min(W * 0.36, H * 0.4), s.headW * 0.5, 'neck', 10);
  const hp = s.headPitch, hd = v3(0, -Math.sin(hp), Math.cos(hp)), u = v3(0, Math.cos(hp), Math.sin(hp));
  const Hc = n1.clone().add(hd.clone().multiplyScalar(s.headL * 0.35));
  Hd.ell(Hc.x, Hc.y, Hc.z, s.headW * 0.5, s.headW * 0.5, s.headL * 0.5, 'head', hp, 0, 0, 18);
  const sc = Hc.clone().add(hd.clone().multiplyScalar(s.headL * 0.5 + s.snoutL * 0.1));
  Hd.ell(sc.x, sc.y, sc.z, s.snoutW * 0.5, s.snoutW * 0.42, s.snoutL * 0.55, 'head', hp, 0, 0, 14);
  const tip = sc.clone().add(hd.clone().multiplyScalar(s.snoutL * 0.5));
  Hd.ell(tip.x, tip.y, tip.z, Math.max(0.012, s.snoutW * 0.2), Math.max(0.01, s.snoutW * 0.15), Math.max(0.01, s.snoutW * 0.15), 'dark', hp, 0, 0, 8);
  for (const side of [-1, 1]) {
    const e = Hc.clone().add(hd.clone().multiplyScalar(s.headL * 0.12)).add(v3(side * s.headW * 0.44, 0, 0)).add(u.clone().multiplyScalar(s.headW * 0.12));
    const er = Math.max(0.012, s.headW * 0.1);
    Hd.ell(e.x, e.y, e.z, er, er, er, 'dark', 0, 0, 0, 8);
    const base = Hc.clone().sub(hd.clone().multiplyScalar(s.headL * 0.16)).add(u.clone().multiplyScalar(s.headW * 0.4)).add(v3(side * s.headW * 0.32, 0, 0));
    if (s.earType === 'point' || s.earType === 'long') {
      const k = s.earType === 'long' ? 0.12 : 0.55;
      const tp = base.clone().add(v3(side * s.earL * k, 0, 0)).add(u.clone().multiplyScalar(s.earL * 0.9)).sub(hd.clone().multiplyScalar(s.earL * (s.earType === 'long' ? 0.4 : 0.1)));
      Hd.limb(base, tp, s.earW, 0.006, 'head', 6);
    } else if (s.earType === 'round') Hd.ell(base.x, base.y + s.earW * 0.4, base.z, s.earW, s.earW, s.earW * 0.5, 'head', 0, 0, 0, 8);
    else if (s.earType === 'flap') {
      const ec = Hc.clone().add(v3(side * (s.headW * 0.62), -s.earL * 0.12, -s.headL * 0.12));
      Hd.ell(ec.x, ec.y, ec.z, 0.045, s.earL * 0.5, s.earL * 0.42, 'neck', 0, 0, side * 0.15, 14);
    }
    if (s.tusks) {
      const b = Hc.clone().add(hd.clone().multiplyScalar(s.headL * 0.38)).add(v3(side * s.headW * 0.28, -s.headW * 0.25, 0));
      Hd.path([b, b.clone().add(v3(side * 0.05, -0.18, 0.3)), b.clone().add(v3(side * 0.07, -0.18, 0.6)), b.clone().add(v3(side * 0.05, 0.0, 0.85))], 0.055, 0.012, 'ivory', 6);
    }
    if (s.antlers && male) {
      const r = Hc.clone().add(u.clone().multiplyScalar(s.headW * 0.42)).sub(hd.clone().multiplyScalar(s.headL * 0.12)).add(v3(side * s.headW * 0.18, 0, 0));
      const b1 = r.clone().add(v3(side * 0.1, 0.22, -0.1)), b2 = b1.clone().add(v3(side * 0.12, 0.26, -0.12)), b3 = b2.clone().add(v3(side * 0.06, 0.3, 0.02)), b4 = b3.clone().add(v3(side * 0.0, 0.2, 0.14));
      Hd.path([r, b1, b2, b3, b4], 0.03, 0.01, 'horn', 5);
      for (const [pt, dx, dy, dz] of [[b1, 0.05, 0.22, 0.14], [b2, 0.05, 0.26, 0.16], [b3, 0.03, 0.22, 0.1], [r, 0.02, 0.18, 0.12]] as [V, number, number, number][])
        Hd.limb(pt, pt.clone().add(v3(side * dx, dy, dz)), 0.016, 0.005, 'horn', 4);
    }
    if (s.horns === 'bison') {
      const r = Hc.clone().add(u.clone().multiplyScalar(s.headW * 0.3)).add(v3(side * s.headW * 0.5, 0, 0));
      Hd.path([r, r.clone().add(v3(side * 0.16, 0.03, -0.02)), r.clone().add(v3(side * 0.25, 0.14, 0.02)), r.clone().add(v3(side * 0.26, 0.28, 0.08))], 0.045, 0.01, 'dark', 6);
    }
    if (s.horns === 'goat') {
      const r = Hc.clone().add(u.clone().multiplyScalar(s.headW * 0.4)).add(v3(side * s.headW * 0.18, 0, 0));
      Hd.path([r, r.clone().add(v3(side * 0.02, 0.12, -0.03)), r.clone().add(v3(side * 0.04, 0.2, -0.12)), r.clone().add(v3(side * 0.05, 0.22, -0.22))], 0.025, 0.005, 'dark', 5);
    }
    if (s.ossicones) {
      const r = Hc.clone().add(u.clone().multiplyScalar(s.headW * 0.42)).add(v3(side * s.headW * 0.18, 0, -s.headL * 0.1));
      Hd.limb(r, r.clone().add(v3(side * 0.02, 0.17, -0.02)), 0.022, 0.016, 'neck', 5);
      const tp = r.clone().add(v3(side * 0.02, 0.18, -0.02));
      Hd.ell(tp.x, tp.y, tp.z, 0.03, 0.03, 0.03, 'dark', 0, 0, 0, 6);
    }
  }
  if (s.snoutW > 0.6) for (const side of [-1, 1]) {
    const e = Hc.clone().add(v3(side * s.headW * 0.3, s.headW * 0.42, s.headL * 0.1));
    Hd.ell(e.x, e.y, e.z, 0.07, 0.06, 0.07, 'head', 0, 0, 0, 8);
    Hd.ell(e.x, e.y, e.z + 0.02, 0.025, 0.025, 0.025, 'dark', 0, 0, 0, 6);
  }
  if (s.mane && male) {
    const mc = n1.clone().multiplyScalar(0.85).add(hd.clone().multiplyScalar(s.headL * 0.05));
    Hd.ell(mc.x, mc.y - 0.02, mc.z - 0.04, s.headW * 1.3, s.headW * 1.3, s.headL * 0.75, 'mane', 0, 0, 0, 18);
    Hd.ell(mc.x, mc.y - 0.2, mc.z - 0.2, s.headW * 1.05, s.headW * 0.9, s.headL * 0.8, 'mane', 0, 0, 0, 12);
  }
  if (s.trunk) {
    const b = Hc.clone().add(hd.clone().multiplyScalar(s.headL * 0.45)).add(v3(0, -s.headW * 0.1, 0));
    const pts: V[] = [];
    const tl = 1.55;
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(b.clone().add(v3(0, -tl * Math.pow(t, 0.85) * 0.95, 0.28 * tl * Math.sin(t * 2.0)))); }
    Hd.path(pts, s.headW * 0.26, 0.04, 'neck', 10);
  }
  if (s.manePatch && s.pattern === 'stripes') {
    for (let i = 0; i < 9; i++) {
      const t = i / 8, p = n1.clone().multiplyScalar(t).add(nup.clone().multiplyScalar(s.headW * 0.42 + 0.02));
      Hd.ell(p.x, p.y, p.z, 0.025, 0.08, 0.05, 'dark', -na * 0.5, 0, 0, 6);
    }
  }
  const headOff = N0;

  // legs
  const legPiv: V[] = [];
  const names = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
  names.forEach(([sx, fz], i) => {
    const pivY = fz > 0 ? y0 - H * 0.22 : y0 - H * 0.18;
    const piv = v3(sx * W * 0.3, pivY, fz * L * 0.3);
    legPiv.push(piv);
    const l = pivY, b = Lg[i];
    const r0 = s.legT * (fz > 0 ? 0.62 : 0.78), r1 = s.legT * 0.4, r2 = s.legT * 0.29;
    const knee = fz > 0 ? v3(0, -l * 0.5, l * 0.02) : v3(0, -l * 0.5, l * 0.12);
    const end = fz > 0 ? v3(0, -l * 0.97, 0) : v3(0, -l * 0.97, -l * 0.01);
    if (fz < 0) b.ell(0, -H * 0.1, -0.02, s.legT * 0.75, H * 0.3, s.legT * 1.0, 'body', 0, 0, 0, 10);
    b.limb(v3(0, 0, 0), knee, r0, r1, 'leg', 8);
    b.ell(knee.x, knee.y, knee.z, r1 * 1.05, r1 * 1.05, r1 * 1.05, 'leg', 0, 0, 0, 8);
    b.limb(knee, end, r1, r2, 'leg', 8);
    if (s.paws) b.ell(end.x, end.y + r2 * 0.6, end.z + r2 * 0.8, r2 * 1.5, r2 * 1.1, r2 * 2.0, 'leg', 0, 0, 0, 8);
    else b.limb(end.clone().add(v3(0, l * 0.08, 0)), end.clone().add(v3(0, 0.0, 0.0)), r2 * 1.05, r2 * 1.25, 'dark', 8);
  });

  // tail
  const T0 = v3(0, y0 + H * 0.18, -L * 0.5);
  const tl = s.tailL;
  switch (s.tail) {
    case 'stub': Tl.ell(0, 0, -tl * 0.4, 0.04, 0.05, tl * 0.5, 'tail', 0, 0, 0, 8); break;
    case 'thin': Tl.limb(v3(0, 0, 0), v3(0, -tl * 0.85, -tl * 0.2), 0.028, 0.016, 'tail', 6); Tl.ell(0, -tl * 0.95, -tl * 0.22, 0.04, 0.12, 0.04, 'dark', 0.2, 0, 0, 8); break;
    case 'tuft': Tl.limb(v3(0, 0, 0), v3(0, -tl * 0.75, -tl * 0.12), 0.032, 0.02, 'tail', 6); Tl.ell(0, -tl * 0.9, -tl * 0.14, 0.05, 0.13, 0.05, 'mane', 0.1, 0, 0, 8); break;
    case 'bushy': Tl.ell(0, -tl * 0.28, -tl * 0.42, tl * 0.17, tl * 0.17, tl * 0.5, 'tail', 0.55, 0, 0, 10); Tl.ell(0, -tl * 0.52, -tl * 0.78, tl * 0.14, tl * 0.14, tl * 0.2, 'accent', 0.55, 0, 0, 8); break;
    case 'long': Tl.path([v3(0, 0, 0), v3(0, -tl * 0.2, -tl * 0.25), v3(0, -tl * 0.3, -tl * 0.55), v3(0, -tl * 0.2, -tl * 0.85), v3(0, 0.05, -tl)], 0.06, 0.04, 'tail', 6); break;
    case 'rope': Tl.limb(v3(0, 0, 0), v3(0, -tl * 0.9, -tl * 0.1), 0.045, 0.02, 'tail', 6); Tl.ell(0, -tl, -tl * 0.1, 0.04, 0.1, 0.04, 'dark', 0, 0, 0, 6); break;
  }

  const ref = { botY: y0 - H * 0.5, topY: y0 + H * 0.5 };
  const c1 = new THREE.Color(s.main), cb = new THREE.Color(s.belly), cd = new THREE.Color(s.dark), ca = new THREE.Color(s.accent), tmp = new THREE.Color();
  const antlerC = new THREE.Color(0xcfb995), ivory = new THREE.Color(0xe8e0c8);
  const big = W > 1.0;
  const fn: ColorFn = (tag, mx, my, mz, lx, ly, lz, out) => {
    if (tag === 'dark') { out.copy(cd); morphIt(out, morph === 'white' ? null : morph); return; }
    if (tag === 'horn') { out.copy(antlerC); return; }
    if (tag === 'ivory') { out.copy(ivory); return; }
    if (tag === 'mane') { out.copy(ca); morphIt(out, morph); out.multiplyScalar(0.8 + noise3(mx * 9, my * 9, mz * 9) * 0.3); return; }
    if (tag === 'accent') { out.copy(ca); morphIt(out, morph); return; }
    const t = clamp((my - ref.botY) / (ref.topY - ref.botY));
    out.copy(cb).lerp(c1, smoothstep(0.12, 0.5, t));
    if (s.saddle) out.multiplyScalar(1 - 0.28 * smoothstep(0.6, 0.9, t));
    if (s.rump && mz < -L * 0.3 && (tag === 'body' || tag === 'tail')) out.lerp(ca, 0.85 * smoothstep(-L * 0.3, -L * 0.42, mz));
    if (s.fluff) {
      if ((mz > L * 0.12 && (tag === 'body' || tag === 'neck')) || tag === 'head') out.lerp(cd, 0.5 * smoothstep(L * 0.05, L * 0.3, mz) + (tag === 'head' ? 0.4 : 0));
      else out.lerp(ca, 0.28);
    }
    if (s.manePatch && tag === 'neck' && !s.pattern) out.lerp(cd, 0.3);
    if (s.pattern === 'stripes') {
      let st: number;
      if (tag === 'leg') st = Math.sin(ly * 34 + noise3(mx * 5, my * 5, mz * 5) * 1.2);
      else if (tag === 'head') st = Math.sin(my * 55 + mz * 18 + noise3(mx * 6, my * 6, mz * 6));
      else if (tag === 'neck') st = Math.sin(my * 28 + mz * 10 + noise3(mx * 5, my * 5, mz * 5) * 1.5);
      else st = Math.sin(mz * 17 + my * 4.5 + noise3(mx * 3, my * 3, mz * 3) * 1.8);
      const k = smoothstep(-0.12, 0.12, st);
      tmp.copy(cd); out.lerp(tmp, (1 - k) * 0.95 * (tag === 'body' ? 1 - 0.7 * smoothstep(0.28, 0.1, t) : 1));
    } else if (s.pattern === 'spots') {
      const n = noise3(mx * 11, my * 11, mz * 11) + noise3(mx * 25, my * 25, mz * 25) * 0.25;
      const ring = smoothstep(0.17, 0.22, n) * (1 - smoothstep(0.34, 0.4, n));
      out.lerp(cd, ring * (tag === 'head' ? 0.5 : 0.92) * (1 - 0.7 * smoothstep(0.3, 0.1, t)));
      if (tag === 'tail') out.lerp(cd, 0.5 * smoothstep(0, 0.5, Math.sin(lz * 30)));
    } else if (s.pattern === 'patches') {
      const r = Math.abs(noise3(mx * 3.6, my * 3.6, mz * 3.6) + 0.22 * noise3(mx * 9, my * 9, mz * 9));
      let pat = smoothstep(0.035, 0.14, r);
      if (tag === 'leg') pat *= smoothstep(-s.legL * 0.8, -s.legL * 0.3, ly) * 0.9;
      if (tag === 'head') pat *= 0.4;
      out.lerp(cd, pat * 0.95);
    }
    if (s.socks && tag === 'leg') out.lerp(cd, smoothstep(-s.legL * 0.35, -s.legL * 0.55, ly));
    const v = 0.9 + noise3(mx * 14, my * 14, mz * 14) * 0.18 + (big ? noise3(mx * 40, my * 40, mz * 40) * 0.12 : 0);
    out.multiplyScalar(v);
    morphIt(out, morph);
  };
  const torso = T.build(fn, v3(0, 0, 0))!;
  const head = Hd.build(fn, N0)!;
  const legs = Lg.map((b, i) => ({ g: b.build(fn, legPiv[i])!, p: legPiv[i] }));
  const tail = Tl.pieces.length ? { g: Tl.build(fn, T0)!, p: T0 } : null;
  const headTop = N0.y + n1.y + s.headW;
  return { torso, head: { g: head, p: headOff }, legs, tail, wings: [], y0, legL: s.legL, height: Math.max(y0 + H * 0.5, headTop), length: L, headTop };
}

function buildBird(s: BirdSpec, morph: 'white' | 'black' | 'gold' | null): ModelGeo {
  const y0 = s.legL + s.bodyH * 0.5;
  const T = new Builder(), Hd = new Builder();
  const Lg = [new Builder(), new Builder()], Wg = [new Builder(), new Builder()];
  T.ell(0, y0, 0, s.bodyH * 0.5, s.bodyH * 0.5, s.bodyL * 0.5, 'body', 0, 0, 0, 14);
  T.ell(0, y0 - s.bodyH * 0.04, s.bodyL * 0.18, s.bodyH * 0.52, s.bodyH * 0.5, s.bodyL * 0.3, 'body', 0, 0, 0, 14);
  T.ell(0, y0 + s.bodyH * 0.02, -s.bodyL * 0.5 - s.tailL * 0.35, s.bodyH * 0.32, 0.012, s.tailL * 0.55, 'tail', -0.12, 0, 0, 8);
  const N0 = v3(0, y0 + s.bodyH * 0.2, s.bodyL * 0.38);
  const nd = v3(0, Math.sin(s.neckA), Math.cos(s.neckA));
  const n1 = nd.clone().multiplyScalar(s.neckL);
  if (s.neckL > 0.3) {
    const mid = n1.clone().multiplyScalar(0.5).add(v3(0, 0.02, -0.1 * s.neckL));
    Hd.path([v3(0, 0, 0), mid, n1], s.bodyH * 0.28, s.headL * 0.32, 'neck', 7);
  } else Hd.limb(v3(0, -0.01, -s.bodyH * 0.3), n1, s.bodyH * 0.34, s.headL * 0.42, 'head', 8);
  const hc = n1.clone().add(v3(0, 0, s.headL * 0.2));
  Hd.ell(hc.x, hc.y, hc.z, s.headL * 0.42, s.headL * 0.42, s.headL * 0.52, 'head', 0, 0, 0, 12);
  const bs = hc.clone().add(v3(0, -s.headL * 0.04, s.headL * 0.45));
  if (s.flat) Hd.ell(bs.x, bs.y - 0.005, bs.z + s.beakL * 0.45, s.headL * 0.3, s.headL * 0.13, s.beakL * 0.6, 'beak', 0, 0, 0, 8);
  else Hd.limb(bs, bs.clone().add(v3(0, s.hook ? -s.beakL * 0.2 : -0.0, s.beakL)), s.headL * 0.3, 0.004, 'beak', 6);
  if (s.hook) Hd.ell(bs.x, bs.y - s.beakL * 0.12, bs.z + s.beakL * 0.55, s.headL * 0.22, s.headL * 0.26, s.beakL * 0.5, 'beak', 0.3, 0, 0, 6);
  for (const side of [-1, 1]) {
    Hd.ell(hc.x + side * s.headL * 0.38, hc.y + s.headL * 0.08, hc.z + s.headL * 0.15, s.headL * 0.09, s.headL * 0.09, s.headL * 0.09, 'eye', 0, 0, 0, 6);
  }
  if (s.crest) Hd.limb(hc.clone().add(v3(0, s.headL * 0.3, -s.headL * 0.2)), hc.clone().add(v3(0, s.headL * 0.15, -s.headL * 1.4)), 0.008, 0.002, 'eye', 4);
  [1, -1].forEach((sx, i) => {
    const piv = v3(sx * s.bodyH * 0.22, y0 - s.bodyH * 0.4, 0);
    Lg[i].limb(v3(0, 0, 0), v3(0, -s.legL, 0), 0.012 + s.bodyH * 0.03, 0.01, 'legs', 5);
    Lg[i].ell(0, -s.legL + 0.005, 0.02, 0.02 + s.bodyH * 0.06, 0.008, 0.04 + s.bodyH * 0.1, 'legs', 0, 0, 0, 6);
    void piv;
    const wp = v3(sx * s.bodyH * 0.42, y0 + s.bodyH * 0.12, s.bodyL * 0.1);
    void wp;
  });
  const sp = s.span, ch = s.chord;
  for (let i = 0; i < 2; i++) {
    const w = Wg[i];
    w.ell(sp * 0.14, 0, 0, sp * 0.14, 0.022 + s.bodyH * 0.04, ch * 0.5, 'wing', 0, 0, 0, 10);
    w.ell(sp * 0.36, 0, -ch * 0.1, sp * 0.2, 0.012, ch * 0.5, 'wing', 0, 0, 0.0, 10);
    w.ell(sp * 0.46, 0, -ch * 0.3, sp * 0.1, 0.008, ch * 0.4, 'tail', 0, 0, 0, 8);
  }
  const wPiv = [v3(s.bodyH * 0.4, y0 + s.bodyH * 0.12, s.bodyL * 0.1), v3(-s.bodyH * 0.4, y0 + s.bodyH * 0.12, s.bodyL * 0.1)];
  const lPiv = [v3(s.bodyH * 0.22, y0 - s.bodyH * 0.4, 0), v3(-s.bodyH * 0.22, y0 - s.bodyH * 0.4, 0)];
  const cm = new THREE.Color(s.main), cbl = new THREE.Color(s.belly), ch_ = new THREE.Color(s.head), cbk = new THREE.Color(s.beak), cw = new THREE.Color(s.wing), ct = new THREE.Color(s.tail), cl = new THREE.Color(s.legs);
  const fn: ColorFn = (tag, mx, my, mz, _lx, _ly, _lz, out) => {
    switch (tag) {
      case 'beak': out.copy(cbk); return;
      case 'eye': out.setRGB(0.01, 0.01, 0.01); return;
      case 'legs': out.copy(cl); return;
      case 'head': out.copy(ch_); break;
      case 'neck': out.copy(s.neckL > 0.3 ? cbl : ch_); break;
      case 'wing': out.copy(cw); break;
      case 'tail': out.copy(ct); break;
      default: {
        const t = clamp((my - (y0 - s.bodyH * 0.5)) / s.bodyH);
        out.copy(cbl).lerp(cm, smoothstep(0.1, 0.6, t));
      }
    }
    out.multiplyScalar(0.9 + noise3(mx * 25, my * 25, mz * 25) * 0.25);
    morphIt(out, morph);
  };
  const torso = T.build(fn, v3(0, 0, 0))!;
  const head = Hd.build(fn, N0)!;
  return {
    torso, head: { g: head, p: N0 }, legs: Lg.map((b, i) => ({ g: b.build(fn, lPiv[i])!, p: lPiv[i] })), tail: null,
    wings: Wg.map((b, i) => ({ g: b.build(fn, wPiv[i])!, p: wPiv[i], side: i === 0 ? 1 : -1 })), y0, legL: s.legL, height: y0 + s.neckL + 0.1, length: s.bodyL, headTop: y0 + s.neckL,
  };
}

const cache = new Map<string, ModelGeo>();
export function getModel(sp: SpeciesDef, male: boolean, morph: 'white' | 'black' | 'gold' | null) {
  const key = `${sp.id}|${male ? 1 : 0}|${morph || ''}`;
  let m = cache.get(key);
  if (!m) {
    m = sp.model.kind === 'quad' ? buildQuad(sp.model, male, morph) : buildBird(sp.model, morph);
    cache.set(key, m);
  }
  return m;
}

// Stage 5 — material fidelity: a MeshPhysicalMaterial with a soft `sheen`
// gives furred/feathered coats a subtle highlight glow (cloth/coat sheen),
// lending the procedural animals a material identity beyond a flat standard
// material. Shared module-level singleton, intentionally not disposed (see
// Engine.disposeScene) so a fresh Engine reuses it.
const MAT = new THREE.MeshPhysicalMaterial({
  vertexColors: true,
  roughness: 0.86,
  metalness: 0,
  sheen: 0.6,
  sheenRoughness: 0.5,
  sheenColor: new THREE.Color(0xfff2dd),
});

// Wings are authored once and mirrored with a negative X scale on one side,
// which flips triangle winding. A FrontSide material would cull the mirrored
// wing's outer faces, so wings render double-sided.
const WING_MAT = MAT.clone();
WING_MAT.side = THREE.DoubleSide;

export interface Rig {
  root: THREE.Group; body: THREE.Group; torso: THREE.Mesh; head: THREE.Group; legs: THREE.Group[]; tail: THREE.Group | null; wings: THREE.Group[]; geo: ModelGeo;
  meshes: THREE.Mesh[];
}
export function createRig(sp: SpeciesDef, male: boolean, morph: 'white' | 'black' | 'gold' | null): Rig {
  const geo = getModel(sp, male, morph);
  const root = new THREE.Group();
  const body = new THREE.Group(); // pitches/rolls with terrain
  root.add(body);
  const meshes: THREE.Mesh[] = [];
  const mk = (g: THREE.BufferGeometry, parent: THREE.Object3D) => {
    const m = new THREE.Mesh(g, MAT);
    m.castShadow = true;
    meshes.push(m);
    parent.add(m);
    return m;
  };
  const torso = mk(geo.torso, body);
  const pv = (p: V) => { const gr = new THREE.Group(); gr.position.copy(p); return gr; };
  const head = pv(geo.head!.p);
  mk(geo.head!.g, head);
  body.add(head);
  const legs = geo.legs.map((l) => { const gr = pv(l.p); mk(l.g, gr); body.add(gr); return gr; });
  let tail: THREE.Group | null = null;
  if (geo.tail) { tail = pv(geo.tail.p); mk(geo.tail.g, tail); body.add(tail); }
  const wings = geo.wings.map((w) => { const gr = pv(w.p); const inner = new THREE.Group(); inner.scale.x = w.side; const m = new THREE.Mesh(w.g, WING_MAT); m.castShadow = true; meshes.push(m); inner.add(m); gr.add(inner); body.add(gr); return gr; });
  // Each part's geometry is authored in its own pivot-local frame; the pivot
  // group above translates it into world space (the colour function samples
  // using local + pivot offset).
  return { root, body, torso, head, legs, tail, wings, geo, meshes };
}

/** Dispose every geometry held by the model cache and drop the cache. */
export function disposeModels() {
  const seen = new Set<THREE.BufferGeometry>();
  const add = (g?: THREE.BufferGeometry | null) => { if (g && !seen.has(g)) { seen.add(g); try { g.dispose(); } catch { /* */ } } };
  cache.forEach((m) => {
    add(m.torso);
    add(m.head?.g);
    m.legs.forEach((l) => add(l.g));
    add(m.tail?.g);
    m.wings.forEach((w) => add(w.g));
  });
  cache.clear();
}
