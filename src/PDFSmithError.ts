/**
 * The cause of an error of `pdfsmith`:
 *
 * - `invalid-input`: a value of the input is wrong. The message has the path of the value.
 * - `invalid-option`: an option is wrong.
 * - `conformance`: the input cannot give a file of the standard of the option `conformance`.
 * - `page-limit`: the file needs more pages than the option `maxPages`.
 * - `image`: the render cannot load or read an image. The option `onImageError` gets this error.
 * - `invalid-file`: the bytes are not a PDF file that the reader of `pdfsmith/testing` can read.
 * - `environment`: the render cannot run in this environment.
 */
export type PDFSmithErrorCode =
  | 'invalid-input'
  | 'invalid-option'
  | 'conformance'
  | 'page-limit'
  | 'image'
  | 'invalid-file'
  | 'environment';

/** An error of `pdfsmith`. The message has the prefix `pdfsmith: `. */
export class PDFSmithError extends Error {
  /** The cause of the error. A program reads it to select its answer. */
  readonly code: PDFSmithErrorCode;

  constructor(message: string, code: PDFSmithErrorCode) {
    super(`pdfsmith: ${message}`);
    this.name = 'PDFSmithError';
    this.code = code;
  }
}
