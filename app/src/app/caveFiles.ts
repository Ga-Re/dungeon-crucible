/**
 * The cave masks' files (DC-155, E-108): `<storey>.cave.png` in the map's folder, read once when a map
 * shows (none: all rock, nothing dug), written when the campaign is saved once it was dug – also when
 * the cave was removed or undone since (all rock again: an old dug file must not come back). A file
 * that cannot be read is never written over: the cave tool stays off and sight shut for that storey.
 */
import { caveFileData, caveFileName, caveFromFile, emptyCave } from '../core/cave';
import { decodePng, encodePng } from '../core/png';
import { terrainSize } from '../core/terrain';
import { isDesktop, listFiles, writeMapData } from '../platform/bridge';
import { caveEntriesOf, caveEntry, isCaveDirty, isCaveUnreadable, markCaveUnreadable, nextCaveRevision, setCaveEntry } from './caveState';
import { emit, log, recomputeVision, shownTerrainKey, state } from './store';
import { terrainKey } from './terrainState';
import { dataDir, deflate, inflate, readDataFile } from './terrainFiles';

/** Masks being read, by key: a second caller waits for the same read. */
const loading = new Map<string, Promise<void>>();

/** The mask of the storey shown, read once when the map shows. */
export async function loadShownCave(): Promise<void> {
  const m = state.scene.map;
  await loadCave(state.mapFile, state.scene.mapAside?.storey ?? 'eg', terrainSize(m.widthPx, m.heightPx, m.grid.cellWidth));
}

/**
 * The mask of storey `storey` of `mapFile` (the shown one, or the TV's in another tab), read once; none
 * there: all rock of `size` texels. Unreadable: noted, never written over (sight stays shut there).
 */
export async function loadCave(mapFile: string, storey: string, size: { width: number; height: number }): Promise<void> {
  const key = terrainKey(mapFile, storey);
  const running = loading.get(key);
  if (running) {
    await running;
    // Read meanwhile – unless the masks were forgotten as it ended (the campaign closed): read anew then.
    if (caveEntry(key) || isCaveUnreadable(key) || loading.get(key)) return loading.get(key);
  }
  if (!mapFile.endsWith('.json') || caveEntry(key) || isCaveUnreadable(key) || !isDesktop()) return;
  const read = readCave(key, mapFile, storey, size).finally(() => loading.delete(key));
  loading.set(key, read);
  return read;
}

async function readCave(key: string, mapFile: string, storey: string, size: { width: number; height: number }): Promise<void> {
  const name = caveFileName(storey);
  const dir = dataDir(mapFile);
  try {
    const present = new Set(await listFiles(dir));
    const mask = present.has(`${dir}/${name}`)
      ? await readDataFile(`${dir}/${name}`).then((d) => decodePng(d, inflate)).then((img) => caveFromFile(img.width, img.height, img.data))
      : emptyCave(size.width, size.height);
    const revision = nextCaveRevision();
    setCaveEntry(key, { mask, revision, saved: { mask, revision } });
    // Its edge blocks sight (DC-155): once the mask is there.
    if (shownTerrainKey() === key) recomputeVision();
  } catch (e) {
    markCaveUnreadable(key);
    log('log.caveUnreadable', { file: `${dir}/${name}`, error: String(e) });
  } finally {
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
