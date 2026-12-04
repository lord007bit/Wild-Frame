# WILD FRAME

A first-person, open-world **wildlife photography adventure** built entirely with
procedural geometry — no downloaded 3D assets. Walk a 2 km × 2 km reserve across
several ecosystems, master a realistic camera, read the wind, and capture the
moments that matter.

> **About the "AAA" framing.** Wild Frame aims for a polished, immersive
> experience, but it is an independent, asset-free project: every terrain,
> animal, plant and texture is generated procedurally with Three.js. Treat it as
> a high-quality procedural prototype rather than a commercial AAA title.

## Features

- **Vast procedural world** — 2 km × 2 km reserve with FBM terrain, six
  biomes (grassland, dense forest, wetlands, rocky badlands, alpine, water),
  winding rivers and a lake, hidden locations, camps, lookouts and water
  sources.
- **Atmosphere & simulation** — full day/night cycle, sunrise/sunset, dynamic
  lighting, fog, wind, changing weather (clear, rain, thunderstorm), and a
  time-of-day system that drives animal activity.
- **Visual fidelity & identity** — each biome carries its own atmospheric
  palette (tinted fog, hemisphere sky/ground fill and ambient mood) so the
  savanna, forest, wetlands, badlands, alpine and waters each read distinctly;
  the sky renders a layered sun aureole with a golden-hour horizon bloom; and
  the camera applies per-lens optical identity — radial chromatic aberration
  and barrel distortion that fall off with focal length and lens sharpness.
- **Adaptive performance** — a resolution governor dynamically scales the
  render resolution up or down from measured frame times to hold the 60 fps
  target; distant animals update on a coarser AI cadence; and the heavy
  depth-of-field / motion-blur passes yield under frame-budget pressure. A
  live HUD indicator reports the current frame rate and render scale.
- **Long-term engagement** — a career **achievements** system (bronze →
  legendary milestones over photography, exploration, collection and
  progression) rewards sustained play across sessions; a **collection
  completion** board tracks progress across species, rare morphs, biomes,
  behaviours and locations; and a **save-health** check validates structural
  integrity on load so corruption is detected rather than crashing mid-game.
- **First-person movement** — sprint, crouch, slow quiet walking, terrain-aware
  locomotion, jumping, head bob, footsteps and environmental interaction.
- **Wildlife & AI** — a diverse fauna (mammals, birds, predators, herbivores)
  with real behaviours: roaming, grazing, drinking, resting, hunting, fleeing,
  investigating sounds, group movement and territoriality. Behaviour responds to
  player distance, noise, wind direction, time of day and weather. Rare colour
  morphs occur naturally.
- **Real photography system** — optical zoom, autofocus / manual focus, depth of
  field, aperture, shutter speed (motion blur), ISO (noise), exposure
  compensation, white balance, image stabilisation and burst shooting. Every
  setting genuinely affects the captured frame and its score.
- **Authentic photo metadata** — captured JPEGs carry real **EXIF** data written
  by a dependency-free APP1 writer: camera body, lens, focal length, aperture,
  shutter, ISO, exposure bias, white balance, focus distance and a GPS position
  mapped from the in-game world coordinates, so downloaded photos are
  self-documenting.
- **Photography evaluation** — each shot is scored on focus, sharpness,
  composition, lighting, exposure, noise, distance, subject visibility,
  behaviour and rarity, then graded S → F and valued for selling.
- **Gallery, auto-curation & slideshow** — a photo gallery with filters and
  sorting, **auto-curated highlight sets** (best shots, best per species, rare
  finds, favourites), and a full-screen auto-advancing **slideshow** over any
  curated or filtered set.
- **Career & progression** — assignments, contracts, challenges, exploration
  goals, species discoveries, behaviour documentation, credits, XP, levels and
  an equipment shop (camera bodies, lenses, field upgrades).
- **Field guide, journal & gallery** — a wildlife field guide recording
  sightings and best photos, a mission board, a photo gallery with filters and
  sorting, and detailed career statistics.
- **Stealth feedback** — a live stealth meter with a qualitative label
  (Hidden / Low / Exposed) and a live count of animals currently aware of you
  (Spotted / Alert), so you can tell exactly how the wildlife is reacting to
  your approach.
- **Map & GPS** — a live map with discovered locations, last sightings, animal
  tracking (with the right upgrade), a compass with bearings to nearby POIs,
  and a complete on-screen **map legend** documenting every symbol.
- **Persistent saves** — progress is saved to `localStorage` (with a versioned,
  migratable schema); photographs are stored as images in IndexedDB. Export and
  import a backup at any time from the pause menu. Progress is flushed on
  hide/unload.
- **Synthesised audio** — wind, rain, water, footsteps, animal calls, birdsong
  and camera shutters, all generated with the Web Audio API (no audio assets).

## Tech stack

- **Three.js** — WebGL rendering, procedural terrain, vegetation, animals,
  post-processing and lighting.
- **React 19 + TypeScript** — UI (HUD, journal, menus, gallery).
- **Vite** — dev server and bundler; **`vite-plugin-singlefile`** emits a single
  self-contained `index.html`.
- **Tailwind CSS v4** — styling.
- **Vitest** — unit tests for the pure game-logic modules.
- **Web Audio API** — procedural sound synthesis.

## Getting started

Requires Node.js 20.19+ or 22.12+ (Vite 7 requirement).

```bash
npm install      # install dependencies
npm run dev      # start the dev server (http://localhost:5173)
```

### Other scripts

```bash
npm run typecheck   # TypeScript type-check (no emit)
npm run lint        # ESLint
npm run build       # type-check, then produce a single-file build in dist/
npm run preview     # serve the production build locally
npm test            # type-check, then run the unit test suite
npm run test:watch  # run tests in watch mode
npm run check:budget # verify the production bundle stays within the size budget
```

Open the dev/preview URL in a browser, click to capture the pointer, and press
**Tab** to open the journal. Best experienced in fullscreen with a GPU and
headphones.

## Controls

| Exploration | | Photography | |
|---|---|---|---|
| `W A S D` | Move | Right Mouse / `F` | Raise camera |
| `Shift` | Sprint (hold) | Left Mouse | Take photo (hold for burst) |
| `C` | Crouch (quiet, steady) | Mouse Wheel | Zoom (focal length) |
| `Z` | Toggle slow walk | `Q` / `E` | Shutter slower / faster |
| `Space` | Jump | `R` / `T` | Aperture wider / narrower |
| `Mouse` | Look | `1` / `2` | ISO lower / higher |
| `E` | Use camp / interact | `3` / `4` | Exposure comp − / + |
| `M` / `J` | Map / Field guide | `5` | Cycle white balance |
| `Tab` | Journal | `G` | Autofocus / manual focus |
| `Esc` | Close menu / resume | `[` / `]` | Manual focus nearer / farther |
| | | `B` | Drive: single / burst |
| | | `N` | Image stabilisation on / off |
| | | `V` | Swap lens |
| | | `Shift` (raised) | Hold breath — steadier shots |

## Architecture

```
src/
  game/
    engine.ts       Three.js render loop, player, input, HUD state, lifecycle
    terrain.ts      FBM terrain, biomes, water, map canvas
    vegetation.ts   Instanced trees, grass and rock scatter
    animals.ts      Animal AI, spawning, herd and predator behaviour
    models.ts       Procedural animal body geometry, coat material, caching/disposal
    atmosphere.ts   Sky, sun, clouds, fog, weather, lighting
    post.ts         Post-processing (tone mapping, colour, lens optics, effects)
    optics.ts       Lens optical identity (chromatic aberration + distortion)
    biome.ts        Biome visual-identity palettes (fog, lighting, ambient)
    perf.ts         Adaptive performance (resolution governor, AI cadence, effect budget)
    achievements.ts Long-term achievements catalog + evaluation
    collection.ts   Collection completion across categories
    savehealth.ts   Save structural-integrity validation
    audio.ts        Web Audio synthesis and spatialisation
    photo.ts        Gear catalog, exposure/DOF/CoC math, evaluation
    species.ts      Species definitions and behaviours
    pois.ts         Points of interest (camps, lookouts, hidden spots)
    save.ts         Save schema, versioning, migration, export/import
    state.ts        Store, persistence, missions, HUD state, IndexedDB
    util.ts         Shared math helpers
  ui/
    Hud.tsx         Compass, minimap, toasts, photo card
    Viewfinder.tsx  Camera HUD (exposure, AF, DOF, histogram)
    Journal.tsx     Missions, field guide, gallery, gear, map, stats
    Menus.tsx       Pause, camp and death overlays
    Title.tsx       Title and loading screens
    Controls.tsx    Control reference
    common.tsx      Shared UI primitives
  App.tsx           Root: phases, engine lifecycle, global save flush
```

The game logic (exposure math, species data, mission matching, save migration)
is deliberately separated from rendering and the DOM so it can be unit-tested.

## Save data & backups

Progress lives in `localStorage` under `wildframe-save-v2` and is versioned
(`save.ts`). The schema supports migrations: when the shape changes, bump
`CURRENT_VERSION` and add a `MIGRATIONS` entry — older saves are migrated
automatically on load. Photographs are stored separately in IndexedDB. Use
**Backup** in the pause menu to export a JSON file and **Restore** to load one
back.

## Testing

`npm test` runs the Vitest suite, which covers the pure logic: exposure and
depth-of-field math, photo evaluation, species/mission matching, save
migration, EXIF, photo curation, lens optical identity, biome palettes,
adaptive-performance governors, achievements, collection progress and
save-health validation. Run `npm run typecheck` for a standalone type check.

Browser smoke and visual-regression tests live under `tests/e2e/` and run
against the production build in headless Chromium (SwiftShader software
WebGL, no GPU required) via Playwright. Run them with
`npx playwright test`; they are also executed in CI. Generate screenshot
baselines with `npx playwright test --update-snapshots` after an intentional
visual change.

## License & credits

See [LICENSE](LICENSE) and [CREDITS](CREDITS). All art, geometry and audio are
generated procedurally at runtime; the only third-party code is the JavaScript
libraries listed under Tech stack, each under its own license.
