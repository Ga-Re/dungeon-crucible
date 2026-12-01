/**
 * The library's calls of the main process on files kept in memory, for the app's tests: listing
 * (maps, creatures, characters, players and asset packages with their texts; assets, sounds, handouts
 * with their sidecars), new folders and moving – as `electron/library.ts` does them, without a disk.
 */
import type { DcApi, LibraryEntry } from '../platform/desktop-api';
import { isMapFile } from '../platform/map-data';
import { isAssetPackageFile, thingKindOf } from '../platform/library-layout';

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
    listLibrary: async () => {
      const packages = [...files.keys()].filter(isAssetPackageFile).map((k) => k.slice(0, k.lastIndexOf('/')));
      const inPackage = (k: string) => packages.some((d) => k.startsWith(`${d}/`));
      return [...files.keys()].flatMap((k): LibraryEntry[] => {
        const name = k.slice('library/'.length);
        if (isMapFile(k) || thingKindOf(k)) return [{ name, size: 1, mtimeMs: 1, sidecar: files.get(k)! }];
        if (isAssetPackageFile(k)) {
          // A package with its files (DC-172).
          const dir = k.slice(0, k.lastIndexOf('/'));
          const own = [...files.keys()].filter((f) => f.startsWith(`${dir}/`) && !f.slice(dir.length + 1).includes('/') && /\.(png|jpe?g|webp|webm|mp4|mp3|ogg|wav)$/i.test(f));
          return [{ name, size: 1, mtimeMs: 1, sidecar: files.get(k)!, pictures: Object.fromEntries(own.map((f) => [f.slice(dir.length + 1), { size: 1, mtimeMs: 1 }])) }];
        }
        if (/^library\/(assets|audio|handouts|textures)\//.test(k) && !k.endsWith('.dm.json') && !k.endsWith('/.keep') && !inPackage(k)) return [{ name, size: 1, mtimeMs: 1, sidecar: files.get(`${k}.dm.json`) ?? null }];
        return [];
      });
    },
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
