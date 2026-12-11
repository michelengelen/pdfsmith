# The comparison

This folder compares `pdfsmith` with other libraries that make a PDF file from data. Each library renders the same report. The folder is not a part of the package, and it has its own dependencies.

## The report

`content.mjs` makes the report from a seed, so each run has the same text. A section has a heading, four paragraphs with bold text, italic text, and a link, a list of three items, and a table of 12 rows and 4 columns. A report of 60 sections has about 60 pages.

## The libraries

| Library               | Version | Input                               |
| :-------------------- | :------ | :---------------------------------- |
| `pdfsmith`            | Local   | JSON                                |
| `pdfmake`             | 0.3.16  | JSON, with the option `tagged`      |
| `@react-pdf/renderer` | 4.9.2   | React elements                      |
| `jspdf` + `autotable` | 4.2.1   | Calls of a drawing API              |
| Chromium print        | 153     | HTML, with the options for the tags |

## The commands

```bash
pnpm build                                # in the root of the repository
cd benchmarks
pnpm install --ignore-workspace
node compare.mjs --sections 3,60 --runs 15 --font standard,roboto
node compare.mjs --out files              # also writes each file
node validate.mjs files/*.pdf             # reads each file with pdf.js
node --cpu-prof profile.mjs 60 5 roboto   # a CPU profile of pdfsmith
```

`compare.mjs` gives the median time of the runs, the fastest run, the CPU time of the process, the size of the file, and the content of the structure tree. The first run of a library is not in the median. The CPU time has no value for Chromium, which renders in another process.

## The results

The tables have one run of 11 December 2026: 60 sections, the median of 15 runs, Node 26.8.1, Apple M4. The machine had other work at the same time. A run under heavy load gave times that were 3 to 5 times higher, with almost the same ratios. So read the ratios, not the absolute times.

### Standard fonts

| Library               |     ms |    kB | Pages | Tagged content                    | Outline |
| :-------------------- | -----: | ----: | ----: | :-------------------------------- | :------ |
| `pdfsmith`            |     85 |   371 |    62 | Headings, lists, tables, links    | Yes     |
| `pdfmake`             |    220 |   484 |    57 | A structure root without elements | No      |
| `jspdf` + `autotable` |     75 |   862 |    58 | None                              | No      |
| Chromium print        |    224 | 1,878 |    61 | Headings, lists, tables, links    | Yes     |
| `@react-pdf/renderer` | Failed |       |       |                                   |         |

### The font Roboto, as a subset in the file

| Library               |     ms |    kB | Pages | Tagged content                    | Outline |
| :-------------------- | -----: | ----: | ----: | :-------------------------------- | :------ |
| `pdfsmith`            |    155 |   412 |    62 | Headings, lists, tables, links    | Yes     |
| `pdfmake`             |    310 |   593 |    69 | A structure root without elements | No      |
| `jspdf` + `autotable` |    102 | 1,332 |    58 | None                              | No      |
| Chromium print        |    289 | 1,883 |    61 | Headings, lists, tables, links    | Yes     |
| `@react-pdf/renderer` | Failed |       |       |                                   |         |

### A short report of 3 sections

| Library               | Standard fonts, ms | Roboto, ms |
| :-------------------- | -----------------: | ---------: |
| `pdfsmith`            |                  8 |         26 |
| `pdfmake`             |                 13 |         33 |
| `jspdf` + `autotable` |                  4 |          8 |
| `@react-pdf/renderer` |                 48 |         72 |
| Chromium print        |                 62 |         82 |

- `pdfsmith` writes the smallest file, with the full structure tree in it.
- `jspdf` is the fastest library. It writes no tags, it does not shape the text, and its file is 2 to 3 times larger.
- `pdfsmith` is about 2 times faster than `pdfmake` and than Chromium for the long report.
- The time of Chromium does not include the start of the browser. A server also needs the browser as a dependency.
- `@react-pdf/renderer` gave no file for 60 sections with the adapter of this folder (`unsupported number`). It gave a file for 3 sections.
- The page counts are not equal, because each library has its own line height and its own space around a table.

## The comparison by eye

`visual.mjs` shows the files of each library side by side:

```bash
node visual.mjs
```

The script renders the report of 3 sections and the report `international` with each library, with the standard fonts and with Roboto. pdf.js draws each page as a picture in Chromium. Then open `visual/index.html` in a browser.

- The page has one column for each library, with the number of pages and the size of the file.
- Select the report and the font at the top. The control `Width` changes the size of the pages.
- Click a page for the full picture. The link of a column opens the PDF file itself.
- The folder `visual` is not a part of the repository.

## The check of the text

`fidelity.mjs` reads the text of each file with pdf.js, and it compares the words with the words of the report. "In order" is the share of the words of the report that the file has in the reading order.

```bash
node compare.mjs --sections 3,international --runs 1 --out files
node fidelity.mjs --sections 3 files/*-3.pdf
node fidelity.mjs --sections international files/*-international.pdf
```

The report of 3 sections has 1,361 words of English. Each library has each word in order, with both fonts.

The report `international` has 166 words in 9 languages (Latin, Greek, and Cyrillic letters), with typographic punctuation, with ligatures, and with one line in the decomposed form of Unicode. Roboto has a glyph for each letter. A standard font can show only 105 of the 166 words.

| Library               | Roboto, words in order | Standard fonts, words in order |
| :-------------------- | ---------------------: | -----------------------------: |
| `pdfsmith`            |             166 (100%) |               105, the maximum |
| `pdfmake`             |             166 (100%) |                             90 |
| Chromium print        |             166 (100%) |                            166 |
| `@react-pdf/renderer` |                    165 |                             96 |
| `jspdf` + `autotable` |                    165 |                             65 |

- Chromium has each word with the standard fonts, because a browser takes a font of the system for a letter that its font does not have.
- `@react-pdf/renderer` and `jspdf` lose the word with a decomposed accent that Roboto does not have alone. `pdfsmith` lost it too before this check. It composes each letter with its accents now.
- With a standard font, `pdfsmith` draws a box for a letter that the font does not have, and it reports the letter (`onReport`, the reason `glyph`). The tagged content keeps the letter as its actual text, which pdf.js does not read. The other libraries write a wrong letter or no letter, without a report.
- The check has no text from right to left and no text of East Asia, because Roboto has no glyphs for them. The tests of `pdfsmith` have these cases. The comparison does not.

## The check of PDF/UA-1

[veraPDF](https://verapdf.org/) 1.28.2 checked the file of each library with the profile of PDF/UA-1 (`--flavour ua1`). The report has 3 sections, and the file has the font Roboto. The check has 106 rules.

| Library                       | Failed rules | Failed checks |
| :---------------------------- | -----------: | ------------: |
| `pdfsmith` with `conformance` |            0 |             0 |
| `pdfsmith` without the option |            1 |             1 |
| Chromium print                |            4 |            45 |
| `pdfmake`                     |            5 |         3,330 |
| `jspdf` + `autotable`         |            5 |           395 |
| `@react-pdf/renderer`         |            8 |         1,000 |

- `pdfsmith` without the option fails only the rule of the identifier of PDF/UA, which the option writes.
- `pdfsmith` with the option also passes each of the 408,970 checks of the report with 60 sections, and each check of the report `international`.
- Chromium fails these rules: content that is not tagged and not an artifact (20 times), no metadata stream, and a link without a description (two rules, 12 times each).
- `pdfmake` and `@react-pdf/renderer` fail the same rules for their content and their links, and more. `jspdf` writes no tags.
- No one of the other libraries has an option that claims PDF/UA. This check shows the distance, not a broken promise.

The commands, with the jar file of veraPDF from Maven Central (`org.verapdf.apps:greenfield-apps`):

```bash
node compare.mjs --sections 3 --runs 2 --font roboto --out files --conformance
java -cp greenfield-apps-1.28.2.jar org.verapdf.apps.GreenfieldCliWrapper --flavour ua1 --format text files/*.pdf
```

## The limits of the comparison

- The comparison measures the speed, the size, the tags, and the text of a file. It does not measure the look of a page: no script compares the place of each line with a reference.
- One report does not show each strength of a library. For example, `@react-pdf/renderer` has a flexbox layout, and Chromium has all of CSS.
- The adapters use the documented API of each library with its defaults. A person who knows a library well can possibly make it faster.
- `validate.mjs` uses pdf.js. It proves that an independent reader can read the file and its structure tree. It is not a PDF/UA validator: the section "The check of PDF/UA-1" has that check.
- veraPDF checks the rules of PDF/UA-1 that a machine can check. It cannot check the sense of an alternative text or of a heading.
