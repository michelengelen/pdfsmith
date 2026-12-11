/**
 * A reader that does not come from this package reads the files: pdf.js. The reader of
 * `pdfsmith/testing` knows only the form that the package writes, so it can share a fault with the
 * writer. This test runs in Node only.
 */
import { describe, expect, it } from 'vitest';
import { isNodeProject } from '../test/environment';
import { readHTML } from './html/index';
import { renderPDFBytes } from './render';
import type { PDFRenderInput } from './options';
import { makePNG } from './testing/index';

interface Outcome {
  readonly pages: number;
  readonly text: string[];
  readonly roles: Map<string, number>;
  readonly outline: string[];
  readonly title: string | undefined;
  readonly author: string | undefined;
  readonly language: string | undefined;
  readonly links: string[];
  readonly warnings: string[];
}

interface StructNode {
  readonly role?: string;
  readonly children?: readonly StructNode[];
}

/** Reads a file with pdf.js, with each warning of the reader. */
async function read(bytes: Uint8Array): Promise<Outcome> {
  const { getDocument, VerbosityLevel } = await import(
    /* @vite-ignore */ 'pdfjs-dist/legacy/build/pdf.mjs'
  );
  const [{ createRequire }, path] = await Promise.all([
    import(/* @vite-ignore */ 'node:module'),
    import(/* @vite-ignore */ 'node:path'),
  ]);
  const root = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
  const warnings: string[] = [];
  /* eslint-disable no-console -- The reader gives its warnings to the console. */
  const warn = console.warn;
  const log = console.log;
  console.warn = (...parts: unknown[]) => warnings.push(parts.join(' '));
  console.log = (...parts: unknown[]) => warnings.push(parts.join(' '));
  try {
    const task = getDocument({
      // The reader takes the buffer, so it gets a copy.
      data: bytes.slice(),
      verbosity: VerbosityLevel.WARNINGS,
      standardFontDataUrl: `${path.join(root, 'standard_fonts')}/`,
    });
    const document = await task.promise;
    const text: string[] = [];
    const links: string[] = [];
    const roles = new Map<string, number>();
    const count = (node: StructNode) => {
      if (node.role !== undefined) {
        roles.set(node.role, (roles.get(node.role) ?? 0) + 1);
      }
      for (const child of node.children ?? []) {
        count(child);
      }
    };
    for (let number = 1; number <= document.numPages; number += 1) {
      /* eslint-disable no-await-in-loop -- One page at a time. */
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      text.push(content.items.map((item) => ('str' in item ? item.str : '')).join(''));
      const tree = (await page.getStructTree()) as StructNode | null;
      if (tree !== null) {
        count(tree);
      }
      for (const annotation of await page.getAnnotations()) {
        if (annotation.subtype === 'Link') {
          links.push(String(annotation.url ?? annotation.dest ?? ''));
        }
      }
      /* eslint-enable no-await-in-loop */
    }
    const outline = ((await document.getOutline()) ?? []).map((item) => item.title);
    const info = (await document.getMetadata()).info as {
      Title?: string;
      Author?: string;
      Language?: string;
    };
    const pages = document.numPages;
    await task.destroy();
    return {
      pages,
      text,
      roles,
      outline,
      title: info.Title,
      author: info.Author,
      language: info.Language,
      links,
      warnings,
    };
  } finally {
    console.warn = warn;
    console.log = log;
  }
  /* eslint-enable no-console */
}

const input: PDFRenderInput = {
  title: 'An independent read',
  author: 'The author',
  lang: 'en',
  notes: [{ blocks: ['The text of the note.'] }],
  blocks: [
    { kind: 'heading', content: 'The title' },
    {
      kind: 'paragraph',
      content: [
        'A paragraph with ',
        { text: 'bold', bold: true },
        ', ',
        { text: 'italic', italic: true },
        ', ',
        { text: 'code', code: true },
        ', and ',
        { kind: 'link', url: 'https://example.com/page', content: 'a link' },
        { kind: 'noteRef', note: 0 },
        '.',
      ],
    },
    { kind: 'list', listKind: 'ordered', items: ['The first item', 'The second item'] },
    {
      kind: 'table',
      headerRows: 1,
      caption: 'The table',
      rows: [
        ['Name', 'Value'],
        ['Kerning', { content: 'AVATAR To We', align: 'end' }],
      ],
    },
    { kind: 'quote', blocks: ['The quote.'] },
    { kind: 'code', content: 'let answer = 42;' },
    { kind: 'image', src: 'chart.png', alt: 'The chart' },
    { kind: 'pageBreak' },
    { kind: 'heading', level: 2, content: 'The second page', anchors: ['second'] },
    { kind: 'paragraph', content: [{ kind: 'link', anchor: 'second', content: 'To this page' }] },
  ],
};

describe.runIf(isNodeProject)('a reader that does not come from this package', () => {
  it('reads the pages, the text, the tags, the outline, and the links without a warning', async () => {
    const bytes = await renderPDFBytes(input, {
      resolveImage: () => makePNG(40, 20),
      footer: ({ pageNumber, pageCount }) => `Page ${pageNumber} of ${pageCount}`,
    });
    const file = await read(bytes);
    expect(file.warnings).toEqual([]);
    expect(file.pages).toBe(2);
    expect(file.title).toBe('An independent read');
    expect(file.author).toBe('The author');
    expect(file.language).toBe('en');
    expect(file.text[0]).toContain('The title');
    expect(file.text[0]).toContain('A paragraph with bold, italic, code, and a link');
    expect(file.text[0]).toContain('AVATAR To We');
    expect(file.text[0]).toContain('let answer = 42;');
    expect(file.text[0]).toContain('The text of the note.');
    expect(file.text[0]).toContain('Page 1 of 2');
    expect(file.text[1]).toContain('The second page');
    expect(file.outline).toEqual(['The title']);
    expect(file.links).toContain('https://example.com/page');
    expect(file.links.length).toBe(3);
    for (const role of ['Document', 'H1', 'H2', 'P', 'Link', 'L', 'LI', 'Lbl', 'LBody']) {
      expect(file.roles.get(role) ?? 0, role).toBeGreaterThan(0);
    }
    for (const role of ['Table', 'TR', 'TH', 'TD', 'Caption', 'BlockQuote', 'Code', 'Figure']) {
      expect(file.roles.get(role) ?? 0, role).toBeGreaterThan(0);
    }
    expect(file.roles.get('TH')).toBe(2);
    expect(file.roles.get('Note')).toBe(1);
  });

  it('reads a file of 40 pages with its objects in object streams', async () => {
    const blocks = Array.from({ length: 400 }, (_, index) =>
      index % 10 === 0
        ? { kind: 'heading' as const, level: 2 as const, content: `Section ${index / 10 + 1}` }
        : `Paragraph ${index}: the quick brown fox jumps over the lazy dog, and the text goes on to a second line of the page.`,
    );
    const file = await read(await renderPDFBytes({ blocks }));
    expect(file.warnings).toEqual([]);
    expect(file.pages).toBeGreaterThan(10);
    expect(file.roles.get('H2')).toBe(40);
    expect(file.roles.get('P')).toBe(360);
    expect(file.text.join('')).toContain('Paragraph 399: the quick brown fox');
  });

  it('reads the file of a document of HTML', async () => {
    const file = await read(
      await renderPDFBytes(
        readHTML(
          '<html lang="de"><title>Bericht</title><h1>Bericht</h1><p>Ein <b>Text</b> mit Umlauten: äöü ß.</p>' +
            '<ul><li>Eins</li><li>Zwei</li></ul><table><tr><th>A</th><td>1</td></tr></table>',
        ),
      ),
    );
    expect(file.warnings).toEqual([]);
    expect(file.title).toBe('Bericht');
    expect(file.language).toBe('de');
    expect(file.text[0]).toContain('Ein Text mit Umlauten: äöü ß.');
    expect(file.roles.get('LI')).toBe(2);
    expect(file.roles.get('TH')).toBe(1);
  });
});
