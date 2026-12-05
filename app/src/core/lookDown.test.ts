import { describe, expect, it } from 'vitest';
import { fogWithBelow, seenOnHigh, sightInTheOpen, sightOverEdges, type Brink } from './lookDown';
import { isInside } from './poly/fog';
import type { Polygon } from './poly/types';

const rect = (x0: number, y0: number, x1: number, y1: number): Polygon => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], holes: [] });

/** A plateau 100 px wide on the left of a map 400 × 100, ten feet over the ground; a cell is 20 px. */
const plateau = [rect(0, 0, 100, 100)];
const open = [rect(100, 0, 400, 100)];
const brink: Brink = { solid: plateau, drops: [{ storey: 'eg', through: open, depthFt: 10 }], nearPx: 10, stepPx: 20 };
const all = () => [rect(0, 0, 400, 100)];

describe('looking down over an edge', () => {
  it('hides the foot of the cliff from a figure standing back from the edge', () => {
    // 50 px from the edge, 10 px of them leaning: hidden as far as (3 − 1) × 40 = 80 px beyond the edge.
    const seen = sightOverEdges(all(), { x: 50, y: 50 }, brink);
    expect(isInside(seen, [140, 50])).toBe(false);
    expect(isInside(seen, [175, 50])).toBe(false);
    expect(isInside(seen, [185, 50])).toBe(true);
    // Its own ground stays seen.
    expect(isInside(seen, [90, 50])).toBe(true);
  });

  it('shows more of the foot the nearer the figure comes', () => {
    const seen = sightOverEdges(all(), { x: 80, y: 50 }, brink);
    expect(isInside(seen, [115, 50])).toBe(false);
    expect(isInside(seen, [125, 50])).toBe(true);
  });

  it('lets a figure at the edge look straight down', () => {
    const seen = sightOverEdges(all(), { x: 92, y: 50 }, brink);
    expect(isInside(seen, [101, 50])).toBe(true);
  });

  it('hides more of deeper ground', () => {
    const deep: Brink = { ...brink, drops: [{ storey: 'ug', through: open, depthFt: 20 }] };
    // (5 − 1) × 20 = 80 px.
    const seen = sightOverEdges(all(), { x: 70, y: 50 }, deep);
    expect(isInside(seen, [175, 50])).toBe(false);
    expect(isInside(seen, [185, 50])).toBe(true);
  });

  it('leaves the sight of a figure not standing on the ground as it is', () => {
    const sight = all();
    expect(sightOverEdges(sight, { x: 200, y: 50 }, brink)).toBe(sight);
  });

  it('keeps the result for the same sight, place and brink', () => {
    const sight = all();
    expect(sightOverEdges(sight, { x: 50, y: 50 }, brink)).toBe(sightOverEdges(sight, { x: 50, y: 50 }, brink));
  });
});

describe('a figure on high ground seen from below', () => {
  it('is seen near the edge, at the point of the edge looked over', () => {
    expect(seenOnHigh({ x: 200, y: 50 }, { x: 80, y: 50 }, plateau, 10, 10)).toEqual({ x: 100, y: 50 });
  });

  it('is hidden far from the edge for a viewer close to the cliff', () => {
    expect(seenOnHigh({ x: 120, y: 50 }, { x: 10, y: 50 }, plateau, 10, 10)).toBeNull();
  });

  it('is seen from farther away: as far from the edge as the viewer is', () => {
    expect(seenOnHigh({ x: 190, y: 50 }, { x: 10, y: 50 }, plateau, 10, 10)).not.toBeNull();
    expect(seenOnHigh({ x: 170, y: 50 }, { x: 10, y: 50 }, plateau, 10, 10)).toBeNull();
  });

  it('is seen over a step no higher than the eyes', () => {
    expect(seenOnHigh({ x: 110, y: 50 }, { x: 10, y: 50 }, plateau, 5, 10)).not.toBeNull();
  });
});

describe('the fog of a storey with what is explored below', () => {
  const own = { revealed: [rect(0, 0, 50, 50)], remembered: [] };
  const lower = { revealed: [rect(90, 0, 150, 100)], remembered: [rect(150, 0, 300, 100)] };

  it('takes what is revealed and remembered below where one sees down', () => {
    const fog = fogWithBelow(own, [{ fog: lower, through: open }]);
    expect(isInside(fog.revealed, [120, 50])).toBe(true);
    // Under the plateau's own ground: not from below.
    expect(isInside(fog.revealed, [95, 50])).toBe(false);
    expect(isInside(fog.remembered, [200, 50])).toBe(true);
    expect(isInside(fog.revealed, [200, 50])).toBe(false);
    expect(fog.revealed[0]).toBe(own.revealed[0]);
  });

  it('is the same object while nothing changed, and the own fog with nothing below', () => {
    expect(fogWithBelow(own, [{ fog: lower, through: open }])).toBe(fogWithBelow(own, [{ fog: lower, through: open }]));
    expect(fogWithBelow(own, [{ fog: undefined, through: open }])).toBe(own);
    expect(fogWithBelow(own, [{ fog: { revealed: [], remembered: [] }, through: open }])).toBe(own);
  });
});

describe('a figure standing where the storey is open, down in a hollow', () => {
  // The storey's ground all round a hollow from 100 to 200.
  const round: Polygon[] = [{ outer: [[0, 0], [300, 0], [300, 300], [0, 300]], holes: [[[100, 100], [200, 100], [200, 200], [100, 200]]] }];
  const hollow: Brink = { solid: round, drops: [{ storey: 'eg', through: [rect(100, 100, 200, 200)], depthFt: 10 }], nearPx: 10, stepPx: 20 };

  it('sees the hollow and nothing beyond its edges', () => {
    const seen = sightInTheOpen([rect(0, 0, 300, 300)], { x: 150, y: 150 }, hollow);
    expect(isInside(seen, [110, 190])).toBe(true);
    expect(isInside(seen, [50, 150])).toBe(false);
    expect(isInside(seen, [250, 250])).toBe(false);
  });

  it('on the ground beside it, a figure sees as before', () => {
    const sight = [rect(0, 0, 300, 300)];
    expect(sightInTheOpen(sight, { x: 50, y: 50 }, hollow)).toBe(sight);
  });
});
