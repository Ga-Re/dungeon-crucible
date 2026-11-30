import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, openCampaign, saveCampaign } from './campaign';
import { setTableRotation, state, updateCalibration } from './store';
import { readCalibration } from './tableDevice';

/** The table's calibration holds on this device in every campaign; the rotation stays the campaign's (E-101). */
let files: Map<string, string>;
const manifestOf = (slug: string) => JSON.parse(files.get(`campaigns/${slug}/campaign.dm.json`)!);

beforeEach(() => {
  files = new Map();
  localStorage.clear();
  const api: Partial<DcApi> = {
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => void files.set(rel, content),
    listFiles: async (dir: string) => [...files.keys()].filter((k) => k.startsWith(`${dir}/`)),
    createCampaign: async (name: string) => name.toLowerCase(),
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  state.root = { root: '/root', suggested: '/root' };
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
  localStorage.clear();
});

describe('table calibration as a device setting', () => {
  it('a campaign set up before brings its calibration once; another campaign opens with it and keeps its own rotation', async () => {
    // Two campaigns from an older version, each with its own table block.
    await newCampaign('A', false);
    await saveCampaign(true);
    await closeCampaign({ toStart: false });
    await newCampaign('B', false);
    await saveCampaign(true);
    await closeCampaign({ toStart: false });
    files.set('campaigns/a/campaign.dm.json', JSON.stringify({ ...manifestOf('a'), table: { ...manifestOf('a').table, diagonalInches: 65, inchesPerCell: 1.25, rotation: 90 } }));
    files.set('campaigns/b/campaign.dm.json', JSON.stringify({ ...manifestOf('b'), table: { ...manifestOf('b').table, diagonalInches: 43, inchesPerCell: 1, rotation: 180 } }));
    localStorage.clear();

    await openCampaign('a');
    expect(state.scene.table).toMatchObject({ display: { diagonalInches: 65 }, inchesPerCell: 1.25, rotation: 90 });
    expect(readCalibration(localStorage)).toMatchObject({ display: { diagonalInches: 65 }, inchesPerCell: 1.25 });
    await closeCampaign({ toStart: false });

    await openCampaign('b');
    expect(state.scene.table).toMatchObject({ display: { diagonalInches: 65 }, inchesPerCell: 1.25, rotation: 180 });
    // A change holds for the device and is not a change of the campaign; the file gets it as its fallback with the next save.
    state.dirty = false;
    updateCalibration({ inchesPerCell: 1.5 });
    expect(state.dirty).toBe(false);
    expect(readCalibration(localStorage)!.inchesPerCell).toBe(1.5);
    setTableRotation(270);
    await saveCampaign(true);
    expect(manifestOf('b').table).toMatchObject({ diagonalInches: 65, inchesPerCell: 1.5, rotation: 270 });
  });
});
