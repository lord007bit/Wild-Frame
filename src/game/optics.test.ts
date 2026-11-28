import { describe, it, expect } from 'vitest';
import { lensAberration, aberrationForLens } from './optics';
import { LENSES } from './photo';

describe('optics — lensAberration', () => {
  it('wide-angle lenses show strong chromatic aberration and barrel distortion', () => {
    const { ca, distort } = lensAberration(24, 0.9);
    expect(ca).toBeGreaterThan(0.5);
    expect(distort).toBeLessThan(-0.4);
  });

  it('telephoto lenses show near-zero artefacts', () => {
    const { ca, distort } = lensAberration(400, 0.95);
    expect(ca).toBeLessThan(0.25);
    expect(distort).toBeGreaterThan(-0.15);
    expect(distort).toBeLessThan(0.15);
  });

  it('sharpness damps artefacts (a sharp lens is cleaner at the same focal)', () => {
    const soft = lensAberration(35, 0.7);
    const sharp = lensAberration(35, 1.0);
    expect(sharp.ca).toBeLessThan(soft.ca);
    expect(Math.abs(sharp.distort)).toBeLessThan(Math.abs(soft.distort));
  });

  it('returns bounded, non-negative ca and valid distort', () => {
    for (const f of [24, 50, 135, 200, 400, 500, 600]) {
      const { ca, distort } = lensAberration(f, 0.9);
      expect(ca).toBeGreaterThanOrEqual(0);
      expect(ca).toBeLessThanOrEqual(1);
      expect(distort).toBeLessThanOrEqual(0);
    }
  });

  it('focal lengths below 24mm clamp to the wide end', () => {
    const a = lensAberration(10, 0.9);
    const b = lensAberration(24, 0.9);
    expect(a.ca).toBeCloseTo(b.ca, 5);
  });

  it('aberrationForLens reads sharpness from the lens definition', () => {
    const kit = LENSES.find((l) => l.id === 'kit')!;
    const prime = LENSES.find((l) => l.id === 'prime')!;
    const atWide = aberrationForLens(kit, 24);
    const tele = aberrationForLens(prime, 500);
    expect(atWide.ca).toBeGreaterThan(tele.ca);
  });
});
