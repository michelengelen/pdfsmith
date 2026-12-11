# Options

This page shows each option of the render with a sample that works, and it shows the errors of the render.

Guides: [Get started](./getting-started.md) | [Input](./input.md) | [HTML](./html.md) | [Options](./options.md) | [Accessibility](./accessibility.md) | [Testing](./testing.md) | [README](../README.md)

## Pass the options

The options are the second argument of `renderPDF` and of `renderPDFBytes`. Each option is optional.

```ts
import { renderPDFBytes } from 'pdfsmith';

const bytes = await renderPDFBytes(
  { title: 'Report', blocks: ['The text of the report.'] },
  { pageSize: 'letter', margin: '20mm' },
);
```

| Option                                                           | Use                                                   | Default                                                   |
| :--------------------------------------------------------------- | :---------------------------------------------------- | :-------------------------------------------------------- |
| [`pageSize`](#set-the-page-size-pagesize)                        | The size of the page                                  | `'a4'`                                                    |
| [`margin`](#set-the-margins-margin)                              | The margins of the page                               | `'1in'`                                                   |
| [`fonts`](#use-your-fonts-fonts-font-and-codefont)               | The font files of the text                            | The standard fonts of PDF                                 |
| [`font`](#use-your-fonts-fonts-font-and-codefont)                | The font family of the text                           | The first family of `fonts`, or `'Helvetica'`             |
| [`codeFont`](#use-your-fonts-fonts-font-and-codefont)            | The font family of code                               | `'Courier'`                                               |
| [`resolveImage`](#load-the-images-resolveimage-and-onimageerror) | A function that gives the file of an image            | `fetch` in a browser. Only `data:` URLs outside a browser |
| [`onImageError`](#load-the-images-resolveimage-and-onimageerror) | A function that gets each image that the render skips | No function                                               |
| [`header`](#add-a-header-and-a-footer-header-and-footer)         | A function that gives the header of a page            | No header                                                 |
| [`footer`](#add-a-header-and-a-footer-header-and-footer)         | A function that gives the footer of a page            | No footer                                                 |
| [`maxPages`](#limit-the-pages-maxpages)                          | The most pages of the file                            | No limit                                                  |
| [`signal`](#stop-the-render-signal)                              | An `AbortSignal` that stops the render                | No signal                                                 |
| [`onReport`](#get-the-report-onreport)                           | A function that gets each change of the content       | No function                                               |
| [`conformance`](#make-a-file-of-pdfua-1-conformance)             | The standard that the file claims                     | No claim                                                  |

- The type `PDFRenderOptions` has each option with its documentation.
- The samples of this page are ES modules for Node. Some samples have the types of TypeScript.
- In a browser, use `renderPDF` in place of `renderPDFBytes` to get a `Blob`.

## Set the page size (`pageSize`)

Pass `'a4'`, `'letter'`, or a width and a height in points.

```ts
import { renderPDFBytes } from 'pdfsmith';

const input = { blocks: ['The text of the report.'] };

// US Letter.
const letter = await renderPDFBytes(input, { pageSize: 'letter' });

// A width and a height in points: almost A5.
const a5 = await renderPDFBytes(input, { pageSize: { width: 420, height: 595 } });

// A4 with the long side as the width.
const landscape = await renderPDFBytes(input, { pageSize: { width: 841.89, height: 595.28 } });
```

- One point is 1/72 inch.
- `'a4'` is 595.28 by 841.89 points. It is the default.
- `'letter'` is 612 by 792 points.
- Each side of a page is from 72 to 14,400 points.

## Set the margins (`margin`)

Pass one to four CSS lengths in one text, in the order of the CSS property `margin`.

```ts
import { renderPDFBytes } from 'pdfsmith';

const input = { blocks: ['The text of the report.'] };

// The same margin on each side.
const equal = await renderPDFBytes(input, { margin: '20mm' });

// 1 inch at the top and the bottom, and 0.75 inch at the left and the right.
const two = await renderPDFBytes(input, { margin: '1in 0.75in' });

// The top, the right, the bottom, and the left.
const four = await renderPDFBytes(input, { margin: '25mm 20mm 30mm 20mm' });
```

- The units are `mm`, `cm`, `in`, `pt`, `pc`, and `px`. One `px` is 0.75 points.
- Put one space between two lengths. A length without a unit is an error, but `0` is correct.
- The default is `'1in'`.
- The margins must leave 1 inch at least for the text in each direction.
- The header is in the top margin, and the footer is in the bottom margin.

## Use your fonts (`fonts`, `font`, and `codeFont`)

Pass the bytes of each font file in `fonts`. The file gets a subset of each font.

In Node, read each font file with `readFile`:

```ts
import { readFile } from 'node:fs/promises';
import { renderPDFBytes } from 'pdfsmith';

const [regular, bold, mono] = await Promise.all([
  readFile('./fonts/Inter-Regular.ttf'),
  readFile('./fonts/Inter-Bold.ttf'),
  readFile('./fonts/RobotoMono-Regular.ttf'),
]);

const bytes = await renderPDFBytes(
  {
    blocks: [
      { kind: 'heading', content: 'Report' },
      { kind: 'paragraph', content: ['Run ', { text: 'npm test', code: true }, ' first.'] },
    ],
  },
  {
    fonts: [
      { family: 'Inter', data: regular },
      { family: 'Inter', weight: 'bold', data: bold },
      { family: 'Roboto Mono', data: mono },
    ],
    font: 'Inter',
    codeFont: 'Roboto Mono',
  },
);
```

In a browser, load each font file with `fetch`:

```ts
import { renderPDF } from 'pdfsmith';
import type { PDFRenderInput } from 'pdfsmith';

async function loadFont(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`The font file ${url} did not load.`);
  }
  return response.arrayBuffer();
}

export async function renderReport(input: PDFRenderInput): Promise<Blob> {
  const [regular, bold] = await Promise.all([
    loadFont('/fonts/Inter-Regular.ttf'),
    loadFont('/fonts/Inter-Bold.ttf'),
  ]);
  return renderPDF(input, {
    fonts: [
      { family: 'Inter', data: regular },
      { family: 'Inter', weight: 'bold', data: bold },
    ],
  });
}
```

An item of `fonts` has these fields:

| Field    | Value                                                  | Default    |
| :------- | :----------------------------------------------------- | :--------- |
| `family` | The name of the family. You select the name            | Necessary  |
| `data`   | The bytes of the file: a `Uint8Array` or `ArrayBuffer` | Necessary  |
| `weight` | `'normal'` or `'bold'`                                 | `'normal'` |
| `style`  | `'normal'` or `'italic'`                               | `'normal'` |

- The render reads TrueType and OpenType files with one font (`.ttf` and `.otf`). A file that it cannot read gives a `PDFSmithError`.
- A family name has letters, digits, spaces, `_`, and `-`. The list has 64 fonts at most.
- Two items with the same family, weight, and style give a `PDFSmithError`.
- `font` is the family of the text. Its default is the first family of `fonts`.
- `codeFont` is the family of code: a run with `code`, and the text of a code block. Its default is the standard font Courier.
- A heading and a run with `bold` use the weight `'bold'`. A run with `italic` uses the style `'italic'`. Pass a font file for each weight and each style that the document uses.
- A font that the render does not have gives a report entry `font`, and the text takes another font.
- A character that the font of its run does not have takes the first family of `fonts` that has it.
- A character that no font has is a box in the file, and it gives a report entry `glyph`.
- Without `fonts`, the file uses the standard fonts Helvetica and Courier. They have only the characters of Western European languages, and they are not a part of the file.

## Load the images (`resolveImage` and `onImageError`)

An image block has the address of its image in `src`. The render calls `resolveImage` with each address, and the function gives the file of the image.

### Read images from a disk in Node

Give the function a list of the folders that it can read. The sample skips each file outside these folders.

```ts
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { renderPDFBytes } from 'pdfsmith';

// The folders that the render can read.
const folders = [await realpath('./images')];

async function readImage(src: string): Promise<Uint8Array | null> {
  // `realpath` follows each link, and it rejects for a file that does not exist.
  const file = await realpath(path.resolve(src));
  const allowed = folders.some((folder) => file.startsWith(folder + path.sep));
  return allowed ? readFile(file) : null;
}

const bytes = await renderPDFBytes(
  { blocks: [{ kind: 'image', src: './images/chart.png', alt: 'The orders of each month' }] },
  { resolveImage: readImage },
);
```

### Load images from the hosts that you accept

Give the function a list of hosts. The sample skips each address of another host, and it accepts no redirect.

```ts
import { renderPDFBytes } from 'pdfsmith';

// The hosts that the render can send a request to.
const hosts = new Set(['images.example.com']);

async function fetchImage(src: string, signal: AbortSignal | undefined): Promise<Blob | null> {
  const url = new URL(src);
  if (url.protocol !== 'https:' || !hosts.has(url.hostname)) {
    return null;
  }
  const response = await fetch(url, { signal, redirect: 'error' });
  return response.ok ? response.blob() : null;
}

const bytes = await renderPDFBytes(
  {
    blocks: [
      { kind: 'image', src: 'https://images.example.com/chart.png', alt: 'The orders' },
      { kind: 'image', src: 'https://other.example.com/logo.png', alt: 'The logo' },
    ],
  },
  {
    resolveImage: (src, { signal }) => fetchImage(src, signal),
    onImageError: (src, error) => console.warn(`The file does not have the image ${src}.`, error),
  },
);
```

The sample writes one warning for the image of the host `other.example.com`. The error of the warning has this message:

```text
pdfsmith: The render got no image for an image of the document. The file gets the alternative text of the image in a frame in its place. Make the option `resolveImage` return the bytes of the image, or ignore this error to skip the image.
```

### The function `resolveImage`

- The first argument is the address of the image. The second argument has the `signal` of the render, or `undefined`.
- The function gives a `Blob`, an `ArrayBuffer`, or a `Uint8Array`, with or without a promise. A `Buffer` of Node is a `Uint8Array`.
- The render calls the function one time for each address, with four calls at the same time at most.
- The file can have PNG and JPEG images. Convert each other format to PNG or JPEG in the function.
- The value `null`, a rejection, and a file that the render cannot read skip the image.

A skipped image has these results:

- The file shows the alternative text of the image in a frame.
- The render calls `onImageError` one time with the address and the error.
- The render calls `onReport` with an entry that has the reason `image`.

### The defaults

| Environment                     | Default of `resolveImage`                                        |
| :------------------------------ | :--------------------------------------------------------------- |
| A page or a worker of a browser | `fetch` without a referrer. It reads 20 MB at most for one image |
| Node and each other environment | It reads only a `data:` URL, and it skips each other image       |

- In a browser, a request to another origin needs the CORS headers of that server.
- Outside a browser, the default sends no request. So a document cannot make a server send a request to a host of its network.
- Outside a browser, the first skipped image writes one warning to the console. The warning does not show when `NODE_ENV` is `production`.

### The limits

| Limit                         | Maximum       |
| :---------------------------- | :------------ |
| The images of one render      | 500           |
| The size of one image file    | 20 MB         |
| The pixels of one image       | 25,000,000    |
| The longest side of one image | 20,000 pixels |
| The size of all image files   | 200 MB        |

The render skips an image above a limit, and `onImageError` gets a `PDFSmithError` with the limit.

## Add a header and a footer (`header` and `footer`)

Pass a function for the header, for the footer, or for the two. The render calls each function one time for each page.

```ts
import { renderPDFBytes } from 'pdfsmith';

const bytes = await renderPDFBytes(
  {
    title: 'Report',
    blocks: [
      { kind: 'heading', content: 'Report' },
      'The text of the first page.',
      { kind: 'pageBreak' },
      { kind: 'heading', level: 2, content: 'Orders' },
      'The text of the second page.',
    ],
  },
  {
    header: ({ pageNumber, headings }) =>
      pageNumber === 1 ? null : { start: headings[0], end: 'Draft' },
    footer: ({ pageNumber, pageCount }) => `${pageNumber} / ${pageCount}`,
  },
);
```

The first page of this file has the footer `1 / 2` and no header. The second page has the header `Report` at the start edge and `Draft` at the end edge.

Each function gets one object with these fields:

| Field        | Value                                                                                      |
| :----------- | :----------------------------------------------------------------------------------------- |
| `pageNumber` | The number of the page, from 1                                                             |
| `pageCount`  | The number of pages of the file                                                            |
| `headings`   | The headings of the section at the top of the page, the heading of the highest level first |

Each function gives one of these values:

| Value                              | Result                                           |
| :--------------------------------- | :----------------------------------------------- |
| A text                             | The text is in the middle                        |
| An object `{ start, center, end }` | Each part is at its place. Each part is optional |
| `null`                             | The page has no header, or no footer             |

- The render calls the functions after the layout, so the page count is known.
- The start edge is the left edge of a document from left to right. It is the right edge of a document from right to left.
- `headings` gives a running header. On the second page of the sample, it is `['Report', 'Orders']`. Use `headings[0]` for the chapter, and `headings.at(-1)` for the section.
- A heading that starts lower on the page is not in `headings` of that page. It is in the list of the next page.
- The list is empty on a page before the first heading. Then `headings[0]` is `undefined`, and the part has no text.
- The header is in the middle of the top margin, and the footer is in the middle of the bottom margin.
- Each part is one line of 9 points in the font of the text, without a wrap. Keep each part short.
- The header and the footer are artifacts of the page. A screen reader does not read them.

## Limit the pages (`maxPages`)

Pass the most pages that the file can have. The render stops with a `PDFSmithError` when the file needs one page more.

```ts
import { PDFSmithError, renderPDFBytes } from 'pdfsmith';

const blocks = Array.from({ length: 2000 }, (_, index) => `Paragraph ${index + 1}`);

try {
  await renderPDFBytes({ blocks }, { maxPages: 10 });
} catch (error) {
  if (!(error instanceof PDFSmithError)) {
    throw error;
  }
  console.error(error.message);
}
```

The sample writes this message:

```text
pdfsmith: The file needs more than 10 pages, and the option `maxPages` is 10. The render stops, so a small input cannot ask for a large file. Make the input shorter, or pass a higher number.
```

- The value is a whole number from 1 to 100,000.
- Without the option, the file has no limit of pages.
- Set the option on a server that renders the input of a client. See [Render on a server](./getting-started.md#render-on-a-server-from-the-input-of-a-client).

## Stop the render (`signal`)

Pass an `AbortSignal`. When the signal aborts, the render stops, and the promise rejects with the reason of the signal.

```ts
import { renderPDFBytes } from 'pdfsmith';

const blocks = Array.from({ length: 100_000 }, (_, index) => `Paragraph ${index + 1}`);

try {
  await renderPDFBytes({ blocks }, { signal: AbortSignal.timeout(100) });
} catch (error) {
  if (!(error instanceof Error && error.name === 'TimeoutError')) {
    throw error;
  }
  console.error('The render took more than 100 ms.');
}
```

- `AbortSignal.timeout(100)` stops the render after 100 ms. Its reason is an error with the name `TimeoutError`.
- For a button that stops the render, pass the `signal` of an `AbortController`. Then call `abort()` of the controller.
- The reason of `abort()` without an argument is an error with the name `AbortError`.
- The reason of the signal is not a `PDFSmithError`.
- The render gives the control back to the event loop after each 16 ms of work. So a signal can stop a large render.
- `resolveImage` gets the same signal in its second argument. Pass it to each request, so the request stops with the render.

## Get the report (`onReport`)

The render changes or drops content that it cannot show, and it does not throw. Pass `onReport` to get each of these cases.

```ts
import { renderPDFBytes } from 'pdfsmith';
import type { PDFReportEntry } from 'pdfsmith';

const entries: PDFReportEntry[] = [];

await renderPDFBytes(
  {
    blocks: [
      { kind: 'heading', level: 2, content: 'Orders' },
      { kind: 'paragraph', content: ['The price is 10 zł. ', { text: 'Sale', family: 'Inter' }] },
      { kind: 'paragraph', content: [{ kind: 'link', anchor: 'totals', content: 'The totals' }] },
      { kind: 'image', src: 'https://example.com/chart.png' },
    ],
  },
  {
    resolveImage: () => null,
    onReport: (entry) => entries.push(entry),
  },
);

for (const entry of entries) {
  console.log(JSON.stringify(entry));
}
```

The sample writes these entries:

```text
{"reason":"alt","src":"https://example.com/chart.png"}
{"reason":"heading","level":2,"previous":0,"text":"Orders"}
{"reason":"anchor","anchor":"totals"}
{"reason":"image","src":"https://example.com/chart.png"}
{"reason":"font","family":"Inter","weight":"normal","style":"normal"}
{"reason":"glyph","character":"ł"}
```

Each entry has a `reason` and the fields of that reason:

| `reason`  | Fields                      | Case                                                                                                       | What to do                                                                                            |
| :-------- | :-------------------------- | :--------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------- |
| `glyph`   | `character`                 | No font has the character. The file shows a box in its place.                                              | Add a font file that has the character to `fonts`.                                                    |
| `font`    | `family`, `weight`, `style` | The render does not have the font: the family, or this weight or style of it. The text takes another font. | Add the font file to `fonts` with this family, weight, and style. Or correct the family in the input. |
| `image`   | `src`                       | The file cannot show the image. The file shows the alternative text in a frame.                            | Read the error that `onImageError` gets. Correct the address or the function `resolveImage`.          |
| `alt`     | `src`                       | The image has no field `alt`. A screen reader cannot tell its content.                                     | Give `alt` a text. Give `alt: ''` to an image that only decorates the page.                           |
| `heading` | `level`, `previous`, `text` | The heading skips a level, or the first heading is not of level 1. A screen reader gives a wrong outline.  | Give the heading a level that is one deeper at most than the heading before it.                       |
| `anchor`  | `anchor`                    | A link names an anchor that the document does not have. The text stays, without a link.                    | Give the anchor to a block or to a part of a text. Or correct the name in the link.                   |

- Each distinct value gives one call. For example, a character that the file has 100 times gives one entry.
- `previous` is the level of the heading before the heading of the entry. It is 0 for the first heading.
- `text` is the start of the text of the heading.
- The type `PDFReportEntry` has each entry with its fields.
- The entries `alt` and `heading` show problems for a screen reader. See [Accessibility](./accessibility.md).

## Make a file of PDF/UA-1 (`conformance`)

Pass `conformance: 'pdf-ua-1'` to give the file the identifier of PDF/UA-1, the standard for accessible PDF files.

```ts
import { readFile } from 'node:fs/promises';
import { renderPDFBytes } from 'pdfsmith';

const [regular, bold] = await Promise.all([
  readFile('./fonts/Inter-Regular.ttf'),
  readFile('./fonts/Inter-Bold.ttf'),
]);

const bytes = await renderPDFBytes(
  {
    title: 'Report',
    lang: 'en',
    blocks: [{ kind: 'heading', content: 'Report' }, 'The text of the report.'],
  },
  {
    fonts: [
      { family: 'Inter', data: regular },
      { family: 'Inter', weight: 'bold', data: bold },
    ],
    codeFont: 'Inter',
    conformance: 'pdf-ua-1',
  },
);
```

- With the option, the render throws a `PDFSmithError` for an input that breaks a rule that it can check.
- The rules are: the input has a `title`, each image has the field `alt`, no heading skips a level, and each text has a font file.
- Without the option, the file has the same tags and no identifier.
- [Accessibility](./accessibility.md) has the full procedure and the part of the claim that is yours.

## Check the options without a render (`checkRenderOptions`)

Call `checkRenderOptions` to find a wrong option early, for example at the start of a server.

```ts
import { PDFSmithError, checkRenderOptions } from 'pdfsmith';

try {
  checkRenderOptions({ pageSize: 'a4', margin: '20' });
} catch (error) {
  if (!(error instanceof PDFSmithError)) {
    throw error;
  }
  console.error(error.message);
}
```

The sample writes this message:

```text
pdfsmith: The option `margin` is not a list of CSS lengths that leaves 1 inch for the text. The render needs one to four lengths such as "20mm" or "1in 0.75in", and a text area of 1 inch at least in each direction. Pass such a value, or remove the option to use 1 inch.
```

- The function throws a `PDFSmithError` for the first wrong option. It returns nothing for correct options.
- `renderPDF` and `renderPDFBytes` do the same checks before they call an option.
- An option with a name that the render does not know is an error. So a wrong name does not stay hidden.
- The function does not read the font files. A font file that the render cannot read gives a `PDFSmithError` in the render.
- `checkRenderInput` does the same for the input. See [Input](./input.md).

## Handle the errors (`PDFSmithError`)

The render throws a `PDFSmithError` for a wrong option, for a wrong value of the input, and for a broken limit. Catch it with `instanceof`.

```ts
import { PDFSmithError, renderPDFBytes } from 'pdfsmith';

// JSON from a source that you do not trust.
const input = JSON.parse('{"blocks":[{"kind":"heading","level":7,"content":"Report"}]}');

try {
  await renderPDFBytes(input);
} catch (error) {
  if (!(error instanceof PDFSmithError)) {
    throw error;
  }
  console.error(error.code);
  console.error(error.message);
}
```

The sample writes the code and the message of the error:

```text
invalid-input
pdfsmith: The value at `blocks[0].level` of the input is 7, not a number from 1 to 6. The render makes the file from the input, so it cannot use this value. Pass a number from 1 to 6, or remove the field.
```

- Each message starts with `pdfsmith: `. It says what happened, why it is a problem, and how to correct it.
- The message for a wrong value of the input has the path of the value.
- The `code` of the error tells the cause. A program reads the code, not the message. The message can change in a new version.

### The codes of an error

| Case                                                                 | Result                                                                                                                  |
| :------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| A wrong option, or an option with a wrong name                       | A `PDFSmithError` with the code `'invalid-option'`                                                                      |
| A wrong value of the input, or a field with a wrong name             | A `PDFSmithError` with the code `'invalid-input'` and the path                                                          |
| A font file that the render cannot read                              | A `PDFSmithError` with the code `'invalid-option'`                                                                      |
| A file of more pages than `maxPages`                                 | A `PDFSmithError` with the code `'page-limit'`                                                                          |
| An input that breaks a rule of `conformance`                         | A `PDFSmithError` with the code `'conformance'`                                                                         |
| A render in jsdom                                                    | A `PDFSmithError` with the code `'environment'`                                                                         |
| Bytes that `readPDF` of `pdfsmith/testing` cannot read               | A `PDFSmithError` with the code `'invalid-file'`                                                                        |
| A `signal` that aborts                                               | The reason of the signal                                                                                                |
| An error in `header`, `footer`, `onReport`, or `onImageError`        | The error of your function                                                                                              |
| An error in `resolveImage`, or an image that does not load           | No error. The render skips the image, and `onImageError` gets the error. A `PDFSmithError` there has the code `'image'` |
| A character without a glyph, or a font that the render does not have | No error. `onReport` gets an entry                                                                                      |
