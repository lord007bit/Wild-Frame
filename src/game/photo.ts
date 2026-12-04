import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util';
import { SpeciesDef, BEHAVIORS } from './species';
import { Terrain } from './terrain';
import { Atmosphere } from './atmosphere';

// ------------ Gear catalogue ------------
export interface BodyDef { id: string; name: string; desc: string; price: number; level: number; fps: number; isoMin: number; isoMax: number; noise: number; stab: number; afSpeed: number }
export interface LensDef { id: string; name: string; desc: string; price: number; level: number; fmin: number; fmax: number; apWide: number; apTele: number; stab: number; sharp: number }
export interface UpgradeDef { id: string; name: string; desc: string; price: number; level: number }

export const BODIES: BodyDef[] = [
  { id: 'dslr1', name: 'Ranger D200', desc: 'Reliable entry DSLR. 3 fps, ISO 100–3200, basic stabilisation.', price: 0, level: 1, fps: 3, isoMin: 100, isoMax: 3200, noise: 1.0, stab: 0.35, afSpeed: 1.2 },
  { id: 'mir1', name: 'Alpha M5 Mirrorless', desc: '6 fps, ISO up to 12,800, in-body stabilisation, faster autofocus.', price: 2400, level: 3, fps: 6, isoMin: 100, isoMax: 12800, noise: 0.7, stab: 0.6, afSpeed: 2.2 },
  { id: 'pro1', name: 'Pinnacle Z9 Pro', desc: 'Flagship. 12 fps, ISO 50–51,200, superb noise control and tracking AF.', price: 9000, level: 8, fps: 12, isoMin: 50, isoMax: 51200, noise: 0.42, stab: 0.82, afSpeed: 3.6 },
];
export const LENSES: LensDef[] = [
  { id: 'kit', name: '24–70mm f/2.8', desc: 'Versatile standard zoom for landscapes and close encounters.', price: 0, level: 1, fmin: 24, fmax: 70, apWide: 2.8, apTele: 2.8, stab: 0, sharp: 0.9 },
  { id: 'tele1', name: '70–200mm f/2.8', desc: 'Fast telephoto zoom. A wildlife photographer\'s workhorse.', price: 1200, level: 2, fmin: 70, fmax: 200, apWide: 2.8, apTele: 2.8, stab: 0.1, sharp: 0.95 },
  { id: 'tele2', name: '100–400mm f/4.5–5.6', desc: 'Long reach for skittish herds.', price: 2800, level: 4, fmin: 100, fmax: 400, apWide: 4.5, apTele: 5.6, stab: 0.15, sharp: 0.95 },
  { id: 'super', name: '200–600mm f/6.3', desc: 'Super-telephoto zoom for distant predators and raptors.', price: 6500, level: 6, fmin: 200, fmax: 600, apWide: 6.3, apTele: 6.3, stab: 0.2, sharp: 0.97 },
  { id: 'prime', name: '500mm f/4 Prime', desc: 'Legendary fixed super-telephoto. Unmatched sharpness and light gathering.', price: 11000, level: 9, fmin: 500, fmax: 500, apWide: 4, apTele: 4, stab: 0.3, sharp: 1.0 },
];
export const UPGRADES: UpgradeDef[] = [
  { id: 'scent', name: 'Scent Neutraliser', desc: 'Animals detect your smell at 40% of the normal range.', price: 800, level: 2 },
  { id: 'quiet', name: 'Silent Shutter Kit', desc: 'Camera shutter makes far less noise, so animals are not startled.', price: 600, level: 2 },
  { id: 'boots', name: 'Trail Boots', desc: 'Quieter footsteps and +30% stamina.', price: 900, level: 2 },
  { id: 'mono', name: 'Carbon Monopod', desc: 'Reduces handheld shake by 40%.', price: 1500, level: 3 },
  { id: 'camo', name: 'Ghillie Cloak', desc: 'Animals notice you 40% less when still or crouched.', price: 1800, level: 4 },
  { id: 'tracker', name: 'Wildlife Tracker', desc: 'Shows known species on your GPS minimap within 220m.', price: 3000, level: 5 },
];

export const APERTURES = [1.4, 1.8, 2, 2.8, 3.5, 4, 4.5, 5, 5.6, 6.3, 7.1, 8, 9, 10, 11, 13, 16, 22];
export const SHUTTERS = [1 / 8000, 1 / 4000, 1 / 2000, 1 / 1000, 1 / 500, 1 / 250, 1 / 125, 1 / 60, 1 / 30, 1 / 15, 1 / 8, 1 / 4, 1 / 2, 1];
export const ISOS = [50, 100, 200, 400, 800, 1600, 3200, 6400, 12800, 25600, 51200];
export const WB_MODES = [
  { id: 'auto', label: 'AWB', k: 0 }, { id: 'day', label: 'Daylight 5500K', k: 5500 }, { id: 'cloud', label: 'Cloudy 6500K', k: 6500 },
  { id: 'shade', label: 'Shade 7500K', k: 7500 }, { id: 'tung', label: 'Tungsten 3200K', k: 3200 }, { id: 'gold', label: 'Warm 4300K', k: 4300 },
];

export interface CamSettings {
  focal: number; aperture: number; shutter: number; iso: number; ev: number; wb: number; af: boolean; manualFocus: number; drive: 'single' | 'burst'; stab: boolean;
  body: string; lens: string;
}
export const defaultSettings = (): CamSettings => ({ focal: 50, aperture: 5.6, shutter: 1 / 1000, iso: 200, ev: 0, wb: 0, af: true, manualFocus: 20, drive: 'single', stab: true, body: 'dslr1', lens: 'kit' });

export const minAperture = (l: LensDef, focal: number) => lerp(l.apWide, l.apTele, l.fmax > l.fmin ? (focal - l.fmin) / (l.fmax - l.fmin) : 0);
export const nearestIdx = (arr: number[], v: number) => arr.reduce((b, x, i) => (Math.abs(Math.log(x / v)) < Math.abs(Math.log(arr[b] / v)) ? i : b), 0);

export function evOfCamera(s: CamSettings) { return Math.log2((s.aperture * s.aperture) / s.shutter) - Math.log2(s.iso / 100); }

export function sceneKelvin(a: Atmosphere) {
  let k = lerp(2900, 5800, smoothstep(0.0, 0.5, a.sunY));
  const over = clamp(a.cloud * 0.75 + a.rain * 0.25);
  k = lerp(k, 6800, over * 0.7);
  k = lerp(5200, k, smoothstep(-0.25, 0.0, a.sunY));
  return k;
}
export function kelvinToRGB(K: number) {
  const t = K / 100;
  let r: number, g: number, b: number;
  if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; }
  else { r = 329.7 * Math.pow(t - 60, -0.1332); g = 288.12 * Math.pow(t - 60, -0.0755); b = 255; }
  return [clamp(r / 255), clamp(g / 255), clamp(b / 255)];
}
export function effectiveWBK(s: CamSettings, sceneK: number) {
  return s.wb > 0 ? s.wb : lerp(5500, sceneK, 0.78);
}
export function wbGains(K: number, out: THREE.Vector3) {
  const ref = kelvinToRGB(5500), c = kelvinToRGB(K);
  const g = [ref[0] / c[0], ref[1] / c[1], ref[2] / c[2]];
  const l = g[0] * 0.3 + g[1] * 0.59 + g[2] * 0.11;
  return out.set(g[0] / l, g[1] / l, g[2] / l);
}

// ------------ Photo records ------------
export interface SubjectResult {
  speciesId: string; name: string; behavior: string; behaviorLabel: string; fill: number; dist: number; score: number; sharp: number; vis: number;
  rare: boolean; morph?: string; ident: boolean; young: boolean; value: number; cx: number; cy: number;
}
export interface PhotoRecord {
  id: string; t: number; img: string; thumb?: string; subjects: SubjectResult[]; primary: number; score: number; grade: string; value: number; xp: number;
  breakdown: Record<string, number>; notes: string[]; exif: { focal: number; aperture: number; shutter: number; iso: number; ev: number; wb: string; lens: string; body: string; focus: number };
  biome: string; hour: number; weather: string; x: number; z: number; sold: boolean; fav: boolean; label: string; day: number; sunY: number;
}

export interface Subject {
  id: number; sp: SpeciesDef; pos: THREE.Vector3; heading: number; behavior: string; morph: string | null; young: boolean; scale: number; dead: boolean;
  height: number; length: number; scrVel: THREE.Vector2; name: string;
}

export interface EvalCtx {
  cam: THREE.PerspectiveCamera; W: number; H: number; s: CamSettings; body: BodyDef; lens: LensDef; focusDist: number; subjects: Subject[];
  terrain: Terrain; atm: Atmosphere; camVelPx: number; hour: number; biome: string; weather: string;
}

export function cocPx(focalMM: number, N: number, focus: number, d: number) {
  const f = focalMM / 1000;
  if (focus <= f * 1.05) return 20;
  const c = ((f * f) / (N * (focus - f))) * (Math.abs(d - focus) / Math.max(d, 0.1));
  return (c / 0.024) * 1080;
}
export function dofRange(focalMM: number, N: number, focus: number) {
  const f = focalMM / 1000, c = 0.024 / 1080 * 1.4; // acceptable CoC ~1.4 px
  const H = (f * f) / (N * c) + f;
  const near = (H * focus) / (H + (focus - f));
  const far = focus >= H ? Infinity : (H * focus) / (H - (focus - f));
  return { near, far };
}

const corners: THREE.Vector3[] = Array.from({ length: 8 }, () => new THREE.Vector3());
const tmpV = new THREE.Vector3();

export function gradeOf(score: number) {
  return score >= 92 ? 'S' : score >= 80 ? 'A' : score >= 65 ? 'B' : score >= 50 ? 'C' : score >= 35 ? 'D' : 'F';
}

export function evaluate(c: EvalCtx) {
  const { cam, s } = c;
  const aspect = c.W / c.H;
  const sceneK = sceneKelvin(c.atm);
  const evCam = evOfCamera(s);
  // s.ev is exposure compensation; it shifts the error relative to the scene's
  // required EV, matching the live render path in engine.ts.
  const evErr = c.atm.evNeeded - evCam + s.ev; // >0 : overexposed
  const exposure = clamp(1 - (Math.abs(evErr) - 0.45) / 2.3);
  const iso = s.iso;
  const noiseLvl = Math.log2(iso / 100) * c.body.noise * (1 + Math.max(0, evErr < 0 ? -evErr : 0) * 0.25);
  const noiseScore = 1 - smoothstep(2.6, 7, Math.max(0, noiseLvl));
  const kEff = effectiveWBK(s, sceneK);
  const wbScore = 1 - smoothstep(0.08, 0.6, Math.abs(Math.log2(kEff / lerp(5500, sceneK, 0.5))));
  // lighting
  const sunY = c.atm.sunY, over = clamp(c.atm.cloud * 0.75 + c.atm.rain * 0.25);
  let light: number;
  const camDir = cam.getWorldDirection(new THREE.Vector3());
  const sunDot = camDir.dot(c.atm.sunDir);
  if (sunY < -0.12) light = 0.5;
  else if (sunY < 0.0) light = 0.72;
  else if (sunY < 0.22) light = 0.98;
  else if (sunY < 0.55) light = 0.82;
  else light = 0.58;
  light = lerp(light, 0.72, over * 0.6);
  if (c.atm.fogAmt > 0.5 && sunY > 0) light = Math.max(light, 0.88);
  if (sunY > 0 && sunDot < -0.3) light += 0.06;
  if (sunY > 0 && sunDot > 0.7) light += sunY < 0.25 ? 0.04 : -0.18;
  light = clamp(light);
  const goldenHour = sunY > 0 && sunY < 0.22;

  const notes: string[] = [];
  const results: SubjectResult[] = [];
  const view = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const camPos = cam.position;
  let best = -1, bestW = 0;

  for (const sub of c.subjects) {
    if (sub.dead) continue;
    const d = sub.pos.distanceTo(camPos);
    if (d > 900) continue;
    const L = sub.length * sub.scale, Hh = sub.height * sub.scale, Wd = Math.min(L, Hh) * 0.5;
    const cs = Math.cos(sub.heading), sn = Math.sin(sub.heading);
    let k = 0;
    for (const dy of [0, 1]) for (const dz of [-0.5, 0.5]) for (const dx of [-0.5, 0.5]) {
      const lx = dx * Wd * 2, lz = dz * L;
      corners[k++].set(sub.pos.x + lx * cs + lz * sn, sub.pos.y + dy * Hh, sub.pos.z - lx * sn + lz * cs);
    }
    let minX = 9, maxX = -9, minY = 9, maxY = -9, behind = 0;
    for (const p of corners) {
      tmpV.copy(p).applyMatrix4(view);
      const w = tmpV.z; // after applyMatrix4 divides by w; check behind with view-space
      const vz = p.clone().applyMatrix4(cam.matrixWorldInverse).z;
      if (vz > -0.05) { behind++; continue; }
      void w;
      minX = Math.min(minX, tmpV.x); maxX = Math.max(maxX, tmpV.x); minY = Math.min(minY, tmpV.y); maxY = Math.max(maxY, tmpV.y);
    }
    if (behind > 4 || minX > maxX) continue;
    const ix = Math.max(0, Math.min(maxX, 1) - Math.max(minX, -1)), iy = Math.max(0, Math.min(maxY, 1) - Math.max(minY, -1));
    const area = Math.max(1e-6, (maxX - minX) * (maxY - minY));
    const visibleFrac = clamp((ix * iy) / area);
    if (visibleFrac < 0.12) continue;
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const sh = (maxY - minY) / 2, sw = ((maxX - minX) / 2) * aspect;
    const fill = Math.max(sh, sw);
    // occlusion by terrain
    let seen = 0;
    for (const hf of [0.85, 0.5, 0.2]) if (c.terrain.los(camPos.x, camPos.y, camPos.z, sub.pos.x, sub.pos.y + Hh * hf, sub.pos.z)) seen++;
    const occl = seen / 3;
    // focus & blur
    const coc = cocPx(s.focal, s.aperture, c.focusDist, d);
    const motion = Math.hypot(sub.scrVel.x, sub.scrVel.y) * (1080 / c.H) * s.shutter;
    const diffr = s.aperture > 11 ? (s.aperture - 11) * 0.12 : 0;
    const blur = Math.sqrt(coc * coc + motion * motion + diffr * diffr) / c.lens.sharp;
    const sharp = 1 - smoothstep(1.2, 9, blur);
    const focusS = 1 - smoothstep(1.0, 7, coc);
    const motionS = 1 - smoothstep(0.8, 8, motion);
    // composition
    const tx = 1 / 3;
    const dThird = Math.min(...[[-tx, -tx], [tx, -tx], [-tx, tx], [tx, tx]].map(([a, b]) => Math.hypot(cx - a, cy - b)));
    const dCenter = Math.hypot(cx, cy);
    const thirds = Math.max(1 - smoothstep(0.1, 0.7, dThird), 0.6 * (1 - smoothstep(0.0, 0.55, dCenter)));
    const sizeS = smoothstep(0.04, 0.25, fill) * (1 - smoothstep(0.78, 1.15, fill));
    const comp = (0.45 * thirds + 0.55 * sizeS) * Math.pow(visibleFrac, 1.5);
    const vis = occl * visibleFrac;
    const ident = fill > 0.06 && sharp > 0.22 && vis > 0.5 && exposure > 0.12;
    const rarityBonus = 0;
    const technical = 0.38 * sharp + 0.2 * exposure + 0.08 * noiseScore + 0.04 * wbScore;
    let score = 100 * (technical + 0.2 * comp + 0.1 * light + 0.05 * vis + rarityBonus) / 1.05;
    score *= 0.25 + 0.75 * vis;
    if (!ident) score = Math.min(score, 30);
    score = clamp(score, 0, 100);
    const behaviorDef = BEHAVIORS[sub.behavior] || BEHAVIORS.idle;
    const longRange = 1 + 0.12 * smoothstep(40, 220, d);
    const qual = 0.12 + 1.15 * Math.pow(score / 100, 2);
    let val = ident ? sub.sp.value * behaviorDef.mult * qual * (sub.morph ? 3.5 : 1) * longRange * (sub.young ? 1.25 : 1) : 0;
    if (score < 25) val *= 0.3;
    results.push({
      speciesId: sub.sp.id, name: sub.name, behavior: sub.behavior, behaviorLabel: behaviorDef.label, fill, dist: d, score: Math.round(score), sharp, vis,
      rare: !!sub.morph || sub.sp.rarity >= 4, morph: sub.morph || undefined, ident, young: sub.young, value: Math.round(val), cx, cy,
    });
    (results[results.length - 1] as any)._parts = { focusS, motionS, comp, thirds, sizeS, coc, motion, blur };
    const wgt = fill * vis * (1 - 0.5 * Math.min(1, dCenter)) * (ident ? 1 : 0.2);
    if (wgt > bestW) { bestW = wgt; best = results.length - 1; }
  }

  const breakdown: Record<string, number> = {};
  let score: number, value: number, label = 'Landscape';
  if (best >= 0) {
    const r = results[best] as any, p = r._parts;
    score = r.score; value = r.value; label = r.name;
    breakdown.Sharpness = r.sharp; breakdown.Focus = p.focusS; breakdown['Motion Blur'] = p.motionS; breakdown.Exposure = exposure; breakdown.Composition = p.comp;
    breakdown.Lighting = light; breakdown['Noise Control'] = noiseScore; breakdown.Visibility = r.vis; breakdown['Subject Size'] = p.sizeS; breakdown['White Balance'] = wbScore;
    if (!r.ident) notes.push('Subject could not be identified — too small, blurred, hidden or badly exposed.');
    if (p.coc > 2.5) notes.push(`Out of focus: subject is ${p.coc.toFixed(1)}px soft. Check focus distance or use a narrower aperture.`);
    if (p.motion > 2) notes.push(`Motion blur (${p.motion.toFixed(1)}px): use a faster shutter speed or pan with the subject.`);
    if (r.fill < 0.12) notes.push('Subject is very small in the frame — zoom in or get closer.');
    if (r.fill > 0.9) notes.push('Subject fills the frame completely — consider giving it more space.');
    if (r.vis < 0.7) notes.push('Subject is partly hidden or cropped by the frame edge.');
    if (p.thirds > 0.85) notes.push('Excellent placement on the rule-of-thirds.');
    const bd = BEHAVIORS[r.behavior];
    if (bd && bd.mult >= 2) notes.push(`Great moment: ${bd.label}! (×${bd.mult.toFixed(1)} value)`);
    if (r.morph) notes.push(`Extremely rare sighting: ${r.morph}!`);
    if (r.dist > 100) notes.push('Long-range shot — bonus for not disturbing the animal.');
  } else {
    breakdown.Exposure = exposure; breakdown.Lighting = light; breakdown['Noise Control'] = noiseScore; breakdown['White Balance'] = wbScore;
    score = Math.round(100 * (0.4 * exposure + 0.3 * light + 0.15 * noiseScore + 0.15 * wbScore) * 0.9);
    value = Math.round(8 + score * 0.3);
    notes.push('No wildlife in frame — a landscape study.');
  }
  if (evErr > 0.8) notes.push(`Overexposed by ${evErr.toFixed(1)} EV — highlights are blown.`);
  else if (evErr < -0.8) notes.push(`Underexposed by ${(-evErr).toFixed(1)} EV — shadows are muddy.`);
  else notes.push('Well exposed.');
  if (noiseScore < 0.5) notes.push(`High ISO (${iso}) introduces visible noise.`);
  if (goldenHour) notes.push('Beautiful golden-hour light.');
  else if (sunY > 0.55 && over < 0.4) notes.push('Harsh midday light flattens the scene.');
  if (c.atm.fogAmt > 0.5) notes.push('Misty atmosphere adds mood.');
  return { results, primary: best, score, grade: gradeOf(score), value, breakdown, notes, label, evErr, sceneK };
}
