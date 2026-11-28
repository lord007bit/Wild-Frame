/**
 * Long-term engagement — Save health (Stage 7).
 *
 * Validates the structural integrity of a save document so corruption (from a
 * bad import, a truncated write, or a schema regression) is detected on load
 * instead of silently producing a broken or crash-prone session. The Store can
 * surface the issues and fall back to a fresh save rather than loading a save
 * that would throw mid-game.
 *
 * Pure and unit-testable.
 */
import type { Save } from './save';

export interface SaveHealthIssue {
  level: 'error' | 'warning';
  code: string;
  message: string;
}

export interface SaveHealth {
  ok: boolean;
  issues: SaveHealthIssue[];
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/**
 * Check a save for structural integrity. `ok` is true when there are no
 * errors (warnings are non-fatal). Errors indicate the save cannot be trusted
 * and should be replaced with a fresh one.
 */
export function checkSaveHealth(save: unknown): SaveHealth {
  const issues: SaveHealthIssue[] = [];

  if (!isObj(save)) {
    return { ok: false, issues: [{ level: 'error', code: 'not_object', message: 'Save is not a JSON object.' }] };
  }
  const s = save as Partial<Save>;

  // Required top-level fields.
  const requiredNum: (keyof Save)[] = ['credits', 'xp', 'hour', 'day'];
  for (const k of requiredNum) {
    if (!isNum(s[k])) issues.push({ level: 'error', code: `missing_${k}`, message: `Missing or invalid numeric field: ${String(k)}.` });
  }
  if (s.v !== undefined && !isNum(s.v)) {
    issues.push({ level: 'error', code: 'bad_version', message: 'Save version field is not a number.' });
  }

  // owned
  if (!isObj(s.owned)) {
    issues.push({ level: 'error', code: 'bad_owned', message: 'Owned equipment field is missing or invalid.' });
  } else {
    for (const k of ['bodies', 'lenses', 'upgrades'] as const) {
      if (!Array.isArray(s.owned?.[k])) issues.push({ level: 'error', code: `bad_owned_${k}`, message: `Owned.${k} is not an array.` });
      else if (!s.owned[k].every((x) => typeof x === 'string')) issues.push({ level: 'warning', code: `owned_${k}_items`, message: `Owned.${k} contains non-string entries.` });
    }
  }

  // cam
  if (!isObj(s.cam)) {
    issues.push({ level: 'error', code: 'bad_cam', message: 'Camera settings field is missing or invalid.' });
  }

  // guide
  if (!isObj(s.guide)) {
    issues.push({ level: 'error', code: 'bad_guide', message: 'Field guide field is missing or invalid.' });
  } else {
    for (const [id, g] of Object.entries(s.guide)) {
      if (!isObj(g)) {
        issues.push({ level: 'error', code: 'bad_guide_entry', message: `Guide entry "${id}" is not an object.` });
        continue;
      }
      if (!isNum(g.photographed) || !isNum(g.seen) || !isNum(g.bestScore)) {
        issues.push({ level: 'error', code: 'bad_guide_counts', message: `Guide entry "${id}" has invalid count fields.` });
      }
      if (g.photographed < 0 || g.seen < 0) {
        issues.push({ level: 'warning', code: 'negative_guide_counts', message: `Guide entry "${id}" has negative counts.` });
      }
    }
  }

  // pois
  if (!isObj(s.pois)) {
    issues.push({ level: 'error', code: 'bad_pois', message: 'Discovered-locations field is missing or invalid.' });
  } else if (!Object.values(s.pois).every((v) => typeof v === 'boolean')) {
    issues.push({ level: 'warning', code: 'pois_non_boolean', message: 'Some discovered-location entries are not booleans.' });
  }

  // missions
  if (!isObj(s.missions)) {
    issues.push({ level: 'error', code: 'bad_missions', message: 'Missions field is missing or invalid.' });
  } else {
    for (const [id, m] of Object.entries(s.missions)) {
      if (!isObj(m) || typeof m.done !== 'boolean') {
        issues.push({ level: 'error', code: 'bad_mission_entry', message: `Mission "${id}" has an invalid done flag.` });
      }
    }
  }

  // stats
  if (!isObj(s.stats)) {
    issues.push({ level: 'error', code: 'bad_stats', message: 'Stats field is missing or invalid.' });
  } else {
    for (const k of ['photos', 'sold', 'earned', 'distance', 'seconds', 'best', 'kills', 'shots', 'scares', 'injuries'] as const) {
      if (!isNum(s.stats?.[k])) issues.push({ level: 'error', code: `bad_stat_${k}`, message: `Stat "${k}" is missing or invalid.` });
    }
  }

  // opts
  if (!isObj(s.opts)) {
    issues.push({ level: 'error', code: 'bad_opts', message: 'Options field is missing or invalid.' });
  } else if (!isNum(s.opts.quality)) {
    issues.push({ level: 'warning', code: 'bad_opts_quality', message: 'Options.quality is missing or invalid; defaulting may occur.' });
  }

  // Non-negative sanity for credits / xp.
  if (isNum(s.credits) && s.credits < 0) issues.push({ level: 'warning', code: 'negative_credits', message: 'Credits are negative.' });
  if (isNum(s.xp) && s.xp < 0) issues.push({ level: 'warning', code: 'negative_xp', message: 'XP is negative.' });

  const errors = issues.filter((i) => i.level === 'error');
  return { ok: errors.length === 0, issues };
}
