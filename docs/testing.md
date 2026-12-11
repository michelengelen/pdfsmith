# Testing

This page shows how to test the PDF files of your application with the entry `pdfsmith/testing`.

Guides: [Get started](./getting-started.md) | [Input](./input.md) | [HTML](./html.md) | [Options](./options.md) | [Accessibility](./accessibility.md) | [Testing](./testing.md) | [README](../README.md)

## What the entry has

`pdfsmith/testing` has a reader of the files that `pdfsmith` writes, and makers of small image files. It needs no library, and it runs in Node and in a browser.

| Export            | Use                                                      |
| :---------------- | :------------------------------------------------------- |
| `readPDF`         | Reads the bytes of a file, and gives its content as data |
| `pageText`        | Gives the text of one page                               |
| `flattenElements` | Gives each element of the structure tree in one list     |
| `makePNG`         | Makes a PNG file                                         |
| `makeJPEG`        | Makes a JPEG file                                        |
| `dataUrl`         | Makes a `data:` URL from the bytes of a file             |

- The reader reads the files of `pdfsmith`. It is not a general reader of PDF, and it can throw an error for another file.
- The entry also has `withChunk`, `withSegment`, and the classes `PDFName`, `PDFRef`, `PDFStream`, and `PDFString` for low-level tests. This page does not show them.

## Read a file (`readPDF`)

Render the bytes with `renderPDFBytes`, and pass them to `readPDF`. The function gives a promise of the content of the file.

```ts
import { renderPDFBytes } from 'pdfsmith';
import { flattenElements, pageText, readPDF } from 'pdfsmith/testing';

const bytes = await renderPDFBytes({
  title: 'Report',
  blocks: [{ kind: 'heading', content: 'Report' }, 'The text of the report.'],
});
const file = await readPDF(bytes);

console.log(file.title);
console.log(file.pages.length);
console.log(pageText(file.pages[0]));
console.log(flattenElements(file.structure!).map(({ element }) => element.type));
```

The sample writes these lines:

```text
Report
1
ReportThe text of the report.
[ 'Document', 'H1', 'P' ]
```

- `pageText(page)` joins the texts of a page in the order of the file, without a separator. So a test looks for a part of the text.
- `pageText` also has the text of the header and of the footer.
- `flattenElements(elements)` gives a list of `{ element, depth }` in the order of the document. The `depth` of a root element is 0.
- `file.structure` is `null` for a file without a structure tree. A file of `pdfsmith` always has one.

## The fields of the result

`readPDF` gives an object of the type `PDFFile`. Each position is in points from the top-left corner of the page.

| Field             | Value                                                                            |
| :---------------- | :------------------------------------------------------------------------------- |
| `version`         | The version of PDF of the file, for example `'1.7'`                              |
| `title`           | The title, or `null`                                                             |
| `author`          | The author, or `null`                                                            |
| `subject`         | The subject, or `null`                                                           |
| `keywords`        | The keywords as one text, or `null`                                              |
| `lang`            | The language of the document, or `null`                                          |
| `marked`          | `true` for a tagged file                                                         |
| `displayDocTitle` | `true` when a reader of PDF shows the title in place of the file name            |
| `pdfUA`           | The part of PDF/UA that the file claims, for example `1`. `null` without a claim |
| `pages`           | The pages. See "A page"                                                          |
| `fonts`           | The fonts: `name`, `subtype`, and `embedded`                                     |
| `outline`         | The outline: each entry has `title`, `page`, `x`, `y`, and `children`            |
| `destinations`    | A `Map` of the named destinations. Each one has `page`, `x`, and `y`             |
| `structure`       | The root elements of the structure tree. See "A structure element"               |
| `ids`             | The ids of the structure tree: a list of pairs such as `['c6', 'TH']`            |
| `unmarkedTexts`   | The texts that are not in a tag and not in an artifact. An empty list is correct |

- `page` in an entry of the outline and in a destination is the index of the page, from 0.
- `embedded` is `true` for a font file of `fonts`, and `false` for a standard font.
- The name of a font from a font file has a prefix for its subset, for example `BZZZZZ+ArialMT`.

### A page

| Field    | Value                                         |
| :------- | :-------------------------------------------- |
| `width`  | The width of the page in points               |
| `height` | The height of the page in points              |
| `texts`  | The texts that the page draws                 |
| `rects`  | The rectangles that the page fills or strokes |
| `images` | The images that the page draws                |
| `links`  | The link annotations of the page              |
| `fonts`  | The names of the fonts of the page            |

The type of a page is `PDFPageInfo` of `pdfsmith/testing`. The entry `pdfsmith` has another type with the same name, for the header and the footer.

The items of a page have these fields:

| Item  | Fields                                                                                                                     |
| :---- | :------------------------------------------------------------------------------------------------------------------------- |
| Text  | `text`, `x`, `y`, `font`, `size`, `color`, `mcid`, `artifact`, `artifactType`, `marked`, `actualText`                      |
| Rect  | `x`, `y`, `width`, `height`, `color`, `stroke`, `artifact`, `mcid`, `path`                                                 |
| Image | `x`, `y`, `width`, `height`, `object`, `pixelWidth`, `pixelHeight`, `filter`, `colorSpace`, `softMask`, `mcid`, `artifact` |
| Link  | `x`, `y`, `width`, `height`, `uri`, `destination`, `contents`, `structParent`                                              |

- A paragraph gives one text item for each line, and one more for each change of the look in a line.
- The `y` of a text is its base line. The `font` is the name of the font, for example `Helvetica-Bold`.
- A `color` is a text of the form `#RRGGBB`.
- `artifact` is `true` for content that is not a part of the document for a screen reader, such as the footer.
- The `artifactType` of the header and of the footer is `'Pagination'`.
- The `filter` of an image is `'FlateDecode'` for a PNG file and `'DCTDecode'` for a JPEG file.
- The `width` and the `height` of an image are in points. `pixelWidth` and `pixelHeight` are the size of the image file.
- A link to an address has `uri`. A link to an anchor has `destination`, which is a key of `file.destinations`.
- The types `PDFTextItem`, `PDFRectItem`, `PDFImageItem`, and `PDFLinkItem` have the documentation of each field.

### A structure element

| Field         | Value                                                                            |
| :------------ | :------------------------------------------------------------------------------- |
| `type`        | The type of the tag, for example `'H1'`, `'P'`, `'Table'`, `'TH'`, or `'Figure'` |
| `text`        | The text of the element and of each element in it                                |
| `alt`         | The alternative text, or `null`                                                  |
| `lang`        | The language, or `null`                                                          |
| `actualText`  | The text that replaces the content of the element, or `null`                     |
| `title`       | The title of the element, or `null`                                              |
| `id`          | The id of the element, or `null`                                                 |
| `attributes`  | The attributes, for example `{ O: 'Table', Scope: 'Column' }` for a header cell  |
| `children`    | The elements in the element                                                      |
| `content`     | The marked content of the element: a list of `{ page, mcid }`                    |
| `annotations` | The number of annotations of the element. A link has one                         |

## Make image files (`makePNG` and `makeJPEG`)

Make the image files of a test by code, so the test needs no file on a disk.

```ts
import { renderPDFBytes } from 'pdfsmith';
import { makeJPEG, makePNG, readPDF } from 'pdfsmith/testing';

// A red PNG file of 120 by 40 pixels, half transparent.
const png = await makePNG(120, 40, { color: 'rgba', pixel: () => [255, 0, 0, 128] });
// A gray JPEG file of 64 by 64 pixels.
const jpeg = makeJPEG(64, 64);

const bytes = await renderPDFBytes(
  {
    blocks: [
      { kind: 'image', src: 'logo.png', alt: 'The logo' },
      { kind: 'image', src: 'photo.jpg', alt: 'A photo' },
    ],
  },
  { resolveImage: (src) => (src === 'logo.png' ? png : jpeg) },
);

const file = await readPDF(bytes);
for (const image of file.pages[0].images) {
  console.log(image.pixelWidth, image.pixelHeight, image.filter, image.softMask);
}
```

The sample writes these lines:

```text
120 40 FlateDecode true
64 64 DCTDecode false
```

- `makePNG(width, height, options)` gives a promise of the bytes of a PNG file.
- `makeJPEG(width, height, shade)` gives the bytes of a JPEG file with one gray channel. It gives no promise.
- `dataUrl(bytes, type)` gives a `data:` URL, for example `dataUrl(png, 'image/png')`. The default of `resolveImage` in Node reads it, so the test needs no option.

`makePNG` has these options:

| Option         | Value                                                                      | Default      |
| :------------- | :------------------------------------------------------------------------- | :----------- |
| `color`        | `'gray'`, `'rgb'`, or `'rgba'`                                             | `'rgb'`      |
| `pixel`        | A function `(x, y)` that gives the channels of a pixel, each from 0 to 255 | A color ramp |
| `headerWidth`  | A false width in the header of the file, for a test of a broken file       | The width    |
| `headerHeight` | A false height in the header of the file, for a test of a broken file      | The height   |
| `filter`       | The filter byte of each row. The value 9 makes a broken file               | 0            |

- For `'gray'`, the function `pixel` gives one channel. For `'rgb'` it gives three channels, and for `'rgba'` it gives four.
- The function `shade(column, row)` of `makeJPEG` gives the value of each block of 8 by 8 pixels, from 0 to 255.

## Write a test with Vitest

The sample has a module of an application and its test. The module makes the input of an invoice and renders it.

1. Save this code as `invoice.ts`:

   ```ts
   import { renderPDFBytes } from 'pdfsmith';
   import type { PDFRenderInput } from 'pdfsmith';

   export interface Invoice {
     readonly number: string;
     /** The address of the logo. */
     readonly logo: string;
     readonly lines: readonly { readonly item: string; readonly price: string }[];
   }

   export function invoiceInput(invoice: Invoice): PDFRenderInput {
     return {
       title: `Invoice ${invoice.number}`,
       lang: 'en',
       blocks: [
         { kind: 'image', src: invoice.logo, alt: 'The logo of the company' },
         { kind: 'heading', content: `Invoice ${invoice.number}` },
         {
           kind: 'table',
           headerRows: 1,
           rows: [['Item', 'Price'], ...invoice.lines.map((line) => [line.item, line.price])],
         },
       ],
     };
   }

   export function renderInvoice(invoice: Invoice): Promise<Uint8Array> {
     return renderPDFBytes(invoiceInput(invoice), {
       footer: ({ pageNumber, pageCount }) => `Page ${pageNumber} of ${pageCount}`,
     });
   }
   ```

2. Save this code as `invoice.test.ts`:

   ```ts
   // @vitest-environment node
   import { beforeAll, describe, expect, it } from 'vitest';
   import { dataUrl, flattenElements, makePNG, pageText, readPDF } from 'pdfsmith/testing';
   import type { PDFFile } from 'pdfsmith/testing';
   import { renderInvoice } from './invoice';

   describe('the PDF file of an invoice', () => {
     let file: PDFFile;

     beforeAll(async () => {
       const logo = dataUrl(await makePNG(120, 40), 'image/png');
       const bytes = await renderInvoice({
         number: '1001',
         logo,
         lines: [
           { item: 'Paper', price: '12.00' },
           { item: 'Ink', price: '30.00' },
         ],
       });
       file = await readPDF(bytes);
     });

     it('has the title and the language', () => {
       expect(file.title).toBe('Invoice 1001');
       expect(file.lang).toBe('en');
     });

     it('has one page with each line of the invoice', () => {
       expect(file.pages).toHaveLength(1);
       const text = pageText(file.pages[0]);
       expect(text).toContain('Paper');
       expect(text).toContain('30.00');
     });

     it('has the page number in the footer', () => {
       const footer = file.pages[0].texts.filter((item) => item.artifact);
       expect(footer.map((item) => item.text)).toEqual(['Page 1 of 1']);
     });

     it('has the logo with its alternative text', () => {
       expect(file.pages[0].images).toHaveLength(1);
       const figures = flattenElements(file.structure!).filter(
         ({ element }) => element.type === 'Figure',
       );
       expect(figures.map(({ element }) => element.alt)).toEqual(['The logo of the company']);
     });

     it('has a table with two header cells', () => {
       const cells = flattenElements(file.structure!).filter(
         ({ element }) => element.type === 'TH',
       );
       expect(cells.map(({ element }) => element.text)).toEqual(['Item', 'Price']);
     });

     it('has no text outside the tags and the artifacts', () => {
       expect(file.marked).toBe(true);
       expect(file.unmarkedTexts).toEqual([]);
     });
   });
   ```

3. Run the test:

   ```bash
   npx vitest run invoice.test.ts
   ```

- The render does not run in jsdom. The comment `// @vitest-environment node` runs the file in Node when the project uses jsdom.
- The test makes the logo with `makePNG` and `dataUrl`. So the test sends no request, and it needs no option `resolveImage`.
- To test the content that the render changed or dropped, collect the entries of `onReport`. See [Get the report](./options.md#get-the-report-onreport).
- To test a file of PDF/UA-1, check that `file.pdfUA` is `1`. See [Accessibility](./accessibility.md).
