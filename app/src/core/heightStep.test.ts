import { describe, expect, it } from 'vitest';
import { areaContains } from './areas';
import { cliffPlateau, withHeightStep } from './heightStep';
import { MapFileSchema } from './sidecar';
import { DEFAULT_GRID } from './grid';

const pts = (...xy: [number, number][]) => xy.map(([x, y]) => ({ x, y }));

describe('a cliff as a height step (DC-200)', () => {
  it('a cliff from edge to edge: the map on its upper side (left of the drawing direction)', () => {
    // Drawn downwards through the middle: left of it (as seen walking down, y pointing down) is the east.
    const east = cliffPlateau(pts([500, 0], [500, 1000]), false, 1000, 1000, 10)!;
    expect(areaContains(east, { x: 750, y: 500 })).toBe(true);
    expect(areaContains(east, { x: 250, y: 500 })).toBe(false);
    const west = cliffPlateau(pts([500, 1000], [500, 0]), false, 1000, 1000, 10)!;
    expect(areaContains(west, { x: 250, y: 500 })).toBe(true);
    expect(areaContains(west, { x: 750, y: 500 })).toBe(false);
  });

  it('a cliff round a corner of the map takes that corner or all the rest', () => {
    const corner = cliffPlateau(pts([0, 300], [300, 300], [300, 0]), false, 1000, 1000, 10)!;
    const rest = cliffPlateau(pts([300, 0], [300, 300], [0, 300]), false, 1000, 1000, 10)!;
    const inCorner = { x: 100, y: 100 };
    const far = { x: 800, y: 800 };
    expect(areaContains(corner, inCorner)).not.toBe(areaContains(rest, inCorner));
    expect(areaContains(corner, far)).not.toBe(areaContains(rest, far));
    expect(areaContains(corner, inCorner)).not.toBe(areaContains(corner, far));
  });

  it('an end near the edge reaches it; an end in the open gives no area', () => {
    expect(cliffPlateau(pts([500, 8], [500, 995]), false, 1000, 1000, 10)).not.toBeNull();
    expect(cliffPlateau(pts([500, 200], [500, 1000]), false, 1000, 1000, 10)).toBeNull();
  });

  it('a closed cliff: inside it, or – drawn the other way round – everything around it', () => {
    const loop = pts([200, 200], [400, 200], [400, 400], [200, 400], [200, 200]);
    const a = cliffPlateau(loop, true, 1000, 1000, 10)!;
    const b = cliffPlateau([...loop].reverse(), true, 1000, 1000, 10)!;
    const inside = { x: 300, y: 300 };
    const outside = { x: 800, y: 800 };
    expect(areaContains(a, inside)).not.toBe(areaContains(b, inside));
    expect(areaContains(a, outside)).not.toBe(areaContains(a, inside));
    expect(areaContains(b, outside)).not.toBe(areaContains(b, inside));
  });
});

describe('the storeys with a height step (DC-200)', () => {
  const file = (storeys: unknown[]) => MapFileSchema.parse({ kind: 'map', schemaVersion: 29, name: 'K', widthPx: 1000, heightPx: 1000, grid: DEFAULT_GRID, storeys }).storeys;
  const area = [{ outer: [[0, 0], [300, 0], [300, 300], [0, 300]] as [number, number][], holes: [] }];
  const ground = { id: 'm1', shape: area, fill: 'builtin:textures/terrain/temperate-grass', rotation: 0, opacity: 1, softEdge: 0, edge: null, edgeWidth: 0, edgeSide: 'center' as const };

  it('the top storey gets one above with the ground; the ceiling lies on the cliff\'s storey', () => {
    const [eg] = file([{ id: 'eg', name: 'Boden' }]);
    const [og] = file([{ id: 'og', name: 'Plateau' }]);
    const out = withHeightStep([eg!], 'eg', area, 'c1', ground, og!);
    expect(out.map((s) => s.id)).toEqual(['eg', 'og']);
    expect(out[0]!.roofs).toMatchObject([{ id: 'c1', ceiling: true }]);
    expect(out[1]!.materials).toEqual([ground]);
  });

  it('a storey above that is there is used, the new one is not added', () => {
    const list = file([{ id: 'eg', name: 'Boden' }, { id: 'og', name: 'Oben' }]);
    const [extra] = file([{ id: 'x', name: 'Neu' }]);
    const out = withHeightStep(list, 'eg', area, 'c1', ground, extra!);
    expect(out.map((s) => s.id)).toEqual(['eg', 'og']);
    expect(out[1]!.materials).toHaveLength(1);
  });
});
