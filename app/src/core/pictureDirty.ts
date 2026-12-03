/**
 * What of a storey's picture must be painted again (DC-152): the picture is painted in tiles, and a
 * change of one element only needs the tiles it lies in – on a large map that is a few of dozens.
 * Two states of what the picture shows are compared element by element; where an element was and
 * where it is now is painted again, with a margin for what reaches beyond its outline (wall bodies,
 * shadows, soft edges). Whatever cannot be placed means the whole picture. Pure.
 */

export interface DirtyRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A grid of values stretched over the whole map (painted ground, a cave's mask): compared value by value. */
export interface PictureRaster {
  readonly width: number;
  readonly height: number;
  /** `channels` values for each of `width` × `height` places. */
  readonly data: ArrayLike<number>;
  readonly channels: number;
}

/** What a picture shows, as far as painting it again is concerned. */
export interface PictureParts {
  /** What changes the whole picture: its size, the textures of the ground, a cave's look. */
  readonly base: string;
  /** The elements, a list for each kind; an element whose `wall` names another lies where that one lies. */
  readonly lists: readonly (readonly { readonly id: string }[])[];
  readonly rasters: readonly (PictureRaster | null)[];
  /** Map px an element may reach beyond its points. */
  readonly margin: number;
  readonly mapWidth: number;
  readonly mapHeight: number;
}

type Box = { x1: number; y1: number; x2: number; y2: number };

const isPoint = (v: unknown): v is { x: number; y: number } => typeof v === 'object' && v !== null && typeof (v as { x?: unknown }).x === 'number' && typeof (v as { y?: unknown }).y === 'number';
const isPair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && typeof v[0] === 'number' && typeof v[1] === 'number';

/** The box round every point of `el` (`{x, y}` objects and `[x, y]` pairs, however deep); null: it has none. */
function boundsOf(el: unknown): Box | null {
  let box: Box | null = null;
  let bends = false;
  const add = (x: number, y: number) => {
    box = box ? { x1: Math.min(box.x1, x), y1: Math.min(box.y1, y), x2: Math.max(box.x2, x), y2: Math.max(box.y2, y) } : { x1: x, y1: y, x2: x, y2: y };
  };
  const walk = (v: unknown): void => {
    if (isPair(v)) add(v[0], v[1]);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (typeof v === 'object' && v !== null) {
      if (isPoint(v)) add(v.x, v.y);
      if (typeof (v as { bend?: unknown }).bend === 'number') bends = true;
      for (const inner of Object.values(v)) if (typeof inner === 'object') walk(inner);
    }
  };
  walk(el);
  const b = box as Box | null;
  if (!b || !bends) return b;
  // A bent section bulges beyond its points: at most half as far as the element is wide.
  const bulge = Math.max(b.x2 - b.x1, b.y2 - b.y1) / 2;
  return { x1: b.x1 - bulge, y1: b.y1 - bulge, x2: b.x2 + bulge, y2: b.y2 + bulge };
}

/** Where rasters `a` and `b` differ, in map px; 'same', or 'all' when they cannot be compared. */
function rasterChange(a: PictureRaster | null | undefined, b: PictureRaster | null | undefined, mapWidth: number, mapHeight: number): Box | 'same' | 'all' {
  if (!a && !b) return 'same';
  if (!a || !b || a.width !== b.width || a.height !== b.height || a.channels !== b.channels || a.data.length !== b.data.length) return 'all';
  if (a.data === b.data) return 'same';
  const { width, height, channels } = a;
  let x1 = width;
  let y1 = height;
  let x2 = -1;
  let y2 = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width * channels;
    let first = -1;
    let last = -1;
    for (let i = 0; i < width * channels; i++) {
      if (a.data[row + i] !== b.data[row + i]) {
        if (first < 0) first = i;
        last = i;
      }
    }
    if (first < 0) continue;
    y1 = Math.min(y1, y);
    y2 = y;
    x1 = Math.min(x1, Math.floor(first / channels));
    x2 = Math.max(x2, Math.floor(last / channels));
  }
  if (x2 < 0) return 'same';
  const sx = mapWidth / width;
  const sy = mapHeight / height;
  // A texel more on each side: values are blended with their neighbours.
  return { x1: (x1 - 1) * sx, y1: (y1 - 1) * sy, x2: (x2 + 2) * sx, y2: (y2 + 2) * sy };
}

/**
 * What of the picture showing `before` must be painted again to show `after`: 'all', or boxes in map
 * px (none: nothing changed). Elements are told apart by their id; the same object is unchanged.
 */
export function pictureDirty(before: PictureParts, after: PictureParts): 'all' | DirtyRect[] {
  if (before.base !== after.base || before.mapWidth !== after.mapWidth || before.mapHeight !== after.mapHeight || before.lists.length !== after.lists.length || before.rasters.length !== after.rasters.length) return 'all';
  const margin = Math.max(before.margin, after.margin);
  const boxes: Box[] = [];
  // Where the element an opening lies in is, before and after.
  const byId = new Map<string, unknown[]>();
  for (const list of [...before.lists, ...after.lists]) for (const el of list) byId.set(el.id, [...(byId.get(el.id) ?? []), el]);
  const place = (el: unknown): boolean => {
    const own = boundsOf(el);
    if (own) {
      boxes.push(own);
      return true;
    }
    const wall = (el as { wall?: unknown }).wall;
    const hosts = typeof wall === 'string' ? (byId.get(wall) ?? []) : [];
    const found = hosts.map(boundsOf).filter((b): b is Box => b !== null);
    boxes.push(...found);
    return found.length > 0;
  };
  for (let k = 0; k < after.lists.length; k++) {
    const was = before.lists[k]!;
    const now = after.lists[k]!;
    if (was === now) continue;
    const old = new Map(was.map((el) => [el.id, el]));
    if (old.size !== was.length) return 'all';
    const kept: string[] = [];
    const seen = new Set<string>();
    for (const el of now) {
      if (seen.has(el.id)) return 'all';
      seen.add(el.id);
      const prev = old.get(el.id);
      if (prev) kept.push(el.id);
      if (prev === el || (prev && JSON.stringify(prev) === JSON.stringify(el))) continue;
      if (!place(el) || (prev && !place(prev))) return 'all';
    }
    for (const el of was) if (!seen.has(el.id) && !place(el)) return 'all';
    // What stayed in another order lies over each other differently: anywhere.
    const order = was.filter((el) => seen.has(el.id)).map((el) => el.id);
    if (order.some((id, i) => id !== kept[i])) return 'all';
  }
  for (let k = 0; k < after.rasters.length; k++) {
    const change = rasterChange(before.rasters[k], after.rasters[k], after.mapWidth, after.mapHeight);
    if (change === 'all') return 'all';
    if (change !== 'same') boxes.push(change);
  }
  const once = new Map(boxes.map((b) => [`${b.x1},${b.y1},${b.x2},${b.y2}`, b]));
  return [...once.values()].map((b) => ({ x: b.x1 - margin, y: b.y1 - margin, width: b.x2 - b.x1 + 2 * margin, height: b.y2 - b.y1 + 2 * margin }));
}

/**
 * The tiles of a picture `width` × `height` px (tiles of `tile` px, the last ones smaller) that `dirty`
 * – boxes in map px, `scale` picture px each – touches: their corners in picture px.
 */
export function dirtyTiles(dirty: readonly DirtyRect[], scale: number, width: number, height: number, tile: number): { x: number; y: number }[] {
  const hit = new Set<number>();
  const cols = Math.ceil(width / tile);
  const rows = Math.ceil(height / tile);
  for (const d of dirty) {
    const c1 = Math.max(0, Math.floor((d.x * scale) / tile));
    const c2 = Math.min(cols - 1, Math.floor(((d.x + d.width) * scale) / tile));
    const r1 = Math.max(0, Math.floor((d.y * scale) / tile));
    const r2 = Math.min(rows - 1, Math.floor(((d.y + d.height) * scale) / tile));
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) hit.add(r * cols + c);
  }
  return [...hit].sort((a, b) => a - b).map((i) => ({ x: (i % cols) * tile, y: Math.floor(i / cols) * tile }));
}
