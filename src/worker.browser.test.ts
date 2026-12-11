/**
 * The render in a Web Worker. esbuild bundles an entry
 * for a classic worker, and the worker gets a tree with one image, renders it, and gives the
 * bytes back. A worker has no DOM: the render needs none. A signal stops the render in the worker.
 */
import { describe, expect, it } from 'vitest';

import { makeJPEG, makePNG, readPDF } from './testing/index';

declare module 'vitest/browser' {
  interface BrowserCommands {
    bundleWorker: (moduleUrl: string) => Promise<string>;
  }
}

interface WorkerResult {
  readonly kind: string;
  readonly bytes?: Uint8Array;
  readonly message?: string;
  readonly reason?: string;
}

/** Runs the render in a new worker with the message, and gives its answer. */
async function runWorker(message: { image: Uint8Array; abort?: boolean }): Promise<WorkerResult> {
  const { commands } = await import('vitest/browser');
  // The browser build of `pdfkit` resolves a path against `import.meta.url` when it loads.
  const code = await commands.bundleWorker(new URL('/assets/worker.js', window.location.href).href);
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  const worker = new Worker(url);
  try {
    return await new Promise<WorkerResult>((resolve) => {
      worker.onmessage = (event) => resolve(event.data);
      worker.onerror = (event) => resolve({ kind: 'error', message: String(event.message) });
      worker.postMessage(message);
    });
  } finally {
    worker.terminate();
    URL.revokeObjectURL(url);
  }
}

describe('the render in a Web Worker', () => {
  it.each([
    ['PNG', () => makePNG(8, 4), 'FlateDecode'],
    ['JPEG', async () => makeJPEG(8, 4), 'DCTDecode'],
  ])(
    'gives the bytes of a tagged file with a %s image back to the page',
    async (_, make, filter) => {
      const data = await runWorker({ image: await make() });
      expect(data.message).toBe(undefined);
      expect(data.kind).toBe('pdf');
      const file = await readPDF(data.bytes!);
      expect(file.marked).toBe(true);
      expect(file.title).toBe('Worker');
      expect(file.pages[0].texts.map((item) => item.text)).toEqual(['From a worker']);
      expect(
        file.pages[0].images.map((item) => [item.pixelWidth, item.pixelHeight, item.filter]),
      ).toEqual([[8, 4, filter]]);
    },
  );

  it('rejects with the reason of the signal when the worker stops the render', async () => {
    const data = await runWorker({ image: await makePNG(8, 4), abort: true });
    expect(data.kind).toBe('error');
    expect(data.reason).toBe('Error: Stopped');
  });
});
