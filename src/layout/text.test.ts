/**
 * The line layout with the fixed measurer: each
 * character is 5 points wide at the size 10, the body is 100 points wide, and a line of the size
 * 10 is 12 points high with its base line at 9 points.
 */
import { describe, expect, it } from 'vitest';
import {
  FONTS,
  FixedMeasurer,
  heading,
  lineBreak,
  paragraph,
  run,
  treeOf,
} from '../../test/fixedMeasurer';
import type { PDFInline } from '../tree/types';
import { layoutDocument } from './layout';
import { cleanText } from './text';
import type { PDFLayout, PDFPlacedLine } from './types';

function layout(content: readonly PDFInline[] | string, measurer = new FixedMeasurer()): PDFLayout {
  return layoutDocument(treeOf([paragraph(content)]), measurer);
}

function lines(content: readonly PDFInline[] | string): readonly PDFPlacedLine[] {
  return layout(content).pages[0].lines;
}

function texts(content: readonly PDFInline[] | string): string[] {
  return lines(content).map((line) => line.runs.map((item) => item.text).join('|'));
}

describe('the wrap', () => {
  it('wraps at the last break opportunity, and the space at the end of a line hangs', () => {
    const result = lines('aaaa bbbb cccc dddd eeee');
    // The hanging space stays in the text for a reader of the file, out of the fit of the line.
    expect(result.map((line) => line.runs.map((item) => item.text))).toEqual([
      ['aaaa bbbb cccc dddd '],
      ['eeee'],
    ]);
    expect(result[0].runs[0].x).toBe(10);
    expect(result[0].runs[0].width).toBe(100);
    expect(result.map((line) => line.y)).toEqual([10, 22]);
  });

  it('puts a word that fits the line exactly on the line', () => {
    expect(texts('aaaaaaaaaaaaaaaaaaaa b')).toEqual(['aaaaaaaaaaaaaaaaaaaa ', 'b']);
  });

  it('breaks a word that is longer than the line after the last character that fits', () => {
    const result = lines('x'.repeat(45));
    expect(result.map((line) => line.runs[0].text.length)).toEqual([20, 20, 5]);
    expect(result.map((line) => line.runs[0].width)).toEqual([100, 100, 25]);
  });

  it('starts a long word on a new line when the line has text', () => {
    expect(texts(`ab ${'x'.repeat(30)}`)).toEqual(['ab ', 'x'.repeat(20), 'x'.repeat(10)]);
  });

  it('gives a hanging space no decoration', () => {
    const [first] = lines([run('aaaa bbbb cccc dddd eeee', { underline: true })]);
    expect(first.lines).toEqual([
      { kind: 'underline', x: 10, y: first.baseline + 1, width: 95, height: 0.5, color: '#000000' },
    ]);
  });

  it('breaks at a line break run and at a line feed of a text', () => {
    expect(texts([run('one'), lineBreak(), run('two')])).toEqual(['one', 'two']);
    expect(texts('one\ntwo\r\nthree\rfour\u2028five')).toEqual([
      'one',
      'two',
      'three',
      'four',
      'five',
    ]);
  });

  it('gives a line break at the end of a paragraph an empty line', () => {
    const result = lines('one\n');
    expect(result.length).toBe(2);
    expect(result[1].runs).toEqual([]);
    expect(result[1].height).toBe(12);
  });

  it('gives an empty paragraph one line of the height of the strut', () => {
    const result = lines([]);
    expect(result.length).toBe(1);
    expect(result[0].height).toBe(12);
    expect(result[0].baseline).toBe(19);
  });

  it('keeps each space inside a line, and a tab is four spaces', () => {
    expect(lines('a   b')[0].runs[0]).toMatchObject({ text: 'a   b', width: 25 });
    expect(lines('a\tb')[0].runs[0]).toMatchObject({ text: 'a    b', width: 30 });
  });

  it('puts U+FFFD in place of a surrogate without its pair and of a noncharacter', () => {
    expect(cleanText('a\uD800b\uDC00c\uFFFEd\uFFFFe\uFDD0f')).toBe(
      'a\uFFFDb\uFFFDc\uFFFDd\uFFFDe\uFFFDf',
    );
    expect(cleanText('\u{1FFFE}\u{10FFFF}')).toBe('\uFFFD\uFFFD');
    // A pair, a private use character, and U+FFFD stay.
    expect(cleanText('\u{1F600} \uE000 \uFFFD \u{10FFFD}')).toBe(
      '\u{1F600} \uE000 \uFFFD \u{10FFFD}',
    );
  });

  it('drops the control characters, and does not draw the format characters', () => {
    expect(cleanText('a\u0007b\u0000c\u009Fd')).toBe('abcd');
    // The override U+202E makes the last letter a run from right to left of its own.
    expect(texts('a\u0007b\u200Bc\u00ADd\uFEFFe\u202Ef')).toEqual(['abcde|f']);
  });

  it('composes a letter with its accents, so a font without the accent alone draws it', () => {
    expect(cleanText('me\u0302me the\u0301')).toBe('m\u00EAme th\u00E9');
    // Hangul: the three parts of a syllable become the syllable.
    expect(cleanText('\u1112\u1161\u11AB')).toBe('\uD55C');
    // The font has the composed letter U+00EA, and it does not have the accent U+0302.
    const measurer = new FixedMeasurer({ covers: (_font, code) => code !== 0x302 });
    const result = layout('me\u0302me', measurer);
    expect(result.missing).toEqual([]);
    expect(result.pages[0].lines[0].runs.map((item) => item.text)).toEqual(['m\u00EAme']);
  });

  it('gives a format character no glyph check and no report entry', () => {
    const measurer = new FixedMeasurer();
    const result = layout('a\u200Db\u202Ec\u2066d\u2069', measurer);
    expect(result.missing).toEqual([]);
    expect(measurer.charChecks).toBe(4);
  });

  it('breaks at a soft hyphen with a hyphen, and at a zero width space without one', () => {
    expect(texts('aaaaaaaaaa\u00ADbbbbbbbbbb\u00ADcccccccccc')).toEqual([
      'aaaaaaaaaa-',
      'bbbbbbbbbbcccccccccc',
    ]);
    expect(texts(`${'x'.repeat(15)}\u200B${'y'.repeat(10)}`)).toEqual([
      'x'.repeat(15),
      'y'.repeat(10),
    ]);
    // A soft hyphen without a break is not drawn.
    expect(texts('ab\u00ADcd')).toEqual(['abcd']);
  });

  it('gives the hyphen of a soft hyphen its place in the fit of the line', () => {
    const [first] = lines(`${'a'.repeat(19)}\u00AD${'b'.repeat(5)}`);
    // 19 characters and the hyphen fill the line of 100 points.
    expect(first.runs.map((item) => [item.text, item.width])).toEqual([
      [`${'a'.repeat(19)}-`, 100],
    ]);
  });
});

describe('the line box', () => {
  it('takes the height of the largest run', () => {
    const [line] = lines([run('a'), run('B', { size: 20 })]);
    // A = 16, D = 4, and the half leading (24 - 20) / 2 = 2.
    expect(line.height).toBe(24);
    expect(line.baseline).toBe(28);
    expect(line.runs.map((item) => item.baseline)).toEqual([28, 28]);
  });

  it('draws a superscript and a subscript smaller, with a shifted base line', () => {
    const [line] = lines([
      run('a'),
      run('2', { verticalAlign: 'superscript' }),
      run('3', { verticalAlign: 'subscript' }),
    ]);
    const [, sup, sub] = line.runs;
    expect(sup.size).toBeCloseTo(7);
    expect(sub.size).toBeCloseTo(7);
    // The superscript raises the top of the line: 5.6 + 0.7 + 3.5.
    expect(line.baseline - line.y).toBeCloseTo(9.8);
    expect(sup.baseline).toBeCloseTo(line.baseline - 3.5);
    expect(sub.baseline).toBeCloseTo(line.baseline + 1.5);
  });

  it('computes each decoration as a rectangle', () => {
    const [line] = lines([
      run('ab', { underline: true }),
      run('cd', { strike: true, color: '#FF0000' }),
      run('ef', { highlight: '#FFFF00' }),
      run('gh', { code: true }),
    ]);
    const base = line.baseline;
    expect(line.lines).toEqual([
      { kind: 'underline', x: 10, y: base + 1, width: 10, height: 0.5, color: '#000000' },
      { kind: 'strike', x: 20, y: base - 2.8 - 0.25, width: 10, height: 0.5, color: '#FF0000' },
    ]);
    expect(line.backgrounds).toEqual([
      { kind: 'highlight', x: 30, y: base - 8, width: 10, height: 10, color: '#FFFF00' },
      { kind: 'code', x: 40, y: base - 8, width: 10, height: 10, color: '#EEEEEE' },
    ]);
  });

  it('joins the decorations of two adjacent runs', () => {
    const [line] = lines([
      run('ab', { underline: true, bold: true }),
      run('cd', { underline: true }),
    ]);
    expect(line.runs.map((item) => item.font)).toEqual([1, 0]);
    expect(line.lines).toEqual([
      { kind: 'underline', x: 10, y: line.baseline + 1, width: 20, height: 0.5, color: '#000000' },
    ]);
  });

  it('chooses the face of each style and the code family for code', () => {
    const [line] = lines([
      run('a', { bold: true }),
      run('b', { italic: true }),
      run('c', { bold: true, italic: true }),
      run('d', { code: true }),
      run('e', { family: 'mono', bold: true }),
      run('f', { family: 'Unknown' }),
    ]);
    expect(line.runs.map((item) => item.font)).toEqual([1, 2, 3, 4, 5, 0]);
  });
});

describe('the elements of the inline content', () => {
  it('gives a link, the code in it, and a run with a language their own elements', () => {
    const result = layout([
      run('see '),
      {
        kind: 'link',
        url: 'https://example.com/',
        anchor: null,
        title: null,
        content: [run('the '), run('code', { code: true })],
      },
      run(' here', { lang: 'de' }),
    ]);
    expect(
      result.elements.map(({ id, parent, role, url, lang, title }) => ({
        id,
        parent,
        role,
        url,
        lang,
        title,
      })),
    ).toEqual([
      { id: 0, parent: -1, role: 'paragraph', url: null, lang: null, title: null },
      {
        id: 1,
        parent: 0,
        role: 'link',
        url: 'https://example.com/',
        lang: null,
        title: 'the code',
      },
      { id: 2, parent: 1, role: 'code', url: null, lang: null, title: null },
      { id: 3, parent: 0, role: 'span', url: null, lang: 'de', title: null },
    ]);
    const [line] = result.pages[0].lines;
    expect(line.runs.map((item) => [item.text, item.element])).toEqual([
      ['see ', 0],
      ['the ', 1],
      ['code', 2],
      [' here', 3],
    ]);
    expect(line.links).toEqual([{ element: 1, x: 30, y: 10, width: 40, height: 12 }]);
  });

  it('gives the title of an outline item no format character and no control character', () => {
    const result = layoutDocument(
      treeOf([heading(1, 'Super\u00ADcali\u200B \u0007fragi\u202Elistic')]),
      new FixedMeasurer(),
    );
    expect(result.pages[0].outline.map((item) => item.title)).toEqual(['Supercali fragilistic']);
  });

  it('gives the title of a link 500 characters at most', () => {
    const result = layout([
      {
        kind: 'link',
        url: 'https://example.com/',
        anchor: null,
        title: 'x'.repeat(2000),
        content: [run('a')],
      },
    ]);
    expect(result.elements[1].title).toBe('x'.repeat(500));
  });

  it('gives a link to an anchor without a destination no element', () => {
    const result = layout([
      { kind: 'link', url: null, anchor: 'missing', title: null, content: [run('text')] },
    ]);
    expect(result.elements.map((element) => element.role)).toEqual(['paragraph']);
    expect(result.pages[0].lines[0].links).toEqual([]);
  });
});

describe('the font of each character', () => {
  const latinOnly = (font: number, codePoint: number) =>
    font < 4 ? codePoint < 0x80 : codePoint < 0x80 || (codePoint >= 0x370 && codePoint < 0x400);

  it('takes the font of the run, then each fallback family, and splits the run', () => {
    const measurer = new FixedMeasurer({ covers: latinOnly });
    const result = layoutDocument(
      treeOf([paragraph('a\u03B2c d')], {}, { ...FONTS, fallback: ['Mono'] }),
      measurer,
    );
    const [line] = result.pages[0].lines;
    expect(line.runs.map((item) => [item.text, item.font])).toEqual([
      ['a', 0],
      ['\u03B2', 4],
      ['c d', 0],
    ]);
    // One check for each character that is not a space, and one more for the fallback face.
    expect(measurer.charChecks).toBe(5);
    expect(result.missing).toEqual([]);
  });

  it('gives a character that no font has the missing glyph of the run font, one time in the list', () => {
    const measurer = new FixedMeasurer({ covers: latinOnly });
    const result = layoutDocument(
      treeOf(
        [paragraph('a\u4E2Db\u4E2D'), paragraph('\u4E2D')],
        {},
        { ...FONTS, fallback: ['Mono'] },
      ),
      measurer,
    );
    expect(result.missing).toEqual(['\u4E2D']);
    expect(
      result.pages[0].lines[0].runs.map((item) => [item.text, item.font, item.missing]),
    ).toEqual([
      ['a', 0, false],
      ['\u4E2D', 0, true],
      ['b', 0, false],
      ['\u4E2D', 0, true],
    ]);
  });

  it('measures a character that no font has as a box, and never with a font', () => {
    const measurer = new FixedMeasurer({ covers: latinOnly });
    measurer.keepTexts = true;
    // The body is 100 points wide, so the 30 boxes of 5 points need two lines.
    const result = layoutDocument(
      treeOf([paragraph(`ab \u4E2D\u{20000} ${'\u4E2D'.repeat(30)}`)]),
      measurer,
    );
    expect(result.missing).toEqual(['\u4E2D', '\u{20000}']);
    expect(measurer.missingTexts.length).toBeGreaterThan(0);
    expect(measurer.missingTexts.every((text) => /^[\u4E2D\u{20000}]+$/u.test(text))).toBe(true);
    expect(measurer.texts.some((text) => /[\u4E2D\u{20000}]/u.test(text))).toBe(false);
    const runs = result.pages[0].lines.flatMap((line) => line.runs);
    const lost = runs.filter((item) => item.missing);
    // A character outside the Basic Multilingual Plane is one box.
    expect(lost[0]).toMatchObject({ text: '\u4E2D\u{20000}', width: 10 });
    expect(lost.map((item) => item.text).join('')).toBe(`\u4E2D\u{20000}${'\u4E2D'.repeat(30)}`);
    expect(result.pages[0].lines.length).toBeGreaterThan(1);
  });

  it('gives a space the face of its run without a check', () => {
    const measurer = new FixedMeasurer();
    layout('a b\u00A0c', measurer);
    expect(measurer.charChecks).toBe(3);
  });
});
