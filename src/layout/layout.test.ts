/**
 * The block flow and the pages with the fixed measurer. The
 * page is 120 by 200 points with margins of 10 points, so the body has room for 15 lines of 12
 * points.
 */
import { describe, expect, it } from 'vitest';
import { FixedMeasurer, heading, paragraph, run, treeOf } from '../../test/fixedMeasurer';
import type { PDFBlock } from '../tree/types';
import {
  bodyOf,
  footerOf,
  headerOf,
  headingsOfPages,
  layoutDocument,
  layoutMargins,
} from './layout';
import type { PDFLayout } from './types';

/** A paragraph of `count` lines, one word of 10 characters on each line. */
function linesBlock(count: number, style: Parameters<typeof paragraph>[1] = {}): PDFBlock {
  return paragraph(Array.from({ length: count }, () => 'wwwwwwwwww').join('\n'), style);
}

function pageLines(result: PDFLayout): number[] {
  return result.pages.map((page) => page.lines.length);
}

describe('the regions of a page', () => {
  it('gives the body the page less the margins, and the footer the bottom margin', () => {
    const tree = treeOf([]);
    expect(bodyOf(tree.page)).toEqual({ x: 10, y: 10, width: 100, height: 180 });
    expect(footerOf(tree.page)).toEqual({ x: 10, y: 190, width: 100, height: 10 });
    expect(headerOf(tree.page)).toEqual({ x: 10, y: 0, width: 100, height: 10 });
  });

  it('gives a document without a block one empty page', () => {
    const result = layoutDocument(treeOf([]), new FixedMeasurer());
    expect(pageLines(result)).toEqual([0]);
  });
});

describe('the space between blocks', () => {
  it('takes the larger of the space after and the space before', () => {
    const result = layoutDocument(
      treeOf([
        paragraph('one', { spaceBefore: 20, spaceAfter: 6 }),
        paragraph('two', { spaceBefore: 4 }),
        paragraph('three', { spaceBefore: 9 }),
      ]),
      new FixedMeasurer(),
    );
    // No space before the first block at the top of the page.
    expect(result.pages[0].lines.map((line) => line.y)).toEqual([10, 28, 49]);
  });
});

describe('the page breaks', () => {
  it('starts a new page when a line does not fit, and keeps two lines at the top of the next page', () => {
    expect(pageLines(layoutDocument(treeOf([linesBlock(15)]), new FixedMeasurer()))).toEqual([15]);
    // 16 lines: 15 fit, but the last line would be alone on the next page.
    expect(pageLines(layoutDocument(treeOf([linesBlock(16)]), new FixedMeasurer()))).toEqual([
      14, 2,
    ]);
  });

  it('moves a paragraph that would leave one line at the bottom of a page', () => {
    const result = layoutDocument(treeOf([linesBlock(14), linesBlock(3)]), new FixedMeasurer());
    expect(pageLines(result)).toEqual([14, 3]);
    expect(result.pages[1].lines[0].y).toBe(10);
  });

  it('moves a paragraph of two lines as a whole', () => {
    const result = layoutDocument(treeOf([linesBlock(14), linesBlock(2)]), new FixedMeasurer());
    expect(pageLines(result)).toEqual([14, 2]);
  });

  it('splits a paragraph with two lines at the bottom when four lines do not fit', () => {
    const result = layoutDocument(treeOf([linesBlock(13), linesBlock(4)]), new FixedMeasurer());
    expect(pageLines(result)).toEqual([15, 2]);
  });

  it('gives way to the rules at the top of a page', () => {
    const result = layoutDocument(treeOf([linesBlock(40)]), new FixedMeasurer());
    expect(pageLines(result)).toEqual([15, 15, 10]);
  });

  it('places a line that is higher than the page alone on its page', () => {
    const result = layoutDocument(
      treeOf([paragraph('a'), paragraph([run('B', { size: 200 })]), paragraph('c')]),
      new FixedMeasurer(),
    );
    expect(pageLines(result)).toEqual([1, 1, 1]);
  });
});

describe('a heading', () => {
  it('goes to the next page when the first two lines of the next block do not fit after it', () => {
    const result = layoutDocument(
      treeOf([linesBlock(12), heading(2, 'Title'), linesBlock(5)]),
      new FixedMeasurer(),
    );
    // After 12 lines, the heading and two lines need 36 points, and 36 points are left.
    expect(pageLines(result)).toEqual([15, 3]);
    const moved = layoutDocument(
      treeOf([linesBlock(13), heading(2, 'Title'), linesBlock(5)]),
      new FixedMeasurer(),
    );
    expect(pageLines(moved)).toEqual([13, 6]);
    expect(moved.pages[1].outline).toEqual([{ level: 2, title: 'Title', x: 10, y: 10 }]);
  });

  it('keeps a chain of headings with the next block', () => {
    const result = layoutDocument(
      treeOf([linesBlock(12), heading(1, 'One'), heading(2, 'Two'), linesBlock(3)]),
      new FixedMeasurer(),
    );
    expect(pageLines(result)).toEqual([12, 5]);
    expect(result.pages[1].outline.map((item) => [item.title, item.y])).toEqual([
      ['One', 10],
      ['Two', 22],
    ]);
  });

  it('keeps no rule for a chain that is higher than the page', () => {
    const blocks = Array.from({ length: 16 }, (_, index) => heading(3, `H${index}`));
    const result = layoutDocument(treeOf([paragraph('a'), ...blocks]), new FixedMeasurer());
    // The chain from H0 needs 192 points and stays. The chain from H1 needs 180 points and moves.
    expect(pageLines(result)).toEqual([2, 15]);
    expect(result.pages[0].outline.map((item) => item.title)).toEqual(['H0']);
  });
});

describe('the destinations', () => {
  it('places the anchors of a block and of a text at their line', () => {
    const result = layoutDocument(
      treeOf([
        paragraph('first', {}, ['top']),
        paragraph([run('ab '), { kind: 'anchor', name: 'mid' }, run('cd')]),
        paragraph([run('x'), { kind: 'anchor', name: 'top' }]),
      ]),
      new FixedMeasurer(),
    );
    expect(result.pages[0].destinations).toEqual([
      { name: 'd0', x: 10, y: 10 },
      { name: 'd1', x: 25, y: 22 },
    ]);
  });
});

describe('the layout as a function', () => {
  it('gives the same pages for the same input', () => {
    const tree = treeOf([
      heading(1, 'A title'),
      paragraph('Some text that wraps over more than one line of the page.'),
      linesBlock(30),
    ]);
    const first = layoutDocument(tree, new FixedMeasurer());
    const second = layoutDocument(tree, new FixedMeasurer());
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  it('measures each piece one time: the work is linear in the number of characters', () => {
    const count = (words: number) => {
      const measurer = new FixedMeasurer();
      layoutDocument(treeOf([paragraph('abcd '.repeat(words))]), measurer);
      return measurer;
    };
    const small = count(1000);
    const large = count(8000);
    // One call for each word and one for each space after it.
    expect(small.widthCalls).toBe(2000);
    expect(large.widthCalls).toBe(16000);
    expect(small.measuredChars).toBe(5000);
    expect(large.measuredChars).toBe(40000);
    expect(small.charChecks).toBe(4000);
    expect(large.charChecks).toBe(32000);
  });

  it('measures each character of a word longer than the line one more time, and no more', () => {
    const count = (length: number) => {
      const measurer = new FixedMeasurer();
      layoutDocument(treeOf([paragraph('x'.repeat(length))]), measurer);
      return measurer;
    };
    const small = count(1000);
    const large = count(8000);
    expect(small.widthCalls).toBe(1 + 1000);
    expect(large.widthCalls).toBe(1 + 8000);
    expect(large.measuredChars).toBe(2 * 8000);
  });

  it('throws the reason of the signal between two blocks', () => {
    const reason = new Error('stop');
    expect(() =>
      layoutDocument(treeOf([paragraph('a')]), new FixedMeasurer(), {
        signal: { aborted: true, reason },
      }),
    ).toThrow(reason);
  });
});

describe('the footer', () => {
  it('lays out one line in the middle of the bottom margin, and nothing for null', () => {
    const tree = treeOf([]);
    const { lines } = layoutMargins(tree, new FixedMeasurer(), [
      { header: null, footer: { center: '1 / 2' } },
      { header: null, footer: null },
      { header: null, footer: { center: ' \n ' } },
    ]);
    const [line] = lines[0].footer;
    // 5 characters of 4.5 points at the size 9: 22.5 points in the middle of 100 points.
    expect(line.runs[0]).toMatchObject({ text: '1 / 2', x: 48.75, size: 9, color: '#555555' });
    // The line is 10.8 points high, so it starts at the top of the margin of 10 points.
    expect(line.y).toBe(190);
    expect(lines[0].header).toEqual([]);
    expect(lines[1]).toEqual({ header: [], footer: [] });
    expect(lines[2]).toEqual({ header: [], footer: [] });
  });

  it('puts the three parts at the start edge, in the middle, and at the end edge', () => {
    const places = (direction: 'ltr' | 'rtl') => {
      const { lines } = layoutMargins({ ...treeOf([]), direction }, new FixedMeasurer(), [
        { header: { start: 'ab', center: 'cd', end: 'ef' }, footer: { end: 'gh' } },
      ]);
      return [...lines[0].header, ...lines[0].footer].map((item) => [
        item.runs[0].text,
        item.runs[0].x,
        item.y,
      ]);
    };
    // A part is 9 points wide. The body starts at 10 points and is 100 points wide.
    expect(places('ltr')).toEqual([
      ['ab', 10, 0],
      ['cd', 55.5, 0],
      ['ef', 101, 0],
      ['gh', 101, 190],
    ]);
    expect(places('rtl')).toEqual([
      ['ab', 101, 0],
      ['cd', 55.5, 0],
      ['ef', 10, 0],
      ['gh', 10, 190],
    ]);
  });
});

describe('the headings of each page', () => {
  it('gives the headings of the section at the top of each page', () => {
    const result = layoutDocument(
      treeOf([
        heading(1, 'One'),
        linesBlock(3),
        heading(2, 'Sub'),
        linesBlock(14),
        heading(1, 'Two'),
        linesBlock(2),
        { kind: 'pageBreak' },
        heading(3, 'Deep'),
        linesBlock(1),
      ]),
      new FixedMeasurer(),
    );
    expect(result.pages.length).toBe(3);
    expect(headingsOfPages(result.pages)).toEqual([
      // The heading at the top of the page counts. The heading lower on the page does not.
      ['One'],
      ['One', 'Sub'],
      // A heading of level 1 closed the heading of level 2. No heading of level 2 is open.
      ['Two', 'Deep'],
    ]);
  });

  it('gives an empty list for pages before the first heading', () => {
    const result = layoutDocument(
      treeOf([linesBlock(20), heading(1, 'Late')]),
      new FixedMeasurer(),
    );
    expect(headingsOfPages(result.pages)).toEqual([[], []]);
  });

  it('calls `onPage` at the end of each page, and stops when it throws', () => {
    const counts: number[] = [];
    layoutDocument(treeOf([linesBlock(40)]), new FixedMeasurer(), {
      onPage: (count) => counts.push(count),
    });
    expect(counts).toEqual([1, 2, 3]);
    expect(() =>
      layoutDocument(treeOf([linesBlock(40)]), new FixedMeasurer(), {
        onPage: (count) => {
          if (count > 1) {
            throw new Error('Too long');
          }
        },
      }),
    ).toThrow('Too long');
  });
});
