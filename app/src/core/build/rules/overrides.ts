/**
 * Overrides of scattered objects (E-51, E-94, Teil B §4.8): by their stable keys – deleted ones go,
 * moved ones stand where the DM put them (still bound to their rule: when the rule no longer puts
 * them there, they go too), a variant chosen shows another picture of the object's group, pinned
 * ones are frozen as they were and stay even when the rules change. Overrides whose object is gone
 * stay in the file and are reported (orphans). Pure.
 */
import type { GridConfig } from '../../grid';
import type { DerivedOverrides } from '../intent';
import { BUILTIN_OBJECT, SCATTER_ASSETS, builtinObjectOf } from './assets';
import type { Placed } from './scatter';

/** The overrides that apply to scattered objects (the rest of `derived` is the areas). */
export type ObjectOverrides = Pick<DerivedOverrides, 'pinned' | 'suppressed' | 'moved' | 'variant'>;

/** Whether `o` overrides anything. */
export function hasOverrides(o: ObjectOverrides | undefined): o is ObjectOverrides {
  return !!o && (Object.keys(o.pinned).length > 0 || Object.keys(o.suppressed).length > 0 || Object.keys(o.moved).length > 0 || Object.keys(o.variant).length > 0);
}

/** A pinned object as placed: its picture from the built-in objects, its size and sight by its scale. */
function pinnedPlaced(key: string, pin: ObjectOverrides['pinned'][string], grid: GridConfig): Placed | null {
  const asset = builtinObjectOf(pin.variant ? `${BUILTIN_OBJECT}${pin.variant}` : pin.assetPath);
  if (!asset) return null;
  const cell = grid.cellWidth;
  return {
    key,
    rule: key.split(':')[1] ?? 'pinned',
    group: 'ground',
    layer: 'medium',
    asset: asset.id,
    x: pin.x,
    y: pin.y,
    size: asset.cells * pin.scale * cell,
    rotation: pin.rotation,
    canopy: !!asset.canopy,
    ...(asset.sight ? { sight: asset.sight * pin.scale * cell } : {}),
  };
}

/** `byBlock` with `o` applied; pinned objects under the key `pinned`. The same map when nothing is overridden. */
export function applyOverrides(byBlock: ReadonlyMap<string, readonly Placed[]>, o: ObjectOverrides | undefined, grid: GridConfig): ReadonlyMap<string, readonly Placed[]> {
  if (!hasOverrides(o)) return byBlock;
  const out = new Map<string, readonly Placed[]>();
  for (const [k, objects] of byBlock) {
    const touched = objects.filter((x) => o.suppressed[x.key] || o.moved[x.key] || o.variant[x.key] || o.pinned[x.key]);
    if (!touched.length) {
      out.set(k, objects);
      continue;
    }
    // The same array again for the same objects and overrides: the drawing keeps its sprites.
    const sig = JSON.stringify(touched.map((x) => [x.key, o.suppressed[x.key] ?? 0, o.moved[x.key] ?? 0, o.variant[x.key] ?? 0, o.pinned[x.key] ? 1 : 0]));
    const kept = applied.get(objects);
    if (kept?.sig === sig) {
      out.set(k, kept.out);
      continue;
    }
    const next = objects.flatMap((x) => {
        if (o.suppressed[x.key] || o.pinned[x.key]) return [];
        let next = x;
        const v = o.variant[x.key];
        const asset = v ? SCATTER_ASSETS.find((a) => a.id === v) : undefined;
        if (asset) {
          const before = SCATTER_ASSETS.find((a) => a.id === x.asset);
          next = { ...next, asset: asset.id, size: before ? (next.size * asset.cells) / before.cells : next.size };
        }
        const m = o.moved[x.key];
        if (m) next = { ...next, x: m.x, y: m.y, rotation: m.rotation, size: next.size * m.scale, ...(next.sight ? { sight: next.sight * m.scale } : {}) };
        return [next];
      });
    applied.set(objects, { sig, out: next });
    out.set(k, next);
  }
  const pinSig = JSON.stringify([o.pinned, grid.cellWidth]);
  if (pinnedKept?.sig !== pinSig) {
    pinnedKept = {
      sig: pinSig,
      out: Object.entries(o.pinned).flatMap(([key, pin]) => {
        const p = pinnedPlaced(key, pin, grid);
        return p ? [p] : [];
      }),
    };
  }
  if (pinnedKept.out.length) out.set('pinned', pinnedKept.out);
  return out;
}

const applied = new WeakMap<readonly Placed[], { sig: string; out: readonly Placed[] }>();
let pinnedKept: { sig: string; out: readonly Placed[] } | null = null;

/** The keys of `o` whose object the rules no longer put anywhere in `byBlock` (pinned ones never are). */
export function orphanedOverrides(byBlock: ReadonlyMap<string, readonly Placed[]>, o: ObjectOverrides | undefined): string[] {
  if (!hasOverrides(o)) return [];
  const keys = new Set<string>();
  for (const objects of byBlock.values()) for (const x of objects) keys.add(x.key);
  return [...new Set([...Object.keys(o.suppressed), ...Object.keys(o.moved), ...Object.keys(o.variant)])].filter((k) => !keys.has(k));
}
