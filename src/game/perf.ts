/**
 * Performance scaling (Stage 6) — pure, GPU/CPU-agnostic helpers that let the
 * engine adapt its workload to measured frame times instead of using fixed
 * settings. None of these touch the renderer or the scene graph, so they are
 * fully unit-testable.
 *
 * Three mechanisms:
 *  1. {@link ResolutionGovernor} — dynamically scales the render resolution
 *     (a multiplier on the pixel ratio) up or down based on recent frame
 *     times, holding the 60 fps target on weaker hardware.
 *  2. {@link animalUpdateInterval} / {@link shouldUpdateAnimal} — skip full
 *     AI updates for distant animals, since far-off wildlife can't be seen
 *     clearly and its behaviour doesn't need per-frame fidelity.
 *  3. {@link effectBudget} — gate the heaviest post-processing effects
 *     (depth of field, motion blur) when the frame budget is tight.
 */

/** Target frame time for 60 fps. */
export const TARGET_FRAME_MS = 1000 / 60;

/**
 * Adaptive render-resolution governor.
 *
 * Feed it one frame time (ms) per frame via {@link sample}. It accumulates a
 * short window of samples, then — with hysteresis — lowers or raises an
 * internal `scale` (applied to the pixel ratio) so the renderer keeps close to
 * the 60 fps target. Scaling down is decisive (one slow window); scaling back
 * up is conservative (two fast windows) so the resolution doesn't oscillate.
 */
export class ResolutionGovernor {
  /** Current render scale, in [minScale, maxScale]. */
  scale = 1;
  private acc = 0;
  private n = 0;
  private slowStreak = 0;
  private fastStreak = 0;

  constructor(
    public minScale = 0.5,
    public maxScale = 1,
    public step = 0.08,
    public windowMs = 500,
  ) {}

  /** Feed a single frame time (ms). Returns the current scale. */
  sample(frameMs: number): number {
    this.acc += frameMs;
    this.n++;
    if (this.acc < this.windowMs) return this.scale;
    const avg = this.acc / this.n;
    this.acc = 0;
    this.n = 0;
    return this.adjust(avg);
  }

  private adjust(avg: number): number {
    // "Slow" if averaging above ~20ms (struggling to hold 60 fps); "fast" if
    // comfortably under ~13ms.
    if (avg > 20) {
      this.slowStreak++;
      this.fastStreak = 0;
      if (this.slowStreak >= 1) {
        this.scale = Math.max(this.minScale, this.scale - this.step);
        this.slowStreak = 0;
      }
    } else if (avg < 13) {
      this.fastStreak++;
      this.slowStreak = 0;
      if (this.fastStreak >= 2) {
        this.scale = Math.min(this.maxScale, this.scale + this.step);
        this.fastStreak = 0;
      }
    } else {
      this.slowStreak = 0;
      this.fastStreak = 0;
    }
    return this.scale;
  }

  get renderScale(): number {
    return this.scale;
  }

  /** Return the scale to its full value (e.g. on quality change or resume). */
  reset(): void {
    this.scale = 1;
    this.acc = 0;
    this.n = 0;
    this.slowStreak = 0;
    this.fastStreak = 0;
  }
}

/**
 * Update interval (in frames) for an animal at a given distance from the
 * player. Near animals (within `nearRange`) update every frame; mid-distance
 * animals every 2 frames; distant animals every 4 frames. Returns 1, 2 or 4.
 */
export function animalUpdateInterval(distance: number, nearRange = 180, farRange = 520): 1 | 2 | 4 {
  if (distance < nearRange) return 1;
  if (distance < farRange) return 2;
  return 4;
}

/**
 * Whether an animal at `distance` should receive a full AI update on frame
 * `frame`. Uses a global frame counter so distant animals are updated on a
 * coarser cadence, cutting the per-frame AI cost for the bulk of the herd.
 */
export function shouldUpdateAnimal(distance: number, frame: number, nearRange = 180, farRange = 520): boolean {
  return frame % animalUpdateInterval(distance, nearRange, farRange) === 0;
}

export interface EffectBudget {
  /** Whether the heavy depth-of-field pass may run. */
  dof: boolean;
  /** Whether the motion-blur pass may run. */
  mb: boolean;
}

/**
 * Decide which heavy post-processing effects to keep given an average frame
 * time. Under heavy load both DOF and motion blur are dropped; under moderate
 * load motion blur is dropped first; otherwise everything runs.
 */
export function effectBudget(avgFrameMs: number): EffectBudget {
  if (avgFrameMs > 22) return { dof: false, mb: false };
  if (avgFrameMs > 18) return { dof: true, mb: false };
  return { dof: true, mb: true };
}
