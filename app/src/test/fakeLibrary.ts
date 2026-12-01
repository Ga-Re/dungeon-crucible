/**
 * The library's calls of the main process on files kept in memory, for the app's tests: listing
 * (maps, creatures, characters, players with their texts; assets, sounds, handouts with their
 * sidecars), new folders and moving – as `electron/library.ts` does them, without a disk.
 */
import type { DcApi, LibraryEntry } from '../platform/desktop-api';
import { isMapFile } from '../platform/map-data';
import { thingKindOf } from '../platform/library-layout';

export function fakeLibrary(files: Map<string, string>): Pick<DcApi, 'listLibrary' | 'createThingFolder' | 'createMapFolder' | 'moveInLibrary'> {
  const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
  const taken = (folder: string) => [...files.keys()].some((k) => k.startsWith(`${folder}/`));
  /** A free folder for `name` in `parent`, made at once (a hidden marker holds it). */
  const free = (parent: string, name: string) => {
    for (let i = 1; ; i++) {
      const folder = `${parent}/${slug(name)}${i === 1 ? '' : `-${i}`}`;
      if (!taken(folder)) {
        files.set(`${folder}/.keep`, '');
        return folder;
      }
    }
  };
  return {
    listLibrary: async () =>
      [...files.keys()].flatMap((k): LibraryEntry[] => {
        const name = k.slice('library/'.length);
        if (isMapFile(k) || thingKindOf(k)) return [{ name, size: 1, mtimeMs: 1, sidecar: files.get(k)! }];
        if (/^library\/(assets|audio|handouts)\//.test(k) && !k.endsWith('.dm.json')) return [{ name, size: 1, mtimeMs: 1, sidecar: files.get(`${k}.dm.json`) ?? null }];
        return [];
      }),
    createThingFolder: async (parent: string, name: string) => free(parent, name),
    createMapFolder: async (category: string, name: string) => free(`library/maps${category ? `/${category}` : ''}`, name),
    moveInLibrary: async (rel: string, toDir: string) => {
      const to = `${toDir}/${rel.split('/').pop()!}`;
      for (const k of [...files.keys()]) {
        if (k === rel || k.startsWith(`${rel}/`) || k === `${rel}.dm.json`) {
          files.set(to + k.slice(rel.length), files.get(k)!);
          files.delete(k);
        }
      }
      return to;
    },
  };
}
