/**
 * Paths (E-102, DC-156) of the storey shown and how the map view draws them: each path's strip
 * worked out once while the path, the cell size and its picture stay the same.
 */
import type { Point } from '../core/geometry';
import { shownInEditor } from './editorFlags';
import { pathMiddle, pathStrip, pathWidth, type PathStrip } from '../core/pathLines';
import type { Wall } from '../core/scene';
import type { PathLine } from '../core/sidecar';
import type { PathShape } from '../render/pixi/path-layer';
import { reversedLine, state } from './store';
import { textureImage } from './textureImages';

const NO_PATHS: readonly PathLine[] = Object.freeze([]);

export function shownPathLines(): readonly PathLine[] {
  return state.scene.mapAside?.paths ?? NO_PATHS;
}

/** A number per path object: a changed path is a new object, so a new number. */
const serial = new WeakMap<PathLine, number>();
let next = 0;
const serialOf = (p: PathLine) => {
  let n = serial.get(p);
  if (n === undefined) {
    n = ++next;
    serial.set(p, n);
  }
  return n;
};

const strips = new WeakMap<PathLine, { key: string; strip: PathStrip }>();

/** The paths as drawn, "under" ones first; a path's picture tells how long one tile of it is. */
export function shapesOfPaths(lines: readonly PathLine[], cell = state.scene.map.grid.cellWidth): PathShape[] {
  const ordered = [...lines.filter((l) => l.order === 'under'), ...lines.filter((l) => l.order !== 'under')];
  return ordered.flatMap((line) => {
    if (!line.texture) return [];
    const image = textureImage(line.texture);
    const width = pathWidth(line, cell);
    // The picture's own proportion: as wide as the path, as long as that makes it.
    const tile = image ? width * (image.width / Math.max(1, image.height)) : width;
    const key = `${serialOf(line)}|${cell}|${tile}`;
    let hit = strips.get(line);
    if (hit?.key !== key) {
      hit = { key, strip: pathStrip(pathMiddle(line, cell), width, tile, line.start ?? 'hard', line.end ?? 'hard', !!line.closed) };
      strips.set(line, hit);
    }
    return [{ key: `${key}|${image ? 1 : 0}`, strip: hit.strip, image }];
  });
}

/** The drawn lines of the paths shown, as segments between their points: their ends to snap onto. */
export function pathPointSegments(): Wall[] {
  return shownPathLines().flatMap((l) => l.points.slice(1).map((b, i) => ({ id: `${l.id}~${String(i)}`, kind: 'wall' as const, x1: l.points[i]!.x, y1: l.points[i]!.y, x2: b.x, y2: b.y })));
}

/**
 * The paths as they look while one is drawn (DC-156: seen as it will be, as in Dungeondraft): the draft
 * with its look up to `to` (the pointer, snapped) – closed when `to` is on its first point (within
 * `closeTol`) – and the path it continues left out. Null: no path is being drawn, or it has no texture.
 */
export function draftPathShapes(to: Point | null, closeTol: number): PathShape[] | null {
  const c = state.wallCommand;
  if (!c || c.target !== 'path' || c.points.length === 0 || state.layer !== 'map') return null;
  const lines = shownPathLines();
  const before = c.continues ? lines.find((l) => l.id === c.continues) : undefined;
  const others = lines.filter((l) => l !== before);
  const points = [...c.points];
  const first = points[0]!;
  const last = points.at(-1)!;
  let closed = false;
  if (to && points.length >= 3 && Math.hypot(first.x - to.x, first.y - to.y) <= closeTol) closed = true;
  else if (to && Math.hypot(last.x - to.x, last.y - to.y) >= 2) points.push({ x: to.x, y: to.y });
  if (points.length < 2) return shapesOfPaths(others);
  const o = state.pathOptions;
  const cell = state.scene.map.grid.cellWidth;
  const texture = before?.texture ?? o.texture ?? state.textures.entries.find((e) => e.art === 'paths')?.ref ?? null;
  if (!texture) return null;
  // A path continued from its start is drawn backwards: turned round, it keeps its direction (a cliff's high side).
  const drawn = before && c.reversed ? reversedLine(points) : points;
  const look: Omit<PathLine, 'points' | 'id'> = before ?? {
    kind: o.kind, texture, width: o.width * cell, smooth: o.smooth, start: o.start, end: o.end, order: o.order, blockLight: o.blockLight,
  };
  return shapesOfPaths([...others, { ...look, id: '~draft', points: drawn, ...(closed ? { closed: true } : {}) }]);
}

export function shownPathShapes(): PathShape[] {
  // Hidden in the editor (E-110): not drawn while the map is edited.
  return shapesOfPaths(shownInEditor(shownPathLines()));
}
