/**
 * The render of a layout tree: the render checks the options, loads the images, and runs the
 * layers. The surface opens the fonts and the images, the layout puts the tree on pages with the
 * measurer of the surface, and the surface draws the pages. The layout and the draw give the
 * control back to the event loop after each 16 ms of work.
 */
import { PDFSmithError } from './PDFSmithError';
import { checkAccessibleFonts, checkAccessibleInput } from './conformance';
import { createFontSet } from './fonts';
import { loadImages, notImage } from './images';
import { headingsOfPages, layoutMargins, layoutSteps } from './layout/layout';
import type { PDFMarginTexts } from './layout/layout';
import { resolveInput, resolveOptions } from './options';
import { packFile } from './pack';
import type { PDFMarginText, PDFRenderInput, PDFRenderOptions, PDFReportEntry } from './options';
import { PDFSurface, hasPlatformBytes, openFont } from './surface/surface';
import type { PDFFontFile } from './surface/surface';
import { createTicker } from './tick';
import type { Ticker } from './tick';
import type { PDFFontFace, PDFImageFile, PDFTree } from './tree/types';

/** The media type of a PDF file. */
const PDF_TYPE = 'application/pdf';

function checkSignal(signal: AbortSignal | undefined): void {
  if (signal !== undefined && signal.aborted) {
    throw signal.reason;
  }
}

/** Runs the steps of a generator, with a pause of the ticker when it stops. */
async function run<Result>(
  steps: Generator<void, Result>,
  ticker: Ticker,
  signal: AbortSignal | undefined,
): Promise<Result> {
  let step = steps.next();
  while (!step.done) {
    // eslint-disable-next-line no-await-in-loop -- Each step waits for the pause before it.
    await ticker.pause();
    checkSignal(signal);
    step = steps.next();
  }
  return step.value;
}

/** The parts of a header or a footer: a text is the part in the middle. */
function marginTexts(value: PDFMarginText): PDFMarginTexts | null {
  if (typeof value === 'string') {
    return { center: value };
  }
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const part = (text: unknown) => (typeof text === 'string' ? text : null);
  return { start: part(value.start), center: part(value.center), end: part(value.end) };
}

/**
 * Makes the bytes of a tagged PDF file from an input. The function needs no DOM, so it also
 * runs on a server and in a worker.
 *
 * - The file has the language, the title, a structure tree, the outline of the headings, and the
 *   links. The header, the footer, and the decorations are artifacts.
 * - The objects of the file are in compressed object streams (PDF 1.5), so the tags add few bytes.
 * - The render loads each image of the list `images` with the option `resolveImage`, and it checks
 *   the type, the size, and the data of each file.
 * - The render checks each option and each value of the input before it starts its work. A wrong
 *   value gives a `PDFSmithError` with the path of the value.
 * - The render does not run in jsdom: the byte arrays of jsdom are not the byte arrays of the
 *   platform.
 */
export async function renderPDFBytes(
  input: PDFRenderInput,
  options?: PDFRenderOptions,
): Promise<Uint8Array> {
  const settings = resolveOptions(options);
  const document = resolveInput(input, settings.codeFont ?? undefined);
  if (!hasPlatformBytes()) {
    throw new PDFSmithError(
      'The render cannot run in this environment: its byte arrays are not the byte arrays of the platform. ' +
        'This is the case in jsdom, and the file would be broken there. ' +
        'Run the render in a browser or in Node without jsdom, for example in a test environment of Node.',
      'environment',
    );
  }
  const { signal, onReport, header, footer, maxPages } = settings;
  const onPage = (count: number) => {
    if (count > maxPages) {
      throw new PDFSmithError(
        `The file needs more than ${maxPages} pages, and the option \`maxPages\` is ${maxPages}. ` +
          'The render stops, so a small input cannot ask for a large file. ' +
          'Make the input shorter, or pass a higher number.',
        'page-limit',
      );
    }
  };
  if (settings.conformance !== null) {
    checkAccessibleInput(document);
  }
  checkSignal(signal);
  const report = (entry: PDFReportEntry) => {
    onReport?.(entry);
  };
  for (const src of document.withoutAlt) {
    report({ reason: 'alt', src });
  }
  for (const heading of document.skippedHeadings) {
    report({ reason: 'heading', ...heading });
  }
  for (const anchor of document.missingAnchors) {
    report({ reason: 'anchor', anchor });
  }
  const fonts = createFontSet(settings.fonts, settings.font, settings.codeFont);
  const files = new Map<PDFFontFace, PDFFontFile>();
  for (const face of settings.fonts) {
    const file = openFont(face.data!);
    if (file === null) {
      throw new PDFSmithError(
        `The font file of the family "${face.family}" in the option \`fonts\` cannot be read. ` +
          'The render reads TrueType and OpenType files with one font, and it embeds a subset of the font. ' +
          'Pass the bytes of a .ttf or .otf file, or remove the item.',
        'invalid-option',
      );
    }
    files.set(face, file);
  }
  const sources = document.images;
  const loaded = await loadImages(sources, settings);
  checkSignal(signal);
  const ticker = createTicker();
  try {
    const empty: PDFTree = {
      title: document.title,
      author: document.author,
      subject: document.subject,
      keywords: document.keywords,
      conformance: settings.conformance,
      lang: document.lang,
      page: { width: settings.width, height: settings.height, margin: settings.margin },
      fonts,
      blocks: document.blocks,
      images: [],
      notes: document.notes,
      direction: document.direction,
    };
    const surface = new PDFSurface(empty, files);
    // The surface opens each image that loaded. Each other image shows its alternative text.
    const images: PDFImageFile[] = sources.map((src, index) => {
      const image = loaded.get(src);
      const size = image === undefined ? null : surface.openImage(index, image.data, image);
      if (size === null) {
        if (image !== undefined) {
          // A file that passed the check, but that `pdfkit` cannot read or reads in another way.
          settings.onImageError?.(src, notImage());
        }
        report({ reason: 'image', src });
        return { src, data: null, width: 0, height: 0 };
      }
      return { src, data: image!.data, width: size.width, height: size.height };
    });
    const tree: PDFTree = { ...empty, images };
    const layout = await run(
      layoutSteps(tree, surface.measurer, { signal, onPage }, ticker.due),
      ticker,
      signal,
    );
    const pageCount = layout.pages.length;
    const headings =
      header === undefined && footer === undefined ? [] : headingsOfPages(layout.pages);
    const footers =
      header === undefined && footer === undefined
        ? { lines: [], missing: [], missingFonts: [] }
        : layoutMargins(
            tree,
            surface.measurer,
            layout.pages.map((_, index) => {
              const page = { pageNumber: index + 1, pageCount, headings: headings[index] };
              return {
                header: header === undefined ? null : marginTexts(header(page)),
                footer: footer === undefined ? null : marginTexts(footer(page)),
              };
            }),
          );
    const reported = new Set<string>();
    for (const font of [...layout.missingFonts, ...footers.missingFonts]) {
      const key = `${font.family.toLowerCase()} ${font.bold} ${font.italic}`;
      if (!reported.has(key)) {
        reported.add(key);
        report({
          reason: 'font',
          family: font.family,
          weight: font.bold ? 'bold' : 'normal',
          style: font.italic ? 'italic' : 'normal',
        });
      }
    }
    const missing = new Set<string>();
    for (const character of [...layout.missing, ...footers.missing]) {
      if (!missing.has(character)) {
        missing.add(character);
        report({ reason: 'glyph', character });
      }
    }
    checkSignal(signal);
    await run(surface.drawSteps(layout, footers.lines, ticker.due), ticker, signal);
    checkSignal(signal);
    if (settings.conformance !== null) {
      checkAccessibleFonts(surface.standardFonts());
    }
    const bytes = await packFile(await surface.finish());
    checkSignal(signal);
    return bytes;
  } finally {
    ticker.close();
  }
}

/**
 * Makes a tagged PDF file from a layout tree. The `Blob` has the media type of a PDF file. See
 * `renderPDFBytes`.
 */
export async function renderPDF(input: PDFRenderInput, options?: PDFRenderOptions): Promise<Blob> {
  const bytes = await renderPDFBytes(input, options);
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: PDF_TYPE });
}
