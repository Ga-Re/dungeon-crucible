/**
 * The pictures the rules scatter (E-94): generated with Higgsfield, shipped with the app
 * (`render/build/textures/scatter-<id>.webp`), picked by tags (E-69). `cells`: an object's width
 * on the map at scale 1. Pure.
 */
import type { ScatterAsset } from './scatter';

export const SCATTER_ASSETS: readonly ScatterAsset[] = [
  { id: 'tree-a', tags: ['tree', 'leafy'], cells: 3.2, canopy: true },
  { id: 'tree-b', tags: ['tree', 'leafy'], cells: 3, canopy: true },
  { id: 'tree-c', tags: ['tree', 'leafy'], cells: 2.4, canopy: true },
  { id: 'dead-a', tags: ['tree', 'dead'], cells: 2.6, canopy: true },
  { id: 'dead-b', tags: ['tree', 'dead'], cells: 2.4, canopy: true },
  { id: 'bush-green', tags: ['bush', 'green'], cells: 1.2 },
  { id: 'bush-berry', tags: ['bush', 'green'], cells: 1.1 },
  { id: 'bush-blossom', tags: ['bush', 'green'], cells: 1 },
  { id: 'bush-yellow', tags: ['bush', 'yellow'], cells: 1.2 },
  { id: 'boulder-a', tags: ['boulder'], cells: 1.1 },
  { id: 'boulder-b', tags: ['boulder'], cells: 1 },
  { id: 'rock-moss', tags: ['boulder'], cells: 0.8 },
  { id: 'log', tags: ['log'], cells: 2 },
  { id: 'stump', tags: ['stump'], cells: 0.7 },
  { id: 'fern', tags: ['fern'], cells: 0.8 },
  { id: 'grass-a', tags: ['grass'], cells: 0.45 },
  { id: 'grass-b', tags: ['grass'], cells: 0.4 },
  { id: 'pebbles', tags: ['pebbles'], cells: 0.35 },
  { id: 'flowers-red', tags: ['flowers'], cells: 0.45 },
  { id: 'flowers-yellow', tags: ['flowers'], cells: 0.45 },
  { id: 'mushrooms', tags: ['mushrooms'], cells: 0.35 },
  { id: 'twigs', tags: ['twigs'], cells: 0.6 },
];
