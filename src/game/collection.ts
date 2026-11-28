/**
 * Long-term engagement — Collection progress (Stage 7).
 *
 * Summarises how complete a player's long-term collections are: species
 * photographed / seen, rare morphs found, biomes photographed, behaviours
 * documented, and locations discovered. Each category reports a discovered
 * count, a total, and a completion percentage, so the Journal can render a
 * per-category progress board that gives players concrete long-term goals.
 *
 * Pure and unit-testable — no renderer or store dependency.
 */
import type { Save } from './save';
import type { SpeciesDef } from './species';
import { BIOME_NAMES } from './terrain';
import { BEHAVIORS } from './species';

export interface CollectionCategory {
  key: string;
  label: string;
  icon: string;
  discovered: number;
  total: number;
  /** Completion fraction, 0..1 (0 when total is 0). */
  pct: number;
}

export interface CollectionProgress {
  categories: CollectionCategory[];
  /** Overall completion across all categories. */
  overall: number;
  speciesPhotographed: number;
  speciesTotal: number;
}

/**
 * Compute collection completion across all categories.
 * `poiTotal` is the number of map locations that can be discovered.
 */
export function collectionProgress(save: Save, species: SpeciesDef[], poiTotal: number): CollectionProgress {
  const guide = save.guide;

  const photographed = species.filter((sp) => (guide[sp.id]?.photographed ?? 0) > 0).length;
  const seen = species.filter((sp) => (guide[sp.id]?.seen ?? 0) > 0).length;

  const morphSet = new Set<string>();
  const biomeSet = new Set<string>();
  const behaviorSet = new Set<string>();
  for (const sp of species) {
    const g = guide[sp.id];
    if (!g) continue;
    for (const m of g.morphs ?? []) morphSet.add(m);
    for (const b of g.biomes ?? []) biomeSet.add(b);
    for (const b of g.documented ?? []) behaviorSet.add(b);
  }
  const morphTotal = species.filter((sp) => sp.morph).length;
  const poisDiscovered = Object.values(save.pois).filter(Boolean).length;

  const cat = (key: string, label: string, icon: string, discovered: number, total: number): CollectionCategory => ({
    key,
    label,
    icon,
    discovered,
    total,
    pct: total > 0 ? Math.min(1, discovered / total) : 0,
  });

  const categories = [
    cat('species_photo', 'Species photographed', '📷', photographed, species.length),
    cat('species_seen', 'Species discovered', '👁️', seen, species.length),
    cat('morphs', 'Rare morphs', '🦄', morphSet.size, morphTotal),
    cat('biomes', 'Biomes photographed', '🌈', biomeSet.size, BIOME_NAMES.length),
    cat('behaviors', 'Behaviours documented', '🔬', behaviorSet.size, Object.keys(BEHAVIORS).length),
    cat('pois', 'Locations discovered', '🗺️', poisDiscovered, poiTotal),
  ];

  // Overall completion is the mean of the per-category completion fractions,
  // each capped at 1 so an over-full category (e.g. extra discoveries) can't
  // push the aggregate above 100%.
  const overall = categories.length
    ? categories.reduce((s, c) => s + c.pct, 0) / categories.length
    : 0;

  return {
    categories,
    overall,
    speciesPhotographed: photographed,
    speciesTotal: species.length,
  };
}
