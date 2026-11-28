import { describe, it, expect } from 'vitest';
import { curate, curateAll, photoQuality, primaryName, type CurationKind } from './curate';
import { PhotoRecord, SubjectResult } from './photo';

const mk = (o: Partial<PhotoRecord> & { id: string; score: number; grade: string }): PhotoRecord => ({
  t: 0, img: 'data:image/jpeg;base64,', subjects: [], primary: -1, value: 100, xp: 0,
  breakdown: {}, notes: [], exif: { focal: 50, aperture: 4, shutter: 1 / 1000, iso: 100, ev: 0, wb: 'AWB', lens: 'L', body: 'B', focus: 10 },
  biome: 'Grassland', hour: 12, weather: 'Clear', x: 0, z: 0, sold: false, fav: false, label: 'photo', day: 1, sunY: 0.5,
  ...o,
});

const subj = (o: Partial<SubjectResult>): SubjectResult => ({
  speciesId: 'zebra', name: 'zebra', behavior: 'graze', behaviorLabel: 'Grazing', fill: 1, dist: 20, score: 80, sharp: 0.8, vis: 0.8,
  rare: false, ident: true, young: false, value: 100, cx: 0.5, cy: 0.5, ...o,
});

const withSubject = (p: PhotoRecord, speciesId: string, ident = true, rare = false, morph = false): PhotoRecord => ({
  ...p,
  primary: 0,
  subjects: [subj({ speciesId, name: speciesId, ident, rare, morph: morph ? 'white' : undefined })],
});

describe('photoQuality', () => {
  it('ranks higher score and grade higher', () => {
    expect(photoQuality(mk({ id: 'a', score: 90, grade: 'S' }))).toBeGreaterThan(photoQuality(mk({ id: 'b', score: 40, grade: 'C' })));
  });
  it('rewards rare subjects and favourites', () => {
    const base = mk({ id: 'a', score: 70, grade: 'A' });
    expect(photoQuality(withSubject(base, 'lion', true, true, false))).toBeGreaterThan(photoQuality(base));
    expect(photoQuality(mk({ id: 'a', score: 70, grade: 'A', fav: true }))).toBeGreaterThan(photoQuality(base));
  });
});

const photos = [
  mk({ id: 'p1', score: 92, grade: 'S', value: 500 }),
  mk({ id: 'p2', score: 78, grade: 'A', value: 300 }),
  mk({ id: 'p3', score: 55, grade: 'B', value: 100 }),
  mk({ id: 'p4', score: 30, grade: 'C', value: 50 }),
];

describe('curate', () => {
  it('best returns the top-scored photos in order', () => {
    const r = curate(photos, 'best', 3);
    expect(r.ids).toEqual(['p1', 'p2', 'p3']);
  });

  it('best respects the limit', () => {
    expect(curate(photos, 'best', 2).ids).toHaveLength(2);
  });

  it('species keeps one best photo per photographed species', () => {
    const sp1 = withSubject(mk({ id: 'a', score: 80, grade: 'A' }), 'zebra');
    const sp1b = withSubject(mk({ id: 'b', score: 60, grade: 'B' }), 'zebra');
    const sp2 = withSubject(mk({ id: 'c', score: 70, grade: 'A' }), 'elk');
    const r = curate([sp1, sp1b, sp2], 'species');
    expect(r.ids).toEqual(['a', 'c']); // best zebra is 'a', elk is 'c'
  });

  it('rare keeps morph and high-grade shots', () => {
    const rareMorph = withSubject(mk({ id: 'm', score: 55, grade: 'B' }), 'elk', true, false, true);
    const plain = mk({ id: 'p', score: 80, grade: 'S' });
    const r = curate([rareMorph, plain], 'rare');
    expect(r.ids).toContain('m');
    expect(r.ids).toContain('p');
  });

  it('favourites returns only starred photos', () => {
    const f = mk({ id: 'f', score: 60, grade: 'A', fav: true });
    const n = mk({ id: 'n', score: 90, grade: 'S' });
    const r = curate([n, f], 'favourites');
    expect(r.ids).toEqual(['f']);
  });

  it('returns an empty set for no photos', () => {
    (['best', 'species', 'rare', 'favourites'] as CurationKind[]).forEach((k) => {
      expect(curate([], k).ids).toEqual([]);
    });
  });
});

describe('curateAll', () => {
  it('returns all four curated sets', () => {
    const all = curateAll(photos);
    expect(all).toHaveLength(4);
    expect(all.map((c) => c.kind)).toEqual(['best', 'species', 'rare', 'favourites']);
  });
});

describe('primaryName', () => {
  it('uses the species name when a primary subject exists', () => {
    const p = withSubject(mk({ id: 'a', score: 80, grade: 'A' }), 'lion');
    expect(primaryName(p)).toBe('African Lion');
  });
  it('falls back to the label for landscapes', () => {
    expect(primaryName(mk({ id: 'a', score: 80, grade: 'A', label: 'Sunset' }))).toBe('Sunset');
  });
});
