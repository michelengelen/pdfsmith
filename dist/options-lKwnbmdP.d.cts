/**
 * The layout tree: the content of a PDF file as plain data. A caller or the check of the input
 * makes it, and the layout reads it. A tree is valid JSON, except for the bytes of a font. The
 * module has no function and no import.
 *
 * Each length is in points (1/72 inch).
 */
/** The base direction of a block: left to right, or right to left. */
type PDFDirection = 'ltr' | 'rtl';
/** The names of the standard fonts of PDF that the package uses. A reader of PDF has them. */
type PDFStandardFontName = 'Helvetica' | 'Helvetica-Bold' | 'Helvetica-Oblique' | 'Helvetica-BoldOblique' | 'Courier' | 'Courier-Bold' | 'Courier-Oblique' | 'Courier-BoldOblique';
/** One font face: a family with a weight and a style. */
interface PDFFontFace {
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
interface PDFFontSet {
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
interface PDFBox {
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly left: number;
}
/** The size and the margins of each page. The footer is in the bottom margin. */
interface PDFPageSetup {
    readonly width: number;
    readonly height: number;
    readonly margin: PDFBox;
}
/** The look of a run of text. */
interface PDFRunStyle {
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
interface PDFTextRun {
    readonly kind: 'text';
    readonly text: string;
    readonly style: PDFRunStyle;
}
/** A forced line break. Its style gives the height of an empty line. */
interface PDFLineBreak {
    readonly kind: 'break';
    readonly style: PDFRunStyle;
}
/** A link around runs. A link has a URL or the name of an anchor of the document. */
interface PDFLink {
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
interface PDFNoteRef {
    readonly kind: 'noteRef';
    readonly note: number;
    /** The number of the note. */
    readonly label: string;
    /** The text of the link for a screen reader. */
    readonly title: string;
    readonly style: PDFRunStyle;
}
/** The place of an anchor in a text: the target of a link to its name. */
interface PDFAnchor {
    readonly kind: 'anchor';
    readonly name: string;
}
/** The inline content of a block. */
type PDFInline = PDFTextRun | PDFLineBreak | PDFLink | PDFAnchor | PDFNoteRef;
/** The alignment of the lines of a block. The last line of a justified block is on the left. */
type PDFAlign = 'left' | 'center' | 'right' | 'justify';
/** The space and the lines of a block. */
interface PDFBlockStyle {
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
interface PDFParagraph extends PDFTextBlockBase {
    readonly kind: 'paragraph';
}
/** A heading. It gives an item of the outline. */
interface PDFHeading extends PDFTextBlockBase {
    readonly kind: 'heading';
    readonly level: 1 | 2 | 3 | 4 | 5 | 6;
}
/** The plain text of content that the caller could not map to a block kind. It is a paragraph. */
interface PDFUnmappedBlock extends PDFTextBlockBase {
    readonly kind: 'unmapped';
    /** The name of the type of that content. */
    readonly nodeType: string;
}
/**
 * A code block: the text in the code family. Each white space stays, and a line that is too long
 * breaks at each character.
 */
interface PDFCodeBlock extends PDFTextBlockBase {
    readonly kind: 'code';
    /** The box around the text. */
    readonly box: PDFContainerStyle;
}
/** The caption of a figure. */
interface PDFCaption extends PDFTextBlockBase {
    readonly kind: 'caption';
}
/**
 * The marker of a list item: a text (a number with its punctuation), a shape of a bullet, or the
 * box of a task.
 */
type PDFListMarker = {
    readonly kind: 'text';
    readonly text: string;
} | {
    readonly kind: 'disc' | 'circle' | 'square';
} | {
    readonly kind: 'box';
    readonly checked: boolean;
    readonly alt: string;
};
/** The value of the attribute `ListNumbering` of a list in the file. */
type PDFListNumbering = 'None' | 'Disc' | 'Circle' | 'Square' | 'Decimal' | 'LowerAlpha' | 'UpperAlpha' | 'LowerRoman' | 'UpperRoman';
/** An item of a list. It holds blocks: paragraphs, lists, and the other blocks. */
interface PDFListItem {
    readonly kind: 'listItem';
    readonly marker: PDFListMarker;
    readonly blocks: readonly PDFBlock[];
}
/** A list. Each item has its marker in the indent of the list. */
interface PDFList {
    readonly kind: 'list';
    readonly listKind: 'bullet' | 'ordered' | 'task';
    readonly numbering: PDFListNumbering;
    /** The space around the list, and the size of the text of its markers. */
    readonly style: PDFBlockStyle;
    readonly items: readonly PDFListItem[];
}
/** The look of a block that holds blocks. Each color is `#RRGGBB`, or `null` for none. */
interface PDFContainerStyle {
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
interface PDFContainerBlock {
    readonly kind: 'quote' | 'box' | 'group';
    /** The name of the kind of a box, for example `warning`, or `null`. */
    readonly name: string | null;
    readonly style: PDFContainerStyle;
    /** The direction of the box: its inset and its bar are on the start side. */
    readonly direction: PDFDirection;
    readonly blocks: readonly PDFBlock[];
}
/** A width: points, or a percent of the width of the text. */
interface PDFLength {
    readonly value: number;
    readonly unit: 'pt' | '%';
}
/** An image in a block of its own. */
interface PDFImageBlock {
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
interface PDFFigure {
    readonly kind: 'figure';
    readonly blocks: readonly PDFBlock[];
}
/** A horizontal rule. */
interface PDFRule {
    readonly kind: 'rule';
    readonly style: PDFBlockStyle;
    /** `#RRGGBB`. */
    readonly color: string;
}
/** A page break. The next block starts a new page, unless the page is empty. */
interface PDFPageBreak {
    readonly kind: 'pageBreak';
}
/**
 * A table of contents: one entry for each heading after the block, with a link to the heading and
 * the number of its page. It is a block of the top level of the document.
 */
interface PDFToc {
    readonly kind: 'toc';
    /** The deepest level of the headings of the entries, from 1 to 6. */
    readonly maxLevel: number;
    readonly style: PDFBlockStyle;
}
/** The look of a table: the space around it, the padding of its cells, and its lines. */
interface PDFTableStyle {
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
interface PDFTableCell {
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
interface PDFTableRow {
    readonly cells: readonly PDFTableCell[];
}
/** A table with its rows, its column widths, and its caption. */
interface PDFTable {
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
type PDFBlock = PDFParagraph | PDFHeading | PDFUnmappedBlock | PDFCodeBlock | PDFCaption | PDFList | PDFContainerBlock | PDFFigure | PDFImageBlock | PDFRule | PDFPageBreak | PDFToc | PDFTable;
/** A block with inline content. */
type PDFTextBlock = PDFParagraph | PDFHeading | PDFUnmappedBlock | PDFCodeBlock | PDFCaption;
/**
 * The file of an image. The writer gives the address, and the export loads the file. An image
 * without a file shows its alternative text in a frame.
 */
interface PDFImageFile {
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
interface PDFNote {
    /** The number of the note. */
    readonly label: string;
    /** The font size of the number of the note. */
    readonly size: number;
    readonly blocks: readonly PDFBlock[];
}
/** The content of a PDF file. */
interface PDFTree {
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

/** The look of a run of text in the input. A missing field takes the value of its context. */
interface PDFRunStyleInput {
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
interface PDFTextRunInput extends PDFRunStyleInput {
    readonly kind?: 'text' | undefined;
    readonly text: string;
    readonly style?: PDFRunStyleInput | undefined;
}
/** A forced line break. A line feed in a text is also a line break. */
interface PDFLineBreakInput {
    readonly kind: 'break';
    readonly style?: PDFRunStyleInput | undefined;
}
/** A link around text: to a URL, or to the name of an anchor of the document. */
interface PDFLinkInput {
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
interface PDFNoteRefInput {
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
type PDFInlineInput = string | PDFTextRunInput | PDFLineBreakInput | PDFLinkInput | PDFAnchor | PDFNoteRefInput;
/** The inline content of a block: one text, or a list of parts. */
type PDFContentInput = string | readonly PDFInlineInput[];
/** The space and the lines of a block in the input. A missing field takes its default. */
interface PDFBlockStyleInput {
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
interface PDFParagraphInput extends PDFTextBlockInput {
    readonly kind: 'paragraph';
}
interface PDFHeadingInput extends PDFTextBlockInput {
    readonly kind: 'heading';
    /** @default 1 */
    readonly level?: 1 | 2 | 3 | 4 | 5 | 6 | undefined;
}
/** The plain text of content that the caller could not map. It is a paragraph. */
interface PDFUnmappedBlockInput extends PDFTextBlockInput {
    readonly kind: 'unmapped';
    readonly nodeType: string;
}
interface PDFCodeBlockInput extends PDFTextBlockInput {
    readonly kind: 'code';
    /** The box around the text. */
    readonly box?: PDFContainerStyleInput | undefined;
}
interface PDFCaptionInput extends PDFTextBlockInput {
    readonly kind: 'caption';
}
/** An item of a list: one text, a list of blocks, or the blocks with a marker. */
type PDFListItemInput = string | readonly PDFBlockInput[] | {
    readonly kind?: 'listItem' | undefined;
    readonly blocks: readonly PDFBlockInput[];
    /** The marker of the item. The default comes from the kind of the list. */
    readonly marker?: PDFListMarker | undefined;
    /** Whether the box of an item of a task list has a check mark. */
    readonly checked?: boolean | undefined;
};
interface PDFListInput {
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
type PDFContainerStyleInput = {
    readonly [Key in keyof PDFContainerStyle]?: PDFContainerStyle[Key] | undefined;
};
interface PDFContainerBlockInput {
    readonly kind: 'quote' | 'box' | 'group';
    /** The name of the kind of a box, for example `warning`. */
    readonly name?: string | null | undefined;
    readonly style?: PDFContainerStyleInput | undefined;
    readonly direction?: PDFDirection | undefined;
    readonly blocks: readonly PDFBlockInput[];
}
interface PDFImageBlockInput {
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
interface PDFFigureInput {
    readonly kind: 'figure';
    readonly blocks: readonly PDFBlockInput[];
}
interface PDFRuleInput {
    readonly kind: 'rule';
    /** `#RRGGBB` or `#RGB`. */
    readonly color?: string | undefined;
    readonly style?: PDFBlockStyleInput | undefined;
}
interface PDFPageBreakInput {
    readonly kind: 'pageBreak';
}
/**
 * A table of contents: one entry for each heading after the block, with a link to the heading and
 * the number of its page. It is a block of the top level of the document.
 */
interface PDFTocInput {
    readonly kind: 'toc';
    /** The deepest level of the headings of the entries, from 1 to 6. 3 by default. */
    readonly maxLevel?: number | undefined;
    readonly style?: PDFBlockStyleInput | undefined;
}
/** The look of a table in the input. */
type PDFTableStyleInput = {
    readonly [Key in keyof PDFTableStyle]?: PDFTableStyle[Key] | undefined;
};
/** A cell of a table: one text, or its blocks with its spans. */
type PDFTableCellInput = string | {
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
type PDFTableRowInput = readonly PDFTableCellInput[] | {
    readonly cells: readonly PDFTableCellInput[];
};
interface PDFTableInput {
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
type PDFBlockInput = string | PDFParagraphInput | PDFHeadingInput | PDFUnmappedBlockInput | PDFCodeBlockInput | PDFCaptionInput | PDFListInput | PDFContainerBlockInput | PDFFigureInput | PDFImageBlockInput | PDFRuleInput | PDFPageBreakInput | PDFTocInput | PDFTableInput;
/** A footnote in the input. */
interface PDFNoteInput {
    /**
     * The number of the note as text.
     * @default The index of the note plus 1.
     */
    readonly label?: string | undefined;
    /** The font size of the number of the note. */
    readonly size?: number | undefined;
    readonly blocks: readonly PDFBlockInput[];
}
/**
 * Returns the number of columns of a table: the length that its `columnWidths` must have. Each
 * cell takes the first free column of its row, after the row spans from above. A program that
 * makes a table pass its widths only when their number is this count.
 */
declare function countTableColumns(rows: readonly PDFTableRowInput[]): number;

/**
 * The images of a render: each `src` loads one time, with four requests at the same time and with
 * limits. The module reads the type and the size of a PNG or JPEG file from its bytes, and it
 * checks the data that `pdfkit` decodes.
 */

/** The value that the option `resolveImage` gives for one `src`. `null` skips the image. */
type PDFImageResult = Blob | ArrayBuffer | Uint8Array | null;
/** The second argument of the option `resolveImage`: the signal of the render, or `undefined`. */
interface PDFImageContext {
    readonly signal: AbortSignal | undefined;
}

/** A font file for a render. */
interface PDFFont {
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
interface PDFPageSize {
    readonly width: number;
    readonly height: number;
}
/** The page that the functions `header` and `footer` get. */
interface PDFPageInfo {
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
type PDFFooterPage = PDFPageInfo;
/** The text of a header or a footer at its three places. Each part is one line without a wrap. */
interface PDFMarginParts {
    /** The text at the start edge: the left edge of a document from left to right. */
    readonly start?: string | null | undefined;
    /** The text in the middle. */
    readonly center?: string | null | undefined;
    /** The text at the end edge: the right edge of a document from left to right. */
    readonly end?: string | null | undefined;
}
/** The header or the footer of a page: a text in the middle, the three parts, or nothing. */
type PDFMarginText = string | PDFMarginParts | null | undefined;
/** One case of content that the render changed or dropped. */
type PDFReportEntry = {
    /** A character that no font has. The file shows a box in its place. */
    readonly reason: 'glyph';
    /** The character. */
    readonly character: string;
} | {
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
} | {
    /**
     * An image that the file cannot show: the file did not load, or it is not a PNG or JPEG
     * file within the limits. The file shows the alternative text in a frame.
     */
    readonly reason: 'image';
    /** The address of the image. */
    readonly src: string;
} | {
    /**
     * An image without an alternative text. A screen reader cannot tell its content. Give the
     * image a text, or an empty text for an image that only decorates the page.
     */
    readonly reason: 'alt';
    /** The address of the image. */
    readonly src: string;
} | {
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
} | {
    /**
     * A link to an anchor that the document does not have. The text stays, without a link.
     * Give a block or a part of a text the anchor, or correct the name.
     */
    readonly reason: 'anchor';
    /** The name of the anchor. */
    readonly anchor: string;
};
/** The content of a PDF file for `renderPDF`: a layout tree of plain data. */
interface PDFRenderInput {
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
interface PDFRenderOptions {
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
    readonly resolveImage?: ((src: string, context: PDFImageContext) => PDFImageResult | Promise<PDFImageResult>) | undefined;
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
/**
 * Checks the options of a render, and throws a `PDFSmithError` for the first wrong one. Use it
 * to check the options before the work that makes the tree. `renderPDF` does the same checks.
 */
declare function checkRenderOptions(options?: PDFRenderOptions): void;
/**
 * Checks the input of a render, and throws a `PDFSmithError` for the first wrong value. The
 * message has the path of the value, such as `blocks[2].rows[0][1].colSpan`. Use it to check
 * JSON from a source that you do not trust, before the render. `renderPDF` does the same checks.
 */
declare function checkRenderInput(input: PDFRenderInput): void;

export { checkRenderInput as ap, checkRenderOptions as aq, countTableColumns as ar };
export type { PDFPageInfo as $, PDFImageBlock as A, PDFImageBlockInput as B, PDFImageContext as C, PDFImageFile as D, PDFImageResult as E, PDFInline as F, PDFInlineInput as G, PDFLength as H, PDFLineBreak as I, PDFLineBreakInput as J, PDFLink as K, PDFLinkInput as L, PDFList as M, PDFListInput as N, PDFListItem as O, PDFRenderInput as P, PDFListItemInput as Q, PDFListMarker as R, PDFListNumbering as S, PDFMarginParts as T, PDFMarginText as U, PDFNote as V, PDFNoteInput as W, PDFNoteRef as X, PDFNoteRefInput as Y, PDFPageBreak as Z, PDFPageBreakInput as _, PDFRenderOptions as a, PDFPageSetup as a0, PDFPageSize as a1, PDFParagraph as a2, PDFParagraphInput as a3, PDFReportEntry as a4, PDFRule as a5, PDFRuleInput as a6, PDFRunStyle as a7, PDFRunStyleInput as a8, PDFStandardFontName as a9, PDFTable as aa, PDFTableCell as ab, PDFTableCellInput as ac, PDFTableInput as ad, PDFTableRow as ae, PDFTableRowInput as af, PDFTableStyle as ag, PDFTableStyleInput as ah, PDFTextBlock as ai, PDFTextRun as aj, PDFTextRunInput as ak, PDFToc as al, PDFTree as am, PDFUnmappedBlock as an, PDFUnmappedBlockInput as ao, PDFAlign as b, PDFAnchor as c, PDFBlock as d, PDFBlockInput as e, PDFBlockStyle as f, PDFBlockStyleInput as g, PDFBox as h, PDFCaption as i, PDFCaptionInput as j, PDFCodeBlock as k, PDFCodeBlockInput as l, PDFContainerBlock as m, PDFContainerBlockInput as n, PDFContainerStyle as o, PDFContainerStyleInput as p, PDFContentInput as q, PDFDirection as r, PDFFigure as s, PDFFigureInput as t, PDFFont as u, PDFFontFace as v, PDFFontSet as w, PDFFooterPage as x, PDFHeading as y, PDFHeadingInput as z };
