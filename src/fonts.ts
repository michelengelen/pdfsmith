/** The fonts of a file: the faces of the standard fonts of PDF, and the font set of a tree. */
import type { PDFFontFace, PDFFontSet, PDFStandardFontName } from './tree/types';

/** The family of the text without a font file. */
export const STANDARD_TEXT_FAMILY = 'Helvetica';

/** The family of code. */
export const STANDARD_CODE_FAMILY = 'Courier';

/** The faces of the standard fonts of PDF. They have only the characters of WinAnsiEncoding. */
export const STANDARD_FACES: readonly PDFFontFace[] = (
  [
    ['Helvetica', 'Helvetica', false, false],
    ['Helvetica', 'Helvetica-Bold', true, false],
    ['Helvetica', 'Helvetica-Oblique', false, true],
    ['Helvetica', 'Helvetica-BoldOblique', true, true],
    ['Courier', 'Courier', false, false],
    ['Courier', 'Courier-Bold', true, false],
    ['Courier', 'Courier-Oblique', false, true],
    ['Courier', 'Courier-BoldOblique', true, true],
  ] as const
).map(([family, standard, bold, italic]) => ({
  family,
  bold,
  italic,
  standard: standard as PDFStandardFontName,
  data: null,
}));

/**
 * Makes the font set of a tree from the faces with a font file. The standard faces follow them.
 *
 * - The family of the text is `textFamily`. Without it, the family is the one of the first face,
 *   or Helvetica without a face.
 * - The family of code is `codeFamily`. Without it, the family is Courier.
 * - A character that the face of its run does not have takes the first family of `faces` that has
 *   it.
 */
export function createFontSet(
  faces: readonly PDFFontFace[] = [],
  textFamily: string | null = null,
  codeFamily: string | null = null,
): PDFFontSet {
  const fallback: string[] = [];
  for (const face of faces) {
    if (!fallback.includes(face.family)) {
      fallback.push(face.family);
    }
  }
  return {
    faces: [...faces, ...STANDARD_FACES],
    textFamily: textFamily ?? (faces.length === 0 ? STANDARD_TEXT_FAMILY : faces[0].family),
    codeFamily: codeFamily ?? STANDARD_CODE_FAMILY,
    fallback,
  };
}
