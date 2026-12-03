import { beforeEach, describe, expect, it } from 'vitest';
import type { Point } from '../core/geometry';
import type { WallKind } from '../core/scene';
import { endsAt } from '../core/walls';
import {
  addWallPoint, bendLastWallSection, cancelWallCommand, checkpoint, commitView, continueWallAt, deleteSelectedWalls, finishWallCommand, flipSelectedCliffs,
  mergeWallAt, moveWallEnds, recomputeVision, selectWall, selectWallChain, setTool, setWallKind, setWallOption, setWorkspace, sightWalls, startWallCommand,
  state, undo, undoWallPoint,
} from './store';

/** The store starts with the sample crypt (browser mode). */
// The wall tool keeps its options between uses (E-102): each test starts from the defaults.
beforeEach(() => {
  state.wallOptions = { style: 'pack:Grundset/walls/brick.webp', thickness: 0.25, align: 'center', color: null, shadow: true, height: 0, rounded: false, order: 'over', sight: true };
});

/** Plain sight segments as earlier maps have them, joined point to point; their ids. */
function segments(kind: WallKind, pts: Point[]): string[] {
  checkpoint();
  return pts.slice(1).map((b, i) => {
    const id = `seg-${kind}-${String(state.scene.walls.length)}`;
    state.scene.walls.push({ id, kind, x1: pts[i]!.x, y1: pts[i]!.y, x2: b.x, y2: b.y });
    return id;
  });
}

const lines = () => state.scene.mapAside?.walls ?? [];

describe('drawing walls as lines (DC-148)', () => {
  it('a line of points with the options chosen; done as one undoable step; the tool stays', () => {
    setWorkspace('forge');
    startWallCommand();
    expect(state.tool).toBe('wall');
    const before = lines().length;
    setWallOption({ thickness: 0.5, align: 'left', color: '#806040', shadow: false, rounded: true, order: 'under' });
    addWallPoint({ x: 0, y: 0 });
    addWallPoint({ x: 100, y: 0 });
    addWallPoint({ x: 100, y: 100 });
    expect(lines()).toHaveLength(before);
    expect(finishWallCommand()).toBe(true);
    const w = lines().at(-1)!;
    expect(w).toMatchObject({ style: 'pack:Grundset/walls/brick.webp', thickness: 0.5 * state.scene.map.grid.cellWidth, align: 'left', color: '#806040', shadow: false, rounded: true, order: 'under', sight: 'block' });
    expect(w.points).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }]);
    expect(/^wall-/.test(w.id)).toBe(true);
    expect(state.wallCommand).toEqual({ target: 'wall', points: [], continues: null, kept: 0, reversed: false });
    expect(state.tool).toBe('wall');
    commitView();
    expect(state.mapDoc!.aside!.walls.some((x) => x.id === w.id)).toBe(true);
    undo();
    expect(lines()).toHaveLength(before);
  });

  it('Shift bends the section drawn last; Backspace takes the last point back; on the first point the wall closes', () => {
    setWorkspace('forge');
    startWallCommand();
    addWallPoint({ x: 0, y: 1000 });
    addWallPoint({ x: 100, y: 1000 });
    bendLastWallSection(20);
    expect(state.wallCommand!.points[0]).toMatchObject({ bend: 20 });
    addWallPoint({ x: 100, y: 1100 });
    undoWallPoint();
    expect(state.wallCommand!.points).toHaveLength(2);
    addWallPoint({ x: 100, y: 1100 });
    addWallPoint({ x: 0, y: 1100 });
    addWallPoint({ x: 0, y: 1000 });
    const w = lines().at(-1)!;
    expect(w.closed).toBe(true);
    expect(w.points).toHaveLength(4);
    expect(state.wallCommand!.points).toHaveLength(0);
  });

  it('"Nur Sicht": no picture; switched off, it blocks no sight; a wall blocks sight along its middle', () => {
    setWorkspace('forge');
    startWallCommand();
    setWallOption({ style: 'sight', align: 'right', thickness: 1 });
    addWallPoint({ x: 0, y: 2000 });
    addWallPoint({ x: 140, y: 2000 });
    finishWallCommand();
    const w = lines().at(-1)!;
    expect(w.style).toBeNull();
    const cell = state.scene.map.grid.cellWidth;
    // Right of the line drawn: its middle half a thickness below it.
    expect(sightWalls(state.scene).find((s) => s.id.startsWith(`${w.id}~`))).toMatchObject({ y1: 2000 + cell / 2, y2: 2000 + cell / 2 });
    setWallOption({ sight: false });
    addWallPoint({ x: 0, y: 2500 });
    addWallPoint({ x: 140, y: 2500 });
    finishWallCommand();
    const off = lines().at(-1)!;
    expect(off.sight).toBe('none');
    recomputeVision();
    expect(sightWalls(state.scene).some((s) => s.id.startsWith(`${off.id}~`))).toBe(false);
  });

  it('Ctrl on a wall end goes on from it (the wall keeps its look); Ctrl on another end joins that wall', () => {
    setWorkspace('forge');
    startWallCommand();
    addWallPoint({ x: 0, y: 3000 });
    addWallPoint({ x: 100, y: 3000 });
    finishWallCommand();
    const a = lines().at(-1)!;
    addWallPoint({ x: 300, y: 3000 });
    addWallPoint({ x: 400, y: 3000 });
    finishWallCommand();
    const b = lines().at(-1)!;
    setWallOption({ thickness: 1 });
    expect(continueWallAt({ x: 100, y: 3000 }, 5)).toBe(true);
    addWallPoint({ x: 200, y: 3000 });
    expect(mergeWallAt({ x: 300, y: 3000 }, 5)).toBe(true);
    const joined = lines().find((w) => w.id === a.id)!;
    expect(joined.points.map((p) => p.x)).toEqual([0, 100, 200, 300, 400]);
    expect(joined.thickness).toBe(a.thickness);
    expect(lines().some((w) => w.id === b.id)).toBe(false);
    expect(continueWallAt({ x: 9999, y: 9999 }, 5)).toBe(false);
  });

  it('continued from its start, a wall keeps its direction: left stays left, bends stay where they were; its own points are never taken back', () => {
    setWorkspace('forge');
    startWallCommand();
    setWallOption({ align: 'left' });
    addWallPoint({ x: 0, y: 6000 });
    addWallPoint({ x: 100, y: 6000 });
    bendLastWallSection(15);
    addWallPoint({ x: 200, y: 6000 });
    finishWallCommand();
    const w = lines().at(-1)!;
    expect(continueWallAt({ x: 0, y: 6000 }, 5)).toBe(true);
    undoWallPoint();
    expect(state.wallCommand!.points).toHaveLength(3);
    addWallPoint({ x: -100, y: 6000 });
    finishWallCommand();
    const after = lines().find((x) => x.id === w.id)!;
    expect(after.points.map((p) => p.x)).toEqual([-100, 0, 100, 200]);
    expect(after.points[1]).toMatchObject({ bend: 15 });
    expect(after.align).toBe('left');
  });

  it('a click near the first point closes the wall', () => {
    setWorkspace('forge');
    startWallCommand();
    addWallPoint({ x: 0, y: 7000 }, 8);
    addWallPoint({ x: 100, y: 7000 }, 8);
    addWallPoint({ x: 100, y: 7100 }, 8);
    addWallPoint({ x: 5, y: 7003 }, 8);
    expect(lines().at(-1)!).toMatchObject({ closed: true });
    expect(lines().at(-1)!.points).toHaveLength(3);
  });

  it('another tool takes the wall drawn so far; Escape drops it; the Orchestrator cannot draw', () => {
    setWorkspace('forge');
    startWallCommand();
    addWallPoint({ x: 0, y: 4000 });
    addWallPoint({ x: 50, y: 4000 });
    const before = lines().length;
    setTool('select');
    expect(lines()).toHaveLength(before + 1);
    expect(state.wallCommand).toBeNull();
    startWallCommand();
    addWallPoint({ x: 0, y: 4100 });
    addWallPoint({ x: 50, y: 4100 });
    cancelWallCommand();
    expect(lines()).toHaveLength(before + 1);
    setWorkspace('play');
    startWallCommand();
    expect(state.wallCommand).toBeNull();
  });
});

describe('editing walls (DC-014)', () => {
  /** Draws an L joined at (500, y) and returns its two wall ids (each test its own y, apart from the others). */
  const drawL = (y: number): [string, string] => {
    setWorkspace('forge');
    const [a, b] = segments('wall', [{ x: 400, y }, { x: 500, y }, { x: 500, y: y + 100 }]);
    return [a!, b!];
  };

  it('selects a wall, its chain, and changes the kind of the selection', () => {
    const [a, b] = drawL(-1000);
    selectWall(a);
    expect(state.selectedWallIds).toEqual([a]);
    selectWall(b, true);
    expect(state.selectedWallIds).toEqual([a, b]);
    selectWall(a, true);
    expect(state.selectedWallIds).toEqual([b]);
    selectWallChain(a);
    expect([...state.selectedWallIds].sort()).toEqual([a, b].sort());
    setWallKind('window');
    expect(state.scene.walls.filter((w) => w.id === a || w.id === b).map((w) => w.kind)).toEqual(['window', 'window']);
    undo();
    expect(state.scene.walls.find((w) => w.id === a)!.kind).toBe('wall');
  });

  it('moves a joint with every wall end on it; a squashed wall disappears', () => {
    const [a, b] = drawL(-2000);
    const joint = endsAt(state.scene.walls, { x: 500, y: -2000 }, 1);
    expect(joint).toHaveLength(2);
    checkpoint();
    moveWallEnds(joint, { x: 520, y: -2020 }, false);
    moveWallEnds(joint, { x: 500, y: -1900 }, true);
    expect(state.scene.walls.find((w) => w.id === a)).toMatchObject({ x2: 500, y2: -1900 });
    // b's ends met: it is gone.
    expect(state.scene.walls.some((w) => w.id === b)).toBe(false);
    undo();
    expect(state.scene.walls.find((w) => w.id === b)).toMatchObject({ x1: 500, y1: -2000 });
  });

  it('deletes the selected walls as one step; only in the map', () => {
    const [a, b] = drawL(-3000);
    selectWallChain(a);
    const before = state.scene.walls.length;
    deleteSelectedWalls();
    expect(state.scene.walls).toHaveLength(before - 2);
    expect(state.selectedWallIds).toEqual([]);
    undo();
    expect(state.scene.walls.some((w) => w.id === b)).toBe(true);

    setWorkspace('play');
    const door = state.scene.walls.find((w) => w.kind === 'door')!;
    selectWall(door.id);
    expect(state.selectedWallIds).toEqual([]);
  });
});

describe('cliffs of earlier maps (DC-014, step 2)', () => {
  it('flips the selected cliffs only, as one step', () => {
    setWorkspace('forge');
    const [c] = segments('cliff', [{ x: 0, y: 5000 }, { x: 100, y: 5000 }]);
    const [w] = segments('wall', [{ x: 100, y: 5000 }, { x: 100, y: 5100 }]);
    selectWallChain(c!);
    flipSelectedCliffs();
    expect(state.scene.walls.find((q) => q.id === c)).toMatchObject({ x1: 100, x2: 0 });
    expect(state.scene.walls.find((q) => q.id === w)).toMatchObject({ x1: 100, y1: 5000, x2: 100, y2: 5100 });
    undo();
    expect(state.scene.walls.find((q) => q.id === c)).toMatchObject({ x1: 0, x2: 100 });
  });
});
