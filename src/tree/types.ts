/**
 * The layout tree: the content of a PDF file as plain data. A caller or the check of the input
 * makes it, and the layout reads it. A tree is valid JSON, except for the bytes of a font. The
 * module has no function and no import.
 *
 * Each length is in points (1/72 inch).
 */

/** The base direction of a block: left to right, or right to left. */
export type PDFDirection = 'ltr' | 'rtl';

/** The names of the standard fonts of PDF that the package uses. A reader of PDF has them. */
export type PDFStandardFontName =
  | 'Helvetica'
  | 'Helvetica-Bold'
  | 'Helvetica-Oblique'
  | 'Helvetica-BoldOblique'
  | 'Courier'
  | 'Courier-Bold'
  | 'Courier-Oblique'
  | 'Courier-BoldOblique';

/** One font face: a family with a weight and a style. */
export interface PDFFontFace {
  /** The name of the family, for example `Helvetica`. */
  readonly family: string;
  /** Whether the face is bold. */
  readonly bold: boolean;
  /** Whether the face is italic. */
  readonly italic: boolean;
  /** The name of a standard font of PDF, or `null` for a face with its own file. */
  readonly standard: PDFStandardFontName | null;
  /** The bytes of a TrueType or OpenType file, or `null` for a standard font. */
  readonly data: Uint8Array | null;
}

/** The faces of a document. A run names a family, and the layout chooses the face. */
export interface PDFFontSet {
  /** The faces. A font of the layout is an index in this list. */
  readonly faces: readonly PDFFontFace[];
  /** The family of a run without a family. */
  readonly textFamily: string;
  /** The family of inline code. */
  readonly codeFamily: string;
  /** The families for a character that the face of a run does not have, in their order. */
  readonly fallback: readonly string[];
}

/** Four lengths in the order top, right, bottom, left. */
export interface PDFBox {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** The size and the margins of each page. The footer is in the bottom margin. */
export interface PDFPageSetup {
  readonly width: number;
  readonly height: number;
  readonly margin: PDFBox;
}

/** The look of a run of text. */
export interface PDFRunStyle {
  /** The family of the font, or `null` for the text family. */
  readonly family: string | null;
  /** The font size, or `null` for the size of the block. */
  readonly size: number | null;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  readonly strike: boolean;
  /** The text color as `#RRGGBB`, or `null` for black. */
  readonly color: string | null;
  /** The background color as `#RRGGBB`, or `null`. */
  readonly highlight: string | null;
  /** Whether the run is inline code: the code family on a gray background. */
  readonly code: boolean;
  readonly verticalAlign: 'baseline' | 'superscript' | 'subscript';
  /** The language of the run when it is not the language of its block, or `null`. */
  readonly lang: string | null;
}

/** A run of text with one style. */
export interface PDFTextRun {
  readonly kind: 'text';
  readonly text: string;
  readonly style: PDFRunStyle;
}

/** A forced line break. Its style gives the height of an empty line. */
export interface PDFLineBreak {
  readonly kind: 'break';
  readonly style: PDFRunStyle;
}

/** A link around runs. A link has a URL or the name of an anchor of the document. */
export interface PDFLink {
  readonly kind: 'link';
  /** An absolute URL that passed the URL check, or `null`. */
  readonly url: string | null;
  /** The name of an anchor of the document, or `null`. */
  readonly anchor: string | null;
  /** The text of the link for a screen reader, or `null` for its content. */
  readonly title: string | null;
  readonly content: readonly (PDFTextRun | PDFLineBreak)[];
}

/**
 * The reference to a footnote: its number as superscript text, as a link to the note. `note` is
 * the index of the note in `PDFTree.notes`.
 */
export interface PDFNoteRef {
  readonly kind: 'noteRef';
  readonly note: number;
  /** The number of the note. */
  readonly label: string;
  /** The text of the link for a screen reader. */
  readonly title: string;
  readonly style: PDFRunStyle;
}

/** The place of an anchor in a text: the target of a link to its name. */
export interface PDFAnchor {
  readonly kind: 'anchor';
  readonly name: string;
}

/** The inline content of a block. */
export type PDFInline = PDFTextRun | PDFLineBreak | PDFLink | PDFAnchor | PDFNoteRef;

/** The alignment of the lines of a block. The last line of a justified block is on the left. */
export type PDFAlign = 'left' | 'center' | 'right' | 'justify';

/** The space and the lines of a block. */
export interface PDFBlockStyle {
  /** The font size of the text of the block. */
  readonly size: number;
  /** The height of a line as a multiple of the font size. */
  readonly lineHeight: number;
  /** The space above the block. */
  readonly spaceBefore: number;
  /** The space below the block. */
  readonly spaceAfter: number;
  /** Whether the block stays on the page of the start of the next block. */
  readonly keepWithNext: boolean;
  /** The alignment of the lines. */
  readonly align: PDFAlign;
  /** The space between the start edge of the container and the block. */
  readonly indent: number;
  /** The base direction of the text. A block from right to left starts at the right edge. */
  readonly direction: PDFDirection;
}

interface PDFTextBlockBase {
  readonly style: PDFBlockStyle;
  /** The names of the anchors of the block: the targets of links to the start of the block. */
  readonly anchors: readonly string[];
  /** The language of the block when it is not the language of the document, or `null`. */
  readonly lang: string | null;
  readonly content: readonly PDFInline[];
}

/** A paragraph. */
export interface PDFParagraph extends PDFTextBlockBase {
  readonly kind: 'paragraph';
}

/** A heading. It gives an item of the outline. */
export interface PDFHeading extends PDFTextBlockBase {
  readonly kind: 'heading';
  readonly level: 1 | 2 | 3 | 4 | 5 | 6;
}

/** The plain text of content that the caller could not map to a block kind. It is a paragraph. */
export interface PDFUnmappedBlock extends PDFTextBlockBase {
  readonly kind: 'unmapped';
  /** The name of the type of that content. */
  readonly nodeType: string;
}

/**
 * A code block: the text in the code family. Each white space stays, and a line that is too long
 * breaks at each character.
 */
export interface PDFCodeBlock extends PDFTextBlockBase {
  readonly kind: 'code';
  /** The box around the text. */
  readonly box: PDFContainerStyle;
}

/** The caption of a figure. */
export interface PDFCaption extends PDFTextBlockBase {
  readonly kind: 'caption';
}

/**
 * The marker of a list item: a text (a number with its punctuation), a shape of a bullet, or the
 * box of a task.
 */
export type PDFListMarker =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'disc' | 'circle' | 'square' }
  | { readonly kind: 'box'; readonly checked: boolean; readonly alt: string };

/** The value of the attribute `ListNumbering` of a list in the file. */
export type PDFListNumbering =
  | 'None'
  | 'Disc'
  | 'Circle'
  | 'Square'
  | 'Decimal'
  | 'LowerAlpha'
  | 'UpperAlpha'
  | 'LowerRoman'
  | 'UpperRoman';

/** An item of a list. It holds blocks: paragraphs, lists, and the other blocks. */
export interface PDFListItem {
  readonly kind: 'listItem';
  readonly marker: PDFListMarker;
  readonly blocks: readonly PDFBlock[];
}

/** A list. Each item has its marker in the indent of the list. */
export interface PDFList {
  readonly kind: 'list';
  readonly listKind: 'bullet' | 'ordered' | 'task';
  readonly numbering: PDFListNumbering;
  /** The space around the list, and the size of the text of its markers. */
  readonly style: PDFBlockStyle;
  readonly items: readonly PDFListItem[];
}

/** The look of a block that holds blocks. Each color is `#RRGGBB`, or `null` for none. */
export interface PDFContainerStyle {
  readonly spaceBefore: number;
  readonly spaceAfter: number;
  /** The space between the left edge of the container and the box. */
  readonly indent: number;
  /** The space between the box and its blocks, on each side. */
  readonly padding: number;
  /** The space between the left edge of the box and its blocks, for a bar. */
  readonly inset: number;
  /** The color of a bar at the left edge of the box. */
  readonly bar: string | null;
  /** The width of the bar. */
  readonly barWidth: number;
  /** The background of the box. */
  readonly fill: string | null;
  /** The color of the border of the box. */
  readonly border: string | null;
}

/**
 * A quote, a box such as a callout, or a group of blocks with an indent: blocks with an indent and
 * a decoration. A group has no structure element.
 */
export interface PDFContainerBlock {
  readonly kind: 'quote' | 'box' | 'group';
  /** The name of the kind of a box, for example `warning`, or `null`. */
  readonly name: string | null;
  readonly style: PDFContainerStyle;
  /** The direction of the box: its inset and its bar are on the start side. */
  readonly direction: PDFDirection;
  readonly blocks: readonly PDFBlock[];
}

/** A width: points, or a percent of the width of the text. */
export interface PDFLength {
  readonly value: number;
  readonly unit: 'pt' | '%';
}

/** An image in a block of its own. */
export interface PDFImageBlock {
  readonly kind: 'image';
  /** The index of the file in `PDFTree.images`. */
  readonly image: number;
  /** The width, or `null` for the width from the height and the file. */
  readonly width: PDFLength | null;
  /** The height in points, or `null` for the height from the width and the file. */
  readonly height: number | null;
  readonly align: 'left' | 'center' | 'right';
  /** The alternative text, or `null`. */
  readonly alt: string | null;
  /** The size of the text of the frame of an image without a file. */
  readonly style: PDFBlockStyle;
}

/** A figure: an image and its caption, and other blocks. */
export interface PDFFigure {
  readonly kind: 'figure';
  readonly blocks: readonly PDFBlock[];
}

/** A horizontal rule. */
export interface PDFRule {
  readonly kind: 'rule';
  readonly style: PDFBlockStyle;
  /** `#RRGGBB`. */
  readonly color: string;
}

/** A page break. The next block starts a new page, unless the page is empty. */
export interface PDFPageBreak {
  readonly kind: 'pageBreak';
}

/**
 * A table of contents: one entry for each heading after the block, with a link to the heading and
 * the number of its page. It is a block of the top level of the document.
 */
export interface PDFToc {
  readonly kind: 'toc';
  /** The deepest level of the headings of the entries, from 1 to 6. */
  readonly maxLevel: number;
  readonly style: PDFBlockStyle;
}

/** The look of a table: the space around it, the padding of its cells, and its lines. */
export interface PDFTableStyle {
  readonly spaceBefore: number;
  readonly spaceAfter: number;
  /** The space between the left or the right edge of a cell and its blocks. */
  readonly paddingX: number;
  /** The space between the top or the bottom edge of a cell and its blocks. */
  readonly paddingY: number;
  /** The color of the lines between the cells as `#RRGGBB`, or `null` for no lines. */
  readonly border: string | null;
  /** The width of the lines. */
  readonly borderWidth: number;
}

/**
 * A cell of a table. The spans and the place of the cell are as the document has them: the layout
 * makes the grid valid.
 */
export interface PDFTableCell {
  /** The number of columns of the cell. */
  readonly colSpan: number;
  /** The number of rows of the cell. */
  readonly rowSpan: number;
  /** Whether the cell is a header cell. */
  readonly header: boolean;
  /** The background as `#RRGGBB`, or `null`. */
  readonly background: string | null;
  /** The vertical place of the blocks in the cell. */
  readonly verticalAlign: 'top' | 'middle' | 'bottom';
  readonly blocks: readonly PDFBlock[];
}

/** A row of a table. */
export interface PDFTableRow {
  readonly cells: readonly PDFTableCell[];
}

/** A table with its rows, its column widths, and its caption. */
export interface PDFTable {
  readonly kind: 'table';
  /**
   * The width of each column in points as the document has it, `null` for a column without a
   * width, or `null` for a table without widths.
   */
  readonly columnWidths: readonly (number | null)[] | null;
  readonly rows: readonly PDFTableRow[];
  /** The caption above the table, or `null`. */
  readonly caption: PDFCaption | null;
  readonly style: PDFTableStyle;
  /** The direction of the table: from right to left, the first column is on the right. */
  readonly direction: PDFDirection;
  /**
   * Whether the table only puts blocks side by side, as the columns of a page: it has no
   * structure elements, and its column widths are shares of the room.
   */
  readonly layout: boolean;
}

/** A block of the document. */
export type PDFBlock =
  | PDFParagraph
  | PDFHeading
  | PDFUnmappedBlock
  | PDFCodeBlock
  | PDFCaption
  | PDFList
  | PDFContainerBlock
  | PDFFigure
  | PDFImageBlock
  | PDFRule
  | PDFPageBreak
  | PDFToc
  | PDFTable;

/** A block with inline content. */
export type PDFTextBlock = PDFParagraph | PDFHeading | PDFUnmappedBlock | PDFCodeBlock | PDFCaption;

/**
 * The file of an image. The writer gives the address, and the export loads the file. An image
 * without a file shows its alternative text in a frame.
 */
export interface PDFImageFile {
  /** The address of the image in the document. */
  readonly src: string;
  /** The bytes of a PNG or JPEG file, or `null`. */
  readonly data: Uint8Array | null;
  /** The width in pixels, after the orientation of the file, or 0. */
  readonly width: number;
  /** The height in pixels, after the orientation of the file, or 0. */
  readonly height: number;
}

/** A footnote: its number and its blocks. The layout puts it at the foot of a page. */
export interface PDFNote {
  /** The number of the note. */
  readonly label: string;
  /** The font size of the number of the note. */
  readonly size: number;
  readonly blocks: readonly PDFBlock[];
}

/** The content of a PDF file. */
export interface PDFTree {
  /** The title of the document, or `null`. */
  readonly title: string | null;
  /** The author, the subject, and the keywords of the document. */
  readonly author?: string | null | undefined;
  readonly subject?: string | null | undefined;
  readonly keywords?: string | null | undefined;
  /** The standard that the file claims: the file gets the identifier of PDF/UA-1. */
  readonly conformance?: 'pdf-ua-1' | null | undefined;
  /** The language of the document. */
  readonly lang: string;
  readonly page: PDFPageSetup;
  readonly fonts: PDFFontSet;
  readonly blocks: readonly PDFBlock[];
  /** The image files, one for each address. */
  readonly images: readonly PDFImageFile[];
  /** The footnotes, in the order of their references. */
  readonly notes: readonly PDFNote[];
  /** The direction of the document: the footer and the notes. */
  readonly direction: PDFDirection;
}
