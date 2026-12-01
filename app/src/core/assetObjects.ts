/**
 * Asset objects with variants (E-31, DC-112): an object file bundles library files as variants of
 * one thing (a hut: roof, inside, burnt …) and holds what they share. Variants take the object's
 * shared fields; the catalog shows an object once. Variant groups (from a pack import) become
 * objects. Pure: no I/O.
 */
import { readDocument, slugId, type ReadResult } from './documents';
import { AssetObjectSchema, OBJECT_VERSION, type AssetObject, type AssetSidecar } from './sidecar';

export interface ObjectFile {
  /** The object file, e.g. `library/assets/buildings/simple-hut.object.json`. */
  relPath: string;
  doc: AssetObject;
}

interface Item {
  relPath: string;
  asset: AssetSidecar;
}

/** The fields an object's variants share (E-31). */
export type SharedFields = Pick<AssetObject, 'assetKind' | 'subkind' | 'environments' | 'sizeCells' | 'collections' | 'favorite'>;

export function parseAssetObject(json: string): ReadResult<AssetObject> {
  return readDocument('object', AssetObjectSchema, json);
}

export function sharedOf(o: SharedFields): SharedFields {
  return {
    assetKind: o.assetKind,
    ...(o.subkind ? { subkind: o.subkind } : {}),
    environments: [...o.environments],
    collections: [...o.collections],
    favorite: o.favorite,
    ...(o.sizeCells ? { sizeCells: { ...o.sizeCells } } : {}),
  };
}

const fileOf = (relPath: string) => relPath.replace(/^library\//, '');

/** A free object file for `name` beside its main variant `main` (a library path, E-106). */
export function objectFileFor(name: string, main: string, taken: ReadonlySet<string>): string {
  const dir = main.slice(0, main.lastIndexOf('/'));
  const base = slugId(name, 'object');
  let p = `${dir}/${base}.object.json`;
  for (let i = 2; taken.has(p); i++) p = `${dir}/${base}-${i}.object.json`;
  return p;
}

/**
 * Objects for groups of two or more files that no object covers yet: named after the group, the
 * first file (by path) the main variant and the giver of the shared fields; variants named after
 * their assets.
 */
export function objectsFromGroups(items: readonly Item[], objects: readonly ObjectFile[]): AssetObject[] {
  const covered = new Set(objects.flatMap((o) => o.doc.variants.map((v) => `library/${v.file}`)));
  const groups = new Map<string, Item[]>();
  for (const it of items) {
    const g = it.asset.group;
    if (!g || covered.has(it.relPath)) continue;
    groups.set(g, [...(groups.get(g) ?? []), it]);
  }
  const out: AssetObject[] = [];
  for (const [name, members] of groups) {
    if (members.length < 2) continue;
    const sorted = [...members].sort((a, b) => a.relPath.localeCompare(b.relPath));
    const main = sorted[0]!;
    const first = main.asset;
    out.push({
      kind: 'object', schemaVersion: OBJECT_VERSION, name,
      ...sharedOf(first),
      main: fileOf(main.relPath),
      variants: sorted.map((m) => ({ file: fileOf(m.relPath), name: m.asset.name })),
    });
  }
  return out;
}

/** The items with their objects' shared fields (membership itself comes from the object files only). */
export function applyObjects<T extends Item>(items: readonly T[], objects: readonly ObjectFile[]): T[] {
  const of = new Map<string, AssetObject>();
  for (const o of objects) for (const v of o.doc.variants) of.set(`library/${v.file}`, o.doc);
  return items.map((it) => {
    const o = of.get(it.relPath);
    return o ? { ...it, asset: { ...it.asset, ...sharedOf(o), ...(o.subkind ? {} : { subkind: undefined }), ...(o.sizeCells ? {} : { sizeCells: undefined }) } } : it;
  });
}

/** One entry of the catalog: an object with its variants (main first), or a single asset. */
export interface CatalogEntry<T extends Item> {
  /** The object file, or the single asset's file. */
  key: string;
  name: string;
  object: ObjectFile | null;
  /** Never empty: the first is the main variant (the one shown and placed). */
  variants: [T, ...T[]];
}

/** The catalog: each object once (with the variants whose files exist), each other asset by itself; by name. */
export function catalogEntries<T extends Item>(items: readonly T[], objects: readonly ObjectFile[]): CatalogEntry<T>[] {
  const byPath = new Map(items.map((i) => [i.relPath, i]));
  const inObject = new Set<string>();
  const out: CatalogEntry<T>[] = [];
  for (const o of objects) {
    const variants = o.doc.variants.map((v) => byPath.get(`library/${v.file}`)).filter((v): v is T => !!v);
    for (const v of variants) inObject.add(v.relPath);
    const main = variants.findIndex((v) => v.relPath === `library/${o.doc.main}`);
    if (main > 0) variants.unshift(...variants.splice(main, 1));
    const [first, ...others] = variants;
    if (!first) continue;
    out.push({ key: o.relPath, name: o.doc.name, object: o, variants: [first, ...others] });
  }
  for (const it of items) if (!inObject.has(it.relPath)) out.push({ key: it.relPath, name: it.asset.name, object: null, variants: [it] });
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
}

/**
 * The variants a random placement chooses from (E-31, DC-115): those of the object `relPath`
 * belongs to that are no house's inside; an asset in no object is the only one.
 */
export function randomChoices(relPath: string, items: readonly Item[], objects: readonly ObjectFile[]): string[] {
  const o = objects.find((x) => x.doc.variants.some((v) => `library/${v.file}` === relPath));
  if (!o) return [relPath];
  const paths = o.doc.variants.map((v) => `library/${v.file}`);
  const mine = items.filter((i) => paths.includes(i.relPath));
  const insides = new Set(mine.flatMap((i) => (i.asset.interior ? [i.asset.interior.asset] : [])));
  const choice = mine.map((i) => i.relPath).filter((p) => !insides.has(p));
  return choice.length ? choice : [relPath];
}

/** How the placing mode places (E-31, DC-116). */
export interface PlaceOptions {
  /** A variant's path, or one at random each time. */
  variant: string | 'random';
  randomRotation: boolean;
  rotationStep: 'free' | 15 | 90;
  /** The turn when not random (degrees). */
  rotation: number;
  randomScale: boolean;
  /** Random size within 1 ± this (e.g. 0.1: 90–110 %). */
  scaleSpread: number;
  /** Mirrored at random, half of the time (the Stempel, E-96); else as `flip`. */
  randomFlip?: boolean;
  flip?: boolean;
}

/**
 * What the next click places: the variant (one of `choices` at random, or the one chosen), the
 * turn and the size – from `random` (0 ≤ x < 1), drawn in that order.
 */
export function rollPlacement(o: PlaceOptions, choices: readonly string[], random: () => number): { path: string; rotation: number; scale: number; flip: boolean } {
  const pick = <T,>(xs: readonly T[]) => xs[Math.min(xs.length - 1, Math.floor(random() * xs.length))];
  // Nothing to choose from: the variant as set (the caller's own file).
  const path = o.variant === 'random' ? (pick(choices) ?? o.variant) : o.variant;
  let rotation = o.rotation;
  if (o.randomRotation) {
    const step = o.rotationStep === 'free' ? 1 : o.rotationStep;
    rotation = Math.floor(random() * (360 / step)) * step;
  }
  const scale = o.randomScale ? Math.round((1 - o.scaleSpread + random() * 2 * o.scaleSpread) * 100) / 100 : 1;
  // Drawn last, so the rolls before stay as they were.
  const flip = o.randomFlip ? random() < 0.5 : !!o.flip;
  return { path, rotation, scale, flip };
}

/** No stroke places more than this at once (a long jump of the pointer). */
const MAX_STAMPS = 200;

/**
 * Where a Stempel stroke (E-96) places the next ones as the pointer goes from where the last one
 * stands (`last`) to `to`: every `spacing` px along the way; none while the spacing is not reached.
 */
export function stampSteps(last: { x: number; y: number }, to: { x: number; y: number }, spacing: number): { x: number; y: number }[] {
  const d = Math.hypot(to.x - last.x, to.y - last.y);
  if (spacing <= 0 || d < spacing) return [];
  const n = Math.min(MAX_STAMPS, Math.floor(d / spacing));
  const ux = (to.x - last.x) / d;
  const uy = (to.y - last.y) / d;
  return Array.from({ length: n }, (_, i) => ({ x: last.x + ux * spacing * (i + 1), y: last.y + uy * spacing * (i + 1) }));
}
