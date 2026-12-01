/**
 * Assets with variants (E-31, DC-112) as packages (E-106, DC-172): a folder `<asset>/` with
 * `asset.json` and the variants' files (and a sound of its own). The file holds the main variant's
 * values; every other variant only what it sets otherwise (`null`: it has none), so a change to the
 * main variant reaches the others where they keep its value. The catalog shows a package once.
 * Here a package is read into its variants (each a full asset) and written from them again. Pure.
 */
import { keepUnknown, readDocument, type ReadResult } from './documents';
import { AssetPackageSchema, AssetSidecarSchema, VARIANT_FIELDS, type AssetPackage, type AssetSidecar, type PackageVariant } from './sidecar';

/**
 * An asset with variants as the app holds it: its name, shared fields, main variant and variants by
 * their full paths (`library/assets/…`, or `pack:<Pack>/…` for a pack's picture, L-12).
 */
export interface AssetObject extends SharedFields {
  /** The package's own id (E-107). */
  id?: string;
  name: string;
  main: string;
  variants: { file: string; name: string }[];
}

export interface ObjectFile {
  /** The package's `asset.json`, e.g. `library/assets/objects/lighting/torch/asset.json`. */
  relPath: string;
  doc: AssetObject;
}

interface Item {
  relPath: string;
  asset: AssetSidecar;
}

/** The fields all variants of a package share (E-31). */
export type SharedFields = Pick<AssetSidecar, 'assetKind' | 'subkind' | 'environments' | 'sizeCells' | 'collections' | 'favorite'>;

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

const dirOf = (p: string) => p.slice(0, p.lastIndexOf('/'));
const baseOf = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** A file's name in a package's folder: no folder, no `.` or `..`. */
const isOwnName = (n: string) => n !== '' && n !== '.' && n !== '..' && !/[/\\]/.test(n);

/**
 * Its own files' names (a sound's `file`, an inside's name) as library paths in its folder `dir` – or,
 * with `toFile`, back to names: what lies in the folder is named by its name alone.
 */
function convertOwnFiles(json: unknown, dir: string, toFile: boolean): unknown {
  if (!isRecord(json)) return json;
  const one = (x: Record<string, unknown>): Record<string, unknown> => {
    const out = { ...x };
    const snd = out['sound'];
    if (isRecord(snd)) {
      if (!toFile && typeof snd['file'] === 'string' && isOwnName(snd['file'])) {
        const { file, ...rest } = snd;
        out['sound'] = { ...rest, sound: `${dir}/${file}` };
      } else if (toFile && typeof snd['sound'] === 'string' && dirOf(snd['sound']) === dir) {
        const { sound, ...rest } = snd;
        out['sound'] = { ...rest, file: baseOf(sound as string) };
      }
    }
    const inner = out['interior'];
    if (isRecord(inner) && typeof inner['asset'] === 'string') {
      const a = inner['asset'];
      if (!toFile && isOwnName(a)) out['interior'] = { ...inner, asset: `${dir}/${a}` };
      else if (toFile && dirOf(a) === dir) out['interior'] = { ...inner, asset: baseOf(a) };
    }
    return out;
  };
  const top = one(json);
  if (Array.isArray(top['variants'])) top['variants'] = top['variants'].map((v) => (isRecord(v) ? one(v) : v));
  return top;
}

/** `asset.json` at `relPath` (its references already paths): its own files as library paths, then checked by the file rules. */
export function parseAssetPackage(relPath: string, json: string): ReadResult<AssetPackage> {
  let text = json;
  try {
    text = JSON.stringify(convertOwnFiles(JSON.parse(json), dirOf(relPath), false));
  } catch {
    /* not JSON: said by the reader */
  }
  return readDocument('asset', AssetPackageSchema, text);
}

/** Package `doc` with the unknown fields of what was read (`raw`) kept: what the app holds after writing it. */
export function withUnknown(doc: AssetPackage, raw: Record<string, unknown>): Record<string, unknown> {
  // A variant read without an id (written by hand) is found by its file: its unknown fields survive too.
  const ids = new Map(doc.variants.map((v) => [v.file, v.id]));
  const rawVariants = Array.isArray(raw['variants']) ? raw['variants'].map((v) => (isRecord(v) && !v['id'] && typeof v['file'] === 'string' && ids.get(v['file']) ? { ...v, id: ids.get(v['file']) } : v)) : raw['variants'];
  return keepUnknown(AssetPackageSchema, { ...raw, variants: rawVariants }, AssetPackageSchema.parse(doc)) as Record<string, unknown>;
}

/** The package's file as written from `merged` (see `withUnknown`): its own files named by their names. */
export function packageFileJson(relPath: string, merged: Record<string, unknown>): Record<string, unknown> {
  return convertOwnFiles(merged, dirOf(relPath), true) as Record<string, unknown>;
}

/** The package's values every variant starts from: the file without its name, id, main and variants. */
function packageBase(doc: AssetPackage): Record<string, unknown> {
  const { name: _n, id: _i, main: _m, variants: _v, ...base } = doc;
  return base;
}

/** Each variant of package `relPath` as a full asset: the package's values, its own name and id and what it sets. */
export function packageVariants(relPath: string, doc: AssetPackage): Item[] {
  const dir = dirOf(relPath);
  const base = packageBase(doc);
  return doc.variants.map((v) => {
    const asset: Record<string, unknown> = { ...base, name: v.name, ...(v.id ? { id: v.id } : {}) };
    for (const k of VARIANT_FIELDS) {
      if (!(k in v) || v[k] === undefined) continue;
      if (v[k] === null) delete asset[k];
      else asset[k] = v[k];
    }
    return { relPath: variantPath(dir, v.file), asset: AssetSidecarSchema.parse(asset) };
  });
}

/** The package as the app holds it: name, shared fields, main variant and variants by library path. */
export function packageObject(relPath: string, doc: AssetPackage): AssetObject {
  const dir = dirOf(relPath);
  return {
    ...(doc.id ? { id: doc.id } : {}),
    name: doc.name,
    ...sharedOf(doc),
    main: variantPath(dir, doc.main),
    variants: doc.variants.map((v) => ({ file: variantPath(dir, v.file), name: v.name })),
  };
}

/** A variant's full path: a file of the package's folder `dir`, or a pack's picture (`pack:…`, L-12) as it is. */
export function variantPath(dir: string, file: string): string {
  return file.startsWith('pack:') ? file : `${dir}/${file}`;
}

/** A variant's name in the package's file: its file's name in the folder, or a pack's picture as it is. */
const variantFile = (relPath: string) => (relPath.startsWith('pack:') ? relPath : baseOf(relPath));

/**
 * A package from its variants `members` (full assets, each with its id; in their order): the main
 * variant's values are the package's, every other variant keeps only what differs (`null`: it has
 * none). The package's name and shared fields are `object`'s, a variant's name its own. The main
 * variant is `object`'s, even when its file is missing (it is among `members` as its file said).
 */
export function packageOf(object: AssetObject, members: readonly Item[]): AssetPackage {
  const main = members.find((m) => m.relPath === object.main) ?? members[0];
  if (!main) throw new Error('A package needs a variant');
  const { kind: _k, schemaVersion: _s, id: _i, name: _n, group: _g, subkind: _sk, sizeCells: _sc, ...values } = main.asset;
  const top = { ...values, ...sharedOf(object) } as Record<string, unknown>;
  const variants: PackageVariant[] = members.map((m) => {
    const v: Record<string, unknown> = { file: variantFile(m.relPath), name: m.asset.name, ...(m.asset.id ? { id: m.asset.id } : {}) };
    if (m !== main) {
      for (const k of VARIANT_FIELDS) {
        const mine = (m.asset as Record<string, unknown>)[k];
        if (!same(mine, top[k])) v[k] = mine === undefined ? null : mine;
      }
    }
    return v as PackageVariant;
  });
  return AssetPackageSchema.parse({
    kind: 'asset', schemaVersion: main.asset.schemaVersion, ...(object.id ? { id: object.id } : {}), name: object.name,
    ...top, main: variantFile(main.relPath), variants,
  });
}

/**
 * The other variants once the main variant changed from `before` to `after`: what they took from it
 * (the same value) follows; what they set themselves stays.
 */
export function followMain<T extends Item>(others: readonly T[], before: AssetSidecar, after: AssetSidecar): T[] {
  return others.map((o) => {
    const asset: Record<string, unknown> = { ...o.asset };
    for (const k of VARIANT_FIELDS) {
      if (!same(asset[k], (before as Record<string, unknown>)[k])) continue;
      const v = (after as Record<string, unknown>)[k];
      if (v === undefined) delete asset[k];
      else asset[k] = v;
    }
    return { ...o, asset: asset as AssetSidecar };
  });
}

/** Groups of two or more single assets (`group`, from a pack import) that become packages: name and members by path. */
export function groupsOf(items: readonly Item[]): { name: string; members: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const it of items) if (it.asset.group) groups.set(it.asset.group, [...(groups.get(it.asset.group) ?? []), it.relPath]);
  return [...groups].filter(([, m]) => m.length > 1).map(([name, m]) => ({ name, members: [...m].sort((a, b) => a.localeCompare(b)) }));
}

/** The items with their packages' shared fields. */
export function applyObjects<T extends Item>(items: readonly T[], objects: readonly ObjectFile[]): T[] {
  const of = new Map<string, AssetObject>();
  for (const o of objects) for (const v of o.doc.variants) of.set(v.file, o.doc);
  return items.map((it) => {
    const o = of.get(it.relPath);
    return o ? { ...it, asset: { ...it.asset, ...sharedOf(o), ...(o.subkind ? {} : { subkind: undefined }), ...(o.sizeCells ? {} : { sizeCells: undefined }) } } : it;
  });
}

/** One entry of the catalog: a package with its variants (main first), or a single asset. */
export interface CatalogEntry<T extends Item> {
  /** The package's `asset.json`, or the single asset's file. */
  key: string;
  name: string;
  object: ObjectFile | null;
  /** Never empty: the first is the main variant (the one shown and placed). */
  variants: [T, ...T[]];
}

/** The catalog: each package once (with the variants whose files exist), each other asset by itself; by name. */
export function catalogEntries<T extends Item>(items: readonly T[], objects: readonly ObjectFile[]): CatalogEntry<T>[] {
  const byPath = new Map(items.map((i) => [i.relPath, i]));
  const inObject = new Set<string>();
  const out: CatalogEntry<T>[] = [];
  for (const o of objects) {
    const variants = o.doc.variants.map((v) => byPath.get(v.file)).filter((v): v is T => !!v);
    for (const v of variants) inObject.add(v.relPath);
    const main = variants.findIndex((v) => v.relPath === o.doc.main);
    if (main > 0) variants.unshift(...variants.splice(main, 1));
    const [first, ...others] = variants;
    if (!first) continue;
    out.push({ key: o.relPath, name: o.doc.name, object: o, variants: [first, ...others] });
  }
  for (const it of items) if (!inObject.has(it.relPath)) out.push({ key: it.relPath, name: it.asset.name, object: null, variants: [it] });
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
}

/**
 * The variants a random placement chooses from (E-31, DC-115): those of the package `relPath`
 * belongs to that are no house's inside; an asset in no package is the only one.
 */
export function randomChoices(relPath: string, items: readonly Item[], objects: readonly ObjectFile[]): string[] {
  const o = objects.find((x) => x.doc.variants.some((v) => v.file === relPath));
  if (!o) return [relPath];
  const paths = o.doc.variants.map((v) => v.file);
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
