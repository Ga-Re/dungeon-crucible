import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { builtinMapFile } from '../core/persistence';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, newSceneOnMap, saveCampaign } from './campaign';
import { activateSession, checkpoint, moveToken, state } from './store';

/**
 * A change made while a save is running (DC-165): the save wrote the state from before it, so the
 * change still counts as unsaved afterwards – in the tab shown and in one put away meanwhile.
 * Files kept in memory; writes can be held back.
 */
let files: Map<string, string>;
/** While set, every write waits for it. */
let hold: Promise<void> | null;

beforeEach(() => {
  files = new Map();
  hold = null;
  const api: Partial<DcApi> = {
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => {
      if (hold) await hold;
      files.set(rel, content);
    },
    listFiles: async (dir: string) => [...files.keys()].filter((k) => k.startsWith(`${dir}/`)),
    createCampaign: async (name: string) => name.toLowerCase(),
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  state.root = { root: '/root', suggested: '/root' };
});
afterEach(async () => {
  hold = null;
  await closeCampaign();
  delete window.dc;
});

const tokenX = (scenePath: string, id: string) => (JSON.parse(files.get(`campaigns/c/${scenePath}`)!) as { tokens: { id: string; x: number }[] }).tokens.find((t) => t.id === id)!.x;

/** Moves the first player character one cell to the right; its id and new x. */
function movePc(): { id: string; x: number } {
  const pc = state.scene.tokens.find((t) => t.kind === 'pc')!;
  checkpoint();
  moveToken(pc.id, { x: pc.x + 70, y: pc.y }, true);
  return { id: pc.id, x: state.scene.tokens.find((t) => t.id === pc.id)!.x };
}

/** A save whose writes wait until `release` is called. */
function heldSave(): { done: Promise<void>; release: () => void } {
  let release = () => {};
  hold = new Promise<void>((r) => (release = r));
  return { done: saveCampaign(), release: () => { hold = null; release(); } };
}

describe('a change while a save is running', () => {
  it('stays unsaved in the tab shown and is written by the next save', async () => {
    await newCampaign('C', true);
    const path = state.scenePath!;
    await saveCampaign(true);
    const first = movePc();
    const save = heldSave();
    // The save has taken the scene as it was; this change comes after.
    await Promise.resolve();
    const second = movePc();
    save.release();
    await save.done;
    expect(tokenX(path, first.id)).toBe(first.x);
    expect(state.dirty).toBe(true);
    await saveCampaign();
    expect(tokenX(path, second.id)).toBe(second.x);
    expect(state.dirty).toBe(false);
  });

  it('stays unsaved in a tab put away before the save ended', async () => {
    await newCampaign('C', true);
    const a = state.scenePath!;
    await newSceneOnMap(builtinMapFile('builtin:crypt'));
    const b = state.scenePath!;
    await saveCampaign(true);
    movePc();
    const save = heldSave();
    await Promise.resolve();
    const second = movePc();
    activateSession(a);
    save.release();
    await save.done;
    expect(state.tabs.find((t) => t.id === b)!.unsaved).toBe(true);
    await saveCampaign();
    expect(tokenX(b, second.id)).toBe(second.x);
    expect(state.tabs.find((t) => t.id === b)!.unsaved).toBeUndefined();
  });

  it('a save without a change meanwhile leaves nothing unsaved', async () => {
    await newCampaign('C', true);
    movePc();
    await saveCampaign();
    expect(state.dirty).toBe(false);
  });
});
