import { PDFRenderInput } from './index.cjs';

/** The options of `readHTML`. */
interface ReadHTMLOptions {
    /**
     * The address of the document. The reader resolves a relative address of a link or of an image
     * with it. Without it, a link with a relative address is text, and an image keeps its address.
     * @default The address of the element `base` of the document.
     */
    readonly baseURL?: string | undefined;
    /**
     * Called for each element that the reader does not put into the file, with the name of the
     * element: for example `style`, `svg`, `iframe`, `video`, and `input`.
     */
    readonly onSkip?: ((tagName: string) => void) | undefined;
}
/**
 * Reads a text of HTML and returns the input of a render: the title, the language, the
 * direction, and the blocks. Pass the result to `renderPDF` of `pdfsmith`.
 *
 * The reader knows headings, paragraphs, lists, tables, images, figures, quotes, code blocks,
 * rules, links, and the look of the text from the elements and the `style` attributes. It does
 * not read style sheets, and it skips scripts, forms, and embedded content.
 */
declare function readHTML(html: string, options?: ReadHTMLOptions): PDFRenderInput;

export { readHTML };
export type { ReadHTMLOptions };
