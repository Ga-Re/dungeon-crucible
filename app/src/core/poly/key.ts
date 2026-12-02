/**
 * Keys for polygons by their corners: to find again what was worked out for one (its shape on the
 * graphics card) and to tell the TV "the one you have" instead of sending it again.
 */
import type { Polygon, Ring } from './types';

const keys = new WeakMap<Polygon, string>();
const bits = new Float64Array(1);
const words = new Uint32Array(bits.buffer);

/**
 * A key for a polygon's corners: the same for the same numbers (in the DM's window and on the TV),
 * practically never the same for others (two 32-bit hashes and the count). Worked out once per
 * polygon object – polygons are never changed in place.
 */
export function polygonKey(polygon: Polygon): string {
  const known = keys.get(polygon);
  if (known !== undefined) return known;
  let a = 0x811c9dc5 | 0;
  let b = 0x9e3779b9 | 0;
  let count = 0;
  const add = (ring: Ring) => {
    a = Math.imul(a ^ ring.length, 0x01000193);
    b = Math.imul(b + ring.length, 0x85ebca6b);
    for (let i = 0; i < ring.length; i++) {
      const point = ring[i]!;
      for (let k = 0; k < 2; k++) {
        bits[0] = point[k]!;
        a = Math.imul(a ^ words[0]!, 0x01000193);
        a = Math.imul(a ^ words[1]!, 0x01000193);
        b = Math.imul((b ^ words[1]!) + 0x7f4a7c15, 0x85ebca6b);
        b = Math.imul((b ^ words[0]!) + (b >>> 13), 0xc2b2ae35);
      }
    }
    count += ring.length;
  };
  add(polygon.outer);
  for (const hole of polygon.holes) add(hole);
  const key = `${count}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}.${polygon.holes.length}`;
  keys.set(polygon, key);
  return key;
}

/** A key for a list of polygons, in their order. */
export function areasKey(polygons: readonly Polygon[]): string {
  let key = "";
  for (const polygon of polygons) key += polygonKey(polygon) + "|";
  return key;
}
