import { describe, it, expect } from 'vitest';
import { clamp, lerp, smoothstep, angDiff, makeRng, hash2, noise2, fbm, fmtClock, fmtShutter, damp } from './util';

describe('math helpers', () => {
  it('clamp respects explicit and default bounds', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 1)).toBe(0);
    expect(clamp(2, 0, 1)).toBe(1);
    expect(clamp(0.5)).toBe(0.5); // default [0,1]
    expect(clamp(-3)).toBe(0);
    expect(clamp(7)).toBe(1);
  });

  it('lerp interpolates linearly', () => {
    expect(lerp(0, 10, 0.5)).toBe(5);
    expect(lerp(0, 10, 0)).toBe(0);
    expect(lerp(0, 10, 1)).toBe(10);
    expect(lerp(2, 8, 0.25)).toBeCloseTo(3.5);
  });

  it('smoothstep is 0 at the start, 1 at the end, 0.5 in the middle', () => {
    expect(smoothstep(0, 1, 0)).toBe(0);
    expect(smoothstep(0, 1, 1)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBeCloseTo(0.5);
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 2)).toBe(1);
  });

  it('angDiff returns the shortest signed angle in [-π, π]', () => {
    expect(angDiff(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(angDiff(0, -Math.PI / 2)).toBeCloseTo(-Math.PI / 2);
    expect(angDiff(Math.PI, 2 * Math.PI)).toBeCloseTo(Math.PI);
    // wraps a large rotation into the short way
    expect(angDiff(0, 3 * Math.PI)).toBeCloseTo(Math.PI);
  });

  it('damp approaches the target exponentially', () => {
    expect(damp(0, 10, 1, 0)).toBe(0);
    expect(damp(0, 10, 1, 1)).toBeCloseTo(10 * (1 - Math.exp(-1)));
    // larger k converges faster
    expect(damp(0, 10, 5, 0.1)).toBeGreaterThan(damp(0, 10, 1, 0.1));
  });
});

describe('deterministic noise', () => {
  it('makeRng is deterministic for a given seed and bounded to [0,1)', () => {
    const a = makeRng(42);
    const b = makeRng(42);
    const seqA = Array.from({ length: 5 }, () => a());
    const seqB = Array.from({ length: 5 }, () => b());
    expect(seqA).toEqual(seqB);
    for (const v of seqA) expect(v).toBeGreaterThanOrEqual(0);
    expect(seqA.every((v) => v < 1)).toBe(true);
    // different seed differs
    const c = makeRng(7);
    expect(Array.from({ length: 5 }, () => c())).not.toEqual(seqA);
  });

  it('hash2 is deterministic and bounded to [0,1)', () => {
    expect(hash2(3, 5)).toBe(hash2(3, 5));
    expect(hash2(3, 5)).not.toBe(hash2(4, 5));
    expect(hash2(1, 1)).toBeGreaterThanOrEqual(0);
    expect(hash2(1, 1)).toBeLessThan(1);
  });

  it('noise2 is zero at the origin and deterministic', () => {
    expect(noise2(0, 0)).toBe(0);
    expect(noise2(1.5, 2.5)).toBe(noise2(1.5, 2.5));
    expect(Number.isFinite(noise2(1.5, 2.5))).toBe(true);
  });

  it('fbm is finite, deterministic and roughly centred', () => {
    expect(fbm(0, 0)).toBe(fbm(0, 0));
    expect(Number.isFinite(fbm(3, 7))).toBe(true);
    expect(fbm(3, 7)).toBeGreaterThan(-3);
    expect(fbm(3, 7)).toBeLessThan(3);
  });
});

describe('formatting', () => {
  it('fmtClock formats hours and wraps past 24', () => {
    expect(fmtClock(7.25)).toBe('07:15');
    expect(fmtClock(24.5)).toBe('00:30');
    expect(fmtClock(13.0)).toBe('13:00');
  });

  it('fmtShutter picks seconds vs a fraction', () => {
    expect(fmtShutter(1 / 1000)).toBe('1/1000');
    expect(fmtShutter(1 / 60)).toBe('1/60');
    expect(fmtShutter(1)).toBe('1.0"');
    expect(fmtShutter(0.5)).toBe('0.5"');
  });
});
