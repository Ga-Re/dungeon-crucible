/**
 * Editing through the selection (DC-150, DM 2026-11-30: "Auswählen" replaces "Punkte bearbeiten"):
 * a pattern, a building (DC-154), a wall drawn as a line or an area, once chosen, shows its points – a point is dragged, a
 * click on an edge adds one there (dragged on by the same press), Delete removes the point chosen or,
 * with none chosen, the whole element; dragging the element itself moves it. The simple walls of
 * earlier maps are edited the same way as a chain. Every change is one undo step.
 */
import type { LandLook } from '../core/land';
import { areaContains, moveVertex, normalizeShape, vertexAt, type VertexRef } from '../core/areas';
import type { Point } from '../core/geometry';
import { edgeAt, insertVertex, patternAt, removeVertex } from '../core/patterns';
import type { Polygon } from '../core/poly/types';
import type { Building, Material, PathLine, Pattern, Roof, StoreyTransition, WallLine, Water } from '../core/sidecar';
import { setMaterials, shownMaterials } from './materials';
import { pathMiddle, pathWidth } from '../core/pathLines';
import type { Wall, Zone } from '../core/scene';
import { moveWalls, nearestEnd, removeJoint, splitWall, wallAt, type WallEnd } from '../core/walls';
import { allWallLines, buildingsOf, patternsOf, transitionsOf, withLineWalls, withOpenings, withoutTransition, withPaths, withPatterns, withTransitionMoved } from '../core/storeys';
import { setBuildings } from './buildings';
import { setWaters, shownWaters } from './waters';
import { setLand, shownLand } from './land';
import type { Land } from '../core/sidecar';
import { roofAt, setRoofs, shownRoofs } from './roofs';
import { roofOutline } from '../core/roofs';
import type { WaterLook } from '../core/waters';
import { snappedOpeningSpot } from './openings';
import { openingFrame, openingWidth, wallPlaceAt, type OpeningFrame } from '../core/openings';
import { wallMiddle } from '../core/wallLines';
import type { Opening } from '../core/sidecar';
import { closedByEnd, insertWallPoint, moveWall, moveWallPoint, removeWallPoint, wallLineAt, wallPointAt, wallSectionAt, wallThickness } from '../core/wallLines';
import { addNewRooms, carryRoomAnchors, checkpoint, emit, freshId, pickable, recomputeVision, roomsBefore, selectShape, selectZone, state, zoneAt } from './store';
import { liftCaveAt, liftedCave } from './cave';

const patterns = () => patternsOf(state.scene.mapAside);

/** The element chosen and the others of its kind chosen with it (E-110: Shift + click), as they are now. */
function withMore<T extends { id: string }>(first: T | null, all: readonly T[]): T[] {
  if (!first) return [];
  const more = new Set(state.shapeMore);
  return [first, ...all.filter((x) => x.id !== first.id && more.has(x.id))];
}
const walls = (): readonly WallLine[] => state.scene.mapAside?.walls ?? [];

export function selectedPattern(): Pattern | null {
  const s = state.shapeSelection;
  return s?.kind === 'pattern' ? (patterns().find((p) => p.id === s.id) ?? null) : null;
}

export function selectedWallLine(): WallLine | null {
  const s = state.shapeSelection;
  return s?.kind === 'wall' ? (walls().find((w) => w.id === s.id) ?? null) : null;
}

export function selectedZone(): Zone | null {
  const s = state.shapeSelection;
  return s?.kind === 'zone' ? (state.scene.zones.find((z) => z.id === s.id) ?? null) : null;
}

export function clearShapeSelection(): void {
  if (!state.shapeSelection && !state.shapePoint) return;
  state.shapeSelection = null;
  state.shapeMore = [];
  state.shapePoint = null;
  emit();
}

/** A wall drawn as a line under the pointer: chosen (its points show). */
export function pickWallLine(p: Point, tol: number): boolean {
  const cell = state.scene.map.grid.cellWidth;
  const w = wallLineAt(walls().filter(pickable), p, tol, (l) => wallThickness(l, cell));
  if (!w) return false;
  selectShape({ kind: 'wall', id: w.id });
  emit();
  return true;
}

/** The topmost pattern under the pointer: chosen. */
export function pickPattern(p: Point): boolean {
  const hit = patternAt(patterns().filter(pickable), p, areaContains);
  if (!hit) return false;
  selectShape({ kind: 'pattern', id: hit.id });
  emit();
  return true;
}

const buildings = () => buildingsOf(state.scene.mapAside);

export function selectedBuilding(): Building | null {
  const s = state.shapeSelection;
  return s?.kind === 'building' ? (buildings().find((b) => b.id === s.id) ?? null) : null;
}

/**
 * The topmost building under the pointer: chosen. On its walls (within `tol` of them) it is found
 * over everything; `wallsOnly` false, on its floor too.
 */
export function pickBuilding(p: Point, tol: number, wallsOnly: boolean): boolean {
  const cell = state.scene.map.grid.cellWidth;
  const hit = [...buildings()].filter(pickable).reverse().find((b) =>
    (b.wall !== null && edgeAt(b.shape, p, tol + wallThickness(b, cell) / 2) !== null) || (!wallsOnly && areaContains(b.shape, p)));
  if (!hit) return false;
  selectShape({ kind: 'building', id: hit.id });
  emit();
  return true;
}

function setBuilding(next: Building | null, id: string, final = true, moved = false): void {
  setBuildings(next ? buildings().map((b) => (b.id === id ? next : b)) : buildings().filter((b) => b.id !== id), final, moved);
}

export function selectedWater(): Water | null {
  const s = state.shapeSelection;
  return s?.kind === 'water' ? (shownWaters().find((w) => w.id === s.id) ?? null) : null;
}

/** The topmost water under the pointer: chosen (DC-157). */
export function pickWater(p: Point): boolean {
  const hit = [...shownWaters()].reverse().find((w) => pickable(w) && areaContains(w.shape, p));
  if (!hit) return false;
  selectShape({ kind: 'water', id: hit.id });
  emit();
  return true;
}

function setWater(next: Water | null, id: string): void {
  setWaters(next ? shownWaters().map((w) => (w.id === id ? next : w)) : shownWaters().filter((w) => w.id !== id));
}

export function selectedLand(): Land | null {
  const s = state.shapeSelection;
  return s?.kind === 'land' ? (shownLand().find((c) => c.id === s.id) ?? null) : null;
}

/** The piece of ground under the pointer: chosen (E-113). */
export function pickLand(p: Point): boolean {
  const hit = [...shownLand()].reverse().find((c) => pickable(c) && areaContains(c.shape, p));
  if (!hit) return false;
  selectShape({ kind: 'land', id: hit.id });
  emit();
  return true;
}

function setLandPiece(next: Land | null, id: string): void {
  setLand(next ? shownLand().map((c) => (c.id === id ? next : c)) : shownLand().filter((c) => c.id !== id));
}

/** The last look change of a piece of ground: a slider dragged on the same field is one step. */
let lastLandLook: { key: string; at: number } | null = null;

/**
 * The chosen piece of ground gets another surface or edge (DC-206; null: the field goes, back to what
 * holds without it) – one undo step, a slider dragged is one too.
 */
export function updateSelectedLand(patch: { [K in keyof LandLook]?: LandLook[K] | null }): void {
  const land = selectedLand();
  if (!land) return;
  const keys = (Object.keys(patch) as (keyof LandLook)[]).filter((k) => (land[k] ?? null) !== (patch[k] ?? null));
  if (!keys.length) return;
  const key = `${land.id}|${keys.join(',')}`;
  const now = Date.now();
  if (!lastLandLook || lastLandLook.key !== key || now - lastLandLook.at > 800) checkpoint('history.look');
  lastLandLook = { key, at: now };
  const next: Record<string, unknown> = { ...land };
  for (const k of keys) {
    if (patch[k] === null || patch[k] === undefined) delete next[k];
    else next[k] = patch[k];
  }
  setLandPiece(next as Land, land.id);
  emit();
}

export function selectedRoof(): Roof | null {
  const s = state.shapeSelection;
  return s?.kind === 'roof' ? (shownRoofs().find((r) => r.id === s.id) ?? null) : null;
}

/** The topmost roof under the pointer (its overhang included): chosen (DC-160). */
export function pickRoof(p: Point): boolean {
  const hit = roofAt(p);
  if (!hit) return false;
  selectShape({ kind: 'roof', id: hit.id });
  emit();
  return true;
}

function setRoof(next: Roof | null, id: string): void {
  setRoofs(next ? shownRoofs().map((r) => (r.id === id ? next : r)) : shownRoofs().filter((r) => r.id !== id));
}

export type RoofLookPatch = Partial<Pick<Roof, 'form' | 'texture' | 'overhang' | 'ridge'>> & { color?: string | null };

/** The chosen roof's look changed (DC-160): form, texture (null: tiles), colour (null: none), overhang (px), ridge (degrees). */
export function updateSelectedRoof(patch: RoofLookPatch): void {
  const all = withMore(selectedRoof(), shownRoofs());
  if (!all.length) return;
  lookStep(all[0]!.id, patch);
  const { color, ...rest } = patch;
  for (const r of all) {
    const next: Roof = { ...r, ...rest };
    if (color === null) delete next.color;
    else if (color !== undefined) next.color = color;
    setRoof(next, r.id);
  }
  emit();
}

export function selectedMaterial(): Material | null {
  const s = state.shapeSelection;
  return s?.kind === 'material' ? (shownMaterials().find((m) => m.id === s.id) ?? null) : null;
}

/** The topmost material under the pointer: chosen (DC-161). */
export function pickMaterial(p: Point): boolean {
  const hit = [...shownMaterials()].reverse().find((m) => pickable(m) && areaContains(m.shape, p));
  if (!hit) return false;
  selectShape({ kind: 'material', id: hit.id });
  emit();
  return true;
}

function setMaterial(next: Material | null, id: string): void {
  setMaterials(next ? shownMaterials().map((m) => (m.id === id ? next : m)) : shownMaterials().filter((m) => m.id !== id));
}

export type MaterialLookPatch = Partial<Pick<Material, 'fill' | 'rotation' | 'opacity' | 'softEdge' | 'edge' | 'edgeWidth' | 'edgeSide'>> & { color?: string | null };

/** The chosen material's look changed (DC-161), in map px as stored – for all chosen with it (one step). */
export function updateSelectedMaterial(patch: MaterialLookPatch): void {
  const all = withMore(selectedMaterial(), shownMaterials());
  if (!all.length) return;
  lookStep(all[0]!.id, patch);
  const { color, ...rest } = patch;
  for (const m of all) {
    const next: Material = { ...m, ...rest };
    if (color === null) delete next.color;
    else if (color !== undefined) next.color = color;
    setMaterial(next, m.id);
  }
  emit();
}

export function selectedTransition(): StoreyTransition | null {
  const s = state.shapeSelection;
  return s?.kind === 'transition' ? (transitionsOf(state.scene.mapAside).find((t) => t.id === s.id) ?? null) : null;
}

/** The transition under the pointer (its ring, DC-160): chosen (E-110). */
export function pickTransition(p: Point): boolean {
  const r = state.scene.map.grid.cellWidth * 0.35;
  const hit = transitionsOf(state.scene.mapAside).find((t) => pickable(t) && Math.hypot(t.x - p.x, t.y - p.y) <= r);
  if (!hit) return false;
  selectShape({ kind: 'transition', id: hit.id });
  emit();
  return true;
}

const pathLines = (): readonly PathLine[] => state.scene.mapAside?.paths ?? [];

export function selectedPathLine(): PathLine | null {
  const s = state.shapeSelection;
  return s?.kind === 'path' ? (pathLines().find((x) => x.id === s.id) ?? null) : null;
}

/** The topmost path under the pointer (within its strip, or `tol` of its middle): chosen (DC-156). */
export function pickPathLine(p: Point, tol: number): boolean {
  const cell = state.scene.map.grid.cellWidth;
  // Drawn "under" ones first: the topmost is the last over one.
  const lines = pathLines().filter(pickable);
  const drawn = [...lines.filter((l) => l.order === 'under'), ...lines.filter((l) => l.order !== 'under')];
  for (let i = drawn.length - 1; i >= 0; i--) {
    const line = drawn[i]!;
    const mid = pathMiddle(line, cell);
    const reach = Math.max(tol, pathWidth(line, cell) / 2);
    for (let k = 1; k < mid.length; k++) {
      const a = mid[k - 1]!;
      const b = mid[k]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
      if (Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y) <= reach) {
        selectShape({ kind: 'path', id: line.id });
        emit();
        return true;
      }
    }
  }
  return false;
}

/** `final` false while dragging: sight is worked out as a preview (a cliff blocks it). */
function setPath(next: PathLine | null, id: string, final = true): void {
  const list = next ? pathLines().map((x) => (x.id === id ? next : x)) : pathLines().filter((x) => x.id !== id);
  state.scene = { ...state.scene, mapAside: withPaths(state.scene.mapAside, list) };
  recomputeVision(final);
}

/** The topmost area under the pointer: chosen (its points show; the Properties show the area). */
export function pickZone(p: Point): boolean {
  const id = zoneAt(p);
  if (!id) return false;
  selectZone(id);
  selectShape({ kind: 'zone', id });
  emit();
  return true;
}

/** A piece of the cave chosen (DC-192), as the element it stands for when moved whole. */
export interface CavePiece {
  readonly id: 'cave';
  readonly cavePiece: true;
  readonly shape: readonly Polygon[];
}

export function selectedCavePiece(): CavePiece | null {
  const cave = state.shapeSelection?.kind === 'cave' ? liftedCave() : null;
  return cave ? { id: 'cave', cavePiece: true, shape: cave.shape } : null;
}

/** The cave's edge under the pointer: the piece of the cave it belongs to is chosen, as a shape with points. */
export function pickCaveEdge(p: Point, tol: number): boolean {
  if (!liftCaveAt(p, tol)) return false;
  selectShape({ kind: 'cave', id: 'cave' });
  emit();
  return true;
}

/** The pattern, building or area chosen: its shape, and how a changed one is put back (null: it goes). */
function chosenArea(final = true): { shape: readonly Polygon[]; set: (shape: Polygon[] | null) => void } | null {
  // A piece of the cave (DC-192): its edge as a shape, put back into the mask.
  if (state.shapeSelection?.kind === 'cave') return liftedCave(final);
  const pattern = selectedPattern();
  if (pattern) return { shape: pattern.shape, set: (shape) => setPattern(shape ? { ...pattern, shape } : null, pattern.id) };
  const building = selectedBuilding();
  if (building) return { shape: building.shape, set: (shape) => setBuilding(shape ? { ...building, shape } : null, building.id, final) };
  const water = selectedWater();
  if (water) return { shape: water.shape, set: (shape) => setWater(shape ? { ...water, shape } : null, water.id) };
  const material = selectedMaterial();
  if (material) return { shape: material.shape, set: (shape) => setMaterial(shape ? { ...material, shape } : null, material.id) };
  const land = selectedLand();
  if (land) return { shape: land.shape, set: (shape) => setLandPiece(shape ? { ...land, shape } : null, land.id) };
  // A roof of its own outline (one on a building takes the building's).
  const roof = selectedRoof();
  if (roof?.shape) return { shape: roof.shape, set: (shape) => setRoof(shape ? { ...roof, shape } : null, roof.id) };
  const zone = selectedZone();
  if (zone) return { shape: zone.shape, set: (shape) => setZone(shape ? { ...zone, shape } : null, zone.id, final) };
  return null;
}

/** The point of the element chosen under the pointer, or null. */
export function shapePointAt(p: Point, tol: number): VertexRef | null {
  const area = chosenArea();
  if (area) return vertexAt(area.shape, p, tol);
  const line = selectedWallLine() ?? selectedPathLine();
  const i = line ? wallPointAt(line, p, tol) : null;
  return i === null ? null : { part: 0, ring: 0, index: i };
}

/** Where a point of the element chosen is (for dragging it from where it was grabbed). */
export function shapePointPosition(at: VertexRef): Point | null {
  const area = chosenArea();
  if (area) {
    const q = [area.shape[at.part]?.outer, ...(area.shape[at.part]?.holes ?? [])][at.ring]?.[at.index];
    return q ? { x: q[0], y: q[1] } : null;
  }
  const q = (selectedWallLine() ?? selectedPathLine())?.points[at.index];
  return q ? { x: q.x, y: q.y } : null;
}

/** An edge of the element chosen under the pointer: where a new point would go. */
export function shapeEdgeAt(p: Point, tol: number): { at: VertexRef; point: Point } | null {
  const area = chosenArea();
  if (area) return edgeAt(area.shape, p, tol);
  const line = selectedWallLine() ?? selectedPathLine();
  const hit = line ? wallSectionAt(line, p, tol) : null;
  return hit ? { at: { part: 0, ring: 0, index: hit.index + 1 }, point: hit.point } : null;
}

export function selectShapePoint(at: VertexRef | null): void {
  state.shapePoint = at;
  emit();
}

function setPattern(next: Pattern | null, id: string): void {
  const list = next ? patterns().map((p) => (p.id === id ? next : p)) : patterns().filter((p) => p.id !== id);
  state.scene = { ...state.scene, mapAside: withPatterns(state.scene.mapAside, list) };
}

/** An area changed (null: gone); it may lock the fog differently, so sight is worked out again. */
function setZone(next: Zone | null, id: string, final = true): void {
  state.scene.zones = next ? state.scene.zones.map((z) => (z.id === id ? next : z)) : state.scene.zones.filter((z) => z.id !== id);
  if (!next && state.selectedZoneId === id) state.selectedZoneId = null;
  recomputeVision(final);
}

/** `final` false while dragging: sight is worked out as a preview (no fog remembered on the way). */
function setWall(next: WallLine | null, id: string, final = true): void {
  const list = next ? walls().map((w) => (w.id === id ? next : w)) : walls().filter((w) => w.id !== id);
  state.scene = { ...state.scene, mapAside: withLineWalls(state.scene.mapAside, list) };
  recomputeVision(final);
}

/** A drag of a point (or, `whole`, of the element) really begins – its first move: one undo step for all of it. */
export function beginShapeEdit(whole = false): void {
  checkpoint(whole ? 'history.move' : 'history.points');
  // The places closed before the change: one that a moved wall closes becomes a room (DC-194).
  roomsAtStart = roomsBefore();
}

/** The places the walls closed when the change being made began; null: none being made, or rooms are not made by themselves. */
let roomsAtStart: Polygon[] | null = null;

/** A change of walls or buildings is done: rooms moved along (`by`: moved whole that far), then new ones for places closed by it. */
function roomsAfterEdit(by?: { dx: number; dy: number }): void {
  if (by) carryRoomAnchors(by.dx, by.dy);
  addNewRooms(roomsAtStart);
  roomsAtStart = null;
}

/** A point dragged to `to` (live; `done`: a pattern's shape is made valid again, the point found again where it is). */
export function moveShapePoint(at: VertexRef, to: Point, done: boolean): void {
  const area = chosenArea(done);
  if (area) {
    const moved = moveVertex(area.shape, at, to);
    const shape = done ? normalizeShape(moved) : moved;
    area.set(shape.length ? shape : null);
    if (done) state.shapePoint = shape.length ? vertexAt(shape, to, 0.5) : null;
    if (!shape.length) state.shapeSelection = null;
  } else {
    // An end let go on the other end closes the wall or path (DM 2026-12-02).
    const closing = <T extends WallLine | PathLine>(moved: T) => (done ? closedByEnd(moved, at.index, state.scene.map.grid.cellWidth * 0.2) : null);
    const wall = selectedWallLine();
    if (wall) {
      const moved = moveWallPoint(wall, at.index, to);
      const closed = closing(moved);
      setWall(closed ?? moved, wall.id, done);
      if (closed) state.shapePoint = null;
      if (done) roomsAfterEdit();
    }
    const path = selectedPathLine();
    if (path) {
      const moved = moveWallPoint(path, at.index, to);
      const closed = closing(moved);
      setPath(closed ?? moved, path.id, done);
      if (closed) state.shapePoint = null;
    }
  }
  emit();
}

/** A click on an edge: a point there (one step), chosen – the same press drags it on. */
export function addShapePoint(at: VertexRef, point: Point): VertexRef {
  checkpoint('history.points');
  const area = chosenArea();
  if (area) area.set(insertVertex(area.shape, at, point));
  const wall = selectedWallLine();
  if (wall) setWall(insertWallPoint(wall, at.index - 1, point), wall.id);
  const path = selectedPathLine();
  if (path) setPath(insertWallPoint(path, at.index - 1, point), path.id);
  state.shapePoint = at;
  emit();
  return at;
}

/** Delete with a point chosen: that point goes (an element left with too few goes too); a point that is not there: nothing. */
export function removeShapePoint(at: VertexRef): void {
  if (!shapePointPosition(at)) return;
  checkpoint('history.points');
  const area = chosenArea();
  if (area) {
    // Without the corner an edge may cross another: made valid again.
    const shape = normalizeShape(removeVertex(area.shape, at));
    area.set(shape.length ? shape : null);
    if (!shape.length) state.shapeSelection = null;
  }
  const wall = selectedWallLine();
  if (wall) {
    const next = removeWallPoint(wall, at.index);
    setWall(next, wall.id);
    if (!next) {
      // The wall is gone: so are the openings on it.
      state.scene = { ...state.scene, mapAside: withOpenings(state.scene.mapAside, openings().filter((o) => o.wall !== wall.id)) };
      state.shapeSelection = null;
    }
  }
  const path = selectedPathLine();
  if (path) {
    const next = removeWallPoint(path, at.index);
    setPath(next, path.id);
    if (!next) state.shapeSelection = null;
  }
  state.shapePoint = null;
  emit();
}

/** Delete with no point chosen: the whole element goes (a wall with the openings on it). */
export function deleteSelectedShape(): void {
  const area = chosenArea();
  const wall = selectedWallLine();
  const opening = selectedOpening();
  const path = selectedPathLine();
  // A roof on a building is no area of its own: it goes by itself.
  const roof = area ? null : selectedRoof();
  const transition = selectedTransition();
  if (!area && !wall && !opening && !path && !roof && !transition) return;
  checkpoint('history.delete');
  if (roof) setRoof(null, roof.id);
  // A transition goes with its other end (a pair leads both ways).
  if (transition && state.scene.mapAside) state.scene = { ...state.scene, mapAside: withoutTransition(state.scene.mapAside, transition.id) };
  if (path) setPath(null, path.id);
  if (area) area.set(null);
  if (wall) {
    setWall(null, wall.id);
    state.scene = { ...state.scene, mapAside: withOpenings(state.scene.mapAside, openings().filter((o) => o.wall !== wall.id)) };
  }
  if (opening) setOpening(null, opening.id);
  // The others chosen with it (E-110) go too.
  const kind = state.shapeSelection?.kind;
  for (const id of state.shapeMore) {
    if (kind === 'pattern') setPattern(null, id);
    else if (kind === 'building') setBuilding(null, id);
    else if (kind === 'water') setWater(null, id);
    else if (kind === 'material') setMaterial(null, id);
    else if (kind === 'land') setLandPiece(null, id);
    else if (kind === 'roof') setRoof(null, id);
    else if (kind === 'path') setPath(null, id);
    else if (kind === 'opening') setOpening(null, id);
    else if (kind === 'wall') {
      setWall(null, id);
      state.scene = { ...state.scene, mapAside: withOpenings(state.scene.mapAside, openings().filter((o) => o.wall !== id)) };
    }
  }
  state.shapeSelection = null;
  state.shapeMore = [];
  state.shapePoint = null;
  emit();
}

/** Where the others chosen with the one chosen lie (E-110), to mark them: outlines and lines. */
export function chosenMoreMarks(): { areas: Polygon[]; lines: Point[][] } | null {
  const sel = state.shapeSelection;
  if (!sel || !state.shapeMore.length) return null;
  const ids = new Set(state.shapeMore);
  const cell = state.scene.map.grid.cellWidth;
  const of = <T extends { id: string }>(list: readonly T[]) => list.filter((x) => ids.has(x.id));
  switch (sel.kind) {
    case 'pattern': return { areas: of(patterns()).flatMap((x) => x.shape), lines: [] };
    case 'building': return { areas: of(buildings()).flatMap((x) => x.shape), lines: [] };
    case 'water': return { areas: of(shownWaters()).flatMap((x) => x.shape), lines: [] };
    case 'material': return { areas: of(shownMaterials()).flatMap((x) => x.shape), lines: [] };
    case 'land': return { areas: of(shownLand()).flatMap((x) => x.shape), lines: [] };
    case 'roof': return { areas: of(shownRoofs()).flatMap((x) => roofOutline(x, buildings())), lines: [] };
    case 'wall': return { areas: [], lines: of(walls()).map((w) => wallMiddle(w, wallThickness(w, cell))) };
    case 'path': return { areas: [], lines: of(pathLines()).map((x) => pathMiddle(x, cell)) };
    case 'opening': return { areas: [], lines: of(openings()).flatMap((o) => { const f = frameOf(o); return f ? [[f.from, f.to]] : []; }) };
    default: return null;
  }
}

/** How many of a kind are chosen (E-110), and the fields whose values differ among them – for the Properties. */
export function chosenSummary(): { count: number; differing: string[] } {
  const sel = state.shapeSelection;
  if (!sel || !state.shapeMore.length) return { count: sel ? 1 : 0, differing: [] };
  const list: readonly { id: string }[] =
    sel.kind === 'pattern' ? patterns() : sel.kind === 'building' ? buildings() : sel.kind === 'water' ? shownWaters() : sel.kind === 'material' ? shownMaterials() : sel.kind === 'land' ? shownLand() : sel.kind === 'roof' ? shownRoofs()
    : sel.kind === 'path' ? pathLines() : sel.kind === 'opening' ? openings() : sel.kind === 'wall' ? walls() : [];
  const ids = new Set([sel.id, ...state.shapeMore]);
  const chosen = list.filter((x) => ids.has(x.id)) as unknown as Record<string, unknown>[];
  // What is not part of the look: where it lies and what it is.
  const skip = new Set(['id', 'shape', 'points', 'wall', 'at', 'from', 'to', 'building']);
  const keys = new Set(chosen.flatMap((x) => Object.keys(x)).filter((k) => !skip.has(k)));
  const differing = [...keys].filter((k) => new Set(chosen.map((x) => JSON.stringify(x[k] ?? null))).size > 1).sort();
  return { count: chosen.length, differing };
}

/** The element chosen as it was when a move began, moved by (dx, dy) – live while dragging (`done`: let go). */
export function moveSelectedShape(base: Pattern | Building | Water | Roof | StoreyTransition | Material | Land | WallLine | PathLine | Zone | CavePiece, dx: number, dy: number, done = false): void {
  // A piece of the cave: dug where it is moved to, rock where it was.
  if ('cavePiece' in base) {
    liftedCave(done)?.set(base.shape.map((poly) => ({ outer: poly.outer.map(([x, y]) => [x + dx, y + dy] as [number, number]), holes: poly.holes.map((h) => h.map(([x, y]) => [x + dx, y + dy] as [number, number])) })));
    emit();
    return;
  }
  // A material (DC-161): its outline moved.
  if ('edgeSide' in base) {
    setMaterial({ ...base, shape: base.shape.map((poly) => ({ outer: poly.outer.map(([x, y]) => [x + dx, y + dy] as [number, number]), holes: poly.holes.map((h) => h.map(([x, y]) => [x + dx, y + dy] as [number, number])) })) }, base.id);
    emit();
    return;
  }
  // A transition: its point (the other end stays where it is).
  if ('toId' in base) {
    if (state.scene.mapAside) state.scene = { ...state.scene, mapAside: withTransitionMoved(state.scene.mapAside, base.id, base.x + dx, base.y + dy) };
    emit();
    return;
  }
  // A roof moves with its own outline; one on a building stays on it.
  if ('form' in base) {
    if (base.shape) setRoof({ ...base, shape: base.shape.map((poly) => ({ outer: poly.outer.map(([x, y]) => [x + dx, y + dy] as [number, number]), holes: poly.holes.map((h) => h.map(([x, y]) => [x + dx, y + dy] as [number, number])) })) }, base.id);
    emit();
    return;
  }
  if ('shape' in base) {
    const shape: Polygon[] = base.shape.map((poly) => ({
      outer: poly.outer.map(([x, y]) => [x + dx, y + dy] as [number, number]),
      holes: poly.holes.map((h) => h.map(([x, y]) => [x + dx, y + dy] as [number, number])),
    }));
    if ('texture' in base) setPattern({ ...base, shape }, base.id);
    else if ('floor' in base) {
      setBuilding({ ...base, shape }, base.id, done, true);
      if (done) roomsAfterEdit({ dx, dy });
    }
    else if ('shallowColor' in base) setWater({ ...base, shape }, base.id);
    else if ('secret' in base) setZone({ ...base, shape }, base.id, done);
    // A piece of ground (E-113): its outline.
    else setLandPiece({ ...base, shape }, base.id);
  } else if ('kind' in base) setPath(moveWall(base, dx, dy), base.id, done);
  else {
    setWall(moveWall(base, dx, dy), base.id, done);
    if (done) roomsAfterEdit({ dx, dy });
  }
  emit();
}

/** The element chosen itself (to move it from how it was). */
export function selectedShape(): Pattern | Building | Water | Roof | StoreyTransition | Material | Land | WallLine | PathLine | Opening | Zone | CavePiece | null {
  return selectedCavePiece() ?? selectedPattern() ?? selectedBuilding() ?? selectedWater() ?? selectedMaterial() ?? selectedLand() ?? selectedRoof() ?? selectedTransition() ?? selectedWallLine() ?? selectedPathLine() ?? selectedOpening() ?? selectedZone();
}

/* ---------- the simple walls of earlier maps (DC-150): a chain edited point by point ---------- */

const selectedWalls = () => new Set(state.selectedWallIds);

/** An end of the selected walls within `tol` of `p`, or null. */
export function wallJointAt(p: Point, tol: number): Point | null {
  const sel = selectedWalls();
  return nearestEnd(state.scene.walls.filter((w) => sel.has(w.id)), p, tol);
}

/** The point of the selected walls clicked: Delete removes it. */
export function chooseWallJoint(at: Point | null): void {
  state.wallJoint = at;
  emit();
}

/**
 * A press on a selected wall away from its ends: a point there – the wall split in two (one step),
 * the new point chosen. The two new ends, to drag on with the same press; null: no selected wall there.
 */
export function splitSelectedWall(p: Point, tol: number): WallEnd[] | null {
  const sel = selectedWalls();
  const id = wallAt(state.scene.walls.filter((w) => sel.has(w.id)), p, tol);
  const r = id ? splitWall(state.scene.walls, id, p, freshId('wall')) : null;
  if (!r) return null;
  checkpoint('history.points');
  state.scene.walls = r.walls;
  state.selectedWallIds = [...state.selectedWallIds, r.ends[1]!.id];
  state.wallJoint = r.at;
  recomputeVision();
  emit();
  return r.ends;
}

/** Delete with a point of the selected walls chosen: two walls meeting there become one; an end takes its wall (one step). */
export function removeSelectedWallJoint(): void {
  const at = state.wallJoint;
  if (!at) return;
  const next = removeJoint(state.scene.walls, selectedWalls(), at);
  state.wallJoint = null;
  if (next !== state.scene.walls) {
    checkpoint('history.points');
    state.scene.walls = next;
    const left = new Set(next.map((w) => w.id));
    state.selectedWallIds = state.selectedWallIds.filter((id) => left.has(id));
    recomputeVision();
  }
  emit();
}

/** The selected walls, as they were when a move began (`base`), moved by (dx, dy) – live (`done`: let go). */
export function moveSelectedWalls(base: readonly Wall[], dx: number, dy: number, done = false): void {
  state.scene.walls = moveWalls(base, selectedWalls(), dx, dy);
  if (done && state.wallJoint) state.wallJoint = null;
  recomputeVision(done);
  emit();
}

/* ---------- its look, in the Properties panel (DC-150: style and look swapped) ---------- */

/**
 * Changes of one field of one element in a row – a slider or a colour picker dragged – are one undo
 * step; a texture, a switch or a reset is a step of its own.
 */
let lastLook: { key: string; at: number } | null = null;
const LOOK_STEP_MS = 1500;

function lookStep(id: string, patch: Record<string, unknown>): void {
  const now = Date.now();
  const key = `${id}|${Object.keys(patch).sort().join(',')}`;
  const dragged = Object.values(patch).every((v) => typeof v === 'number' || (typeof v === 'string' && v.startsWith('#')));
  if (!dragged || !lastLook || lastLook.key !== key || now - lastLook.at > LOOK_STEP_MS) checkpoint('history.look');
  lastLook = dragged ? { key, at: now } : null;
}

export type PatternLookPatch = Partial<Pick<Pattern, 'texture' | 'rotation' | 'opacity' | 'outline' | 'softEdge'>> & { color?: string | null };

/** The chosen pattern's look changed: its texture, rotation, colour (null: none), opacity, outline, soft edge. */
export function updateSelectedPattern(patch: PatternLookPatch): void {
  const all = withMore(selectedPattern(), patterns());
  if (!all.length) return;
  lookStep(all[0]!.id, patch);
  const { color, ...rest } = patch;
  for (const p of all) {
    const next: Pattern = { ...p, ...rest };
    if (color === null) delete next.color;
    else if (color !== undefined) next.color = color;
    setPattern(next, p.id);
  }
  emit();
}

/**
 * The chosen pattern drawn earlier or later among the patterns (E-110): one step (`-1`, `1`) or to
 * the bottom or top. One undo step; nothing at the end it already is.
 */
export function reorderSelectedPattern(to: -1 | 1 | 'bottom' | 'top'): void {
  const p = selectedPattern();
  if (!p) return;
  const list = [...patterns()];
  const at = list.findIndex((x) => x.id === p.id);
  const target = to === 'bottom' ? 0 : to === 'top' ? list.length - 1 : Math.max(0, Math.min(list.length - 1, at + to));
  if (target === at) return;
  checkpoint('history.order');
  list.splice(at, 1);
  list.splice(target, 0, p);
  state.scene = { ...state.scene, mapAside: withPatterns(state.scene.mapAside, list) };
  emit();
}

/** Where the chosen pattern stands among the patterns: first, last, or between (for the order buttons). */
export function selectedPatternPlace(): { first: boolean; last: boolean } | null {
  const p = selectedPattern();
  if (!p) return null;
  const list = patterns();
  return { first: list[0]?.id === p.id, last: list.at(-1)?.id === p.id };
}

export type ZonePatch = Partial<Pick<Zone, 'name' | 'secret' | 'color'>> & { biome?: Zone['biome'] | null };

/** Area `id` changed in the Properties (E-110): name (not empty), secret, colour, fog biome (null: the map's). */
export function updateZone(id: string, patch: ZonePatch): void {
  const z = state.scene.zones.find((x) => x.id === id);
  if (!z || (patch.name !== undefined && !patch.name.trim())) return;
  lookStep(z.id, patch);
  const { biome, ...rest } = patch;
  const next: Zone = { ...z, ...rest };
  if (biome === null) delete next.biome;
  else if (biome !== undefined) next.biome = biome;
  setZone(next, z.id);
  emit();
}

export type WallLookPatch = Partial<Pick<WallLine, 'style' | 'thickness' | 'align' | 'shadow' | 'rounded' | 'order' | 'sight' | 'closed'>> & { color?: string | null; height?: number | null };

/** The chosen wall's look changed: its style (null: sight only), thickness (px), position, colour, shadow, corners, order, sight. */
export function updateSelectedWall(patch: WallLookPatch): void {
  const all = withMore(selectedWallLine(), walls());
  if (!all.length) return;
  lookStep(all[0]!.id, patch);
  const { color, align, height, ...rest } = patch;
  for (const w of all) {
    const next: WallLine = { ...w, ...rest };
    // No height: the plain shadow all round.
    if (height === null) delete next.height;
    else if (height !== undefined) next.height = height;
    if (color === null) delete next.color;
    else if (color !== undefined) next.color = color;
    if (align === 'center') delete next.align;
    else if (align !== undefined) next.align = align;
    if (!next.closed) delete next.closed;
    // Sight, thickness and position change what it blocks.
    setWall(next, w.id);
  }
  emit();
}

export type BuildingLookPatch = Partial<Pick<Building, 'floor' | 'wall' | 'thickness' | 'floorRotation' | 'rounded' | 'shadow'>> & { floorColor?: string | null; wallColor?: string | null; height?: number | null };

/** The chosen building's look changed: floor (null: none), walls (null: none), thickness (px), floor turn and colour, wall colour, corners, shadow. */
export function updateSelectedBuilding(patch: BuildingLookPatch): void {
  const all = withMore(selectedBuilding(), buildings());
  const { floorColor, wallColor, height, ...rest } = patch;
  // Neither floor nor walls: nothing would be left to see or choose.
  const nexts = all.map((b) => ({ ...b, ...rest }));
  if (!all.length || nexts.some((n) => n.floor === null && n.wall === null)) return;
  lookStep(all[0]!.id, patch);
  for (const next of nexts) {
    if (floorColor === null) delete next.floorColor;
    else if (floorColor !== undefined) next.floorColor = floorColor;
    if (wallColor === null) delete next.wallColor;
    else if (wallColor !== undefined) next.wallColor = wallColor;
    // No height: the plain shadow all round.
    if (height === null) delete next.height;
    else if (height !== undefined) next.height = height;
    if (!next.floorRotation) delete next.floorRotation;
    if (!next.rounded) delete next.rounded;
    if (!next.shadow) delete next.shadow;
    // Walls taken away: what they block changes, and the openings on them go.
    setBuilding(next, next.id);
  }
  emit();
}

/**
 * The chosen water's look changed (E-104): colours, depth, shore line, crust – in map px as stored.
 * Only what changed counts for the undo step, so a slider dragged (also the shore line's) is one.
 */
export function updateSelectedWater(next: WaterLook): void {
  const w = selectedWater();
  if (!w) return;
  const changed: Record<string, unknown> = {};
  for (const k of ['shallowColor', 'deepColor', 'depth'] as const) if (next[k] !== w[k]) changed[k] = next[k];
  if (next.kind !== w.kind) changed.kind = next.kind ?? 'water';
  if (next.crust !== w.crust) changed.crust = next.crust ?? 'none';
  if (!next.shore !== !w.shore) changed.shore = !!next.shore;
  else if (next.shore && w.shore) {
    if (next.shore.width !== w.shore.width) changed.shoreWidth = next.shore.width;
    if (next.shore.color !== w.shore.color) changed.shoreColor = next.shore.color;
  }
  if (Object.keys(changed).length === 0) return;
  lookStep(w.id, changed);
  // The others chosen with it take only what changed (E-110).
  const keys = (['shallowColor', 'deepColor', 'depth', 'shore', 'kind', 'crust'] as const).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(w[k]));
  for (const o of withMore(w, shownWaters())) {
    const updated: Water = o === w ? { ...w, ...next } : { ...o, ...Object.fromEntries(keys.map((k) => [k, next[k]])) };
    if (!updated.kind) delete updated.kind;
    if (updated.crust === undefined) delete updated.crust;
    setWater(updated, o.id);
  }
  emit();
}

export type PathLookPatch = Partial<Pick<PathLine, 'kind' | 'texture' | 'width' | 'smooth' | 'start' | 'end' | 'order' | 'blockLight' | 'closed'>>;

/** The chosen path's look changed (DC-156: kept changeable, unlike Dungeondraft): kind, texture, width (px), smoothing, ends, order, light. */
export function updateSelectedPath(patch: PathLookPatch): void {
  const all = withMore(selectedPathLine(), pathLines());
  if (!all.length) return;
  lookStep(all[0]!.id, patch);
  for (const path of all) {
    const next: PathLine = { ...path, ...patch };
    // Defaults are left out, as the tool writes them.
    if (next.smooth === 0) delete next.smooth;
    if (next.start === 'hard') delete next.start;
    if (next.end === 'hard') delete next.end;
    if (next.order === 'over') delete next.order;
    if (!next.blockLight || next.kind === 'cliff') delete next.blockLight;
    if (!next.closed) delete next.closed;
    setPath(next, path.id);
  }
  emit();
}

/* ---------- openings (DC-149): chosen, moved along a wall, their kind and look ---------- */

const openings = (): readonly Opening[] => state.scene.mapAside?.openings ?? [];

export function selectedOpening(): Opening | null {
  const s = state.shapeSelection;
  return s?.kind === 'opening' ? (openings().find((o) => o.id === s.id) ?? null) : null;
}

/** Where an opening lies now (its wall's middle, or its own ends). */
export function frameOf(o: Opening): OpeningFrame | null {
  const cell = state.scene.map.grid.cellWidth;
  // On a wall drawn as a line or a building's (DC-154).
  const w = o.wall !== undefined ? allWallLines(state.scene.mapAside).find((x) => x.id === o.wall) : undefined;
  return openingFrame(o, w ? wallMiddle(w, wallThickness(w, cell)) : null, cell);
}

/** The opening under the pointer (on its line, within `tol`): chosen. */
export function pickOpening(p: Point, tol: number): boolean {
  for (const o of [...openings()].reverse()) {
    if (!pickable(o)) continue;
    const f = frameOf(o);
    if (!f) continue;
    const dx = f.to.x - f.from.x;
    const dy = f.to.y - f.from.y;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - f.from.x) * dx + (p.y - f.from.y) * dy) / len2));
    if (Math.hypot(f.from.x + t * dx - p.x, f.from.y + t * dy - p.y) <= tol) {
      selectShape({ kind: 'opening', id: o.id });
      emit();
      return true;
    }
  }
  return false;
}

/** `final` false while dragging: sight is a preview until let go. */
function setOpening(next: Opening | null, id: string, final = true): void {
  const list = next ? openings().map((o) => (o.id === id ? next : o)) : openings().filter((o) => o.id !== id);
  state.scene = { ...state.scene, mapAside: withOpenings(state.scene.mapAside, list) };
  recomputeVision(final);
}

/**
 * The opening chosen, dragged: on a wall it slides along it (or onto another wall) to the pointer;
 * free, it moves by (dx, dy). `done`: let go.
 */
export function moveOpening(base: Opening, p: Point, dx: number, dy: number, tol: number, done = false, free = false): void {
  if (base.wall !== undefined) {
    const cell = state.scene.map.grid.cellWidth;
    // Slid along a wall, on the grid as when placed (DC-149); Alt: exactly where it is.
    const spot = snappedOpeningSpot(wallPlaceAt(allWallLines(state.scene.mapAside), p, tol * 4, (l) => wallThickness(l, cell)), openingWidth(base, cell), free);
    if (!spot) {
      if (done) recomputeVision();
      return;
    }
    setOpening({ ...base, wall: spot.wall.id, at: spot.at }, base.id, done);
  } else if (base.from && base.to) {
    setOpening({ ...base, from: { x: base.from.x + dx, y: base.from.y + dy }, to: { x: base.to.x + dx, y: base.to.y + dy } }, base.id, done);
  }
  emit();
}

/**
 * The chosen free-standing opening turned by `degrees` about its middle (DC-149: Shift + mouse wheel,
 * as Dungeondraft turns a portal); turns in quick succession are one undo step. False: none chosen, or
 * it lies in a wall.
 */
export function rotateSelectedOpening(degrees: number): boolean {
  const o = selectedOpening();
  if (!o || !o.from || !o.to || o.wall !== undefined) return false;
  const cx = (o.from.x + o.to.x) / 2;
  const cy = (o.from.y + o.to.y) / 2;
  const a = (degrees * Math.PI) / 180;
  const turn = (q: Point): Point => ({ x: cx + (q.x - cx) * Math.cos(a) - (q.y - cy) * Math.sin(a), y: cy + (q.x - cx) * Math.sin(a) + (q.y - cy) * Math.cos(a) });
  // Turns in quick succession are one step, as a slider dragged.
  lookStep(o.id, { turn: degrees });
  setOpening({ ...o, from: turn(o.from), to: turn(o.to) }, o.id);
  emit();
  return true;
}

export type OpeningPatch = Partial<Pick<Opening, 'kind' | 'look' | 'width' | 'flipped' | 'open'>>;

/** The chosen opening's kind, look, width (px), turn or start state changed (a width dragged is one step). */
export function updateSelectedOpening(patch: OpeningPatch): void {
  const all = withMore(selectedOpening(), openings());
  if (!all.length) return;
  lookStep(all[0]!.id, patch);
  for (const o of all) {
    const next: Opening = { ...o, ...patch };
    if (patch.flipped === false) delete next.flipped;
    // Only doors start open; a hole has no picture of its own.
    if (patch.open === false || (next.kind !== 'door' && next.kind !== 'secret-door')) delete next.open;
    if (patch.kind === 'hole' && patch.look === undefined) next.look = null;
    setOpening(next, o.id);
  }
  emit();
}
