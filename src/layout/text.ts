/**
 * The line layout of one block: the font of each character, the levels of UAX #9, the break
 * opportunities of UAX #14, the widths of the measurer, a greedy wrap on the logical order, the
 * visual order of each line, the alignment, and the line boxes. Each step is linear in the number
 * of characters of the block.
 */
import { LineBreaker } from 'linebreak';
import type {
  PDFAlign,
  PDFBlockStyle,
  PDFInline,
  PDFLineBreak,
  PDFRunStyle,
  PDFTextRun,
} from '../tree/types';
import { bidiLevels, hasRTL, mirrorText, visualOrder } from './bidi';
import type { FontChooser } from './fontChooser';
import type { PDFMeasurer } from './measurer';
import type {
  PDFDecoration,
  PDFDecorationKind,
  PDFElementRole,
  PDFGlyphRun,
  PDFLayoutElement,
  PDFLinkArea,
  PDFPlacedImage,
  PDFPlacedLabel,
} from './types';

/** The size of a superscript or a subscript, as a factor of the size of its run. */
export const SCRIPT_SCALE = 0.7;
/** The shift of the base line of a superscript (up) and of a subscript (down). */
export const SUPERSCRIPT_SHIFT = 0.35;
export const SUBSCRIPT_SHIFT = 0.15;
/** The underline below the base line, the strike line above it, and their thickness. */
export const UNDERLINE_OFFSET = 0.1;
export const STRIKE_OFFSET = 0.28;
export const DECORATION_THICKNESS = 0.05;
export const MIN_DECORATION_THICKNESS = 0.5;
/** The background of inline code. */
export const CODE_BACKGROUND = '#EEEEEE';
const BLACK = '#000000';
/** A tab is four spaces wide. */
const TAB_SPACES = '    ';
/** Two widths that differ by less than this are equal. */
const EPSILON = 1e-6;

const LINE_FEED = 10;
const SPACE = 32;
const NO_BREAK_SPACE = 0xa0;

const WHITE_SPACE = /\s+/g;

/** The longest title of a link or of an outline item, in UTF-16 code units. */
const MAX_TITLE = 500;

// C0 and C1 controls without tab and the line feeds. They have no width and are not drawn.
// eslint-disable-next-line no-control-regex -- The layout must remove the control characters.
const DROPPED = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
// The soft hyphen and the format characters without a glyph. They stay for the break
// opportunities, and they have no width and are not drawn.
const INVISIBLE = /[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const HAS_INVISIBLE = new RegExp(INVISIBLE.source);
const INVISIBLE_SPLIT = new RegExp(`(${INVISIBLE.source})`, 'g');
const SOFT_HYPHEN = 0xad;
/** The text that a line that ends at a soft hyphen gets. */
const HYPHEN = '-';
// A surrogate without its pair, and a noncharacter. No text has them, and the strings of the file
// must not have them. The first test is fast: a text without a surrogate needs no more.
const MAYBE_NOT_TEXT = /[\uD800-\uDFFF\uFDD0-\uFDEF\uFFFE\uFFFF]/;
const NOT_TEXT = /[\p{Cs}\p{Noncharacter_Code_Point}]/gu;
const REPLACEMENT = '\uFFFD';
const LINE_BREAKS = /\r\n|[\r\u2028\u2029]/g;
const TABS = /\t/g;

/** The context of the layout of one document. */
export interface TextContext {
  readonly measurer: PDFMeasurer;
  readonly chooser: FontChooser;
  /** The family of inline code without its own family. */
  readonly codeFamily: string;
  /** The elements of the document. The layout adds the elements of each block. */
  readonly elements: PDFLayoutElement[];
  /** Each character that no font has, one time. */
  readonly missing: Set<string>;
  readonly missingList: string[];
  /** The name of the destination of each footnote, by its index. */
  noteTargets: readonly string[];
}

/** The grapheme clusters of a text, where the environment has `Intl.Segmenter`. */
interface GraphemeSegmenter {
  segment(text: string): Iterable<{ readonly index: number }>;
}

let segmenter: GraphemeSegmenter | null | undefined;

/** The segmenter of grapheme clusters, or `null` without `Intl.Segmenter`. */
function graphemes(): GraphemeSegmenter | null {
  if (segmenter === undefined) {
    const Segmenter = (
      Intl as {
        Segmenter?:
          | (new (locale?: string, options?: { granularity: 'grapheme' }) => GraphemeSegmenter)
          | undefined;
      }
    ).Segmenter;
    segmenter =
      typeof Segmenter === 'function'
        ? new Segmenter(undefined, { granularity: 'grapheme' })
        : null;
  }
  return segmenter;
}

/** The zero width joiner and the word joiner: the drawn text drops them, and they join. */
const JOINERS = /[\u200D\u2060]/;

/** The drawn text of a slice without its invisible characters, and the places of its joiners. */
function withoutInvisible(slice: string): { text: string; joins: number[] | null } {
  let text = '';
  let joins: number[] | null = null;
  for (const part of slice.split(INVISIBLE_SPLIT)) {
    if (part.length === 1 && HAS_INVISIBLE.test(part)) {
      if (JOINERS.test(part)) {
        joins ??= [];
        joins.push(text.length);
      }
    } else {
      text += part;
    }
  }
  return { text, joins };
}

/**
 * The ends of the grapheme clusters of a text, or of its code points without a segmenter. An
 * offset of `joins` is no end.
 */
function clusterEnds(text: string, joins: readonly number[] | null): number[] {
  const ends: number[] = [];
  const found = graphemes();
  if (found !== null) {
    let first = true;
    for (const part of found.segment(text)) {
      if (!first) {
        ends.push(part.index);
      }
      first = false;
    }
  } else {
    for (let i = 0; i < text.length;) {
      i += text.codePointAt(i)! > 0xffff ? 2 : 1;
      if (i < text.length) {
        ends.push(i);
      }
    }
  }
  ends.push(text.length);
  return joins === null ? ends : ends.filter((end) => !joins.includes(end));
}

/** A run of text with its resolved look, before the font of each character. */
interface Segment {
  readonly start: number;
  readonly end: number;
  readonly info: RunInfo;
}

/** The resolved look of a run. */
interface RunInfo {
  readonly face: number;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly size: number;
  /** The shift of the base line: negative is up. */
  readonly shift: number;
  readonly color: string;
  readonly element: number;
  readonly link: number;
  readonly underline: boolean;
  readonly strike: boolean;
  readonly background: string | null;
  readonly backgroundKind: PDFDecorationKind;
  /** The index of the footnote of a reference, or `-1`. */
  readonly note: number;
}

/** A part of a segment between two break opportunities, in one font, script, and level. */
interface Piece {
  /** The drawn text, with the mirror characters of a run from right to left. */
  readonly text: string;
  /** The drawn text without the mirror characters, for a piece from right to left, or `null`. */
  readonly actual: string | null;
  /** The embedding level of UAX #9: an odd level is from right to left. */
  readonly level: number;
  readonly font: number;
  readonly missing: boolean;
  readonly info: RunInfo;
  readonly width: number;
  /** Whether the piece has only white space. */
  readonly space: boolean;
  /** Whether a break opportunity follows the piece. */
  readonly breakAfter: boolean;
  /** Whether a forced break follows the piece. */
  readonly forced: boolean;
  /** The width of the hyphen of a piece that ends at a soft hyphen, else 0. */
  readonly hyphen: number;
  /** The names of the anchors before the piece. */
  anchors: string[] | null;
  /** The offsets of the drawn text where a joiner was: no break there. */
  readonly joins: readonly number[] | null;
}

/** A line of a block. Each position is relative to the left edge and to the top of the line. */
export interface LineBox {
  readonly height: number;
  readonly baseline: number;
  readonly runs: readonly PDFGlyphRun[];
  readonly backgrounds: readonly PDFDecoration[];
  readonly lines: readonly PDFDecoration[];
  readonly links: readonly PDFLinkArea[];
  /** The anchors of the line with their offset from the left edge. */
  readonly anchors: readonly { readonly name: string; readonly x: number }[];
  /** The markers of the list items that start on the line. The flow adds them. */
  labels: PDFPlacedLabel[];
  /** The image of a line that holds an image. */
  readonly image: PDFPlacedImage | null;
  /** The footnotes of the references on the line, in their order. */
  readonly notes: readonly number[];
}

/** The text and the segments of a block, before the font of each character. */
interface Flat {
  text: string;
  readonly segments: Segment[];
  /** The anchors at each offset of the text. */
  readonly anchors: { offset: number; name: string }[];
  /** The footnotes of the references of the block, in their order. */
  readonly notes: number[];
}

/** The plain text of inline content, on one line. */
export function plainText(content: readonly PDFInline[]): string {
  let text = '';
  for (const inline of content) {
    if (inline.kind === 'text') {
      text += inline.text;
    } else if (inline.kind === 'break') {
      text += ' ';
    } else if (inline.kind === 'link') {
      text += plainText(inline.content);
    } else if (inline.kind === 'noteRef') {
      text += inline.label;
    }
    if (text.length > MAX_TITLE * 4) {
      break;
    }
  }
  return text
    .replace(NOT_TEXT, REPLACEMENT)
    .replace(DROPPED, '')
    .replace(INVISIBLE, '')
    .replace(WHITE_SPACE, ' ')
    .trim()
    .slice(0, MAX_TITLE);
}

/**
 * Removes the control characters, gives one form to each line break, and composes each letter
 * with its accents (the form NFC of Unicode). A font usually has the composed letter, and not
 * each accent as a character of its own.
 */
export function cleanText(text: string): string {
  const clean = text
    .replace(LINE_BREAKS, '\n')
    .replace(TABS, TAB_SPACES)
    .replace(DROPPED, '')
    .normalize('NFC');
  return MAYBE_NOT_TEXT.test(clean) ? clean.replace(NOT_TEXT, REPLACEMENT) : clean;
}

function addElement(
  context: TextContext,
  parent: number,
  role: PDFElementRole,
  values: Partial<PDFLayoutElement>,
): number {
  const id = context.elements.length;
  context.elements.push({
    id,
    parent,
    role,
    level: 0,
    lang: null,
    url: null,
    destination: null,
    title: null,
    alt: null,
    actualText: null,
    numbering: null,
    cell: null,
    members: null,
    notes: null,
    ...values,
  });
  return id;
}

/** Adds a structure element to the elements of the document, and returns its id. */
export function addBlockElement(
  context: TextContext,
  parent: number,
  role: PDFElementRole,
  values: Partial<PDFLayoutElement> = {},
): number {
  return addElement(context, parent, role, values);
}

/**
 * The text block of the layout: its element and the place of its runs. `destinations` gives the
 * name of the destination of each anchor name of the document.
 */
export interface BlockText {
  readonly element: number;
  readonly style: PDFBlockStyle;
  readonly content: readonly PDFInline[];
  readonly destinations: ReadonlyMap<string, string>;
}

/** The runs of a block as one text with segments. */
function flatten(block: BlockText, context: TextContext): Flat {
  const flat: Flat = { text: '', segments: [], anchors: [], notes: [] };
  const style = block.style;
  // The inline element of the last run, so adjacent runs share one element.
  let lastKey = '';
  let lastElement = -1;
  const add = (run: PDFTextRun | PDFLineBreak, link: number, note = -1) => {
    const runStyle = run.style;
    const text = run.kind === 'break' ? '\n' : cleanText(run.text);
    if (text === '') {
      return;
    }
    const parent = link === -1 ? block.element : link;
    let element = parent;
    if (runStyle.code || runStyle.lang !== null) {
      const key = `${link} ${runStyle.code} ${runStyle.lang}`;
      if (key !== lastKey) {
        lastKey = key;
        lastElement = addElement(context, parent, runStyle.code ? 'code' : 'span', {
          lang: runStyle.lang,
        });
      }
      element = lastElement;
    } else {
      lastKey = '';
    }
    const start = flat.text.length;
    flat.text += text;
    flat.segments.push({
      start,
      end: flat.text.length,
      info: runInfo(runStyle, style, context, element, link, note),
    });
  };
  for (const inline of block.content) {
    if (inline.kind === 'link') {
      const destination =
        inline.anchor === null ? undefined : block.destinations.get(inline.anchor);
      const usable = inline.url !== null || destination !== undefined;
      const link = usable
        ? addElement(context, block.element, 'link', {
            url: destination === undefined ? inline.url : null,
            destination: destination ?? null,
            title:
              inline.title === null ? plainText(inline.content) : inline.title.slice(0, MAX_TITLE),
          })
        : -1;
      lastKey = '';
      for (const run of inline.content) {
        add(run, link);
      }
      lastKey = '';
    } else if (inline.kind === 'anchor') {
      flat.anchors.push({ offset: flat.text.length, name: inline.name });
    } else if (inline.kind === 'noteRef') {
      // A reference: a link to its note in a `Reference` element.
      const destination = context.noteTargets[inline.note];
      let link = -1;
      if (destination !== undefined) {
        const reference = addElement(context, block.element, 'reference', {});
        link = addElement(context, reference, 'link', { destination, title: inline.title });
        flat.notes.push(inline.note);
      }
      lastKey = '';
      add({ kind: 'text', text: inline.label, style: inline.style }, link, inline.note);
      lastKey = '';
    } else {
      add(inline, -1);
    }
  }
  return flat;
}

function runInfo(
  run: PDFRunStyle,
  block: PDFBlockStyle,
  context: TextContext,
  element: number,
  link: number,
  note: number,
): RunInfo {
  const base = run.size ?? block.size;
  const script = run.verticalAlign !== 'baseline';
  let shift = 0;
  if (run.verticalAlign === 'superscript') {
    shift = -SUPERSCRIPT_SHIFT * base;
  } else if (run.verticalAlign === 'subscript') {
    shift = SUBSCRIPT_SHIFT * base;
  }
  return {
    face: context.chooser.face(
      run.code && run.family === null ? context.codeFamily : run.family,
      run.bold,
      run.italic,
    ),
    bold: run.bold,
    italic: run.italic,
    size: script ? base * SCRIPT_SCALE : base,
    shift,
    color: run.color ?? BLACK,
    element,
    link,
    underline: run.underline,
    strike: run.strike,
    background: run.highlight ?? (run.code ? CODE_BACKGROUND : null),
    backgroundKind: run.highlight === null && run.code ? 'code' : 'highlight',
    note,
  };
}

/** Whether a character can hang at the end of a line. */
function isSpaceCode(code: number): boolean {
  return code === SPACE || code === LINE_FEED;
}

/**
 * Whether a character takes the face of its run without a check: each face has a space, and a
 * character of `INVISIBLE` is not drawn.
 */
function isPlainSpace(code: number): boolean {
  return (
    code === SPACE ||
    code === LINE_FEED ||
    code === NO_BREAK_SPACE ||
    code === SOFT_HYPHEN ||
    code === 0x061c ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2060 && code <= 0x2064) ||
    (code >= 0x2066 && code <= 0x2069) ||
    code === 0xfeff
  );
}

/**
 * The script of a character of a script from right to left, for the shaping of a run: 1 Hebrew,
 * 2 Arabic, 3 Syriac, 4 Thaana, 5 NKo, or 0 for each other character.
 */
function rtlScript(code: number): number {
  if (code < 0x0590) {
    return 0;
  }
  if (code < 0x0600 || (code >= 0xfb1d && code < 0xfb50)) {
    return 1;
  }
  if (code < 0x0700 || (code >= 0x0750 && code < 0x0780) || (code >= 0x08a0 && code < 0x0900)) {
    return 2;
  }
  if (code < 0x0750) {
    return 3;
  }
  if (code >= 0x0780 && code < 0x07c0) {
    return 4;
  }
  if (code >= 0x07c0 && code < 0x0800) {
    return 5;
  }
  return (code >= 0xfb50 && code < 0xfe00) || (code >= 0xfe70 && code < 0xff00) ? 2 : 0;
}

/**
 * Cuts the segments into pieces: at each break opportunity, at each change of font, of level, and
 * of a script from right to left, and between the text and the white space at its end. Each piece
 * costs one call of the measurer. `levels` is `null` for a text that is all at level 0.
 */
function piecesOf(flat: Flat, context: TextContext, levels: Uint8Array | null): Piece[] {
  const { measurer, chooser } = context;
  const text = flat.text;
  const invisible = HAS_INVISIBLE.test(text);
  // The break opportunities in increasing order, with their kind.
  const breaks: number[] = [];
  const forced: boolean[] = [];
  const breaker = new LineBreaker(text);
  for (let found = breaker.nextBreak(); found !== null; found = breaker.nextBreak()) {
    breaks.push(found.position);
    forced.push(found.required);
  }
  // The index of the first break after the start of the current piece.
  let nextBreak = 0;
  const pieces: Piece[] = [];
  let anchorIndex = 0;
  let pendingAnchors: string[] | null = null;
  const takeAnchors = (offset: number) => {
    while (anchorIndex < flat.anchors.length && flat.anchors[anchorIndex].offset <= offset) {
      pendingAnchors ??= [];
      pendingAnchors.push(flat.anchors[anchorIndex].name);
      anchorIndex += 1;
    }
  };
  const push = (
    from: number,
    to: number,
    font: number,
    missing: boolean,
    level: number,
    info: RunInfo,
    isBreak: boolean,
    isForced: boolean,
  ) => {
    takeAnchors(from);
    // The white space at the end of the piece is a piece of its own: it can hang.
    let inkEnd = to;
    while (inkEnd > from && isSpaceCode(text.charCodeAt(inkEnd - 1))) {
      inkEnd -= 1;
    }
    const add = (start: number, end: number, space: boolean, last: boolean) => {
      const slice = text.slice(start, end);
      let drawn = slice.charCodeAt(slice.length - 1) === LINE_FEED ? slice.slice(0, -1) : slice;
      let joins: number[] | null = null;
      if (invisible) {
        ({ text: drawn, joins } = withoutInvisible(drawn));
      }
      // A piece from right to left draws the mirror form of each character, and keeps the text.
      const rtl = level % 2 === 1;
      const actual = rtl ? drawn : null;
      if (rtl) {
        drawn = mirrorText(drawn);
      }
      const hyphen =
        last && isBreak && !isForced && text.charCodeAt(end - 1) === SOFT_HYPHEN
          ? measurer.width(font, HYPHEN, info.size, rtl)
          : 0;
      pieces.push({
        text: drawn,
        actual,
        level,
        font,
        missing,
        info,
        width:
          drawn === ''
            ? 0
            : missing
              ? measurer.missingWidth(drawn, info.size)
              : measurer.width(font, drawn, info.size, rtl),
        space,
        breakAfter: last && isBreak,
        forced: last && isForced,
        hyphen,
        anchors: pendingAnchors,
        joins,
      });
      pendingAnchors = null;
    };
    if (inkEnd > from) {
      add(from, inkEnd, false, inkEnd === to);
    }
    if (inkEnd < to) {
      add(inkEnd, to, true, true);
    }
  };
  const cutAtBreaks = (
    from: number,
    to: number,
    font: number,
    missing: boolean,
    level: number,
    info: RunInfo,
  ) => {
    let start = from;
    while (nextBreak < breaks.length && breaks[nextBreak] <= start) {
      nextBreak += 1;
    }
    while (nextBreak < breaks.length && breaks[nextBreak] < to) {
      push(start, breaks[nextBreak], font, missing, level, info, true, forced[nextBreak]);
      start = breaks[nextBreak];
      nextBreak += 1;
    }
    const isBreak = nextBreak < breaks.length && breaks[nextBreak] === to;
    push(start, to, font, missing, level, info, isBreak, isBreak && forced[nextBreak]);
  };
  for (const segment of flat.segments) {
    const info = segment.info;
    let from = segment.start;
    let font = -2;
    let missing = false;
    let level = 0;
    let script = 0;
    for (let i = segment.start; i < segment.end;) {
      const code = text.codePointAt(i)!;
      const length = code > 0xffff ? 2 : 1;
      let charFont: number;
      let charMissing: boolean;
      let charLevel = levels === null ? 0 : levels[i];
      let charScript = levels === null ? 0 : rtlScript(code);
      if (isPlainSpace(code)) {
        // A character that is not drawn stays in the piece before it.
        const keep = code > NO_BREAK_SPACE && font !== -2;
        charFont = keep ? font : info.face;
        charMissing = keep && missing;
        if (keep) {
          charLevel = level;
        }
      } else {
        const found = chooser.faceFor(info.face, code, info.bold, info.italic);
        charMissing = found === -1;
        charFont = charMissing ? info.face : found;
        if (charMissing) {
          const char = text.slice(i, i + length);
          if (!context.missing.has(char)) {
            context.missing.add(char);
            context.missingList.push(char);
          }
        }
      }
      if (charScript === 0) {
        charScript = script;
      }
      if (font === -2) {
        font = charFont;
        missing = charMissing;
        level = charLevel;
        script = charScript;
      } else if (
        charFont !== font ||
        charMissing !== missing ||
        charLevel !== level ||
        charScript !== script
      ) {
        cutAtBreaks(from, i, font, missing, level, info);
        from = i;
        font = charFont;
        missing = charMissing;
        level = charLevel;
        script = charScript;
      }
      i += length;
    }
    if (from < segment.end) {
      cutAtBreaks(from, segment.end, font, missing, level, info);
    }
  }
  // An anchor at the end of the text goes on the last piece.
  takeAnchors(text.length);
  if (pendingAnchors !== null && pieces.length > 0) {
    const last = pieces[pieces.length - 1];
    last.anchors = [...(last.anchors ?? []), ...(pendingAnchors as string[])];
  }
  return pieces;
}

const NO_NOTES: readonly number[] = [];

/** A piece at its place on a line, in the logical order. */
interface Placed {
  readonly piece: Piece;
  /** The text and the width, for a piece that a long word cut. */
  readonly text: string;
  readonly actual: string | null;
  readonly width: number;
}

/** The anchors of a block before its first piece, for a block without text. */
export interface LayoutTextResult {
  readonly lines: LineBox[];
  /** The anchors of a block without a piece. */
  readonly anchors: readonly string[];
  /** The footnotes of the references of the block, in their order. */
  readonly notes: readonly number[];
}

/**
 * Lays out the text of a block in lines of `width`. A word goes on the line when its ink fits; a
 * word wider than the line breaks inside, with one grapheme cluster on each line at least.
 * `firstIndent` moves the first line away from the start edge, for a wide marker of a list item.
 * The wrap works on the logical order. Each line then gets the visual order of its pieces.
 */
export function layoutText(
  block: BlockText,
  width: number,
  context: TextContext,
  firstIndent = 0,
): LayoutTextResult {
  const flat = flatten(block, context);
  const rtl = block.style.direction === 'rtl';
  // The direction check: an LTR block without a character from right to left has level 0.
  const levels = rtl || hasRTL(flat.text) ? bidiLevels(flat.text, rtl) : null;
  const pieces = piecesOf(flat, context, levels);
  const strut = strutOf(block.style, context);
  const align = block.style.align;
  const lines: LineBox[] = [];
  let line: Placed[] = [];
  let lineStart = firstIndent;
  let x = firstIndent;
  // `hyphenate` is true for a line that ends at a break opportunity before the next word. A line
  // that a long word or the width ends gets the justification.
  const finish = (hyphenate = false, justify = false) => {
    const last = line[line.length - 1];
    if (
      hyphenate &&
      last !== undefined &&
      last.piece.hyphen > 0 &&
      last.text === last.piece.text &&
      x + last.piece.hyphen <= width + EPSILON
    ) {
      line[line.length - 1] = {
        ...last,
        text: last.text + HYPHEN,
        actual: last.actual === null ? null : last.actual + HYPHEN,
        width: last.width + last.piece.hyphen,
      };
    }
    lines.push(
      lineBox(line, strut, context, lineStart, width, justify ? align : lastAlign(align), rtl),
    );
    line = [];
    lineStart = 0;
    x = 0;
  };
  let word: Piece[] = [];
  let wordInk = 0;
  let wordWidth = 0;
  const breakPiece = (piece: Piece, start: number): number => {
    let left = start;
    if (piece.space || left + piece.width <= width + EPSILON) {
      line.push({ piece, text: piece.text, actual: piece.actual, width: piece.width });
      return left + piece.width;
    }
    // The break never splits a grapheme cluster.
    const { text, actual } = piece;
    const rtlPiece = actual !== null;
    const ends = clusterEnds(text, piece.joins);
    let from = 0;
    let chunk = 0;
    let i = 0;
    for (let k = 0; k < ends.length; k += 1) {
      const end = ends[k];
      const charWidth = piece.missing
        ? context.measurer.missingWidth(text.slice(i, end), piece.info.size)
        : context.measurer.width(piece.font, text.slice(i, end), piece.info.size, rtlPiece);
      if (left + chunk + charWidth > width + EPSILON && (i > from || line.length > 0)) {
        if (i > from) {
          line.push({
            piece,
            text: text.slice(from, i),
            actual: actual === null ? null : actual.slice(from, i),
            width: chunk,
          });
        }
        x = left + chunk;
        finish(true, true);
        left = 0;
        from = i;
        chunk = 0;
      }
      chunk += charWidth;
      i = end;
    }
    line.push({
      piece,
      text: text.slice(from),
      actual: actual === null ? null : actual.slice(from),
      width: chunk,
    });
    return left + chunk;
  };
  const placeWord = (forced: boolean) => {
    // A word that ends at a soft hyphen needs the room of the hyphen.
    const hyphen = word[word.length - 1].hyphen;
    if (line.length > 0 && x + wordInk + hyphen > width + EPSILON && wordInk > 0) {
      finish(true, true);
    }
    if (x + wordInk > width + EPSILON) {
      // A word wider than the line: it breaks inside.
      for (const piece of word) {
        x = breakPiece(piece, x);
      }
    } else {
      for (const piece of word) {
        line.push({ piece, text: piece.text, actual: piece.actual, width: piece.width });
        x += piece.width;
      }
    }
    word = [];
    wordInk = 0;
    wordWidth = 0;
    if (forced) {
      finish();
    }
  };
  for (const piece of pieces) {
    word.push(piece);
    wordWidth += piece.width;
    if (!piece.space) {
      wordInk = wordWidth;
    }
    if (piece.breakAfter || piece === pieces[pieces.length - 1]) {
      placeWord(piece.forced);
    }
  }
  if (line.length > 0 || lines.length === 0 || pieces[pieces.length - 1]?.forced) {
    finish();
  }
  return {
    lines,
    anchors: pieces.length === 0 ? flat.anchors.map((anchor) => anchor.name) : [],
    notes: flat.notes,
  };
}

/** The alignment of the last line of a block, and of a line before a forced break. */
function lastAlign(align: PDFAlign): PDFAlign {
  return align === 'justify' ? 'left' : align;
}

/** The top and the bottom of the strut of a block: its text face at its size. */
interface Strut {
  readonly top: number;
  readonly bottom: number;
  readonly lineHeight: number;
}

function strutOf(style: PDFBlockStyle, context: TextContext): Strut {
  const face = context.chooser.face(null, false, false);
  const extent = extentOf(context.measurer, face, style.size, style.lineHeight, 0);
  return { top: extent.top, bottom: extent.bottom, lineHeight: style.lineHeight };
}

/** The space above and below the base line of a text in the CSS model of a line box. */
function extentOf(
  measurer: PDFMeasurer,
  font: number,
  size: number,
  lineHeight: number,
  shift: number,
): { top: number; bottom: number } {
  const metrics = measurer.metrics(font);
  const ascent = metrics.ascent * size;
  const descent = metrics.descent * size;
  const half = (size * lineHeight - ascent - descent) / 2;
  return { top: ascent + half - shift, bottom: descent + half + shift };
}

/** Adds a rectangle, or joins it with the last one when they touch on the left or the right. */
function addRect(list: PDFDecoration[], rect: PDFDecoration): void {
  const last = list[list.length - 1];
  if (
    last !== undefined &&
    last.kind === rect.kind &&
    last.color === rect.color &&
    Math.abs(last.y - rect.y) < EPSILON &&
    Math.abs(last.height - rect.height) < EPSILON
  ) {
    if (Math.abs(last.x + last.width - rect.x) < EPSILON) {
      list[list.length - 1] = { ...last, width: rect.x + rect.width - last.x };
      return;
    }
    if (Math.abs(rect.x + rect.width - last.x) < EPSILON) {
      list[list.length - 1] = { ...last, x: rect.x, width: last.x + last.width - rect.x };
      return;
    }
  }
  list.push(rect);
}

/**
 * The x of each placed piece, from the left edge of the line, and the room after each space of a
 * justified line. The pieces get the visual order of rule L2. The content starts at the start edge:
 * the left edge from left to right, the right edge from right to left. `indent` keeps the first
 * line away from the start edge. The white space at the logical end hangs outside the room.
 */
function positionsOf(
  placed: readonly Placed[],
  end: number,
  indent: number,
  width: number,
  align: PDFAlign,
  rtl: boolean,
): { xs: number[]; extras: number[] | null } {
  const count = placed.length;
  const xs: number[] = new Array(count);
  let content = 0;
  let mixed = false;
  for (let i = 0; i < end; i += 1) {
    content += placed[i].width;
    mixed ||= placed[i].piece.level !== 0;
  }
  let order: number[] | null = null;
  if (mixed) {
    const levels: number[] = [];
    for (let i = 0; i < end; i += 1) {
      levels.push(placed[i].piece.level);
    }
    order = visualOrder(levels);
  }
  const low = rtl ? 0 : indent;
  const high = rtl ? width - indent : width;
  const room = high - low - content;
  let left = low;
  if (width !== Infinity && room > EPSILON) {
    if (align === 'center') {
      left = low + room / 2;
    } else if (align === 'right') {
      left = high - content;
    }
  } else if (width !== Infinity && rtl) {
    // An overflowing line from right to left starts at its right edge.
    left = high - content;
  }
  let extras: number[] | null = null;
  let extra = 0;
  if (align === 'justify' && width !== Infinity && room > EPSILON) {
    let gaps = 0;
    for (let k = 1; k < end; k += 1) {
      if (placed[order === null ? k : order[k]].piece.space) {
        gaps += 1;
      }
    }
    if (gaps > 0) {
      extra = room / gaps;
      extras = new Array(count).fill(0);
    }
  }
  let x = left;
  for (let k = 0; k < end; k += 1) {
    const index = order === null ? k : order[k];
    xs[index] = x;
    x += placed[index].width;
    if (extras !== null && k > 0 && placed[index].piece.space) {
      extras[index] = extra;
      x += extra;
    }
  }
  // The white space at the logical end hangs after the content on the side of the end edge.
  let hang = rtl ? left : x;
  for (let i = end; i < count; i += 1) {
    if (rtl) {
      hang -= placed[i].width;
      xs[i] = hang;
    } else {
      xs[i] = hang;
      hang += placed[i].width;
    }
  }
  return { xs, extras };
}

/**
 * The box of a line: its height, its base line, its runs, and its decorations. The runs stay in
 * the logical order with their visual places, so a reader of the file gets the logical order.
 */
function lineBox(
  placed: Placed[],
  strut: Strut,
  context: TextContext,
  indent: number,
  width: number,
  align: PDFAlign,
  rtl: boolean,
): LineBox {
  const { measurer } = context;
  // The white space at the end of a line hangs: it has no decoration, and it does not count
  // for the height. It stays in the text, so a reader of the file keeps the space between words.
  let end = placed.length;
  while (end > 0 && placed[end - 1].piece.space) {
    end -= 1;
  }
  const { xs, extras } = positionsOf(placed, end, indent, width, align, rtl);
  let top = strut.top;
  let bottom = strut.bottom;
  for (let i = 0; i < end; i += 1) {
    const { info, font } = placed[i].piece;
    const extent = extentOf(measurer, font, info.size, strut.lineHeight, info.shift);
    top = Math.max(top, extent.top);
    bottom = Math.max(bottom, extent.bottom);
  }
  const baseline = top;
  const runs: PDFGlyphRun[] = [];
  /** The level of each run, so only pieces of one level join. */
  const runLevels: number[] = [];
  const backgrounds: PDFDecoration[] = [];
  const lines: PDFDecoration[] = [];
  const links: PDFLinkArea[] = [];
  const anchors: { name: string; x: number }[] = [];
  let notes: number[] | null = null;
  for (let i = 0; i < placed.length; i += 1) {
    const { piece, text, width: pieceWidth } = placed[i];
    const x = xs[i];
    const covered = pieceWidth + (extras === null ? 0 : extras[i]);
    const rtlPiece = piece.level % 2 === 1;
    if (piece.anchors !== null) {
      for (const name of piece.anchors) {
        anchors.push({ name, x: rtlPiece ? x + pieceWidth : x });
      }
    }
    if (piece.info.note !== -1 && (notes === null || !notes.includes(piece.info.note))) {
      notes ??= [];
      notes.push(piece.info.note);
    }
    if (text === '') {
      continue;
    }
    const { info, font } = piece;
    const runBaseline = baseline + info.shift;
    const last = runs[runs.length - 1];
    const actual = placed[i].actual;
    if (
      last !== undefined &&
      runLevels[runLevels.length - 1] === piece.level &&
      last.font === font &&
      last.size === info.size &&
      last.color === info.color &&
      last.element === info.element &&
      last.missing === piece.missing &&
      last.baseline === runBaseline &&
      Math.abs(rtlPiece ? x + pieceWidth - last.x : last.x + last.width - x) < EPSILON
    ) {
      runs[runs.length - 1] = {
        ...last,
        x: rtlPiece ? x : last.x,
        text: last.text + text,
        actualText: last.actualText === null || actual === null ? null : last.actualText + actual,
        width: last.width + pieceWidth,
      };
    } else {
      runs.push({
        x,
        text,
        font,
        size: info.size,
        color: info.color,
        element: info.element,
        baseline: runBaseline,
        width: pieceWidth,
        missing: piece.missing,
        rtl: rtlPiece,
        actualText: actual,
      });
      runLevels.push(piece.level);
    }
    if (i >= end) {
      continue;
    }
    if (info.background !== null) {
      const metrics = measurer.metrics(font);
      addRect(backgrounds, {
        kind: info.backgroundKind,
        x,
        y: runBaseline - metrics.ascent * info.size,
        width: covered,
        height: (metrics.ascent + metrics.descent) * info.size,
        color: info.background,
      });
    }
    const thickness = Math.max(MIN_DECORATION_THICKNESS, DECORATION_THICKNESS * info.size);
    if (info.underline) {
      addRect(lines, {
        kind: 'underline',
        x,
        y: runBaseline + UNDERLINE_OFFSET * info.size,
        width: covered,
        height: thickness,
        color: info.color,
      });
    }
    if (info.strike) {
      addRect(lines, {
        kind: 'strike',
        x,
        y: runBaseline - STRIKE_OFFSET * info.size - thickness / 2,
        width: covered,
        height: thickness,
        color: info.color,
      });
    }
    if (info.link !== -1) {
      const lastLink = links[links.length - 1];
      if (lastLink !== undefined && lastLink.element === info.link) {
        if (Math.abs(lastLink.x + lastLink.width - x) < EPSILON) {
          links[links.length - 1] = { ...lastLink, width: x + covered - lastLink.x };
          continue;
        }
        if (Math.abs(x + covered - lastLink.x) < EPSILON) {
          links[links.length - 1] = {
            ...lastLink,
            x,
            width: lastLink.x + lastLink.width - x,
          };
          continue;
        }
      }
      links.push({ element: info.link, x, y: 0, width: covered, height: top + bottom });
    }
  }
  return {
    height: top + bottom,
    baseline,
    runs,
    backgrounds,
    lines,
    links,
    anchors,
    labels: [],
    image: null,
    notes: notes ?? NO_NOTES,
  };
}
