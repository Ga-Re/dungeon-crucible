/**
 * The cave masks' files (DC-155, E-108): `<storey>.cave.png` in the map's folder, read once when a map
 * shows (none: all rock, nothing dug), written when the campaign is saved – only while the storey has
 * a cave. A file that cannot be read is never written over: the cave tool stays off for that storey.
 */
import { caveFileData, caveFileName, caveFromFile, emptyCave } from '../core/cave';
import { decodePng, encodePng } from '../core/png';
import { terrainSize } from '../core/terrain';
import { isDesktop, listFiles, writeMapData } from '../platform/bridge';
import { caveEntriesOf, caveEntry, isCaveDirty, isCaveUnreadable, markCaveUnreadable, nextCaveRevision, setCaveEntry } from './caveState';
import { emit, log, recomputeVision, shownTerrainKey, state } from './store';
import { dataDir, deflate, inflate, readDataFile } from './terrainFiles';

const loading = new Set<string>();

/** The mask of the storey shown, read once when the map shows. */
export async function loadShownCave(): Promise<void> {
  const key = shownTerrainKey();
  const mapFile = state.mapFile;
  if (!mapFile.endsWith('.json') || caveEntry(key) || loading.has(key) || isCaveUnreadable(key) || !isDesktop()) return;
  const storey = state.scene.mapAside?.storey ?? 'eg';
  const m = state.scene.map;
  const size = terrainSize(m.widthPx, m.heightPx, m.grid.cellWidth);
  const name = caveFileName(storey);
  const dir = dataDir(mapFile);
  loading.add(key);
  try {
    const present = new Set(await listFiles(dir));
    const mask = present.has(`${dir}/${name}`)
      ? await readDataFile(`${dir}/${name}`).then((d) => decodePng(d, inflate)).then((img) => caveFromFile(img.width, img.height, img.data))
      : emptyCave(size.width, size.height);
    const revision = nextCaveRevision();
    setCaveEntry(key, { mask, revision, saved: { mask, revision } });
    // Its edge blocks sight (DC-155): once the mask is there, if this map is still the one shown.
    if (shownTerrainKey() === key) recomputeVision();
  } catch (e) {
    markCaveUnreadable(key);
    log('log.caveUnreadable', { file: `${dir}/${name}`, error: String(e) });
  } finally {
    loading.delete(key);
    emit();
  }
}

/** Whether the mask of the storey shown could not be read (the cave tool is off). */
export function shownCaveUnreadable(): boolean {
  return isCaveUnreadable(shownTerrainKey());
}

/** Writes the changed masks of a map's storeys into its folder. */
export async function saveCaves(mapFile: string): Promise<void> {
  for (const [storey, e] of caveEntriesOf(mapFile)) {
    if (!isCaveDirty(e)) continue;
    const { mask, revision } = e;
    // The file from one moment: a stroke may go on digging while it is written.
    const png = await encodePng({ width: mask.width, height: mask.height, data: new Uint8Array(caveFileData(mask)) }, deflate);
    await writeMapData(mapFile, caveFileName(storey), png);
    e.saved = { mask, revision };
  }
}
