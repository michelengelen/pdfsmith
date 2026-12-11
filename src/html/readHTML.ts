/**
 * The reader of HTML: a text of HTML becomes the input of a render. The reader knows the elements
 * of a document (headings, paragraphs, lists, tables, images, quotes, and code) and the look that
 * the elements and the `style` attributes give to the text. It has no style sheets, no cascade,
 * and no layout of CSS. It runs no script, and it loads nothing.
 *
 * The result is plain data. The render checks it as each other input, so a text of HTML from a
 * source that the caller does not trust gives a file or a `PDFSmithError`.
 */
import { parse } from 'parse5';
import { PDFSmithError } from '../PDFSmithError';
import { HEADING_SIZES, TEXT_SIZE } from '../document';
import type {
  PDFBlockInput,
  PDFBlockStyleInput,
  PDFImageBlockInput,
  PDFInlineInput,
  PDFLinkInput,
  PDFListItemInput,
  PDFTableCellInput,
  PDFTableInput,
  PDFTableRowInput,
  PDFTextRunInput,
} from '../document';
import type { PDFRenderInput } from '../options';
import type { PDFAlign, PDFDirection, PDFListMarker, PDFListNumbering } from '../tree/types';
import { colorOf, declarations, lengthOf, numberOf } from './css';

/** The options of `readHTML`. */
export interface ReadHTMLOptions {
  /**
   * The address of the document. The reader resolves a relative address of a link or of an image
   * with it. Without it, a link with a relative address is text, and an image keeps its address.
   * @default The address of the element `base` of the document.
   */
  readonly baseURL?: string | undefined;
  /**
   * Called for each element that the reader does not put into the file, with the name of the
   * element: for example `style`, `svg`, `iframe`, `video`, and `input`.
   */
  readonly onSkip?: ((tagName: string) => void) | undefined;
}

// ---------------------------------------------------------------------------------------------
// The tree of the parser

interface Attribute {
  readonly name: string;
  readonly value: string;
}

/** A node of the tree of `parse5`. */
interface Node {
  readonly nodeName: string;
  readonly tagName?: string;
  readonly value?: string;
  readonly attrs?: readonly Attribute[];
  readonly childNodes?: readonly Node[];
}

function attribute(node: Node, name: string): string | undefined {
  const attrs = node.attrs;
  if (attrs !== undefined) {
    for (let index = 0; index < attrs.length; index += 1) {
      if (attrs[index].name === name) {
        return attrs[index].value;
      }
    }
  }
  return undefined;
}

function children(node: Node): readonly Node[] {
  return node.childNodes ?? [];
}

function isElement(node: Node, tagName: string): boolean {
  return node.tagName === tagName;
}

// ---------------------------------------------------------------------------------------------
// The limits and the names

/** The levels of elements that the reader goes into. A deeper element gives only its text. */
const MAX_ELEMENT_DEPTH = 400;
/** The levels of lists, quotes, tables, and figures of the result. A deeper one gives its blocks. */
const MAX_NEST = 100;
const MAX_CELLS = 1000;
const MAX_SPAN = 1000;
const MAX_LENGTH = 14400;
const MAX_NAME = 200;
const MAX_URL = 2048;
const MAX_ALT = 2000;
const MAX_ADDRESS = 3e7;
const MAX_COUNTER = 1e9;
const POINTS_PER_PIXEL = 0.75;
/** The indent of the description of a term, in points. */
const DESCRIPTION_INDENT = 30;

const WHITE_SPACE = /[\t\n\f\r ]+/g;
const ONLY_WHITE_SPACE = /^[\t\n\f\r ]*$/;
const LANGUAGE = /^[a-z]{1,8}(?:-[\da-z]{1,8})*$/i;
const LINK_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:', 'mailto:', 'tel:']);

/** The elements without content for the file. The reader says nothing about them. */
const SILENT: ReadonlySet<string> = new Set([
  'area',
  'base',
  'col',
  'colgroup',
  'datalist',
  'head',
  'link',
  'meta',
  'param',
  'rp',
  'script',
  'source',
  'template',
  'title',
  'track',
  'wbr',
]);

/** The elements that the reader skips and names to `onSkip`. */
const SKIPPED: ReadonlySet<string> = new Set([
  'audio',
  'canvas',
  'embed',
  'iframe',
  'input',
  'map',
  'math',
  'meter',
  'object',
  'progress',
  'select',
  'style',
  'svg',
  'textarea',
  'video',
]);

/** The elements that start and end a block, and have no other effect. */
const BLOCKS: ReadonlySet<string> = new Set([
  'address',
  'article',
  'aside',
  'body',
  'center',
  'dd',
  'details',
  'dialog',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'footer',
  'form',
  'header',
  'hgroup',
  'html',
  'legend',
  'li',
  'main',
  'nav',
  'optgroup',
  'option',
  'p',
  'search',
  'section',
  'summary',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
]);

/** The factor of each keyword of `font-size`, for the size of the text of the document. */
const SIZE_KEYWORDS: ReadonlyMap<string, number> = new Map([
  ['xx-small', 0.6],
  ['x-small', 0.75],
  ['small', 8 / 9],
  ['medium', 1],
  ['large', 1.2],
  ['x-large', 1.5],
  ['xx-large', 2],
  ['xxx-large', 3],
]);

const ALIGNS: ReadonlySet<string> = new Set(['left', 'center', 'right', 'justify', 'start', 'end']);

type Align = PDFAlign | 'start' | 'end';

// ---------------------------------------------------------------------------------------------
// The state

/** The target of a link. Each element `a` has its own object. */
interface LinkTarget {
  readonly url: string | null;
  readonly anchor: string | null;
  readonly title: string | null;
}

/**
 * The look that an element gives to its content. The first group is the look of a run. The second
 * group is the look of a block: only an element that starts a block changes it.
 */
interface Look {
  readonly bold: boolean | undefined;
  readonly italic: boolean | undefined;
  readonly underline: boolean | undefined;
  readonly strike: boolean | undefined;
  readonly code: boolean;
  readonly color: string | undefined;
  readonly highlight: string | undefined;
  /** The font size in points, or `undefined` for the size of the block. */
  readonly size: number | undefined;
  readonly verticalAlign: 'superscript' | 'subscript' | undefined;
  /** The language of the run, when it is not the language of its block. */
  readonly lang: string | undefined;
  readonly link: LinkTarget | null;
  /** Whether the white space of the text stays. */
  readonly pre: boolean;
  /** Whether the text is in an element `pre`: the text is a code block. */
  readonly inCode: boolean;

  readonly align: Align | undefined;
  readonly direction: PDFDirection;
  readonly blockLang: string | undefined;
  readonly lineHeight: number | undefined;
  readonly indent: number;
  /** The font size of a block without a size, for a length in `em`. */
  readonly base: number;
}

type Mutable<Type> = { -readonly [Key in keyof Type]: Type[Key] };

type Run = Mutable<PDFTextRunInput>;
type Part = Run | { kind: 'break' } | { kind: 'anchor'; name: string };
type Link = Mutable<Omit<PDFLinkInput, 'content'>> & { content: (Run | { kind: 'break' })[] };
type Block = Exclude<PDFBlockInput, string>;

/** The blocks of one place of the result, and the text of the block that is open. */
interface Flow {
  readonly blocks: PDFBlockInput[];
  /** The parts of the open block. */
  parts: (Part | Link)[];
  /** The look at the first part of the open block. */
  look: Look | null;
  /** Whether a space at the start of the next text goes away. */
  trim: boolean;
  /** The kind of the open block: a paragraph, a caption, or the level of a heading. */
  kind: 'paragraph' | 'caption' | 1 | 2 | 3 | 4 | 5 | 6;
  /** The space above and below the open block, from the margins of its element. */
  space: { before: number | undefined; after: number | undefined } | null;
  /** Whether the next block does not go to another page than the one after it. */
  keep: boolean;
  /** The alignment that the place gives to its blocks: the alignment of a cell. */
  readonly align: Align | undefined;
  /** The levels of lists, quotes, tables, and figures around the place. */
  readonly nest: number;
  /** Whether the place is in a figure: a caption is a caption. */
  readonly figure: boolean;
  /** The last run and its look and link, to add the next text of the same look to it. */
  lastRun: Run | null;
  lastLook: Look | null;
  open: { target: LinkTarget; link: Link } | null;
  /** Whether the open block lost a line break at its end. */
  broke: boolean;
}

interface Context {
  readonly baseURL: string | undefined;
  readonly skip: (tagName: string) => void;
  /** The language and the direction of the document. */
  readonly lang: string | undefined;
  readonly direction: PDFDirection;
  /** The ids of the document. */
  readonly ids: Set<string>;
  /** The ids that a link of the document goes to. */
  readonly targets: Set<string>;
  /** The ids with an anchor in the result. */
  readonly anchored: Set<string>;
  /** The anchors for the next block with text. */
  readonly anchors: string[];
}

function flowOf(nest: number, figure: boolean, align: Align | undefined): Flow {
  return {
    blocks: [],
    parts: [],
    look: null,
    trim: true,
    kind: 'paragraph',
    space: null,
    keep: false,
    align,
    nest,
    figure,
    lastRun: null,
    lastLook: null,
    open: null,
    broke: false,
  };
}

// ---------------------------------------------------------------------------------------------
// The text of a block

function runOf(text: string, look: Look): Run {
  const run: Run = { text };
  if (look.bold !== undefined) {
    run.bold = look.bold;
  }
  if (look.italic !== undefined) {
    run.italic = look.italic;
  }
  if (look.underline !== undefined) {
    run.underline = look.underline;
  }
  if (look.strike !== undefined) {
    run.strike = look.strike;
  }
  if (look.code) {
    run.code = true;
  }
  if (look.color !== undefined) {
    run.color = look.color;
  }
  if (look.highlight !== undefined) {
    run.highlight = look.highlight;
  }
  if (look.size !== undefined) {
    run.size = look.size;
  }
  if (look.verticalAlign !== undefined) {
    run.verticalAlign = look.verticalAlign;
  }
  if (look.lang !== undefined) {
    run.lang = look.lang;
  }
  return run;
}

/** Adds a run or a line break to the open block, in the link of its look. */
function push(flow: Flow, part: Run | { kind: 'break' }, look: Look): void {
  flow.look ??= look;
  const target = look.link;
  if (target === null) {
    flow.parts.push(part);
    flow.open = null;
    return;
  }
  if (flow.open === null || flow.open.target !== target) {
    const link: Link = { kind: 'link', content: [] };
    if (target.url !== null) {
      link.url = target.url;
    }
    if (target.anchor !== null) {
      link.anchor = target.anchor;
    }
    if (target.title !== null) {
      link.title = target.title;
    }
    flow.parts.push(link);
    flow.open = { target, link };
  }
  flow.open.link.content.push(part);
}

function addText(flow: Flow, value: string, look: Look): void {
  let text = value;
  if (!look.pre) {
    text = text.replace(WHITE_SPACE, ' ');
    if (flow.trim && text.startsWith(' ')) {
      text = text.slice(1);
    }
  }
  if (text === '') {
    return;
  }
  flow.trim = !look.pre && text.endsWith(' ');
  if (flow.lastRun !== null && flow.lastLook === look) {
    flow.lastRun.text += text;
    return;
  }
  const run = runOf(text, look);
  push(flow, run, look);
  flow.lastRun = run;
  flow.lastLook = look;
}

/** The list that has the last run or break of the open block. */
function lastList(flow: Flow): (Part | Link)[] | (Run | { kind: 'break' })[] {
  const last = flow.parts.at(-1);
  return last !== undefined && 'content' in last && last.kind === 'link'
    ? last.content
    : flow.parts;
}

/** Removes the space at the end of the open block. */
function trimEnd(flow: Flow): void {
  const run = flow.lastRun;
  if (run === null || flow.lastLook === null || flow.lastLook.pre || !run.text.endsWith(' ')) {
    return;
  }
  run.text = run.text.slice(0, -1);
  if (run.text === '') {
    const list = lastList(flow);
    if (list.at(-1) === run) {
      list.pop();
      if (list !== flow.parts && list.length === 0) {
        flow.parts.pop();
        flow.open = null;
      }
    }
    flow.lastRun = null;
    flow.lastLook = null;
  }
}

function addBreak(flow: Flow, look: Look): void {
  trimEnd(flow);
  push(flow, { kind: 'break' }, look);
  flow.trim = true;
  flow.lastRun = null;
  flow.lastLook = null;
}

/** The text runs of the parts of a block, also in its links. */
function runsOf(parts: readonly (Part | Link)[]): Run[] {
  const runs: Run[] = [];
  for (const part of parts) {
    if ('content' in part && part.kind === 'link') {
      for (const item of part.content) {
        if ('text' in item) {
          runs.push(item);
        }
      }
    } else if ('text' in part) {
      runs.push(part);
    }
  }
  return runs;
}

function isPlain(part: Part | Link): part is Run {
  if (!('text' in part)) {
    return false;
  }
  for (const key in part) {
    if (key !== 'text') {
      return false;
    }
  }
  return true;
}

/** The content of a block: a run that has only its text is a text. */
function contentOf(parts: readonly (Part | Link)[]): string | PDFInlineInput[] {
  const content = parts.map((part): PDFInlineInput => {
    if (isPlain(part)) {
      return part.text;
    }
    if ('content' in part && part.kind === 'link') {
      const inner = part.content.map((item) => (isPlain(item) ? item.text : item));
      return {
        ...part,
        content: inner.length === 1 && typeof inner[0] === 'string' ? inner[0] : inner,
      };
    }
    return part;
  });
  return content.length === 1 && typeof content[0] === 'string' ? content[0] : content;
}

/** Ends the open block of a place and adds it to the blocks. */
function flush(flow: Flow, context: Context): void {
  trimEnd(flow);
  // A line break at the end of a block gives no line.
  const last = flow.parts.at(-1);
  if (last !== undefined && 'content' in last && last.kind === 'link') {
    if (last.content.at(-1)?.kind === 'break') {
      last.content.pop();
      flow.broke = true;
    }
    if (last.content.length === 0) {
      flow.parts.pop();
    }
  } else if (last !== undefined && 'kind' in last && last.kind === 'break') {
    flow.parts.pop();
    flow.broke = true;
  }
  const parts = flow.parts;
  const look = flow.look;
  const broke = flow.broke;
  flow.parts = [];
  flow.look = null;
  flow.trim = true;
  flow.lastRun = null;
  flow.lastLook = null;
  flow.open = null;
  flow.broke = false;
  // An anchor without text waits for the next block.
  if (parts.every((part) => 'kind' in part && part.kind === 'anchor')) {
    for (const part of parts) {
      context.anchors.push((part as { name: string }).name);
    }
    if (!broke || look === null) {
      return;
    }
  }
  if (look === null) {
    return;
  }
  const style: Mutable<PDFBlockStyleInput> = {};
  if (look.align !== undefined && look.align !== flow.align) {
    style.align = look.align;
  }
  if (look.direction !== context.direction) {
    style.direction = look.direction;
  }
  if (look.lineHeight !== undefined) {
    style.lineHeight = look.lineHeight;
  }
  if (look.indent > 0) {
    style.indent = Math.min(look.indent, MAX_LENGTH);
  }
  if (flow.space?.before !== undefined) {
    style.spaceBefore = flow.space.before;
  }
  if (flow.space?.after !== undefined) {
    style.spaceAfter = flow.space.after;
  }
  if (flow.keep) {
    style.keepWithNext = true;
  }
  // One size for all the text of the block is the size of the block.
  const runs = runsOf(parts);
  const size = runs[0]?.size;
  if (size !== undefined && size !== null && runs.every((run) => run.size === size)) {
    style.size = size;
    for (const run of runs) {
      delete run.size;
    }
  }
  const anchors = context.anchors.splice(0);
  const lang = look.blockLang !== context.lang ? look.blockLang : undefined;
  const content = contentOf(parts);
  let styled = false;
  for (const key in style) {
    styled = key !== '';
  }
  const kind = flow.kind;
  if (kind === 'paragraph' && !styled && anchors.length === 0 && lang === undefined) {
    flow.blocks.push(typeof content === 'string' ? content : { kind, content });
    return;
  }
  const block: Mutable<Extract<Block, { kind: 'paragraph' | 'heading' | 'caption' }>> =
    typeof kind === 'number' ? { kind: 'heading', level: kind, content } : { kind, content };
  if (styled) {
    block.style = style;
  }
  if (anchors.length > 0) {
    block.anchors = anchors;
  }
  if (lang !== undefined) {
    block.lang = lang;
  }
  flow.blocks.push(block);
}

// ---------------------------------------------------------------------------------------------
// The look of an element

function languageOf(value: string | undefined): string | undefined {
  return value !== undefined && value.length <= 35 && LANGUAGE.test(value) ? value : undefined;
}

function alignOf(value: string | undefined): Align | undefined {
  const name = value?.trim().toLowerCase();
  return name !== undefined && ALIGNS.has(name) ? (name as Align) : undefined;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** The font size of CSS in points, or `undefined`. `parent` is the size of the parent. */
function fontSizeOf(value: string, parent: number): number | undefined {
  const name = value.trim().toLowerCase();
  const keyword = SIZE_KEYWORDS.get(name);
  let size: number | undefined;
  if (keyword !== undefined) {
    size = TEXT_SIZE * keyword;
  } else if (name === 'smaller') {
    size = parent / 1.2;
  } else if (name === 'larger') {
    size = parent * 1.2;
  } else if (name.endsWith('%')) {
    const percent = numberOf(name);
    size = percent === null ? undefined : (parent * percent.value) / 100;
  } else {
    size = lengthOf(name, parent, TEXT_SIZE);
  }
  return size === undefined || !(size > 0) ? undefined : clamp(size, 1, 1000);
}

/** The color of a property, for a look: `undefined` for a value without a color. */
function lookColor(value: string | undefined): string | undefined {
  return colorOf(value) ?? undefined;
}

/**
 * The look of the content of an element. `block` is whether the element starts a block: only then
 * the alignment, the direction, the language of the block, and the indent change.
 */
function lookOf(
  node: Node,
  tagName: string,
  css: ReadonlyMap<string, string>,
  look: Look,
  block: boolean,
): Look {
  let next: Mutable<Look> | null = null;
  const edit = (): Mutable<Look> => {
    next ??= { ...look };
    return next;
  };
  const parentSize = look.size ?? look.base;
  switch (tagName) {
    case 'b':
    case 'strong':
      edit().bold = true;
      break;
    case 'i':
    case 'em':
    case 'cite':
    case 'var':
    case 'dfn':
    case 'address':
      edit().italic = true;
      break;
    case 'u':
    case 'ins':
      edit().underline = true;
      break;
    case 's':
    case 'strike':
    case 'del':
      edit().strike = true;
      break;
    case 'code':
    case 'kbd':
    case 'samp':
    case 'tt':
      if (!look.inCode) {
        edit().code = true;
      }
      break;
    case 'sup':
      edit().verticalAlign = 'superscript';
      break;
    case 'sub':
      edit().verticalAlign = 'subscript';
      break;
    case 'mark':
      edit().highlight = '#FFFF00';
      break;
    case 'small':
      edit().size = clamp(parentSize / 1.2, 1, 1000);
      break;
    case 'big':
      edit().size = clamp(parentSize * 1.2, 1, 1000);
      break;
    case 'center':
      edit().align = 'center';
      break;
    case 'font': {
      const color = lookColor(attribute(node, 'color'));
      if (color !== undefined) {
        edit().color = color;
      }
      break;
    }
    case 'th':
      // A header cell has bold text in the middle, as in a browser.
      if (look.bold === undefined) {
        edit().bold = true;
      }
      break;
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const size = HEADING_SIZES[Number(tagName[1]) - 1];
      if (look.size !== undefined) {
        edit().size = clamp((look.size * size) / TEXT_SIZE, 1, 1000);
      }
      edit().base = size;
      break;
    }
    default:
  }

  const weight = css.get('font-weight')?.toLowerCase();
  if (weight !== undefined) {
    if (weight === 'bold' || weight === 'bolder') {
      edit().bold = true;
    } else if (weight === 'normal' || weight === 'lighter') {
      edit().bold = false;
    } else if (/^\d+$/.test(weight)) {
      edit().bold = Number(weight) >= 600;
    }
  }
  const fontStyle = css.get('font-style')?.toLowerCase();
  if (fontStyle !== undefined) {
    if (fontStyle === 'italic' || fontStyle.startsWith('oblique')) {
      edit().italic = true;
    } else if (fontStyle === 'normal') {
      edit().italic = false;
    }
  }
  const decoration = (css.get('text-decoration-line') ?? css.get('text-decoration'))?.toLowerCase();
  if (decoration !== undefined) {
    const words = decoration.split(/\s+/);
    if (words.includes('none')) {
      edit().underline = false;
      edit().strike = false;
    }
    if (words.includes('underline')) {
      edit().underline = true;
    }
    if (words.includes('line-through')) {
      edit().strike = true;
    }
  }
  const color = lookColor(css.get('color'));
  if (color !== undefined) {
    edit().color = color;
  }
  const fontSize = css.get('font-size');
  if (fontSize !== undefined) {
    const size = fontSizeOf(fontSize, parentSize);
    if (size !== undefined) {
      edit().size = size;
    }
  }
  const whiteSpace = css.get('white-space')?.toLowerCase();
  if (whiteSpace !== undefined) {
    edit().pre = whiteSpace === 'pre' || whiteSpace === 'pre-wrap' || whiteSpace === 'break-spaces';
  }
  const language = languageOf(attribute(node, 'lang'));

  if (block) {
    if (language !== undefined) {
      edit().blockLang = language;
      edit().lang = undefined;
    }
    const align = alignOf(css.get('text-align')) ?? alignOf(attribute(node, 'align'));
    if (align !== undefined) {
      edit().align = align;
    }
    const direction = (css.get('direction') ?? attribute(node, 'dir'))?.trim().toLowerCase();
    if (direction === 'ltr' || direction === 'rtl') {
      edit().direction = direction;
    }
    const lineHeight = css.get('line-height')?.toLowerCase();
    if (lineHeight !== undefined) {
      const number = numberOf(lineHeight);
      const em = next === null ? parentSize : ((next as Look).size ?? (next as Look).base);
      let factor: number | undefined;
      if (lineHeight === 'normal') {
        edit().lineHeight = undefined;
      } else if (number !== null && number.unit === '') {
        factor = number.value;
      } else if (number !== null && number.unit === '%') {
        factor = number.value / 100;
      } else {
        const length = lengthOf(lineHeight, em, TEXT_SIZE);
        factor = length === undefined ? undefined : length / em;
      }
      if (factor !== undefined && factor > 0) {
        edit().lineHeight = clamp(factor, 0.5, 10);
      }
    }
    const margin = lengthOf(
      css.get('margin-left') ?? css.get('padding-left'),
      parentSize,
      TEXT_SIZE,
    );
    if (margin !== undefined && margin > 0) {
      edit().indent = Math.min(look.indent + margin, MAX_LENGTH);
    }
  } else {
    if (language !== undefined && language !== look.blockLang) {
      edit().lang = language;
    }
    const highlight = colorOf(css.get('background-color') ?? css.get('background'));
    if (highlight !== undefined && highlight !== null) {
      edit().highlight = highlight;
    }
    const vertical = css.get('vertical-align')?.toLowerCase();
    if (vertical === 'super') {
      edit().verticalAlign = 'superscript';
    } else if (vertical === 'sub') {
      edit().verticalAlign = 'subscript';
    } else if (vertical === 'baseline') {
      edit().verticalAlign = undefined;
    }
  }
  return next ?? look;
}

// ---------------------------------------------------------------------------------------------
// The elements

/** The text of a node and of each node in it, without a recursion. */
function textOf(node: Node): string {
  let text = '';
  const stack: Node[] = [node];
  while (stack.length > 0) {
    const item = stack.pop()!;
    if (item.nodeName === '#text') {
      text += item.value ?? '';
    } else if (
      item.tagName === undefined ||
      !(SILENT.has(item.tagName) || SKIPPED.has(item.tagName))
    ) {
      const list = children(item);
      for (let index = list.length - 1; index >= 0; index -= 1) {
        stack.push(list[index]);
      }
    }
  }
  return text;
}

function isBreak(value: string | undefined): boolean {
  const name = value?.trim().toLowerCase();
  return name === 'page' || name === 'always' || name === 'left' || name === 'right';
}

/** A length of an attribute or of a property in points: a number without a unit is in pixels. */
function sizeOf(value: string | undefined, look: Look): number | undefined {
  const number = numberOf(value);
  if (number === null) {
    return undefined;
  }
  const length =
    number.unit === ''
      ? number.value * POINTS_PER_PIXEL
      : lengthOf(value, look.size ?? look.base, TEXT_SIZE);
  return length === undefined || !(length > 0) ? undefined : Math.min(length, MAX_LENGTH);
}

/** The target of the `href` of a link, or `null` for an address that a file cannot have. */
function linkOf(node: Node, context: Context): LinkTarget | null {
  const href = attribute(node, 'href')?.trim();
  if (href === undefined || href === '') {
    return null;
  }
  const given = attribute(node, 'title')?.trim();
  const title = given === undefined || given === '' ? null : given.slice(0, MAX_ALT);
  if (href.startsWith('#')) {
    const name = idOf(href.slice(1));
    return name !== undefined && context.ids.has(name) ? { url: null, anchor: name, title } : null;
  }
  // An absolute address stays as the document has it. A relative one needs the address of the
  // document.
  let url: URL;
  let text = href;
  try {
    url = new URL(href);
  } catch {
    try {
      url = new URL(href, context.baseURL);
      text = url.href;
    } catch {
      return null;
    }
  }
  return LINK_PROTOCOLS.has(url.protocol) && text.length <= MAX_URL
    ? { url: text, anchor: null, title }
    : null;
}

/** The name of the anchor of a fragment or of an id, or `undefined`. */
function idOf(value: string | undefined): string | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }
  let name = value;
  try {
    name = decodeURIComponent(value);
  } catch {
    // The value is not an encoded text.
  }
  return name.length <= MAX_NAME ? name : undefined;
}

function image(
  node: Node,
  flow: Flow,
  look: Look,
  css: ReadonlyMap<string, string>,
  context: Context,
): void {
  let src = attribute(node, 'src')?.trim();
  if (
    src !== undefined &&
    src !== '' &&
    context.baseURL !== undefined &&
    !src.startsWith('data:')
  ) {
    try {
      src = new URL(src, context.baseURL).href;
    } catch {
      // The address stays as it is.
    }
  }
  if (src === undefined || src === '' || src.length > MAX_ADDRESS) {
    context.skip('img');
    return;
  }
  flush(flow, context);
  const block: Mutable<PDFImageBlockInput> = { kind: 'image', src };
  // An empty alternative text marks an image that only decorates the page.
  const alt = attribute(node, 'alt')?.trim();
  if (alt !== undefined) {
    block.alt = alt.slice(0, MAX_ALT);
  }
  const width = css.get('width') ?? attribute(node, 'width');
  const percent = numberOf(width);
  if (percent !== null && percent.unit === '%') {
    if (percent.value > 0) {
      block.width = `${clamp(percent.value, 0, 100)}%`;
    }
  } else {
    const points = sizeOf(width, look);
    if (points !== undefined) {
      block.width = points;
    }
  }
  const height = sizeOf(css.get('height') ?? attribute(node, 'height'), look);
  if (height !== undefined) {
    block.height = height;
  }
  if (look.align === 'center') {
    block.align = 'center';
  } else if (look.align === 'right' || (look.align === 'end' && look.direction === 'ltr')) {
    block.align = 'right';
  } else if (look.align === 'left' || (look.align === 'end' && look.direction === 'rtl')) {
    block.align = 'left';
  }
  flow.blocks.push(block);
}

/** The whole number of an attribute, or `undefined`. */
function integerOf(value: string | undefined): number | undefined {
  if (value === undefined || !/^\s*[+-]?\d+/.test(value)) {
    return undefined;
  }
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) ? clamp(number, -MAX_COUNTER, MAX_COUNTER) : undefined;
}

const ROMAN: readonly (readonly [number, string])[] = [
  [1000, 'm'],
  [900, 'cm'],
  [500, 'd'],
  [400, 'cd'],
  [100, 'c'],
  [90, 'xc'],
  [50, 'l'],
  [40, 'xl'],
  [10, 'x'],
  [9, 'ix'],
  [5, 'v'],
  [4, 'iv'],
  [1, 'i'],
];

/** The text of the number of an item of an ordered list. */
function counterText(value: number, numbering: PDFListNumbering): string {
  const lower = numbering === 'LowerAlpha' || numbering === 'LowerRoman';
  let text = '';
  if ((numbering === 'LowerRoman' || numbering === 'UpperRoman') && value >= 1 && value <= 3999) {
    let rest = value;
    for (const [amount, letters] of ROMAN) {
      while (rest >= amount) {
        text += letters;
        rest -= amount;
      }
    }
  } else if ((numbering === 'LowerAlpha' || numbering === 'UpperAlpha') && value >= 1) {
    for (let rest = value; rest > 0; rest = Math.floor((rest - 1) / 26)) {
      text = String.fromCharCode(97 + ((rest - 1) % 26)) + text;
    }
  } else {
    return String(value);
  }
  return lower ? text : text.toUpperCase();
}

const LIST_TYPES: ReadonlyMap<string, PDFListNumbering> = new Map([
  ['1', 'Decimal'],
  ['a', 'LowerAlpha'],
  ['A', 'UpperAlpha'],
  ['i', 'LowerRoman'],
  ['I', 'UpperRoman'],
  ['decimal', 'Decimal'],
  ['lower-alpha', 'LowerAlpha'],
  ['lower-latin', 'LowerAlpha'],
  ['upper-alpha', 'UpperAlpha'],
  ['upper-latin', 'UpperAlpha'],
  ['lower-roman', 'LowerRoman'],
  ['upper-roman', 'UpperRoman'],
  ['disc', 'Disc'],
  ['circle', 'Circle'],
  ['square', 'Square'],
  ['none', 'None'],
]);

/** The check box at the start of an item of a task list, or `null`. */
function checkBoxOf(item: Node): Node | null {
  let node = item;
  for (let level = 0; level < 3; level += 1) {
    const first = children(node).find(
      (child) =>
        child.nodeName !== '#comment' &&
        !(child.nodeName === '#text' && ONLY_WHITE_SPACE.test(child.value ?? '')),
    );
    if (first === undefined || first.tagName === undefined) {
      return null;
    }
    if (isElement(first, 'input')) {
      return attribute(first, 'type')?.toLowerCase() === 'checkbox' ? first : null;
    }
    if (!isElement(first, 'p') && !isElement(first, 'label')) {
      return null;
    }
    node = first;
  }
  return null;
}

interface Reader {
  readonly context: Context;
  /** The check box that the reader skips: the list has its state. */
  box: Node | null;
}

function walkChildren(reader: Reader, node: Node, flow: Flow, look: Look, depth: number): void {
  const list = children(node);
  for (let index = 0; index < list.length; index += 1) {
    walk(reader, list[index], flow, look, depth);
  }
}

/** The blocks of the content of an element, in a place of their own. */
function blocksOf(
  reader: Reader,
  node: Node,
  flow: Flow,
  look: Look,
  depth: number,
  options: { figure?: boolean; align?: Align | undefined } = {},
): PDFBlockInput[] {
  const inner = flowOf(flow.nest + 1, options.figure === true, options.align);
  walkChildren(reader, node, inner, look, depth + 1);
  flush(inner, reader.context);
  return inner.blocks;
}

function list(
  reader: Reader,
  node: Node,
  flow: Flow,
  look: Look,
  depth: number,
  css: ReadonlyMap<string, string>,
): void {
  const ordered = isElement(node, 'ol');
  const type =
    LIST_TYPES.get(
      (css.get('list-style-type') ?? css.get('list-style') ?? '').trim().toLowerCase(),
    ) ??
    LIST_TYPES.get(attribute(node, 'type')?.trim() ?? '') ??
    LIST_TYPES.get(attribute(node, 'type')?.trim().toLowerCase() ?? '');
  const itemLook: Look = look.indent === 0 ? look : { ...look, indent: 0 };
  const nodes = children(node).filter(
    (child) => child.tagName !== undefined || !ONLY_WHITE_SPACE.test(child.value ?? ''),
  );
  const reversed = ordered && attribute(node, 'reversed') !== undefined;
  const count = nodes.filter((child) => isElement(child, 'li')).length;
  let counter = integerOf(attribute(node, 'start')) ?? (reversed ? count : 1);
  const start = counter;
  let plain = !reversed;
  const items: { blocks: PDFBlockInput[]; counter: number; checked: boolean | undefined }[] = [];
  let stray: Flow | null = null;
  const endStray = () => {
    if (stray !== null) {
      flush(stray, reader.context);
      if (stray.blocks.length > 0) {
        items.push({ blocks: stray.blocks, counter, checked: undefined });
        counter += reversed ? -1 : 1;
      }
      stray = null;
    }
  };
  for (const child of nodes) {
    if (child.nodeName === '#comment') {
      continue;
    }
    if (!isElement(child, 'li')) {
      // Content of a list outside an item is an item.
      stray ??= flowOf(flow.nest + 1, false, undefined);
      walk(reader, child, stray, itemLook, depth + 1);
      continue;
    }
    endStray();
    const value = ordered ? integerOf(attribute(child, 'value')) : undefined;
    if (value !== undefined) {
      counter = value;
      plain = false;
    }
    const box = ordered ? null : checkBoxOf(child);
    const before = reader.box;
    reader.box = box;
    const childCSS = declarations(attribute(child, 'style'));
    const blocks = blocksOf(
      reader,
      child,
      flow,
      lookOf(child, 'li', childCSS, itemLook, true),
      depth,
    );
    reader.box = before;
    items.push({
      blocks,
      counter,
      checked: box === null ? undefined : attribute(box, 'checked') !== undefined,
    });
    counter += reversed ? -1 : 1;
  }
  endStray();
  if (items.length === 0) {
    return;
  }
  const task = !ordered && items.some((item) => item.checked !== undefined);
  let numbering: PDFListNumbering = ordered ? 'Decimal' : 'Disc';
  if (
    type !== undefined &&
    (ordered || type === 'Disc' || type === 'Circle' || type === 'Square' || type === 'None')
  ) {
    numbering = type;
  }
  const numbered =
    numbering !== 'Disc' &&
    numbering !== 'Circle' &&
    numbering !== 'Square' &&
    numbering !== 'None';
  // The render makes the numbers of a decimal list that counts up from a start of 0 or more.
  const simple = ordered && numbering === 'Decimal' && plain && start >= 0;
  const result = items.map((item): PDFListItemInput => {
    let marker: PDFListMarker | undefined;
    if (task) {
      marker = item.checked === undefined ? { kind: 'disc' } : undefined;
    } else if (numbering === 'None') {
      marker = { kind: 'text', text: '' };
    } else if (numbered) {
      marker = simple
        ? undefined
        : { kind: 'text', text: `${counterText(item.counter, numbering)}.` };
    } else if (numbering !== 'Disc') {
      marker = { kind: numbering === 'Circle' ? 'circle' : 'square' };
    }
    if (marker !== undefined) {
      return { blocks: item.blocks, marker };
    }
    if (item.checked !== undefined) {
      return { blocks: item.blocks, checked: item.checked };
    }
    return item.blocks.length === 1 && typeof item.blocks[0] === 'string'
      ? item.blocks[0]
      : item.blocks;
  });
  const block: Mutable<Extract<Block, { kind: 'list' }>> = { kind: 'list', items: result };
  if (task) {
    block.listKind = 'task';
  } else if (ordered || numbered) {
    block.listKind = 'ordered';
    if (simple && start !== 1) {
      block.start = start;
    }
  }
  if (!task && numbering !== (block.listKind === 'ordered' ? 'Decimal' : 'Disc')) {
    block.numbering = numbering;
  }
  if (look.direction !== reader.context.direction) {
    block.style = { direction: look.direction };
  }
  flow.blocks.push(block);
}

const VERTICAL: ReadonlySet<string> = new Set(['top', 'middle', 'bottom']);

function table(
  reader: Reader,
  node: Node,
  flow: Flow,
  look: Look,
  depth: number,
  css: ReadonlyMap<string, string>,
): void {
  const context = reader.context;
  const head: [Node, Look][] = [];
  const body: [Node, Look][] = [];
  const foot: [Node, Look][] = [];
  const widths: (number | null)[] = [];
  let caption: Node | null = null;
  const addColumn = (column: Node) => {
    const width = sizeOf(
      declarations(attribute(column, 'style')).get('width') ?? attribute(column, 'width'),
      look,
    );
    const span = clamp(integerOf(attribute(column, 'span')) ?? 1, 1, MAX_CELLS);
    for (let index = 0; index < span && widths.length < MAX_CELLS; index += 1) {
      widths.push(width ?? null);
    }
  };
  const inner: Look = look.indent === 0 ? look : { ...look, indent: 0 };
  for (const child of children(node)) {
    switch (child.tagName) {
      case 'caption':
        caption ??= child;
        break;
      case 'colgroup': {
        const columns = children(child).filter((item) => isElement(item, 'col'));
        if (columns.length === 0) {
          addColumn(child);
        } else {
          columns.forEach(addColumn);
        }
        break;
      }
      case 'col':
        addColumn(child);
        break;
      case 'thead':
      case 'tbody':
      case 'tfoot': {
        const rows = child.tagName === 'thead' ? head : child.tagName === 'tfoot' ? foot : body;
        const sectionLook = lookOf(
          child,
          child.tagName,
          declarations(attribute(child, 'style')),
          inner,
          true,
        );
        for (const row of children(child)) {
          if (isElement(row, 'tr')) {
            rows.push([row, sectionLook]);
          }
        }
        break;
      }
      case 'tr':
        body.push([child, inner]);
        break;
      default:
    }
  }
  const rows: PDFTableRowInput[] = [];
  const headerRows = head.length;
  for (const [row, sectionLook] of [...head, ...body, ...foot]) {
    const rowCSS = declarations(attribute(row, 'style'));
    const rowLook = lookOf(row, 'tr', rowCSS, sectionLook, true);
    const rowFill = colorOf(
      rowCSS.get('background-color') ?? rowCSS.get('background') ?? attribute(row, 'bgcolor'),
    );
    const rowVertical = (rowCSS.get('vertical-align') ?? attribute(row, 'valign'))
      ?.trim()
      .toLowerCase();
    const cells: PDFTableCellInput[] = [];
    for (const cell of children(row)) {
      const tagName = cell.tagName;
      if ((tagName !== 'td' && tagName !== 'th') || cells.length >= MAX_CELLS) {
        continue;
      }
      const cellCSS = declarations(attribute(cell, 'style'));
      let cellLook = lookOf(cell, tagName, cellCSS, rowLook, true);
      const own = alignOf(cellCSS.get('text-align')) ?? alignOf(attribute(cell, 'align'));
      if (tagName === 'th' && own === undefined && rowLook.align === undefined) {
        cellLook = { ...cellLook, align: 'center' };
      }
      const blocks = blocksOf(reader, cell, flow, cellLook, depth, { align: cellLook.align });
      const result: Mutable<Exclude<PDFTableCellInput, string>> = {};
      const only = blocks.length === 1 ? blocks[0] : undefined;
      if (blocks.length === 0) {
        result.content = '';
      } else if (typeof only === 'string') {
        result.content = only;
      } else if (
        only !== undefined &&
        only.kind === 'paragraph' &&
        Object.keys(only).length === 2
      ) {
        result.content = only.content;
      } else {
        result.blocks = blocks;
      }
      const colSpan = integerOf(attribute(cell, 'colspan'));
      if (colSpan !== undefined && colSpan > 1) {
        result.colSpan = Math.min(colSpan, MAX_SPAN);
      }
      const rowSpan = integerOf(attribute(cell, 'rowspan'));
      if (rowSpan !== undefined && rowSpan > 1) {
        result.rowSpan = Math.min(rowSpan, MAX_SPAN);
      }
      const header = tagName === 'th';
      if (header !== rows.length < headerRows) {
        result.header = header;
      }
      const fill =
        colorOf(
          cellCSS.get('background-color') ??
            cellCSS.get('background') ??
            attribute(cell, 'bgcolor'),
        ) ?? rowFill;
      if (fill !== undefined && fill !== null) {
        result.background = fill;
      }
      const vertical =
        (cellCSS.get('vertical-align') ?? attribute(cell, 'valign'))?.trim().toLowerCase() ??
        rowVertical;
      // The content of a cell is in the middle of the cell, as in a browser.
      result.verticalAlign =
        vertical !== undefined && VERTICAL.has(vertical) ? (vertical as 'top') : 'middle';
      if (cellLook.align !== undefined) {
        result.align = cellLook.align;
      }
      cells.push(result);
    }
    if (cells.length > 0) {
      rows.push(cells);
    }
  }
  if (rows.length === 0 && caption === null) {
    return;
  }
  const block: Mutable<PDFTableInput> = { kind: 'table', rows };
  if (headerRows > 0) {
    block.headerRows = Math.min(headerRows, rows.length);
  }
  if (widths.some((width) => width !== null)) {
    block.columnWidths = widths;
  }
  if (caption !== null) {
    const captionFlow = flowOf(flow.nest + 1, true, undefined);
    captionFlow.kind = 'caption';
    walkChildren(
      reader,
      caption,
      captionFlow,
      lookOf(caption, 'caption', declarations(attribute(caption, 'style')), inner, true),
      depth + 1,
    );
    flush(captionFlow, context);
    const first = captionFlow.blocks[0];
    if (first !== undefined && typeof first !== 'string' && first.kind === 'caption') {
      block.caption = first;
    }
  }
  const style: Mutable<NonNullable<PDFTableInput['style']>> = {};
  const border = integerOf(attribute(node, 'border'));
  const borderStyle = (css.get('border') ?? css.get('border-style'))?.toLowerCase();
  if (border === 0 || borderStyle === 'none' || borderStyle === '0') {
    style.border = null;
    style.borderWidth = 0;
  }
  const padding = sizeOf(attribute(node, 'cellpadding'), look);
  if (padding !== undefined || attribute(node, 'cellpadding')?.trim() === '0') {
    style.paddingX = padding ?? 0;
    style.paddingY = padding ?? 0;
  }
  if (Object.keys(style).length > 0) {
    block.style = style;
  }
  if (look.direction !== context.direction) {
    block.direction = look.direction;
  }
  flow.blocks.push(block);
}

/** Reads a node into a place. `depth` is the number of elements around the node. */
function walk(reader: Reader, node: Node, flow: Flow, look: Look, depth: number): void {
  const context = reader.context;
  if (node.nodeName === '#text') {
    addText(flow, node.value ?? '', look);
    return;
  }
  const tagName = node.tagName;
  if (tagName === undefined || SILENT.has(tagName) || node === reader.box) {
    return;
  }
  if (SKIPPED.has(tagName)) {
    context.skip(tagName);
    return;
  }
  if (attribute(node, 'hidden') !== undefined) {
    return;
  }
  const css = declarations(attribute(node, 'style'));
  const display = css.get('display')?.toLowerCase();
  if (display === 'none' || css.get('visibility')?.toLowerCase() === 'hidden') {
    return;
  }
  if (depth > MAX_ELEMENT_DEPTH) {
    addText(flow, textOf(node), look);
    return;
  }

  const container =
    tagName === 'ul' ||
    tagName === 'ol' ||
    tagName === 'table' ||
    tagName === 'blockquote' ||
    tagName === 'figure' ||
    tagName === 'pre';
  const heading = /^h[1-6]$/.test(tagName);
  // A container that is too deep gives its blocks to the place around it.
  const block =
    BLOCKS.has(tagName) || heading || container || tagName === 'hr' || display === 'block';
  const id = idOf(attribute(node, 'id') ?? (tagName === 'a' ? attribute(node, 'name') : undefined));
  const anchor =
    id !== undefined && context.targets.has(id) && !context.anchored.has(id) ? id : undefined;
  if (anchor !== undefined) {
    context.anchored.add(anchor);
  }

  if (!block) {
    switch (tagName) {
      case 'br':
        addBreak(flow, look);
        return;
      case 'img':
        image(node, flow, look, css, context);
        return;
      case 'picture': {
        const inner = children(node).find((child) => isElement(child, 'img'));
        if (inner !== undefined) {
          walk(reader, inner, flow, look, depth + 1);
        }
        return;
      }
      default:
    }
    let next = lookOf(node, tagName, css, look, false);
    if (tagName === 'a') {
      const target = linkOf(node, context);
      if (target !== null) {
        next = { ...next, link: target };
      }
    }
    if (anchor !== undefined) {
      flow.look ??= next;
      flow.parts.push({ kind: 'anchor', name: anchor });
      flow.open = null;
      flow.lastRun = null;
    }
    if (tagName === 'q') {
      addText(flow, '“', next);
    }
    walkChildren(reader, node, flow, next, depth + 1);
    if (tagName === 'q') {
      addText(flow, '”', next);
    }
    return;
  }

  flush(flow, context);
  if (anchor !== undefined) {
    context.anchors.push(anchor);
  }
  const root = flow.nest === 0;
  if (
    root &&
    isBreak(css.get('break-before') ?? css.get('page-break-before')) &&
    flow.blocks.length > 0
  ) {
    flow.blocks.push({ kind: 'pageBreak' });
  }
  const next = lookOf(node, tagName, css, look, true);
  const nested = flow.nest < MAX_NEST;

  if (tagName === 'hr') {
    flow.blocks.push({ kind: 'rule' });
  } else if ((tagName === 'ul' || tagName === 'ol') && nested) {
    list(reader, node, flow, next, depth, css);
  } else if (tagName === 'table' && nested) {
    table(reader, node, flow, next, depth, css);
  } else if (tagName === 'blockquote' && nested) {
    const blocks = blocksOf(
      reader,
      node,
      flow,
      next.indent === 0 ? next : { ...next, indent: 0 },
      depth,
    );
    if (blocks.length > 0) {
      flow.blocks.push(
        next.direction === context.direction
          ? { kind: 'quote', blocks }
          : { kind: 'quote', blocks, direction: next.direction },
      );
    }
  } else if (tagName === 'pre') {
    const inner = flowOf(flow.nest, false, undefined);
    walkChildren(
      reader,
      node,
      inner,
      { ...next, pre: true, inCode: true, code: false, indent: 0 },
      depth + 1,
    );
    // A line feed at the end of the code gives no line.
    if (inner.lastRun !== null && inner.lastRun.text.endsWith('\n')) {
      inner.lastRun.text = inner.lastRun.text.slice(0, -1);
    }
    flush(inner, context);
    for (const item of inner.blocks) {
      if (typeof item === 'string') {
        flow.blocks.push({ kind: 'code', content: item });
      } else if (item.kind === 'paragraph' || item.kind === 'heading' || item.kind === 'caption') {
        const code: Mutable<Extract<Block, { kind: 'code' }>> = {
          kind: 'code',
          content: item.content,
        };
        if (item.anchors !== undefined) {
          code.anchors = item.anchors;
        }
        if (item.lang !== undefined) {
          code.lang = item.lang;
        }
        flow.blocks.push(code);
      } else {
        flow.blocks.push(item);
      }
    }
  } else if (tagName === 'figure' && nested) {
    const blocks = blocksOf(reader, node, flow, next, depth, { figure: true });
    const kindOf = (item: PDFBlockInput) => (typeof item === 'string' ? 'paragraph' : item.kind);
    const images = blocks.filter((item) => kindOf(item) === 'image');
    const captions = blocks.filter((item) => kindOf(item) === 'caption');
    if (images.length === 1 && captions.length <= 1 && blocks.length === 1 + captions.length) {
      flow.blocks.push({ kind: 'figure', blocks: [...images, ...captions] });
    } else {
      // A figure without one image is its blocks, and its caption is a paragraph.
      for (const item of blocks) {
        flow.blocks.push(
          typeof item !== 'string' && item.kind === 'caption'
            ? { ...item, kind: 'paragraph' }
            : item,
        );
      }
    }
  } else if (tagName === 'dd' && nested) {
    const blocks = blocksOf(
      reader,
      node,
      flow,
      next.indent === 0 ? next : { ...next, indent: 0 },
      depth,
    );
    if (blocks.length > 0) {
      flow.blocks.push({ kind: 'group', style: { indent: DESCRIPTION_INDENT }, blocks });
    }
  } else {
    const before = { kind: flow.kind, space: flow.space, keep: flow.keep };
    let inner = next;
    if (heading) {
      flow.kind = Number(tagName[1]) as 1 | 2 | 3 | 4 | 5 | 6;
    } else if (tagName === 'figcaption' && flow.figure) {
      flow.kind = 'caption';
    } else if (tagName === 'dt' || tagName === 'summary') {
      inner = next.bold === undefined ? { ...next, bold: true } : next;
      flow.keep = tagName === 'dt';
    }
    if (heading || tagName === 'p') {
      const em = next.size ?? next.base;
      const above = lengthOf(css.get('margin-top'), em, TEXT_SIZE);
      const below = lengthOf(css.get('margin-bottom'), em, TEXT_SIZE);
      flow.space =
        above === undefined && below === undefined
          ? null
          : {
              before: above === undefined ? undefined : clamp(above, 0, MAX_LENGTH),
              after: below === undefined ? undefined : clamp(below, 0, MAX_LENGTH),
            };
    }
    walkChildren(reader, node, flow, inner, depth + 1);
    flush(flow, context);
    flow.kind = before.kind;
    flow.space = before.space;
    flow.keep = before.keep;
  }
  if (root && isBreak(css.get('break-after') ?? css.get('page-break-after'))) {
    flow.blocks.push({ kind: 'pageBreak' });
  }
}

// ---------------------------------------------------------------------------------------------
// The document

/** Calls a function for each element of a tree, without a recursion. */
function eachElement(root: Node, call: (node: Node, tagName: string) => void): void {
  const stack: Node[] = [root];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.tagName !== undefined) {
      call(node, node.tagName);
    }
    const list = children(node);
    for (let index = list.length - 1; index >= 0; index -= 1) {
      stack.push(list[index]);
    }
  }
}

/**
 * Reads a text of HTML and returns the input of a render: the title, the language, the
 * direction, and the blocks. Pass the result to `renderPDF` of `pdfsmith`.
 *
 * The reader knows headings, paragraphs, lists, tables, images, figures, quotes, code blocks,
 * rules, links, and the look of the text from the elements and the `style` attributes. It does
 * not read style sheets, and it skips scripts, forms, and embedded content.
 */
export function readHTML(html: string, options: ReadHTMLOptions = {}): PDFRenderInput {
  if (typeof html !== 'string') {
    throw new PDFSmithError(
      'The first argument of `readHTML` is not a text. ' +
        'The reader makes the input of a render from a text of HTML. ' +
        'Pass the HTML as a string.',
    );
  }
  if (typeof options !== 'object' || options === null) {
    throw new PDFSmithError(
      'The options of `readHTML` are not an object. ' +
        'The reader takes the address of the document and the function `onSkip` from them. ' +
        'Pass an object, or no second argument.',
    );
  }
  const { onSkip } = options;
  let baseURL = options.baseURL;
  if (baseURL !== undefined) {
    let valid = typeof baseURL === 'string';
    try {
      valid = valid && new URL(baseURL).href !== '';
    } catch {
      valid = false;
    }
    if (!valid) {
      throw new PDFSmithError(
        'The option `baseURL` of `readHTML` is not an absolute URL. ' +
          'The reader resolves each relative address of the document with it. ' +
          'Pass a URL such as "https://example.com/docs/", or remove the option.',
      );
    }
  }
  if (onSkip !== undefined && typeof onSkip !== 'function') {
    throw new PDFSmithError(
      'The option `onSkip` of `readHTML` is not a function. ' +
        'The reader calls it for each element that it does not put into the file. ' +
        'Pass a function, or remove the option.',
    );
  }

  // Without scripts, the content of `noscript` is the content of the document.
  const document = parse(html, { scriptingEnabled: false }) as unknown as Node;
  const root = children(document).find((node) => isElement(node, 'html'));
  const head =
    root === undefined ? undefined : children(root).find((node) => isElement(node, 'head'));
  const body =
    root === undefined ? undefined : children(root).find((node) => isElement(node, 'body'));

  let title: string | undefined;
  let author: string | undefined;
  let subject: string | undefined;
  let keywords: string | undefined;
  const targets = new Set<string>();
  const ids = new Set<string>();
  eachElement(document, (node, tagName) => {
    const id = idOf(
      attribute(node, 'id') ?? (tagName === 'a' ? attribute(node, 'name') : undefined),
    );
    if (id !== undefined) {
      ids.add(id);
    }
    if (tagName === 'a') {
      const href = attribute(node, 'href')?.trim();
      const name = href !== undefined && href.startsWith('#') ? idOf(href.slice(1)) : undefined;
      if (name !== undefined) {
        targets.add(name);
      }
    }
  });
  if (head !== undefined) {
    for (const node of children(head)) {
      if (isElement(node, 'title') && title === undefined) {
        title = textOf({ nodeName: '#fragment', childNodes: children(node) })
          .replace(WHITE_SPACE, ' ')
          .trim();
      } else if (
        isElement(node, 'style') ||
        (isElement(node, 'link') && /\bstylesheet\b/i.test(attribute(node, 'rel') ?? ''))
      ) {
        // The reader has no style sheets, so the caller gets the name of the element.
        onSkip?.('style');
      } else if (isElement(node, 'meta')) {
        const name = attribute(node, 'name')?.trim().toLowerCase();
        const content = attribute(node, 'content')?.replace(WHITE_SPACE, ' ').trim();
        if (content !== undefined && content !== '') {
          if (name === 'author') {
            author ??= content;
          } else if (name === 'description') {
            subject ??= content;
          } else if (name === 'keywords') {
            keywords ??= content;
          }
        }
      } else if (isElement(node, 'base') && baseURL === undefined) {
        try {
          baseURL = new URL(attribute(node, 'href') ?? '').href;
        } catch {
          // A relative address of `base` has no document to start from.
        }
      }
    }
  }

  const lang = root === undefined ? undefined : languageOf(attribute(root, 'lang'));
  const dir = root === undefined ? undefined : attribute(root, 'dir')?.trim().toLowerCase();
  const direction: PDFDirection = dir === 'rtl' ? 'rtl' : 'ltr';
  const context: Context = {
    baseURL,
    skip: (tagName) => onSkip?.(tagName),
    lang,
    direction,
    ids,
    targets,
    anchored: new Set(),
    anchors: [],
  };
  const look: Look = {
    bold: undefined,
    italic: undefined,
    underline: undefined,
    strike: undefined,
    code: false,
    color: undefined,
    highlight: undefined,
    size: undefined,
    verticalAlign: undefined,
    lang: undefined,
    link: null,
    pre: false,
    inCode: false,
    align: undefined,
    direction,
    blockLang: lang,
    lineHeight: undefined,
    indent: 0,
    base: TEXT_SIZE,
  };
  const flow = flowOf(0, false, undefined);
  if (body !== undefined) {
    walk({ context, box: null }, body, flow, look, 0);
    flush(flow, context);
  }
  // A page break at the end gives an empty page.
  while (flow.blocks.length > 0) {
    const last = flow.blocks.at(-1);
    if (typeof last === 'string' || last === undefined || last.kind !== 'pageBreak') {
      break;
    }
    flow.blocks.pop();
  }
  const input: Mutable<PDFRenderInput> = { blocks: flow.blocks };
  if (title !== undefined && title !== '') {
    input.title = title;
  }
  if (author !== undefined) {
    input.author = author;
  }
  if (subject !== undefined) {
    input.subject = subject;
  }
  if (keywords !== undefined) {
    input.keywords = keywords;
  }
  if (lang !== undefined) {
    input.lang = lang;
  }
  if (direction === 'rtl') {
    input.direction = direction;
  }
  return input;
}
