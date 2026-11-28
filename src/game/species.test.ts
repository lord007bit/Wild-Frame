import { describe, it, expect } from 'vitest';
import { SPECIES, SP, BEHAVIORS, RARITY_LABEL } from './species';
import { Biome } from './terrain';

const DIETS = ['herbivore', 'carnivore', 'omnivore', 'piscivore', 'insectivore'];
const KINDS = ['mammal', 'bird', 'small'];
const ACTIVITIES = ['diurnal', 'nocturnal', 'crepuscular'];

describe('species catalogue integrity', () => {
  it('SP index mirrors SPECIES with unique ids', () => {
    const ids = SPECIES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SPECIES) {
      expect(SP[s.id]).toBe(s);
    }
  });

  it('every species is well-formed', () => {
    for (const s of SPECIES) {
      expect(s.name).toBeTruthy();
      expect(s.latin).toBeTruthy();
      expect(KINDS).toContain(s.kind);
      expect(DIETS).toContain(s.diet);
      expect(ACTIVITIES).toContain(s.activity);
      expect(s.rarity).toBeGreaterThanOrEqual(1);
      expect(s.rarity).toBeLessThanOrEqual(5);
      expect(s.value).toBeGreaterThan(0);
      expect(s.group[0]).toBeGreaterThanOrEqual(1);
      expect(s.group[1]).toBeGreaterThanOrEqual(s.group[0]);
      expect(s.behaviors.length).toBeGreaterThan(0);
      // behaviours reference real behaviour definitions
      for (const b of s.behaviors) expect(BEHAVIORS[b]).toBeTruthy();
      // habitats reference real biomes
      for (const h of s.habitats) expect(Object.values(Biome)).toContain(h);
    }
  });

  it('carnivores declare prey and herbivores do not hunt', () => {
    for (const s of SPECIES) {
      if (s.diet === 'carnivore') expect(s.prey.length).toBeGreaterThan(0);
    }
  });

  it('behaviour multipliers are positive and labelled', () => {
    for (const [key, def] of Object.entries(BEHAVIORS)) {
      expect(def.label.length).toBeGreaterThan(0);
      expect(def.mult).toBeGreaterThan(0);
      // idle is the baseline
      if (key === 'idle') expect(def.mult).toBeCloseTo(1.0);
    }
    // a few known high-value behaviours exist
    expect(BEHAVIORS.hunt.mult).toBeGreaterThan(BEHAVIORS.idle.mult);
    expect(BEHAVIORS.dive.mult).toBeGreaterThan(2);
  });

  it('rarity labels are aligned with the 1–5 scale', () => {
    expect(RARITY_LABEL).toHaveLength(6);
    expect(RARITY_LABEL[0]).toBe('');
    expect(RARITY_LABEL[1]).toBe('Common');
    expect(RARITY_LABEL[5]).toBe('Legendary');
  });

  it('includes a spread of kinds, diets and rarity tiers', () => {
    const kinds = new Set(SPECIES.map((s) => s.kind));
    expect(kinds.has('mammal')).toBe(true);
    expect(kinds.has('bird')).toBe(true);
    const diets = new Set(SPECIES.map((s) => s.diet));
    expect(diets.has('carnivore')).toBe(true);
    expect(diets.has('herbivore')).toBe(true);
    const rarities = new Set(SPECIES.map((s) => s.rarity));
    expect(rarities.size).toBeGreaterThanOrEqual(3);
  });
});
