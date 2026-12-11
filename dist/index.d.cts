import { P as PDFRenderInput, a as PDFRenderOptions } from './options-CRjZ4Un9.cjs';
export { b as PDFAlign, c as PDFAnchor, d as PDFBlock, e as PDFBlockInput, f as PDFBlockStyle, g as PDFBlockStyleInput, h as PDFBox, i as PDFCaption, j as PDFCaptionInput, k as PDFCodeBlock, l as PDFCodeBlockInput, m as PDFContainerBlock, n as PDFContainerBlockInput, o as PDFContainerStyle, p as PDFContainerStyleInput, q as PDFContentInput, r as PDFDirection, s as PDFFigure, t as PDFFigureInput, u as PDFFont, v as PDFFontFace, w as PDFFontSet, x as PDFFooterPage, y as PDFHeading, z as PDFHeadingInput, A as PDFImageBlock, B as PDFImageBlockInput, C as PDFImageContext, D as PDFImageFile, E as PDFImageResult, F as PDFInline, G as PDFInlineInput, H as PDFLength, I as PDFLineBreak, J as PDFLineBreakInput, K as PDFLink, L as PDFLinkInput, M as PDFList, N as PDFListInput, O as PDFListItem, Q as PDFListItemInput, R as PDFListMarker, S as PDFListNumbering, T as PDFMarginParts, U as PDFMarginText, V as PDFNote, W as PDFNoteInput, X as PDFNoteRef, Y as PDFNoteRefInput, Z as PDFPageBreak, _ as PDFPageBreakInput, $ as PDFPageInfo, a0 as PDFPageSetup, a1 as PDFPageSize, a2 as PDFParagraph, a3 as PDFParagraphInput, a4 as PDFReportEntry, a5 as PDFRule, a6 as PDFRuleInput, a7 as PDFRunStyle, a8 as PDFRunStyleInput, a9 as PDFStandardFontName, aa as PDFTable, ab as PDFTableCell, ac as PDFTableCellInput, ad as PDFTableInput, ae as PDFTableRow, af as PDFTableRowInput, ag as PDFTableStyle, ah as PDFTableStyleInput, ai as PDFTextBlock, aj as PDFTextRun, ak as PDFTextRunInput, al as PDFToc, am as PDFTree, an as PDFUnmappedBlock, ao as PDFUnmappedBlockInput, ap as checkRenderInput, aq as checkRenderOptions } from './options-CRjZ4Un9.cjs';

/** An error of `pdfsmith`. The message has the prefix `pdfsmith: `. */
declare class PDFSmithError extends Error {
    constructor(message: string);
}

/**
 * Makes the bytes of a tagged PDF file from an input. The function needs no DOM, so it also
 * runs on a server and in a worker.
 *
 * - The file has the language, the title, a structure tree, the outline of the headings, and the
 *   links. The header, the footer, and the decorations are artifacts.
 * - The objects of the file are in compressed object streams (PDF 1.5), so the tags add few bytes.
 * - The render loads each image of the list `images` with the option `resolveImage`, and it checks
 *   the type, the size, and the data of each file.
 * - The render checks each option and each value of the input before it starts its work. A wrong
 *   value gives a `PDFSmithError` with the path of the value.
 * - The render does not run in jsdom: the byte arrays of jsdom are not the byte arrays of the
 *   platform.
 */
declare function renderPDFBytes(input: PDFRenderInput, options?: PDFRenderOptions): Promise<Uint8Array>;
/**
 * Makes a tagged PDF file from a layout tree. The `Blob` has the media type of a PDF file. See
 * `renderPDFBytes`.
 */
declare function renderPDF(input: PDFRenderInput, options?: PDFRenderOptions): Promise<Blob>;

/**
 * Whether the byte arrays of the platform are the byte arrays of the global realm. In jsdom, the
 * global `Uint8Array` is the one of jsdom, and `pdfkit` then writes broken streams.
 */
declare function hasPlatformBytes(): boolean;

export { PDFRenderInput, PDFRenderOptions, PDFSmithError, hasPlatformBytes, renderPDF, renderPDFBytes };
