/**
 * The table of contents: one entry for each heading after the
 * block, with a link to the heading and the number of its page. The tests read the file with the
 * reader of `pdfsmith/testing`.
 */
import { describe, expect, it } from 'vitest';
import { PDFSmithError, checkRenderInput, renderPDFBytes } from './index';
import type { PDFBlockInput, PDFRenderInput, PDFRenderOptions } from './index';
import { flattenElements, pageText, readPDF } from './testing/index';
import type { PDFFile } from './testing/index';

async function read(input: PDFRenderInput, options?: PDFRenderOptions): Promise<PDFFile> {
  return readPDF(await renderPDFBytes(input, options));
}

const h = (level: 1 | 2 | 3 | 4, content: string): PDFBlockInput => ({
  kind: 'heading',
  level,
  content,
});
const text = (count: number): PDFBlockInput[] =>
  Array.from({ length: count }, (_, index) => `Paragraph ${index} of the text of the section.`);

const report: PDFBlockInput[] = [
  h(1, 'The report'),
  { kind: 'toc' },
  { kind: 'pageBreak' },
  h(1, 'Introduction'),
  ...text(40),
  h(2, 'Scope'),
  ...text(40),
  h(3, 'Details'),
  h(4, 'Too deep'),
  h(1, 'Results'),
  { kind: 'table', rows: [[{ blocks: [h(2, 'In a cell')] }, 'x']] },
];

/** The entries of the first table of contents of a file: the text of each item. */
function entries(file: PDFFile): string[] {
  return flattenElements(file.structure!)
    .filter(({ element }) => element.type === 'TOCI')
    .map(({ element }) => element.text ?? '');
}

describe('the table of contents', () => {
  it('has one entry for each heading after it, with the number of its page', async () => {
    const file = await read({ blocks: report });
    const pageOf = (title: string) =>
      file.pages.findIndex((page, index) => index > 0 && pageText(page).includes(title)) + 1;
    expect(file.pages.length).toBeGreaterThan(3);
    // The heading before the table and the heading of level 4 have no entry.
    expect(entries(file)).toEqual([
      'Introduction 2',
      `Scope ${pageOf('Scope')}`,
      `Details ${pageOf('Details')}`,
      `Results ${pageOf('Results')}`,
      `In a cell ${pageOf('In a cell')}`,
    ]);
    expect(pageOf('Scope')).toBeGreaterThan(2);
  });

  it('tags the table, and makes each entry and its number a link to the heading', async () => {
    const file = await read({ blocks: report });
    const types = flattenElements(file.structure!).map(
      ({ element, depth }) => `${'  '.repeat(depth)}${element.type}`,
    );
    expect(types.slice(0, 6)).toEqual([
      'Document',
      '  H1',
      '  TOC',
      '    TOCI',
      '      Reference',
      '        Link',
    ]);
    const [page] = file.pages;
    // Two areas for each entry: the text and the number.
    expect(page.links.length).toBe(10);
    expect(new Set(page.links.map((link) => link.destination)).size).toBe(5);
    const [title, number] = page.links;
    expect(title.destination).toBe(number.destination);
    expect(title.y).toBe(number.y);
    // The number ends at the right edge of the body: A4 less a margin of 1 inch.
    expect(number.x + number.width).toBeCloseTo(595.28 - 72, 1);
    // The dots are an artifact. Each other text is in an element.
    const dots = page.texts.filter((item) => item.artifact);
    expect(dots.length).toBe(5);
    expect(dots.every((item) => /^[. ]+$/.test(item.text))).toBe(true);
    expect(file.unmarkedTexts).toEqual([]);
  });

  it('takes the levels to `maxLevel`, and gives the deeper levels an indent', async () => {
    const file = await read({
      blocks: [{ kind: 'toc', maxLevel: 2 }, h(1, 'One'), h(2, 'Two'), h(3, 'Three'), h(2, 'Four')],
    });
    expect(entries(file)).toEqual(['One 1', 'Two 1', 'Four 1']);
    const xOf = (word: string) => file.pages[0].texts.find((item) => item.text === word)!.x;
    expect(xOf('Two') - xOf('One')).toBe(14);
    expect(xOf('Four')).toBe(xOf('Two'));
  });

  it('puts the number at the left edge in a document from right to left', async () => {
    const file = await read({
      direction: 'rtl',
      blocks: [{ kind: 'toc' }, h(1, 'One'), h(1, 'Two')],
    });
    expect(entries(file)).toEqual(['One 1', 'Two 1']);
    const number = file.pages[0].texts.find((item) => item.text === '1')!;
    expect(number.x).toBe(72);
    const title = file.pages[0].texts.find((item) => item.text === 'One')!;
    expect(title.x).toBeGreaterThan(400);
  });

  it('gives each table the headings after it, and no entry without a heading', async () => {
    const file = await read({
      blocks: [{ kind: 'toc' }, h(1, 'One'), { kind: 'toc' }, h(1, 'Two'), { kind: 'toc' }, 'End'],
    });
    expect(entries(file)).toEqual(['One 1', 'Two 1', 'Two 1']);
    expect(pageText(file.pages[0])).toContain('End');
    const empty = await read({ blocks: [{ kind: 'toc' }, 'Only text'] });
    expect(entries(empty)).toEqual([]);
    expect(empty.unmarkedTexts).toEqual([]);
  });

  it('gives the right numbers when the table itself takes more than one page', async () => {
    const blocks: PDFBlockInput[] = [{ kind: 'toc' }];
    for (let index = 0; index < 120; index += 1) {
      blocks.push(h(1, `Section ${index}`), { kind: 'pageBreak' });
    }
    const file = await read({ blocks });
    const list = entries(file);
    expect(list.length).toBe(120);
    // The table takes four pages. The first section starts on the last page of the table, and
    // each other section has its own page.
    const second = file.pages.findIndex((page) => pageText(page) === 'Section 1') + 1;
    expect(second).toBe(5);
    expect(list[0]).toBe(`Section 0 ${second - 1}`);
    expect(list[1]).toBe(`Section 1 ${second}`);
    expect(list[119]).toBe(`Section 119 ${second + 118}`);
    expect(file.pages.length).toBe(second + 118);
  });

  it('is a block of the top level only', () => {
    const inside: PDFRenderInput[] = [
      { blocks: [{ kind: 'quote', blocks: [{ kind: 'toc' }] }] },
      { blocks: [{ kind: 'list', items: [{ blocks: [{ kind: 'toc' }] }] }] },
      { blocks: ['Text'], notes: [{ blocks: [{ kind: 'toc' }] }] },
    ];
    for (const input of inside) {
      expect(() => checkRenderInput(input)).toThrow(PDFSmithError);
      expect(() => checkRenderInput(input)).toThrow(
        'is a table of contents inside another block or a note',
      );
    }
    expect(() => checkRenderInput({ blocks: [{ kind: 'toc', maxLevel: 7 }] })).toThrow(
      '`blocks[0].maxLevel`',
    );
    expect(() => checkRenderInput({ blocks: [{ kind: 'toc', levels: 2 } as never] })).toThrow(
      'levels',
    );
  });
});
