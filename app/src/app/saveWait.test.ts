import { describe, expect, it } from 'vitest';
import { saveWait } from './campaign';

describe('when a save due may start', () => {
  it('waits while a pointer is held and for a while after it was let go', () => {
    expect(saveWait(true, 0)).toBeGreaterThan(0);
    expect(saveWait(true, 60_000)).toBeGreaterThan(0);
    expect(saveWait(false, 200)).toBe(1300);
    expect(saveWait(false, 1500)).toBe(0);
    expect(saveWait(false, 60_000)).toBe(0);
  });
});
