/**
 * The layout of text from right to left with the fixed
 * measurer: the levels, the runs, the break of a line, the visual order, the mirror characters,
 * and the blocks from right to left. Each character is 5 points wide at the size 10, and the body
 * is 100 by 180 points at (10, 10). The letters are Hebrew: `A` is U+05D0, `B` U+05D1, and so on.
 */
import bidiFactory from 'bidi-js';
import { describe, expect, it } from 'vitest';
import { BLOCK, FixedMeasurer, paragraph, run, treeOf } from '../../test/fixedMeasurer';
import type { PDFBlock, PDFBlockStyle, PDFTable, PDFTableCell } from '../tree/types';
import { QUOTE_BOX, TABLE_STYLE } from '../../test/styles';
import { bidiLevels, mirrorText, resolveIsolates, visualOrder, visualText } from './bidi';
import { LIST_INDENT, MARKER_GAP, layoutDocument } from './layout';
import type { PDFGlyphRun, PDFLayout, PDFPlacedLine } from './types';

const A = '\u05D0';
const B = '\u05D1';
const C = '\u05D2';
const D = '\u05D3';

const RTL: Partial<PDFBlockStyle> = { direction: 'rtl', align: 'right' };

/** A measurer that has each character, so a Hebrew letter is one piece of the text font. */
function measurer(): FixedMeasurer {
  return new FixedMeasurer({ covers: () => true });
}

function layout(blocks: readonly PDFBlock[], fixed = measurer()): PDFLayout {
  return layoutDocument(treeOf(blocks), fixed);
}

function lines(result: PDFLayout, page = 0): readonly PDFPlacedLine[] {
  return result.pages[page].lines;
}

function runsOf(result: PDFLayout, line = 0): readonly PDFGlyphRun[] {
  return lines(result)[line].runs;
}

/** The runs of a line from left to right, as `text@x`. */
function visual(result: PDFLayout, line = 0): string[] {
  return [...runsOf(result, line)]
    .sort((a, b) => a.x - b.x)
    .map((item) => `${item.actualText ?? item.text}@${item.x}`);
}

describe('the levels of a text', () => {
  it('gives a text from right to left the odd levels, and a number and a Latin word level 2', () => {
    const levels = Array.from(bidiLevels(`${A}${B} 12 ab ${C}`, true));
    expect(levels).toEqual([1, 1, 1, 2, 2, 1, 2, 2, 1, 1]);
  });

  it('keeps the base level for each line of a block with line feeds', () => {
    expect(Array.from(bidiLevels(`ab\n${A}`, false))).toEqual([0, 0, 0, 1]);
    expect(Array.from(bidiLevels(`ab\n${A}`, true))).toEqual([2, 2, 1, 1]);
  });

  it('resolves a first-strong isolate by the first strong character after it', () => {
    expect(resolveIsolates(`\u2068${A}\u2069`)).toBe(`\u2067${A}\u2069`);
    expect(resolveIsolates(`\u2068a${A}\u2069`)).toBe(`\u2066a${A}\u2069`);
    // A nested isolate does not count: the first strong character is after it.
    expect(resolveIsolates(`\u2068\u2066a\u2069${A}\u2069`)).toBe(`\u2067\u2066a\u2069${A}\u2069`);
    expect(resolveIsolates(`\u2068 1`)).toBe(`\u2066 1`);
  });

  it('gives a long text the levels of the whole text, when it cuts it in pieces', () => {
    const words = [`${A}${B}${C}`, 'abc', '123', `(${D})`, 'x.y', `${B}${A}`];
    const text = Array.from({ length: 3000 }, (_, index) => words[index % 6]).join(' ');
    const levels = bidiLevels(text, true);
    // The levels of the six words repeat each 23 characters, also after each cut.
    const period = words.join(' ').length + 1;
    const first = Array.from(levels.subarray(period, 2 * period)).join();
    for (let offset = period * 10; offset + period < text.length; offset += period * 50) {
      expect(Array.from(levels.subarray(offset, offset + period)).join()).toBe(first);
    }
  });

  it('skips an isolate without its end when it resolves a first-strong isolate', () => {
    // The inner isolate runs to the end of the line, so the outer one has no strong character.
    expect(resolveIsolates(`\u2068\u2068${A}`)).toBe(`\u2066\u2067${A}`);
    expect(resolveIsolates(`\u2068\u2066${A}`)).toBe(`\u2066\u2066${A}`);
    expect(Array.from(bidiLevels(`\u2068\u2066${A}`, false))).toEqual([0, 2, 5]);
  });

  it('keeps a bracket pair and an isolate in one piece when it cuts a long text', () => {
    const filler = Array.from({ length: 126 }, () => `${A}${B}${C} `).join('');
    const engine = bidiFactory();
    for (const [text, rtl] of [
      [`${filler}ab (cdefgh) ${C}${D}`, true],
      [`${filler}${A} \u2066${'abc '.repeat(150)}\u2069 ${B}`, false],
    ] as const) {
      const expected = engine.getEmbeddingLevels(text, rtl ? 'rtl' : 'ltr').levels;
      expect(Array.from(bidiLevels(text, rtl))).toEqual(Array.from(expected));
    }
  });

  it('gives the visual order of rule L2', () => {
    expect(visualOrder([0, 0, 0])).toEqual([0, 1, 2]);
    expect(visualOrder([1, 1, 1])).toEqual([2, 1, 0]);
    expect(visualOrder([1, 2, 2, 1])).toEqual([3, 1, 2, 0]);
    expect(visualOrder([0, 1, 1, 0, 2])).toEqual([0, 2, 1, 3, 4]);
  });

  it('mirrors the brackets of a run from right to left', () => {
    expect(mirrorText(`(${A}) [<]`)).toBe(`)${A}( ]>[`);
    expect(mirrorText('abc')).toBe('abc');
    expect(visualText('1.', true)).toBe('.1');
    expect(visualText('1.', false)).toBe('1.');
  });
});

describe('a line with text of both directions', () => {
  it('starts a block from right to left at the right edge, with its text as one run', () => {
    const fixed = measurer();
    const result = layout([paragraph(`${A}${B} ${C}${D}`, RTL)], fixed);
    const [only] = runsOf(result);
    // 5 characters of 5 points end at the right edge of the body: 10 + 100.
    expect(only).toMatchObject({ x: 85, width: 25, rtl: true, text: `${A}${B} ${C}${D}` });
    expect(only.actualText).toBe(`${A}${B} ${C}${D}`);
    // The measurer gets each run with its direction.
    expect(fixed.rtlTexts).toEqual([`${A}${B}`, ' ', `${C}${D}`]);
  });

  it('keeps the order of a number and of a Latin word in a line from right to left', () => {
    const result = layout([paragraph(`${A}${B} 123 abc ${C}`, RTL)]);
    // The line is 60 points wide: it starts at 110 - 60. Visual order: C, abc, 123, AB.
    expect(visual(result)).toEqual([` ${C}@50`, 'abc@60', ' @75', '123@80', `${A}${B} @95`]);
  });

  it('puts a Hebrew word of a line from left to right at its place in the logical order', () => {
    const result = layout([paragraph(`ab ${A}${B}${C} cd`)]);
    expect(visual(result)).toEqual(['ab @10', `${A}${B}${C}@25`, ' cd@40']);
    expect(runsOf(result).map((item) => item.rtl)).toEqual([false, true, false]);
  });

  it('gives a run from right to left the mirror form of each bracket, and keeps the text', () => {
    const [only] = runsOf(layout([paragraph(`(${A})`, RTL)]));
    expect(only.text).toBe(`)${A}(`);
    expect(only.actualText).toBe(`(${A})`);
  });

  it('breaks the lines in the logical order, and puts each line at the right edge', () => {
    // Four words of 5 characters: three words of 25 points and two spaces fit on one line.
    const words = [A, B, C, D].map((letter) => letter.repeat(5)).join(' ');
    const result = layout([paragraph(words, RTL)]);
    expect(lines(result).length).toBe(2);
    const first = runsOf(result, 0).map((item) => item.actualText);
    expect(first.join('')).toBe(`${A.repeat(5)} ${B.repeat(5)} ${C.repeat(5)} `);
    // The content of the line ends at the right edge. The space at the end hangs on the left.
    const ink = runsOf(result, 0)[0];
    expect(ink.x + ink.width).toBe(110);
  });

  it('justifies a line from right to left over its spaces', () => {
    const words = [A, B, C].map((letter) => letter.repeat(6)).join(' ');
    const result = layout([paragraph(words, { direction: 'rtl', align: 'justify' })]);
    const first = runsOf(result, 0)[0];
    // The first line is full: from the left edge to the right edge.
    expect(first.x).toBeCloseTo(10, 6);
    expect(first.x + first.width).toBeCloseTo(110, 6);
  });

  it('counts the indent from the right edge of a block from right to left', () => {
    const [only] = runsOf(layout([paragraph(`${A}${B}`, { ...RTL, indent: 20 })]));
    expect(only.x + only.width).toBe(90);
  });

  it('gives an override and an embedding of 60 levels their levels, and ends', () => {
    const nested = `${'\u202B\u202A'.repeat(30)}a${A}${'\u202C'.repeat(60)}`;
    const levels = bidiLevels(nested, false);
    expect(levels[60]).toBe(60);
    expect(levels[61]).toBe(61);
    const result = layout([paragraph(nested)]);
    expect(visual(result)).toEqual(['a@10', `${A}@15`]);
  });
});

describe('the blocks from right to left', () => {
  const rtlStyle: PDFBlockStyle = { ...BLOCK, direction: 'rtl', align: 'right' };

  it('puts the marker of a list item on the right, in its visual order', () => {
    const result = layout([
      {
        kind: 'list',
        listKind: 'ordered',
        numbering: 'Decimal',
        style: rtlStyle,
        items: [
          { kind: 'listItem', marker: { kind: 'text', text: '1.' }, blocks: [paragraph(A, RTL)] },
        ],
      },
    ]);
    const [line] = lines(result);
    // The text ends at the right edge less the indent of the list.
    expect(line.runs[0].x + line.runs[0].width).toBe(110 - LIST_INDENT);
    const label = line.labels[0];
    expect(label.x).toBe(110 - LIST_INDENT + MARKER_GAP);
    expect(label.runs[0]).toMatchObject({ text: '.1', actualText: '1.' });
  });

  it('puts the bar of a quote from right to left on the right', () => {
    const result = layout([
      {
        kind: 'quote',
        name: null,
        direction: 'rtl',
        style: { ...QUOTE_BOX, spaceBefore: 0, spaceAfter: 0 },
        blocks: [paragraph(A, RTL)],
      },
    ]);
    const bar = result.pages[0].frames[0];
    expect(bar.x + bar.width).toBe(110);
    const [only] = runsOf(result);
    expect(only.x + only.width).toBe(110 - QUOTE_BOX.inset);
  });

  it('puts the first column of a table from right to left on the right', () => {
    const cell = (text: string): PDFTableCell => ({
      colSpan: 1,
      rowSpan: 1,
      header: false,
      background: null,
      verticalAlign: 'top',
      blocks: [paragraph(text)],
    });
    const table: PDFTable = {
      kind: 'table',
      columnWidths: [20, 20],
      rows: [{ cells: [cell('a'), cell('b')] }],
      caption: null,
      style: { ...TABLE_STYLE, spaceBefore: 0, spaceAfter: 0 },
      direction: 'rtl',
      layout: false,
    };
    const result = layout([table]);
    const [a, b] = lines(result).map((line) => line.runs[0]);
    // The narrow table keeps its widths and sits at the right edge: `a` is in the right column.
    expect(a.x).toBe(110 - 20 + TABLE_STYLE.paddingX);
    expect(b.x).toBe(110 - 40 + TABLE_STYLE.paddingX);
    // The table has its outer line on the right too.
    const right = result.pages[0].borders.filter((rect) => rect.height > 1);
    expect(right.some((rect) => Math.abs(rect.x + rect.width / 2 - 110) < 1e-6)).toBe(true);
  });

  it('keeps one run for the text of a block from left to right without a letter from right to left', () => {
    const fixed = measurer();
    layout([paragraph([run('abc '), run('(def)')])], fixed);
    expect(fixed.rtlTexts).toEqual([]);
  });
});
