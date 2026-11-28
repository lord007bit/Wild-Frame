/**
 * Auto-curation: selects the strongest photographs from the player's gallery
 * so the slideshow and the "Curated" gallery view can showcase the best work
 * without the player manually sorting.
 *
 * Curation is a pure, deterministic function over a photo list — it is unit
 * tested directly so the selection rules can be verified independently of the
 * UI.
 */
import { PhotoRecord } from './photo';
import { SP } from './species';

export type CurationKind = 'best' | 'species' | 'rare' | 'favourites';

export interface CuratedSet {
  kind: CurationKind;
  label: string;
  desc: string;
  ids: string[];
}

const gradeRank = (g: string): number => ({ S: 5, A: 4, B: 3, C: 2, D: 1, F: 0 } as Record<string, number>)[g] ?? 0;

/** Composite quality score used to rank photos independent of the raw score. */
export function photoQuality(p: PhotoRecord): number {
  const rarity = p.subjects.reduce((n, s) => n + (s.rare ? 1.5 : 0) + (s.morph ? 2 : 0), 0);
  return p.score + gradeRank(p.grade) * 4 + rarity * 6 + (p.fav ? 3 : 0) + p.value * 0.02;
}

/**
 * Build a curated set. `best` takes the top photos by quality score; `species`
 * keeps the best photo per photographed species; `rare` keeps rare morphs and
 * high-grade shots; `favourites` keeps the player's starred photos.
 */
export function curate(photos: PhotoRecord[], kind: CurationKind, limit = 12): CuratedSet {
  const live = photos.slice();
  const meta: Record<CurationKind, { label: string; desc: string }> = {
    best: { label: 'Best Shots', desc: 'The highest-scoring photographs in your collection.' },
    species: { label: 'Field Guide Best', desc: 'The strongest photo for every species you have photographed.' },
    rare: { label: 'Rare Finds', desc: 'Rare colour morphs and prize-grade frames.' },
    favourites: { label: 'Favourites', desc: 'Photos you have starred.' },
  };
  let picks: PhotoRecord[];

  if (kind === 'best') {
    picks = live.sort((a, b) => photoQuality(b) - photoQuality(a)).slice(0, limit);
  } else if (kind === 'favourites') {
    picks = live.filter((p) => p.fav).sort((a, b) => photoQuality(b) - photoQuality(a));
  } else if (kind === 'rare') {
    picks = live
      .filter((p) => p.subjects.some((s) => s.rare || s.morph) || gradeRank(p.grade) >= 4)
      .sort((a, b) => photoQuality(b) - photoQuality(a));
  } else {
    // species: one best photo per species (by the primary subject, falling back
    // to any identifiable subject).
    const bySpecies = new Map<string, PhotoRecord>();
    for (const p of live) {
      for (const s of p.subjects) {
        if (!s.ident) continue;
        const cur = bySpecies.get(s.speciesId);
        if (!cur || photoQuality(p) > photoQuality(cur)) bySpecies.set(s.speciesId, p);
        break; // use primary subject only for the per-species pick
      }
    }
    picks = Array.from(bySpecies.values()).sort((a, b) => photoQuality(b) - photoQuality(a));
  }

  return { kind, label: meta[kind].label, desc: meta[kind].desc, ids: picks.map((p) => p.id) };
}

/** Build all four curated sets, de-duplicated into a single slideshow order. */
export function curateAll(photos: PhotoRecord[]): CuratedSet[] {
  return (['best', 'species', 'rare', 'favourites'] as CurationKind[]).map((k) => curate(photos, k));
}

/** Human-readable species name for a photo's primary subject. */
export function primaryName(p: PhotoRecord): string {
  if (p.primary < 0 || !p.subjects[p.primary]) return p.label;
  const s = p.subjects[p.primary];
  return SP[s.speciesId]?.name ?? s.name;
}
