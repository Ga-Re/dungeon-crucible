/**
 * Exporting the map open (E-98): its own state or one of its scenes, one storey, as a picture, a
 * Universal VTT file or pages to print – later also a Foundry scene. Pending changes are saved
 * first; the source is read as its files and the open map's terrain hold it. Written where the DM
 * picks, through the main process (never inside the root folder).
 */
import { readDocument } from '../../core/documents';
import { exportArea, imageFormatFor, type AreaError, type ExportArea } from '../../core/export/area';
import { printLayout, PRINT_DPI, type Paper } from '../../core/export/print';
import { buildUvtt } from '../../core/export/uvtt';
import { exportWalls } from '../../core/export/walls';
import { sceneFromDocuments } from '../../core/persistence';
import type { Scene } from '../../core/scene';
import { MapSidecarSchema, SceneOverrideSchema, type MapSidecar } from '../../core/sidecar';
import type { MessageKey } from '../../i18n/en';
import type { Translate } from '../../i18n/i18n';
import { readText, saveExport } from '../../platform/bridge';
import type { SaveExportKind, SaveExportPayload } from '../../platform/desktop-api';
import { campaignPath, saveCampaign, scenesOnMap, urlForResource } from '../campaign';
import { assetExtras, exportWallsOf, latestMap, openSceneDoc, state } from '../store';
import { terrainOf } from '../terrain';
import { openPicture, renderPicture, type PictureLook, type PictureSource } from './picture';
import { base64, withDpi } from './png';

export type ExportTarget = 'image' | 'uvtt' | 'print';

export interface ExportRequest {
  readonly target: ExportTarget;
  /** `map`: the map's own state (as in the Map Forge); else a scene's path. */
  readonly source: string;
  /** The storey; empty: the map itself. */
  readonly storey: string;
  /** Picture and UVTT; print is always 256 dpi. */
  readonly pxPerCell: number;
  readonly format: 'webp' | 'png';
  readonly look: PictureLook;
  readonly paper: Paper;
}

export type ExportOutcome = { ok: true; file: string; warnings: MessageKey[] } | { ok: false; error: MessageKey };

/** What the dialog offers for the map open: its scenes and storeys. Null: no map open. */
export async function exportChoices(): Promise<{ name: string; scenes: { path: string; name: string }[]; storeys: { id: string; name: string }[] } | null> {
  const file = state.mapFile;
  const map = file ? latestMap(file) : null;
  if (!file || !map) return null;
  const storeys = [...map.storeys].sort((a, b) => a.level - b.level).map((s) => ({ id: s.id, name: s.name }));
  return { name: map.name, scenes: await scenesOnMap(file), storeys };
}

/** The scene to export and its map's terrain; null: it cannot be read. */
async function loadSource(source: string, storey: string): Promise<{ src: PictureSource; map: MapSidecar } | null> {
  const file = state.mapFile;
  if (!file) return null;
  await saveCampaign();
  const map = latestMap(file) ?? readMap(await readText(file));
  if (!map) return null;
  let ov = null;
  if (source !== 'map') {
    ov = openSceneDoc(source);
    if (!ov) {
      const r = readDocument('scene', SceneOverrideSchema, await readText(campaignPath(source)));
      ov = r.ok ? r.value : null;
    }
    if (!ov || ov.mapSidecar !== file) return null;
  }
  const scene: Scene = sceneFromDocuments(map, ov, await urlForResource(map.resource), undefined, ov ? 'scene' : 'map', storey);
  return { src: { scene, terrain: terrainOf(file) }, map };
}

function readMap(text: string): MapSidecar | null {
  const r = readDocument('map', MapSidecarSchema, text);
  return r.ok ? r.value : null;
}

const AREA_ERRORS: Record<AreaError, MessageKey> = { turnedGrid: 'export.error.turnedGrid', unevenCells: 'export.error.unevenCells', empty: 'export.error.empty' };

/** A file name of `name` that any system and the zip check take. */
function fileSafe(name: string): string {
  return name.replace(/[^\p{L}\p{N} _-]+/gu, '-').replace(/^[-\s]+|[-\s]+$/g, '') || 'Karte';
}

/** An export made, ready to be written: its kind, a file name, its contents and what to tell the DM. */
export interface BuiltExport {
  readonly kind: SaveExportKind;
  readonly name: string;
  readonly payload: SaveExportPayload;
  readonly warnings: MessageKey[];
}

/** Runs an export and writes it where the DM picks; null: cancelled in the save dialog. `progress` gets 0…1. */
export async function runExport(req: ExportRequest, t: Translate, progress: (done: number) => void, signal?: AbortSignal): Promise<ExportOutcome | null> {
  const built = await buildExport(req, t, progress, signal);
  if ('error' in built) return { ok: false, error: built.error };
  const r = await saveExport(built.kind, built.name, built.payload);
  if (!r) return null;
  if (r.ok) return { ok: true, file: r.file, warnings: built.warnings };
  return { ok: false, error: r.error === 'insideRoot' ? 'log.mapExportInsideRoot' : 'log.exportFailed' };
}

/** Makes an export: what is written, or why it cannot be. */
export async function buildExport(req: ExportRequest, t: Translate, progress: (done: number) => void, signal?: AbortSignal): Promise<BuiltExport | { error: MessageKey }> {
  const loaded = await loadSource(req.source, req.storey);
  if (!loaded) return { error: 'export.error.source' };
  const { src } = loaded;
  const px = req.target === 'print' ? PRINT_DPI : req.pxPerCell;
  const area = exportArea(src.scene.map, px);
  if ('error' in area) return { error: AREA_ERRORS[area.error] };
  const storeyName = req.storey ? src.scene.map.storeys?.find((s) => s.id === req.storey)?.name : undefined;
  const name = fileSafe(storeyName ? `${loaded.map.name} ${storeyName}` : loaded.map.name);
  const warnings: MessageKey[] = [];
  if (req.target === 'image') {
    const fmt = imageFormatFor(area.width, area.height, req.format);
    if (fmt.large) warnings.push('export.warn.large');
    const pic = await renderPicture(src, area, req.look, fmt.format, progress, signal);
    return { kind: pic.format, name, payload: pic.bytes, warnings };
  }
  if (req.target === 'uvtt') return exportUvtt(src, area, req, name, warnings, progress, signal);
  return exportPrint(src, area, req, name, t, progress, signal);
}

/** The lights of the map and its assets that are on (figures are not exported, nor their light). */
function lightsOf(sc: Scene) {
  return [...sc.lights, ...(assetExtras(sc).lights ?? [])].filter((l) => l.on && l.dimFt > 0);
}

async function exportUvtt(src: PictureSource, area: ExportArea, req: ExportRequest, name: string, warnings: MessageKey[], progress: (done: number) => void, signal?: AbortSignal): Promise<BuiltExport> {
  const fmt = imageFormatFor(area.width, area.height, req.format);
  if (fmt.large) warnings.push('export.warn.large');
  const pic = await renderPicture(src, area, req.look, fmt.format, (d) => progress(d * 0.9), signal);
  const w = exportWallsOf(src.scene, src.terrain);
  const walls = exportWalls(w.walls, { tolerance: area.cell / 20, sightOnly: w.sightOnly, moveOnly: w.moveOnly });
  if (walls.tooMany) warnings.push('export.warn.walls');
  const uvtt = buildUvtt({ area, walls: walls.walls, lights: lightsOf(src.scene), feetPerCell: src.scene.map.grid.feetPerCell, image: base64(pic.bytes), bakedLighting: req.look.light });
  progress(1);
  return { kind: 'dd2vtt', name, payload: new TextEncoder().encode(JSON.stringify(uvtt)), warnings };
}

/** Thickness and length of the cut marks, and the labels' size (px at 256 dpi). */
const MARK = { width: 3, length: 50 };
const LABEL_PX = 28;

async function exportPrint(src: PictureSource, area: ExportArea, req: ExportRequest, name: string, t: Translate, progress: (done: number) => void, signal?: AbortSignal): Promise<BuiltExport> {
  const layout = printLayout(area.width, area.height, req.paper);
  const entries: { name: string; bytes: Uint8Array }[] = [];
  const page = () => {
    const c = document.createElement('canvas');
    c.width = layout.page.width;
    c.height = layout.page.height;
    const g = c.getContext('2d');
    if (!g) throw new Error('No 2D context for a page');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#000000';
    g.font = `${LABEL_PX}px sans-serif`;
    g.textBaseline = 'middle';
    return { c, g };
  };
  const png = async (c: HTMLCanvasElement) => {
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
    if (!blob) throw new Error('A page could not be written');
    return withDpi(new Uint8Array(await blob.arrayBuffer()), PRINT_DPI);
  };
  const session = await openPicture(src, area, req.look);
  try {
    let n = 0;
    for (const p of layout.pages) {
      const { c, g } = page();
      await session.region(p.src, g, p.dst.x, p.dst.y, signal);
      // Cut marks at the picture's corners, out in the margin.
      g.strokeStyle = '#000000';
      g.lineWidth = MARK.width;
      for (const [x, y, dx, dy] of [[p.dst.x, p.dst.y, -1, -1], [p.dst.x + p.dst.width, p.dst.y, 1, -1], [p.dst.x, p.dst.y + p.dst.height, -1, 1], [p.dst.x + p.dst.width, p.dst.y + p.dst.height, 1, 1]] as const) {
        g.beginPath();
        g.moveTo(x + dx * 8, y);
        g.lineTo(x + dx * (8 + MARK.length), y);
        g.moveTo(x, y + dy * 8);
        g.lineTo(x, y + dy * (8 + MARK.length));
        g.stroke();
      }
      // Right of the top left cut mark.
      g.fillText(t('export.print.pageLabel', { map: name, page: p.label, n: ++n, of: layout.pages.length }), p.dst.x + MARK.length + 24, p.dst.y / 2);
      entries.push({ name: `${name} ${p.label}.png`, bytes: await png(c) });
      progress(n / (layout.pages.length + 1));
    }
  } finally {
    session.destroy();
  }
  // The overview: the whole map small, with each page's part and label.
  const room = { width: layout.page.width - 2 * layout.margin, height: layout.page.height - 2 * layout.margin - LABEL_PX * 2 };
  const small = Math.max(1, Math.floor(Math.min(room.width / area.cols, room.height / area.rows)));
  const smallArea = exportArea(src.scene.map, small);
  if (!('error' in smallArea)) {
    const { c, g } = page();
    const ov = await openPicture(src, smallArea, req.look);
    try {
      await ov.region({ x: 0, y: 0, width: smallArea.width, height: smallArea.height }, g, layout.margin, layout.margin + LABEL_PX * 2, signal);
    } finally {
      ov.destroy();
    }
    const k = small / PRINT_DPI;
    g.strokeStyle = '#d0302f';
    g.fillStyle = '#d0302f';
    g.lineWidth = 3;
    for (const p of layout.pages) {
      const x = layout.margin + p.src.x * k;
      const y = layout.margin + LABEL_PX * 2 + p.src.y * k;
      g.strokeRect(x, y, p.src.width * k, p.src.height * k);
      g.fillText(p.label, x + 10, y + LABEL_PX);
    }
    g.fillStyle = '#000000';
    g.fillText(t('export.print.overview', { map: name, n: layout.pages.length }), layout.margin, layout.margin + LABEL_PX / 2);
    entries.unshift({ name: `${name} ${t('export.print.overviewFile')}.png`, bytes: await png(c) });
  }
  progress(1);
  return { kind: 'zip', name: `${name} ${t('export.print.zipSuffix')}`, payload: entries, warnings: [] };
}
