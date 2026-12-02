// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { currentChanges, emit, getContentVersion, moveToken, state, useStore } from './store';

function counter(select: Parameters<typeof useStore>[0]) {
  const seen = { draws: 0 };
  function Probe() {
    useStore(select);
    seen.draws++;
    return null;
  }
  render(<Probe />);
  return seen;
}

describe('useStore', () => {
  it('draws again after every change, whatever is selected', () => {
    const plain = counter((s) => s.tool);
    const list = counter((s) => s.scene.tokens);
    act(() => emit());
    expect(plain.draws).toBe(2);
    expect(list.draws).toBe(2);
  });

  it('after a mere move draws again only what may have changed', () => {
    const plain = counter((s) => s.tool);
    const list = counter((s) => s.scene.tokens);
    const place = counter((s) => s.scene.tokens[0]!.x);
    const before = getContentVersion();
    act(() => {
      state.scene.tokens[0]!.x += 1;
      emit('move');
    });
    expect(getContentVersion()).toBe(before);
    expect(plain.draws).toBe(1);
    expect(list.draws).toBe(2);
    expect(place.draws).toBe(2);
    // The next change draws all again.
    act(() => emit());
    expect(plain.draws).toBe(2);
  });

  it('a figure on its way is a move; put down, a change', () => {
    const t = state.scene.tokens.find((x) => x.kind === 'pc')!;
    const plain = counter((s) => s.tool);
    const changes = currentChanges();
    act(() => moveToken(t.id, { x: t.x + 3, y: t.y }, false));
    expect(plain.draws).toBe(1);
    expect(currentChanges()).toBe(changes);
    act(() => moveToken(t.id, { x: t.x, y: t.y }, true));
    expect(plain.draws).toBe(2);
  });
});
