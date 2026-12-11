/**
 * The interface that gives the layout the size of text. The surface gives a measurer with the real
 * fonts. A test gives a measurer with fixed widths, so a layout test needs no font file.
 */

/** The vertical metrics of a font as fractions of the font size. */
export interface PDFFontMetrics {
  /** The height above the base line. */
  readonly ascent: number;
  /** The depth below the base line, as a positive number. */
  readonly descent: number;
  /** The gap that the font wants between two lines. */
  readonly lineGap: number;
}

/** Measures text. A font is the index of a face in the font set of the tree. */
export interface PDFMeasurer {
  /**
   * The width of a text in a font at a size, in points. The text is a run of one font, one script,
   * and one direction: `rtl` is `true` for a run from right to left, which the font shapes so.
   */
  width(font: number, text: string, size: number, rtl?: boolean): number;
  /** The vertical metrics of a font. */
  metrics(font: number): PDFFontMetrics;
  /** Whether a font has a glyph for a character. */
  hasChar(font: number, codePoint: number): boolean;
  /**
   * The width in points of a text that no font has. The surface draws a box for each character,
   * so the file never has the missing glyph of a font.
   */
  missingWidth(text: string, size: number): number;
}
