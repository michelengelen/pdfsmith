/**
 * The surface: the only module that uses `pdfkit` and `fontkit`. It gives the real measurer, opens
 * the images, draws each laid-out line at its place, writes the tags, the outline, the links, and
 * the footer, and returns the bytes. It uses no text wrap, no `list()`, and no `table()` of
 * `pdfkit`.
 */
import { PDFDocument, registerStdFonts } from 'pdfkit';
import type {
  PDFDocumentFont,
  PDFGlyphPosition,
  PDFImageObject,
  PDFOutline,
  PDFStandardFontData,
  PDFStructureElement,
} from 'pdfkit';
import Courier from 'pdfkit/standard-fonts/Courier';
import CourierBold from 'pdfkit/standard-fonts/CourierBold';
import CourierBoldOblique from 'pdfkit/standard-fonts/CourierBoldOblique';
import CourierOblique from 'pdfkit/standard-fonts/CourierOblique';
import Helvetica from 'pdfkit/standard-fonts/Helvetica';
import HelveticaBold from 'pdfkit/standard-fonts/HelveticaBold';
import HelveticaBoldOblique from 'pdfkit/standard-fonts/HelveticaBoldOblique';
import HelveticaOblique from 'pdfkit/standard-fonts/HelveticaOblique';
import { create } from 'fontkit';
import type { FontkitFont } from 'fontkit';
import type { PDFFontFace, PDFTree } from '../tree/types';
import type { PDFFontMetrics, PDFMeasurer } from '../layout/measurer';
import type {
  PDFLayout,
  PDFLayoutElement,
  PDFMarginLines,
  PDFPlacedImage,
  PDFPlacedLabel,
  PDFPlacedLine,
} from '../layout/types';

const STANDARD_DATA: readonly PDFStandardFontData[] = [
  Helvetica,
  HelveticaBold,
  HelveticaOblique,
  HelveticaBoldOblique,
  Courier,
  CourierBold,
  CourierOblique,
  CourierBoldOblique,
];

/** The width of the box of a character that no font has, in em. */
const MISSING_WIDTH = 0.5;

/** The number of characters of a text. A surrogate pair is one character. */
function countCharacters(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    // The second half of a pair does not count.
    const second = code >= 0xdc00 && code <= 0xdfff && i > 0;
    const first = second ? text.charCodeAt(i - 1) : 0;
    if (!second || first < 0xd800 || first > 0xdbff) {
      count += 1;
    }
  }
  return count;
}

/** The characters of the code points 128 to 159 of WinAnsiEncoding. */
const WIN_ANSI_EXTRA = new Set([
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152,
  0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a,
  0x0153, 0x017e, 0x0178,
]);

// The characters outside the printable ASCII range: a text without them needs no check.
const NOT_ASCII = /[^ -~]/;

/**
 * The OpenType features of each shaping of a font file. With features, `pdfkit` shapes the text of
 * a call in one run: without them, it shapes each word alone and keeps the words in the logical
 * order.
 */
const FEATURES = {};

/** The shaped texts that a face keeps before it starts again. */
const MAX_SHAPED_TEXTS = 20000;

/** A number of a content stream, with three decimal places at most. */
function num(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

/**
 * The text matrix of a text at a place. The page has its origin at the top, so the matrix turns
 * the text: its glyphs stand up, and no operator has to save and restore the graphics state.
 */
function textMatrix(x: number, y: number): string {
  return `1 0 0 -1 ${num(x)} ${num(y)} Tm`;
}

/** Whether a standard font of PDF has a glyph for a character: the characters of WinAnsiEncoding. */
export function hasStandardChar(codePoint: number): boolean {
  return (
    (codePoint >= 0x20 && codePoint <= 0x7e) ||
    (codePoint >= 0xa0 && codePoint <= 0xff) ||
    WIN_ANSI_EXTRA.has(codePoint)
  );
}

/**
 * Whether the byte arrays of the platform are the byte arrays of the global realm. In jsdom, the
 * global `Uint8Array` is the one of jsdom, and `pdfkit` then writes broken streams.
 */
export function hasPlatformBytes(): boolean {
  return typeof TextEncoder !== 'function' || new TextEncoder().encode('a') instanceof Uint8Array;
}

let registered = false;

/** Registers the metrics of the standard fonts one time. The browser build needs it, Node too. */
function registerStandardFonts(): void {
  if (!registered) {
    registerStdFonts(...STANDARD_DATA);
    registered = true;
  }
}

/** A font file that `openFont` read. */
export type PDFFontFile = FontkitFont;

/** Reads the file of a font, or returns `null` for bytes that are not one TrueType or OpenType font. */
export function openFont(data: Uint8Array): FontkitFont | null {
  try {
    const font = create(data);
    return typeof (font as FontkitFont).layout === 'function' &&
      typeof (font as FontkitFont).hasGlyphForCodePoint === 'function'
      ? (font as FontkitFont)
      : null;
  } catch {
    return null;
  }
}

/**
 * The font file for `pdfkit`: each shaping gets the direction of the run, and the feature `vert`
 * is off. `fontkit` 3.0 applies `vert` in horizontal text, which moves the punctuation of Chinese
 * text, and without a direction it takes the direction of the first letter of the text.
 */
export function shapingFont(font: FontkitFont, rtl: () => boolean): FontkitFont {
  const layout = (text: string, features?: { readonly [feature: string]: boolean }) =>
    font.layout(
      text,
      { ...features, vert: false, vrt2: false },
      undefined,
      undefined,
      rtl() ? 'rtl' : 'ltr',
    );
  return new Proxy(font, {
    get(target, key) {
      if (key === 'layout') {
        return layout;
      }
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

/** The structure type of each role of an element. */
const TYPES: { readonly [role in PDFLayoutElement['role']]: string } = {
  paragraph: 'P',
  heading: 'H',
  link: 'Link',
  code: 'Code',
  span: 'Span',
  list: 'L',
  listItem: 'LI',
  label: 'Lbl',
  listBody: 'LBody',
  quote: 'BlockQuote',
  reference: 'Reference',
  note: 'Note',
  toc: 'TOC',
  tocItem: 'TOCI',
  box: 'Div',
  codeBlock: 'Code',
  figureGroup: 'Div',
  figure: 'Figure',
  caption: 'Caption',
  table: 'Table',
  tableRow: 'TR',
  headerCell: 'TH',
  dataCell: 'TD',
};

/** The id of the structure element of a header cell, for the attribute `Headers` of a data cell. */
function cellId(id: number): string {
  return `c${id}`;
}

/** The id of the structure element of a footnote. */
function noteId(id: number): string {
  return `n${id}`;
}

function typeOf(element: PDFLayoutElement): string {
  return element.role === 'heading' ? `H${element.level}` : TYPES[element.role];
}

/** The width of the line of a shape of a marker, as a factor of the font size. */
const MARKER_LINE = 0.07;

/**
 * A shaped text of a face: the glyphs of a word, of a space, or of a whole run from right to left.
 * The measure and the draw use the same shaped text, so a font shapes each word one time.
 */
interface ShapedText {
  /** The width of the text in 1/1000 of the font size. */
  readonly advance: number;
  /**
   * The operands of the operator `TJ`: the codes of the glyphs and the kerning. `null` for a text
   * with a glyph that has an offset, for example a mark above a letter.
   */
  readonly operands: string | null;
  /** The code of each glyph as hex digits, for a text with an offset. */
  readonly codes: readonly string[] | null;
  /** The place of each glyph, for a text with an offset. */
  readonly positions: readonly PDFGlyphPosition[] | null;
}

/** A face that the surface uses: a standard font or a font from a file. */
interface SurfaceFace {
  readonly name: string;
  readonly font: FontkitFont | null;
  readonly metrics: PDFFontMetrics;
  /** The font of the document, from the first text of the face. A face without text has none. */
  pdfFont: PDFDocumentFont | null;
  /** The shaped texts of the face, by the direction and the text. */
  readonly shaped: Map<string, ShapedText>;
}

/** The outline item of the last heading of each level. */
interface OutlineLevel {
  readonly level: number;
  readonly item: PDFOutline;
}

/* eslint-disable no-underscore-dangle -- The surface reads two fields of the stream of the browser build. */
/** The fields of the stream of the browser build of `pdfkit`. */
interface OwnStream {
  _buffer: Uint8Array[];
  readonly _finished: boolean;
}

/** One PDF file: its fonts, its measurer, its pages, and its bytes. */
export class PDFSurface {
  readonly #doc: PDFDocument;

  readonly #faces: SurfaceFace[];

  /** The names of the standard fonts with text in the file. */
  readonly #standard = new Set<string>();

  /** The name of the standard font of each face, or an empty text for a face with a font file. */
  readonly #standardNames: string[] = [];

  readonly #chunks: Uint8Array[] = [];

  readonly #done: Promise<void>;

  /** The stream of the browser build, or `null` for the stream of Node. */
  readonly #own: OwnStream | null;

  /** The opened file of each image of the tree, or `null`. */
  readonly #images: (PDFImageObject | null)[] = [];

  /** The direction of the next shaping of a font file. */
  #rtl = false;

  /** The real measurer of the fonts of the tree. */
  declare readonly measurer: PDFMeasurer;

  /**
   * Makes the file with the fonts of the tree. `fonts` has the read file of each face with bytes,
   * from `openFont`.
   */
  constructor(tree: PDFTree, fonts: ReadonlyMap<PDFFontFace, FontkitFont>) {
    registerStandardFonts();
    const doc = new PDFDocument({
      pdfVersion: '1.7',
      tagged: true,
      lang: tree.lang,
      displayTitle: true,
      info: {
        ...(tree.title === null ? null : { Title: tree.title }),
        ...(typeof tree.author === 'string' ? { Author: tree.author } : null),
        ...(typeof tree.subject === 'string' ? { Subject: tree.subject } : null),
        ...(typeof tree.keywords === 'string' ? { Keywords: tree.keywords } : null),
      },
      autoFirstPage: false,
      font: null,
    });
    if (tree.conformance === 'pdf-ua-1') {
      // The identifier of PDF/UA-1 in the XMP metadata. The render does the checks of the claim.
      doc.appendXML(
        '<rdf:Description xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/" rdf:about="">' +
          '<pdfuaid:part>1</pdfuaid:part></rdf:Description>',
      );
    }
    this.#doc = doc;
    // The browser build has its own stream, which drains its chunks with `Array.shift()`: that
    // takes quadratic time for the many chunks of `end()`. The surface reads its chunks at the end.
    const own = doc as unknown as OwnStream;
    this.#own = Array.isArray(own._buffer) && typeof own._finished === 'boolean' ? own : null;
    this.#done =
      this.#own === null
        ? new Promise((resolve, reject) => {
            doc.on('data', (chunk) => this.#chunks.push(chunk));
            doc.on('end', resolve);
            doc.on('error', reject);
          })
        : Promise.resolve();
    this.#faces = tree.fonts.faces.map((face, index) => {
      const name = `f${index}`;
      const font = face.standard === null ? (fonts.get(face) ?? null) : null;
      if (font !== null) {
        doc.registerFont(
          name,
          shapingFont(font, () => this.#rtl),
        );
        return {
          name,
          font,
          metrics: {
            ascent: font.ascent / font.unitsPerEm,
            descent: -font.descent / font.unitsPerEm,
            lineGap: font.lineGap / font.unitsPerEm,
          },
          pdfFont: null,
          shaped: new Map(),
        };
      }
      const standard = face.standard ?? 'Helvetica';
      this.#standardNames[index] = standard;
      const data = STANDARD_DATA.find((item) => item.name === standard) ?? Helvetica;
      doc.registerFont(name, standard);
      return {
        name,
        font: null,
        metrics: {
          ascent: data.ascender / 1000,
          descent: -data.descender / 1000,
          lineGap: (data.bbox[3] - data.bbox[1] - (data.ascender - data.descender)) / 1000,
        },
        pdfFont: null,
        shaped: new Map(),
      };
    });
    this.measurer = {
      width: (font, text, size, rtl) => this.#width(font, text, size, rtl === true),
      metrics: (font) => this.#faces[font].metrics,
      hasChar: (font, codePoint) => {
        const face = this.#faces[font].font;
        return face === null ? hasStandardChar(codePoint) : face.hasGlyphForCodePoint(codePoint);
      },
      missingWidth: (text, size) => countCharacters(text) * MISSING_WIDTH * size,
    };
  }

  /** The shaped text of a face, from the cache of the face. `rtl` is for a font file only. */
  #shape(index: number, text: string, rtl: boolean): ShapedText {
    const face = this.#faces[index];
    const key = rtl ? `\u0001${text}` : text;
    let shaped = face.shaped.get(key);
    if (shaped === undefined) {
      if (face.pdfFont === null) {
        face.pdfFont = this.#doc.font(face.name)._font;
      }
      this.#rtl = rtl;
      const [codes, positions] =
        face.font === null ? face.pdfFont.encode(text) : face.pdfFont.encode(text, FEATURES);
      const operands: string[] = [];
      let advance = 0;
      let offset = false;
      let hex = '';
      for (let i = 0; i < positions.length; i += 1) {
        const position = positions[i];
        advance += position.xAdvance;
        offset ||= position.xOffset !== 0 || position.yOffset !== 0;
        hex += codes[i];
        // A reader of the file moves by the width of the glyph: the operand has only the kerning.
        const kerning = position.xAdvance - position.advanceWidth;
        if (kerning !== 0) {
          operands.push(`<${hex}> ${num(-kerning)}`);
          hex = '';
        }
      }
      if (hex !== '') {
        operands.push(`<${hex}>`);
      }
      shaped = offset
        ? { advance, operands: null, codes, positions }
        : { advance, operands: operands.join(' '), codes: null, positions: null };
      if (face.shaped.size >= MAX_SHAPED_TEXTS) {
        face.shaped.clear();
      }
      face.shaped.set(key, shaped);
    }
    return shaped;
  }

  /**
   * The width of a text of a face in 1/1000 of the font size. A text from left to right is the
   * sum of its words and its spaces, so a text of the same words shapes nothing again. A font file
   * shapes a run from right to left as a whole: the order of its words is a part of the shaping.
   */
  #advance(index: number, text: string, rtl: boolean): number {
    if (rtl) {
      return this.#shape(index, text, true).advance;
    }
    let at = text.indexOf(' ');
    if (at === -1) {
      return text === '' ? 0 : this.#shape(index, text, false).advance;
    }
    const space = this.#shape(index, ' ', false).advance;
    let advance = 0;
    let start = 0;
    while (at !== -1) {
      if (at > start) {
        advance += this.#shape(index, text.slice(start, at), false).advance;
      }
      advance += space;
      start = at + 1;
      at = text.indexOf(' ', start);
    }
    return start < text.length
      ? advance + this.#shape(index, text.slice(start), false).advance
      : advance;
  }

  #width(font: number, text: string, size: number, rtl: boolean): number {
    if (this.#faces[font].font !== null) {
      return (this.#advance(font, text, rtl) * size) / 1000;
    }
    if (!NOT_ASCII.test(text)) {
      return (this.#advance(font, text, false) * size) / 1000;
    }
    // A standard font: each character outside WinAnsiEncoding is a box.
    let advance = 0;
    let from = 0;
    for (let i = 0; i < text.length;) {
      const code = text.codePointAt(i)!;
      const length = code > 0xffff ? 2 : 1;
      if (!hasStandardChar(code)) {
        if (i > from) {
          advance += this.#advance(font, text.slice(from, i), false);
        }
        advance += MISSING_WIDTH * 1000;
        from = i + length;
      }
      i += length;
    }
    if (from < text.length) {
      advance += this.#advance(font, text.slice(from), false);
    }
    return (advance * size) / 1000;
  }

  /**
   * Opens the file of an image of the tree, and returns its size in pixels after its orientation.
   * `null` for a file that `pdfkit` cannot read, or that it reads with another size than the
   * check of `expected`. Each image opens one time, so the file has one image object for each
   * address.
   */
  openImage(
    index: number,
    data: Uint8Array,
    expected: { readonly width: number; readonly height: number },
  ): { width: number; height: number } | null {
    let image: PDFImageObject | null;
    try {
      image = this.#doc.openImage(data);
    } catch {
      image = null;
    }
    const valid =
      image !== null && image.width === expected.width && image.height === expected.height;
    this.#images[index] = valid ? image : null;
    if (!valid) {
      return null;
    }
    // An orientation of 5 to 8 turns the image by 90 degrees.
    const turned = (image!.orientation ?? 1) > 4;
    return turned
      ? { width: image!.height, height: image!.width }
      : { width: image!.width, height: image!.height };
  }

  /**
   * Draws the pages of a layout, with the header and the footer of each page. The generator stops between
   * two pages when `due` returns `true`, and before and after the first draw of each image.
   */
  *drawSteps(
    layout: PDFLayout,
    margins: readonly PDFMarginLines[],
    due: () => boolean,
  ): Generator<void, void> {
    const doc = this.#doc;
    const root = doc.struct('Document');
    doc.addStructure(root);
    const structs: (PDFStructureElement | undefined)[] = [];
    // The ids of the header cells, for the `IDTree` of the structure tree.
    const ids: [string, PDFStructureElement][] = [];
    const elementOf = (id: number, bbox?: readonly number[]): PDFStructureElement => {
      let struct = structs[id];
      if (struct === undefined) {
        const element = layout.elements[id];
        const parent = element.parent === -1 ? root : elementOf(element.parent);
        // The parent of a table member makes its members in their order: this one too.
        const made = structs[id];
        if (made !== undefined) {
          return made;
        }
        struct = doc.struct(typeOf(element), {
          lang: element.lang ?? undefined,
          alt: element.alt ?? undefined,
          actual: element.actualText ?? undefined,
          title: element.role === 'box' ? (element.title ?? undefined) : undefined,
          bbox,
        });
        if (element.role === 'note') {
          // A note needs an id in a tagged file.
          const id = noteId(element.id);
          struct.dictionary.data.ID = new String(id);
          ids.push([id, struct]);
        }
        if (element.numbering !== null) {
          // `pdfkit` writes a string of a dictionary as a name.
          struct.dictionary.data.A = { O: 'List', ListNumbering: element.numbering };
        }
        if (element.cell !== null) {
          this.#setCell(struct, element, ids);
        }
        parent.add(struct);
        structs[id] = struct;
        if (element.members !== null) {
          // The caption, the rows, and the cells of a table, in their order, also when empty.
          for (const member of element.members) {
            elementOf(member);
          }
        }
        if (element.notes !== null) {
          // The notes of the references of a block follow the block.
          for (const note of element.notes) {
            elementOf(note);
          }
        }
      }
      return struct;
    };
    let outline: OutlineLevel[] = [];
    const drawn = new Set<number>();
    for (let index = 0; index < layout.pages.length; index += 1) {
      if (index > 0 && due()) {
        yield;
      }
      const page = layout.pages[index];
      doc.addPage({ size: [layout.width, layout.height], margin: 0 });
      for (const destination of page.destinations) {
        doc.addNamedDestination(destination.name, 'XYZ', destination.x, destination.y, null);
      }
      for (const item of page.outline) {
        outline = outline.filter((entry) => entry.level < item.level);
        const parent = outline.length === 0 ? doc.outline : outline[outline.length - 1].item;
        // `pdfkit` measures `left` from the right edge of the page.
        const added = parent.addItem(item.title, {
          top: item.y,
          left: layout.width - item.x,
          zoom: 0,
          fit: false,
        });
        outline.push({ level: item.level, item: added });
      }
      if (page.frames.length > 0) {
        doc.markContent('Artifact');
        for (const rect of page.frames) {
          if (rect.fill !== null) {
            doc.rect(rect.x, rect.y, rect.width, rect.height).fill(rect.fill);
          }
          if (rect.stroke !== null) {
            doc.save().lineWidth(1);
            doc
              .rect(rect.x + 0.5, rect.y + 0.5, rect.width - 1, rect.height - 1)
              .stroke(rect.stroke);
            doc.restore();
          }
        }
        doc.endMarkedContent();
      }
      if (page.borders.length > 0) {
        doc.markContent('Artifact');
        for (const rect of page.borders) {
          doc.rect(rect.x, rect.y, rect.width, rect.height).fill(rect.fill ?? undefined);
        }
        doc.endMarkedContent();
      }
      for (const line of page.lines) {
        // `pdfkit` decodes an image at its first draw, a long task for a PNG file with
        // transparency. So the draw gives the control back before and after it.
        const fresh = line.image !== null && !drawn.has(line.image.image);
        if (fresh) {
          drawn.add(line.image!.image);
          yield;
        }
        if (line.artifact) {
          this.#drawArtifactLine(line);
        } else {
          this.#drawLine(line, layout, elementOf);
        }
        if (fresh) {
          yield;
        }
      }
      const margin = margins[index];
      if (margin !== undefined) {
        this.#drawMargin(margin.header, 'Top');
        this.#drawMargin(margin.footer, 'Bottom');
      }
    }
    if (ids.length > 0) {
      // A name tree of the ids, in the order of their bytes.
      ids.sort((a, b) => (a[0] < b[0] ? -1 : 1));
      doc.getStructTreeRoot().data.IDTree = {
        Names: ids.flatMap(([name, struct]) => [new String(name), struct.dictionary]),
      };
    }
  }

  /** Draws the lines of a header or a footer as one artifact of the page. */
  #drawMargin(lines: readonly PDFPlacedLine[], edge: 'Top' | 'Bottom'): void {
    if (lines.length === 0) {
      return;
    }
    this.#doc.markContent('Artifact', { type: 'Pagination', attached: [edge] });
    for (const line of lines) {
      for (const run of line.runs) {
        this.#drawRun(run);
      }
    }
    this.#doc.endMarkedContent();
  }

  /** The table attributes and the id of the element of a cell. */
  #setCell(
    struct: PDFStructureElement,
    element: PDFLayoutElement,
    ids: [string, PDFStructureElement][],
  ): void {
    const cell = element.cell!;
    const attributes: { [key: string]: unknown } = { O: 'Table' };
    if (cell.scope !== null) {
      attributes.Scope = cell.scope;
      const id = cellId(element.id);
      struct.dictionary.data.ID = new String(id);
      ids.push([id, struct]);
    }
    if (cell.rowSpan > 1) {
      attributes.RowSpan = cell.rowSpan;
    }
    if (cell.colSpan > 1) {
      attributes.ColSpan = cell.colSpan;
    }
    if (cell.headers !== null) {
      attributes.Headers = cell.headers.map((id) => new String(cellId(id)));
    }
    struct.dictionary.data.A = attributes;
  }

  /**
   * Draws a line that repeats content, such as a header row of a table on a next page: one
   * artifact, without structure elements and without links.
   */
  #drawArtifactLine(line: PDFPlacedLine): void {
    const doc = this.#doc;
    doc.markContent('Artifact', { type: 'Pagination' });
    for (const rect of line.backgrounds) {
      doc.rect(rect.x, rect.y, rect.width, rect.height).fill(rect.color);
    }
    for (const label of line.labels) {
      this.#drawMarker(label);
    }
    const image = line.image === null ? null : this.#images[line.image.image];
    if (line.image !== null && image !== null && image !== undefined) {
      const { x, y, width, height } = line.image;
      doc.image(image, x, y, { width, height });
    }
    for (const run of line.runs) {
      this.#drawRun(run);
    }
    for (const rect of line.lines) {
      doc.rect(rect.x, rect.y, rect.width, rect.height).fill(rect.color);
    }
    doc.endMarkedContent();
  }

  #drawImage(
    image: PDFPlacedImage,
    elementOf: (id: number, bbox?: readonly number[]) => PDFStructureElement,
  ): void {
    const doc = this.#doc;
    const file = this.#images[image.image];
    if (file === null || file === undefined) {
      return;
    }
    if (image.element === -1) {
      doc.markContent('Artifact');
    } else {
      const bbox = [image.x, image.y, image.x + image.width, image.y + image.height];
      elementOf(image.element, bbox).add(doc.markStructureContent('Figure'));
    }
    doc.image(file, image.x, image.y, { width: image.width, height: image.height });
    doc.endMarkedContent();
  }

  #drawLabel(label: PDFPlacedLabel, elementOf: (id: number) => PDFStructureElement): void {
    const doc = this.#doc;
    // A marker from right to left has its logical text in the `ActualText` of its element.
    elementOf(label.element).add(doc.markStructureContent('Lbl'));
    this.#drawMarker(label);
    doc.endMarkedContent();
  }

  /** Draws the marker of a list item: its text or its shape. */
  #drawMarker(label: PDFPlacedLabel): void {
    const doc = this.#doc;
    const { marker, size, baseline, x, color } = label;
    if (marker.kind === 'text') {
      for (const run of label.runs) {
        this.#drawRun(run);
      }
    } else {
      doc.save().lineWidth(Math.max(0.5, size * MARKER_LINE));
      if (marker.kind === 'disc' || marker.kind === 'circle') {
        const radius = (size * 0.36) / 2;
        doc.circle(x + radius, baseline - size * 0.3, radius);
        if (marker.kind === 'disc') {
          doc.fill(color);
        } else {
          doc.stroke(color);
        }
      } else if (marker.kind === 'square') {
        const side = size * 0.32;
        doc.rect(x, baseline - size * 0.3 - side / 2, side, side).fill(color);
      } else {
        const side = size * 0.72;
        const top = baseline - size * 0.62;
        doc.rect(x, top, side, side).stroke(color);
        if (marker.kind === 'box' && marker.checked) {
          doc
            .moveTo(x + side * 0.2, top + side * 0.52)
            .lineTo(x + side * 0.42, top + side * 0.76)
            .lineTo(x + side * 0.82, top + side * 0.24)
            .stroke(color);
        }
      }
      doc.restore();
    }
  }

  #drawRun(run: PDFPlacedLine['runs'][number]): void {
    const doc = this.#doc;
    if (run.missing) {
      // No font has a glyph for these characters: a box for each one. The missing glyph of a font
      // file is not a legal glyph of an accessible file, so the surface never draws it.
      const size = run.size;
      const count = countCharacters(run.text);
      doc.save().lineWidth(Math.max(0.5, size * 0.05));
      for (let i = 0; i < count; i += 1) {
        const x = run.x + i * MISSING_WIDTH * size;
        doc.rect(
          x + size * 0.05,
          run.baseline - size * 0.7,
          (MISSING_WIDTH - 0.1) * size,
          size * 0.7,
        );
      }
      doc.stroke(run.color).restore();
      return;
    }
    if (run.text === '') {
      return;
    }
    const face = this.#faces[run.font];
    // A standard font has no shaping: the surface turns a run from right to left.
    const text = face.font === null && run.rtl ? Array.from(run.text).reverse().join('') : run.text;
    const scale = run.size / 1000;
    const y = run.baseline;
    let x = run.x;
    /** The operators of the text. */
    const content: string[] = [];
    /** The operands of the open `TJ`. */
    let pending: string[] = [];
    /** Whether the text matrix is at the place of a glyph with an offset. */
    let moved = false;
    const flush = () => {
      if (pending.length > 0) {
        // Two hex strings without kerning between them are one string.
        content.push(`[${pending.join(' ').replace(/> </g, '')}] TJ`);
        pending = [];
      }
    };
    const add = (shaped: ShapedText) => {
      if (shaped.operands !== null) {
        if (moved) {
          content.push(textMatrix(x, y));
          moved = false;
        }
        pending.push(shaped.operands);
        x += shaped.advance * scale;
        return;
      }
      const codes = shaped.codes!;
      const positions = shaped.positions!;
      for (let i = 0; i < positions.length; i += 1) {
        const position = positions[i];
        const kerning = position.xAdvance - position.advanceWidth;
        const operand = kerning === 0 ? `<${codes[i]}>` : `<${codes[i]}> ${num(-kerning)}`;
        if (position.xOffset !== 0 || position.yOffset !== 0) {
          // The glyph is at its own place, and the next glyph goes back to the line.
          flush();
          content.push(
            textMatrix(x + position.xOffset * scale, y - position.yOffset * scale),
            `[${operand}] TJ`,
          );
          moved = true;
        } else {
          if (moved) {
            content.push(textMatrix(x, y));
            moved = false;
          }
          pending.push(operand);
        }
        x += position.xAdvance * scale;
      }
    };
    if (face.font !== null && run.rtl) {
      add(this.#shape(run.font, text, true));
    } else {
      // The words and the spaces of the text, as the measure has them.
      let start = 0;
      let at = text.indexOf(' ');
      while (at !== -1) {
        if (at > start) {
          add(this.#shape(run.font, text.slice(start, at), false));
        }
        add(this.#shape(run.font, ' ', false));
        start = at + 1;
        at = text.indexOf(' ', start);
      }
      if (start < text.length) {
        add(this.#shape(run.font, text.slice(start), false));
      }
    }
    flush();
    const font = face.pdfFont!;
    if (face.font === null) {
      this.#standard.add(this.#standardNames[run.font]);
    }
    const fonts = doc.page.fonts;
    if (fonts[font.id] === undefined) {
      fonts[font.id] = font.ref();
    }
    doc
      .fillColor(run.color)
      .addContent(
        `BT\n${textMatrix(run.x, y)}\n/${font.id} ${num(run.size)} Tf\n${content.join('\n')}\nET`,
      );
  }

  #drawLine(
    line: PDFPlacedLine,
    layout: PDFLayout,
    elementOf: (id: number, bbox?: readonly number[]) => PDFStructureElement,
  ): void {
    const doc = this.#doc;
    for (const label of line.labels) {
      this.#drawLabel(label, elementOf);
    }
    if (line.image !== null) {
      this.#drawImage(line.image, elementOf);
    }
    if (line.backgrounds.length > 0) {
      doc.markContent('Artifact');
      for (const rect of line.backgrounds) {
        doc.rect(rect.x, rect.y, rect.width, rect.height).fill(rect.color);
      }
      doc.endMarkedContent();
    }
    // One sequence of marked content for each change of the element.
    let open = -1;
    for (const run of line.runs) {
      if (run.missing || run.rtl || run.actualText !== null) {
        // A run without glyphs keeps its text for a reader of the file. The glyphs of a run
        // from right to left are in the visual order: the actual text has the logical order.
        if (open !== -1) {
          doc.endMarkedContent();
          open = -1;
        }
        elementOf(run.element).add(
          doc.markStructureContent('Span', { actual: run.actualText ?? run.text }),
        );
        this.#drawRun(run);
        doc.endMarkedContent();
        continue;
      }
      if (run.element !== open) {
        if (open !== -1) {
          doc.endMarkedContent();
        }
        const struct = elementOf(run.element);
        struct.add(doc.markStructureContent(typeOf(layout.elements[run.element])));
        open = run.element;
      }
      this.#drawRun(run);
    }
    if (open !== -1) {
      doc.endMarkedContent();
    }
    if (line.lines.length > 0) {
      doc.markContent('Artifact');
      for (const rect of line.lines) {
        doc.rect(rect.x, rect.y, rect.width, rect.height).fill(rect.color);
      }
      doc.endMarkedContent();
    }
    for (const area of line.links) {
      const element = layout.elements[area.element];
      // `pdfkit` writes a primitive string as a name: only a `String` object is a PDF string.
      const contents = new String(element.title ?? element.url ?? '');
      const options = { structParent: elementOf(area.element), Contents: contents };
      if (element.destination !== null) {
        doc.goTo(area.x, area.y, area.width, area.height, element.destination, options);
      } else if (element.url !== null) {
        doc.link(area.x, area.y, area.width, area.height, element.url, options);
      }
    }
  }

  /** The names of the standard fonts with text in the file. A standard font is not in the file. */
  standardFonts(): string[] {
    return [...this.#standard];
  }

  /** Ends the file and returns its bytes. */
  async finish(): Promise<Uint8Array> {
    this.#doc.end();
    const own = this.#own;
    if (own !== null) {
      for (const chunk of own._buffer) {
        this.#chunks.push(chunk);
      }
      own._buffer = [];
      if (!own._finished) {
        // The file did not end at once: the events give its last chunks.
        await new Promise<void>((resolve, reject) => {
          this.#doc.on('data', (chunk) => this.#chunks.push(chunk));
          this.#doc.on('end', resolve);
          this.#doc.on('error', reject);
        });
      }
    }
    await this.#done;
    let length = 0;
    for (const chunk of this.#chunks) {
      length += chunk.length;
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of this.#chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes;
  }
}
