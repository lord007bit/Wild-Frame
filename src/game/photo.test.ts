import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  BODIES, LENSES, APERTURES, SHUTTERS, ISOS, WB_MODES, defaultSettings,
  minAperture, nearestIdx, evOfCamera, gradeOf, cocPx, dofRange,
  sceneKelvin, kelvinToRGB, effectiveWBK, evaluate,
  type CamSettings, type EvalCtx, type Subject,
} from './photo';
import { SP } from './species';

describe('gear catalogue', () => {
  it('has well-formed bodies, lenses and a coherent upgrade list', () => {
    expect(BODIES.length).toBeGreaterThan(0);
    expect(LENSES.length).toBeGreaterThan(0);
    for (const b of BODIES) {
      expect(b.isoMin).toBeLessThanOrEqual(b.isoMax);
      expect(b.fps).toBeGreaterThan(0);
    }
    for (const l of LENSES) {
      expect(l.fmin).toBeLessThanOrEqual(l.fmax);
      expect(l.apWide).toBeLessThanOrEqual(l.apTele);
      expect(l.sharp).toBeGreaterThan(0);
      expect(l.sharp).toBeLessThanOrEqual(1);
    }
  });

  it('exposure value tables are sorted and non-empty', () => {
    expect(APERTURES.length).toBeGreaterThan(0);
    expect(SHUTTERS.length).toBeGreaterThan(0);
    expect(ISOS.length).toBeGreaterThan(0);
    expect(WB_MODES.length).toBeGreaterThan(0);
    // shutters are strictly increasing (fastest = smallest duration first)
    for (let i = 1; i < SHUTTERS.length; i++) expect(SHUTTERS[i]).toBeGreaterThan(SHUTTERS[i - 1]);
    // ISOs are strictly increasing
    for (let i = 1; i < ISOS.length; i++) expect(ISOS[i]).toBeGreaterThan(ISOS[i - 1]);
  });
});

describe('camera math', () => {
  it('minAperture interpolates across a variable lens', () => {
    const tele = LENSES.find((l) => l.id === 'tele2')!; // 100-400 f/4.5-5.6
    expect(minAperture(tele, 100)).toBeCloseTo(4.5);
    expect(minAperture(tele, 400)).toBeCloseTo(5.6);
    expect(minAperture(tele, 250)).toBeCloseTo(5.05);
    // constant-aperture lens stays flat
    const kit = LENSES.find((l) => l.id === 'kit')!;
    expect(minAperture(kit, 24)).toBeCloseTo(2.8);
    expect(minAperture(kit, 70)).toBeCloseTo(2.8);
  });

  it('nearestIdx finds the value with the smallest log-ratio', () => {
    expect(nearestIdx([1, 2, 4, 8], 3)).toBe(2); // 4 is closest to 3
    expect(nearestIdx(SHUTTERS, 1 / 1000)).toBe(SHUTTERS.indexOf(1 / 1000));
    expect(nearestIdx(ISOS, 1600)).toBe(ISOS.indexOf(1600));
  });

  it('evOfCamera computes the exposure value', () => {
    const s = { ...defaultSettings(), aperture: 5.6, shutter: 1 / 1000, iso: 200 } as CamSettings;
    // log2(5.6^2 / (1/1000)) - log2(200/100)
    expect(evOfCamera(s)).toBeCloseTo(13.94, 1);
  });

  it('gradeOf maps scores to grades', () => {
    expect(gradeOf(100)).toBe('S');
    expect(gradeOf(92)).toBe('S');
    expect(gradeOf(91)).toBe('A');
    expect(gradeOf(80)).toBe('A');
    expect(gradeOf(79)).toBe('B');
    expect(gradeOf(65)).toBe('B');
    expect(gradeOf(64)).toBe('C');
    expect(gradeOf(50)).toBe('C');
    expect(gradeOf(49)).toBe('D');
    expect(gradeOf(35)).toBe('D');
    expect(gradeOf(34)).toBe('F');
    expect(gradeOf(0)).toBe('F');
  });

  it('cocPx is zero when in focus and grows with defocus', () => {
    expect(cocPx(50, 5.6, 10, 10)).toBe(0); // subject exactly at focus
    const far = cocPx(50, 5.6, 10, 20);
    expect(far).toBeGreaterThan(0);
    expect(far).toBeCloseTo(1.01, 1);
    // near-focus guard returns the max softness
    expect(cocPx(50, 5.6, 0.01, 5)).toBe(20);
    // wider aperture (smaller N) gives a larger CoC — shallower depth of field
    expect(cocPx(50, 2.8, 10, 20)).toBeGreaterThan(cocPx(50, 8, 10, 20));
  });

  it('dofRange returns a near/far band and Infinity for distant focus', () => {
    const { near, far } = dofRange(50, 5.6, 10);
    expect(near).toBeLessThan(10);
    expect(far).toBeGreaterThan(20);
    expect(near).toBeLessThan(far);
    const inf = dofRange(50, 5.6, 100);
    expect(inf.far).toBe(Infinity);
  });

  it('sceneKelvin responds to sun height and cloud cover', () => {
    const clearMidday = sceneKelvin({ sunY: 0.5, cloud: 0, rain: 0 } as any);
    expect(clearMidday).toBeCloseTo(5800, 0);
    // at the same sun height, overcast shifts the scene cooler (higher K)
    const overcastMidday = sceneKelvin({ sunY: 0.5, cloud: 1, rain: 0 } as any);
    expect(overcastMidday).toBeCloseTo(6325, 0);
    expect(overcastMidday).toBeGreaterThan(clearMidday);
    expect(Number.isFinite(sceneKelvin({ sunY: -0.5, cloud: 0.5, rain: 0.5 } as any))).toBe(true);
  });

  it('kelvinToRGB produces normalized RGB', () => {
    const [r, g, b] = kelvinToRGB(5500);
    expect(r).toBeCloseTo(1, 2);
    expect(g).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(0);
    // very warm (low) K: blue channel collapses
    const warm = kelvinToRGB(1000);
    expect(warm[2]).toBe(0);
  });

  it('effectiveWBK uses the manual setting or falls back to the scene', () => {
    expect(effectiveWBK({ wb: 0 } as CamSettings, 5500)).toBeCloseTo(5500);
    expect(effectiveWBK({ wb: 6500 } as CamSettings, 5500)).toBe(6500);
    expect(effectiveWBK({ wb: 0 } as CamSettings, 3000)).toBeCloseTo(3550);
  });
});

// ---- evaluate() integration -------------------------------------------

function makeCtx(overrides: Partial<EvalCtx> = {}): EvalCtx {
  const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 2000);
  cam.position.set(0, 1.5, 0);
  cam.lookAt(0, 1, 5);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();

  const subject: Subject = {
    id: 0, sp: SP.elk, pos: new THREE.Vector3(0, 1, 5), heading: 0,
    behavior: 'graze', morph: null, young: false, scale: 1, dead: false,
    height: SP.elk.model.kind === 'quad' ? (SP.elk.model as any).H : 0.72,
    length: SP.elk.model.kind === 'quad' ? (SP.elk.model as any).L : 1.9,
    scrVel: new THREE.Vector2(0, 0), name: 'Bull Elk',
  };

  const s = { ...defaultSettings(), focal: 50, aperture: 5.6, shutter: 1 / 1000, iso: 200, manualFocus: 5 } as CamSettings;
  const base: EvalCtx = {
    cam, W: 16, H: 9, s,
    body: BODIES[0], lens: LENSES[0], focusDist: 5,
    subjects: [subject],
    terrain: { los: () => true } as any,
    atm: {
      sunY: 0.5, cloud: 0.12, rain: 0, fogAmt: 0,
      sunDir: new THREE.Vector3(0, 1, 0).normalize(), evNeeded: 14,
    } as any,
    camVelPx: 0, hour: 12, biome: 'Grassland', weather: 'clear', ownedUpgrades: [],
  };
  return { ...base, ...overrides };
}

describe('evaluate()', () => {
  it('scores a sharp, well-exposed, centred subject highly and identifies it', () => {
    const res = evaluate(makeCtx());
    expect(res.primary).toBe(0);
    const r = res.results[0];
    expect(r.ident).toBe(true);
    expect(r.speciesId).toBe('elk');
    expect(res.score).toBeGreaterThan(50);
    expect(['S', 'A', 'B', 'C', 'D', 'F']).toContain(res.grade);
    expect(res.value).toBeGreaterThan(0);
    expect(res.breakdown.Sharpness).toBeGreaterThan(0.5);
    expect(res.notes.some((n) => n.includes('Well exposed'))).toBe(true);
  });

  it('caps the score when the subject is out of focus and unidentifiable', () => {
    const res = evaluate(makeCtx({ focusDist: 2 }));
    expect(res.primary).toBe(0);
    expect(res.results[0].ident).toBe(false);
    expect(res.score).toBeLessThanOrEqual(30);
    expect(res.value).toBe(0);
  });

  it('produces a landscape result when no wildlife is in frame', () => {
    const res = evaluate(makeCtx({ subjects: [] }));
    expect(res.primary).toBe(-1);
    expect(res.label).toBe('Landscape');
    expect(res.notes.some((n) => n.includes('No wildlife'))).toBe(true);
    expect(res.value).toBeGreaterThan(0);
  });

  it('ignores dead subjects', () => {
    const ctx = makeCtx();
    ctx.subjects[0].dead = true;
    const res = evaluate(ctx);
    expect(res.primary).toBe(-1);
    expect(res.label).toBe('Landscape');
  });

  it('values a rare morph and a high-value behaviour more', () => {
    const plain = evaluate(makeCtx());
    const ctx = makeCtx();
    ctx.subjects[0].behavior = 'hunt';
    ctx.subjects[0].morph = 'Ghost Stag';
    const rare = evaluate(ctx);
    expect(rare.results[0].rare).toBe(true);
    expect(rare.value).toBeGreaterThan(plain.value);
  });
});
