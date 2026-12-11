/**
 * The option `conformance`: the identifier of PDF/UA-1 in the file, and the checks of the input
 * that the render does for the claim. The validator veraPDF checks the files of the script
 * `scripts/validatePDFUA.mjs`, which needs Java.
 */
import { describe, expect, it } from 'vitest';
import { PDFSmithError, checkRenderOptions, renderPDFBytes } from './index';
import type { PDFRenderInput, PDFRenderOptions } from './index';
import { makePNG, readPDF } from './testing/index';

const UA: PDFRenderOptions = { conformance: 'pdf-ua-1' };

async function messageOf(input: PDFRenderInput, options: PDFRenderOptions = UA): Promise<string> {
  try {
    await renderPDFBytes(input, { resolveImage: () => makePNG(2, 2), ...options });
  } catch (error) {
    expect(error).toBeInstanceOf(PDFSmithError);
    return (error as Error).message;
  }
  return 'no error';
}

describe('the option conformance', () => {
  it('writes the identifier of PDF/UA-1 only with the option', async () => {
    const input: PDFRenderInput = {
      title: 'A picture',
      blocks: [{ kind: 'image', src: 'a.png', alt: 'A chart' }],
    };
    const resolveImage = () => makePNG(2, 2);
    const plain = await readPDF(await renderPDFBytes(input, { resolveImage }));
    expect(plain.pdfUA).toBe(null);
    const file = await readPDF(await renderPDFBytes(input, { ...UA, resolveImage }));
    expect(file.pdfUA).toBe(1);
    expect(file.marked).toBe(true);
    expect(file.title).toBe('A picture');
    expect(file.displayDocTitle).toBe(true);
    expect(file.fonts).toEqual([]);
  });

  it('throws for a name that is not a standard of the render', () => {
    for (const conformance of ['pdf-ua-2', 'PDF/UA', '', 1, null, true]) {
      expect(() => checkRenderOptions({ conformance: conformance as never })).toThrow(
        'pdfsmith: The option `conformance` is not the name of a standard that the render knows.',
      );
    }
    expect(() => checkRenderOptions({ conformance: undefined })).not.toThrow();
  });

  it('throws for an input without a title', async () => {
    expect(await messageOf({ blocks: [] })).toBe(
      'pdfsmith: The option `conformance` is "pdf-ua-1", but the input has no title. ' +
        'A file of PDF/UA-1 must have a title, which a reader shows in place of the file name. ' +
        'Give the field `title` of the input.',
    );
    expect(await messageOf({ title: ' \u0000 ', blocks: [] })).toContain('has no title');
  });

  it('throws for an image without an alternative text, and takes an empty text', async () => {
    expect(
      await messageOf({
        title: 'T',
        blocks: [
          { kind: 'image', src: 'a.png', alt: '' },
          { kind: 'figure', blocks: [{ kind: 'image', src: 'https://example.com/b.png' }] },
        ],
      }),
    ).toBe(
      'pdfsmith: The option `conformance` is "pdf-ua-1", but the image "https://example.com/b.png" has no alternative text. ' +
        'A screen reader cannot tell the content of the image. ' +
        'Give the field `alt` of the image, or an empty text for an image that only decorates the page.',
    );
    expect(
      await messageOf({ title: 'T', blocks: [{ kind: 'image', src: 'a.png', alt: '' }] }),
    ).toBe('no error');
  });

  it('throws for a heading that skips a level', async () => {
    expect(
      await messageOf({
        title: 'T',
        blocks: [{ kind: 'heading', level: 2, content: ' The\nstart ' }],
      }),
    ).toBe(
      'pdfsmith: The option `conformance` is "pdf-ua-1", but the first heading "The start" has the level 2. ' +
        'A file of PDF/UA-1 starts its headings at level 1, or a screen reader gives a wrong outline. ' +
        'Give the first heading the level 1.',
    );
    expect(
      await messageOf({
        title: 'T',
        blocks: [
          { kind: 'heading', content: 'One' },
          { kind: 'heading', level: 2, content: 'Two' },
          { kind: 'heading', content: 'One again' },
          { kind: 'heading', level: 3, content: 'x'.repeat(300) },
        ],
      }),
    ).toBe(
      `pdfsmith: The option \`conformance\` is "pdf-ua-1", but the heading "${'x'.repeat(100)}" has the level 3 after a heading of level 1. ` +
        'A file of PDF/UA-1 does not skip a heading level, or a screen reader gives a wrong outline. ' +
        'Give the heading the level 2 at most.',
    );
  });

  it('throws for text in a standard font, which is not a part of the file', async () => {
    expect(
      await messageOf({
        title: 'T',
        blocks: ['Text', { kind: 'paragraph', content: [{ text: 'bold', bold: true }] }],
      }),
    ).toBe(
      'pdfsmith: The option `conformance` is "pdf-ua-1", but the file uses the standard font Helvetica, Helvetica-Bold, which is not a part of the file. ' +
        'A file of PDF/UA-1 holds each of its fonts, so each reader shows the same text. ' +
        'Pass the font files with the option `fonts`. The option `font` names the family of the text, ' +
        'and the option `codeFont` names the family of code.',
    );
  });

  it('does the checks of the input before the load of an image', async () => {
    let calls = 0;
    const message = await messageOf(
      { blocks: [{ kind: 'image', src: 'a.png', alt: 'A' }] },
      {
        ...UA,
        resolveImage: () => {
          calls += 1;
          return makePNG(2, 2);
        },
      },
    );
    expect(message).toContain('has no title');
    expect(calls).toBe(0);
  });
});

describe('the report of a heading that skips a level', () => {
  const entriesOf = async (input: PDFRenderInput) => {
    const entries: unknown[] = [];
    await renderPDFBytes(input, { onReport: (entry) => entries.push(entry) });
    return entries;
  };

  it('gives one entry for each heading that is more than one level deeper', async () => {
    expect(
      await entriesOf({
        blocks: [
          { kind: 'heading', level: 2, content: 'Start' },
          { kind: 'heading', level: 3, content: 'Deeper by one' },
          { kind: 'heading', level: 1, content: 'Up' },
          {
            kind: 'heading',
            level: 4,
            content: ['Too ', { kind: 'link', url: 'https://example.com', content: 'deep' }],
          },
          { kind: 'heading', level: 4, content: 'The same level' },
          { kind: 'heading', level: 6, content: '' },
        ],
      }),
    ).toEqual([
      { reason: 'heading', level: 2, previous: 0, text: 'Start' },
      { reason: 'heading', level: 4, previous: 1, text: 'Too deep' },
      { reason: 'heading', level: 6, previous: 4, text: '' },
    ]);
  });

  it('reads the headings in the order of the file: cells, items, boxes, and notes', async () => {
    expect(
      await entriesOf({
        notes: [{ blocks: [{ kind: 'heading', level: 3, content: 'In the note' }] }],
        blocks: [
          { kind: 'heading', content: 'One' },
          {
            kind: 'table',
            rows: [[{ blocks: [{ kind: 'heading', level: 2, content: 'Cell' }] }, 'B']],
          },
          { kind: 'paragraph', content: ['Text', { kind: 'noteRef', note: 0 }] },
          { kind: 'list', items: [{ blocks: [{ kind: 'heading', level: 4, content: 'Item' }] }] },
          { kind: 'quote', blocks: [{ kind: 'heading', level: 6, content: 'Quote' }] },
          { kind: 'paragraph', content: [{ kind: 'noteRef', note: 0 }] },
          { kind: 'heading', level: 5, content: 'After' },
        ],
      }),
    ).toEqual([{ reason: 'heading', level: 6, previous: 4, text: 'Quote' }]);
  });

  it('gives no entry for a document with its headings in order, or without a heading', async () => {
    expect(await entriesOf({ blocks: ['Text'] })).toEqual([]);
    expect(
      await entriesOf({
        blocks: [
          { kind: 'heading', content: 'One' },
          { kind: 'heading', level: 2, content: 'Two' },
          { kind: 'heading', level: 3, content: 'Three' },
          { kind: 'heading', level: 2, content: 'Two' },
        ],
      }),
    ).toEqual([]);
  });
});
