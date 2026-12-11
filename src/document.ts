/**
 * The document of a render: the input that a caller writes, and the check that makes the layout
 * tree from it. In the input, each field of a style is optional, a text can be a string, a list
 * item can be a string, and an image can name its address. `readDocument` checks each value, gives
 * each missing value its default, and returns the full tree of `tree/types.ts`.
 *
 * A full tree is also a valid input, and it comes back without a change of its values. So the
 * input can come from JSON that the caller does not trust: a wrong value gives a `PDFSmithError`
 * with the path of the value, and the layout only gets a tree of the right form.
 */
import { PDFSmithError } from './PDFSmithError';
import { STANDARD_CODE_FAMILY } from './fonts';
import { counterText } from './numbering';
import type {
  PDFAlign,
  PDFAnchor,
  PDFBlock,
  PDFBlockStyle,
  PDFCaption,
  PDFContainerStyle,
  PDFDirection,
  PDFInline,
  PDFLength,
  PDFLineBreak,
  PDFListItem,
  PDFListMarker,
  PDFListNumbering,
  PDFNote,
  PDFRunStyle,
  PDFTableCell,
  PDFTableRow,
  PDFTableStyle,
  PDFTextRun,
} from './tree/types';

// ---------------------------------------------------------------------------------------------
// The types of the input

/** The look of a run of text in the input. A missing field takes the value of its context. */
export interface PDFRunStyleInput {
  /** The family of the font. */
  readonly family?: string | null | undefined;
  /** The font size in points. */
  readonly size?: number | null | undefined;
  readonly bold?: boolean | undefined;
  readonly italic?: boolean | undefined;
  readonly underline?: boolean | undefined;
  readonly strike?: boolean | undefined;
  /** The text color as `#RRGGBB` or `#RGB`. */
  readonly color?: string | null | undefined;
  /** The background color as `#RRGGBB` or `#RGB`. */
  readonly highlight?: string | null | undefined;
  /** Whether the run is inline code. */
  readonly code?: boolean | undefined;
  readonly verticalAlign?: 'baseline' | 'superscript' | 'subscript' | undefined;
  /** The language of the run when it is not the language of its block. */
  readonly lang?: string | null | undefined;
}

/** A run of text. The fields of the look are fields of the run, or fields of `style`. */
export interface PDFTextRunInput extends PDFRunStyleInput {
  readonly kind?: 'text' | undefined;
  readonly text: string;
  readonly style?: PDFRunStyleInput | undefined;
}

/** A forced line break. A line feed in a text is also a line break. */
export interface PDFLineBreakInput {
  readonly kind: 'break';
  readonly style?: PDFRunStyleInput | undefined;
}

/** A link around text: to a URL, or to the name of an anchor of the document. */
export interface PDFLinkInput {
  readonly kind: 'link';
  /** An absolute URL with the protocol `http`, `https`, `mailto`, or `tel`. */
  readonly url?: string | null | undefined;
  /** The name of an anchor of the document. */
  readonly anchor?: string | null | undefined;
  /** The text of the link for a screen reader. */
  readonly title?: string | null | undefined;
  readonly content: string | readonly (string | PDFTextRunInput | PDFLineBreakInput)[];
}

/** The reference to a footnote. `note` is the index of the note in the list `notes`. */
export interface PDFNoteRefInput {
  readonly kind: 'noteRef';
  readonly note: number;
  /**
   * The number of the note as text.
   * @default The label of the note.
   */
  readonly label?: string | undefined;
  /**
   * The text of the link for a screen reader.
   * @default 'Footnote' and the label.
   */
  readonly title?: string | undefined;
  /** The look of the number. The default is superscript text in the look of the text around it. */
  readonly style?: PDFRunStyleInput | undefined;
}

/** A part of the inline content of a block. A string is a run of text. */
export type PDFInlineInput =
  string | PDFTextRunInput | PDFLineBreakInput | PDFLinkInput | PDFAnchor | PDFNoteRefInput;

/** The inline content of a block: one text, or a list of parts. */
export type PDFContentInput = string | readonly PDFInlineInput[];

/** The space and the lines of a block in the input. A missing field takes its default. */
export interface PDFBlockStyleInput {
  readonly size?: number | undefined;
  readonly lineHeight?: number | undefined;
  readonly spaceBefore?: number | undefined;
  readonly spaceAfter?: number | undefined;
  readonly keepWithNext?: boolean | undefined;
  /** `start` and `end` follow the direction of the block. */
  readonly align?: PDFAlign | 'start' | 'end' | undefined;
  readonly indent?: number | undefined;
  readonly direction?: PDFDirection | undefined;
}

interface PDFTextBlockInput {
  readonly content: PDFContentInput;
  readonly style?: PDFBlockStyleInput | undefined;
  /** The names of the anchors of the block. */
  readonly anchors?: readonly string[] | undefined;
  /** The language of the block when it is not the language of the document. */
  readonly lang?: string | null | undefined;
}

export interface PDFParagraphInput extends PDFTextBlockInput {
  readonly kind: 'paragraph';
}

export interface PDFHeadingInput extends PDFTextBlockInput {
  readonly kind: 'heading';
  /** @default 1 */
  readonly level?: 1 | 2 | 3 | 4 | 5 | 6 | undefined;
}

/** The plain text of content that the caller could not map. It is a paragraph. */
export interface PDFUnmappedBlockInput extends PDFTextBlockInput {
  readonly kind: 'unmapped';
  readonly nodeType: string;
}

export interface PDFCodeBlockInput extends PDFTextBlockInput {
  readonly kind: 'code';
  /** The box around the text. */
  readonly box?: PDFContainerStyleInput | undefined;
}

export interface PDFCaptionInput extends PDFTextBlockInput {
  readonly kind: 'caption';
}

/** An item of a list: one text, a list of blocks, or the blocks with a marker. */
export type PDFListItemInput =
  | string
  | readonly PDFBlockInput[]
  | {
      readonly kind?: 'listItem' | undefined;
      readonly blocks: readonly PDFBlockInput[];
      /** The marker of the item. The default comes from the kind of the list. */
      readonly marker?: PDFListMarker | undefined;
      /** Whether the box of an item of a task list has a check mark. */
      readonly checked?: boolean | undefined;
    };

export interface PDFListInput {
  readonly kind: 'list';
  /** @default 'bullet' */
  readonly listKind?: 'bullet' | 'ordered' | 'task' | undefined;
  /**
   * The numbering of the list: the marker of each item without a marker of its own, and the name
   * of the numbering for a screen reader. A task list always has boxes.
   * @default 'Disc' for a bullet list, 'Decimal' for an ordered list, 'None' for a task list.
   */
  readonly numbering?: PDFListNumbering | undefined;
  /**
   * The number of the first item of an ordered list.
   * @default 1
   */
  readonly start?: number | undefined;
  readonly style?: PDFBlockStyleInput | undefined;
  readonly items: readonly PDFListItemInput[];
}

/** The look of a block that holds blocks, in the input. */
export type PDFContainerStyleInput = {
  readonly [Key in keyof PDFContainerStyle]?: PDFContainerStyle[Key] | undefined;
};

export interface PDFContainerBlockInput {
  readonly kind: 'quote' | 'box' | 'group';
  /** The name of the kind of a box, for example `warning`. */
  readonly name?: string | null | undefined;
  readonly style?: PDFContainerStyleInput | undefined;
  readonly direction?: PDFDirection | undefined;
  readonly blocks: readonly PDFBlockInput[];
}

export interface PDFImageBlockInput {
  readonly kind: 'image';
  /** The address of the image. The render loads it with the option `resolveImage`. */
  readonly src?: string | undefined;
  /** The index of the address in the list `images` of the input, in place of `src`. */
  readonly image?: number | undefined;
  /** The width: points, a percent of the width of the text such as `'50%'`, or a length. */
  readonly width?: number | string | PDFLength | null | undefined;
  /** The height in points. */
  readonly height?: number | null | undefined;
  /** @default 'left' */
  readonly align?: 'left' | 'center' | 'right' | undefined;
  /** The alternative text. A screen reader reads it. */
  readonly alt?: string | null | undefined;
  readonly style?: PDFBlockStyleInput | undefined;
}

export interface PDFFigureInput {
  readonly kind: 'figure';
  readonly blocks: readonly PDFBlockInput[];
}

export interface PDFRuleInput {
  readonly kind: 'rule';
  /** `#RRGGBB` or `#RGB`. */
  readonly color?: string | undefined;
  readonly style?: PDFBlockStyleInput | undefined;
}

export interface PDFPageBreakInput {
  readonly kind: 'pageBreak';
}

/**
 * A table of contents: one entry for each heading after the block, with a link to the heading and
 * the number of its page. It is a block of the top level of the document.
 */
export interface PDFTocInput {
  readonly kind: 'toc';
  /** The deepest level of the headings of the entries, from 1 to 6. 3 by default. */
  readonly maxLevel?: number | undefined;
  readonly style?: PDFBlockStyleInput | undefined;
}

/** The look of a table in the input. */
export type PDFTableStyleInput = {
  readonly [Key in keyof PDFTableStyle]?: PDFTableStyle[Key] | undefined;
};

/** A cell of a table: one text, or its blocks with its spans. */
export type PDFTableCellInput =
  | string
  | {
      /** The text of the cell, in place of `blocks`. */
      readonly content?: PDFContentInput | undefined;
      readonly blocks?: readonly PDFBlockInput[] | undefined;
      /** @default 1 */
      readonly colSpan?: number | undefined;
      /** @default 1 */
      readonly rowSpan?: number | undefined;
      /** Whether the cell is a header cell. The default comes from `headerRows` of the table. */
      readonly header?: boolean | undefined;
      /** `#RRGGBB` or `#RGB`. */
      readonly background?: string | null | undefined;
      /** @default 'top' */
      readonly verticalAlign?: 'top' | 'middle' | 'bottom' | undefined;
      /** The alignment of the text of the cell. The default is the alignment of the document. */
      readonly align?: PDFAlign | 'start' | 'end' | undefined;
    };

/** A row of a table: a list of cells, or an object with the list. */
export type PDFTableRowInput =
  readonly PDFTableCellInput[] | { readonly cells: readonly PDFTableCellInput[] };

export interface PDFTableInput {
  readonly kind: 'table';
  readonly rows: readonly PDFTableRowInput[];
  /**
   * The number of rows at the top with header cells.
   * @default 0
   */
  readonly headerRows?: number | undefined;
  /** The width of each column in points, or `null` for a column without a width. */
  readonly columnWidths?: readonly (number | null)[] | null | undefined;
  /** The caption above the table. */
  readonly caption?: string | PDFCaptionInput | null | undefined;
  readonly style?: PDFTableStyleInput | undefined;
  readonly direction?: PDFDirection | undefined;
  /** Whether the table only puts blocks side by side, without the tags of a table. */
  readonly layout?: boolean | undefined;
}

/** A block of the document in the input. A string is a paragraph. */
export type PDFBlockInput =
  | string
  | PDFParagraphInput
  | PDFHeadingInput
  | PDFUnmappedBlockInput
  | PDFCodeBlockInput
  | PDFCaptionInput
  | PDFListInput
  | PDFContainerBlockInput
  | PDFFigureInput
  | PDFImageBlockInput
  | PDFRuleInput
  | PDFPageBreakInput
  | PDFTocInput
  | PDFTableInput;

/** A footnote in the input. */
export interface PDFNoteInput {
  /**
   * The number of the note as text.
   * @default The index of the note plus 1.
   */
  readonly label?: string | undefined;
  /** The font size of the number of the note. */
  readonly size?: number | undefined;
  readonly blocks: readonly PDFBlockInput[];
}

/** The parts of an input that `readDocument` reads. */
export interface PDFDocumentParts {
  readonly direction: PDFDirection;
  readonly blocks: unknown;
  readonly notes: unknown;
  readonly images: readonly string[];
  /** The look of the text of the document. */
  readonly style: unknown;
  /**
   * The font family of the text of a code block.
   * @default 'Courier'
   */
  readonly codeFamily?: string | undefined;
}

/** The full tree of an input. */
export interface PDFDocument {
  readonly blocks: PDFBlock[];
  readonly notes: PDFNote[];
  /** The addresses of the input, and then each address that an image block names. */
  readonly images: string[];
  /** The index of each image without an alternative text, one time. */
  readonly withoutAlt: number[];
  /** Each heading that skips a level, in the order of the document. */
  readonly skippedHeadings: PDFSkippedHeading[];
  /** The name of each anchor that a link names and the document does not have, one time. */
  readonly missingAnchors: string[];
}

/** A heading that skips a level. An accessible file must not skip a heading level. */
export interface PDFSkippedHeading {
  /** The level of the heading. */
  readonly level: number;
  /** The level of the heading before it, or 0 for the first heading. */
  readonly previous: number;
  /** The start of the text of the heading. */
  readonly text: string;
}

/** The longest text of a heading in a report entry. */
const MAX_HEADING_TEXT = 100;

/**
 * The headings that skip a level, in the order of the structure tree of the file: a heading can
 * be one level deeper than the heading before it, and the first heading has level 1. The blocks
 * of a note follow the block with the first reference to the note.
 */
function skippedHeadings(
  blocks: readonly PDFBlock[],
  notes: readonly PDFNote[],
): PDFSkippedHeading[] {
  const found: PDFSkippedHeading[] = [];
  const seen = new Set<number>();
  let previous = 0;
  const walk = (list: readonly PDFBlock[]) => {
    for (const block of list) {
      switch (block.kind) {
        case 'heading': {
          if (block.level > previous + 1) {
            let text = '';
            for (const inline of block.content) {
              if (inline.kind === 'text') {
                text += inline.text;
              } else if (inline.kind === 'link') {
                for (const part of inline.content) {
                  text += part.kind === 'text' ? part.text : ' ';
                }
              } else if (inline.kind === 'break') {
                text += ' ';
              }
              if (text.length > MAX_HEADING_TEXT) {
                break;
              }
            }
            text = text.replace(/\s+/g, ' ').trim();
            found.push({
              level: block.level,
              previous,
              text: wellFormedText(text.slice(0, MAX_HEADING_TEXT)),
            });
          }
          previous = block.level;
          break;
        }
        case 'list':
          for (const item of block.items) {
            walk(item.blocks);
          }
          break;
        case 'quote':
        case 'box':
        case 'group':
        case 'figure':
          walk(block.blocks);
          break;
        case 'table':
          for (const row of block.rows) {
            for (const cell of row.cells) {
              walk(cell.blocks);
            }
          }
          break;
        default:
      }
      if ('content' in block) {
        for (const inline of block.content) {
          if (inline.kind === 'noteRef' && !seen.has(inline.note)) {
            seen.add(inline.note);
            const note = notes[inline.note];
            if (note !== undefined) {
              walk(note.blocks);
            }
          }
        }
      }
    }
  };
  walk(blocks);
  return found;
}

// ---------------------------------------------------------------------------------------------
// The defaults

/** The deepest level of blocks in blocks. A deeper tree gives an error, not a stack overflow. */
const MAX_DEPTH = 200;
/** The most characters of a path in a message. A longer path loses its middle. */
const MAX_PATH = 240;
/** The largest length in points: the largest side of a page. */
const MAX_LENGTH = 14400;
const MAX_FONT_SIZE = 2000;
const MAX_LINE_HEIGHT = 10;
const MAX_SPAN = 1000;
const MAX_COLUMNS = 1000;
/** The most characters of a name: an anchor, a family, the kind of a box, or a label. */
const MAX_NAME = 200;
/** The most characters of a URL. */
const MAX_URL = 2048;
/** The most characters of an alternative text or of the title of a link. */
const MAX_ALT = 2000;
const MAX_ADDRESSES = 100000;
/** The most characters of the address of an image. A `data:` URL has the bytes of the file. */
const MAX_ADDRESS = 3e7;

/** The size of the text. */
export const TEXT_SIZE = 11;
/** The size of the heading of each level, for the size 11 of the text. */
export const HEADING_SIZES: readonly number[] = [24, 18, 15, 13, 11, 11];
const HEADING_BEFORE = [18, 14, 12, 10, 10, 10];
const HEADING_AFTER = [8, 6, 6, 4, 4, 4];
const SMALL_SCALE = 10 / 11;
const NOTE_SCALE = 0.8;
/** The space around a list, a rule, a box, and a table. */
const BLOCK_SPACE = 8;
const LINK_COLOR = '#1155CC';
const RULE_COLOR = '#C8C8C8';

const PLAIN: PDFRunStyle = {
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

/** The look of the text of a code block. */
const CODE_RUN: PDFRunStyle = { ...PLAIN, family: STANDARD_CODE_FAMILY };

const NO_BOX: PDFContainerStyle = {
  spaceBefore: 0,
  spaceAfter: 0,
  indent: 0,
  padding: 0,
  inset: 0,
  bar: null,
  barWidth: 0,
  fill: null,
  border: null,
};

const BOXES: { readonly [kind in 'quote' | 'box' | 'group' | 'code']: PDFContainerStyle } = {
  quote: {
    ...NO_BOX,
    spaceBefore: BLOCK_SPACE,
    spaceAfter: BLOCK_SPACE,
    inset: 15,
    bar: '#C8C8C8',
    barWidth: 3,
  },
  box: {
    ...NO_BOX,
    spaceBefore: BLOCK_SPACE,
    spaceAfter: BLOCK_SPACE,
    padding: 8,
    fill: '#F4F4F4',
    border: '#DDDDDD',
  },
  group: NO_BOX,
  code: {
    ...NO_BOX,
    spaceBefore: BLOCK_SPACE,
    spaceAfter: BLOCK_SPACE,
    padding: 8,
    fill: '#F4F4F4',
  },
};

const TABLE: PDFTableStyle = {
  spaceBefore: BLOCK_SPACE,
  spaceAfter: BLOCK_SPACE,
  paddingX: 5,
  paddingY: 3,
  border: '#999999',
  borderWidth: 0.5,
};

const NUMBERING: { readonly [kind in 'bullet' | 'ordered' | 'task']: PDFListNumbering } = {
  bullet: 'Disc',
  ordered: 'Decimal',
  task: 'None',
};

const NUMBERINGS: readonly PDFListNumbering[] = [
  'None',
  'Disc',
  'Circle',
  'Square',
  'Decimal',
  'LowerAlpha',
  'UpperAlpha',
  'LowerRoman',
  'UpperRoman',
];

/** The path of a block of the top level of the document. */
const TOP_LEVEL = /^blocks\[\d+\]$/;

const BLOCK_KINDS = [
  'paragraph',
  'heading',
  'unmapped',
  'code',
  'caption',
  'list',
  'quote',
  'box',
  'group',
  'figure',
  'image',
  'rule',
  'pageBreak',
  'toc',
  'table',
] as const;

const INLINE_KINDS = ['text', 'break', 'link', 'anchor', 'noteRef'] as const;

const RUN_STYLE_KEYS: readonly (keyof PDFRunStyle)[] = [
  'family',
  'size',
  'bold',
  'italic',
  'underline',
  'strike',
  'color',
  'highlight',
  'code',
  'verticalAlign',
  'lang',
];

const LANGUAGE = /^[a-z]{1,8}(?:-[\da-z]{1,8})*$/i;
const COLOR = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;
const PERCENT = /^((?:\d*\.)?\d+)%$/;
const LINK_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:', 'mailto:', 'tel:']);

// ---------------------------------------------------------------------------------------------
// The checks of one value

type Fields = { readonly [key: string]: unknown };

function fail(path: string, problem: string, solution: string): never {
  const place =
    path.length > MAX_PATH ? `${path.slice(0, 80)}...${path.slice(80 - MAX_PATH)}` : path;
  throw new PDFSmithError(
    `The value at \`${place}\` of the input ${problem}. ` +
      'The render makes the file from the input, so it cannot use this value. ' +
      solution,
    'invalid-input',
  );
}

function show(value: unknown): string {
  if (typeof value === 'string') {
    return JSON.stringify(value.length > 40 ? `${value.slice(0, 40)}...` : value);
  }
  if (Array.isArray(value)) {
    return 'a list';
  }
  return value === null || typeof value !== 'object' ? String(value) : 'an object';
}

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** An object with only known keys. */
function fields(value: unknown, path: string, keys: readonly string[]): Fields {
  if (!isFields(value)) {
    return fail(path, `is ${show(value)}, not an object`, 'Pass an object.');
  }
  for (const key in value) {
    if (!keys.includes(key)) {
      return fail(
        `${path}.${key}`,
        'has a name that the render does not know',
        `Use one of the names ${keys.map((name) => `\`${name}\``).join(', ')}, or remove the field.`,
      );
    }
  }
  return value;
}

function list(value: unknown, path: string): readonly unknown[] {
  return Array.isArray(value) ? value : fail(path, `is ${show(value)}, not a list`, 'Pass a list.');
}

/** A number from `min` to `max`, or the default for a missing value. */
function number(value: unknown, path: string, min: number, max: number, missing: number): number {
  if (value === undefined) {
    return missing;
  }
  return typeof value === 'number' && value >= min && value <= max
    ? value
    : fail(
        path,
        `is ${show(value)}, not a number from ${min} to ${max}`,
        `Pass a number from ${min} to ${max}, or remove the field.`,
      );
}

function integer(value: unknown, path: string, min: number, max: number, missing: number): number {
  const result = number(value, path, min, max, missing);
  return Number.isInteger(result)
    ? result
    : fail(path, `is ${show(value)}, not a whole number`, 'Pass a whole number.');
}

function boolean(value: unknown, path: string, missing: boolean): boolean {
  if (value === undefined) {
    return missing;
  }
  return typeof value === 'boolean'
    ? value
    : fail(path, `is ${show(value)}, not \`true\` or \`false\``, 'Pass `true` or `false`.');
}

// A surrogate without its pair, and a noncharacter. No text has them, and the strings and the
// metadata of the file must not have them. The first test is fast for a text without a surrogate.
const MAYBE_NOT_TEXT = /[\uD800-\uDFFF\uFDD0-\uFDEF\uFFFE\uFFFF]/;
const NOT_TEXT = /[\p{Cs}\p{Noncharacter_Code_Point}]/gu;

/** A text with U+FFFD in place of each surrogate without its pair and each noncharacter. */
export function wellFormedText(text: string): string {
  return MAYBE_NOT_TEXT.test(text) ? text.replace(NOT_TEXT, '\uFFFD') : text;
}

function string(value: unknown, path: string, max: number): string {
  return typeof value === 'string' && value.length <= max
    ? wellFormedText(value)
    : fail(
        path,
        typeof value === 'string'
          ? `has more than ${max} characters`
          : `is ${show(value)}, not a text`,
        `Pass a text of ${max} characters at most.`,
      );
}

/** A text, or `null` for a missing value and for `null`. */
function optionalString(value: unknown, path: string, max: number): string | null {
  return value === undefined || value === null ? null : string(value, path, max);
}

function oneOf<Value extends string>(
  value: unknown,
  path: string,
  values: readonly Value[],
  missing: Value,
): Value {
  if (value === undefined) {
    return missing;
  }
  return values.includes(value as Value)
    ? (value as Value)
    : fail(
        path,
        `is ${show(value)}`,
        `Use one of the values ${values.map((item) => `"${item}"`).join(', ')}.`,
      );
}

/** A color as `#RRGGBB` in capital letters, or `null`. */
function color(value: unknown, path: string, missing: string | null): string | null {
  if (value === undefined) {
    return missing;
  }
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string' || !COLOR.test(value)) {
    return fail(
      path,
      `is ${show(value)}, not a color`,
      'Pass a color as `#RRGGBB` or `#RGB`, or `null` for no color.',
    );
  }
  const hex = value.length === 4 ? value.replace(/[\da-f]/gi, '$&$&') : value;
  return hex.toUpperCase();
}

function language(value: unknown, path: string): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  return typeof value === 'string' && value.length <= 35 && LANGUAGE.test(value)
    ? value
    : fail(
        path,
        `is ${show(value)}, not a language tag`,
        'Pass a tag such as "en" or "de-CH", or remove the field.',
      );
}

function direction(value: unknown, path: string, missing: PDFDirection): PDFDirection {
  return oneOf(value, path, ['ltr', 'rtl'], missing);
}

// ---------------------------------------------------------------------------------------------
// The reader

/** The state of a read: the lists of the document, and the look of the text. */
interface Context {
  readonly images: string[];
  /** The index of each address. */
  readonly sources: Map<string, number>;
  /** The label of each note of the input. */
  readonly noteLabels: readonly string[];
  /** The look of the text of a code block. */
  readonly codeRun: PDFRunStyle;
  /** The index of each image without an alternative text. */
  readonly withoutAlt: Set<number>;
  /** The names of the anchors of the document. */
  readonly anchors: Set<string>;
  /** The anchor of each link that has no address. */
  readonly linked: Set<string>;
}

/** The look of the text at a place: a block of that place takes it for its missing fields. */
interface Place {
  readonly text: PDFBlockStyle;
  readonly depth: number;
}

function runStyle(value: unknown, path: string, base: PDFRunStyle): PDFRunStyle {
  if (value === undefined) {
    return base;
  }
  const style = fields(value, path, RUN_STYLE_KEYS);
  return runFields(style, path, base);
}

/** The fields of the look of a run that an object has, on a base. */
function runFields(style: Fields, path: string, base: PDFRunStyle): PDFRunStyle {
  const size = style.size;
  return {
    family:
      style.family === undefined
        ? base.family
        : optionalString(style.family, `${path}.family`, MAX_NAME),
    size:
      size === undefined || size === null
        ? size === null
          ? null
          : base.size
        : number(size, `${path}.size`, 0.5, MAX_FONT_SIZE, 0),
    bold: boolean(style.bold, `${path}.bold`, base.bold),
    italic: boolean(style.italic, `${path}.italic`, base.italic),
    underline: boolean(style.underline, `${path}.underline`, base.underline),
    strike: boolean(style.strike, `${path}.strike`, base.strike),
    color: color(style.color, `${path}.color`, base.color),
    highlight: color(style.highlight, `${path}.highlight`, base.highlight),
    code: boolean(style.code, `${path}.code`, base.code),
    verticalAlign: oneOf(
      style.verticalAlign,
      `${path}.verticalAlign`,
      ['baseline', 'superscript', 'subscript'],
      base.verticalAlign,
    ),
    lang: style.lang === undefined ? base.lang : language(style.lang, `${path}.lang`),
  };
}

function blockStyle(value: unknown, path: string, base: PDFBlockStyle): PDFBlockStyle {
  if (value === undefined) {
    return base;
  }
  const style = fields(value, path, [
    'size',
    'lineHeight',
    'spaceBefore',
    'spaceAfter',
    'keepWithNext',
    'align',
    'indent',
    'direction',
  ]);
  const own = direction(style.direction, `${path}.direction`, base.direction);
  // A block with its own direction starts at the start side of that direction.
  let align: PDFAlign = base.align;
  if (style.direction !== undefined && own !== base.direction && base.align !== 'center') {
    align = base.align === 'justify' ? 'justify' : own === 'rtl' ? 'right' : 'left';
  }
  const given = oneOf(
    style.align,
    `${path}.align`,
    ['left', 'center', 'right', 'justify', 'start', 'end'],
    align,
  );
  if (given === 'start') {
    align = own === 'rtl' ? 'right' : 'left';
  } else if (given === 'end') {
    align = own === 'rtl' ? 'left' : 'right';
  } else {
    align = given;
  }
  return {
    size: number(style.size, `${path}.size`, 0.5, MAX_FONT_SIZE, base.size),
    lineHeight: number(
      style.lineHeight,
      `${path}.lineHeight`,
      0.5,
      MAX_LINE_HEIGHT,
      base.lineHeight,
    ),
    spaceBefore: number(style.spaceBefore, `${path}.spaceBefore`, 0, MAX_LENGTH, base.spaceBefore),
    spaceAfter: number(style.spaceAfter, `${path}.spaceAfter`, 0, MAX_LENGTH, base.spaceAfter),
    keepWithNext: boolean(style.keepWithNext, `${path}.keepWithNext`, base.keepWithNext),
    align,
    indent: number(style.indent, `${path}.indent`, 0, MAX_LENGTH, base.indent),
    direction: own,
  };
}

function containerStyle(value: unknown, path: string, base: PDFContainerStyle): PDFContainerStyle {
  if (value === undefined) {
    return base;
  }
  const style = fields(value, path, Object.keys(NO_BOX));
  const space = (key: 'spaceBefore' | 'spaceAfter' | 'indent' | 'padding' | 'inset' | 'barWidth') =>
    number(style[key], `${path}.${key}`, 0, MAX_LENGTH, base[key]);
  return {
    spaceBefore: space('spaceBefore'),
    spaceAfter: space('spaceAfter'),
    indent: space('indent'),
    padding: space('padding'),
    inset: space('inset'),
    bar: color(style.bar, `${path}.bar`, base.bar),
    barWidth: space('barWidth'),
    fill: color(style.fill, `${path}.fill`, base.fill),
    border: color(style.border, `${path}.border`, base.border),
  };
}

function tableStyle(value: unknown, path: string): PDFTableStyle {
  if (value === undefined) {
    return TABLE;
  }
  const style = fields(value, path, Object.keys(TABLE));
  const space = (key: 'spaceBefore' | 'spaceAfter' | 'paddingX' | 'paddingY' | 'borderWidth') =>
    number(style[key], `${path}.${key}`, 0, MAX_LENGTH, TABLE[key]);
  return {
    spaceBefore: space('spaceBefore'),
    spaceAfter: space('spaceAfter'),
    paddingX: space('paddingX'),
    paddingY: space('paddingY'),
    border: color(style.border, `${path}.border`, TABLE.border),
    borderWidth: space('borderWidth'),
  };
}

/** A run of text, or a line break, from a part of a content. */
function textPart(value: unknown, path: string, base: PDFRunStyle): PDFTextRun | PDFLineBreak {
  if (typeof value === 'string') {
    return { kind: 'text', text: value, style: base };
  }
  if (isFields(value) && value.kind === 'break') {
    const part = fields(value, path, ['kind', 'style']);
    return { kind: 'break', style: runStyle(part.style, `${path}.style`, base) };
  }
  const part = fields(value, path, ['kind', 'text', 'style', ...RUN_STYLE_KEYS]);
  if (part.kind !== undefined && part.kind !== 'text') {
    return fail(
      `${path}.kind`,
      `is ${show(part.kind)}`,
      'A text here is a string, a run with `text`, or a break.',
    );
  }
  if (typeof part.text !== 'string') {
    return fail(`${path}.text`, `is ${show(part.text)}, not a text`, 'Pass the text of the run.');
  }
  // The fields of the run are above the fields of `style`.
  const style = runFields(part, path, runStyle(part.style, `${path}.style`, base));
  return { kind: 'text', text: part.text, style };
}

function inlines(value: unknown, path: string, base: PDFRunStyle, context: Context): PDFInline[] {
  if (typeof value === 'string') {
    return [{ kind: 'text', text: value, style: base }];
  }
  return list(value, path).map((item, index): PDFInline => {
    const at = `${path}[${index}]`;
    if (typeof item === 'string' || !isFields(item)) {
      return textPart(item, at, base);
    }
    const kind = oneOf(item.kind, `${at}.kind`, INLINE_KINDS, 'text');
    if (kind === 'anchor') {
      const part = fields(item, at, ['kind', 'name']);
      const anchor = name(part.name, `${at}.name`);
      context.anchors.add(anchor);
      return { kind, name: anchor };
    }
    if (kind === 'noteRef') {
      const part = fields(item, at, ['kind', 'note', 'label', 'title', 'style']);
      if (part.note === undefined || context.noteLabels.length === 0) {
        return fail(
          `${at}.note`,
          'names a note, and the input has no note of this index',
          'Pass the index of a note of the list `notes`.',
        );
      }
      const note = integer(part.note, `${at}.note`, 0, context.noteLabels.length - 1, 0);
      const label =
        part.label === undefined
          ? context.noteLabels[note]
          : string(part.label, `${at}.label`, MAX_NAME);
      return {
        kind,
        note,
        label,
        title:
          part.title === undefined
            ? `Footnote ${label}`
            : string(part.title, `${at}.title`, MAX_ALT),
        style: runStyle(part.style, `${at}.style`, { ...base, verticalAlign: 'superscript' }),
      };
    }
    if (kind === 'link') {
      const part = fields(item, at, ['kind', 'url', 'anchor', 'title', 'content']);
      const look: PDFRunStyle = { ...base, color: base.color ?? LINK_COLOR, underline: true };
      const content =
        typeof part.content === 'string'
          ? [textPart(part.content, `${at}.content`, look)]
          : list(part.content, `${at}.content`).map((child, place) =>
              textPart(child, `${at}.content[${place}]`, look),
            );
      const address = url(part.url, `${at}.url`);
      const anchor =
        part.anchor === undefined || part.anchor === null
          ? null
          : name(part.anchor, `${at}.anchor`);
      if (anchor !== null && address === null) {
        context.linked.add(anchor);
      }
      return {
        kind,
        url: address,
        anchor,
        title: optionalString(part.title, `${at}.title`, MAX_ALT),
        content,
      };
    }
    return textPart(item, at, base);
  });
}

/** The name of an anchor. */
function name(value: unknown, path: string): string {
  const result = string(value, path, MAX_NAME);
  return result === '' ? fail(path, 'is an empty text', 'Pass the name of the anchor.') : result;
}

/** A URL that a link of the file can have, or `null`. */
function url(value: unknown, path: string): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const text = string(value, path, MAX_URL);
  let protocol = '';
  try {
    protocol = new URL(text).protocol;
  } catch {
    // Not an absolute URL.
  }
  return LINK_PROTOCOLS.has(protocol)
    ? text
    : fail(
        path,
        `is ${show(text)}, not an absolute URL that a link of the file can have`,
        'Pass a URL with the protocol `http`, `https`, `mailto`, or `tel`.',
      );
}

const TEXT_BLOCK_KEYS = ['kind', 'content', 'style', 'anchors', 'lang'];

/** The fields that each block with inline content has. */
function textBlock(
  block: Fields,
  path: string,
  style: PDFBlockStyle,
  run: PDFRunStyle,
  context: Context,
) {
  return {
    style: blockStyle(block.style, `${path}.style`, style),
    anchors:
      block.anchors === undefined
        ? []
        : list(block.anchors, `${path}.anchors`).map((item, index) => {
            const anchor = name(item, `${path}.anchors[${index}]`);
            context.anchors.add(anchor);
            return anchor;
          }),
    lang: language(block.lang, `${path}.lang`),
    content: inlines(block.content, `${path}.content`, run, context),
  };
}

function caption(value: unknown, path: string, place: Place, context: Context): PDFCaption {
  const style: PDFBlockStyle = {
    ...place.text,
    size: place.text.size * SMALL_SCALE,
    spaceBefore: 4,
    spaceAfter: 8,
  };
  if (typeof value === 'string') {
    return {
      kind: 'caption',
      style,
      anchors: [],
      lang: null,
      content: inlines(value, path, PLAIN, context),
    };
  }
  const block = fields(value, path, TEXT_BLOCK_KEYS);
  if (block.kind !== 'caption') {
    return fail(
      `${path}.kind`,
      `is ${show(block.kind)}`,
      'A caption is a text, or a block of the kind "caption".',
    );
  }
  return { kind: 'caption', ...textBlock(block, path, style, PLAIN, context) };
}

/** The default marker of an item of a list of a kind. */
/** The marker of an item without a marker of its own: the box of a task, or the numbering. */
function marker(
  listKind: 'bullet' | 'ordered' | 'task',
  numbering: PDFListNumbering,
  index: number,
  checked: boolean,
): PDFListMarker {
  if (listKind === 'task') {
    return { kind: 'box', checked, alt: checked ? 'Done' : 'Not done' };
  }
  switch (numbering) {
    case 'None':
      return { kind: 'text', text: '' };
    case 'Disc':
      return { kind: 'disc' };
    case 'Circle':
      return { kind: 'circle' };
    case 'Square':
      return { kind: 'square' };
    default:
      return { kind: 'text', text: `${counterText(index, numbering)}.` };
  }
}

function listMarker(value: unknown, path: string): PDFListMarker {
  const kind = isFields(value) ? value.kind : undefined;
  if (kind === 'text') {
    const item = fields(value, path, ['kind', 'text']);
    return { kind, text: string(item.text, `${path}.text`, MAX_NAME) };
  }
  if (kind === 'box') {
    const item = fields(value, path, ['kind', 'checked', 'alt']);
    return {
      kind,
      checked: boolean(item.checked, `${path}.checked`, false),
      alt: item.alt === undefined ? '' : string(item.alt, `${path}.alt`, MAX_ALT),
    };
  }
  fields(value, path, ['kind']);
  return { kind: oneOf(kind, `${path}.kind`, ['disc', 'circle', 'square'], 'disc') };
}

function length(value: unknown, path: string): PDFLength | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value === 'string') {
    const percent = PERCENT.exec(value);
    return percent === null
      ? fail(path, `is ${show(value)}`, 'Pass a number of points, or a percent such as "50%".')
      : { value: number(Number(percent[1]), path, 0, 100, 0), unit: '%' };
  }
  if (typeof value === 'number') {
    return { value: number(value, path, 0, MAX_LENGTH, 0), unit: 'pt' };
  }
  const item = fields(value, path, ['value', 'unit']);
  const unit = oneOf(item.unit, `${path}.unit`, ['pt', '%'], 'pt');
  if (item.value === undefined) {
    return fail(`${path}.value`, 'is missing', 'Pass the number of the length.');
  }
  return {
    value: number(item.value, `${path}.value`, 0, unit === '%' ? 100 : MAX_LENGTH, 0),
    unit,
  };
}

function blocks(value: unknown, path: string, place: Place, context: Context): PDFBlock[] {
  if (place.depth > MAX_DEPTH) {
    return fail(path, `is more than ${MAX_DEPTH} levels deep`, 'Put the blocks in fewer levels.');
  }
  return list(value, path).map((item, index) => block(item, `${path}[${index}]`, place, context));
}

function block(value: unknown, path: string, place: Place, context: Context): PDFBlock {
  const text = place.text;
  const inside: Place = { text, depth: place.depth + 1 };
  if (typeof value === 'string') {
    return {
      kind: 'paragraph',
      style: text,
      anchors: [],
      lang: null,
      content: inlines(value, path, PLAIN, context),
    };
  }
  if (!isFields(value)) {
    return fail(
      path,
      `is ${show(value)}, not a block`,
      'Pass a text, or an object with a field `kind`.',
    );
  }
  if (value.kind === undefined) {
    return fail(
      `${path}.kind`,
      'is missing',
      `Use one of the kinds ${BLOCK_KINDS.map((kind) => `"${kind}"`).join(', ')}.`,
    );
  }
  const kind = oneOf(value.kind, `${path}.kind`, BLOCK_KINDS, 'paragraph');
  switch (kind) {
    case 'paragraph':
      return {
        kind,
        ...textBlock(fields(value, path, TEXT_BLOCK_KEYS), path, text, PLAIN, context),
      };
    case 'caption':
      return caption(value, path, place, context);
    case 'unmapped': {
      const item = fields(value, path, [...TEXT_BLOCK_KEYS, 'nodeType']);
      return {
        kind,
        ...textBlock(item, path, text, PLAIN, context),
        nodeType: string(item.nodeType, `${path}.nodeType`, MAX_NAME),
      };
    }
    case 'heading': {
      const item = fields(value, path, [...TEXT_BLOCK_KEYS, 'level']);
      const level = integer(item.level, `${path}.level`, 1, 6, 1) as 1 | 2 | 3 | 4 | 5 | 6;
      const scale = text.size / TEXT_SIZE;
      const style: PDFBlockStyle = {
        ...text,
        size: HEADING_SIZES[level - 1] * scale,
        lineHeight: Math.min(text.lineHeight, 1.2),
        spaceBefore: HEADING_BEFORE[level - 1] * scale,
        spaceAfter: HEADING_AFTER[level - 1] * scale,
        keepWithNext: true,
        indent: 0,
      };
      return { kind, level, ...textBlock(item, path, style, { ...PLAIN, bold: true }, context) };
    }
    case 'code': {
      const item = fields(value, path, [...TEXT_BLOCK_KEYS, 'box']);
      const style: PDFBlockStyle = {
        ...text,
        size: text.size * SMALL_SCALE,
        spaceAfter: 0,
        align: 'left',
        direction: 'ltr',
        indent: 0,
      };
      return {
        kind,
        // The text of a code block has the font of the code, without the background of inline code.
        ...textBlock(item, path, style, context.codeRun, context),
        box: containerStyle(item.box, `${path}.box`, BOXES.code),
      };
    }
    case 'list': {
      const item = fields(value, path, [
        'kind',
        'listKind',
        'numbering',
        'start',
        'style',
        'items',
      ]);
      const listKind = oneOf(
        item.listKind,
        `${path}.listKind`,
        ['bullet', 'ordered', 'task'],
        'bullet',
      );
      const start = integer(item.start, `${path}.start`, 0, 1e9, 1);
      const numbering = oneOf(item.numbering, `${path}.numbering`, NUMBERINGS, NUMBERING[listKind]);
      // A paragraph of an item is closer to the next one than a paragraph of the document.
      const itemPlace: Place = { text: { ...text, spaceAfter: 3, indent: 0 }, depth: inside.depth };
      const items = list(item.items, `${path}.items`).map((entry, index): PDFListItem => {
        const at = `${path}.items[${index}]`;
        if (typeof entry === 'string' || Array.isArray(entry)) {
          return {
            kind: 'listItem',
            marker: marker(listKind, numbering, start + index, false),
            blocks:
              typeof entry === 'string'
                ? [block(entry, at, itemPlace, context)]
                : blocks(entry, at, itemPlace, context),
          };
        }
        const own = fields(entry, at, ['kind', 'blocks', 'marker', 'checked']);
        if (own.kind !== undefined && own.kind !== 'listItem') {
          return fail(
            `${at}.kind`,
            `is ${show(own.kind)}`,
            'An item of a list has the kind "listItem", or no kind.',
          );
        }
        return {
          kind: 'listItem',
          marker:
            own.marker === undefined
              ? marker(
                  listKind,
                  numbering,
                  start + index,
                  boolean(own.checked, `${at}.checked`, false),
                )
              : listMarker(own.marker, `${at}.marker`),
          blocks: blocks(own.blocks, `${at}.blocks`, itemPlace, context),
        };
      });
      return {
        kind,
        listKind,
        numbering,
        style: blockStyle(item.style, `${path}.style`, {
          ...text,
          spaceBefore: 0,
          spaceAfter: BLOCK_SPACE,
        }),
        items,
      };
    }
    case 'quote':
    case 'box':
    case 'group': {
      const item = fields(value, path, ['kind', 'name', 'style', 'direction', 'blocks']);
      const own = direction(item.direction, `${path}.direction`, text.direction);
      return {
        kind,
        name: optionalString(item.name, `${path}.name`, MAX_NAME),
        style: containerStyle(item.style, `${path}.style`, BOXES[kind]),
        direction: own,
        blocks: blocks(item.blocks, `${path}.blocks`, inPlace(inside, own), context),
      };
    }
    case 'figure': {
      const item = fields(value, path, ['kind', 'blocks']);
      return { kind, blocks: blocks(item.blocks, `${path}.blocks`, inside, context) };
    }
    case 'image': {
      const item = fields(value, path, [
        'kind',
        'src',
        'image',
        'width',
        'height',
        'align',
        'alt',
        'style',
      ]);
      let image: number;
      if (item.src !== undefined) {
        const src = string(item.src, `${path}.src`, MAX_ADDRESS);
        const known = context.sources.get(src);
        if (known === undefined) {
          if (context.images.length >= MAX_ADDRESSES) {
            return fail(
              `${path}.src`,
              `is address number ${MAX_ADDRESSES + 1}`,
              `Use ${MAX_ADDRESSES} addresses at most.`,
            );
          }
          image = context.images.length;
          context.images.push(src);
          context.sources.set(src, image);
        } else {
          image = known;
        }
      } else if (item.image === undefined || context.images.length === 0) {
        return fail(
          path,
          'names no image',
          'Pass the address of the image in `src`, or its index of the list `images` in `image`.',
        );
      } else {
        image = integer(item.image, `${path}.image`, 0, context.images.length - 1, 0);
      }
      const alt = optionalString(item.alt, `${path}.alt`, MAX_ALT);
      if (alt === null) {
        context.withoutAlt.add(image);
      }
      return {
        kind,
        image,
        width: length(item.width, `${path}.width`),
        height:
          item.height === undefined || item.height === null
            ? null
            : number(item.height, `${path}.height`, 0, MAX_LENGTH, 0),
        align: oneOf(
          item.align,
          `${path}.align`,
          ['left', 'center', 'right'],
          text.direction === 'rtl' ? 'right' : 'left',
        ),
        alt,
        style: blockStyle(item.style, `${path}.style`, text),
      };
    }
    case 'rule': {
      const item = fields(value, path, ['kind', 'color', 'style']);
      return {
        kind,
        style: blockStyle(item.style, `${path}.style`, {
          ...text,
          spaceBefore: BLOCK_SPACE,
          spaceAfter: BLOCK_SPACE,
        }),
        color: color(item.color, `${path}.color`, RULE_COLOR) ?? RULE_COLOR,
      };
    }
    case 'pageBreak':
      fields(value, path, ['kind']);
      return { kind };
    case 'toc': {
      if (!TOP_LEVEL.test(path)) {
        return fail(
          path,
          'is a table of contents inside another block or a note',
          'Put the block in the list `blocks` of the input.',
        );
      }
      const item = fields(value, path, ['kind', 'maxLevel', 'style']);
      return {
        kind,
        maxLevel: integer(item.maxLevel, `${path}.maxLevel`, 1, 6, 3),
        style: blockStyle(item.style, `${path}.style`, {
          ...text,
          spaceAfter: BLOCK_SPACE,
          keepWithNext: false,
        }),
      };
    }
    default:
      return table(value, path, inside, context);
  }
}

/** The place of the blocks of a container with a direction. */
function inPlace(place: Place, own: PDFDirection): Place {
  if (own === place.text.direction) {
    return place;
  }
  let align = place.text.align;
  if (align === 'left' || align === 'right') {
    align = own === 'rtl' ? 'right' : 'left';
  }
  return { text: { ...place.text, direction: own, align }, depth: place.depth };
}

function table(value: Fields, path: string, place: Place, context: Context): PDFBlock {
  const item = fields(value, path, [
    'kind',
    'rows',
    'headerRows',
    'columnWidths',
    'caption',
    'style',
    'direction',
    'layout',
  ]);
  const own = direction(item.direction, `${path}.direction`, place.text.direction);
  const inside = inPlace(place, own);
  const headerRows = integer(item.headerRows, `${path}.headerRows`, 0, 1e9, 0);
  // The one text of a cell has no space below it. More blocks in a cell are close to each other.
  const single: Place = { text: { ...inside.text, spaceAfter: 0, indent: 0 }, depth: inside.depth };
  const many: Place = { text: { ...inside.text, spaceAfter: 3, indent: 0 }, depth: inside.depth };
  const rows = list(item.rows, `${path}.rows`).map((row, rowIndex): PDFTableRow => {
    const rowPath = `${path}.rows[${rowIndex}]`;
    const cells = Array.isArray(row)
      ? row
      : list(fields(row, rowPath, ['cells']).cells, `${rowPath}.cells`);
    if (cells.length > MAX_COLUMNS) {
      return fail(
        rowPath,
        `has more than ${MAX_COLUMNS} cells`,
        `Use ${MAX_COLUMNS} cells in a row at most.`,
      );
    }
    return {
      cells: cells.map((cell, cellIndex): PDFTableCell => {
        const at = Array.isArray(row)
          ? `${rowPath}[${cellIndex}]`
          : `${rowPath}.cells[${cellIndex}]`;
        const inHeader = rowIndex < headerRows;
        const head: PDFRunStyle = inHeader ? { ...PLAIN, bold: true } : PLAIN;
        if (typeof cell === 'string') {
          return {
            colSpan: 1,
            rowSpan: 1,
            header: inHeader,
            background: null,
            verticalAlign: 'top',
            blocks: [
              {
                kind: 'paragraph',
                style: single.text,
                anchors: [],
                lang: null,
                content: inlines(cell, at, head, context),
              },
            ],
          };
        }
        const own2 = fields(cell, at, [
          'content',
          'blocks',
          'colSpan',
          'rowSpan',
          'header',
          'background',
          'verticalAlign',
          'align',
        ]);
        const header = boolean(own2.header, `${at}.header`, inHeader);
        // The alignment of the cell is the default of each block of the cell.
        const aligned = (place: Place): Place =>
          own2.align === undefined
            ? place
            : { text: blockStyle({ align: own2.align }, at, place.text), depth: place.depth };
        let cellBlocks: PDFBlock[];
        if (own2.blocks !== undefined) {
          if (own2.content !== undefined) {
            return fail(
              at,
              'has `content` and `blocks`',
              'Pass the text of the cell in `content`, or its blocks in `blocks`.',
            );
          }
          cellBlocks = blocks(own2.blocks, `${at}.blocks`, aligned(many), context);
        } else {
          cellBlocks = [
            {
              kind: 'paragraph',
              style: aligned(single).text,
              anchors: [],
              lang: null,
              content: inlines(
                own2.content ?? '',
                `${at}.content`,
                header ? { ...PLAIN, bold: true } : PLAIN,
                context,
              ),
            },
          ];
        }
        return {
          colSpan: integer(own2.colSpan, `${at}.colSpan`, 1, MAX_SPAN, 1),
          rowSpan: integer(own2.rowSpan, `${at}.rowSpan`, 1, MAX_SPAN, 1),
          header,
          background: color(own2.background, `${at}.background`, null),
          verticalAlign: oneOf(
            own2.verticalAlign,
            `${at}.verticalAlign`,
            ['top', 'middle', 'bottom'],
            'top',
          ),
          blocks: cellBlocks,
        };
      }),
    };
  });
  let columnWidths: (number | null)[] | null = null;
  if (item.columnWidths !== undefined && item.columnWidths !== null) {
    const widths = list(item.columnWidths, `${path}.columnWidths`);
    if (widths.length > MAX_COLUMNS) {
      return fail(
        `${path}.columnWidths`,
        `has more than ${MAX_COLUMNS} widths`,
        `Use ${MAX_COLUMNS} columns at most.`,
      );
    }
    columnWidths = widths.map((width, index) =>
      width === null ? null : number(width, `${path}.columnWidths[${index}]`, 0, MAX_LENGTH, 0),
    );
    if (widths.some((width) => width === undefined)) {
      return fail(
        `${path}.columnWidths`,
        'has an empty place',
        'Pass a number or `null` for each column.',
      );
    }
    const columns = countTableColumns(item.rows as readonly PDFTableRowInput[]);
    if (columns > 0 && widths.length !== columns) {
      return fail(
        `${path}.columnWidths`,
        `has ${widths.length} widths, and the table has ${columns} columns`,
        'Pass one number or `null` for each column, or remove the field.',
      );
    }
  }
  return {
    kind: 'table',
    columnWidths,
    rows,
    caption:
      item.caption === undefined || item.caption === null
        ? null
        : caption(item.caption, `${path}.caption`, inside, context),
    style: tableStyle(item.style, `${path}.style`),
    direction: own,
    layout: boolean(item.layout, `${path}.layout`, false),
  };
}

/** A span of a cell of the input as a whole number from 1 to `MAX_SPAN`, as the check reads it. */
function spanOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(Math.max(Math.trunc(value), 1), MAX_SPAN)
    : 1;
}

/**
 * Returns the number of columns of a table: the length that its `columnWidths` must have. Each
 * cell takes the first free column of its row, after the row spans from above. A program that
 * makes a table pass its widths only when their number is this count.
 */
export function countTableColumns(rows: readonly PDFTableRowInput[]): number {
  // The first row where each column is free again, after a row span.
  const busy: number[] = [];
  let width = 0;
  rows.forEach((row, r) => {
    const cells = Array.isArray(row) ? row : (row as { cells: PDFTableCellInput[] }).cells;
    let col = 0;
    for (const cell of Array.isArray(cells) ? cells : []) {
      while (col < MAX_COLUMNS && (busy[col] ?? 0) > r) {
        col += 1;
      }
      if (col >= MAX_COLUMNS) {
        break;
      }
      const own = typeof cell === 'object' && cell !== null ? cell : null;
      const colSpan = spanOf(own?.colSpan);
      let span = 1;
      while (span < colSpan && col + span < MAX_COLUMNS && (busy[col + span] ?? 0) <= r) {
        span += 1;
      }
      const until = r + Math.min(spanOf(own?.rowSpan), rows.length - r);
      for (let c = col; c < col + span; c += 1) {
        busy[c] = until;
      }
      col += span;
      width = Math.max(width, col);
    }
  });
  return width;
}

/**
 * Checks the content of an input and returns its full tree. Each missing value gets its default.
 * A wrong value gives a `PDFSmithError` that names the path of the value.
 */
export function readDocument(input: PDFDocumentParts): PDFDocument {
  const start = input.direction === 'rtl' ? 'right' : 'left';
  const text = blockStyle(input.style, 'style', {
    size: TEXT_SIZE,
    lineHeight: 1.4,
    spaceBefore: 0,
    spaceAfter: 8,
    keepWithNext: false,
    align: start,
    indent: 0,
    direction: input.direction,
  });
  const noteList = input.notes === undefined ? [] : list(input.notes, 'notes');
  const images = [...input.images];
  // A reference in the body takes the label of its note.
  const noteLabels = noteList.map((item, index) =>
    isFields(item) && item.label !== undefined
      ? string(item.label, `notes[${index}].label`, MAX_NAME)
      : String(index + 1),
  );
  const context: Context = {
    images,
    sources: new Map(images.map((src, index) => [src, index])),
    noteLabels,
    codeRun: input.codeFamily === undefined ? CODE_RUN : { ...PLAIN, family: input.codeFamily },
    withoutAlt: new Set(),
    anchors: new Set(),
    linked: new Set(),
  };
  const place: Place = { text, depth: 0 };
  const result = blocks(input.blocks, 'blocks', place, context);
  // A link goes only to an anchor of the body.
  const anchors = new Set(context.anchors);
  const size = text.size * NOTE_SCALE;
  const notePlace: Place = { text: { ...text, size, spaceAfter: 3 }, depth: 0 };
  const notes = noteList.map((item, index): PDFNote => {
    const path = `notes[${index}]`;
    const note = fields(item, path, ['label', 'size', 'blocks']);
    return {
      label: noteLabels[index],
      size: number(note.size, `${path}.size`, 0.5, MAX_FONT_SIZE, size),
      blocks: blocks(note.blocks, `${path}.blocks`, notePlace, context),
    };
  });
  return {
    blocks: result,
    notes,
    images,
    withoutAlt: [...context.withoutAlt],
    skippedHeadings: skippedHeadings(result, notes),
    missingAnchors: [...context.linked].filter((anchor) => !anchors.has(anchor)),
  };
}
