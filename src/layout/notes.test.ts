/**
 * The layout of footnotes with the fixed measurer. Each
 * character is 5 points wide at the size 10, the body is 100 by 180 points at (10, 10), and a line
 * is 12 points high. The notes of a page are at the foot of the body: a short line in 10 points,
 * then each part of a note and 2 points after it.
 */
import { describe, expect, it } from 'vitest';
import { BLOCK, FixedMeasurer, PLAIN, paragraph, run, treeOf } from '../../test/fixedMeasurer';
import type { PDFBlock, PDFInline, PDFNote, PDFTable } from '../tree/types';
import { TABLE_STYLE } from '../../test/styles';
import { NOTE_GAP, NOTE_SEPARATOR } from './flow';
import { NOTE_INDENT, layoutDocument } from './layout';
import type { PDFLayout, PDFPlacedLine } from './types';

const BOTTOM = 190;

function noteRef(note: number, label = String(note + 1)): PDFInline {
  return {
    kind: 'noteRef',
    note,
    label,
    title: `Footnote ${note + 1}`,
    style: { ...PLAIN, verticalAlign: 'superscript' },
  };
}

/** A note of `count` lines of one word each. */
function note(index: number, count = 1): PDFNote {
  const text = Array.from({ length: count }, (_, line) => `n${index}l${line}`).join('\n');
  return { label: String(index + 1), size: 10, blocks: [paragraph(text)] };
}

function layout(
  blocks: readonly PDFBlock[],
  notes: readonly PDFNote[],
  fixed = new FixedMeasurer(),
) {
  return layoutDocument({ ...treeOf(blocks), notes }, fixed);
}

function texts(result: PDFLayout, page: number): string[] {
  return result.pages[page].lines
    .filter((line) => line.runs.length > 0)
    .map((line) => line.runs.map((item) => item.text).join(''));
}

function lineOf(result: PDFLayout, text: string): { page: number; line: PDFPlacedLine } {
  for (let page = 0; page < result.pages.length; page += 1) {
    const line = result.pages[page].lines.find(
      (entry) => entry.runs.map((item) => item.text).join('') === text,
    );
    if (line !== undefined) {
      return { page, line };
    }
  }
  throw new Error(`No line "${text}"`);
}

describe('a footnote on its page', () => {
  it('puts the note at the foot of the page below a short line, with its number', () => {
    const result = layout([paragraph([run('text'), noteRef(0)])], [note(0)]);
    const [page] = result.pages;
    // The notes take the short line, one line, and the gap: 10 + 12 + 2 points.
    const top = BOTTOM - (NOTE_SEPARATOR + 12 + NOTE_GAP);
    const rule = page.lines.find((line) => line.lines.some((rect) => rect.kind === 'rule'))!;
    expect(rule.lines[0]).toMatchObject({ x: 10, width: 72, height: 0.5 });
    expect(rule.lines[0].y).toBeCloseTo(top + NOTE_SEPARATOR / 2 - 0.25, 6);
    const noteLine = lineOf(result, 'n0l0').line;
    expect(noteLine.y).toBe(top + NOTE_SEPARATOR);
    expect(noteLine.runs[0].x).toBe(10 + NOTE_INDENT);
    expect(noteLine.labels[0].runs[0].text).toBe('1');
    expect(page.destinations).toContainEqual({ name: 'n0', x: 10, y: top + NOTE_SEPARATOR });
    // The reference is a superscript run of its line, as a link.
    const ref = page.lines[0].runs.find((item) => item.text === '1')!;
    expect(ref.size).toBeCloseTo(7, 6);
    expect(page.lines[0].links.length).toBe(1);
  });

  it('moves a line with a reference to the next page when the first line of its note does not fit', () => {
    // 13 lines fill 156 of 180 points. The line with the reference fits, but not with its note.
    const filler = paragraph(Array.from({ length: 13 }, () => 'w').join('\n'));
    const result = layout([filler, paragraph([run('ref'), noteRef(0)])], [note(0)]);
    expect(lineOf(result, 'ref1').page).toBe(1);
    expect(lineOf(result, 'n0l0').page).toBe(1);
  });

  it('continues a long note at the foot of the next page, before the new notes there', () => {
    const blocks = [
      paragraph([run('a'), noteRef(0)]),
      ...Array.from({ length: 20 }, (_, index) => paragraph(`p${index}`)),
      paragraph([run('b'), noteRef(1)]),
    ];
    const result = layout(blocks, [note(0, 30), note(1)]);
    const parts = result.pages.map((_, page) =>
      texts(result, page).filter((text) => text.startsWith('n0')),
    );
    expect(parts[0][0]).toBe('n0l0');
    expect(parts.flat()).toEqual(Array.from({ length: 30 }, (_, line) => `n0l${line}`));
    // The continued part takes half of the body at most: the page keeps room for text.
    const continued = result.pages[1].lines.filter((line) =>
      line.runs.some((item) => item.text.startsWith('n0')),
    );
    expect(continued.length * 12).toBeLessThanOrEqual(90);
    expect(texts(result, 1).some((text) => text.startsWith('p'))).toBe(true);
    // The second note comes after the end of the first one.
    const all = result.pages.flatMap((_, page) => texts(result, page));
    expect(all.indexOf('n1l0')).toBeGreaterThan(all.indexOf('n0l29'));
  });

  it('moves a line with a new reference off a page where an earlier note continues', () => {
    const blocks = [
      paragraph([run('a'), noteRef(0)]),
      paragraph('p0'),
      paragraph('p1'),
      paragraph([run('b'), noteRef(1)]),
      paragraph('q'),
    ];
    const result = layout(blocks, [note(0, 60), note(1)]);
    // The first note continues from page 1 to page 2, so the line `b` cannot stay on page 1.
    const page = lineOf(result, 'b2').page;
    const last = lineOf(result, 'n0l59').page;
    expect(lineOf(result, 'p1').page).toBe(1);
    expect(page).toBeGreaterThan(1);
    // On a later page, the line is at the top, and its note waits for the end of the first note.
    expect(texts(result, page)[0]).toBe('b2');
    expect(lineOf(result, 'n1l0').page).toBe(last);
  });

  it('keeps one line of text on a page with many notes, and puts each note on a page', () => {
    // One line with 20 references: their notes need 290 points.
    const refs: PDFInline[] = [];
    for (let index = 0; index < 20; index += 1) {
      refs.push(noteRef(index));
    }
    const result = layout(
      [paragraph(refs, { size: 4 })],
      Array.from({ length: 20 }, (_, index) => note(index)),
    );
    expect(result.pages[0].lines[0].runs.length).toBeGreaterThan(0);
    const all = result.pages
      .flatMap((_, page) => texts(result, page))
      .filter((text) => text[0] === 'n');
    expect(all).toEqual(Array.from({ length: 20 }, (_, index) => `n${index}l0`));
    // The pages after the first one hold only notes, each one as full as the body permits.
    expect(result.pages.length).toBeGreaterThan(1);
  });

  it('puts the notes of the references in a table below the table piece', () => {
    const table: PDFTable = {
      kind: 'table',
      columnWidths: null,
      rows: [
        {
          cells: [
            {
              colSpan: 1,
              rowSpan: 1,
              header: false,
              background: null,
              verticalAlign: 'top',
              blocks: [paragraph([run('c'), noteRef(0)])],
            },
          ],
        },
      ],
      caption: null,
      style: { ...TABLE_STYLE, spaceBefore: 0, spaceAfter: 0 },
      direction: 'ltr',
      layout: false,
    };
    const result = layout([table, paragraph('after')], [note(0)]);
    expect(lineOf(result, 'n0l0').page).toBe(0);
    expect(lineOf(result, 'n0l0').line.y).toBeGreaterThan(lineOf(result, 'after').line.y);
  });

  it('lays out each page one time: the work grows in a straight line with the references', () => {
    const work = (count: number) => {
      const fixed = new FixedMeasurer();
      const blocks: PDFBlock[] = [];
      for (let index = 0; index < count; index += 1) {
        blocks.push(paragraph([run('text '), noteRef(index, '1')]));
      }
      // Each note has the same text, so each one costs the same work.
      const same: PDFNote = { label: '1', size: 10, blocks: [paragraph('aaaa\nbbbb')] };
      const result = layout(
        blocks,
        Array.from({ length: count }, () => same),
        fixed,
      );
      return { calls: fixed.measuredChars, pages: result.pages.length };
    };
    const small = work(100);
    const large = work(800);
    expect(large.calls / small.calls).toBeCloseTo(8, 0);
    expect(large.pages / small.pages).toBeLessThan(8.5);
  });
});

describe('more than one note in a line', () => {
  const filler = (count: number) =>
    Array.from({ length: count }, (_, index) => paragraph(`f${index}`));
  const threeRefs = paragraph([run('r'), noteRef(0), noteRef(1), noteRef(2)]);

  /** The note lines of each page, and the problems of the rules of the notes. */
  function check(result: PDFLayout, lengths: readonly number[]): string[] {
    const problems: string[] = [];
    const order: string[] = [];
    result.pages.forEach((page, index) => {
      const lines = page.lines.filter((line) => line.runs.length > 0);
      const notes = lines.filter((line) => /^n\d+l\d+$/.test(line.runs[0].text));
      // The body ends above the short line of the notes, or at the bottom of the body.
      const end =
        notes.length === 0 ? BOTTOM : Math.min(...notes.map((line) => line.y)) - NOTE_SEPARATOR;
      for (const line of lines) {
        if (!notes.includes(line) && line.y + line.height > end + 1e-6) {
          problems.push(`page ${index}: a body line in the notes`);
        }
      }
      const parts = notes.map((line) =>
        line.runs[0].text.split('l').map((n) => n.replace('n', '')),
      );
      // Only the last part of a page can end before the end of its note.
      parts.forEach(([note, line], at) => {
        const next = parts[at + 1];
        if (next !== undefined && next[0] !== note && Number(line) !== lengths[Number(note)] - 1) {
          problems.push(`page ${index}: note ${note} stops before note ${next[0]}`);
        }
      });
      order.push(...notes.map((line) => line.runs[0].text));
    });
    const expected = lengths.flatMap((count, note) =>
      Array.from({ length: count }, (_, line) => `n${note}l${line}`),
    );
    if (order.join() !== expected.join()) {
      problems.push(`the order of the note lines: ${order.join()}`);
    }
    return problems;
  }

  it('breaks only the last note of a line, and never mixes the parts of two notes', () => {
    // The case of the review: 7 lines, then one line with 3 references, and notes of 1, 4, and 9 lines.
    const lengths = [1, 4, 9];
    const notes = lengths.map((count, index) => note(index, count));
    const result = layout([...filler(7), threeRefs, ...filler(5)], notes);
    // The first two notes and the first line of the third one do not fit below the 7 lines.
    expect(lineOf(result, 'r123').page).toBe(1);
    expect(texts(result, 1).slice(0, 6)).toEqual(['r123', 'n0l0', 'n1l0', 'n1l1', 'n1l2', 'n1l3']);
    expect(lineOf(result, 'n2l0').page).toBe(1);
    expect(texts(result, 2).filter((text) => text[0] === 'n')).toEqual(['n2l7', 'n2l8']);
    expect(check(result, lengths)).toEqual([]);
    for (let before = 0; before <= 16; before += 1) {
      const sweep = layout([...filler(before), threeRefs, ...filler(25)], notes);
      expect(check(sweep, lengths), `${before} lines before`).toEqual([]);
      expect(lineOf(sweep, 'r123').page).toBe(lineOf(sweep, 'n0l0').page);
      expect(lineOf(sweep, 'n1l3').page).toBe(lineOf(sweep, 'n0l0').page);
    }
  });

  it('keeps the line at the top of a page, and breaks the first note that does not fit', () => {
    const lengths = [1, 30, 1];
    const result = layout(
      [threeRefs, paragraph('g')],
      lengths.map((count, index) => note(index, count)),
    );
    expect(lineOf(result, 'r123').page).toBe(0);
    expect(lineOf(result, 'n1l0').page).toBe(0);
    // The third note waits for the end of the second one.
    expect(lineOf(result, 'n2l0').page).toBe(lineOf(result, 'n1l29').page);
    expect(check(result, lengths)).toEqual([]);
    // A high last line of the second note does not fit, but the third note would: it still waits.
    const high: PDFNote = {
      label: '2',
      size: 10,
      blocks: [note(1, 10).blocks[0], paragraph('n1l10', { size: 24 })],
    };
    const mixed = layout([threeRefs, paragraph('g')], [note(0, 1), high, note(2, 1)]);
    expect(lineOf(mixed, 'n1l9').page).toBe(0);
    expect(lineOf(mixed, 'n2l0').page).toBe(1);
    expect(check(mixed, [1, 11, 1])).toEqual([]);
  });

  it('moves the next lines of a block to the next page when a note takes the rest of the page', () => {
    const block = paragraph([run('m0'), noteRef(0), run('\nm1\nm2\nm3\nm4')]);
    const result = layout([...filler(4), block, paragraph('g')], [note(0, 30)]);
    expect(lineOf(result, 'm01').page).toBe(0);
    expect(lineOf(result, 'n0l0').page).toBe(0);
    expect(lineOf(result, 'm1').page).toBe(1);
    expect(check(result, [30])).toEqual([]);
  });
});

describe('a footnote without a line', () => {
  it('gives an empty note one line for its number', () => {
    const empty: PDFNote = { label: '1', size: 10, blocks: [] };
    const result = layout([paragraph([run('x'), noteRef(0)])], [empty]);
    const noteLine = result.pages[0].lines.find((line) => line.labels.length > 0)!;
    expect(noteLine.labels[0].runs[0].text).toBe('1');
    expect(BLOCK.size).toBe(10);
  });
});
