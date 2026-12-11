/**
 * The result of the layout: pages with their lines, their decorations, and their link areas. Each
 * position is in points from the top-left corner of the page. The surface draws the pages as they
 * are and needs no measure.
 */

import type { PDFListMarker, PDFListNumbering } from '../tree/types';

/** The role of a structure element. The surface gives each role its structure type. */
export type PDFElementRole =
  | 'paragraph'
  | 'heading'
  | 'link'
  | 'code'
  | 'span'
  | 'list'
  | 'listItem'
  | 'label'
  | 'listBody'
  | 'quote'
  | 'box'
  | 'codeBlock'
  | 'figureGroup'
  | 'figure'
  | 'caption'
  | 'table'
  | 'tableRow'
  | 'headerCell'
  | 'dataCell'
  | 'reference'
  | 'note'
  | 'toc'
  | 'tocItem';

/** The table attributes of a header cell or a data cell. */
export interface PDFCellAttributes {
  readonly rowSpan: number;
  readonly colSpan: number;
  /** The scope of a header cell, or `null` for a data cell. */
  readonly scope: 'Column' | 'Row' | null;
  /** The ids of the header cells of a data cell, or `null`. */
  readonly headers: readonly number[] | null;
}

/** A structure element of the content. */
export interface PDFLayoutElement {
  readonly id: number;
  /** The id of the parent element, or `-1` for the root of the document. */
  readonly parent: number;
  readonly role: PDFElementRole;
  /** The level of a heading, or 0. */
  readonly level: number;
  /** The language of the element, or `null`. */
  readonly lang: string | null;
  /** The target URL of a link, or `null`. */
  readonly url: string | null;
  /** The name of the destination of a link to an anchor, or `null`. */
  readonly destination: string | null;
  /** The text of a link for a screen reader, or the title of a box, or `null`. */
  readonly title: string | null;
  /** The alternative text of a figure or of the label of a task, or `null`. */
  readonly alt: string | null;
  /** The text that replaces the content for a reader of the text, or `null`. */
  readonly actualText: string | null;
  /** The numbering of a list, or `null`. */
  readonly numbering: PDFListNumbering | null;
  /** The table attributes of a cell, or `null`. */
  readonly cell: PDFCellAttributes | null;
  /**
   * The ids of the caption, the rows, and the cells of a table, in their order, or `null`. The
   * surface makes them with the table, so an empty cell is in the structure tree too.
   */
  readonly members: readonly number[] | null;
  /**
   * The ids of the footnotes of the references of a block, or `null`. The surface makes each note
   * right after the block, so a screen reader reads the note after its paragraph.
   */
  readonly notes: readonly number[] | null;
}

/** Text in one font, at one size, in one color, and in one element. */
export interface PDFGlyphRun {
  readonly x: number;
  readonly text: string;
  readonly font: number;
  readonly size: number;
  /** `#RRGGBB`. */
  readonly color: string;
  readonly element: number;
  /** The base line of the run: the base line of the line with the shift of a script. */
  readonly baseline: number;
  readonly width: number;
  /** Whether no font has the characters of the run. */
  readonly missing: boolean;
  /**
   * Whether the run is from right to left. Its text is in the logical order, with the mirror
   * characters, and the surface draws it from right to left.
   */
  readonly rtl: boolean;
  /** The logical text of the run for a reader of the file, when it differs from `text`, or `null`. */
  readonly actualText: string | null;
}

/** The kinds of a decoration. Each one is an artifact. */
export type PDFDecorationKind = 'highlight' | 'code' | 'underline' | 'strike' | 'rule';

/** A filled rectangle that the layout computed. */
export interface PDFDecoration {
  readonly kind: PDFDecorationKind;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** `#RRGGBB`. */
  readonly color: string;
}

/** The area of a link on a line: the rectangle of its link annotation. */
export interface PDFLinkArea {
  /** The id of the link element. */
  readonly element: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The marker of a list item at its place: a text in glyph runs, or a shape. */
export interface PDFPlacedLabel {
  /** The id of the label element. */
  readonly element: number;
  readonly marker: PDFListMarker;
  /** The left edge of the marker. */
  readonly x: number;
  /** The base line of the first line of the item. */
  readonly baseline: number;
  /** The font size of the item: the size of a shape. */
  readonly size: number;
  /** `#RRGGBB`. */
  readonly color: string;
  /** The glyph runs of a text marker. */
  readonly runs: readonly PDFGlyphRun[];
}

/** An image at its place. */
export interface PDFPlacedImage {
  /** The index of the file in `PDFTree.images`. */
  readonly image: number;
  /** The id of the figure element, or `-1` for an image that only decorates the page. */
  readonly element: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A rectangle of the decoration of a box or of a table. Each one is an artifact. */
export interface PDFFrameRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The fill color, or `null`. */
  readonly fill: string | null;
  /** The color of the border, or `null`. */
  readonly stroke: string | null;
}

/** A line at its place on a page. */
export interface PDFPlacedLine {
  /** The top of the line. */
  readonly y: number;
  readonly height: number;
  readonly baseline: number;
  readonly runs: readonly PDFGlyphRun[];
  /** The decorations below the text: highlight and code. */
  readonly backgrounds: readonly PDFDecoration[];
  /** The decorations over the text: underline and strike. */
  readonly lines: readonly PDFDecoration[];
  readonly links: readonly PDFLinkArea[];
  /** The markers of the list items that start on the line. */
  readonly labels: readonly PDFPlacedLabel[];
  /** The image of a line that holds an image, or `null`. */
  readonly image: PDFPlacedImage | null;
  /** Whether the line repeats content: a header row of a table on a next page. */
  readonly artifact: boolean;
}

/** A destination: the place of an anchor or of a heading. */
export interface PDFDestination {
  /** The name of the destination in the file. */
  readonly name: string;
  readonly x: number;
  readonly y: number;
}

/** An item of the outline at its place. */
export interface PDFOutlineItem {
  readonly level: number;
  readonly title: string;
  readonly x: number;
  readonly y: number;
}

/** A rectangle of a page. */
export interface PDFRegion {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * One page. The body has the blocks, and the footer region is the bottom margin. A later stage
 * adds the region of the notes at the bottom of the body.
 */
export interface PDFLaidOutPage {
  readonly body: PDFRegion;
  readonly footer: PDFRegion;
  /** The decorations of the boxes and the backgrounds of the cells, below the content. */
  readonly frames: readonly PDFFrameRect[];
  /** The lines of the tables, over the frames and below the content. */
  readonly borders: readonly PDFFrameRect[];
  readonly lines: readonly PDFPlacedLine[];
  readonly destinations: readonly PDFDestination[];
  readonly outline: readonly PDFOutlineItem[];
}

/** The lines of the header and of the footer of a page. They are artifacts of the page. */
export interface PDFMarginLines {
  readonly header: readonly PDFPlacedLine[];
  readonly footer: readonly PDFPlacedLine[];
}

/** The result of `layoutDocument`. */
export interface PDFLayout {
  readonly width: number;
  readonly height: number;
  readonly pages: readonly PDFLaidOutPage[];
  /** The elements in the order of their first content. */
  readonly elements: readonly PDFLayoutElement[];
  /** Each character that no font has, one time, in the order of the text. */
  readonly missing: readonly string[];
  /** Each font that the font set does not have, one time. */
  readonly missingFonts: readonly PDFMissingFont[];
}

/** A family, or a face of a family, that the font set does not have. */
export interface PDFMissingFont {
  readonly family: string;
  readonly bold: boolean;
  readonly italic: boolean;
}
