/**
 * The layout of the blocks with the fixed measurer: lists,
 * the alignment, the indent, the code block, the quote, the box, the rule, the page break, and the
 * images. Each character is 5 points wide at the size 10, the body is 100 by 180 points at
 * (10, 10), and a line of the size 10 is 12 points high with its base line at 9 points.
 */
import { describe, expect, it } from 'vitest';
import { BLOCK, FixedMeasurer, paragraph, run, treeOf } from '../../test/fixedMeasurer';
import type {
  PDFBlock,
  PDFContainerStyle,
  PDFImageBlock,
  PDFImageFile,
  PDFListMarker,
  PDFTree,
} from '../tree/types';
import { CODE_BOX, QUOTE_BOX } from '../../test/styles';
import { LIST_INDENT, MARKER_GAP, layoutDocument, layoutSteps } from './layout';
import type { PDFLayout, PDFPlacedLine } from './types';

function layout(
  blocks: readonly PDFBlock[],
  images: readonly PDFImageFile[] = [],
  width = 120,
  measurer = new FixedMeasurer(),
): PDFLayout {
  const tree: PDFTree = { ...treeOf(blocks, { width }), images };
  return layoutDocument(tree, measurer);
}

function lines(result: PDFLayout, page = 0): readonly PDFPlacedLine[] {
  return result.pages[page].lines;
}

function texts(result: PDFLayout, page = 0): string[] {
  return lines(result, page).map((line) => line.runs.map((item) => item.text).join('|'));
}

/** A paragraph of `count` lines, one word of 10 characters on each line. */
function linesBlock(count: number): PDFBlock {
  return paragraph(Array.from({ length: count }, () => 'wwwwwwwwww').join('\n'));
}

function list(
  markers: readonly PDFListMarker[],
  items: readonly (readonly PDFBlock[])[],
  listKind: 'bullet' | 'ordered' | 'task' = 'ordered',
): PDFBlock {
  return {
    kind: 'list',
    listKind,
    numbering: listKind === 'ordered' ? 'Decimal' : 'Disc',
    style: BLOCK,
    items: items.map((blocks, index) => ({ kind: 'listItem', marker: markers[index], blocks })),
  };
}

const ONE: PDFListMarker = { kind: 'text', text: '1.' };
const TWO: PDFListMarker = { kind: 'text', text: '2.' };

describe('a list', () => {
  it('puts the text of an item at the indent and the marker before it', () => {
    const result = layout([list([ONE, TWO], [[paragraph('ab')], [paragraph('cd')]])]);
    const [first, second] = lines(result);
    const textX = 10 + LIST_INDENT;
    expect(first.runs[0].x).toBe(textX);
    // The marker `1.` is 10 points wide, and its end is 6 points before the text.
    expect(first.labels).toHaveLength(1);
    expect(first.labels[0]).toMatchObject({ x: textX - MARKER_GAP - 10, baseline: 19 });
    expect(first.labels[0].runs[0]).toMatchObject({ text: '1.', x: 18, baseline: 19 });
    expect(second.labels[0].runs[0]).toMatchObject({ text: '2.', baseline: 31 });
  });

  it('gives a bullet and a task box a shape with its end before the text', () => {
    const result = layout([
      list(
        [{ kind: 'disc' }, { kind: 'box', checked: true, alt: 'Checked' }],
        [[paragraph('a')], [paragraph('b')]],
        'bullet',
      ),
    ]);
    const [disc, box] = lines(result).map((line) => line.labels[0]);
    // A disc is 0.36 em wide, and a box is 0.72 em wide.
    expect(disc.x).toBeCloseTo(34 - 6 - 3.6, 6);
    expect(box.x).toBeCloseTo(34 - 6 - 7.2, 6);
    expect(box.marker).toEqual({ kind: 'box', checked: true, alt: 'Checked' });
  });

  it('splits a marker at a character that no font has, and keeps its text for a reader', () => {
    const measurer = new FixedMeasurer({ covers: (_font, codePoint) => codePoint < 0x80 });
    const result = layoutDocument(
      treeOf([
        list(
          [
            { kind: 'text', text: 'a \u4E2D\u4E2Db' },
            { kind: 'text', text: '2.' },
          ],
          [[paragraph('One')], [paragraph('Two')]],
        ),
      ]),
      measurer,
    );
    expect(result.missing).toEqual(['\u4E2D']);
    const [first, second] = lines(result).map((line) => line.labels[0]);
    expect(first.runs.map((run) => [run.text, run.missing, run.x - first.runs[0].x])).toEqual([
      ['a ', false, 0],
      ['\u4E2D\u4E2D', true, 10],
      ['b', false, 20],
    ]);
    expect(measurer.missingTexts).toEqual(['\u4E2D\u4E2D']);
    // The label has the text of the marker, in place of the boxes.
    expect(result.elements[first.element].actualText).toBe('a \u4E2D\u4E2Db');
    expect(second.runs.map((run) => [run.text, run.missing])).toEqual([['2.', false]]);
    expect(result.elements[second.element].actualText).toBe(null);
  });

  it('moves the first line of the text for a marker wider than the indent', () => {
    // `iiii.` is 25 points wide: with the gap, it needs 7 points more than the indent.
    const result = layout([
      list([{ kind: 'text', text: 'iiii.' }], [[paragraph('aaaaaaaaaaaaaaaa bb')]]),
    ]);
    const [first, second] = lines(result);
    expect(first.labels[0].x).toBe(10);
    expect(first.runs[0].x).toBe(34 + 7);
    expect(second.runs[0].x).toBe(34);
  });

  it('nests a list at one more indent, and an item holds each block', () => {
    const nested = list([ONE], [[paragraph('inner')]]);
    // A body of 200 points: the text of each level is wider than 72 points.
    const result = layout([list([ONE], [[paragraph('outer'), nested, linesBlock(1)]])], [], 220);
    expect(lines(result).map((line) => line.runs[0].x)).toEqual([34, 58, 34]);
    expect(lines(result)[1].labels[0].x).toBe(58 - 6 - 10);
  });

  it('lays out a list of 200 levels, and the text never gets narrower than 72 points', () => {
    let deep: PDFBlock = paragraph('deep');
    for (let level = 0; level < 200; level += 1) {
      deep = list([ONE], [[paragraph(`level ${level}`), deep]]);
    }
    const result = layout([deep], [], 620);
    const placed = result.pages.flatMap((page) => page.lines);
    expect(placed.length).toBe(201);
    // The body is 600 points wide: the text starts 72 points before its right edge at most. Without
    // indent room, the marker `1.` (10 points) and its gap move the first line by 16 points.
    expect(Math.max(...placed.map((line) => line.runs[0].x))).toBe(10 + 600 - 72 + 16);
    expect(result.elements.filter((element) => element.role === 'list').length).toBe(200);
  });

  it('gives an empty item one line for its marker', () => {
    const result = layout([list([ONE, TWO], [[], [paragraph('b')]])]);
    expect(lines(result)).toHaveLength(2);
    expect(lines(result)[0].labels[0].runs[0].text).toBe('1.');
    expect(lines(result)[0].runs).toEqual([]);
  });

  it('gives an item with only a page break its own marker line on the next page', () => {
    const pageBreak: PDFBlock = { kind: 'pageBreak' };
    const result = layout([paragraph('a'), list([ONE, TWO], [[pageBreak], [paragraph('b')]])]);
    expect(result.pages.length).toBe(2);
    expect(lines(result, 1).map((line) => line.labels.map((label) => label.runs[0].text))).toEqual([
      ['1.'],
      ['2.'],
    ]);
    const last = layout([paragraph('a'), list([ONE], [[pageBreak]])]);
    expect(lines(last, 1)[0].labels[0].runs[0].text).toBe('1.');
  });

  it('breaks an item between its lines, and the marker stays with its first line', () => {
    const result = layout([linesBlock(14), list([ONE], [[linesBlock(4)]])]);
    // Two lines of the item fit after 13 lines; the rules keep 2 lines at the bottom.
    expect(result.pages.map((page) => page.lines.length)).toEqual([14, 4]);
    expect(lines(result, 1)[0].labels[0].runs[0].text).toBe('1.');
    const split = layout([linesBlock(13), list([ONE], [[linesBlock(4)]])]);
    expect(split.pages.map((page) => page.lines.length)).toEqual([15, 2]);
    expect(lines(split, 0)[13].labels).toHaveLength(1);
    expect(lines(split, 1)[0].labels).toEqual([]);
  });

  it('makes each structure element of a list in its order', () => {
    const result = layout([list([ONE], [[paragraph('a')]])]);
    expect(result.elements.map((element) => [element.role, element.parent])).toEqual([
      ['list', -1],
      ['listItem', 0],
      ['label', 1],
      ['listBody', 1],
      ['paragraph', 3],
    ]);
    expect(result.elements[0].numbering).toBe('Decimal');
  });
});

describe('the alignment, the indent, and the line height', () => {
  it('puts a line in the middle, on the right, or over the width', () => {
    const center = layout([paragraph('aa bb', { align: 'center' })]);
    // The ink is 25 points wide in 100 points.
    expect(lines(center)[0].runs[0].x).toBe(47.5);
    const right = layout([paragraph('aa bb', { align: 'right' })]);
    expect(lines(right)[0].runs[0].x).toBe(85);
    const justify = layout([paragraph('aaaa bbbb cccc dddd eeee', { align: 'justify' })]);
    // The 5 points of room spread over the 3 spaces between the words of the first line.
    expect(lines(justify)[0].runs.map((item) => [item.text, Number(item.x.toFixed(3))])).toEqual([
      ['aaaa ', 10],
      ['bbbb ', 36.667],
      ['cccc ', 63.333],
      ['dddd ', 90],
    ]);
    // The last line is on the left.
    expect(lines(justify)[1].runs[0].x).toBe(10);
  });

  it('justifies no line before a forced break', () => {
    const result = layout([paragraph('aa bb\ncc dd', { align: 'justify' })]);
    expect(lines(result).map((line) => line.runs[0].x)).toEqual([10, 10]);
  });

  it('gives the indent to each line, and the line height to the line box', () => {
    const result = layout(
      [paragraph('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa bb', { indent: 30, lineHeight: 2 })],
      [],
      220,
    );
    // 170 points of width: 34 characters on a line.
    expect(texts(result)).toEqual(['aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa ', 'bb']);
    expect(lines(result).map((line) => [line.runs[0].x, line.y, line.height])).toEqual([
      [40, 10, 20],
      [40, 30, 20],
    ]);
  });
});

const box: PDFContainerStyle = { ...CODE_BOX, spaceBefore: 0, spaceAfter: 0 };

describe('a code block', () => {
  it('keeps each white space, breaks a long word, and has a box', () => {
    const code: PDFBlock = {
      kind: 'code',
      style: BLOCK,
      anchors: [],
      lang: null,
      content: [run(`  a  b\n${'x'.repeat(20)}`)],
      box,
    };
    const result = layout([code]);
    // The text is 84 points wide in the padding of 8 points: 16 characters on a line.
    expect(texts(result)).toEqual(['  a  b', 'x'.repeat(16), 'xxxx']);
    expect(lines(result)[0]).toMatchObject({ y: 18 });
    expect(lines(result)[0].runs[0].x).toBe(18);
    expect(result.pages[0].frames).toEqual([
      { x: 10, y: 10, width: 100, height: 8 + 36 + 8, fill: '#F4F4F4', stroke: null },
    ]);
    expect(result.elements.map((element) => element.role)).toEqual(['codeBlock']);
  });
});

describe('a quote and a box', () => {
  const quote = (blocks: PDFBlock[]): PDFBlock => ({
    kind: 'quote',
    name: null,
    direction: 'ltr',
    style: { ...QUOTE_BOX, spaceBefore: 0, spaceAfter: 0 },
    blocks,
  });

  it('gives a quote an indent and a bar that continues on the next page', () => {
    const result = layout([quote([linesBlock(10), linesBlock(10)])]);
    expect(result.pages.map((page) => page.lines.length)).toEqual([15, 5]);
    expect(lines(result)[0].runs[0].x).toBe(25);
    expect(result.pages[0].frames).toEqual([
      { x: 10, y: 10, width: 3, height: 180, fill: '#C8C8C8', stroke: null },
    ]);
    expect(result.pages[1].frames).toEqual([
      { x: 10, y: 10, width: 3, height: 60, fill: '#C8C8C8', stroke: null },
    ]);
    expect(result.elements.map((element) => element.role)).toEqual([
      'quote',
      'paragraph',
      'paragraph',
    ]);
  });

  it('gives a box its padding where it starts, where it ends, and at a page break', () => {
    const callout: PDFBlock = {
      kind: 'box',
      name: 'warning',
      direction: 'ltr',
      style: { ...box, fill: '#FDF6E8', border: '#D6A23A' },
      blocks: [linesBlock(20)],
    };
    const result = layout([callout]);
    // 14 lines fit below the top padding: 18 + 14 * 12 = 186.
    expect(result.pages.map((page) => page.lines.length)).toEqual([14, 6]);
    expect(result.pages[0].frames).toEqual([
      { x: 10, y: 10, width: 100, height: 176 + 8, fill: '#FDF6E8', stroke: '#D6A23A' },
    ]);
    // The padding of the cut edges is in the margins: 8 points above the first line of page 2.
    expect(result.pages[1].frames).toEqual([
      { x: 10, y: 2, width: 100, height: 8 + 72 + 8, fill: '#FDF6E8', stroke: '#D6A23A' },
    ]);
    expect(result.elements[0]).toMatchObject({ role: 'box', title: 'warning' });
  });

  it('keeps a container from making the text narrower than 72 points', () => {
    let block: PDFBlock = paragraph('deep');
    for (let i = 0; i < 200; i += 1) {
      block = quote([block]);
    }
    const result = layout([block]);
    expect(lines(result)[0].runs[0].x).toBe(10 + 100 - 72);
  });
});

describe('a rule and a page break', () => {
  it('draws a rule as a line of the width', () => {
    const result = layout([
      paragraph('a'),
      { kind: 'rule', style: { ...BLOCK, spaceBefore: 8, spaceAfter: 8 }, color: '#C8C8C8' },
      paragraph('b'),
    ]);
    const rule = lines(result)[1];
    expect(rule).toMatchObject({ y: 30, height: 1 });
    expect(rule.lines).toEqual([
      { kind: 'rule', x: 10, y: 30, width: 100, height: 1, color: '#C8C8C8' },
    ]);
    expect(lines(result)[2].y).toBe(39);
  });

  it('starts a new page, and makes no empty page at the top of a page', () => {
    const pageBreak: PDFBlock = { kind: 'pageBreak' };
    const count = (blocks: PDFBlock[]) => layout(blocks).pages.map((page) => page.lines.length);
    expect(count([paragraph('a'), pageBreak, paragraph('b')])).toEqual([1, 1]);
    expect(count([pageBreak, paragraph('a')])).toEqual([1]);
    expect(count([paragraph('a'), pageBreak, pageBreak, paragraph('b')])).toEqual([1, 1]);
    expect(count([paragraph('a'), pageBreak])).toEqual([1]);
  });
});

function image(values: Partial<PDFImageBlock> = {}): PDFImageBlock {
  return {
    kind: 'image',
    image: 0,
    width: null,
    height: null,
    align: 'left',
    alt: 'A picture',
    style: BLOCK,
    ...values,
  };
}

const FILE: PDFImageFile = { src: 'a.png', data: new Uint8Array(1), width: 200, height: 100 };

describe('an image', () => {
  const size = (block: PDFImageBlock, file = FILE) => {
    const placed = lines(layout([block], [file]))[0].image!;
    return [placed.x, placed.width, placed.height];
  };

  it('takes the size of the block, of the file, or a percent of the width, with the ratio of the file', () => {
    // The file is 150 by 75 points: wider than the text, so it gets the width of the text.
    expect(size(image())).toEqual([10, 100, 50]);
    expect(size(image({ width: { value: 40, unit: 'pt' } }))).toEqual([10, 40, 20]);
    expect(size(image({ height: 30 }))).toEqual([10, 60, 30]);
    expect(size(image({ width: { value: 40, unit: 'pt' }, height: 40 }))).toEqual([10, 40, 20]);
    expect(size(image({ width: { value: 50, unit: '%' } }))).toEqual([10, 50, 25]);
  });

  it('aligns the image in the width of the text', () => {
    expect(size(image({ width: { value: 50, unit: 'pt' }, align: 'center' }))[0]).toBe(35);
    expect(size(image({ width: { value: 50, unit: 'pt' }, align: 'right' }))[0]).toBe(60);
  });

  it('goes to the next page when it is higher than the rest of the page, and gets the height of a page', () => {
    const result = layout([linesBlock(14), image()], [FILE]);
    expect(result.pages.length).toBe(2);
    expect(lines(result, 1)[0].image).toMatchObject({ y: 10, height: 50 });
    // A file of 75 by 750 points gets the height of the body: 180 points.
    expect(size(image(), { ...FILE, width: 100, height: 1000 })).toEqual([10, 18, 180]);
  });

  it('keeps a high image and the padding of its box in the body', () => {
    const tall = { ...FILE, width: 100, height: 1000 };
    const result = layout(
      [{ kind: 'box', name: null, direction: 'ltr', style: box, blocks: [image()] }],
      [tall],
    );
    // The body is 180 points high, and the box has 8 points of padding at the top and the bottom.
    expect(lines(result)[0].image).toMatchObject({ y: 18, height: 164 });
    expect(result.pages[0].frames[0]).toMatchObject({ y: 10, height: 180 });
  });

  it('keeps the image and its caption on one page', () => {
    const caption: PDFBlock = {
      kind: 'caption',
      style: BLOCK,
      anchors: [],
      lang: null,
      content: [run('one two three four five six')],
    };
    const figure: PDFBlock = { kind: 'figure', blocks: [image({ height: 30 }), caption] };
    const result = layout([linesBlock(12), figure], [FILE]);
    // The image (30) and the caption (24) need 54 points, and 36 points are left.
    expect(result.pages.map((page) => page.lines.length)).toEqual([12, 3]);
    expect(result.elements.slice(1).map((element) => [element.role, element.parent])).toEqual([
      ['figureGroup', -1],
      ['figure', 1],
      ['caption', 1],
    ]);
    expect(result.elements[2].alt).toBe('A picture');
  });

  it('shows the alternative text in a frame for an image without a file', () => {
    const result = layout([image({ alt: 'No file' })], [{ ...FILE, data: null }]);
    const [line] = lines(result);
    expect(line.image).toBe(null);
    expect(line.runs[0]).toMatchObject({ text: 'No file', x: 16 });
    expect(result.pages[0].frames).toEqual([
      { x: 10, y: 10, width: 100, height: 24, fill: null, stroke: '#999999' },
    ]);
  });

  it('makes an image with an empty alternative text an artifact', () => {
    const result = layout([image({ alt: '' })], [FILE]);
    expect(lines(result)[0].image!.element).toBe(-1);
    expect(result.elements).toEqual([]);
  });
});

describe('the break inside a long word', () => {
  it('keeps each grapheme cluster on one line', () => {
    // The fixed measurer gives each code point 5 points, so a cluster of 2 or 3 is wider.
    // Each font has each character, so the text of a word is one piece.
    const all = (blocks: PDFBlock[]) =>
      layout(blocks, [], 120, new FixedMeasurer({ covers: () => true }));
    const flag = '\u{1F1EB}\u{1F1F7}';
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
    const accent = 'e\u0301\u0323';
    expect(texts(all([paragraph(`${'x'.repeat(19)}${flag}`)]))).toEqual(['x'.repeat(19), flag]);
    // The drawn text has no joiner, but the cluster stays whole.
    expect(texts(all([paragraph(`${'x'.repeat(18)}${family}`)]))).toEqual([
      'x'.repeat(18),
      '\u{1F468}\u{1F469}\u{1F467}',
    ]);
    // The text is in its composed form: the letter with the dot, then the accent above.
    expect(texts(all([paragraph(`${'x'.repeat(19)}${accent}`)]))).toEqual([
      'x'.repeat(19),
      '\u1EB9\u0301',
    ]);
  });
});

describe('the steps of the layout', () => {
  it('stops between two blocks when the work is due, and gives the same pages', () => {
    const tree = treeOf([
      paragraph('a'),
      list([ONE, TWO], [[paragraph('b')], [paragraph('c')]]),
      paragraph('d'),
    ]);
    const steps = layoutSteps(tree, new FixedMeasurer(), undefined, () => true);
    let stops = 0;
    let step = steps.next();
    while (!step.done) {
      stops += 1;
      step = steps.next();
    }
    // One stop before each block of the walk and one before each block of the pages.
    expect(stops).toBeGreaterThanOrEqual(5);
    expect(JSON.stringify(step.value)).toBe(
      JSON.stringify(layoutDocument(tree, new FixedMeasurer())),
    );
  });
});

describe('a font that the font set does not have', () => {
  it('gives each family and each face one entry', () => {
    const result = layout([
      paragraph([
        run('a', { family: 'Nope' }),
        run('b', { family: 'Nope' }),
        run('c', { family: 'Text', bold: true }),
        run('d', { family: 'Mono', italic: true }),
      ]),
    ]);
    // The fixed font set has each face of `Text` and `Mono`.
    expect(result.missingFonts).toEqual([{ family: 'Nope', bold: false, italic: false }]);
  });
});
