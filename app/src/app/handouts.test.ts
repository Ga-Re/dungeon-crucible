import { beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { parsePlayerFrame } from '../core/projection';
import { ASSET_VERSION } from '../core/sidecar';
import { fakeLibrary } from '../test/fakeLibrary';
import { hideHandout, toggleHandout } from './handouts';
import { produceFrame, state } from './store';
import { refreshVault } from './vault';

/** Handouts on the TV (DC-059), on a library kept in memory. */
let files: Map<string, string>;
const LETTER = 'library/handouts/letter.png';

beforeEach(async () => {
  files = new Map([
    [LETTER, ''],
    [`${LETTER}.dm.json`, JSON.stringify({ kind: 'asset', schemaVersion: ASSET_VERSION, name: 'letter', assetKind: 'handout', handout: { frame: 'gold', title: 'From the baron' } })],
    ['library/handouts/secret.png', ''],
    ['library/assets/objects/barrel.png', ''],
  ]);
  const api: Partial<DcApi> = { ...fakeLibrary(files), absolutePath: async (rel: string) => `/root/${rel}` };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  state.root = { root: '/root', suggested: '/root' };
  state.tvHandout = null;
  await refreshVault();
});

describe('handouts on the TV (DC-059)', () => {
  it('the frame carries only the handout shown, with its look; hidden again it carries none', async () => {
    expect(produceFrame(1).handout).toBeNull();
    await toggleHandout(LETTER);
    const frame = produceFrame(2);
    expect(frame.handout?.look).toEqual({ frame: 'gold', paper: 'none', title: 'From the baron', size: 'centred', rotated: false });
    expect(frame.handout?.imageUrl).toContain('letter.png');
    // Nothing of the library's other handouts, and no path beside the picture's address.
    expect(JSON.stringify(frame)).not.toContain('secret');
    expect(Object.keys(frame.handout!)).toEqual(['imageUrl', 'look']);
    expect(parsePlayerFrame(frame, 2, 0).ok).toBe(true);
    await toggleHandout(LETTER);
    expect(produceFrame(3).handout).toBeNull();
  });

  it('another handout replaces the one shown; what is no handout is never shown', async () => {
    await toggleHandout(LETTER);
    await toggleHandout('library/handouts/secret.png');
    expect(produceFrame(1).handout?.imageUrl).toContain('secret.png');
    hideHandout();
    await toggleHandout('library/assets/objects/barrel.png');
    expect(produceFrame(2).handout).toBeNull();
  });

  it('a handout gone from the library is no longer shown', async () => {
    await toggleHandout(LETTER);
    files.delete(LETTER);
    await refreshVault();
    expect(produceFrame(1).handout).toBeNull();
  });
});
