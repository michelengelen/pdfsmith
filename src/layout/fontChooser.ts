/**
 * The choice of a face for a run, and the font of each character: the face of the run, then the
 * faces of the fallback families, then the missing glyph. A family or a face that the font set
 * does not have goes to the function `onMiss` one time for each choice.
 */
import type { PDFFontSet } from '../tree/types';
import type { PDFMeasurer } from './measurer';

/** The faces of a family by their bold and italic flags: index `bold * 2 + italic`. */
type FamilyFaces = [number, number, number, number];

/** Chooses the faces of a font set. */
export class FontChooser {
  readonly #families = new Map<string, FamilyFaces>();

  readonly #text: FamilyFaces;

  /** The faces of the fallback families. */
  readonly #fallback: FamilyFaces[] = [];

  readonly #measurer: PDFMeasurer;

  /** The slots of each family that have a face of their own. */
  readonly #exact = new Map<string, readonly boolean[]>();

  readonly #textFamily: string;

  readonly #onMiss: ((family: string, bold: boolean, italic: boolean) => void) | undefined;

  constructor(
    fonts: PDFFontSet,
    measurer: PDFMeasurer,
    onMiss?: (family: string, bold: boolean, italic: boolean) => void,
  ) {
    this.#measurer = measurer;
    this.#onMiss = onMiss;
    this.#textFamily = fonts.textFamily;
    const lists = new Map<string, number[]>();
    fonts.faces.forEach((face, index) => {
      const key = face.family.toLowerCase();
      let list = lists.get(key);
      if (list === undefined) {
        list = [-1, -1, -1, -1];
        lists.set(key, list);
      }
      const slot = (face.bold ? 2 : 0) + (face.italic ? 1 : 0);
      if (list[slot] === -1) {
        list[slot] = index;
      }
    });
    // A slot without a face takes the face with the same weight, then the regular face, then any.
    for (const [key, list] of lists) {
      this.#exact.set(
        key,
        list.map((index) => index !== -1),
      );
      const first = list.find((index) => index !== -1)!;
      const regular = list[0] === -1 ? first : list[0];
      const filled: FamilyFaces = [
        regular,
        list[1] === -1 ? regular : list[1],
        list[2] === -1 ? regular : list[2],
        -1,
      ];
      // A bold italic slot without a face takes the bold face, then the italic face.
      if (list[3] !== -1) {
        filled[3] = list[3];
      } else {
        filled[3] = list[2] === -1 ? filled[1] : list[2];
      }
      this.#families.set(key, filled);
    }
    this.#text = this.#families.get(fonts.textFamily.toLowerCase()) ?? [0, 0, 0, 0];
    for (const family of fonts.fallback) {
      const faces = this.#families.get(family.toLowerCase());
      if (faces !== undefined && !this.#fallback.includes(faces)) {
        this.#fallback.push(faces);
      }
    }
  }

  /** The face of a family with a weight and a style. An unknown family gives the text family. */
  face(family: string | null, bold: boolean, italic: boolean): number {
    const slot = (bold ? 2 : 0) + (italic ? 1 : 0);
    const name = family ?? this.#textFamily;
    const key = name.toLowerCase();
    const faces = this.#families.get(key);
    if (this.#onMiss !== undefined && (faces === undefined || !this.#exact.get(key)![slot])) {
      this.#onMiss(name, bold, italic);
    }
    return (faces ?? this.#text)[slot];
  }

  /**
   * The face for a character: the face of the run when it has the character, else the first face
   * of a fallback family with the character, else `-1`. The usual case costs one lookup.
   */
  faceFor(face: number, codePoint: number, bold: boolean, italic: boolean): number {
    const measurer = this.#measurer;
    if (measurer.hasChar(face, codePoint)) {
      return face;
    }
    const slot = (bold ? 2 : 0) + (italic ? 1 : 0);
    for (let i = 0; i < this.#fallback.length; i += 1) {
      const other = this.#fallback[i][slot];
      if (other !== face && measurer.hasChar(other, codePoint)) {
        return other;
      }
    }
    return -1;
  }
}
