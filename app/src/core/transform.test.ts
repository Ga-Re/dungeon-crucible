import { describe, expect, it } from 'vitest';
import { rectPolygon } from './fogModel';
import { ringArea } from './poly/shapes';
import { affineOf, applyAffine, atSameShare, cornerScale, mappedAngle, reversedLine, turnFromDrag, moveBy, rotateAbout, scaleAbout, transformLinePoints, transformPlacement, transformShape, followedBy } from './transform';

const near = (p: { x: number; y: number }, x: number, y: number) => {
  expect(p.x).toBeCloseTo(x);
  expect(p.y).toBeCloseTo(y);
};

describe('moving, turning and scaling what is chosen (DC-150)', () => {
  it('a point moved, turned about a centre, scaled from a corner; one after another', () => {
    near(applyAffine(moveBy(10, -5), { x: 1, y: 1 }), 11, -4);
    // 90° clockwise on the screen (y down): right becomes down.
    near(applyAffine(rotateAbout({ x: 0, y: 0 }, 90), { x: 10, y: 0 }), 0, 10);
    near(applyAffine(scaleAbout({ x: 100, y: 100 }, 2, 3), { x: 110, y: 110 }), 120, 130);
    near(applyAffine(followedBy(moveBy(5, 0), rotateAbout({ x: 0, y: 0 }, 180)), { x: 5, y: 0 }), -10, 0);
  });

  it('an area keeps its holes and its turn; mirrored, its rings still run the same way', () => {
    const shape = [{ outer: rectPolygon(0, 0, 100, 100).outer, holes: [rectPolygon(25, 25, 75, 75).outer] }];
    const big = transformShape(shape, scaleAbout({ x: 0, y: 0 }, 2, 2));
    expect(ringArea(big[0]!.outer)).toBeCloseTo(40000);
    expect(ringArea(big[0]!.holes[0]!)).toBeCloseTo(10000);
    const mirrored = transformShape(shape, scaleAbout({ x: 50, y: 50 }, -1, 1));
    const signed = (r: readonly (readonly [number, number])[]) => r.reduce((a, p, i) => a + p[0] * r[(i + 1) % r.length]![1] - r[(i + 1) % r.length]![0] * p[1], 0);
    expect(Math.sign(signed(mirrored[0]!.outer))).toBe(Math.sign(signed(shape[0]!.outer)));
  });

  it('a line’s bends keep their curve: scaled with it, turned along, flipped when mirrored', () => {
    const pts = [{ x: 0, y: 0, bend: 10 }, { x: 100, y: 0 }];
    expect(transformLinePoints(pts, scaleAbout({ x: 0, y: 0 }, 2, 2))[0]!.bend).toBeCloseTo(20);
    // Stretched across the line only: the bow grows, the length stays.
    expect(transformLinePoints(pts, scaleAbout({ x: 0, y: 0 }, 1, 3))[0]!.bend).toBeCloseTo(30);
    const turned = transformLinePoints(pts, rotateAbout({ x: 0, y: 0 }, 90));
    near(turned[1]!, 0, 100);
    expect(turned[0]!.bend).toBeCloseTo(10);
    expect(transformLinePoints(pts, scaleAbout({ x: 50, y: 0 }, -1, 1))[0]!.bend).toBeCloseTo(-10);
    expect(transformLinePoints(pts, moveBy(5, 5))[1]).toEqual({ x: 105, y: 5 });
  });

  it('an asset moves with the group, turns as it does and grows by its size', () => {
    const a = { id: 'a', assetPath: 'x.png', x: 10, y: 0, rotation: 30, scale: 1 };
    const out = transformPlacement(a, followedBy(rotateAbout({ x: 0, y: 0 }, 90), scaleAbout({ x: 0, y: 0 }, 2, 2)));
    near(out, 0, 20);
    expect(out.rotation).toBeCloseTo(120);
    expect(out.scale).toBeCloseTo(2);
    expect(transformPlacement({ ...a, rotation: 350 }, rotateAbout({ x: 0, y: 0 }, 20)).rotation).toBeCloseTo(10);
  });
});

describe('the handles of the frame round what is chosen (DC-150)', () => {
  it('a corner dragged scales from the opposite one: evenly, or (free) each way on its own, never through it', () => {
    const anchor = { x: 0, y: 0 };
    const corner = { x: 100, y: 50 };
    near(applyAffine(cornerScale(anchor, corner, { x: 200, y: 100 }, false), corner), 200, 100);
    // Evenly: the drag's share along the diagonal.
    near(applyAffine(cornerScale(anchor, corner, { x: 200, y: 50 }, false), corner), 180, 90);
    near(applyAffine(cornerScale(anchor, corner, { x: 200, y: 50 }, true), corner), 200, 50);
    // Past the anchor it stays a small copy the right way round.
    const tiny = cornerScale(anchor, corner, { x: -100, y: -100 }, false);
    expect(tiny.a).toBeGreaterThan(0);
    expect(tiny.d).toBeGreaterThan(0);
  });

  it('the turning handle turns about the middle by the angle dragged – in steps of 15°, free with Alt', () => {
    const c = { x: 0, y: 0 };
    near(applyAffine(turnFromDrag(c, { x: 0, y: -10 }, { x: 10, y: -1 }, false), { x: 10, y: 0 }), 0, 10);
    const free = turnFromDrag(c, { x: 0, y: -10 }, { x: 10, y: -1 }, true);
    expect(Math.atan2(free.b, free.a) * 180 / Math.PI).toBeCloseTo(90 - Math.atan2(1, 10) * 180 / Math.PI);
  });
});

describe('pasting turned and mirrored (DC-150)', () => {
  it('a mirrored ring keeps its first point; a direction maps as the map turns or mirrors it', () => {
    const before = rectPolygon(10, 10, 20, 20).outer;
    const out = transformShape([rectPolygon(10, 10, 20, 20)], scaleAbout({ x: 0, y: 0 }, -1, 1))[0]!.outer;
    expect(out[0]).toEqual([-before[0]![0], before[0]![1]]);
    expect(out[1]).toEqual([-before[3]![0], before[3]![1]]);
    expect(mappedAngle(rotateAbout({ x: 0, y: 0 }, 90), 30)).toBeCloseTo(120);
    expect(mappedAngle(scaleAbout({ x: 0, y: 0 }, -1, 1), 30)).toBeCloseTo(150);
    const m = followedBy(rotateAbout({ x: 0, y: 0 }, 90), moveBy(5, 7));
    const f = affineOf((p) => applyAffine(m, p));
    expect([f.a, f.b, f.c, f.d, f.e, f.f].map((v) => Math.round(v * 1e9) / 1e9)).toEqual([0, 1, -1, 0, 5, 7]);
  });

  it('a line reversed keeps each bend on its section, bowed the same way on the map', () => {
    const line = [{ x: 0, y: 0, bend: 10 }, { x: 100, y: 0 }, { x: 100, y: 100, bend: -5 }];
    expect(reversedLine(line, false)).toEqual([{ x: 100, y: 100 }, { x: 100, y: 0, bend: -10 }, { x: 0, y: 0 }]);
    const ring = reversedLine(line, true);
    // Closed: the section from the last point back to the first carried -5; reversed it runs first → last.
    expect(ring[2]).toEqual({ x: 0, y: 0, bend: 5 });
  });
});

describe('an opening on a wall that changed (DC-150 review)', () => {
  it('keeps its section and its share of it – scaled unevenly too', () => {
    const before = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 50 }];
    const after = before.map((p) => applyAffine(scaleAbout({ x: 0, y: 0 }, 1, 5), p));
    // 180 on the top section (0.9 of it): still on it, not on the side that grew.
    expect(atSameShare(before, after, 180)).toBeCloseTo(180);
    expect(atSameShare(before, after, 225)).toBeCloseTo(200 + 125);
    // Lines of another number of points (a bend sampled anew): by the share of the whole.
    expect(atSameShare(before, [{ x: 0, y: 0 }, { x: 500, y: 0 }], 125)).toBeCloseTo(250);
  });

  it('angles come out without float noise', () => {
    expect(mappedAngle({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, 200)).toBe(200);
  });
});

describe('closed lines (DC-150 review)', () => {
  it('the bend of the section from the last point back to the first is mapped too', () => {
    const ring = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100, bend: 10 }];
    expect(transformLinePoints(ring, scaleAbout({ x: 0, y: 0 }, 2, 2))[3]!.bend).toBeCloseTo(20);
  });
});
