/**
 * The parts of the flow that the page layout and the table layout share: the flow blocks, the
 * frames of the boxes, and the page that the layout fills.
 */
import type { PDFBlockStyle, PDFContainerStyle } from '../tree/types';
import type { LineBox } from './text';
import type { Stack, TableBox } from './table';
import type {
  PDFDestination,
  PDFFrameRect,
  PDFLaidOutPage,
  PDFOutlineItem,
  PDFPlacedLine,
  PDFRegion,
} from './types';

/** A box of a container on the page: its decoration. */
export interface Frame {
  readonly x: number;
  readonly width: number;
  readonly padding: number;
  readonly style: PDFContainerStyle;
  /** Whether the bar of the box is on the right edge: a box from right to left. */
  readonly rtl?: boolean | undefined;
}

/** A block of the flow: lines with their place in the width, and the frames around them. */
export interface FlowBlock {
  readonly pageBreak: boolean;
  readonly x: number;
  readonly lines: LineBox[];
  spaceBefore: number;
  spaceAfter: number;
  keepWithNext: boolean;
  /** Whether the block moves as a whole, unless it is higher than the page. */
  readonly unbreakable: boolean;
  /** The frames around the block, the outer frame first. */
  readonly frames: readonly Frame[];
  /** The frames that start at the block, and the frames that end at it, the inner frame first. */
  readonly opens: Frame[];
  readonly closes: Frame[];
  /** The destinations at the start of the block. */
  readonly anchors: readonly string[];
  readonly heading: { readonly level: number; readonly title: string } | null;
  /** The table of a block that holds a table, or `null`. Such a block has no lines. */
  readonly table: TableBox | null;
  /** The page number that the last line of an entry of a table of contents gets. */
  toc?: TocMark | undefined;
}

/** The page number of an entry of a table of contents: the layout adds it after the pages. */
export interface TocMark {
  /** The name of the destination of the heading. */
  readonly destination: string;
  /** The look of the text of the entry. */
  readonly style: PDFBlockStyle;
  readonly bold: boolean;
  /** The edge of the page numbers: the right edge, or the left edge from right to left. */
  readonly edge: number;
  /** The width of the room of the page number. The dots end at it. */
  readonly reserve: number;
  readonly rtl: boolean;
}

/** The last line of an entry of a table of contents on its page. */
export interface PlacedTocMark {
  readonly page: number;
  readonly line: number;
  readonly mark: TocMark;
}

export function heightOf(lines: readonly LineBox[], count: number): number {
  let height = 0;
  for (let i = 0; i < count && i < lines.length; i += 1) {
    height += lines[i].height;
  }
  return height;
}

/**
 * The padding of the frames that start or end at a block, from the inner frame to `frame`. The
 * lists have the inner frame first.
 */
export function paddingTo(list: readonly Frame[], frame: Frame): number {
  let sum = 0;
  const end = list.indexOf(frame);
  for (let i = 0; i <= end; i += 1) {
    sum += list[i].padding;
  }
  return sum;
}

export function sumPadding(list: readonly Frame[]): number {
  let sum = 0;
  for (const frame of list) {
    sum += frame.padding;
  }
  return sum;
}

/** A line at its place on the page. */
export function placeLine(line: LineBox, x: number, top: number, artifact = false): PDFPlacedLine {
  return {
    y: top,
    height: line.height,
    baseline: top + line.baseline,
    runs: line.runs.map((run) => ({ ...run, x: run.x + x, baseline: run.baseline + top })),
    backgrounds: line.backgrounds.map((rect) => ({ ...rect, x: rect.x + x, y: rect.y + top })),
    lines: line.lines.map((rect) => ({ ...rect, x: rect.x + x, y: rect.y + top })),
    links: line.links.map((link) => ({ ...link, x: link.x + x, y: link.y + top })),
    labels: line.labels.map((label) => ({
      ...label,
      baseline: label.baseline + top,
      runs: label.runs.map((run) => ({ ...run, baseline: run.baseline + label.baseline + top })),
    })),
    image:
      line.image === null ? null : { ...line.image, x: line.image.x + x, y: line.image.y + top },
    artifact,
  };
}

const NO_FRAMES: readonly Frame[] = [];

/** Two lengths that differ by less than this are equal. */
const EPSILON = 1e-6;

/** The height above the first note of a page: the space of the short line. */
export const NOTE_SEPARATOR = 10;
/** The width of the short line above the notes, and its thickness. */
export const NOTE_RULE_WIDTH = 72;
export const NOTE_RULE_HEIGHT = 0.5;
/** The space below each note. */
export const NOTE_GAP = 2;
/** The share of the body that the notes that continue from the page before take at most. */
export const NOTE_CARRY_SHARE = 0.5;

/** A footnote after its layout: its lines as a stack, and the name of its destination. */
export interface NoteFlow {
  readonly stack: Stack;
  readonly destination: string;
}

/** A part of a note on a page: the items of its stack from `from` to `to`. */
interface NotePiece {
  readonly note: number;
  readonly from: number;
  readonly to: number;
}

/** The height of the items of a stack from `from` to `to`, with the padding of their frames. */
export function stackHeight(stack: Stack, from: number, to: number): number {
  if (to <= from) {
    return 0;
  }
  const first = stack.items[from];
  const last = stack.items[to - 1];
  return last.y + last.height + last.lead - (first.y - first.lead);
}

/** The extent of a frame on the page, and its place in the list of the frames. */
interface FrameExtent {
  top: number;
  bottom: number;
  readonly slot: number;
}

/** The rectangles of the decoration of a frame on a page: the fill, the border, and the bar. */
function addFrameRects(list: PDFFrameRect[], frame: Frame, extent: FrameExtent): void {
  const { style } = frame;
  const height = extent.bottom - extent.top;
  if (style.fill !== null || style.border !== null) {
    list.push({
      x: frame.x,
      y: extent.top,
      width: frame.width,
      height,
      fill: style.fill,
      stroke: style.border,
    });
  }
  if (style.bar !== null) {
    list.push({
      x: frame.rtl === true ? frame.x + frame.width - style.barWidth : frame.x,
      y: extent.top,
      width: style.barWidth,
      height,
      fill: style.bar,
      stroke: null,
    });
  }
}

/**
 * The page that the layout fills. A frame and a cell background get their place in the list of
 * the frames when the page gets their first content, so an inner decoration is over an outer one.
 */
export class PageSink {
  readonly pages: PDFLaidOutPage[] = [];

  /** Whether the layout must stop for a pause of the export. A table stops between two rows. */
  due: () => boolean = () => false;

  readonly #body: PDFRegion;

  readonly #footer: PDFRegion;

  readonly #destinations: ReadonlyMap<string, string>;

  readonly #placed = new Set<string>();

  #slots: PDFFrameRect[][] = [];

  #borders: PDFFrameRect[] = [];

  #lines: PDFPlacedLine[] = [];

  #pageDestinations: PDFDestination[] = [];

  #outline: PDFOutlineItem[] = [];

  #extents = new Map<Frame, FrameExtent>();

  /** The footnotes of the document, and whether each one has a place. */
  #notes: readonly NoteFlow[] = [];

  #started: boolean[] = [];

  /** The parts of the notes of the page, and their height with the short line, or 0. */
  #pieces: NotePiece[] = [];

  #noteHeight = 0;

  /** The parts of the notes that continue on the next page. */
  #carry: NotePiece[] = [];

  /** The notes of references in a table, which wait for the end of the table on the page. */
  #deferred: number[] = [];

  /** Whether a line holds back the notes of its references: a line of a table. */
  deferNotes = false;

  /** Puts the lines of a part of a note at the foot of the page. The layout gives it. */
  placeNote: (stack: Stack, from: number, to: number, top: number) => void = () => {};

  /** Whether the bar of the short line is on the right: a document from right to left. */
  rtl = false;

  /** Called at the end of each page with the number of pages. It can throw to stop the layout. */
  onPage: (count: number) => void = () => {};

  /** The last line of each entry of a table of contents, for its page number. */
  tocMarks: PlacedTocMark[] = [];

  constructor(body: PDFRegion, footer: PDFRegion, destinations: ReadonlyMap<string, string>) {
    this.#body = body;
    this.#footer = footer;
    this.#destinations = destinations;
  }

  /** Whether the page has no content. */
  get empty(): boolean {
    return (
      this.#lines.length === 0 &&
      this.#borders.length === 0 &&
      this.#slots.length === 0 &&
      this.#pieces.length === 0
    );
  }

  /** Sets the footnotes of the document. */
  setNotes(notes: readonly NoteFlow[]): void {
    this.#notes = notes;
    this.#started = new Array(notes.length).fill(false);
  }

  /** The bottom of the room of the text: the body less the notes of the page. */
  get bottom(): number {
    return this.#body.y + this.#body.height - this.#noteHeight;
  }

  /**
   * The height that the new notes of a line need on the page: each note in full, but only the
   * first line of the last one. Also the short line when the page has no note yet and `counted` is
   * `false`.
   */
  noteNeed(line: LineBox, counted: boolean): number {
    // The full notes before the last one, and the full note and the first line of the last one.
    let before = 0;
    let full = 0;
    let first = 0;
    for (const note of line.notes) {
      if (!this.#started[note] && note < this.#notes.length) {
        // A note before it continues on the next page: the new note must wait there too.
        if (this.#carry.length > 0) {
          return Infinity;
        }
        const stack = this.#notes[note].stack;
        before += full;
        full = stackHeight(stack, 0, stack.items.length) + NOTE_GAP;
        first = stackHeight(stack, 0, 1) + NOTE_GAP;
      }
    }
    const need = before + first;
    return need > 0 && this.#noteHeight === 0 && !counted ? need + NOTE_SEPARATOR : need;
  }

  /**
   * Gives the new notes their parts on the page, below the content that ends at `after`. The notes
   * take the lines that fit in their order. The first note that does not fit in full continues on
   * the next page, and each note after it waits there, so the parts of two notes never mix.
   */
  #startNotes(notes: readonly number[], after: number): void {
    let fresh: number[] | null = null;
    for (const note of notes) {
      if (!this.#started[note] && note < this.#notes.length) {
        this.#started[note] = true;
        fresh ??= [];
        fresh.push(note);
      }
    }
    if (fresh === null) {
      return;
    }
    const separator = this.#noteHeight === 0 ? NOTE_SEPARATOR : 0;
    let room = this.#body.y + this.#body.height - this.#noteHeight - separator - after;
    let added = 0;
    let blocked = this.#carry.length > 0;
    for (const note of fresh) {
      const stack = this.#notes[note].stack;
      const length = stack.items.length;
      let to = 0;
      if (!blocked && length > 0 && stackHeight(stack, 0, 1) + NOTE_GAP <= room + EPSILON) {
        to = 1;
        while (to < length && stackHeight(stack, 0, to + 1) + NOTE_GAP <= room + EPSILON) {
          to += 1;
        }
        this.#pieces.push({ note, from: 0, to });
        const height = stackHeight(stack, 0, to) + NOTE_GAP;
        room -= height;
        added += height;
      }
      if (to < length) {
        // The rest of the note waits on the next page, and so does each note after it.
        blocked = true;
        this.#carry.push({ note, from: to, to: length });
      }
    }
    if (added > 0) {
      this.#noteHeight += separator + added;
    }
  }

  /** Gives the notes that a table held back their parts, below the table piece that ends at `after`. */
  flushNotes(after: number): void {
    if (this.#deferred.length > 0) {
      const notes = this.#deferred;
      this.#deferred = [];
      this.#startNotes(notes, after);
    }
  }

  /**
   * Gives the notes that continue from the page before their parts at the top of the notes. They
   * take `share` of the body at most, so the page keeps room for text. One part always goes.
   */
  #continueNotes(share: number): void {
    const carry = this.#carry;
    if (carry.length === 0) {
      return;
    }
    this.#carry = [];
    let room = this.#body.height * share - NOTE_SEPARATOR;
    let blocked = false;
    for (const part of carry) {
      const stack = this.#notes[part.note].stack;
      const length = stack.items.length;
      if (blocked) {
        this.#carry.push({ note: part.note, from: part.from, to: length });
        continue;
      }
      let to = part.from;
      while (to < length) {
        const more = stackHeight(stack, part.from, to + 1) - stackHeight(stack, part.from, to);
        if (more > room + EPSILON && !(this.#pieces.length === 0 && to === part.from)) {
          break;
        }
        room -= more;
        to += 1;
      }
      if (to > part.from) {
        this.#pieces.push({ note: part.note, from: part.from, to });
        room -= NOTE_GAP;
      }
      if (to < length) {
        blocked = true;
        this.#carry.push({ note: part.note, from: to, to: length });
      }
    }
    let height = 0;
    for (const piece of this.#pieces) {
      height += stackHeight(this.#notes[piece.note].stack, piece.from, piece.to) + NOTE_GAP;
    }
    this.#noteHeight = height > 0 ? height + NOTE_SEPARATOR : 0;
  }

  /** Whether parts of notes wait for a next page. */
  get notesLeft(): boolean {
    return this.#carry.length > 0 || this.#deferred.length > 0;
  }

  /** Places the notes of the page at the foot of the body: the short line, then each part. */
  #placeNotes(): void {
    if (this.#pieces.length === 0) {
      return;
    }
    const body = this.#body;
    const top = body.y + body.height - this.#noteHeight;
    const ruleY = top + NOTE_SEPARATOR / 2 - NOTE_RULE_HEIGHT / 2;
    const ruleWidth = Math.min(NOTE_RULE_WIDTH, body.width);
    this.#lines.push({
      y: ruleY,
      height: NOTE_RULE_HEIGHT,
      baseline: ruleY,
      runs: [],
      backgrounds: [],
      lines: [
        {
          kind: 'rule',
          x: this.rtl ? body.x + body.width - ruleWidth : body.x,
          y: ruleY,
          width: ruleWidth,
          height: NOTE_RULE_HEIGHT,
          color: '#000000',
        },
      ],
      links: [],
      labels: [],
      image: null,
      artifact: false,
    });
    let y = top + NOTE_SEPARATOR;
    for (const piece of this.#pieces) {
      const note = this.#notes[piece.note];
      if (piece.from === 0 && !this.#placed.has(note.destination)) {
        this.#placed.add(note.destination);
        this.#pageDestinations.push({ name: note.destination, x: body.x, y });
      }
      this.placeNote(note.stack, piece.from, piece.to, y);
      y += stackHeight(note.stack, piece.from, piece.to) + NOTE_GAP;
    }
  }

  /** Reserves a place in the frames, and returns it. */
  reserve(): number {
    this.#slots.push([]);
    return this.#slots.length - 1;
  }

  /** Puts a rectangle into a place of the frames. */
  fill(slot: number, rect: PDFFrameRect): void {
    this.#slots[slot].push(rect);
  }

  /** Adds a line of a table. */
  border(rect: PDFFrameRect): void {
    this.#borders.push(rect);
  }

  /**
   * Grows the frames of a block over the content from `top` to `bottom`. `first` and `last` tell
   * whether the content has the start and the end of the block. Returns the frames that start on
   * the page.
   */
  extend(
    block: FlowBlock,
    first: boolean,
    last: boolean,
    top: number,
    bottom: number,
  ): readonly Frame[] {
    let created: Frame[] | null = null;
    for (const frame of block.frames) {
      const frameTop =
        first && block.opens.includes(frame)
          ? top - paddingTo(block.opens, frame)
          : top - frame.padding;
      const frameBottom =
        last && block.closes.includes(frame)
          ? bottom + paddingTo(block.closes, frame)
          : bottom + frame.padding;
      const extent = this.#extents.get(frame);
      if (extent === undefined) {
        // A box that continues on the next page keeps its padding at the cut edge too.
        this.#extents.set(frame, { top: frameTop, bottom: frameBottom, slot: this.reserve() });
        created ??= [];
        created.push(frame);
      } else {
        extent.bottom = Math.max(extent.bottom, frameBottom);
      }
    }
    return created ?? NO_FRAMES;
  }

  /** Removes frames that `extend` started, for content that goes to the next page. */
  forget(frames: readonly Frame[]): void {
    for (const frame of frames) {
      this.#extents.delete(frame);
    }
  }

  #addDestination(name: string, x: number, top: number): void {
    const destination = this.#destinations.get(name);
    if (destination !== undefined && !this.#placed.has(destination)) {
      this.#placed.add(destination);
      this.#pageDestinations.push({ name: destination, x, y: top });
    }
  }

  /**
   * Places the line `index` of a flow block with its top at `y`. A line that repeats content has no
   * destination and no outline item.
   */
  line(block: FlowBlock, index: number, y: number, artifact = false): void {
    const line = block.lines[index];
    if (!artifact && line.notes.length > 0) {
      if (this.deferNotes) {
        this.#deferred.push(...line.notes);
      } else {
        this.#startNotes(line.notes, y + line.height);
      }
    }
    if (!artifact) {
      if (index === 0) {
        for (const name of block.anchors) {
          this.#addDestination(name, block.x, y);
        }
        if (block.heading !== null) {
          this.#outline.push({ ...block.heading, x: block.x, y });
        }
      }
      for (const anchor of line.anchors) {
        this.#addDestination(anchor.name, block.x + anchor.x, y);
      }
    }
    this.extend(block, index === 0, index === block.lines.length - 1, y, y + line.height);
    if (block.toc !== undefined && !artifact && index === block.lines.length - 1) {
      this.tocMarks.push({ page: this.pages.length, line: this.#lines.length, mark: block.toc });
    }
    this.#lines.push(placeLine(line, block.x, y, artifact));
  }

  /** Ends the page. The next page starts with the notes that continue. */
  close(share = NOTE_CARRY_SHARE): void {
    this.#placeNotes();
    for (const [frame, extent] of this.#extents) {
      addFrameRects(this.#slots[extent.slot], frame, extent);
    }
    this.pages.push({
      body: this.#body,
      footer: this.#footer,
      frames: this.#slots.flat(),
      borders: this.#borders,
      lines: this.#lines,
      destinations: this.#pageDestinations,
      outline: this.#outline,
    });
    this.#slots = [];
    this.#borders = [];
    this.#lines = [];
    this.#pageDestinations = [];
    this.#outline = [];
    this.#extents = new Map();
    this.#pieces = [];
    this.#noteHeight = 0;
    this.onPage(this.pages.length);
    this.#continueNotes(share);
  }

  /** Ends the last page, and adds pages for the notes that continue. */
  finish(): void {
    if (this.#deferred.length > 0) {
      this.flushNotes(this.bottom);
    }
    if (!this.empty || this.pages.length === 0) {
      this.close(1);
    }
    while (!this.empty) {
      this.close(1);
    }
  }
}
