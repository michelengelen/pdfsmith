# Accessibility

This page shows what `pdfsmith` does for an accessible PDF file, what you must do, and how to check a file of PDF/UA-1.

Guides: [Get started](./getting-started.md) | [Input](./input.md) | [HTML](./html.md) | [Options](./options.md) | [Accessibility](./accessibility.md) | [Testing](./testing.md) | [README](../README.md)

## What each file has

Each file is a tagged PDF file. You do not set an option for the tags. This program renders a small document and reads the parts back with `pdfsmith/testing`:

```ts
import { renderPDFBytes } from 'pdfsmith';
import { flattenElements, readPDF } from 'pdfsmith/testing';

const bytes = await renderPDFBytes({
  title: 'Report',
  lang: 'en',
  blocks: [
    { kind: 'heading', content: 'Report' },
    {
      kind: 'paragraph',
      content: [
        'Read ',
        { kind: 'link', url: 'https://example.com/terms', content: 'the terms' },
        '.',
      ],
    },
    { kind: 'list', items: ['North', 'South'] },
  ],
});

const file = await readPDF(bytes);
const tags = flattenElements(file.structure ?? []).map(({ element }) => element.type);

console.log(file.lang); // en
console.log(file.title); // Report
console.log(tags.join(' ')); // Document H1 P Link L LI Lbl LBody P LI Lbl LBody P
console.log(file.outline[0].title); // Report
console.log(file.pages[0].links[0].contents); // the terms
```

| Part           | What the file has                                                                                              |
| :------------- | :------------------------------------------------------------------------------------------------------------- |
| Language       | The language of the document from `lang`, and the language of each block and run with its own `lang`           |
| Title          | The `title` in the properties and in the metadata of the file. A PDF viewer shows it in place of the file name |
| Structure tree | The tags of the blocks and of the links, in the order of the input                                             |
| Artifacts      | The header, the footer, the rules, the frames, the backgrounds, and the header rows that repeat on a page      |
| Links          | A link annotation with a description for each link. The description is the `title` or the text of the link     |
| Outline        | One item for each heading, with the levels of the headings                                                     |

A screen reader does not read an artifact. It reads the tags of the structure tree in their order:

| Content                     | Tags                                                                      |
| :-------------------------- | :------------------------------------------------------------------------ |
| A heading                   | `H1` to `H6`                                                              |
| A paragraph                 | `P`                                                                       |
| A list                      | `L` with the name of its numbering, `LI`, `Lbl` for the marker, `LBody`   |
| A table                     | `Table`, `Caption`, `TR`, `TH` with its scope, `TD` with its header cells |
| An image                    | `Figure` with the alternative text                                        |
| A figure                    | `Div` with a `Figure` and a `Caption`                                     |
| A quote                     | `BlockQuote`                                                              |
| A box                       | `Div` with the `name` of the box as its title                             |
| A code block, inline code   | `Code`                                                                    |
| A link                      | `Link`                                                                    |
| A footnote                  | `Reference` and `Link` at the reference, `Note` with a `Lbl` for the note |
| A table of contents         | `TOC`, `TOCI`, `Reference`, `Link`                                        |
| A run with its own language | `Span`                                                                    |

- The box of a task list has the alternative text "Done" or "Not done".
- An image with `alt: ''` is an artifact.
- A file without a `title` in the input has no title. A PDF viewer then shows the file name.
- A character that no font has is a box on the page. A screen reader and a search still get the character.

## What you must do

The render writes the tags. It cannot write the content for you. Do each step of this list for an accessible file:

- [ ] Give the input a `title` and the correct `lang`.
- [ ] Give each block and each run in another language its own `lang`.
- [ ] Give each image an alternative text in `alt`. The text must say what the image shows.
- [ ] Give an image that is only a decoration the text `alt: ''`.
- [ ] Use the heading levels in their order. Start at level 1, and do not skip a level.
- [ ] Use a block of the kind `list` for a list.
- [ ] Use a block of the kind `table` for data in rows and columns.
- [ ] Set `headerRows` of each table with a header. Set `header: true` for a header cell at the start of a row.
- [ ] Write a link text that tells the target. If it does not, give the link a `title`.
- [ ] Pass font files in the option `fonts`, and a family of them in the option `codeFont`. Then the file has each of its fonts.
- [ ] Read the report entries of the option `onReport`, and correct the input.

[The input](./input.md) has each of these fields. [Options](./options.md) has the options.

### The report entries

To find the problems that the render can see, pass the function `onReport`. The render calls it one time for each problem.

```ts
import { renderPDFBytes } from 'pdfsmith';
import type { PDFReportEntry } from 'pdfsmith';
import { dataUrl, makePNG } from 'pdfsmith/testing';

const entries: PDFReportEntry[] = [];

await renderPDFBytes(
  {
    title: 'Report',
    blocks: [
      { kind: 'heading', content: 'Report' },
      { kind: 'heading', level: 3, content: 'Orders' },
      { kind: 'image', src: dataUrl(await makePNG(240, 120), 'image/png') },
      { kind: 'paragraph', content: [{ kind: 'link', anchor: 'costs', content: 'The costs' }] },
      'From north → south.',
    ],
  },
  { onReport: (entry) => entries.push(entry) },
);

console.log(entries.map((entry) => entry.reason).join(', ')); // alt, heading, anchor, glyph
```

| `reason`  | Problem                                                                                 | Other fields                |
| :-------- | :-------------------------------------------------------------------------------------- | :-------------------------- |
| `alt`     | An image has no field `alt`. A screen reader cannot tell its content                    | `src`                       |
| `heading` | A heading skips a level, or the first heading is not of level 1                         | `level`, `previous`, `text` |
| `anchor`  | A link goes to an anchor that the document does not have. Its text stays without a link | `anchor`                    |
| `glyph`   | No font has a character. The page shows a box in its place                              | `character`                 |
| `font`    | The render does not have a family, a weight, or a style. The text takes another font    | `family`, `weight`, `style` |
| `image`   | The file cannot show an image. The page shows its alternative text in a frame           | `src`                       |

- The file of the sample has no font file, so the character `→` has no glyph.
- Each different value gives one call. For example, two images with the same address give one entry.

## PDF/UA-1

PDF/UA-1 (ISO 14289-1) is the standard for accessible PDF files. To make a file with the identifier of the standard, set the option `conformance` to `'pdf-ua-1'`. The file must then hold each of its fonts, so pass font files.

```ts
import { readFile, writeFile } from 'node:fs/promises';
import { renderPDFBytes } from 'pdfsmith';
import { dataUrl, makePNG } from 'pdfsmith/testing';

// A sample image from code. In an application, the address is the URL of your file.
const chart = dataUrl(await makePNG(240, 120), 'image/png');

const bytes = await renderPDFBytes(
  {
    title: 'Annual report',
    lang: 'en',
    blocks: [
      { kind: 'heading', content: 'Annual report' },
      'The orders went up in each region.',
      { kind: 'heading', level: 2, content: 'Orders' },
      {
        kind: 'table',
        headerRows: 1,
        rows: [
          ['Region', 'Orders'],
          ['North', '1,697'],
          ['South', '5,052'],
        ],
      },
      {
        kind: 'image',
        src: chart,
        alt: 'A bar chart: the south has three times the orders of the north',
      },
      { kind: 'code', content: 'total = north + south' },
    ],
  },
  {
    fonts: [
      { family: 'Inter', data: await readFile('./fonts/Inter-Regular.ttf') },
      { family: 'Inter', weight: 'bold', data: await readFile('./fonts/Inter-Bold.ttf') },
    ],
    codeFont: 'Inter',
    conformance: 'pdf-ua-1',
    footer: ({ pageNumber, pageCount }) => `Page ${pageNumber} of ${pageCount}`,
  },
);

await writeFile('report.pdf', bytes);
```

- The first family of `fonts` is the font of the text. The bold file is for the headings and the header cells.
- The option `codeFont` gives the code block a family of `fonts`. Without it, code has the standard font Courier.
- The render reads TrueType and OpenType files.
- Without the option `conformance`, the file has the same tags and no identifier.

### The inputs that make the render throw

With the option, the render throws a `PDFSmithError` for an input that breaks a rule that it can check. So a file with the identifier never breaks one of these rules.

| Input                                                              | Solution                                                |
| :----------------------------------------------------------------- | :------------------------------------------------------ |
| The input has no `title`, or the title has only spaces             | Give the field `title`                                  |
| An image has no field `alt`                                        | Give the field `alt`, or `alt: ''` for a decoration     |
| The first heading is not of level 1                                | Give the first heading the level 1                      |
| A heading is more than one level deeper than the heading before it | Give the heading a level that is one deeper at most     |
| A text has a standard font, which is not a part of the file        | Pass font files in `fonts`, and set `codeFont` for code |

This program shows the error for an input without a title:

```ts
import { PDFSmithError, renderPDFBytes } from 'pdfsmith';

try {
  await renderPDFBytes({ blocks: ['The text of the report.'] }, { conformance: 'pdf-ua-1' });
} catch (error) {
  if (error instanceof PDFSmithError) {
    console.log(error.message);
  }
}
```

The program prints this message:

> pdfsmith: The option `conformance` is "pdf-ua-1", but the input has no title. A file of PDF/UA-1 must have a title, which a reader shows in place of the file name. Give the field `title` of the input.

- The render checks the title, the images, and the headings before it starts its work.
- It checks the fonts after it draws the pages. So an error about a font comes later.
- The problems of the report entries `glyph`, `font`, `image`, and `anchor` do not make the render throw.
- So read `onReport` also with the option `conformance`.

## Check a file with veraPDF

[veraPDF](https://verapdf.org/) is the reference validator of PDF/UA. To check a file, run veraPDF with the profile of PDF/UA-1.

1. Install Java 11 or later.
2. Download `greenfield-apps-1.28.2.jar` from Maven Central. The group is `org.verapdf.apps`, and the artifact is `greenfield-apps`.
3. Run this command with the path of your file:

```bash
java -cp greenfield-apps-1.28.2.jar org.verapdf.apps.GreenfieldCliWrapper --flavour ua1 --format json report.pdf
```

- The result is JSON. For each file, `validationResult` has the field `compliant` and the number of failed checks.
- A failed rule has an entry in `ruleSummaries` with its clause and its description.

The repository of `pdfsmith` has a script that does this check for its own sample files. In a clone of the repository, run these commands:

```bash
pnpm install
pnpm build
VERAPDF_JAR=/path/greenfield-apps-1.28.2.jar pnpm validate:pdfua
```

- The script `scripts/validatePDFUA.mjs` renders the 17 sample documents of `scripts/pdfuaSamples.mjs` with the option `conformance`.
- The samples have each block kind, text from right to left, a document from HTML, footnotes, and tables over pages.
- They also have characters without a glyph and empty blocks.
- The script also renders five inputs that break a rule. The render must throw for each of them.
- veraPDF 1.28.2 finds no failed rule in the 17 files.
- The variable `PDFUA_FONT` names a font file for the text. The default is a font of the system.
- [`CONTRIBUTING.md`](../CONTRIBUTING.md) has the full procedure.

In a test of your application, `readPDF` of `pdfsmith/testing` gives the identifier of a file in the field `pdfUA`. This is a fast check of the option, not a validation. See [Testing](./testing.md).

## The limits

A validator checks only what a machine can check. It cannot check the sense of the content.

- A machine can find an image without an alternative text. It cannot know if the text tells what the image shows.
- A machine can find a heading that skips a level. It cannot know if the headings give the correct outline.
- A machine can find the header cells of a table. It cannot know if they are the correct cells.
- A machine cannot know if the language tag is correct, or if a link text tells the target.

So the identifier of PDF/UA-1 is a claim, and one part of the claim is yours. The render keeps the rules that it can check. You are responsible for the content.

- Read the file with a screen reader before you publish an important document.
- The option knows only PDF/UA-1. It does not make a file of PDF/UA-2 or of PDF/A.
- A character without a glyph is a box on the page. A person who sees the page cannot read it.
- An image that does not load is its alternative text in a frame. The render does not throw, but the image is not in the file.
- The render does not check the contrast of the colors that you give.
