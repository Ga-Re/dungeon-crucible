/**
 * The painted ground's files (E-102, DC-146): the weights of a storey as PNG in the map's data
 * folder (`<map file without .json>.data/<storey>.weights.png`, slots 5–8 in `.weights2.png`) –
 * read once when a map shows, written when the campaign is saved. Kept apart from the brush so
 * saving does not pull in the texture library.
 */
import { decodePng, encodePng, type RgbaImage, type Zlib } from '../core/png';
import { emptyTerrain, terrainSize, usesUpperSlots, weightsFileNames, type TerrainWeights } from '../core/terrain';
import { assetUrlFor } from '../platform/asset-url';
import { absolutePath, isDesktop, listFiles, writeMapData } from '../platform/bridge';
import { isMapDataFile, mapDataDirOf, renderFileOf } from '../platform/map-data';
import { notePicture } from './mapPicture';
import { emit, log, shownTerrainKey, state } from './store';
import {
  isTerrainDirty, isTerrainUnreadable, markTerrainUnreadable, nextTerrainRevision, setTerrainEntry, terrainEntriesOf, terrainEntry,
} from './terrainState';

/* ---------- compression (the browser's zlib) ---------- */

async function through(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const body = new Response(data as BlobPart).body;
  if (!body) throw new Error('no stream');
  return new Uint8Array(await new Response(body.pipeThrough(stream)).arrayBuffer());
}
export const deflate: Zlib = (d) => through(d, new CompressionStream('deflate'));
export const inflate: Zlib = (d) => through(d, new DecompressionStream('deflate'));

const loading = new Set<string>();

export const dataDir = (mapFile: string) => mapDataDirOf(mapFile) ?? `${mapFile}.data`;

/** A file of a map's data folder as it is (it is there: anything refused is an error, never "no file"). */
export async function readDataFile(rel: string): Promise<Uint8Array> {
  const res = await fetch(assetUrlFor(await absolutePath(rel)));
  if (!res.ok) throw new Error(`HTTP ${String(res.status)}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** One file of the weights. */
async function readWeightsFile(rel: string): Promise<RgbaImage> {
  return decodePng(await readDataFile(rel), inflate);
}

/** The data files (weights, pictures) of map file `from` copied for map file `to` (a duplicate with everything, E-102). */
export async function copyMapData(from: string, to: string): Promise<void> {
  const dir = dataDir(from);
  for (const rel of await listFiles(dir)) {
    const name = rel.slice(dir.length + 1);
    if (isMapDataFile(name)) await writeMapData(to, name, await readDataFile(rel));
  }
}

/**
 * The weights of the storey shown, read once when the map shows; a map without files gets empty
 * weights – a map built without a picture its first slot everywhere – (nothing to write until painted). Files that cannot be read, or slots 5–8 that do not fit
 * slots 1–4, are never written over: the brush stays off for that storey.
 */
export async function loadShownTerrain(): Promise<void> {
  const key = shownTerrainKey();
  const mapFile = state.mapFile;
  if (!mapFile.endsWith('.json') || terrainEntry(key) || loading.has(key) || isTerrainUnreadable(key) || !isDesktop()) return;
  const storey = state.scene.mapAside?.storey ?? 'eg';
  // The size now: the DM may show another map before the files are read.
  const m = state.scene.map;
  const size = terrainSize(m.widthPx, m.heightPx, m.grid.cellWidth);
  // A map built without a picture has nothing below its ground: its first slot fills it (Dungeondraft) –
  // on its lowest storey only; one above starts open (DC-160: where nothing is built, the storey below shows).
  const lowest = (state.scene.mapAside?.storeys[0]?.id ?? storey) === storey;
  const built = !state.mapResource && lowest;
  const names = weightsFileNames(storey);
  const dir = dataDir(mapFile);
  loading.add(key);
  try {
    const present = new Set(await listFiles(dir));
    const has = (name: string) => present.has(`${dir}/${name}`);
    let weights: TerrainWeights;
    if (!has(names.a)) {
      if (has(names.b)) throw new Error(`${names.b} without ${names.a}`);
      weights = emptyTerrain(size.width, size.height, built ? 0 : null);
    } else {
      const ia = await readWeightsFile(`${dir}/${names.a}`);
      weights = emptyTerrain(ia.width, ia.height);
      weights.a.set(ia.data);
      if (has(names.b)) {
        const ib = await readWeightsFile(`${dir}/${names.b}`);
        if (ib.width !== ia.width || ib.height !== ia.height) throw new Error(`${names.b} does not fit ${names.a}`);
        weights.b.set(ib.data);
      }
    }
    const revision = nextTerrainRevision();
    // As read: nothing to write until painted.
    setTerrainEntry(key, { weights, revision, saved: { weights, revision }, upperFile: has(names.b) });
    // Its picture for the TV (DC-152): missing, it is painted now.
    notePicture(key, has(renderFileOf(storey)));
  } catch (e) {
    markTerrainUnreadable(key);
    log('log.terrainUnreadable', { file: `${dir}/${names.a}`, error: String(e) });
  } finally {
    loading.delete(key);
    emit();
  }
}

/** Whether the weights of the storey shown could not be read (the brush is off). */
export function shownTerrainUnreadable(): boolean {
  return isTerrainUnreadable(shownTerrainKey());
}

/* ---------- saving ---------- */

/** Writes the changed weights of a map's storeys into its data folder. */
export async function saveTerrain(mapFile: string): Promise<void> {
  for (const [storey, e] of terrainEntriesOf(mapFile)) {
    if (!isTerrainDirty(e)) continue;
    const { weights, revision } = e;
    const names = weightsFileNames(storey);
    const upper = usesUpperSlots(weights) || e.upperFile;
    // Both files from the same moment: a stroke may go on painting while they are written.
    const { width, height } = weights;
    const dataA = new Uint8Array(weights.a);
    const dataB = upper ? new Uint8Array(weights.b) : null;
    const a = await encodePng({ width, height, data: dataA }, deflate);
    const b = dataB ? await encodePng({ width, height, data: dataB }, deflate) : null;
    await writeMapData(mapFile, names.a, a);
    if (b) {
      await writeMapData(mapFile, names.b, b);
      e.upperFile = true;
    }
    e.saved = { weights, revision };
  }
}
