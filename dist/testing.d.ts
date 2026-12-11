/**
 * A reader of PDF files for the tests. It reads the files that
 * `pdfkit` writes: the cross-reference table, the objects, the content streams, the fonts, the
 * link annotations, the named destinations, the outline, the image objects, and the structure tree
 * with the marked content of each element. It needs no library: `DecompressionStream` inflates the
 * streams in Node and in each browser.
 *
 * Each position is in points from the top-left corner of the page.
 */
/** A name of PDF, for example `/Type`. */
declare class PDFName {
    readonly name: string;
    constructor(name: string);
}
/** A reference to an object: `12 0 R`. */
declare class PDFRef {
    readonly num: number;
    constructor(num: number);
}
/** A string of PDF as its bytes. */
declare class PDFString {
    readonly bytes: Uint8Array;
    constructor(bytes: Uint8Array);
    /** The text: UTF-16BE with a byte order mark, or one byte for each character. */
    get text(): string;
}
/** A stream: its dictionary and its raw bytes. */
declare class PDFStream {
    readonly dict: PDFDict;
    readonly raw: Uint8Array;
    constructor(dict: PDFDict, raw: Uint8Array);
}
type PDFValue = number | boolean | null | PDFName | PDFRef | PDFString | PDFStream | PDFValue[] | PDFDict;
interface PDFDict {
    readonly [key: string]: PDFValue;
}
/** A text that a page draws. */
interface PDFTextItem {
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
interface PDFRectItem {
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
interface PDFImageItem {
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
interface PDFLinkItem {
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
interface PDFPageInfo {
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
interface PDFPlace {
    readonly page: number;
    readonly x: number | null;
    readonly y: number | null;
}
interface PDFOutlineEntry extends PDFPlace {
    readonly title: string;
    readonly children: readonly PDFOutlineEntry[];
}
/** A structure element with the text of its marked content. */
interface PDFElement {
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
    readonly content: readonly {
        readonly page: number;
        readonly mcid: number;
    }[];
    /** The number of annotations of the element. */
    readonly annotations: number;
    /** The text of the element and of each descendant, or the actual text of the element. */
    readonly text: string;
}
interface PDFFontInfo {
    readonly name: string;
    readonly subtype: string;
    /** Whether the file has the program of the font. */
    readonly embedded: boolean;
}
interface PDFFile {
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
/** Reads a PDF file from its bytes. */
declare function readPDF(bytes: Uint8Array): Promise<PDFFile>;
/** Each element of a structure tree in document order, with its depth. */
declare function flattenElements(elements: readonly PDFElement[], depth?: number): {
    readonly element: PDFElement;
    readonly depth: number;
}[];
/** The text of a page in the order of the content stream. */
declare function pageText(page: PDFPageInfo): string;

/**
 * Image files for the tests, made by code in Node and in a browser. No image file comes into the repository from another place.
 *
 * - `makePNG` writes a PNG file with `CompressionStream`: gray, RGB, or RGBA, with an optional
 *   false size in its header.
 * - `makeJPEG` writes a baseline JPEG file of one gray channel. Each block of 8 by 8 pixels has
 *   one value, so the file needs only the DC coefficients.
 */
interface PNGOptions {
    /** `gray`, `rgb`, or `rgba`. */
    readonly color?: 'gray' | 'rgb' | 'rgba';
    /** The width and the height that the header gives, when they differ from the data. */
    readonly headerWidth?: number;
    readonly headerHeight?: number;
    /** The channels of a pixel, each from 0 to 255. */
    readonly pixel?: (x: number, y: number) => readonly number[];
    /** A filter byte for each row. 0 is the right value; 9 makes a broken file. */
    readonly filter?: number;
}
/** Writes a PNG file of `width` by `height` pixels. */
declare function makePNG(width: number, height: number, options?: PNGOptions): Promise<Uint8Array>;
/**
 * Writes a baseline JPEG file of one gray channel. `shade(column, row)` gives the value of each
 * block of 8 by 8 pixels, from 0 to 255.
 */
declare function makeJPEG(width: number, height: number, shade?: (column: number, row: number) => number): Uint8Array;
/** A `data:` URL of the bytes of a file. */
declare function dataUrl(bytes: Uint8Array, type: string): string;
/** A PNG file with one more chunk after its `IHDR` chunk. */
declare function withChunk(png: Uint8Array, type: string, data: Uint8Array): Uint8Array;
/** A JPEG file with one more segment after its start marker. */
declare function withSegment(jpeg: Uint8Array, marker: number, data: readonly number[]): Uint8Array;

export { PDFName, PDFRef, PDFStream, PDFString, dataUrl, flattenElements, makeJPEG, makePNG, pageText, readPDF, withChunk, withSegment };
export type { PDFDict, PDFElement, PDFFile, PDFFontInfo, PDFImageItem, PDFLinkItem, PDFOutlineEntry, PDFPageInfo, PDFPlace, PDFRectItem, PDFTextItem, PDFValue, PNGOptions };
