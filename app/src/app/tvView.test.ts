import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_TABLE } from '../core/scene';
import { moveTvView, produceFrame, showCheckSquare, state, tableZoom, toggle, tvFrame } from './store';

/** The TV's view as a frame on the map, and its own grid switch (DC-055, Dungeon-Manager T-106b/c). */
describe("the TV's view in the DM window", () => {
  const before = { ws: state.ws, table: state.scene.table, tvGrid: state.tvGrid };
  beforeEach(() => {
    state.scene.table = { ...state.scene.table, display: { ...DEFAULT_TABLE.display }, ppiCorrection: 1, inchesPerCell: 1, rotation: 0 };
    state.tableOpen = true;
    state.ws = 'play';
  });
  afterEach(() => {
    showCheckSquare(false);
    state.tableOpen = false;
    state.ws = before.ws;
    state.scene.table = before.table;
    state.tvGrid = before.tvGrid;
  });

  it('is framed on the map while the table window shows the scene in the Game Orchestrator', () => {
    const frame = tvFrame()!;
    const { centerX, centerY, display } = state.scene.table;
    expect(frame).toHaveLength(4);
    expect(frame[0]!.x).toBeCloseTo(centerX - display.widthPx / tableZoom() / 2);
    expect(frame[2]!.y).toBeCloseTo(centerY + display.heightPx / tableZoom() / 2);
    state.tableOpen = false;
    expect(tvFrame()).toBeNull();
    state.tableOpen = true;
    state.ws = 'forge';
    expect(tvFrame()).toBeNull();
    state.ws = 'play';
    showCheckSquare(true);
    expect(tvFrame()).toBeNull();
    showCheckSquare(false);
    // Another scene on the TV: its view is not this map's.
    const tv = state.tvScenePath;
    state.tvScenePath = 'campaigns/x/scenes/other.scene.json';
    expect(tvFrame()).toBeNull();
    state.tvScenePath = tv;
  });

  it('moves with its centre, which stays on the map, and the TV follows at the same zoom', () => {
    const zoom = produceFrame(Date.now()).zoom;
    moveTvView({ x: 700, y: 420 });
    const frame = produceFrame(Date.now());
    expect(frame.center).toEqual({ x: 700, y: 420 });
    expect(frame.zoom).toBe(zoom);
    moveTvView({ x: -500, y: 1e9 });
    expect(produceFrame(Date.now()).center).toEqual({ x: 0, y: state.scene.map.heightPx });
  });

  it("shows grid lines on the TV by their own switch, off at first, whatever the DM's own grid does", () => {
    expect(state.tvGrid).toBe(false);
    state.showGrid = true;
    expect(produceFrame(Date.now()).map.showGrid).toBe(false);
    toggle('tvGrid');
    state.showGrid = false;
    expect(produceFrame(Date.now()).map.showGrid).toBe(true);
    state.showGrid = true;
  });
});
