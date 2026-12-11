// The members of `pdfkit` 0.21 that the surface uses. The package has no types of its own.

declare module 'pdfkit' {
  /** The metrics of a standard font, from the modules `pdfkit/standard-fonts/*`. */
  export interface PDFStandardFontData {
    readonly name: string;
    readonly ascender: number;
    readonly descender: number;
    readonly bbox: readonly number[];
  }

  export interface PDFDocumentOptions {
    readonly pdfVersion?: '1.7' | undefined;
    readonly tagged?: boolean | undefined;
    readonly lang?: string | undefined;
    readonly displayTitle?: boolean | undefined;
    readonly info?:
      | {
          readonly Title?: string | undefined;
          readonly Author?: string | undefined;
          readonly Subject?: string | undefined;
          readonly Keywords?: string | undefined;
        }
      | undefined;
    readonly autoFirstPage?: boolean | undefined;
    readonly font?: null | undefined;
    readonly size?: readonly [number, number] | undefined;
    readonly margin?: number | undefined;
    readonly compress?: boolean | undefined;
  }

  /** A reference to an object of the file. */
  export interface PDFReference {
    readonly data: { [key: string]: unknown };
  }

  /** Marked content that a structure element gets. */
  export interface PDFStructureContent {
    readonly refs: readonly unknown[];
  }

  export interface PDFStructureOptions {
    readonly lang?: string | undefined;
    readonly alt?: string | undefined;
    readonly title?: string | undefined;
    /** The text that replaces the content for a reader of the text: `/ActualText`. */
    readonly actual?: string | undefined;
    /** The box of the element, in the coordinates of the page from the top: `x1 y1 x2 y2`. */
    readonly bbox?: readonly number[] | undefined;
  }

  /** An image that `openImage` read: a PNG or a JPEG file. */
  export interface PDFImageObject {
    readonly width: number;
    readonly height: number;
    /** The EXIF orientation of a JPEG file, from 1 to 8. */
    readonly orientation?: number | undefined;
  }

  export interface PDFImageOptions {
    readonly width?: number | undefined;
    readonly height?: number | undefined;
  }

  export interface PDFStructureElement {
    readonly dictionary: PDFReference;
    add(child: PDFStructureElement | PDFStructureContent): this;
    end(): void;
  }

  export interface PDFOutlineOptions {
    readonly top?: number | undefined;
    readonly left?: number | undefined;
    readonly zoom?: number | undefined;
    readonly fit?: boolean | undefined;
    readonly expanded?: boolean | undefined;
  }

  export interface PDFOutline {
    addItem(title: string, options?: PDFOutlineOptions): PDFOutline;
  }

  /** The place of a glyph of a shaped text. Each length is in 1/1000 of the font size. */
  export interface PDFGlyphPosition {
    /** The move to the next glyph: the width of the glyph with its kerning. */
    readonly xAdvance: number;
    readonly xOffset: number;
    readonly yOffset: number;
    /** The width of the glyph alone, as the font object of the file has it. */
    readonly advanceWidth: number;
  }

  /** A font of a document: a standard font or the subset of a font file. */
  export interface PDFDocumentFont {
    /** The name of the font in the resources of a page. */
    readonly id: string;
    ref(): PDFReference;
    /**
     * Shapes a text. Gives the code of each glyph as hex digits, and the place of each glyph. A
     * font file adds each glyph to its subset. With features, a font file shapes the whole text in
     * one call; without them, it shapes each word alone.
     */
    encode(
      text: string,
      features?: { readonly [feature: string]: boolean },
    ): [string[], PDFGlyphPosition[]];
  }

  export interface PDFMarkContentOptions {
    readonly type?: 'Pagination' | 'Layout' | undefined;
    /** The edges of the page that a pagination artifact is at, for example `Top`. */
    readonly attached?: readonly string[] | undefined;
    /** The text of a `Span` sequence for a reader of the text: `/ActualText`. */
    readonly actual?: string | undefined;
  }

  export interface PDFAnnotationOptions {
    readonly structParent?: PDFStructureElement | undefined;
    /** A `String` object: `pdfkit` writes a primitive string as a name. */
    // eslint-disable-next-line @typescript-eslint/no-wrapper-object-types
    readonly Contents?: String | undefined;
  }

  export interface PDFPage {
    readonly width: number;
    readonly height: number;
    /** The fonts of the resources of the page, by their name. */
    readonly fonts: { [id: string]: PDFReference };
  }

  export class PDFDocument {
    constructor(options?: PDFDocumentOptions);
    readonly page: PDFPage;
    readonly outline: PDFOutline;
    on(event: 'data', listener: (chunk: Uint8Array) => void): this;
    on(event: 'end', listener: () => void): this;
    on(event: 'error', listener: (error: unknown) => void): this;
    addPage(options?: {
      readonly size?: readonly [number, number] | undefined;
      readonly margin?: number | undefined;
    }): this;
    registerFont(name: string, source: unknown): this;
    font(name: string): this;
    /** The font of the last call of `font`. The member is internal to `pdfkit`. */
    readonly _font: PDFDocumentFont;
    /** Adds operators to the content of the page. */
    addContent(data: string): this;
    fillColor(color: string): this;
    strokeColor(color: string): this;
    lineWidth(width: number): this;
    rect(x: number, y: number, width: number, height: number): this;
    circle(x: number, y: number, radius: number): this;
    moveTo(x: number, y: number): this;
    lineTo(x: number, y: number): this;
    openImage(data: Uint8Array): PDFImageObject;
    image(image: PDFImageObject, x: number, y: number, options?: PDFImageOptions): this;
    fill(color?: string): this;
    stroke(color?: string): this;
    save(): this;
    restore(): this;
    struct(type: string, options?: PDFStructureOptions): PDFStructureElement;
    addStructure(element: PDFStructureElement): this;
    /** Adds a description to the XMP metadata of the file. */
    appendXML(xml: string): void;
    /** The root of the structure tree. */
    getStructTreeRoot(): PDFReference;
    markStructureContent(tag: string, options?: PDFMarkContentOptions): PDFStructureContent;
    markContent(tag: 'Artifact', options?: PDFMarkContentOptions): this;
    endMarkedContent(): this;
    link(
      x: number,
      y: number,
      width: number,
      height: number,
      url: string,
      options?: PDFAnnotationOptions,
    ): this;
    goTo(
      x: number,
      y: number,
      width: number,
      height: number,
      name: string,
      options?: PDFAnnotationOptions,
    ): this;
    addNamedDestination(name: string, fit: 'XYZ', x: number, y: number, zoom: null): void;
    end(): void;
  }

  export function registerStdFonts(...fonts: PDFStandardFontData[]): void;
}

declare module 'pdfkit/standard-fonts/*' {
  import type { PDFStandardFontData } from 'pdfkit';

  const data: PDFStandardFontData;
  export default data;
}
