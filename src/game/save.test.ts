import { describe, it, expect } from 'vitest';
import {
  CURRENT_VERSION, SAVE_KEY, freshSave, normalizeSave, migrateSave,
  serializeSave, parseSave, MIGRATIONS,
} from './save';

describe('save schema', () => {
  it('exposes a current version and storage key', () => {
    expect(CURRENT_VERSION).toBeGreaterThanOrEqual(1);
    expect(SAVE_KEY).toContain('wildframe');
  });

  it('freshSave produces a complete current-version save', () => {
    const f = freshSave();
    expect(f.v).toBe(CURRENT_VERSION);
    expect(f.credits).toBeGreaterThan(0);
    expect(f.owned.bodies).toContain('dslr1');
    expect(f.owned.lenses).toContain('kit');
    expect(f.stats.photos).toBe(0);
    expect(f.opts.volume).toBeGreaterThan(0);
    expect(f.opts.volume).toBeLessThanOrEqual(1);
  });
});

describe('normalizeSave', () => {
  it('fills missing fields with defaults without dropping provided ones', () => {
    const n = normalizeSave({ v: CURRENT_VERSION, credits: 999, xp: 5 } as any);
    expect(n.credits).toBe(999);
    expect(n.xp).toBe(5);
    expect(n.owned.bodies[0]).toBe('dslr1');
    expect(n.stats.photos).toBe(0);
    expect(n.opts.fov).toBe(74);
    expect(n.opts.reduceMotion).toBe(false);
    expect(n.v).toBe(CURRENT_VERSION);
  });

  it('normalizes the reduceMotion option', () => {
    const n = normalizeSave({ v: CURRENT_VERSION, opts: { reduceMotion: true } } as any);
    expect(n.opts.reduceMotion).toBe(true);
    const off = normalizeSave({ v: CURRENT_VERSION, opts: { reduceMotion: 'nope' } } as any);
    expect(off.opts.reduceMotion).toBe(false);
  });

  it('coerces invalid scalar types back to defaults', () => {
    const n = normalizeSave({ v: CURRENT_VERSION, credits: 'oops', xp: null, hour: undefined } as any);
    expect(n.credits).toBe(freshSave().credits);
    expect(n.xp).toBe(0);
    expect(n.hour).toBe(freshSave().hour);
  });

  it('normalizes nested guide, pois and missions', () => {
    const n = normalizeSave({
      v: CURRENT_VERSION,
      guide: { elk: { seen: 2, photographed: 1, bestScore: 80, documented: ['graze'], biomes: ['Dense Forest'] } },
      pois: { station: true, camp: 1, hidden: 'yes' },
      missions: { first_light: { done: true, photo: 'p1' }, bad: 'nope' },
    } as any);
    expect(n.guide.elk.seen).toBe(2);
    expect(n.guide.elk.biomes[0]).toBe('Dense Forest');
    expect(n.pois.station).toBe(true);
    // normalization keeps only strict booleans; non-boolean values are dropped
    expect(n.pois.camp).toBe(false);
    expect(n.pois.hidden).toBe(false);
    expect(n.missions.first_light).toEqual({ done: true, photo: 'p1' });
    expect(n.missions.bad).toBeUndefined();
  });
});

describe('migrateSave', () => {
  it('rejects non-object input', () => {
    expect(migrateSave(null).ok).toBe(false);
    expect(migrateSave([]).ok).toBe(false);
    expect(migrateSave('string').ok).toBe(false);
    expect(migrateSave(42).ok).toBe(false);
  });

  it('rejects saves from a newer version', () => {
    const res = migrateSave({ v: CURRENT_VERSION + 3, credits: 100 });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toMatch(/newer version/);
  });

  it('accepts and normalizes a current-version save', () => {
    const res = migrateSave({ v: CURRENT_VERSION, credits: 100 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.save.credits).toBe(100);
      expect(res.save.v).toBe(CURRENT_VERSION);
    }
  });

  it('treats a missing version as a legacy save and upgrades it', () => {
    const res = migrateSave({ credits: 7 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.save.credits).toBe(7);
      expect(res.save.v).toBe(CURRENT_VERSION);
    }
  });

  it('applies registered migrations in ascending order', () => {
    // Install a temporary migration chain to prove the pipeline runs.
    const backup = { ...MIGRATIONS };
    const seen: number[] = [];
    MIGRATIONS[CURRENT_VERSION] = (s) => { seen.push(CURRENT_VERSION); s.credits += 1; return s; };
    try {
      const res = migrateSave({ v: CURRENT_VERSION - 1, credits: 10 });
      expect(res.ok).toBe(true);
      if (res.ok) expect(res.save.credits).toBe(11);
      expect(seen).toEqual([CURRENT_VERSION]);
    } finally {
      for (const k of Object.keys(MIGRATIONS)) if (!(k in backup)) delete MIGRATIONS[Number(k)];
      Object.assign(MIGRATIONS, backup);
    }
  });
});

describe('export / import round-trip', () => {
  it('serializeSave -> parseSave preserves the save', () => {
    const f = freshSave();
    f.credits = 1234;
    f.xp = 567;
    const text = serializeSave(f);
    const res = parseSave(text);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.save.credits).toBe(1234);
      expect(res.save.xp).toBe(567);
    }
  });

  it('parseSave rejects malformed JSON', () => {
    expect(parseSave('{not json').ok).toBe(false);
    expect(parseSave('').ok).toBe(false);
    expect(parseSave('null').ok).toBe(false);
  });
});
