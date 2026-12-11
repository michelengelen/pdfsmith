/**
 * The browser bundle of the package: esbuild builds an entry for a browser,
 * without a polyfill. The Vitest config gives the bundles to the browser runs as commands.
 */
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
// The types of the context of a command of the Playwright provider.
import type {} from '@vitest/browser-playwright';
import type { BrowserCommand } from 'vitest/node';

const PACKAGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Builds an entry of the code `contents` for a browser, minified, as one classic script.
 * `moduleUrl` replaces `import.meta.url`: the browser build of `pdfkit` resolves a path against it
 * when it loads, and the URL of a `blob:` script cannot be the base of a path.
 */
export async function buildBundle(contents: string, moduleUrl: string): Promise<string> {
  const result = await build({
    stdin: { contents, resolveDir: PACKAGE, loader: 'ts' },
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    platform: 'browser',
    define: {
      'process.env.NODE_ENV': '"production"',
      'import.meta.url': JSON.stringify(moduleUrl),
    },
    logLevel: 'silent',
  });
  return result.outputFiles.map((file) => file.text).join('');
}

/** The styles of the tree of the entries. */
const STYLES = `
const text = { family: null, size: null, bold: false, italic: false, underline: false, strike: false, color: null, highlight: null, code: false, verticalAlign: 'baseline', lang: null };
const body = { size: 11, lineHeight: 1.4, spaceBefore: 0, spaceAfter: 8, keepWithNext: false, align: 'left', indent: 0, direction: 'ltr' };
const run = (value) => ({ kind: 'text', text: value, style: text });
`;

/**
 * The entry of the test of the Content Security Policy: it makes a tree, renders it, and gives the
 * bytes to the page of the test.
 */
const POLICY_ENTRY = `
import { renderPDFBytes } from './src/index';
${STYLES}
const blocks = [
  { kind: 'heading', level: 1, style: { ...body, size: 22, keepWithNext: true }, anchors: [], lang: null, content: [run('Title')] },
  { kind: 'paragraph', style: body, anchors: [], lang: null, content: [
    run('Text with '),
    { kind: 'link', url: 'https://example.com/', anchor: null, title: null, content: [run('a link')] },
  ] },
];
renderPDFBytes({ title: 'Policy', blocks }, { footer: (page) => String(page.pageNumber) }).then(
  (bytes) => window.parent.postMessage({ kind: 'pdf', bytes }, '*'),
  (error) => window.parent.postMessage({ kind: 'error', message: String(error && error.stack || error) }, '*'),
);
`;

/**
 * The browser command: the bundle of the entry of the test of the Content Security Policy, for a
 * classic script at the URL `moduleUrl`. WebKit runs no module script from a `blob:` URL in the
 * frame of the test.
 */
export const bundlePolicy: BrowserCommand<[moduleUrl: string]> = (_context, moduleUrl) =>
  buildBundle(POLICY_ENTRY, moduleUrl);

/**
 * The entry of the worker test: the worker gets the bytes of an image, makes a tree with it,
 * renders the tree, and gives the bytes back. With `abort`, it stops the render.
 */
const WORKER_ENTRY = `
import { renderPDFBytes } from './src/index';
${STYLES}
self.onmessage = (event) => {
  const blocks = [
    { kind: 'paragraph', style: body, anchors: [], lang: null, content: [run('From a worker')] },
    { kind: 'image', image: 0, width: null, height: null, align: 'left', alt: 'An image', style: body },
  ];
  const resolveImage = (src) =>
    Promise.resolve(src === 'https://example.com/image.png' ? event.data.image : null);
  // With \`abort\`, the render stops after its start, in its first pause.
  const controller = new AbortController();
  const done = renderPDFBytes(
    { title: 'Worker', blocks, images: ['https://example.com/image.png'] },
    { resolveImage, signal: controller.signal },
  );
  if (event.data.abort) {
    controller.abort(new Error('Stopped'));
  }
  done.then(
    (bytes) => self.postMessage({ kind: 'pdf', bytes }, [bytes.buffer]),
    (error) =>
      self.postMessage({
        kind: 'error',
        message: String((error && error.stack) || error),
        reason: String(error),
      }),
  );
};
`;

/**
 * The browser command: the bundle of the worker entry, as a classic script for `new Worker`.
 * `moduleUrl` replaces `import.meta.url`, because the URL of a `blob:` worker cannot be a base.
 */
export const bundleWorker: BrowserCommand<[moduleUrl: string]> = (_context, moduleUrl) =>
  buildBundle(WORKER_ENTRY, moduleUrl);
