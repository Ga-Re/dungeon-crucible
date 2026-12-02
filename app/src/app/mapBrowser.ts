/**
 * The Map Forge's browser (DC-177, E-110): what lies on the map, by storey and kind – buildings,
 * walls, openings, roofs, patterns, paths, water, assets, lights, sounds, areas, transitions. A click
 * shows the element's storey, chooses the element and brings it into view; pointing at one marks it
 * on the map.
 */
import { footprintOf } from '../core/placement';
import type { Point } from '../core/geometry';
import type { Polygon } from '../core/poly/types';
import { roofOutline } from '../core/roofs';
import type { Storey } from '../core/sidecar';
import { frameOf } from './shapeSelection';
import { pathMiddle } from '../core/pathLines';
import { wallMiddle, wallThickness } from '../core/wallLines';
import { emit, selectLight, selectPlacedAsset, selectShape, selectSound, selectWallChain, selectZone, setTool, state } from './store';

export type BrowserKind = 'building' | 'wall' | 'opening' | 'roof' | 'pattern' | 'path' | 'water' | 'asset' | 'light' | 'sound' | 'zone' | 'transition';

/** The kinds in the order the browser lists them (E-110). */
export const BROWSER_KINDS: readonly BrowserKind[] = ['building', 'wall', 'opening', 'roof', 'pattern', 'path', 'water', 'asset', 'light', 'sound', 'zone', 'transition'];

export interface BrowserItem {
  readonly kind: BrowserKind;
  readonly id: string;
  /** What it is called: its name, its texture or asset, or its kind and number. */
  readonly label: { readonly key?: string; readonly n?: number; readonly text?: string };
}

export interface BrowserStorey {
  readonly id: string;
  readonly name: string;
  readonly shown: boolean;
  readonly groups: readonly { readonly kind: BrowserKind; readonly items: readonly BrowserItem[] }[];
}

const tail = (ref: string) => ref.slice(ref.lastIndexOf('/') + 1).replace(/\.[a-z0-9]+$/i, '');

/** What each storey holds, by kind; the storey shown as the view has it (its elements may be edited). */
export function browserTree(): BrowserStorey[] {
  const aside = state.scene.mapAside;
  const storeys = aside?.storeys ?? [{ id: aside?.storey ?? 'eg', name: state.scene.map.name } as Storey];
  return storeys.map((s) => {
    const shown = !aside || s.id === aside.storey;
    const el = shown ? shownElements() : otherElements(s as Storey);
    const textureName = (ref: string) => state.textures.entries.find((e) => e.ref === ref)?.name ?? tail(ref);
    const numbered = (kind: BrowserKind, key: string) => (x: { id: string }, i: number): BrowserItem => ({ kind, id: x.id, label: { key, n: i + 1 } });
    const groups: BrowserStorey['groups'] = [
      { kind: 'building', items: el.buildings.map(numbered('building', 'browser.building')) },
      { kind: 'wall', items: el.walls.map(numbered('wall', 'browser.wall')) },
      { kind: 'opening', items: el.openings.map((o, i) => ({ kind: 'opening', id: o.id, label: { key: o.kind === 'hole' ? 'openings.hole' : `wall.kind.${o.kind}`, n: i + 1 } })) },
      { kind: 'roof', items: el.roofs.map(numbered('roof', 'browser.roof')) },
      { kind: 'pattern', items: el.patterns.map((p) => ({ kind: 'pattern', id: p.id, label: { text: textureName(p.texture) } })) },
      { kind: 'path', items: el.paths.map((p, i) => ({ kind: 'path', id: p.id, label: p.texture ? { text: textureName(p.texture) } : { key: 'browser.path', n: i + 1 } })) },
      { kind: 'water', items: el.waters.map((w, i) => ({ kind: 'water', id: w.id, label: { key: w.kind === 'lava' ? 'browser.lava' : 'browser.water', n: i + 1 } })) },
      { kind: 'asset', items: el.assets.map((a) => ({ kind: 'asset', id: a.id, label: { text: state.assetInfo[a.assetPath]?.name ?? tail(a.assetPath) } })) },
      { kind: 'light', items: el.lights.map(numbered('light', 'browser.light')) },
      { kind: 'sound', items: el.sounds.map((x) => ({ kind: 'sound', id: x.id, label: { text: tail(x.sound) } })) },
      { kind: 'zone', items: el.zones.map((z) => ({ kind: 'zone', id: z.id, label: { text: z.name } })) },
      { kind: 'transition', items: el.transitions.map((x) => ({ kind: 'transition', id: x.id, label: { key: 'browser.transition', text: storeys.find((o) => o.id === x.to)?.name ?? x.to } })) },
    ];
    return { id: s.id, name: s.name, shown, groups: groups.filter((g) => g.items.length > 0) };
  });
}

/** The elements of the storey shown: the flat ones from the view, the rest from what is kept aside for it. */
function shownElements() {
  const sc = state.scene;
  const aside = sc.mapAside;
  const storey = aside?.storeys.find((s) => s.id === aside.storey);
  // The simple walls of earlier maps: not the walls drawn from lines, buildings or openings.
  const asideOpenings = new Set((aside?.openings ?? []).map((o) => o.id));
  const simple = sc.walls.filter((w) => !w.id.includes('~') && !asideOpenings.has(w.id));
  return {
    buildings: storey?.buildings ?? [],
    walls: [...(aside?.walls ?? []), ...simple],
    openings: aside?.openings ?? [],
    roofs: storey?.roofs ?? [],
    patterns: storey?.patterns ?? [],
    paths: aside?.paths ?? [],
    waters: storey?.waters ?? [],
    assets: sc.map.assets,
    lights: sc.lights,
    sounds: sc.sounds,
    zones: sc.zones,
    transitions: storey?.transitions ?? [],
  };
}

function otherElements(s: Storey) {
  return {
    buildings: s.buildings ?? [],
    walls: s.walls ?? [],
    openings: s.openings ?? [],
    roofs: s.roofs ?? [],
    patterns: s.patterns ?? [],
    paths: s.paths ?? [],
    waters: s.waters ?? [],
    assets: s.assets ?? [],
    lights: s.lights ?? [],
    sounds: s.sounds ?? [],
    zones: s.zones ?? [],
    transitions: s.transitions ?? [],
  };
}

/** Where element `kind`/`id` of the storey shown lies, to mark it: outlines, lines and points. */
export function elementMarks(kind: BrowserKind, id: string): { areas: Polygon[]; lines: Point[][]; points: Point[] } | null {
  const el = shownElements();
  const cell = state.scene.map.grid.cellWidth;
  const none = { areas: [] as Polygon[], lines: [] as Point[][], points: [] as Point[] };
  switch (kind) {
    case 'building': { const x = el.buildings.find((b) => b.id === id); return x ? { ...none, areas: x.shape } : null; }
    case 'pattern': { const x = el.patterns.find((b) => b.id === id); return x ? { ...none, areas: x.shape } : null; }
    case 'water': { const x = el.waters.find((b) => b.id === id); return x ? { ...none, areas: x.shape } : null; }
    case 'zone': { const x = el.zones.find((b) => b.id === id); return x ? { ...none, areas: x.shape } : null; }
    case 'roof': { const x = el.roofs.find((b) => b.id === id); return x ? { ...none, areas: roofOutline(x, el.buildings) } : null; }
    case 'wall': {
      const line = (state.scene.mapAside?.walls ?? []).find((w) => w.id === id);
      if (line) return { ...none, lines: [wallMiddle(line, wallThickness(line, cell))] };
      const w = state.scene.walls.find((x) => x.id === id);
      return w ? { ...none, lines: [[{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]] } : null;
    }
    case 'path': { const x = el.paths.find((b) => b.id === id); return x ? { ...none, lines: [pathMiddle(x, cell)] } : null; }
    case 'opening': {
      const o = el.openings.find((b) => b.id === id);
      if (!o) return null;
      // Its ends: freestanding as stored, on a wall by its place on it.
      const f = frameOf(o);
      return f ? { ...none, lines: [[f.from, f.to]] } : null;
    }
    case 'asset': {
      const a = el.assets.find((b) => b.id === id);
      if (!a) return null;
      const f = footprintOf(a, state.assetInfo[a.assetPath]?.sizeCells, state.scene.map.grid);
      const r = (f.rotation * Math.PI) / 180;
      const corner = (dx: number, dy: number): [number, number] => [f.cx + dx * Math.cos(r) - dy * Math.sin(r), f.cy + dx * Math.sin(r) + dy * Math.cos(r)];
      return { ...none, areas: [{ outer: [corner(-f.w / 2, -f.h / 2), corner(f.w / 2, -f.h / 2), corner(f.w / 2, f.h / 2), corner(-f.w / 2, f.h / 2)], holes: [] }] };
    }
    case 'light': { const x = el.lights.find((b) => b.id === id); return x ? { ...none, points: [{ x: x.x, y: x.y }] } : null; }
    case 'sound': { const x = el.sounds.find((b) => b.id === id); return x ? { ...none, points: [{ x: x.x, y: x.y }] } : null; }
    case 'transition': { const x = el.transitions.find((b) => b.id === id); return x ? { ...none, points: [{ x: x.x, y: x.y }] } : null; }
  }
}

/** The middle of what `marks` covers, to bring it into view. */
export function marksCenter(m: { areas: readonly Polygon[]; lines: readonly (readonly Point[])[]; points: readonly Point[] }): Point | null {
  const pts = [...m.areas.flatMap((p) => p.outer.map(([x, y]) => ({ x, y }))), ...m.lines.flat(), ...m.points];
  if (!pts.length) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/** The element pointed at in the browser, marked on the map. */
export function setBrowserHover(item: { kind: BrowserKind; id: string } | null): void {
  const now = state.browserHover;
  if (now?.kind === item?.kind && now?.id === item?.id) return;
  state.browserHover = item;
  emit();
}

/** Element `item` chosen (its storey shown already) as "Auswählen" would choose it. */
export function chooseInBrowser(item: { kind: BrowserKind; id: string }): void {
  if (state.tool !== 'select') setTool('select');
  switch (item.kind) {
    case 'light': selectLight(item.id); break;
    case 'sound': selectSound(item.id); break;
    case 'asset': selectPlacedAsset(item.id); break;
    case 'zone':
      selectZone(item.id);
      selectShape({ kind: 'zone', id: item.id });
      break;
    case 'wall':
      // A wall drawn as a line, or a simple wall of an earlier map (its whole chain).
      if ((state.scene.mapAside?.walls ?? []).some((w) => w.id === item.id)) selectShape({ kind: 'wall', id: item.id });
      else selectWallChain(item.id);
      break;
    default: selectShape({ kind: item.kind, id: item.id });
  }
  emit();
}
