<p align="center">
  <img src="https://raw.githubusercontent.com/michelengelen/pdfsmith/main/assets/logo.svg" alt="pdfsmith: a page with the label PDF on an anvil" width="640">
</p>

<p align="center">
  <a href="https://github.com/michelengelen/pdfsmith/actions/workflows/ci.yml"><img src="https://github.com/michelengelen/pdfsmith/actions/workflows/ci.yml/badge.svg" alt="The state of the CI checks"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="The MIT license"></a>
</p>

# pdfsmith

`pdfsmith` makes a tagged PDF file from JSON or from HTML. It runs in a browser, in a Web Worker, and in Node, without a browser engine.

> [!NOTE]
> This package is an early alpha. It has no release on npm yet, and its API can change.

## Why pdfsmith

- **Accessible files.** Each file has a structure tree: headings, lists, tables with header cells, figures with alternative text, and links. A screen reader can read the file.
- **PDF/UA-1.** With one option, the file has the identifier of PDF/UA-1, and the validator veraPDF finds no failed rule in the sample files.
- **Plain data in.** The input is JSON. A server can get it from a client, and a program in another language can write it.
- **HTML and Markdown in.** `pdfsmith/html` reads HTML, and a Markdown library gives HTML.
- **Safe with input that you do not trust.** The render checks each value, and it has limits for the pages, the images, and the time.
- **Small and fast.** A tagged report of 62 pages has 371 kB, and it renders in about 0.1 seconds.

## Install

The package has no release on npm yet. Install the current build from GitHub:

```bash
npm install github:michelengelen/pdfsmith#release
```

```bash
pnpm add github:michelengelen/pdfsmith#release
```

- The guide [Get started](./docs/getting-started.md) has the commands for Yarn and Bun.
- The package needs Node 22.12 or later, or a current browser.
- It has builds for ESM and for CommonJS, and it has its TypeScript types.
- The branch `release` has a build of the package. So the install needs no build step.

## Quick start

1. Make a file `report.mjs`:

   ```js
   import { writeFile } from 'node:fs/promises';
   import { renderPDFBytes } from 'pdfsmith';

   const bytes = await renderPDFBytes({
     title: 'Quarterly report',
     lang: 'en',
     blocks: [
       { kind: 'heading', content: 'Quarterly report' },
       'Orders grew in each region.',
       { kind: 'list', items: ['North: 1,697 orders', 'South: 5,052 orders'] },
       {
         kind: 'table',
         headerRows: 1,
         rows: [
           ['Region', 'Orders'],
           ['North', '1,697'],
           ['South', '5,052'],
         ],
       },
     ],
   });

   await writeFile('report.pdf', bytes);
   ```

2. Run it:

   ```bash
   node report.mjs
   ```

3. Open `report.pdf`. The file has a heading, a paragraph, a list, and a table, each with its tag.

A text in the list `blocks` is a paragraph. Each other block is an object with a `kind`. The guide [The input](./docs/input.md) has an example of each kind.

### From HTML or Markdown

```js
import { marked } from 'marked';
import { renderPDFBytes } from 'pdfsmith';
import { readHTML } from 'pdfsmith/html';

const fromHTML = await renderPDFBytes(
  readHTML('<h1>Report</h1><p>The <strong>text</strong> of the report.</p>'),
);

const markdown = '# Report\n\n- [x] Write the text\n- [ ] Check the numbers\n';
const fromMarkdown = await renderPDFBytes(readHTML(marked.parse(markdown)));
```

`readHTML` gives the same plain data as the input above, so you can change it before the render. The guide [HTML and Markdown](./docs/html.md) has the elements that the reader knows, and its limits.

### In a browser

```js
import { renderPDF } from 'pdfsmith';

const file = await renderPDF({ title: 'Report', blocks: ['The text of the report.'] });
document.querySelector('a#download').href = URL.createObjectURL(file);
```

`renderPDF` gives a `Blob`. `renderPDFBytes` gives a `Uint8Array`, for a file on a server or a transfer from a worker. A browser needs the bundle of a bundler, for example Vite.

### An accessible file with a font

```js
import { readFile, writeFile } from 'node:fs/promises';
import { renderPDFBytes } from 'pdfsmith';

const font = await readFile('./fonts/Inter-Regular.ttf');

const bytes = await renderPDFBytes(
  {
    title: 'Report',
    lang: 'en',
    blocks: [{ kind: 'heading', content: 'Report' }, 'The text of the report.'],
  },
  {
    fonts: [{ family: 'Inter', data: font }],
    codeFont: 'Inter',
    conformance: 'pdf-ua-1',
    footer: ({ pageNumber, pageCount }) => `${pageNumber} / ${pageCount}`,
  },
);

await writeFile('accessible.pdf', bytes);
```

Without a font file, the file uses the standard fonts of PDF. They have only the characters of Western European languages.

## Guides

| Guide                                    | Content                                                                    |
| :--------------------------------------- | :------------------------------------------------------------------------- |
| [Get started](./docs/getting-started.md) | The install, a first file in Node, in a browser, in a worker, on a server  |
| [The input](./docs/input.md)             | Each block kind with an example: text, lists, tables, images, notes        |
| [HTML and Markdown](./docs/html.md)      | `readHTML`, Markdown, style sheets, and the limits of the reader           |
| [The options](./docs/options.md)         | The page, fonts, images, the header and the footer, limits, and the report |
| [Accessibility](./docs/accessibility.md) | The tags of each file, PDF/UA-1, and the check with veraPDF                |
| [Tests](./docs/testing.md)               | `pdfsmith/testing`: read a file in the tests of your application           |

## What a file has

- The language, the title, and a structure tree with a tag for each part of the content.
- An outline from the headings, and a table of contents with page numbers and links.
- A header and a footer on each page, with the page number and the heading of the current section.
- Tables that continue on the next page with their header rows, and footnotes at the foot of their page.
- Text from right to left, and mixed text.
- A subset of each font file, and PNG and JPEG images.
- Compressed object streams, so a tagged file stays small.

## Comparison

Each library renders the same report of about 60 pages. The page [`benchmarks/README.md`](./benchmarks/README.md) has the method, more results, and the limits of the comparison.

| Library               |  ms |    kB | Tagged content                    | Outline | Failed rules of PDF/UA-1 |
| :-------------------- | --: | ----: | :-------------------------------- | :------ | -----------------------: |
| `pdfsmith`            |  85 |   371 | Headings, lists, tables, links    | Yes     |                        0 |
| `pdfmake`             | 220 |   484 | A structure root without elements | No      |                        5 |
| `jspdf` + `autotable` |  75 |   862 | None                              | No      |                        5 |
| Chromium print        | 224 | 1,878 | Headings, lists, tables, links    | Yes     |                        4 |

- The times and the sizes are from the run with the standard fonts.
- The last column is the result of veraPDF 1.28.2 for the same report with a font file, and with the option `conformance` for `pdfsmith`.
- `jspdf` is faster. It writes no tags, and its file is more than two times larger.

## Limits

- The render does not run in jsdom. It throws an error there.
- The reader of HTML has no style sheets and no layout of CSS. For a page that must look as in a browser, use the print of a browser.
- An image is a block. A line of text cannot hold an image.
- The render has no dictionary for hyphens. A line breaks at a soft hyphen (U+00AD).
- A table has 1,000 columns at most.

## Develop

```bash
pnpm install
pnpm check
```

- [`CONTRIBUTING.md`](./CONTRIBUTING.md) has the commands, the rules of the code, and the steps of a release.
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) is the map of the package.
- [`CHANGELOG.md`](./CHANGELOG.md) has each change that a user of the package sees.

## License

[MIT](./LICENSE). The libraries `pdfkit`, `fontkit`, `linebreak`, `bidi-js`, and `parse5` also have the MIT license.
