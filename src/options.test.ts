/**
 * The checks of the options and of the input of a render: each wrong value gives a
 * `PDFSmithError`, and each missing value gets its default.
 */
import { describe, expect, it } from 'vitest';
import { PDFSmithError, checkRenderOptions, renderPDFBytes } from './index';
import type { PDFRenderInput, PDFRenderOptions } from './index';
import { resolveInput, resolveOptions } from './options';

/** An option object with a value that the types refuse. */
function wrong(options: { readonly [key: string]: unknown }): PDFRenderOptions {
  return options as PDFRenderOptions;
}

describe('the defaults of the options', () => {
  it('gives A4, margins of 1 inch, and no font', () => {
    expect(resolveOptions(undefined)).toEqual({
      width: 595.28,
      height: 841.89,
      margin: { top: 72, right: 72, bottom: 72, left: 72 },
      fonts: [],
      font: null,
      codeFont: null,
      conformance: null,
      resolveImage: undefined,
      onImageError: undefined,
      header: undefined,
      footer: undefined,
      maxPages: Infinity,
      onReport: undefined,
      signal: undefined,
    });
  });

  it('reads one to four margins in each unit, in the order of CSS', () => {
    const marginOf = (margin: string) => resolveOptions({ margin }).margin;
    expect(marginOf('36pt')).toEqual({ top: 36, right: 36, bottom: 36, left: 36 });
    expect(marginOf('1in 0.5in')).toEqual({ top: 72, right: 36, bottom: 72, left: 36 });
    expect(marginOf('1pc 2pc 3pc')).toEqual({ top: 12, right: 24, bottom: 36, left: 24 });
    expect(marginOf('0 96px 0 48px')).toEqual({ top: 0, right: 72, bottom: 0, left: 36 });
    expect(marginOf('25.4mm 2.54cm').top).toBeCloseTo(72, 10);
    expect(marginOf('25.4mm 2.54cm').right).toBeCloseTo(72, 10);
  });

  it('reads the page size by its name and by its sides', () => {
    expect(resolveOptions({ pageSize: 'letter' })).toMatchObject({ width: 612, height: 792 });
    expect(resolveOptions({ pageSize: { width: 300, height: 400 } })).toMatchObject({
      width: 300,
      height: 400,
    });
  });

  it('makes a face of each font, with the bytes of an `ArrayBuffer` as a byte array', () => {
    const data = new Uint8Array([1, 2, 3]);
    const { fonts, font, codeFont } = resolveOptions({
      fonts: [
        { family: ' Body ', data },
        { family: 'Body', weight: 'bold', style: 'italic', data: data.buffer },
      ],
      font: ' Body\u0007 ',
      codeFont: ' Mono ',
    });
    expect(fonts).toEqual([
      { family: 'Body', bold: false, italic: false, standard: null, data },
      { family: 'Body', bold: true, italic: true, standard: null, data },
    ]);
    expect(font).toBe('Body');
    expect(codeFont).toBe('Mono');
  });

  it('gives the text of a code block the family of the option `codeFont`', () => {
    const code = (family?: string) =>
      resolveInput({ blocks: [{ kind: 'code', content: 'x' }] }, family).blocks[0];
    expect(code()).toMatchObject({ content: [{ style: { family: 'Courier', code: false } }] });
    expect(code('Mono')).toMatchObject({ content: [{ style: { family: 'Mono', code: false } }] });
  });
});

describe('a wrong option', () => {
  const data = new Uint8Array(1);
  const cases: readonly (readonly [string, PDFRenderOptions, string])[] = [
    ['pageSize', wrong({ pageSize: 'a5' }), 'The option `pageSize` is not'],
    ['pageSize', { pageSize: { width: 71, height: 400 } }, 'The option `pageSize` is not'],
    ['pageSize', { pageSize: { width: 300, height: 14401 } }, 'The option `pageSize` is not'],
    ['pageSize', wrong({ pageSize: { width: NaN, height: 400 } }), 'The option `pageSize` is not'],
    ['margin', { margin: '1em' }, 'The option `margin` is not'],
    ['margin', { margin: '1in 1in 1in 1in 1in' }, 'The option `margin` is not'],
    ['margin', wrong({ margin: 72 }), 'The option `margin` is not'],
    // The text area is smaller than 1 inch.
    ['margin', { margin: '4in' }, 'The option `margin` is not'],
    ['fonts', wrong({ fonts: {} }), 'The option `fonts` is not a list'],
    [
      'fonts',
      { fonts: Array.from({ length: 65 }, () => ({ family: 'A', data })) },
      'is not a list',
    ],
    ['fonts', wrong({ fonts: [null] }), 'An item of the option `fonts` is not a font'],
    ['fonts', { fonts: [{ family: 'A;B', data }] }, 'An item of the option `fonts` is not a font'],
    ['fonts', wrong({ fonts: [{ family: 'A', data: [1] }] }), 'is not a font'],
    ['fonts', wrong({ fonts: [{ family: 'A', weight: 600, data }] }), 'is not a font'],
    [
      'fonts',
      {
        fonts: [
          { family: 'A', data },
          { family: 'a', data },
        ],
      },
      'have the same family, weight, and style',
    ],
    ['font', { font: ' \u0007 ' }, 'The option `font` is not a font name'],
    ['font', wrong({ font: 1 }), 'The option `font` is not a font name'],
    ['codeFont', { codeFont: ' ' }, 'The option `codeFont` is not a font name'],
    ['codeFont', wrong({ codeFont: [] }), 'The option `codeFont` is not a font name'],
    ['footer', wrong({ footer: 'Page' }), 'The option `footer` is not a function'],
    ['header', wrong({ header: 'Title' }), 'The option `header` is not a function'],
    ['onReport', wrong({ onReport: {} }), 'The option `onReport` is not a function'],
    ['resolveImage', wrong({ resolveImage: 1 }), 'The option `resolveImage` is not a function'],
    ['onImageError', wrong({ onImageError: 1 }), 'The option `onImageError` is not a function'],
    ['signal', wrong({ signal: {} }), 'The option `signal` is not an `AbortSignal`'],
    ['pagesize', wrong({ pagesize: 'a4' }), 'The render does not know the option `pagesize`'],
  ];

  it.each(cases)('throws for the option `%s`', (_name, options, message) => {
    expect(() => checkRenderOptions(options)).toThrow(PDFSmithError);
    expect(() => checkRenderOptions(options)).toThrow(message);
    expect(() => checkRenderOptions(options)).toThrow(
      expect.objectContaining({ code: 'invalid-option' }),
    );
  });

  it('throws for options that are not an object', () => {
    expect(() => checkRenderOptions(wrong('a4' as never))).toThrow('are not an object');
  });

  it('rejects the render before a call of an option', async () => {
    let calls = 0;
    const done = renderPDFBytes(
      { blocks: [], images: ['a.png'] },
      {
        margin: 'wide',
        resolveImage: () => {
          calls += 1;
          return Promise.resolve(null);
        },
        onReport: () => {
          calls += 1;
        },
      },
    );
    await expect(done).rejects.toBeInstanceOf(PDFSmithError);
    expect(calls).toBe(0);
  });
});

describe('the input', () => {
  /** An input with a value that the types refuse. */
  function input(value: { readonly [key: string]: unknown }): PDFRenderInput {
    return value as unknown as PDFRenderInput;
  }

  it('gives each missing field its default', () => {
    expect(resolveInput({ blocks: [] })).toEqual({
      title: null,
      author: null,
      subject: null,
      keywords: null,
      lang: 'en',
      direction: 'ltr',
      blocks: [],
      notes: [],
      images: [],
      withoutAlt: [],
      skippedHeadings: [],
      missingAnchors: [],
    });
  });

  it('removes the control characters of the title, and keeps 1,000 characters', () => {
    expect(resolveInput({ blocks: [], title: ' A\u0000B\u009F ' }).title).toBe('AB');
    expect(resolveInput({ blocks: [], title: '\n' }).title).toBe(null);
    expect(resolveInput({ blocks: [], title: 'a'.repeat(1200) }).title!.length).toBe(1000);
  });

  it.each([
    ['title', { title: 7 }],
    ['author', { author: ['Ada'] }],
    ['subject', { subject: {} }],
    ['keywords', { keywords: ['one', 7] }],
    ['keywords', { keywords: 7 }],
  ])('gives an error for a field %s that is not a text', (name, fields) => {
    expect(() => resolveInput(input({ blocks: [], ...fields }))).toThrow(
      expect.objectContaining({
        code: 'invalid-input',
        message: expect.stringContaining(`\`${name}\``),
      }),
    );
  });

  it.each([
    ['no object', input(null as never), 'has no list `blocks`'],
    ['no blocks', input({}), 'has no list `blocks`'],
    ['a wrong language', input({ blocks: [], lang: 'en_US' }), 'is not a language tag'],
    ['a long language', input({ blocks: [], lang: `en-${'a'.repeat(40)}` }), 'not a language tag'],
    ['a wrong direction', input({ blocks: [], direction: 'auto' }), 'is not "ltr" or "rtl"'],
    [
      'notes that are no list',
      input({ blocks: [], notes: {} }),
      'The value at `notes` of the input is an object, not a list',
    ],
    [
      'images that are no list',
      input({ blocks: [], images: 'a.png' }),
      'is not a list of addresses',
    ],
    ['an image that is no text', input({ blocks: [], images: [1] }), 'is not a list of addresses'],
    [
      'a field with a wrong name',
      input({ blocks: [], block: [] }),
      'has the field `block`, which the render does not know',
    ],
  ])('throws for %s', (_name, value, message) => {
    expect(() => resolveInput(value)).toThrow(PDFSmithError);
    expect(() => resolveInput(value)).toThrow(message);
  });

  it('rejects the render for a wrong field', async () => {
    await expect(renderPDFBytes(input({ blocks: [], lang: '' }))).rejects.toThrow(
      'pdfsmith: The field `lang` of the input is not a language tag.',
    );
  });
});
