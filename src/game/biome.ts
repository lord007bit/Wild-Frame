/**
 * Biome visual identity — a per-biome palette that gives each region of the
 * reserve a distinct atmospheric character rather than the single flat grey
 * fog used before Stage 5. The values here are tuned RGB triplets (0..1) for:
 *
 *  - `fog`    — the FogExp2 colour, so distant terrain fades into a biome-tinted
 *               haze instead of generic grey.
 *  - `sky`    — the hemisphere light's sky colour (ambient fill from above).
 *  - `ground` — the hemisphere light's ground colour (bounce fill from below).
 *  - `ambient`— an extra ambient tint added to non-sun-lit surfaces, biasing
 *               the overall mood (warm savanna, cool alpine, murky wetland).
 *
 * The engine lerps these toward the active biome each frame so transitions
 * between biomes are smooth rather than abrupt.
 */
import { Biome } from './terrain';

export interface BiomePalette {
  fog: [number, number, number];
  sky: [number, number, number];
  ground: [number, number, number];
  ambient: [number, number, number];
}

export const BIOME_PALETTES: Record<Biome, BiomePalette> = {
  [Biome.Grass]: {
    // Warm golden savanna haze.
    fog: [0.86, 0.80, 0.66],
    sky: [0.62, 0.74, 0.95],
    ground: [0.34, 0.30, 0.20],
    ambient: [0.92, 0.88, 0.74],
  },
  [Biome.Forest]: {
    // Cool, green-tinted canopy light.
    fog: [0.55, 0.62, 0.52],
    sky: [0.52, 0.66, 0.82],
    ground: [0.22, 0.28, 0.18],
    ambient: [0.70, 0.78, 0.62],
  },
  [Biome.Wetland]: {
    // Murky, blue-grey marsh mist.
    fog: [0.66, 0.68, 0.64],
    sky: [0.58, 0.64, 0.72],
    ground: [0.26, 0.28, 0.26],
    ambient: [0.74, 0.76, 0.72],
  },
  [Biome.Rock]: {
    // Bright, desaturated badlands dust.
    fog: [0.80, 0.74, 0.66],
    sky: [0.70, 0.76, 0.88],
    ground: [0.42, 0.36, 0.30],
    ambient: [0.88, 0.84, 0.76],
  },
  [Biome.Alpine]: {
    // Crisp, cold high-altitude air.
    fog: [0.84, 0.88, 0.94],
    sky: [0.60, 0.74, 0.94],
    ground: [0.50, 0.54, 0.58],
    ambient: [0.86, 0.90, 0.96],
  },
  [Biome.Water]: {
    // Azure, reflective open water haze.
    fog: [0.70, 0.80, 0.88],
    sky: [0.56, 0.72, 0.92],
    ground: [0.20, 0.30, 0.42],
    ambient: [0.80, 0.86, 0.92],
  },
};

/** Resolve the palette for a biome, falling back to Grass for safety. */
export function biomePalette(b: Biome): BiomePalette {
  return BIOME_PALETTES[b] ?? BIOME_PALETTES[Biome.Grass];
}

/** A lerped palette between two biomes — used for smooth biome transitions. */
export function mixPalette(a: BiomePalette, b: BiomePalette, t: number): BiomePalette {
  const k = (x: number, y: number) => x + (y - x) * t;
  const mix = (p: [number, number, number], q: [number, number, number]): [number, number, number] => [
    k(p[0], q[0]),
    k(p[1], q[1]),
    k(p[2], q[2]),
  ];
  return {
    fog: mix(a.fog, b.fog),
    sky: mix(a.sky, b.sky),
    ground: mix(a.ground, b.ground),
    ambient: mix(a.ambient, b.ambient),
  };
}
