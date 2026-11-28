/**
 * Long-term engagement — Achievements (Stage 7).
 *
 * A catalog of career-wide milestones that reward sustained play across many
 * sessions. Each achievement is a pure predicate over a {@link AchievementContext}
 * derived from the save, so the whole system is deterministic and unit-testable.
 *
 * The Store evaluates them after meaningful progress (photo capture, sale,
 * discovery) and surfaces new unlocks as toasts; the Journal renders the full
 * roster with locked/unlocked state.
 */
import type { Save } from './save';
import type { SpeciesDef } from './species';
import { BIOME_NAMES } from './terrain';
import { BEHAVIORS } from './species';

/** Aggregate figures derived from a save, used by achievement predicates. */
export interface AchievementContext {
  level: number;
  photos: number;
  sold: number;
  earned: number;
  best: number;
  distance: number;
  seconds: number;
  kills: number;
  scares: number;
  injuries: number;
  shots: number;
  speciesPhotographed: number;
  speciesSeen: number;
  speciesTotal: number;
  morphsFound: number;
  biomesPhotographed: number;
  biomesTotal: number;
  behaviorsDocumented: number;
  behaviorsTotal: number;
  poisDiscovered: number;
  poisTotal: number;
  missionsComplete: number;
  missionsTotal: number;
}

/** Build the aggregate context from a save and the static catalogues. */
export function buildAchievementContext(
  save: Save,
  species: SpeciesDef[],
  opts: { missionsTotal: number; poiTotal: number },
): AchievementContext {
  const s = save.stats;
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
  const missionsComplete = Object.values(save.missions).filter((m) => m.done).length;
  const poisDiscovered = Object.values(save.pois).filter(Boolean).length;
  // Level is recomputed here independently of the Store to keep this pure.
  const level = computeLevel(save.xp);

  return {
    level,
    photos: s.photos,
    sold: s.sold,
    earned: s.earned,
    best: s.best,
    distance: s.distance,
    seconds: s.seconds,
    kills: s.kills,
    scares: s.scares,
    injuries: s.injuries,
    shots: s.shots,
    speciesPhotographed: photographed,
    speciesSeen: seen,
    speciesTotal: species.length,
    morphsFound: morphSet.size,
    biomesPhotographed: biomeSet.size,
    biomesTotal: BIOME_NAMES.length,
    behaviorsDocumented: behaviorSet.size,
    behaviorsTotal: Object.keys(BEHAVIORS).length,
    poisDiscovered,
    poisTotal: opts.poiTotal,
    missionsComplete,
    missionsTotal: opts.missionsTotal,
  };
}

/** Mirror of {@link levelInfo} in state.ts, kept local to avoid a cycle. */
function computeLevel(xp: number): number {
  let level = 1;
  let rem = xp;
  while (rem >= 120 + level * 110 && level < 15) {
    rem -= 120 + level * 110;
    level++;
  }
  return level;
}

export type AchievementTier = 'bronze' | 'silver' | 'gold' | 'legendary';

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  icon: string;
  tier: AchievementTier;
  check: (ctx: AchievementContext) => boolean;
}

const A = (a: AchievementDef) => a;

export const ACHIEVEMENTS: AchievementDef[] = [
  // ---- Bronze ----
  A({ id: 'first_frame', name: 'First Light', desc: 'Take your first photograph.', icon: '📷', tier: 'bronze', check: (c) => c.photos >= 1 }),
  A({ id: 'first_sale', name: 'Market Value', desc: 'Sell your first photograph.', icon: '🪙', tier: 'bronze', check: (c) => c.sold >= 1 }),
  A({ id: 'explorer5', name: 'Stepping Out', desc: 'Walk 5 km through the reserve.', icon: '🥾', tier: 'bronze', check: (c) => c.distance >= 5000 }),
  A({ id: 'shutterbug', name: 'Shutterbug', desc: 'Take 50 photographs.', icon: '📸', tier: 'bronze', check: (c) => c.photos >= 50 }),

  // ---- Silver ----
  A({ id: 'collector5', name: 'Niche Collector', desc: 'Photograph 5 different species.', icon: '🐾', tier: 'silver', check: (c) => c.speciesPhotographed >= 5 }),
  A({ id: 'naturalist10', name: 'Naturalist', desc: 'Photograph 10 different species.', icon: '📖', tier: 'silver', check: (c) => c.speciesPhotographed >= 10 }),
  A({ id: 'earnings500', name: 'Pocket Money', desc: 'Earn 500 credits from sales.', icon: '💰', tier: 'silver', check: (c) => c.earned >= 500 }),
  A({ id: 'walker25', name: 'Trail Walker', desc: 'Walk 25 km through the reserve.', icon: '🧭', tier: 'silver', check: (c) => c.distance >= 25000 }),
  A({ id: 'sharpshooter', name: 'Sharpshooter', desc: 'Capture a photograph scoring 75 or better.', icon: '🎯', tier: 'silver', check: (c) => c.best >= 75 }),
  A({ id: 'wanderer', name: 'Wanderer', desc: 'Accumulate 2 hours of time in the wild.', icon: '⏳', tier: 'silver', check: (c) => c.seconds >= 7200 }),

  // ---- Gold ----
  A({ id: 'naturalist20', name: 'Field Ecologist', desc: 'Photograph 20 different species.', icon: '🌿', tier: 'gold', check: (c) => c.speciesPhotographed >= 20 }),
  A({ id: 'master_photographer', name: 'Master Photographer', desc: 'Capture a photograph scoring 85 or better.', icon: '🏆', tier: 'gold', check: (c) => c.best >= 85 }),
  A({ id: 'earner2000', name: 'In Demand', desc: 'Earn 2,000 credits from sales.', icon: '🏦', tier: 'gold', check: (c) => c.earned >= 2000 }),
  A({ id: 'walker100', name: 'Thru-Hiker', desc: 'Walk 100 km through the reserve.', icon: '🏔️', tier: 'gold', check: (c) => c.distance >= 100000 }),
  A({ id: 'scholar', name: 'Behavioural Scholar', desc: 'Document 20 different species behaviours.', icon: '🔬', tier: 'gold', check: (c) => c.behaviorsDocumented >= 20 }),
  A({ id: 'morph_finder', name: 'Morph Finder', desc: 'Discover 3 rare colour morphs.', icon: '🦄', tier: 'gold', check: (c) => c.morphsFound >= 3 }),
  A({ id: 'complete_guide', name: 'Complete Field Guide', desc: 'Photograph every species in the reserve.', icon: '📕', tier: 'gold', check: (c) => c.speciesPhotographed >= c.speciesTotal }),

  // ---- Legendary ----
  A({ id: 'champion', name: 'Champion', desc: 'Reach photographer level 10.', icon: '🥇', tier: 'legendary', check: (c) => c.level >= 10 }),
  A({ id: 'portfolio', name: 'Portfolio', desc: 'Sell 100 photographs.', icon: '🖼️', tier: 'legendary', check: (c) => c.sold >= 100 }),
  A({ id: 'leviathan', name: 'Leviathan', desc: 'Earn 10,000 credits from sales.', icon: '💎', tier: 'legendary', check: (c) => c.earned >= 10000 }),
  A({ id: 'cartographer', name: 'Cartographer', desc: 'Discover every location on the map.', icon: '🗺️', tier: 'legendary', check: (c) => c.poisDiscovered >= c.poisTotal }),
  A({ id: 'perfectionist', name: 'Perfectionist', desc: 'Capture a flawless photograph scoring 90.', icon: '✨', tier: 'legendary', check: (c) => c.best >= 90 }),
];

export interface AchievementResult {
  id: string;
  name: string;
  desc: string;
  icon: string;
  tier: AchievementTier;
  unlocked: boolean;
}

/** Evaluate every achievement against a save, returning the full roster. */
export function evaluateAchievements(
  save: Save,
  species: SpeciesDef[],
  opts: { missionsTotal: number; poiTotal: number },
): AchievementResult[] {
  const ctx = buildAchievementContext(save, species, opts);
  return ACHIEVEMENTS.map((a) => ({
    id: a.id,
    name: a.name,
    desc: a.desc,
    icon: a.icon,
    tier: a.tier,
    unlocked: a.check(ctx),
  }));
}

/** Just the ids of currently-unlocked achievements (for the Store to track). */
export function unlockedAchievementIds(
  save: Save,
  species: SpeciesDef[],
  opts: { missionsTotal: number; poiTotal: number },
): string[] {
  return evaluateAchievements(save, species, opts)
    .filter((a) => a.unlocked)
    .map((a) => a.id);
}
