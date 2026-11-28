import { describe, it, expect } from 'vitest';
import {
  ResolutionGovernor,
  animalUpdateInterval,
  shouldUpdateAnimal,
  effectBudget,
  TARGET_FRAME_MS,
} from './perf';

describe('perf — ResolutionGovernor', () => {
  it('holds full scale while frame times are comfortably fast', () => {
    const g = new ResolutionGovernor();
    // Feed ~12ms frames for several windows.
    for (let i = 0; i < 40; i++) g.sample(12);
    expect(g.scale).toBe(1);
  });

  it('lowers the scale when frame times are consistently slow', () => {
    const g = new ResolutionGovernor();
    // ~28ms frames (well above the slow threshold) for several windows.
    for (let i = 0; i < 40; i++) g.sample(28);
    expect(g.scale).toBeLessThan(1);
  });

  it('never drops below the minimum scale', () => {
    const g = new ResolutionGovernor(0.5, 1, 0.2);
    for (let i = 0; i < 100; i++) g.sample(40);
    expect(g.scale).toBeGreaterThanOrEqual(0.5);
    expect(g.scale).toBeLessThanOrEqual(1);
  });

  it('recovers toward full scale after the load eases', () => {
    const g = new ResolutionGovernor();
    for (let i = 0; i < 40; i++) g.sample(30);
    const reduced = g.scale;
    expect(reduced).toBeLessThan(1);
    // Load eases to fast frames (enough to fill several 500ms windows).
    for (let i = 0; i < 200; i++) g.sample(10);
    expect(g.scale).toBeGreaterThan(reduced);
  });

  it('reset restores full scale and clears the window', () => {
    const g = new ResolutionGovernor();
    for (let i = 0; i < 40; i++) g.sample(30);
    g.reset();
    expect(g.scale).toBe(1);
  });

  it('is deterministic for a given sample stream', () => {
    const a = new ResolutionGovernor();
    const b = new ResolutionGovernor();
    const stream = [12, 12, 28, 28, 28, 10, 10, 10, 10, 14, 22, 9];
    for (const s of stream) {
      a.sample(s);
      b.sample(s);
    }
    expect(a.scale).toBe(b.scale);
  });
});

describe('perf — animal update interval', () => {
  it('near animals update every frame (interval 1)', () => {
    expect(animalUpdateInterval(50)).toBe(1);
    expect(animalUpdateInterval(179)).toBe(1);
  });

  it('mid-distance animals update every 2 frames', () => {
    expect(animalUpdateInterval(180)).toBe(2);
    expect(animalUpdateInterval(300)).toBe(2);
    expect(animalUpdateInterval(519)).toBe(2);
  });

  it('distant animals update every 4 frames', () => {
    expect(animalUpdateInterval(520)).toBe(4);
    expect(animalUpdateInterval(1000)).toBe(4);
  });

  it('shouldUpdateAnimal honours the per-distance cadence', () => {
    // Near animal: updates on every frame.
    expect(shouldUpdateAnimal(50, 0)).toBe(true);
    expect(shouldUpdateAnimal(50, 3)).toBe(true);
    // Mid animal: updates on even frames only.
    expect(shouldUpdateAnimal(300, 0)).toBe(true);
    expect(shouldUpdateAnimal(300, 1)).toBe(false);
    expect(shouldUpdateAnimal(300, 2)).toBe(true);
    // Distant animal: updates every 4 frames.
    expect(shouldUpdateAnimal(800, 0)).toBe(true);
    expect(shouldUpdateAnimal(800, 1)).toBe(false);
    expect(shouldUpdateAnimal(800, 4)).toBe(true);
  });
});

describe('perf — effect budget', () => {
  it('drops both DOF and motion blur under heavy load', () => {
    expect(effectBudget(25)).toEqual({ dof: false, mb: false });
  });

  it('drops motion blur first under moderate load', () => {
    expect(effectBudget(19)).toEqual({ dof: true, mb: false });
  });

  it('keeps all effects when the frame budget is comfortable', () => {
    expect(effectBudget(12)).toEqual({ dof: true, mb: true });
  });

  it('boundaries fall on the expected thresholds', () => {
    expect(effectBudget(TARGET_FRAME_MS)).toEqual({ dof: true, mb: true });
    expect(effectBudget(18.1)).toEqual({ dof: true, mb: false });
    expect(effectBudget(22.1)).toEqual({ dof: false, mb: false });
  });
});
