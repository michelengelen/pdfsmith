/**
 * The public entry: `renderPDFBytes` and `renderPDF` make a tagged PDF file from a layout tree,
 * with the standard fonts. The test reads the file with the reader of `pdfsmith/testing`.
 */
import { describe, expect, it } from 'vitest';
import { BLOCK, heading, paragraph, run } from '../test/fixedMeasurer';
import { PDFSmithError, hasPlatformBytes, renderPDF, renderPDFBytes } from './index';
import type { PDFBlock, PDFRenderInput, PDFRenderOptions, PDFReportEntry } from './index';
import { flattenElements, makePNG, pageText, readPDF } from './testing/index';
import type { PDFFile } from './testing/index';

async function read(input: PDFRenderInput, options?: PDFRenderOptions): Promise<PDFFile> {
  return readPDF(await renderPDFBytes(input, options));
}

/** The structure types of a file, with two spaces for each level. */
function types(file: PDFFile): string[] {
  return flattenElements(file.structure!).map(
    ({ element, depth }) => `${'  '.repeat(depth)}${element.type}`,
  );
}

const image: PDFBlock = {
  kind: 'image',
  image: 0,
  width: null,
  height: null,
  align: 'left',
  alt: 'A chart',
  style: BLOCK,
};

describe('the file', () => {
  it('is a tagged PDF 1.7 file with the language and the title', async () => {
    expect(hasPlatformBytes()).toBe(true);
    const file = await read({
      title: 'A\u0007 title\n',
      lang: 'de-CH',
      blocks: [heading(1, 'Title'), paragraph('Text')],
    });
    expect(file.version).toBe('1.7');
    expect(file.marked).toBe(true);
    expect(file.lang).toBe('de-CH');
    // The control characters go, and the reader shows the title.
    expect(file.title).toBe('A title');
    expect(file.displayDocTitle).toBe(true);
    expect(types(file)).toEqual(['Document', '  H1', '  P']);
    expect(pageText(file.pages[0])).toBe('TitleText');
    expect(file.outline.map((item) => item.title)).toEqual(['Title']);
    expect(file.unmarkedTexts).toEqual([]);
  });

  it('has the language "en", no title, and the standard fonts by default', async () => {
    const file = await read({
      blocks: [
        paragraph([run('Text '), run('bold', { bold: true }), run(' code', { code: true })]),
      ],
    });
    expect(file.lang).toBe('en');
    expect(file.title).toBe(null);
    expect(file.fonts.map((font) => [font.name, font.subtype, font.embedded])).toEqual([
      ['Helvetica', 'Type1', false],
      ['Helvetica-Bold', 'Type1', false],
      ['Courier', 'Type1', false],
    ]);
  });

  it('gives a Blob with the media type of a PDF file', async () => {
    const blob = await renderPDF({ blocks: [paragraph('Text')] });
    expect(blob.type).toBe('application/pdf');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(String.fromCharCode(...bytes.subarray(0, 8))).toBe('%PDF-1.7');
  });

  it('gives the pages the size of the option and the text the place of the margins', async () => {
    const a4 = await read({ blocks: [paragraph('Text')] });
    expect([a4.pages[0].width, a4.pages[0].height]).toEqual([595.28, 841.89]);
    expect(a4.pages[0].texts[0].x).toBe(72);
    const letter = await read(
      { blocks: [paragraph('Text')] },
      { pageSize: 'letter', margin: '20mm 1in' },
    );
    expect([letter.pages[0].width, letter.pages[0].height]).toEqual([612, 792]);
    expect(letter.pages[0].texts[0].x).toBe(72);
    // The top margin: 20 mm, and the first line has its base line below it.
    expect(letter.pages[0].texts[0].y).toBeGreaterThan(56.69);
    expect(letter.pages[0].texts[0].y).toBeLessThan(56.7 + 12);
    const custom = await read(
      { blocks: [paragraph('Text')] },
      { pageSize: { width: 300, height: 400 }, margin: '36pt' },
    );
    expect([custom.pages[0].width, custom.pages[0].height]).toEqual([300, 400]);
    expect(custom.pages[0].texts[0].x).toBe(36);
  });

  it('breaks the blocks over pages, and gives the footer each page number', async () => {
    const pages: string[] = [];
    const file = await read(
      { blocks: Array.from({ length: 30 }, (_, index) => paragraph(`Line ${index}`)) },
      {
        pageSize: { width: 200, height: 200 },
        margin: '20pt',
        footer: ({ pageNumber, pageCount }) => {
          pages.push(`${pageNumber}/${pageCount}`);
          return `Page ${pageNumber}`;
        },
      },
    );
    expect(pages).toEqual(['1/3', '2/3', '3/3']);
    expect(file.pages.length).toBe(3);
    // The footer is an artifact, so it is not in the structure tree.
    const footer = file.pages[1].texts.find((text) => text.text === 'Page 2')!;
    expect(footer.artifact).toBe(true);
    expect(footer.artifactType).toBe('Pagination');
    expect(flattenElements(file.structure!).some(({ element }) => element.text === 'Page 2')).toBe(
      false,
    );
  });

  it('draws the header and the footer with their parts, and gives the headings of the page', async () => {
    const seen: string[] = [];
    const file = await read(
      {
        blocks: [
          heading(1, 'Report'),
          ...Array.from({ length: 12 }, (_, index) => paragraph(`Line ${index}`)),
          heading(2, 'Details'),
          ...Array.from({ length: 12 }, (_, index) => paragraph(`More ${index}`)),
        ],
      },
      {
        pageSize: { width: 300, height: 200 },
        margin: '30pt',
        header: ({ pageNumber, headings }) => {
          seen.push(`${pageNumber}: ${headings.join(' > ')}`);
          return pageNumber === 1 ? null : { start: headings[0], end: 'Draft' };
        },
        footer: ({ pageNumber, pageCount }) => ({ center: `${pageNumber} / ${pageCount}` }),
      },
    );
    expect(file.pages.length).toBeGreaterThan(2);
    expect(seen[0]).toBe('1: Report');
    expect(seen[seen.length - 1]).toBe(`${file.pages.length}: Report > Details`);
    const artifacts = (index: number) =>
      file.pages[index].texts
        .filter((text) => text.artifact && text.artifactType === 'Pagination')
        .map((text) => text.text);
    expect(artifacts(0)).toEqual([`1 / ${file.pages.length}`]);
    expect(artifacts(1)).toEqual(['Report', 'Draft', `2 / ${file.pages.length}`]);
    const [start, end] = file.pages[1].texts.filter((text) => text.artifact);
    // The header is in the top margin: the start part at the left edge, the end part at the right.
    expect(start.x).toBe(30);
    expect(end.x).toBeGreaterThan(200);
    expect(start.y).toBeLessThan(30);
    expect(file.unmarkedTexts).toEqual([]);
  });

  it('stops with an error when the file needs more pages than `maxPages`', async () => {
    const input = { blocks: Array.from({ length: 30 }, (_, index) => paragraph(`Line ${index}`)) };
    const options = { pageSize: { width: 200, height: 200 }, margin: '20pt' };
    expect((await read(input, { ...options, maxPages: 3 })).pages.length).toBe(3);
    const reason = await renderPDFBytes(input, { ...options, maxPages: 2 }).catch(
      (thrown: unknown) => thrown,
    );
    expect(reason).toBeInstanceOf(PDFSmithError);
    expect((reason as PDFSmithError).code).toBe('page-limit');
    expect((reason as Error).message).toContain(
      'The file needs more than 2 pages, and the option `maxPages` is 2.',
    );
    for (const maxPages of [0, 1.5, 100_001, '3' as never]) {
      // eslint-disable-next-line no-await-in-loop
      const wrong = await renderPDFBytes(input, { maxPages }).catch((thrown: unknown) => thrown);
      expect((wrong as Error).message).toContain('The option `maxPages` is not a whole number');
    }
  });

  it('gives a report entry for a link to an anchor that the document does not have', async () => {
    const entries: PDFReportEntry[] = [];
    const file = await readPDF(
      await renderPDFBytes(
        {
          blocks: [
            { kind: 'paragraph', anchors: ['top'], content: 'Start' },
            {
              kind: 'paragraph',
              content: [
                { kind: 'link', anchor: 'top', content: 'up' },
                ' ',
                { kind: 'link', anchor: 'gone', content: 'lost' },
                ' ',
                { kind: 'link', anchor: 'gone', content: 'again' },
                ' ',
                { kind: 'link', anchor: 'none', url: 'https://example.com/', content: 'out' },
                ' ',
                { kind: 'link', anchor: 'note', content: 'note' },
              ],
            },
          ],
          notes: [{ blocks: [{ kind: 'paragraph', anchors: ['note'], content: 'A note' }] }],
        },
        { onReport: (entry) => entries.push(entry) },
      ),
    );
    // One entry for each name. A link with an address needs no anchor. A note has no anchor.
    expect(entries).toEqual([
      { reason: 'anchor', anchor: 'gone' },
      { reason: 'anchor', anchor: 'note' },
    ]);
    expect(pageText(file.pages[0])).toContain('lost');
    expect(file.pages[0].links.length).toBe(2);
  });
});

describe('the report', () => {
  it('gets a character that no font has, a missing font, and an image without a file', async () => {
    const entries: PDFReportEntry[] = [];
    const errors: string[] = [];
    await renderPDFBytes(
      {
        blocks: [paragraph('א'), paragraph([run('Other', { family: 'Missing' })]), image],
        images: ['https://example.com/chart.png'],
      },
      {
        resolveImage: () => Promise.resolve(null),
        onImageError: (src, error) => errors.push(`${src}: ${(error as Error).message}`),
        onReport: (entry) => entries.push(entry),
      },
    );
    expect(entries).toEqual([
      { reason: 'image', src: 'https://example.com/chart.png' },
      { reason: 'font', family: 'Missing', weight: 'normal', style: 'normal' },
      { reason: 'glyph', character: 'א' },
    ]);
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain('https://example.com/chart.png: pdfsmith: The render got no image');
  });
});

describe('the images', () => {
  it('loads each address one time and draws the image with its alternative text', async () => {
    const png = await makePNG(4, 2, { color: 'rgb' });
    const calls: string[] = [];
    const file = await read(
      { blocks: [image, image], images: ['a.png'] },
      {
        resolveImage: (src) => {
          calls.push(src);
          return Promise.resolve(png);
        },
      },
    );
    expect(calls).toEqual(['a.png']);
    const drawn = file.pages[0].images;
    expect(drawn.length).toBe(2);
    expect(drawn[0].object).toBe(drawn[1].object);
    expect([drawn[0].pixelWidth, drawn[0].pixelHeight]).toEqual([4, 2]);
    const figures = flattenElements(file.structure!).filter(
      ({ element }) => element.type === 'Figure',
    );
    expect(figures.map(({ element }) => element.alt)).toEqual(['A chart', 'A chart']);
  });

  it('gives bytes that are not an image the error, and the alternative text in a frame', async () => {
    const calls: string[] = [];
    const file = await read(
      { blocks: [image], images: ['broken.png'] },
      {
        resolveImage: () => Promise.resolve(new Uint8Array([1, 2, 3])),
        onImageError: (src) => calls.push(`error ${src}`),
        onReport: (entry) => calls.push(`report ${entry.reason}`),
      },
    );
    expect(calls).toEqual(['error broken.png', 'report image']);
    expect(file.pages[0].images).toEqual([]);
    expect(pageText(file.pages[0])).toBe('A chart');
  });
});

describe('the signal', () => {
  it('rejects with the reason of the signal, before and in the render', async () => {
    const reason = new Error('Stopped');
    const before = new AbortController();
    before.abort(reason);
    await expect(
      renderPDFBytes({ blocks: [paragraph('Text')] }, { signal: before.signal }),
    ).rejects.toBe(reason);
    const during = new AbortController();
    const done = renderPDFBytes(
      { blocks: Array.from({ length: 2000 }, () => paragraph('Text of a paragraph')) },
      { signal: during.signal },
    );
    during.abort(reason);
    await expect(done).rejects.toBe(reason);
  });
});

describe('the fonts', () => {
  it('rejects for an item with bytes that are not a font file', async () => {
    const done = renderPDFBytes(
      { blocks: [paragraph('Text')] },
      { fonts: [{ family: 'Broken', data: new Uint8Array([0, 1, 2, 3]) }] },
    );
    await expect(done).rejects.toBeInstanceOf(PDFSmithError);
    await expect(done).rejects.toThrow('pdfsmith: The font file of the family "Broken"');
  });
});

describe('the reader of the tests', () => {
  it('gives a clear error for bytes that are not a PDF file', async () => {
    for (const bytes of [new Uint8Array(0), new TextEncoder().encode('<html></html>')]) {
      // eslint-disable-next-line no-await-in-loop
      const reason = await readPDF(bytes).catch((thrown: unknown) => thrown);
      expect(reason).toBeInstanceOf(Error);
      expect(reason).toMatchObject({ name: 'PDFSmithError', code: 'invalid-file' });
      expect((reason as Error).message).toContain('is not the bytes of a PDF file');
    }
  });

  it('reads the superscript number of a note reference above the line', async () => {
    const file = await readPDF(
      await renderPDFBytes({
        blocks: [{ kind: 'paragraph', content: ['Text', { kind: 'noteRef', note: 0 }] }],
        notes: [{ label: '*', blocks: ['A note'] }],
      }),
    );
    const items = file.pages[0].texts;
    const text = items.find((item) => item.text.startsWith('Text'))!;
    const star = items.filter((item) => item.text === '*');
    // The reference and the label of the note.
    expect(star.length).toBe(2);
    expect(star[0].size).toBeLessThan(text.size);
    expect(star[0].y).toBeLessThan(text.y);
  });
});
