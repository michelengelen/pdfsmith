/**
 * The options and the input of a render: the checks, and the default of each one. Each wrong
 * value gives a `PDFSmithError` before the render starts its work.
 */
import { PDFSmithError } from './PDFSmithError';
import { readDocument, wellFormedText } from './document';
import { STANDARD_CODE_FAMILY } from './fonts';
import type {
  PDFBlockInput,
  PDFBlockStyleInput,
  PDFNoteInput,
  PDFSkippedHeading,
} from './document';
import type { PDFImageContext, PDFImageResult } from './images';
import type { PDFBlock, PDFBox, PDFDirection, PDFFontFace, PDFNote } from './tree/types';

/** A font file for a render. */
export interface PDFFont {
  /** The name of the family. A run with this family gets the font. */
  readonly family: string;
  /**
   * The weight of the font.
   * @default 'normal'
   */
  readonly weight?: 'normal' | 'bold' | undefined;
  /**
   * The style of the font.
   * @default 'normal'
   */
  readonly style?: 'normal' | 'italic' | undefined;
  /** The bytes of a TrueType or OpenType file. The file gets a subset of the font. */
  readonly data: Uint8Array | ArrayBuffer;
}

/** The size of a page in points (1/72 inch). */
export interface PDFPageSize {
  readonly width: number;
  readonly height: number;
}

/** The page that the functions `header` and `footer` get. */
export interface PDFPageInfo {
  /** The number of the page, from 1. */
  readonly pageNumber: number;
  /** The number of pages of the file. */
  readonly pageCount: number;
  /**
   * The headings of the section at the top of the page, the heading of the highest level first.
   * A heading that starts lower on the page is not in the list. Use it for a running header,
   * for example `headings[0] ?? ''`.
   */
  readonly headings: readonly string[];
}

/** The page that the function `footer` gets. The same type as `PDFPageInfo`. */
export type PDFFooterPage = PDFPageInfo;

/** The text of a header or a footer at its three places. Each part is one line without a wrap. */
export interface PDFMarginParts {
  /** The text at the start edge: the left edge of a document from left to right. */
  readonly start?: string | null | undefined;
  /** The text in the middle. */
  readonly center?: string | null | undefined;
  /** The text at the end edge: the right edge of a document from left to right. */
  readonly end?: string | null | undefined;
}

/** The header or the footer of a page: a text in the middle, the three parts, or nothing. */
export type PDFMarginText = string | PDFMarginParts | null | undefined;

/** One case of content that the render changed or dropped. */
export type PDFReportEntry =
  | {
      /** A character that no font has. The file shows a box in its place. */
      readonly reason: 'glyph';
      /** The character. */
      readonly character: string;
    }
  | {
      /**
       * A font that the render does not have: a family that is not in the option `fonts`, or a
       * weight or a style that the family does not have. The text takes another font.
       */
      readonly reason: 'font';
      /** The name of the family. */
      readonly family: string;
      /** The weight of the text. */
      readonly weight: 'normal' | 'bold';
      /** The style of the text. */
      readonly style: 'normal' | 'italic';
    }
  | {
      /**
       * An image that the file cannot show: the file did not load, or it is not a PNG or JPEG
       * file within the limits. The file shows the alternative text in a frame.
       */
      readonly reason: 'image';
      /** The address of the image. */
      readonly src: string;
    }
  | {
      /**
       * An image without an alternative text. A screen reader cannot tell its content. Give the
       * image a text, or an empty text for an image that only decorates the page.
       */
      readonly reason: 'alt';
      /** The address of the image. */
      readonly src: string;
    }
  | {
      /**
       * A heading that skips a level, for example a heading of level 3 after a heading of level 1,
       * or a first heading that is not of level 1. A screen reader gives a wrong outline of the
       * document. Give the heading a level that is one deeper than the heading before it at most.
       */
      readonly reason: 'heading';
      /** The level of the heading. */
      readonly level: number;
      /** The level of the heading before it, or 0 for the first heading. */
      readonly previous: number;
      /** The start of the text of the heading. */
      readonly text: string;
    }
  | {
      /**
       * A link to an anchor that the document does not have. The text stays, without a link.
       * Give a block or a part of a text the anchor, or correct the name.
       */
      readonly reason: 'anchor';
      /** The name of the anchor. */
      readonly anchor: string;
    };

/** The content of a PDF file for `renderPDF`: a layout tree of plain data. */
export interface PDFRenderInput {
  /** The title of the document. A reader of PDF shows it in place of the name of the file. */
  readonly title?: string | null | undefined;
  /** The author of the document, for the properties of the file. */
  readonly author?: string | null | undefined;
  /** The subject of the document, for the properties of the file. */
  readonly subject?: string | null | undefined;
  /** The keywords of the document, for the properties of the file: a list, or one text. */
  readonly keywords?: readonly string[] | string | null | undefined;
  /**
   * The language of the document, as a language tag such as `en` or `de-CH`. A screen reader
   * reads the text in this language.
   * @default 'en'
   */
  readonly lang?: string | undefined;
  /**
   * The direction of the document: the default direction of each block, of the header, of the
   * footer, and of the notes. A block can have its own direction.
   * @default 'ltr'
   */
  readonly direction?: PDFDirection | undefined;
  /** The blocks of the document. A text is a paragraph. */
  readonly blocks: readonly PDFBlockInput[];
  /** The footnotes, in the order of their references. */
  readonly notes?: readonly PDFNoteInput[] | undefined;
  /**
   * The look of the text of the document: the font size, the line height, the alignment, and the
   * space below a paragraph. Each block takes it for the fields that it does not have.
   * @default { size: 11, lineHeight: 1.4, spaceAfter: 8 }
   */
  readonly style?: PDFBlockStyleInput | undefined;
  /**
   * The address of each image. An image block names its image by the index in this list. The
   * option `resolveImage` gives the file of each address.
   */
  readonly images?: readonly string[] | undefined;
}

/** The options of `renderPDF`. */
export interface PDFRenderOptions {
  /**
   * The size of the page: A4, US Letter, or a width and a height in points. Each side is from 72
   * to 14,400 points.
   * @default 'a4'
   */
  readonly pageSize?: 'a4' | 'letter' | PDFPageSize | undefined;
  /**
   * The margins of the page: one to four CSS lengths in the order of the CSS property `margin`,
   * for example `'20mm'` or `'1in 0.75in'`. The units are `mm`, `cm`, `in`, `pt`, `pc`, and `px`.
   * The footer is in the bottom margin.
   * @default '1in'
   */
  readonly margin?: string | undefined;
  /**
   * The font files of the text. The first family is the font of the text. A character that the
   * font of its run does not have takes the first family of the list that has it. Without fonts,
   * the file uses the standard fonts of PDF, which have only the characters of Western European
   * languages.
   */
  readonly fonts?: readonly PDFFont[] | undefined;
  /**
   * The font family of a run without a family. A family that the render does not have gives a
   * report entry.
   * @default the first family of `fonts`, or 'Helvetica'
   */
  readonly font?: string | undefined;
  /**
   * The font family of code: a run with `code`, and the text of a code block. Without it, code has
   * the standard font Courier, which is not a part of the file. Pass a family of `fonts` for a file
   * that has each of its fonts.
   * @default 'Courier'
   */
  readonly codeFont?: string | undefined;
  /**
   * The standard that the file claims. With `'pdf-ua-1'`, the file gets the identifier of
   * PDF/UA-1 (ISO 14289-1). The render then throws a `PDFSmithError` for an input that breaks a
   * rule that it can check: an input without a title, an image without the field `alt`, a heading
   * that skips a level, and a text in a standard font, which is not a part of the file.
   *
   * The render cannot check the sense of the content: the alternative texts, the heading levels,
   * and the header cells must tell the truth about the document. The claim is yours.
   * @default No claim.
   */
  readonly conformance?: 'pdf-ua-1' | undefined;
  /**
   * Gives the file of the `src` of an image: a `Blob`, an `ArrayBuffer`, or a `Uint8Array`. The
   * value `null`, a rejection, and a file that is not PNG or JPEG skip the image. The file then
   * gets the alternative text of the image in a frame, and the render calls `onImageError` and
   * gives a report entry.
   *
   * The render calls the function one time for each `src`, with four calls at the same time at
   * most. The second argument has the `signal` of the render, or `undefined`: pass it to the
   * request, so the request stops with the render. The render loads 500 images at most, 20 MB and
   * 25,000,000 pixels at most for one image, and 200 MB at most for all images.
   *
   * In a browser, the default is `fetch` without a referrer. A request to another origin needs the
   * CORS headers of that server. Outside a browser (no global `location`), the default reads only
   * a `data:` URL and skips each other image. Pass a function that loads only the images of the
   * hosts that you accept.
   */
  readonly resolveImage?:
    | ((src: string, context: PDFImageContext) => PDFImageResult | Promise<PDFImageResult>)
    | undefined;
  /** Called one time for each `src` of an image that the render skips, with the reason. */
  readonly onImageError?: ((src: string, error: unknown) => void) | undefined;
  /**
   * Returns the header of a page, in the top margin: a text for the middle, or the parts `start`,
   * `center`, and `end`. `null` gives no header on that page. The header is not a part of the
   * content for a screen reader.
   */
  readonly header?: ((page: PDFPageInfo) => PDFMarginText) | undefined;
  /** Returns the footer of a page, in the bottom margin. It has the same values as `header`. */
  readonly footer?: ((page: PDFPageInfo) => PDFMarginText) | undefined;
  /**
   * The most pages of the file, from 1 to 100,000. The render stops with a `PDFSmithError` when
   * the layout needs more. No limit by default. A server that renders the input of a client sets
   * it, with a `signal` that has a time limit.
   */
  readonly maxPages?: number | undefined;
  /**
   * Called one time for each case of content that the render changed or dropped, or that a reader
   * of the file needs: a character that no font has, a font that the render does not have, an
   * image that the file cannot show, an image without an alternative text, a heading that skips a
   * level, and a link to an anchor that the document does not have. Each distinct value gives one
   * call.
   */
  readonly onReport?: ((entry: PDFReportEntry) => void) | undefined;
  /** Stops the render. The promise then rejects with the reason of the signal. */
  readonly signal?: AbortSignal | undefined;
}

/** The options of a render after the checks, with the default of each one. */
export interface PDFSettings {
  readonly width: number;
  readonly height: number;
  readonly margin: PDFBox;
  /** The faces of the option `fonts`. */
  readonly fonts: readonly PDFFontFace[];
  readonly font: string | null;
  readonly codeFont: string | null;
  readonly conformance: 'pdf-ua-1' | null;
  readonly resolveImage:
    | ((src: string, context: PDFImageContext) => PDFImageResult | Promise<PDFImageResult>)
    | undefined;
  readonly onImageError: ((src: string, error: unknown) => void) | undefined;
  readonly header: ((page: PDFPageInfo) => PDFMarginText) | undefined;
  readonly footer: ((page: PDFPageInfo) => PDFMarginText) | undefined;
  /** The most pages of the file, or `Infinity`. */
  readonly maxPages: number;
  readonly onReport: ((entry: PDFReportEntry) => void) | undefined;
  readonly signal: AbortSignal | undefined;
}

/** The input of a render after the checks, with the default of each field. */
export interface PDFDocumentSettings {
  readonly title: string | null;
  readonly author: string | null;
  readonly subject: string | null;
  readonly keywords: string | null;
  readonly lang: string;
  readonly direction: PDFDirection;
  readonly blocks: readonly PDFBlock[];
  readonly notes: readonly PDFNote[];
  readonly images: readonly string[];
  /** The address of each image without an alternative text, one time. */
  readonly withoutAlt: readonly string[];
  /** Each heading that skips a level, in the order of the document. */
  readonly skippedHeadings: readonly PDFSkippedHeading[];
  /** The name of each anchor that a link names and the document does not have, one time. */
  readonly missingAnchors: readonly string[];
}

/** The most pages that the option `maxPages` accepts. */
const MAX_PAGES = 100_000;

/** The width and the height of each page size in points. */
const PAGE_SIZES = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
};

/** The smallest and the largest side of a page in points. A reader of PDF has the same limit. */
const MIN_SIDE = 72;
const MAX_SIDE = 14400;

const DEFAULT_MARGIN = '1in';

// One to four lengths, in the form of the CSS property `margin`.
const MARGIN =
  /^(?:0|(?:\d*\.)?\d+(?:mm|cm|in|pt|pc|px))(?: (?:0|(?:\d*\.)?\d+(?:mm|cm|in|pt|pc|px))){0,3}$/;

const LENGTH = /^((?:\d*\.)?\d+)(mm|cm|in|pt|pc|px)?$/;

/** Points for one unit of a length. */
const POINTS: ReadonlyMap<string, number> = new Map([
  ['mm', 72 / 25.4],
  ['cm', 72 / 2.54],
  ['in', 72],
  ['pt', 1],
  ['pc', 12],
  ['px', 0.75],
]);

/** The smallest width and height of the body of a page in points. */
const MIN_BODY = 72;

/** The most font files of one render. */
const MAX_FONTS = 64;

const FAMILY_NAME = /^[\p{L}\p{N}_-]+(?: [\p{L}\p{N}_-]+)*$/u;

// eslint-disable-next-line no-control-regex -- The title must not have control characters.
const CONTROL = /[\u0000-\u001F\u007F-\u009F]/g;

const MAX_TITLE = 1000;

/** A language tag: letters, digits, and hyphens, as in BCP 47. */
const LANGUAGE = /^[a-z]{1,8}(?:-[\da-z]{1,8})*$/i;

/** `true` for a value with the members of an `AbortSignal`. */
function isSignal(value: unknown): value is AbortSignal {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as AbortSignal).aborted === 'boolean' &&
    typeof (value as AbortSignal).addEventListener === 'function'
  );
}

/** The four margins in points, in the order top, right, bottom, left. */
function marginsOf(value: string): PDFBox {
  const points = value.split(' ').map((length) => {
    const match = LENGTH.exec(length)!;
    return Number(match[1]) * (match[2] === undefined ? 0 : POINTS.get(match[2])!);
  });
  const [top, right = top, bottom = top, left = right] = points;
  return { top, right, bottom, left };
}

function pageSizeOf(value: unknown): PDFPageSize {
  if (value === undefined || value === 'a4') {
    return PAGE_SIZES.a4;
  }
  if (value === 'letter') {
    return PAGE_SIZES.letter;
  }
  const size = value as Partial<PDFPageSize> | null;
  const side = (length: unknown): length is number =>
    typeof length === 'number' && length >= MIN_SIDE && length <= MAX_SIDE;
  if (typeof size !== 'object' || size === null || !side(size.width) || !side(size.height)) {
    throw new PDFSmithError(
      'The option `pageSize` is not "a4", "letter", or a width and a height from 72 to 14,400 points. ' +
        'The render cannot make a page of another size. ' +
        'Pass "a4", "letter", or an object such as `{ width: 420, height: 595 }`, or remove the option to use A4.',
      'invalid-option',
    );
  }
  return { width: size.width, height: size.height };
}

function fontFaces(fonts: unknown): PDFFontFace[] {
  if (fonts === undefined) {
    return [];
  }
  if (!Array.isArray(fonts) || fonts.length > MAX_FONTS) {
    throw new PDFSmithError(
      'The option `fonts` is not a list of 64 fonts at most. ' +
        'The render reads each item as a font file with its family. ' +
        'Pass a list of objects with `family` and `data`, or remove the option to use the standard fonts.',
      'invalid-option',
    );
  }
  const faces = fonts.map((font: Partial<PDFFont> | null): PDFFontFace => {
    const family = typeof font?.family === 'string' ? font.family.trim() : '';
    const data = font?.data;
    if (
      family.length === 0 ||
      family.length > 100 ||
      !FAMILY_NAME.test(family) ||
      !(data instanceof Uint8Array || data instanceof ArrayBuffer) ||
      (font!.weight !== undefined && font!.weight !== 'normal' && font!.weight !== 'bold') ||
      (font!.style !== undefined && font!.style !== 'normal' && font!.style !== 'italic')
    ) {
      throw new PDFSmithError(
        'An item of the option `fonts` is not a font. ' +
          'Each item needs a family name of letters, digits, spaces, `_`, or `-`, and the bytes of the font file in `data`. ' +
          'The `weight` is "normal" or "bold", and the `style` is "normal" or "italic". ' +
          'Correct the item, or remove it.',
        'invalid-option',
      );
    }
    return {
      family,
      bold: font!.weight === 'bold',
      italic: font!.style === 'italic',
      standard: null,
      data: data instanceof Uint8Array ? data : new Uint8Array(data),
    };
  });
  const keys = new Set<string>();
  for (const face of faces) {
    const key = `${face.family.toLowerCase()} ${face.bold} ${face.italic}`;
    if (keys.has(key)) {
      throw new PDFSmithError(
        'Two items of the option `fonts` have the same family, weight, and style. ' +
          'The render cannot choose one of the two font files for the text. ' +
          'Remove one of the two items, or give it another family, weight, or style.',
        'invalid-option',
      );
    }
    keys.add(key);
  }
  return faces;
}

/** Throws for an option that is not a function. */
function checkFunction(value: unknown, name: string, use: string): void {
  if (value !== undefined && typeof value !== 'function') {
    throw new PDFSmithError(
      `The option \`${name}\` is not a function. ` +
        `The render calls it ${use}. ` +
        'Pass a function, or remove the option.',
      'invalid-option',
    );
  }
}

/** The names of the options. */
const OPTION_KEYS = [
  'pageSize',
  'margin',
  'fonts',
  'font',
  'codeFont',
  'conformance',
  'resolveImage',
  'onImageError',
  'header',
  'footer',
  'maxPages',
  'onReport',
  'signal',
];

/** Checks the options of a render and gives each one its default. */
export function resolveOptions(options: PDFRenderOptions | undefined): PDFSettings {
  if (options !== undefined && (typeof options !== 'object' || options === null)) {
    throw new PDFSmithError(
      'The options of the render are not an object. ' +
        'The render reads each option from its keys. ' +
        'Pass an object, or no second argument.',
      'invalid-option',
    );
  }
  for (const key in options) {
    if (!OPTION_KEYS.includes(key)) {
      throw new PDFSmithError(
        `The render does not know the option \`${key}\`. ` +
          'An option with a wrong name would have no effect on the file. ' +
          `Use one of the names ${OPTION_KEYS.map((name) => `\`${name}\``).join(', ')}, or remove the option.`,
        'invalid-option',
      );
    }
  }
  const { width, height } = pageSizeOf(options?.pageSize);
  const marginValue = options?.margin ?? DEFAULT_MARGIN;
  const margin =
    typeof marginValue === 'string' && marginValue.length <= 100 && MARGIN.test(marginValue)
      ? marginsOf(marginValue)
      : null;
  if (
    margin === null ||
    width - margin.left - margin.right < MIN_BODY ||
    height - margin.top - margin.bottom < MIN_BODY
  ) {
    throw new PDFSmithError(
      'The option `margin` is not a list of CSS lengths that leaves 1 inch for the text. ' +
        'The render needs one to four lengths such as "20mm" or "1in 0.75in", and a text area of 1 inch at least in each direction. ' +
        'Pass such a value, or remove the option to use 1 inch.',
      'invalid-option',
    );
  }
  const header = options?.header;
  checkFunction(header, 'header', 'for each page to get the text of the header');
  const footer = options?.footer;
  checkFunction(footer, 'footer', 'for each page to get the text of the footer');
  const maxPages = options?.maxPages;
  if (
    maxPages !== undefined &&
    (typeof maxPages !== 'number' ||
      !Number.isInteger(maxPages) ||
      maxPages < 1 ||
      maxPages > MAX_PAGES)
  ) {
    throw new PDFSmithError(
      'The option `maxPages` is not a whole number from 1 to 100,000. ' +
        'The render stops when the file needs more pages than this number. ' +
        'Pass such a number, or remove the option for no limit.',
      'invalid-option',
    );
  }
  const onReport = options?.onReport;
  checkFunction(onReport, 'onReport', 'for each case of content that it changed or dropped');
  const resolveImage = options?.resolveImage;
  checkFunction(resolveImage, 'resolveImage', 'to load the file of each image');
  const onImageError = options?.onImageError;
  checkFunction(onImageError, 'onImageError', 'for each image that it skips');
  const signal = options?.signal;
  if (signal !== undefined && !isSignal(signal)) {
    throw new PDFSmithError(
      'The option `signal` is not an `AbortSignal`. ' +
        'The render reads the signal to stop. ' +
        'Pass the `signal` of an `AbortController`, or remove the option.',
      'invalid-option',
    );
  }
  const font = options?.font;
  if (font !== undefined && (typeof font !== 'string' || font.replace(CONTROL, '').trim() === '')) {
    throw new PDFSmithError(
      'The option `font` is not a font name. ' +
        'The render takes the font of the text by this name, so it must be a text that is not empty. ' +
        'Pass the family of an item of the option `fonts`, or remove the option to use the first family.',
      'invalid-option',
    );
  }
  const codeFont = options?.codeFont;
  if (
    codeFont !== undefined &&
    (typeof codeFont !== 'string' || codeFont.replace(CONTROL, '').trim() === '')
  ) {
    throw new PDFSmithError(
      'The option `codeFont` is not a font name. ' +
        'The render takes the font of code by this name, so it must be a text that is not empty. ' +
        'Pass the family of an item of the option `fonts`, or remove the option to use Courier.',
      'invalid-option',
    );
  }
  const conformance = options?.conformance;
  if (conformance !== undefined && conformance !== 'pdf-ua-1') {
    throw new PDFSmithError(
      'The option `conformance` is not the name of a standard that the render knows. ' +
        'The render writes the identifier of the standard into the file, so it must know the name. ' +
        'Pass "pdf-ua-1", or remove the option for a file without a claim.',
      'invalid-option',
    );
  }
  return {
    width,
    height,
    margin,
    conformance: conformance ?? null,
    fonts: fontFaces(options?.fonts),
    font: font === undefined ? null : font.replace(CONTROL, '').trim().slice(0, 100),
    codeFont: codeFont === undefined ? null : codeFont.replace(CONTROL, '').trim().slice(0, 100),
    resolveImage,
    onImageError,
    header,
    footer,
    maxPages: maxPages ?? Infinity,
    onReport,
    signal,
  };
}

/**
 * Checks the options of a render, and throws a `PDFSmithError` for the first wrong one. Use it
 * to check the options before the work that makes the tree. `renderPDF` does the same checks.
 */
export function checkRenderOptions(options?: PDFRenderOptions): void {
  resolveOptions(options);
}

/** The fields of the input. */
const INPUT_KEYS = [
  'title',
  'author',
  'subject',
  'keywords',
  'lang',
  'direction',
  'blocks',
  'notes',
  'images',
  'style',
];

/** A text of the properties of the file: without control characters, 1,000 characters at most. */
function propertyOf(value: unknown): string | null {
  const text = typeof value === 'string' ? value.replace(CONTROL, '').trim() : '';
  // The cut can split a surrogate pair, so the check of the text comes after it.
  return text === '' ? null : wellFormedText(text.slice(0, MAX_TITLE));
}

/** Returns a language tag, or `null`. */
function languageOf(value: unknown): string | null {
  return typeof value === 'string' && value.length <= 35 && LANGUAGE.test(value) ? value : null;
}

/**
 * Checks the fields of the input of a render and gives each one its default. `codeFamily` is the
 * font family of the text of a code block.
 */
export function resolveInput(
  input: PDFRenderInput,
  codeFamily: string = STANDARD_CODE_FAMILY,
): PDFDocumentSettings {
  if (typeof input !== 'object' || input === null || !Array.isArray(input.blocks)) {
    throw new PDFSmithError(
      'The input of the render has no list `blocks`. ' +
        'The render reads the content of the file from the blocks of the layout tree. ' +
        'Pass an object such as `{ blocks: [] }`.',
      'invalid-input',
    );
  }
  const lang = input.lang ?? 'en';
  if (languageOf(lang) === null) {
    throw new PDFSmithError(
      'The field `lang` of the input is not a language tag. ' +
        'The file gives the language to a screen reader, so it must be a tag such as "en" or "de-CH". ' +
        'Pass a language tag, or remove the field to use "en".',
      'invalid-input',
    );
  }
  const direction = input.direction ?? 'ltr';
  if (direction !== 'ltr' && direction !== 'rtl') {
    throw new PDFSmithError(
      'The field `direction` of the input is not "ltr" or "rtl". ' +
        'The footer and the notes get this direction, so it must be one of the two directions. ' +
        'Pass "ltr" or "rtl", or remove the field to use "ltr".',
      'invalid-input',
    );
  }
  const images = input.images ?? [];
  if (!Array.isArray(images) || images.some((src) => typeof src !== 'string')) {
    throw new PDFSmithError(
      'The field `images` of the input is not a list of addresses. ' +
        'The render reads the address of each image from this list. ' +
        'Pass a list of texts, or remove the field.',
      'invalid-input',
    );
  }
  for (const key in input) {
    if (!INPUT_KEYS.includes(key)) {
      throw new PDFSmithError(
        `The input has the field \`${key}\`, which the render does not know. ` +
          'A field with a wrong name would have no effect on the file. ' +
          `Use one of the names ${INPUT_KEYS.map((name) => `\`${name}\``).join(', ')}, or remove the field.`,
        'invalid-input',
      );
    }
  }
  for (const key of ['title', 'author', 'subject'] as const) {
    const value: unknown = input[key];
    if (value !== undefined && value !== null && typeof value !== 'string') {
      throw new PDFSmithError(
        `The field \`${key}\` of the input is not a text. ` +
          'A reader shows this property of the file, so the render cannot use another value. ' +
          'Pass a text, or remove the field.',
        'invalid-input',
      );
    }
  }
  const keywords: unknown = input.keywords;
  if (
    keywords !== undefined &&
    keywords !== null &&
    typeof keywords !== 'string' &&
    !(Array.isArray(keywords) && keywords.every((item) => typeof item === 'string'))
  ) {
    throw new PDFSmithError(
      'The field `keywords` of the input is not a text or a list of texts. ' +
        'The file has the keywords as one of its properties, so the render cannot use another value. ' +
        'Pass a text or a list of texts, or remove the field.',
      'invalid-input',
    );
  }
  // The check of each block, each note, and each value of a style.
  const document = readDocument({
    direction,
    blocks: input.blocks,
    notes: input.notes,
    images,
    style: input.style,
    codeFamily,
  });
  return {
    title: propertyOf(input.title),
    author: propertyOf(input.author),
    subject: propertyOf(input.subject),
    keywords: propertyOf(Array.isArray(keywords) ? keywords.join(', ') : keywords),
    lang,
    direction,
    blocks: document.blocks,
    notes: document.notes,
    images: document.images,
    withoutAlt: document.withoutAlt.map((index) => document.images[index]),
    skippedHeadings: document.skippedHeadings,
    missingAnchors: document.missingAnchors,
  };
}

/**
 * Checks the input of a render, and throws a `PDFSmithError` for the first wrong value. The
 * message has the path of the value, such as `blocks[2].rows[0][1].colSpan`. Use it to check
 * JSON from a source that you do not trust, before the render. `renderPDF` does the same checks.
 */
export function checkRenderInput(input: PDFRenderInput): void {
  resolveInput(input);
}
