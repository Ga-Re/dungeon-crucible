/**
 * What "Auswählen" has chosen in the Map Forge, as one list of every kind (DC-150): a frame drawn on the
 * empty map chooses all that lies wholly inside it (by the filter; never what is hidden or locked in the
 * editor). One kind chosen keeps the selection it always had (the Properties show its fields); several
 * kinds are a mixed choice. What is chosen is moved, turned, scaled and deleted together, each one undo
 * step. Simple walls of earlier maps are not part of it.
 */
import type { Point } from '../core/geometry';
import type { Polygon } from '../core/poly/types';
import type { MapAssetPlacement, Scene } from '../core/scene';
import type { MapAside } from '../core/sidecar';
import {
  buildingsOf, risesOf, withRises, materialsOf, patternsOf, roofsOf, transitionsOf, withBuildings, withLineWalls, withMaterials, withOpenings, withPaths, withPatterns, withRoofs, withTransitionMoved, withWaters, withoutTransition,
} from '../core/storeys';
import { buildingsWallLines } from '../core/buildings';
import { withoutOrphanRoofs } from '../core/roofs';
import { applyAffine, atSameShare, mappedAngle, transformBuilding, transformLinePoints, transformPlacement, transformShape, type Affine } from '../core/transform';
import { wallMiddle, wallThickness } from '../core/wallLines';
import { BROWSER_KINDS, elementMarks, setElementFlags, type BrowserKind } from './mapBrowser';
import { pickBuilding, pickLand, pickMaterial, pickOpening, pickPathLine, pickPattern, pickRoof, pickTransition, pickWallLine, pickWater, pickZone } from './shapeSelection';
import { checkpoint, chooseNothing, copyElements, copySelection, cutSelection, emit, lightAt, log, pickable, placedAssetAt, selectionNow, soundAt, recomputeVision, selectable, selectLight, selectPlacedAsset, selectShape, selectSound, state, type SelectKind } from './store';

export interface ChosenRef {
  readonly kind: BrowserKind;
  readonly id: string;
}

/** The filter's kind (DC-150) of each kind of element. */
const FILTER: Record<BrowserKind, SelectKind> = {
  building: 'buildings', wall: 'walls', opening: 'openings', roof: 'roofs', pattern: 'patterns', path: 'paths', water: 'water',
  material: 'materials', land: 'land', asset: 'assets', light: 'lights', sound: 'sounds', zone: 'areas', transition: 'transitions',
};

/** The kinds the shape selection holds (with others of their kind, E-110). */
type ShapeKind = NonNullable<typeof state.shapeSelection>['kind'];
const SHAPE_KINDS: ReadonlySet<string> = new Set<ShapeKind>(['pattern', 'wall', 'opening', 'path', 'building', 'water', 'roof', 'material', 'land', 'zone', 'transition']);

/** Everything chosen now, of any kind. */
export function chosenRefs(): ChosenRef[] {
  if (state.chosenMixed.length) return [...state.chosenMixed];
  const s = state.shapeSelection;
  // A piece of the cave is no element with an id: it is not among what is chosen as elements.
  if (s?.kind === 'cave') return [];
  if (s) {
    const kind = s.kind;
    return [{ kind, id: s.id }, ...state.shapeMore.map((id) => ({ kind, id }))];
  }
  if (state.selectedAssetId) return [state.selectedAssetId, ...state.assetMore.filter((x) => x !== state.selectedAssetId)].map((id) => ({ kind: 'asset', id }));
  if (state.selectedLightId) return [{ kind: 'light', id: state.selectedLightId }];
  if (state.selectedSoundId) return [{ kind: 'sound', id: state.selectedSoundId }];
  return [];
}

/**
 * Chooses `refs`: one kind as that kind's selection always was (the first leading, the others with it);
 * several kinds – or several lights or sounds, which choose one at a time – as a mixed choice.
 */
export function chooseRefs(refs: readonly ChosenRef[]): void {
  chooseNothing();
  const kinds = new Set(refs.map((r) => r.kind));
  const first = refs[0];
  if (!first) {
    emit();
    return;
  }
  if (kinds.size === 1 && SHAPE_KINDS.has(first.kind) && (refs.length === 1 || (first.kind !== 'zone' && first.kind !== 'transition'))) {
    selectShape({ kind: first.kind as ShapeKind, id: first.id });
    state.shapeMore = refs.slice(1).map((r) => r.id);
  } else if (kinds.size === 1 && first.kind === 'asset') {
    selectPlacedAsset(first.id);
    state.assetMore = refs.slice(1).map((r) => r.id);
  } else if (refs.length === 1 && first.kind === 'light') selectLight(first.id);
  else if (refs.length === 1 && first.kind === 'sound') selectSound(first.id);
  else state.chosenMixed = [...refs];
  emit();
}

/** The elements of the storey shown, each with where it lies (the browser's marks). */
function shownRefs(): { ref: ChosenRef; marks: NonNullable<ReturnType<typeof elementMarks>>; flags: { editorHidden?: boolean; locked?: boolean } }[] {
  const sc = state.scene;
  const aside = sc.mapAside;
  const storey = aside?.storeys.find((s) => s.id === aside.storey);
  const lists: Record<BrowserKind, readonly { id: string; editorHidden?: boolean; locked?: boolean }[]> = {
    building: storey?.buildings ?? [], wall: aside?.walls ?? [], opening: aside?.openings ?? [], roof: storey?.roofs ?? [], pattern: storey?.patterns ?? [],
    path: aside?.paths ?? [], water: storey?.waters ?? [], material: storey?.materials ?? [], land: storey?.land ?? [], asset: sc.map.assets, light: sc.lights, sound: sc.sounds,
    zone: sc.zones, transition: storey?.transitions ?? [],
  };
  return BROWSER_KINDS.flatMap((kind) => lists[kind].flatMap((x) => {
    const marks = elementMarks(kind, x.id);
    return marks ? [{ ref: { kind, id: x.id }, marks, flags: x }] : [];
  }));
}

/** Every point of `marks` (outlines, lines, points). */
function pointsOf(m: { areas: readonly Polygon[]; lines: readonly (readonly Point[])[]; points: readonly Point[] }): Point[] {
  return [...m.areas.flatMap((p) => p.outer.map(([x, y]) => ({ x, y }))), ...m.lines.flat(), ...m.points];
}

/** What lies wholly inside the frame from `a` to `b` (map px): by the filter, not hidden or locked in the editor. */
export function framedRefs(a: Point, b: Point): ChosenRef[] {
  const x0 = Math.min(a.x, b.x);
  const x1 = Math.max(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const y1 = Math.max(a.y, b.y);
  const inside = (p: Point) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
  return shownRefs()
    .filter(({ ref, marks, flags }) => selectable(FILTER[ref.kind]) && (ref.kind !== 'roof' || state.roofView === 'full') && pickable(flags) && pointsOf(marks).length > 0 && pointsOf(marks).every(inside))
    .map((x) => x.ref);
}

/**
 * A frame drawn with "Auswählen" (DC-150): what lies in it chosen – added to the choice (Shift) or taken
 * from it (Alt); `now` is the choice as it was when the frame began (a press lets go of some kinds).
 */
export function chooseInFrame(a: Point, b: Point, how: 'set' | 'add' | 'remove' = 'set', now: readonly ChosenRef[] = chosenRefs()): void {
  const framed = framedRefs(a, b);
  const key = (r: ChosenRef) => `${r.kind}:${r.id}`;
  if (how === 'set') return chooseRefs(framed);
  if (how === 'add') {
    const have = new Set(now.map(key));
    return chooseRefs([...now, ...framed.filter((r) => !have.has(key(r)))]);
  }
  const gone = new Set(framed.map(key));
  chooseRefs(now.filter((r) => !gone.has(key(r))));
}

/** The marks of what is chosen, worked out once per scene and choice (the overlay asks every frame). */
let marksCache: { scene: Scene; key: string; marks: NonNullable<ReturnType<typeof elementMarks>>[] } | null = null;

function chosenMarks(refs: readonly ChosenRef[]): NonNullable<ReturnType<typeof elementMarks>>[] {
  const key = refs.map((r) => `${r.kind}:${r.id}`).join('|');
  if (marksCache?.scene !== state.scene || marksCache.key !== key) {
    marksCache = { scene: state.scene, key, marks: refs.flatMap((r) => elementMarks(r.kind, r.id) ?? []) };
  }
  return marksCache.marks;
}

/** Where all that is chosen lies (map px), to frame it; none chosen: null. */
export function chosenBounds(): { x0: number; y0: number; x1: number; y1: number } | null {
  let b: { x0: number; y0: number; x1: number; y1: number } | null = null;
  // A loop, not Math.min(...): a painted area may have very many points.
  for (const m of chosenMarks(chosenRefs())) {
    for (const p of pointsOf(m)) {
      if (!b) b = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
      else b = { x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y), x1: Math.max(b.x1, p.x), y1: Math.max(b.y1, p.y) };
    }
  }
  return b;
}

/** What a move, turn or scale starts from: what was chosen and the scene as it was. */
export interface TransformBase {
  readonly refs: readonly ChosenRef[];
  readonly scene: Scene;
  /** Whether the undo step was taken (on the first real change). */
  stepped: boolean;
}

export function beginTransform(): TransformBase | null {
  const refs = chosenRefs();
  return refs.length && state.ws === 'forge' && state.layer === 'map' ? { refs, scene: state.scene, stepped: false } : null;
}

/** The middle lines of the walls drawn as lines and of the buildings' walls (by id), for the openings on them. */
function wallMiddles(aside: MapAside | undefined, cell: number): Map<string, Point[]> {
  const lines = [...(aside?.walls ?? []), ...buildingsWallLines(buildingsOf(aside))];
  return new Map(lines.map((w) => [w.id, wallMiddle(w, wallThickness(w, cell))]));
}

/**
 * What was chosen when `base` was taken, mapped by `m` – live while dragging (`final`: let go). An
 * opening on a wall goes with its wall, at the same share of its length; one chosen without its wall
 * stays on it. A roof on a building goes with the building.
 */
export function transformChosen(base: TransformBase, m: Affine, final = false): void {
  if (!base.stepped) {
    checkpoint('history.transform');
    base.stepped = true;
  }
  const sc = base.scene;
  const cell = sc.map.grid.cellWidth;
  const ids = (kind: BrowserKind) => new Set(base.refs.filter((r) => r.kind === kind).map((r) => r.id));
  const shape = <T extends { id: string; shape: Polygon[] }>(set: Set<string>) => (x: T): T => (set.has(x.id) ? { ...x, shape: transformShape(x.shape, m) } : x);
  const line = <T extends { id: string; points: (Point & { bend?: number })[] }>(set: Set<string>) => (x: T): T => (set.has(x.id) ? { ...x, points: transformLinePoints(x.points, m) } : x);
  const buildings = ids('building');
  const roofs = ids('roof');
  let aside = sc.mapAside;
  if (aside) {
    const before = wallMiddles(aside, cell);
    aside = withPatterns(aside, patternsOf(aside).map((p) => (ids('pattern').has(p.id) ? { ...shape<typeof p>(ids('pattern'))(p), rotation: mappedAngle(m, p.rotation) } : p)));
    aside = withMaterials(aside, materialsOf(aside).map((x) => (ids('material').has(x.id) ? { ...shape<typeof x>(ids('material'))(x), rotation: mappedAngle(m, x.rotation) } : x)));
    aside = withWaters(aside, (aside.storeys.find((s) => s.id === aside!.storey)?.waters ?? []).map(shape(ids('water'))));
    aside = withRises(aside, risesOf(aside, state.scene.map).map(shape(ids('land'))), state.scene.map);
    aside = withBuildings(aside, buildingsOf(aside).map((b) => (buildings.has(b.id) ? transformBuilding(b, m) : b)));
    aside = withRoofs(aside, roofsOf(aside).map((r) => {
      const own = roofs.has(r.id) && r.shape;
      const carried = r.building !== undefined && buildings.has(r.building);
      if (!own && !carried) return r;
      return { ...r, ...(own ? { shape: transformShape(r.shape!, m) } : {}), ridge: mappedAngle(m, r.ridge) % 180 };
    }));
    aside = withLineWalls(aside, aside.walls.map(line(ids('wall'))));
    aside = withPaths(aside, aside.paths.map(line(ids('path'))));
    // Openings: free ones chosen go along; one on a wall that changed keeps its section and its share of it.
    const after = wallMiddles(aside, cell);
    const free = ids('opening');
    aside = withOpenings(aside, aside.openings.map((o) => {
      if (o.wall !== undefined) {
        const was = before.get(o.wall);
        const now = after.get(o.wall);
        return was && now && o.at !== undefined && was !== now ? { ...o, at: atSameShare(was, now, o.at) } : o;
      }
      if (!free.has(o.id) || !o.from || !o.to) return o;
      return { ...o, from: applyAffine(m, o.from), to: applyAffine(m, o.to) };
    }));
    for (const t of transitionsOf(aside)) {
      if (ids('transition').has(t.id)) {
        const p = applyAffine(m, t);
        aside = withTransitionMoved(aside, t.id, p.x, p.y);
      }
    }
  }
  const at = <T extends { id: string } & Point>(set: Set<string>) => (x: T): T => (set.has(x.id) ? { ...x, ...applyAffine(m, x) } : x);
  const assets = ids('asset');
  state.scene = {
    ...sc,
    ...(aside ? { mapAside: aside } : {}),
    map: { ...sc.map, assets: sc.map.assets.map((a): MapAssetPlacement => (assets.has(a.id) ? transformPlacement(a, m) : a)) },
    lights: sc.lights.map(at(ids('light'))),
    sounds: sc.sounds.map(at(ids('sound'))),
    zones: sc.zones.map(shape(ids('zone'))),
  };
  recomputeVision(final);
  emit();
}

/**
 * Deletes all that is chosen (or `refs`), one undo step: a wall with its openings, a building with its
 * roofs, a transition with its other end.
 */
export function deleteChosen(refs: readonly ChosenRef[] = chosenRefs(), label: 'history.delete' | 'tool.cut' = 'history.delete'): void {
  if (!refs.length || state.ws !== 'forge' || state.layer !== 'map') return;
  checkpoint(label);
  const ids = (kind: BrowserKind) => new Set(refs.filter((r) => r.kind === kind).map((r) => r.id));
  const keep = (set: Set<string>) => (x: { id: string }) => !set.has(x.id);
  const sc = state.scene;
  let aside = sc.mapAside;
  if (aside) {
    const walls = ids('wall');
    const buildings = buildingsOf(aside).filter(keep(ids('building')));
    const lines = new Set([...aside.walls.filter(keep(walls)), ...buildingsWallLines(buildings)].map((w) => w.id));
    aside = withPatterns(aside, patternsOf(aside).filter(keep(ids('pattern'))));
    aside = withMaterials(aside, materialsOf(aside).filter(keep(ids('material'))));
    aside = withWaters(aside, (aside.storeys.find((s) => s.id === aside!.storey)?.waters ?? []).filter(keep(ids('water'))));
    aside = withRises(aside, risesOf(aside, state.scene.map).filter(keep(ids('land'))), state.scene.map);
    aside = withBuildings(aside, buildings);
    aside = withRoofs(aside, withoutOrphanRoofs(roofsOf(aside).filter(keep(ids('roof'))), buildings));
    aside = withLineWalls(aside, aside.walls.filter(keep(walls)));
    aside = withPaths(aside, aside.paths.filter(keep(ids('path'))));
    aside = withOpenings(aside, aside.openings.filter((o) => keep(ids('opening'))(o) && (o.wall === undefined || lines.has(o.wall))));
    for (const id of ids('transition')) aside = withoutTransition(aside, id);
  }
  state.scene = {
    ...sc,
    ...(aside ? { mapAside: aside } : {}),
    map: { ...sc.map, assets: sc.map.assets.filter(keep(ids('asset'))) },
    lights: sc.lights.filter(keep(ids('light'))),
    sounds: sc.sounds.filter(keep(ids('sound'))),
    zones: sc.zones.filter(keep(ids('zone'))),
  };
  chooseNothing();
  recomputeVision();
  emit();
}

/** How a mixed choice is marked on the map: outlines and lines, a point as a small square. */
export function mixedMarks(): { areas: Polygon[]; lines: Point[][] } | null {
  if (!state.chosenMixed.length) return null;
  const r = state.scene.map.grid.cellWidth * 0.2;
  const areas: Polygon[] = [];
  const lines: Point[][] = [];
  for (const m of chosenMarks(state.chosenMixed)) {
    areas.push(...m.areas, ...m.points.map((p) => ({ outer: [[p.x - r, p.y - r], [p.x + r, p.y - r], [p.x + r, p.y + r], [p.x - r, p.y + r]] as [number, number][], holes: [] })));
    lines.push(...m.lines);
  }
  return { areas, lines };
}

/** Whether `p` lies where what is chosen lies (its frame): Ctrl drags all of it from there. */
export function inChosenFrame(p: Point, margin: number): boolean {
  const b = chosenRefs().length > 1 ? chosenBounds() : null;
  return !!b && p.x >= b.x0 - margin && p.x <= b.x1 + margin && p.y >= b.y0 - margin && p.y <= b.y1 + margin;
}

/** All that is chosen hidden or locked in the editor (E-110), one undo step; then nothing is chosen. */
export function setChosenFlags(patch: { editorHidden?: boolean; locked?: boolean }): void {
  const refs = chosenRefs();
  if (!refs.length) return;
  checkpoint('browser.flags');
  for (const kind of new Set(refs.map((r) => r.kind))) setElementFlags(kind, refs.filter((r) => r.kind === kind).map((r) => r.id), patch, false);
}

/** The frame round what is chosen (DC-150): its box, the corner handles (clockwise from top left) and the turning handle. */
export interface TransformHandles {
  readonly box: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
  readonly corners: readonly Point[];
  readonly turn: Point;
  /** What is chosen, unpadded: a corner scales from the opposite one of these. */
  readonly content: readonly Point[];
}

/**
 * The frame with its handles while "Auswählen" has something chosen on the map edited: `pad` round what
 * is chosen, the turning handle `stem` above it (map px). A single asset has its own turning handle.
 */
export function transformHandles(pad: number, stem: number): TransformHandles | null {
  if (state.ws !== 'forge' || state.layer !== 'map' || state.tool !== 'select') return null;
  const refs = chosenRefs();
  // One asset has its own turning handle; one light, sound, transition or opening has nothing to turn or scale.
  if (!refs.length || (refs.length === 1 && ['asset', 'light', 'sound', 'transition', 'opening'].includes(refs[0]!.kind))) return null;
  const b = chosenBounds();
  if (!b) return null;
  const box = { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad };
  return {
    box,
    corners: [{ x: box.x0, y: box.y0 }, { x: box.x1, y: box.y0 }, { x: box.x1, y: box.y1 }, { x: box.x0, y: box.y1 }],
    turn: { x: (box.x0 + box.x1) / 2, y: box.y0 - stem },
    content: [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }],
  };
}

/** "Kopieren" (Ctrl+C): the area selected with "Auswahl" as before (E-96), else what is chosen, whole (DC-150). */
export function copyNow(): boolean {
  if (selectionNow()) return copySelection();
  return copyChosen() !== null;
}

/** What is chosen copied whole; the refs copied (null: nothing that can be copied, said in the log). */
function copyChosen(): ChosenRef[] | null {
  const b = chosenBounds();
  const copied = b ? copyElements(chosenRefs(), b) : [];
  if (!copied.length) {
    log('log.nothingToCopy');
    emit();
    return null;
  }
  return copied as ChosenRef[];
}

/** "Ausschneiden" (Ctrl+X): copied, then what was copied taken away – one step (a transition stays: it is not copied). */
export function cutNow(): boolean {
  if (selectionNow()) return cutSelection();
  const copied = copyChosen();
  if (!copied) return false;
  deleteChosen(copied, 'tool.cut');
  return true;
}

/** Whether there is something to copy or cut: an area selected or something chosen on the map edited. */
export function canCopy(): boolean {
  return !!selectionNow() || (state.ws === 'forge' && state.layer === 'map' && chosenRefs().length > 0);
}

/**
 * The element under `p` chosen alone, as a click of "Auswählen" picks it (topmost first, by the filter);
 * false: nothing there. Shift adds it to what was chosen (DC-150).
 */
export function pickAny(p: Point, tol: number): boolean {
  if (selectable('transitions') && pickTransition(p)) return true;
  if (state.roofView === 'full' && selectable('roofs') && pickRoof(p)) return true;
  if (selectable('openings') && pickOpening(p, tol)) return true;
  if (selectable('walls') && pickWallLine(p, tol)) return true;
  if (selectable('buildings') && pickBuilding(p, tol, true)) return true;
  const light = selectable('lights') ? lightAt(p) : null;
  if (light) {
    selectLight(light);
    return true;
  }
  const sound = selectable('sounds') ? soundAt(p) : null;
  if (sound) {
    selectSound(sound);
    return true;
  }
  const asset = selectable('assets') ? placedAssetAt(p) : null;
  if (asset) {
    selectPlacedAsset(asset);
    return true;
  }
  return (selectable('paths') && pickPathLine(p, tol)) || (selectable('water') && pickWater(p)) || (selectable('patterns') && pickPattern(p))
    || (selectable('materials') && pickMaterial(p)) || (selectable('areas') && pickZone(p)) || (selectable('buildings') && pickBuilding(p, tol, false))
    // A piece of ground (E-113) lies under everything built on it.
    || (selectable('land') && pickLand(p));
}

/**
 * Shift + click (E-110, DC-150): the element under `p` added to what was chosen (`before`) – of any kind –
 * or, chosen already, taken from it. False: nothing there.
 */
export function shiftChoose(p: Point, tol: number, before: readonly ChosenRef[] = chosenRefs()): boolean {
  if (!pickAny(p, tol)) return false;
  const picked = chosenRefs()[0];
  if (!picked) return false;
  const same = (r: ChosenRef) => r.kind === picked.kind && r.id === picked.id;
  chooseRefs(before.some(same) ? before.filter((r) => !same(r)) : [...before, picked]);
  return true;
}
