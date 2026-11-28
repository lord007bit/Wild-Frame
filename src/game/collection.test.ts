import { describe, it, expect } from 'vitest';
import { freshSave } from './save';
import { SPECIES } from './species';
import { collectionProgress } from './collection';

const POI_TOTAL = 12;

describe('collection — progress', () => {
  it('reports near-zero completion for a fresh save', () => {
    const p = collectionProgress(freshSave(), SPECIES, POI_TOTAL);
    // A fresh save has no species/behaviour/biome progress; the ranger
    // station POI is pre-discovered, so overall is a small non-zero fraction.
    expect(p.speciesPhotographed).toBe(0);
    expect(p.categories.find((c) => c.key === 'species_photo')!.discovered).toBe(0);
    expect(p.categories.find((c) => c.key === 'behaviors')!.discovered).toBe(0);
    expect(p.overall).toBeLessThan(0.05);
  });

  it('has the expected categories with sane totals', () => {
    const p = collectionProgress(freshSave(), SPECIES, POI_TOTAL);
    const keys = p.categories.map((c) => c.key);
    expect(keys).toEqual(['species_photo', 'species_seen', 'morphs', 'biomes', 'behaviors', 'pois']);
    expect(p.categories.find((c) => c.key === 'species_photo')!.total).toBe(SPECIES.length);
    expect(p.categories.find((c) => c.key === 'biomes')!.total).toBe(6);
    expect(p.categories.find((c) => c.key === 'pois')!.total).toBe(POI_TOTAL);
  });

  it('counts photographed and seen species independently', () => {
    const s = freshSave();
    // 2 photographed, 3 seen (one seen but not photographed).
    SPECIES.slice(0, 2).forEach((sp) => {
      s.guide[sp.id] = { seen: 2, photographed: 1, bestScore: 50, documented: [], observed: [], biomes: [], morphs: [], first: 0 };
    });
    if (SPECIES[2]) s.guide[SPECIES[2].id] = { seen: 1, photographed: 0, bestScore: 0, documented: [], observed: [], biomes: [], morphs: [], first: 0 };
    const p = collectionProgress(s, SPECIES, POI_TOTAL);
    const photo = p.categories.find((c) => c.key === 'species_photo')!;
    const seen = p.categories.find((c) => c.key === 'species_seen')!;
    expect(photo.discovered).toBe(2);
    expect(seen.discovered).toBe(3);
  });

  it('computes completion percentages in [0,1]', () => {
    const s = freshSave();
    SPECIES.slice(0, 3).forEach((sp) => {
      s.guide[sp.id] = { seen: 1, photographed: 1, bestScore: 50, documented: ['graze', 'drink'], observed: [], biomes: ['Savanna Grassland', 'Dense Forest'], morphs: ['white'], first: 0 };
    });
    s.pois['a'] = true; s.pois['b'] = true;
    const p = collectionProgress(s, SPECIES, POI_TOTAL);
    for (const c of p.categories) {
      expect(c.pct).toBeGreaterThanOrEqual(0);
      expect(c.pct).toBeLessThanOrEqual(1);
    }
    expect(p.overall).toBeGreaterThan(0);
    expect(p.overall).toBeLessThan(1);
  });

  it('a fully-completed collection reports overall 1', () => {
    const s = freshSave();
    const allBehaviors = ['idle', 'graze', 'walk', 'run', 'drink', 'rest', 'sleep', 'alert', 'flee', 'hunt', 'stalk', 'feed', 'fish', 'fight', 'call', 'play', 'fly', 'soar', 'dive', 'swim', 'bathe', 'wade', 'preen', 'dabble', 'forage', 'perch', 'investigate', 'charge', 'strike'];
    // Photograph every species, all biomes, all behaviours, all POIs.
    SPECIES.forEach((sp) => {
      s.guide[sp.id] = {
        seen: 1, photographed: 1, bestScore: 90, documented: allBehaviors, observed: [],
        biomes: ['Savanna Grassland', 'Dense Forest', 'Wetlands', 'Rocky Badlands', 'Alpine Mountains', 'Waters'],
        morphs: sp.morph ? [sp.morph.name] : [], first: 0,
      };
    });
    for (let i = 0; i < POI_TOTAL; i++) s.pois[`p${i}`] = true;
    const p = collectionProgress(s, SPECIES, POI_TOTAL);
    expect(p.overall).toBe(1);
    expect(p.speciesPhotographed).toBe(SPECIES.length);
  });

  it('pct is 0 when a category total is 0 (defensive)', () => {
    // Pass an empty species list so morph/species totals collapse gracefully.
    const p = collectionProgress(freshSave(), [], POI_TOTAL);
    const speciesCat = p.categories.find((c) => c.key === 'species_photo')!;
    expect(speciesCat.total).toBe(0);
    expect(speciesCat.pct).toBe(0);
  });
});
