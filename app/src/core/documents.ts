/**
 * File rules for every JSON document (campaign, map sidecar, scene, creature, …):
 *
 * - `schemaVersion`: a document from a newer app version is refused (read, but never written
 *   back, so its data survives); older ones are migrated step by step before validation.
 * - Unknown fields survive a round trip: the app validates with strict schemas (which drop them)
 *   and, when writing, merges the new content into what was read (`keepUnknown`). Lists of
 *   elements with an `id` (walls, areas, tokens …) are matched by id, so their unknown fields
 *   survive too.
 * - Ids are lowercase (`a–z`, digits, `-`, `_`): they appear in file names, and macOS and Windows
 *   treat `Scene-1` and `scene-1` as one file. New ids are random, never reused.
 *
 * Pure: no I/O, randomness injected.
 */
import { z } from 'zod';
import { migrateArea, migrateAreaOverride } from './areas';
import { migrateMapTo19, migrateSceneTo16 } from './storeyMigration';

export type DocumentKind = 'campaign' | 'map' | 'scene' | 'creature' | 'asset' | 'object' | 'session';

/** Current version of each document kind. */
export const DOCUMENT_VERSIONS: Record<DocumentKind, number> = {
  campaign: 1,
  map: 19,
  scene: 16,
  creature: 1,
  asset: 4,
  object: 1,
  session: 1,
};

type Raw = Record<string, unknown>;

/**
 * Fields E-57/E-80 retired: deleted from maps (version 14) and from scenes' own drawings (version 13).
 * They are also dropped whenever such a document is read, so a file written while the app still
 * wrote them never keeps them as unknown fields.
 */
const RETIRED_OF_MAPS = ['masonry', 'masonryDoors', 'cliffs', 'waters', 'floors', 'rooms', 'autoShore', 'autoGrowth', 'generated'];
const RETIRED_OF_SCENE_DRAWINGS = ['masonry', 'masonryDoors', 'cliffs', 'waters', 'floors'];

function omit(doc: Raw, keys: readonly string[]): Raw {
  return Object.fromEntries(Object.entries(doc).filter(([k]) => !keys.includes(k)));
}

/** A scene with `keys` taken out of its own drawing, in the play state and the start. */
function omitFromSceneDrawings(doc: Raw, keys: readonly string[]): Raw {
  const out: Raw = { ...doc };
  if (isRecord(doc['drawing'])) out['drawing'] = omit(doc['drawing'], keys);
  const start = doc['start'];
  if (isRecord(start) && isRecord(start['drawing'])) out['start'] = { ...start, drawing: omit(start['drawing'], keys) };
  return out;
}

/** A document of the current version without the retired fields of its kind. */
function withoutRetired(kind: DocumentKind, doc: Raw): Raw {
  if (kind === 'map') return omit(doc, RETIRED_OF_MAPS);
  if (kind === 'scene') return omitFromSceneDrawings(doc, RETIRED_OF_SCENE_DRAWINGS);
  return doc;
}

/** Migrations per kind: `[n]` turns a version-n document into version n+1. */
export const MIGRATIONS: Record<DocumentKind, Record<number, (doc: Raw) => Raw>> = {
  campaign: {},
  // Areas: rectangle and kind → polygons and "secret" (DC-013).
  map: {
    1: (doc) => ({ ...doc, ...(Array.isArray(doc['zones']) ? { zones: doc['zones'].map(migrateArea) } : {}) }),
    // Version 3 adds cliffs (DC-014): nothing to change, older apps just must not write such files.
    2: (doc) => doc,
    // Version 4 adds layers (E-28): everything stays on the base layer.
    3: (doc) => doc,
    // Version 5 lets a placed house trigger its interior differently (E-29): none yet.
    4: (doc) => doc,
    // Version 6 adds drawn walls, their doors and a drawn map's origin (E-33): none yet.
    5: (doc) => doc,
    // Version 7 adds the optional decay per drawn wall and cliff (DC-119b): nothing to change.
    6: (doc) => doc,
    // Version 8 adds solid rock beside closed walls (DC-119f): nothing to change.
    7: (doc) => doc,
    // Version 9 adds sound sources and the map's sound (E-37): none yet.
    8: (doc) => doc,
    // Version 10 adds the scene transition (E-38): none yet, the default applies.
    9: (doc) => doc,
    // Version 11 adds turning, cutting and adjusting the picture (E-42) and variants (E-41): none yet.
    10: (doc) => doc,
    // Version 12 adds stairs between storeys (E-44): none yet.
    11: (doc) => doc,
    // Version 13 adds parametric rooms (E-45): none yet.
    12: (doc) => doc,
    // Version 14, the procedural Map Forge (E-46 ff.), adds optional intent fields (none yet) and
    // deletes the old drawing, its automatic details and the old generator's note – without a backup (E-57).
    13: (doc) => omit(doc, RETIRED_OF_MAPS),
    // Version 15 adds the cliff band's width per map (E-87): none yet, the default applies.
    14: (doc) => doc,
    // Version 16 adds the look of solid rock per map (E-92): none yet, rock seen from above.
    15: (doc) => doc,
    // Version 17 adds arrows for the flow of water (E-93): none yet, water flows by the slope.
    16: (doc) => doc,
    // Version 18 adds density by group and areas rolled anew (E-94): none yet, the rules as they are.
    17: (doc) => doc,
    // Version 19 (E-102): storeys; walls as lines, doors and windows as openings, cliffs as paths.
    18: migrateMapTo19,
  },
  // The same for the scene's own areas and its overrides of map areas.
  scene: {
    1: (doc) => {
      const out: Raw = { ...doc };
      const overrides = doc['overrides'];
      if (isRecord(overrides)) out['overrides'] = Object.fromEntries(Object.entries(overrides).map(([k, v]) => [k, migrateAreaOverride(v)]));
      const added = doc['added'];
      if (isRecord(added) && Array.isArray(added['zones'])) out['added'] = { ...added, zones: added['zones'].map(migrateArea) };
      return out;
    },
    2: (doc) => doc,
    // Version 4: hiding is state of the start and of the play state (DC-103), no longer an override.
    3: (doc) => {
      const overrides = isRecord(doc['overrides']) ? doc['overrides'] : {};
      const hidden = Object.keys(overrides).filter((k) => isRecord(overrides[k]) && overrides[k]['hidden'] === true);
      const out: Raw = { ...doc, overrides: Object.fromEntries(Object.entries(overrides).filter(([k]) => !hidden.includes(k))), hidden };
      if (isRecord(doc['start'])) out['start'] = { ...doc['start'], hidden };
      return out;
    },
    // Version 5 adds scene-own assets and effect states (DC-110): nothing to change.
    4: (doc) => doc,
    // Version 6 adds the layers switched in a scene (E-28): none yet.
    5: (doc) => doc,
    // Version 7 adds the houses showing their interior (E-29): none yet.
    6: (doc) => doc,
    // Version 8 adds the scene's own drawing (DC-107c): none yet.
    7: (doc) => doc,
    // Version 9 adds the optional decay per drawn wall and cliff (DC-119b): nothing to change.
    8: (doc) => doc,
    // Version 10 adds solid rock beside closed walls (DC-119f): nothing to change.
    9: (doc) => doc,
    // Version 11 adds the scene's own sound sources (E-37): none yet.
    10: (doc) => doc,
    // Version 12 adds the map variant a scene shows (E-41): none yet, the map's own picture.
    11: (doc) => doc,
    // Version 13 (E-57): a scene's own drawing goes like the map's, and with it what it hid of the
    // map's drawing (only drawn elements, all gone). It may have paths now (E-59): none yet.
    12: (doc) => omitFromSceneDrawings(doc, [...RETIRED_OF_SCENE_DRAWINGS, 'hidden']),
    // Version 14 (E-92, A.8) adds where stairs lead on to another scene: nowhere yet.
    13: (doc) => doc,
    // Version 15 (E-97) adds a scene's own mood: none yet, the map's counts.
    14: (doc) => doc,
    // Version 16 (E-102): fog, start fog and own elements per storey, figures with their storey.
    15: migrateSceneTo16,
  },
  creature: {},
  // The first asset format (variants with props, never used by files) → E-27 (DC-040).
  asset: {
    1: (doc) => {
      const { assetType, variants: _v, blocksSight: _b, ...rest } = doc;
      return { ...rest, assetKind: 'prop', ...(typeof assetType === 'string' ? { subkind: assetType } : {}) };
    },
    // Version 3 adds the anchor, door and interior (E-29): none yet.
    2: (doc) => doc,
    // Version 4 adds footprint, terrain, sound, shadow, tint, placeOn and requires (E-96): none yet.
    3: (doc) => doc,
  },
  object: {},
  session: {},
};

export const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export const idSchema = z.string().regex(ID_PATTERN, 'id must be lowercase letters, digits, - or _');

export type ReadResult<T> =
  | { ok: true; value: T; raw: Raw }
  | { ok: false; reason: 'json' | 'invalid'; errors: string[] }
  /** Written by a newer app version: shown read-only or not at all, never overwritten. */
  | { ok: false; reason: 'newer'; version: number; errors: string[] };

function isRecord(x: unknown): x is Raw {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

/** Reads a document: parse, check its version, migrate, validate. */
export function readDocument<T>(
  kind: DocumentKind,
  schema: z.ZodType<T>,
  json: string,
  versions: Record<DocumentKind, number> = DOCUMENT_VERSIONS,
  migrations: Record<DocumentKind, Record<number, (doc: Raw) => Raw>> = MIGRATIONS,
): ReadResult<T> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, reason: 'json', errors: ['not valid JSON'] };
  }
  if (!isRecord(parsed)) return { ok: false, reason: 'invalid', errors: ['(root): expected an object'] };
  const current = versions[kind];
  let version = typeof parsed['schemaVersion'] === 'number' ? parsed['schemaVersion'] : 1;
  if (!Number.isInteger(version) || version < 1) return { ok: false, reason: 'invalid', errors: ['schemaVersion: not a version'] };
  if (version > current) return { ok: false, reason: 'newer', version, errors: [`schemaVersion ${version} is newer than this app (${current})`] };
  let raw: Raw = parsed;
  while (version < current) {
    const step = migrations[kind][version];
    if (!step) return { ok: false, reason: 'invalid', errors: [`no migration from version ${version}`] };
    raw = { ...step(raw), schemaVersion: version + 1 };
    version++;
  }
  raw = withoutRetired(kind, raw);
  const r = schema.safeParse(raw);
  if (!r.success) return { ok: false, reason: 'invalid', errors: r.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) };
  return { ok: true, value: r.data, raw };
}

/* ---------------------------------------------------------------- unknown fields */

/** Peels optional/default/nullable/readonly wrappers and a `preprocess` step off a schema. */
function unwrap(schema: z.ZodType): z.ZodType {
  let s = schema;
  for (let i = 0; i < 10; i++) {
    const def = (s as unknown as { _zod?: { def?: { type?: string; innerType?: z.ZodType; out?: z.ZodType } } })._zod?.def;
    if (def && (def.type === 'optional' || def.type === 'default' || def.type === 'nullable' || def.type === 'readonly' || def.type === 'prefault' || def.type === 'nonoptional' || def.type === 'catch') && def.innerType) {
      s = def.innerType;
    } else if (def?.type === 'pipe' && def.out) {
      s = def.out;
    } else break;
  }
  return s;
}

/**
 * `next` (what the app writes now) with everything `original` (what was read) had that the
 * schema does not know. Known fields always come from `next` – also when `next` leaves them out,
 * so a field the app cleared stays cleared.
 */
export function keepUnknown(schema: z.ZodType, original: unknown, next: unknown): unknown {
  const s = unwrap(schema);
  if (s instanceof z.ZodObject && isRecord(original) && isRecord(next)) {
    const shape = s.shape as Record<string, z.ZodType>;
    const out: Raw = {};
    for (const [k, v] of Object.entries(next)) out[k] = k in shape ? keepUnknown(shape[k]!, original[k], v) : v;
    for (const [k, v] of Object.entries(original)) if (!(k in shape) && !(k in out)) out[k] = v;
    return out;
  }
  // A record (e.g. a scene's own elements per storey): its entries matched by key.
  if (s instanceof z.ZodRecord && isRecord(original) && isRecord(next)) {
    const value = (s as unknown as { _zod: { def: { valueType: z.ZodType } } })._zod.def.valueType;
    return Object.fromEntries(Object.entries(next).map(([k, v]) => [k, keepUnknown(value, original[k], v)]));
  }
  if (s instanceof z.ZodArray && Array.isArray(original) && Array.isArray(next)) {
    const element = s.element as z.ZodType;
    const byId = new Map<unknown, unknown>();
    for (const o of original) if (isRecord(o) && typeof o['id'] === 'string') byId.set(o['id'], o);
    return next.map((n) => (isRecord(n) && typeof n['id'] === 'string' && byId.has(n['id']) ? keepUnknown(element, byId.get(n['id']), n) : n));
  }
  return next;
}

/* ---------------------------------------------------------------- ids */

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/**
 * A new random id `<prefix>-<8 characters>` that `taken` does not hold. `random` returns
 * numbers in [0, 1) (injected for tests).
 */
export function newId(prefix: string, taken: (id: string) => boolean, random: () => number = Math.random): string {
  for (;;) {
    let tail = '';
    for (let i = 0; i < 8; i++) tail += ALPHABET[Math.floor(random() * ALPHABET.length) % ALPHABET.length];
    const id = `${prefix}-${tail}`;
    if (!taken(id)) return id;
  }
}

/** A name as an id / file name part: lowercase, `-` between words. */
export function slugId(name: string, fallback = 'item'): string {
  const s = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return s || fallback;
}
