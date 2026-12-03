import { beforeEach, describe, expect, it } from 'vitest';
import { addWallPoint, finishWallCommand, moveToken, removeToken, setAutoRooms, setTestToken, setWorkspace, startWallCommand, state, TEST_TOKEN_ID, testFog, testing, undo, updateTestToken } from './store';

/** The test figure of the Map Forge (DC-196): sight, light and fog tried on the map being edited. */
describe('the test figure', () => {
  beforeEach(() => {
    setTestToken(false);
    setWorkspace('forge');
    state.forgeCatalog = false;
    state.layer = 'map';
    setAutoRooms(false);
  });

  it('stands on the map being edited, sees, and leaves the map and its start fog as they are', () => {
    const fog = state.scene.fog;
    expect(testing()).toBe(false);
    setTestToken(true, { x: 700, y: 700 });
    expect(testing()).toBe(true);
    expect(state.scene.tokens.map((t) => t.id)).toEqual([TEST_TOKEN_ID]);
    expect(state.selectedTokenId).toBe(TEST_TOKEN_ID);
    expect(state.visible.length).toBeGreaterThan(0);
    // Dragged and put down: what it saw is remembered apart from the map's fog.
    moveToken(TEST_TOKEN_ID, { x: 760, y: 700 }, false);
    moveToken(TEST_TOKEN_ID, { x: 840, y: 700 }, true);
    expect(state.scene.fog).toBe(fog);
    expect(testFog().remembered.length).toBeGreaterThan(fog.remembered.length);
    expect(state.dirty).toBe(false);
  });

  it('stays through a step of the map and its undo, with its properties', () => {
    setTestToken(true, { x: 700, y: 700 });
    updateTestToken({ visionFt: 30, lightFt: 0, size: 2 });
    startWallCommand();
    addWallPoint({ x: 3000, y: 3000 });
    addWallPoint({ x: 3200, y: 3000 });
    finishWallCommand();
    expect(testing()).toBe(true);
    undo();
    expect(testing()).toBe(true);
    expect(state.scene.tokens.find((t) => t.id === TEST_TOKEN_ID)).toMatchObject({ visionFt: 30, lightFt: 0, size: 2 });
  });

  it('is gone when switched off or deleted, and never among a scene\'s figures', () => {
    setTestToken(true, { x: 700, y: 700 });
    removeToken(TEST_TOKEN_ID);
    expect(state.testToken).toBeNull();
    expect(state.scene.tokens).toEqual([]);
    setTestToken(true, { x: 700, y: 700 });
    // The Orchestrator shows the scene: the figure is not there.
    setWorkspace('play');
    expect(state.scene.tokens.some((t) => t.id === TEST_TOKEN_ID)).toBe(false);
    expect(testing()).toBe(false);
  });
});
