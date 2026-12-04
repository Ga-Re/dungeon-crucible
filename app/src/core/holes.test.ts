import { describe, expect, it } from 'vitest';
import { holeAreas, inHole, onAsset, type HoleMask } from './holes';
import { ringArea } from './poly/shapes';
import { buildPlayerFrame, parsePlayerFrame } from './projection';
import { createSampleScene } from '../sample/crypt';
import type { Token } from './scene';

// 2 × 2 over a 200 × 200 map: built top left and bottom right, holes elsewhere.
const mask: HoleMask = { width: 2, height: 2, alpha: new Uint8Array([255, 0, 0, 255]) };

describe('holes in a storey (DC-160)', () => {
  it('a hole is where the storey’s picture is see-through; off the map there is none', () => {
    expect(inHole(mask, 200, 200, { x: 50, y: 50 })).toBe(false);
    expect(inHole(mask, 200, 200, { x: 150, y: 50 })).toBe(true);
    expect(inHole(mask, 200, 200, { x: 50, y: 150 })).toBe(true);
    expect(inHole(mask, 200, 200, { x: 150, y: 150 })).toBe(false);
    expect(inHole(mask, 200, 200, { x: -1, y: 150 })).toBe(false);
    expect(inHole(mask, 200, 200, { x: 150, y: 200 })).toBe(false);
  });

  it('the TV gets the storey below’s pictures; of its figures only those in a hole and seen – the players’ own too', () => {
    const scene = createSampleScene();
    scene.tokens = [];
    // Seen: the top part; in a hole: the left part.
    scene.fog = { revealed: [{ outer: [[0, 0], [2000, 0], [2000, 1000], [0, 1000]], holes: [] }], remembered: [] };
    const figure = (id: string, x: number, y: number, hidden = false): Token => ({ id, name: id, label: id.slice(0, 2), kind: 'monster', x, y, size: 1, ringColor: '#ffffff', visionFt: 0, hp: 5, maxHp: 5, ac: 10, initiative: 0, conditions: [], ...(hidden ? { hidden } : {}) });
    const below = {
      imageUrl: 'dc-asset://file/eg.webp',
      pictureUrl: 'dc-asset://file/eg-built.webp?v=2',
      tokens: [figure('inhole', 100, 100), figure('built', 300, 100), figure('secret', 110, 110, true), figure('unseen', 100, 1900), { ...figure('ownunseen', 120, 1900), kind: 'pc' as const }],
      inHole: (p: { x: number; y: number }) => p.x < 200,
    };
    const frame = buildPlayerFrame(scene, {
      seq: 1, now: 0, showGrid: false, memoryOpacity: 0.6, movementLocked: false, zoom: 1, visible: [], quick: false, activeTokenId: null, seedKey: 'k', lights: [],
      look: { softEdges: true, fadeSeconds: 0.65, quality: 'medium', edge: 1.2, motion: 1, speed: 5, coverFrom: 'middle' },
      below,
    });
    expect(frame.map.below).toEqual({ imageUrl: 'dc-asset://file/eg.webp', pictureUrl: 'dc-asset://file/eg-built.webp?v=2', assets: [], openings: [], cutouts: null, under: [] });
    expect(frame.tokens.map((t) => t.id)).toEqual(['inhole']);
    expect(parsePlayerFrame(frame, 0, 0).ok).toBe(true);
    const lowest = buildPlayerFrame(scene, { seq: 2, now: 0, showGrid: false, memoryOpacity: 0.6, movementLocked: false, zoom: 1, visible: [], quick: false, activeTokenId: null, seedKey: 'k', lights: [], look: { softEdges: true, fadeSeconds: 0.65, quality: 'medium', edge: 1.2, motion: 1, speed: 5, coverFrom: 'middle' } });
    expect(lowest.map.below).toBeNull();
  });
});

describe('an asset above counts as built (DC-179)', () => {
  it('a point on an asset, turned or not, is on it; beside it not', () => {
    const bridge = { x: 100, y: 100, width: 200, height: 40, rotation: 0 };
    expect(onAsset([bridge], { x: 190, y: 110 })).toBe(true);
    expect(onAsset([bridge], { x: 100, y: 130 })).toBe(false);
    const turned = { ...bridge, rotation: 90 };
    expect(onAsset([turned], { x: 110, y: 190 })).toBe(true);
    expect(onAsset([turned], { x: 190, y: 110 })).toBe(false);
  });
});

describe('the holes as areas (DC-179)', () => {
  it('rows of hole pixels joined into areas, stretched over the map', () => {
    // 4 × 4: the right half a hole, and the bottom-left corner.
    const alpha = new Uint8Array([255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 0, 255, 0, 0]);
    const areas = holeAreas({ width: 4, height: 4, alpha }, 400, 400, 1);
    const total = areas.reduce((n, p) => n + ringArea(p.outer), 0);
    expect(total).toBeCloseTo(200 * 400 + 100 * 100);
    expect(holeAreas({ width: 2, height: 2, alpha: new Uint8Array([255, 255, 255, 255]) }, 100, 100, 1)).toEqual([]);
  });
});

describe('more of the storey below through the holes (DC-179)', () => {
  it('its assets in a hole and seen go; its light only within the holes seen now', () => {
    const scene = createSampleScene();
    scene.tokens = [];
    scene.ambient = 'dark';
    // Seen: the top half; holes: the left half.
    scene.fog = { revealed: [{ outer: [[0, 0], [2000, 0], [2000, 1000], [0, 1000]], holes: [] }], remembered: [] };
    const asset = (id: string, x: number, y: number) => ({ id, url: `dc-asset://file/${id}.webp`, video: false, x, y, width: 70, height: 70, rotation: 0 });
    const light = { x: 500, y: 500, brightPx: 300, dimPx: 600, color: '#ffffff', area: [{ outer: [[0, 0], [1000, 0], [1000, 1000], [0, 1000]] as [number, number][], holes: [] }] };
    const frame = buildPlayerFrame(scene, {
      seq: 1, now: 0, showGrid: false, memoryOpacity: 0.6, movementLocked: false, zoom: 1, visible: [], quick: false, activeTokenId: null, seedKey: 'k', lights: [],
      look: { softEdges: true, fadeSeconds: 0.65, quality: 'medium', edge: 1.2, motion: 1, speed: 5, coverFrom: 'middle' },
      below: {
        imageUrl: null, pictureUrl: null, tokens: [],
        inHole: (p) => p.x < 200,
        assets: [asset('inhole', 100, 100), asset('built', 300, 100), asset('unseen', 100, 1500)],
        lights: [light],
        areas: [{ outer: [[0, 0], [200, 0], [200, 2000], [0, 2000]], holes: [] }],
      },
    });
    expect(frame.map.below!.assets.map((a) => a.url)).toEqual(['dc-asset://file/inhole.webp']);
    expect(frame.lighting.glows).toHaveLength(1);
    // Its light lies within hole ∩ seen: x below 200, y below 1000.
    const pts = frame.lighting.lit.flatMap((p) => p.outer);
    expect(Math.max(...pts.map(([x]) => x))).toBeLessThanOrEqual(200 + 1e-6);
    expect(Math.max(...pts.map(([, y]) => y))).toBeLessThanOrEqual(1000 + 1e-6);
    expect(parsePlayerFrame(frame, 0, 0).ok).toBe(true);
  });
});

describe('down through several storeys (E-114)', () => {
  const look = { softEdges: true, fadeSeconds: 0.65, quality: 'medium' as const, edge: 1.2, motion: 1, speed: 5, coverFrom: 'middle' as const };
  const figure = (id: string, x: number, y: number): Token => ({ id, name: id, label: id.slice(0, 2), kind: 'monster', x, y, size: 1, ringColor: '#ffffff', visionFt: 0, hp: 5, maxHp: 5, ac: 10, initiative: 0, conditions: [], hidden: false });
  const asset = (url: string, x: number, y: number) => ({ id: url, url, video: false, x, y, width: 20, height: 20, rotation: 0 });
  const shaft = [{ outer: [[0, 0], [100, 0], [100, 100], [0, 100]] as [number, number][], holes: [] }];

  it('the storeys further down go along, the nearest first: their pictures, where each is open, and of their assets and figures those seen through every storey above', () => {
    const scene = createSampleScene();
    scene.tokens = [];
    scene.fog = { revealed: [{ outer: [[0, 0], [2000, 0], [2000, 1000], [0, 1000]], holes: [] }], remembered: [] };
    const frame = buildPlayerFrame(scene, {
      seq: 1, now: 0, showGrid: false, memoryOpacity: 0.6, movementLocked: false, zoom: 1, visible: [], quick: false, activeTokenId: null, seedKey: 'k', lights: [], look,
      below: {
        imageUrl: null,
        pictureUrl: 'dc-asset://file/l1.webp',
        tokens: [figure('one', 150, 50)],
        inHole: (p) => p.x < 200,
        assets: [asset('dc-asset://file/a1.webp', 150, 50)],
        cutouts: { areas: shaft, shade: 0.3, rimPx: 12 },
        under: [
          { imageUrl: null, pictureUrl: 'dc-asset://file/l2.webp', tokens: [figure('two', 50, 50), figure('twoshut', 150, 60)], inHole: (p) => p.x < 100, assets: [asset('dc-asset://file/a2.webp', 50, 50), asset('dc-asset://file/a2shut.webp', 150, 50)], cutouts: { areas: shaft, shade: 0.2, rimPx: 8 } },
          { imageUrl: 'dc-asset://file/l3-own.webp', pictureUrl: null, tokens: [figure('three', 60, 60)], inHole: (p) => p.x < 100, cutouts: null },
        ],
      },
    });
    const below = frame.map.below!;
    expect(below.cutouts).toEqual({ areas: shaft, shade: 0.3, rimPx: 12 });
    expect(below.under).toEqual([
      { imageUrl: null, pictureUrl: 'dc-asset://file/l2.webp', cutouts: { areas: shaft, shade: 0.2, rimPx: 8 } },
      { imageUrl: 'dc-asset://file/l3-own.webp', pictureUrl: null, cutouts: null },
    ]);
    // The deepest first: what lies higher is drawn over it.
    expect(below.assets.map((a) => a.url)).toEqual(['dc-asset://file/a2.webp', 'dc-asset://file/a1.webp']);
    expect(frame.tokens.map((t) => t.id).sort()).toEqual(['one', 'three', 'two']);
    expect(parsePlayerFrame(frame, 0, 0).ok).toBe(true);
  });

  it('nothing of a storey further down where the fog of the storey shown is closed', () => {
    const scene = createSampleScene();
    scene.tokens = [];
    scene.fog = { revealed: [], remembered: [] };
    const frame = buildPlayerFrame(scene, {
      seq: 1, now: 0, showGrid: false, memoryOpacity: 0.6, movementLocked: false, zoom: 1, visible: [], quick: false, activeTokenId: null, seedKey: 'k', lights: [], look,
      below: { imageUrl: null, pictureUrl: null, tokens: [], inHole: () => true, under: [{ imageUrl: null, pictureUrl: 'dc-asset://file/l2.webp', tokens: [figure('two', 50, 50)], inHole: () => true, assets: [asset('dc-asset://file/a2.webp', 50, 50)], cutouts: null }] },
    });
    expect(frame.map.below!.assets).toEqual([]);
    expect(frame.tokens).toEqual([]);
  });
});
