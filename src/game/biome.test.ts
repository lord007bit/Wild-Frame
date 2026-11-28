import { describe, it, expect } from 'vitest';
import { Biome } from './terrain';
import { BIOME_PALETTES, biomePalette, mixPalette } from './biome';

/** Numeric enum values only (numeric enums reverse-map, so Object.values also
 *  yields the string names). */
const ALL_BIOMES = (Object.keys(Biome)
  .filter((k) => /^\d+$/.test(k))
  .map((k) => Number(k)) as unknown as Biome[]);

describe('biome — visual identity palettes', () => {
  it('defines a palette for every biome', () => {
    for (const b of ALL_BIOMES) {
      const p = BIOME_PALETTES[b];
      expect(p).toBeDefined();
      expect(p.fog.length).toBe(3);
      expect(p.sky.length).toBe(3);
      expect(p.ground.length).toBe(3);
      expect(p.ambient.length).toBe(3);
    }
  });

  it('all palette channels are within 0..1', () => {
    for (const p of Object.values(BIOME_PALETTES)) {
      for (const ch of [p.fog, p.sky, p.ground, p.ambient]) {
        for (const v of ch) expect(v).toBeGreaterThanOrEqual(0);
        for (const v of ch) expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it('biomes have distinct fog colours (visual identity)', () => {
    const fogs = ALL_BIOMES.map((b) => BIOME_PALETTES[b].fog);
    const unique = new Set(fogs.map((f) => f.join(',')));
    expect(unique.size).toBe(fogs.length);
  });

  it('biomePalette falls back to Grass for an unknown biome', () => {
    // Cast an out-of-range value to simulate an unknown biome.
    const unknown = 99 as Biome;
    const p = biomePalette(unknown);
    expect(p.fog).toEqual(BIOME_PALETTES[Biome.Grass].fog);
  });

  it('mixPalette interpolates between two palettes', () => {
    const a = biomePalette(Biome.Grass);
    const b = biomePalette(Biome.Alpine);
    const mid = mixPalette(a, b, 0.5);
    for (let i = 0; i < 3; i++) {
      expect(mid.fog[i]).toBeCloseTo((a.fog[i] + b.fog[i]) / 2, 5);
    }
  });

  it('mixPalette at t=0 returns the first palette, t=1 the second', () => {
    const a = biomePalette(Biome.Forest);
    const b = biomePalette(Biome.Water);
    expect(mixPalette(a, b, 0).fog).toEqual(a.fog);
    expect(mixPalette(a, b, 1).fog).toEqual(b.fog);
  });
});
