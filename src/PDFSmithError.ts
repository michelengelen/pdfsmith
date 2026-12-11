/** An error of `pdfsmith`. The message has the prefix `pdfsmith: `. */
export class PDFSmithError extends Error {
  constructor(message: string) {
    super(`pdfsmith: ${message}`);
    this.name = 'PDFSmithError';
  }
}
