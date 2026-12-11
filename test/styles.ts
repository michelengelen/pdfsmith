/**
 * The styles of the layout tests: the look of a code block, a quote, and a table of the first
 * user of the engine. The values are part of the positions that the tests compute by hand.
 */
import type { PDFContainerStyle, PDFTableStyle } from '../src/tree/types';

/** The space around a list, a rule, and a box. */
const BLOCK_SPACE = 8;

/** The box of a code block. */
export const CODE_BOX: PDFContainerStyle = {
  spaceBefore: BLOCK_SPACE,
  spaceAfter: BLOCK_SPACE,
  indent: 0,
  padding: 8,
  inset: 0,
  bar: null,
  barWidth: 0,
  fill: '#F4F4F4',
  border: null,
};

/** The box of a quote: an indent with a bar. */
export const QUOTE_BOX: PDFContainerStyle = {
  spaceBefore: BLOCK_SPACE,
  spaceAfter: BLOCK_SPACE,
  indent: 0,
  padding: 0,
  inset: 15,
  bar: '#C8C8C8',
  barWidth: 3,
  fill: null,
  border: null,
};

/** The look of a table. */
export const TABLE_STYLE: PDFTableStyle = {
  spaceBefore: BLOCK_SPACE,
  spaceAfter: BLOCK_SPACE,
  paddingX: 5,
  paddingY: 3,
  border: '#000000',
  borderWidth: 0.5,
};
