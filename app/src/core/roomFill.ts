/**
 * A room closed by walls, as an area (DC-161, E-111: "Füllen"): the walls laid on a grid of `step` map px,
 * flooded from `p`; the room is what the flood reaches, up to the walls' middles. Null when it runs out
 * to the map's border (no closed room there) or `p` lies on a wall. Pure.
 */
import { holeAreas } from './holes';
import type { Polygon } from './poly/types';

export interface Segment {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export function roomArea(walls: readonly Segment[], mapW: number, mapH: number, p: { x: number; y: number }, step: number): Polygon[] | null {
  const cols = Math.ceil(mapW / step);
  const rows = Math.ceil(mapH / step);
  if (cols <= 0 || rows <= 0 || p.x < 0 || p.y < 0 || p.x >= mapW || p.y >= mapH) return null;
  const blocked = new Uint8Array(cols * rows);
  // Each wall marks the cells it passes through (sampled finer than a cell, so none is skipped).
  for (const w of walls) {
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    const n = Math.max(1, Math.ceil(len / (step / 3)));
    for (let i = 0; i <= n; i++) {
      const px = w.x1 + ((w.x2 - w.x1) * i) / n;
      const py = w.y1 + ((w.y2 - w.y1) * i) / n;
      if (px < 0 || py < 0 || px > mapW || py > mapH) continue;
      // A wall on the map's right or bottom border lies in the last cell, not past it.
      blocked[Math.min(rows - 1, Math.floor(py / step)) * cols + Math.min(cols - 1, Math.floor(px / step))] = 1;
    }
  }
  const start = Math.floor(p.y / step) * cols + Math.floor(p.x / step);
  if (blocked[start]) return null;
  const filled = new Uint8Array(cols * rows);
  const queue = [start];
  filled[start] = 1;
  while (queue.length) {
    const at = queue.pop()!;
    const x = at % cols;
    const y = (at - x) / cols;
    // Out at the border: no closed room.
    if (x === 0 || y === 0 || x === cols - 1 || y === rows - 1) return null;
    for (const next of [at - 1, at + 1, at - cols, at + cols]) {
      if (filled[next] || blocked[next]) continue;
      filled[next] = 1;
      queue.push(next);
    }
  }
  // Up to the walls' middles: the wall cells next to the room count too.
  const alpha = new Uint8Array(cols * rows).fill(255);
  for (let i = 0; i < filled.length; i++) {
    if (!filled[i]) continue;
    alpha[i] = 0;
    for (const n of [i - 1, i + 1, i - cols, i + cols, i - cols - 1, i - cols + 1, i + cols - 1, i + cols + 1]) if (blocked[n]) alpha[n] = 0;
  }
  const areas = holeAreas({ width: cols, height: rows, alpha }, cols * step, rows * step, 1);
  return areas.length ? areas : null;
}
