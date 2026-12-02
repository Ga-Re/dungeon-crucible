/**
 * Frames on their way to the table (DC-185). Most of a frame's weight is areas – what is explored,
 * seen and lit – and most of those are the same from one frame to the next. An area the table got
 * with the frame before goes as its key instead: a frame for a dragged figure is a few kilobytes
 * however much is explored.
 *
 * Both sides keep the same simple rule: known are the large areas of the last frame that arrived.
 * A frame naming an area the table does not have is dropped – the picture stays – and the whole
 * frame, which the DM's window sends every so often anyway, puts it right.
 *
 * Fail-closed as before: every area is validated when it arrives, the rest of the frame with every
 * frame; nothing is shown that was not validated.
 */
import { polygonKey } from './poly/key';
import { polygonSchema, type Polygon } from './poly/types';
import { MAX_FRAME_AGE_MS, PlayerFrameSchema, type FrameCheck, type PlayerFrame } from './projection';

/** Areas with fewer corners go whole every time: a key saves nothing. */
const MIN_CORNERS = 24;

const corners = (p: Polygon) => p.outer.length + p.holes.reduce((n, h) => n + h.length, 0);

/** An area on the wire: itself, or the key of one the table has. */
type WireArea = Polygon | string;

/** The lists of areas of a frame (or of what arrived as one), each with how to put another in its place. */
function areaLists(f: { fog: { open: unknown; clear: unknown }; lighting: { lit: unknown; glows: { area: unknown }[] } }): { get: () => unknown; set: (list: unknown[]) => void }[] {
  return [
    { get: () => f.fog.open, set: (l) => (f.fog.open = l) },
    { get: () => f.fog.clear, set: (l) => (f.fog.clear = l) },
    { get: () => f.lighting.lit, set: (l) => (f.lighting.lit = l) },
    ...f.lighting.glows.map((g) => ({ get: () => g.area, set: (l: unknown[]) => (g.area = l) })),
  ];
}

/** A frame's own shell – the frame, its fog and its lighting with its glows – so lists can be put in place without touching the frame given. */
function shell<T extends { fog: object; lighting: { glows: object[] } }>(f: T): T {
  return { ...f, fog: { ...f.fog }, lighting: { ...f.lighting, glows: f.lighting.glows.map((g) => ({ ...g })) } };
}

/**
 * `frame` as it goes out: areas the table has (`known`, by key) as their keys. Returns what the
 * table knows once it has this frame. `known` empty: the whole frame.
 */
export function packFrame(frame: PlayerFrame, known: ReadonlySet<string>): { wire: unknown; known: Set<string> } {
  const wire = shell(frame);
  const next = new Set<string>();
  for (const list of areaLists(wire)) {
    list.set(
      (list.get() as Polygon[]).map((p): WireArea => {
        if (corners(p) < MIN_CORNERS) return p;
        const key = polygonKey(p);
        // Also one that came earlier in this very frame (what is lit is listed per light and as a whole).
        const has = known.has(key) || next.has(key);
        next.add(key);
        return has ? key : p;
      }),
    );
  }
  return { wire, known: next };
}

export type WireCheck = FrameCheck | { ok: false; reason: 'unknown-area' };

/** The table's side: validates what arrives and puts the areas it has back in place of their keys. */
export function createFrameReceiver(): { receive(data: unknown, now: number, lastSeq: number): WireCheck; forget(): void } {
  let known = new Map<string, Polygon>();
  return {
    forget() {
      known = new Map();
    },
    receive(data, now, lastSeq) {
      const invalid: WireCheck = { ok: false, reason: 'invalid-frame' };
      const d = data as { fog?: { open?: unknown; clear?: unknown }; lighting?: { lit?: unknown; glows?: unknown } } | null;
      if (typeof d !== 'object' || d === null || typeof d.fog !== 'object' || d.fog === null || typeof d.lighting !== 'object' || d.lighting === null) return invalid;
      const glows = d.lighting.glows;
      if (!Array.isArray(glows) || glows.some((g) => typeof g !== 'object' || g === null)) return invalid;
      // The frame without its areas is validated as a frame; the areas one by one, those new.
      const bare = shell(d as { fog: { open: unknown; clear: unknown }; lighting: { lit: unknown; glows: { area: unknown }[] } });
      const next = new Map<string, Polygon>();
      const resolved: Polygon[][] = [];
      let missing = false;
      for (const list of areaLists(bare)) {
        const items = list.get();
        if (!Array.isArray(items)) return invalid;
        const areas: Polygon[] = [];
        for (const item of items as unknown[]) {
          if (typeof item === 'string') {
            const have = known.get(item) ?? next.get(item);
            if (!have) missing = true;
            else {
              areas.push(have);
              next.set(item, have);
            }
            continue;
          }
          const r = polygonSchema.safeParse(item);
          if (!r.success) return invalid;
          // Under the key of what arrived – worked out here, never taken from the message.
          if (corners(r.data) >= MIN_CORNERS) {
            const key = polygonKey(r.data);
            const have = known.get(key) ?? next.get(key);
            next.set(key, have ?? r.data);
            areas.push(have ?? r.data);
          } else areas.push(r.data);
        }
        resolved.push(areas);
        list.set([]);
      }
      const r = PlayerFrameSchema.safeParse(bare);
      if (!r.success) return invalid;
      const f = r.data;
      if (f.seq <= lastSeq) return { ok: false, reason: 'out-of-order' };
      if (now - f.issuedAt > MAX_FRAME_AGE_MS) return { ok: false, reason: 'stale' };
      // An area the table does not have: this frame cannot be shown; what it knows stays as it was.
      if (missing) return { ok: false, reason: 'unknown-area' };
      areaLists(f).forEach((list, i) => list.set(resolved[i]!));
      known = next;
      return { ok: true, frame: f };
    },
  };
}
