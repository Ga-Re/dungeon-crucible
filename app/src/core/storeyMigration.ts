/**
 * Map files version 18 → 19 and scene files 15 → 16 (E-102, docs/KARTENEDITOR-DATEIEN.md §6):
 * everything built or placed moves into a first storey; walls become lines of points, doors,
 * secret doors and windows free-standing openings, cliffs paths – each keeps its id, so the
 * scenes' states by id stay valid. Works on raw documents (before validation). Pure.
 */

type Raw = Record<string, unknown>;

/** The storey every file from before storeys gets. */
export const FIRST_STOREY = { id: 'eg', name: 'Erdgeschoss' } as const;

/** Fields of a version-18 map that move into its first storey. */
const MOVED = ['resource', 'isVideo', 'walls', 'zones', 'pois', 'lights', 'sounds', 'assets', 'startFog'] as const;

function isRecord(x: unknown): x is Raw {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** A wall segment of version 18 as a line, an opening or a path of version 19. */
function migrateSegment(w: Raw): { line?: Raw; opening?: Raw; path?: Raw } {
  const { kind, x1, y1, x2, y2, open, ...rest } = w;
  const from = { x: x1, y: y1 };
  const to = { x: x2, y: y2 };
  if (kind === 'door' || kind === 'secret-door' || kind === 'window') {
    return { opening: { ...rest, kind, look: null, from, to, ...(open === undefined ? {} : { open }) } };
  }
  if (kind === 'cliff') return { path: { ...rest, kind: 'cliff', texture: null, points: [from, to] } };
  return { line: { ...rest, style: null, sight: 'block', points: [from, to] } };
}

/** A version-18 map document as version 19 (its `schemaVersion` is set by the caller). */
export function migrateMapTo19(doc: Raw): Raw {
  const walls: Raw[] = [];
  const openings: Raw[] = [];
  const paths: Raw[] = [];
  for (const w of list(doc['walls'])) {
    // Not an element: left in, so the file fails validation as it did before.
    if (!isRecord(w)) {
      walls.push(w as Raw);
      continue;
    }
    const m = migrateSegment(w);
    if (m.line) walls.push(m.line);
    if (m.opening) openings.push(m.opening);
    if (m.path) paths.push(m.path);
  }
  const resource = doc['resource'];
  const storey: Raw = {
    ...FIRST_STOREY,
    ground: {
      ...(typeof resource === 'string' && resource ? { media: { resource, isVideo: doc['isVideo'] === true } } : {}),
      slots: [],
      blend: 'organic',
    },
    patterns: [],
    walls,
    openings,
    paths,
    zones: list(doc['zones']),
    pois: list(doc['pois']),
    lights: list(doc['lights']),
    sounds: list(doc['sounds']),
    assets: list(doc['assets']),
    ...(isRecord(doc['startFog']) ? { startFog: doc['startFog'] } : {}),
  };
  const out: Raw = Object.fromEntries(Object.entries(doc).filter(([k]) => !(MOVED as readonly string[]).includes(k) && k !== 'storeys'));
  // The storeys of the old Map Forge (E-40), kept since E-99 as an unknown field: kept under another name.
  if (doc['storeys'] !== undefined) out['legacyStoreys'] = doc['storeys'];
  return { ...out, storeys: [storey] };
}

/** A version-15 scene document as version 16: its fog and its figures on the first storey. */
export function migrateSceneTo16(doc: Raw): Raw {
  // The TV storey of the old Map Forge (E-40) must not choose a storey now: kept under another name.
  const { fog, added, tvStorey, ...rest } = doc;
  const onFirst = (t: unknown) => (isRecord(t) && t['storey'] === undefined ? { ...t, storey: FIRST_STOREY.id } : t);
  const out: Raw = { ...rest, ...(tvStorey === undefined ? {} : { legacyTvStorey: tvStorey }), fogs: isRecord(fog) ? { [FIRST_STOREY.id]: fog } : {}, tokens: list(doc['tokens']).map(onFirst) };
  if (isRecord(added)) out['added'] = { [FIRST_STOREY.id]: added };
  const start = doc['start'];
  if (isRecord(start)) {
    const { fog: startFog, tvStorey: startTv, ...startRest } = start;
    out['start'] = { ...startRest, ...(startTv === undefined ? {} : { legacyTvStorey: startTv }), fogs: isRecord(startFog) ? { [FIRST_STOREY.id]: startFog } : {}, tokens: list(start['tokens']).map(onFirst) };
  }
  return out;
}
