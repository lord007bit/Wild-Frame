# Performance budget

Wild Frame targets a smooth, immersive experience on a mid-range desktop GPU.
This document defines the measurable budgets the project holds itself to, and
how they are enforced.

## Runtime targets

| Metric | Target | Notes |
| --- | --- | --- |
| Frame time | ≤ 16.6 ms (60 fps) | Primary gameplay target. |
| Frame time (quality tier) | ≤ 33 ms (30 fps floor) | Acceptable under the heaviest settings on weaker hardware. |
| Initial parse/paint | ≤ 3 s on a cold load | Single-file build; no network asset requests. |

These are manual/profiler targets rather than automated CI checks: the render
loop depends on GPU capabilities that cannot be measured headlessly. They are
reviewed by hand when visual/system changes are made.

## Bundle budget (enforced in CI)

The production build is a single self-contained `dist/index.html` (JS + CSS
inlined, no external requests). Its size is checked automatically:

| Metric | Budget | Enforced by |
| --- | --- | --- |
| Raw size | ≤ 1.3 MB | `npm run check:budget` |
| Gzipped size | ≤ 350 kB | `npm run check:budget` |

Run it locally after a build:

```bash
npm run build
npm run check:budget
```

The check reads `dist/index.html`, gzips it, and fails the build if either
budget is exceeded. The current measured size is printed by the script.

## How to respect the budget

- The bundle is dominated by Three.js and the procedural world code. Adding
  heavy new dependencies or large static assets will likely breach the budget —
  prefer procedural generation and small, focused modules.
- If a legitimate change pushes the bundle over, raise the budget in
  `scripts/check-budget.mjs` **and** update the table above in the same commit,
  with a one-line justification. Don't silently let the budget drift.

## Quality tiers

Graphics quality is selectable on the title screen (Performance / Balanced /
High Quality) and scales post-processing, shadow and vegetation density. This
is the primary lever for keeping lower-end hardware within the frame-time target.

## Adaptive scaling (Stage 6)

Beyond the fixed quality tiers, the engine adapts to measured frame times at
runtime via `src/game/perf.ts`:

| Mechanism | What it does |
| --- | --- |
| **Resolution governor** | Scales the render resolution (a multiplier on the pixel ratio, 0.5–1.0) up or down from recent frame-time windows. Scaling down is decisive (one slow window); scaling back up is conservative (two fast windows) to avoid oscillation. Keeps the renderer near the 60 fps target on weaker hardware. |
| **Animal AI cadence** | Distant animals (beyond 180 m) skip full per-frame AI updates — mid-distance herds update every 2 frames, far herds every 4. Near wildlife keeps per-frame fidelity. |
| **Effect budget** | The heaviest post-processing passes — depth of field (30 taps) and motion blur (10 taps) — are gated against the frame budget. Under moderate load motion blur yields first; under heavy load both yield. |

The live HUD reports the current frame rate and the active render scale, so the
adaptation is visible rather than silent. All three mechanisms are pure,
unit-tested logic in `perf.ts`; the engine wires them into the render loop and
the AI update step.
