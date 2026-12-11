# The architecture of `pdfsmith`

This file is the map of the package.

In this file, the input is the document that a caller gives to the render, and the layout tree is the checked form of it, with each field. A writer is a program that makes the full tree itself, for example from the document of an editor.

## The three layers

| Folder        | Job                                                               | Imports                                                |
| :------------ | :---------------------------------------------------------------- | :----------------------------------------------------- |
| `src/tree`    | The types of the layout tree: plain data, valid JSON except bytes | Nothing                                                |
| `src/layout`  | The tree to pages: lines, blocks, tables, notes, page breaks      | The tree, `linebreak`, `bidi-js`                       |
| `src/surface` | The pages to the bytes of the file: fonts, images, drawing, tags  | The tree, the types of the layout, `pdfkit`, `fontkit` |

The modules of the entry are in `src`:

- `render.ts` has `renderPDFBytes` and `renderPDF`, which run the layers.
- `options.ts` has the options and the input of a render: the types, the checks, and the defaults.
- `document.ts` has the types of the blocks of the input, and `readDocument`, which checks them and makes the layout tree.
- `conformance.ts` has the checks of the option `conformance`: the rules of PDF/UA-1 that the render can check.
- `images.ts` loads the images and checks each file.
- `fonts.ts` has the font set of a tree and the standard faces.
- `tick.ts` gives the pauses of the render.
- `PDFSmithError.ts` has the error class of the package.

The package has three entry points:

- `pdfsmith` (`src/index.ts`) exports `renderPDF`, `renderPDFBytes`, `checkRenderInput`, `checkRenderOptions`, `hasPlatformBytes`, the error class, and the types of the options, of the input, and of the tree. The layout and the surface are internal.
- `pdfsmith/html` (`src/html`) exports `readHTML`, which makes the input of a render from a text of HTML. It imports `parse5`, the module `document.ts`, and types. It does not load the render, so `pdfkit` is not in a bundle that only reads HTML.
- `pdfsmith/testing` (`src/testing`) exports a reader of the files that the package writes, and makers of PNG and JPEG files. It imports no module of the render and no library, so the tests of an application can use it alone.

The test `src/imports.test.ts` keeps the rules of the layers and of the entries `html` and `testing`.

## The pipeline

1. The caller makes the content: the blocks, the notes, and the address of each image. The options give the page, the margins, the font files, and the function that loads an image.
2. `options.ts` checks the options and the fields of the input, and `document.ts` checks each block. A wrong value gives a `PDFSmithError` before a call of an option. Each missing value gets its default. `document.ts` also finds each image without an alternative text and each heading that skips a level. With the option `conformance`, each of them stops the render here, and so does an input without a title.
3. `images.ts` loads each address one time with `resolveImage`, four at a time, with its limits. It reads the type and the size of each PNG or JPEG file from its bytes, and it checks the data that `pdfkit` decodes later.
4. The surface opens the font files and gives the measurer. It also opens each image that loaded, and gives its size in pixels after its orientation. An image without a file gets a call of `onImageError` and a report entry.
5. The layout (`src/layout/layout.ts`) makes the flow blocks of the notes and of the body, and then puts their lines on pages. It is a pure function of the tree and the measurer. `src/layout/flow.ts` has the flow blocks and the page that the layout fills (`PageSink`), with the notes of each page. `src/layout/table.ts` has the tables, and `src/layout/bidi.ts` has the levels of UAX #9.
6. The functions `header` and `footer` get each page number, the page count, and the headings of the section at the top of the page (`headingsOfPages`). The layout lays out the three parts of each one as lines without a wrap (`layoutMargins`).
7. The surface draws each page. It uses no text wrap, no `list()`, and no `table()` of `pdfkit`.
8. `pack.ts` packs the finished file: object streams and a cross-reference stream.

The render checks the options, each value of the input, and each image file. So the layout and the surface only get a tree of the right form.

## The input (`src/document.ts`)

- The input has the same blocks as the layout tree, with each field of a style optional. A text is a paragraph, a run, an item of a list, or a cell. An image block can name its address in `src`.
- `readDocument` goes through the input one time and makes a new tree. It reads only the fields that it knows, so a value of the input never reaches the layout without a check.
- The defaults follow the place of a block. A block takes the look of the text of the document (`style` of the input). A heading takes its size from its level, as a factor of the size of the text. A paragraph in an item of a list or in a cell has less space below it.
- A full tree is a valid input, and its values stay as they are. So a writer needs no other entry. The check of a full tree of 61 pages takes about 2% of the time of the render.
- Each number has a range, each text has a length, a color is `#RRGGBB` or `#RGB`, and a URL of a link has the protocol `http`, `https`, `mailto`, or `tel`. A field with a name that the reader does not know is an error.
- The blocks have 200 levels at most. Without this limit, a deep input gives a stack overflow in place of a `PDFSmithError`.
- An error names the path of the value, such as `blocks[2].rows[0][1].colSpan`. A path of more than 240 characters loses its middle.
- `src/document.test.ts` has the defaults, the full tree, each error, and random inputs: 4,000 changed inputs for the reader and 400 for the full render. Each one gives a result or a `PDFSmithError`.

## The reader of HTML (`src/html`)

- `readHTML` parses the text with `parse5`, which builds the tree of the HTML standard without a DOM. The option `scriptingEnabled` is off, so the content of `noscript` is content.
- The result is the input of `document.ts`, not the full tree. So the render checks it as each other input, and the reader needs no knowledge of the layout.
- `walk` goes through the tree one time. A place (`Flow`) has the blocks of one list of blocks, and the parts of the block that is open. An element that starts a block ends the open block (`flush`). So text around blocks becomes paragraphs.
- A `Look` is the look that an element gives to its content. An element without an effect gives the same object, and text of the same object goes into one run. Only an element that starts a block changes the alignment, the direction, the language of the block, and the indent.
- White space becomes one space. A space at the start of a block, after a line break, after another space, and at the end of a block goes away. In `pre` and with `white-space: pre`, the white space stays.
- `css.ts` reads the declarations of a `style` attribute, a color, and a length. A color with an alpha value becomes its color on a white page.
- A link to `#id` becomes a link to an anchor only when the document has the id. An id gets an anchor only when a link goes to it.
- The reader limits each value to the range of the input: a span, a width, a font size, and the counter of a list. A text of HTML never gives an input that the check refuses. `src/html/readHTML.test.ts` gives 1,500 random documents to prove it.
- The reader goes 400 elements deep, and a deeper element gives only its text. Lists, quotes, tables, and figures have 100 levels in the result, and a deeper one gives its blocks to the place around it. So 100,000 elements in each other give no stack overflow.

## The pauses

- The layout (`layoutSteps`) and the draw (`drawSteps`) are generators. They stop between two blocks or two pages when 16 ms of work passed. The render then waits for a later task and reads the signal.
- The draw also stops before and after the first draw of each image. `pdfkit` decodes an image there, and a PNG file with transparency takes a long task.
- A pause uses `setImmediate`, then a `MessageChannel`, then `setTimeout`. `scheduler.yield()` is not used: its continuation runs before the timers, so a timer could not stop the render.
- The ticker closes its port at the end and at an abort. `layoutDocument` runs the generator without a stop, so the layout tests stay synchronous.

## The line layout (`src/layout/text.ts`)

- The text of a block is one string with segments. The control characters go. A tab is four spaces.
- The soft hyphen and the format characters without a glyph stay in the text for the break opportunities. They have no width, and the layout does not draw them. A line that ends at a soft hyphen gets a hyphen, and the word before it needs the room of the hyphen.
- The font of each character: the face of the run, then the faces of the fallback families. A space takes the face of its run without a check. A character that no face has is a piece of its own with the flag `missing`. Its width is `missingWidth` of the measurer, one box for each character, so no font shapes it. The marker of a list item has the same rule.
- Each text gets U+FFFD in place of a surrogate without its pair and of a noncharacter. `document.ts` does the same for each text that it checks.
- The break opportunities come from one pass of `LineBreaker`. A piece ends at a break, at a change of font, and before its white space.
- A word goes on the line when its ink fits. A word wider than the line breaks after the last grapheme cluster that fits (with `Intl.Segmenter` where it exists). The drawn text has no joiner, so a piece keeps the places of its joiners, and the break does not go there. A space at the end of a line hangs.
- The alignment: a line in the middle, on the right, or justified. A justified line spreads the room over the spaces between its words, and the decorations cover that room. The last line of a justified block, and a line before a forced break, are on the left.
- A marker wider than the indent of its item moves the first line (`firstIndent`).
- The line box follows the CSS model: each piece has its ascent, its descent, and half of its leading. The strut of the block is always in the line.

## Text from right to left (`src/layout/bidi.ts` and `src/layout/text.ts`)

- Each text block, list, table, and box of the tree has its direction. The writer gives it: `pdfsmith` has no rule for a block without a direction, and no `dir="auto"`. The field `direction` of the tree is the direction of the footer and of the notes.
- The steps of a line with both directions:
  1. The text of the block is one string in its logical order (`flatten`).
  2. The levels of UAX #9 come from `bidi-js` (`bidiLevels`). An LTR block skips this step when it has no character of the types R, AL, or AN and no right-to-left control. One regular expression test is this direction check.
  3. `piecesOf` cuts a piece at each change of level and of a script from right to left, as at a change of font. So the measurer gets a run of one font, one script, and one direction. A piece at an odd level draws the mirror form of each character and keeps its text without them.
  4. The greedy wrap works on the logical order, as before.
  5. `lineBox` gives the pieces of each line the visual order of rule L2. The white space at the logical end of a line hangs, with the base level (rule L1). The content starts at the start edge, and the indent of a first line is on the start side.
  6. The runs of a line stay in the logical order, each one at its visual place. Adjacent pieces of one odd level join into one run with their logical text.
- `bidi-js` scans back from each European number to a strong character, and forward from each first-strong isolate. Both scans are quadratic in the length of a paragraph. So `bidiLevels` resolves each first-strong isolate in one pass from the end. It gives `bidi-js` each line of the text alone (a line feed is a forced break, with the base level of the block). It cuts a line after 512 code units between two strong characters of one type, else at 2,048 code units. A piece gets the open explicit controls, and at a forced cut the last strong character, as a prefix. So the work is linear.
- A list from right to left has its markers on the right, in their visual order (`.1`). The label element has the logical text as its actual text. A box from right to left has its inset and its bar on the right. A table from right to left has its first column on the right, and a narrow table sits at the right edge.

## The flow (`src/layout/layout.ts`)

- A block that holds blocks is flat in the flow. Each flow block has its x, its width, its lines, and the frames of its containers. A list item gives an indent of 24 points, and a quote gives an inset of 15 points with a bar. A callout and a code block give a padding of 8 points with a fill. A container never makes the text narrower than 72 points.
- The space between two blocks is the larger of the space after and the space before. A block at the top of a page has no space before it. A nested list has no space around it.
- A paragraph keeps 2 lines at the bottom and 2 lines at the top of a page. At the top of a page, the rules give way. A note that takes the rest of its page can leave one line of a paragraph on that page or on the next page.
- A heading keeps with the first lines of the next block. An image in a figure keeps with its full caption. One pass from the end gives the height of each chain.
- The marker of a list item goes to the first line of the item, so it stays with that line on its page. An item without a line, such as an empty item or an item with only a page break, gets one line for its marker.
- The frame of a container gets its decoration on each page from its first line to its last line on that page. The padding is at its start, at its end, and at each page break.
- An image is one line. Its size comes from the node, a percent of the width, or the file, with the ratio of the file. It is never wider than the text. Its height and the padding of its boxes are never higher than the body. An image without a file is its alternative text in a frame.
- A page break starts a new page, unless the page is empty.
- The regions of a page: the header (the top margin), the body, the notes at the foot of the body, and the footer (the bottom margin).
- A table of contents (`toc`) has one flow block for each heading after it. `flowText` gives each heading a destination. `fillToc` puts the entries in the place of the block after the flow of the document. Each entry keeps room for its page number, so the layout needs one pass. `fillPageNumbers` adds the numbers and the dots to the lines after the pages are complete.
- `PageSink` calls `onPage` at the end of each page. The render throws from it when the file needs more pages than the option `maxPages`, so the layout of a long table stops early.

## Footnotes (`src/layout/flow.ts` and `src/layout/layout.ts`)

- The writer gives each reference a number in the order of the references. It writes the blocks of each note after the body, in 0.8 times the size of the text. A reference in a note writes nothing, and a reference without a note gives its number in brackets.
- The layout makes the flow blocks of each note before the body, in the width of the body. The number is in an indent of 14 points. Each note is a stack of lines (`stackOf`). The layout lays out each page one time: the notes add no second pass.
- The fit of a line: the line and its new notes must fit above the notes of the page. Each new note counts in full, except the last one with its first line. When the page has no note yet, the short line must fit too. When a note before it continues on the next page, a new note waits there too, so the line goes to the next page. At the top of a page, the line stays, and its new notes wait while a note continues.
- At the placement of the line, the new notes take the lines that fit below the content, in their order. The first note that does not fit in full continues at the foot of the next page, and each note after it waits there. So the parts of two notes never mix on a page.
- A note can take the rest of its page. So the layout checks the fit again before each next line of the same block. A line that no longer fits goes to the next page. The notes that continue take half of the body of the next page at most, so the page keeps room for text. At the top of a page, a line always goes, and its notes take the lines that fit, also none.
- A line of a table holds back the notes of its references. After the table piece on the page, the notes go below it when they fit, else on the next page. A repeated header row is an artifact and starts no note.
- After the last block, the rest of the notes go on more pages, which can take the whole body.
- The notes of a page are at the foot of the body: a short line of 72 points as an artifact, then each part of a note, with 2 points after it. The first line of a note has the named destination of its references.

## Tables (`src/layout/table.ts`)

The writer gives the rows and the cells as the document has them, and the column widths in points (a pixel is 0.75 points). It also gives the look of each cell and the caption of the table figure. The text of a header cell is bold. A page break in a cell gives no block and one report entry `pageBreak`. The layout makes the grid valid (`gridOf`), with the table model of HTML:

- A span that is not a number from 1 is 1, a fraction is cut, and a span above 1,000 is 1,000.
- A cell takes the first free column of its row after the cell before it, so two cells never have one place. Its column span stops at a busy slot and at column 1,000.
- A row span stops at the last row.
- A cell that finds no free column before column 1,000 gives its blocks to the cell before it.
- Each run of free slots in a row gets one empty filler cell: a short row, an empty row, and a hole below a row span. A filler cell is an empty `TD`.
- A table without a row or without a cell gives only its caption. No case throws, and each cell of the document is in the file.

The column widths (`columnWidthsOf`). The room is the width of the parent: the body, a cell, a list item, or a box.

1. With a width for each column, the widths stay when their sum fits the room. A wider table gets a smaller scale. A column below 18 points gets 18 points, when the sum still fits.
2. Else, a column without a width gets an equal part of the free room, and 18 points at least.
3. A table that is then wider than the room, or a column below 18 points: each column gets 18 points, and the room above it goes to the columns in proportion to their width above 18 points. When the room has no place for 18 points in each column, each column gets an equal part.

The cells:

- A cell has a padding of 5 points on the left and the right and 3 points at the top and the bottom. A column narrower than the padding gets a smaller padding. The content of a cell is 1 point wide at least.
- The blocks of a cell are flow blocks in the width of the cell. They are flat in a stack of lines and tables at their natural places. A page break in a cell does nothing. In a cell, the blocks have no rules for the lines at the top and the bottom of a page, and no keep rules.
- A row is as high as the highest cell that ends in it: its content and its padding, less the rows above it that the cell spans. So a row-span cell gives its extra height to its last row.
- A cell with a column span has the width of its columns. The vertical place of the content is at the top, in the middle, or at the bottom of the free room.
- An image in a cell is never wider than the cell or higher than the page less the padding of the cells around it.

The rows on pages (`placeTable`):

- The caption is above the table. The caption, the header rows, and the first two lines of each cell of the next row stay on one page.
- A row that fits goes on the page. A row that does not fit can break at the end of the page. It breaks when each cell that starts in it keeps its first two lines there, or all of its content. Else the row goes to the next page. At the top of a page, the row always breaks, and each cell takes one line at least.
- Each cell of a row that breaks continues on the next page at its place. A row higher than a page uses as many pages as it needs. A table in a cell breaks over pages in the same way.
- The content of a row-span cell flows from its top, at its last row or at the end of the page. Its region on the next page starts below the header rows that repeat, so its text stays at its rows.
- The header rows are the leading rows with cells of their own that are all header cells. A filler cell does not count, and a row that only row spans from above cover ends them. The rows that repeat end before a header cell that spans into the body. So a header cell with such a span in the first row gives no repeat. The header rows repeat at the top of each next page when they are not higher than half the body. For a table in a cell, the limit is half the room of the cell. A repeated row is an artifact.
- At the top of a page, a row without content left always ends. In a deep table, its padding can then go below the body. So the layout always ends.
- The top table stops between two rows for a pause.

A layout table: one row of cells without lines and without structure elements. Its blocks belong to the parent element, in the order of the columns. Its widths are shares of the room. The padding of its outer cells is outside the room, so its text lines up with the text around it.

The lines and the backgrounds:

- Each piece of a cell on a page gets its background first. A frame and a background get their place in the list of the frames at their first content on the page. So an inner decoration is over an outer one.
- The lines are filled rectangles of 0.5 points. Each piece of a cell has its top edge and its left edge. A cell in the last column also has its right edge. A cell in the last row, or at the end of a page, also has its bottom edge. So two cells have one line between them, and a span has no line inside it. When a row goes to the next page, one line closes the table at the bottom of the page.
- The lines are in their own list of the page, over the frames and below the text.

## The surface (`src/surface/surface.ts`)

- The file is PDF 1.7, tagged, with the language, the title, and the flag that shows the title.
- An element gets its object at its first content. Each drawn text is in marked content. The header, the footer, the decorations, the frames of the boxes, and the rules are artifacts.

| Content                 | Structure type                    | Attributes                                    |
| :---------------------- | :-------------------------------- | :-------------------------------------------- |
| Paragraph, heading      | `P`, `H1` to `H6`                 | `Lang`                                        |
| Link, inline code, span | `Link`, `Code`, `Span`            | The reference to the annotation of a link     |
| List                    | `L`                               | `/A << /O /List /ListNumbering ... >>`        |
| List item               | `LI` with `Lbl` and `LBody`       | `ActualText` of a bullet, `Alt` of a task box |
| Code block              | `Code`                            |                                               |
| Quote                   | `BlockQuote`                      |                                               |
| Callout                 | `Div`                             | `T` with the kind                             |
| Figure                  | `Div` with `Figure` and `Caption` | `Alt` and the `Layout` box of the figure      |
| Table                   | `Table` with `Caption` and `TR`   |                                               |
| Header cell             | `TH`                              | `Scope`, `RowSpan`, `ColSpan`, and the `ID`   |
| Data cell               | `TD`                              | `RowSpan`, `ColSpan`, and `Headers`           |
| Footnote reference      | `Reference` with `Link`           | The `Link` goes to the destination of a note  |
| Footnote                | `Note` with `Lbl` and its blocks  | `ID`, in the `IDTree`                         |

- A run without glyphs has its own marked content `Span` with `ActualText`, so a reader of the text gets the character. The surface draws a box for each character of the run, for a font file as for a standard font. The file never has the glyph `.notdef` of a font, which PDF/UA-1 forbids.
- With the option `conformance`, the surface adds the identifier of PDF/UA-1 to the XMP metadata. It also keeps the name of each standard font with text, and the render throws for one after the draw.
- A run from right to left has its own marked content `Span` with `ActualText`: its logical text without the mirror characters. Its glyphs are in the visual order in the content stream. So the structure tree and a search get the logical order from the actual text. A viewer that extracts the text without the actual text uses the glyphs and its own order: the viewer of macOS puts a mirrored bracket in another place.
- The structure element of a note follows the element of the block of its reference: the surface makes it right after the block (`notes` of the element).
- Each font file goes to `pdfkit` through a proxy (`shapingFont`). Its `layout` gets the direction of the run and the features `vert` and `vrt2` off. A standard font has no shaping: the surface turns the characters of a run from right to left.
- The surface writes the text operators itself. It does not call `text()` or `widthOfString()` of `pdfkit`: for each run, `text()` shapes the text three times, and it saves and restores the graphics state.
  - `#shape` asks the font of `pdfkit` (`encode`) for the glyphs of a text one time, and keeps the result for the face: the width, and the operands of the operator `TJ`. A text from left to right is the sum of its words and its spaces. A font file shapes a run from right to left as a whole, because the order of its words is a part of the shaping.
  - The measure and the draw use the same shaped texts. So a font shapes each different word of a document one time, and the width of the measure is the width of the draw.
  - A run is `BT`, a text matrix, the font, one or more `TJ`, and `ET`. The page has its origin at the top, so the text matrix `1 0 0 -1 x y` turns the glyphs. A glyph with an offset, such as a mark above a letter, gets its own text matrix.
  - The kerning between a word and the space next to it is not in the file. A face keeps 20,000 shaped texts at most.
- A header cell in the header rows has the scope `Column`, and each other header cell `Row`. A table can have a span or a row header. Then each data cell names the column headers of its columns and the row headers of its rows on its left. The `IDTree` of the structure tree has the id of each header cell.
- The surface makes the caption, the rows, and the cells of a table with the table element, in their order. So an empty cell is in the tree. The order of the tree is the order of the rows, also for a row over pages.
- A repeated header row is one artifact of the type `Pagination` for each line, without a structure element and without a link.
- A link to a URL is a link annotation. A link to an anchor goes to a named destination with an own name (`d0`, `d1`, and so on).
- A character that a standard font does not have is a box.
- The surface opens each image one time, so the file has one image object for each address.
- `hasPlatformBytes()` is `false` in jsdom, and `renderPDF` then throws.

## The pack (`src/pack.ts`)

- `pdfkit` writes each object as text, and a cross-reference table with 20 bytes for each object. A tagged file has one object for each structure element. In a report of 61 pages, the structure elements and the table were two thirds of the file.
- `packFile` reads the finished bytes: the table, the trailer, and the place of each object. It puts each object without a stream into an object stream of 200 objects at most, and it compresses each stream. It replaces the table and the trailer with a compressed cross-reference stream. Both are parts of PDF 1.5.
- The objects with a stream stay as they are. The catalog and the information dictionary also stay outside the object streams, so a simple tool finds `/StructTreeRoot` and the title without a decompression.
- The pack uses `CompressionStream`, which a browser, a worker, and Node have. Without it, the file stays as `pdfkit` wrote it.
- The pack reads only the form that `pdfkit` writes: one table, objects of generation 0, no encryption. It returns a file of another form without a change. `src/pack.test.ts` has the cases.
- The reader of `pdfsmith/testing` reads both forms. `benchmarks/validate.mjs` reads a file with pdf.js, a reader that does not come from this package.

## The defects and limits of `pdfkit` 0.21.0

The surface works around each one.

- A link annotation writes a plain string option as a PDF name. The surface passes a `String` object.
- The option `left` of an outline item counts from the right edge.
- The browser build reads a URL at its load, so a bundle that runs from a `blob:` URL throws.
- The missing glyph of a font file maps to U+0000 in the text of the file, and its width in the font dictionary is not in the units of the dictionary. The surface never draws this glyph.
- A standard font has no glyph outside WinAnsiEncoding, and `pdfkit` writes a wrong hex string for such a character.
- The date and the id of the file change in each run, so two runs give different bytes.
- The browser build has its own stream, which drains its chunks with `Array.shift()`. `end()` writes each structure element at once, so a list of 10,000 items took 18 s in Chromium. The surface reads the chunks of that stream after `end()`: 41 ms.
- `openImage` keeps no cache for bytes: each call embeds a new copy. The surface opens each image one time.
- `pdfkit` decodes a PNG file with transparency in the draw. A broken file there would break the PDF file, so `src/images.ts` checks the rows of each PNG file before the render. It also refuses a second `IHDR` chunk, the chunks of an animated PNG file, and each JPEG marker that `pdfkit` reads in another way. The surface refuses a file that `pdfkit` reads with another size than the size of that check.
- In jsdom, the checks `instanceof Uint8Array` fail across the realms, and `pdfkit` writes broken streams.
- The function `table()` puts a cell with a row span over a page break at a wrong place, and it loses lines of a cell. The package has its own table layout.
- `pdfkit` writes no `IDTree` for the ids of the structure elements, also not for its own `table()`. The surface writes it.
- Without the option `features`, `pdfkit` shapes each word of a text alone and puts the words in the logical order. A run from right to left then has its words in the wrong order. The surface always gives `features`.
- `markContent` writes `ActualText` only for the tag `Span`. The label of a list from right to left has its logical text on its structure element.

## The defects and limits of `fontkit` 3.0.0 and `bidi-js` 1.1.0

- `fontkit` applies the feature `vert` in horizontal text: the punctuation of Chinese text in Songti SC gets its vertical form. The proxy of the surface turns `vert` and `vrt2` off.
- Without a direction, `fontkit` takes the direction of the script of the first letter. A run of Arabic-Indic digits at an even level would turn. The proxy gives the direction of the run.
- `bidi-js` reads the type of each UTF-16 code unit: a letter of a script from right to left outside the Basic Multilingual Plane, such as Adlam, has no right-to-left type.
- `bidi-js` scans back from each European number and forward from each first-strong isolate: quadratic in the length of a paragraph. `bidiLevels` works around it (see "Text from right to left").

## The tests

- The layout tests use `test/fixedMeasurer.ts`, so they need no font and no PDF library. `src/layout/tables.test.ts` has the rules of the tables. `src/layout/rtl.test.ts` and `src/layout/notes.test.ts` have the rules of the text from right to left and of the notes.
- `test/styles.ts` has the styles of a code block, a quote, and a table for the layout tests.
- `src/render.test.ts` runs `renderPDFBytes` with the standard fonts and reads the file with the reader of `pdfsmith/testing`: the tags, the outline, the pages, the footer, the images, the report, and the signal.
- `src/options.test.ts` has each check and each default of the options and of the fields of the input.
- `src/document.test.ts` has the reader of the input (see "The input").
- `src/html/readHTML.test.ts` has the reader of HTML: each element, the white space, the links, the skipped content, hostile documents, and a render of the result.
- `src/pack.test.ts` has the pack of a file: the form of the packed file, the files that stay as they are, and the same content for the reader.
- `src/images.test.ts` has the load of the images: the checks of a PNG or JPEG file, and the limits. `src/testing/images.ts` makes each image file by code.
- `src/layout/bidi.time.test.ts` checks that the levels of UAX #9 take linear time.
- `src/surface/fonts.system.test.ts` reads font files of macOS and skips without them: the shaping of Arabic text in Arial, and the feature `vert` with Songti SC.
- `src/independent.node.test.ts` reads the files with pdf.js, a reader that does not come from this package: the pages, the text, the roles of the structure tree, the outline, the links, and no warning. It runs in Node. The reader of `pdfsmith/testing` knows only the form that the package writes, so it can share a fault with the writer.
- `src/conformance.test.ts` has the option `conformance`: the identifier in the file, each input that the render refuses, and the report entry `heading`.
- `scripts/validatePDFUA.mjs` checks 17 sample files with veraPDF, the reference validator of PDF/UA-1. `scripts/pdfuaSamples.mjs` has the samples. The script needs Java and the jar file of veraPDF, so it is not a part of `pnpm check`. The CI has a job for it.
- `src/imports.test.ts` keeps the rules of the layers.
- `src/policy.browser.test.ts` runs a bundle of the package in a frame with a strict Content Security Policy. `src/worker.browser.test.ts` runs a bundle in a Web Worker. `test/bundle.mts` builds the two bundles with esbuild.
- `pnpm test` runs the tests in Node. `pnpm test:chromium`, `pnpm test:firefox`, and `pnpm test:webkit` run them in a browser. The tests that read the file system run only in Node.
