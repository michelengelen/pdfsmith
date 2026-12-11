// src/PDFSmithError.ts
var PDFSmithError = class extends Error {
  /** The cause of the error. A program reads it to select its answer. */
  code;
  constructor(message, code) {
    super(`pdfsmith: ${message}`);
    this.name = "PDFSmithError";
    this.code = code;
  }
};

export {
  PDFSmithError
};
//# sourceMappingURL=chunk-OAOHO4C7.js.map