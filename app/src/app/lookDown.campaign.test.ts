import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { isInside } from '../core/poly/fog';
import { closeCampaign, newCampaign, openMapTab, saveCampaign, switchScene } from './campaign';
import { setWayOption, shownWays, wayClick } from './ways';
import { answerTransitionAsk, undo, figuresElsewhere, fogShown, moveToken, moveTokenToStorey, produceFrame, setWorkspace, state } from './store';
import { roofShapes } from './roofs';
import { setTvStorey, showStorey } from './storeys';

vi.mock('./mapPicture', async (original) => ({ ...(await original<typeof import('./mapPicture')>()), pictureUrl: () => 'dc-asset://file/pic.webp' }));
vi.mock('./holes', () => ({ holeMask: () => ({ width: 1, height: 1, alpha: new Uint8Array([255]) }) }));

/**
 * Fog and sight over an edge (DM 2026-12-05): a plateau on the left of the map (to x = 280), ten feet
 * over the ground floor; a cell is 70 px, so a figure within 35 px of the edge looks straight down.
 */
let files: Map<string, string>;
const MAP = 'library/maps/klippe/map.json';
const SCENE = 'campaigns/c/scenes/klippe.scene.json';
const rect = (x: number, y: number, w: number, h: number) => ({ outer: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as [number, number][], holes: [] });
const figure = (id: string, kind: 'pc' | 'monster', x: number, storey: string, more: object = {}) => ({ id, name: id, label: 'F', kind, x, y: 700, size: 1, ringColor: '#ffffff', visionFt: 500, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey, ...more });

function write(tokens: object[], fogs: object = {}): void {
  files.set(SCENE, JSON.stringify({ kind: 'scene', schemaVersion: 20, name: 'Klippe', map: MAP, fogs, tokens }));
}

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 30, name: 'Klippe', widthPx: 1400, heightPx: 1400, grid: DEFAULT_GRID, ambient: 'lit',
    storeys: [
      { id: 'eg', name: 'EG' },
      { id: 'og', name: 'OG', land: [{ id: 'l1', shape: [rect(0, 0, 280, 1400)], roughness: 0 }] },
    ],
  })]]);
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
});

async function play(tv: string): Promise<void> {
  await newCampaign('C', false);
  setWorkspace('play');
  await switchScene('scenes/klippe.scene.json');
  state.tvScenePath = state.scenePath;
  setTvStorey(tv);
}

describe('a figure on a plateau looking down (DM 2026-12-05)', () => {
  it('sees the ground below only beyond what the edge hides – nearer to the cliff the nearer it stands –, and what it sees is explored below', async () => {
    write([figure('p1', 'pc', 140, 'og')]);
    await play('og');
    showStorey('og');
    // 140 px from the edge, 35 of them leaning: hidden as far as 2 × 105 = 210 px beyond it.
    moveToken('p1', { x: 140, y: 700 }, true);
    expect(isInside(state.visible, [200, 700])).toBe(true);
    expect(isInside(state.visible, [400, 700])).toBe(false);
    expect(isInside(state.visible, [560, 700])).toBe(true);
    const below = () => state.scene.sceneAside!.fogs.eg!;
    expect(isInside(below().remembered, [560, 700])).toBe(true);
    expect(isInside(below().remembered, [400, 700])).toBe(false);
    // Its own ground is not the storey below's.
    expect(isInside(below().remembered, [200, 700])).toBe(false);
    // At the edge: straight down.
    moveToken('p1', { x: 260, y: 700 }, true);
    expect(isInside(state.visible, [300, 700])).toBe(true);
    expect(isInside(below().remembered, [300, 700])).toBe(true);
    // The TV shows the same.
    expect(isInside(produceFrame(1).fog.open, [300, 700])).toBe(true);
  });
});

describe('what is explored below, seen from the storey above (DM 2026-12-05)', () => {
  it('is remembered there too, where one sees down – for the DM and on the TV; what the DM revealed by hand below is not; nothing is stored with the storey above', async () => {
    write([], { eg: { revealed: [rect(700, 0, 700, 1400)], remembered: [rect(0, 0, 700, 1400)] } });
    await play('og');
    showStorey('og');
    const fog = fogShown(state.scene);
    expect(isInside(fog.remembered, [500, 700])).toBe(true);
    expect(isInside([...fog.revealed, ...fog.remembered], [1000, 700])).toBe(false);
    // The plateau itself is explored only up there.
    expect(isInside([...fog.revealed, ...fog.remembered], [140, 700])).toBe(false);
    expect(state.scene.fog.remembered).toEqual([]);
    const frame = produceFrame(1);
    expect(isInside(frame.fog.open, [500, 700])).toBe(true);
    expect(isInside(frame.fog.open, [1000, 700])).toBe(false);
    expect(isInside(frame.fog.open, [140, 700])).toBe(false);
  });
});

describe('figures on a plateau, seen from below (DM 2026-12-05)', () => {
  const shown = () => produceFrame(Date.now()).tokens.filter((t) => t.above).map((t) => t.id).sort();

  it('one near the edge is seen, one far from it only from far enough away; a hidden one never; the players’ own always', async () => {
    write([
      figure('p1', 'pc', 420, 'eg'),
      figure('near', 'monster', 230, 'og'),
      figure('far', 'monster', 70, 'og'),
      figure('secret', 'monster', 250, 'og', { hidden: true }),
    ]);
    await play('eg');
    // 140 px from the cliff: seen as far as 140 px (and a figure's half cell) behind the edge.
    moveToken('p1', { x: 420, y: 700 }, true);
    expect(shown()).toEqual(['near']);
    moveToken('p1', { x: 490, y: 700 }, true);
    expect(shown()).toEqual(['far', 'near']);
  });

  it('nobody up there is seen by a party that does not see the cliff', async () => {
    write([figure('p1', 'pc', 420, 'eg', { visionFt: 0, hp: 0 }), figure('near', 'monster', 230, 'og')]);
    await play('eg');
    expect(shown()).toEqual([]);
  });
});

describe('a plateau seen from the storey below (DM 2026-12-05)', () => {
  it('shows what was explored up there: revealed as it is, what is only remembered darker – and nothing else', async () => {
    write([], { eg: { revealed: [rect(0, 0, 1400, 700)], remembered: [] }, og: { revealed: [rect(0, 0, 280, 300)], remembered: [rect(0, 300, 280, 300)] } });
    await play('eg');
    const levels = produceFrame(1).roofs.filter((r) => r.level);
    const at = (y: number) => levels.filter((r) => isInside([r.part], [140, y])).map((r) => r.brightness);
    expect(at(150)).toEqual([1]);
    expect(at(450).length).toBe(1);
    expect(at(450)[0]).toBeLessThan(1);
    expect(at(1000)).toEqual([]);
  });
});

describe('a house on the storey below, seen from above (DM 2026-12-05)', () => {
  it('shows its roof, not its rooms: who stands inside is not sent, and its inside is not explored from up there', async () => {
    const map = JSON.parse(files.get(MAP)!);
    map.storeys[0] = { ...map.storeys[0], buildings: [{ id: 'haus', shape: [rect(700, 560, 280, 280)], floor: null, wall: 'builtin:textures/walls/brick' }], roofs: [{ id: 'dach', building: 'haus', form: 'gable', texture: null, overhang: 0, ridge: 0 }] };
    files.set(MAP, JSON.stringify(map));
    write([figure('p1', 'pc', 260, 'og'), figure('inside', 'monster', 840, 'eg'), figure('outside', 'monster', 1200, 'eg')]);
    await play('og');
    showStorey('og');
    moveToken('p1', { x: 260, y: 700 }, true);
    const frame = produceFrame(Date.now());
    expect(frame.roofs.some((r) => !r.level && isInside([r.part], [840, 700]))).toBe(true);
    expect(frame.tokens.map((t) => t.id).sort()).toEqual(['outside', 'p1']);
    const below = state.scene.sceneAside!.fogs.eg!;
    expect(isInside(below.remembered, [1200, 700])).toBe(true);
    expect(isInside(below.remembered, [840, 700])).toBe(false);
  });
});

describe('a character on a storey that is not shown (DM 2026-12-05)', () => {
  it('put on the plateau, it looks around there: explored up there, shown bright from below, and who it sees up there is seen', async () => {
    write([figure('p1', 'pc', 420, 'eg'), figure('far', 'monster', 70, 'og')]);
    await play('eg');
    moveToken('p1', { x: 420, y: 700 }, true);
    expect(produceFrame(Date.now()).tokens.map((t) => t.id)).toEqual(['p1']);
    moveTokenToStorey('p1', 'og', { x: 210, y: 700 });
    expect(isInside(state.scene.sceneAside!.fogs.og!.remembered, [140, 300])).toBe(true);
    const frame = produceFrame(Date.now());
    expect(frame.tokens.filter((t) => t.above).map((t) => t.id).sort()).toEqual(['far', 'p1']);
    const bright = frame.roofs.filter((r) => r.level && r.brightness === 1);
    expect(isInside(bright.map((r) => r.part), [140, 300])).toBe(true);
  });
});

describe('a figure let go over the edge (DM 2026-12-05)', () => {
  it('is asked about once: yes puts it on the storey below where it stands, no leaves it – and it is not asked again in the hollow', async () => {
    write([figure('p1', 'pc', 140, 'og'), figure('p2', 'pc', 140, 'og', { y: 300 })]);
    await play('og');
    showStorey('og');
    moveToken('p1', { x: 140, y: 700 }, true);
    expect(state.transitionAsk).toBeNull();
    moveToken('p1', { x: 420, y: 700 }, true);
    expect(state.transitionAsk).toMatchObject({ tokenId: 'p1', storey: 'eg', dropFt: 10 });
    answerTransitionAsk(false);
    moveToken('p1', { x: 490, y: 700 }, true);
    expect(state.transitionAsk).toBeNull();
    moveToken('p2', { x: 420, y: 350 }, true);
    answerTransitionAsk(true);
    expect(state.scene.tokens.map((t) => t.id)).toEqual(['p1']);
    expect(state.scene.sceneAside!.tokens.find((t) => t.id === 'p2')).toMatchObject({ storey: 'eg' });
    // Down there it has looked around.
    expect(isInside(state.scene.sceneAside!.fogs.eg!.remembered, [1000, 350])).toBe(true);
  });
});

describe('a character on a storey below the TV’s (DM 2026-12-05)', () => {
  it('sees live: what it sees at the foot of the cliff is seen on the TV, where one sees down – not the plateau', async () => {
    write([figure('p1', 'pc', 700, 'eg')]);
    await play('og');
    const frame = produceFrame(Date.now());
    expect(isInside(frame.fog.clear, [1000, 700])).toBe(true);
    expect(isInside(frame.fog.open, [140, 700])).toBe(false);
    expect(frame.tokens.map((t) => t.id)).toEqual(['p1']);
  });
});

describe('light over an edge on a dark map (DM 2026-12-05)', () => {
  const dark = (tokens: object[]) => {
    const map = JSON.parse(files.get(MAP)!);
    files.set(MAP, JSON.stringify({ ...map, ambient: 'dark' }));
    write(tokens);
  };
  const litAt = (x: number) => isInside(state.lights.flatMap((l) => l.area), [x, 700]);

  it('a torch on the plateau lights the ground below, but the edge throws a shadow at the foot of the cliff', async () => {
    dark([figure('p1', 'pc', 140, 'og', { visionFt: 0, lightFt: 60 })]);
    await play('og');
    showStorey('og');
    moveToken('p1', { x: 140, y: 700 }, true);
    expect(litAt(200)).toBe(true);
    expect(litAt(400)).toBe(false);
    expect(litAt(600)).toBe(true);
    // And only what is lit is seen.
    expect(isInside(state.visible, [400, 700])).toBe(false);
    expect(isInside(state.visible, [600, 700])).toBe(true);
  });

  it('seen from the storey below, it falls on the ground there – not under the plateau', async () => {
    dark([figure('p1', 'pc', 140, 'og', { visionFt: 0, lightFt: 60 }), figure('p2', 'pc', 1000, 'eg', { visionFt: 0 })]);
    await play('eg');
    moveToken('p2', { x: 1000, y: 700 }, true);
    expect(litAt(600)).toBe(true);
    expect(litAt(400)).toBe(false);
    expect(litAt(140)).toBe(false);
    expect(isInside(state.visible, [600, 700])).toBe(true);
    expect(isInside(produceFrame(Date.now()).lighting.lit, [600, 700])).toBe(true);
  });
});

describe('a fire below, seen from above on a dark map (DM 2026-12-05)', () => {
  it('lets a figure at the edge see what it lights down there – for the DM and on the TV –, and nothing else in the dark', async () => {
    const map = JSON.parse(files.get(MAP)!);
    map.ambient = 'dark';
    map.storeys[0].lights = [{ id: 'f1', x: 700, y: 700, brightFt: 10, dimFt: 20, color: '#ffaa55' }];
    files.set(MAP, JSON.stringify(map));
    write([figure('p1', 'pc', 260, 'og', { visionFt: 0 })]);
    await play('og');
    showStorey('og');
    moveToken('p1', { x: 260, y: 700 }, true);
    expect(isInside(state.visible, [700, 700])).toBe(true);
    expect(isInside(state.visible, [1200, 700])).toBe(false);
    // It is the storey below's light: drawn for the DM, no light of the storey shown.
    expect(isInside(state.lightsBelow.flatMap((l) => l.area), [700, 700])).toBe(true);
    expect(state.lights).toEqual([]);
    expect(isInside(state.scene.sceneAside!.fogs.eg!.remembered, [700, 700])).toBe(true);
    const frame = produceFrame(Date.now());
    expect(isInside(frame.fog.open, [700, 700])).toBe(true);
    expect(isInside(frame.lighting.lit, [700, 700])).toBe(true);
  });
});

describe('what the DM sees of the other storeys while playing (DM 2026-12-05)', () => {
  it('the figures of the other storeys, those higher up marked', async () => {
    write([figure('p1', 'pc', 700, 'eg'), figure('m1', 'monster', 140, 'og')]);
    await play('eg');
    expect(figuresElsewhere(state.scene).map((f) => [f.token.id, f.above])).toEqual([['m1', true]]);
    showStorey('og');
    expect(figuresElsewhere(state.scene).map((f) => [f.token.id, f.above])).toEqual([['p1', false]]);
  });

  it('the ground above only where it is explored up there, what is only remembered darker – whole with his fog switched off', async () => {
    write([], { eg: { revealed: [rect(0, 0, 1400, 700)], remembered: [] }, og: { revealed: [rect(0, 0, 280, 300)], remembered: [rect(0, 300, 280, 300)] } });
    await play('eg');
    const at = (y: number) => roofShapes().shapes.filter((r) => isInside([r.part], [140, y])).map((r) => r.brightness);
    expect(at(150)).toEqual([1]);
    expect(at(450)).toEqual([0.55]);
    expect(at(1000)).toEqual([]);
    state.dmFogHidden = true;
    expect(at(1000)).toEqual([1]);
    state.dmFogHidden = false;
  });
});

describe('ways up an edge (DC-206)', () => {
  const withWay = (kind: string) => {
    const map = JSON.parse(files.get(MAP)!);
    map.storeys[1].land[0].ways = [{ id: 'w1', kind, x: 280, y: 700, width: 1 }];
    files.set(MAP, JSON.stringify(map));
  };

  it('stairs open the edge: from below one sees up them onto the rise – explored up there, who stands there is seen; a figure let go on them is offered the storey above', async () => {
    withWay('stairs');
    write([figure('p1', 'pc', 700, 'eg'), figure('m', 'monster', 100, 'og')]);
    await play('eg');
    moveToken('p1', { x: 700, y: 700 }, true);
    expect(isInside(state.visible, [150, 700])).toBe(true);
    // Beside the stairs the cliff still blocks.
    expect(isInside(state.visible, [150, 300])).toBe(false);
    expect(isInside(state.scene.sceneAside!.fogs.og!.remembered, [150, 700])).toBe(true);
    expect(produceFrame(Date.now()).tokens.filter((t) => t.above).map((t) => t.id)).toEqual(['m']);
    moveToken('p1', { x: 300, y: 700 }, true);
    expect(state.transitionAsk).toMatchObject({ tokenId: 'p1', storey: 'og', way: { kind: 'stairs' } });
    answerTransitionAsk(true);
    const up = state.scene.sceneAside!.tokens.find((t) => t.id === 'p1')!;
    expect(up.storey).toBe('og');
    expect(up.x).toBeLessThan(280);
  });

  it('a ladder leaves the edge closed, and leads down from the rise as well', async () => {
    withWay('ladder');
    write([figure('p1', 'pc', 700, 'eg'), figure('p2', 'pc', 140, 'og')]);
    await play('eg');
    moveToken('p1', { x: 700, y: 700 }, true);
    expect(isInside(state.visible, [150, 700])).toBe(false);
    showStorey('og');
    moveToken('p2', { x: 260, y: 700 }, true);
    expect(state.transitionAsk).toMatchObject({ tokenId: 'p2', storey: 'eg', way: { kind: 'ladder' } });
    answerTransitionAsk(true);
    const down = state.scene.sceneAside!.tokens.find((t) => t.id === 'p2')!;
    expect(down.storey).toBe('eg');
    expect(down.x).toBeGreaterThan(280);
  });
});

describe('the way tool (DC-206)', () => {
  it('a click at the edge of a rise puts the way on it, kept with the rise in the map file; away from an edge nothing; Alt + click takes it away; each one undo step', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    setWayOption({ kind: 'ramp', width: 2 });
    wayClick({ x: 700, y: 700 }, false);
    expect(shownWays()).toEqual([]);
    wayClick({ x: 300, y: 650 }, false);
    expect(shownWays().map((w) => ({ kind: w.way.kind, x: w.way.x, y: w.way.y, width: w.way.width, to: w.to, up: w.up }))).toEqual([{ kind: 'ramp', x: 280, y: 650, width: 2, to: 'og', up: true }]);
    await saveCampaign(true);
    expect(JSON.parse(files.get(MAP)!).storeys[1].land[0].ways).toMatchObject([{ kind: 'ramp', x: 280, y: 650, width: 2 }]);
    wayClick({ x: 290, y: 660 }, true);
    expect(shownWays()).toEqual([]);
    undo();
    expect(shownWays().length).toBe(1);
  });
});
