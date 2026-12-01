import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { fakeLibrary } from '../test/fakeLibrary';
import { closeCampaign, newCampaign, newCreature, openCampaign, saveCampaign } from './campaign';
import { creatureCategory, otherPlayers, pickCreatureImage, setCreatureCategory } from './creatureFiles';
import { addPlayer, state, updatePlayer } from './store';

/** Creatures, characters and players in the library (E-106, DC-171), files kept in memory. */
let files: Map<string, string>;
const json = (k: string) => JSON.parse(files.get(k)!);
const keys = (prefix: string) => [...files.keys()].filter((k) => k.startsWith(prefix) && !k.endsWith('/.keep')).sort();

beforeEach(() => {
  files = new Map();
  const api: Partial<DcApi> = {
    ...fakeLibrary(files),
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => void files.set(rel, content),
    listFiles: async (dir: string) => [...files.keys()].filter((k) => k.startsWith(`${dir}/`) && !k.slice(dir.length + 1).includes('/')),
    trash: async (rel: string) => void files.delete(rel),
    createCampaign: async (name: string) => name.toLowerCase(),
    absolutePath: async (rel: string) => `/root/${rel}`,
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  state.root = { root: '/root', suggested: '/root' };
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
});

const creature = (name: string) => state.creatures.find((c) => c.name === name)!;

describe('creatures as folders (DC-171)', () => {
  it('a monster lies under monsters/, in its category if one is set; a rename keeps its folder', async () => {
    await newCampaign('C', false);
    newCreature('monster', 'Grim');
    await saveCampaign(true);
    expect(keys('library/creatures/')).toEqual(['library/creatures/monsters/grim/creature.json']);
    expect(json('library/creatures/monsters/grim/creature.json')).toMatchObject({ kind: 'creature', schemaVersion: 2, name: 'Grim' });
    setCreatureCategory(creature('Grim').id, 'undead');
    creature('Grim').name = 'Grim the Old';
    await saveCampaign(true);
    expect(keys('library/creatures/')).toEqual(['library/creatures/monsters/undead/grim/creature.json']);
    expect(creatureCategory(creature('Grim the Old').id)).toBe('undead');
    expect(json('library/creatures/monsters/undead/grim/creature.json').name).toBe('Grim the Old');
  });

  it('a character without a player lies in players/_unassigned/; given to a player it moves into their folder', async () => {
    await newCampaign('C', false);
    newCreature('pc', 'Lyra');
    await saveCampaign(true);
    expect(keys('library/players/')).toEqual(['library/players/_unassigned/lyra/character.json']);
    const p = addPlayer('Anna');
    updatePlayer(p, { characterId: creature('Lyra').id });
    await saveCampaign(true);
    expect(keys('library/players/')).toEqual(['library/players/anna/lyra/character.json', 'library/players/anna/player.json']);
    expect(json('library/players/anna/player.json')).toMatchObject({ kind: 'player', id: p, name: 'Anna' });
    // The campaign names the player by id; the name is the library's.
    expect(json('campaigns/c/campaign.dm.json').players).toEqual([{ id: p, characterId: creature('Lyra').id, present: true }]);
  });

  it('a monster made a player character moves to the characters, its main file renamed', async () => {
    await newCampaign('C', false);
    newCreature('monster', 'Mira');
    await saveCampaign(true);
    creature('Mira').role = 'pc';
    await saveCampaign(true);
    expect(keys('library/creatures/')).toEqual([]);
    expect(keys('library/players/')).toEqual(['library/players/_unassigned/mira/character.json']);
  });

  it('opened again: creatures, characters and players from the library; players of other campaigns are offered', async () => {
    await newCampaign('C', false);
    addPlayer('Anna');
    newCreature('monster', 'Grim');
    await saveCampaign(true);
    await closeCampaign();
    await newCampaign('D', false);
    expect(otherPlayers().map((p) => p.name)).toEqual(['Anna']);
    expect(state.creatures.map((c) => c.name)).toContain('Grim');
    await closeCampaign();
    await openCampaign('c');
    expect(state.players.map((p) => p.name)).toEqual(['Anna']);
  });

  it('a token picture goes into the creature\'s folder; the map and the TV get its URL', async () => {
    await newCampaign('C', false);
    newCreature('monster', 'Grim');
    window.dc!.pickThingImage = async (folder: string, which: string) => {
      files.set(`${folder}/${which}.webp`, 'pic');
      return `${which}.webp`;
    };
    const id = creature('Grim').id;
    await pickCreatureImage(id, 'token');
    expect(creature('Grim').token.image).toBe('token.webp');
    expect(json('library/creatures/monsters/grim/creature.json').token.image).toBe('token.webp');
    expect(state.tokenImages[id]).toMatch(/^dc-asset:\/\/file\/.*creatures%2Fmonsters%2Fgrim%2Ftoken\.webp#v\d+$/);
  });
});
