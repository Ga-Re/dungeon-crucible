// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { Polygon } from "../../core/poly/types";
import { areasKey, drawAreas, keptShapes, polygonKey, sharesShape } from "./areas";
import { disposeFog } from "./fog-dispose";
import { Graphics } from "pixi.js";

const square = (x: number, size = 10): Polygon => ({ outer: [[x, 0], [x + size, 0], [x + size, size], [x, size]], holes: [] });

describe("areas as kept shapes (DC-184)", () => {
  it("keys the same corners alike – another object, after the way to the TV – and others differently", () => {
    const a = square(1);
    expect(polygonKey(structuredClone(a))).toBe(polygonKey(a));
    expect(polygonKey(square(1.0000001))).not.toBe(polygonKey(a));
    expect(polygonKey({ ...a, outer: [...a.outer].reverse() })).not.toBe(polygonKey(a));
    // A ring as a hole or as part of the outline: not the same.
    const ring: Polygon["outer"] = [[2, 2], [4, 2], [4, 4]];
    expect(polygonKey({ outer: a.outer, holes: [ring] })).not.toBe(polygonKey({ outer: [...a.outer, ...ring], holes: [] }));
    expect(areasKey([a, square(2)])).not.toBe(areasKey([square(2), a]));
    const keys = new Set(Array.from({ length: 5000 }, (_, i) => polygonKey(square(i / 7, 3 + (i % 5)))));
    expect(keys.size).toBe(5000);
  });

  it("cuts a polygon into triangles once, for everyone who draws it", () => {
    const a = square(100);
    const first = drawAreas([a, square(200)]);
    const second = drawAreas([structuredClone(a)]);
    const [g1, g2] = [first.children[0] as Graphics, second.children[0] as Graphics];
    const context = g2.context;
    expect(g1.context).toBe(context);
    expect(sharesShape(g1)).toBe(true);
    // One user gone: the shape stays for the other, also through `disposeFog`.
    disposeFog(first);
    expect(context.destroyed).toBeFalsy();
    second.destroy({ children: true });
    expect(context.destroyed).toBeFalsy();
    expect(keptShapes().used).toBe(0);
  });

  it("drops the longest unused shapes once there are many, never one in use", () => {
    const held = drawAreas([square(-500)]);
    const context = (held.children[0] as Graphics).context;
    for (let i = 0; i < 200; i++) drawAreas([square(1000 + i)]).destroy({ children: true });
    expect(keptShapes().kept).toBeLessThan(60);
    expect(context.destroyed).toBeFalsy();
    held.destroy({ children: true });
  });
});
