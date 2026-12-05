import { useCallback, useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import { gridWindow, type GridWindow } from '../core/gridWindow';

/** The grid's own spacing (`.vault-grid`): the gap between cards and the padding round them. */
const GAP = 8;
const PAD = 10;
/** A card's name line under its square picture, px. */
const NAME_LINE = 24;
/** Cards drawn before the box is measured (and where it cannot be). */
const UNMEASURED = 60;

/**
 * A long catalog as a grid that draws only the cards in view (`gridWindow`): `ref` goes on the box that
 * scrolls, `style` on the list in it – the space of the cards not drawn is the list's padding, which a
 * box squeezed to its place could not hold itself –, `first`/`last` say which of the `count` cards to
 * draw. Until the box is measured, the first few are drawn.
 */
export function useGridWindow<E extends HTMLElement>(count: number, minCell: number): { ref: (el: E | null) => void; style: CSSProperties; first: number; last: number } {
  // The list comes and goes (an empty library, the editor in its place): what follows it starts again with it.
  const [el, ref] = useState<E | null>(null);
  const [box, setBox] = useState({ width: 0, height: 0, scrollTop: 0 });
  const measure = useCallback(() => {
    if (!el) return;
    setBox((b) => (b.width === el.clientWidth && b.height === el.clientHeight && b.scrollTop === el.scrollTop ? b : { width: el.clientWidth, height: el.clientHeight, scrollTop: el.scrollTop }));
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
  if (box.width <= 2 * PAD) return { ref, style: { gridTemplateColumns: `repeat(auto-fill, minmax(${minCell}px, 1fr))` }, first: 0, last: Math.min(count, UNMEASURED) };
  const w: GridWindow = gridWindow({ count, width: box.width - 2 * PAD, height: box.height, scrollTop: box.scrollTop - PAD, minCell, gap: GAP, extra: NAME_LINE });
  return {
    ref,
    style: { gridTemplateColumns: `repeat(${w.columns}, minmax(0, 1fr))`, gridAutoRows: `${w.rowHeight}px`, paddingTop: PAD + w.before, paddingBottom: PAD + w.after },
    first: w.first,
    last: w.last,
  };
}
