# HTML and Markdown

This page shows how to make a file from HTML and from Markdown with `readHTML`, the reader of `pdfsmith/html`.

Guides: [Get started](./getting-started.md) | [Input](./input.md) | [HTML](./html.md) | [Options](./options.md) | [Accessibility](./accessibility.md) | [Testing](./testing.md) | [README](../README.md)

## A first file from HTML

To make a file from HTML, pass the text of the HTML to `readHTML`. Then pass the result to the render.

Save this page as `report.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <title>Report</title>
    <meta name="author" content="The sales team" />
  </head>
  <body>
    <h1>Report</h1>
    <p>The <strong>orders</strong> went up in each region.</p>
    <ul>
      <li>North: 1,697</li>
      <li>South: 5,052</li>
    </ul>
  </body>
</html>
```

This program makes the file `report.pdf` from the page:

```ts
import { readFile, writeFile } from 'node:fs/promises';
import { renderPDFBytes } from 'pdfsmith';
import { readHTML } from 'pdfsmith/html';

const input = readHTML(await readFile('report.html', 'utf8'));

await writeFile('report.pdf', await renderPDFBytes(input, { pageSize: 'a4' }));
```

`readHTML` gives the input of a render. For this page, the input is:

```json
{
  "blocks": [
    { "kind": "heading", "level": 1, "content": "Report" },
    {
      "kind": "paragraph",
      "content": ["The ", { "text": "orders", "bold": true }, " went up in each region."]
    },
    { "kind": "list", "items": ["North: 1,697", "South: 5,052"] }
  ],
  "title": "Report",
  "author": "The sales team",
  "lang": "en"
}
```

- [The input](./input.md) has each field and each block kind of this data.
- The reader takes the `title` from the element `title`, and the `lang` and the `direction` from the element `html`.
- It takes the `author`, the `subject`, and the `keywords` from the `meta` elements `author`, `description`, and `keywords`.
- The text can be a full page or only a part, such as `<p>The text.</p>`.
- The reader runs without a DOM, so it runs in Node, in a browser, and in a Web Worker.
- The reader runs no script, and it loads nothing.
- A text of HTML with errors gives no error. The parser repairs it with the rules of HTML.
- The render checks the result as each other input. So HTML from a source that you do not trust gives a file or a `PDFSmithError`.
- `pdfsmith/html` does not load the render. So a program can read HTML in one place and render in another place.

## Markdown

To make a file from Markdown, make HTML with a Markdown library first. This sample uses `marked`.

```bash
npm install marked
```

Save this text as `report.md`:

````md
# Report

The **orders** went up in each region. Read [the terms](https://example.com/terms).

- [x] Count the orders
- [ ] Check the numbers

| Region | Orders |
| :----- | -----: |
| North  |  1,697 |
| South  |  5,052 |

```js
const total = 1697 + 5052;
```
````

This program makes the file `report.pdf` from the text:

```ts
import { readFile, writeFile } from 'node:fs/promises';
import { marked } from 'marked';
import { renderPDFBytes } from 'pdfsmith';
import { readHTML } from 'pdfsmith/html';

const html = await marked.parse(await readFile('report.md', 'utf8'));
const input = { ...readHTML(html), title: 'Report', lang: 'en' };

await writeFile('report.pdf', await renderPDFBytes(input));
```

- Markdown has no title and no language. The sample adds the two fields to the input.
- A task list of GitHub Flavored Markdown becomes a list of the kind `task`.
- A table becomes a table with one header row. Each cell keeps the alignment of its column.
- A code block becomes a block of the kind `code`. The words of the code get no colors.
- A link or an image with a relative address needs the option `baseURL`. See [Images and `baseURL`](#images-and-baseurl).
- `markdown-it` works in the same way. Pass the HTML that its function `render` gives to `readHTML`.

## A page with a style sheet

The reader knows only the `style` attributes of the elements. So put the rules of a style sheet into `style` attributes first. The library `juice` does this.

```bash
npm install juice
```

Save this page as `page.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <title>Report</title>
    <style>
      h1 {
        color: #336699;
        text-align: center;
      }
      .note {
        background-color: #ffffcc;
        font-style: italic;
      }
      td.number {
        text-align: right;
      }
    </style>
  </head>
  <body>
    <h1>Report</h1>
    <p>The orders went up. <span class="note">The number of December is not final.</span></p>
    <table>
      <thead>
        <tr>
          <th>Region</th>
          <th>Orders</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>North</td>
          <td class="number">1,697</td>
        </tr>
      </tbody>
    </table>
  </body>
</html>
```

This program makes the file `report.pdf` with the look of the style sheet:

```ts
import { readFile, writeFile } from 'node:fs/promises';
import juice from 'juice';
import { renderPDFBytes } from 'pdfsmith';
import { readHTML } from 'pdfsmith/html';

const page = await readFile('page.html', 'utf8');
const input = readHTML(juice(page));

await writeFile('report.pdf', await renderPDFBytes(input));
```

- `juice` gives the same page with the rules in `style` attributes, and without the `style` element.
- Without `juice`, the text of this page has the default look. The reader names the `style` element to `onSkip`.
- Only the properties that the reader knows have an effect. See [The `style` properties](#the-style-properties).
- For a style sheet in another file, see the documentation of `juice`.

## Images and `baseURL`

The reader does not load an image. It gives the address of the image to the render, and the option `resolveImage` of the render loads the file. To make a full URL from a relative address, give the reader the option `baseURL`.

```ts
import { writeFile } from 'node:fs/promises';
import { renderPDFBytes } from 'pdfsmith';
import { readHTML } from 'pdfsmith/html';

const html = `
  <h1>Report</h1>
  <img src="images/chart.png" alt="The orders of each month" width="400">
  <p>Read <a href="terms.html">the terms</a>.</p>`;

const input = readHTML(html, { baseURL: 'https://example.com/reports/' });

const bytes = await renderPDFBytes(input, {
  resolveImage: async (src, { signal }) => {
    const response = await fetch(src, { signal });
    return response.ok ? response.blob() : null;
  },
});

await writeFile('report.pdf', bytes);
```

- With `baseURL`, the image has the address `https://example.com/reports/images/chart.png`. The link goes to `https://example.com/reports/terms.html`.
- Without `baseURL`, an image keeps its relative address. A link with a relative address becomes text without a link.
- The `baseURL` must be an absolute URL. Its default is the address of the element `base` of the page.
- An address that is a `data:` URL stays as it is.
- The attribute `alt` becomes the alternative text. An image without `alt` gives the report entry `alt` in the render.
- An image with `alt=""` is a decoration. A screen reader does not read it.
- A `width` or a `height` without a unit is a number of pixels. One pixel is 0.75 points.
- An `img` element without `src` is not in the input. The reader names it to `onSkip`.
- On a server, load only the images of the hosts that you accept. See [Options](./options.md).

## The elements that the reader skips: `onSkip`

To know which elements are not in the file, pass the function `onSkip`. The reader calls it with the name of each element that it skips.

```ts
import { readHTML } from 'pdfsmith/html';

const skipped: string[] = [];
const input = readHTML(
  '<h1>Report</h1><svg><circle r="4" /></svg><p>The text.</p><video src="a.mp4"></video>',
  { onSkip: (tagName) => skipped.push(tagName) },
);

console.log(skipped); // [ 'svg', 'video' ]
console.log(input.blocks.length); // 2
```

- The reader names these elements: `audio`, `canvas`, `embed`, `iframe`, `input`, `map`, `math`, `meter`, `object`, `progress`, `select`, `style`, `svg`, `textarea`, and `video`.
- It names a link to a style sheet (`link` with `rel="stylesheet"`) as `style`.
- It names an `img` element without an address as `img`.
- It calls the function one time for each element, not one time for each name.
- It skips `script` and `template` elements, and it does not name them.
- It also does not name an element with the attribute `hidden`, or with `display: none` or `visibility: hidden` in its `style`.

## Change the input before the render

The result of `readHTML` is plain data. So a program can add fields and blocks to it before the render.

```ts
import { writeFile } from 'node:fs/promises';
import { renderPDFBytes } from 'pdfsmith';
import type { PDFRenderInput } from 'pdfsmith';
import { readHTML } from 'pdfsmith/html';

const read = readHTML('<h1>Introduction</h1><p>The text.</p><h1>Results</h1><p>The numbers.</p>');

const input: PDFRenderInput = {
  ...read,
  title: 'Report',
  lang: 'en',
  style: { size: 10, lineHeight: 1.5 },
  blocks: [
    { kind: 'heading', content: 'Report' },
    { kind: 'toc' },
    { kind: 'pageBreak' },
    ...read.blocks,
  ],
};

await writeFile('report.pdf', await renderPDFBytes(input));
```

- The sample adds a title, the look of the text, and a first page with a table of contents.
- The fields of the type `PDFRenderInput` are read-only. So make a new object, as in the sample.
- The data is valid JSON. A browser can send it to a server, and the server can render it.
- The render checks this input as each other input. See [The checks](./input.md#the-checks).

## The elements and the attributes

The reader knows these elements and attributes. The text of each other element stays in the file, without a look of its own.

| Content     | Elements and attributes                                                                                                     |
| :---------- | :-------------------------------------------------------------------------------------------------------------------------- |
| Document    | `html` with `lang` and `dir`, `title`, `meta` with the name `author`, `description`, or `keywords`, `base` with `href`      |
| Text        | `p`, `h1` to `h6`, `br`, `div` and the other sections such as `section`, `article`, `main`, `header`, and `footer`          |
| Bold        | `b`, `strong`                                                                                                               |
| Italic      | `i`, `em`, `cite`, `var`, `dfn`, `address`                                                                                  |
| Lines       | `u` and `ins` (below the text), `s`, `strike`, and `del` (through the text)                                                 |
| Code        | `code`, `kbd`, `samp`, `tt` in a line, and `pre` for a block of code                                                        |
| Size        | `small`, `big`, `sup`, `sub`                                                                                                |
| Other look  | `mark` (a yellow background), `q` (quotation marks), `font` with `color`, `center`                                          |
| Links       | `a` with `href`, `title`, and `name`                                                                                        |
| Lists       | `ul`, `ol` with `start`, `type`, and `reversed`, `li` with `value`, a check box at the start of an item, `dl`, `dt`, `dd`   |
| Tables      | `table` with `border` and `cellpadding`, `caption`, `colgroup` and `col` with `width` and `span`, `thead`, `tbody`, `tfoot` |
| Rows, cells | `tr`, `th`, and `td` with `align`, `valign`, and `bgcolor`, `th` and `td` with `colspan` and `rowspan`                      |
| Images      | `img` with `src`, `alt`, `width`, and `height`, `picture`, `figure` with `figcaption`                                       |
| Blocks      | `blockquote`, `hr`, `details` with `summary`                                                                                |
| Global      | `lang`, `dir`, `id`, `hidden`, `align`, `style`                                                                             |

- A link needs an `href` with the protocol `http`, `https`, `mailto`, or `tel`, or with the `id` of an element as `#id`. Each other link becomes text.
- The `title` of a link becomes its description for a screen reader.
- An `id` becomes an anchor only when a link of the page goes to it.
- A check box at the start of an item of a `ul` makes a task list. The attribute `checked` gives its state.
- An `ol` with `type="a"`, `"A"`, `"i"`, or `"I"` has letters or Roman numbers as markers.
- The rows of a `thead` are the header rows. A `th` is a header cell with bold text in the middle.
- The content of a cell is in the middle of the height of its row, as in a browser.
- A table has the lines of the default table style. The attribute `border="0"` removes them.
- A `figure` with one image and one `figcaption` becomes a block of the kind `figure`.
- A `picture` gives its `img` element. A `details` element shows its content.
- A `dt` has bold text. A `dd` has an indent.
- The attributes `dir` and `align` have an effect only on an element that starts a block.
- The text of a form stays in the file. The reader skips only its controls.

## The `style` properties

The reader knows these properties of a `style` attribute. Each other property has no effect.

| Property                                  | Elements                        | Effect                                                                |
| :---------------------------------------- | :------------------------------ | :-------------------------------------------------------------------- |
| `color`                                   | Each element                    | The color of the text                                                 |
| `font-weight`                             | Each element                    | Bold text for `bold`, `bolder`, and a number from 600                 |
| `font-style`                              | Each element                    | Italic text for `italic` and `oblique`                                |
| `font-size`                               | Each element                    | The size of the text: a length, a percent, or a keyword               |
| `text-decoration`, `text-decoration-line` | Each element                    | A line below or through the text: `underline`, `line-through`, `none` |
| `white-space`                             | Each element                    | The white space stays for `pre`, `pre-wrap`, and `break-spaces`       |
| `background-color`, `background`          | Elements in a line, cells, rows | The color behind the text, or the background of a cell                |
| `vertical-align`                          | Elements in a line, cells, rows | `super` and `sub` for text, `top`, `middle`, and `bottom` for a cell  |
| `text-align`                              | Blocks                          | `left`, `center`, `right`, `justify`, `start`, or `end`               |
| `line-height`                             | Blocks                          | The height of a line: a number, a percent, or a length                |
| `direction`                               | Blocks                          | `ltr` or `rtl`                                                        |
| `margin-left`, `padding-left`             | Blocks                          | The indent of the block                                               |
| `margin-top`, `margin-bottom`             | `p`, `h1` to `h6`               | The space above and below the block                                   |
| `break-before`, `break-after`             | Blocks                          | A page break for the value `page`                                     |
| `width`, `height`                         | `img`, and `width` for `col`    | The size of the image, or the width of the column                     |
| `list-style-type`, `list-style`           | `ul`, `ol`                      | The markers of the list                                               |
| `border`, `border-style`                  | `table`                         | No lines for the value `none`                                         |
| `display`                                 | Each element                    | `none` hides the element. `block` starts a block                      |
| `visibility`                              | Each element                    | `hidden` hides the element                                            |

- A length has the unit `pt`, `px`, `in`, `cm`, `mm`, `pc`, `q`, `em`, `rem`, `ex`, or `ch`. One `px` is 0.75 points.
- A color is a name, a hex value, or a value of `rgb()`, `rgba()`, `hsl()`, or `hsla()`.
- A color with an alpha value becomes its color on a white page.
- The old properties `page-break-before` and `page-break-after` with the value `always` also give a page break.
- A page break has an effect only outside a list, a table, a quote, and a figure.
- The `background-color` of a block such as `p` or `div` has no effect.
- The word `!important` has no effect: the value stays as it is.
- The reader ignores a `style` attribute with more than 10,000 characters.

## The limits

The reader makes a document from the content of a page. It does not make a picture of the page.

- It has no style sheets and no cascade. It reads only `style` attributes.
- It has no layout of CSS: no `float`, no flexbox, no grid, and no positions. Each block is below the block before it.
- It does not know `font-family`. The text has the fonts of the options of the render.
- An image is a block. An image in a line of text ends the paragraph, and the text after it starts a new paragraph.
- It skips scripts, the controls of a form, `svg`, `math`, `iframe`, `video`, `audio`, and `canvas`.
- It goes into 400 levels of elements. A deeper element gives only its text.
- It keeps 100 levels of lists, tables, quotes, and figures. A deeper one gives only its blocks.

For a page that must look as in a browser, use the print function of a browser. Use `pdfsmith` for a document: text, lists, tables, and images in a tagged file.
