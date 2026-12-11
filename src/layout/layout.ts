/**
 * The layout of a document: the lines of each block, then the blocks on pages. The result is a
 * pure function of the tree and the measurer: the same input gives the same pages. The work is
 * linear in the number of characters and of blocks.
 *
 * The rules of the flow:
 * - The space between two blocks is the larger of the space after the first block and the space
 *   before the second block. A block at the top of a page has no space before it.
 * - A line that does not fit on the page starts a new page.
 * - A page break inside a paragraph leaves 2 lines at the bottom of the page and 2 lines at the
 *   top of the next page. So a paragraph of 2 or 3 lines moves as a whole. At the top of a page,
 *   the rules give way.
 * - A block that keeps with the next block (a heading, or an image with its caption) goes to the
 *   next page when the first lines of the next block do not fit after it. A chain of such blocks
 *   moves as a whole. A chain that is higher than the page keeps no rule.
 * - A block that holds blocks (a list, a quote, a box) is flat in the flow: each of its blocks
 *   has the indent and the frames of its containers. The decoration of a frame continues on the
 *   next page.
 *
 * `layoutSteps` is a generator that stops when the function `due` says so, for the export that
 * gives the control back to the event loop. `layoutDocument` runs it without a stop.
 */
import type {
  PDFBlock,
  PDFBlockStyle,
  PDFContainerStyle,
  PDFFontSet,
  PDFImageBlock,
  PDFList,
  PDFListMarker,
  PDFPageSetup,
  PDFRunStyle,
  PDFTable,
  PDFTextBlock,
  PDFToc,
  PDFTree,
} from '../tree/types';
import { visualText } from './bidi';
import { FontChooser } from './fontChooser';
import { PageSink, heightOf, placeLine, sumPadding } from './flow';
import type { FlowBlock, Frame, NoteFlow, PlacedTocMark } from './flow';
import type { PDFMeasurer } from './measurer';
import { addBlockElement, layoutText, plainText } from './text';
import type { LineBox, TextContext } from './text';
import { createTableCursor, flowTable, placeStack, placeTable, stackOf } from './table';
import type { TableFlowContext } from './table';
import type {
  PDFElementRole,
  PDFGlyphRun,
  PDFLaidOutPage,
  PDFLayout,
  PDFLayoutElement,
  PDFMarginLines,
  PDFMissingFont,
  PDFPlacedLabel,
  PDFPlacedLine,
  PDFRegion,
} from './types';

/** The lines at the bottom and at the top of a page that a paragraph keeps together. */
export const ORPHAN_LINES = 2;
export const WIDOW_LINES = 2;

/** The indent of a list for each level. The text of an item starts here. */
export const LIST_INDENT = 24;

/** The space between the end of a marker and the text of its item. */
export const MARKER_GAP = 6;

/** A container never makes the text narrower than this width. */
export const MIN_TEXT_WIDTH = 72;

/** The size of the shapes of a list marker, as a factor of the font size. */
export const DISC_SIZE = 0.36;
export const SQUARE_SIZE = 0.32;
export const BOX_SIZE = 0.72;

/** The height of the line of a rule. */
export const RULE_HEIGHT = 1;

/** The indent of the text of a footnote: its number is in this indent. */
export const NOTE_INDENT = 14;

/** The padding and the border of the frame of an image that the export cannot show. */
export const MISSING_IMAGE_PADDING = 6;
export const MISSING_IMAGE_BORDER = '#999999';

/** Points for one pixel of an image file at 96 pixels for each inch. */
const POINTS_PER_PIXEL = 0.75;

const BLACK = '#000000';

const WHITE_SPACE = /\s+/g;

/** The style of a plain run of text. */
const TEXT_STYLE = {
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
} as const;

/** The part of an `AbortSignal` that the layout reads. */
export interface PDFLayoutSignal {
  readonly aborted: boolean;
  readonly reason?: unknown;
}

/** The options of `layoutDocument`. */
export interface PDFLayoutOptions {
  /** Stops the layout between two blocks. The layout then throws the reason of the signal. */
  readonly signal?: PDFLayoutSignal | undefined;
  /** Called at the end of each page with the number of pages. It can throw to stop the layout. */
  readonly onPage?: ((count: number) => void) | undefined;
}

function checkSignal(signal: PDFLayoutSignal | undefined): void {
  if (signal !== undefined && signal.aborted) {
    throw signal.reason;
  }
}

/** The body region of a page: the page less its margins. */
export function bodyOf(page: PDFPageSetup): PDFRegion {
  const { margin } = page;
  return {
    x: margin.left,
    y: margin.top,
    width: page.width - margin.left - margin.right,
    height: page.height - margin.top - margin.bottom,
  };
}

/** The header region of a page: the top margin, as wide as the body. */
export function headerOf(page: PDFPageSetup): PDFRegion {
  const { margin } = page;
  return {
    x: margin.left,
    y: 0,
    width: page.width - margin.left - margin.right,
    height: margin.top,
  };
}

/** The footer region of a page: the bottom margin, as wide as the body. */
export function footerOf(page: PDFPageSetup): PDFRegion {
  const { margin } = page;
  return {
    x: margin.left,
    y: page.height - margin.bottom,
    width: page.width - margin.left - margin.right,
    height: margin.bottom,
  };
}

function isTextBlock(block: PDFBlock): block is PDFTextBlock {
  return (
    block.kind === 'paragraph' ||
    block.kind === 'heading' ||
    block.kind === 'unmapped' ||
    block.kind === 'code' ||
    block.kind === 'caption'
  );
}

/** The name of the destination of each anchor name, in the order of the document. */
function destinationsOf(blocks: readonly PDFBlock[]): Map<string, string> {
  const names = new Map<string, string>();
  const add = (name: string) => {
    if (!names.has(name)) {
      names.set(name, `d${names.size}`);
    }
  };
  // An explicit stack: a list of 200 levels needs no deep recursion.
  const stack: PDFBlock[] = [...blocks].reverse();
  while (stack.length > 0) {
    const block = stack.pop()!;
    if (isTextBlock(block)) {
      block.anchors.forEach(add);
      for (const inline of block.content) {
        if (inline.kind === 'anchor') {
          add(inline.name);
        }
      }
    } else if (block.kind === 'list') {
      for (let i = block.items.length - 1; i >= 0; i -= 1) {
        const children = block.items[i].blocks;
        for (let k = children.length - 1; k >= 0; k -= 1) {
          stack.push(children[k]);
        }
      }
    } else if (block.kind === 'table') {
      for (let r = block.rows.length - 1; r >= 0; r -= 1) {
        const cells = block.rows[r].cells;
        for (let c = cells.length - 1; c >= 0; c -= 1) {
          for (let k = cells[c].blocks.length - 1; k >= 0; k -= 1) {
            stack.push(cells[c].blocks[k]);
          }
        }
      }
      if (block.caption !== null) {
        stack.push(block.caption);
      }
    } else if ('blocks' in block) {
      for (let k = block.blocks.length - 1; k >= 0; k -= 1) {
        stack.push(block.blocks[k]);
      }
    }
  }
  return names;
}

/** The context of the layout of one document. */
interface LayoutContext extends TextContext {
  readonly missingFonts: PDFMissingFont[];
}

function createContext(
  fonts: PDFFontSet,
  measurer: PDFMeasurer,
  elements: PDFLayoutElement[],
): LayoutContext {
  const missingFonts: PDFMissingFont[] = [];
  const seen = new Set<string>();
  return {
    measurer,
    chooser: new FontChooser(fonts, measurer, (family, bold, italic) => {
      const key = `${family.toLowerCase()} ${bold} ${italic}`;
      if (!seen.has(key)) {
        seen.add(key);
        missingFonts.push({ family, bold, italic });
      }
    }),
    codeFamily: fonts.codeFamily,
    elements,
    missing: new Set(),
    missingList: [],
    noteTargets: [],
    missingFonts,
  };
}

/** The marker of a list item that waits for the first line of the item. */
interface PendingLabel {
  readonly marker: PDFListMarker;
  readonly element: number;
  /** The start edge of the text of the item, and of the list. */
  readonly textX: number;
  readonly listX: number;
  /** Whether the start edge is the right edge: a list from right to left. */
  readonly rtl: boolean;
  readonly size: number;
  /** The width of a text marker, or 0. */
  readonly width: number;
  readonly runs: readonly PDFGlyphRun[];
}

/** The state of the walk that makes the flow blocks. */
interface FlowState {
  readonly tree: PDFTree;
  readonly context: LayoutContext;
  readonly destinations: Map<string, string>;
  readonly body: PDFRegion;
  /** The headings and the tables of contents, or `null` for a document without such a table. */
  readonly toc: TocState | null;
  /** The list that gets the flow blocks: the document, or the blocks of a cell. */
  flow: FlowBlock[];
  /** The most height of an image: the body, less the padding of the cells around it. */
  room: number;
  readonly due: () => boolean;
  readonly signal: PDFLayoutSignal | undefined;
  /** The markers that wait for the next line. A nested list can add a second one. */
  pending: PendingLabel[];
  /** The element of each footnote, by its index. */
  noteElements: number[];
}

/**
 * The x and the width of a box inside a box from its start edge: the left edge, or the right edge
 * of a box from right to left.
 */
function insetFrom(x: number, width: number, start: number, end: number, rtl: boolean) {
  return rtl ? inset(x, width, end, start) : inset(x, width, start, end);
}

/** The x and the width of a box inside a box, with `MIN_TEXT_WIDTH` at least. */
function inset(x: number, width: number, left: number, right = 0): [number, number] {
  const room = width - left - right;
  if (room >= MIN_TEXT_WIDTH) {
    return [x + left, room];
  }
  if (width <= MIN_TEXT_WIDTH) {
    return [x, width];
  }
  // The indent takes only the room above the minimum width.
  const take = width - MIN_TEXT_WIDTH;
  const share = left + right === 0 ? 0 : take * (left / (left + right));
  return [x + share, MIN_TEXT_WIDTH];
}

/** A heading of the document, for the tables of contents. */
interface TocHeading {
  readonly level: number;
  readonly title: string;
  readonly lang: string | null;
  /** The name of the anchor of the heading. A name of the input has no such first character. */
  readonly anchor: string;
}

/** A table of contents in the flow: its place, and the first heading after it. */
interface TocSlot {
  readonly block: PDFToc;
  /** The flow block that the entries replace. */
  readonly placeholder: FlowBlock;
  readonly element: number;
  readonly x: number;
  readonly width: number;
  readonly from: number;
}

interface TocState {
  readonly headings: TocHeading[];
  readonly slots: TocSlot[];
}

/** The indent of each level of a table of contents, the space between two entries, and the gaps. */
const TOC_INDENT = 14;
const TOC_SPACE = 3;
const TOC_GAP = 8;
/** The color of the dots between an entry and its page number. */
const TOC_DOT_COLOR = '#777777';

function elementRole(block: PDFTextBlock): PDFElementRole {
  switch (block.kind) {
    case 'heading':
      return 'heading';
    case 'code':
      return 'codeBlock';
    case 'caption':
      return 'caption';
    default:
      return 'paragraph';
  }
}

/** Gives the waiting markers to the first line of a block. */
function takeLabels(state: FlowState, line: LineBox): void {
  if (state.pending.length === 0) {
    return;
  }
  for (const label of state.pending) {
    const { marker, size } = label;
    let width = label.width;
    if (marker.kind === 'disc' || marker.kind === 'circle') {
      width = DISC_SIZE * size;
    } else if (marker.kind === 'square') {
      width = SQUARE_SIZE * size;
    } else if (marker.kind === 'box') {
      width = BOX_SIZE * size;
    }
    // The start edges: `listX` and `textX` are right edges in a list from right to left.
    const x = label.rtl
      ? Math.min(label.listX - width, label.textX + MARKER_GAP)
      : Math.max(label.listX, label.textX - MARKER_GAP - width);
    const placed: PDFPlacedLabel = {
      element: label.element,
      marker,
      x,
      baseline: line.image === null ? line.baseline : Math.min(line.height, size * 0.8),
      size,
      color: BLACK,
      runs: label.runs.map((run) => ({ ...run, x: x + run.x })),
    };
    line.labels.push(placed);
  }
  state.pending = [];
}

function emptyLine(height: number, baseline: number): LineBox {
  return {
    height,
    baseline,
    runs: [],
    backgrounds: [],
    lines: [],
    links: [],
    anchors: [],
    labels: [],
    image: null,
    notes: [],
  };
}

function addFlow(
  state: FlowState,
  x: number,
  lines: LineBox[],
  style: Pick<PDFBlockStyle, 'spaceBefore' | 'spaceAfter' | 'keepWithNext'>,
  frames: readonly Frame[],
  values: Partial<Pick<FlowBlock, 'anchors' | 'heading' | 'unbreakable' | 'table'>> = {},
): FlowBlock {
  if (lines.length > 0) {
    takeLabels(state, lines[0]);
  }
  const block: FlowBlock = {
    pageBreak: false,
    x,
    lines,
    spaceBefore: style.spaceBefore,
    spaceAfter: style.spaceAfter,
    keepWithNext: style.keepWithNext,
    unbreakable: values.unbreakable ?? false,
    frames,
    opens: [],
    closes: [],
    anchors: values.anchors ?? [],
    heading: values.heading ?? null,
    table: values.table ?? null,
  };
  state.flow.push(block);
  return block;
}

/** The lines of a text block and its flow block. */
function flowText(
  state: FlowState,
  block: PDFTextBlock,
  x: number,
  width: number,
  parent: number,
  frames: readonly Frame[],
  unbreakable = false,
): void {
  const { context } = state;
  const [left, room] = insetFrom(x, width, block.style.indent, 0, block.style.direction === 'rtl');
  const element = addBlockElement(context, parent, elementRole(block), {
    level: block.kind === 'heading' ? block.level : 0,
    lang: block.lang,
  });
  // A marker wider than the indent moves the first line of the text.
  let firstIndent = 0;
  for (const label of state.pending) {
    const overflow = label.width + MARKER_GAP - Math.abs(label.textX - label.listX);
    firstIndent = Math.max(firstIndent, overflow);
  }
  const result = layoutText(
    { element, style: block.style, content: block.content, destinations: state.destinations },
    room,
    context,
    Math.min(firstIndent, room / 2),
  );
  if (result.notes.length > 0) {
    // Each note follows the block of its reference in the structure tree.
    let owner = parent;
    if (owner !== -1 && context.elements[owner].role === 'table') {
      owner = context.elements[owner].parent;
    }
    const notes: number[] = [];
    for (const note of result.notes) {
      const id = state.noteElements[note];
      if (id !== undefined) {
        context.elements[id] = { ...context.elements[id], parent: owner };
        notes.push(id);
      }
    }
    context.elements[element] = { ...context.elements[element], notes };
  }
  let heading: FlowBlock['heading'] = null;
  const anchors = [...block.anchors, ...result.anchors];
  if (block.kind === 'heading') {
    const title = plainText(block.content);
    heading = title === '' ? null : { level: block.level, title };
    if (heading !== null && state.toc !== null) {
      // Each heading is the target of its entry in a table of contents.
      const index = state.toc.headings.length;
      const anchor = `\u0000toc${index}`;
      state.destinations.set(anchor, `t${index}`);
      state.toc.headings.push({ level: block.level, title, lang: block.lang, anchor });
      anchors.push(anchor);
    }
  }
  addFlow(state, left, result.lines, block.style, frames, {
    anchors,
    heading,
    unbreakable,
  });
}

/** The size of an image in points: the size of the block, the file, the text, and the page. */
export function imageSize(
  block: PDFImageBlock,
  file: { readonly width: number; readonly height: number },
  width: number,
  height: number,
): { readonly width: number; readonly height: number } {
  const fileWidth = file.width * POINTS_PER_PIXEL;
  const fileHeight = file.height * POINTS_PER_PIXEL;
  const ratio = fileWidth > 0 && fileHeight > 0 ? fileHeight / fileWidth : 1;
  let w: number | null = null;
  if (block.width !== null) {
    w = block.width.unit === '%' ? (width * block.width.value) / 100 : block.width.value;
  }
  let h = block.height;
  if (w !== null && h !== null) {
    // The image keeps the ratio of its file in the box of the block.
    const scale = Math.min(w / fileWidth, h / fileHeight);
    w = fileWidth * scale;
    h = fileHeight * scale;
  } else if (w !== null) {
    h = w * ratio;
  } else if (h !== null) {
    w = h / ratio;
  } else {
    w = fileWidth;
    h = fileHeight;
  }
  const scale = Math.min(1, width / w, height / h);
  return { width: Math.max(0.1, w * scale), height: Math.max(0.1, h * scale) };
}

/** The line of an image, or the frame of an image without a file. */
function flowImage(
  state: FlowState,
  block: PDFImageBlock,
  x: number,
  width: number,
  parent: number,
  frames: readonly Frame[],
  keepWithNext: boolean,
): void {
  const { context, tree } = state;
  const file = tree.images[block.image];
  // An empty alternative text marks an image that only decorates the page: an artifact.
  const element =
    block.alt === '' ? -1 : addBlockElement(context, parent, 'figure', { alt: block.alt });
  const space = {
    spaceBefore: block.style.spaceBefore,
    spaceAfter: block.style.spaceAfter,
    keepWithNext,
  };
  if (file === undefined || file.data === null) {
    // The alternative text in a frame.
    const frameWidth =
      block.width === null
        ? width
        : Math.min(width, imageSize(block, { width: 1, height: 1 }, width, state.room).width);
    const frameX = x + alignOffset(block.align, width, frameWidth);
    const frame: Frame = {
      x: frameX,
      width: frameWidth,
      padding: MISSING_IMAGE_PADDING,
      style: {
        spaceBefore: 0,
        spaceAfter: 0,
        indent: 0,
        padding: MISSING_IMAGE_PADDING,
        inset: 0,
        bar: null,
        barWidth: 0,
        fill: null,
        border: MISSING_IMAGE_BORDER,
      },
    };
    const [left, room] = inset(frameX, frameWidth, MISSING_IMAGE_PADDING, MISSING_IMAGE_PADDING);
    const result = layoutText(
      {
        element: element === -1 ? parent : element,
        style: block.style,
        content:
          block.alt === null || block.alt === ''
            ? []
            : [{ kind: 'text', text: block.alt, style: TEXT_STYLE }],
        destinations: state.destinations,
      },
      room,
      context,
    );
    const flow = addFlow(state, left, result.lines, space, [...frames, frame], {
      unbreakable: true,
    });
    flow.opens.push(frame);
    flow.closes.push(frame);
    return;
  }
  // The padding of each frame around the image is on the page too.
  const size = imageSize(block, file, width, Math.max(1, state.room - 2 * sumPadding(frames)));
  const offset = alignOffset(block.align, width, size.width);
  const line = emptyLine(size.height, size.height);
  const withImage: LineBox = {
    ...line,
    image: { image: block.image, element, x: offset, y: 0, width: size.width, height: size.height },
  };
  addFlow(state, x, [withImage], space, frames);
}

function alignOffset(align: 'left' | 'center' | 'right', width: number, inner: number): number {
  if (align === 'center') {
    return Math.max(0, (width - inner) / 2);
  }
  return align === 'right' ? Math.max(0, width - inner) : 0;
}

/**
 * The glyph runs of a text marker, from its left edge, and its width. A marker from right to left
 * is drawn in its visual order, and keeps its logical text for a reader.
 */
function markerRuns(
  state: FlowState,
  text: string,
  size: number,
  element: number,
  rtl: boolean,
): { runs: PDFGlyphRun[]; width: number } {
  const { measurer, chooser, missing, missingList } = state.context;
  const face = chooser.face(null, false, false);
  const drawn = visualText(text, rtl);
  const actualText = drawn === text ? null : text;
  const runs: PDFGlyphRun[] = [];
  let x = 0;
  // One run for each change of the font. A character that no font has is a run of its own.
  const push = (from: number, to: number, font: number, lost: boolean) => {
    const part = drawn.slice(from, to);
    const width = lost ? measurer.missingWidth(part, size) : measurer.width(font, part, size);
    runs.push({
      x,
      text: part,
      font,
      size,
      color: BLACK,
      element,
      baseline: 0,
      width,
      missing: lost,
      rtl: false,
      actualText,
    });
    x += width;
  };
  let from = 0;
  let font = -1;
  let lost = false;
  for (let i = 0; i < drawn.length;) {
    const code = drawn.codePointAt(i)!;
    const length = code > 0xffff ? 2 : 1;
    // A space stays in the run before it.
    if (code !== 0x20) {
      const found = chooser.faceFor(face, code, false, false);
      const charLost = found === -1;
      const charFont = charLost ? face : found;
      if (charLost) {
        const char = drawn.slice(i, i + length);
        if (!missing.has(char)) {
          missing.add(char);
          missingList.push(char);
        }
      }
      if (font === -1) {
        font = charFont;
        lost = charLost;
      } else if (charFont !== font || charLost !== lost) {
        push(from, i, font, lost);
        from = i;
        font = charFont;
        lost = charLost;
      }
    }
    i += length;
  }
  push(from, drawn.length, font === -1 ? face : font, lost);
  return { runs, width: x };
}

/** The flow blocks of a list: each item with its marker on its first line. */
function* flowList(
  state: FlowState,
  list: PDFList,
  x: number,
  width: number,
  parent: number,
  frames: readonly Frame[],
): Generator<void, void> {
  const { context } = state;
  const element = addBlockElement(context, parent, 'list', { numbering: list.numbering });
  const rtl = list.style.direction === 'rtl';
  const [textX, textWidth] = insetFrom(x, width, LIST_INDENT, 0, rtl);
  const size = list.style.size;
  const first = state.flow.length;
  for (const item of list.items) {
    const itemElement = addBlockElement(context, element, 'listItem');
    const { marker } = item;
    let alt: string | null = null;
    let actualText: string | null = null;
    if (marker.kind === 'box') {
      alt = marker.alt;
    } else if (marker.kind === 'disc') {
      actualText = '\u2022';
    } else if (marker.kind === 'circle') {
      actualText = '\u25E6';
    } else if (marker.kind === 'square') {
      actualText = '\u25AA';
    }
    const label = addBlockElement(context, itemElement, 'label', { alt, actualText });
    const bodyElement = addBlockElement(context, itemElement, 'listBody');
    const text = marker.kind === 'text' ? markerRuns(state, marker.text, size, label, rtl) : null;
    if (
      marker.kind === 'text' &&
      text !== null &&
      text.runs.some((run) => run.actualText !== null || run.missing)
    ) {
      // A marker in its visual order, or with a box for a character that no font has, keeps its
      // logical text for a reader.
      context.elements[label] = { ...context.elements[label], actualText: marker.text };
    }
    const pending: PendingLabel = {
      marker,
      element: label,
      textX: rtl ? textX + textWidth : textX,
      listX: rtl ? x + width : x,
      rtl,
      size,
      width: text === null ? 0 : text.width,
      runs: text === null ? [] : text.runs,
    };
    state.pending.push(pending);
    yield* flowBlocks(state, item.blocks, textX, textWidth, bodyElement, frames);
    if (state.pending.includes(pending)) {
      // An item without a line, for example with only a page break: one line for its marker.
      const style = list.style;
      const height = style.size * style.lineHeight;
      addFlow(
        state,
        textX,
        [emptyLine(height, (height + style.size * 0.6) / 2)],
        { ...style, spaceBefore: 0 },
        frames,
      );
    }
  }
  if (state.flow.length > first) {
    const head = state.flow[first];
    const tail = state.flow[state.flow.length - 1];
    head.spaceBefore = Math.max(head.spaceBefore, list.style.spaceBefore);
    tail.spaceAfter = Math.max(tail.spaceAfter, list.style.spaceAfter);
  }
}

/** The flow blocks of a container: its blocks in its box, with its frame. */
function* flowContainer(
  state: FlowState,
  blocks: readonly PDFBlock[],
  style: PDFContainerStyle,
  role: PDFElementRole | null,
  name: string | null,
  x: number,
  width: number,
  parent: number,
  frames: readonly Frame[],
  rtl = false,
): Generator<void, void> {
  const [boxX, boxWidth] = insetFrom(x, width, style.indent, 0, rtl);
  const decorated = style.fill !== null || style.border !== null || style.bar !== null;
  const frame: Frame = { x: boxX, width: boxWidth, padding: style.padding, style, rtl };
  const [innerX, innerWidth] = insetFrom(
    boxX,
    boxWidth,
    style.inset + style.padding,
    style.padding,
    rtl,
  );
  const element =
    role === null ? parent : addBlockElement(state.context, parent, role, { title: name });
  const first = state.flow.length;
  yield* flowBlocks(
    state,
    blocks,
    innerX,
    innerWidth,
    element,
    decorated ? [...frames, frame] : frames,
  );
  if (state.flow.length === first) {
    return;
  }
  const head = state.flow[first];
  const tail = state.flow[state.flow.length - 1];
  if (decorated) {
    head.opens.push(frame);
    tail.closes.push(frame);
    if (style.padding > 0) {
      // The space of the first and of the last block is in the padding.
      head.spaceBefore = style.spaceBefore;
      tail.spaceAfter = style.spaceAfter;
      return;
    }
  }
  head.spaceBefore = Math.max(head.spaceBefore, style.spaceBefore);
  tail.spaceAfter = Math.max(tail.spaceAfter, style.spaceAfter);
}

/** The flow blocks of blocks in a list of their own, with `room` as the most height of an image. */
function* flowInto(
  state: FlowState,
  blocks: readonly PDFBlock[],
  x: number,
  width: number,
  parent: number,
  room: number,
): Generator<void, FlowBlock[]> {
  const outer = state.flow;
  const outerRoom = state.room;
  const result: FlowBlock[] = [];
  state.flow = result;
  state.room = room;
  yield* flowBlocks(state, blocks, x, width, parent, []);
  state.flow = outer;
  state.room = outerRoom;
  return result;
}

/** The flow block of a table. A table without a cell gives only its caption. */
function* flowTableBlock(
  state: FlowState,
  table: PDFTable,
  x: number,
  width: number,
  parent: number,
  frames: readonly Frame[],
): Generator<void, void> {
  const { context } = state;
  const tableContext: TableFlowContext = {
    element: (owner, role) => addBlockElement(context, owner, role),
    setCell: (id, cell) => {
      context.elements[id] = { ...context.elements[id], cell };
    },
    setMembers: (id, members) => {
      context.elements[id] = { ...context.elements[id], members };
    },
    flowCell: (blocks, cellX, cellWidth, owner, room) =>
      flowInto(state, blocks, cellX, cellWidth, owner, room),
    flowCaption: (caption, captionX, captionWidth, owner) => {
      const outer = state.flow;
      const blocks: FlowBlock[] = [];
      state.flow = blocks;
      const element = context.elements.length;
      flowText(state, caption, captionX, captionWidth, owner, []);
      state.flow = outer;
      return { blocks, element };
    },
    room: state.room,
  };
  const box = yield* flowTable(tableContext, table, x, width, parent);
  if (box === null) {
    if (table.caption !== null) {
      flowText(state, table.caption, x, width, parent, frames);
    }
    return;
  }
  addFlow(state, x, [], { ...table.style, keepWithNext: false }, frames, { table: box });
}

/** The flow blocks of a list of blocks. */
function* flowBlocks(
  state: FlowState,
  blocks: readonly PDFBlock[],
  x: number,
  width: number,
  parent: number,
  frames: readonly Frame[],
): Generator<void, void> {
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    checkSignal(state.signal);
    if (state.due()) {
      yield;
    }
    switch (block.kind) {
      case 'list':
        yield* flowList(state, block, x, width, parent, frames);
        break;
      case 'quote':
        yield* flowContainer(
          state,
          block.blocks,
          block.style,
          'quote',
          null,
          x,
          width,
          parent,
          frames,
          block.direction === 'rtl',
        );
        break;
      case 'box':
        yield* flowContainer(
          state,
          block.blocks,
          block.style,
          'box',
          block.name,
          x,
          width,
          parent,
          frames,
          block.direction === 'rtl',
        );
        break;
      case 'group':
        yield* flowContainer(
          state,
          block.blocks,
          block.style,
          null,
          null,
          x,
          width,
          parent,
          frames,
          block.direction === 'rtl',
        );
        break;
      case 'figure': {
        const element = addBlockElement(state.context, parent, 'figureGroup');
        const children = block.blocks;
        for (let k = 0; k < children.length; k += 1) {
          const child = children[k];
          if (child.kind === 'image') {
            // The image keeps with its caption.
            flowImage(state, child, x, width, element, frames, children[k + 1]?.kind === 'caption');
          } else if (child.kind === 'caption') {
            flowText(state, child, x, width, element, frames, true);
          } else {
            yield* flowBlocks(state, [child], x, width, element, frames);
          }
        }
        break;
      }
      case 'image':
        flowImage(state, block, x, width, parent, frames, false);
        break;
      case 'rule': {
        const line = emptyLine(RULE_HEIGHT, RULE_HEIGHT);
        const rule: LineBox = {
          ...line,
          lines: [{ kind: 'rule', x: 0, y: 0, width, height: RULE_HEIGHT, color: block.color }],
        };
        addFlow(state, x, [rule], block.style, frames);
        break;
      }
      case 'table':
        yield* flowTableBlock(state, block, x, width, parent, frames);
        break;
      case 'pageBreak':
        state.flow.push({
          pageBreak: true,
          x,
          lines: [],
          spaceBefore: 0,
          spaceAfter: 0,
          keepWithNext: false,
          unbreakable: false,
          frames,
          opens: [],
          closes: [],
          anchors: [],
          heading: null,
          table: null,
        });
        break;
      case 'code': {
        // The text of a code block is in its box.
        const box = block.box;
        const [boxX, boxWidth] = insetFrom(
          x,
          width,
          block.style.indent,
          0,
          block.style.direction === 'rtl',
        );
        const frame: Frame = { x: boxX, width: boxWidth, padding: box.padding, style: box };
        const [innerX, innerWidth] = inset(boxX, boxWidth, box.padding, box.padding);
        const first = state.flow.length;
        flowText(
          state,
          { ...block, style: { ...block.style, indent: 0 } },
          innerX,
          innerWidth,
          parent,
          [...frames, frame],
        );
        const flow = state.flow[first];
        flow.opens.push(frame);
        flow.closes.push(frame);
        flow.spaceBefore = box.spaceBefore;
        flow.spaceAfter = box.spaceAfter;
        break;
      }
      case 'toc': {
        // The entries take the place of this block after the flow of each heading.
        const placeholder = addFlow(state, x, [], block.style, frames);
        state.toc?.slots.push({
          block,
          placeholder,
          element: addBlockElement(state.context, parent, 'toc'),
          x,
          width,
          from: state.toc.headings.length,
        });
        break;
      }
      default:
        flowText(state, block, x, width, parent, frames);
    }
  }
}

/** One line of text without a wrap, in the look of a block. */
function singleLine(
  context: LayoutContext,
  element: number,
  style: PDFBlockStyle,
  text: string,
  run: PDFRunStyle,
): LineBox {
  return layoutText(
    {
      element,
      style: { ...style, indent: 0, align: 'left' },
      content: [{ kind: 'text', text, style: run }],
      destinations: new Map(),
    },
    Infinity,
    context,
  ).lines[0];
}

function lineWidth(line: LineBox): number {
  let width = 0;
  for (const run of line.runs) {
    width = Math.max(width, run.x + run.width);
  }
  return width;
}

/**
 * Puts the entries of each table of contents in the flow: one block for each heading after the
 * table, with a link to the heading. The page number comes after the pages (`fillPageNumbers`).
 */
function fillToc(state: FlowState): void {
  const { toc, context } = state;
  if (toc === null) {
    return;
  }
  // The last table first, so the place of an earlier table does not move.
  for (let slotIndex = toc.slots.length - 1; slotIndex >= 0; slotIndex -= 1) {
    const slot = toc.slots[slotIndex];
    const { style } = slot.block;
    const entries = toc.headings
      .slice(slot.from)
      .filter((heading) => heading.level <= slot.block.maxLevel);
    let top = 6;
    let deepest = 1;
    for (const entry of entries) {
      top = Math.min(top, entry.level);
      deepest = Math.max(deepest, entry.level);
    }
    const rtl = style.direction === 'rtl';
    // The room of the page number: three digits and a gap.
    const reserve = lineWidth(singleLine(context, -1, style, '000', TEXT_STYLE)) + TOC_GAP;
    const start = state.flow.length;
    entries.forEach((entry, index) => {
      const item = addBlockElement(context, slot.element, 'tocItem');
      const reference = addBlockElement(context, item, 'reference', { lang: entry.lang });
      const indent = style.indent + (entry.level - top) * TOC_INDENT;
      const [left, room] = insetFrom(slot.x, slot.width, indent, reserve, rtl);
      // The entries of the highest level are bold when the table has more than one level.
      const bold = entry.level === top && deepest > top;
      const result = layoutText(
        {
          element: reference,
          style: { ...style, indent: 0, align: rtl ? 'right' : 'left' },
          content: [
            {
              kind: 'link',
              url: null,
              anchor: entry.anchor,
              title: null,
              content: [{ kind: 'text', text: entry.title, style: { ...TEXT_STYLE, bold } }],
            },
          ],
          destinations: state.destinations,
        },
        room,
        context,
      );
      const last = index === entries.length - 1;
      const block = addFlow(
        state,
        left,
        result.lines,
        {
          spaceBefore: index === 0 ? style.spaceBefore : 0,
          spaceAfter: last ? style.spaceAfter : TOC_SPACE,
          keepWithNext: false,
        },
        slot.placeholder.frames,
      );
      block.toc = {
        destination: state.destinations.get(entry.anchor)!,
        style,
        bold,
        edge: rtl ? slot.x : slot.x + slot.width,
        reserve,
        rtl,
      };
    });
    const made = state.flow.splice(start);
    state.flow.splice(state.flow.indexOf(slot.placeholder), 1, ...made);
  }
}

/**
 * Adds the page number of each entry of a table of contents to the last line of the entry, with
 * dots between the text and the number. The number is a part of the link of the entry. The dots
 * are an artifact.
 */
function fillPageNumbers(
  pages: PDFLaidOutPage[],
  marks: readonly PlacedTocMark[],
  context: LayoutContext,
): void {
  if (marks.length === 0) {
    return;
  }
  const pageOf = new Map<string, number>();
  pages.forEach((page, index) => {
    for (const destination of page.destinations) {
      pageOf.set(destination.name, index);
    }
  });
  const lists = new Map<number, PDFPlacedLine[]>();
  for (const { page, line: lineIndex, mark } of marks) {
    const target = pageOf.get(mark.destination);
    if (target === undefined) {
      continue;
    }
    let lines = lists.get(page);
    if (lines === undefined) {
      lines = [...pages[page].lines];
      lists.set(page, lines);
    }
    const line = lines[lineIndex];
    // The number is in the element of the link of the entry, so a reader gets it with the entry.
    const link = line.links[0];
    const element = link?.element ?? line.runs[0]?.element ?? -1;
    const run = { ...TEXT_STYLE, bold: mark.bold };
    const number = singleLine(context, element, mark.style, String(target + 1), run);
    const width = lineWidth(number);
    const x = mark.rtl ? mark.edge : mark.edge - width;
    const shift = line.baseline - number.baseline;
    lines[lineIndex] = {
      ...line,
      runs: [
        ...line.runs,
        ...number.runs.map((item, index) => ({
          ...item,
          element,
          x: item.x + x,
          baseline: item.baseline + shift,
          // A reader of the text gets a space between the entry and its number.
          actualText: index === 0 ? ` ${item.actualText ?? item.text}` : item.actualText,
        })),
      ],
      links:
        link === undefined
          ? line.links
          : [...line.links, { element: link.element, x, y: link.y, width, height: link.height }],
    };
    // The dots go from the text to the room of the page number, on one grid for each entry.
    let from = mark.rtl ? mark.edge + mark.reserve : -Infinity;
    let to = mark.rtl ? Infinity : mark.edge - mark.reserve;
    for (const item of line.runs) {
      if (mark.rtl) {
        to = Math.min(to, item.x - TOC_GAP / 2);
      } else {
        from = Math.max(from, item.x + item.width + TOC_GAP / 2);
      }
    }
    const dot = { ...TEXT_STYLE, color: TOC_DOT_COLOR };
    const one = lineWidth(singleLine(context, -1, mark.style, '.', dot));
    const step = lineWidth(singleLine(context, -1, mark.style, '. .', dot)) - one;
    const count = step > 0 ? Math.floor((to - from - one) / step) + 1 : 0;
    if (Number.isFinite(to - from) && count >= 3) {
      const dots = singleLine(context, -1, mark.style, `${'. '.repeat(count - 1)}.`, dot);
      const dotsX = mark.rtl ? from : to - lineWidth(dots);
      lines.push({
        y: line.y,
        height: line.height,
        baseline: line.baseline,
        runs: dots.runs.map((item) => ({
          ...item,
          x: item.x + dotsX,
          baseline: item.baseline + line.baseline - dots.baseline,
        })),
        backgrounds: [],
        lines: [],
        links: [],
        labels: [],
        image: null,
        artifact: true,
      });
    }
  }
  for (const [page, lines] of lists) {
    pages[page] = { ...pages[page], lines };
  }
}

/** Lays out a document on pages. The function runs `layoutSteps` without a stop. */
export function layoutDocument(
  tree: PDFTree,
  measurer: PDFMeasurer,
  options?: PDFLayoutOptions,
): PDFLayout {
  const steps = layoutSteps(tree, measurer, options, () => false);
  let step = steps.next();
  while (!step.done) {
    step = steps.next();
  }
  return step.value;
}

/**
 * Lays out a document on pages, as `layoutDocument`. The generator stops between two blocks when
 * `due` returns `true`, so the caller can give the control back to the event loop.
 */
export function* layoutSteps(
  tree: PDFTree,
  measurer: PDFMeasurer,
  options: PDFLayoutOptions | undefined,
  due: () => boolean,
): Generator<void, PDFLayout> {
  const signal = options?.signal;
  const elements: PDFLayoutElement[] = [];
  const context = createContext(tree.fonts, measurer, elements);
  const body = bodyOf(tree.page);
  const footer = footerOf(tree.page);
  const destinations = destinationsOf(tree.blocks);
  const state: FlowState = {
    tree,
    context,
    destinations,
    toc: tree.blocks.some((block) => block.kind === 'toc') ? { headings: [], slots: [] } : null,
    body,
    flow: [],
    room: body.height,
    due,
    signal,
    pending: [],
    noteElements: [],
  };
  const notes = yield* flowNotes(state);
  yield* flowBlocks(state, tree.blocks, body.x, body.width, -1, []);
  fillToc(state);
  const tocMarks: PlacedTocMark[] = [];
  const pages = yield* paginate(state.flow, body, footer, destinations, due, signal, {
    notes,
    rtl: tree.direction === 'rtl',
    onPage: options?.onPage,
    tocMarks,
  });
  fillPageNumbers(pages, tocMarks, context);
  return {
    width: tree.page.width,
    height: tree.page.height,
    pages,
    elements,
    missing: context.missingList,
    missingFonts: context.missingFonts,
  };
}

/**
 * The footnotes before the body: each note is a stack of lines in the width of the body, with its
 * number in the indent of its first line. The element of a note gets its place in the structure
 * tree after the block of its reference.
 */
function* flowNotes(state: FlowState): Generator<void, NoteFlow[]> {
  const { tree, context, body } = state;
  const notes: NoteFlow[] = [];
  const rtl = tree.direction === 'rtl';
  const [textX, textWidth] = insetFrom(body.x, body.width, NOTE_INDENT, 0, rtl);
  for (let index = 0; index < tree.notes.length; index += 1) {
    const note = tree.notes[index];
    const element = addBlockElement(context, -1, 'note');
    state.noteElements.push(element);
    const label = addBlockElement(context, element, 'label');
    const size = note.size;
    const text = markerRuns(state, note.label, size, label, rtl);
    const pending: PendingLabel = {
      marker: { kind: 'text', text: note.label },
      element: label,
      textX: rtl ? textX + textWidth : textX,
      listX: rtl ? body.x + body.width : body.x,
      rtl,
      size,
      width: text.width,
      runs: text.runs,
    };
    state.pending.push(pending);
    const blocks = yield* flowInto(state, note.blocks, textX, textWidth, element, body.height / 2);
    if (state.pending.includes(pending)) {
      // A note without a line: one line for its number.
      const height = size * 1.2;
      const outer = state.flow;
      state.flow = blocks;
      addFlow(
        state,
        textX,
        [emptyLine(height, (height + size * 0.6) / 2)],
        { spaceBefore: 0, spaceAfter: 0, keepWithNext: false },
        [],
      );
      state.flow = outer;
    }
    state.pending = [];
    notes.push({ stack: stackOf(blocks), destination: `n${index}` });
  }
  context.noteTargets = notes.map((note) => note.destination);
  return notes;
}

/** The blocks on pages, with the rules of the flow. */
function* paginate(
  blocks: readonly FlowBlock[],
  body: PDFRegion,
  footer: PDFRegion,
  destinations: ReadonlyMap<string, string>,
  due: () => boolean,
  signal: PDFLayoutSignal | undefined,
  options: {
    readonly notes: readonly NoteFlow[];
    readonly rtl: boolean;
    readonly onPage?: ((count: number) => void) | undefined;
    readonly tocMarks?: PlacedTocMark[] | undefined;
  },
): Generator<void, PDFLaidOutPage[]> {
  const fullHeight = (block: FlowBlock) =>
    sumPadding(block.opens) +
    (block.table === null ? heightOf(block.lines, block.lines.length) : block.table.height) +
    sumPadding(block.closes);
  // The height that each block needs on its page with the blocks that it keeps with: one pass
  // from the end, so a chain costs no more than its length.
  const keepHeights: number[] = new Array(blocks.length).fill(0);
  for (let i = blocks.length - 1; i >= 0; i -= 1) {
    const block = blocks[i];
    let height = fullHeight(block);
    const next = blocks[i + 1];
    if (block.keepWithNext && next !== undefined && !next.pageBreak) {
      height += Math.max(block.spaceAfter, next.spaceBefore);
      if (next.keepWithNext) {
        height += keepHeights[i + 1];
      } else if (next.unbreakable) {
        height += fullHeight(next);
      } else if (next.table !== null) {
        // A table keeps its caption, its header rows, and its first lines.
        height += sumPadding(next.opens) + next.table.start;
      } else {
        height +=
          sumPadding(next.opens) + heightOf(next.lines, Math.min(ORPHAN_LINES, next.lines.length));
      }
    }
    keepHeights[i] = height;
  }
  const sink = new PageSink(body, footer, destinations);
  sink.due = due;
  sink.rtl = options.rtl;
  if (options.onPage !== undefined) {
    sink.onPage = options.onPage;
  }
  if (options.tocMarks !== undefined) {
    sink.tocMarks = options.tocMarks;
  }
  sink.setNotes(options.notes);
  sink.placeNote = (stack, from, to, top) => {
    const part = { ...stack, items: stack.items.slice(from, to) };
    placeStack(
      part,
      { item: 0, inner: null, started: false, top },
      sink,
      top,
      Infinity,
      true,
      false,
    );
  };
  let y = body.y;
  let atTop = true;
  const newPage = () => {
    sink.close();
    y = body.y;
    atTop = true;
  };
  let spaceAfter = 0;
  for (let index = 0; index < blocks.length; index += 1) {
    checkSignal(signal);
    if (due()) {
      yield;
    }
    const block = blocks[index];
    if (block.pageBreak) {
      if (!atTop) {
        newPage();
      }
      spaceAfter = 0;
      continue;
    }
    const { lines } = block;
    const gap = atTop ? 0 : Math.max(spaceAfter, block.spaceBefore);
    const keep = keepHeights[index];
    if (!atTop && block.keepWithNext && y + gap + keep > sink.bottom && keep <= body.height) {
      newPage();
    }
    if (!atTop) {
      y += Math.max(spaceAfter, block.spaceBefore);
    }
    const padTop = sumPadding(block.opens);
    if (block.table !== null) {
      const cursor = createTableCursor();
      let first = true;
      y += padTop;
      for (;;) {
        const top = y;
        // The frames around the table get their place before the content of its cells.
        const created = sink.extend(block, first, false, top, top);
        // The notes of references in the table wait for the end of the table piece.
        sink.deferNotes = true;
        const result = placeTable(block.table, cursor, sink, top, sink.bottom, atTop, false, true);
        sink.deferNotes = false;
        if (cursor.started) {
          sink.flushNotes(result.y);
        }
        if (!cursor.started) {
          // The table goes to the next page with its first lines.
          sink.forget(created);
          y -= padTop;
          newPage();
          y += padTop;
          continue;
        }
        sink.extend(block, first, result.done, top, result.y);
        first = false;
        y = result.y;
        atTop &&= y === top;
        if (result.done) {
          break;
        }
        if (result.paused) {
          yield;
          checkSignal(signal);
          continue;
        }
        newPage();
      }
      atTop = false;
      y += sumPadding(block.closes);
      spaceAfter = block.spaceAfter;
      continue;
    }
    let start = 0;
    while (start < lines.length) {
      // The number of lines that fit from `start`.
      const top = start === 0 ? y + padTop : y;
      let fit = 0;
      let height = 0;
      // The first lines of the notes of the references of the lines need room too.
      let notes = 0;
      const bottom = sink.bottom;
      while (start + fit < lines.length) {
        const line = lines[start + fit];
        const need = line.notes.length === 0 ? 0 : sink.noteNeed(line, notes > 0);
        if (top + height + line.height + notes + need > bottom) {
          break;
        }
        height += line.height;
        notes += need;
        fit += 1;
      }
      const remaining = lines.length - start;
      let count = fit;
      if (fit < remaining) {
        if (block.unbreakable) {
          count = 0;
        } else {
          if (remaining - count < WIDOW_LINES) {
            count = remaining - WIDOW_LINES;
          }
          if (start === 0 && count < ORPHAN_LINES) {
            count = 0;
          }
        }
        if (count <= 0) {
          if (!atTop) {
            newPage();
            continue;
          }
          // At the top of a page, the rules give way: the lines that fit, and one at least.
          count = Math.max(1, fit);
        }
      }
      if (start === 0) {
        y += padTop;
      }
      const end = start + count;
      for (let i = start; i < end; i += 1) {
        // A note of an earlier line can take the rest of the page: the next line then waits.
        if (i > start && y + lines[i].height + sink.noteNeed(lines[i], false) > sink.bottom) {
          count = i - start;
          break;
        }
        sink.line(block, i, y);
        y += lines[i].height;
        atTop = false;
      }
      start += count;
      if (start < lines.length) {
        newPage();
      }
    }
    y += sumPadding(block.closes);
    spaceAfter = block.spaceAfter;
  }
  sink.finish();
  return sink.pages;
}

/** The size and the color of the text of the header and the footer. */
export const FOOTER_SIZE = 9;
export const FOOTER_COLOR = '#555555';

/** The texts of a header or a footer at the start edge, in the middle, and at the end edge. */
export interface PDFMarginTexts {
  readonly start?: string | null | undefined;
  readonly center?: string | null | undefined;
  readonly end?: string | null | undefined;
}

/** The header and the footer of a page, or `null` for none. */
export interface PDFPageMargins {
  readonly header: PDFMarginTexts | null;
  readonly footer: PDFMarginTexts | null;
}

/**
 * The headings of the section at the top of each page, the heading of the highest level first.
 * A heading at the top of a page is in the list of that page. A heading lower on the page is in
 * the list of the next page.
 */
export function headingsOfPages(pages: readonly PDFLaidOutPage[]): string[][] {
  // The open heading of each level, or `undefined`.
  const open: (string | undefined)[] = [];
  const add = (item: { readonly level: number; readonly title: string }) => {
    open.length = Math.min(open.length, item.level - 1);
    open[item.level - 1] = item.title;
  };
  return pages.map((page) => {
    const lower: PDFLaidOutPage['outline'][number][] = [];
    for (const item of page.outline) {
      if (lower.length === 0 && item.y <= page.body.y + 1) {
        add(item);
      } else {
        lower.push(item);
      }
    }
    const result: string[] = [];
    for (let level = 0; level < open.length; level += 1) {
      const title = open[level];
      if (title !== undefined) {
        result.push(title);
      }
    }
    lower.forEach(add);
    return result;
  });
}

/**
 * Lays out the header and the footer of each page: each part is one line without a wrap, in the
 * middle of the height of its margin. The start edge is the right edge of a document from right
 * to left. The lines have no structure element.
 */
export function layoutMargins(
  tree: PDFTree,
  measurer: PDFMeasurer,
  pages: readonly PDFPageMargins[],
): {
  readonly lines: readonly PDFMarginLines[];
  readonly missing: readonly string[];
  readonly missingFonts: readonly PDFMissingFont[];
} {
  const context = createContext(tree.fonts, measurer, []);
  const style: PDFBlockStyle = {
    size: FOOTER_SIZE,
    lineHeight: 1.2,
    spaceBefore: 0,
    spaceAfter: 0,
    keepWithNext: false,
    align: 'left',
    indent: 0,
    direction: tree.direction,
  };
  const rtl = tree.direction === 'rtl';
  const place = (
    text: string | null | undefined,
    region: PDFRegion,
    edge: 'left' | 'center' | 'right',
    list: PDFPlacedLine[],
  ) => {
    const clean = typeof text === 'string' ? text.replace(WHITE_SPACE, ' ').trim() : '';
    if (clean === '') {
      return;
    }
    const result = layoutText(
      {
        element: -1,
        style,
        content: [{ kind: 'text', text: clean, style: { ...TEXT_STYLE, color: FOOTER_COLOR } }],
        destinations: new Map(),
      },
      Infinity,
      context,
    );
    const line = result.lines[0];
    let width = 0;
    for (const item of line.runs) {
      width = Math.max(width, item.x + item.width);
    }
    const free = Math.max(0, region.width - width);
    const x = region.x + (edge === 'left' ? 0 : edge === 'center' ? free / 2 : free);
    const top = region.y + Math.max(0, (region.height - line.height) / 2);
    list.push(placeLine(line, x, top));
  };
  const linesOf = (texts: PDFMarginTexts | null, region: PDFRegion): PDFPlacedLine[] => {
    const list: PDFPlacedLine[] = [];
    if (texts !== null) {
      place(texts.start, region, rtl ? 'right' : 'left', list);
      place(texts.center, region, 'center', list);
      place(texts.end, region, rtl ? 'left' : 'right', list);
    }
    return list;
  };
  const header = headerOf(tree.page);
  const footer = footerOf(tree.page);
  const lines = pages.map((page) => ({
    header: linesOf(page.header, header),
    footer: linesOf(page.footer, footer),
  }));
  return { lines, missing: context.missingList, missingFonts: context.missingFonts };
}
