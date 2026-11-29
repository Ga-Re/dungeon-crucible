import { describe, expect, it } from 'vitest';
import { clipPaths, fitPath, pathPlazas, samplePath, type PathPoint } from './paths';
import { isInside } from '../poly/fog';

/** Paths (E-63, E-95, Teil B §14). */
const sq = (x0: number, y0: number, x1: number, y1: number) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][], holes: [] });

describe('paths', () => {
  it('a wobbly freehand stroke becomes a few nodes with smooth handles; its ends have none', () => {
    const stroke = Array.from({ length: 101 }, (_, i) => ({ x: i * 10, y: Math.sin(i / 16) * 120 + (i % 2) * 1.5 }));
    const nodes = fitPath(stroke, 8);
    expect(nodes.length).toBeGreaterThan(3);
    expect(nodes.length).toBeLessThan(30);
    expect(nodes[0]).toMatchObject({ inX: 0, outX: 0 });
    expect(Math.hypot(nodes[1]!.outX, nodes[1]!.outY)).toBeGreaterThan(0);
  });

  it('sampled, it runs through its nodes, the width blending to a node\'s own', () => {
    const pts = samplePath({ width: 50, nodes: [{ x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0 }, { x: 200, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, w: 150 }] }, 20);
    expect(pts[0]).toEqual({ x: 0, y: 0, w: 50, d: 0 });
    expect(pts[pts.length - 1]).toMatchObject({ x: 200, y: 0, w: 150, d: 200 });
    // A straight run of one width: its ends only.
    expect(samplePath({ width: 50, nodes: [{ x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0 }, { x: 200, y: 0, inX: 0, inY: 0, outX: 0, outY: 0 }] }, 20)).toHaveLength(2);
  });

  it('sampled, a curve keeps its points, each with its distance along the path', () => {
    const pts = samplePath({ width: 50, nodes: [{ x: 0, y: 0, inX: 0, inY: 0, outX: 100, outY: 0 }, { x: 200, y: 200, inX: 0, inY: -100, outX: 0, outY: 0 }] }, 10);
    expect(pts.length).toBeGreaterThan(8);
    for (let i = 1; i < pts.length; i++) {
      const chord = Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
      expect(pts[i]!.d - pts[i - 1]!.d).toBeGreaterThanOrEqual(chord - 1e-9);
      expect(pts[i]!.d - pts[i - 1]!.d).toBeLessThan(chord * 1.01);
    }
  });

  it('a plaza where a path ends on another (three arms), none where two only meet', () => {
    const a = { points: samplePath({ width: 60, nodes: [{ x: 0, y: 500, inX: 0, inY: 0, outX: 0, outY: 0 }, { x: 1000, y: 500, inX: 0, inY: 0, outX: 0, outY: 0 }] }, 20) };
    const b = { points: samplePath({ width: 60, nodes: [{ x: 500, y: 0, inX: 0, inY: 0, outX: 0, outY: 0 }, { x: 500, y: 495, inX: 0, inY: 0, outX: 0, outY: 0 }] }, 20) };
    expect(pathPlazas([a, b], 35)).toEqual([{ x: 500, y: 495, r: 54 }]);
    const c = { points: samplePath({ width: 60, nodes: [{ x: 1000, y: 500, inX: 0, inY: 0, outX: 0, outY: 0 }, { x: 1500, y: 500, inX: 0, inY: 0, outX: 0, outY: 0 }] }, 20) };
    expect(pathPlazas([a, c], 35)).toEqual([]);
    // Two paths crossing: four arms, a plaza at the crossing.
    const d = { points: samplePath({ width: 80, nodes: [{ x: 300, y: 0, inX: 0, inY: 0, outX: 0, outY: 0 }, { x: 300, y: 1000, inX: 0, inY: 0, outX: 0, outY: 0 }] }, 20) };
    expect(pathPlazas([a, d], 35)).toEqual([{ x: 300, y: 500, r: 72 }]);
  });

  it('for the TV: cut to what was explored, outside secret areas, widths kept', () => {
    const p = { kind: 'trail', points: [{ x: 0, y: 50, w: 40, d: 0 }, { x: 1000, y: 50, w: 80, d: 1000 }] };
    const out = clipPaths([p], [sq(0, 0, 600, 100)], [sq(200, 0, 300, 100)]);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({ kind: 'trail', points: [{ x: 0, y: 50, w: 40, d: 0 }, { x: 200, y: 50, w: 48, d: 200 }] });
    expect(out[1]!.points[1]).toEqual({ x: 600, y: 50, w: 64, d: 600 });
    expect(clipPaths([p], [], [])).toEqual([]);
  });

  it('for the TV: with a detailed fog every piece shown lies inside it, every point of the path inside it is kept', () => {
    // A ragged explored area of many edges, with a hole, and a secret area in it.
    const ring = Array.from({ length: 1500 }, (_, i) => {
      const a = (i / 1500) * Math.PI * 2;
      const r = 900 + Math.sin(i * 0.7) * 60 + Math.sin(i * 0.13) * 120;
      return [1000 + Math.cos(a) * r, 1000 + Math.sin(a) * r] as [number, number];
    });
    const open = [{ outer: ring, holes: [sq(900, 900, 1100, 1100).outer] }];
    const locked = [sq(300, 300, 700, 700)];
    const paths = Array.from({ length: 12 }, (_, k) => ({ kind: 'trail', points: samplePath({ width: 40, nodes: [{ x: 0, y: k * 170, inX: 0, inY: 0, outX: 700, outY: 300 }, { x: 2000, y: 2000 - k * 160, inX: -500, inY: 100, outX: 0, outY: 0 }] }, 15) }));
    const out = clipPaths(paths, open, locked);
    const shown = (p: PathPoint) => isInside(open, [p.x, p.y]) && !isInside(locked, [p.x, p.y]);
    for (const piece of out) {
      for (let i = 0; i + 1 < piece.points.length; i++) {
        const a = piece.points[i]!;
        const b = piece.points[i + 1]!;
        expect(shown({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: 0, d: 0 })).toBe(true);
      }
    }
    const kept = out.flatMap((x) => x.points);
    for (const p of paths.flatMap((x) => x.points).filter(shown)) expect(kept.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-6)).toBe(true);
  });
});
