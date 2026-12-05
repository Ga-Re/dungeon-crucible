/**
 * Materials (DC-161, E-111), as Dungeondraft's: an organic area painted over the ground – a fill
 * texture and a strip of an edge texture along its outline. A shape drawn melts into every material
 * of the same look it meets (into the topmost, which keeps its id); Alt cuts out of every one it
 * touches; one hidden or locked in the editor is left alone (E-110). Pure.
 */
import { difference, union } from 'polyclip-ts';
import { asGeom, fromClip } from './poly/polygon-clip';
import type { Polygon, Ring } from './poly/types';
import type { Material, Pattern } from './sidecar';
import { sparedByTools } from './scene';
import { meets, overlaps, simplifyShape } from './waters';
import { grownRing } from './roofs';
import { simplify } from './poly/shapes';

/** How a new material looks (the tool's options). */
export type MaterialLook = Pick<Material, 'fill' | 'rotation' | 'color' | 'opacity' | 'softEdge' | 'edge' | 'edgeWidth' | 'edgeSide'>;

/** The widest soft fade toward the edge, in cells (the tool's, a preset's). */
export const MAX_SOFT_EDGE = 2;

const LOOK_KEYS = ['fill', 'rotation', 'color', 'opacity', 'softEdge', 'edge', 'edgeWidth', 'edgeSide'] as const;

/** Whether `m` looks as `look` does (without an edge, its width and side do not matter). */
export function sameMaterialLook(m: MaterialLook, look: MaterialLook): boolean {
  const noEdge = !m.edge && !look.edge;
  return LOOK_KEYS.every((k) => (noEdge && (k === 'edgeWidth' || k === 'edgeSide')) || (m[k] ?? null) === (look[k] ?? null));
}

/** A shape drawn (or a brush stroke): melted into every material of the same look it meets, else a new one `id` on top. */
export function addMaterial(materials: readonly Material[], part: Polygon, look: MaterialLook, id: string): Material[] {
  const touched = materials.filter((m) => !sparedByTools(m) && sameMaterialLook(m, look) && meets(m.shape, part));
  if (touched.length === 0) {
    // Too small to keep (it would not be read back): nothing.
    const shape = simplifyShape([part]);
    return shape.length ? [...materials, { id, shape, ...look }] : [...materials];
  }
  const top = touched.at(-1)!;
  const shape = simplifyShape(fromClip(union(asGeom([part]), ...touched.map((m) => asGeom(m.shape)))));
  const gone = new Set(touched.map((m) => m.id));
  return materials.flatMap((m) => (m === top ? [{ ...m, shape }] : gone.has(m.id) ? [] : [m]));
}

/** Alt: `part` cut out of every material it touches; one with nothing left goes. Nothing touched: the same list. */
export function cutMaterials(materials: readonly Material[], part: Polygon): readonly Material[] {
  if (!materials.some((m) => !sparedByTools(m) && overlaps(m.shape, part))) return materials;
  return materials.flatMap((m) => {
    if (sparedByTools(m) || !overlaps(m.shape, part)) return [m];
    const shape = simplifyShape(fromClip(difference(asGeom(m.shape), asGeom([part]))));
    return shape.length ? [{ ...m, shape }] : [];
  });
}

/** A material's fill drawn as a pattern is: its texture over its shape, turned, tinted, see-through, fading toward its edge. */
export function materialFill(m: Material): Pattern {
  return {
    id: `${m.id}~fill`, texture: m.fill, drawLayer: 0, shape: m.shape, rotation: m.rotation,
    ...(m.color ? { color: m.color } : {}), opacity: m.opacity, outline: false, softEdge: m.softEdge,
  };
}

/**
 * A material as it is drawn, with what only the ground's own strips say (`core/land.ts`, never in a file):
 * - `edgeReach`: the strip reaches this far (px) out over the outline – its middle line is smoothed, so
 *   along a rough outline it would leave slivers of the ground bare; what reaches out is cut away with
 *   the ground (or lies on the foot of the rock);
 * - `edgeSkipsDug`: the strip leaves out where a cave is dug under it (the mouth of a tunnel in a rise).
 */
export type DrawnMaterial = Material & { readonly edgeReach?: number; readonly edgeSkipsDug?: boolean };

/** How wide a material's edge strip is drawn: its width, and what it reaches out over the outline. */
export const edgeStripWidth = (m: DrawnMaterial): number => m.edgeWidth + (m.edgeReach ?? 0);

/**
 * The middle lines of a material's edge strip (map px): each ring of its outline, moved half the
 * strip's width out (`outside`), in (`inside`) or not (`center`) – a hole's ring the other way. Every
 * ring runs with the material on its left, however the shape was drawn. None without an edge texture
 * or width.
 */
export function materialEdgeRings(m: DrawnMaterial): Ring[] {
  if (!m.edge || m.edgeWidth <= 0) return [];
  // With a reach the strip is wider by it and lies that much further out.
  const half = (m.edgeWidth - (m.edgeReach ?? 0)) / 2;
  const d = m.edgeSide === 'outside' ? half : m.edgeSide === 'inside' ? -half : 0;
  // Always run the same way round (DM 2026-12-04: a cliff's strip was upside down on shapes drawn the
  // other way): the material lies left of the line, so the top of the strip's picture points into it.
  return m.shape
    .flatMap((p) => [turned(movedRing(p.outer, d), -1), ...p.holes.map((h) => turned(movedRing(h, -d), 1))])
    .filter((r): r is Ring => r !== null && r.length >= 3);
}

/** `ring` running the way round whose signed area has the sign `way`. */
function turned(ring: Ring | null, way: 1 | -1): Ring | null {
  return ring && Math.sign(signedArea(ring)) === -way ? [...ring].reverse() : ring;
}

/**
 * `ring` moved `d` px out (negative: in). Notches finer than the move would loop back on themselves
 * in the strip, so the frayed outline is smoothed by half of it first; a part narrower than the strip
 * turns inside out and has no strip.
 */
function movedRing(ring: Ring, d: number): Ring | null {
  if (d === 0) return ring;
  const smooth = simplify([...ring, ring[0]!].map(([x, y]) => [x, y] as [number, number]), Math.abs(d) / 2).slice(0, -1);
  if (smooth.length < 3) return null;
  const moved = grownRing(smooth, d);
  return Math.sign(signedArea(moved)) === Math.sign(signedArea(smooth)) ? moved : null;
}

function signedArea(ring: readonly (readonly [number, number])[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % ring.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}
