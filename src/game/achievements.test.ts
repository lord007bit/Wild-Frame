import { describe, it, expect } from 'vitest';
import { freshSave, type Save } from './save';
import { SPECIES, BEHAVIORS } from './species';
import {
  ACHIEVEMENTS,
  evaluateAchievements,
  unlockedAchievementIds,
  buildAchievementContext,
} from './achievements';

const OPTS = { missionsTotal: 30, poiTotal: 12 };

/** Build a save with mutable stats/guide for testing. */
function mkSave(): Save {
  return freshSave();
}

describe('achievements — catalog', () => {
  it('has unique ids and valid tiers', () => {
    const ids = new Set<string>();
    for (const a of ACHIEVEMENTS) {
      expect(ids.has(a.id)).toBe(false);
      ids.add(a.id);
      expect(['bronze', 'silver', 'gold', 'legendary']).toContain(a.tier);
      expect(typeof a.check).toBe('function');
    }
  });

  it('covers all four tiers', () => {
    const tiers = new Set(ACHIEVEMENTS.map((a) => a.tier));
    expect(tiers.size).toBe(4);
  });

  it('every achievement threshold is achievable (no impossible goals)', () => {
    // Guards against thresholds that exceed the maximum attainable value — e.g.
    // a "photograph N species" goal with N greater than the species catalog.
    // Build a save that maximises every countable stat, then assert every
    // achievement's check() passes against it.
    const s = mkSave();
    s.stats.photos = 100000;
    s.stats.sold = 100000;
    s.stats.earned = 1000000;
    s.stats.best = 100;
    s.stats.distance = 10000000;
    s.stats.seconds = 10000000;
    s.xp = 10000000;
    for (const sp of SPECIES) {
      const behaviors = Object.keys(BEHAVIORS);
      s.guide[sp.id] = {
        seen: 1, photographed: 1, bestScore: 100,
        documented: behaviors, observed: behaviors,
        biomes: ['Grassland', 'Forest', 'Wetland', 'Rock', 'Alpine', 'Water'],
        morphs: ['white', 'black', 'gold'], first: 0,
      };
    }
    for (let i = 0; i < OPTS.poiTotal; i++) s.pois[`poi${i}`] = true;
    const ctx = buildAchievementContext(s, SPECIES, OPTS);
    // Sanity: the maximised context actually reaches the catalog caps.
    expect(ctx.speciesPhotographed).toBe(SPECIES.length);
    expect(ctx.behaviorsDocumented).toBe(Object.keys(BEHAVIORS).length);
    expect(ctx.poisDiscovered).toBeGreaterThanOrEqual(OPTS.poiTotal); // freshSave starts with the station discovered
    // Every check must pass against a maximised save — no impossible goals.
    for (const a of ACHIEVEMENTS) {
      expect(a.check(ctx), `achievement "${a.id}" is unachievable: ${a.desc}`).toBe(true);
    }
  });
});

describe('achievements — evaluation', () => {
  it('a fresh save unlocks nothing', () => {
    const res = evaluateAchievements(mkSave(), SPECIES, OPTS);
    expect(res.every((a) => !a.unlocked)).toBe(true);
  });

  it('first photograph unlocks the bronze "first_frame"', () => {
    const s = mkSave();
    s.stats.photos = 1;
    const ids = unlockedAchievementIds(s, SPECIES, OPTS);
    expect(ids).toContain('first_frame');
  });

  it('photographing species counts toward collection achievements', () => {
    const s = mkSave();
    // Photograph 5 distinct species.
    for (let i = 0; i < 5; i++) {
      const sp = SPECIES[i];
      s.guide[sp.id] = { seen: 1, photographed: 1, bestScore: 0, documented: [], observed: [], biomes: [], morphs: [], first: 0 };
    }
    const ids = unlockedAchievementIds(s, SPECIES, OPTS);
    expect(ids).toContain('collector5');
    expect(ids).not.toContain('naturalist10');
  });

  it('reaching level 10 unlocks the legendary "champion"', () => {
    const s = mkSave();
    // Level 10 requires accumulating enough XP (sum of level thresholds up to 10).
    let xp = 0;
    for (let lv = 1; lv < 10; lv++) xp += 120 + lv * 110;
    s.xp = xp;
    const ids = unlockedAchievementIds(s, SPECIES, OPTS);
    expect(ids).toContain('champion');
  });

  it('discovering every POI unlocks "cartographer"', () => {
    const s = mkSave();
    for (let i = 0; i < OPTS.poiTotal; i++) s.pois[`poi${i}`] = true;
    const ids = unlockedAchievementIds(s, SPECIES, OPTS);
    expect(ids).toContain('cartographer');
  });

  it('documenting 20 behaviours unlocks "scholar"', () => {
    const s = mkSave();
    const sp = SPECIES[0];
    const behaviors = Object.keys({ idle: 1, graze: 1, walk: 1, run: 1, drink: 1, rest: 1, sleep: 1, alert: 1, flee: 1, hunt: 1, stalk: 1, feed: 1, fish: 1, fight: 1, call: 1, play: 1, fly: 1, soar: 1, dive: 1, swim: 1 });
    s.guide[sp.id] = { seen: 1, photographed: 1, bestScore: 0, documented: behaviors, observed: [], biomes: [], morphs: [], first: 0 };
    const ids = unlockedAchievementIds(s, SPECIES, OPTS);
    expect(ids).toContain('scholar');
  });

  it('finding 3 morphs unlocks "morph_finder"', () => {
    const s = mkSave();
    SPECIES.slice(0, 3).forEach((sp, i) => {
      s.guide[sp.id] = { seen: 1, photographed: 1, bestScore: 0, documented: [], observed: [], biomes: [], morphs: [`m${i}`], first: 0 };
    });
    const ids = unlockedAchievementIds(s, SPECIES, OPTS);
    expect(ids).toContain('morph_finder');
  });

  it('the context aggregates counts correctly', () => {
    const s = mkSave();
    s.stats.photos = 10;
    s.stats.sold = 3;
    s.stats.earned = 400;
    s.stats.best = 80;
    s.stats.distance = 8000;
    for (let i = 0; i < 6; i++) {
      const sp = SPECIES[i];
      s.guide[sp.id] = { seen: 1, photographed: 1, bestScore: 70, documented: ['graze'], observed: [], biomes: ['Savanna Grassland'], morphs: [], first: 0 };
    }
    const ctx = buildAchievementContext(s, SPECIES, OPTS);
    expect(ctx.photos).toBe(10);
    expect(ctx.sold).toBe(3);
    expect(ctx.speciesPhotographed).toBe(6);
    expect(ctx.biomesPhotographed).toBe(1);
    expect(ctx.behaviorsDocumented).toBe(1);
    expect(ctx.missionsComplete).toBe(0);
  });

  it('evaluateAchievements returns the full roster in catalog order', () => {
    const res = evaluateAchievements(mkSave(), SPECIES, OPTS);
    expect(res.length).toBe(ACHIEVEMENTS.length);
    expect(res[0].id).toBe(ACHIEVEMENTS[0].id);
  });
});
