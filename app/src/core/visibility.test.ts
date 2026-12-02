import { describe, expect, it } from 'vitest';
import { raySegmentDistance, visibilityPolygon, type Point, type Segment, type VisibilityPoint } from './geometry';
import { benchDragPoint, benchDragWalls } from '../bench/bench-drag';
import { createSampleScene } from '../sample/crypt';

/** The visibility polygon as it was first worked out: every ray against every segment. What the fast one must give, point for point. */
function reference(origin: Point, radius: number, segments: readonly Segment[]): VisibilityPoint[] {
  const minX = origin.x - radius - 2;
  const minY = origin.y - radius - 2;
  const maxX = origin.x + radius + 2;
  const maxY = origin.y + radius + 2;
  const segs = segments.filter((s) => Math.max(s.x1, s.x2) >= minX && Math.min(s.x1, s.x2) <= maxX && Math.max(s.y1, s.y2) >= minY && Math.min(s.y1, s.y2) <= maxY);
  segs.push({ x1: minX, y1: minY, x2: maxX, y2: minY }, { x1: maxX, y1: minY, x2: maxX, y2: maxY }, { x1: maxX, y1: maxY, x2: minX, y2: maxY }, { x1: minX, y1: maxY, x2: minX, y2: minY });
  const angles: number[] = [];
  for (const s of segs) {
    for (const [px, py] of [[s.x1, s.y1], [s.x2, s.y2]] as const) {
      const a = Math.atan2(py - origin.y, px - origin.x);
      angles.push(a - 1e-4, a, a + 1e-4);
    }
  }
  for (let i = 0; i < 64; i++) angles.push(-Math.PI + (i / 64) * Math.PI * 2);
  const out: VisibilityPoint[] = [];
  for (const angle of angles) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let best = Infinity;
    for (const s of segs) best = Math.min(best, raySegmentDistance(origin, dx, dy, s));
    if (best < Infinity) out.push({ angle, x: origin.x + dx * best, y: origin.y + dy * best });
  }
  out.sort((a, b) => a.angle - b.angle);
  return out;
}

/** Numbers that look random, the same every run. */
function numbers(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}

describe('visibilityPolygon', () => {
  it('gives what testing every ray against every segment gives: the sample crypt, from every figure', () => {
    const scene = createSampleScene();
    for (const t of scene.tokens) {
      for (const radius of [200, 5000]) expect(visibilityPolygon(t, radius, scene.walls)).toEqual(reference(t, radius, scene.walls));
    }
  });

  it('… the benchmark map with its hundreds of walls, along the dragged figure\'s way', () => {
    const walls = benchDragWalls();
    for (let n = 0; n < 3000; n += 250) {
      const p = benchDragPoint(n);
      expect(visibilityPolygon(p, 4500, walls)).toEqual(reference(p, 4500, walls));
    }
  });

  it('… walls at random, also through and next to where the viewer stands', () => {
    const next = numbers(7);
    for (let round = 0; round < 40; round++) {
      const origin = { x: Math.round(next() * 1000), y: Math.round(next() * 1000) };
      const walls: Segment[] = [];
      for (let i = 0; i < 60; i++) {
        const x = next() * 1000;
        const y = next() * 1000;
        walls.push({ x1: x, y1: y, x2: x + (next() - 0.5) * 400, y2: y + (next() - 0.5) * 400 });
      }
      // Through the viewer, ending at the viewer, in line with the viewer, and a point.
      walls.push({ x1: origin.x - 50, y1: origin.y, x2: origin.x + 50, y2: origin.y });
      walls.push({ x1: origin.x, y1: origin.y, x2: origin.x + 80, y2: origin.y + 30 });
      walls.push({ x1: origin.x + 100, y1: origin.y + 100, x2: origin.x + 200, y2: origin.y + 200 });
      walls.push({ x1: origin.x - 70, y1: origin.y + 20, x2: origin.x - 70, y2: origin.y + 20 });
      walls.push({ x1: origin.x + 0.001, y1: origin.y - 300, x2: origin.x - 0.001, y2: origin.y + 300 });
      expect(visibilityPolygon(origin, 600, walls)).toEqual(reference(origin, 600, walls));
    }
  });
});
