/**
 * Creatures, characters and players in the library (E-106, DC-171, L-5): a monster or NPC is a folder
 * `library/creatures/<monsters|npcs>/<kategorie …>/<kreatur>/` with `creature.json`, a player
 * `library/players/<spieler>/` with `player.json` and their characters in folders below it
 * (`character.json`); characters without a player lie in `players/_unassigned/`. Each folder may hold
 * the token and portrait pictures (`token.webp`, `portrait.webp`). Tokens and players refer to
 * creatures by their id, campaigns to players by theirs – where the folders lie does not matter: a
 * creature's folder follows its role, its player and its category when saved.
 */
import type { Creature, Player } from '../core/sidecar';
import { CreatureSchema, PLAYER_VERSION, PlayerFileSchema } from '../core/sidecar';
import { CHARACTER_MAIN, CREATURE_MAIN, PLAYER_MAIN, thingKindOf, UNASSIGNED_PLAYER } from '../platform/library-layout';
import { absolutePath, assetUrl, createThingFolder, isDesktop, listLibrary, moveInLibrary, pickThingImage, trashFile } from '../platform/bridge';
import { readDoc, writeDoc } from './campaign';
import { emit, log, markDirty, state } from './store';

/** The main file each creature was read from or written to, by creature id. */
const files = new Map<string, string>();
/** The library's players by id: their name and `player.json`. */
const players = new Map<string, { name: string; file: string }>();
/** A category chosen for a monster or NPC (folders below `monsters/` or `npcs/`), by creature id: applied when saved. */
const categories = new Map<string, string>();

const dirOf = (file: string) => file.slice(0, file.lastIndexOf('/'));
const parentOf = (file: string) => dirOf(dirOf(file));

/** A creature's folder, once it has one. */
export function creatureFolderOf(id: string): string | null {
  const f = files.get(id);
  return f ? dirOf(f) : null;
}

/** The main files of creatures `ids` and their pictures (for a campaign's export). */
export function creatureFilesFor(ids: Iterable<string>): string[] {
  const out: string[] = [];
  for (const id of ids) {
    const f = files.get(id);
    if (!f) continue;
    out.push(f);
    const c = state.creatures.find((x) => x.id === id);
    for (const pic of [c?.token.image, c?.token.portrait]) if (pic) out.push(`${dirOf(f)}/${pic}`);
  }
  return out;
}

/** The `player.json` of players `ids` (for a campaign's export). */
export function playerFilesFor(ids: Iterable<string>): string[] {
  return [...ids].flatMap((id) => (players.get(id) ? [players.get(id)!.file] : []));
}

/** The library's players not in the open campaign: offered to add (DC-171). */
export function otherPlayers(): { id: string; name: string }[] {
  const inIt = new Set(state.players.map((p) => p.id));
  return [...players].filter(([id]) => !inIt.has(id)).map(([id, p]) => ({ id, name: p.name })).sort((a, b) => a.name.localeCompare(b.name));
}

/** A player of the library by id: their name ('' when unknown). */
export function playerName(id: string): string {
  return players.get(id)?.name ?? '';
}

/** The category of a monster or NPC (its folders below `monsters/` or `npcs/`); '' none. */
export function creatureCategory(id: string): string {
  if (categories.has(id)) return categories.get(id)!;
  const f = files.get(id);
  if (!f || thingKindOf(f) !== 'creature') return '';
  return parentOf(f).split('/').slice(3).join('/');
}

/** A monster's or NPC's category set (folder names): its folder moves there when saved. */
export function setCreatureCategory(id: string, category: string): void {
  categories.set(id, category);
  markDirty();
  emit();
}

/** Every creature, character and player of the library (one listing; each read with the file rules). */
export async function loadCreatures(): Promise<void> {
  files.clear();
  players.clear();
  categories.clear();
  const creatures: Creature[] = [];
  if (!isDesktop()) return;
  for (const e of await listLibrary()) {
    const rel = `library/${e.name}`;
    const kind = e.badName ? null : thingKindOf(rel);
    if (kind === 'player') {
      const p = await readDoc(rel, 'player', PlayerFileSchema, { quiet: true });
      if (p && !players.has(p.id)) players.set(p.id, { name: p.name, file: rel });
      continue;
    }
    if (!kind) continue;
    const c = await readDoc(rel, 'creature', CreatureSchema);
    if (!c) continue;
    if (files.has(c.id)) {
      log('log.duplicateCreature', { file: rel, other: files.get(c.id)! });
      continue;
    }
    files.set(c.id, rel);
    creatures.push(c);
  }
  state.creatures = creatures.sort((a, b) => a.name.localeCompare(b.name));
  state.libraryPlayers = [...players].map(([id, p]) => ({ id, name: p.name }));
  await refreshTokenImages();
}

/** The open campaign's players with their names from the library. */
export function withNames(list: readonly Omit<Player, 'name'>[]): Player[] {
  return list.map((p) => ({ ...p, name: playerName(p.id) }));
}

/** Raised when a picture is replaced: its URL changes, so the map and the TV load it anew. */
let pictureVersion = 0;

/** The URLs of the creatures' token pictures, for the map and the TV. */
export async function refreshTokenImages(): Promise<void> {
  const out: Record<string, string> = {};
  for (const c of state.creatures) {
    const folder = creatureFolderOf(c.id);
    if (!folder || !c.token.image) continue;
    try {
      out[c.id] = `${await assetUrl(await absolutePath(`${folder}/${c.token.image}`))}#v${pictureVersion}`;
    } catch {
      /* not there: the ring with initials */
    }
  }
  state.tokenImages = out;
  emit();
}

/** The open campaign's players into the library: a new one gets a folder, a renamed one its file anew. */
export async function savePlayers(): Promise<void> {
  for (const p of state.players) {
    let file = players.get(p.id)?.file;
    if (!file) file = `${await createThingFolder('library/players', p.name.trim() || 'player')}/${PLAYER_MAIN}`;
    await writeDoc(file, PlayerFileSchema, { kind: 'player', schemaVersion: PLAYER_VERSION, id: p.id, name: p.name });
    players.set(p.id, { name: p.name, file });
  }
  state.libraryPlayers = [...players].map(([id, p]) => ({ id, name: p.name }));
}

/** Where creature `c` belongs: a character with its player (or without one), a monster or NPC under its role and category. */
function placeOf(c: Creature): { parent: string; main: string } {
  if (c.role === 'pc') {
    const owner = state.players.find((p) => p.characterId === c.id);
    const file = owner ? players.get(owner.id)?.file : undefined;
    return { parent: file ? dirOf(file) : `library/players/${UNASSIGNED_PLAYER}`, main: CHARACTER_MAIN };
  }
  const category = creatureCategory(c.id);
  return { parent: `library/creatures/${c.role === 'npc' ? 'npcs' : 'monsters'}${category ? `/${category}` : ''}`, main: CREATURE_MAIN };
}

/**
 * Writes the library creatures. One without a folder gets one where it belongs; one whose role, player
 * or category changed moves there (its pictures along). A rename keeps its folder: references go by id.
 */
export async function saveCreatures(): Promise<void> {
  // Every creature is tried; the first failure is reported once all were (DC-003).
  let failed: unknown = null;
  for (const c of state.creatures) {
    try {
      const { parent, main } = placeOf(c);
      let file = files.get(c.id);
      let before: string | null = null;
      if (!file) file = `${await createThingFolder(parent, c.name)}/${main}`;
      else if (parentOf(file) !== parent) {
        const folder = await moveInLibrary(dirOf(file), parent);
        before = `${folder}/${file.slice(file.lastIndexOf('/') + 1)}`;
        file = `${folder}/${main}`;
      }
      await writeDoc(file, CreatureSchema, c);
      // Its role changed between a character and a creature: the other main file goes, once the new one is written.
      if (before && before !== file) await trashFile(before, false);
      files.set(c.id, file);
      categories.delete(c.id);
    } catch (e) {
      failed ??= e;
    }
  }
  if (failed) throw failed;
}

/**
 * "Token-Bild …" / "Porträt …" (DC-171): a picture picked for creature `id` into its folder (saved
 * first, so it has one). The map and the TV show the token at once.
 */
export async function pickCreatureImage(id: string, which: 'token' | 'portrait'): Promise<void> {
  if (!files.has(id)) await saveCreatures();
  const folder = creatureFolderOf(id);
  if (!folder) return;
  const name = await pickThingImage(folder, which);
  if (!name) return;
  state.creatures = state.creatures.map((c) => (c.id === id ? { ...c, token: { ...c.token, [which === 'token' ? 'image' : 'portrait']: name } } : c));
  markDirty();
  pictureVersion++;
  await saveCreatures();
  await refreshTokenImages();
}
