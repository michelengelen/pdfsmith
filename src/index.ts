/**
 * The `pdfsmith` entry point: the render of a document of plain data to a tagged PDF file. The
 * layout and the surface are internal.
 */
export { renderPDF, renderPDFBytes } from './render';
export { checkRenderInput, checkRenderOptions } from './options';
export { countTableColumns } from './document';
export type {
  PDFFont,
  PDFFooterPage,
  PDFMarginParts,
  PDFMarginText,
  PDFPageInfo,
  PDFPageSize,
  PDFRenderInput,
  PDFRenderOptions,
  PDFReportEntry,
} from './options';
export type {
  PDFBlockInput,
  PDFBlockStyleInput,
  PDFCaptionInput,
  PDFCodeBlockInput,
  PDFContainerBlockInput,
  PDFContainerStyleInput,
  PDFContentInput,
  PDFFigureInput,
  PDFHeadingInput,
  PDFImageBlockInput,
  PDFInlineInput,
  PDFLineBreakInput,
  PDFLinkInput,
  PDFListInput,
  PDFListItemInput,
  PDFNoteInput,
  PDFNoteRefInput,
  PDFPageBreakInput,
  PDFParagraphInput,
  PDFRuleInput,
  PDFRunStyleInput,
  PDFTableCellInput,
  PDFTableInput,
  PDFTableRowInput,
  PDFTableStyleInput,
  PDFTextRunInput,
  PDFUnmappedBlockInput,
} from './document';
export type { PDFImageContext, PDFImageResult } from './images';
export { hasPlatformBytes } from './surface/surface';
export { PDFSmithError } from './PDFSmithError';
export type { PDFSmithErrorCode } from './PDFSmithError';
export type * from './tree/types';
