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

/** How a new material looks (the tool's options). */
export type MaterialLook = Pick<Material, 'fill' | 'rotation' | 'color' | 'opacity' | 'softEdge' | 'edge' | 'edgeWidth' | 'edgeSide'>;

const LOOK_KEYS = ['fill', 'rotation', 'color', 'opacity', 'softEdge', 'edge', 'edgeWidth', 'edgeSide'] as const;

/** Whether `m` looks as `look` does. */
export function sameMaterialLook(m: MaterialLook, look: MaterialLook): boolean {
  return LOOK_KEYS.every((k) => (m[k] ?? null) === (look[k] ?? null));
}

/** A shape drawn (or a brush stroke): melted into every material of the same look it meets, else a new one `id` on top. */
export function addMaterial(materials: readonly Material[], part: Polygon, look: MaterialLook, id: string): Material[] {
  const touched = materials.filter((m) => !sparedByTools(m) && sameMaterialLook(m, look) && meets(m.shape, part));
  if (touched.length === 0) return [...materials, { id, shape: simplifyShape([part]), ...look }];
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
 * The middle lines of a material's edge strip (map px): each ring of its outline, moved half the
 * strip's width out (`outside`), in (`inside`) or not (`center`) – a hole's ring the other way. None
 * without an edge texture or width.
 */
export function materialEdgeRings(m: Material): Ring[] {
  if (!m.edge || m.edgeWidth <= 0) return [];
  const d = m.edgeSide === 'outside' ? m.edgeWidth / 2 : m.edgeSide === 'inside' ? -m.edgeWidth / 2 : 0;
  return m.shape.flatMap((p) => [grownRing(p.outer, d), ...p.holes.map((h) => grownRing(h, -d))]).filter((r) => r.length >= 3);
}
