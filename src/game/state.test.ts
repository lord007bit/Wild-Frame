import { describe, it, expect } from 'vitest';
import { photoMatches, levelInfo, type PhotoReq } from './state';
import type { PhotoRecord, SubjectResult } from './photo';

function subject(over: Partial<SubjectResult> = {}): SubjectResult {
  return {
    speciesId: 'elk', name: 'Bull Elk', behavior: 'graze', behaviorLabel: 'Grazing',
    fill: 0.3, dist: 20, score: 70, sharp: 0.8, vis: 0.9,
    rare: false, ident: true, young: false, value: 100, cx: 0, cy: 0,
    ...over,
  };
}

function photo(over: Partial<PhotoRecord> = {}): PhotoRecord {
  return {
    id: 'p1', t: 1, img: 'data:', subjects: [subject()], primary: 0, score: 70, grade: 'B',
    value: 100, xp: 30, breakdown: {}, notes: [],
    exif: { focal: 50, aperture: 5.6, shutter: 1 / 1000, iso: 200, ev: 0, wb: 'AWB', lens: 'kit', body: 'dslr1', focus: 20 },
    biome: 'Grassland', hour: 12, weather: 'Clear', x: 0, z: 0, sold: false, fav: false,
    label: 'Elk', day: 1, sunY: 0.5,
    ...over,
  };
}

describe('levelInfo', () => {
  it('starts at level 1 with the first-tier XP requirement', () => {
    const li = levelInfo(0);
    expect(li.level).toBe(1);
    expect(li.cur).toBe(0);
    expect(li.next).toBe(120 + 1 * 110); // 230
  });

  it('advances a level exactly at the threshold', () => {
    const li = levelInfo(230);
    expect(li.level).toBe(2);
    expect(li.cur).toBe(0);
    expect(li.next).toBe(120 + 2 * 110); // 340
  });

  it('carries remainder XP into the next level', () => {
    const li = levelInfo(230 + 50);
    expect(li.level).toBe(2);
    expect(li.cur).toBe(50);
  });

  it('caps at level 15', () => {
    const li = levelInfo(1_000_000);
    expect(li.level).toBe(15);
  });
});

describe('photoMatches', () => {
  it('matches a qualifying subject and returns its index', () => {
    expect(photoMatches({ minScore: 30, any: true }, photo())).toBe(0);
  });

  it('skips subjects that are not identified', () => {
    const p = photo({ subjects: [subject({ ident: false })] });
    expect(photoMatches({ minScore: 30, any: true }, p)).toBe(-1);
  });

  it('respects the minScore filter', () => {
    expect(photoMatches({ minScore: 80, any: true }, photo())).toBe(-1);
  });

  it('filters by species', () => {
    expect(photoMatches({ species: ['zebra'], any: true }, photo())).toBe(-1);
    expect(photoMatches({ species: ['elk'], any: true }, photo())).toBe(0);
  });

  it('filters by behaviour', () => {
    expect(photoMatches({ behaviors: ['graze'] }, photo())).toBe(0);
    expect(photoMatches({ behaviors: ['hunt'] }, photo())).toBe(-1);
  });

  it('filters by minimum distance', () => {
    expect(photoMatches({ minDist: 100 }, photo({ subjects: [subject({ dist: 20 })] }))).toBe(-1);
    expect(photoMatches({ minDist: 10 }, photo({ subjects: [subject({ dist: 20 })] }))).toBe(0);
  });

  it('filters by biome and weather', () => {
    expect(photoMatches({ biome: ['Dense Forest'] }, photo({ biome: 'Grassland' }))).toBe(-1);
    expect(photoMatches({ biome: ['Grassland'] }, photo({ biome: 'Grassland' }))).toBe(0);
    expect(photoMatches({ weather: ['Rain'] }, photo({ weather: 'Clear' }))).toBe(-1);
    expect(photoMatches({ weather: ['Clear'] }, photo({ weather: 'Clear' }))).toBe(0);
  });

  it('detects golden hour and night by sun height', () => {
    const req: PhotoReq = { tod: 'golden', minScore: 30 };
    expect(photoMatches(req, photo({ sunY: 0.1 }))).toBe(0);
    expect(photoMatches(req, photo({ sunY: 0.5 }))).toBe(-1);
    const night: PhotoReq = { tod: 'night', minScore: 30 };
    expect(photoMatches(night, photo({ sunY: -0.1 }))).toBe(0);
    expect(photoMatches(night, photo({ sunY: 0.5 }))).toBe(-1);
  });

  it('filters rare morphs and dangerous species', () => {
    expect(photoMatches({ rare: true }, photo({ subjects: [subject({ rare: false })] }))).toBe(-1);
    expect(photoMatches({ rare: true }, photo({ subjects: [subject({ rare: true, morph: 'White' })] }))).toBe(0);
    // danger threshold: elk has danger 0
    expect(photoMatches({ danger: 0.5 }, photo())).toBe(-1);
  });
});
