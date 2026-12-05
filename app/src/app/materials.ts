/**
 * The material tool (DC-161, E-111), as Dungeondraft's: a brush, a rectangle, a circle or a freeform
 * shape paints a material – a fill texture with an edge strip – over the ground, under the patterns;
 * the edge frayed so it is organic. A shape melts into a material of the same look it meets; Alt
 * cuts out of every one it touches. Every shape is one undo step.
 */
import type { Point } from '../core/geometry';
import { addMaterial, cutMaterials, edgeStripWidth, materialEdgeRings, materialFill, MAX_SOFT_EDGE, type DrawnMaterial, type MaterialLook } from '../core/materials';
import { caveEntry } from './caveState';
import { pathStrip } from '../core/pathLines';
import { strokeArea } from '../core/poly/shapes';
import type { Polygon } from '../core/poly/types';
import { landSurfaces, riseEdges } from '../core/land';
import type { Land, Material, Pattern } from '../core/sidecar';
import { drawnLand } from '../core/roughLand';
import { isPit, landOf, materialsOf, risesOf, withMaterials } from '../core/storeys';
import { shownInEditor } from './editorFlags';
import { frayed } from '../core/waters';
import type { PathShape } from '../render/pixi/path-layer';
import type { PatternShape } from '../render/pixi/pattern-layer';
import { shapesOfPatterns } from './patterns';
import { textureImage } from './textureImages';
import { checkpoint, emit, freshId, log, setTool, shownTerrainKey, sightWalls, state } from './store';
import { roomArea } from '../core/roomFill';

export type MaterialOptions = typeof state.materialOptions;

export function shownMaterials(): readonly Material[] {
  return materialsOf(state.scene.mapAside);
}

type Drawn = { land: readonly Land[]; rises: readonly Land[]; materials: readonly Material[]; cell: number; size: string; all: readonly DrawnMaterial[] };
const drawn: { editor: Drawn | null; picture: Drawn | null } = { editor: null, picture: null };

/**
 * The materials as they are drawn: the surfaces of the storey's ground (E-113) and the edge strips of
 * the rises standing on it (DM 2026-12-04: a rise shows its edge where it stands too, on its rock) under
 * those of the material tool – for the map view (`editor`: without what is hidden in the editor) or for
 * the storey picture (all of them). Along the outlines as they are drawn: rough. The same list while
 * nothing of it changed.
 */
export function drawnMaterials(editor: boolean): readonly DrawnMaterial[] {
  const aside = state.scene.mapAside;
  const map = state.scene.map;
  const land = editor ? shownInEditor(landOf(aside)) : landOf(aside);
  const rises = editor ? shownInEditor(risesOf(aside, map)) : risesOf(aside, map);
  const materials = editor ? shownInEditor(shownMaterials()) : shownMaterials();
  const slot = editor ? 'editor' : 'picture';
  const had = drawn[slot];
  const cell = map.grid.cellWidth;
  const size = `${String(map.widthPx)}x${String(map.heightPx)}`;
  if (had && had.land === land && had.rises === rises && had.materials === materials && had.cell === cell && had.size === size) return had.all;
  const rough = (l: Land) => drawnLand(l, map, cell);
  const under = [...landSurfaces(land.map(rough), cell), ...riseEdges(rises.filter((l) => !isPit(l.id)).map(rough), cell)];
  const all = under.length ? [...under, ...materials] : materials;
  drawn[slot] = { land, rises, materials, cell, size, all };
  return all;
}

/** The materials of the storey shown replaced (only a look: sight stays as it is). */
export function setMaterials(materials: readonly Material[]): void {
  state.scene = { ...state.scene, mapAside: withMaterials(state.scene.mapAside, materials) };
}

/** Changes an option; any change makes the material tool the one in use. */
export function setMaterialOption(patch: Partial<MaterialOptions>): void {
  if (state.tool !== 'materials') setTool('materials');
  const o = { ...state.materialOptions, ...patch };
  o.brushSize = Math.max(0.5, Math.min(12, o.brushSize));
  o.opacity = Math.max(0.05, Math.min(1, o.opacity));
  o.edgeWidth = Math.max(0, Math.min(4, o.edgeWidth));
  o.softEdge = Math.max(0, Math.min(MAX_SOFT_EDGE, o.softEdge));
  o.rotation = ((o.rotation % 360) + 360) % 360;
  state.materialOptions = o;
  emit();
}

/** The fill texture now: the one chosen, else the library's first pattern. */
export function materialFillNow(): string | null {
  return state.materialOptions.fill ?? state.textures.entries.find((e) => e.art === 'patterns')?.ref ?? null;
}

/** The edge texture now: the one chosen, none, else the library's first material texture. */
export function materialEdgeNow(): string | null {
  const e = state.materialOptions.edge;
  return e === 'none' ? null : (e ?? state.textures.entries.find((x) => x.art === 'materials')?.ref ?? null);
}

/** How the next material looks, in map px; null while the library has no fill texture. */
export function materialLookNow(): MaterialLook | null {
  const o = state.materialOptions;
  const fill = materialFillNow();
  if (!fill) return null;
  const cell = state.scene.map.grid.cellWidth;
  const edge = materialEdgeNow();
  return {
    fill, rotation: o.rotation, ...(o.color ? { color: o.color } : {}), opacity: o.opacity, softEdge: o.softEdge * cell,
    edge, edgeWidth: edge ? o.edgeWidth * cell : 0, edgeSide: o.edgeSide,
  };
}

/** The materials after `change` as one undo step; geometry that cannot be computed is said, not half done. */
function changeMaterials(change: (before: readonly Material[]) => readonly Material[]): void {
  const before = shownMaterials();
  let after: readonly Material[];
  try {
    after = change(before);
  } catch (e) {
    log('log.materialFailed', { error: String(e) });
    emit();
    return;
  }
  if (after === before) return;
  checkpoint('tool.material');
  setMaterials(after);
  emit();
}

/** A drawn shape's edge frayed as a brush stroke's: organic, as the mask showed it. */
export function frayMaterialPart(part: Polygon): Polygon {
  const cell = state.scene.map.grid.cellWidth;
  try {
    return frayed(part, cell * 0.2, Math.max(3, cell / 10));
  } catch {
    return part;
  }
}

/** A shape drawn (rectangle, circle, freeform), its edge frayed: a material – or, with `cut` (Alt), cut out of all it touches. */
export function drawMaterialPart(drawnPart: Polygon, cut: boolean): void {
  const part = frayMaterialPart(drawnPart);
  if (cut) {
    changeMaterials((before) => cutMaterials(before, part));
    return;
  }
  const look = materialLookNow();
  if (!look) {
    log('log.materialNoFill');
    emit();
    return;
  }
  const id = freshId('material');
  changeMaterials((before) => addMaterial(before, part, look, id));
}

/**
 * "Füllen" (E-111): the room closed by walls around `p` gets the material – or, with `cut` (Alt), is
 * cut out of the materials in it. Doors, windows and secret doors count as wall, open or not. Not
 * closed (the flood runs out of the map): said, nothing changed.
 */
export function fillMaterialRoom(p: Point, cut = false): void {
  const sc = state.scene;
  const cell = sc.map.grid.cellWidth;
  // Sight's walls: doors are in them open or shut (marked open), and the room takes each as wall.
  const area = roomArea(sightWalls(sc), sc.map.widthPx, sc.map.heightPx, p, Math.max(4, cell / 4));
  if (!area) {
    log('log.materialNotClosed');
    emit();
    return;
  }
  if (cut) {
    changeMaterials((before) => area.reduce<readonly Material[]>((list, part) => cutMaterials(list, part), before));
    return;
  }
  const look = materialLookNow();
  if (!look) {
    log('log.materialNoFill');
    emit();
    return;
  }
  // Parts apart from each other are materials of their own (melted where they meet).
  const ids = area.map(() => freshId('material'));
  changeMaterials((before) => area.reduce<readonly Material[]>((list, part, i) => addMaterial(list, part, look, ids[i]!), before));
}

/** A brush stroke's area, its edge frayed. */
function strokePart(path: readonly Point[]): Polygon | null {
  const cell = state.scene.map.grid.cellWidth;
  const r = (state.materialOptions.brushSize * cell) / 2;
  const part = strokeArea(path.map((p) => [p.x, p.y] as [number, number]), r);
  return part ? frayed(part, Math.min(r * 0.3, cell * 0.3), Math.max(3, r / 10)) : null;
}

/** A brush stroke along `path` (map px): a material – or, with `cut`, erased. */
export function paintMaterialStroke(path: readonly Point[], cut: boolean): void {
  let part: Polygon | null;
  try {
    part = strokePart(path);
  } catch (e) {
    log('log.materialFailed', { error: String(e) });
    emit();
    return;
  }
  if (!part) return;
  if (cut) {
    changeMaterials((before) => cutMaterials(before, part));
    return;
  }
  const look = materialLookNow();
  if (!look) return;
  const id = freshId('material');
  changeMaterials((before) => addMaterial(before, part, look, id));
}

/** The area a brush stroke covers, shown as a mask while it is painted; null: nothing yet. */
export function materialBrushMask(path: readonly Point[]): Polygon | null {
  try {
    return strokePart(path);
  } catch {
    return null;
  }
}

const edgeCache = new WeakMap<Material, { cell: number; image: unknown; dug: unknown; shapes: PathShape[] }>();
/** Each material's fill, the same object while the material is: the layer rebuilds a fill (and its soft mask) only when it changed. */
const fillCache = new WeakMap<Material, Pattern>();

function fillOf(m: Material): Pattern {
  let fill = fillCache.get(m);
  if (!fill) fillCache.set(m, (fill = materialFill(m)));
  return fill;
}

/** Where the cave of a storey is dug (map px), and the revision of its mask. */
export interface DugSpots {
  readonly revision: number;
  readonly at: (p: Point) => boolean;
}

/** Where the cave of the storey shown is dug; null: no cave read there. */
export function shownDug(): DugSpots | null {
  const e = caveEntry(shownTerrainKey());
  if (!e) return null;
  const { mask } = e;
  const kx = mask.width / state.scene.map.widthPx;
  const ky = mask.height / state.scene.map.heightPx;
  return { revision: e.revision, at: (p) => mask.data[(Math.min(mask.height - 1, Math.max(0, Math.floor(p.y * ky))) * mask.width + Math.min(mask.width - 1, Math.max(0, Math.floor(p.x * kx)))) * 4]! > 127 };
}

/**
 * `ring` (closed, the material on its left) as the runs of it under which nothing is dug: tested every
 * `step` px, `inset` px into the material. The whole ring when nothing is dug along it.
 */
function undugRuns(ring: readonly Point[], dug: DugSpots, step: number, inset: number): { points: Point[]; closed: boolean }[] {
  const pts: Point[] = [];
  const open: boolean[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (!len) continue;
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
      pts.push(p);
      // Left of the way the ring runs: into the material (y points down).
      open.push(dug.at({ x: p.x + ((b.y - a.y) / len) * inset, y: p.y - ((b.x - a.x) / len) * inset }));
    }
  }
  const first = open.indexOf(true);
  if (first < 0) return [{ points: [...ring, ring[0]!], closed: true }];
  // From the first dug spot round once: every stretch between two dug ones is a run.
  const runs: { points: Point[]; closed: boolean }[] = [];
  let run: Point[] = [];
  for (let j = 1; j <= pts.length; j++) {
    const i = (first + j) % pts.length;
    if (!open[i]) run.push(pts[i]!);
    else {
      if (run.length >= 2) runs.push({ points: run, closed: false });
      run = [];
    }
  }
  return runs;
}

/**
 * How materials are drawn (the map view, the storey picture): their fills as patterns, their edges as
 * strips. `dug`: where the storey's cave is dug – a rise's strip leaves that out (`edgeSkipsDug`).
 */
export function materialShapes(materials: readonly DrawnMaterial[], cell = state.scene.map.grid.cellWidth, dug: DugSpots | null = shownDug()): { fills: PatternShape[]; edges: PathShape[] } {
  // A rise with an edge strip only has no fill (`landSurfaces`).
  const fills = shapesOfPatterns(materials.filter((m) => m.fill).map(fillOf), cell);
  const edges = materials.flatMap((m) => {
    if (!m.edge) return [];
    const image = textureImage(m.edge);
    const skips = m.edgeSkipsDug && dug ? dug : null;
    const hit = edgeCache.get(m);
    if (hit && hit.cell === cell && hit.image === image && hit.dug === (skips?.revision ?? null)) return hit.shapes;
    const width = edgeStripWidth(m);
    // A tile as long as the strip is wide (scaled from the texture's shape).
    const tile = image ? width * (image.width / Math.max(1, image.height)) : width;
    const shapes = materialEdgeRings(m).flatMap((ring, i) => {
      const points = ring.map(([x, y]) => ({ x, y }));
      const runs = skips ? undugRuns(points, skips, cell / 4, width / 2 + cell / 4) : [{ points: [...points, points[0]!], closed: true }];
      return runs.map((run, j) => ({ key: `${m.id}~edge~${String(i)}~${String(j)}|${cell}|${tile}|${m.edge}|${width}|${m.edgeSide}|${JSON.stringify(run.points)}`, strip: pathStrip(run.points, width, tile, 'hard', 'hard', run.closed), image }));
    });
    edgeCache.set(m, { cell, image, dug: skips?.revision ?? null, shapes });
    return shapes;
  });
  return { fills, edges };
}
