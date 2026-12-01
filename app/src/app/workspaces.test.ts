import { describe, expect, it } from 'vitest';
import { forgeToolPanel } from './workspaces';

describe('forgeToolPanel (E-102: only the chosen tool’s panel is shown)', () => {
  it('a tool’s panel is the one its ribbon button opens', () => {
    expect(forgeToolPanel('wall')).toBe('toolWalls');
    expect(forgeToolPanel('openings')).toBe('toolOpenings');
    expect(forgeToolPanel('buildings')).toBe('toolBuildings');
    expect(forgeToolPanel('paths')).toBe('toolPaths');
    expect(forgeToolPanel('scatter')).toBe('toolScatter');
    expect(forgeToolPanel('selection')).toBe('toolSelect');
  });

  it('selecting (its filter), pasting, calibrating and the fog tools have theirs; the map’s own tools none', () => {
    expect(forgeToolPanel('paste')).toBe('toolSelect');
    expect(forgeToolPanel('calibrate')).toBe('toolCalibrate');
    expect(forgeToolPanel('fog-brush')).toBe('fog');
    expect(forgeToolPanel('reveal-room')).toBe('fog');
    expect(forgeToolPanel('select')).toBe('toolSelect');
    expect(forgeToolPanel('pan')).toBeNull();
    expect(forgeToolPanel('measure')).toBeNull();
  });
});
