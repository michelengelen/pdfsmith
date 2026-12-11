# Changelog

This file has each change that a user of the package sees. The versions follow [Semantic Versioning](https://semver.org/).

## Unreleased

- Add the field `code` of `PDFSmithError`: `'invalid-input'`, `'invalid-option'`, `'conformance'`, `'page-limit'`, `'image'`, `'invalid-file'`, or `'environment'`.
- Make the markers of a list from its `numbering`: letters, Roman numbers, circles, and squares.
- Make a note reference superscript text by default, and give it the `label` of its note.
- Give an error for `columnWidths` with a different number of entries than the columns of the table.
- Add `countTableColumns`, which returns the number of columns of a table.
- Give an error for an option with a name that the render does not know.
- Give an error for a `title`, `author`, `subject`, or `keywords` that is not a text.
- Give a `PDFSmithError` in `readPDF` of `pdfsmith/testing` for bytes that are not a PDF file.
- Add `renderPDF` and `renderPDFBytes`: a layout tree of plain data becomes a tagged PDF 1.7 file.
- Add the options `pageSize`, `margin`, `fonts`, `font`, `resolveImage`, `onImageError`, `footer`, `onReport`, and `signal`.
- Add `checkRenderOptions`, which checks the options without a render.
- Add the load of PNG and JPEG images, with checks of each file and with limits.
- Add `PDFSmithError`, the error class of the package.
- Add the entry `pdfsmith/testing`: a reader of the files that the package writes, and makers of image files.
- Write the objects of a file in compressed object streams, with a cross-reference stream (PDF 1.5). A tagged report of 61 pages has 366 kB in place of 1,135 kB.
- Shape each different word of a document one time, for the measure and for the draw. A report of 61 pages with a font file renders about 5 times faster.
- Check each value of the input. A wrong value gives a `PDFSmithError` with the path of the value, for example `blocks[2].rows[0][1].colSpan`.
- Make each field with a default optional in the input. A text can be a paragraph, a run, an item of a list, or a cell of a table.
- Add the field `style` of the input: the look of the text of the document.
- Add the field `src` of an image block: the address of the image, in place of an index.
- Add `checkRenderInput`, which checks an input without a render.
- Let the function of the option `resolveImage` return its value without a promise.
- Add the entry `pdfsmith/html` with `readHTML`: a text of HTML becomes the input of a render.
- Add the field `align` of a table cell: the alignment of the text of the cell.
- Give the text of a code block the font of the code by default.
- Add the option `codeFont`: the font family of code.
- Add the report entry `alt`: an image without an alternative text.
- Add the fields `author`, `subject`, and `keywords` of the input: the properties of the file.
- Add the option `conformance`: with `'pdf-ua-1'`, the file has the identifier of PDF/UA-1, and the render throws for an input that breaks a rule that it can check. veraPDF finds no failed rule in the sample files.
- Add the report entry `heading`: a heading that skips a level.
- Draw a box for a character that no font has, also with a font file. The file never has the missing glyph of a font, and a reader of the file still gets the character.
- Put U+FFFD in place of a surrogate without its pair and of a noncharacter in each text of the input.
- Add the option `header`: a function that gives the header of each page, in the top margin.
- Let the functions `header` and `footer` return the parts `start`, `center`, and `end` in place of one text.
- Give the functions `header` and `footer` the field `headings`: the headings of the section at the top of the page, for a running header.
- Add the option `maxPages`: the render stops with a `PDFSmithError` when the file needs more pages.
- Add the report entry `anchor`: a link to an anchor that the document does not have.
- Add the block `toc`: a table of contents with a link and the page number for each heading after it.
- Compose each letter with its accents (the form NFC of Unicode) before the layout. A letter with a separate accent that the font does not have alone is no longer a box.
