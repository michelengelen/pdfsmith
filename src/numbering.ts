/** The text of the number of a list item: decimal, letters, or Roman numerals. */
import type { PDFListNumbering } from './tree/types';

const ROMAN: readonly (readonly [number, string])[] = [
  [1000, 'm'],
  [900, 'cm'],
  [500, 'd'],
  [400, 'cd'],
  [100, 'c'],
  [90, 'xc'],
  [50, 'l'],
  [40, 'xl'],
  [10, 'x'],
  [9, 'ix'],
  [5, 'v'],
  [4, 'iv'],
  [1, 'i'],
];

/**
 * The text of the number of an item of an ordered list. A value that the numbering cannot show
 * is a decimal number: 0, a negative number, and a Roman numeral above 3,999.
 */
export function counterText(value: number, numbering: PDFListNumbering): string {
  const lower = numbering === 'LowerAlpha' || numbering === 'LowerRoman';
  let text = '';
  if ((numbering === 'LowerRoman' || numbering === 'UpperRoman') && value >= 1 && value <= 3999) {
    let rest = value;
    for (const [amount, letters] of ROMAN) {
      while (rest >= amount) {
        text += letters;
        rest -= amount;
      }
    }
  } else if ((numbering === 'LowerAlpha' || numbering === 'UpperAlpha') && value >= 1) {
    for (let rest = value; rest > 0; rest = Math.floor((rest - 1) / 26)) {
      text = String.fromCharCode(97 + ((rest - 1) % 26)) + text;
    }
  } else {
    return String(value);
  }
  return lower ? text : text.toUpperCase();
}
