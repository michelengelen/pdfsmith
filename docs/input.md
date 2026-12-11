# The input

This page shows how to write the document that `pdfsmith` renders: its fields, its blocks, and its text.

Guides: [Get started](./getting-started.md) | [Input](./input.md) | [HTML](./html.md) | [Options](./options.md) | [Accessibility](./accessibility.md) | [Testing](./testing.md) | [README](../README.md)

## How to read this page

The input is one object of plain data. It is valid JSON, so a server can get it from a client. This program makes a file from an input:

```ts
import { writeFile } from 'node:fs/promises';
import { renderPDFBytes } from 'pdfsmith';
import type { PDFRenderInput } from 'pdfsmith';

const input: PDFRenderInput = {
  title: 'Report',
  lang: 'en',
  blocks: [{ kind: 'heading', content: 'Report' }, 'The text of the report.'],
};

await writeFile('report.pdf', await renderPDFBytes(input));
```

- A sample without an `import` line shows only the input. Pass it to `renderPDFBytes` as in this program.
- A sample with an `import` line is a full program.
- The samples are TypeScript. For JavaScript, remove the type `PDFRenderInput`.
- Each field with a default is optional.
- Each length is a number of points. One point is 1/72 inch.
- Each color is a text such as `'#CC0000'` or `'#C00'`.

## The document fields

To give the file its title, its language, and the look of its text, set the fields of the input.

```ts
const input: PDFRenderInput = {
  title: 'Annual report',
  author: 'The finance team',
  subject: 'The orders of the year',
  keywords: ['orders', 'regions'],
  lang: 'en-GB',
  direction: 'ltr',
  style: { size: 10, lineHeight: 1.5, align: 'justify', spaceAfter: 6 },
  blocks: ['The text of the report.'],
};
```

| Field       | Use                                                                                     | Default                                        |
| :---------- | :-------------------------------------------------------------------------------------- | :--------------------------------------------- |
| `blocks`    | The blocks of the document. This is the only field that the input must have             | None                                           |
| `title`     | The title of the document. A PDF viewer shows it in place of the file name              | No title                                       |
| `lang`      | The language tag of the document, such as `'en'` or `'de-CH'`                           | `'en'`                                         |
| `direction` | The direction of the text: `'ltr'` or `'rtl'`                                           | `'ltr'`                                        |
| `author`    | The author, for the properties of the file                                              | No author                                      |
| `subject`   | The subject, for the properties of the file                                             | No subject                                     |
| `keywords`  | The keywords, for the properties of the file: a list of texts, or one text              | No keywords                                    |
| `style`     | The look of the text of the document. See [The style of a block](#the-style-of-a-block) | `{ size: 11, lineHeight: 1.4, spaceAfter: 8 }` |
| `notes`     | The footnotes. See [Footnotes](#footnotes)                                              | No footnotes                                   |
| `images`    | A list of image addresses. See [Images and figures](#images-and-figures)                | An empty list                                  |

- A screen reader reads the text in the language of `lang`. So give the correct tag.
- Each block takes the fields of `style` that it does not have.
- The render cuts the title, the author, the subject, and the keywords after 1,000 characters.
- A field with a name that the render does not know gives an error. See [The checks](#the-checks).

## Text and runs

To write the text of a block, give its `content`. The content is one text, or a list of parts. A part with its own look is a run: an object with a `text`.

```ts
const input: PDFRenderInput = {
  blocks: [
    'A text in the list of blocks is a paragraph.',
    {
      kind: 'paragraph',
      content: [
        'A paragraph with ',
        { text: 'bold', bold: true },
        ', ',
        { text: 'italic', italic: true },
        ', ',
        { text: 'underlined', underline: true },
        ', and ',
        { text: 'deleted', strike: true },
        ' text.',
      ],
    },
    {
      kind: 'paragraph',
      content: [
        { text: 'Red text', color: '#CC0000' },
        ', ',
        { text: 'marked text', highlight: '#FFFF00' },
        ', ',
        { text: 'large text', size: 16 },
        ', ',
        { text: 'text in Courier', family: 'Courier' },
        ', and ',
        { text: 'inline code', code: true },
        '.',
      ],
    },
    {
      kind: 'paragraph',
      content: [
        'H',
        { text: '2', verticalAlign: 'subscript' },
        'O, x',
        { text: '2', verticalAlign: 'superscript' },
        ', and the French word ',
        { text: 'bonjour', lang: 'fr' },
        '.',
      ],
    },
  ],
};
```

| Field of a run                          | Use                                                                              |
| :-------------------------------------- | :------------------------------------------------------------------------------- |
| `text`                                  | The text of the run                                                              |
| `bold`, `italic`, `underline`, `strike` | `true` or `false`                                                                |
| `color`                                 | The color of the text                                                            |
| `highlight`                             | The color behind the text                                                        |
| `size`                                  | The font size in points. The default is the size of the block                    |
| `family`                                | The font family: a family of the option `fonts`, or `'Helvetica'` or `'Courier'` |
| `code`                                  | `true` for inline code: the font of code on a gray background                    |
| `verticalAlign`                         | `'baseline'`, `'superscript'`, or `'subscript'`                                  |
| `lang`                                  | The language of the run, when it is not the language of its block                |
| `style`                                 | An object with the same fields of the look. A field of the run has priority      |

- A family that the render does not have gives the report entry `font`. The text then takes another font.
- The option `fonts` gives the font files. See [Options](./options.md).

### A line break

To start a new line in a block, add a part of the kind `break`. A line feed in a text also starts a new line.

```ts
const input: PDFRenderInput = {
  blocks: [
    { kind: 'paragraph', content: ['The first line', { kind: 'break' }, 'The second line'] },
    'A line feed in a text\nis also a line break.',
  ],
};
```

### A link to a URL

To make a link, add a part of the kind `link` with a `url`.

```ts
const input: PDFRenderInput = {
  blocks: [
    {
      kind: 'paragraph',
      content: [
        'Read ',
        { kind: 'link', url: 'https://example.com/terms', content: 'the terms' },
        ' or ',
        {
          kind: 'link',
          url: 'mailto:sales@example.com',
          title: 'Send a mail to the sales team',
          content: ['write to ', { text: 'the sales team', bold: true }],
        },
        '.',
      ],
    },
  ],
};
```

- The `url` is an absolute URL with the protocol `http`, `https`, `mailto`, or `tel`. Each other URL gives an error.
- The `content` is one text, or a list of texts, runs, and line breaks.
- The `title` is the description of the link for a screen reader. Without it, the description is the text of the link.
- The text of a link is blue and underlined. A run in the link can have its own `color`.

### An anchor and a link to it

To make a link to a place in the document, give the place an anchor. Then add a link with the name of the anchor.

```ts
const input: PDFRenderInput = {
  blocks: [
    {
      kind: 'paragraph',
      content: [
        'Go to ',
        { kind: 'link', anchor: 'results', content: 'the results' },
        ' or to ',
        { kind: 'link', anchor: 'method', content: 'the method' },
        '.',
      ],
    },
    { kind: 'pageBreak' },
    { kind: 'heading', content: 'Results', anchors: ['results'] },
    {
      kind: 'paragraph',
      content: [
        'The numbers come from ',
        { kind: 'anchor', name: 'method' },
        'a count of each order.',
      ],
    },
  ],
};
```

- The field `anchors` of a block has the names of its anchors. A link to one of them goes to the start of the block.
- A part of the kind `anchor` is an anchor at its place in the text.
- A name has 1 to 200 characters.
- A link goes only to an anchor of the blocks of the document. An anchor in a footnote is not a target.
- A link to an anchor that the document does not have gives the report entry `anchor`. Its text stays, without a link.

## Headings and the outline

To give the document its sections, add blocks of the kind `heading`. The headings also make the outline that a PDF viewer shows as bookmarks.

```ts
const input: PDFRenderInput = {
  blocks: [
    { kind: 'heading', content: 'Annual report' },
    'The text of the report.',
    { kind: 'heading', level: 2, content: 'Orders' },
    'The text of the section.',
    { kind: 'heading', level: 3, content: 'Orders of each region' },
    'The text of the subsection.',
    { kind: 'heading', level: 2, content: 'Costs' },
    'The text of the section.',
  ],
};
```

- The `level` is a number from 1 to 6. The default is 1.
- The text of a heading is bold. Its size comes from its level: 24, 18, 15, 13, 11, and 11 points.
- The sizes are for a text size of 11 points. They change with the `size` of the document `style`.
- A heading stays on the same page as the start of the next block.
- Each heading is an item of the outline. A heading of a deeper level is below the heading before it.
- An item of the outline goes to the place of its heading.
- Use the levels in their order: start at level 1, and do not skip a level. See [Accessibility](./accessibility.md).

## Lists

To make a list, add a block of the kind `list` with its `items`. The field `listKind` selects a list with bullets, with numbers, or with check boxes.

```ts
const input: PDFRenderInput = {
  blocks: [
    { kind: 'list', items: ['Apples', 'Pears'] },
    { kind: 'list', listKind: 'ordered', start: 3, items: ['The third step', 'The fourth step'] },
    {
      kind: 'list',
      listKind: 'task',
      items: [
        { checked: true, blocks: ['Write the text'] },
        { checked: false, blocks: ['Check the text'] },
      ],
    },
  ],
};
```

- The `listKind` is `'bullet'`, `'ordered'`, or `'task'`. The default is `'bullet'`.
- The `start` is the number of the first item of an ordered list. The default is 1.
- An item of a task list has the field `checked`. A screen reader reads the box as "Done" or "Not done".
- The `style` of a list has the space around the list and the size of its markers.

### A list in a list

An item is one text, a list of blocks, or an object with `blocks`. So an item can hold paragraphs and one more list.

```ts
const input: PDFRenderInput = {
  blocks: [
    {
      kind: 'list',
      items: [
        'Fruit',
        ['Vegetables', { kind: 'list', listKind: 'ordered', items: ['Carrots', 'Beans'] }],
        { blocks: ['Bread', 'An item can have more than one paragraph.'] },
      ],
    },
  ],
};
```

### Letters, Roman numbers, and other markers

Set `numbering` to select the markers of a list. The render makes the marker of each item from it.

```ts
const input: PDFRenderInput = {
  blocks: [
    {
      kind: 'list',
      listKind: 'ordered',
      numbering: 'LowerAlpha',
      items: ['The first choice', 'The second choice'],
    },
    {
      kind: 'list',
      listKind: 'ordered',
      numbering: 'UpperRoman',
      start: 4,
      items: ['Part IV', 'Part V'],
    },
    {
      kind: 'list',
      numbering: 'Square',
      items: ['A square in place of a disc', 'One more square'],
    },
  ],
};
```

- The first list has the markers `a.` and `b.`. The second list has `IV.` and `V.`.
- The `start` is the number of the first item, also for letters and Roman numbers.
- A number that the numbering cannot show is a decimal number: 0, and a Roman number above 3,999.
- The file also gives the `numbering` to a screen reader.
- To give one item another marker, set its `marker`: a text (`{ kind: 'text', text }`), a shape (`'disc'`, `'circle'`, or `'square'`), or a box (`{ kind: 'box', checked, alt }`).
- A task list always has boxes.
- The values of `numbering` are `'None'`, `'Disc'`, `'Circle'`, `'Square'`, `'Decimal'`, `'LowerAlpha'`, `'UpperAlpha'`, `'LowerRoman'`, and `'UpperRoman'`.
- The default of `numbering` is `'Disc'` for bullets, `'Decimal'` for an ordered list, and `'None'` for a task list.

## Tables

To make a table, add a block of the kind `table` with its `rows`. A row is a list of cells. A cell is one text, or an object.

```ts
const input: PDFRenderInput = {
  blocks: [
    {
      kind: 'table',
      caption: 'Orders of each region',
      headerRows: 1,
      columnWidths: [160, null, 80],
      rows: [
        ['Region', 'Orders', 'Change'],
        ['North', { content: '1,697', align: 'right' }, { content: '+4%', align: 'right' }],
        [
          'South',
          { content: '5,052', align: 'right' },
          { content: '-2%', align: 'right', background: '#FFEEEE' },
        ],
        [
          { content: 'Islands', rowSpan: 2, verticalAlign: 'middle' },
          { content: '120', align: 'right' },
          { content: '+1%', align: 'right' },
        ],
        [
          { content: '98', align: 'right' },
          { content: '0%', align: 'right' },
        ],
        [
          { content: 'Total', header: true },
          { content: '6,967', colSpan: 2, align: 'right' },
        ],
      ],
    },
  ],
};
```

| Field of a table | Use                                                                              | Default         |
| :--------------- | :------------------------------------------------------------------------------- | :-------------- |
| `rows`           | The rows. A row is a list of cells                                               | None            |
| `headerRows`     | The number of rows at the top with header cells                                  | 0               |
| `columnWidths`   | The width of each column in points, or `null` for a column without a width       | No widths       |
| `caption`        | The caption above the table: a text, or a block of the kind `caption`            | No caption      |
| `style`          | `spaceBefore`, `spaceAfter`, `paddingX`, `paddingY`, `border`, and `borderWidth` | See the list    |
| `direction`      | The direction of the table. From right to left, the first column is on the right | Of the document |
| `layout`         | `true` for a table that only puts blocks side by side                            | `false`         |

| Field of a cell | Use                                                                                      | Default           |
| :-------------- | :--------------------------------------------------------------------------------------- | :---------------- |
| `content`       | The text of the cell: one text, or a list of parts                                       | An empty text     |
| `blocks`        | The blocks of the cell, in place of `content`                                            | None              |
| `colSpan`       | The number of columns of the cell, from 1 to 1,000                                       | 1                 |
| `rowSpan`       | The number of rows of the cell, from 1 to 1,000                                          | 1                 |
| `header`        | `true` for a header cell                                                                 | From `headerRows` |
| `background`    | The background color of the cell                                                         | No color          |
| `verticalAlign` | `'top'`, `'middle'`, or `'bottom'`                                                       | `'top'`           |
| `align`         | The alignment of the text of the cell. See [The style of a block](#the-style-of-a-block) | Of the document   |

- The text of a header cell is bold. The file names each header cell to a screen reader.
- A cell of a header row is a header of its column. A cell with `header: true` in a row below is a header of its row.
- A table is as wide as the text of the page. A column without a width gets an equal part of the free width.
- Give `columnWidths` one entry for each column. A list with a different number of entries gives an error. A program that makes tables can call `countTableColumns(rows)` for the number.
- With a width for each column, a narrow table keeps its widths. A table that is too wide gets a smaller scale.
- A row can have fewer cells than the other rows. The render then makes the grid complete.
- The default `style` has lines of 0.5 points in the color `#999999`. The value `border: null` removes the lines.
- The default padding of a cell is 5 points on the left and the right, and 3 points above and below.

### A table over pages

A table that does not fit on a page continues on the next page. The header rows are then at the top of each page.

```ts
const input: PDFRenderInput = {
  blocks: [
    {
      kind: 'table',
      headerRows: 1,
      rows: [
        ['Number', 'Text'],
        ...Array.from({ length: 120 }, (_, index) => [
          String(index + 1),
          `The text of row ${index + 1}`,
        ]),
      ],
    },
  ],
};
```

- A row with a long text can also continue on the next page.
- The header rows on the next pages are only for the eye. A screen reader reads them one time.
- Header rows that are higher than half of the room of the table are not at the top of each page.

### Blocks in a cell, and blocks side by side

To put more than one block in a cell, give the cell `blocks`. To put blocks side by side without a table for a screen reader, set `layout`.

```ts
const input: PDFRenderInput = {
  blocks: [
    {
      kind: 'table',
      rows: [
        ['Fruit', { blocks: ['We sell:', { kind: 'list', items: ['Apples', 'Pears'] }] }],
        ['Bread', 'One text in a cell.'],
      ],
    },
    {
      kind: 'table',
      layout: true,
      style: { border: null },
      columnWidths: [1, 2],
      rows: [[{ blocks: ['The left column.'] }, { blocks: ['The right column is wider.'] }]],
    },
  ],
};
```

- A cell has `content` or `blocks`. A cell with the two fields gives an error.
- A table with `layout` has no table tags in the file. A screen reader reads its blocks as text.
- The `columnWidths` of a table with `layout` are parts of the width: here one part and two parts.
- A table with `layout` keeps the lines of a table. The value `border: null` in its `style` removes them.

## Images and figures

To show an image, add a block of the kind `image`. Give the address of the file in `src` and a text in `alt`. To give the image a caption, put it into a block of the kind `figure`.

```ts
import { writeFile } from 'node:fs/promises';
import { renderPDFBytes } from 'pdfsmith';
import { dataUrl, makePNG } from 'pdfsmith/testing';

// A sample image from code. In an application, the address is the URL of your file.
const chart = dataUrl(await makePNG(240, 120), 'image/png');

const bytes = await renderPDFBytes({
  images: [chart],
  blocks: [
    { kind: 'image', src: chart, alt: 'The orders of each month', width: '50%', align: 'center' },
    {
      kind: 'figure',
      blocks: [
        { kind: 'image', src: chart, alt: 'The costs of each month', width: 240 },
        { kind: 'caption', content: 'Figure 1: The costs of each month' },
      ],
    },
    { kind: 'image', image: 0, alt: '' },
  ],
});

await writeFile('images.pdf', bytes);
```

| Field of an image | Use                                                                           | Default        |
| :---------------- | :---------------------------------------------------------------------------- | :------------- |
| `src`             | The address of the image file                                                 | None           |
| `image`           | The index of the address in the list `images` of the input, in place of `src` | None           |
| `alt`             | The alternative text. A screen reader reads it                                | No text        |
| `width`           | The width: points, or a percent of the width of the text such as `'50%'`      | From the file  |
| `height`          | The height in points                                                          | From the file  |
| `align`           | `'left'`, `'center'`, or `'right'`                                            | The start side |

- The render loads each address with the option `resolveImage`. See [Options](./options.md).
- Without the option, Node loads only a `data:` URL, and a browser uses `fetch`.
- The file can have PNG and JPEG images. The render loads an address one time, also for more than one block.
- Give each image an `alt`. An image without `alt` gives the report entry `alt`.
- An image with `alt: ''` is a decoration. A screen reader does not read it.
- Without a width and a height, one pixel of the file is 0.75 points.
- With a width or a height, the image keeps the proportions of its file.
- With a width and a height, the image fits in that box and keeps its proportions.
- An image is never wider than the text, and never higher than the page.
- An image that the render cannot load shows its alternative text in a frame. It gives the report entry `image`.
- A `figure` holds an image and a block of the kind `caption`, in this order. The text of a caption is small.

## Quotes, boxes, and groups

To put blocks into a container, use the kind `quote`, `box`, or `group`. Each one has `blocks`.

```ts
const input: PDFRenderInput = {
  blocks: [
    { kind: 'quote', blocks: ['The orders went up in each region.', 'From the sales report'] },
    {
      kind: 'box',
      name: 'warning',
      style: { fill: '#FFF8E1', border: '#E0B000' },
      blocks: [
        { kind: 'paragraph', content: [{ text: 'Warning', bold: true }] },
        'The numbers of December are not final.',
      ],
    },
    { kind: 'group', style: { indent: 24 }, blocks: ['A paragraph with an indent.', 'One more.'] },
  ],
};
```

- A `quote` has a gray bar at its start side. The file names it as a quote to a screen reader.
- A `box` has a background and a border. Use it for a note or a warning.
- The `name` of a box is the name of its kind, such as `'warning'`. The file has it as the title of the box.
- The `name` does not change the look. Set the colors in `style`.
- A `group` has no look and no tag. Use it to give blocks the same indent.
- The field `direction` sets the direction of the container and of its blocks.
- A container can hold each block kind except `toc`. The blocks have 200 levels at most.

| Field of the `style` | Use                                           | `quote`     | `box`       | `group` |
| :------------------- | :-------------------------------------------- | :---------- | :---------- | :------ |
| `spaceBefore`        | The space above the container                 | 8           | 8           | 0       |
| `spaceAfter`         | The space below the container                 | 8           | 8           | 0       |
| `indent`             | The space between the left edge and the box   | 0           | 0           | 0       |
| `padding`            | The space between the box and its blocks      | 0           | 8           | 0       |
| `inset`              | The space between the bar side and the blocks | 15          | 0           | 0       |
| `bar`                | The color of the bar, or `null`               | `'#C8C8C8'` | `null`      | `null`  |
| `barWidth`           | The width of the bar                          | 3           | 0           | 0       |
| `fill`               | The color of the background, or `null`        | `null`      | `'#F4F4F4'` | `null`  |
| `border`             | The color of the border, or `null`            | `null`      | `'#DDDDDD'` | `null`  |

## Code blocks

To show code, add a block of the kind `code`. Each space and each line feed of its text stays.

```ts
const input: PDFRenderInput = {
  blocks: [
    {
      kind: 'code',
      content: 'const total = north + south;\nconsole.log(total);',
    },
    {
      kind: 'code',
      box: { fill: null, border: '#999999' },
      content: [{ text: 'const', color: '#0000CC' }, ' total = north + south;'],
    },
  ],
};
```

- The text has the font of code: the standard font Courier, or the family of the option `codeFont`.
- The text is a little smaller than the text of the document. It starts at the left edge.
- A line that is too long breaks at a character.
- The `content` can have runs, for example with a `color` for each word of the code.
- The `box` is the box around the text. It has the fields of the `style` of a container.
- The default `box` has a padding of 8 points and the background `#F4F4F4`.

## Rules and page breaks

To draw a horizontal line, add a block of the kind `rule`. To start a new page, add a block of the kind `pageBreak`.

```ts
const input: PDFRenderInput = {
  blocks: [
    'The end of the first part.',
    { kind: 'rule' },
    'The end of the second part.',
    { kind: 'rule', color: '#CC0000', style: { spaceBefore: 16, spaceAfter: 16 } },
    'The end of the first page.',
    { kind: 'pageBreak' },
    'The start of the second page.',
  ],
};
```

- The default color of a rule is `#C8C8C8`. The default space above and below it is 8 points.
- A rule is a decoration. A screen reader does not read it.
- A `pageBreak` has no fields. It has no effect on an empty page.

## The table of contents

To add a table of contents, put a block of the kind `toc` into the list `blocks` of the input.

```ts
const input: PDFRenderInput = {
  blocks: [
    { kind: 'heading', content: 'Contents' },
    { kind: 'toc', maxLevel: 2 },
    { kind: 'pageBreak' },
    { kind: 'heading', content: 'Introduction' },
    'The text of the introduction.',
    { kind: 'heading', level: 2, content: 'Scope' },
    'The text of the section.',
    { kind: 'heading', level: 3, content: 'Details' },
    'The text of the subsection.',
    { kind: 'pageBreak' },
    { kind: 'heading', content: 'Results' },
    'The text of the results.',
  ],
};
```

This table of contents has the entries "Introduction 2", "Scope 2", and "Results 3".

- The table has one entry for each heading after the block. A heading before the block has no entry.
- The `maxLevel` is the deepest level of the headings with an entry, from 1 to 6. The default is 3.
- An entry has the text of its heading, a line of dots, and the page number of the heading.
- Each entry is a link to its heading. An entry of a deeper level has an indent.
- A heading in a table, a list, or a container also has an entry.
- The block has no title. Put a heading or a paragraph before it.
- The block must be in the list `blocks` of the input. In another block or in a footnote, it gives an error.
- The `style` of the block is the look of its entries. See [The style of a block](#the-style-of-a-block).

## Footnotes

To add a footnote, put the note into the list `notes` of the input. Then add a part of the kind `noteRef` at the place of the reference in the text.

```ts
const input: PDFRenderInput = {
  notes: [
    { blocks: ['The count comes from the order system.'] },
    { label: '*', blocks: ['The number of December is not final.'] },
  ],
  blocks: [
    {
      kind: 'paragraph',
      content: [
        'The orders went up in each region',
        { kind: 'noteRef', note: 0 },
        ', also in December',
        { kind: 'noteRef', note: 1 },
        '.',
      ],
    },
  ],
};
```

- The field `note` of a reference is the index of the note in the list `notes`. The first index is 0.
- A reference is the number of its note, as a link to the note.
- A reference is a small number above the line, in the look of the text around it. Set `style: { verticalAlign: 'baseline' }` for a number in the line.
- A note is at the foot of the page of its reference, in smaller text.
- The default `label` of a note is the index plus 1. A reference takes the `label` of its note, so the second reference of the sample is `*`.
- A reference can have its own `label`. Then it shows that text.
- The `title` of a reference is its description for a screen reader. The default is "Footnote" and the label.
- A note has `blocks`, so it can hold paragraphs, lists, and links.
- A note without a reference is not in the file.
- A reference to an index that the list `notes` does not have gives an error.

## Text from right to left

To write a document in Hebrew or Arabic, set `direction` to `'rtl'` and give the language. The standard fonts of PDF do not have these letters, so pass a font file.

```ts
import { readFile, writeFile } from 'node:fs/promises';
import { renderPDFBytes } from 'pdfsmith';

const bytes = await renderPDFBytes(
  {
    title: 'דוח שנתי',
    lang: 'he',
    direction: 'rtl',
    blocks: [
      { kind: 'heading', content: 'דוח שנתי' },
      'זהו טקסט בעברית עם English words ומספרים 123 בתוכו.',
      { kind: 'list', listKind: 'ordered', items: ['ראשון', 'שני'] },
      {
        kind: 'paragraph',
        lang: 'en',
        style: { direction: 'ltr' },
        content: 'An English paragraph with עברית in it.',
      },
    ],
  },
  {
    fonts: [
      { family: 'Noto Sans Hebrew', data: await readFile('./fonts/NotoSansHebrew-Regular.ttf') },
      {
        family: 'Noto Sans Hebrew',
        weight: 'bold',
        data: await readFile('./fonts/NotoSansHebrew-Bold.ttf'),
      },
    ],
  },
);

await writeFile('report.pdf', bytes);
```

- With `direction: 'rtl'`, each block starts at the right edge. The markers of a list and the bar of a quote are on the right.
- A table from right to left has its first column on the right.
- A line can mix the two directions. The render puts the words and the numbers of each line in the correct order.
- To give one block another direction, set `direction` in its `style`. A table and a container have the field `direction`.
- The alignments `'start'` and `'end'` follow the direction of the block.
- Use font files that have the letters of each language of the text. The sample needs Hebrew and Latin letters.
- A character that no font has is a box in the file. It gives the report entry `glyph`.

## The style of a block

To change the size, the space, or the alignment of one block, give the block a `style`. The `style` of the input sets the same fields for each block of the document.

```ts
const input: PDFRenderInput = {
  style: { size: 10, lineHeight: 1.5 },
  blocks: [
    {
      kind: 'paragraph',
      style: { size: 14, align: 'center', spaceBefore: 24 },
      content: 'A larger paragraph in the middle',
    },
    {
      kind: 'paragraph',
      style: { indent: 36, align: 'justify' },
      content: 'A paragraph with an indent and with lines of the same length. '.repeat(6),
    },
    { kind: 'paragraph', style: { align: 'end', spaceAfter: 24 }, content: 'At the end side' },
    { kind: 'heading', level: 2, style: { keepWithNext: false }, content: 'A heading' },
  ],
};
```

| Field          | Use                                                                      | Default   |
| :------------- | :----------------------------------------------------------------------- | :-------- |
| `size`         | The font size in points, from 0.5 to 2,000                               | 11        |
| `lineHeight`   | The height of a line as a multiple of the font size, from 0.5 to 10      | 1.4       |
| `spaceBefore`  | The space above the block                                                | 0         |
| `spaceAfter`   | The space below the block                                                | 8         |
| `keepWithNext` | `true` to keep the block on the same page as the start of the next block | `false`   |
| `align`        | `'left'`, `'center'`, `'right'`, `'justify'`, `'start'`, or `'end'`      | `'start'` |
| `indent`       | The space between the start side of the container and the block          | 0         |
| `direction`    | `'ltr'` or `'rtl'`. The default is the `direction` of the input          | `'ltr'`   |

- The defaults are the defaults of the `style` of the input. A block takes each field that it does not have from there.
- A heading takes its size and its space from its level. It has `keepWithNext: true`.
- The render does not stretch the last line of a block with `'justify'`.
- These kinds have this `style`: `paragraph`, `heading`, `code`, `caption`, `list`, `image`, `rule`, and `toc`.
- A table and a container have their own `style` fields. See [Tables](#tables) and [Quotes, boxes, and groups](#quotes-boxes-and-groups).

## The checks

To check an input from a source that you do not trust, call `checkRenderInput`. It throws a `PDFSmithError` for the first wrong value.

```ts
import { PDFSmithError, checkRenderInput } from 'pdfsmith';

const input = JSON.parse(
  '{"blocks":[{"kind":"table","rows":[["Region",{"content":"Orders","colSpan":0}]]}]}',
);

try {
  checkRenderInput(input);
} catch (error) {
  if (error instanceof PDFSmithError) {
    console.log(error.message);
  }
}
```

The program prints this message:

> pdfsmith: The value at `blocks[0].rows[0][1].colSpan` of the input is 0, not a number from 1 to 1000. The render makes the file from the input, so it cannot use this value. Pass a number from 1 to 1000, or remove the field.

- The message has the path of the wrong value, the problem, and the solution.
- The `code` of the error is `'invalid-input'`. See [The codes of an error](./options.md#the-codes-of-an-error).
- `renderPDF` and `renderPDFBytes` do the same checks before they start their work.
- A field with a name that the render does not know is an error. So a wrong name does not stay hidden.
- A block with a `kind` that the render does not know is an error. The message has the list of the kinds.
- A text can have each character. The render puts U+FFFD in place of a surrogate without its pair.

The limits of the values:

| Value                                                               | Limit                 |
| :------------------------------------------------------------------ | :-------------------- |
| The levels of blocks in blocks                                      | 200                   |
| The cells of a row                                                  | 1,000                 |
| `colSpan` and `rowSpan`                                             | 1 to 1,000            |
| The `level` of a heading and the `maxLevel` of a table of contents  | 1 to 6                |
| The `start` of a list                                               | 0 to 1,000,000,000    |
| A font size                                                         | 0.5 to 2,000 points   |
| A `lineHeight`                                                      | 0.5 to 10             |
| A space, an indent, a width, and a height                           | 0 to 14,400 points    |
| A width in percent                                                  | 0 to 100              |
| The name of an anchor, a family, the `name` of a box, and a `label` | 200 characters        |
| A language tag                                                      | 35 characters         |
| A `url`                                                             | 2,048 characters      |
| An `alt` and the `title` of a link                                  | 2,000 characters      |
| The addresses of images                                             | 100,000               |
| One address of an image                                             | 30,000,000 characters |

- The input has no limit for the number of blocks or for the length of a text.
- A small input can thus ask for a large file. On a server, set the options `maxPages` and `signal`.
- The render also has limits for the image files. See [Options](./options.md).

## Reference: the block kinds

A text in a list of blocks is a paragraph. Each other block is an object with a `kind`.

| Kind        | Fields                                                                          | Tag in the file           |
| :---------- | :------------------------------------------------------------------------------ | :------------------------ |
| `paragraph` | `content`, `style`, `anchors`, `lang`                                           | `P`                       |
| `heading`   | The fields of a paragraph, and `level`                                          | `H1` to `H6`              |
| `code`      | The fields of a paragraph, and `box`                                            | `Code`                    |
| `caption`   | The fields of a paragraph                                                       | `Caption`                 |
| `list`      | `items`, `listKind`, `start`, `numbering`, `style`                              | `L`, `LI`, `Lbl`, `LBody` |
| `table`     | `rows`, `headerRows`, `columnWidths`, `caption`, `style`, `direction`, `layout` | `Table`, `TR`, `TH`, `TD` |
| `image`     | `src` or `image`, `alt`, `width`, `height`, `align`, `style`                    | `Figure`                  |
| `figure`    | `blocks`                                                                        | `Div`                     |
| `quote`     | `blocks`, `style`, `direction`                                                  | `BlockQuote`              |
| `box`       | `blocks`, `name`, `style`, `direction`                                          | `Div`                     |
| `group`     | `blocks`, `style`, `direction`                                                  | No tag                    |
| `rule`      | `color`, `style`                                                                | No tag                    |
| `pageBreak` | No fields                                                                       | No tag                    |
| `toc`       | `maxLevel`, `style`                                                             | `TOC`, `TOCI`             |
| `unmapped`  | The fields of a paragraph, and `nodeType`                                       | `P`                       |

The kind `unmapped` is for a program that writes the input from another document model. It is a paragraph with the name of the source node in `nodeType`.

The parts of a `content`:

| Part      | Fields                                  | Tag in the file     |
| :-------- | :-------------------------------------- | :------------------ |
| A text    | No fields: the part is a string         | No tag of its own   |
| A run     | `text`, the fields of the look, `style` | `Code` or `Span`    |
| `break`   | `style`                                 | No tag              |
| `link`    | `url` or `anchor`, `title`, `content`   | `Link`              |
| `anchor`  | `name`                                  | No tag              |
| `noteRef` | `note`, `label`, `title`, `style`       | `Reference`, `Link` |

- A run has a tag of its own only with `code` (`Code`) or with `lang` (`Span`).
- The types `PDFRenderInput`, `PDFBlockInput`, `PDFInlineInput`, and `PDFTableCellInput` have each field with its documentation.
