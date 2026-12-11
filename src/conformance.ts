/**
 * The claim of a standard (the option `conformance`): the checks of the input and of the file that
 * the render can do. A file that breaks a rule must not have the identifier of the standard, so
 * each check throws a `PDFSmithError`.
 */
import { PDFSmithError } from './PDFSmithError';
import type { PDFDocumentSettings } from './options';

const START = 'The option `conformance` is "pdf-ua-1", but ';

/** A text of the input in a message: one line, 120 characters at most. */
function show(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return JSON.stringify(line.length > 120 ? `${line.slice(0, 117)}...` : line);
}

/** Checks the input for a file of PDF/UA-1, before the work of the render. */
export function checkAccessibleInput(document: PDFDocumentSettings): void {
  if (document.title === null) {
    throw new PDFSmithError(
      `${START}the input has no title. ` +
        'A file of PDF/UA-1 must have a title, which a reader shows in place of the file name. ' +
        'Give the field `title` of the input.',
      'conformance',
    );
  }
  if (document.withoutAlt.length > 0) {
    throw new PDFSmithError(
      `${START}the image ${show(document.withoutAlt[0])} has no alternative text. ` +
        'A screen reader cannot tell the content of the image. ' +
        'Give the field `alt` of the image, or an empty text for an image that only decorates the page.',
      'conformance',
    );
  }
  if (document.skippedHeadings.length > 0) {
    const { level, previous, text } = document.skippedHeadings[0];
    throw new PDFSmithError(
      previous === 0
        ? `${START}the first heading ${show(text)} has the level ${level}. ` +
            'A file of PDF/UA-1 starts its headings at level 1, or a screen reader gives a wrong outline. ' +
            'Give the first heading the level 1.'
        : `${START}the heading ${show(text)} has the level ${level} after a heading of level ${previous}. ` +
            'A file of PDF/UA-1 does not skip a heading level, or a screen reader gives a wrong outline. ' +
            `Give the heading the level ${previous + 1} at most.`,
      'conformance',
    );
  }
}

/** Checks the fonts of a file of PDF/UA-1: the names of the standard fonts that the file uses. */
export function checkAccessibleFonts(standardFonts: readonly string[]): void {
  if (standardFonts.length > 0) {
    throw new PDFSmithError(
      `${START}the file uses the standard font ${standardFonts.join(', ')}, which is not a part of the file. ` +
        'A file of PDF/UA-1 holds each of its fonts, so each reader shows the same text. ' +
        'Pass the font files with the option `fonts`. The option `font` names the family of the text, ' +
        'and the option `codeFont` names the family of code.',
      'conformance',
    );
  }
}
