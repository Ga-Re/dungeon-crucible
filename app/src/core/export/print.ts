/**
 * Print as a series of pages (E-98, O-A4, Teil B §23.2): the picture at 256 dpi – one cell an inch
 * at 256 px per cell, 1 inch = 5 ft – cut into pages of the paper chosen, upright or turned,
 * whichever takes fewer. Neighbouring pages overlap a little to glue; each has a label (row letter,
 * column number) and marks where its picture ends. Pure: where each page takes its part of the
 * picture and where it lies on the paper (px at 256 dpi).
 */
export const PRINT_DPI = 256;

export type Paper = 'a4' | 'a3' | 'letter';

const PAPER_MM: Record<Paper, readonly [number, number]> = { a4: [210, 297], a3: [297, 420], letter: [215.9, 279.4] };
/** Margin printers leave white, and where marks and labels go. */
const MARGIN_MM = 8;
/** How far neighbouring pages overlap, to glue. */
const OVERLAP_MM = 5;

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PrintPage {
  readonly label: string;
  readonly col: number;
  readonly row: number;
  /** Its part of the picture (px). */
  readonly src: Rect;
  /** Where that lies on the page (px). */
  readonly dst: Rect;
}

export interface PrintLayout {
  readonly page: { readonly width: number; readonly height: number };
  readonly landscape: boolean;
  readonly margin: number;
  readonly overlap: number;
  readonly cols: number;
  readonly rows: number;
  readonly pages: PrintPage[];
}

const px = (mm: number) => Math.round((mm / 25.4) * PRINT_DPI);

/** How many pages a side of `size` takes on a printable side of `room`, overlapping by `overlap`. */
function count(size: number, room: number, overlap: number): number {
  return size <= room ? 1 : Math.ceil((size - overlap) / (room - overlap));
}

/** The pages for a picture of `width` × `height` px at 256 dpi. */
export function printLayout(width: number, height: number, paper: Paper): PrintLayout {
  const margin = px(MARGIN_MM);
  const overlap = px(OVERLAP_MM);
  const [w, h] = PAPER_MM[paper];
  const upright = { width: px(w), height: px(h) };
  const turned = { width: px(h), height: px(w) };
  const fit = (p: { width: number; height: number }) => ({ cols: count(width, p.width - 2 * margin, overlap), rows: count(height, p.height - 2 * margin, overlap) });
  const a = fit(upright);
  const b = fit(turned);
  const landscape = b.cols * b.rows < a.cols * a.rows;
  const page = landscape ? turned : upright;
  const { cols, rows } = landscape ? b : a;
  const roomW = page.width - 2 * margin;
  const roomH = page.height - 2 * margin;
  const pages: PrintPage[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = col * (roomW - overlap);
      const y = row * (roomH - overlap);
      const src = { x, y, width: Math.min(roomW, width - x), height: Math.min(roomH, height - y) };
      // A single page holds the picture in its middle; a series starts each at the top left of its room.
      const dx = cols === 1 ? Math.round((page.width - src.width) / 2) : margin;
      const dy = rows === 1 ? Math.round((page.height - src.height) / 2) : margin;
      pages.push({ label: `${rowLabel(row)}${col + 1}`, col, row, src, dst: { x: dx, y: dy, width: src.width, height: src.height } });
    }
  }
  return { page, landscape, margin, overlap, cols, rows, pages };
}

/** A, B, … Z, AA, AB, … */
function rowLabel(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
