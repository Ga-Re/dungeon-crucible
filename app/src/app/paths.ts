/**
 * Paths (E-102, DC-156) of the storey shown and how the map view draws them: each path's strip
 * worked out once while the path, the cell size and its picture stay the same.
 */
import { pathMiddle, pathStrip, pathWidth, type PathStrip } from '../core/pathLines';
import type { Wall } from '../core/scene';
import type { PathLine } from '../core/sidecar';
import type { PathShape } from '../render/pixi/path-layer';
import { state } from './store';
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
      hit = { key, strip: pathStrip(pathMiddle(line), width, tile, line.start ?? 'hard', line.end ?? 'hard', !!line.closed) };
      strips.set(line, hit);
    }
    return [{ key: `${key}|${image ? 1 : 0}`, strip: hit.strip, image }];
  });
}

/** The drawn lines of the paths shown, as segments between their points: their ends to snap onto. */
export function pathPointSegments(): Wall[] {
  return shownPathLines().flatMap((l) => l.points.slice(1).map((b, i) => ({ id: `${l.id}~${String(i)}`, kind: 'wall' as const, x1: l.points[i]!.x, y1: l.points[i]!.y, x2: b.x, y2: b.y })));
}

export function shownPathShapes(): PathShape[] {
  return shapesOfPaths(shownPathLines());
}
