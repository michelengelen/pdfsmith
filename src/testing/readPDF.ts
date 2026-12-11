/* eslint-disable no-await-in-loop -- The reader reads the streams one after the other. */
/**
 * A reader of PDF files for the tests. It reads the files that
 * `pdfkit` writes: the cross-reference table, the objects, the content streams, the fonts, the
 * link annotations, the named destinations, the outline, the image objects, and the structure tree
 * with the marked content of each element. It needs no library: `DecompressionStream` inflates the
 * streams in Node and in each browser.
 *
 * Each position is in points from the top-left corner of the page.
 */
import { PDFSmithError } from '../PDFSmithError';

/** A name of PDF, for example `/Type`. */
export class PDFName {
  constructor(readonly name: string) {}
}

/** A reference to an object: `12 0 R`. */
export class PDFRef {
  constructor(readonly num: number) {}
}

/** A string of PDF as its bytes. */
export class PDFString {
  constructor(readonly bytes: Uint8Array) {}

  /** The text: UTF-16BE with a byte order mark, or one byte for each character. */
  get text(): string {
    const { bytes } = this;
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      let text = '';
      for (let i = 2; i + 1 < bytes.length; i += 2) {
        text += String.fromCharCode(bytes[i] * 256 + bytes[i + 1]);
      }
      return text;
    }
    return String.fromCharCode(...bytes);
  }
}

/** A stream: its dictionary and its raw bytes. */
export class PDFStream {
  constructor(
    readonly dict: PDFDict,
    readonly raw: Uint8Array,
  ) {}
}

/** An operator of a content stream, for example `Tf`. */
class PDFOperator {
  constructor(readonly op: string) {}
}

export type PDFValue =
  number | boolean | null | PDFName | PDFRef | PDFString | PDFStream | PDFValue[] | PDFDict;

export interface PDFDict {
  readonly [key: string]: PDFValue;
}

const WHITE = new Set([0, 9, 10, 12, 13, 32]);
const DELIMITERS = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);

/** The lexer and the parser of the objects of a file or of a content stream. */
class Parser {
  declare pos: number;

  constructor(
    readonly bytes: Uint8Array,
    pos = 0,
  ) {
    this.pos = pos;
  }

  skipWhite(): void {
    const { bytes } = this;
    while (this.pos < bytes.length) {
      const byte = bytes[this.pos];
      if (WHITE.has(byte)) {
        this.pos += 1;
      } else if (byte === 37) {
        while (this.pos < bytes.length && bytes[this.pos] !== 10 && bytes[this.pos] !== 13) {
          this.pos += 1;
        }
      } else {
        break;
      }
    }
  }

  atEnd(): boolean {
    this.skipWhite();
    return this.pos >= this.bytes.length;
  }

  /** Reads one value. In a content stream, a word is an operator. */
  value(): PDFValue | PDFOperator {
    this.skipWhite();
    const { bytes } = this;
    const byte = bytes[this.pos];
    if (byte === 47) {
      this.pos += 1;
      let name = '';
      while (
        this.pos < bytes.length &&
        !WHITE.has(bytes[this.pos]) &&
        !DELIMITERS.has(bytes[this.pos])
      ) {
        if (bytes[this.pos] === 35) {
          name += String.fromCharCode(
            parseInt(String.fromCharCode(bytes[this.pos + 1], bytes[this.pos + 2]), 16),
          );
          this.pos += 3;
        } else {
          name += String.fromCharCode(bytes[this.pos]);
          this.pos += 1;
        }
      }
      return new PDFName(name);
    }
    if (byte === 40) {
      return this.literalString();
    }
    if (byte === 60) {
      if (bytes[this.pos + 1] === 60) {
        this.pos += 2;
        return this.dict();
      }
      this.pos += 1;
      let hex = '';
      while (bytes[this.pos] !== 62) {
        if (!WHITE.has(bytes[this.pos])) {
          hex += String.fromCharCode(bytes[this.pos]);
        }
        this.pos += 1;
      }
      this.pos += 1;
      if (hex.length % 2 === 1) {
        hex += '0';
      }
      const out = new Uint8Array(hex.length / 2);
      for (let i = 0; i < out.length; i += 1) {
        out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
      }
      return new PDFString(out);
    }
    if (byte === 91) {
      this.pos += 1;
      const array: PDFValue[] = [];
      for (;;) {
        this.skipWhite();
        if (bytes[this.pos] === 93) {
          this.pos += 1;
          return array;
        }
        array.push(this.value() as PDFValue);
        this.foldReference(array);
      }
    }
    let word = '';
    while (
      this.pos < bytes.length &&
      !WHITE.has(bytes[this.pos]) &&
      !DELIMITERS.has(bytes[this.pos])
    ) {
      word += String.fromCharCode(bytes[this.pos]);
      this.pos += 1;
    }
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(word)) {
      return Number(word);
    }
    if (word === 'true' || word === 'false') {
      return word === 'true';
    }
    if (word === 'null') {
      return null;
    }
    if (word === '') {
      throw new Error(`Unexpected byte ${byte} at ${this.pos}`);
    }
    return new PDFOperator(word);
  }

  /** Turns the last three values `num gen R` into a reference. */
  foldReference(list: (PDFValue | PDFOperator)[]): void {
    const last = list[list.length - 1];
    if (last instanceof PDFOperator && last.op === 'R' && list.length >= 3) {
      const num = list[list.length - 3] as number;
      list.splice(list.length - 3, 3, new PDFRef(num));
    }
  }

  dict(): PDFDict {
    const out: { [key: string]: PDFValue } = {};
    for (;;) {
      this.skipWhite();
      if (this.bytes[this.pos] === 62 && this.bytes[this.pos + 1] === 62) {
        this.pos += 2;
        return out;
      }
      const key = this.value() as PDFName;
      const values: (PDFValue | PDFOperator)[] = [this.value()];
      // A reference is three tokens.
      const save = this.pos;
      const second = this.peekWord();
      if (typeof values[0] === 'number' && /^\d+$/.test(second)) {
        this.value();
        const third = this.peekWord();
        if (third === 'R') {
          this.value();
          values[0] = new PDFRef(values[0] as number);
        } else {
          this.pos = save;
        }
      }
      out[key.name] = values[0] as PDFValue;
    }
  }

  peekWord(): string {
    const save = this.pos;
    this.skipWhite();
    let word = '';
    while (
      this.pos < this.bytes.length &&
      !WHITE.has(this.bytes[this.pos]) &&
      !DELIMITERS.has(this.bytes[this.pos])
    ) {
      word += String.fromCharCode(this.bytes[this.pos]);
      this.pos += 1;
    }
    this.pos = save;
    return word;
  }

  literalString(): PDFString {
    const { bytes } = this;
    this.pos += 1;
    const out: number[] = [];
    let depth = 1;
    while (this.pos < bytes.length) {
      const byte = bytes[this.pos];
      this.pos += 1;
      if (byte === 92) {
        const next = bytes[this.pos];
        this.pos += 1;
        const escapes: { [code: number]: number } = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 };
        if (escapes[next] !== undefined) {
          out.push(escapes[next]);
        } else if (next >= 48 && next <= 55) {
          let octal = String.fromCharCode(next);
          while (octal.length < 3 && bytes[this.pos] >= 48 && bytes[this.pos] <= 55) {
            octal += String.fromCharCode(bytes[this.pos]);
            this.pos += 1;
          }
          out.push(parseInt(octal, 8) % 256);
        } else if (next === 10 || next === 13) {
          if (next === 13 && bytes[this.pos] === 10) {
            this.pos += 1;
          }
        } else {
          out.push(next);
        }
      } else if (byte === 40) {
        depth += 1;
        out.push(byte);
      } else if (byte === 41) {
        depth -= 1;
        if (depth === 0) {
          break;
        }
        out.push(byte);
      } else {
        out.push(byte);
      }
    }
    return new PDFString(new Uint8Array(out));
  }
}

const decoder = new TextDecoder('latin1');

function latin1(bytes: Uint8Array): string {
  return decoder.decode(bytes);
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  // The `Blob` of jsdom has no `stream()`, so the stream gets the bytes directly.
  const source = new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(data as Uint8Array<ArrayBuffer>);
      controller.close();
    },
  });
  const reader = source.pipeThrough(new DecompressionStream('deflate')).getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    chunks.push(read.value);
    length += read.value.length;
  }
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/** The characters of the codes 128 to 159 of WinAnsiEncoding. */
const WIN_ANSI: { [code: number]: number } = {
  128: 0x20ac,
  130: 0x201a,
  131: 0x0192,
  132: 0x201e,
  133: 0x2026,
  134: 0x2020,
  135: 0x2021,
  136: 0x02c6,
  137: 0x2030,
  138: 0x0160,
  139: 0x2039,
  140: 0x0152,
  142: 0x017d,
  145: 0x2018,
  146: 0x2019,
  147: 0x201c,
  148: 0x201d,
  149: 0x2022,
  150: 0x2013,
  151: 0x2014,
  152: 0x02dc,
  153: 0x2122,
  154: 0x0161,
  155: 0x203a,
  156: 0x0153,
  158: 0x017e,
  159: 0x0178,
};

/** A text that a page draws. */
export interface PDFTextItem {
  readonly text: string;
  readonly x: number;
  /** The base line. */
  readonly y: number;
  /** The base font name, for example `Helvetica-Bold`. */
  readonly font: string;
  readonly size: number;
  /** `#RRGGBB`. */
  readonly color: string;
  /** The id of the marked content of the text, or `null`. */
  readonly mcid: number | null;
  /** Whether the text is in an artifact. */
  readonly artifact: boolean;
  /** The kind of an artifact, for example `Pagination`, or `null`. */
  readonly artifactType: string | null;
  /** Whether a marked content sequence is open around the text. */
  readonly marked: boolean;
  /** The `/ActualText` of the marked content of the text, or `null`. */
  readonly actualText: string | null;
}

/** A rectangle that a page fills or strokes. */
export interface PDFRectItem {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly color: string;
  readonly stroke: boolean;
  readonly artifact: boolean;
  readonly mcid: number | null;
  /** Whether the path has a curve or a line: the box of the path, not a rectangle. */
  readonly path: boolean;
}

/** An image object that a page draws. */
export interface PDFImageItem {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The number of the object of the image: one object for each file. */
  readonly object: number;
  /** The size of the image in pixels. */
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  /** The filter of the data, for example `DCTDecode` or `FlateDecode`. */
  readonly filter: string | null;
  readonly colorSpace: string | null;
  /** Whether the image has a mask of its transparency. */
  readonly softMask: boolean;
  readonly mcid: number | null;
  readonly artifact: boolean;
}

export interface PDFLinkItem {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The URL of a URI action, or `null`. */
  readonly uri: string | null;
  /** The name of the destination of a GoTo action, or `null`. */
  readonly destination: string | null;
  readonly contents: string | null;
  /** Whether the annotation has a key of the parent tree of the structure. */
  readonly structParent: boolean;
}

export interface PDFPageInfo {
  readonly width: number;
  readonly height: number;
  readonly texts: readonly PDFTextItem[];
  readonly rects: readonly PDFRectItem[];
  readonly images: readonly PDFImageItem[];
  readonly links: readonly PDFLinkItem[];
  /** The base font names of the fonts of the page. */
  readonly fonts: readonly string[];
}

/** A place in the file: a page and a position. */
export interface PDFPlace {
  readonly page: number;
  readonly x: number | null;
  readonly y: number | null;
}

export interface PDFOutlineEntry extends PDFPlace {
  readonly title: string;
  readonly children: readonly PDFOutlineEntry[];
}

/** A structure element with the text of its marked content. */
export interface PDFElement {
  readonly type: string;
  readonly lang: string | null;
  readonly alt: string | null;
  /** The `/ActualText` of the element, or `null`. */
  readonly actualText: string | null;
  /** The title (`/T`) of the element, or `null`. */
  readonly title: string | null;
  /** The attributes (`/A`): names as text, numbers, and lists of numbers or of strings. */
  readonly attributes: {
    readonly [key: string]: string | number | readonly number[] | readonly string[];
  };
  /** The id (`/ID`) of the element, or `null`. */
  readonly id: string | null;
  readonly children: readonly PDFElement[];
  /** The marked content of the element itself, in the order of the element. */
  readonly content: readonly { readonly page: number; readonly mcid: number }[];
  /** The number of annotations of the element. */
  readonly annotations: number;
  /** The text of the element and of each descendant, or the actual text of the element. */
  readonly text: string;
}

export interface PDFFontInfo {
  readonly name: string;
  readonly subtype: string;
  /** Whether the file has the program of the font. */
  readonly embedded: boolean;
}

export interface PDFFile {
  readonly version: string;
  readonly title: string | null;
  readonly author: string | null;
  readonly subject: string | null;
  readonly keywords: string | null;
  readonly lang: string | null;
  readonly marked: boolean;
  readonly displayDocTitle: boolean;
  /** The part of PDF/UA that the XMP metadata names, for example 1, or `null` without a claim. */
  readonly pdfUA: number | null;
  readonly pages: readonly PDFPageInfo[];
  readonly fonts: readonly PDFFontInfo[];
  readonly destinations: ReadonlyMap<string, PDFPlace>;
  readonly outline: readonly PDFOutlineEntry[];
  /** The root elements of the structure tree, or `null` without one. */
  readonly structure: readonly PDFElement[] | null;
  /** The ids of the `IDTree` of the structure tree with the type of their element, in order. */
  readonly ids: readonly (readonly [string, string])[];
  /** The texts that no marked content sequence holds. */
  readonly unmarkedTexts: readonly PDFTextItem[];
}

type Matrix = [number, number, number, number, number, number];

function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
  ];
}

function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function colorHex(values: readonly number[]): string {
  return `#${values
    .slice(0, 3)
    .map((value) =>
      Math.round(value * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()}`;
}

/** Reads a PDF file from its bytes. */
export async function readPDF(bytes: Uint8Array): Promise<PDFFile> {
  const text = bytes instanceof Uint8Array ? latin1(bytes) : '';
  const version = /^%PDF-(\d\.\d)/.exec(text)?.[1] ?? '';
  const startText = /startxref\s+(\d+)/.exec(text.slice(text.lastIndexOf('startxref')))?.[1];
  if (version === '' || startText === undefined) {
    throw new PDFSmithError(
      'The argument of `readPDF` is not the bytes of a PDF file. ' +
        'The reader needs the header `%PDF-` at the start and the entry `startxref` at the end. ' +
        'Pass the `Uint8Array` that `renderPDFBytes` returns.',
      'invalid-file',
    );
  }
  const start = Number(startText);
  const offsets = new Map<number, number>();
  const cache = new Map<number, PDFValue>();
  /** The object at a place of the file: a value, or a stream with its bytes. */
  const objectAt = (offset: number): PDFValue => {
    const parser = new Parser(bytes, offset);
    parser.value();
    parser.value();
    parser.value();
    const value = parser.value() as PDFValue;
    if (
      value !== null &&
      typeof value === 'object' &&
      !(value instanceof PDFName) &&
      !Array.isArray(value) &&
      !(value instanceof PDFString) &&
      !(value instanceof PDFRef) &&
      !(value instanceof PDFStream)
    ) {
      parser.skipWhite();
      if (latin1(bytes.subarray(parser.pos, parser.pos + 6)) === 'stream') {
        let dataStart = parser.pos + 6;
        if (bytes[dataStart] === 13) {
          dataStart += 1;
        }
        if (bytes[dataStart] === 10) {
          dataStart += 1;
        }
        const lengthValue = (value as PDFDict).Length;
        const length =
          lengthValue instanceof PDFRef
            ? (object(lengthValue.num) as number)
            : (lengthValue as number);
        return new PDFStream(value as PDFDict, bytes.subarray(dataStart, dataStart + length));
      }
    }
    return value;
  };
  const object = (num: number): PDFValue => {
    if (cache.has(num)) {
      return cache.get(num)!;
    }
    const value = objectAt(offsets.get(num)!);
    cache.set(num, value);
    return value;
  };
  let trailer: PDFDict;
  if (text.startsWith('xref', start)) {
    // A cross-reference table.
    let pos = start + 4;
    const lines = text.slice(pos, text.indexOf('trailer', pos)).trim().split(/\r?\n/);
    for (let i = 0; i < lines.length;) {
      const [first, count] = lines[i].trim().split(/\s+/).map(Number);
      for (let k = 0; k < count; k += 1) {
        const [offset, , kind] = lines[i + 1 + k].trim().split(/\s+/);
        if (kind === 'n') {
          offsets.set(first + k, Number(offset));
        }
      }
      i += count + 1;
    }
    pos = text.indexOf('trailer', start) + 7;
    trailer = new Parser(bytes, pos).value() as PDFDict;
  } else {
    // A cross-reference stream: an entry has the offset of an object, or the object stream of an
    // object and its index in that stream.
    const table = objectAt(start) as PDFStream;
    trailer = table.dict;
    const rows = await inflate(table.raw);
    const widths = table.dict.W as number[];
    const row = widths[0] + widths[1] + widths[2];
    const field = (at: number, width: number) => {
      let value = 0;
      for (let i = 0; i < width; i += 1) {
        value = value * 256 + rows[at + i];
      }
      return value;
    };
    const packed = new Map<number, number[]>();
    for (let num = 0; num * row < rows.length; num += 1) {
      const at = num * row;
      const type = field(at, widths[0]);
      if (type === 1) {
        offsets.set(num, field(at + widths[0], widths[1]));
      } else if (type === 2) {
        const stream = field(at + widths[0], widths[1]);
        packed.set(stream, [...(packed.get(stream) ?? []), num]);
      }
    }
    for (const stream of packed.keys()) {
      const container = object(stream) as PDFStream;

      const data = await inflate(container.raw);
      const header = new Parser(data, 0);
      const first = container.dict.First as number;
      for (let i = 0; i < (container.dict.N as number); i += 1) {
        const num = header.value() as number;
        const offset = header.value() as number;
        cache.set(num, new Parser(data, first + offset).value() as PDFValue);
      }
    }
  }
  const resolve = (value: PDFValue | undefined): PDFValue | undefined =>
    value instanceof PDFRef ? object(value.num) : value;
  const dictOf = (value: PDFValue | undefined): PDFDict => {
    const resolved = resolve(value);
    return resolved instanceof PDFStream ? resolved.dict : ((resolved ?? {}) as PDFDict);
  };
  const nameOf = (value: PDFValue | undefined): string | null => {
    const resolved = resolve(value);
    return resolved instanceof PDFName ? resolved.name : null;
  };
  const stringOf = (value: PDFValue | undefined): string | null => {
    const resolved = resolve(value);
    return resolved instanceof PDFString ? resolved.text : null;
  };
  const streamData = async (value: PDFValue | undefined): Promise<Uint8Array> => {
    const stream = resolve(value) as PDFStream;
    const filter = nameOf(stream.dict.Filter);
    return filter === 'FlateDecode' ? inflate(stream.raw) : stream.raw;
  };
  const root = dictOf(trailer.Root);
  const info = dictOf(trailer.Info);

  // The pages in their order.
  const pageRefs: number[] = [];
  const collect = (value: PDFValue | undefined) => {
    const node = dictOf(value);
    if (nameOf(node.Type) === 'Pages') {
      for (const kid of node.Kids as PDFValue[]) {
        collect(kid);
      }
    } else if (value instanceof PDFRef) {
      pageRefs.push(value.num);
    }
  };
  collect(root.Pages);
  const pageIndex = (value: PDFValue | undefined): number =>
    value instanceof PDFRef ? pageRefs.indexOf(value.num) : -1;

  // The fonts: a decoder of the bytes of a string for each font.
  const fontInfos = new Map<number, PDFFontInfo>();
  const decoders = new Map<number, (data: Uint8Array) => string>();
  const fontOf = async (
    ref: PDFRef,
  ): Promise<{ info: PDFFontInfo; decode: (data: Uint8Array) => string }> => {
    if (!decoders.has(ref.num)) {
      const font = dictOf(ref);
      const subtype = nameOf(font.Subtype) ?? '';
      const name = nameOf(font.BaseFont) ?? '';
      let embedded = false;
      let decode: (data: Uint8Array) => string;
      if (subtype === 'Type0') {
        const descendant = dictOf((resolve(font.DescendantFonts) as PDFValue[])[0]);
        const descriptor = dictOf(descendant.FontDescriptor);
        embedded = descriptor.FontFile2 !== undefined || descriptor.FontFile3 !== undefined;
        const map = new Map<number, string>();
        if (font.ToUnicode !== undefined) {
          const cmap = new Parser(await streamData(font.ToUnicode));
          const tokens: (PDFValue | PDFOperator)[] = [];
          while (!cmap.atEnd()) {
            tokens.push(cmap.value());
          }
          const code = (value: PDFValue | PDFOperator) => {
            const data = (value as PDFString).bytes;
            return data.length === 1 ? data[0] : data[0] * 256 + data[1];
          };
          const unicode = (value: PDFValue | PDFOperator) => {
            const data = (value as PDFString).bytes;
            let out = '';
            for (let i = 0; i + 1 < data.length; i += 2) {
              out += String.fromCharCode(data[i] * 256 + data[i + 1]);
            }
            return out;
          };
          for (let i = 0; i < tokens.length; i += 1) {
            const token = tokens[i];
            if (token instanceof PDFOperator && token.op === 'beginbfchar') {
              for (i += 1; !(tokens[i] instanceof PDFOperator); i += 2) {
                map.set(code(tokens[i]), unicode(tokens[i + 1]));
              }
            } else if (token instanceof PDFOperator && token.op === 'beginbfrange') {
              for (i += 1; !(tokens[i] instanceof PDFOperator); i += 3) {
                const low = code(tokens[i]);
                const high = code(tokens[i + 1]);
                const target = tokens[i + 2];
                for (let c = low; c <= high; c += 1) {
                  if (Array.isArray(target)) {
                    map.set(c, unicode(target[c - low]));
                  } else {
                    const base = unicode(target);
                    map.set(
                      c,
                      base.slice(0, -1) +
                        String.fromCharCode(base.charCodeAt(base.length - 1) + c - low),
                    );
                  }
                }
              }
            }
          }
        }
        decode = (data) => {
          let out = '';
          for (let i = 0; i + 1 < data.length; i += 2) {
            out += map.get(data[i] * 256 + data[i + 1]) ?? '\uFFFD';
          }
          return out;
        };
      } else {
        decode = (data) => {
          let out = '';
          for (const byte of data) {
            out += String.fromCharCode(WIN_ANSI[byte] ?? byte);
          }
          return out;
        };
      }
      const fontInfo = { name, subtype, embedded };
      fontInfos.set(ref.num, fontInfo);
      decoders.set(ref.num, decode);
    }
    return { info: fontInfos.get(ref.num)!, decode: decoders.get(ref.num)! };
  };

  // The content of each page.
  const pages: PDFPageInfo[] = [];
  const unmarkedTexts: PDFTextItem[] = [];
  /** The text of each marked content id of each page. */
  const markedText: Map<number, string>[] = [];
  for (const ref of pageRefs) {
    const page = dictOf(new PDFRef(ref));
    const box = resolve(page.MediaBox) as number[];
    const [width, height] = [box[2] - box[0], box[3] - box[1]];
    const resources = dictOf(page.Resources);
    const fontDict = dictOf(resources.Font);
    const fontNames: string[] = [];
    for (const key of Object.keys(fontDict)) {
      fontNames.push((await fontOf(fontDict[key] as PDFRef)).info.name);
    }
    const contents = resolve(page.Contents);
    const streams = Array.isArray(contents) ? contents : [page.Contents];
    const parts: Uint8Array[] = [];
    for (const stream of streams) {
      parts.push(await streamData(stream as PDFValue));
    }
    const data = new Uint8Array(parts.reduce((sum, part) => sum + part.length + 1, 0));
    let offset = 0;
    for (const part of parts) {
      data.set(part, offset);
      offset += part.length + 1;
      data[offset - 1] = 10;
    }
    const texts: PDFTextItem[] = [];
    const rects: PDFRectItem[] = [];
    const images: PDFImageItem[] = [];
    const xobjects = dictOf(resources.XObject);
    const marks = new Map<number, string>();
    /** The `/ActualText` of each marked content id. */
    const actuals = new Map<number, string>();
    const parser = new Parser(data);
    const operands: (PDFValue | PDFOperator)[] = [];
    let ctm: Matrix = [1, 0, 0, 1, 0, 0];
    const stack: { ctm: Matrix; fill: string; stroke: string }[] = [];
    let tm: Matrix = [1, 0, 0, 1, 0, 0];
    let font: { info: PDFFontInfo; decode: (data: Uint8Array) => string } | null = null;
    let size = 0;
    let fill = '#000000';
    let stroke = '#000000';
    const marked: {
      tag: string;
      mcid: number | null;
      type: string | null;
      actual: string | null;
    }[] = [];
    let path: [number, number, number, number][] = [];
    // The points of a path of lines and curves.
    let points: [number, number][] = [];
    const currentMcid = () => {
      for (let i = marked.length - 1; i >= 0; i -= 1) {
        if (marked[i].mcid !== null) {
          return marked[i].mcid;
        }
      }
      return null;
    };
    const artifact = () => marked.find((item) => item.tag === 'Artifact') ?? null;
    const currentActual = () => {
      for (let i = marked.length - 1; i >= 0; i -= 1) {
        if (marked[i].actual !== null) {
          return marked[i].actual;
        }
      }
      return null;
    };
    while (!parser.atEnd()) {
      const token = parser.value();
      if (!(token instanceof PDFOperator)) {
        operands.push(token);
        continue;
      }
      const args = operands.splice(0) as PDFValue[];
      switch (token.op) {
        case 'q':
          stack.push({ ctm, fill, stroke });
          break;
        case 'Q':
          ({ ctm, fill, stroke } = stack.pop()!);
          break;
        case 'cm':
          ctm = multiply(args as Matrix, ctm);
          break;
        case 'BT':
          tm = [1, 0, 0, 1, 0, 0];
          break;
        case 'Tm':
          tm = args as Matrix;
          break;
        case 'Tf':
          font = await fontOf(dictOf(resources.Font)[(args[0] as PDFName).name] as PDFRef);
          size = args[1] as number;
          break;
        case 'rg':
        case 'sc':
        case 'scn':
          if (args.length >= 3) {
            fill = colorHex(args as number[]);
          }
          break;
        case 'RG':
        case 'SC':
        case 'SCN':
          if (args.length >= 3) {
            stroke = colorHex(args as number[]);
          }
          break;
        case 'TJ':
        case 'Tj': {
          const items = token.op === 'TJ' ? (args[0] as PDFValue[]) : [args[0]];
          let value = '';
          for (const item of items) {
            if (item instanceof PDFString) {
              value += font!.decode(item.bytes);
            }
          }
          const [x, y] = apply(multiply(tm, ctm), 0, 0);
          const mcid = currentMcid();
          const art = artifact();
          const item: PDFTextItem = {
            text: value,
            x,
            y: height - y,
            font: font!.info.name,
            size,
            color: fill,
            mcid,
            artifact: art !== null,
            artifactType: art?.type ?? null,
            marked: mcid !== null || art !== null,
            actualText: currentActual(),
          };
          texts.push(item);
          if (!item.marked) {
            unmarkedTexts.push(item);
          }
          if (mcid !== null) {
            marks.set(mcid, (marks.get(mcid) ?? '') + value);
          }
          break;
        }
        case 're':
          path.push(args as [number, number, number, number]);
          break;
        case 'm':
        case 'l':
          points.push([args[0] as number, args[1] as number]);
          break;
        case 'c':
          points.push(
            [args[0] as number, args[1] as number],
            [args[2] as number, args[3] as number],
            [args[4] as number, args[5] as number],
          );
          break;
        case 'Do': {
          const ref = xobjects[(args[0] as PDFName).name];
          const xobject = dictOf(ref);
          if (nameOf(xobject.Subtype) === 'Image') {
            const [x1, y1] = apply(ctm, 0, 0);
            const [x2, y2] = apply(ctm, 1, 1);
            const art = artifact();
            images.push({
              x: Math.min(x1, x2),
              y: height - Math.max(y1, y2),
              width: Math.abs(x2 - x1),
              height: Math.abs(y2 - y1),
              object: ref instanceof PDFRef ? ref.num : -1,
              pixelWidth: xobject.Width as number,
              pixelHeight: xobject.Height as number,
              filter: nameOf(xobject.Filter),
              colorSpace: nameOf(xobject.ColorSpace),
              softMask: xobject.SMask !== undefined,
              mcid: currentMcid(),
              artifact: art !== null,
            });
          }
          break;
        }
        case 'f':
        case 'f*':
        case 'S':
        case 'B': {
          if (points.length > 0) {
            const matrix = ctm;
            const mapped = points.map(([px, py]) => apply(matrix, px, py));
            const xs = mapped.map((point) => point[0]);
            const ys = mapped.map((point) => point[1]);
            rects.push({
              x: Math.min(...xs),
              y: height - Math.max(...ys),
              width: Math.max(...xs) - Math.min(...xs),
              height: Math.max(...ys) - Math.min(...ys),
              color: token.op === 'S' ? stroke : fill,
              stroke: token.op === 'S',
              artifact: artifact() !== null,
              mcid: currentMcid(),
              path: true,
            });
            points = [];
          }
          for (const [x, y, w, h] of path) {
            const [x1, y1] = apply(ctm, x, y);
            const [x2, y2] = apply(ctm, x + w, y + h);
            rects.push({
              x: Math.min(x1, x2),
              y: height - Math.max(y1, y2),
              width: Math.abs(x2 - x1),
              height: Math.abs(y2 - y1),
              color: token.op === 'S' ? stroke : fill,
              stroke: token.op === 'S',
              artifact: artifact() !== null,
              mcid: currentMcid(),
              path: false,
            });
          }
          path = [];
          break;
        }
        case 'n':
          path = [];
          points = [];
          break;
        case 'BMC':
          marked.push({ tag: (args[0] as PDFName).name, mcid: null, type: null, actual: null });
          break;
        case 'BDC': {
          const properties = args[1] as PDFDict;
          const mcid = typeof properties?.MCID === 'number' ? properties.MCID : null;
          const actual = stringOf(properties?.ActualText);
          marked.push({
            tag: (args[0] as PDFName).name,
            mcid,
            type: nameOf(properties?.Type),
            actual,
          });
          if (mcid !== null && actual !== null) {
            actuals.set(mcid, actual);
          }
          break;
        }
        case 'EMC':
          marked.pop();
          break;
        default:
          break;
      }
    }
    const links: PDFLinkItem[] = [];
    for (const annotation of (resolve(page.Annots) as PDFValue[] | undefined) ?? []) {
      const dict = dictOf(annotation);
      if (nameOf(dict.Subtype) !== 'Link') {
        continue;
      }
      const [x1, y1, x2, y2] = resolve(dict.Rect) as number[];
      const action = dictOf(dict.A);
      links.push({
        x: x1,
        y: height - y2,
        width: x2 - x1,
        height: y2 - y1,
        uri: nameOf(action.S) === 'URI' ? stringOf(action.URI) : null,
        destination: nameOf(action.S) === 'GoTo' ? stringOf(action.D) : null,
        contents: stringOf(dict.Contents),
        structParent: typeof dict.StructParent === 'number',
      });
    }
    pages.push({ width, height, texts, rects, images, links, fonts: fontNames });
    // The actual text replaces the drawn text of its marked content.
    for (const [mcid, actual] of actuals) {
      marks.set(mcid, actual);
    }
    markedText.push(marks);
  }

  const placeOf = (value: PDFValue | undefined): PDFPlace => {
    const array = resolve(value) as PDFValue[] | undefined;
    if (!Array.isArray(array)) {
      return { page: -1, x: null, y: null };
    }
    const page = pageIndex(array[0]);
    const height = pages[page]?.height ?? 0;
    const kind = nameOf(array[1]);
    if (kind === 'XYZ') {
      return {
        page,
        x: typeof array[2] === 'number' ? array[2] : null,
        y: typeof array[3] === 'number' ? height - array[3] : null,
      };
    }
    return { page, x: null, y: null };
  };

  // The named destinations.
  const destinations = new Map<string, PDFPlace>();
  const names = dictOf(root.Names);
  const visitNames = (value: PDFValue | undefined) => {
    const node = dictOf(value);
    const list = resolve(node.Names) as PDFValue[] | undefined;
    if (list !== undefined) {
      for (let i = 0; i + 1 < list.length; i += 2) {
        destinations.set(stringOf(list[i]) ?? '', placeOf(list[i + 1]));
      }
    }
    for (const kid of (resolve(node.Kids) as PDFValue[] | undefined) ?? []) {
      visitNames(kid);
    }
  };
  if (names.Dests !== undefined) {
    visitNames(names.Dests);
  }

  // The outline.
  const outlineOf = (value: PDFValue | undefined): PDFOutlineEntry[] => {
    const entries: PDFOutlineEntry[] = [];
    let item = value;
    while (item !== undefined) {
      const dict = dictOf(item);
      entries.push({
        title: stringOf(dict.Title) ?? '',
        ...placeOf(dict.Dest),
        children: outlineOf(dict.First),
      });
      item = dict.Next;
    }
    return entries;
  };
  const outline = root.Outlines === undefined ? [] : outlineOf(dictOf(root.Outlines).First);

  // The structure tree. A kid list is an array, one value, or nothing.
  const listOf = (value: PDFValue | undefined): PDFValue[] => {
    const resolved = resolve(value);
    if (Array.isArray(resolved)) {
      return resolved;
    }
    return resolved === undefined || resolved === null ? [] : [value!];
  };
  const elementOf = (value: PDFValue | undefined, inheritedPage: number): PDFElement => {
    const dict = dictOf(value);
    const page = dict.Pg === undefined ? inheritedPage : pageIndex(dict.Pg);
    const children: PDFElement[] = [];
    const content: { page: number; mcid: number }[] = [];
    let annotations = 0;
    let textValue = '';
    const kids = listOf(dict.K);
    for (const kid of kids) {
      const resolved = resolve(kid);
      if (typeof resolved === 'number') {
        content.push({ page, mcid: resolved });
        textValue += markedText[page]?.get(resolved) ?? '';
      } else if (resolved !== null && typeof resolved === 'object' && !Array.isArray(resolved)) {
        const kidDict = resolved as PDFDict;
        const type = nameOf(kidDict.Type);
        if (type === 'MCR') {
          const mcrPage = pageIndex(kidDict.Pg);
          content.push({ page: mcrPage, mcid: kidDict.MCID as number });
          textValue += markedText[mcrPage]?.get(kidDict.MCID as number) ?? '';
        } else if (type === 'OBJR') {
          annotations += 1;
        } else {
          const child = elementOf(kid, page);
          children.push(child);
          textValue += child.text;
        }
      }
    }
    const attributes: { [key: string]: string | number | number[] | string[] } = {};
    const attributeDict = dictOf(dict.A);
    for (const key of Object.keys(attributeDict)) {
      const value = resolve(attributeDict[key]);
      if (value instanceof PDFName) {
        attributes[key] = value.name;
      } else if (typeof value === 'number') {
        attributes[key] = value;
      } else if (Array.isArray(value)) {
        attributes[key] = value.every((item) => item instanceof PDFString)
          ? value.map((item) => stringOf(item) ?? '')
          : (value as number[]);
      }
    }
    const actualText = stringOf(dict.ActualText);
    return {
      type: nameOf(dict.S) ?? '',
      lang: stringOf(dict.Lang),
      alt: stringOf(dict.Alt),
      actualText,
      title: stringOf(dict.T),
      attributes,
      id: stringOf(dict.ID),
      children,
      content,
      annotations,
      // The actual text of an element replaces the text of its content.
      text: actualText ?? textValue,
    };
  };
  let structure: PDFElement[] | null = null;
  const ids: [string, string][] = [];
  if (root.StructTreeRoot !== undefined) {
    const treeRoot = dictOf(root.StructTreeRoot);
    structure = listOf(treeRoot.K).map((kid) => elementOf(kid, -1));
    const names = (resolve(dictOf(treeRoot.IDTree).Names) as PDFValue[] | undefined) ?? [];
    for (let i = 0; i + 1 < names.length; i += 2) {
      ids.push([stringOf(names[i]) ?? '', nameOf(dictOf(names[i + 1]).S) ?? '']);
    }
  }
  let pdfUA: number | null = null;
  if (root.Metadata !== undefined) {
    const xmp = new TextDecoder().decode(await streamData(root.Metadata));
    const part = /<pdfuaid:part>\s*(\d+)\s*<\/pdfuaid:part>/.exec(xmp);
    pdfUA = part === null ? null : Number(part[1]);
  }
  return {
    version,
    pdfUA,
    title: stringOf(info.Title),
    author: stringOf(info.Author),
    subject: stringOf(info.Subject),
    keywords: stringOf(info.Keywords),
    lang: stringOf(root.Lang),
    marked: dictOf(root.MarkInfo).Marked === true,
    displayDocTitle: dictOf(root.ViewerPreferences).DisplayDocTitle === true,
    pages,
    fonts: Array.from(fontInfos.values()),
    destinations,
    outline,
    structure,
    ids,
    unmarkedTexts,
  };
}

/** Each element of a structure tree in document order, with its depth. */
export function flattenElements(
  elements: readonly PDFElement[],
  depth = 0,
): { readonly element: PDFElement; readonly depth: number }[] {
  return elements.flatMap((element) => [
    { element, depth },
    ...flattenElements(element.children, depth + 1),
  ]);
}

/** The text of a page in the order of the content stream. */
export function pageText(page: PDFPageInfo): string {
  return page.texts.map((item) => item.text).join('');
}
