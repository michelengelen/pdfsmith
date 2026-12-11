// The members of `fontkit` 3.0 that the surface uses. The package has no types of its own.

declare module 'fontkit' {
  /** A font of one face. */
  export interface FontkitFont {
    readonly postscriptName: string;
    readonly unitsPerEm: number;
    readonly ascent: number;
    readonly descent: number;
    readonly lineGap: number;
    hasGlyphForCodePoint(codePoint: number): boolean;
    /**
     * Shapes a text. A run from right to left comes back in the visual order. Without `direction`,
     * the script of the first letter decides it.
     */
    layout(
      text: string,
      features?: { readonly [feature: string]: boolean } | readonly string[],
      script?: string,
      language?: string,
      direction?: 'ltr' | 'rtl',
    ): unknown;
  }

  /** Reads a font file. A collection of fonts has no `layout`. */
  export function create(data: Uint8Array): FontkitFont | { readonly fonts: unknown };
}
