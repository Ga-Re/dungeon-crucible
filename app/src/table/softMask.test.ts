import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSoftMask } from './softMask';

/** The underground's soft edge (A.8): drawn once per outline and turn, then only placed. */
describe('the soft mask', () => {
  const calls: string[] = [];
  const fakeDoc = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({ setTransform: (...a: number[]) => calls.push(`t ${a.join(',')}`), beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, filter: '', fillStyle: '' }),
      toBlob: (cb: (b: Blob) => void) => cb(new Blob(['x'])),
    }),
  } as unknown as Document;
  beforeEach(() => {
    calls.length = 0;
    let n = 0;
    vi.stubGlobal('URL', { createObjectURL: () => `blob:${++n}`, revokeObjectURL: () => undefined });
  });
  afterEach(() => vi.unstubAllGlobals());
  const square = [{ outer: [[100, 100], [200, 100], [200, 200], [100, 200]] as [number, number][], holes: [] }];
  const view = { width: 400, height: 400 };

  it('places its picture where the camera shows the outline, with room for the blur', () => {
    const m = createSoftMask(fakeDoc);
    const s = m.style(square, 10, { centerX: 150, centerY: 150, zoom: 2, rotation: 0 }, view)!;
    // The box 80…220 (a pad of twice the edge), centred: (80 − 150) · 2 + 200.
    expect(s.position).toBe('60.0px 60.0px');
    expect(s.size).toBe('280.0px 280.0px');
    expect(s.image).toBe('url("blob:1")');
  });

  it('only places it again while the outline and the turn stay; a new outline draws a new one', () => {
    const m = createSoftMask(fakeDoc);
    m.style(square, 10, { centerX: 150, centerY: 150, zoom: 2, rotation: 0 }, view);
    const moved = m.style(square, 10, { centerX: 100, centerY: 150, zoom: 1, rotation: 0 }, view)!;
    expect(calls).toHaveLength(1);
    expect(moved.position).toBe('180.0px 130.0px');
    const turned = m.style(square, 10, { centerX: 150, centerY: 150, zoom: 1, rotation: 90 }, view)!;
    expect(calls).toHaveLength(2);
    expect(turned.image).toBe('url("blob:2")');
    // Turned a quarter: x′ = −y, y′ = x – the box −220…−80 by 80…220, the centre (−150, 150).
    expect(turned.position).toBe('130.0px 130.0px');
  });
});
