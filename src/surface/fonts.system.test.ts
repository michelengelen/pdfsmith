/**
 * The surface with the font files of the system: the shaping of Arabic
 * text and the feature `vert`. The test reads the files with the file system of Node and skips
 * when a file does not exist. The repository has no font file.
 */
import { describe, expect, it } from 'vitest';
import { create } from 'fontkit';
import type { FontkitFont } from 'fontkit';
import { isNodeProject } from '../../test/environment';
import type { PDFFontFace } from '../tree/types';
import { renderPDFBytes } from '../render';
import { flattenElements, readPDF } from '../testing/index';
import { PDFSurface, openFont, shapingFont } from './surface';

const ARIAL = '/System/Library/Fonts/Supplemental/Arial.ttf';
const SONGTI = '/System/Library/Fonts/Supplemental/Songti.ttc';

/** Reads a file of the system, or returns `null` outside Node or without the file. */
async function readFont(path: string): Promise<Uint8Array | null> {
  if (!isNodeProject) {
    return null;
  }
  const fs = (await import(/* @vite-ignore */ 'node:fs')) as {
    existsSync(file: string): boolean;
    readFileSync(file: string): Uint8Array;
  };
  return fs.existsSync(path) ? new Uint8Array(fs.readFileSync(path)) : null;
}

const arial = await readFont(ARIAL);
const songti = await readFont(SONGTI);

// Arabic: "bayt" (three letters that join).
const BAYT = 'بيت';

describe.runIf(arial !== null)('the surface with a font file of the system', () => {
  it('joins the letters of an Arabic word: the measure of the word is not the sum of its letters', () => {
    const face: PDFFontFace = {
      family: 'Arial',
      bold: false,
      italic: false,
      standard: null,
      data: arial,
    };
    const font = openFont(arial!)!;
    const surface = new PDFSurface(
      {
        title: null,
        lang: 'ar',
        page: { width: 200, height: 200, margin: { top: 10, right: 10, bottom: 10, left: 10 } },
        fonts: { faces: [face], textFamily: 'Arial', codeFamily: 'Arial', fallback: [] },
        blocks: [],
        images: [],
        notes: [],
        direction: 'rtl',
      },
      new Map([[face, font]]),
    );
    const { measurer } = surface;
    const joined = measurer.width(0, BAYT, 100, true);
    const alone = Array.from(BAYT).reduce(
      (sum, letter) => sum + measurer.width(0, letter, 100, true),
      0,
    );
    expect(Math.abs(joined - alone)).toBeGreaterThan(1);
  });

  it('puts each font into the file when the text and the code have a font file', async () => {
    const input = {
      blocks: ['Text with ', { kind: 'code' as const, content: 'let a = 1;' }, 'and more.'],
    };
    const fonts = [{ family: 'Arial', data: arial! }];
    const standard = await readPDF(await renderPDFBytes(input, { fonts }));
    expect(standard.fonts.some((font) => !font.embedded && font.name === 'Courier')).toBe(true);
    const all = await readPDF(await renderPDFBytes(input, { fonts, codeFont: 'Arial' }));
    expect(all.fonts.length).toBeGreaterThan(0);
    expect(all.fonts.every((font) => font.embedded)).toBe(true);
  });

  it('draws a box, and never the missing glyph of the font, for a character without a glyph', async () => {
    const entries: unknown[] = [];
    const file = await readPDF(
      await renderPDFBytes(
        {
          blocks: [
            'A\u4E2D\u{1F600}B',
            { kind: 'list', items: [{ marker: { kind: 'text', text: '\u4E2D' }, blocks: ['C'] }] },
          ],
        },
        { fonts: [{ family: 'Arial', data: arial! }], onReport: (entry) => entries.push(entry) },
      ),
    );
    expect(entries).toEqual([
      { reason: 'glyph', character: '\u4E2D' },
      { reason: 'glyph', character: '\u{1F600}' },
    ]);
    // The glyphs of the page are the glyphs of the text that the font has.
    const drawn = file.pages[0].texts.map((item) => item.text).join('');
    expect(drawn).toBe('ABC');
    // A reader of the file gets the characters from the text of the boxes and of the label.
    const elements = flattenElements(file.structure!).map(({ element }) => element);
    expect(elements.find((element) => element.type === 'P')!.text).toBe('A\u4E2D\u{1F600}B');
    expect(
      elements.some((element) => element.type === 'Lbl' && element.actualText === '\u4E2D'),
    ).toBe(true);
  });

  it('makes a file of PDF/UA-1 when each text has a font file', async () => {
    const input = {
      title: 'A document',
      blocks: [
        { kind: 'heading' as const, content: 'A document' },
        'Text with ',
        { kind: 'code' as const, content: 'let a = 1;' },
      ],
    };
    const fonts = [{ family: 'Arial', data: arial! }];
    await expect(renderPDFBytes(input, { fonts, conformance: 'pdf-ua-1' })).rejects.toThrow(
      'the file uses the standard font Courier, which is not a part of the file',
    );
    const file = await readPDF(
      await renderPDFBytes(input, { fonts, codeFont: 'Arial', conformance: 'pdf-ua-1' }),
    );
    expect(file.pdfUA).toBe(1);
    expect(file.fonts.length).toBeGreaterThan(0);
    expect(file.fonts.every((font) => font.embedded)).toBe(true);
  });

  it.runIf(songti !== null)(
    'keeps the punctuation of Chinese text in its horizontal form (the feature vert is off)',
    () => {
      const collection = create(songti!) as { readonly fonts?: readonly FontkitFont[] };
      const font = collection.fonts!.find((face) => face.postscriptName === 'STSongti-SC-Regular')!;
      const text = '，。：';
      const cmap = Array.from(text).map(
        (char) =>
          (
            font as unknown as { glyphForCodePoint(code: number): { id: number } }
          ).glyphForCodePoint(char.codePointAt(0)!).id,
      );
      const ids = (run: unknown) =>
        (run as { glyphs: { id: number }[] }).glyphs.map((glyph) => glyph.id);
      // `fontkit` 3.0 gives the vertical forms in horizontal text.
      expect(ids(font.layout(text))).not.toEqual(cmap);
      // The font of the surface turns the feature off, for the measure and for the draw.
      expect(ids(shapingFont(font, () => false).layout(text))).toEqual(cmap);
    },
  );
});
