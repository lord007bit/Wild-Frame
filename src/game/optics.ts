/**
 * Lens optical identity — pure helpers that map the camera's focal length and
 * lens sharpness onto the optical artefacts a real glass element produces:
 * chromatic aberration (radial RGB fringing) and barrel/pincushion
 * distortion. Wide-angle lenses show far more of both; long telephotos show
 * almost none, and sharper glass suppresses them further.
 *
 * These values feed the PostFX shader (see {@link PostFX}) so the viewfinder
 * gains a per-lens optical character instead of a perfectly correct,
 * characterless render.
 */
import type { LensDef } from './photo';
import { clamp, lerp } from './util';

export interface Aberration {
  /** Chromatic aberration strength, 0 (none) .. 1 (strong). */
  ca: number;
  /** Barrel distortion, negative = barrel (wide lenses bow outward), ~0 = none. */
  distort: number;
}

/**
 * Compute the optical artefact strengths for a given focal length and lens
 * sharpness. `t` runs 0 (very wide, 24mm) to 1 (long tele, >=224mm); both
 * artefacts fall off along that range and are damped by the lens's `sharp`
 * rating (sharper glass is easier to correct).
 */
export function lensAberration(focal: number, sharp: number): Aberration {
  const t = clamp((focal - 24) / 200, 0, 1);
  const ca = lerp(0.85, 0.12, t) * lerp(1, 0.55, clamp(sharp, 0, 1));
  const distort = lerp(-0.85, -0.02, t) * lerp(1, 0.5, clamp(sharp, 0, 1));
  return { ca: clamp(ca, 0, 1), distort };
}

/** Convenience overload: derive aberration straight from a lens definition and focal. */
export function aberrationForLens(lens: LensDef, focal: number): Aberration {
  return lensAberration(focal, lens.sharp);
}
