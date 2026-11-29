// Draws one scene of the image comparisons (`?scene=<name>`, see `scenes.ts`) and says so in the
// title; `scripts/visual.mjs` takes the picture. Developer tool: its text is English on purpose.
import { moodLook, moodTerrain } from '../core/mood';
import { createRenderer } from '../render/pixi/renderer';
import { shownStack } from '../core/build/terrain/state';
import { BAND_PER_10_FT } from '../core/build/geom/band';
import { VISUAL_SCENES, VISUAL_VIEW } from './scenes';
import { shownWallLines } from '../core/build/wallLines';
import { cutWallLines, placeOpenings } from '../core/build/openings';
import type { VisualScene } from './scenes';

/** The scene's wall lines cut at its openings, and the openings, as the DM's view draws them. */
function structures(scene: VisualScene) {
  if (!scene.wallLines && !scene.openings) return {};
  const lines = scene.wallLines ?? [];
  const placed = placeOpenings(scene.openings ?? [], lines, { source: { blocks: shownStack(scene.terrain, 'map', []), missingIsUnknown: false }, rockGround: !!scene.rock }, scene.grid, undefined, scene.openingState ?? {});
  return {
    walls: { lines: cutWallLines(lines, placed), towers: shownWallLines(lines, undefined, scene.grid).towers },
    openings: placed.filter((o) => !(o.secret && !o.found)).map((o) => ({ kind: o.kind, a: o.a, b: o.b, open: o.open, hinge: o.hinge, opensTo: o.opensTo, material: o.material })),
  };
}

async function main() {
  const name = new URLSearchParams(location.search).get('scene') ?? '';
  const make = VISUAL_SCENES[name];
  if (!make) throw new Error(`Unknown scene "${name}"`);
  const scene = make();
  const canvas = document.createElement('canvas');
  canvas.style.width = `${VISUAL_VIEW.width}px`;
  canvas.style.height = `${VISUAL_VIEW.height}px`;
  document.body.appendChild(canvas);
  // A fixed moment: water's waves the same in every picture.
  const r = await createRenderer({ canvas, size: VISUAL_VIEW, resolution: 1, now: () => 12_000 });
  r.setMap({ blank: true, ...scene.map });
  r.setTerrain({
    source: { blocks: shownStack(scene.terrain, 'map', []), missingIsUnknown: false },
    grid: scene.grid,
    palette: scene.terrain.biomePalette,
    stepFt: scene.terrain.stepFt,
    perspective: BAND_PER_10_FT,
    erosion: true,
    rockGround: !!scene.rock,
    rockVoid: !!scene.rock?.void,
    rockLook: scene.rock?.look ?? 'rock',
    ...(scene.floors ? { floors: scene.floors } : {}),
    ...(scene.flowHints ? { flowHints: scene.flowHints } : {}),
    ...(scene.waterSettings ? { waterSettings: scene.waterSettings } : {}),
    ...(scene.caveMouths ? { caveMouths: scene.caveMouths } : {}),
    ...(scene.scatterAreas ? { scatterAreas: scene.scatterAreas } : {}),
    ...(scene.paths ? { paths: scene.paths, plazas: scene.plazas ?? [] } : {}),
    ...(scene.crossings ? { crossings: scene.crossings } : {}),
    ...structures(scene),
    lightAngle: 45,
    ...(scene.mood ? moodTerrain(moodLook(scene.mood)) : {}),
    area: { x: 0, y: 0, ...scene.map },
    overPicture: false,
  });
  // The mood still: clouds, haze and drops at one moment, the same in every picture.
  if (scene.mood) r.setMood(moodLook(scene.mood), { cell: scene.grid.cellWidth, animated: false });
  r.setCamera(scene.camera);
  await r.drawn();
  // Baking far out takes a few frames.
  for (let i = 0; i < 30; i++) await new Promise((ok) => requestAnimationFrame(ok));
  await r.drawn();
  document.title = `Visual check ${name} – ready`;
}

main().catch((error: unknown) => {
  document.title = `Visual check – failed: ${String(error)}`;
});
