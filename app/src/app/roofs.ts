/**
 * Roofs (DC-160, E-109): the roof tool puts a roof on a building clicked (one there: it is chosen) or
 * over a rectangle dragged; its form, texture, colour and overhang come from the tool's options, a
 * gable roof's ridge along the longer side. The map's sun lights them all. The DM's view shows them
 * not at all, see-through or full; while a scene is played it leaves out those the TV has open – a
 * player character under one, or opened by hand (`roofsOpen`). Every change is one undo step.
 */
import type { Polygon } from '../core/poly/types';
import { coverRoofs } from '../core/buildingFloors';
import { drawnStoreys } from '../core/roughLand';
import { massAbove, massRoofs } from '../core/terrainSteps';
import { ceilingParts, wholeRevealed } from '../core/projection';
import { autoRidge, DEFAULT_SUN, inShape, roofClosed, roofFootprint, roofOutline } from '../core/roofs';
import type { Building, Roof } from '../core/sidecar';
import { buildingsOf, roofsOf, withRoofs } from '../core/storeys';
import type { RoofShape } from '../render/pixi/roof-layer';
import { ceilingPictureUrl, checkpoint, emit, freshId, pickable, selectShape, setTool, state } from './store';
import { ceilingImage, ceilingImagesVersion } from './ceilingImages';
import { textureImage, textureImagesVersion } from './textureImages';
import { shownInEditor } from './editorFlags';

export type RoofOptions = typeof state.roofOptions;
export type RoofView = typeof state.roofView;

export function shownRoofs(): readonly Roof[] {
  return roofsOf(state.scene.mapAside);
}

function shownBuildings(): readonly Building[] {
  return buildingsOf(state.scene.mapAside);
}

/** The roofs of the storey shown replaced (only a look: sight stays as it is). */
export function setRoofs(roofs: readonly Roof[]): void {
  state.scene = { ...state.scene, mapAside: withRoofs(state.scene.mapAside, roofs) };
}

/** Changes an option; any change makes the roof tool the one in use. */
export function setRoofOption(patch: Partial<RoofOptions>): void {
  if (state.tool !== 'roofs') setTool('roofs');
  const o = { ...state.roofOptions, ...patch };
  o.overhang = Math.max(0, Math.min(2, o.overhang));
  state.roofOptions = o;
  emit();
}

/** How the DM's view shows roofs. */
export function setRoofView(view: RoofView): void {
  state.roofView = view;
  emit();
}

/** Where the light comes from for the map's roofs, degrees clockwise from north (one undo step). */
export function setSun(degrees: number): void {
  const sun = ((Math.round(degrees) % 360) + 360) % 360;
  if (sun === (state.scene.map.sun ?? DEFAULT_SUN)) return;
  checkpoint('roofs.sun');
  state.scene = { ...state.scene, map: { ...state.scene.map, sun } };
  emit();
}

/** The topmost roof whose outline (overhang included) holds `p`. */
export function roofAt(p: { x: number; y: number }): Roof | null {
  const buildings = shownBuildings();
  return [...shownRoofs()].reverse().find((r) => pickable(r) && inShape(roofOutline(r, buildings), p)) ?? null;
}

/** A new roof as the tool's options say, over `shape` (a gable's ridge along its longer side). */
function newRoof(over: { building: string } | { shape: Polygon[] }, shape: readonly Polygon[]): Roof {
  const o = state.roofOptions;
  return {
    id: freshId('roof'),
    ...over,
    form: o.form,
    texture: o.texture,
    ...(o.color ? { color: o.color } : {}),
    overhang: o.overhang * state.scene.map.grid.cellWidth,
    ridge: autoRidge(shape),
  };
}

function choose(id: string): void {
  selectShape({ kind: 'roof', id });
}

/**
 * A click with the roof tool: a roof there is chosen; else a building there without a roof gets one.
 * False: neither (a rectangle may be dragged instead).
 */
export function roofToolClick(p: { x: number; y: number }): boolean {
  const there = roofAt(p);
  if (there) {
    choose(there.id);
    emit();
    return true;
  }
  const roofed = new Set(shownRoofs().flatMap((r) => (r.building ? [r.building] : [])));
  const building = [...shownBuildings()].reverse().find((b) => !roofed.has(b.id) && inShape(b.shape, p));
  if (!building) return false;
  const roof = newRoof({ building: building.id }, building.shape);
  checkpoint('tool.roof');
  setRoofs([...shownRoofs(), roof]);
  choose(roof.id);
  emit();
  return true;
}

/** A rectangle dragged with the roof tool: a roof of its own over it. */
export function drawRoofPart(part: Polygon): void {
  const roof = newRoof({ shape: [part] }, [part]);
  checkpoint('tool.roof');
  setRoofs([...shownRoofs(), roof]);
  choose(roof.id);
  emit();
}

/* ---------- on the TV, by hand (DC-160) ---------- */

/** Whether the TV shows roof `roof` closed now: as set by hand in the scene, else while no player character is under it. */
export function roofClosedNow(roof: Roof): boolean {
  const pcs = state.scene.tokens.filter((t) => t.kind === 'pc');
  return roofClosed(roofFootprint(roof, shownBuildings()), pcs, state.scene.roofsOpen[roof.id]);
}

/** Roof `id` opened (`true`) or closed (`false`) by hand in the scene, or left to the figures (`undefined`). */
export function setRoofOpen(id: string, open: boolean | undefined): void {
  if (state.scene.roofsOpen[id] === open) return;
  checkpoint('roofs.byHand');
  const roofsOpen = { ...state.scene.roofsOpen };
  if (open === undefined) delete roofsOpen[id];
  else roofsOpen[id] = open;
  state.scene = { ...state.scene, roofsOpen };
  emit();
}

/* ---------- the DM's view ---------- */

let covers: { inputs: readonly unknown[]; key: string; roofs: readonly Roof[] } = { inputs: [], key: '[]', roofs: [] };

/**
 * What lies over the storey shown without being a roof drawn on it: the ground of the storey above
 * (E-113) and what covers buildings that go on above (DC-201). The same list while nothing of it changed.
 */
export function shownCovers(): readonly Roof[] {
  const aside = state.scene.mapAside;
  const { widthPx, heightPx } = state.scene.map;
  const cell = state.scene.map.grid.cellWidth;
  const inputs = [aside?.storeys, aside?.storey, widthPx, heightPx, cell];
  if (inputs.every((x, i) => x === covers.inputs[i])) return covers.roofs;
  const at = aside ? aside.storeys.findIndex((s) => s.id === aside.storey) : -1;
  const now = aside ? [...massRoofs(drawnStoreys(aside.storeys, state.scene.map, cell), at, widthPx, heightPx), ...coverRoofs(aside.storeys, at)] : [];
  const key = JSON.stringify(now);
  covers = { inputs, key, roofs: key === covers.key ? covers.roofs : now };
  return covers.roofs;
}

/** The storey whose ground the ceiling `id` of the storey shown is (`massAbove`); null: no such ceiling. */
function massStorey(id: string): string | null {
  const aside = state.scene.mapAside;
  if (!aside || !id.startsWith('mass-')) return null;
  const { widthPx, heightPx } = state.scene.map;
  const at = aside.storeys.findIndex((s) => s.id === aside.storey);
  return massAbove(drawnStoreys(aside.storeys, state.scene.map, state.scene.map.grid.cellWidth), at, widthPx, heightPx).find((m) => m.roof.id === id)?.storey ?? null;
}

let unmassed: { from: readonly Roof[]; out: readonly Roof[] } = { from: [], out: [] };

/** `covers` without the ground of the storey above (`massRoofs`): what a building's floors cover stays. The same list while `covers` is. */
function withoutMass(covers: readonly Roof[]): readonly Roof[] {
  if (unmassed.from !== covers) unmassed = { from: covers, out: covers.filter((r) => !r.id.startsWith('mass-')) };
  return unmassed.out;
}

/** The same empty list every time: the view compares by identity. */
const NO_ROOFS: readonly RoofShape[] = [];

let drawn: { inputs: readonly unknown[]; shapes: RoofShape[] } | null = null;

/**
 * The roofs the DM's view draws and how see-through: none when switched off; while a scene is played,
 * not those the TV has open. A roof whose texture is still loading waits for it.
 */
export function roofShapes(): { shapes: readonly RoofShape[]; alpha: number } {
  const view = state.roofView;
  if (view === 'off') return { shapes: NO_ROOFS, alpha: 1 };
  // Hidden in the editor (E-110): not drawn while the map is edited.
  const own = shownInEditor(shownRoofs());
  // While the map is edited, the ground above does not lie over the storey worked on (E-114): only its outline shows.
  const over = state.layer === 'map' ? withoutMass(shownCovers()) : shownCovers();
  const buildings = shownBuildings();
  const cell = state.scene.map.grid.cellWidth;
  const sun = state.scene.map.sun ?? DEFAULT_SUN;
  const playing = state.ws === 'play' && state.layer === 'scene';
  // Built again only when something they are made of changed.
  // What ceilings show (DC-200): the storey above, over the whole map.
  const above = own.some((r) => r.ceiling) || over.some((r) => r.ceiling) ? ceilingPictureUrl(state.mapFile, state.scene.mapAside) : null;
  const { widthPx, heightPx } = state.scene.map;
  // While a scene is played, the ground of the storeys above shows as on the TV (DM 2026-12-05): only what is
  // explored up there, what is only remembered darker – unless the DM switched the fog off for himself.
  const fogged = playing && !state.dmFogHidden && !wholeRevealed(state.scene.fog.revealed, widthPx, heightPx);
  const fogs = fogged ? state.scene.sceneAside?.fogs : undefined;
  const inputs = [own, over, buildings, cell, sun, textureImagesVersion(), playing, playing ? state.scene.tokens : null, playing ? state.scene.roofsOpen : null, above, ceilingImagesVersion(), widthPx, heightPx, fogged, fogs];
  if (!drawn || drawn.inputs.length !== inputs.length || drawn.inputs.some((x, i) => x !== inputs[i])) {
    const roofs = over.length ? [...own, ...over] : own;
    const shown = playing ? roofs.filter(roofClosedNow) : roofs;
    drawn = {
      inputs,
      shapes: shown.flatMap((roof) => {
        if (roof.ceiling) {
          // Still loading: plain meanwhile.
          const image = above ? ceilingImage(above, emit) : null;
          const storey = fogged ? massStorey(roof.id) : null;
          if (storey && roof.shape) {
            const fog = fogs?.[storey] ?? { revealed: [], remembered: [] };
            const cut = ceilingParts(roof.shape, [], [], fog, cell);
            const shape = (part: Polygon, i: number, brightness: number) => ({
              key: `${roof.id}:${brightness}:${i}:${JSON.stringify(part)}:ceiling:${image ? above : ''}:${widthPx}x${heightPx}`,
              part, form: 'flat' as const, ridge: 0, color: null, image, cellPx: cell, sun, brightness, level: { width: widthPx, height: heightPx },
            });
            return [...cut.parts.map((p, i) => shape(p, i, 1)), ...cut.faded.map((p, i) => shape(p, i, 0.55))];
          }
          return roofOutline(roof, buildings).map((part, i) => ({
            key: `${roof.id}:${i}:${JSON.stringify(part)}:ceiling:${image ? above : ''}:${widthPx}x${heightPx}`,
            part, form: 'flat' as const, ridge: 0, color: null, image, cellPx: cell, sun, brightness: 1, level: { width: widthPx, height: heightPx },
          }));
        }
        // Still loading: tiles in its colour meanwhile.
        const image = roof.texture ? textureImage(roof.texture) : null;
        return roofOutline(roof, buildings).map((part, i) => ({
          key: `${roof.id}:${i}:${JSON.stringify(part)}:${roof.form}:${roof.ridge}:${roof.color ?? ''}:${image ? roof.texture : ''}:${cell}:${sun}`,
          part, form: roof.form, ridge: roof.ridge, color: roof.color ?? null, image, cellPx: cell, sun, brightness: 1,
        }));
      }),
    };
  }
  return { shapes: drawn.shapes, alpha: view === 'translucent' ? 0.45 : 1 };
}
