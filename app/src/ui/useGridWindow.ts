import { useCallback, useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import { gridWindow, type GridWindow } from '../core/gridWindow';

/** A grid's own spacing, px: the gap between cards, the padding round them, the name line under a card's square picture. */
export interface GridSpacing { gap: number; pad: number; nameLine: number }
/** The Vault's catalog (`.vault-grid`). */
const VAULT_GRID: GridSpacing = { gap: 8, pad: 10, nameLine: 24 };
/** Cards drawn before the box is measured (and where it cannot be). */
const UNMEASURED = 60;

/**
 * A long catalog as a grid that draws only the cards in view (`gridWindow`): `ref` goes on the box that
 * scrolls, `style` on the list in it (its child with the class `windowed`) – the space of the cards not drawn is the list's padding, which a
 * box squeezed to its place could not hold itself –, `first`/`last` say which of the `count` cards to
 * draw. Until the box is measured, the first few are drawn.
 */
export function useGridWindow<E extends HTMLElement>(count: number, minCell: number, spacing: GridSpacing = VAULT_GRID): { ref: (el: E | null) => void; style: CSSProperties; first: number; last: number } {
  const { gap, pad, nameLine } = spacing;
  // The list comes and goes (an empty library, the editor in its place): what follows it starts again with it.
  const [el, ref] = useState<E | null>(null);
  const [box, setBox] = useState({ width: 0, height: 0, scrollTop: 0, lead: 0 });
  const measure = useCallback(() => {
    if (!el) return;
    // What scrolls along above the list (a heading, a row of favourites) – none in the Vault.
    const list = el.querySelector<HTMLElement>(':scope > .windowed');
    const lead = list ? Math.round(list.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop) : 0;
    setBox((b) => (b.width === el.clientWidth && b.height === el.clientHeight && b.scrollTop === el.scrollTop && b.lead === lead ? b : { width: el.clientWidth, height: el.clientHeight, scrollTop: el.scrollTop, lead }));
  }, [el]);
  useLayoutEffect(measure, [measure, count]);
  useEffect(() => {
    if (!el) return;
    // Once per frame: scrolling fires more often than anything is drawn.
    let frame = 0;
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    el.addEventListener('scroll', soon, { passive: true });
    const sized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(soon);
    sized?.observe(el);
    return () => {
      el.removeEventListener('scroll', soon);
      sized?.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [el, measure]);
  if (box.width <= 2 * pad) return { ref, style: { gridTemplateColumns: `repeat(auto-fill, minmax(${minCell}px, 1fr))` }, first: 0, last: Math.min(count, UNMEASURED) };
  const w: GridWindow = gridWindow({ count, width: box.width - 2 * pad, height: box.height, scrollTop: box.scrollTop - box.lead - pad, minCell, gap, extra: nameLine });
  return {
    ref,
    style: { gridTemplateColumns: `repeat(${w.columns}, minmax(0, 1fr))`, gridAutoRows: `${w.rowHeight}px`, paddingTop: pad + w.before, paddingBottom: pad + w.after },
    first: w.first,
    last: w.last,
  };
}
