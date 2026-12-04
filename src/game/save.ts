/**
 * Save schema, versioning and migration framework.
 *
 * The persistent save is a single JSON object stored under `SAVE_KEY`.
 * Whenever the on-disk shape changes in a backward-incompatible way we bump
 * `CURRENT_VERSION` and add a migration entry to `MIGRATIONS` keyed by the
 * version it upgrades TO. `migrateSave` applies every migration in ascending
 * order so a save written by any older version can be brought up to the current
 * schema before the store touches it.
 *
 * Migrations must be pure (old Save -> new Save) and must not depend on the
 * store, the DOM or IndexedDB, so they are straightforward to unit test.
 */
import { CamSettings, defaultSettings } from './photo';

export interface GuideEntry {
  seen: number; photographed: number; bestId?: string; bestScore: number; documented: string[]; observed: string[]; biomes: string[]; morphs: string[];
  first?: number; last?: { x: number; z: number; t: number };
}
export interface Stats { photos: number; sold: number; earned: number; distance: number; seconds: number; best: number; kills: number; shots: number; scares: number; injuries: number }
export interface Options { quality: number; volume: number; sens: number; invertY: boolean; fov: number; reduceMotion: boolean }
export interface Save {
  v: number; credits: number; xp: number; owned: { bodies: string[]; lenses: string[]; upgrades: string[] }; cam: CamSettings;
  guide: Record<string, GuideEntry>; pois: Record<string, boolean>; missions: Record<string, { done: boolean; photo?: string }>; stats: Stats; opts: Options;
  hour: number; day: number; seenIntro: boolean;
}

/** Bump this and add a MIGRATIONS entry whenever the save shape changes. */
export const CURRENT_VERSION = 2;
export const SAVE_KEY = 'wildframe-save-v2';

/** A migration upgrades a save from version (key - 1) to version (key). */
export type Migration = (s: Save) => Save;

/**
 * Ordered migrations. `MIGRATIONS[n]` upgrades a save from version n-1 to n.
 * Currently there is no pending migration (CURRENT_VERSION == the only schema
 * ever written), but the machinery is live: adding an entry here is all that is
 * required for older saves to be migrated on load.
 */
export const MIGRATIONS: Record<number, Migration> = {};

const defaultStats = (): Stats => ({ photos: 0, sold: 0, earned: 0, distance: 0, seconds: 0, best: 0, kills: 0, shots: 0, scares: 0, injuries: 0 });
const defaultOwned = () => ({ bodies: ['dslr1'], lenses: ['kit'], upgrades: [] as string[] });

/** Build a brand-new save at the current schema version. */
export function freshSave(): Save {
  return {
    v: CURRENT_VERSION,
    credits: 250,
    xp: 0,
    owned: defaultOwned(),
    cam: defaultSettings(),
    guide: {},
    pois: { station: true },
    missions: {},
    stats: defaultStats(),
    opts: { quality: 1, volume: 0.8, sens: 1, invertY: false, fov: 74, reduceMotion: false },
    hour: 7.2,
    day: 1,
    seenIntro: false,
  };
}

function isObj(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}

/**
 * Coerce an already-migrated (or freshly-built) save into the exact current
 * shape, filling any missing field with its default. This makes load and import
 * resilient to partial/corrupt data without silently inventing gameplay state.
 */
export function normalizeSave(input: Save): Save {
  const base = freshSave();
  const s = input as Partial<Save> & Record<string, unknown>;
  const num = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? v : d);
  const arr = <T,>(v: unknown, d: T[]) => (Array.isArray(v) ? (v as T[]) : d);
  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

  const guide: Record<string, GuideEntry> = {};
  if (isObj(s.guide)) {
    for (const [id, g] of Object.entries(s.guide)) {
      if (!isObj(g)) continue;
      guide[id] = {
        seen: num(g.seen, 0),
        photographed: num(g.photographed, 0),
        bestScore: num(g.bestScore, 0),
        documented: arr<string>(g.documented, []),
        observed: arr<string>(g.observed, []),
        biomes: arr<string>(g.biomes, []),
        morphs: arr<string>(g.morphs, []),
        ...(typeof g.bestId === 'string' ? { bestId: g.bestId } : {}),
        ...(isObj(g.last) && typeof g.last.x === 'number' && typeof g.last.z === 'number'
          ? { last: { x: g.last.x, z: g.last.z, t: num(g.last.t, 0) } } : {}),
        ...(typeof g.first === 'number' ? { first: g.first } : {}),
      };
    }
  }
  const pois: Record<string, boolean> = {};
  if (isObj(s.pois)) for (const [id, v] of Object.entries(s.pois)) pois[id] = v === true;
  const missions: Record<string, { done: boolean; photo?: string }> = {};
  if (isObj(s.missions)) {
    for (const [id, m] of Object.entries(s.missions)) {
      if (!isObj(m)) continue;
      missions[id] = { done: m.done === true, ...(typeof m.photo === 'string' ? { photo: m.photo } : {}) };
    }
  }
  const stats: Stats = { ...defaultStats(), ...(isObj(s.stats) ? s.stats : {}) } as Stats;
  for (const k of Object.keys(defaultStats())) if (typeof stats[k as keyof Stats] !== 'number') stats[k as keyof Stats] = 0;

  return {
    v: CURRENT_VERSION,
    credits: num(s.credits, base.credits),
    xp: num(s.xp, base.xp),
    owned: {
      bodies: arr<string>(s.owned?.bodies, base.owned.bodies),
      lenses: arr<string>(s.owned?.lenses, base.owned.lenses),
      upgrades: arr<string>(s.owned?.upgrades, base.owned.upgrades),
    },
    cam: { ...defaultSettings(), ...(isObj(s.cam) ? s.cam : {}) } as CamSettings,
    guide,
    pois,
    missions,
    stats,
    opts: {
      quality: num(s.opts?.quality, base.opts.quality),
      volume: num(s.opts?.volume, base.opts.volume),
      sens: num(s.opts?.sens, base.opts.sens),
      invertY: bool(s.opts?.invertY, base.opts.invertY),
      fov: num(s.opts?.fov, base.opts.fov),
      reduceMotion: bool(s.opts?.reduceMotion, base.opts.reduceMotion),
    },
    hour: num(s.hour, base.hour),
    day: num(s.day, base.day),
    seenIntro: bool(s.seenIntro, base.seenIntro),
  };
}

export type MigrationResult = { ok: true; save: Save } | { ok: false; reason: string };

/**
 * Validate and (if necessary) migrate an arbitrary parsed value into a current
 * Save. Returns a discriminated result so callers can tell a clean load from a
 * corrupt or forward-incompatible one without try/catch gymnastics.
 */
export function migrateSave(raw: unknown): MigrationResult {
  if (!isObj(raw)) return { ok: false, reason: 'save is not an object' };
  const version = typeof raw.v === 'number' && isFinite(raw.v) ? Math.floor(raw.v) : 1;
  if (version > CURRENT_VERSION) {
    return { ok: false, reason: `save is from a newer version (v${version}) and cannot be migrated` };
  }
  let s = raw as unknown as Save;
  for (let v = version + 1; v <= CURRENT_VERSION; v++) {
    const migrate = MIGRATIONS[v];
    if (!migrate) continue; // no migration defined for this hop; shape is unchanged
    s = migrate(s);
  }
  return { ok: true, save: normalizeSave(s) };
}

/** Serialize a save to a stable, human-readable JSON document for export. */
export function serializeSave(s: Save): string {
  return JSON.stringify(normalizeSave(s), null, 2);
}

/**
 * Parse an exported (or otherwise provided) save document. Applies the same
 * validation + migration pipeline as loading from storage.
 */
export function parseSave(text: string): MigrationResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'save is not valid JSON' };
  }
  return migrateSave(raw);
}

/** Trigger a browser download of a save document. Safe to call from the UI. */
export function downloadSave(filename: string, text: string): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
