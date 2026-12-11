/**
 * A measurer with fixed widths for the layout tests. Each character
 * is `advance` em wide, so a test can compute each position by hand. The measurer counts its work.
 */
import type { PDFFontMetrics, PDFMeasurer } from '../src/layout/measurer';
import type {
  PDFBlock,
  PDFBlockStyle,
  PDFFontFace,
  PDFFontSet,
  PDFInline,
  PDFRunStyle,
  PDFTextRun,
  PDFTree,
} from '../src/tree/types';

export interface FixedMeasurerOptions {
  /** The width of each character in em. */
  readonly advance?: number;
  readonly metrics?: PDFFontMetrics;
  /** Whether a font has a character. The default: each font has each character below U+0250. */
  readonly covers?: (font: number, codePoint: number) => boolean;
}

export class FixedMeasurer implements PDFMeasurer {
  /** The calls of `width`. */
  widthCalls = 0;

  /** The characters of all calls of `width`. */
  measuredChars = 0;

  /** The calls of `hasChar`. */
  charChecks = 0;

  /** The texts of the calls of `width` for a run from right to left. */
  readonly rtlTexts: string[] = [];

  declare readonly advance: number;

  readonly #metrics: PDFFontMetrics;

  readonly #covers: (font: number, codePoint: number) => boolean;

  constructor(options: FixedMeasurerOptions = {}) {
    this.advance = options.advance ?? 0.5;
    this.#metrics = options.metrics ?? { ascent: 0.8, descent: 0.2, lineGap: 0 };
    this.#covers = options.covers ?? ((_font, codePoint) => codePoint < 0x250);
  }

  /** The texts of the calls of `missingWidth`. */
  readonly missingTexts: string[] = [];

  /** The texts of the calls of `width`, when `keepTexts` is `true`. */
  readonly texts: string[] = [];

  keepTexts = false;

  missingWidth(text: string, size: number): number {
    this.missingTexts.push(text);
    return Array.from(text).length * this.advance * size;
  }

  width(_font: number, text: string, size: number, rtl = false): number {
    this.widthCalls += 1;
    if (this.keepTexts) {
      this.texts.push(text);
    }
    if (rtl) {
      this.rtlTexts.push(text);
    }
    let count = 0;
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      // The second unit of a surrogate pair has no width.
      if (code < 0xdc00 || code > 0xdfff) {
        count += 1;
      }
    }
    this.measuredChars += text.length;
    return count * this.advance * size;
  }

  metrics(): PDFFontMetrics {
    return this.#metrics;
  }

  hasChar(font: number, codePoint: number): boolean {
    this.charChecks += 1;
    return this.#covers(font, codePoint);
  }
}

/** The style of a plain run. */
export const PLAIN: PDFRunStyle = {
  family: null,
  size: null,
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  color: null,
  highlight: null,
  code: false,
  verticalAlign: 'baseline',
  lang: null,
};

/** A block style with round numbers: size 10, line height 1.2, no space. */
export const BLOCK: PDFBlockStyle = {
  size: 10,
  lineHeight: 1.2,
  spaceBefore: 0,
  spaceAfter: 0,
  keepWithNext: false,
  align: 'left',
  indent: 0,
  direction: 'ltr',
};

/** Two families of four faces each: `Text` (faces 0 to 3) and `Mono` (faces 4 to 7). */
export const FONTS: PDFFontSet = {
  faces: ['Text', 'Mono'].flatMap((family) =>
    [
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ].map(([bold, italic]): PDFFontFace => ({
      family,
      bold,
      italic,
      standard: 'Helvetica',
      data: null,
    })),
  ),
  textFamily: 'Text',
  codeFamily: 'Mono',
  fallback: [],
};

export function run(text: string, style: Partial<PDFRunStyle> = {}): PDFTextRun {
  return { kind: 'text', text, style: { ...PLAIN, ...style } };
}

export function lineBreak(): PDFInline {
  return { kind: 'break', style: PLAIN };
}

export function paragraph(
  content: readonly PDFInline[] | string,
  style: Partial<PDFBlockStyle> = {},
  anchors: readonly string[] = [],
): PDFBlock {
  return {
    kind: 'paragraph',
    style: { ...BLOCK, ...style },
    anchors,
    lang: null,
    content: typeof content === 'string' ? [run(content)] : content,
  };
}

export function heading(
  level: 1 | 2 | 3 | 4 | 5 | 6,
  text: string,
  style: Partial<PDFBlockStyle> = {},
): PDFBlock {
  return {
    kind: 'heading',
    level,
    style: { ...BLOCK, keepWithNext: true, ...style },
    anchors: [],
    lang: null,
    content: [run(text)],
  };
}

/**
 * A tree with a page of `width` by `height` points and margins of 10 points. The body is 20
 * points smaller than the page in each direction.
 */
export function treeOf(
  blocks: readonly PDFBlock[],
  page: { readonly width?: number; readonly height?: number } = {},
  fonts: PDFFontSet = FONTS,
): PDFTree {
  return {
    title: null,
    lang: 'en',
    page: {
      width: page.width ?? 120,
      height: page.height ?? 200,
      margin: { top: 10, right: 10, bottom: 10, left: 10 },
    },
    fonts,
    blocks,
    images: [],
    notes: [],
    direction: 'ltr',
  };
}
