/**
 * The load of the images: the checks of a PNG or JPEG file, and the limits. The files are made by code.
 */
import { describe, expect, it } from 'vitest';
import { isJSDOM } from '../test/environment';
import { makeJPEG, makePNG, withChunk, withSegment } from './testing/images';
import { MAX_IMAGES, checkImage, loadImages } from './images';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function message(error: unknown): string {
  return (error as Error).message;
}

// `DecompressionStream` of jsdom has no streams of the page, so the checks run in Node and the browsers.
describe.skipIf(isJSDOM)('the check of a file', () => {
  it('reads a PNG file and a JPEG file, also of one pixel', async () => {
    expect(await checkImage(await makePNG(3, 2, { color: 'rgba' }))).toMatchObject({
      type: 'png',
      width: 3,
      height: 2,
    });
    expect(await checkImage(await makePNG(1, 1, { color: 'gray' }))).toMatchObject({
      width: 1,
      height: 1,
    });
    expect(await checkImage(makeJPEG(9, 17))).toMatchObject({ type: 'jpeg', width: 9, height: 17 });
    expect(await checkImage(makeJPEG(1, 1))).toMatchObject({ width: 1, height: 1 });
  });

  it('refuses a file with a false size, a broken row, or another format', async () => {
    // The header gives 100 by 100 pixels, and the data has 2 by 2.
    expect(await checkImage(await makePNG(2, 2, { headerWidth: 100, headerHeight: 100 }))).toBe(
      null,
    );
    expect(await checkImage(await makePNG(4, 4, { filter: 9 }))).toBe(null);
    expect(await checkImage(await makePNG(4, 4, { headerWidth: 0 }))).toBe(null);
    expect(await checkImage(new TextEncoder().encode('<svg></svg>'))).toBe(null);
    expect(await checkImage(new Uint8Array([71, 73, 70, 56, 57, 97, 1, 0, 1, 0]))).toBe(null);
    // A JPEG file without a frame header.
    expect(await checkImage(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBe(null);
  });

  it('refuses the chunks and the markers that `pdfkit` reads in another way', async () => {
    const png = await makePNG(4, 4, { color: 'gray' });
    // A second header with a size above the limits, after the header that passes them.
    const header = new Uint8Array(13);
    new DataView(header.buffer).setUint32(0, 20_000);
    new DataView(header.buffer).setUint32(4, 20_000);
    header[8] = 8;
    header[9] = 6;
    expect(await checkImage(withChunk(png, 'IHDR', header))).toBe(null);
    // An animated PNG file: `pdfkit` reads the data of a frame in another place.
    expect(await checkImage(withChunk(png, 'fcTL', new Uint8Array(26)))).toBe(null);
    expect(await checkImage(withChunk(png, 'acTL', new Uint8Array(8)))).toBe(null);
    // `pdfkit` reads the marker 0xCC as a frame header: here 1 by 1 pixels without a color space.
    expect(await checkImage(withSegment(makeJPEG(16, 16), 0xcc, [8, 0, 1, 0, 1]))).toBe(null);
    // A chunk that `pdfkit` skips keeps the file.
    expect(await checkImage(withChunk(png, 'tEXt', new Uint8Array([65, 0, 66])))).not.toBe(null);
  });

  it('refuses a header with a very large size before it reads the data', async () => {
    const huge = await makePNG(2, 2, { headerWidth: 1_000_000, headerHeight: 1_000_000 });
    await expect(checkImage(huge)).rejects.toThrow('25,000,000 pixels');
    const wide = await makePNG(2, 2, { headerWidth: 30_000, headerHeight: 1 });
    await expect(checkImage(wide)).rejects.toThrow('25,000,000 pixels');
  });
});

describe.skipIf(isJSDOM)('the load', () => {
  it('loads each source one time with four requests at the same time, and reports in the order of the list', async () => {
    const png = await makePNG(1, 1);
    const waiting: { src: string; done: (value: Uint8Array | null) => void }[] = [];
    let running = 0;
    let most = 0;
    const errors: string[] = [];
    const sources = Array.from({ length: 10 }, (_, index) => `https://example.com/${index}.png`);
    const promise = loadImages(sources, {
      resolveImage: (src) => {
        running += 1;
        most = Math.max(most, running);
        const { promise: value, resolve } = deferred<Uint8Array | null>();
        waiting.push({ src, done: resolve });
        return value.finally(() => {
          running -= 1;
        });
      },
      onImageError: (src) => errors.push(src),
      signal: undefined,
    });
    // The last request of each round ends first. Each odd source has no file.
    while (waiting.length > 0 || running > 0) {
      // eslint-disable-next-line no-await-in-loop -- The requests end one after the other.
      await Promise.resolve();
      const next = waiting.pop();
      if (next !== undefined) {
        next.done(Number(/(\d+)\.png/.exec(next.src)![1]) % 2 === 0 ? png : null);
      }
      // eslint-disable-next-line no-await-in-loop -- The check of the file takes a task.
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    }
    const images = await promise;
    expect(most).toBe(4);
    expect([...images.keys()]).toEqual(sources.filter((_, index) => index % 2 === 0));
    expect(errors).toEqual(sources.filter((_, index) => index % 2 === 1));
  });

  it('rejects with the reason of the signal, and starts no new request', async () => {
    const controller = new AbortController();
    const reason = new Error('stop');
    let calls = 0;
    const promise = loadImages(['a', 'b', 'c', 'd', 'e', 'f'], {
      resolveImage: () => {
        calls += 1;
        return new Promise(() => {});
      },
      onImageError: undefined,
      signal: controller.signal,
    });
    controller.abort(reason);
    await expect(promise).rejects.toBe(reason);
    expect(calls).toBe(4);
  });

  it('loads 500 sources at most, 20 MB for one file, and the limit of all files', async () => {
    const png = await makePNG(1, 1);
    const errors = new Map<string, string>();
    const sources = Array.from({ length: MAX_IMAGES + 1 }, (_, index) => `${index}`);
    const images = await loadImages(sources, {
      resolveImage: async (src) => (src === '7' ? new ArrayBuffer(21 * 1024 * 1024) : png),
      onImageError: (src, error) => errors.set(src, message(error)),
      signal: undefined,
    });
    expect(images.size).toBe(MAX_IMAGES - 1);
    expect(errors.get('7')).toContain('larger than 20 MB');
    expect(errors.get('500')).toContain('more than 500 images');
    const full = new Map<string, string>();
    await loadImages(
      ['a', 'b', 'c'],
      {
        resolveImage: async () => png,
        onImageError: (src, error) => full.set(src, message(error)),
        signal: undefined,
      },
      png.length * 2,
    );
    expect([...full.keys()]).toEqual(['c']);
    expect(full.get('c')).toContain('larger than 200 MB together');
  });

  it('gives the error of a rejection and of a value that is not a file', async () => {
    const errors: [string, unknown][] = [];
    const failure = new Error('offline');
    await loadImages(['a', 'b'], {
      resolveImage: async (src) => {
        if (src === 'a') {
          throw failure;
        }
        return 'text' as never;
      },
      onImageError: (src, error) => errors.push([src, error]),
      signal: undefined,
    });
    expect(errors[0]).toEqual(['a', failure]);
    expect(message(errors[1][1])).toContain('got no image');
  });
});
