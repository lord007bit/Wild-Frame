import { describe, it, expect } from 'vitest';
import { freshSave } from './save';
import { checkSaveHealth } from './savehealth';

describe('savehealth — checkSaveHealth', () => {
  it('a fresh, well-formed save passes with no issues', () => {
    const h = checkSaveHealth(freshSave());
    expect(h.ok).toBe(true);
    expect(h.issues).toHaveLength(0);
  });

  it('rejects a non-object', () => {
    const h = checkSaveHealth(null);
    expect(h.ok).toBe(false);
    expect(h.issues[0].code).toBe('not_object');
  });

  it('flags missing required numeric fields', () => {
    const s = freshSave();
    delete (s as any).credits;
    delete (s as any).xp;
    const h = checkSaveHealth(s);
    expect(h.ok).toBe(false);
    expect(h.issues.some((i) => i.code === 'missing_credits')).toBe(true);
    expect(h.issues.some((i) => i.code === 'missing_xp')).toBe(true);
  });

  it('flags a broken guide entry', () => {
    const s = freshSave();
    s.guide['elk'] = { seen: 'x', photographed: 1, bestScore: 0 } as any;
    const h = checkSaveHealth(s);
    expect(h.ok).toBe(false);
    expect(h.issues.some((i) => i.code === 'bad_guide_counts')).toBe(true);
  });

  it('flags a non-boolean mission done flag', () => {
    const s = freshSave();
    s.missions['first_light'] = { done: 'yes' } as any;
    const h = checkSaveHealth(s);
    expect(h.ok).toBe(false);
    expect(h.issues.some((i) => i.code === 'bad_mission_entry')).toBe(true);
  });

  it('flags a missing stats field', () => {
    const s = freshSave();
    delete (s as any).stats;
    const h = checkSaveHealth(s);
    expect(h.ok).toBe(false);
    expect(h.issues.some((i) => i.code === 'bad_stats')).toBe(true);
  });

  it('treats negative credits as a non-fatal warning', () => {
    const s = freshSave();
    s.credits = -50;
    const h = checkSaveHealth(s);
    expect(h.ok).toBe(true); // no errors
    expect(h.issues.some((i) => i.code === 'negative_credits' && i.level === 'warning')).toBe(true);
  });

  it('a save with only warnings still reports ok', () => {
    const s = freshSave();
    s.credits = -1;
    const h = checkSaveHealth(s);
    expect(h.ok).toBe(true);
    expect(h.issues.length).toBeGreaterThan(0);
  });

  it('errors take precedence over warnings in the ok flag', () => {
    const s = freshSave();
    s.credits = -1; // warning
    delete (s as any).cam; // error
    const h = checkSaveHealth(s);
    expect(h.ok).toBe(false);
  });
});
