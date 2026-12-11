/**
 * The layout of a table: the grid, the column widths, the blocks of each cell, the height of each
 * row, and the rows on pages. The rules are in `ARCHITECTURE.md` of the package, section "Tables".
 *
 * - The grid follows the table model of HTML. The layout makes each grid valid, and keeps each
 *   cell: `gridOf`.
 * - The table is as wide as the room of its parent: `columnWidthsOf`.
 * - The blocks of a cell are flow blocks, flat in a stack of lines and tables with their places.
 * - `placeTable` puts the rows on a page. It stops at the end of the room and continues on the
 *   next page, and a table in a cell does the same in the room of its cell.
 */
import type { PDFTable, PDFTableCell, PDFTableStyle } from '../tree/types';
import { sumPadding } from './flow';
import type { FlowBlock, PageSink } from './flow';
import type { PDFCellAttributes, PDFLayoutElement } from './types';

/** The most columns of a table, and the largest span. */
export const MAX_COLUMNS = 1000;

/** The most width of a column from the document, in points. A larger width gives this one. */
const MAX_WIDTH = 100_000;

/** The width of a column, at least, when the room has it: a quarter of an inch. */
export const MIN_COLUMN_WIDTH = 18;

/** The lines of a cell that must fit on a page before its row breaks over the page. */
export const ROW_START_LINES = 2;

/** Two lengths that differ by less than this are equal. */
const EPSILON = 1e-6;

const ALIGN = { top: 0, middle: 0.5, bottom: 1 } as const;

// ---------------------------------------------------------------------------
// The grid
// ---------------------------------------------------------------------------

/** A cell at its place in the grid. A filler cell has no source: it takes free slots. */
export interface GridCell {
  readonly source: PDFTableCell | null;
  readonly row: number;
  readonly col: number;
  readonly rowSpan: number;
  readonly colSpan: number;
  /** The cells after column 1,000 of the row: their blocks go into this cell. */
  readonly extra: PDFTableCell[];
}

/** A valid grid: each slot has one cell. The cells are in the order of their rows and columns. */
export interface TableGrid {
  readonly width: number;
  readonly rows: number;
  readonly cells: readonly GridCell[];
}

/** A span as a whole number from 1 to `MAX_COLUMNS`. */
function spanOf(value: number): number {
  if (!Number.isFinite(value) || value < 1) {
    return value === Infinity ? MAX_COLUMNS : 1;
  }
  return Math.min(Math.floor(value), MAX_COLUMNS);
}

/**
 * The valid grid of a table, or `null` for a table without a cell. The rules:
 * - A span that is not a number from 1 is 1, a fraction is cut, and a span above 1,000 is 1,000.
 * - A cell takes the first free column of its row after the cell before it, so two cells never
 *   have one place. Its column span stops at a busy slot and at column 1,000.
 * - A row span stops at the last row.
 * - A cell that finds no free column before column 1,000 gives its blocks to the cell before it.
 * - Each run of free slots in a row gets one empty filler cell: a short row, an empty row, and a
 *   hole below the end of a row span.
 */
export function gridOf(table: PDFTable): TableGrid | null {
  const rowCount = table.rows.length;
  // The first row where each column is free, and the cell that covers it.
  const busy: number[] = [];
  const owner: GridCell[] = [];
  const placed: GridCell[][] = [];
  let width = 0;
  for (let r = 0; r < rowCount; r += 1) {
    const list: GridCell[] = [];
    placed.push(list);
    let col = 0;
    let last: GridCell | null = null;
    for (const cell of table.rows[r].cells) {
      while (col < MAX_COLUMNS && (busy[col] ?? 0) > r) {
        col += 1;
      }
      if (col >= MAX_COLUMNS) {
        (last ?? owner[MAX_COLUMNS - 1]).extra.push(cell);
        continue;
      }
      const span = spanOf(cell.colSpan);
      let colSpan = 1;
      while (colSpan < span && col + colSpan < MAX_COLUMNS && (busy[col + colSpan] ?? 0) <= r) {
        colSpan += 1;
      }
      const rowSpan = Math.min(spanOf(cell.rowSpan), rowCount - r);
      const item: GridCell = { source: cell, row: r, col, rowSpan, colSpan, extra: [] };
      for (let c = col; c < col + colSpan; c += 1) {
        busy[c] = r + rowSpan;
        owner[c] = item;
      }
      list.push(item);
      last = item;
      col += colSpan;
      width = Math.max(width, col);
    }
  }
  if (width === 0) {
    return null;
  }
  // The second pass: a filler cell for each run of free slots.
  const cells: GridCell[] = [];
  const until: number[] = new Array(width).fill(0);
  for (let r = 0; r < rowCount; r += 1) {
    const list = placed[r];
    for (const item of list) {
      for (let c = item.col; c < item.col + item.colSpan; c += 1) {
        until[c] = r + item.rowSpan;
      }
    }
    let next = 0;
    let c = 0;
    while (c < width) {
      if (until[c] > r) {
        while (next < list.length && list[next].col <= c) {
          cells.push(list[next]);
          next += 1;
        }
        c += 1;
        continue;
      }
      const start = c;
      while (c < width && until[c] <= r) {
        c += 1;
      }
      cells.push({ source: null, row: r, col: start, rowSpan: 1, colSpan: c - start, extra: [] });
    }
    while (next < list.length) {
      cells.push(list[next]);
      next += 1;
    }
  }
  return { width, rows: rowCount, cells };
}

// ---------------------------------------------------------------------------
// The column widths
// ---------------------------------------------------------------------------

/**
 * The width of each column:
 * 1. With a width for each column, the widths stay when their sum fits the room. A wider
 *    table gets a smaller scale. `fill` scales the widths to the room in each case.
 * 2. Else, a column without a width gets an equal part of the free room, and
 *    `MIN_COLUMN_WIDTH` at least.
 * 3. A table that is then wider than the room, or a column below the minimum: each column gets the
 *    minimum, and the room above it goes to the columns in proportion to their width above the
 *    minimum. When the room has no place for the minimum widths, each column gets an equal part.
 */
export function columnWidthsOf(
  widths: readonly (number | null)[] | null,
  count: number,
  room: number,
  fill = false,
): number[] {
  const own = widths !== null && widths.length === count ? widths : null;
  const result: number[] = [];
  let sum = 0;
  let missing = 0;
  for (let i = 0; i < count; i += 1) {
    const value = own === null ? null : own[i];
    const width =
      typeof value === 'number' && value > 0 && !Number.isNaN(value)
        ? Math.min(value, MAX_WIDTH)
        : 0;
    result.push(width);
    sum += width;
    if (width === 0) {
      missing += 1;
    }
  }
  if (missing === 0) {
    if (!fill && sum <= room + EPSILON) {
      // A narrow table keeps its widths, with the minimum width for each column.
      let total = 0;
      for (let i = 0; i < count; i += 1) {
        total += Math.max(result[i], MIN_COLUMN_WIDTH);
      }
      if (total <= room + EPSILON) {
        return result.map((width) => Math.max(width, MIN_COLUMN_WIDTH));
      }
    }
    const scale = room / sum;
    let fits = true;
    for (let i = 0; i < count; i += 1) {
      result[i] *= scale;
      fits &&= result[i] >= MIN_COLUMN_WIDTH - EPSILON;
    }
    if (fits || count * MIN_COLUMN_WIDTH > room) {
      return fits ? result : result.fill(room / count);
    }
  } else {
    const share = Math.max(MIN_COLUMN_WIDTH, (room - sum) / missing);
    sum = 0;
    let fits = true;
    for (let i = 0; i < count; i += 1) {
      if (result[i] === 0) {
        result[i] = share;
      }
      sum += result[i];
      fits &&= result[i] >= MIN_COLUMN_WIDTH - EPSILON;
    }
    if (fits && Math.abs(sum - room) < EPSILON) {
      return result;
    }
  }
  if (count * MIN_COLUMN_WIDTH > room) {
    return result.fill(room / count);
  }
  let excess = 0;
  for (let i = 0; i < count; i += 1) {
    result[i] = Math.max(result[i], MIN_COLUMN_WIDTH) - MIN_COLUMN_WIDTH;
    excess += result[i];
  }
  const free = room - count * MIN_COLUMN_WIDTH;
  for (let i = 0; i < count; i += 1) {
    result[i] = MIN_COLUMN_WIDTH + (excess === 0 ? free / count : (result[i] * free) / excess);
  }
  return result;
}

// ---------------------------------------------------------------------------
// The boxes
// ---------------------------------------------------------------------------

/** A line of the stack of a cell, at its natural place from the top of the content. */
interface StackLine {
  readonly kind: 'line';
  readonly y: number;
  readonly height: number;
  readonly block: FlowBlock;
  readonly index: number;
  /** The padding of the frames around the line: the room above and below it at a cut. */
  readonly lead: number;
}

/** A table in a cell, at its natural place. */
interface StackTable {
  readonly kind: 'table';
  readonly y: number;
  readonly height: number;
  readonly table: TableBox;
  readonly lead: 0;
}

type StackItem = StackLine | StackTable;

/** The content of a cell, or of a caption, as one column of lines and tables. */
export interface Stack {
  readonly items: readonly StackItem[];
  /** The natural height of the content. */
  readonly height: number;
  /** The height of the start of the content: its first two lines, or the start of its table. */
  readonly start: number;
}

/** A cell at its place in the table. */
export interface TableCellBox {
  readonly row: number;
  readonly col: number;
  readonly rowSpan: number;
  readonly colSpan: number;
  /** The left edge and the width of the cell. */
  readonly x: number;
  readonly width: number;
  readonly element: number;
  readonly header: boolean;
  /** Whether the cell fills free slots of the grid. */
  readonly filler: boolean;
  readonly background: string | null;
  /** The share of the free room above the content: 0, 0.5, or 1. */
  readonly align: number;
  readonly stack: Stack;
}

/** A table after the layout of its cells: the input of `placeTable`. */
export interface TableBox {
  /** The left edge and the width of the table. */
  readonly x: number;
  readonly width: number;
  /** Whether the first column is on the right: a table from right to left. */
  readonly rtl: boolean;
  readonly style: PDFTableStyle;
  /** The number of columns and of rows. */
  readonly columns: number;
  readonly rows: number;
  /** The cells in the order of their rows and columns. */
  readonly cells: readonly TableCellBox[];
  /** The index of the first cell of each row in `cells`, and the length of `cells` at the end. */
  readonly rowStart: readonly number[];
  /** The cells that end at each row: `endCells` from `endStart[r]` to `endStart[r + 1]`. */
  readonly endCells: readonly number[];
  readonly endStart: readonly number[];
  /** The natural top of each row from the top of the first row, and the bottom at the end. */
  readonly rowTop: readonly number[];
  /** The caption and the space below it, or `null`. */
  readonly caption: Stack | null;
  readonly captionGap: number;
  /**
   * The rows that repeat at the top of each next page, and their height. The rows repeat only when
   * they are not higher than half the room of the table.
   */
  readonly repeatRows: number;
  readonly repeatHeight: number;
  /** The natural height of the table. */
  readonly height: number;
  /** The height that stays on one page: the caption, the header rows, and the first lines. */
  readonly start: number;
}

/** The flat stack of the flow blocks of a cell. A page break in a cell does nothing. */
export function stackOf(blocks: readonly FlowBlock[]): Stack {
  const items: StackItem[] = [];
  let y = 0;
  let after = 0;
  let first = true;
  for (const block of blocks) {
    if (block.pageBreak || (block.table === null && block.lines.length === 0)) {
      continue;
    }
    if (!first) {
      y += Math.max(after, block.spaceBefore);
    }
    first = false;
    if (block.table !== null) {
      items.push({ kind: 'table', y, height: block.table.height, table: block.table, lead: 0 });
      y += block.table.height;
    } else {
      y += sumPadding(block.opens);
      const lead = sumPadding(block.frames);
      for (let index = 0; index < block.lines.length; index += 1) {
        const height = block.lines[index].height;
        items.push({ kind: 'line', y, height, block, index, lead });
        y += height;
      }
      y += sumPadding(block.closes);
    }
    after = block.spaceAfter;
  }
  let start = y;
  let lines = 0;
  for (const item of items) {
    if (item.kind === 'table') {
      start = Math.min(y, item.y + item.table.start);
      break;
    }
    lines += 1;
    if (lines === ROW_START_LINES) {
      start = Math.min(y, item.y + item.height + item.lead);
      break;
    }
  }
  return { items, height: y, start };
}

/** The work that `flowTable` needs from the flow of the layout. */
export interface TableFlowContext {
  /** Adds a structure element and returns its id. */
  element(parent: number, role: PDFLayoutElement['role']): number;
  /** Changes the table attributes of the element of a cell. */
  setCell(id: number, cell: PDFCellAttributes): void;
  /** Sets the ids of the caption, the rows, and the cells of the element of a table. */
  setMembers(id: number, members: readonly number[]): void;
  /** The flow blocks of the blocks of a cell, with `room` as the most height of an image. */
  flowCell(
    blocks: readonly PDFTableCell['blocks'][number][],
    x: number,
    width: number,
    parent: number,
    room: number,
  ): Generator<void, FlowBlock[]>;
  /** The flow blocks of the caption, and the id of its element. */
  flowCaption(
    caption: NonNullable<PDFTable['caption']>,
    x: number,
    width: number,
    parent: number,
  ): { readonly blocks: FlowBlock[]; readonly element: number };
  /** The most height of an image on a page. */
  readonly room: number;
}

/**
 * Makes the box of a table: the grid, the widths, the blocks of each cell, the natural height of
 * each row, the header rows, and the table attributes of each cell. `null` for a table without a
 * cell: its caption is then a caption block of the flow.
 */
export function* flowTable(
  context: TableFlowContext,
  table: PDFTable,
  x: number,
  width: number,
  parent: number,
): Generator<void, TableBox | null> {
  const grid = gridOf(table);
  if (grid === null) {
    return null;
  }
  const { style, layout } = table;
  const rtl = table.direction === 'rtl';
  // A layout table has the padding of its cells outside its room: its text lines up with the text
  // around it, and the padding is only the gap between two columns.
  const space = layout ? width + 2 * style.paddingX : width;
  const origin = layout ? x - style.paddingX : x;
  const widths = columnWidthsOf(table.columnWidths, grid.width, space, layout);
  const offsets: number[] = [0];
  for (let i = 0; i < widths.length; i += 1) {
    offsets.push(offsets[i] + widths[i]);
  }
  const tableWidth = offsets[grid.width];
  // A narrow table from right to left is at the right edge of its room.
  const left = rtl ? origin + space - tableWidth : origin;
  /** The left edge of the columns from `col` to `end`. */
  const columnX = (col: number, end: number) =>
    rtl ? left + tableWidth - offsets[end] : left + offsets[col];
  // A layout table has no structure element: its blocks belong to the parent.
  const tableElement = layout ? parent : context.element(parent, 'table');
  const members: number[] = [];
  let caption: Stack | null = null;
  let captionGap = 0;
  if (table.caption !== null) {
    const result = context.flowCaption(table.caption, x, width, tableElement);
    members.push(result.element);
    caption = stackOf(result.blocks);
    captionGap = table.caption.style.spaceAfter;
  }
  // A header row has cells of its own, and each one is a header
  // cell. A filler cell does not count. A row that only row spans from above cover ends them.
  const { cells, rows } = grid;
  let headerRows = 0;
  for (let index = 0, r = 0; r < rows; r += 1) {
    let all = true;
    let own = 0;
    while (index < cells.length && cells[index].row === r) {
      const source = cells[index].source;
      if (source !== null) {
        own += 1;
        all &&= source.header;
      }
      index += 1;
    }
    if (!all || own === 0) {
      break;
    }
    headerRows = r + 1;
  }
  // The rows that repeat: no header cell of them reaches into the next rows.
  let repeatRows = 0;
  let reach = 0;
  for (let index = 0; index < cells.length && cells[index].row < headerRows; index += 1) {
    const cell = cells[index];
    reach = Math.max(reach, cell.row + cell.rowSpan);
    const next = cells[index + 1];
    if ((next === undefined || next.row !== cell.row) && reach <= cell.row + 1) {
      repeatRows = cell.row + 1;
    }
  }
  const padY = style.paddingY;
  const boxes: TableCellBox[] = [];
  const rowStart: number[] = [];
  const elementOf: number[] = [];
  let room = Math.max(1, context.room - 2 * padY);
  let repeats = repeatRows;
  let rowElement = -1;
  let rowIndex = -1;
  const rowTop: number[] = [0];
  // The cells that end at each row.
  const ends: number[][] = Array.from({ length: rows }, () => []);
  const advanceRows = (to: number) => {
    while (rowIndex < to) {
      rowIndex += 1;
      rowStart.push(boxes.length);
      rowElement = layout ? parent : context.element(tableElement, 'tableRow');
      members.push(rowElement);
    }
  };
  for (let index = 0; index < cells.length; index += 1) {
    const cell = cells[index];
    if (cell.row !== rowIndex) {
      if (cell.row >= repeatRows && repeatRows > 0 && rowIndex < repeatRows) {
        // The rows below the repeated rows have less room on a next page.
        const repeatHeight = naturalRows(boxes, ends, rowTop, repeatRows, padY);
        if (repeatHeight <= context.room / 2) {
          room = Math.max(1, context.room - repeatHeight - 2 * padY);
        } else {
          repeats = 0;
        }
      }
      advanceRows(cell.row);
    }
    const header = cell.source !== null && cell.source.header;
    const element = layout
      ? parent
      : context.element(rowElement, header ? 'headerCell' : 'dataCell');
    members.push(element);
    elementOf.push(element);
    const cellWidth = offsets[cell.col + cell.colSpan] - offsets[cell.col];
    const padX = Math.min(style.paddingX, Math.max(0, (cellWidth - 1) / 2));
    let blocks: FlowBlock[] = [];
    if (cell.source !== null) {
      const sources =
        cell.extra.length === 0
          ? cell.source.blocks
          : [cell.source, ...cell.extra].flatMap((item) => item.blocks);
      blocks = yield* context.flowCell(
        sources,
        columnX(cell.col, cell.col + cell.colSpan) + padX,
        Math.max(1, cellWidth - 2 * padX),
        element,
        room,
      );
    }
    ends[cell.row + cell.rowSpan - 1].push(boxes.length);
    boxes.push({
      row: cell.row,
      col: cell.col,
      rowSpan: cell.rowSpan,
      colSpan: cell.colSpan,
      x: columnX(cell.col, cell.col + cell.colSpan),
      width: cellWidth,
      element,
      header,
      filler: cell.source === null,
      background: cell.source === null ? null : cell.source.background,
      align: cell.source === null ? 0 : (ALIGN[cell.source.verticalAlign] ?? 0),
      stack: stackOf(blocks),
    });
  }
  advanceRows(rows - 1);
  rowStart.push(boxes.length);
  naturalRows(boxes, ends, rowTop, rows, padY);
  const endCells: number[] = [];
  const endStart: number[] = [];
  for (let r = 0; r < rows; r += 1) {
    endStart.push(endCells.length);
    endCells.push(...ends[r]);
  }
  endStart.push(endCells.length);
  if (!layout) {
    setCellAttributes(context, boxes, elementOf, headerRows, rows, grid.width);
    context.setMembers(tableElement, members);
  }
  const captionHeight = caption === null ? 0 : caption.height + captionGap;
  // The start: the caption, the header rows, and the first lines of the first row below them.
  let start = captionHeight + rowTop[headerRows];
  if (headerRows < rows) {
    let first = 0;
    for (let index = rowStart[headerRows]; index < rowStart[headerRows + 1]; index += 1) {
      first = Math.max(first, 2 * padY + boxes[index].stack.start);
    }
    start += first;
  }
  return {
    x: left,
    width: tableWidth,
    rtl,
    style,
    columns: grid.width,
    rows,
    cells: boxes,
    rowStart,
    endCells,
    endStart,
    rowTop,
    caption,
    captionGap,
    repeatRows: repeats,
    repeatHeight: rowTop[repeats],
    height: captionHeight + rowTop[rows],
    start,
  };
}

/**
 * The natural height of the rows up to `count`: each row is as high as the highest cell that ends
 * in it, less the rows above it that the cell spans. Fills `rowTop`, and returns its last value.
 */
function naturalRows(
  boxes: readonly TableCellBox[],
  ends: readonly number[][],
  rowTop: number[],
  count: number,
  padY: number,
): number {
  for (let r = rowTop.length - 1; r < count; r += 1) {
    let height = 0;
    for (const index of ends[r]) {
      const box = boxes[index];
      height = Math.max(height, 2 * padY + box.stack.height - (rowTop[r] - rowTop[box.row]));
    }
    rowTop.push(rowTop[r] + height);
  }
  return rowTop[count];
}

/**
 * The table attributes of each cell. A header cell in the header rows has the scope `Column`, and
 * each other header cell `Row`. In a table with a span or with a row header, each data cell names
 * the column headers of its columns and the row headers of its rows on its left.
 */
function setCellAttributes(
  context: TableFlowContext,
  boxes: readonly TableCellBox[],
  elements: readonly number[],
  headerRows: number,
  rows: number,
  columns: number,
): void {
  let named = false;
  const scopes: ('Column' | 'Row' | null)[] = [];
  for (const box of boxes) {
    let scope: 'Column' | 'Row' | null = null;
    if (box.header) {
      scope = box.row < headerRows ? 'Column' : 'Row';
      named ||= scope === 'Row';
    }
    scopes.push(scope);
    named ||= !box.filler && (box.rowSpan > 1 || box.colSpan > 1);
  }
  const columnHeaders: number[][] = [];
  const rowHeaders: { readonly id: number; readonly col: number }[][] = [];
  if (named) {
    for (let c = 0; c < columns; c += 1) {
      columnHeaders.push([]);
    }
    for (let r = 0; r < rows; r += 1) {
      rowHeaders.push([]);
    }
    for (let index = 0; index < boxes.length; index += 1) {
      const box = boxes[index];
      if (scopes[index] === 'Column') {
        for (let c = box.col; c < box.col + box.colSpan; c += 1) {
          columnHeaders[c].push(elements[index]);
        }
      } else if (scopes[index] === 'Row') {
        for (let r = box.row; r < box.row + box.rowSpan; r += 1) {
          rowHeaders[r].push({ id: elements[index], col: box.col });
        }
      }
    }
  }
  for (let index = 0; index < boxes.length; index += 1) {
    const box = boxes[index];
    let headers: number[] | null = null;
    if (named && !box.header && !box.filler) {
      const found = new Set<number>();
      for (let c = box.col; c < box.col + box.colSpan; c += 1) {
        for (const id of columnHeaders[c]) {
          found.add(id);
        }
      }
      for (let r = box.row; r < box.row + box.rowSpan; r += 1) {
        for (const item of rowHeaders[r]) {
          if (item.col < box.col) {
            found.add(item.id);
          }
        }
      }
      headers = found.size === 0 ? null : Array.from(found);
    }
    context.setCell(elements[index], {
      rowSpan: box.rowSpan,
      colSpan: box.colSpan,
      scope: scopes[index],
      headers,
    });
  }
}

// ---------------------------------------------------------------------------
// The rows on pages
// ---------------------------------------------------------------------------

/** The progress of the content of a cell. */
interface CellCursor {
  /** The next item of the stack. */
  item: number;
  /** The progress of the table of the item, or `null`. */
  inner: TableCursor | null;
  /** Whether the cell has content on a page. */
  started: boolean;
  /** The top of the region of the cell on the page. */
  top: number;
}

/** The progress of a table on its pages. `placeTable` changes it. */
export interface TableCursor {
  /** Whether the caption or a row has content on a page. */
  started: boolean;
  /** The progress of the caption. */
  readonly caption: CellCursor;
  /** The row that the next call places. */
  row: number;
  /** The progress of each cell of the row and of each row span from above, by index. */
  readonly cells: Map<number, CellCursor>;
  /** Whether the next call starts in a new region: the header rows then repeat. */
  next: boolean;
}

export function createTableCursor(): TableCursor {
  return {
    started: false,
    caption: { item: 0, inner: null, started: false, top: 0 },
    row: 0,
    cells: new Map(),
    next: false,
  };
}

/** The result of `placeTable`. */
export interface TablePlacement {
  /** The bottom of the content on the page. */
  readonly y: number;
  readonly done: boolean;
  /** Whether the table stopped for a pause of the export, and continues on the same page. */
  readonly paused: boolean;
}

function remainingOf(stack: Stack, cursor: CellCursor): number {
  const item = stack.items[cursor.item];
  if (item === undefined) {
    return 0;
  }
  if (cursor.inner !== null && item.kind === 'table') {
    return stack.height - item.y - item.height + remainingTable(item.table, cursor.inner);
  }
  return stack.height - item.y + item.lead;
}

/** An estimate of the height of the rest of a table. */
function remainingTable(table: TableBox, cursor: TableCursor): number {
  if (!cursor.started) {
    return table.height;
  }
  const { rowTop, style } = table;
  const after = rowTop[table.rows] - rowTop[Math.min(table.rows, cursor.row + 1)];
  let current = 0;
  for (const [index, cell] of cursor.cells) {
    const box = table.cells[index];
    const below = rowTop[box.row + box.rowSpan] - rowTop[Math.min(table.rows, cursor.row + 1)];
    current = Math.max(current, 2 * style.paddingY + remainingOf(box.stack, cell) - below);
  }
  return after + current;
}

/**
 * Places the content of a cell from its cursor between `top` and `limit`, and returns the bottom
 * of the content and whether the content ended. `force` puts one item at least.
 */
export function placeStack(
  stack: Stack,
  cursor: CellCursor,
  sink: PageSink,
  top: number,
  limit: number,
  force: boolean,
  artifact: boolean,
): { bottom: number; done: boolean } {
  const { items } = stack;
  let bottom = top;
  // The natural bottom of the last item on the page, or `null` before the first one.
  let previous: number | null = null;
  let placed = false;
  let tail = 0;
  while (cursor.item < items.length) {
    const item = items[cursor.item];
    let itemTop: number;
    if (previous === null) {
      itemTop = cursor.inner === null ? top + item.lead : top;
    } else {
      itemTop = bottom + item.y - previous;
    }
    if (item.kind === 'line') {
      if (itemTop + item.height + item.lead > limit + EPSILON && !(force && !placed)) {
        break;
      }
      sink.line(item.block, item.index, itemTop, artifact);
      bottom = itemTop + item.height;
      tail = item.lead;
    } else {
      cursor.inner ??= createTableCursor();
      const result = placeTable(
        item.table,
        cursor.inner,
        sink,
        itemTop,
        limit,
        force && !placed,
        artifact,
        false,
      );
      placed ||= cursor.inner.started;
      if (!result.done) {
        cursor.started ||= placed;
        return { bottom: Math.max(bottom, result.y), done: false };
      }
      cursor.inner = null;
      bottom = result.y;
      tail = 0;
    }
    previous = item.y + item.height;
    placed = true;
    cursor.item += 1;
  }
  cursor.started ||= placed;
  return { bottom: placed ? bottom + tail : bottom, done: cursor.item >= items.length };
}

/**
 * The lines of the piece of a cell on a page: its top, its left edge, the right edge of the table,
 * and the bottom line when `closed`.
 */
function addBorders(
  sink: PageSink,
  table: TableBox,
  box: TableCellBox,
  top: number,
  bottom: number,
  closed: boolean,
): void {
  const { border, borderWidth } = table.style;
  if (border === null || borderWidth <= 0 || bottom - top < EPSILON) {
    return;
  }
  const half = borderWidth / 2;
  const line = (x: number, y: number, width: number, height: number) => {
    sink.border({ x, y, width, height, fill: border, stroke: null });
  };
  // The start edge of each cell, and the end edge of the table: from right to left, they turn.
  const start = table.rtl ? box.x + box.width : box.x;
  const end = table.rtl ? box.x : box.x + box.width;
  line(box.x - half, top - half, box.width + borderWidth, borderWidth);
  line(start - half, top - half, borderWidth, bottom - top + borderWidth);
  if (box.col + box.colSpan === table.columns) {
    line(end - half, top - half, borderWidth, bottom - top + borderWidth);
  }
  if (closed) {
    line(box.x - half, bottom - half, box.width + borderWidth, borderWidth);
  }
}

/** The background and the lines of the piece of a cell. `closed` draws its bottom line. */
function decorate(
  sink: PageSink,
  slot: number,
  table: TableBox,
  box: TableCellBox,
  top: number,
  bottom: number,
  closed: boolean,
): void {
  if (box.background !== null && bottom - top > EPSILON) {
    sink.fill(slot, {
      x: box.x,
      y: top,
      width: box.width,
      height: bottom - top,
      fill: box.background,
      stroke: null,
    });
  }
  addBorders(sink, table, box, top, bottom, closed);
}

/**
 * Places a table, or the rest of it, between `top` and `limit`, and changes the cursor.
 *
 * - The caption, the header rows, and the first lines of the next row stay on one page.
 * - A row that fits goes on the page. A row that does not fit breaks at the end of the region when
 *   each cell that starts in it keeps its first lines there; else it goes to the next region. At
 *   the top of a region, it always breaks, and each cell takes one item at least.
 * - The content of a row-span cell flows in its region from its top, at its last row or at the
 *   cut. Its region on the next page starts below the header rows that repeat.
 * - The header rows repeat in each next region when they are not higher than half the room of the
 *   table. They are artifacts.
 * - At the top of a region, a row without content left ends, so the layout always ends.
 *
 * `fresh` tells whether the region starts at the top of a page. `pause` lets the table stop between
 * two rows when the sink says so.
 */
export function placeTable(
  table: TableBox,
  cursor: TableCursor,
  sink: PageSink,
  top: number,
  limit: number,
  fresh: boolean,
  artifact: boolean,
  pause: boolean,
  end = table.rows,
): TablePlacement {
  let y = top;
  let regionFresh = fresh;
  if (!cursor.started || cursor.caption.started) {
    const caption = table.caption;
    if (!cursor.started && !fresh && top + table.start > limit + EPSILON) {
      return { y: top, done: false, paused: false };
    }
    cursor.started = true;
    if (caption !== null && cursor.caption.item < caption.items.length) {
      const result = placeStack(caption, cursor.caption, sink, y, limit, fresh, artifact);
      if (!result.done) {
        cursor.next = true;
        return { y: result.bottom, done: false, paused: false };
      }
      y = result.bottom + table.captionGap;
    }
  }
  const padY = table.style.paddingY;
  if (cursor.next) {
    cursor.next = false;
    if (cursor.row >= table.repeatRows && table.repeatRows > 0) {
      const repeat = createTableCursor();
      repeat.started = true;
      y = placeTable(table, repeat, sink, y, Infinity, false, true, false, table.repeatRows).y;
    }
    for (const cell of cursor.cells.values()) {
      cell.top = y;
    }
  }
  const regionTop = y;
  const first = cursor.row;
  while (cursor.row < end) {
    if (pause && cursor.row > first && sink.due()) {
      return { y, done: false, paused: true };
    }
    const r = cursor.row;
    for (let index = table.rowStart[r]; index < table.rowStart[r + 1]; index += 1) {
      if (!cursor.cells.has(index)) {
        cursor.cells.set(index, { item: 0, inner: null, started: false, top: y });
      }
    }
    // The height of the row: the most room that a cell that ends in it needs.
    let height = 0;
    let rest = 0;
    for (let k = table.endStart[r]; k < table.endStart[r + 1]; k += 1) {
      const index = table.endCells[k];
      const cell = cursor.cells.get(index)!;
      const box = table.cells[index];
      const remaining = remainingOf(box.stack, cell);
      height = Math.max(height, 2 * padY + remaining - (y - cell.top));
      rest = Math.max(rest, remaining);
    }
    // At the top of a region, a row without content left ends, also when its padding overflows.
    if (y + height <= limit + EPSILON || (regionFresh && rest === 0)) {
      // The row fits: the cells that end in it get their content.
      let bottom = y + height;
      const slots: number[] = [];
      let broken = false;
      for (let k = table.endStart[r]; k < table.endStart[r + 1]; k += 1) {
        const index = table.endCells[k];
        const cell = cursor.cells.get(index)!;
        const box = table.cells[index];
        slots.push(sink.reserve());
        const free = y + height - cell.top - 2 * padY - remainingOf(box.stack, cell);
        const offset = cell.started ? 0 : Math.max(0, free) * box.align;
        const result = placeStack(
          box.stack,
          cell,
          sink,
          cell.top + padY + offset,
          limit - padY,
          regionFresh && cell.top === regionTop,
          artifact,
        );
        bottom = Math.max(bottom, result.bottom + padY);
        broken ||= !result.done;
      }
      if (!broken) {
        for (let k = table.endStart[r]; k < table.endStart[r + 1]; k += 1) {
          const index = table.endCells[k];
          const cell = cursor.cells.get(index)!;
          const box = table.cells[index];
          decorate(
            sink,
            slots[k - table.endStart[r]],
            table,
            box,
            cell.top,
            bottom,
            box.row + box.rowSpan === table.rows,
          );
          cursor.cells.delete(index);
        }
        y = bottom;
        cursor.row += 1;
        regionFresh = false;
        continue;
      }
      // The estimate was too low: the row breaks at the end of the region.
      return cutRow(table, cursor, sink, slots, limit, regionFresh, regionTop, artifact);
    }
    // The row does not fit. It breaks when each cell that starts in it keeps its first lines.
    let breaks = regionFresh;
    if (!breaks) {
      breaks = true;
      for (let index = table.rowStart[r]; index < table.rowStart[r + 1]; index += 1) {
        const cell = cursor.cells.get(index)!;
        const stack = table.cells[index].stack;
        if (
          !cell.started &&
          stack.items.length > 0 &&
          y + 2 * padY + stack.start > limit + EPSILON
        ) {
          breaks = false;
          break;
        }
      }
    }
    if (breaks) {
      return cutRow(table, cursor, sink, [], limit, regionFresh, regionTop, artifact);
    }
    // The row goes to the next region. A row span from above ends its piece here, and one line
    // closes the table at the bottom of the region.
    for (const [index, cell] of cursor.cells) {
      const box = table.cells[index];
      if (box.row === r && !cell.started) {
        cursor.cells.delete(index);
        continue;
      }
      const slot = sink.reserve();
      placeStack(box.stack, cell, sink, cell.top + padY, y - padY, false, artifact);
      decorate(sink, slot, table, box, cell.top, y, false);
    }
    const { border, borderWidth } = table.style;
    if (border !== null && borderWidth > 0 && y > regionTop + EPSILON) {
      sink.border({
        x: table.x - borderWidth / 2,
        y: y - borderWidth / 2,
        width: table.width + borderWidth,
        height: borderWidth,
        fill: border,
        stroke: null,
      });
    }
    cursor.next = true;
    return { y, done: false, paused: false };
  }
  return { y, done: true, paused: false };
}

/**
 * Breaks the row of the cursor at the end of the region: each cell of the row and each row span
 * from above get the content that fits, with their background and their lines to `limit`.
 * `slots` has the places of the cells that end in the row and already have their content.
 */
function cutRow(
  table: TableBox,
  cursor: TableCursor,
  sink: PageSink,
  slots: readonly number[],
  limit: number,
  regionFresh: boolean,
  regionTop: number,
  artifact: boolean,
): TablePlacement {
  const r = cursor.row;
  const padY = table.style.paddingY;
  // The place of the background of each cell, before its content.
  const places = new Map<number, number>();
  for (let k = 0; k < slots.length; k += 1) {
    places.set(table.endCells[table.endStart[r] + k], slots[k]);
  }
  let bottom = limit;
  for (const [index, cell] of cursor.cells) {
    if (places.has(index)) {
      continue;
    }
    places.set(index, sink.reserve());
    const result = placeStack(
      table.cells[index].stack,
      cell,
      sink,
      cell.top + padY,
      limit - padY,
      regionFresh && cell.top === regionTop,
      artifact,
    );
    // A forced line that is higher than the region makes the piece higher.
    bottom = Math.max(bottom, result.bottom + padY);
  }
  for (const [index, cell] of cursor.cells) {
    decorate(sink, places.get(index)!, table, table.cells[index], cell.top, bottom, true);
  }
  cursor.next = true;
  return { y: bottom, done: false, paused: false };
}
