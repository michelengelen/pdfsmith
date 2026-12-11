/**
 * The `pdfsmith/testing` entry point: a reader of the files that `pdfsmith` writes, and makers of
 * image files, for the tests of an application. The entry has no import of the render.
 */
export {
  PDFName,
  PDFRef,
  PDFStream,
  PDFString,
  flattenElements,
  pageText,
  readPDF,
} from './readPDF';
export type {
  PDFDict,
  PDFElement,
  PDFFile,
  PDFFontInfo,
  PDFImageItem,
  PDFLinkItem,
  PDFOutlineEntry,
  PDFPageInfo,
  PDFPlace,
  PDFRectItem,
  PDFTextItem,
  PDFValue,
} from './readPDF';
export { dataUrl, makeJPEG, makePNG, withChunk, withSegment } from './images';
export type { PNGOptions } from './images';
