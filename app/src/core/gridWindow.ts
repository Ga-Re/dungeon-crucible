/**
 * Which cards of a long catalog are drawn (DM 2026-12-05): a grid of equal cards in a scrolling box
 * shows only the rows in view and a few round them; the rest is empty space of the right height, so
 * the scroll bar is that of the whole list. Pure: the box is measured by whoever draws it.
 */
export interface GridWindow {
  /** Cards per row. */
  readonly columns: number;
  /** A row's height, px (without the gap). */
  readonly rowHeight: number;
  /** The cards drawn: from `first` up to, not including, `last`. */
  readonly first: number;
  readonly last: number;
  /** Empty space above and below the rows drawn, px. */
  readonly before: number;
  readonly after: number;
}

export interface GridBox {
  /** How many cards there are. */
  readonly count: number;
  /** The box's inner width and height and how far it is scrolled, px. */
  readonly width: number;
  readonly height: number;
  readonly scrollTop: number;
  /** A card is at least this wide; the cards of a row share its width. */
  readonly minCell: number;
  readonly gap: number;
  /** A card is as high as it is wide, plus this (its name line). */
  readonly extra: number;
  /** Rows drawn beyond the view on either side; none given: two. */
  readonly overscan?: number;
}

export function gridWindow(box: GridBox): GridWindow {
  const { count, gap } = box;
  const width = Math.max(0, box.width);
  const columns = Math.max(1, Math.floor((width + gap) / (Math.max(1, box.minCell) + gap)));
  const cell = Math.max(1, (width - gap * (columns - 1)) / columns);
  const rowHeight = Math.round(cell + box.extra);
  const pitch = rowHeight + gap;
  const rows = Math.ceil(Math.max(0, count) / columns);
  const overscan = box.overscan ?? 2;
  // Scrolled further than the list is long (it just got shorter): its end shows.
  const height = Math.max(0, box.height);
  const top = Math.max(0, Math.min(box.scrollTop, rows * pitch - gap - height));
  const firstRow = Math.min(rows, Math.max(0, Math.floor(top / pitch) - overscan));
  const lastRow = Math.max(firstRow, Math.min(rows, Math.ceil((top + height) / pitch) + overscan));
  return { columns, rowHeight, first: firstRow * columns, last: Math.min(count, lastRow * columns), before: firstRow * pitch, after: (rows - lastRow) * pitch };
}
