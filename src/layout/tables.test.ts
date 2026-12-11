/**
 * The layout of tables with the fixed measurer. Each character
 * is 5 points wide at the size 10, the body is 100 by 180 points at (10, 10), and a line of the
 * size 10 is 12 points high with its base line at 9 points. A cell has a padding of 5 points on
 * the left and the right and 3 points at the top and the bottom.
 */
import { describe, expect, it } from 'vitest';
import { BLOCK, FixedMeasurer, paragraph, treeOf } from '../../test/fixedMeasurer';
import type {
  PDFBlock,
  PDFCaption,
  PDFImageFile,
  PDFTable,
  PDFTableCell,
  PDFTableStyle,
  PDFTree,
} from '../tree/types';
import { layoutDocument, layoutSteps } from './layout';
import { MAX_COLUMNS, MIN_COLUMN_WIDTH, columnWidthsOf, gridOf } from './table';
import type { PDFLayout, PDFPlacedLine } from './types';

const STYLE: PDFTableStyle = {
  spaceBefore: 0,
  spaceAfter: 0,
  paddingX: 5,
  paddingY: 3,
  border: '#000000',
  borderWidth: 0.5,
};

function cell(content: readonly PDFBlock[] | string, values: Partial<PDFTableCell> = {}) {
  return {
    colSpan: 1,
    rowSpan: 1,
    header: false,
    background: null,
    verticalAlign: 'top',
    blocks: typeof content === 'string' ? [paragraph(content)] : content,
    ...values,
  } satisfies PDFTableCell;
}

function th(text: string, values: Partial<PDFTableCell> = {}): PDFTableCell {
  return cell(text, { header: true, ...values });
}

function table(
  rows: readonly (readonly (PDFTableCell | string)[])[],
  values: Partial<PDFTable> = {},
): PDFTable {
  return {
    kind: 'table',
    columnWidths: null,
    rows: rows.map((cells) => ({
      cells: cells.map((item) => (typeof item === 'string' ? cell(item) : item)),
    })),
    caption: null,
    style: STYLE,
    direction: 'ltr',
    layout: false,
    ...values,
  };
}

function layout(
  blocks: readonly PDFBlock[],
  page: { width?: number; height?: number } = {},
  images: readonly PDFImageFile[] = [],
  measurer = new FixedMeasurer(),
): PDFLayout {
  const tree: PDFTree = { ...treeOf(blocks, page), images };
  return layoutDocument(tree, measurer);
}

function texts(result: PDFLayout, page = 0): string[] {
  return result.pages[page].lines.map((line) => line.runs.map((item) => item.text).join(''));
}

function lineOf(result: PDFLayout, text: string, page = 0): PDFPlacedLine {
  const found = result.pages[page].lines.find(
    (line) => line.runs.map((item) => item.text).join('') === text,
  );
  if (found === undefined) {
    throw new Error(`No line "${text}" on page ${page}: ${texts(result, page).join(', ')}`);
  }
  return found;
}

/** The lines of the tables of a page as `x,y,w,h`. */
function borders(result: PDFLayout, page = 0): string[] {
  return result.pages[page].borders.map(
    (rect) => `${rect.x},${rect.y},${rect.width},${rect.height}`,
  );
}

/** A paragraph of `count` lines, one word of 10 characters on each line. */
function linesBlock(count: number, word = 'wwwwwwwwww'): PDFBlock {
  return paragraph(Array.from({ length: count }, () => word).join('\n'));
}

describe('the grid', () => {
  it('makes each span a whole number from 1 to 1,000', () => {
    const grid = gridOf(
      table([
        [
          cell('a', { colSpan: 0 }),
          cell('b', { colSpan: Number.NaN }),
          cell('c', { colSpan: -2 }),
          cell('d', { colSpan: 2.7 }),
          cell('e', { colSpan: 1e6, rowSpan: 1e6 }),
        ],
      ]),
    )!;
    expect(grid.cells.map((item) => [item.col, item.colSpan, item.rowSpan])).toEqual([
      [0, 1, 1],
      [1, 1, 1],
      [2, 1, 1],
      [3, 2, 1],
      [5, MAX_COLUMNS - 5, 1],
    ]);
    expect(grid.width).toBe(MAX_COLUMNS);
  });

  it('moves a cell after the slots of a row span, and cuts a column span at a busy slot', () => {
    const grid = gridOf(
      table([
        [cell('a', { rowSpan: 2 }), 'b', 'c'],
        ['d', cell('e', { colSpan: 5 })],
        [cell('f', { colSpan: 2 }), cell('g', { rowSpan: 9 })],
      ]),
    )!;
    expect(
      grid.cells.map((item) => [
        item.source?.blocks[0].kind === 'paragraph' ? texts1(item.source) : '-',
        item.row,
        item.col,
        item.colSpan,
        item.rowSpan,
      ]),
    ).toEqual([
      ['a', 0, 0, 1, 2],
      ['b', 0, 1, 1, 1],
      ['c', 0, 2, 1, 1],
      // The free slots after `c` in the first row: one filler cell.
      ['-', 0, 3, 4, 1],
      // `d` takes the first free slot, after the row span of `a`.
      ['d', 1, 1, 1, 1],
      ['e', 1, 2, 5, 1],
      ['f', 2, 0, 2, 1],
      // The row span of `g` stops at the last row.
      ['g', 2, 2, 1, 1],
      // The free slots of the last row: one filler cell.
      ['-', 2, 3, 4, 1],
    ]);
    expect(grid.width).toBe(7);
  });

  it('fills a short row, an empty row, and a hole below a row span with filler cells', () => {
    const grid = gridOf(table([['a', 'b', 'c'], ['d'], [], [cell('e', { rowSpan: 2 }), 'f'], []]))!;
    const fillers = grid.cells
      .filter((item) => item.source === null)
      .map((item) => [item.row, item.col, item.colSpan]);
    expect(fillers).toEqual([
      [1, 1, 2],
      [2, 0, 3],
      [3, 2, 1],
      [4, 1, 2],
    ]);
  });

  it('gives no grid for a table without a row or without a cell', () => {
    expect(gridOf(table([]))).toBe(null);
    expect(gridOf(table([[], []]))).toBe(null);
  });

  it('keeps each cell when each rule applies at once', () => {
    const source = table([
      [cell('a', { colSpan: 0, rowSpan: 50 }), cell('b', { colSpan: 3000 }), 'c'],
      [],
      ['d', cell('e', { colSpan: Number.NaN, rowSpan: -1 })],
      [cell('f', { colSpan: 2.5, rowSpan: 2.5 })],
    ]);
    const grid = gridOf(source)!;
    const kept = grid.cells.flatMap((item) =>
      item.source === null ? [] : [item.source, ...item.extra],
    );
    expect(kept).toHaveLength(6);
    // Each slot has one cell.
    const slots = new Set<string>();
    for (const item of grid.cells) {
      for (let r = item.row; r < item.row + item.rowSpan; r += 1) {
        for (let c = item.col; c < item.col + item.colSpan; c += 1) {
          expect(slots.has(`${r},${c}`)).toBe(false);
          slots.add(`${r},${c}`);
        }
      }
    }
    expect(slots.size).toBe(grid.width * grid.rows);
  });

  it('gives the cells after column 1,000 to the cell before them', () => {
    const cells = Array.from({ length: MAX_COLUMNS + 2 }, (_, index) => `c${index}`);
    const grid = gridOf(table([cells]))!;
    expect(grid.width).toBe(MAX_COLUMNS);
    expect(grid.cells).toHaveLength(MAX_COLUMNS);
    expect(grid.cells[MAX_COLUMNS - 1].extra).toHaveLength(2);
  });
});

function texts1(source: PDFTableCell): string {
  const block = source.blocks[0];
  return block.kind === 'paragraph' && block.content[0].kind === 'text'
    ? block.content[0].text
    : '';
}

describe('the column widths', () => {
  it('keeps the widths of the table that fit the room, and scales a wider table', () => {
    // A narrow table: the widths stay, with 18 points for each column at least.
    expect(columnWidthsOf([10, 30], 2, 100)).toEqual([18, 30]);
    expect(columnWidthsOf([40, 30], 2, 100)).toEqual([40, 30]);
    // A table that fits exactly.
    expect(columnWidthsOf([60, 40], 2, 100)).toEqual([60, 40]);
    // A wide table gets a smaller scale.
    expect(columnWidthsOf([400, 400], 2, 100)).toEqual([50, 50]);
    expect(columnWidthsOf([150, 50], 2, 100)).toEqual([75, 25]);
    // A layout table fills the room.
    expect(columnWidthsOf([1, 3], 2, 100, true)).toEqual([25, 75]);
  });

  it('gives the free room to the columns without a width', () => {
    expect(columnWidthsOf([null, null, 50], 3, 100)).toEqual([25, 25, 50]);
    expect(columnWidthsOf(null, 4, 100)).toEqual([25, 25, 25, 25]);
    // A list with another length than the columns is not used.
    expect(columnWidthsOf([10], 2, 100)).toEqual([50, 50]);
  });

  it('keeps the minimum width and the width of the room', () => {
    // 90 and the minimum 18 are 108: the room above the minimum goes to the wide column.
    expect(columnWidthsOf([90, null], 2, 100)).toEqual([82, MIN_COLUMN_WIDTH]);
    // A scaled width below the minimum.
    const widths = columnWidthsOf([1, 99], 2, 100);
    expect(widths[0]).toBe(MIN_COLUMN_WIDTH);
    expect(widths[0] + widths[1]).toBeCloseTo(100, 9);
  });

  it('keeps the minimum width for a narrow width beside columns without a width', () => {
    const widths = columnWidthsOf([null, 10, null, null], 4, 100);
    expect(widths[1]).toBe(MIN_COLUMN_WIDTH);
    expect(widths[0]).toBeCloseTo(18 + 28 / 3, 9);
    expect(widths.reduce((sum, value) => sum + value, 0)).toBeCloseTo(100, 9);
  });

  it('gives equal widths when the room has no place for the minimum widths', () => {
    expect(columnWidthsOf(null, 10, 100)).toEqual(new Array(10).fill(10));
    expect(columnWidthsOf([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 10, 100)).toEqual(
      new Array(10).fill(10),
    );
  });

  it('reads a width of 0 as no width, and a very large width as 100,000 points', () => {
    expect(columnWidthsOf([0, null], 2, 100)).toEqual([50, 50]);
    const widths = columnWidthsOf([1e300, Infinity, 100_000], 3, 99);
    expect(widths.map((value) => Math.round(value))).toEqual([33, 33, 33]);
  });
});

describe('a table on one page', () => {
  it('puts the text of each cell in its column with the padding', () => {
    const result = layout([table([['ab', 'cd']])]);
    const ab = lineOf(result, 'ab');
    const cd = lineOf(result, 'cd');
    expect(ab.runs[0].x).toBe(15);
    expect(ab.baseline).toBe(22);
    expect(cd.runs[0].x).toBe(65);
    expect(cd.baseline).toBe(22);
  });

  it('makes a row as high as its highest cell', () => {
    // 40 points of content width: 8 characters on a line.
    const result = layout([
      table([
        ['a', 'aaaaaaa bbbbbbb ccccccc'],
        ['b', 'c'],
      ]),
    ]);
    // The first row: 3 lines and the padding, 42 points.
    expect(lineOf(result, 'b').y).toBe(10 + 42 + 3);
  });

  it('gives a cell with a row span the height of its content, in its last row', () => {
    const result = layout([
      table([
        [cell([linesBlock(4, 'a')], { rowSpan: 2 }), 'b1', 'c1'],
        ['b2', 'c2'],
        ['x', 'y', 'z'],
      ]),
    ]);
    // Row 1 is 18 points high. The cell needs 54 points, so row 2 is 36 points high.
    expect(lineOf(result, 'b2').y).toBe(10 + 18 + 3);
    expect(lineOf(result, 'x').y).toBe(10 + 54 + 3);
  });

  it('gives a cell with a column span the width of its columns', () => {
    const result = layout([
      table(
        [
          [cell('aaaaaaaaaaaaaa', { colSpan: 2 }), 'b'],
          ['c', 'd', 'e'],
        ],
        { columnWidths: [30, 30, 40] },
      ),
    ]);
    // 60 points less the padding: 10 characters on the first line.
    expect(texts(result)[0]).toBe('aaaaaaaaaa');
    expect(lineOf(result, 'b').runs[0].x).toBe(75);
  });

  it('draws one line between two cells, and no line in a span', () => {
    const plain = layout([
      table([
        ['a', 'b'],
        ['c', 'd'],
      ]),
    ]);
    // Each cell: its top and its left edge. The right column and the last row: the outer edges.
    expect(plain.pages[0].borders).toHaveLength(4 * 2 + 2 + 2);
    const spanned = layout([table([[cell('a', { colSpan: 2 })], ['c', 'd']])]);
    expect(borders(spanned)).toEqual([
      // The span: its top, its left edge, and its right edge.
      '9.75,9.75,100.5,0.5',
      '9.75,9.75,0.5,18.5',
      '109.75,9.75,0.5,18.5',
      // `c`: top, left, and bottom. `d`: top, left, right, and bottom.
      '9.75,27.75,50.5,0.5',
      '9.75,27.75,0.5,18.5',
      '9.75,45.75,50.5,0.5',
      '59.75,27.75,50.5,0.5',
      '59.75,27.75,0.5,18.5',
      '109.75,27.75,0.5,18.5',
      '59.75,45.75,50.5,0.5',
    ]);
  });

  it('draws the background of a cell below its lines and its text', () => {
    const result = layout([table([[cell('a', { background: '#FFCC00' }), 'b']])]);
    expect(result.pages[0].frames).toEqual([
      { x: 10, y: 10, width: 50, height: 18, fill: '#FFCC00', stroke: null },
    ]);
  });

  it('puts the content of a cell at its vertical place', () => {
    const result = layout([
      table([
        [
          cell([linesBlock(3, 'a')]),
          cell('m', { verticalAlign: 'middle' }),
          cell('b', { verticalAlign: 'bottom' }),
        ],
      ]),
    ]);
    // The row is 42 points high, and a line is 12 points: 24 points of free room.
    expect(lineOf(result, 'm').y).toBe(10 + 3 + 12);
    expect(lineOf(result, 'b').y).toBe(10 + 3 + 24);
  });

  it('puts the caption above the table', () => {
    const caption: PDFCaption = {
      kind: 'caption',
      style: { ...BLOCK, spaceAfter: 4 },
      anchors: [],
      lang: null,
      content: [{ kind: 'text', text: 'Cap', style: paragraphRun() }],
    };
    const result = layout([table([['a']], { caption })]);
    expect(lineOf(result, 'Cap').y).toBe(10);
    expect(lineOf(result, 'a').y).toBe(10 + 12 + 4 + 3);
    const roles = result.elements.map((element) => element.role);
    expect(roles).toEqual(['table', 'caption', 'tableRow', 'dataCell', 'paragraph']);
    expect(result.elements[0].members).toEqual([1, 2, 3]);
  });

  it('uses the width of a list item for a table in it', () => {
    const result = layout([
      {
        kind: 'list',
        listKind: 'bullet',
        numbering: 'Disc',
        style: BLOCK,
        items: [{ kind: 'listItem', marker: { kind: 'disc' }, blocks: [table([['a', 'b']])] }],
      },
    ]);
    // The text of the item starts at 34: two columns of 38 points.
    expect(lineOf(result, 'a').runs[0].x).toBe(39);
    expect(lineOf(result, 'b').runs[0].x).toBe(77);
    // The marker goes to the first line of the table.
    expect(lineOf(result, 'a').labels).toHaveLength(1);
  });
});

function paragraphRun() {
  const block = paragraph('x');
  return block.kind === 'paragraph' && block.content[0].kind === 'text'
    ? block.content[0].style
    : (undefined as never);
}

describe('a table over pages', () => {
  it('moves a row that does not fit to the next page', () => {
    // 150 points of text: 30 points of room for a row of 2 lines (30 points).
    const result = layout([linesBlock(13), table([[cell([linesBlock(2, 'a')]), 'b']])], {
      height: 200,
    });
    // 13 lines are 156 points: 24 points stay, less than the start of the row.
    expect(texts(result, 0)).not.toContain('a');
    expect(lineOf(result, 'a', 1).y).toBe(13);
  });

  it('breaks a high row between the lines of its cells', () => {
    const result = layout([linesBlock(10), table([[cell([linesBlock(8, 'a')]), 'b']])]);
    // 120 points of text: 60 points stay, room for 4 lines with the padding.
    expect(texts(result, 0).filter((text) => text === 'a')).toHaveLength(4);
    expect(lineOf(result, 'b', 0).y).toBe(10 + 120 + 3);
    const next = result.pages[1].lines;
    expect(next.map((line) => line.runs[0].text)).toEqual(['a', 'a', 'a', 'a']);
    // The cell continues at its place on the next page.
    expect(next[0]).toMatchObject({ y: 13 });
    expect(next[0].runs[0].x).toBe(15);
    // The piece on the first page ends at the bottom of the body with a line.
    expect(borders(result, 0)).toContain('9.75,189.75,50.5,0.5');
    expect(borders(result, 1)).toContain('9.75,9.75,50.5,0.5');
  });

  it('gives a row that is higher than a page as many pages as it needs', () => {
    const result = layout([table([[cell([linesBlock(40, 'a')])]])]);
    // 14 lines fit on a page with the padding.
    expect(result.pages.map((page) => page.lines.length)).toEqual([14, 14, 12]);
  });

  it('continues the content of a row span on the next page at its rows', () => {
    const rows: (PDFTableCell | string)[][] = [];
    for (let i = 0; i < 8; i += 1) {
      rows.push([`r${i}`, `s${i}`]);
    }
    // The row span covers the rows 8 to 10. Its content needs 5 lines.
    rows.push([cell([linesBlock(5, 'span')], { rowSpan: 3 }), 's8']);
    rows.push(['s9']);
    rows.push(['s10']);
    const result = layout([table(rows)]);
    // 10 rows of 18 points fit on a page: the span starts at 154 with 2 rows on page 1.
    expect(lineOf(result, 's8').y).toBe(10 + 144 + 3);
    expect(lineOf(result, 's9').y).toBe(10 + 162 + 3);
    const first = result.pages[0].lines.filter((line) => line.runs[0]?.text === 'span');
    expect(first.map((line) => line.y)).toEqual([157, 169]);
    // On page 2, the rest starts at the top of its region, in the row of `s10`.
    const second = result.pages[1].lines.filter((line) => line.runs[0]?.text === 'span');
    expect(second.map((line) => line.y)).toEqual([13, 25, 37]);
    expect(lineOf(result, 's10', 1).y).toBe(13);
    // The span has its lines on both pages: one line closes page 1, and the top is on page 2.
    expect(borders(result, 0)).toContain('9.75,189.75,100.5,0.5');
    expect(borders(result, 0)).not.toContain('9.75,189.75,50.5,0.5');
    expect(borders(result, 1)).toContain('9.75,9.75,50.5,0.5');
    // The last row is as high as the rest of the span: 3 lines.
    expect(borders(result, 1)).toContain('9.75,51.75,50.5,0.5');
  });

  it('repeats the header rows on each next page as artifacts', () => {
    const rows: (PDFTableCell | string)[][] = [[th('H1'), th('H2')]];
    for (let i = 0; i < 15; i += 1) {
      rows.push([`a${i}`, `b${i}`]);
    }
    const result = layout([table(rows)]);
    expect(lineOf(result, 'H1', 0).artifact).toBe(false);
    const repeated = lineOf(result, 'H1', 1);
    expect(repeated).toMatchObject({ y: 13, artifact: true });
    expect(lineOf(result, 'a9', 1).y).toBe(10 + 18 + 3);
    // The header has one element: the repeated row has the same runs.
    const headers = result.elements.filter((element) => element.role === 'headerCell');
    expect(headers).toHaveLength(2);
    expect(headers[0].cell).toEqual({ rowSpan: 1, colSpan: 1, scope: 'Column', headers: null });
  });

  it('repeats no header rows that are higher than half a page', () => {
    const rows: (PDFTableCell | string)[][] = [[th('H\nH\nH\nH\nH\nH\nH\nH')]];
    for (let i = 0; i < 10; i += 1) {
      rows.push([`a${i}`]);
    }
    const result = layout([table(rows)]);
    // 8 lines and the padding: 102 points, more than half of 180.
    expect(result.pages).toHaveLength(2);
    expect(result.pages[1].lines.some((line) => line.artifact)).toBe(false);
  });

  it('ends the repeated rows before a header cell that spans into the body', () => {
    const rows: (PDFTableCell | string)[][] = [[th('H', { rowSpan: 2 }), th('G')], ['b']];
    for (let i = 0; i < 12; i += 1) {
      rows.push([`a${i}`, `c${i}`]);
    }
    const result = layout([table(rows)]);
    expect(result.pages[1].lines.some((line) => line.artifact)).toBe(false);
    const cells = result.elements.filter((element) => element.cell !== null);
    // Row 0 is a header row: its cells have the scope `Column`, and `b` names both.
    expect(cells.slice(0, 3).map((element) => element.cell)).toEqual([
      { rowSpan: 2, colSpan: 1, scope: 'Column', headers: null },
      { rowSpan: 1, colSpan: 1, scope: 'Column', headers: null },
      { rowSpan: 1, colSpan: 1, scope: null, headers: [cells[1].id] },
    ]);
  });

  it('ends the header rows at a row that only the row spans from above cover', () => {
    // Row 1 has no cell of its own, so it is not a header row, and neither is row 2.
    const rows: (PDFTableCell | string)[][] = [
      [th('H', { rowSpan: 2 }), th('G', { rowSpan: 2 })],
      [],
      [th('X'), th('Y')],
    ];
    for (let i = 0; i < 15; i += 1) {
      rows.push([`a${i}`, `c${i}`]);
    }
    const result = layout([table(rows)]);
    expect(result.pages[1].lines.some((line) => line.artifact)).toBe(false);
    const headers = result.elements.filter((element) => element.role === 'headerCell');
    expect(headers.map((element) => element.cell!.scope)).toEqual([
      'Column',
      'Column',
      'Row',
      'Row',
    ]);
  });

  it('keeps the caption and the header rows with the first row', () => {
    const caption: PDFCaption = {
      kind: 'caption',
      style: { ...BLOCK, spaceAfter: 0 },
      anchors: [],
      lang: null,
      content: [{ kind: 'text', text: 'Cap', style: paragraphRun() }],
    };
    // 13 lines: 24 points stay, room for the caption and the header row, not the first row.
    const result = layout([linesBlock(13), table([[th('H')], ['a']], { caption })]);
    expect(texts(result, 0)).toHaveLength(13);
    expect(texts(result, 1)).toEqual(['Cap', 'H', 'a']);
  });

  it('names the row headers and the column headers of a data cell', () => {
    const result = layout([
      table([
        [th(''), th('Q1'), th('Q2')],
        [th('East'), 'a', 'b'],
        [th('West'), 'c', 'd'],
      ]),
    ]);
    const cells = result.elements.filter((element) => element.cell !== null);
    const id = (index: number) => cells[index].id;
    expect(cells[3].cell!.scope).toBe('Row');
    expect(cells[4].cell!.headers).toEqual([id(1), id(3)]);
    expect(cells[8].cell!.headers).toEqual([id(2), id(6)]);
  });
});

describe('header rows in a table in a table', () => {
  /** A table with a header cell of `lines` lines, the blocks of `inner` in a row, and `rows` rows. */
  function nested(lines: number, inner: PDFBlock | null, rows: number, name: string): PDFTable {
    const header = th(Array.from({ length: lines }, () => 'H').join('\n'));
    const body: (PDFTableCell | string)[][] = [[header]];
    if (inner !== null) {
      body.push([cell([inner])]);
    }
    for (let i = 0; i < rows; i += 1) {
      body.push([`${name}${i}`]);
    }
    return table(body);
  }

  it('repeats the header rows of an inner table only when they fit in half the room of its cell', () => {
    // Each header is 90 points high: half the body. The inner one has 84 points of room.
    const result = layout([nested(7, nested(7, null, 40, 'i'), 0, 'o')]);
    const seen = new Map<string, number>();
    for (const page of result.pages) {
      for (const line of page.lines) {
        expect(line.y + line.height).toBeLessThanOrEqual(page.body.y + page.body.height);
        const text = line.runs.map((item) => item.text).join('');
        if (!line.artifact) {
          seen.set(text, (seen.get(text) ?? 0) + 1);
        }
      }
      // A page never has only the repeated rows.
      expect(page.lines.some((line) => !line.artifact)).toBe(true);
    }
    for (let i = 0; i < 40; i += 1) {
      expect(seen.get(`i${i}`)).toBe(1);
    }
  });

  it('ends for repeated header rows ten levels deep', () => {
    let inner: PDFTable | null = null;
    for (let depth = 9; depth >= 0; depth -= 1) {
      inner = nested(1, inner, 3, `d${depth}r`);
    }
    const result = layout([inner!], { width: 300 });
    const texts = result.pages.flatMap((page) =>
      page.lines.filter((line) => !line.artifact).map((line) => line.runs[0]?.text),
    );
    for (let depth = 0; depth < 10; depth += 1) {
      expect(texts.filter((text) => text?.startsWith(`d${depth}r`))).toHaveLength(3);
    }
  });
});

describe('the blocks in a cell', () => {
  it('fits an image to the width of its cell', () => {
    const image: PDFBlock = {
      kind: 'image',
      image: 0,
      width: null,
      height: null,
      align: 'left',
      alt: 'A',
      style: BLOCK,
    };
    const result = layout([table([[cell([image]), 'b']])], {}, [
      { src: 'a.png', data: new Uint8Array(1), width: 400, height: 200 },
    ]);
    const placed = result.pages[0].lines.find((line) => line.image !== null)!.image!;
    expect(placed).toMatchObject({ x: 15, y: 13, width: 40, height: 20 });
  });

  it('keeps the padding of a box that continues on the next page', () => {
    const box: PDFBlock = {
      kind: 'box',
      name: null,
      direction: 'ltr',
      style: {
        spaceBefore: 0,
        spaceAfter: 0,
        indent: 0,
        padding: 4,
        inset: 0,
        bar: null,
        barWidth: 0,
        fill: '#EEEEEE',
        border: null,
      },
      blocks: [linesBlock(20, 'a')],
    };
    const result = layout([table([[cell([box])]])]);
    const next = result.pages[1];
    // The region starts at 13: the first line is below the padding of the box.
    expect(next.lines[0].y).toBe(17);
    expect(next.frames[0]).toMatchObject({ y: 13, fill: '#EEEEEE' });
  });

  it('does nothing for a page break in a cell', () => {
    const result = layout([
      table([[cell([paragraph('a'), { kind: 'pageBreak' }, paragraph('b')])]]),
    ]);
    expect(result.pages).toHaveLength(1);
    expect(lineOf(result, 'b').y).toBe(25);
  });

  it('lays out a table in a cell in the width of the cell', () => {
    const inner = table([['x', 'y']]);
    const result = layout([table([[cell([inner]), 'b']])]);
    // The outer cell has 40 points of content at 15: two columns of 20 points.
    expect(lineOf(result, 'x').runs[0].x).toBe(20);
    expect(lineOf(result, 'y').runs[0].x).toBe(40);
    expect(lineOf(result, 'x').y).toBe(16);
    const roles = result.elements.map((element) => element.role);
    expect(roles).toEqual([
      'table',
      'tableRow',
      'dataCell',
      'table',
      'tableRow',
      'dataCell',
      'paragraph',
      'dataCell',
      'paragraph',
      'dataCell',
      'paragraph',
    ]);
  });

  it('breaks a table in a cell over pages', () => {
    const rows = Array.from({ length: 20 }, (_, index) => [`i${index}`]);
    const result = layout([table([[cell([table(rows)]), 'b']])]);
    expect(result.pages).toHaveLength(3);
    // On page 2, the inner rows continue at the top of the region of the outer cell.
    expect(lineOf(result, 'i9', 1).y).toBe(10 + 3 + 3);
  });
});

describe('a hostile table', () => {
  it('keeps each cell with spans and widths that no usual input has', () => {
    const source = table(
      [
        [cell('a', { colSpan: 1e6, rowSpan: 1e6 }), cell('b', { colSpan: Number.NaN })],
        [],
        [cell('c', { rowSpan: 0 }), cell('d', { colSpan: -3 }), 'e', 'f'],
        [cell('g', { rowSpan: Infinity, colSpan: 2.9 })],
      ],
      { columnWidths: [0, 1e300, -5, Number.NaN] },
    );
    const result = layout([source], { width: 400, height: 400 });
    const all = result.pages.flatMap((page) =>
      page.lines.map((line) => line.runs.map((item) => item.text).join('')),
    );
    expect(all.filter((text) => text !== '').sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    // Each line of the table is inside the body.
    for (const page of result.pages) {
      for (const rect of page.borders) {
        expect(rect.x).toBeGreaterThanOrEqual(9);
        expect(rect.x + rect.width).toBeLessThanOrEqual(391);
      }
    }
  });
});

describe('the work of a table', () => {
  function work(rows: number): { chars: number; calls: number; elements: number } {
    const measurer = new FixedMeasurer();
    const data = Array.from({ length: rows }, (_, index) => [
      `a${String(index).padStart(3, '0')}`,
      'b c d',
      cell('e'),
    ]);
    const result = layout([table([[th('A'), th('B'), th('C')], ...data])], {}, [], measurer);
    return {
      chars: measurer.measuredChars,
      calls: measurer.widthCalls,
      elements: result.elements.length,
    };
  }

  it('is linear in the number of rows and cells', () => {
    const small = work(100);
    const large = work(800);
    expect(large.chars / small.chars).toBeLessThan(8.1);
    expect(large.calls / small.calls).toBeLessThan(8.1);
    expect(large.elements / small.elements).toBeLessThan(8.1);
  });

  it('stops between two rows for a pause', () => {
    const rows = Array.from({ length: 30 }, (_, index) => [`a${index}`]);
    const steps = layoutSteps(treeOf([table(rows)]), new FixedMeasurer(), undefined, () => true);
    let pauses = 0;
    let step = steps.next();
    while (!step.done) {
      pauses += 1;
      step = steps.next();
    }
    expect(pauses).toBeGreaterThan(30);
    expect(step.value.pages).toHaveLength(3);
  });
});
